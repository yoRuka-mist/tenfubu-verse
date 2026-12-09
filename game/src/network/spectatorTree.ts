export const SPECTATOR_FANOUT = 4;
export const SPECTATOR_DEPTH = 2;
export const MAX_SPECTATORS = SPECTATOR_FANOUT + SPECTATOR_FANOUT ** SPECTATOR_DEPTH;

// 観戦の版。接続の metadata.protocol で伝える（古い版は印が無い = 1）。
// 2: 墓地の枚数（graveyardCount）・山札切れ（deckout）を写しに載せる。古い版は中継すると落とすので中継役にしない
export const SPECTATOR_PROTOCOL = 2;

export function spectatorProtocolOf(metadata: unknown): number {
    const protocol = (metadata as { protocol?: unknown } | null | undefined)?.protocol;
    return typeof protocol === 'number' && Number.isInteger(protocol) && protocol >= 1 ? protocol : 1;
}

interface Branch {
    peerId: string;
    size: number;
    /** 中継役になれる（今の版）。false の枝（古い版）は葉としてだけ数え、振り分け先にしない */
    relay?: boolean;
}

export function countSpectators(branches: readonly Branch[]): number {
    return branches.reduce((total, branch) => total + branch.size, 0);
}

export function placeSpectator(depth: number, branches: readonly Branch[]):
    { kind: 'accept' } | { kind: 'full' } | { kind: 'redirect'; candidates: string[] } {
    if (depth < SPECTATOR_DEPTH && branches.length < SPECTATOR_FANOUT) {
        return { kind: 'accept' };
    }
    // 振り分け先は中継役になれる（今の版の）枝で、まだ空きがある物だけ
    const relays = branches.filter(branch => branch.relay !== false && branch.size < 1 + SPECTATOR_FANOUT);
    if (depth === 0 && (countSpectators(branches) >= MAX_SPECTATORS || relays.length === 0)) {
        return { kind: 'full' };
    }
    // Only the host redirects to other branches. A full relay tells the viewer to try
    // the remaining host-supplied candidates, keeping the tree two levels deep.
    const candidates = depth === 0
        ? [...relays].sort((a, b) => a.size - b.size).map(branch => branch.peerId)
        : [];
    return { kind: 'redirect', candidates };
}
