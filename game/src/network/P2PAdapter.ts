import { PeerErrorType, type DataConnection } from 'peerjs';
import type Peer from 'peerjs';
import { MessageInbox } from './MessageInbox';
import { createMatchPeer, parseBattleInvite, PEER_TIMEOUT_MS, randomHex, reconnectDelay, SIGNALING_RECOVERY_MS } from './peerConfig';
import { SpectatorHub } from './SpectatorHub';
import { MAX_SPECTATORS } from './spectatorTree';
import type { NetworkAdapter, NetworkMessage } from './types';

export class P2PAdapter implements NetworkAdapter {
    public isHost = false;
    private peer: Peer | null = null;
    private conn: DataConnection | null = null;
    private readonly inbox = new MessageInbox();
    private connectionCallback: (() => void) | null = null;
    private closeCallback: (() => void) | null = null;
    private errorCallback: ((error: Error) => void) | null = null;
    private rejectConnection: ((error: Error) => void) | null = null;
    private closedBeforeListener = false;
    private connectionTimer?: ReturnType<typeof setTimeout>;
    private signalingTimer?: ReturnType<typeof setTimeout>;
    private reconnectTimer?: ReturnType<typeof setTimeout>;
    private reconnectAttempts = 0;
    private accepted = false;
    private battleCode?: string;
    public spectatorHub?: SpectatorHub;
    // 部屋の設定「観戦者に手札を見せる」。ホストはロビーで決め、ゲストは CLASS_INFO で知る
    public spectatorHandsVisible = false;
    private spectatorCount = 0;
    private readonly spectatorCountListeners = new Set<() => void>();

    constructor(private readonly allowSpectators = false) {}

    async connect(targetId?: string): Promise<string> {
        this.isHost = targetId === undefined;
        const invite = targetId === undefined ? undefined : parseBattleInvite(targetId);
        if (!this.isHost && !invite) throw new Error('対戦用IDを入力してください。');
        if (this.isHost) this.battleCode = randomHex(3);
        const peer = createMatchPeer();
        this.peer = peer;
        if (this.isHost && this.allowSpectators) {
            this.spectatorHub = new SpectatorHub(count => {
                this.setSpectatorCount(count);
                this.send({ type: 'SPECTATE_COUNT', count });
            });
            this.spectatorHub.setShowHands(this.spectatorHandsVisible);
        }
        document.addEventListener('visibilitychange', this.onVisibilityChange);

        return new Promise((resolve, reject) => {
            this.rejectConnection = reject;
            this.startConnectionTimer('接続に時間がかかりすぎました。');

            peer.on('open', (id) => {
                if (this.peer !== peer) return;
                clearTimeout(this.signalingTimer);
                this.signalingTimer = undefined;
                clearTimeout(this.reconnectTimer);
                this.reconnectTimer = undefined;
                this.reconnectAttempts = 0;
                if (!this.rejectConnection || this.conn) return;

                if (this.isHost) {
                    clearTimeout(this.connectionTimer);
                    this.rejectConnection = null;
                    resolve(id);
                } else if (invite) {
                    const conn = peer.connect(invite.peerId, { reliable: true, metadata: { role: 'player', code: invite.code } });
                    if (conn) this.setupConnection(conn, () => resolve(id));
                    else this.fail('ルームへの接続を開始できませんでした。');
                }
            });

            peer.on('connection', (conn) => {
                const role = conn.metadata?.role;
                if (this.peer === peer && role === 'spectator' && this.spectatorHub) {
                    this.spectatorHub.accept(conn);
                    return;
                }
                if (this.peer !== peer || !this.isHost || role !== 'player') {
                    conn.close();
                    return;
                }
                if (this.conn || conn.metadata.code !== this.battleCode) {
                    const reason = conn.metadata.code !== this.battleCode ? 'invalid' : 'full';
                    const timeout = setTimeout(() => conn.close(), PEER_TIMEOUT_MS);
                    conn.on('close', () => clearTimeout(timeout));
                    conn.on('error', () => { clearTimeout(timeout); conn.close(); });
                    conn.once('open', () => {
                        conn.send({ type: 'ROOM_REJECT', reason });
                        conn.close({ flush: true });
                    });
                    return;
                }
                this.startConnectionTimer('対戦相手との接続に時間がかかりすぎました。');
                this.setupConnection(conn);
            });

            peer.on('error', (error) => {
                if (this.peer !== peer) return;
                console.warn('[P2PAdapter] Peer error:', error);
                if (this.accepted) return;
                if (this.isHost) {
                    if (error.type === PeerErrorType.WebRTC || error.type === PeerErrorType.PeerUnavailable ||
                        error.type === PeerErrorType.Disconnected) return;
                    if (!this.rejectConnection && (error.type === PeerErrorType.Network ||
                        error.type === PeerErrorType.SocketError || error.type === PeerErrorType.SocketClosed)) return;
                }
                this.fail(error.type === PeerErrorType.PeerUnavailable
                    ? 'ルームが見つかりませんでした。ルームIDと相手の待機状況を確認してください。'
                    : '通信サーバーに接続できませんでした。');
            });

            peer.on('disconnected', () => {
                if (this.peer !== peer || peer.destroyed) return;
                if (!this.isHost || this.rejectConnection) {
                    if (!this.isConnected()) this.fail('通信サーバーとの接続が切れました。');
                    return;
                }
                this.waitForSignaling();
                this.scheduleReconnect();
            });
        });
    }

    private onVisibilityChange = () => {
        if (document.visibilityState !== 'visible' || !this.isHost) return;
        if (this.peer && !this.peer.open && !this.rejectConnection) this.waitForSignaling();
        // Back on screen: do not wait out a long backoff (up to 30 s) that was booked while hidden.
        if (this.peer?.disconnected && !this.peer.destroyed) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = undefined;
            this.reconnectAttempts = 0;
            this.peer.reconnect();
        }
    };

    private waitForSignaling(): void {
        if (this.accepted || this.signalingTimer !== undefined) return;
        this.signalingTimer = setTimeout(() => {
            this.signalingTimer = undefined;
            if (!this.peer?.open && !this.accepted) {
                this.fail('通信サーバーに再接続できませんでした。');
            }
        }, SIGNALING_RECOVERY_MS);
    }

    private scheduleReconnect(): void {
        const peer = this.peer;
        if (!this.isHost || !peer?.disconnected || peer.destroyed || this.reconnectTimer !== undefined) return;
        this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = undefined;
            if (this.peer === peer && peer.disconnected && !peer.destroyed) peer.reconnect();
        }, reconnectDelay(this.reconnectAttempts++));
    }

    private startConnectionTimer(message: string): void {
        clearTimeout(this.connectionTimer);
        this.connectionTimer = setTimeout(() => this.connectionFailed(message), PEER_TIMEOUT_MS);
    }

    private connectionFailed(message: string): void {
        if (!this.isHost || this.rejectConnection || !this.conn) {
            this.fail(message);
            return;
        }
        clearTimeout(this.connectionTimer);
        const conn = this.conn;
        this.conn = null;
        this.accepted = false;
        conn.close();
    }

    setSpectatorHandsVisible(visible: boolean): void {
        this.spectatorHandsVisible = visible;
        this.spectatorHub?.setShowHands(visible);
    }

    getBattleInvite(peerId: string): string {
        return `${peerId}-${this.battleCode}`;
    }

    private setupConnection(conn: DataConnection, resolve?: () => void): void {
        this.conn = conn;
        const accept = () => {
            this.accepted = true;
            clearTimeout(this.connectionTimer);
            this.rejectConnection = null;
            resolve?.();
            this.connectionCallback?.();
            if (this.isHost && this.spectatorCount > 0) {
                this.send({ type: 'SPECTATE_COUNT', count: this.spectatorCount });
            }
        };
        conn.on('open', () => {
            if (this.conn !== conn || !this.isHost) return;
            conn.send({ type: 'ROOM_ACCEPT' });
            accept();
        });
        conn.on('data', (data) => {
            if (this.conn !== conn) return;
            const message = data as NetworkMessage;
            if (!this.accepted) {
                if (message?.type === 'ROOM_ACCEPT' && !this.isHost) accept();
                if (message?.type === 'ROOM_REJECT' && !this.isHost) {
                    this.fail(message.reason === 'full' ? '対戦席は埋まっています。' : '対戦用IDが違います。');
                }
                return;
            }
            if (message?.type === 'SPECTATE_COUNT') {
                if (!this.isHost && Number.isInteger(message.count) &&
                    message.count >= 0 && message.count <= MAX_SPECTATORS) {
                    this.setSpectatorCount(message.count);
                }
                return;
            }
            this.inbox.receive(message);
        });
        conn.on('close', () => {
            if (this.conn !== conn) return;
            if (!this.accepted) {
                this.connectionFailed('接続が完了する前に通信が切れました。');
                return;
            }
            if (this.closeCallback) this.closeCallback();
            else this.closedBeforeListener = true;
        });
        conn.on('error', (error) => {
            console.warn('[P2PAdapter] Data connection error:', error);
            if (this.conn === conn && !this.accepted) this.connectionFailed('対戦相手に接続できませんでした。');
        });
    }

    private fail(message: string): void {
        const reject = this.rejectConnection;
        const onError = this.errorCallback;
        const error = new Error(message);
        this.rejectConnection = null;
        this.disconnect();
        if (reject) reject(error);
        else onError?.(error);
    }

    onConnection(callback: (() => void) | null): void {
        this.connectionCallback = callback;
        if (this.isConnected()) callback?.();
    }

    onError(callback: ((error: Error) => void) | null): void {
        this.errorCallback = callback;
    }

    onClose(callback: () => void): () => void {
        this.closeCallback = callback;
        if (this.closedBeforeListener) {
            this.closedBeforeListener = false;
            callback();
        }
        return () => {
            if (this.closeCallback === callback) this.closeCallback = null;
        };
    }

    isConnected(): boolean {
        return this.accepted && this.conn?.open === true;
    }

    getSpectatorCount = (): number => this.spectatorCount;

    subscribeSpectatorCount = (listener: () => void): (() => void) => {
        this.spectatorCountListeners.add(listener);
        return () => this.spectatorCountListeners.delete(listener);
    };

    private setSpectatorCount(count: number): void {
        if (this.spectatorCount === count) return;
        this.spectatorCount = count;
        for (const listener of this.spectatorCountListeners) listener();
    }

    send(message: NetworkMessage): void {
        if (this.conn?.open) this.conn.send(message);
    }

    onMessage(callback: (msg: NetworkMessage) => void, accepts?: (msg: NetworkMessage) => boolean): () => void {
        return this.inbox.subscribe(callback, accepts);
    }

    // Host lobby: the opponent left before the game screen took over. Free only the player seat;
    // the room ID, the signaling link and the spectators stay, so the host goes back to waiting.
    releaseOpponent(): void {
        if (!this.isHost) return;
        clearTimeout(this.connectionTimer);
        const conn = this.conn;
        this.conn = null;
        this.accepted = false;
        this.closedBeforeListener = false;
        this.inbox.discardPending();
        conn?.close();
    }

    disconnect(): void {
        clearTimeout(this.connectionTimer);
        clearTimeout(this.signalingTimer);
        clearTimeout(this.reconnectTimer);
        this.signalingTimer = undefined;
        this.reconnectTimer = undefined;
        this.reconnectAttempts = 0;
        this.accepted = false;
        document.removeEventListener('visibilitychange', this.onVisibilityChange);
        const peer = this.peer;
        this.peer = null;
        this.conn = null;
        this.spectatorHub?.close();
        this.spectatorHub = undefined;
        this.setSpectatorCount(0);
        this.inbox.clear();
        this.connectionCallback = null;
        this.closeCallback = null;
        this.errorCallback = null;
        this.closedBeforeListener = false;
        const reject = this.rejectConnection;
        this.rejectConnection = null;
        reject?.(new Error('接続をキャンセルしました。'));
        peer?.destroy();
    }
}
