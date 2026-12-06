import type { NetworkMessage } from './types';

export class MessageInbox {
    private pending: NetworkMessage[] = [];
    private listener: ((message: NetworkMessage) => boolean) | null = null;

    receive(message: NetworkMessage): void {
        if (!this.listener?.(message)) this.pending.push(message);
    }

    subscribe(
        callback: (message: NetworkMessage) => void,
        accepts: (message: NetworkMessage) => boolean = () => true
    ): () => void {
        const listener = (message: NetworkMessage) => {
            if (!accepts(message)) return false;
            callback(message);
            return true;
        };
        this.listener = listener;

        const pending = this.pending;
        this.pending = [];
        for (const message of pending) this.receive(message);

        return () => {
            if (this.listener === listener) this.listener = null;
        };
    }

    // Drop queued messages but keep the listener (a new peer is about to take the seat).
    discardPending(): void {
        this.pending = [];
    }

    clear(): void {
        this.pending = [];
        this.listener = null;
    }
}
