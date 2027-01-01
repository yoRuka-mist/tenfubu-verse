// 追加リーダー枠カタログ・コイン報酬・購入/装備・未同期報酬適用の純粋ロジック
// Node の scripts/check-*.mjs から直接読み込まれるため、実行時 import は拡張子付きにすること
import type { ClassType } from './types';
import { LOOK_ITEMS, LOOK_SLOTS, findLookItem, isPaidLookKey, lookKey, type LookSlot, type PlayerLook } from './looks.ts';

export type LeaderFrameId = 'n' | 'b' | 'a' | 'c'
    | 'suichiku' | 'shiden' | 'rikka' | 'hatou' | 'karakuri' | 'kitsunebi' | 'hakuyoku' | 'ryurin';

export interface LeaderFrameDef {
    id: LeaderFrameId;
    name: string;
    price: number;
    file: string;
    /** 枠画像の内径比率（実測値。足す時は docs/v2/art/customize/frames.py が出す） */
    rin: number;
    desc: string;
}

export const DEFAULT_LEADER_FRAME: LeaderFrameId = 'n';
export const MAX_COINS = 999_999;
export const MAX_SINGLE_REWARD = 50;
export const MAX_PENDING_REWARDS = 500;
export const REWARD_FLUSH_BATCH_SIZE = 50;

export const LEADER_FRAMES: readonly LeaderFrameDef[] = [
    {
        id: 'n',
        name: 'ノーマル',
        price: 0,
        file: '/ui/frame_n.png',
        rin: 0.40152156025155744,
        desc: '黒藍の漆に真鍮の縁。定番の枠',
    },
    {
        id: 'b',
        name: '紅蓮',
        price: 300,
        file: '/ui/frame_b.png',
        rin: 0.4198758477483726,
        desc: '黒漆に朱と金の炎飾り、上に紋の鋲',
    },
    {
        id: 'a',
        name: '蒼月',
        price: 300,
        file: '/ui/frame_a.png',
        rin: 0.42245994495657413,
        desc: '藍と銀の雲彫り、右上に三日月',
    },
    {
        id: 'c',
        name: '桜金',
        price: 450,
        file: '/ui/frame_c.png',
        rin: 0.41355173860343897,
        desc: '金の唐草に桜と紅白の水引',
    },
    {
        id: 'suichiku',
        name: '翠竹',
        price: 300,
        file: '/ui/frame_suichiku.webp',
        rin: 0.3753,
        desc: '竹の節をかたどった翡翠に、金の帯と笹の葉',
    },
    {
        id: 'shiden',
        name: '紫電',
        price: 300,
        file: '/ui/frame_shiden.webp',
        rin: 0.4156,
        desc: '黒紫の漆を走る稲妻と紫水晶',
    },
    {
        id: 'rikka',
        name: '雪華',
        price: 300,
        file: '/ui/frame_rikka.webp',
        rin: 0.3670,
        desc: '霜の銀に雪の結晶と氷柱',
    },
    {
        id: 'hatou',
        name: '波濤',
        price: 300,
        file: '/ui/frame_hatou.webp',
        rin: 0.4155,
        desc: '群青に青海波、寄せる大波と真珠',
    },
    {
        id: 'karakuri',
        name: '機巧',
        price: 300,
        file: '/ui/frame_karakuri.webp',
        rin: 0.4043,
        desc: '黒鉄と真鍮の歯車に水色の光',
    },
    {
        id: 'kitsunebi',
        name: '狐火',
        price: 300,
        file: '/ui/frame_kitsunebi.webp',
        rin: 0.3854,
        desc: '朱漆にしめ縄、青白い狐火',
    },
    {
        id: 'hakuyoku',
        name: '白翼',
        price: 450,
        file: '/ui/frame_hakuyoku.webp',
        rin: 0.4019,
        desc: '白と淡い金に、両脇を包む翼',
    },
    {
        id: 'ryurin',
        name: '龍鱗',
        price: 450,
        file: '/ui/frame_ryurin.webp',
        rin: 0.4046,
        desc: '翠の鱗に巻きつく金の龍',
    },
] as const;

export const LEADER_FRAME_IDS: readonly LeaderFrameId[] = LEADER_FRAMES.map(frame => frame.id);

const FRAME_DEF_MAP = LEADER_FRAMES.reduce<Record<LeaderFrameId, LeaderFrameDef>>((acc, frame) => {
    acc[frame.id] = frame;
    return acc;
}, {} as Record<LeaderFrameId, LeaderFrameDef>);

const VALID_CLASSES: readonly ClassType[] = ['SENKA', 'AJA', 'YORUKA', 'TSUBUMARU', 'GENEI'];
const SAFE_MATCH_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const BANNED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export interface LeaderCosmeticsData {
    coins: number;
    ownedFrames: LeaderFrameId[];
    equippedByClass: Partial<Record<ClassType, LeaderFrameId>>;
    updatedAt: number;
    /** 買ったバナー・プレイマットなど（looks.ts の lookKey）。無い時は項目ごと書かない */
    items?: string[];
    /** 選んでいるバナー・アイコン・プレイマット。既定の物は書かない */
    look?: PlayerLook;
    /** 付与済み試合IDマップ（打ち切りなしで古い再送を重複排除する） */
    rewardedMatches?: Record<string, true>;
}

export interface PendingCoinReward {
    matchId: string;
    amount: number;
}

export const isValidClassType = (value: unknown): value is ClassType =>
    typeof value === 'string' && (VALID_CLASSES as readonly string[]).includes(value);

export const isLeaderFrameId = (value: unknown): value is LeaderFrameId =>
    typeof value === 'string' && Object.prototype.hasOwnProperty.call(FRAME_DEF_MAP, value);

export const sanitizeFrameId = (value: unknown): LeaderFrameId =>
    isLeaderFrameId(value) ? value : DEFAULT_LEADER_FRAME;

export const getFrameDef = (frameId: LeaderFrameId | undefined): LeaderFrameDef =>
    FRAME_DEF_MAP[sanitizeFrameId(frameId)];

export const createInitialCosmetics = (): LeaderCosmeticsData => ({
    coins: 0,
    ownedFrames: [DEFAULT_LEADER_FRAME],
    equippedByClass: {},
    updatedAt: 0,
});

const extractValues = (value: unknown): unknown[] => {
    if (Array.isArray(value)) return value;
    if (value && typeof value === 'object') return Object.values(value as Record<string, unknown>);
    return [];
};

const normalizeSafeNonNegInt = (value: unknown, max: number = Number.MAX_SAFE_INTEGER): number => {
    if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
    const floored = Math.floor(value);
    if (!Number.isSafeInteger(floored) || floored <= 0) return 0;
    return Math.min(max, floored);
};

export const normalizeMatchId = (value: unknown): string | null => {
    if (typeof value !== 'string') return null;
    if (!SAFE_MATCH_ID_RE.test(value)) return null;
    if (BANNED_KEYS.has(value)) return null;
    return value;
};

const normalizeRewardedMatches = (
    rawMap: unknown,
    rawLegacyIds: unknown
): Record<string, true> => {
    const out: Record<string, true> = {};
    if (rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap)) {
        for (const [key, val] of Object.entries(rawMap as Record<string, unknown>)) {
            if (val !== true) continue;
            const id = normalizeMatchId(key);
            if (id) out[id] = true;
        }
    }
    for (const item of extractValues(rawLegacyIds)) {
        const id = normalizeMatchId(item);
        if (id) out[id] = true;
    }
    return out;
};

const copyOwnedRewardedMatches = (
    rewardedMatches: Record<string, true> | undefined
): Record<string, true> | undefined => {
    if (!rewardedMatches) return undefined;
    const keys = Object.keys(rewardedMatches);
    if (keys.length === 0) return undefined;
    const copy: Record<string, true> = {};
    for (const key of keys) {
        if (rewardedMatches[key] === true && normalizeMatchId(key)) copy[key] = true;
    }
    return Object.keys(copy).length > 0 ? copy : undefined;
};

const withOptionalRewardedMatches = (
    data: LeaderCosmeticsData,
    rewardedMatches: Record<string, true> | undefined
): LeaderCosmeticsData => {
    const copy = copyOwnedRewardedMatches(rewardedMatches);
    return copy ? { ...data, rewardedMatches: copy } : data;
};

export const normalizeCosmetics = (raw: unknown): LeaderCosmeticsData => {
    if (!raw || typeof raw !== 'object') return createInitialCosmetics();
    const obj = raw as Record<string, unknown>;

    const coins = normalizeSafeNonNegInt(obj.coins, MAX_COINS);

    const ownedSet = new Set<LeaderFrameId>([DEFAULT_LEADER_FRAME]);
    for (const item of extractValues(obj.ownedFrames)) {
        if (isLeaderFrameId(item)) ownedSet.add(item);
    }
    // カタログ順で重複なく安定化する
    const ownedFrames = LEADER_FRAME_IDS.filter(id => ownedSet.has(id));

    const equippedByClass: Partial<Record<ClassType, LeaderFrameId>> = {};
    if (obj.equippedByClass && typeof obj.equippedByClass === 'object') {
        const eq = obj.equippedByClass as Record<string, unknown>;
        for (const cls of VALID_CLASSES) {
            const val = eq[cls];
            if (val === undefined) continue;
            equippedByClass[cls] = isLeaderFrameId(val) && ownedSet.has(val) ? val : DEFAULT_LEADER_FRAME;
        }
    }

    const updatedAt = normalizeSafeNonNegInt(obj.updatedAt);
    const rewardedMatches = normalizeRewardedMatches(obj.rewardedMatches, obj.rewardedMatchIds);

    const items = [...new Set(extractValues(obj.items).filter(isPaidLookKey))].sort();
    const look: PlayerLook = {};
    const rawLook = (obj.look && typeof obj.look === 'object' ? obj.look : {}) as Record<string, unknown>;
    for (const slot of LOOK_SLOTS) {
        const item = findLookItem(slot, rawLook[slot]);
        if (item && item !== LOOK_ITEMS[slot][0] && (item.price <= 0 || items.includes(lookKey(slot, item.id)))) look[slot] = item.id;
    }

    return {
        coins, ownedFrames, equippedByClass, updatedAt,
        ...(items.length > 0 ? { items } : {}),
        ...(Object.keys(look).length > 0 ? { look } : {}),
        ...(Object.keys(rewardedMatches).length > 0 ? { rewardedMatches } : {}),
    };
};

/** コイン・枠だけを変える時に、ほかのきせかえを落とさないための写し */
const keepLooks = (data: LeaderCosmeticsData): Pick<LeaderCosmeticsData, 'items' | 'look'> => ({
    ...(data.items ? { items: [...data.items] } : {}),
    ...(data.look ? { look: { ...data.look } } : {}),
});

export type RewardGameMode = 'CPU' | 'HOST' | 'JOIN' | 'CASUAL_MATCH' | 'RANKED_MATCH' | 'RANDOM_MATCH' | 'SPECTATE';

export const calculateMatchCoinReward = (params: {
    gameMode: RewardGameMode;
    isWin: boolean;
    turnCount: number;
    victoryReason?: string;
}): number => {
    const { gameMode, isWin, turnCount, victoryReason } = params;
    if (gameMode === 'SPECTATE') return 0;
    // 序盤即降参によるコイン稼ぎ防止（敗北側のみ 0、勝利側は満額獲得）
    if (!isWin && victoryReason === 'surrender' && turnCount < 3) return 0;
    if (gameMode === 'CPU') return isWin ? 25 : 10;
    return isWin ? 50 : 20;
};

export const canBuyFrame = (data: LeaderCosmeticsData, frameId: LeaderFrameId): boolean => {
    if (!isLeaderFrameId(frameId)) return false;
    const normalized = normalizeCosmetics(data);
    if (normalized.ownedFrames.includes(frameId)) return false;
    return normalized.coins >= getFrameDef(frameId).price;
};

export type BuyFrameFailureReason = 'INVALID_FRAME' | 'ALREADY_OWNED' | 'INSUFFICIENT_COINS' | 'SAVE_FAILED' | 'TIMEOUT';

export type BuyFrameResult =
    | { ok: true; data: LeaderCosmeticsData }
    | { ok: false; reason: BuyFrameFailureReason; data: LeaderCosmeticsData };

export const buyFrame = (
    data: LeaderCosmeticsData,
    frameId: LeaderFrameId,
    now: number = Date.now()
): BuyFrameResult => {
    const current = normalizeCosmetics(data);
    if (!isLeaderFrameId(frameId)) {
        return { ok: false, reason: 'INVALID_FRAME', data: current };
    }
    if (current.ownedFrames.includes(frameId)) {
        return { ok: false, reason: 'ALREADY_OWNED', data: current };
    }
    const price = getFrameDef(frameId).price;
    if (current.coins < price) {
        return { ok: false, reason: 'INSUFFICIENT_COINS', data: current };
    }
    const ownedSet = new Set<LeaderFrameId>([...current.ownedFrames, frameId]);
    const next = withOptionalRewardedMatches({
        coins: current.coins - price,
        ownedFrames: LEADER_FRAME_IDS.filter(id => ownedSet.has(id)),
        equippedByClass: { ...current.equippedByClass },
        updatedAt: Math.max(current.updatedAt + 1, normalizeSafeNonNegInt(now)),
        ...keepLooks(current),
    }, current.rewardedMatches);
    return { ok: true, data: next };
};

export type EquipFrameFailureReason = 'NOT_OWNED' | 'INVALID_CLASS' | 'SAVE_FAILED' | 'TIMEOUT';

export type EquipFrameResult =
    | { ok: true; data: LeaderCosmeticsData }
    | { ok: false; reason: EquipFrameFailureReason; data: LeaderCosmeticsData };

export const equipFrame = (
    data: LeaderCosmeticsData,
    cls: ClassType,
    frameId: LeaderFrameId,
    now: number = Date.now()
): EquipFrameResult => {
    const current = normalizeCosmetics(data);
    if (!isValidClassType(cls)) {
        return { ok: false, reason: 'INVALID_CLASS', data: current };
    }
    if (!isLeaderFrameId(frameId) || !current.ownedFrames.includes(frameId)) {
        return { ok: false, reason: 'NOT_OWNED', data: current };
    }
    const next = withOptionalRewardedMatches({
        coins: current.coins,
        ownedFrames: [...current.ownedFrames],
        equippedByClass: { ...current.equippedByClass, [cls]: frameId },
        updatedAt: Math.max(current.updatedAt + 1, normalizeSafeNonNegInt(now)),
        ...keepLooks(current),
    }, current.rewardedMatches);
    return { ok: true, data: next };
};

export type ChangeLookFailureReason = 'INVALID_ITEM' | 'NOT_OWNED' | 'INSUFFICIENT_COINS' | 'SAVE_FAILED' | 'TIMEOUT';
export type ChangeLookResult =
    | { ok: true; data: LeaderCosmeticsData }
    | { ok: false; reason: ChangeLookFailureReason; data: LeaderCosmeticsData };

export const ownsLook = (data: LeaderCosmeticsData, slot: LookSlot, id: string): boolean => {
    const item = findLookItem(slot, id);
    return !!item && (item.price <= 0 || (data.items ?? []).includes(lookKey(slot, id)));
};

/** バナー・アイコン・プレイマットを付ける。buy が true なら、持っていない物は買ってから付ける（持っていれば代金は取らない） */
export const changeLook = (
    data: LeaderCosmeticsData,
    slot: LookSlot,
    id: string,
    buy: boolean,
    now: number = Date.now()
): ChangeLookResult => {
    const current = normalizeCosmetics(data);
    const item = findLookItem(slot, id);
    if (!item) return { ok: false, reason: 'INVALID_ITEM', data: current };
    const owned = ownsLook(current, slot, id);
    if (!owned && !buy) return { ok: false, reason: 'NOT_OWNED', data: current };
    if (!owned && current.coins < item.price) return { ok: false, reason: 'INSUFFICIENT_COINS', data: current };
    return {
        ok: true,
        data: normalizeCosmetics({
            ...current,
            coins: owned ? current.coins : current.coins - item.price,
            items: owned ? current.items : [...(current.items ?? []), lookKey(slot, id)],
            look: { ...current.look, [slot]: id },
            updatedAt: Math.max(current.updatedAt + 1, normalizeSafeNonNegInt(now)),
        }),
    };
};

/** 装備枠の高速判定（付与済み履歴全体の再正規化を避けて O(1) で返す） */
export const getEquippedFrame = (data: LeaderCosmeticsData | null | undefined, cls: ClassType): LeaderFrameId => {
    if (!data || !isValidClassType(cls)) return DEFAULT_LEADER_FRAME;
    const id = data.equippedByClass?.[cls];
    if (!isLeaderFrameId(id) || id === DEFAULT_LEADER_FRAME) return DEFAULT_LEADER_FRAME;
    return Array.isArray(data.ownedFrames) && data.ownedFrames.includes(id) ? id : DEFAULT_LEADER_FRAME;
};

export interface ApplyRewardResult {
    applied: boolean;
    duplicate: boolean;
    data: LeaderCosmeticsData;
}

export const applyMatchCoinReward = (
    data: LeaderCosmeticsData,
    amount: number,
    matchId: string,
    now: number = Date.now()
): ApplyRewardResult => {
    const current = normalizeCosmetics(data);
    const safeAmount = normalizeSafeNonNegInt(amount, MAX_SINGLE_REWARD);
    const safeMatchId = normalizeMatchId(matchId);
    if (safeAmount <= 0 || !safeMatchId) {
        return { applied: false, duplicate: false, data: current };
    }
    const rewarded = current.rewardedMatches ?? {};
    if (Object.prototype.hasOwnProperty.call(rewarded, safeMatchId)) {
        return { applied: false, duplicate: true, data: current };
    }
    const next: LeaderCosmeticsData = {
        coins: Math.min(MAX_COINS, current.coins + safeAmount),
        ownedFrames: [...current.ownedFrames],
        equippedByClass: { ...current.equippedByClass },
        updatedAt: Math.max(current.updatedAt + 1, normalizeSafeNonNegInt(now)),
        ...keepLooks(current),
        rewardedMatches: { ...rewarded, [safeMatchId]: true },
    };
    return { applied: true, duplicate: false, data: next };
};

/**
 * ゲストで貯めたコインと買った物を、ログインしたアカウントに足す。carryId ごとに 1 回だけ（付与済みの印に残す）。
 * 付けている物は、アカウント側でまだ何も選んでいない所だけ引き継ぐ
 */
export const absorbGuestCosmetics = (
    data: LeaderCosmeticsData,
    guestData: LeaderCosmeticsData,
    carryId: string,
    now: number = Date.now()
): { changed: boolean; data: LeaderCosmeticsData } => {
    const current = normalizeCosmetics(data);
    const guest = normalizeCosmetics(guestData);
    const id = normalizeMatchId(carryId);
    if (!id || hasOwn(current.rewardedMatches, id)) return { changed: false, data: current };
    return {
        changed: true,
        data: normalizeCosmetics({
            coins: Math.min(MAX_COINS, current.coins + guest.coins),
            ownedFrames: [...current.ownedFrames, ...guest.ownedFrames],
            equippedByClass: { ...guest.equippedByClass, ...current.equippedByClass },
            items: [...(current.items ?? []), ...(guest.items ?? [])],
            look: { ...guest.look, ...current.look },
            updatedAt: Math.max(current.updatedAt + 1, normalizeSafeNonNegInt(now)),
            rewardedMatches: { ...current.rewardedMatches, [id]: true },
        }),
    };
};

const hasOwn = (map: Record<string, true> | undefined, id: string): boolean => !!map && Object.prototype.hasOwnProperty.call(map, id);

export interface ApplyPendingRewardsResult {
    changed: boolean;
    appliedIds: string[];
    data: LeaderCosmeticsData;
}

/** O(N + M) 一括適用（冒頭で1回だけ正規化・履歴コピーを行う） */
export const applyPendingRewards = (
    data: LeaderCosmeticsData,
    rewards: readonly PendingCoinReward[],
    now: number = Date.now()
): ApplyPendingRewardsResult => {
    const base = normalizeCosmetics(data);
    if (rewards.length === 0) {
        return { changed: false, appliedIds: [], data: base };
    }
    let coins = base.coins;
    let updatedAt = base.updatedAt;
    const rewarded: Record<string, true> = base.rewardedMatches ? { ...base.rewardedMatches } : {};
    const appliedIds: string[] = [];
    const safeNow = normalizeSafeNonNegInt(now);

    for (const reward of rewards) {
        const safeAmount = normalizeSafeNonNegInt(reward.amount, MAX_SINGLE_REWARD);
        const safeMatchId = normalizeMatchId(reward.matchId);
        if (safeAmount <= 0 || !safeMatchId) continue;
        if (Object.prototype.hasOwnProperty.call(rewarded, safeMatchId)) continue;
        coins = Math.min(MAX_COINS, coins + safeAmount);
        rewarded[safeMatchId] = true;
        updatedAt = Math.max(updatedAt + 1, safeNow);
        appliedIds.push(safeMatchId);
    }

    if (appliedIds.length === 0) {
        return { changed: false, appliedIds: [], data: base };
    }
    return {
        changed: true,
        appliedIds,
        data: {
            coins,
            ownedFrames: base.ownedFrames,
            equippedByClass: base.equippedByClass,
            updatedAt,
            ...keepLooks(base),
            rewardedMatches: rewarded,
        },
    };
};
