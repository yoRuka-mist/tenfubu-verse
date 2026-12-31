// リーダー枠・コインの localStorage＋Firebase シングルトン結線
import {
    absorbGuestInFirebase,
    applyRewardsInFirebase,
    buyAndEquipFrameInFirebase,
    changeLookInFirebase,
    equipFrameInFirebase,
    getPlayerCosmetics,
    isRegisteredInFirebase,
    setLateCosmeticsCommitHandler,
} from '../firebase/playerData';
import {
    COSMETICS_STORAGE_PREFIX,
    LOCAL_GUEST_UID,
    PENDING_REWARDS_STORAGE_PREFIX,
    cosmeticsStorageKey,
    createCosmeticsStore,
    createMatchRewardId,
    pendingRewardsStorageKey,
    scopeCosmeticsUid,
    type AwardMatchCoinsResult,
    type StorageLike,
} from './leaderCosmeticsStore';

const getBrowserStorage = (): StorageLike | null => {
    try {
        return typeof localStorage !== 'undefined' ? localStorage : null;
    } catch {
        return null;
    }
};

const store = createCosmeticsStore({
    getStorage: getBrowserStorage,
    remote: {
        fetchCosmetics: getPlayerCosmetics,
        buyAndEquip: buyAndEquipFrameInFirebase,
        equip: equipFrameInFirebase,
        changeLook: changeLookInFirebase,
        applyRewards: applyRewardsInFirebase,
        absorbGuest: absorbGuestInFirebase,
        isRegistered: isRegisteredInFirebase,
    },
});

setLateCosmeticsCommitHandler((playerId, data, appliedIds) => {
    store.handleLateCommit(playerId, data, appliedIds);
});

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('storage', event => {
        store.handleExternalStorageUpdate(event.key);
    });
}

export {
    COSMETICS_STORAGE_PREFIX,
    LOCAL_GUEST_UID,
    PENDING_REWARDS_STORAGE_PREFIX,
    cosmeticsStorageKey,
    createMatchRewardId,
    pendingRewardsStorageKey,
    scopeCosmeticsUid,
    type AwardMatchCoinsResult,
};

export const {
    subscribeCosmetics,
    loadLocalCosmetics,
    getLocalEquippedFrame,
    syncCosmeticsWithFirebase,
    purchaseAndEquipFrame,
    equipLeaderFrame,
    changeLook,
    awardMatchCoins,
    queueLocalMatchReward,
} = store;

// ===== ゲストで貯めたコインを、ログインしたアカウントへ移す =====
let movedCoins = 0;
const movedListeners = new Set<() => void>();

/** ログインした時・開いた時に呼ぶ（移す物が無ければ何もしない） */
export const moveGuestCoinsTo = async (uid: string): Promise<void> => {
    const moved = await store.absorbGuests(uid);
    if (moved <= 0) return;
    movedCoins += moved;
    movedListeners.forEach(listener => listener());
};
/** 移したコインの枚数（知らせるのは 1 回だけなので、読んだら 0 に戻る） */
export const takeMovedCoins = (): number => {
    const moved = movedCoins;
    movedCoins = 0;
    return moved;
};
export const onGuestCoinsMoved = (listener: () => void): (() => void) => {
    movedListeners.add(listener);
    return () => { movedListeners.delete(listener); };
};
