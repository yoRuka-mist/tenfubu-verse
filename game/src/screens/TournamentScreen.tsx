import React, { useEffect, useState } from 'react';
import type { ClassType } from '../core/types';
import { championOf, matchRound, parentOf, roundCount, type Bracket, type TournamentEntrant, type TournamentView } from '../network/tournament';
import './TitleScreen.css';
import './TournamentScreen.css';

const getAssetUrl = (path: string): string => {
    const base = import.meta.env.BASE_URL || '/';
    return `${base}${path.startsWith('/') ? path.slice(1) : path}`;
};

const LEADER_IMG: Record<ClassType, string> = {
    SENKA: getAssetUrl('/leaders/senka_leader.png'),
    AJA: getAssetUrl('/leaders/azya_leader.png'),
    YORUKA: getAssetUrl('/leaders/yoRuka_leader.png'),
    TSUBUMARU: getAssetUrl('/leaders/tsubumaru_leader.png'),
    GENEI: getAssetUrl('/cards/genei/leader_soushippu.webp')
};

const CLASS_COLOR: Record<ClassType, string> = {
    SENKA: '#e94560',
    AJA: '#45a2e9',
    YORUKA: '#a855f7',
    TSUBUMARU: '#4ade80',
    GENEI: '#2ab3b8'
};

// 表の座標（1120x470 の中。画面の大きさには --s で合わせる）
const W = 1120;
const H = 470;
const LEAF_TOP = 372;
const JUNCTION_TOP = 112;
const CHAMPION_BOTTOM = 88;

interface TournamentScreenProps {
    view: TournamentView;
    /** 大会の主催か */
    isOrganizer: boolean;
    /** 今の試合を観戦する（自分が選手でない時） */
    onWatch?: () => void;
    onLeave: () => void;
}

function useScale() {
    const [scale, setScale] = useState(1);
    useEffect(() => {
        const update = () => setScale(Math.min(window.innerWidth / 1280, window.innerHeight / 720));
        update();
        window.addEventListener('resize', update);
        return () => window.removeEventListener('resize', update);
    }, []);
    return scale;
}

function Face({ entrant }: { entrant: TournamentEntrant }) {
    return <span className="tn-face" style={{ backgroundImage: `url(${LEADER_IMG[entrant.class]})`, '--c': CLASS_COLOR[entrant.class] } as React.CSSProperties} aria-hidden="true" />;
}

function CopyRow({ label, id }: { label: string; id: string }) {
    const [copied, setCopied] = useState(false);
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(id);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            alert(`${id}\n\n手動でコピーしてください。`);
        }
    };
    return (
        <div className="tn-id">
            <strong>{label}</strong>
            <code data-tournament-id={label}>{id}</code>
            <button type="button" className="home-btn is-small" onClick={() => void copy()}>{copied ? 'コピーしました' : 'コピー'}</button>
        </div>
    );
}

function Lobby({ view, isOrganizer }: { view: TournamentView; isOrganizer: boolean }) {
    const slots = Array.from({ length: view.size }, (_, i) => view.entrants[i]);
    return (
        <div className="tn-lobby home-panel home-enter">
            <h3 className="home-panel-ribbon">参加者 <b className="tn-count">{view.entrants.length} / {view.size}</b></h3>
            {isOrganizer && view.ids && (
                <div className="tn-ids">
                    <CopyRow label="参加用ID" id={view.ids.entry} />
                    <CopyRow label="観戦用ID" id={view.ids.watch} />
                </div>
            )}
            <ul className={`tn-slots is-${view.size}`}>
                {slots.map((entrant, i) => (
                    <li key={entrant?.id ?? `empty-${i}`} className={entrant ? 'is-filled' : 'is-empty'}>
                        {entrant ? <><Face entrant={entrant} /><span className="tn-name">{entrant.name}</span>{entrant.id === view.me && <i className="tn-you">あなた</i>}</> : <span className="tn-name">空き</span>}
                    </li>
                ))}
            </ul>
            {view.showHands && <p className="tn-note">観戦者に手札を公開</p>}
        </div>
    );
}

function BracketView({ bracket, me, current }: { bracket: Bracket; me: string | null; current?: number }) {
    const { size, matches } = bracket;
    const rounds = roundCount(size);
    const byId = new Map(bracket.entrants.map(e => [e.id, e]));
    const leafX = (slot: number) => (slot + 0.5) * W / size;
    const junctionY = (round: number) => LEAF_TOP - round * (LEAF_TOP - JUNCTION_TOP) / rounds;
    // 試合の位置（子の真ん中）
    const pos: { x: number; y: number }[] = [];
    const children: { x: number; y: number; player: string | null }[][] = [];
    for (let i = 0; i < matches.length; i++) {
        const round = matchRound(size, i);
        let kids: { x: number; y: number; player: string | null }[];
        if (round === 1) {
            kids = [{ x: leafX(i * 2), y: LEAF_TOP, player: matches[i].a }, { x: leafX(i * 2 + 1), y: LEAF_TOP, player: matches[i].b }];
        } else {
            const from = Array.from({ length: matches.length }, (_, j) => j).filter(j => parentOf(size, j) === i);
            kids = from.map(j => ({ x: pos[j].x, y: pos[j].y, player: matches[j].winner }));
        }
        children[i] = kids;
        pos[i] = { x: (kids[0].x + kids[1].x) / 2, y: junctionY(round) };
    }
    const final = size - 2;
    const champion = championOf(bracket);
    const lost = new Set<string>();
    for (const m of matches) {
        if (m.winner === null) continue;
        for (const p of [m.a, m.b]) if (p && p !== m.winner) lost.add(p);
    }
    const withdrawn = new Set(bracket.withdrawn);

    return (
        <div className="tn-bracket" data-bracket-size={size}>
            <svg viewBox={`0 0 ${W} ${H}`} className="tn-lines" aria-hidden="true">
                {matches.map((m, i) => children[i].map((kid, k) => {
                    const lit = m.winner !== null && kid.player === m.winner;
                    const live = current === i;
                    return <path key={`${i}-${k}`} d={`M${kid.x} ${kid.y} V${pos[i].y} H${pos[i].x}`}
                        className={lit ? 'is-lit' : live ? 'is-live' : ''} />;
                }))}
                <path d={`M${pos[final].x} ${pos[final].y} V${CHAMPION_BOTTOM}`} className={champion ? 'is-lit' : ''} />
            </svg>
            {matches.map((m, i) => (
                <span key={i} className={`tn-match ${current === i ? 'is-live' : ''} ${m.winner ? 'is-done' : ''}`}
                    style={{ left: `${pos[i].x / W * 100}%`, top: `${pos[i].y / H * 100}%` }} data-match={i}>
                    {i + 1}
                    {m.walkover && <em>不戦勝</em>}
                </span>
            ))}
            <div className={`tn-champion ${champion ? 'is-won' : ''}`} style={{ left: `${pos[final].x / W * 100}%` }}>
                {champion && byId.get(champion) ? (
                    <>
                        <span className="tn-rays" aria-hidden="true" />
                        <span className="tn-crown">優勝</span>
                        <Face entrant={byId.get(champion)!} />
                        <span className="tn-name">{byId.get(champion)!.name}</span>
                    </>
                ) : <span className="tn-crown is-empty">優勝</span>}
            </div>
            {bracket.entrants.map((entrant, slot) => {
                const out = lost.has(entrant.id) || withdrawn.has(entrant.id);
                return (
                    <div key={entrant.id} className={`tn-leaf ${out ? 'is-out' : ''} ${entrant.id === me ? 'is-me' : ''} ${entrant.id === champion ? 'is-champion' : ''}`}
                        style={{ left: `${leafX(slot) / W * 100}%`, width: `calc(${Math.min(124, W / size - 14)}px * var(--s))` }}>
                        <Face entrant={entrant} />
                        <span className="tn-name">{entrant.name}</span>
                        {withdrawn.has(entrant.id) && <i className="tn-tag">棄権</i>}
                        {entrant.id === me && !withdrawn.has(entrant.id) && <i className="tn-you">あなた</i>}
                    </div>
                );
            })}
        </div>
    );
}

export function TournamentScreen({ view, isOrganizer, onWatch, onLeave }: TournamentScreenProps) {
    const scale = useScale();
    const bracket = view.bracket;
    const current = view.order && bracket && bracket.matches[view.order.match]?.winner === null ? view.order.match : undefined;
    const champion = bracket && championOf(bracket);
    const name = (id: string | null | undefined) => (id && bracket?.entrants.find(e => e.id === id)?.name) || '';

    let status: React.ReactNode;
    if (view.status === 'closed') status = view.error ?? '大会は中止になりました';
    else if (view.status === 'connecting') status = '大会に接続しています';
    else if (view.status === 'lobby') status = view.entrants.length < view.size ? '参加者を待っています' : 'まもなく開始';
    else if (champion) status = <><b>{name(champion)}</b> の優勝！</>;
    else if (current !== undefined && bracket) {
        const m = bracket.matches[current];
        status = <>第{current + 1}試合　<b>{name(m.a)}</b> vs <b>{name(m.b)}</b></>;
    } else status = '次の試合を準備中';

    const leaveLabel = view.status === 'closed' || view.status === 'finished' ? 'ホームへ' : isOrganizer ? '大会を閉じる' : '大会を抜ける';

    return (
        <div className="screen home-screen tn-screen" style={{ '--s': scale } as React.CSSProperties}>
            <div className="tn-bg" style={{ backgroundImage: `url(${getAssetUrl('/title/background.png')})` }} />
            <header className="tn-header">
                <h2 className="home-heading" style={{ '--c': '#f6c453' } as React.CSSProperties}>トーナメント</h2>
                <p className={`tn-status ${champion ? 'is-champion' : ''}`} role="status">{status}</p>
            </header>
            <main className="tn-main">
                {(view.status === 'lobby' || view.status === 'connecting') && <Lobby view={view} isOrganizer={isOrganizer} />}
                {bracket && (view.status === 'running' || view.status === 'finished' || view.status === 'closed') && (
                    <BracketView bracket={bracket} me={view.me} current={view.status === 'closed' ? undefined : current} />
                )}
            </main>
            <footer className="tn-footer">
                <button type="button" className="home-btn is-ghost" style={{ '--c': '#9ca3af' } as React.CSSProperties} onClick={onLeave}>{leaveLabel}</button>
                {onWatch && current !== undefined && view.status === 'running' && (
                    <button type="button" className="home-btn" style={{ '--c': '#60a5fa' } as React.CSSProperties} onClick={onWatch}>観戦する</button>
                )}
            </footer>
        </div>
    );
}
