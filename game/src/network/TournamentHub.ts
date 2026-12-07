import { PeerErrorType, type DataConnection } from 'peerjs';
import type Peer from 'peerjs';
import type { ClassType } from '../core/types';
import { createMatchPeer, PEER_TIMEOUT_MS, randomHex, reconnectDelay } from './peerConfig';
import {
    BRACKET_SHOW_MS, championOf, cleanName, createBracket, createTournamentIds, judgeReport, nextMatch,
    parseClientMessage, recordWinner, RESULT_SHOW_MS, withdraw,
    type Bracket, type TournamentHubMessage, type TournamentOrder,
    type TournamentSession, type TournamentSize, type TournamentView
} from './tournament';

// 全員そろってから表を出すまで・表の左の選手が部屋を作るまで・右の選手の「勝ち」の報告で左を待つ長さ
const START_DELAY_MS = 1_500;
const READY_TIMEOUT_MS = 60_000;
const REPORT_WAIT_MS = 20_000;
const HOST_ID = 'e0';

function send(conn: DataConnection, message: TournamentHubMessage): void {
    try {
        if (conn.open) conn.send(message);
    } catch (error) {
        console.warn('[Tournament] Send failed:', conn.peer, error);
    }
}

/**
 * 大会の主催。主催の Peer を中心に、参加者（entry）と大会の観戦者（watch）がつなぐ星形。
 * 主催も参加者の 1 人（ID は e0）。1 試合は今のルームマッチ（表の左の選手がホスト）をそのまま使う
 */
export class TournamentHub implements TournamentSession {
    private peer: Peer | null = null;
    private readonly code = randomHex(3);
    private readonly entries = new Map<string, DataConnection>();
    private readonly watchers = new Set<DataConnection>();
    private readonly listeners = new Set<() => void>();
    private view: TournamentView;
    private nextId = 1;
    private current?: { match: number; invite?: string; spectateId?: string; claim?: string };
    private timers = new Set<ReturnType<typeof setTimeout>>();
    private readyTimer?: ReturnType<typeof setTimeout>;
    private claimTimer?: ReturnType<typeof setTimeout>;
    private reconnectAttempts = 0;
    private closed = false;

    constructor(size: TournamentSize, showHands: boolean, name: string, playerClass: ClassType) {
        this.view = {
            status: 'connecting', size, showHands, me: HOST_ID,
            entrants: [{ id: HOST_ID, name: cleanName(name), class: playerClass }]
        };
        const peer = createMatchPeer();
        this.peer = peer;
        const openTimer = this.later(() => this.fail('通信サーバーに接続できませんでした。'), PEER_TIMEOUT_MS);
        peer.on('open', id => {
            if (this.peer !== peer) return;
            this.reconnectAttempts = 0;
            if (this.view.status !== 'connecting') return;
            this.clear(openTimer);
            this.update({ status: 'lobby', ids: createTournamentIds(id, this.code) });
        });
        peer.on('connection', conn => this.accept(conn));
        peer.on('error', error => {
            if (this.peer !== peer) return;
            console.warn('[Tournament] Peer error:', error);
            if (this.view.status === 'connecting') this.fail('通信サーバーに接続できませんでした。');
            else if (error.type === PeerErrorType.Network || error.type === PeerErrorType.SocketClosed) this.reconnectLater();
        });
        // 通信サーバーから切れても、つないだ人との接続は残る。つなぎ直して新しい人を受けられるようにする
        peer.on('disconnected', () => this.reconnectLater());
    }

    getView = (): TournamentView => this.view;

    subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener);
        return () => { this.listeners.delete(listener); };
    };

    matchReady(match: number, invite: string, spectateId: string): void {
        this.onReady(HOST_ID, match, invite, spectateId);
    }

    matchResult(match: number, winner: string): void {
        this.onResult(HOST_ID, match, winner);
    }

    close(): void {
        if (this.closed) return;
        this.closed = true;
        for (const timer of this.timers) clearTimeout(timer);
        this.timers.clear();
        for (const conn of [...this.entries.values(), ...this.watchers]) conn.close();
        this.entries.clear();
        this.watchers.clear();
        const peer = this.peer;
        this.peer = null;
        peer?.destroy();
        if (this.view.status !== 'finished') this.update({ status: 'closed' });
    }

    private update(patch: Partial<TournamentView>): void {
        this.view = { ...this.view, ...patch };
        for (const listener of this.listeners) listener();
    }

    private later(task: () => void, ms: number): ReturnType<typeof setTimeout> {
        const timer = setTimeout(() => {
            this.timers.delete(timer);
            if (!this.closed) task();
        }, ms);
        this.timers.add(timer);
        return timer;
    }

    private clear(timer: ReturnType<typeof setTimeout> | undefined): void {
        if (timer === undefined) return;
        clearTimeout(timer);
        this.timers.delete(timer);
    }

    private fail(message: string): void {
        if (this.closed) return;
        this.update({ error: message });
        this.close();
    }

    private reconnectLater(): void {
        const peer = this.peer;
        if (!peer || peer.destroyed || !peer.disconnected) return;
        this.later(() => {
            if (this.peer === peer && peer.disconnected && !peer.destroyed) peer.reconnect();
        }, reconnectDelay(this.reconnectAttempts++));
    }

    private broadcast(message: TournamentHubMessage): void {
        for (const conn of [...this.entries.values(), ...this.watchers]) send(conn, message);
    }

    private lobbyMessage(): TournamentHubMessage {
        return { type: 'T_LOBBY', size: this.view.size, showHands: this.view.showHands, entrants: this.view.entrants };
    }

    private watchOrder(): Extract<TournamentOrder, { kind: 'watch' }> | undefined {
        const current = this.current;
        if (current?.spectateId === undefined) return;
        return { kind: 'watch', match: current.match, spectateId: current.spectateId };
    }

    private accept(conn: DataConnection): void {
        const role = conn.metadata?.role;
        const reject = (reason: 'full' | 'invalid' | 'started') => {
            const timeout = setTimeout(() => conn.close(), PEER_TIMEOUT_MS);
            conn.on('close', () => clearTimeout(timeout));
            conn.once('open', () => {
                send(conn, { type: 'T_REJECT', reason });
                conn.close({ flush: true });
            });
        };
        if (this.closed || this.view.status === 'connecting') {
            conn.close();
            return;
        }
        if (role === 'watch') {
            this.acceptWatcher(conn);
            return;
        }
        if (role !== 'entry' || conn.metadata?.code !== this.code) return reject('invalid');
        if (this.view.status !== 'lobby') return reject('started');
        if (this.view.entrants.length >= this.view.size) return reject('full');

        let id: string | undefined;
        const helloTimer = this.later(() => { if (!id) conn.close(); }, PEER_TIMEOUT_MS);
        conn.on('data', data => {
            const message = parseClientMessage(data);
            if (!message) return;
            if (!id) {
                if (message.type !== 'T_HELLO') return;
                // 待つ間に埋まった・始まった
                if (this.view.status !== 'lobby' || this.view.entrants.length >= this.view.size) {
                    send(conn, { type: 'T_REJECT', reason: this.view.status === 'lobby' ? 'full' : 'started' });
                    conn.close({ flush: true });
                    return;
                }
                this.clear(helloTimer);
                id = `e${this.nextId++}`;
                this.entries.set(id, conn);
                send(conn, { type: 'T_WELCOME', you: id });
                this.update({ entrants: [...this.view.entrants, { id, name: message.name, class: message.class }] });
                this.broadcast(this.lobbyMessage());
                if (this.view.entrants.length === this.view.size) this.later(() => this.start(), START_DELAY_MS);
                return;
            }
            if (message.type === 'T_MATCH_READY') this.onReady(id, message.match, message.invite, message.spectateId);
            else if (message.type === 'T_MATCH_RESULT') this.onResult(id, message.match, message.winner);
        });
        conn.on('close', () => {
            this.clear(helloTimer);
            if (id && this.entries.get(id) === conn) this.leave(id);
        });
        conn.on('error', () => conn.close());
    }

    private acceptWatcher(conn: DataConnection): void {
        conn.on('open', () => {
            if (this.closed) return;
            this.watchers.add(conn);
            send(conn, { type: 'T_WELCOME', you: null });
            send(conn, this.lobbyMessage());
            if (this.view.bracket) send(conn, { type: 'T_BRACKET', bracket: this.view.bracket });
            const watch = this.watchOrder();
            if (watch) send(conn, { type: 'T_MATCH_WATCH', match: watch.match, spectateId: watch.spectateId });
        });
        conn.on('close', () => { this.watchers.delete(conn); });
        conn.on('error', () => conn.close());
    }

    private leave(id: string): void {
        this.entries.delete(id);
        if (this.view.status === 'lobby') {
            this.update({ entrants: this.view.entrants.filter(e => e.id !== id) });
            this.broadcast(this.lobbyMessage());
            return;
        }
        if (this.view.status === 'running' && this.view.bracket) this.applyBracket(withdraw(this.view.bracket, id));
    }

    private start(): void {
        if (this.view.status !== 'lobby' || this.view.entrants.length !== this.view.size) return;
        const bracket = createBracket(this.view.entrants);
        this.update({ status: 'running', bracket });
        this.broadcast({ type: 'T_BRACKET', bracket });
        this.later(() => this.startNext(), BRACKET_SHOW_MS);
    }

    private startNext(): void {
        const bracket = this.view.bracket;
        if (!bracket || this.view.status !== 'running' || this.current) return;
        const match = nextMatch(bracket);
        if (match === undefined) {
            if (championOf(bracket)) this.update({ status: 'finished' });
            return;
        }
        this.current = { match };
        const left = bracket.matches[match].a!;
        this.readyTimer = this.later(() => {
            // 部屋ができないまま: 左の選手の不戦敗（大会を止めない）
            if (this.current?.match === match && this.current.invite === undefined) {
                this.finish(match, bracket.matches[match].b!, true);
            }
        }, READY_TIMEOUT_MS);
        this.order(left, { kind: 'host', match });
    }

    private order(id: string, order: TournamentOrder): void {
        if (id === HOST_ID) {
            this.update({ order });
            return;
        }
        const conn = this.entries.get(id);
        if (!conn) return;
        if (order.kind === 'host') send(conn, { type: 'T_MATCH_HOST', match: order.match });
        else if (order.kind === 'join') send(conn, { type: 'T_MATCH_JOIN', match: order.match, invite: order.invite });
        else send(conn, { type: 'T_MATCH_WATCH', match: order.match, spectateId: order.spectateId });
    }

    private onReady(from: string, match: number, invite: string, spectateId: string): void {
        const current = this.current;
        const bracket = this.view.bracket;
        if (!bracket || current?.match !== match || bracket.matches[match].a !== from) return;
        // 部屋を作り直した（通信の失敗からのやり直し）時も、新しい ID を配り直す
        current.invite = invite;
        current.spectateId = spectateId;
        this.clear(this.readyTimer);
        const { a, b } = bracket.matches[match];
        this.order(b!, { kind: 'join', match, invite });
        const watch = this.watchOrder()!;
        for (const entrant of this.view.entrants) {
            if (entrant.id !== a && entrant.id !== b && !bracket.withdrawn.includes(entrant.id)) this.order(entrant.id, watch);
        }
        for (const conn of this.watchers) send(conn, { type: 'T_MATCH_WATCH', match, spectateId });
    }

    private onResult(from: string, match: number, winner: string): void {
        const bracket = this.view.bracket;
        const current = this.current;
        if (!bracket || current?.match !== match) return;
        const left = bracket.matches[match].a;
        const leftPresent = left === HOST_ID || (left !== null && this.entries.has(left));
        const verdict = judgeReport(bracket.matches[match], from, winner, leftPresent);
        if (verdict === 'accept') {
            this.finish(match, winner, false);
        } else if (verdict === 'wait' && current.claim === undefined) {
            // 右の選手の「勝ち」: 左の報告を待つ。来なければ右の報告で決める
            current.claim = winner;
            this.claimTimer = this.later(() => {
                if (this.current === current) this.finish(match, winner, false);
            }, REPORT_WAIT_MS);
        }
    }

    private finish(match: number, winner: string, walkover: boolean): void {
        const bracket = this.view.bracket;
        if (!bracket) return;
        this.applyBracket(recordWinner(bracket, match, winner, walkover));
    }

    /** 表を変えて配る。今の試合が決まっていれば（決着・不戦勝）、結果を見せてから次の試合へ */
    private applyBracket(bracket: Bracket): void {
        if (bracket === this.view.bracket) return;
        this.update({ bracket });
        this.broadcast({ type: 'T_BRACKET', bracket });
        const current = this.current;
        if (current && bracket.matches[current.match].winner !== null) {
            this.current = undefined;
            this.clear(this.readyTimer);
            this.clear(this.claimTimer);
            // 試合が始まる前に決まった（不戦勝）なら見せる物がないので、表だけ見せる
            const wait = current.invite !== undefined ? RESULT_SHOW_MS + BRACKET_SHOW_MS : BRACKET_SHOW_MS;
            this.later(() => this.startNext(), championOf(bracket) ? 0 : wait);
        } else if (!current && championOf(bracket)) {
            this.update({ status: 'finished' });
        }
    }
}

