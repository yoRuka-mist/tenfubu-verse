import { useEffect, useState } from 'react';
import { Card } from '../components/Card';
import { getStampImagePath } from '../core/engine';
import type { ClassType } from '../core/types';
import { SpectatorClient, type SpectatorStatus } from '../network/SpectatorClient';
import type { SpectatorStamp } from '../network/SpectatorHub';
import type { SpectatorSnapshot } from '../network/spectatorSnapshot';
import './SpectatorScreen.css';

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

// Mirrors --spectator-card-height in the CSS; Card's base size is 140x200.
const cardScale = () => Math.min(innerHeight * .23, innerWidth * .18, 180) / 200;

function useCardScale(): number {
    const [scale, setScale] = useState(cardScale);
    useEffect(() => {
        const update = () => setScale(cardScale());
        window.addEventListener('resize', update);
        return () => window.removeEventListener('resize', update);
    }, []);
    return scale;
}

function SpectatorSide({ player, active, near, stamp, getLeaderImg, getSleeveImg }: SideProps) {
    const scale = useCardScale();
    return (
        <section className={`spectator-side ${near ? 'spectator-side-near' : ''} ${active ? 'spectator-side-active' : ''}`} aria-label={player.name}>
            <div className={`spectator-leader ${player.leaderEffects.includes('hamuchan_storm') ? 'spectator-leader-storm' : ''}`}>
                <img src={getLeaderImg(player.class)} alt="" draggable={false} />
                <div>
                    <strong>{player.name}</strong>
                    <div>体力 <b>{player.hp}</b> / {player.maxHp}{player.leaderDamageShield ? '　バリア' : ''}</div>
                    <div>PP <b>{player.pp}</b> / {player.maxPp}{player.extraPpActive ? ' ＋' : ''}　SEP {player.sep}</div>
                    {player.class === 'TSUBUMARU' && <div className="spectator-combo">コンボ <b>{player.comboCount}</b></div>}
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
                <div>山札 {player.deckCount}</div>
                <details>
                    <summary>墓地 {player.graveyard.length}</summary>
                    {player.graveyard.length ? (
                        <ul aria-label="墓地のカード">
                            {player.graveyard.map((name, index) => <li key={index}>{name}</li>)}
                        </ul>
                    ) : <span>墓地は空です</span>}
                </details>
            </div>
            <div className="spectator-hand" aria-label={`手札 ${player.handCount}枚`}>
                <span>手札 {player.handCount}</span>
                {Array.from({ length: player.handCount }, (_, index) => (
                    <img key={index} src={getSleeveImg(player.class)} alt="" draggable={false} />
                ))}
            </div>
        </section>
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

    const active = snapshot?.activePlayerId === 'p1' || snapshot?.activePlayerId === 'p2' ? snapshot.activePlayerId : undefined;
    const winner = snapshot?.winnerId === 'p1' || snapshot?.winnerId === 'p2' ? snapshot.winnerId : undefined;
    const reason = snapshot?.reason === 'surrender' ? '降参' : snapshot?.reason === 'disconnect' ? '切断' : undefined;
    const started = snapshot?.started === true;

    return (
        <main className="spectator-screen">
            <header className="spectator-header">
                <button type="button" onClick={onLeave}>タイトルへ</button>
                <strong>観戦中</strong>
                <span>観戦 {count}</span>
            </header>
            {snapshot && started ? (
                <div className="spectator-table">
                    <SpectatorSide player={snapshot.players.p2} near={false} active={!winner && active === 'p2'}
                        stamp={stamp?.playerId === 'p2' ? stamp : undefined} getLeaderImg={getLeaderImg} getSleeveImg={getSleeveImg} />
                    <div className="spectator-turn">
                        {winner ? (
                            <strong role="status">
                                {snapshot.players[winner].name}の勝利{reason && `（${reason}）`}
                            </strong>
                        ) : (
                            <span>
                                {snapshot.round > 1 && `第${snapshot.round}戦　`}
                                {snapshot.turnCount > 0 ? `ターン ${snapshot.turnCount}` : '対戦準備中'}
                                {snapshot.turnCount > 0 && active && `　${snapshot.players[active].name}`}
                            </span>
                        )}
                        {status !== 'watching' && <span role="status">{statusLabels[status]}</span>}
                    </div>
                    <SpectatorSide player={snapshot.players.p1} near active={!winner && active === 'p1'}
                        stamp={stamp?.playerId === 'p1' ? stamp : undefined} getLeaderImg={getLeaderImg} getSleeveImg={getSleeveImg} />
                </div>
            ) : <p className="spectator-waiting" role="status">{statusLabels[status]}</p>}
        </main>
    );
}
