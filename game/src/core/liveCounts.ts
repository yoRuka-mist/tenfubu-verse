// ホームに出す人数の数え方。Node の scripts/check-*.mjs からも読むので、実行時の依存は持たない

/** ランダムマッチの待ち受けは、登録から 5 分で古い扱いになる */
export const WAITING_ENTRY_MAX_AGE_MS = 5 * 60 * 1000;

export interface WaitingCounts { casual: number; ranked: number }

const countFresh = (list: unknown, now: number): number =>
    Object.values((list ?? {}) as Record<string, { timestamp?: unknown } | null>)
        .filter(entry => typeof entry?.timestamp === 'number' && now - entry.timestamp < WAITING_ENTRY_MAX_AGE_MS).length;

/** データベースの matchmaking の中身 → 待っている人数。切断で消え残った古い登録は数えない */
export const countWaiting = (value: unknown, now: number): WaitingCounts => {
    const lists = (value ?? {}) as { casual?: unknown; ranked?: unknown };
    return { casual: countFresh(lists.casual, now), ranked: countFresh(lists.ranked, now) };
};
