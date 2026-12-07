import { PeerErrorType, type DataConnection } from 'peerjs';
import type { ClassType } from '../core/types';
import { createMatchPeer, PEER_TIMEOUT_MS } from './peerConfig';
import {
    championOf, parseHubMessage, parseTournamentId,
    type TournamentClientMessage, type TournamentSession, type TournamentView
} from './tournament';

const REJECT_MESSAGES = {
    full: '大会は満員です。',
    invalid: '大会の ID が違います。',
    started: '大会はもう始まっています。'
} as const;

/** 大会の参加者（参加用 ID）・大会の観戦者（観戦用 ID）。主催の Peer に 1 本つなぐ */
export class TournamentClient implements TournamentSession {
    private readonly peer = createMatchPeer();
    private conn?: DataConnection;
    private readonly listeners = new Set<() => void>();
    private view: TournamentView = { status: 'connecting', size: 4, showHands: false, entrants: [], me: null };
    private readonly timer: ReturnType<typeof setTimeout>;
    private closed = false;

    /** me があれば参加（参加用 ID）、無ければ観戦（観戦用 ID） */
    constructor(tournamentId: string, me?: { name: string; class: ClassType }) {
        const target = parseTournamentId(tournamentId);
        this.timer = setTimeout(() => this.fail('大会に接続できませんでした。'), PEER_TIMEOUT_MS);
        if (!target || (target.kind === 'entry') !== !!me) {
            this.peer.destroy();
            queueMicrotask(() => this.fail('大会の ID が違います。'));
            return;
        }
        this.peer.on('open', () => {
            if (this.closed || this.conn) return;
            const metadata = target.kind === 'entry' ? { role: 'entry', code: target.code } : { role: 'watch' };
            const conn = this.peer.connect(target.peerId, { reliable: true, metadata });
            if (!conn) {
                this.fail('大会に接続できませんでした。');
                return;
            }
            this.conn = conn;
            conn.on('open', () => {
                if (me) this.send({ type: 'T_HELLO', name: me.name, class: me.class });
            });
            conn.on('data', data => this.receive(data));
            conn.on('close', () => {
                if (this.view.status === 'finished') this.close();
                else this.fail(this.view.status === 'connecting' ? '大会に接続できませんでした。' : '主催との接続が切れました。大会は中止です。');
            });
            conn.on('error', () => conn.close());
        });
        this.peer.on('error', error => {
            console.warn('[Tournament] Peer error:', error);
            if (error.type === PeerErrorType.PeerUnavailable) this.fail('大会が見つかりませんでした。');
            else if (this.view.status === 'connecting') this.fail('通信サーバーに接続できませんでした。');
        });
    }

    getView = (): TournamentView => this.view;

    subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener);
        return () => { this.listeners.delete(listener); };
    };

    matchReady(match: number, invite: string, spectateId: string): void {
        this.send({ type: 'T_MATCH_READY', match, invite, spectateId });
    }

    matchResult(match: number, winner: string): void {
        this.send({ type: 'T_MATCH_RESULT', match, winner });
    }

    close(): void {
        if (this.closed) return;
        this.closed = true;
        clearTimeout(this.timer);
        this.conn?.close();
        this.peer.destroy();
        if (this.view.status !== 'finished') this.update({ status: 'closed' });
    }

    private send(message: TournamentClientMessage): void {
        try {
            if (this.conn?.open) this.conn.send(message);
        } catch (error) {
            console.warn('[Tournament] Send failed:', error);
        }
    }

    private update(patch: Partial<TournamentView>): void {
        this.view = { ...this.view, ...patch };
        for (const listener of this.listeners) listener();
    }

    private fail(message: string): void {
        if (this.closed) return;
        this.update({ error: message });
        this.close();
    }

    private receive(data: unknown): void {
        const message = parseHubMessage(data);
        if (!message || this.closed) return;
        switch (message.type) {
            case 'T_WELCOME':
                clearTimeout(this.timer);
                this.update({ me: message.you });
                break;
            case 'T_REJECT':
                this.fail(REJECT_MESSAGES[message.reason]);
                break;
            case 'T_LOBBY':
                if (this.view.status === 'connecting') this.update({ status: 'lobby' });
                this.update({ size: message.size, showHands: message.showHands, entrants: message.entrants });
                break;
            case 'T_BRACKET':
                if (message.bracket.size !== this.view.size) return;
                this.update({ bracket: message.bracket, status: championOf(message.bracket) ? 'finished' : 'running' });
                break;
            case 'T_MATCH_HOST':
                this.update({ order: { kind: 'host', match: message.match } });
                break;
            case 'T_MATCH_JOIN':
                this.update({ order: { kind: 'join', match: message.match, invite: message.invite } });
                break;
            case 'T_MATCH_WATCH':
                this.update({ order: { kind: 'watch', match: message.match, spectateId: message.spectateId } });
                break;
        }
    }
}
