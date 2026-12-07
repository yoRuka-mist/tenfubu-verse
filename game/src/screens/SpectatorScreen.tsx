import React, { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { ClassType, GameState } from '../core/types';
import { SpectatorClient, type SpectatorStatus } from '../network/SpectatorClient';
import type { SpectatorStamp } from '../network/SpectatorHub';
import type { SpectatorFx, SpectatorSnapshot } from '../network/spectatorSnapshot';
import { appendSpectatorLogs, spectatorView } from '../network/spectatorView';
import './SpectatorScreen.css';
import './SpectatorBar.css';

export type SpectatorViewpoint = 'p1' | 'p2';

/** 写しの通し番号（seq）と、ここまでに足したログの行数（logTotal）。300 行で長さが止まっても数え続ける */
export interface SpectateSync { seq: number; logTotal: number }

type FeedListener = {
    state?: (state: GameState, snapshot: SpectatorSnapshot, sync: SpectateSync) => void;
    /** after: この出来事の前に届いた写しの番号（それが描き終わってから出す） */
    fx?: (fx: SpectatorFx, after: number) => void;
    stamp?: (stamp: SpectatorStamp) => void;
};

/**
 * 観戦の受け口。通信（SpectatorClient）から来た写し・出来事・スタンプを、今の対戦画面へ渡す。
 * 視点を切り替えると対戦画面は作り直されるので、最新の写し・重ねたログ・BGM の曲はここに持つ。
 */
export class SpectateFeed {
    snapshot?: SpectatorSnapshot;
    state?: GameState;
    /** 視点を切り替えても同じ曲を続ける（対戦画面がここに書く） */
    bgm?: { file: string | null; time: number };
    /** 最後に届いた写しの番号とログの通し番号 */
    sync: SpectateSync = { seq: 0, logTotal: 0 };
    private logs: string[] = [];
    private readonly listeners = new Set<FeedListener>();

    subscribe(listener: FeedListener): () => void {
        this.listeners.add(listener);
        return () => { this.listeners.delete(listener); };
    }

    pushSnapshot(next: SpectatorSnapshot): void {
        let logTotal = this.sync.logTotal;
        if (this.snapshot && this.snapshot.round !== next.round) {
            this.logs = [];
            logTotal = 0;
        }
        const merged = appendSpectatorLogs(this.logs, next.logs);
        this.logs = merged.logs;
        this.sync = { seq: this.sync.seq + 1, logTotal: logTotal + merged.added };
        this.snapshot = next;
        this.state = spectatorView({ ...next, logs: this.logs });
        for (const listener of this.listeners) listener.state?.(this.state, next, this.sync);
    }

    pushFx(fx: SpectatorFx): void {
        for (const listener of this.listeners) listener.fx?.(fx, this.sync.seq);
    }

    pushStamp(stamp: SpectatorStamp): void {
        for (const listener of this.listeners) listener.stamp?.(stamp);
    }
}

/** 観戦モードの対戦画面に渡す物 */
export interface SpectateProps {
    feed: SpectateFeed;
    viewpoint: SpectatorViewpoint;
    /** 視点の切り替えで作り直した（今のターンの帯を出し直さない） */
    resume: boolean;
    handsVisible: boolean;
    /** 観戦の帯（対戦画面が左上の欄の位置に、入力を塞ぐ幕より前に出す） */
    bar: ReactNode;
}

interface SpectatorScreenProps {
    roomId: string;
    onLeave: () => void;
    getLeaderImg: (cls: ClassType) => string;
    /** 対戦画面（GameScreen の観戦モード）。循環 import を避けるため描き方を受け取る */
    renderGame: (spectate: SpectateProps) => ReactNode;
    /** 待機中の戻るボタンの文字（トーナメントでは表へ戻る） */
    backLabel?: string;
}

const statusLabels: Record<SpectatorStatus, string> = {
    connecting: 'ルームに接続しています',
    watching: '対戦の開始を待っています',
    reconnecting: '再接続しています',
    full: '満員です',
    unavailable: 'ルームに接続できませんでした',
    disconnected: '観戦が切れました'
};

const eyeIcon = (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
        <path d="M12 5C6.6 5 2.7 9.1 1.5 12c1.2 2.9 5.1 7 10.5 7s9.3-4.1 10.5-7C21.3 9.1 17.4 5 12 5zm0 11.2a4.2 4.2 0 1 1 0-8.4 4.2 4.2 0 0 1 0 8.4zm0-6.4a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4z" />
    </svg>
);

const backIcon = (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        <path d="M15 4.5L7.5 12l7.5 7.5" />
    </svg>
);

function SpectatorBar({ snapshot, status, count, viewpoint, onViewpoint, onLeave, getLeaderImg }: {
    snapshot: SpectatorSnapshot;
    status: SpectatorStatus;
    count: number;
    viewpoint: SpectatorViewpoint;
    onViewpoint: (viewpoint: SpectatorViewpoint) => void;
    onLeave: () => void;
    getLeaderImg: (cls: ClassType) => string;
}) {
    const finished = !!snapshot.winnerId;
    const live = status === 'watching' && !finished;
    const state = finished ? '終了' : status === 'watching' ? 'LIVE' : statusLabels[status];
    // 決着した後は結果の画面に重ならないよう、1 行に畳む（視点を変えても結果は同じ）
    return (
        <div className={`spx-bar ${finished ? 'is-compact' : ''}`}>
            <div className="spx-bar-head">
                <span className={`spx-live ${live ? '' : 'is-off'}`} role={live ? undefined : 'status'}><i aria-hidden="true" />{state}</span>
                <span className="spx-count" aria-label={`観戦 ${count}人`}>{eyeIcon}<b>{count}</b></span>
            </div>
            {!finished && <div className="spx-view" role="group" aria-label="視点">
                <span className="spx-caption" aria-hidden="true">視点</span>
                {(['p1', 'p2'] as const).map(pid => {
                    const side = snapshot.players[pid];
                    const on = viewpoint === pid;
                    return (
                        <button key={pid} type="button" className={`spx-side spx-side-${side.class.toLowerCase()} ${on ? 'is-on' : ''}`}
                            aria-pressed={on} onClick={() => onViewpoint(pid)}>
                            <span className="spx-face" style={{ backgroundImage: `url(${getLeaderImg(side.class)})` }} aria-hidden="true" />
                            <span className="spx-name">{side.name}</span>
                            {snapshot.activePlayerId === pid && !finished && <span className="spx-turn" aria-label="手番" />}
                        </button>
                    );
                })}
            </div>}
            <button type="button" className="spx-leave" onClick={onLeave}>{backIcon}観戦をやめる</button>
        </div>
    );
}

export function SpectatorScreen({ roomId, onLeave, getLeaderImg, renderGame, backLabel = 'タイトルへ' }: SpectatorScreenProps) {
    const feed = useMemo(() => new SpectateFeed(), [roomId]);
    const [status, setStatus] = useState<SpectatorStatus>('connecting');
    const [snapshot, setSnapshot] = useState<SpectatorSnapshot>();
    const [count, setCount] = useState(0);
    // 既定はホスト側（p1）の視点。切り替えたら対戦画面を作り直す（resume でターンの帯を出し直さない）
    const [view, setView] = useState<{ viewpoint: SpectatorViewpoint; resume: boolean }>({ viewpoint: 'p1', resume: false });

    useEffect(() => {
        let round: number | undefined;
        const client = new SpectatorClient(roomId, {
            onStatus: setStatus,
            onSnapshot: next => {
                if (round !== undefined && next.round !== round) setView(prev => ({ ...prev, resume: false }));
                round = next.round;
                feed.pushSnapshot(next);
                setSnapshot(next);
            },
            onCount: setCount,
            onStamp: stamp => feed.pushStamp(stamp),
            onFx: fx => feed.pushFx(fx)
        });
        return () => client.close();
    }, [roomId, feed]);

    const started = !!snapshot && (snapshot.started || !!snapshot.winnerId);
    if (!snapshot || !started) {
        return (
            <main className="spectator-screen">
                <header className="spectator-header">
                    <button type="button" className="spectator-back" onClick={onLeave}>{backIcon}{backLabel}</button>
                    <strong className="spectator-title">てんふぶバース</strong>
                    <div className="spectator-meta">
                        <span className="spectator-live is-off">待機中</span>
                        <span>観戦 <b>{count}</b></span>
                    </div>
                </header>
                <p className="spectator-waiting" role="status">{statusLabels[status]}</p>
            </main>
        );
    }

    const bar = (
        <SpectatorBar snapshot={snapshot} status={status} count={count} viewpoint={view.viewpoint}
            onViewpoint={viewpoint => setView(prev => prev.viewpoint === viewpoint ? prev : { viewpoint, resume: true })}
            onLeave={onLeave} getLeaderImg={getLeaderImg} />
    );
    return (
        <React.Fragment key={`${snapshot.round}:${view.viewpoint}`}>
            {renderGame({ feed, viewpoint: view.viewpoint, resume: view.resume, handsVisible: snapshot.handsVisible, bar })}
        </React.Fragment>
    );
}
