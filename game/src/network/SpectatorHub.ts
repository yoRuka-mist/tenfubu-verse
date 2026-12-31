import type { DataConnection } from 'peerjs';
import type { ClassType, GameState, StampId } from '../core/types';
import { PEER_TIMEOUT_MS } from './peerConfig';
import { countSpectators, placeSpectator, SPECTATOR_FANOUT, SPECTATOR_PROTOCOL, spectatorProtocolOf } from './spectatorTree';
import {
    createSpectatorAliases, createSpectatorFx, createSpectatorSnapshot,
    type SpectatorFx, type SpectatorFxSource, type SpectatorResultReason
} from './spectatorSnapshot';
import type { LeaderFrameId } from '../core/leaderFrames';
import type { MatchLook } from '../core/looks';

export type SpectatorStamp = { playerId: string; stampId: StampId; playerClass: ClassType };

export type SpectatorMessage =
    | { type: 'SPECTATE_WELCOME'; depth: number; protocol?: number }
    | { type: 'SPECTATE_REDIRECT'; candidates: string[] }
    | { type: 'SPECTATE_FULL' }
    | { type: 'SPECTATE_PING' }
    | { type: 'SPECTATE_BRANCH_SIZE'; size: number }
    | { type: 'SPECTATE_COUNT'; count: number }
    | { type: 'SPECTATE_STATE'; snapshot: string }
    | { type: 'SPECTATE_STAMP'; stamp: SpectatorStamp }
    | { type: 'SPECTATE_FX'; fx: SpectatorFx };

type StateMessage = Extract<SpectatorMessage, { type: 'SPECTATE_STATE' }>;
const SNAPSHOT_INTERVAL_MS = 150;
const MAX_BUFFERED_BYTES = 256 * 1024;
const COUNT_INTERVAL_MS = 250;
export const SPECTATOR_PING_MS = 3_000;
export const SPECTATOR_LINK_DEAD_MS = 18_000;

// A send on a closing data channel throws. Close that link instead of breaking the caller (or the other viewers).
export function safeSend(conn: DataConnection, message: SpectatorMessage): boolean {
    try {
        conn.send(message);
        return true;
    } catch (error) {
        console.warn('[Spectate] Send failed, closing link:', conn.peer, error);
        try { conn.close(); } catch { /* already closed */ }
        return false;
    }
}

// The host and each connected relay both manage a small set of downstream links.
export class SpectatorChildren {
    private readonly children = new Map<DataConnection, number>();
    // 古い版の観戦者（版の印なし）。観戦はできるが中継の振り分け先にしない
    private readonly oldVersion = new Set<DataConnection>();
    private readonly lastPing = new Map<DataConnection, number>();
    private readonly pending = new Map<DataConnection, ReturnType<typeof setTimeout>>();
    private heartbeat?: ReturnType<typeof setInterval>;

    constructor(
        private readonly getDepth: () => number,
        private readonly getInitialMessages: () => SpectatorMessage[],
        private readonly onCountChange: (count: number) => void
    ) {}

    accept(conn: DataConnection): void {
        const timeout = setTimeout(() => {
            this.pending.delete(conn);
            conn.close();
        }, PEER_TIMEOUT_MS);
        this.pending.set(conn, timeout);
        const remove = () => {
            clearTimeout(this.pending.get(conn));
            this.pending.delete(conn);
            this.lastPing.delete(conn);
            this.oldVersion.delete(conn);
            if (this.children.delete(conn)) {
                console.log('[Spectate] Viewer left:', conn.peer);
                if (!this.hasChildren) this.stopHeartbeat();
                this.reportCount();
            }
        };
        conn.on('close', remove);
        conn.on('error', () => {
            remove();
            conn.close();
        });
        conn.on('data', (data) => {
            const message = data as Partial<SpectatorMessage> | null;
            if (!this.children.has(conn)) return;
            if (message?.type === 'SPECTATE_PING') {
                this.lastPing.set(conn, Date.now());
                return;
            }
            if (this.getDepth() !== 0) return;
            if (message?.type !== 'SPECTATE_BRANCH_SIZE' || typeof message.size !== 'number') return;
            const size = message.size;
            if (!Number.isInteger(size) || size < 1 || size > 1 + SPECTATOR_FANOUT) return;
            if (this.children.get(conn) === size) return;
            this.children.set(conn, size);
            this.reportCount();
        });
        conn.on('open', () => {
            if (!this.pending.has(conn)) return;
            const depth = this.getDepth();
            const branches = this.branches();
            const placement = placeSpectator(depth, branches);
            if (placement.kind !== 'accept' || branches.some(branch => branch.peerId === conn.peer)) {
                const message: SpectatorMessage = placement.kind === 'full'
                    ? { type: 'SPECTATE_FULL' }
                    : { type: 'SPECTATE_REDIRECT', candidates: placement.kind === 'redirect' ? placement.candidates : [] };
                console.log('[Spectate]', message.type, conn.peer, message);
                if (safeSend(conn, message)) conn.close({ flush: true });
                return;
            }
            clearTimeout(timeout);
            this.pending.delete(conn);
            this.children.set(conn, 1);
            if (spectatorProtocolOf(conn.metadata) < SPECTATOR_PROTOCOL) this.oldVersion.add(conn);
            this.lastPing.set(conn, Date.now());
            this.heartbeat ??= setInterval(() => {
                // Copy first: closing a child removes it from the map during the loop.
                for (const [child, lastPing] of Array.from(this.lastPing)) {
                    if (!child.open || Date.now() - lastPing >= SPECTATOR_LINK_DEAD_MS) child.close();
                    else safeSend(child, { type: 'SPECTATE_PING' });
                }
            }, SPECTATOR_PING_MS);
            console.log('[Spectate] Viewer connected:', conn.peer, 'depth:', depth + 1);
            if (!safeSend(conn, { type: 'SPECTATE_WELCOME', depth: depth + 1, protocol: SPECTATOR_PROTOCOL })) return;
            for (const message of this.getInitialMessages()) {
                if (!safeSend(conn, message)) return;
            }
            this.reportCount();
        });
    }

    get hasChildren(): boolean {
        return this.children.size > 0;
    }

    broadcast(message: SpectatorMessage): void {
        // Snapshot the keys: close() can remove a child while we iterate. One bad viewer must not break the rest or the caller.
        for (const conn of Array.from(this.children.keys())) {
            try {
                if (!conn.open) continue;
                if (message.type === 'SPECTATE_STATE' && (conn.dataChannel?.bufferedAmount ?? 0) > MAX_BUFFERED_BYTES) {
                    conn.close();
                    continue;
                }
                safeSend(conn, message);
            } catch (error) {
                console.warn('[Spectate] Send failed, closing viewer:', conn.peer, error);
                try { conn.close(); } catch { /* already closed */ }
            }
        }
    }

    close(): void {
        this.stopHeartbeat();
        this.lastPing.clear();
        for (const [conn, timeout] of this.pending) {
            clearTimeout(timeout);
            this.pending.delete(conn);
            conn.close();
        }
        for (const conn of this.children.keys()) {
            this.children.delete(conn);
            conn.close();
        }
    }

    private stopHeartbeat(): void {
        clearInterval(this.heartbeat);
        this.heartbeat = undefined;
    }

    private branches() {
        return Array.from(this.children, ([conn, size]) => ({ peerId: conn.peer, size, relay: !this.oldVersion.has(conn) }));
    }

    private reportCount(): void {
        this.onCountChange(countSpectators(this.branches()));
    }
}

export class SpectatorHub {
    private count = 0;
    private reportedCount = 0;
    private countTimer?: ReturnType<typeof setTimeout>;
    private round = 1;
    private latest: { state: GameState; reason: SpectatorResultReason; started: boolean; encoded?: StateMessage } | undefined;
    private sendTimer: ReturnType<typeof setTimeout> | undefined;
    private lastBroadcast?: string;
    // 部屋の設定「観戦者に手札を見せる」。安全側の既定は隠す（ロビーが設定を渡す）
    private showHands = false;
    private leaderFrames: { p1?: LeaderFrameId; p2?: LeaderFrameId } = {};
    private looks: { p1?: MatchLook; p2?: MatchLook } = {};
    // 本物の instanceId → 通し番号の別名（試合ごとに作り直す）
    private alias = createSpectatorAliases();
    private readonly children = new SpectatorChildren(
        () => 0,
        () => {
            const snapshot = this.getSnapshot();
            if (snapshot) this.logSnapshotSize(snapshot);
            const count: SpectatorMessage = { type: 'SPECTATE_COUNT', count: this.reportedCount };
            return snapshot ? [snapshot, count] : [count];
        },
        count => {
            if (count === this.count) return;
            this.count = count;
            this.countTimer ??= setTimeout(() => {
                this.countTimer = undefined;
                if (this.count === this.reportedCount) return;
                this.reportedCount = this.count;
                this.children.broadcast({ type: 'SPECTATE_COUNT', count: this.count });
                this.onCountChange(this.count);
            }, COUNT_INTERVAL_MS);
        }
    );

    constructor(private readonly onCountChange: (count: number) => void) {}

    accept(conn: DataConnection): void {
        this.children.accept(conn);
    }

    record(state: GameState, reason: SpectatorResultReason, started = true): void {
        const first = !this.latest;
        const finished = Boolean(state.winnerId) && !this.latest?.state.winnerId;
        const justStarted = started && !this.latest?.started;
        if (this.latest?.state === state && this.latest.reason === reason && this.latest.started === started) return;
        this.latest = { state, reason, started };
        if (!this.children.hasChildren) return;
        if (first || finished || justStarted) {
            this.flush();
        } else {
            this.sendTimer ??= setTimeout(() => this.flush(), SNAPSHOT_INTERVAL_MS);
        }
    }

    get handsVisible(): boolean {
        return this.showHands;
    }

    // 対戦が始まった後は変えない（観戦者の見え方が途中で変わらないように）
    setShowHands(show: boolean): void {
        if (this.latest?.started || this.showHands === show) return;
        this.showHands = show;
        if (this.latest) this.latest.encoded = undefined;
    }

    setLeaderFrames(frames: { p1?: LeaderFrameId; p2?: LeaderFrameId }, looks: { p1?: MatchLook; p2?: MatchLook } = this.looks): void {
        if (this.leaderFrames.p1 === frames.p1 && this.leaderFrames.p2 === frames.p2 && this.looks.p1 === looks.p1 && this.looks.p2 === looks.p2) return;
        this.looks = looks;
        this.leaderFrames = { p1: frames.p1, p2: frames.p2 };
        if (this.latest) {
            this.latest.encoded = undefined;
            this.flush();
        }
    }

    /** 演出の出来事を送る。先に未送信の最新の写しを出してから（攻撃前の写し → 出来事 → 攻撃後の写し） */
    fx(source: SpectatorFxSource): void {
        if (!this.children.hasChildren) return;
        this.flush();
        const fx = createSpectatorFx(source, this.alias);
        if (!fx) return;
        this.children.broadcast({ type: 'SPECTATE_FX', fx });
    }

    startRematch(state: GameState, frames?: { p1?: LeaderFrameId; p2?: LeaderFrameId }): void {
        this.round += 1;
        this.alias = createSpectatorAliases();
        if (frames) {
            this.leaderFrames = { p1: frames.p1, p2: frames.p2 };
        }
        this.latest = undefined;
        this.record(state, 'normal', false);
    }

    stamp({ playerId, stampId, playerClass }: SpectatorStamp): void {
        this.children.broadcast({ type: 'SPECTATE_STAMP', stamp: { playerId, stampId, playerClass } });
    }

    close(): void {
        clearTimeout(this.sendTimer);
        clearTimeout(this.countTimer);
        this.sendTimer = undefined;
        this.countTimer = undefined;
        this.latest = undefined;
        this.lastBroadcast = undefined;
        this.children.close();
    }

    private getSnapshot(): StateMessage | undefined {
        if (!this.latest) return;
        if (!this.latest.encoded) {
            const snapshot = JSON.stringify(createSpectatorSnapshot(
                this.latest.state, this.round, this.latest.reason, this.latest.started,
                { alias: this.alias, handsVisible: this.showHands, frames: this.leaderFrames, looks: this.looks }
            ));
            this.latest.encoded = { type: 'SPECTATE_STATE', snapshot };
        }
        return this.latest.encoded;
    }

    private flush(): void {
        clearTimeout(this.sendTimer);
        this.sendTimer = undefined;
        if (!this.children.hasChildren) return;
        const snapshot = this.getSnapshot();
        if (!snapshot || snapshot.snapshot === this.lastBroadcast) return;
        this.lastBroadcast = snapshot.snapshot;
        this.logSnapshotSize(snapshot);
        this.children.broadcast(snapshot);
    }

    private logSnapshotSize(message: StateMessage): void {
        if (!import.meta.env?.DEV) return;
        console.log('[Spectate] Snapshot:', new TextEncoder().encode(message.snapshot).byteLength, 'bytes');
    }
}
