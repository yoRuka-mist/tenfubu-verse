import { PeerErrorType, type DataConnection } from 'peerjs';
import { createMatchPeer, PEER_TIMEOUT_MS, reconnectDelay, SIGNALING_RECOVERY_MS } from './peerConfig';
import { safeSend, SPECTATOR_LINK_DEAD_MS, SPECTATOR_PING_MS, SpectatorChildren, type SpectatorMessage, type SpectatorStamp } from './SpectatorHub';
import {
    createSpectatorFxGate, sanitizeSpectatorSnapshot, SPECTATOR_CLASSES,
    type SpectatorFx, type SpectatorSnapshot
} from './spectatorSnapshot';
import { MAX_SPECTATORS, SPECTATOR_DEPTH, SPECTATOR_FANOUT, SPECTATOR_PROTOCOL } from './spectatorTree';

export type SpectatorStatus = 'connecting' | 'watching' | 'reconnecting' | 'full' | 'unavailable' | 'disconnected';
type Hello = Extract<SpectatorMessage, { type: 'SPECTATE_WELCOME' | 'SPECTATE_REDIRECT' | 'SPECTATE_FULL' }>;
type RelayMessage = Extract<SpectatorMessage, { type: 'SPECTATE_STATE' | 'SPECTATE_COUNT' }>;
const MAX_ATTEMPTS = 3;
// A viewer who was already watching retries by time, not by count: the host keeps listing the departed relay
// (and answers FULL) until its link check gives up (SPECTATOR_LINK_DEAD_MS + one ping period).
const RECONNECT_WINDOW_MS = 30_000;
const RECONNECT_MAX_DELAY_MS = 3_000;
const LINK_TIMEOUT_MS = 5_000;

interface SpectatorEvents {
    onStatus: (status: SpectatorStatus) => void;
    onSnapshot: (snapshot: SpectatorSnapshot) => void;
    onCount: (count: number) => void;
    onStamp: (stamp: SpectatorStamp) => void;
    /** 演出の出来事（無ければ受け取らない。今の観戦画面は使わない） */
    onFx?: (fx: SpectatorFx) => void;
}

export class SpectatorClient {
    private readonly peer = createMatchPeer();
    private parent?: DataConnection;
    private depth = SPECTATOR_DEPTH;
    private stopped = false;
    private watched = false;
    private started = false;
    private pending?: { target: string; cancel: () => void };
    private retryTimer?: ReturnType<typeof setTimeout>;
    private signalingTimer?: ReturnType<typeof setTimeout>;
    private signalingRetry?: ReturnType<typeof setTimeout>;
    private signalingAttempts = 0;
    private signalingEpoch = 0;
    private nextAttempt = 1;
    private joining = false;
    private heartbeat?: ReturnType<typeof setInterval>;
    private lastParentPing = 0;
    private reconnectSince = 0;
    private count?: RelayMessage;
    private snapshot?: RelayMessage;
    // 出来事の関所（数の上限・形・この試合の写しに出ていない別名を捨てる）
    private readonly fxGate = createSpectatorFxGate();
    private readonly children = new SpectatorChildren(
        () => this.depth,
        () => [this.snapshot, this.count].filter(message => message !== undefined),
        count => {
            const parent = this.parent;
            if (parent?.open && !safeSend(parent, { type: 'SPECTATE_BRANCH_SIZE', size: count + 1 }) && this.parent === parent) {
                this.reconnect();
            }
        }
    );

    constructor(private readonly roomId: string, private readonly events: SpectatorEvents) {
        this.signalingTimer = setTimeout(() => this.fail('unavailable'), PEER_TIMEOUT_MS);
        this.peer.on('open', () => {
            clearTimeout(this.signalingTimer);
            clearTimeout(this.signalingRetry);
            this.signalingTimer = undefined;
            this.signalingRetry = undefined;
            this.signalingAttempts = 0;
            if (this.stopped) return;
            this.started = true;
            this.resumeJoin();
        });
        this.peer.on('connection', conn => {
            if (conn.metadata?.role === 'spectator' && this.parent?.open && this.depth < SPECTATOR_DEPTH) {
                this.children.accept(conn);
            } else {
                conn.close();
            }
        });
        this.peer.on('error', error => {
            console.warn('[Spectate] Peer error:', error);
            const pending = this.pending;
            if (error.type === PeerErrorType.PeerUnavailable && pending &&
                error.message === `Could not connect to peer ${pending.target}`) {
                pending.cancel();
            }
        });
        document.addEventListener('visibilitychange', this.onVisibilityChange);
        this.peer.on('close', () => this.fail(this.watched ? 'disconnected' : 'unavailable'));
        this.peer.on('disconnected', () => {
            if (!this.started || this.stopped) return;
            this.signalingEpoch++;
            this.pending?.cancel();
            if (!this.parent) this.waitForSignaling();
            this.signalingRetry ??= setTimeout(() => {
                this.signalingRetry = undefined;
                if (this.peer.disconnected && !this.peer.destroyed) this.peer.reconnect();
            }, reconnectDelay(this.signalingAttempts++));
        });
    }

    close(): void {
        if (this.stopped) return;
        this.stopped = true;
        document.removeEventListener('visibilitychange', this.onVisibilityChange);
        clearTimeout(this.retryTimer);
        clearTimeout(this.signalingTimer);
        clearTimeout(this.signalingRetry);
        clearInterval(this.heartbeat);
        this.pending?.cancel();
        this.parent = undefined;
        this.children.close();
        this.peer.destroy();
    }

    // Background tabs throttle timers; check the links as soon as the tab is back.
    private onVisibilityChange = (): void => {
        if (document.visibilityState !== 'visible' || this.stopped || !this.started) return;
        if (this.peer.disconnected && !this.peer.destroyed) {
            this.peer.reconnect();
        } else if (this.parent && (!this.parent.open || Date.now() - this.lastParentPing >= SPECTATOR_LINK_DEAD_MS)) {
            this.reconnect();
        } else {
            this.resumeJoin();
        }
    };

    private fail(status: 'full' | 'unavailable' | 'disconnected'): void {
        if (this.stopped) return;
        this.close();
        this.events.onStatus(status);
    }

    private waitForSignaling(): void {
        this.signalingTimer ??= setTimeout(() => this.fail(this.watched ? 'disconnected' : 'unavailable'), SIGNALING_RECOVERY_MS);
    }

    private resumeJoin(): void {
        if (this.stopped || this.parent || this.joining || this.retryTimer !== undefined || !this.peer.open) return;
        this.joining = true;
        const epoch = this.signalingEpoch;
        void this.join(this.nextAttempt, epoch).catch(error => {
            console.warn('[Spectate] Could not open a spectator link', error);
            this.fail(this.watched ? 'disconnected' : 'unavailable');
        }).finally(() => {
            this.joining = false;
            this.resumeJoin();
        });
    }

    private async join(attempt: number, epoch: number): Promise<void> {
        const route = await this.connectTo(this.roomId, 1);
        if (this.stopped || epoch !== this.signalingEpoch || route?.type === 'SPECTATE_WELCOME') return;
        let full = route?.type === 'SPECTATE_FULL';
        if (full && !this.watched) {
            this.fail('full');
            return;
        }
        if (route?.type === 'SPECTATE_REDIRECT') {
            console.log('[Spectate] REDIRECT candidates:', route.candidates);
            const candidates = route.candidates.slice(0, SPECTATOR_FANOUT);
            let fullRelays = 0;
            for (const id of candidates) {
                if (this.stopped) return;
                if (typeof id !== 'string' || id === this.peer.id || id === this.roomId) continue;
                const hello = await this.connectTo(id, SPECTATOR_DEPTH);
                if (epoch !== this.signalingEpoch) return;
                if (hello?.type === 'SPECTATE_WELCOME') return;
                if (hello?.type === 'SPECTATE_REDIRECT' && hello.candidates.length === 0) fullRelays++;
            }
            full = candidates.length > 0 && fullRelays === candidates.length;
        }
        if (this.stopped) return;
        if (this.watched ? Date.now() - (this.reconnectSince ||= Date.now()) >= RECONNECT_WINDOW_MS : attempt >= MAX_ATTEMPTS) {
            this.fail(this.watched ? 'disconnected' : full ? 'full' : 'unavailable');
            return;
        }
        this.retryTimer = setTimeout(() => {
            this.retryTimer = undefined;
            this.nextAttempt = attempt + 1;
            this.resumeJoin();
        }, Math.min(reconnectDelay(attempt), this.watched ? RECONNECT_MAX_DELAY_MS : Infinity) + Math.random() * 250);
    }

    private connectTo(target: string, depth: number): Promise<Hello | undefined> {
        if (this.stopped || !this.peer.open) return Promise.resolve(undefined);
        const conn = this.peer.connect(target, { reliable: true, metadata: { role: 'spectator', protocol: SPECTATOR_PROTOCOL } });
        if (!conn) return Promise.resolve(undefined);

        return new Promise(resolve => {
            let settled = false;
            const finish = (hello?: Hello) => {
                if (settled) return;
                settled = true;
                clearTimeout(timeout);
                this.pending = undefined;
                if (hello?.type !== 'SPECTATE_WELCOME') conn.close();
                resolve(hello);
            };
            const cancel = () => finish();
            const timeout = setTimeout(cancel, LINK_TIMEOUT_MS);
            this.pending = { target, cancel };
            const lost = () => {
                if (this.parent === conn) this.reconnect();
                else cancel();
            };
            conn.on('close', lost);
            conn.on('error', () => {
                lost();
                conn.close();
            });
            conn.on('data', data => {
                if (this.stopped || !data || typeof data !== 'object') return;
                const message = data as SpectatorMessage;
                if (this.parent === conn) {
                    this.receive(message);
                } else if (!settled && message.type === 'SPECTATE_WELCOME' && message.depth === depth) {
                    this.parent = conn;
                    this.depth = depth;
                    this.watched = true;
                    this.lastParentPing = Date.now();
                    this.heartbeat = setInterval(() => {
                        if (this.parent !== conn) return;
                        if (!conn.open || Date.now() - this.lastParentPing >= SPECTATOR_LINK_DEAD_MS ||
                            !safeSend(conn, { type: 'SPECTATE_PING' })) {
                            if (this.parent === conn) this.reconnect();
                        }
                    }, SPECTATOR_PING_MS);
                    console.log('[Spectate] Parent connected:', target, 'depth:', depth);
                    this.events.onStatus('watching');
                    finish(message);
                } else if (!settled && (message.type === 'SPECTATE_FULL' ||
                    (message.type === 'SPECTATE_REDIRECT' && Array.isArray(message.candidates)))) {
                    finish(message);
                }
            });
        });
    }

    private reconnect(): void {
        clearTimeout(this.retryTimer);
        this.retryTimer = undefined;
        const parent = this.parent;
        this.parent = undefined;
        parent?.close();
        clearInterval(this.heartbeat);
        this.depth = SPECTATOR_DEPTH;
        this.children.close();
        this.snapshot = undefined;
        this.count = undefined;
        if (this.stopped) return;
        console.log('[Spectate] Parent left, reconnecting to room:', this.roomId);
        this.events.onStatus('reconnecting');
        this.events.onCount(0);
        this.nextAttempt = 1;
        this.reconnectSince = Date.now();
        if (!this.peer.open) this.waitForSignaling();
        this.retryTimer = setTimeout(() => {
            this.retryTimer = undefined;
            this.resumeJoin();
        }, 250 + Math.random() * 500);
    }

    private receive(message: SpectatorMessage): void {
        switch (message.type) {
            case 'SPECTATE_PING':
                this.lastParentPing = Date.now();
                return;
            case 'SPECTATE_STATE': {
                if (typeof message.snapshot !== 'string') return;
                try {
                    const snapshot = sanitizeSpectatorSnapshot(JSON.parse(message.snapshot));
                    if (!snapshot) return;
                    // Forward the clamped copy, not what the parent sent.
                    message = { type: 'SPECTATE_STATE', snapshot: JSON.stringify(snapshot) };
                    this.fxGate.remember(snapshot);
                    this.events.onSnapshot(snapshot);
                    this.snapshot = message;
                } catch (error) {
                    console.warn('[Spectate] Invalid snapshot:', error);
                    return;
                }
                break;
            }
            case 'SPECTATE_FX': {
                const fx = this.fxGate.accept(message.fx);
                if (!fx) return;
                message = { type: 'SPECTATE_FX', fx };
                this.events.onFx?.(fx);
                break;
            }
            case 'SPECTATE_COUNT':
                if (!Number.isInteger(message.count) || message.count < 0 || message.count > MAX_SPECTATORS) return;
                this.count = message;
                this.events.onCount(message.count);
                break;
            case 'SPECTATE_STAMP':
                if (!message.stamp || ![1, 2, 3, 4, 5, 6, 7, 8].includes(message.stamp.stampId) ||
                    !SPECTATOR_CLASSES.includes(message.stamp.playerClass) ||
                    !['p1', 'p2'].includes(message.stamp.playerId)) return;
                this.events.onStamp(message.stamp);
                break;
            default:
                return;
        }
        this.children.broadcast(message);
    }
}
