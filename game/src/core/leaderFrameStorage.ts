// リーダー枠・コインの localStorage＋Firebase シングルトン結線
import {
    applyRewardsInFirebase,
    buyAndEquipFrameInFirebase,
    changeLookInFirebase,
    equipFrameInFirebase,
    getPlayerCosmetics,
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
