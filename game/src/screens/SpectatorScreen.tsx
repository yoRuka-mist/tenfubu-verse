import { useEffect, useState, type CSSProperties } from 'react';
import { Card } from '../components/Card';
import { getStampImagePath } from '../core/engine';
import type { ClassType } from '../core/types';
import { SpectatorClient, type SpectatorStatus } from '../network/SpectatorClient';
import type { SpectatorStamp } from '../network/SpectatorHub';
import type { SpectatorSnapshot } from '../network/spectatorSnapshot';
import './SpectatorScreen.css';
import { playSeSaved } from '../audio/se';

interface SpectatorScreenProps {
    roomId: string;
    onLeave: () => void;
    getLeaderImg: (cls: ClassType) => string;
    getSleeveImg: (cls: ClassType) => string;
}

type SideProps = Pick<SpectatorScreenProps, 'getLeaderImg' | 'getSleeveImg'> & {
    player: SpectatorSnapshot['players']['p1'];
    active: boolean;
    near: boolean;
    stamp?: SpectatorStamp;
};

// Mirrors --u and --card-h in the CSS. The battle screen draws board cards at 90x120 with scale 1.
const cardHeight = () => {
    const portrait = innerWidth <= innerHeight;
    const unit = portrait ? Math.min(innerHeight * .006, innerWidth * .013) : Math.min(innerHeight * .01, innerWidth * .005625);
    return unit * (portrait ? 18.4 : 23);
};

function useCardScale(): number {
    const [scale, setScale] = useState(() => cardHeight() / 120);
    useEffect(() => {
        const update = () => setScale(cardHeight() / 120);
        window.addEventListener('resize', update);
        return () => window.removeEventListener('resize', update);
    }, []);
    return scale;
}

// 手札の裏面を扇に並べる。枚数が増えたら重なりを増やして幅を保つ（単位は CSS の --u）
const HAND_CARD_WIDTH = 7.56;
const FAN_RADIUS = 110;

function handFan(count: number): CSSProperties[] {
    const overlap = count <= 9 ? .42 : 1 - 4.64 / (count - 1);
    const step = HAND_CARD_WIDTH * (1 - overlap);
    return Array.from({ length: count }, (_, index) => {
        const offset = (index - (count - 1) / 2) * step;
        return {
            '--overlap': overlap,
            '--rot': `${(offset / FAN_RADIUS) * (180 / Math.PI)}deg`,
            '--drop': (offset * offset) / (FAN_RADIUS * 2)
        } as CSSProperties;
    });
}

const skullIcon = (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
        <path d="M12 2.6c-4.6 0-7.8 3.1-7.8 7.3 0 2.4 1 4.2 2.6 5.4V18a1 1 0 0 0 1 1h1.1v-2h1.5v2h3.2v-2h1.5v2H16.2a1 1 0 0 0 1-1v-2.7c1.6-1.2 2.6-3 2.6-5.4 0-4.2-3.2-7.3-7.8-7.3z" />
        <circle cx="8.8" cy="10.6" r="2.1" fill="rgba(0, 0, 0, 0.7)" />
        <circle cx="15.2" cy="10.6" r="2.1" fill="rgba(0, 0, 0, 0.7)" />
        <path d="M12 12.8l-1.1 2.3h2.2z" fill="rgba(0, 0, 0, 0.7)" />
    </svg>
);

const backIcon = (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        <path d="M15 4.5L7.5 12l7.5 7.5" />
    </svg>
);

function SpectatorSide({ player, active, near, stamp, getLeaderImg, getSleeveImg }: SideProps) {
    const scale = useCardScale();
    const fan = handFan(player.handCount);
    const storm = player.leaderEffects.includes('hamuchan_storm');
    return (
        <section className={`spectator-side ${near ? 'spectator-side-near' : ''} ${active ? 'spectator-side-active' : ''}`} aria-label={player.name}>
            <div className={`spectator-leader ${storm ? 'spectator-leader-storm' : ''} ${player.leaderDamageShield ? 'spectator-leader-barrier' : ''}`}>
                <div className="spectator-portrait">
                    <img src={getLeaderImg(player.class)} alt="" draggable={false} />
                </div>
                <div className="spectator-info">
                    <strong className="spectator-name">{player.name}</strong>
                    <div className="spectator-stats">
                        <div className="spectator-hp" aria-label={`体力 ${player.hp} / ${player.maxHp}`}>
                            <small>体力</small>
                            <b key={player.hp} className="spectator-pop">{player.hp}</b>
                        </div>
                        <div className="spectator-pp">
                            <div className="spectator-pp-num">PP <b key={player.pp} className="spectator-pop">{player.pp}</b>/{player.maxPp}{player.extraPpActive ? ' ＋' : ''}</div>
                            <div className="spectator-pp-dots" aria-hidden="true">
                                {Array.from({ length: player.maxPp }, (_, index) => <i key={index} className={index < player.pp ? 'is-on' : ''} />)}
                            </div>
                            <div className="spectator-chips">
                                <span className="spectator-chip">SEP {player.sep}</span>
                                {player.class === 'TSUBUMARU' && <span className="spectator-chip spectator-combo">コンボ <b>{player.comboCount}</b></span>}
                                {player.leaderDamageShield && <span className="spectator-chip spectator-barrier">バリア</span>}
                            </div>
                        </div>
                    </div>
                </div>
                {stamp && <img className="spectator-stamp" src={`${import.meta.env.BASE_URL}${getStampImagePath(stamp.stampId, stamp.playerClass).slice(1)}`} alt={`${player.name}のスタンプ`} />}
            </div>
            <div className="spectator-board" aria-label="盤面">
                {player.board.filter(card => card !== null).map((card, index) => (
                    <div key={index} className="spectator-slot">
                        {card && <Card key={card.id} card={card} isOnBoard scale={scale} style={{ width: '100%', height: '100%' }} />}
                    </div>
                ))}
            </div>
            <div className="spectator-piles">
                <div className="spectator-pile">
                    <span className="spectator-deck-icon" style={{ backgroundImage: `url(${getSleeveImg(player.class)})` }} aria-hidden="true" />
                    <span><small>山札</small><b>{player.deckCount}</b></span>
                </div>
                <details className="spectator-pile">
                    <summary>
                        <span className="spectator-grave-icon">{skullIcon}</span>
                        <span><small>墓地</small><b>{player.graveyard.length}</b></span>
                    </summary>
                    {player.graveyard.length ? (
                        <ul aria-label="墓地のカード">
                            {player.graveyard.map((name, index) => <li key={index}>{name}</li>)}
                        </ul>
                    ) : <span>墓地は空です</span>}
                </details>
            </div>
            <div className="spectator-hand" aria-label={`手札 ${player.handCount}枚`}>
                <span className="spectator-hand-count">手札 <b>{player.handCount}</b></span>
                <div className="spectator-fan">
                    {fan.map((style, index) => (
                        <img key={index} src={getSleeveImg(player.class)} alt="" draggable={false} style={style} />
                    ))}
                </div>
            </div>
        </section>
    );
}

type TurnLabel = {
    key: string;
    name?: string;
    text: string;
    from: 'top' | 'bottom' | 'none'; // 手番の側から入ってくる
    result?: boolean;
};

// 真ん中の帯。手番が替わると、前の文字が抜けて次の文字が手番の側から入る
function TurnBanner({ label }: { label: TurnLabel }) {
    const [shown, setShown] = useState(label);
    const [leaving, setLeaving] = useState<TurnLabel>();

    useEffect(() => {
        if (label.key === shown.key) return;
        setLeaving(shown);
        setShown(label);
        // 手番が替わった時だけ鳴らす（勝敗・準備中の帯では鳴らさない）
        if (!label.result && label.from !== 'none') playSeSaved('turn_start_opp', 0.6);
        const timer = setTimeout(() => setLeaving(undefined), 300);
        return () => clearTimeout(timer);
    }, [label.key]);

    const line = (item: TurnLabel, out: boolean) => (
        <span key={item.key} className={`spectator-turn-text spectator-turn-from-${item.from} ${out ? 'is-leaving' : ''}`} aria-hidden={out || undefined}>
            {item.name !== undefined && <span className="spectator-turn-name">{item.name}</span>}
            <span>{item.text}</span>
        </span>
    );

    return (
        <div className={`spectator-turn-band ${shown.result ? 'is-result' : ''}`} role={shown.result ? 'status' : undefined}>
            {leaving && line(leaving, true)}
            {line(shown, false)}
            <i key={`sweep-${shown.key}`} className="spectator-turn-sweep" aria-hidden="true" />
        </div>
    );
}

const statusLabels: Record<SpectatorStatus, string> = {
    connecting: 'ルームに接続しています',
    watching: '対戦の開始を待っています',
    reconnecting: '観戦に再接続しています',
    full: '満員です',
    unavailable: 'ルームに接続できませんでした',
    disconnected: '観戦が切れました'
};

type SpectatorViewProps = Omit<SpectatorScreenProps, 'roomId'> & {
    status: SpectatorStatus;
    snapshot?: SpectatorSnapshot;
    count: number;
    stamp?: SpectatorStamp;
};

// 見た目だけ（通信は SpectatorScreen が持つ）
export function SpectatorView({ status, snapshot, count, stamp, onLeave, getLeaderImg, getSleeveImg }: SpectatorViewProps) {
    const active = snapshot?.activePlayerId === 'p1' || snapshot?.activePlayerId === 'p2' ? snapshot.activePlayerId : undefined;
    const winner = snapshot?.winnerId === 'p1' || snapshot?.winnerId === 'p2' ? snapshot.winnerId : undefined;
    const reason = snapshot?.reason === 'surrender' ? '降参' : snapshot?.reason === 'disconnect' ? '切断' : undefined;
    const started = snapshot?.started === true;
    const live = started && !winner && status === 'watching';

    const turnLabel: TurnLabel | undefined = !snapshot ? undefined
        : winner ? { key: `win-${snapshot.round}-${winner}`, name: snapshot.players[winner].name, text: `の勝利${reason ? `（${reason}）` : ''}`, from: 'none', result: true }
        : snapshot.turnCount > 0 && active ? { key: `${snapshot.round}-${snapshot.turnCount}-${active}`, name: snapshot.players[active].name, text: 'のターン', from: active === 'p2' ? 'top' : 'bottom' }
        : { key: `prep-${snapshot.round}`, text: '対戦準備中', from: 'none' };

    return (
        <main className="spectator-screen">
            <header className="spectator-header">
                <button type="button" className="spectator-back" onClick={onLeave}>{backIcon}タイトルへ</button>
                <strong className="spectator-title">てんふぶバース</strong>
                <div className="spectator-meta">
                    <span className={`spectator-live ${live ? '' : 'is-off'}`}>{live ? 'LIVE' : winner ? '終了' : started ? '接続中' : '待機中'}</span>
                    <span>観戦 <b>{count}</b></span>
                    {snapshot && started && (
                        <span className="spectator-turn-count">
                            {snapshot.round > 1 && `第${snapshot.round}戦　`}
                            {snapshot.turnCount > 0 ? <>ターン <b>{snapshot.turnCount}</b></> : '準備中'}
                        </span>
                    )}
                </div>
            </header>
            {snapshot && started && turnLabel ? (
                <div className="spectator-table">
                    <SpectatorSide player={snapshot.players.p2} near={false} active={!winner && active === 'p2'}
                        stamp={stamp?.playerId === 'p2' ? stamp : undefined} getLeaderImg={getLeaderImg} getSleeveImg={getSleeveImg} />
                    <div className="spectator-turn">
                        <TurnBanner label={turnLabel} />
                        {status !== 'watching' && <span className="spectator-status" role="status">{statusLabels[status]}</span>}
                    </div>
                    <SpectatorSide player={snapshot.players.p1} near active={!winner && active === 'p1'}
                        stamp={stamp?.playerId === 'p1' ? stamp : undefined} getLeaderImg={getLeaderImg} getSleeveImg={getSleeveImg} />
                </div>
            ) : <p className="spectator-waiting" role="status">{statusLabels[status]}</p>}
        </main>
    );
}

export function SpectatorScreen({ roomId, onLeave, getLeaderImg, getSleeveImg }: SpectatorScreenProps) {
    const [status, setStatus] = useState<SpectatorStatus>('connecting');
    const [snapshot, setSnapshot] = useState<SpectatorSnapshot>();
    const [count, setCount] = useState(0);
    const [stamp, setStamp] = useState<SpectatorStamp>();

    useEffect(() => {
        let stampTimer: ReturnType<typeof setTimeout> | undefined;
        let round: number | undefined;
        const client = new SpectatorClient(roomId, {
            onStatus: setStatus,
            onSnapshot: next => {
                if (next.round !== round) {
                    round = next.round;
                    clearTimeout(stampTimer);
                    setStamp(undefined);
                }
                setSnapshot(next);
            },
            onCount: setCount,
            onStamp: next => {
                clearTimeout(stampTimer);
                setStamp(next);
                stampTimer = setTimeout(() => setStamp(undefined), 3000);
            }
        });
        return () => {
            clearTimeout(stampTimer);
            client.close();
        };
    }, [roomId]);

    return <SpectatorView status={status} snapshot={snapshot} count={count} stamp={stamp}
        onLeave={onLeave} getLeaderImg={getLeaderImg} getSleeveImg={getSleeveImg} />;
}
