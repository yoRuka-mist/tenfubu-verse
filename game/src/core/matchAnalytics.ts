// デッキタイプ別の使用率・勝率・先攻/後攻勝率・対面別勝率マトリクスの純粋集計ロジック
// Node の scripts/check-*.mjs から直接読み込まれるため、実行時 import は拡張子付きにすること
import type { ClassType, MatchFinishReason } from './types';

export const ANALYTICS_CLASSES: readonly ClassType[] = ['SENKA', 'AJA', 'YORUKA', 'TSUBUMARU', 'GENEI'];
export const EARLY_SURRENDER_MAX_TURN = 5;
export type MatchRecordGameMode = 'RANKED_MATCH' | 'CASUAL_MATCH' | 'ROOM_MATCH';
export type AnalyticsModeFilter = 'ALL' | MatchRecordGameMode;
export type AnalyticsFinishReason = MatchFinishReason;

export interface RoomMatchRecordPayload {
    gameMode: 'ROOM_MATCH';
    myPlayerId: string;
    myPlayerName: string;
    myPlayerClass: ClassType;
    myRatingBefore: number;
    myRatingAfter: number;
    myIsFirst: boolean;
    opponentPlayerId: string;
    opponentPlayerName: string;
    opponentPlayerClass: ClassType;
    opponentRatingBefore: number;
    opponentRatingAfter: number;
    winnerId: string;
    winnerSide: 'player1' | 'player2';
    turnCount?: number;
    finishReason?: AnalyticsFinishReason;
}

/** ルームマッチ（HOST側のみ保存・全体集計用）の対戦履歴ペイロードを組み立てる。ゲストUIDはなりすまし防止のため空文字固定 */
export const buildRoomMatchRecordParams = (input: {
    hostPlayerId: string | null | undefined;
    hostPlayerName: string;
    hostPlayerClass: ClassType;
    guestPlayerName: string;
    guestPlayerClass: ClassType;
    hostIsFirst: boolean;
    winnerSeat: 'p1' | 'p2' | null | undefined;
    hostSeat: 'p1' | 'p2';
    turnCount?: number;
    finishReason?: AnalyticsFinishReason;
}): RoomMatchRecordPayload | null => {
    const hostId = typeof input.hostPlayerId === 'string' ? input.hostPlayerId.trim() : '';
    if (!hostId) return null;
    if (input.winnerSeat !== 'p1' && input.winnerSeat !== 'p2') return null;
    const hostWon = input.winnerSeat === input.hostSeat;
    const winnerSide: 'player1' | 'player2' = hostWon ? 'player1' : 'player2';
    return {
        gameMode: 'ROOM_MATCH',
        myPlayerId: hostId,
        myPlayerName: input.hostPlayerName.trim() || 'プレイヤー',
        myPlayerClass: input.hostPlayerClass,
        myRatingBefore: 0,
        myRatingAfter: 0,
        myIsFirst: input.hostIsFirst,
        opponentPlayerId: '',
        opponentPlayerName: input.guestPlayerName.trim() || '対戦相手',
        opponentPlayerClass: input.guestPlayerClass,
        opponentRatingBefore: 0,
        opponentRatingAfter: 0,
        winnerId: hostWon ? hostId : '',
        winnerSide,
        turnCount: input.turnCount,
        finishReason: input.finishReason,
    };
};

export interface MatchupStats {
    opponent: ClassType;
    isMirror: boolean;
    wins: number;
    losses: number;
    games: number;
    winRate: number | null;
    firstWins: number;
    firstGames: number;
    firstWinRate: number | null;
    secondWins: number;
    secondGames: number;
    secondWinRate: number | null;
}

export interface MatchupSummary {
    opponent: ClassType;
    games: number;
    wins: number;
    losses: number;
    winRate: number;
}

export interface ClassDeckStats {
    cls: ClassType;
    picks: number;
    pickRate: number;
    wins: number;
    losses: number;
    games: number;
    winRate: number | null;
    nonMirrorWins: number;
    nonMirrorLosses: number;
    nonMirrorGames: number;
    nonMirrorWinRate: number | null;
    firstWins: number;
    firstGames: number;
    firstWinRate: number | null;
    secondWins: number;
    secondGames: number;
    secondWinRate: number | null;
    bestMatchup: MatchupSummary | null;
    worstMatchup: MatchupSummary | null;
}

export interface DeckAnalyticsResult {
    totalMatches: number;
    totalAppearances: number;
    excludedMatches: number;
    excludedDisconnects: number;
    excludedEarlySurrenders: number;
    byClass: Record<ClassType, ClassDeckStats>;
    matchups: Record<ClassType, Record<ClassType, MatchupStats>>;
}

interface ValidMatchRecord {
    gameMode: MatchRecordGameMode;
    player1: { playerId: string; playerClass: ClassType; isFirst: boolean };
    player2: { playerId: string; playerClass: ClassType; isFirst: boolean };
    winnerSide: 'player1' | 'player2';
    turnCount?: number;
    finishReason: AnalyticsFinishReason;
}

const VALID_GAME_MODES: readonly MatchRecordGameMode[] = ['RANKED_MATCH', 'CASUAL_MATCH', 'ROOM_MATCH'];
const VALID_FINISH_REASONS: readonly AnalyticsFinishReason[] = ['normal', 'surrender', 'disconnect', 'deckout'];

const isValidClass = (v: unknown): v is ClassType =>
    typeof v === 'string' && (ANALYTICS_CLASSES as readonly string[]).includes(v);

const parseRecord = (raw: unknown): ValidMatchRecord | null => {
    if (!raw || typeof raw !== 'object') return null;
    const obj = raw as Record<string, unknown>;
    if (typeof obj.gameMode !== 'string' || !(VALID_GAME_MODES as readonly string[]).includes(obj.gameMode)) return null;
    if (obj.winnerSide !== 'player1' && obj.winnerSide !== 'player2') return null;
    const p1 = obj.player1 as Record<string, unknown> | undefined;
    const p2 = obj.player2 as Record<string, unknown> | undefined;
    if (!p1 || !p2) return null;
    if (!isValidClass(p1.playerClass) || !isValidClass(p2.playerClass)) return null;
    if (typeof p1.playerId !== 'string' || typeof p2.playerId !== 'string') return null;
    if (typeof p1.isFirst !== 'boolean' || typeof p2.isFirst !== 'boolean') return null;
    const turnCount = typeof obj.turnCount === 'number' && Number.isFinite(obj.turnCount) && obj.turnCount >= 0
        ? Math.trunc(obj.turnCount)
        : undefined;
    const finishReason: AnalyticsFinishReason =
        typeof obj.finishReason === 'string' && (VALID_FINISH_REASONS as readonly string[]).includes(obj.finishReason)
            ? obj.finishReason as AnalyticsFinishReason
            : 'normal';
    return {
        gameMode: obj.gameMode as MatchRecordGameMode,
        player1: { playerId: p1.playerId, playerClass: p1.playerClass, isFirst: p1.isFirst },
        player2: { playerId: p2.playerId, playerClass: p2.playerClass, isFirst: p2.isFirst },
        winnerSide: obj.winnerSide,
        turnCount,
        finishReason,
    };
};

const pct = (wins: number, games: number): number | null =>
    games > 0 ? (wins / games) * 100 : null;

const createEmptyMatchup = (cls: ClassType, opp: ClassType): MatchupStats => ({
    opponent: opp,
    isMirror: cls === opp,
    wins: 0,
    losses: 0,
    games: 0,
    winRate: null,
    firstWins: 0,
    firstGames: 0,
    firstWinRate: null,
    secondWins: 0,
    secondGames: 0,
    secondWinRate: null,
});

const createEmptyClassStats = (cls: ClassType): ClassDeckStats => ({
    cls,
    picks: 0,
    pickRate: 0,
    wins: 0,
    losses: 0,
    games: 0,
    winRate: null,
    nonMirrorWins: 0,
    nonMirrorLosses: 0,
    nonMirrorGames: 0,
    nonMirrorWinRate: null,
    firstWins: 0,
    firstGames: 0,
    firstWinRate: null,
    secondWins: 0,
    secondGames: 0,
    secondWinRate: null,
    bestMatchup: null,
    worstMatchup: null,
});

export const computeDeckAnalytics = (
    records: readonly unknown[],
    options?: { mode?: AnalyticsModeFilter; playerId?: string | null }
): DeckAnalyticsResult => {
    const mode = options?.mode ?? 'ALL';
    const targetPlayerId = options?.playerId ? options.playerId.trim() : null;

    const byClass = {} as Record<ClassType, ClassDeckStats>;
    const matchups = {} as Record<ClassType, Record<ClassType, MatchupStats>>;
    for (const cls of ANALYTICS_CLASSES) {
        byClass[cls] = createEmptyClassStats(cls);
        matchups[cls] = {} as Record<ClassType, MatchupStats>;
        for (const opp of ANALYTICS_CLASSES) {
            matchups[cls][opp] = createEmptyMatchup(cls, opp);
        }
    }

    let totalMatches = 0;
    let totalAppearances = 0;
    let excludedMatches = 0;
    let excludedDisconnects = 0;
    let excludedEarlySurrenders = 0;

    const addSide = (
        cls: ClassType,
        oppCls: ClassType,
        isWin: boolean,
        isFirst: boolean,
        isMirrorOverall: boolean
    ) => {
        const s = byClass[cls];
        const m = matchups[cls][oppCls];
        s.picks += 1;
        s.games += 1;
        if (isWin) s.wins += 1;
        else s.losses += 1;
        if (cls !== oppCls) {
            s.nonMirrorGames += 1;
            if (isWin) s.nonMirrorWins += 1;
            else s.nonMirrorLosses += 1;
        }
        if (isFirst) {
            s.firstGames += 1;
            if (isWin) s.firstWins += 1;
        } else {
            s.secondGames += 1;
            if (isWin) s.secondWins += 1;
        }

        if (!isMirrorOverall) {
            m.games += 1;
            if (isWin) m.wins += 1;
            else m.losses += 1;
        }
        if (isFirst) {
            m.firstGames += 1;
            if (isWin) m.firstWins += 1;
        } else {
            m.secondGames += 1;
            if (isWin) m.secondWins += 1;
        }
        totalAppearances += 1;
    };

    for (const raw of records) {
        const rec = parseRecord(raw);
        if (!rec) continue;
        if (mode !== 'ALL' && rec.gameMode !== mode) continue;

        const p1Won = rec.winnerSide === 'player1';
        let isP1 = false;
        let isP2 = false;
        if (targetPlayerId) {
            isP1 = rec.player1.playerId === targetPlayerId;
            isP2 = rec.gameMode !== 'ROOM_MATCH' && rec.player2.playerId === targetPlayerId;
            if (!isP1 && !isP2) continue;
        }

        if (rec.finishReason === 'disconnect') {
            excludedMatches += 1;
            excludedDisconnects += 1;
            continue;
        }
        if (rec.finishReason === 'surrender' && rec.turnCount !== undefined && rec.turnCount <= EARLY_SURRENDER_MAX_TURN) {
            excludedMatches += 1;
            excludedEarlySurrenders += 1;
            continue;
        }

        totalMatches += 1;
        if (targetPlayerId) {
            if (isP1) {
                addSide(rec.player1.playerClass, rec.player2.playerClass, p1Won, rec.player1.isFirst, false);
            } else {
                addSide(rec.player2.playerClass, rec.player1.playerClass, !p1Won, rec.player2.isFirst, false);
            }
            continue;
        }
        const isMirror = rec.player1.playerClass === rec.player2.playerClass;
        addSide(rec.player1.playerClass, rec.player2.playerClass, p1Won, rec.player1.isFirst, isMirror);
        addSide(rec.player2.playerClass, rec.player1.playerClass, !p1Won, rec.player2.isFirst, isMirror);
        if (isMirror) {
            const m = matchups[rec.player1.playerClass][rec.player1.playerClass];
            m.games += 1;
        }
    }

    for (const cls of ANALYTICS_CLASSES) {
        const s = byClass[cls];
        s.pickRate = totalAppearances > 0 ? (s.picks / totalAppearances) * 100 : 0;
        s.winRate = pct(s.wins, s.games);
        s.nonMirrorWinRate = pct(s.nonMirrorWins, s.nonMirrorGames);
        s.firstWinRate = pct(s.firstWins, s.firstGames);
        s.secondWinRate = pct(s.secondWins, s.secondGames);

        let best: MatchupSummary | null = null;
        let worst: MatchupSummary | null = null;
        for (const opp of ANALYTICS_CLASSES) {
            const m = matchups[cls][opp];
            if (m.isMirror && !targetPlayerId) {
                m.winRate = m.games > 0 ? 50 : null;
            } else {
                m.winRate = pct(m.wins, m.games);
            }
            m.firstWinRate = pct(m.firstWins, m.firstGames);
            m.secondWinRate = pct(m.secondWins, m.secondGames);

            if (!m.isMirror && m.games > 0 && m.winRate !== null) {
                const summary: MatchupSummary = {
                    opponent: opp,
                    games: m.games,
                    wins: m.wins,
                    losses: m.losses,
                    winRate: m.winRate,
                };
                if (!best || summary.winRate > best.winRate || (summary.winRate === best.winRate && summary.games > best.games)) {
                    best = summary;
                }
                if (!worst || summary.winRate < worst.winRate || (summary.winRate === worst.winRate && summary.games > worst.games)) {
                    worst = summary;
                }
            }
        }
        s.bestMatchup = best;
        s.worstMatchup = worst;
    }

    return { totalMatches, totalAppearances, excludedMatches, excludedDisconnects, excludedEarlySurrenders, byClass, matchups };
};
