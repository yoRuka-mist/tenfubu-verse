import Peer, { DataConnection } from 'peerjs';
import { NetworkAdapter, NetworkMessage } from './types';
import { MessageInbox } from './MessageInbox';

/**
 * 外部で用意したPeerとDataConnectionを使い、チャネルが開く前から受信を準備する。
 */
export class PeerJSAdapter implements NetworkAdapter {
    private peer: Peer;
    private conn: DataConnection;
    public isHost: boolean = false;
    private readonly inbox = new MessageInbox();
    private closeCallback: (() => void) | null = null;
    private closedBeforeListener = false;
    private disposed = false;

    constructor(peer: Peer, conn: DataConnection, isHost: boolean = false) {
        this.peer = peer;
        this.conn = conn;
        this.isHost = isHost;

        // Setup connection event handlers
        conn.on('data', (data) => {
            if (!this.disposed) this.inbox.receive(data as NetworkMessage);
        });

        conn.on('close', () => {
            if (this.disposed) return;
            if (this.closeCallback) {
                this.closeCallback();
            } else {
                this.closedBeforeListener = true;
            }
        });

        conn.on('error', (err) => console.error('[PeerJSAdapter] Connection Error:', err));
    }

    async connect(_targetId?: string): Promise<string> {
        // The caller owns signaling and DataConnection setup.
        return this.peer.id;
    }

    onConnection(callback: () => void): void {
        if (this.conn.open) callback();
        else this.conn.once('open', callback);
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
        return this.conn !== null && this.conn.open;
    }

    send(message: NetworkMessage): void {
        if (this.conn && this.conn.open) {
            this.conn.send(message);
        } else {
            console.warn('[PeerJSAdapter] Connection not open, cannot send message');
        }
    }

    onMessage(callback: (msg: NetworkMessage) => void, accepts?: (msg: NetworkMessage) => boolean): () => void {
        return this.inbox.subscribe(callback, accepts);
    }

    disconnect(): void {
        this.disposed = true;
        this.inbox.clear();
        this.closeCallback = null;
        this.closedBeforeListener = false;
        this.conn?.close();
        this.peer?.destroy();
    }
}
