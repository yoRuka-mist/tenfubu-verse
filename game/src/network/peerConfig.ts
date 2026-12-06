import Peer from 'peerjs';

export const PEER_TIMEOUT_MS = 15_000;
export const SIGNALING_RECOVERY_MS = 120_000;

export function createMatchPeer(): Peer {
    // Keep PeerJS's default ICE servers, including its TURN relays.
    return new Peer(randomHex(12), { debug: 1 });
}

export function reconnectDelay(attempt: number): number {
    return Math.min(500 * 2 ** attempt, 30_000);
}

export function randomHex(bytes: number): string {
    return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), value => value.toString(16).padStart(2, '0')).join('');
}

export function parseBattleInvite(invite: string): { peerId: string; code: string } | undefined {
    const match = /^([a-f0-9]{24})-([a-f0-9]{6})$/i.exec(invite.trim());
    if (match) return { peerId: match[1].toLowerCase(), code: match[2].toLowerCase() };
}
