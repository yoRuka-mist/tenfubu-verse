import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ClassType, Player } from '../core/types';
import { isLeaderSkillReady, LEADER_SKILLS, LEADER_SKILL_KIND_NAME } from '../core/leaderSkills';
import { CLASS_INFO } from '../ui/classInfo';

const ICONS: Partial<Record<ClassType, React.ReactNode>> = {
    // 回復（ハートに十字）
    AJA: <path fillRule="evenodd" d="M12 21C5.5 16 2.5 12.7 2.5 8.9 2.5 6 4.7 3.8 7.4 3.8c1.8 0 3.5.9 4.6 2.5 1.1-1.6 2.8-2.5 4.6-2.5 2.7 0 4.9 2.2 4.9 5.1 0 3.8-3 7.1-9.5 12.1zM10.8 8v2.3H8.5v2.4h2.3V15h2.4v-2.3h2.3v-2.4h-2.3V8z" />,
    // 墓地（どくろ）
    YORUKA: <path d="M12 2C6.8 2 3 5.7 3 10.5c0 2.8 1.3 5 3.5 6.4V20h3v-2h1.5v2h2v-2h1.5v2h3v-3.1c2.2-1.4 3.5-3.6 3.5-6.4C21 5.7 17.2 2 12 2zM8.5 13a2.2 2.2 0 1 1 0-4.4 2.2 2.2 0 0 1 0 4.4zm7 0a2.2 2.2 0 1 1 0-4.4 2.2 2.2 0 0 1 0 4.4z" />,
    // 手札（重なったカード）
    TSUBUMARU: <><path d="M3.2 7.6l6.3-2.3 1 2.8v10.7l-1.4.5c-.7.3-1.5-.1-1.7-.8L2.4 9.3c-.3-.7.1-1.4.8-1.7z" opacity=".75" /><path d="M12.6 4h7.1c.8 0 1.4.6 1.4 1.4v13.2c0 .8-.6 1.4-1.4 1.4h-7.1c-.8 0-1.4-.6-1.4-1.4V5.4c0-.8.6-1.4 1.4-1.4z" /></>,
    // 倒れない（盾）
    GENEI: <path fillRule="evenodd" d="M12 2l8.5 3v6.2c0 5-3.4 8.9-8.5 10.8-5.1-1.9-8.5-5.8-8.5-10.8V5zm0 4.2L7.4 11h2.9v5h3.4v-5h2.9z" />,
};

/** リーダースキルの丸い絵 */
export const LeaderSkillIcon: React.FC<{ cls: ClassType; size?: string }> = ({ cls, size = '66%' }) => (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="#fff" style={{ filter: 'drop-shadow(0 1px 1px rgba(0,0,0,.6))' }} aria-hidden="true">{ICONS[cls]}</svg>
);

/** リーダースキルの印。押す（重ねる）と内容が出る。効果が決まっていないクラスでは何も出さない */
export const LeaderSkillMark: React.FC<{ owner: Pick<Player, 'class' | 'hp'>; popup: 'above' | 'below'; scale: number }> = ({ owner, popup, scale }) => {
    const [open, setOpen] = useState(false);
    const rootRef = useRef<HTMLDivElement | null>(null);
    const byMouse = useRef(false); // マウスは重ねるだけで開くので、押しても閉じない。指は押すたびに開け閉め
    useEffect(() => {
        if (!open) return;
        // 観戦中は入力を止める幕が手前にあるので、押した場所の下に印があるかで見る（印を押した時の開け閉めは onClick 側）
        const close = (e: PointerEvent) => { if (!document.elementsFromPoint(e.clientX, e.clientY).some(el => rootRef.current?.contains(el))) setOpen(false); };
        window.addEventListener('pointerdown', close, true);
        return () => window.removeEventListener('pointerdown', close, true);
    }, [open]);

    // 盤面のカードやターン終了ボタンに隠れないよう、画面のいちばん手前に出す。右のボタンを避けて、印の右端から左へ広げる
    const [place, setPlace] = useState<React.CSSProperties | null>(null);
    useLayoutEffect(() => {
        if (!open) return;
        const rect = rootRef.current?.getBoundingClientRect();
        if (!rect) return;
        const right = Math.max(8, window.innerWidth - rect.right);
        setPlace(popup === 'above' ? { right, bottom: window.innerHeight - rect.top + 10 } : { right, top: rect.bottom + 10 });
    }, [open, popup, scale]);

    const skill = LEADER_SKILLS[owner.class];
    if (!skill?.text) return null;
    const color = CLASS_INFO[owner.class].color;
    const ready = isLeaderSkillReady(owner);
    const size = 40 * scale;
    // 指で押しやすいよう、見た目より判定を広げる（スマホでは縮小されて小さくなるため）
    const pad = Math.max(0, (36 - size) / 2);
    return (
        <div ref={rootRef} style={{ position: 'relative', width: size, height: size, flex: 'none' }}
            onPointerEnter={e => { if (e.pointerType === 'mouse') setOpen(true); }} onPointerLeave={e => { if (e.pointerType === 'mouse') setOpen(false); }}>
            <button type="button" aria-label="リーダースキル" aria-expanded={open} data-leader-skill={owner.class}
                onPointerDown={e => { e.stopPropagation(); byMouse.current = e.pointerType === 'mouse'; }} onMouseDown={e => e.stopPropagation()} onTouchStart={e => e.stopPropagation()}
                onClick={e => { e.stopPropagation(); setOpen(v => byMouse.current || !v); }}
                style={{ position: 'absolute', inset: -pad, padding: pad, border: 0, background: 'none', cursor: 'pointer' }}>
                <span className={`leader-skill-gem${ready ? ' ready' : ''}`} style={{
                    '--sc': color, display: 'grid', placeItems: 'center', width: size, height: size, boxSizing: 'border-box', borderRadius: '50%',
                    border: `${Math.max(1.5, 3 * scale)}px solid transparent`,
                    background: `radial-gradient(circle at 35% 25%, color-mix(in srgb, ${color} 35%, #fff), ${color} 48%, color-mix(in srgb, ${color} 45%, #000)) padding-box, linear-gradient(160deg, #fffbe6, #ffe08a 30%, #c8933a 62%, #fff1c2) border-box`,
                } as React.CSSProperties}>
                    <LeaderSkillIcon cls={owner.class} />
                </span>
            </button>
            {place && createPortal(<div role="tooltip" className={`leader-skill-pop ${popup}${open ? ' open' : ''}`} style={{ '--sc': color, ...place } as React.CSSProperties}>
                <div className="h"><b>リーダースキル</b><i>{LEADER_SKILL_KIND_NAME[skill.kind]}</i></div>
                <div className="b">{skill.text}</div>
            </div>, document.body)}
            <style>{`
.leader-skill-gem { box-shadow: 0 0 8px color-mix(in srgb, var(--sc) 70%, transparent), 0 2px 5px rgba(0,0,0,.6); transition: transform .18s cubic-bezier(.22,1,.36,1); }
button:hover > .leader-skill-gem { transform: scale(1.1); }
.leader-skill-gem.ready { animation: leaderSkillReady 1.8s ease-in-out infinite; }
@keyframes leaderSkillReady { 50% { box-shadow: 0 0 18px 5px color-mix(in srgb, var(--sc) 75%, #fff), 0 2px 5px rgba(0,0,0,.6); } }
.leader-skill-pop { position: fixed; width: 260px; box-sizing: border-box; padding: 10px 13px 12px; border-radius: 10px; border: 2px solid transparent; color: #fff; text-align: left; pointer-events: none; z-index: 5000;
  background: linear-gradient(180deg, color-mix(in srgb, var(--sc) 38%, #15111c), #0c0a11) padding-box, linear-gradient(160deg, #fffbe6, #ffe08a 30%, #c8933a 62%, #fff1c2) border-box;
  box-shadow: 0 8px 24px rgba(0,0,0,.65); opacity: 0; visibility: hidden; transform: translateY(var(--dy)) scale(.96); transition: opacity .16s ease-out, transform .22s cubic-bezier(.22,1,.36,1), visibility 0s .22s; }
.leader-skill-pop.above { --dy: 8px; transform-origin: calc(100% - 20px) 100%; }
.leader-skill-pop.below { --dy: -8px; transform-origin: calc(100% - 20px) 0; }
.leader-skill-pop.open { opacity: 1; visibility: visible; transform: none; transition: opacity .16s ease-out, transform .22s cubic-bezier(.22,1,.36,1); }
.leader-skill-pop .h { display: flex; align-items: center; gap: 8px; font-size: 13px; color: #ffe9b0; margin-bottom: 5px; }
.leader-skill-pop .h i { font-style: normal; font-size: 11px; padding: 1px 8px; border-radius: 9px; background: color-mix(in srgb, var(--sc) 80%, #000); color: #fff; }
.leader-skill-pop .b { font-size: 14px; line-height: 1.6; text-wrap: pretty; word-break: auto-phrase; }
@media (prefers-reduced-motion: reduce) { .leader-skill-gem.ready { animation: none; box-shadow: 0 0 16px 4px var(--sc); } }
`}</style>
        </div>
    );
};
