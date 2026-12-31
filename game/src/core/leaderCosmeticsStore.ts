// リーダー枠・コインの UID 単位ストア（メモリ保持＋localStorage 永続化＋タブ間競合保護＋Firebase 注入可能）
// Node の scripts/check-*.mjs から直接読み込まれるため、実行時 import は拡張子付きにすること
import type { ClassType } from './types';
import type { LookSlot } from './looks.ts';
import {
    MAX_PENDING_REWARDS,
    MAX_SINGLE_REWARD,
    REWARD_FLUSH_BATCH_SIZE,
    applyMatchCoinReward,
    applyPendingRewards,
    buyFrame,
    changeLook as applyLookChange,
    createInitialCosmetics,
    equipFrame,
    getEquippedFrame,
    isLeaderFrameId,
    isValidClassType,
    normalizeCosmetics,
    normalizeMatchId,
    type BuyFrameFailureReason,
    type ChangeLookFailureReason,
    type ChangeLookResult,
    type EquipFrameFailureReason,
    type LeaderCosmeticsData,
    type LeaderFrameId,
    type PendingCoinReward,
} from './leaderFrames.ts';

export const COSMETICS_STORAGE_PREFIX = 'tenfubu.leaderCosmetics.v1.';
export const PENDING_REWARDS_STORAGE_PREFIX = 'tenfubu.leaderPendingRewards.v1.';
export const PENDING_REWARD_ITEM_PREFIX = 'tenfubu.leaderPendingItem.v1.';
export const LOCAL_GUEST_UID = '__local__';
/** この端末でログインした事のある、登録済みアカウントの uid の一覧（ゲストの分と間違えて移さないため） */
export const KNOWN_ACCOUNTS_KEY = 'tenfubu.knownAccounts.v1';

export interface StorageLike {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem?(key: string): void;
    key?(index: number): string | null;
    readonly length?: number;
}

export type RemoteFetchResult =
    | { status: 'found'; data: LeaderCosmeticsData }
    | { status: 'missing' }
    | { status: 'error'; error: unknown };

export type RemoteBuyAndEquipResult =
    | { ok: true; data: LeaderCosmeticsData }
    | { ok: false; reason: BuyFrameFailureReason | EquipFrameFailureReason; data?: LeaderCosmeticsData };

export type RemoteEquipResult =
    | { ok: true; data: LeaderCosmeticsData }
    | { ok: false; reason: EquipFrameFailureReason; data?: LeaderCosmeticsData };

export type RemoteApplyRewardsResult =
    | { ok: true; data: LeaderCosmeticsData; appliedIds?: string[] }
    | { ok: false; error: unknown };

export type RemoteChangeLookResult =
    | { ok: true; data: LeaderCosmeticsData }
    | { ok: false; reason: ChangeLookFailureReason; data?: LeaderCosmeticsData };

export interface CosmeticsRemoteApi {
    fetchCosmetics(playerId: string): Promise<RemoteFetchResult>;
    buyAndEquip(playerId: string, cls: ClassType, frameId: LeaderFrameId): Promise<RemoteBuyAndEquipResult>;
    equip(playerId: string, cls: ClassType, frameId: LeaderFrameId): Promise<RemoteEquipResult>;
    changeLook(playerId: string, slot: LookSlot, id: string, buy: boolean): Promise<RemoteChangeLookResult>;
    applyRewards(playerId: string, rewards: readonly PendingCoinReward[]): Promise<RemoteApplyRewardsResult>;
    /** ゲストの分をアカウントに足す（carryId ごとに 1 回だけ。もう足してあれば今のデータを返して ok） */
    absorbGuest(playerId: string, guest: LeaderCosmeticsData, carryId: string): Promise<{ ok: true; data: LeaderCosmeticsData } | { ok: false }>;
    /** この端末に残っていた uid が、登録済みのアカウントか（ゲストなら false） */
    isRegistered(playerId: string): Promise<boolean>;
}

export type PurchaseAndEquipResult =
    | { ok: true; data: LeaderCosmeticsData }
    | { ok: false; reason: BuyFrameFailureReason | EquipFrameFailureReason; data: LeaderCosmeticsData };

export type EquipLeaderFrameResult =
    | { ok: true; data: LeaderCosmeticsData }
    | { ok: false; reason: EquipFrameFailureReason; data: LeaderCosmeticsData };

export interface AwardMatchCoinsResult {
    data: LeaderCosmeticsData;
    synced: boolean;
    persisted: boolean;
    queueFull?: boolean;
}

type CosmeticsListener = (data: LeaderCosmeticsData) => void;

export const cosmeticsStorageKey = (uid: string): string => `${COSMETICS_STORAGE_PREFIX}${uid}`;
export const pendingRewardsStorageKey = (uid: string): string => `${PENDING_REWARDS_STORAGE_PREFIX}${uid}`;
export const pendingRewardItemKey = (uid: string, matchId: string): string => `${PENDING_REWARD_ITEM_PREFIX}${uid}.${matchId}`;

export const scopeCosmeticsUid = (playerId: string | null | undefined): string => {
    if (typeof playerId !== 'string') return LOCAL_GUEST_UID;
    const trimmed = playerId.trim();
    return trimmed.length > 0 ? trimmed : LOCAL_GUEST_UID;
};

let autoMatchSeq = 0;
export const createMatchRewardId = (now: number = Date.now()): string => {
    autoMatchSeq += 1;
    const rand = Math.random().toString(36).slice(2, 10);
    return `m_${Math.floor(now)}_${autoMatchSeq}_${rand}`;
};

const normalizePendingReward = (raw: unknown): PendingCoinReward | null => {
    if (!raw || typeof raw !== 'object') return null;
    const obj = raw as Record<string, unknown>;
    const matchId = normalizeMatchId(obj.matchId);
    if (!matchId) return null;
    if (typeof obj.amount !== 'number' || !Number.isFinite(obj.amount)) return null;
    const floored = Math.floor(obj.amount);
    if (!Number.isSafeInteger(floored) || floored <= 0) return null;
    return { matchId, amount: Math.min(MAX_SINGLE_REWARD, floored) };
};

const normalizePendingRewardsList = (raw: unknown): PendingCoinReward[] => {
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    const out: PendingCoinReward[] = [];
    for (const item of raw) {
        const reward = normalizePendingReward(item);
        if (!reward || seen.has(reward.matchId)) continue;
        seen.add(reward.matchId);
        out.push(reward);
    }
    return out;
};

/** 2つの未同期報酬リストを matchId 単位で統合（どちらの未送信分も失わない） */
const mergePendingLists = (
    base: readonly PendingCoinReward[],
    incoming: readonly PendingCoinReward[]
): PendingCoinReward[] => {
    const seen = new Set<string>();
    const out: PendingCoinReward[] = [];
    for (const list of [base, incoming]) {
        for (const item of list) {
            const reward = normalizePendingReward(item);
            if (!reward || seen.has(reward.matchId)) continue;
            seen.add(reward.matchId);
            out.push(reward);
        }
    }
    return out;
};

const hasRewardedMatch = (data: LeaderCosmeticsData, matchId: string): boolean =>
    Boolean(data.rewardedMatches && Object.prototype.hasOwnProperty.call(data.rewardedMatches, matchId));

const supportsPerItemStorage = (storage: StorageLike | null): storage is Required<StorageLike> =>
    !!storage &&
    typeof storage.key === 'function' &&
    typeof storage.removeItem === 'function' &&
    typeof storage.length === 'number';

type RawReadResult = { ok: true; value: string | null } | { ok: false };

export const createCosmeticsStore = (deps: {
    getStorage: () => StorageLike | null;
    remote: CosmeticsRemoteApi;
}) => {
    const listenersByUid = new Map<string, Set<CosmeticsListener>>();
    const epochByUid = new Map<string, number>();
    const mutationEpochByUid = new Map<string, number>();
    const queueByUid = new Map<string, Promise<unknown>>();
    const memorySnapshotByUid = new Map<string, LeaderCosmeticsData>();
    const memoryPendingByUid = new Map<string, PendingCoinReward[]>();
    const snapshotDirtyByUid = new Set<string>();
    const pendingDirtyByUid = new Set<string>();
    const clearedPendingIdsByUid = new Map<string, Set<string>>();

    const getEpoch = (uid: string): number => epochByUid.get(uid) ?? 0;
    const bumpEpoch = (uid: string): number => {
        const next = getEpoch(uid) + 1;
        epochByUid.set(uid, next);
        return next;
    };
    const getMutationEpoch = (uid: string): number => mutationEpochByUid.get(uid) ?? 0;
    const bumpMutationEpoch = (uid: string): number => {
        bumpEpoch(uid);
        const next = getMutationEpoch(uid) + 1;
        mutationEpochByUid.set(uid, next);
        return next;
    };

    const enqueueMutation = <T>(uid: string, task: () => Promise<T>): Promise<T> => {
        const prev = queueByUid.get(uid) ?? Promise.resolve();
        const run = prev.catch(() => undefined).then(task);
        const tracked = run.finally(() => {
            if (queueByUid.get(uid) === tracked) queueByUid.delete(uid);
        });
        queueByUid.set(uid, tracked);
        return run;
    };

    const notify = (uid: string, data: LeaderCosmeticsData) => {
        const listeners = listenersByUid.get(uid);
        if (!listeners || listeners.size === 0) return;
        listeners.forEach(listener => {
            try { listener(data); } catch { /* 個別購読者の失敗は無視 */ }
        });
    };

    const readRawStorage = (key: string): RawReadResult => {
        const storage = deps.getStorage();
        if (!storage) return { ok: false };
        try {
            return { ok: true, value: storage.getItem(key) };
        } catch {
            return { ok: false };
        }
    };

    const writeRawStorage = (key: string, value: string): boolean => {
        const storage = deps.getStorage();
        if (!storage) return false;
        try {
            storage.setItem(key, value);
            return true;
        } catch {
            return false;
        }
    };

    const removeRawStorage = (key: string): boolean => {
        const storage = deps.getStorage();
        if (!storage || typeof storage.removeItem !== 'function') return false;
        try {
            storage.removeItem(key);
            return true;
        } catch {
            return false;
        }
    };

    const readSnapshot = (uid: string): LeaderCosmeticsData => {
        if (!snapshotDirtyByUid.has(uid)) {
            const raw = readRawStorage(cosmeticsStorageKey(uid));
            if (raw.ok && raw.value !== null) {
                try {
                    const parsed = normalizeCosmetics(JSON.parse(raw.value));
                    memorySnapshotByUid.set(uid, parsed);
                    return parsed;
                } catch {
                    /* 破損データはメモリ控えへフォールバック */
                }
            }
        }
        return memorySnapshotByUid.get(uid) ?? createInitialCosmetics();
    };

    const writeSnapshot = (uid: string, data: LeaderCosmeticsData): boolean => {
        const normalized = normalizeCosmetics(data);
        memorySnapshotByUid.set(uid, normalized);
        const persisted = writeRawStorage(cosmeticsStorageKey(uid), JSON.stringify(normalized));
        if (persisted) snapshotDirtyByUid.delete(uid);
        else snapshotDirtyByUid.add(uid);
        return persisted;
    };

    const readPendingFromStorage = (uid: string): PendingCoinReward[] | null => {
        const storage = deps.getStorage();
        if (!storage) return null;
        const legacyItems: PendingCoinReward[] = [];
        let sawAnySource = false;
        const legacyRaw = readRawStorage(pendingRewardsStorageKey(uid));
        if (legacyRaw.ok && legacyRaw.value !== null) {
            sawAnySource = true;
            try {
                legacyItems.push(...normalizePendingRewardsList(JSON.parse(legacyRaw.value)));
            } catch {
                /* 破損レガシー配列は無視 */
            }
        }
        if (supportsPerItemStorage(storage)) {
            const prefix = `${PENDING_REWARD_ITEM_PREFIX}${uid}.`;
            const perItemKeys: string[] = [];
            try {
                const len = storage.length;
                for (let i = 0; i < len; i += 1) {
                    const k = storage.key(i);
                    if (k && k.startsWith(prefix)) perItemKeys.push(k);
                }
            } catch {
                /* key 列挙失敗時は取得済み分のみ返す */
            }
            const itemList: PendingCoinReward[] = [];
            if (perItemKeys.length > 0) sawAnySource = true;
            for (const key of perItemKeys) {
                const rawItem = readRawStorage(key);
                if (!rawItem.ok || rawItem.value === null) continue;
                try {
                    const parsed = normalizePendingReward(JSON.parse(rawItem.value));
                    if (parsed) itemList.push(parsed);
                } catch {
                    /* 破損個別キーは無視 */
                }
            }
            if (!sawAnySource) return null;
            return mergePendingLists(legacyItems, itemList);
        }
        if (!sawAnySource) return null;
        return legacyItems;
    };

    /** dirty 中も共有ストレージを読み取って matchId 単位でマージし、別タブ更新やメモリ報酬のどちらも失わない */
    const readPendingRewards = (uid: string, snapshotOverride?: LeaderCosmeticsData): PendingCoinReward[] => {
        const mem = memoryPendingByUid.get(uid) ?? [];
        const stored = readPendingFromStorage(uid);
        let rawList: PendingCoinReward[];
        if (pendingDirtyByUid.has(uid)) {
            rawList = stored ? mergePendingLists(stored, mem) : mem;
        } else if (stored !== null) {
            rawList = stored;
        } else {
            rawList = mem;
        }
        const cleared = clearedPendingIdsByUid.get(uid);
        const snapshot = snapshotOverride ?? readSnapshot(uid);
        const filtered = rawList.filter(item =>
            !(cleared && cleared.has(item.matchId)) && !hasRewardedMatch(snapshot, item.matchId)
        );
        memoryPendingByUid.set(uid, filtered);
        return filtered;
    };

    const writePendingRewards = (uid: string, list: readonly PendingCoinReward[]): boolean => {
        const normalized = normalizePendingRewardsList(list);
        memoryPendingByUid.set(uid, normalized);
        const storage = deps.getStorage();
        let persisted = false;
        if (supportsPerItemStorage(storage)) {
            // 個別キーの一括削除・旧形式配列キーの自動削除は行わない（別タブの並行書込みや内容差による消失を防ぐため、削除は Firebase 確定後の removeFlushedRewards のみ）
            let allOk = true;
            for (const item of normalized) {
                if (!writeRawStorage(pendingRewardItemKey(uid, item.matchId), JSON.stringify(item))) {
                    allOk = false;
                }
            }
            persisted = allOk;
        } else {
            persisted = writeRawStorage(pendingRewardsStorageKey(uid), JSON.stringify(normalized));
            if (!persisted && normalized.length === 0) {
                persisted = removeRawStorage(pendingRewardsStorageKey(uid));
            }
        }
        if (persisted) {
            pendingDirtyByUid.delete(uid);
            clearedPendingIdsByUid.delete(uid);
        } else {
            pendingDirtyByUid.add(uid);
        }
        return persisted;
    };

    const getDisplayCosmetics = (uid: string): LeaderCosmeticsData => {
        const snapshot = readSnapshot(uid);
        const pending = readPendingRewards(uid, snapshot);
        if (pending.length === 0) return snapshot;
        return applyPendingRewards(snapshot, pending).data;
    };

    const saveAndNotify = (uid: string, snapshot: LeaderCosmeticsData): { data: LeaderCosmeticsData; persisted: boolean } => {
        const persisted = writeSnapshot(uid, snapshot);
        const display = getDisplayCosmetics(uid);
        notify(uid, display);
        return { data: display, persisted };
    };

    const removeFlushedRewards = (uid: string, flushedIds: ReadonlySet<string>): boolean => {
        if (flushedIds.size === 0) return !pendingDirtyByUid.has(uid);
        const storage = deps.getStorage();
        let persisted = true;
        if (supportsPerItemStorage(storage)) {
            const mem = memoryPendingByUid.get(uid) ?? [];
            memoryPendingByUid.set(uid, mem.filter(item => !flushedIds.has(item.matchId)));
            for (const id of flushedIds) {
                if (!removeRawStorage(pendingRewardItemKey(uid, id))) {
                    persisted = false;
                }
            }
            const legacyRaw = readRawStorage(pendingRewardsStorageKey(uid));
            if (legacyRaw.ok && legacyRaw.value !== null) {
                try {
                    const legacyRemaining = normalizePendingRewardsList(JSON.parse(legacyRaw.value))
                        .filter(item => !flushedIds.has(item.matchId));
                    if (legacyRemaining.length === 0) {
                        if (!removeRawStorage(pendingRewardsStorageKey(uid))) persisted = false;
                    } else if (!writeRawStorage(pendingRewardsStorageKey(uid), JSON.stringify(legacyRemaining))) {
                        persisted = false;
                    }
                } catch {
                    persisted = false;
                }
            }
            if (persisted && readPendingRewards(uid).length === 0) {
                pendingDirtyByUid.delete(uid);
                clearedPendingIdsByUid.delete(uid);
            }
        } else {
            const latest = readPendingRewards(uid);
            const remaining = latest.filter(item => !flushedIds.has(item.matchId));
            persisted = writePendingRewards(uid, remaining);
        }
        if (!persisted) {
            let cleared = clearedPendingIdsByUid.get(uid);
            if (!cleared) {
                cleared = new Set<string>();
                clearedPendingIdsByUid.set(uid, cleared);
            }
            flushedIds.forEach(id => cleared!.add(id));
            pendingDirtyByUid.add(uid);
        }
        return persisted;
    };

    /**
     * すべてのリモート応答（fetch / buy / equip / reward / lateCommit）の共通確定処理。
     * 通信中に別タブが共有ストレージを更新していた場合、古い応答で巻き戻さず最新サーバー値を1回再取得する。
     * 再取得中にも別の確定処理や epoch 更新が入った場合は巻き戻りを防ぐため破棄する。
     */
    const commitRemoteSnapshot = async (
        uid: string,
        data: LeaderCosmeticsData,
        rawBefore?: RawReadResult,
        expectedMutationEpoch?: number
    ): Promise<LeaderCosmeticsData> => {
        if (expectedMutationEpoch !== undefined && getMutationEpoch(uid) !== expectedMutationEpoch) {
            return getDisplayCosmetics(uid);
        }
        if (rawBefore && rawBefore.ok) {
            const rawAfter = readRawStorage(cosmeticsStorageKey(uid));
            if (rawAfter.ok && rawAfter.value !== rawBefore.value) {
                const refetchMutationEpoch = expectedMutationEpoch ?? getMutationEpoch(uid);
                const refetched = await deps.remote.fetchCosmetics(uid);
                const rawAfterRefetch = readRawStorage(cosmeticsStorageKey(uid));
                // 同一ストア内で新しい更新が始まったか、再取得開始時の値よりさらに別タブが更新したなら古い再取得結果を破棄する
                // （再取得の契機になった同一 rawAfter.value の遅延 storage イベントでは破棄しない）
                if (getMutationEpoch(uid) !== refetchMutationEpoch) {
                    return getDisplayCosmetics(uid);
                }
                if (rawAfterRefetch.ok && rawAfterRefetch.value !== rawAfter.value) {
                    return getDisplayCosmetics(uid);
                }
                if (refetched.status === 'found') {
                    return saveAndNotify(uid, refetched.data).data;
                }
                if (refetched.status === 'missing') {
                    return saveAndNotify(uid, createInitialCosmetics()).data;
                }
                snapshotDirtyByUid.delete(uid);
                const refreshed = getDisplayCosmetics(uid);
                notify(uid, refreshed);
                return refreshed;
            }
        }
        return saveAndNotify(uid, data).data;
    };

    /** enqueueMutation 内でのみ呼ぶこと。50件ずつ分割送信し、確定した matchId 集合を返す */
    const flushPendingLocked = async (
        uid: string
    ): Promise<{ ok: boolean; confirmedIds: Set<string>; data: LeaderCosmeticsData }> => {
        const confirmedIds = new Set<string>();
        while (true) {
            const pending = readPendingRewards(uid).filter(item => !confirmedIds.has(item.matchId));
            if (pending.length === 0) {
                return { ok: true, confirmedIds, data: getDisplayCosmetics(uid) };
            }
            const batch = pending.slice(0, REWARD_FLUSH_BATCH_SIZE);
            const rawBefore = readRawStorage(cosmeticsStorageKey(uid));
            const res = await deps.remote.applyRewards(uid, batch);
            if (!res.ok) {
                return { ok: false, confirmedIds, data: getDisplayCosmetics(uid) };
            }
            const idsToRemove = res.appliedIds ?? batch.map(item => item.matchId);
            const flushedIds = new Set(idsToRemove);
            flushedIds.forEach(id => confirmedIds.add(id));
            removeFlushedRewards(uid, flushedIds);
            const flushMutationEpoch = bumpMutationEpoch(uid);
            await commitRemoteSnapshot(uid, res.data, rawBefore, flushMutationEpoch);
            if (flushedIds.size === 0) {
                return { ok: true, confirmedIds, data: getDisplayCosmetics(uid) };
            }
        }
    };

    const subscribeCosmetics = (
        playerId: string | null | undefined,
        listener: CosmeticsListener
    ): (() => void) => {
        const uid = scopeCosmeticsUid(playerId);
        let set = listenersByUid.get(uid);
        if (!set) {
            set = new Set();
            listenersByUid.set(uid, set);
        }
        set.add(listener);
        return () => {
            const current = listenersByUid.get(uid);
            if (!current) return;
            current.delete(listener);
            if (current.size === 0) listenersByUid.delete(uid);
        };
    };

    const loadLocalCosmetics = (playerId?: string | null): LeaderCosmeticsData =>
        getDisplayCosmetics(scopeCosmeticsUid(playerId));

    const getLocalEquippedFrame = (cls: ClassType, playerId?: string | null): LeaderFrameId =>
        getEquippedFrame(loadLocalCosmetics(playerId), cls);

    const syncCosmeticsWithFirebase = async (
        playerId: string | null | undefined
    ): Promise<LeaderCosmeticsData> => {
        const uid = scopeCosmeticsUid(playerId);
        if (uid === LOCAL_GUEST_UID) return getDisplayCosmetics(uid);

        if (readPendingRewards(uid).length > 0) {
            return enqueueMutation(uid, async () => {
                const flushed = await flushPendingLocked(uid);
                return flushed.data;
            });
        }

        // sync 開始時にも epoch を進め、逆順で戻ってきた古い sync 応答を破棄する
        const syncEpoch = bumpEpoch(uid);
        const syncMutationEpoch = getMutationEpoch(uid);
        const rawBefore = readRawStorage(cosmeticsStorageKey(uid));
        const fetched = await deps.remote.fetchCosmetics(uid);
        if (getEpoch(uid) !== syncEpoch) {
            return getDisplayCosmetics(uid);
        }
        if (fetched.status === 'error') {
            return getDisplayCosmetics(uid);
        }
        const authoritative = fetched.status === 'found' ? fetched.data : createInitialCosmetics();
        return commitRemoteSnapshot(uid, authoritative, rawBefore, syncMutationEpoch);
    };

    const purchaseAndEquipFrame = async (
        playerId: string | null | undefined,
        cls: ClassType,
        frameId: LeaderFrameId
    ): Promise<PurchaseAndEquipResult> => {
        const uid = scopeCosmeticsUid(playerId);
        if (!isLeaderFrameId(frameId)) {
            return { ok: false, reason: 'INVALID_FRAME', data: getDisplayCosmetics(uid) };
        }
        if (!isValidClassType(cls)) {
            return { ok: false, reason: 'INVALID_CLASS', data: getDisplayCosmetics(uid) };
        }

        if (uid === LOCAL_GUEST_UID) {
            const previous = readSnapshot(uid);
            const bought = buyFrame(previous, frameId);
            if (!bought.ok) return { ok: false, reason: bought.reason, data: getDisplayCosmetics(uid) };
            const equipped = equipFrame(bought.data, cls, frameId, bought.data.updatedAt + 1);
            if (!equipped.ok) return { ok: false, reason: equipped.reason, data: getDisplayCosmetics(uid) };
            const persisted = writeSnapshot(uid, equipped.data);
            if (!persisted) {
                writeSnapshot(uid, previous);
                notify(uid, getDisplayCosmetics(uid));
                return { ok: false, reason: 'SAVE_FAILED', data: previous };
            }
            const display = getDisplayCosmetics(uid);
            notify(uid, display);
            return { ok: true, data: display };
        }

        return enqueueMutation(uid, async () => {
            bumpEpoch(uid);
            if (readPendingRewards(uid).length > 0) {
                const flushed = await flushPendingLocked(uid);
                if (!flushed.ok) {
                    return { ok: false, reason: 'SAVE_FAILED', data: getDisplayCosmetics(uid) };
                }
            }
            const rawBefore = readRawStorage(cosmeticsStorageKey(uid));
            const res = await deps.remote.buyAndEquip(uid, cls, frameId);
            if (res.ok) {
                const doneEpoch = bumpMutationEpoch(uid);
                const data = await commitRemoteSnapshot(uid, res.data, rawBefore, doneEpoch);
                return { ok: true, data };
            }
            if (res.data) {
                const doneEpoch = bumpMutationEpoch(uid);
                const data = await commitRemoteSnapshot(uid, res.data, rawBefore, doneEpoch);
                return { ok: false, reason: res.reason, data };
            }
            return { ok: false, reason: res.reason, data: getDisplayCosmetics(uid) };
        });
    };

    const equipLeaderFrame = async (
        playerId: string | null | undefined,
        cls: ClassType,
        frameId: LeaderFrameId
    ): Promise<EquipLeaderFrameResult> => {
        const uid = scopeCosmeticsUid(playerId);
        if (!isValidClassType(cls)) {
            return { ok: false, reason: 'INVALID_CLASS', data: getDisplayCosmetics(uid) };
        }
        if (!isLeaderFrameId(frameId)) {
            return { ok: false, reason: 'NOT_OWNED', data: getDisplayCosmetics(uid) };
        }

        if (uid === LOCAL_GUEST_UID) {
            const previous = readSnapshot(uid);
            const result = equipFrame(previous, cls, frameId);
            if (!result.ok) return { ok: false, reason: result.reason, data: getDisplayCosmetics(uid) };
            const persisted = writeSnapshot(uid, result.data);
            if (!persisted) {
                writeSnapshot(uid, previous);
                notify(uid, getDisplayCosmetics(uid));
                return { ok: false, reason: 'SAVE_FAILED', data: previous };
            }
            const display = getDisplayCosmetics(uid);
            notify(uid, display);
            return { ok: true, data: display };
        }

        return enqueueMutation(uid, async () => {
            bumpEpoch(uid);
            const rawBefore = readRawStorage(cosmeticsStorageKey(uid));
            const res = await deps.remote.equip(uid, cls, frameId);
            if (res.ok) {
                const doneEpoch = bumpMutationEpoch(uid);
                const data = await commitRemoteSnapshot(uid, res.data, rawBefore, doneEpoch);
                return { ok: true, data };
            }
            if (res.data) {
                const doneEpoch = bumpMutationEpoch(uid);
                const data = await commitRemoteSnapshot(uid, res.data, rawBefore, doneEpoch);
                return { ok: false, reason: res.reason, data };
            }
            return { ok: false, reason: res.reason, data: getDisplayCosmetics(uid) };
        });
    };

    /** バナー・アイコン・プレイマットを付ける（buy: 持っていなければ買ってから） */
    const changeLook = async (
        playerId: string | null | undefined,
        slot: LookSlot,
        id: string,
        buy = false
    ): Promise<ChangeLookResult> => {
        const uid = scopeCosmeticsUid(playerId);
        if (uid === LOCAL_GUEST_UID) {
            const previous = readSnapshot(uid);
            const result = applyLookChange(previous, slot, id, buy);
            if (!result.ok) return { ...result, data: getDisplayCosmetics(uid) };
            const persisted = writeSnapshot(uid, result.data);
            if (!persisted) writeSnapshot(uid, previous);
            const display = getDisplayCosmetics(uid);
            notify(uid, display);
            return persisted ? { ok: true, data: display } : { ok: false, reason: 'SAVE_FAILED', data: display };
        }

        return enqueueMutation(uid, async (): Promise<ChangeLookResult> => {
            bumpEpoch(uid);
            // 買う時は、まだ送っていないコインを先に送る（サーバー側の残高で足りるようにする）
            if (buy && readPendingRewards(uid).length > 0 && !(await flushPendingLocked(uid)).ok) {
                return { ok: false, reason: 'SAVE_FAILED', data: getDisplayCosmetics(uid) };
            }
            const rawBefore = readRawStorage(cosmeticsStorageKey(uid));
            const res = await deps.remote.changeLook(uid, slot, id, buy);
            const data = res.data
                ? await commitRemoteSnapshot(uid, res.data, rawBefore, bumpMutationEpoch(uid))
                : getDisplayCosmetics(uid);
            return res.ok ? { ok: true, data } : { ok: false, reason: res.reason, data };
        });
    };

    const enqueuePendingForUid = (
        uid: string,
        amount: number,
        matchId: string
    ): { data: LeaderCosmeticsData; persisted: boolean; valid: boolean; queueFull: boolean; safeMatchId: string; safeAmount: number } => {
        const safeMatchId = normalizeMatchId(matchId) ?? createMatchRewardId();
        const floored = typeof amount === 'number' && Number.isFinite(amount) ? Math.floor(amount) : 0;
        if (!Number.isSafeInteger(floored) || floored <= 0) {
            return { data: getDisplayCosmetics(uid), persisted: true, valid: false, queueFull: false, safeMatchId, safeAmount: 0 };
        }
        const safeAmount = Math.min(MAX_SINGLE_REWARD, floored);
        bumpEpoch(uid);
        const snapshot = readSnapshot(uid);
        const alreadyRewarded = hasRewardedMatch(snapshot, safeMatchId);
        let persisted = !pendingDirtyByUid.has(uid);
        let queueFull = false;
        if (!alreadyRewarded) {
            clearedPendingIdsByUid.get(uid)?.delete(safeMatchId);
            const currentPending = readPendingRewards(uid, snapshot);
            if (!currentPending.some(item => item.matchId === safeMatchId)) {
                if (currentPending.length >= MAX_PENDING_REWARDS) {
                    // 既存の未同期報酬を切り捨てず、上限到達を明示する
                    queueFull = true;
                    persisted = false;
                } else {
                    const entry: PendingCoinReward = { matchId: safeMatchId, amount: safeAmount };
                    const storage = deps.getStorage();
                    if (supportsPerItemStorage(storage)) {
                        // 他タブが同時に別 matchId を書き込んでも上書きしないよう独立キーへ保存
                        memoryPendingByUid.set(uid, [...currentPending, entry]);
                        persisted = writeRawStorage(pendingRewardItemKey(uid, safeMatchId), JSON.stringify(entry));
                        if (!persisted) pendingDirtyByUid.add(uid);
                    } else {
                        persisted = writePendingRewards(uid, [...currentPending, entry]);
                    }
                }
            }
        }
        const optimistic = getDisplayCosmetics(uid);
        notify(uid, optimistic);
        return { data: optimistic, persisted, valid: true, queueFull, safeMatchId, safeAmount };
    };

    /** 対戦中に認証UIDが切り替わった際、元UIDの未同期報酬へ退避する（別アカウントの認証で送信しない） */
    const queueLocalMatchReward = (
        playerId: string | null | undefined,
        amount: number,
        matchId: string = createMatchRewardId()
    ): { data: LeaderCosmeticsData; persisted: boolean; queueFull?: boolean } => {
        const uid = scopeCosmeticsUid(playerId);
        if (uid === LOCAL_GUEST_UID) {
            const safeMatchId = normalizeMatchId(matchId) ?? createMatchRewardId();
            const previous = readSnapshot(uid);
            const applied = applyMatchCoinReward(previous, amount, safeMatchId);
            if (!applied.applied) return { data: getDisplayCosmetics(uid), persisted: true };
            const saved = saveAndNotify(uid, applied.data);
            return { data: saved.data, persisted: saved.persisted };
        }
        const queued = enqueuePendingForUid(uid, amount, matchId);
        return { data: queued.data, persisted: queued.persisted, ...(queued.queueFull ? { queueFull: true } : {}) };
    };

    const awardMatchCoins = async (
        playerId: string | null | undefined,
        amount: number,
        matchId: string = createMatchRewardId()
    ): Promise<AwardMatchCoinsResult> => {
        const uid = scopeCosmeticsUid(playerId);
        const safeMatchId = normalizeMatchId(matchId) ?? createMatchRewardId();

        if (uid === LOCAL_GUEST_UID) {
            const applied = applyMatchCoinReward(readSnapshot(uid), amount, safeMatchId);
            if (!applied.applied) {
                const persisted = !snapshotDirtyByUid.has(uid);
                return { data: getDisplayCosmetics(uid), synced: persisted, persisted };
            }
            const saved = saveAndNotify(uid, applied.data);
            return { data: saved.data, synced: saved.persisted, persisted: saved.persisted };
        }

        const queued = enqueuePendingForUid(uid, amount, safeMatchId);
        if (!queued.valid) {
            return { data: queued.data, synced: true, persisted: queued.persisted };
        }

        return enqueueMutation(uid, async () => {
            if (queued.queueFull) {
                // 上限到達時は既存キューを先にオンライン回収し、空きができたら今回分を追加送信する
                const firstFlush = await flushPendingLocked(uid);
                if (!firstFlush.ok || readPendingRewards(uid).length >= MAX_PENDING_REWARDS) {
                    return { data: getDisplayCosmetics(uid), synced: false, persisted: false, queueFull: true };
                }
                const retried = enqueuePendingForUid(uid, queued.safeAmount, queued.safeMatchId);
                const secondFlush = await flushPendingLocked(uid);
                const confirmed = secondFlush.confirmedIds.has(queued.safeMatchId) || hasRewardedMatch(readSnapshot(uid), queued.safeMatchId);
                return { data: secondFlush.data, synced: confirmed, persisted: retried.persisted };
            }
            const flushed = await flushPendingLocked(uid);
            const confirmed = flushed.confirmedIds.has(queued.safeMatchId) || hasRewardedMatch(readSnapshot(uid), queued.safeMatchId);
            return {
                data: flushed.data,
                synced: confirmed,
                persisted: queued.persisted,
            };
        });
    };

    const readKnownAccounts = (): string[] => {
        const raw = readRawStorage(KNOWN_ACCOUNTS_KEY);
        try {
            const list = raw.ok && raw.value ? JSON.parse(raw.value) as unknown : [];
            return Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string') : [];
        } catch {
            return [];
        }
    };
    const rememberAccount = (uid: string): void => {
        const known = readKnownAccounts();
        if (!known.includes(uid)) writeRawStorage(KNOWN_ACCOUNTS_KEY, JSON.stringify([...known, uid]));
    };
    /** この端末に保存が残っている uid */
    const listStoredUids = (): string[] => {
        const storage = deps.getStorage();
        if (!supportsPerItemStorage(storage)) return [];
        const uids = new Set<string>();
        for (let i = 0; i < storage.length; i += 1) {
            const key = storage.key(i) ?? '';
            if (key.startsWith(COSMETICS_STORAGE_PREFIX)) uids.add(key.slice(COSMETICS_STORAGE_PREFIX.length));
            else if (key.startsWith(PENDING_REWARDS_STORAGE_PREFIX)) uids.add(key.slice(PENDING_REWARDS_STORAGE_PREFIX.length));
            else if (key.startsWith(PENDING_REWARD_ITEM_PREFIX)) {
                const rest = key.slice(PENDING_REWARD_ITEM_PREFIX.length);
                if (rest.lastIndexOf('.') > 0) uids.add(rest.slice(0, rest.lastIndexOf('.')));
            }
        }
        return [...uids];
    };
    const forgetStored = (uid: string): void => {
        const storage = deps.getStorage();
        if (!supportsPerItemStorage(storage)) return;
        const keys = [cosmeticsStorageKey(uid), pendingRewardsStorageKey(uid)];
        for (let i = 0; i < storage.length; i += 1) {
            const key = storage.key(i);
            if (key?.startsWith(`${PENDING_REWARD_ITEM_PREFIX}${uid}.`)) keys.push(key);
        }
        keys.forEach(removeRawStorage);
        memorySnapshotByUid.delete(uid);
        memoryPendingByUid.delete(uid);
        snapshotDirtyByUid.delete(uid);
        pendingDirtyByUid.delete(uid);
        clearedPendingIdsByUid.delete(uid);
    };

    /**
     * 登録済みのアカウントでログインした時、この端末にゲストで貯めてあったコイン・買った物をアカウントに移す。
     * ゲストの保存は、アカウントに足せたと確かめてから消す（失敗したら残り、次の機会にまた移す）。移したコインの枚数を返す
     */
    const absorbGuests = async (playerId: string): Promise<number> => {
        const uid = scopeCosmeticsUid(playerId);
        if (uid === LOCAL_GUEST_UID) return 0;
        rememberAccount(uid);
        let moved = 0;
        for (const source of listStoredUids()) {
            if (source === uid || readKnownAccounts().includes(source)) continue;
            const guest = getDisplayCosmetics(source);
            if (guest.coins <= 0 && guest.ownedFrames.length <= 1 && !guest.items?.length && !guest.look) continue;
            if (source !== LOCAL_GUEST_UID) {
                try {
                    if (await deps.remote.isRegistered(source)) { rememberAccount(source); continue; }
                } catch {
                    continue;
                }
            }
            // 通信できない時のゲスト（__local__）は同じ名前で何度も貯まるので、時刻まで含めて見分ける
            const carryId = source === LOCAL_GUEST_UID ? `carry_local_${guest.updatedAt}` : `carry_${source}`;
            const done = await enqueueMutation(uid, async () => {
                const rawBefore = readRawStorage(cosmeticsStorageKey(uid));
                const res = await deps.remote.absorbGuest(uid, guest, carryId);
                if (!res.ok) return false;
                forgetStored(source);
                await commitRemoteSnapshot(uid, res.data, rawBefore, bumpMutationEpoch(uid));
                return true;
            });
            if (!done) break;
            moved += guest.coins;
        }
        return moved;
    };

    const handleLateCommit = async (
        playerId: string,
        data: LeaderCosmeticsData,
        appliedMatchIds?: readonly string[]
    ): Promise<void> => {
        const uid = scopeCosmeticsUid(playerId);
        if (appliedMatchIds && appliedMatchIds.length > 0) {
            removeFlushedRewards(uid, new Set(appliedMatchIds));
        }
        const lateMutationEpoch = bumpMutationEpoch(uid);
        const rawBefore = readRawStorage(cosmeticsStorageKey(uid));
        const current = readSnapshot(uid);
        // 遅延確定が現在ローカルより古い可能性がある場合はサーバー最新値を再取得し、mutationEpoch/storage 一致時のみ反映する
        if (data.updatedAt < current.updatedAt) {
            const refetched = await deps.remote.fetchCosmetics(uid);
            const rawAfter = readRawStorage(cosmeticsStorageKey(uid));
            if (getMutationEpoch(uid) !== lateMutationEpoch) return;
            if (rawBefore.ok && rawAfter.ok && rawAfter.value !== rawBefore.value) return;
            if (refetched.status === 'found') {
                saveAndNotify(uid, refetched.data);
            }
            return;
        }
        await commitRemoteSnapshot(uid, data, rawBefore, lateMutationEpoch);
    };

    const handleExternalStorageUpdate = (key: string | null): void => {
        if (!key) return;
        let uid: string | null = null;
        if (key.startsWith(COSMETICS_STORAGE_PREFIX)) {
            uid = key.slice(COSMETICS_STORAGE_PREFIX.length);
            snapshotDirtyByUid.delete(uid);
        } else if (key.startsWith(PENDING_REWARD_ITEM_PREFIX)) {
            const rest = key.slice(PENDING_REWARD_ITEM_PREFIX.length);
            const dotIdx = rest.lastIndexOf('.');
            uid = dotIdx > 0 ? rest.slice(0, dotIdx) : null;
            if (uid) {
                const stored = readPendingFromStorage(uid) ?? [];
                const mem = memoryPendingByUid.get(uid) ?? [];
                memoryPendingByUid.set(uid, pendingDirtyByUid.has(uid) ? mergePendingLists(stored, mem) : stored);
            }
        } else if (key.startsWith(PENDING_REWARDS_STORAGE_PREFIX)) {
            uid = key.slice(PENDING_REWARDS_STORAGE_PREFIX.length);
            if (pendingDirtyByUid.has(uid)) {
                // 保存失敗でメモリだけに存在する未同期報酬を消さず、別タブ保存分と matchId 単位で統合する
                const stored = readPendingFromStorage(uid) ?? [];
                const mem = memoryPendingByUid.get(uid) ?? [];
                const merged = mergePendingLists(stored, mem);
                writePendingRewards(uid, merged);
            } else {
                const stored = readPendingFromStorage(uid);
                if (stored !== null) memoryPendingByUid.set(uid, stored);
            }
        }
        if (!uid) return;
        bumpEpoch(uid);
        const display = getDisplayCosmetics(uid);
        notify(uid, display);
    };

    return {
        subscribeCosmetics,
        loadLocalCosmetics,
        getLocalEquippedFrame,
        syncCosmeticsWithFirebase,
        purchaseAndEquipFrame,
        equipLeaderFrame,
        changeLook,
        awardMatchCoins,
        queueLocalMatchReward,
        absorbGuests,
        handleLateCommit,
        handleExternalStorageUpdate,
    };
};
