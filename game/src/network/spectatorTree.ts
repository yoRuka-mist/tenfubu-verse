export const SPECTATOR_FANOUT = 4;
export const SPECTATOR_DEPTH = 2;
export const MAX_SPECTATORS = SPECTATOR_FANOUT + SPECTATOR_FANOUT ** SPECTATOR_DEPTH;

interface Branch {
    peerId: string;
    size: number;
}

export function countSpectators(branches: readonly Branch[]): number {
    return branches.reduce((total, branch) => total + branch.size, 0);
}

export function placeSpectator(depth: number, branches: readonly Branch[]):
    { kind: 'accept' } | { kind: 'full' } | { kind: 'redirect'; candidates: string[] } {
    if (depth < SPECTATOR_DEPTH && branches.length < SPECTATOR_FANOUT) {
        return { kind: 'accept' };
    }
    if (depth === 0 && countSpectators(branches) >= MAX_SPECTATORS) {
        return { kind: 'full' };
    }
    // Only the host redirects to other branches. A full relay tells the viewer to try
    // the remaining host-supplied candidates, keeping the tree two levels deep.
    const candidates = depth === 0
        ? [...branches].sort((a, b) => a.size - b.size).map(branch => branch.peerId)
        : [];
    return { kind: 'redirect', candidates };
}
