import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Player } from '../core/types';
import { LEADER_EFFECT_TEXT } from '../core/engine';
import { isLeaderSkillReady, LEADER_SKILLS, LEADER_SKILL_KIND_NAME } from '../core/leaderSkills';
import { CLASS_INFO } from '../ui/classInfo';
import { leaderSkillIconUrl, statusIconUrl, type StatusIconId } from '../ui/statusIcons';
import './LeaderStatus.css';

// リーダーに付いている効果を、リーダーの横に紋章で並べる。重ねる（指なら押す）と、全部の名前と内容を 1 枚にまとめて出す。
// 説明文は ID から引く（観戦の写しは ID だけ届く）
const EFFECTS: Readonly<Record<string, { icon: StatusIconId; name: string; color: string; value?: string; note?: string; bad?: boolean }>> = {
    guts_once: { icon: 'guts', name: '1度だけ耐える', color: '#e0457f', note: 'あと1回' },
    damage_cap_3: { icon: 'cap', name: '受けるダメージは最大3', color: '#6f95c4', value: '3' },
    follower_face_double: { icon: 'double', name: 'リーダーへのダメージ2倍', color: '#ee7a2c', value: '×2' },
    hamuchan_storm: { icon: 'hamu_storm', name: 'ハムチャンに疾走', color: '#3fae5e' },
    hamuchan_atk_10: { icon: 'hamu_king', name: 'ハムチャンの攻撃力+1', color: '#d9a032' },
    end_turn_self_damage: { icon: 'curse', name: 'ターン終了時に1ダメージ', color: '#8d5bd6', value: '-1', bad: true },
};

interface Row {
    id: string;
    src: string;
    name: string;
    text: string;
    color: string;
    /** 紋章の下に重ねる数字 */
    value?: string;
    /** 一覧の右上に出す残り回数・進み具合 */
    note?: string;
    /** 今まさに働く条件を満たしている */
    ready?: boolean;
    bad?: boolean;
    skill?: boolean;
}

export type LeaderStatusOwner = Pick<Player, 'class' | 'hp' | 'board' | 'leaderEffects' | 'leaderDamageShield' | 'hamuchanSummonedCount'>;

/** リーダーに今ある効果。先頭はリーダースキル */
export function leaderStatusRows(owner: LeaderStatusOwner): Row[] {
    const rows: Row[] = [];
    const skill = LEADER_SKILLS[owner.class];
    if (skill?.text) rows.push({
        id: 'skill', skill: true, src: leaderSkillIconUrl(owner.class), name: 'リーダースキル', text: skill.text, note: LEADER_SKILL_KIND_NAME[skill.kind],
        color: CLASS_INFO[owner.class].color, ready: isLeaderSkillReady(owner),
    });
    if (owner.leaderDamageShield) rows.push({
        id: 'shield', src: statusIconUrl('shield'), name: '次のダメージを無効', text: '次に自分のリーダーが受けるダメージを0にする。', note: 'あと1回', color: '#35b8d6',
    });
    const guard = owner.board.find(c => c?.passiveAbilities?.includes('LEADER_DAMAGE_CAP'));
    if (guard) rows.push({
        id: 'fortress', src: statusIconUrl('fortress'), name: '受けるダメージは最大1', text: `「${guard.name}」が自分の場にいる間、自分のリーダーが受けるダメージは最大で1になる。`, value: '1', color: '#23938c',
    });
    const count = Math.max(0, Math.floor(owner.hamuchanSummonedCount ?? 0));
    for (const { id, description } of owner.leaderEffects ?? []) {
        const info = EFFECTS[id];
        if (!info) continue;
        const { icon, ...rest } = info;
        const king = id === 'hamuchan_atk_10';
        rows.push({
            id, src: statusIconUrl(icon), text: (LEADER_EFFECT_TEXT[id] ?? description).replace(/[^。]$/, '$&。'), ...rest,
            ...(king ? { value: count >= 10 ? '+1' : `${count}/10`, note: count >= 10 ? '発動中' : `${count}/10体`, ready: count >= 10 } : {}),
        });
    }
    return rows;
}

const LEAVE_MS = 420;

/** 消えた効果を、消える動きの間だけ残す */
function useLeaving(rows: Row[]): (Row & { leaving?: boolean })[] {
    const previous = useRef<Row[]>(rows);
    const [gone, setGone] = useState<Row[]>([]);
    const key = rows.map(row => row.id).join();
    useLayoutEffect(() => {
        const lost = previous.current.filter(row => !rows.some(now => now.id === row.id));
        if (lost.length) setGone(list => [...list.filter(row => !lost.some(l => l.id === row.id)), ...lost]);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]);
    useEffect(() => { previous.current = rows; });
    useEffect(() => {
        if (!gone.length) return;
        const timer = window.setTimeout(() => setGone([]), LEAVE_MS);
        return () => window.clearTimeout(timer);
    }, [gone]);
    return [...rows, ...gone.filter(row => !rows.some(now => now.id === row.id)).map(row => ({ ...row, leaving: true }))];
}

export const LeaderStatus: React.FC<{ owner: LeaderStatusOwner; popup: 'above' | 'below'; scale: number; style?: React.CSSProperties }> = ({ owner, popup, scale, style }) => {
    const rows = leaderStatusRows(owner);
    const icons = useLeaving(rows);
    const [open, setOpen] = useState(false);
    const [focus, setFocus] = useState<string | null>(null);
    const rootRef = useRef<HTMLDivElement | null>(null);
    const panelRef = useRef<HTMLDivElement | null>(null);
    const byMouse = useRef(false); // マウスは重ねるだけで開くので、押しても閉じない。指は押すたびに開け閉め

    useEffect(() => {
        if (!open) return;
        // 観戦中は入力を止める幕が手前にあるので、押した場所の下に紋章があるかで見る（紋章を押した時の開け閉めは onClick 側）
        const close = (e: PointerEvent) => { if (!document.elementsFromPoint(e.clientX, e.clientY).some(el => rootRef.current?.contains(el))) setOpen(false); };
        window.addEventListener('pointerdown', close, true);
        return () => window.removeEventListener('pointerdown', close, true);
    }, [open]);

    // 盤面のカードやターン終了ボタンに隠れないよう、画面のいちばん手前に出す。はみ出す時は画面の中へ寄せる
    const [place, setPlace] = useState<React.CSSProperties | null>(null);
    const count = rows.length;
    useLayoutEffect(() => {
        if (!open) return;
        const rect = rootRef.current?.getBoundingClientRect();
        const panel = panelRef.current;
        if (!rect || !panel) return;
        const w = panel.offsetWidth, h = panel.offsetHeight, gap = 10, edge = 6;
        const clamp = (v: number, max: number) => Math.max(edge, Math.min(v, max - edge));
        setPlace({ left: clamp(rect.right - w, window.innerWidth - w), top: clamp(popup === 'above' ? rect.top - gap - h : rect.bottom + gap, window.innerHeight - h) });
    }, [open, popup, scale, count]);

    if (icons.length === 0) return null;
    const [skillIcons, effectIcons] = [icons.filter(row => row.skill), icons.filter(row => !row.skill)];
    // スマホでは縮小されて小さくなるので、読める大きさを下回らないようにする
    const size = Math.max(23, 35 * scale), skillSize = Math.max(34, 54 * scale);
    const press = (id: string) => ({
        onPointerEnter: (e: React.PointerEvent) => { if (e.pointerType === 'mouse') { setFocus(id); setOpen(true); } },
        onPointerDown: (e: React.PointerEvent) => { e.stopPropagation(); byMouse.current = e.pointerType === 'mouse'; },
        onMouseDown: (e: React.MouseEvent) => e.stopPropagation(),
        onTouchStart: (e: React.TouchEvent) => e.stopPropagation(),
        onClick: (e: React.MouseEvent) => { e.stopPropagation(); setOpen(byMouse.current || !open || focus !== id); setFocus(id); },
    });
    const icon = (row: Row & { leaving?: boolean }) => (
        <button key={row.id} type="button" className={`ls-icon${row.skill ? ' skill' : ''}${row.ready ? ' ready' : ''}${row.bad ? ' bad' : ''}${row.leaving ? ' leaving' : ''}`}
            data-leader-status={row.id} aria-label={row.name} aria-expanded={open} style={{ '--sc': row.color } as React.CSSProperties} {...press(row.id)}>
            <img src={row.src} alt="" draggable={false} />
            {row.value && <span className={`n${row.value.length > 3 ? ' long' : ''}`}>{row.value}</span>}
        </button>
    );
    return (
        <div ref={rootRef} className="ls-root" style={{ '--is': `${size}px`, '--ks': `${skillSize}px`, ...style } as React.CSSProperties}
            onPointerLeave={e => { if (e.pointerType === 'mouse') setOpen(false); }}>
            {skillIcons.map(icon)}
            {effectIcons.length > 0 && <div className={`ls-effects${effectIcons.length > 4 ? ' two' : ''}`}>{effectIcons.map(icon)}</div>}
            {createPortal(
                <div ref={panelRef} role="tooltip" aria-hidden={!open} className={`ls-panel ${popup}${open && place ? ' open' : ''}${rows.length > 4 ? ' wide' : ''}`} style={place ?? undefined}>
                    {rows.map(row => (
                        <div key={row.id} className={`ls-row${row.bad ? ' bad' : ''}${focus === row.id ? ' focus' : ''}`} style={{ '--sc': row.color } as React.CSSProperties}>
                            <img src={row.src} alt="" />
                            <div>
                                <div className="h"><b>{row.name}</b>{row.note && <i>{row.note}</i>}</div>
                                <div className="b">{row.text}</div>
                            </div>
                        </div>
                    ))}
                </div>, document.body)}
        </div>
    );
};
