import { database } from './config';
import { ref, get, set, update, runTransaction, push, onValue, query, limitToLast, type Database, type DatabaseReference } from 'firebase/database';
import { ClassType } from '../core/types';
import {
    absorbGuestCosmetics,
    applyPendingRewards,
    buyFrame,
    changeLook as applyLookChange,
    createInitialCosmetics,
    equipFrame,
    isLeaderFrameId,
    isValidClassType,
    normalizeCosmetics,
    normalizeMatchId,
    type BuyFrameFailureReason,
    type ChangeLookFailureReason,
    type EquipFrameFailureReason,
    type LeaderCosmeticsData,
    type LeaderFrameId,
    type PendingCoinReward,
} from '../core/leaderFrames';
import type { LookSlot } from '../core/looks';
import { PlayerData, ClassRating, createInitialClassRating, RatingCalculationResult, MatchRecord, MatchPlayer, MatchFinishReason, RankType, getRankFromRating } from './rating';

// プレイヤーデータを取得（なければ作成）
export const getOrCreatePlayerData = async (
    playerId: string,
    userId: string,
    playerName: string
): Promise<PlayerData> => {
    const playerRef = ref(database, `players/${playerId}`);
    const snapshot = await get(playerRef);

    if (snapshot.exists()) {
        const data = snapshot.val() as PlayerData;
        // userIdがない場合は追加（マイグレーション用）。ゲストから登録した時も、登録した ID に直す
        if (!data.userId || (data.userId === 'anonymous' && userId !== 'anonymous')) {
            await update(playerRef, { userId });
            data.userId = userId;
        }
        return data;
    }

    // 新規作成
    const newPlayerData: PlayerData = {
        userId,
        playerName: playerName || 'プレイヤー',
        createdAt: Date.now(),
        lastMatchAt: Date.now(),
        ratings: {},
    };

    await set(playerRef, newPlayerData);
    return newPlayerData;
};

// クラス別レーティングを取得（なければ初期値を作成）
export const getClassRating = async (
    playerId: string,
    playerClass: ClassType
): Promise<ClassRating> => {
    const ratingRef = ref(database, `players/${playerId}/ratings/${playerClass}`);
    const snapshot = await get(ratingRef);

    if (snapshot.exists()) {
        return snapshot.val() as ClassRating;
    }

    // 初期値を作成
    const initialRating = createInitialClassRating();
    await set(ratingRef, initialRating);
    return initialRating;
};

// 全クラスのレーティングを取得
export const getAllClassRatings = async (
    playerId: string
): Promise<Partial<Record<ClassType, ClassRating>>> => {
    const ratingsRef = ref(database, `players/${playerId}/ratings`);
    const snapshot = await get(ratingsRef);

    if (snapshot.exists()) {
        return snapshot.val() as Partial<Record<ClassType, ClassRating>>;
    }

    return {};
};

// レーティング更新（試合結果反映）
// Firebase Transactionを使用してレース条件を回避
export const updateRatingAfterMatch = async (
    playerId: string,
    playerClass: ClassType,
    result: RatingCalculationResult,
    isWin: boolean
): Promise<void> => {
    const ratingRef = ref(database, `players/${playerId}/ratings/${playerClass}`);
    const playerRef = ref(database, `players/${playerId}`);

    // Transactionで原子的に更新
    await runTransaction(ratingRef, (currentData) => {
        const current = currentData || createInitialClassRating();

        return {
            rating: result.newRating,
            winStreak: result.newWinStreak,
            totalMatches: current.totalMatches + 1,
            wins: current.wins + (isWin ? 1 : 0),
            losses: current.losses + (isWin ? 0 : 1),
        };
    });

    // lastMatchAt の更新
    await update(playerRef, { lastMatchAt: Date.now() });
};

// プレイヤー名を更新
export const updatePlayerName = async (
    playerId: string,
    newPlayerName: string
): Promise<void> => {
    const playerRef = ref(database, `players/${playerId}`);
    await update(playerRef, { playerName: newPlayerName });
};

// ===== リーダー枠・コイン（Cosmetics）=====
// /players ランキング取得から分離するため userCosmetics/{playerId} に保存する

const COSMETICS_TX_TIMEOUT_MS = 10_000;
export const cosmeticsDbPath = (playerId: string): string => `userCosmetics/${playerId}`;

export class CosmeticsTxTimeoutError extends Error {
    constructor(message: string = 'Firebase cosmetics transaction timed out') {
        super(message);
        this.name = 'CosmeticsTxTimeoutError';
    }
}

export type CosmeticsFetchResult =
    | { status: 'found'; data: LeaderCosmeticsData }
    | { status: 'missing' }
    | { status: 'error'; error: unknown };

export type RemoteBuyAndEquipResult =
    | { ok: true; data: LeaderCosmeticsData }
    | { ok: false; reason: BuyFrameFailureReason | EquipFrameFailureReason; data?: LeaderCosmeticsData };

export type RemoteEquipResult =
    | { ok: true; data: LeaderCosmeticsData }
    | { ok: false; reason: EquipFrameFailureReason; data?: LeaderCosmeticsData };

export type RemoteChangeLookResult =
    | { ok: true; data: LeaderCosmeticsData }
    | { ok: false; reason: ChangeLookFailureReason; data?: LeaderCosmeticsData };

export type RemoteApplyRewardsResult =
    | { ok: true; data: LeaderCosmeticsData; appliedIds?: string[] }
    | { ok: false; error: unknown };

export type LateCommitHandler = (
    playerId: string,
    data: LeaderCosmeticsData,
    appliedMatchIds?: string[]
) => void;

const withTimeout = <T>(promise: Promise<T>, timeoutMs: number, errorFactory: () => Error): Promise<T> =>
    new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(errorFactory()), timeoutMs);
        promise.then(
            value => { clearTimeout(timer); resolve(value); },
            err => { clearTimeout(timer); reject(err); }
        );
    });

const waitForConnected = async (db: Database, timeoutMs: number): Promise<void> => {
    const connectedRef = ref(db, '.info/connected');
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let unsub: (() => void) | undefined;
    try {
        await new Promise<void>((resolve, reject) => {
            timer = setTimeout(() => {
                if (settled) return;
                settled = true;
                reject(new Error('Firebase is offline'));
            }, timeoutMs);
            unsub = onValue(
                connectedRef,
                snapshot => {
                    if (snapshot.val() !== true || settled) return;
                    settled = true;
                    clearTimeout(timer);
                    resolve();
                },
                err => {
                    if (settled) return;
                    settled = true;
                    clearTimeout(timer);
                    reject(err);
                }
            );
        });
    } finally {
        clearTimeout(timer);
        if (unsub) unsub();
    }
};

export interface FirebaseCosmeticsApiOptions {
    timeoutMs?: number;
    onLateCommit?: LateCommitHandler;
}

/**
 * Firebase JS SDK のオフライン時先行書き込み・未確定キャッシュ読み取り・API単体並列呼び出し競合を防ぐ:
 * 1) 最初の await より前に同期的に UID 単位の予約 Promise を登録し、同一 UID の最大同時実行数を 1 に制限
 * 2) .info/connected === true を確認してから開始（オフライン時は SDK へ未確定書き込みを積まない）
 * 3) onValue 初回同期後に runTransaction(..., { applyLocally: false }) を実行
 * 4) UI タイムアウト後も実トランザクションを追跡し、遅延確定時のみ onLateCommit で通知
 */
export const createFirebaseCosmeticsApi = (db: Database, options?: FirebaseCosmeticsApiOptions) => {
    const timeoutMs = options?.timeoutMs ?? COSMETICS_TX_TIMEOUT_MS;
    let lateCommitHandler: LateCommitHandler | undefined = options?.onLateCommit;
    const inFlightTxByUid = new Map<string, Promise<void>>();

    const setLateCommitHandler = (handler: LateCommitHandler | undefined) => {
        lateCommitHandler = handler;
    };

    const fetchCosmetics = async (playerId: string): Promise<CosmeticsFetchResult> => {
        try {
            const cosmeticsRef = ref(db, cosmeticsDbPath(playerId));
            const snapshot = await withTimeout(get(cosmeticsRef), timeoutMs, () => new Error('Firebase cosmetics fetch timed out'));
            if (!snapshot.exists()) return { status: 'missing' };
            return { status: 'found', data: normalizeCosmetics(snapshot.val()) };
        } catch (error) {
            console.warn('[Cosmetics] Failed to fetch from Firebase:', error);
            return { status: 'error', error };
        }
    };

    const primeAndRunTransaction = async (
        playerId: string,
        cosmeticsRef: DatabaseReference,
        updater: (currentData: unknown) => LeaderCosmeticsData | undefined,
        onLateResult?: (res: Awaited<ReturnType<typeof runTransaction>>) => void
    ) => {
        const deadline = Date.now() + timeoutMs;
        const remainingMs = () => Math.max(1, deadline - Date.now());

        // 最初の await より前に同期的に予約し、API 単体の並列呼び出しでも最大同時実行数を 1 にする
        const prev = inFlightTxByUid.get(playerId);
        let releaseLock!: () => void;
        const myLock = new Promise<void>(resolve => { releaseLock = resolve; });
        const tailLock = (prev ? prev.catch(() => undefined) : Promise.resolve()).then(() => myLock);
        inFlightTxByUid.set(playerId, tailLock);
        // Map からの削除は先行トランザクションを含めた tailLock 全体の完了後に行う（連続タイムアウト時の並行実行防止）
        void tailLock.finally(() => {
            if (inFlightTxByUid.get(playerId) === tailLock) {
                inFlightTxByUid.delete(playerId);
            }
        });

        let handedOffToTracked = false;
        let primeTimer: ReturnType<typeof setTimeout> | undefined;
        let unsub: (() => void) | undefined;

        const finishLock = () => {
            releaseLock();
        };

        try {
            if (prev) {
                await withTimeout(prev, remainingMs(), () => new Error('Previous Firebase cosmetics transaction still pending'));
            }

            await waitForConnected(db, remainingMs());

            let primeSettled = false;
            await new Promise<void>((resolve, reject) => {
                primeTimer = setTimeout(() => {
                    if (primeSettled) return;
                    primeSettled = true;
                    reject(new Error('Firebase cosmetics sync timed out'));
                }, remainingMs());
                unsub = onValue(
                    cosmeticsRef,
                    () => {
                        if (primeSettled) return;
                        primeSettled = true;
                        clearTimeout(primeTimer);
                        resolve();
                    },
                    err => {
                        if (primeSettled) return;
                        primeSettled = true;
                        clearTimeout(primeTimer);
                        reject(err);
                    }
                );
            });

            let timedOut = false;
            const txPromise = runTransaction(cosmeticsRef, updater, { applyLocally: false });
            handedOffToTracked = true;
            txPromise
                .then(
                    res => {
                        if (timedOut && res.committed) {
                            onLateResult?.(res);
                        }
                    },
                    () => undefined
                )
                .finally(() => {
                    if (unsub) {
                        unsub();
                        unsub = undefined;
                    }
                    finishLock();
                });

            return await withTimeout(txPromise, remainingMs(), () => {
                timedOut = true;
                return new CosmeticsTxTimeoutError();
            });
        } finally {
            clearTimeout(primeTimer);
            if (!handedOffToTracked) {
                if (unsub) {
                    unsub();
                    unsub = undefined;
                }
                finishLock();
            }
        }
    };

    const buyAndEquip = async (
        playerId: string,
        cls: ClassType,
        frameId: LeaderFrameId
    ): Promise<RemoteBuyAndEquipResult> => {
        if (!isLeaderFrameId(frameId)) return { ok: false, reason: 'INVALID_FRAME' };
        if (!isValidClassType(cls)) return { ok: false, reason: 'INVALID_CLASS' };
        try {
            const cosmeticsRef = ref(db, cosmeticsDbPath(playerId));
            let rejectReason: BuyFrameFailureReason | EquipFrameFailureReason | undefined;
            const result = await primeAndRunTransaction(
                playerId,
                cosmeticsRef,
                (currentData) => {
                    rejectReason = undefined;
                    const base = normalizeCosmetics(currentData);
                    const bought = buyFrame(base, frameId);
                    if (!bought.ok) {
                        rejectReason = bought.reason;
                        return undefined;
                    }
                    const equipped = equipFrame(bought.data, cls, frameId, bought.data.updatedAt + 1);
                    if (!equipped.ok) {
                        rejectReason = equipped.reason;
                        return undefined;
                    }
                    return equipped.data;
                },
                (lateRes) => {
                    if (lateRes.snapshot.exists()) {
                        lateCommitHandler?.(playerId, normalizeCosmetics(lateRes.snapshot.val()));
                    }
                }
            );
            if (result.committed && result.snapshot.exists()) {
                return { ok: true, data: normalizeCosmetics(result.snapshot.val()) };
            }
            if (!result.committed && rejectReason) {
                return {
                    ok: false,
                    reason: rejectReason,
                    data: result.snapshot.exists() ? normalizeCosmetics(result.snapshot.val()) : createInitialCosmetics(),
                };
            }
            return { ok: false, reason: 'SAVE_FAILED' };
        } catch (error) {
            if (error instanceof CosmeticsTxTimeoutError) {
                return { ok: false, reason: 'TIMEOUT' };
            }
            console.warn('[Cosmetics] Failed to buy/equip frame in Firebase:', error);
            return { ok: false, reason: 'SAVE_FAILED' };
        }
    };

    const equip = async (
        playerId: string,
        cls: ClassType,
        frameId: LeaderFrameId
    ): Promise<RemoteEquipResult> => {
        if (!isValidClassType(cls)) return { ok: false, reason: 'INVALID_CLASS' };
        if (!isLeaderFrameId(frameId)) return { ok: false, reason: 'NOT_OWNED' };
        try {
            const cosmeticsRef = ref(db, cosmeticsDbPath(playerId));
            let rejectReason: EquipFrameFailureReason | undefined;
            const result = await primeAndRunTransaction(
                playerId,
                cosmeticsRef,
                (currentData) => {
                    rejectReason = undefined;
                    const base = normalizeCosmetics(currentData);
                    const equipped = equipFrame(base, cls, frameId);
                    if (!equipped.ok) {
                        rejectReason = equipped.reason;
                        return undefined;
                    }
                    return equipped.data;
                },
                (lateRes) => {
                    if (lateRes.snapshot.exists()) {
                        lateCommitHandler?.(playerId, normalizeCosmetics(lateRes.snapshot.val()));
                    }
                }
            );
            if (result.committed && result.snapshot.exists()) {
                return { ok: true, data: normalizeCosmetics(result.snapshot.val()) };
            }
            if (!result.committed && rejectReason) {
                return {
                    ok: false,
                    reason: rejectReason,
                    data: result.snapshot.exists() ? normalizeCosmetics(result.snapshot.val()) : createInitialCosmetics(),
                };
            }
            return { ok: false, reason: 'SAVE_FAILED' };
        } catch (error) {
            if (error instanceof CosmeticsTxTimeoutError) {
                return { ok: false, reason: 'TIMEOUT' };
            }
            console.warn('[Cosmetics] Failed to equip frame in Firebase:', error);
            return { ok: false, reason: 'SAVE_FAILED' };
        }
    };

    const changeLook = async (
        playerId: string,
        slot: LookSlot,
        id: string,
        buy: boolean
    ): Promise<RemoteChangeLookResult> => {
        try {
            let rejectReason: ChangeLookFailureReason | undefined;
            const result = await primeAndRunTransaction(
                playerId,
                ref(db, cosmeticsDbPath(playerId)),
                (currentData) => {
                    rejectReason = undefined;
                    const changed = applyLookChange(normalizeCosmetics(currentData), slot, id, buy);
                    if (changed.ok) return changed.data;
                    rejectReason = changed.reason;
                    return undefined;
                },
                (lateRes) => {
                    if (lateRes.snapshot.exists()) {
                        lateCommitHandler?.(playerId, normalizeCosmetics(lateRes.snapshot.val()));
                    }
                }
            );
            const data = result.snapshot.exists() ? normalizeCosmetics(result.snapshot.val()) : createInitialCosmetics();
            if (result.committed) return { ok: true, data };
            return rejectReason ? { ok: false, reason: rejectReason, data } : { ok: false, reason: 'SAVE_FAILED' };
        } catch (error) {
            if (error instanceof CosmeticsTxTimeoutError) return { ok: false, reason: 'TIMEOUT' };
            console.warn('[Cosmetics] Failed to change look in Firebase:', error);
            return { ok: false, reason: 'SAVE_FAILED' };
        }
    };

    const applyRewards = async (
        playerId: string,
        rewards: readonly PendingCoinReward[]
    ): Promise<RemoteApplyRewardsResult> => {
        if (rewards.length === 0) {
            const fetched = await fetchCosmetics(playerId);
            if (fetched.status === 'found') return { ok: true, data: fetched.data, appliedIds: [] };
            if (fetched.status === 'missing') return { ok: true, data: createInitialCosmetics(), appliedIds: [] };
            return { ok: false, error: fetched.error };
        }
        const safeBatchIds = rewards
            .map(item => normalizeMatchId(item.matchId))
            .filter((id): id is string => id !== null);
        try {
            const cosmeticsRef = ref(db, cosmeticsDbPath(playerId));
            let allAlreadyApplied = false;
            const result = await primeAndRunTransaction(
                playerId,
                cosmeticsRef,
                (currentData) => {
                    allAlreadyApplied = false;
                    const applied = applyPendingRewards(normalizeCosmetics(currentData), rewards);
                    if (!applied.changed) {
                        allAlreadyApplied = true;
                        return undefined;
                    }
                    return applied.data;
                },
                (lateRes) => {
                    if (lateRes.snapshot.exists()) {
                        lateCommitHandler?.(playerId, normalizeCosmetics(lateRes.snapshot.val()), safeBatchIds);
                    }
                }
            );
            if (result.committed || allAlreadyApplied) {
                const data = result.snapshot.exists() ? normalizeCosmetics(result.snapshot.val()) : createInitialCosmetics();
                return { ok: true, data, appliedIds: safeBatchIds };
            }
            return { ok: false, error: new Error('Reward transaction aborted') };
        } catch (error) {
            console.warn('[Cosmetics] Failed to apply rewards in Firebase:', error);
            return { ok: false, error };
        }
    };

    const absorbGuest = async (
        playerId: string,
        guest: LeaderCosmeticsData,
        carryId: string
    ): Promise<{ ok: true; data: LeaderCosmeticsData } | { ok: false }> => {
        try {
            let alreadyDone = false;
            const result = await primeAndRunTransaction(
                playerId,
                ref(db, cosmeticsDbPath(playerId)),
                (currentData) => {
                    const absorbed = absorbGuestCosmetics(normalizeCosmetics(currentData), guest, carryId);
                    alreadyDone = !absorbed.changed;
                    return absorbed.changed ? absorbed.data : undefined;
                },
                (lateRes) => {
                    if (lateRes.snapshot.exists()) lateCommitHandler?.(playerId, normalizeCosmetics(lateRes.snapshot.val()));
                }
            );
            if (!result.committed && !alreadyDone) return { ok: false };
            return { ok: true, data: normalizeCosmetics(result.snapshot.val()) };
        } catch (error) {
            console.warn('[Cosmetics] Failed to move guest coins to the account:', error);
            return { ok: false };
        }
    };

    const isRegistered = async (playerId: string): Promise<boolean> => {
        const snapshot = await withTimeout(get(ref(db, `players/${playerId}/userId`)), timeoutMs, () => new Error('timed out'));
        return snapshot.exists() && snapshot.val() !== 'anonymous';
    };

    return {
        absorbGuest,
        isRegistered,
        fetchCosmetics,
        buyAndEquip,
        equip,
        changeLook,
        applyRewards,
        setLateCommitHandler,
    };
};

const defaultCosmeticsApi = createFirebaseCosmeticsApi(database);

export const setLateCosmeticsCommitHandler = defaultCosmeticsApi.setLateCommitHandler;
export const getPlayerCosmetics = defaultCosmeticsApi.fetchCosmetics;
export const buyAndEquipFrameInFirebase = defaultCosmeticsApi.buyAndEquip;
export const equipFrameInFirebase = defaultCosmeticsApi.equip;
export const changeLookInFirebase = defaultCosmeticsApi.changeLook;
export const applyRewardsInFirebase = defaultCosmeticsApi.applyRewards;
export const absorbGuestInFirebase = defaultCosmeticsApi.absorbGuest;
export const isRegisteredInFirebase = defaultCosmeticsApi.isRegistered;

// ===== 対戦履歴（Match History）=====

// 対戦履歴保存用のパラメータ
export interface SaveMatchRecordParams {
    matchId?: string;
    gameMode: 'CASUAL_MATCH' | 'RANKED_MATCH' | 'ROOM_MATCH';
    // 自分（このクライアント）の情報
    myPlayerId: string;
    myPlayerName: string;
    myPlayerClass: ClassType;
    myRatingBefore: number;
    myRatingAfter: number;
    myIsFirst: boolean;
    // 相手の情報
    opponentPlayerId: string;
    opponentPlayerName: string;
    opponentPlayerClass: ClassType;
    opponentRatingBefore: number;
    opponentRatingAfter: number;
    // 勝者
    winnerId: string;
    winnerSide?: 'player1' | 'player2';
    // 決着ターン数・決着理由（デッキ分析の除外判定用）
    turnCount?: number;
    finishReason?: MatchFinishReason;
    // 試合時間（秒）- オプション
    duration?: number;
}

/** Firebase push キーを事前生成する（再試行時も同一キーで重複保存を防ぐ） */
export const createMatchRecordId = (): string => {
    const newMatchRef = push(ref(database, 'matches'));
    return newMatchRef.key!;
};

// 対戦履歴を保存（HOST側のみが呼び出す）
export const saveMatchRecord = async (params: SaveMatchRecordParams): Promise<string> => {
    const matchesRef = ref(database, 'matches');
    const newMatchRef = params.matchId ? ref(database, `matches/${params.matchId}`) : push(matchesRef);
    const matchId = params.matchId ?? newMatchRef.key!;

    // HOSTがplayer1、JOINがplayer2
    const player1: MatchPlayer = {
        playerId: params.myPlayerId,
        playerName: params.myPlayerName,
        playerClass: params.myPlayerClass,
        ratingBefore: params.myRatingBefore,
        ratingAfter: params.myRatingAfter,
        isFirst: params.myIsFirst,
    };

    const player2: MatchPlayer = {
        playerId: params.opponentPlayerId,
        playerName: params.opponentPlayerName,
        playerClass: params.opponentPlayerClass,
        ratingBefore: params.opponentRatingBefore,
        ratingAfter: params.opponentRatingAfter,
        isFirst: !params.myIsFirst,
    };

    const matchRecord: MatchRecord = {
        matchId,
        timestamp: Date.now(),
        gameMode: params.gameMode,
        player1,
        player2,
        winnerId: params.winnerId,
        winnerSide: params.winnerSide ?? (params.winnerId === params.myPlayerId ? 'player1' : 'player2'),
        ...(typeof params.turnCount === 'number' && Number.isFinite(params.turnCount) ? { turnCount: Math.max(1, Math.trunc(params.turnCount)) } : {}),
        ...(params.finishReason !== undefined ? { finishReason: params.finishReason } : {}),
        ...(params.duration !== undefined ? { duration: params.duration } : {}),
    };

    await set(newMatchRef, matchRecord);
    console.log('[MatchHistory] Saved match record:', matchId, matchRecord);

    return matchId;
};

// 直近の対戦履歴を取得（デッキ分析用。push キーの時系列順なので追加 index 不要）
export const getMatchRecords = async (limit: number = 1000): Promise<MatchRecord[]> => {
    const safeLimit = Math.max(1, Math.min(2000, Math.floor(limit)));
    const matchesRef = query(ref(database, 'matches'), limitToLast(safeLimit));
    const snapshot = await get(matchesRef);
    if (!snapshot.exists()) return [];
    const records: MatchRecord[] = [];
    snapshot.forEach(child => {
        const val = child.val();
        if (val && typeof val === 'object') records.push(val as MatchRecord);
    });
    return records;
};

// ===== ランキング機能 =====

// ランキングエントリ
export interface RankingEntry {
    playerId: string;
    playerName: string;
    rating: number;
    rank: RankType;
    totalMatches: number;
    wins: number;
    losses: number;
}

// クラス別ランキングを取得（トップN件）
export const getClassRanking = async (
    playerClass: ClassType,
    limit: number = 5
): Promise<RankingEntry[]> => {
    const playersRef = ref(database, 'players');
    const snapshot = await get(playersRef);

    if (!snapshot.exists()) {
        return [];
    }

    const rankings: RankingEntry[] = [];

    snapshot.forEach((childSnapshot) => {
        const playerId = childSnapshot.key!;
        const playerData = childSnapshot.val() as PlayerData;
        const classRating = playerData.ratings?.[playerClass];

        // このクラスでプレイしたことがあるプレイヤーのみ
        if (classRating && classRating.totalMatches > 0) {
            rankings.push({
                playerId,
                playerName: playerData.playerName || 'プレイヤー',
                rating: classRating.rating,
                rank: getRankFromRating(classRating.rating),
                totalMatches: classRating.totalMatches,
                wins: classRating.wins,
                losses: classRating.losses,
            });
        }
    });

    // レート順に降順ソート
    rankings.sort((a, b) => b.rating - a.rating);

    // 上位N件を返す
    return rankings.slice(0, limit);
};

// 全クラスのランキングを一括取得
export const getAllClassRankings = async (
    limit: number = 5
): Promise<Record<ClassType, RankingEntry[]>> => {
    const classes: ClassType[] = ['SENKA', 'AJA', 'YORUKA', 'TSUBUMARU', 'GENEI'];
    const result: Record<ClassType, RankingEntry[]> = {
        SENKA: [],
        AJA: [],
        YORUKA: [],
        TSUBUMARU: [],
        GENEI: [],
    };

    // 一度だけ全プレイヤーデータを取得
    const playersRef = ref(database, 'players');
    const snapshot = await get(playersRef);

    if (!snapshot.exists()) {
        return result;
    }

    // 各クラスのランキングを構築
    for (const playerClass of classes) {
        const rankings: RankingEntry[] = [];

        snapshot.forEach((childSnapshot) => {
            const playerId = childSnapshot.key!;
            const playerData = childSnapshot.val() as PlayerData;
            const classRating = playerData.ratings?.[playerClass];

            if (classRating && classRating.totalMatches > 0) {
                rankings.push({
                    playerId,
                    playerName: playerData.playerName || 'プレイヤー',
                    rating: classRating.rating,
                    rank: getRankFromRating(classRating.rating),
                    totalMatches: classRating.totalMatches,
                    wins: classRating.wins,
                    losses: classRating.losses,
                });
            }
        });

        rankings.sort((a, b) => b.rating - a.rating);
        result[playerClass] = rankings.slice(0, limit);
    }

    return result;
};
