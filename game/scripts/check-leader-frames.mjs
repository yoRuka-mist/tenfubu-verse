// 追加リーダー枠カタログ・購入/装備・コイン報酬・実エンジン降参・実Firebase SDKオフライン・UID分離・競合の検証
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { deleteApp, initializeApp } from 'firebase/app';
import * as firebaseDb from 'firebase/database';
const { getDatabase, goOffline } = firebaseDb;
import {
    LEADER_FRAMES,
    LEADER_FRAME_IDS,
    DEFAULT_LEADER_FRAME,
    MAX_COINS,
    MAX_PENDING_REWARDS,
    MAX_SINGLE_REWARD,
    REWARD_FLUSH_BATCH_SIZE,
    isLeaderFrameId,
    isValidClassType,
    sanitizeFrameId,
    getFrameDef,
    getEquippedFrame,
    createInitialCosmetics,
    normalizeCosmetics,
    normalizeMatchId,
    calculateMatchCoinReward,
    canBuyFrame,
    buyFrame,
    equipFrame,
    applyMatchCoinReward,
    applyPendingRewards,
} from '../src/core/leaderFrames.ts';
import {
    COSMETICS_STORAGE_PREFIX,
    PENDING_REWARDS_STORAGE_PREFIX,
    PENDING_REWARD_ITEM_PREFIX,
    cosmeticsStorageKey,
    createCosmeticsStore,
    pendingRewardsStorageKey,
    pendingRewardItemKey,
} from '../src/core/leaderCosmeticsStore.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectDir = path.resolve(__dirname, '..');
const publicUiDir = path.resolve(projectDir, 'public/ui');

// --- Helpers ---
const createMemoryStorage = () => {
    const map = new Map();
    return {
        data: map,
        get length() { return map.size; },
        key: (index) => Array.from(map.keys())[index] ?? null,
        getItem: (key) => (map.has(key) ? map.get(key) : null),
        setItem: (key, value) => { map.set(key, String(value)); },
        removeItem: (key) => { map.delete(key); },
    };
};
const countPendingInStorage = (storage, uid) => {
    const seen = new Set();
    const legacyRaw = storage.getItem(pendingRewardsStorageKey(uid));
    if (legacyRaw) {
        for (const item of JSON.parse(legacyRaw)) seen.add(item.matchId);
    }
    const prefix = `${PENDING_REWARD_ITEM_PREFIX}${uid}.`;
    for (let i = 0; i < (storage.length ?? 0); i += 1) {
        const k = storage.key(i);
        if (k && k.startsWith(prefix)) {
            const raw = storage.getItem(k);
            if (raw) seen.add(JSON.parse(raw).matchId);
        }
    }
    return seen.size;
};
const getPendingItemsInStorage = (storage, uid) => {
    const map = new Map();
    const legacyRaw = storage.getItem(pendingRewardsStorageKey(uid));
    if (legacyRaw) {
        for (const item of JSON.parse(legacyRaw)) map.set(item.matchId, item);
    }
    const prefix = `${PENDING_REWARD_ITEM_PREFIX}${uid}.`;
    for (let i = 0; i < (storage.length ?? 0); i += 1) {
        const k = storage.key(i);
        if (k && k.startsWith(prefix)) {
            const raw = storage.getItem(k);
            if (raw) {
                const parsed = JSON.parse(raw);
                map.set(parsed.matchId, parsed);
            }
        }
    }
    return [...map.values()];
};

const createThrowingStorage = () => ({
    getItem: () => null,
    setItem: () => { throw new Error('QuotaExceededError'); },
});

const createDeferred = () => {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
};

const createMockFirebase = (initialByUid = {}) => {
    const db = new Map(Object.entries(initialByUid).map(([k, v]) => [k, structuredClone(v)]));
    let writeCount = 0;
    let rewardCallCount = 0;
    let fetchError = false;
    let buyError = false;
    let equipError = false;
    let rewardError = false;
    let fetchHook = null;

    const runTx = (uid, fn) => {
        const current = db.has(uid) ? structuredClone(db.get(uid)) : null;
        const out = fn(current);
        if (out.ok && out.write !== undefined) {
            db.set(uid, structuredClone(out.write));
            writeCount += 1;
        }
        return out.result;
    };

    return {
        db,
        get writeCount() { return writeCount; },
        get rewardCallCount() { return rewardCallCount; },
        setFetchError(v) { fetchError = v; },
        setBuyError(v) { buyError = v; },
        setEquipError(v) { equipError = v; },
        setRewardError(v) { rewardError = v; },
        setFetchHook(fn) { fetchHook = fn; },
        api: {
            async fetchCosmetics(uid) {
                if (fetchHook) return fetchHook(uid, db);
                if (fetchError) return { status: 'error', error: new Error('network down') };
                if (!db.has(uid)) return { status: 'missing' };
                return { status: 'found', data: normalizeCosmetics(structuredClone(db.get(uid))) };
            },
            async buyAndEquip(uid, cls, frameId) {
                if (buyError) return { ok: false, reason: 'SAVE_FAILED' };
                return runTx(uid, (current) => {
                    const base = normalizeCosmetics(current);
                    const bought = buyFrame(base, frameId);
                    if (!bought.ok) return { ok: false, result: { ok: false, reason: bought.reason, data: base } };
                    const equipped = equipFrame(bought.data, cls, frameId, bought.data.updatedAt + 1);
                    if (!equipped.ok) return { ok: false, result: { ok: false, reason: equipped.reason, data: base } };
                    return { ok: true, write: equipped.data, result: { ok: true, data: structuredClone(equipped.data) } };
                });
            },
            async equip(uid, cls, frameId) {
                if (equipError) return { ok: false, reason: 'SAVE_FAILED' };
                return runTx(uid, (current) => {
                    const base = normalizeCosmetics(current);
                    const equipped = equipFrame(base, cls, frameId);
                    if (!equipped.ok) return { ok: false, result: { ok: false, reason: equipped.reason, data: base } };
                    return { ok: true, write: equipped.data, result: { ok: true, data: structuredClone(equipped.data) } };
                });
            },
            async applyRewards(uid, rewards) {
                rewardCallCount += 1;
                if (rewardError) return { ok: false, error: new Error('offline') };
                return runTx(uid, (current) => {
                    const base = normalizeCosmetics(current);
                    const applied = applyPendingRewards(base, rewards);
                    const batchIds = rewards.map(r => normalizeMatchId(r.matchId)).filter(Boolean);
                    if (!applied.changed) {
                        return { ok: true, result: { ok: true, data: base, appliedIds: batchIds } };
                    }
                    return { ok: true, write: applied.data, result: { ok: true, data: structuredClone(applied.data), appliedIds: batchIds } };
                });
            },
        },
    };
};

// 1. カタログ定義と画像ファイル実在・内径比率チェック
assert.deepEqual(LEADER_FRAME_IDS.slice(0, 4), ['n', 'b', 'a', 'c']);
assert.equal(new Set(LEADER_FRAME_IDS).size, LEADER_FRAMES.length, '枠の id が重なっている');
assert.equal(DEFAULT_LEADER_FRAME, 'n');
for (const frame of LEADER_FRAMES) {
    assert.ok(frame.price >= 0);
    assert.ok(frame.rin > 0.35 && frame.rin < 0.48);
    assert.ok(fs.existsSync(path.join(publicUiDir, path.basename(frame.file))));
}
assert.equal(getFrameDef('n').price, 0);
assert.equal(getFrameDef('b').name, '紅蓮');
assert.equal(getFrameDef('b').price, 300);
assert.equal(getFrameDef('a').name, '蒼月');
assert.equal(getFrameDef('a').price, 300);
assert.equal(getFrameDef('c').name, '桜金');
assert.equal(getFrameDef('c').price, 450);

// 2. ID / クラス / matchId 検証
assert.equal(isLeaderFrameId('n'), true);
assert.equal(isLeaderFrameId('b'), true);
assert.equal(isLeaderFrameId('a'), true);
assert.equal(isLeaderFrameId('c'), true);
assert.equal(isLeaderFrameId('x'), false);
assert.equal(isLeaderFrameId('toString'), false);
assert.equal(isLeaderFrameId('__proto__'), false);
assert.equal(isValidClassType('SENKA'), true);
assert.equal(isValidClassType('INVALID'), false);
assert.equal(sanitizeFrameId('invalid'), 'n');
assert.equal(normalizeMatchId('m_123-abc'), 'm_123-abc');
assert.equal(normalizeMatchId('bad/key'), null);
assert.equal(normalizeMatchId('__proto__'), null);

// 3. normalizeCosmetics（境界値・旧 rewardedMatchIds 移行・新 rewardedMatches 無欠損保持）
const dirty = normalizeCosmetics({
    coins: -50.8,
    ownedFrames: { 0: 'b', 1: 'b', 2: 'hack', 3: 'a' },
    equippedByClass: { SENKA: 'b', AJA: 'c', YORUKA: 'hack' },
    updatedAt: 1000,
    rewardedMatchIds: ['legacy_1', 'bad/key', ...Array.from({ length: 60 }, (_, i) => `id_${i}`)],
    rewardedMatches: { new_ok: true, not_bool: 'yes', 'bad.key': true },
});
assert.equal(dirty.coins, 0);
assert.deepEqual(dirty.ownedFrames, ['n', 'b', 'a']);
assert.equal(dirty.equippedByClass.SENKA, 'b');
assert.equal(dirty.equippedByClass.AJA, 'n');
assert.equal(dirty.equippedByClass.YORUKA, 'n');
assert.equal(dirty.rewardedMatches.legacy_1, true);
assert.equal(dirty.rewardedMatches.id_0, true);
assert.equal(dirty.rewardedMatches.id_59, true);
assert.equal(dirty.rewardedMatches.new_ok, true);
assert.equal(dirty.rewardedMatches.not_bool, undefined);
assert.equal(Object.keys(dirty.rewardedMatches).length, 62, 'all valid match IDs retained without 50-item eviction');

assert.equal(normalizeCosmetics({ coins: 1e20 }).coins, 0);
assert.equal(normalizeCosmetics({ coins: Infinity }).coins, 0);
assert.equal(normalizeCosmetics({ coins: Number.NaN }).coins, 0);
assert.equal(normalizeCosmetics({ coins: 2_000_000 }).coins, MAX_COINS);
assert.equal(normalizeCosmetics({ updatedAt: 1e20 }).updatedAt, 0);
assert.deepEqual(normalizeCosmetics(null), createInitialCosmetics());

// 4. コイン報酬計算 & 純粋ミューテータ
assert.equal(calculateMatchCoinReward({ gameMode: 'HOST', isWin: true, turnCount: 5, victoryReason: 'normal' }), 50);
assert.equal(calculateMatchCoinReward({ gameMode: 'JOIN', isWin: false, turnCount: 6, victoryReason: 'normal' }), 20);
assert.equal(calculateMatchCoinReward({ gameMode: 'CPU', isWin: true, turnCount: 5, victoryReason: 'normal' }), 25);
assert.equal(calculateMatchCoinReward({ gameMode: 'CPU', isWin: false, turnCount: 5, victoryReason: 'normal' }), 10);
assert.equal(calculateMatchCoinReward({ gameMode: 'SPECTATE', isWin: true, turnCount: 8, victoryReason: 'normal' }), 0);
assert.equal(calculateMatchCoinReward({ gameMode: 'HOST', isWin: false, turnCount: 2, victoryReason: 'surrender' }), 0);
assert.equal(calculateMatchCoinReward({ gameMode: 'CPU', isWin: false, turnCount: 1, victoryReason: 'surrender' }), 0);
assert.equal(calculateMatchCoinReward({ gameMode: 'CPU', isWin: false, turnCount: 3, victoryReason: 'surrender' }), 10);

const poor = { ...createInitialCosmetics(), coins: 299 };
assert.equal(canBuyFrame(poor, 'invalid'), false);
assert.equal(buyFrame(poor, 'invalid', 100).reason, 'INVALID_FRAME');
assert.equal(buyFrame(poor, 'b', 100).reason, 'INSUFFICIENT_COINS');

const rich = { ...createInitialCosmetics(), coins: 500, rewardedMatches: { match_0: true } };
const bought = buyFrame(rich, 'b', 200);
assert.equal(bought.ok, true);
assert.equal(bought.data.coins, 200);
assert.equal(bought.data.rewardedMatches.match_0, true);
assert.equal(buyFrame(bought.data, 'b', 300).reason, 'ALREADY_OWNED');
assert.equal(equipFrame(bought.data, 'UNKNOWN', 'b', 400).reason, 'INVALID_CLASS');
const eq1 = equipFrame(bought.data, 'SENKA', 'b', 400);
assert.equal(eq1.ok, true);
assert.equal(eq1.data.rewardedMatches.match_0, true);

const rew1 = applyMatchCoinReward(eq1.data, 999, 'match_1', 500);
assert.equal(rew1.applied, true);
assert.equal(rew1.data.coins, 200 + MAX_SINGLE_REWARD);
assert.equal(applyMatchCoinReward(rew1.data, 50, 'match_1', 501).duplicate, true);
assert.equal(applyMatchCoinReward({ ...createInitialCosmetics(), coins: MAX_COINS - 10 }, 50, 'cap_1', 502).data.coins, MAX_COINS);

// 5. engine CONCEDE / battleSync getStateCheck(winReason) / SpectatorHub.startRematch / real playerData factory
const stubConfigPlugin = {
    name: 'stub-firebase-config',
    setup(b) {
        b.onResolve({ filter: /^\.\/config$/ }, (args) => {
            if (args.importer.replace(/\\/g, '/').endsWith('/src/firebase/playerData.ts')) {
                return { path: 'stub-firebase-config', namespace: 'stub' };
            }
            return null;
        });
        b.onResolve({ filter: /^firebase\/database$/ }, () => ({
            path: 'stub-firebase-database',
            namespace: 'stub-fb-db',
        }));
        b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
            contents: 'export const database = {}; export const auth = {};',
            loader: 'js',
        }));
        b.onLoad({ filter: /.*/, namespace: 'stub-fb-db' }, () => ({
            contents: `
                const d = globalThis.__tenfubuTestFbDb;
                export const ref = d.ref;
                export const get = d.get;
                export const set = d.set;
                export const update = d.update;
                export const runTransaction = d.runTransaction;
                export const push = d.push;
                export const onValue = d.onValue;
                export const query = d.query;
                export const limitToLast = d.limitToLast;
            `,
            loader: 'js',
        }));
    },
};

globalThis.__tenfubuTestFbDb = firebaseDb;

const bundle = await build({
    stdin: {
        contents: `
            export { initializeGame, gameReducer } from './src/core/engine.ts';
            export { getStateCheck } from './src/network/battleSync.ts';
            export { SpectatorHub } from './src/network/SpectatorHub.ts';
            export { createFirebaseCosmeticsApi } from './src/firebase/playerData.ts';
        `,
        resolveDir: projectDir,
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
    logLevel: 'silent',
    plugins: [stubConfigPlugin],
});
const { initializeGame, gameReducer, getStateCheck, SpectatorHub, createFirebaseCosmeticsApi } = await import(
    'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64')
);

const origLog = console.log;
const origWarn = console.warn;
console.log = () => {};
console.warn = () => {};
let concededT1;
let concededT3;
let normalOver;
let rematchFresh;
try {
    const t1 = initializeGame('P1', 'SENKA', 'CPU', 'AJA', 123, true);
    t1.turnCount = 1;
    concededT1 = gameReducer(t1, { type: 'CONCEDE', playerId: 'p1' });
    normalOver = { ...concededT1, winReason: undefined };
    const t3 = initializeGame('P1', 'SENKA', 'CPU', 'AJA', 123, true);
    t3.turnCount = 3;
    concededT3 = gameReducer(t3, { type: 'CONCEDE', playerId: 'p1' });
    rematchFresh = initializeGame('P1', 'SENKA', 'P2', 'AJA', 456, true);
} finally {
    console.log = origLog;
    console.warn = origWarn;
}

assert.equal(concededT1.phase, 'GAME_OVER');
assert.equal(concededT1.winReason, 'SURRENDER');
assert.equal(calculateMatchCoinReward({ gameMode: 'CPU', isWin: false, turnCount: concededT1.turnCount, victoryReason: 'surrender' }), 0);
assert.equal(calculateMatchCoinReward({ gameMode: 'CPU', isWin: false, turnCount: concededT3.turnCount, victoryReason: 'surrender' }), 10);
// M5: getStateCheck のハッシュに winReason が含まれる
assert.notEqual(getStateCheck(concededT1).hash, getStateCheck(normalOver).hash, 'getStateCheck hash must reflect winReason');

// SpectatorHub.startRematch の初回送信スナップショットに新枠が入る
{
    const sent = [];
    const handlers = {};
    const conn = {
        peer: 'spec-1',
        open: true,
        bufferSize: 0,
        metadata: { protocol: 2 },
        dataChannel: { bufferedAmount: 0 },
        send(msg) { sent.push(msg); },
        on(ev, cb) { handlers[ev] = cb; },
        close() {},
    };
    const origL = console.log;
    console.log = () => {};
    try {
        const hub = new SpectatorHub(() => {});
        hub.accept(conn);
        handlers.open?.();
        hub.setLeaderFrames({ p1: 'n', p2: 'b' });
        hub.record(rematchFresh, 'normal', true);
        sent.length = 0;
        hub.startRematch(rematchFresh, { p1: 'c', p2: 'a' });
        const snap = JSON.parse(sent.find(m => m.type === 'SPECTATE_STATE').snapshot);
        assert.equal(snap.players.p1.leaderFrame, 'c');
        assert.equal(snap.players.p2.leaderFrame, 'a');
        hub.close();
    } finally {
        console.log = origL;
    }
}

// 6. H1: 実 Firebase SDK オフライン状態で再試行しても未確定キャッシュの誤認（ALREADY_OWNED / pending=0）が起きない
{
    const testApp = initializeApp(
        { apiKey: 'dummy', databaseURL: 'http://127.0.0.1:1?ns=tenfubu-offline-test', projectId: 'tenfubu-offline-test' },
        `offline-test-${Date.now()}`
    );
    const offlineDb = getDatabase(testApp);
    goOffline(offlineDb);
    const storage = createMemoryStorage();
    storage.setItem(cosmeticsStorageKey('offlineUser'), JSON.stringify({
        coins: 500, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 1,
    }));
    const realApi = createFirebaseCosmeticsApi(offlineDb, { timeoutMs: 120 });
    const store = createCosmeticsStore({ getStorage: () => storage, remote: realApi });
    const prevWarn = console.warn;
    console.warn = () => {};
    try {
        const buy1 = await store.purchaseAndEquipFrame('offlineUser', 'SENKA', 'b');
        const buy2 = await store.purchaseAndEquipFrame('offlineUser', 'SENKA', 'b');
        assert.equal(buy1.ok, false);
        assert.equal(buy1.reason, 'SAVE_FAILED');
        assert.equal(buy2.ok, false);
        assert.equal(buy2.reason, 'SAVE_FAILED', 'second offline buy must NOT misreport ALREADY_OWNED');
        assert.equal(store.loadLocalCosmetics('offlineUser').coins, 500);

        const rew1 = await store.awardMatchCoins('offlineUser', 25, 'off_m1');
        assert.equal(rew1.synced, false);
        assert.equal(countPendingInStorage(storage, 'offlineUser'), 1);
        const rew2 = await store.awardMatchCoins('offlineUser', 25, 'off_m1');
        assert.equal(rew2.synced, false);
        assert.equal(countPendingInStorage(storage, 'offlineUser'), 1, 'pending must stay queued while offline');
    } finally {
        console.warn = prevWarn;
        await deleteApp(testApp);
    }
}

// 7. H2: storage 利用不可 / setItem 例外でもサーバー値表示とオンライン報酬送信が失われない
for (const [label, getStorage] of [
    ['null-storage', () => null],
    ['throwing-storage', () => createThrowingStorage()],
]) {
    const fb = createMockFirebase({
        u1: { coins: 500, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 10 },
    });
    const store = createCosmeticsStore({ getStorage, remote: fb.api });
    const synced = await store.syncCosmeticsWithFirebase('u1');
    assert.equal(synced.coins, 500, `${label}: synced balance must remain visible`);
    const awarded = await store.awardMatchCoins('u1', 25, `mem_${label}`);
    assert.equal(awarded.synced, true, `${label}: online reward must still send`);
    assert.equal(awarded.persisted, false, `${label}: persisted flag reports storage failure`);
    assert.equal(awarded.data.coins, 525);
    assert.equal(fb.db.get('u1').coins, 525);
    // オフライン＋ストレージ失敗の両方なら synced=false, persisted=false を返す
    fb.setRewardError(true);
    const lost = await store.awardMatchCoins('u1', 25, `lost_${label}`);
    assert.equal(lost.synced, false);
    assert.equal(lost.persisted, false);
}

// 8. M1 & M2: 未同期報酬51件が分割送信で全額回収され、51件後の第1試合再送も重複排除される
{
    const storage = createMemoryStorage();
    const fb = createMockFirebase({
        u1: { coins: 0, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 1 },
    });
    const store = createCosmeticsStore({ getStorage: () => storage, remote: fb.api });
    await store.syncCosmeticsWithFirebase('u1');
    fb.setRewardError(true);
    for (let i = 1; i <= 51; i += 1) {
        await store.awardMatchCoins('u1', 25, `streak_${i}`);
    }
    assert.equal(countPendingInStorage(storage, 'u1'), 51, 'all 51 pending rewards preserved');
    fb.setRewardError(false);
    const recovered = await store.syncCosmeticsWithFirebase('u1');
    assert.equal(recovered.coins, 51 * 25, 'all 51 rewards flushed (1275)');
    assert.equal(fb.db.get('u1').coins, 1275);
    assert.equal(countPendingInStorage(storage, 'u1'), 0);
    assert.ok(fb.rewardCallCount >= 51 + Math.ceil(51 / REWARD_FLUSH_BATCH_SIZE));

    // M2: 50件超経過後に最初の試合IDを再送しても重複付与されない
    const dup = await store.awardMatchCoins('u1', 25, 'streak_1');
    assert.equal(dup.data.coins, 1275, 'match #1 must still be deduplicated after 51 matches');
    assert.equal(fb.db.get('u1').coins, 1275);
}

// 9. M3: 同一ストア逆順 sync ＆ 共有ストレージ 2 ストア間の競合防止
{
    const storage = createMemoryStorage();
    const fb = createMockFirebase({ u1: { coins: 200, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 2 } });
    const dSlow = createDeferred();
    const dFast = createDeferred();
    let callIdx = 0;
    fb.setFetchHook(() => (++callIdx === 1 ? dSlow.promise : dFast.promise));
    const store = createCosmeticsStore({ getStorage: () => storage, remote: fb.api });
    const pSlow = store.syncCosmeticsWithFirebase('u1');
    const pFast = store.syncCosmeticsWithFirebase('u1');
    dFast.resolve({ status: 'found', data: { coins: 200, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 2 } });
    await pFast;
    dSlow.resolve({ status: 'found', data: { coins: 500, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 1 } });
    const slowRes = await pSlow;
    assert.equal(slowRes.coins, 200, 'older slow sync must not overwrite newer fast sync');
}
{
    const sharedStorage = createMemoryStorage();
    const fb = createMockFirebase({ u1: { coins: 0, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 1 } });
    const dStale = createDeferred();
    let staleUsed = false;
    fb.setFetchHook((uid, db) => {
        if (!staleUsed) {
            staleUsed = true;
            return dStale.promise;
        }
        return Promise.resolve({ status: 'found', data: normalizeCosmetics(structuredClone(db.get(uid))) });
    });
    const tabA = createCosmeticsStore({ getStorage: () => sharedStorage, remote: fb.api });
    const tabB = createCosmeticsStore({ getStorage: () => sharedStorage, remote: fb.api });
    const staleSyncB = tabB.syncCosmeticsWithFirebase('u1');
    await tabA.awardMatchCoins('u1', 25, 'tab_a_win');
    dStale.resolve({ status: 'found', data: { coins: 0, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 1 } });
    const afterB = await staleSyncB;
    assert.equal(afterB.coins, 25, 'tabB stale sync must not revert shared storage written by tabA');
    assert.equal(JSON.parse(sharedStorage.getItem(cosmeticsStorageKey('u1'))).coins, 25);
}

// 10. M4: queueLocalMatchReward で元 UID へ隔離退避
{
    const storage = createMemoryStorage();
    const fb = createMockFirebase({
        userA: { coins: 100, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 1 },
        userB: { coins: 50, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 1 },
    });
    const store = createCosmeticsStore({ getStorage: () => storage, remote: fb.api });
    await store.syncCosmeticsWithFirebase('userA');
    await store.syncCosmeticsWithFirebase('userB');
    store.queueLocalMatchReward('userA', 25, 'switch_match_1');
    assert.equal(store.loadLocalCosmetics('userB').coins, 50, 'userB unaffected');
    assert.equal(fb.db.get('userB').coins, 50, 'userB Firebase unaffected');
    assert.equal(store.loadLocalCosmetics('userA').coins, 125, 'userA keeps queued reward');
    const flushedA = await store.syncCosmeticsWithFirebase('userA');
    assert.equal(flushedA.coins, 125);
    assert.equal(fb.db.get('userA').coins, 125);
}

// 11. Cycle 1 回帰（アカウント分離・取得失敗保護・同時購入Tx・改ざん無効化）
{
    const storage = createMemoryStorage();
    const fb = createMockFirebase({
        userA: { coins: 500, ownedFrames: ['n', 'b'], equippedByClass: { SENKA: 'b' }, updatedAt: 9999 },
    });
    const store = createCosmeticsStore({ getStorage: () => storage, remote: fb.api });
    await store.syncCosmeticsWithFirebase('userA');
    assert.equal((await store.syncCosmeticsWithFirebase('userB')).coins, 0);
    assert.equal(fb.db.has('userB'), false);
    assert.ok(COSMETICS_STORAGE_PREFIX.endsWith('.') && PENDING_REWARDS_STORAGE_PREFIX.endsWith('.'));
}
{
    const storage = createMemoryStorage();
    storage.setItem(cosmeticsStorageKey('userA'), JSON.stringify({ coins: 500, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 9999 }));
    const fb = createMockFirebase({ userA: { coins: 800, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 100 } });
    fb.setFetchError(true);
    const store = createCosmeticsStore({ getStorage: () => storage, remote: fb.api });
    assert.equal((await store.syncCosmeticsWithFirebase('userA')).coins, 500);
    assert.equal(fb.writeCount, 0);
    assert.equal(fb.db.get('userA').coins, 800);
}
{
    const fb = createMockFirebase({ userA: { coins: 600, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 100 } });
    const sA = createCosmeticsStore({ getStorage: () => createMemoryStorage(), remote: fb.api });
    const sB = createCosmeticsStore({ getStorage: () => createMemoryStorage(), remote: fb.api });
    const [bA, bB] = await Promise.all([
        sA.purchaseAndEquipFrame('userA', 'SENKA', 'b'),
        sB.purchaseAndEquipFrame('userA', 'AJA', 'a'),
    ]);
    assert.equal(bA.ok && bB.ok, true);
    assert.equal(fb.db.get('userA').coins, 0);
    assert.deepEqual(fb.db.get('userA').ownedFrames, ['n', 'b', 'a']);
}
{
    const storage = createMemoryStorage();
    storage.setItem(cosmeticsStorageKey('userA'), JSON.stringify({
        coins: 999999, ownedFrames: ['n', 'b', 'a', 'c'], equippedByClass: { SENKA: 'c' }, updatedAt: 9999999999999,
    }));
    const fb = createMockFirebase({ userA: { coins: 100, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 10 } });
    const store = createCosmeticsStore({ getStorage: () => storage, remote: fb.api });
    assert.equal((await store.syncCosmeticsWithFirebase('userA')).coins, 100);
    assert.equal(fb.writeCount, 0);
}

// 12. Part 1-5 回帰テスト: H4・M6・M8・M9・M10・L4
// H4: 別タブ storage イベントでメモリ未保存の報酬が消えず、対象 matchId の確定で synced を判定する
{
    let failWrites = true;
    const sharedMap = new Map();
    const sharedStorage = {
        getItem: (k) => (sharedMap.has(k) ? sharedMap.get(k) : null),
        setItem: (k, v) => {
            if (failWrites) throw new Error('QuotaExceededError');
            sharedMap.set(k, String(v));
        },
    };
    const fb = createMockFirebase({
        u1: { coins: 100, ownedFrames: ['n', 'b'], equippedByClass: {}, updatedAt: 1 },
    });
    const dEquip = createDeferred();
    const origEquip = fb.api.equip;
    let firstEquip = true;
    fb.api.equip = async (...args) => {
        if (firstEquip) {
            firstEquip = false;
            await dEquip.promise;
        }
        return origEquip(...args);
    };
    const tabA = createCosmeticsStore({ getStorage: () => sharedStorage, remote: fb.api });
    const equipP = tabA.equipLeaderFrame('u1', 'SENKA', 'b');
    // タブAが容量不足でメモリのみに 25 コイン保持
    const rewardAP = tabA.awardMatchCoins('u1', 25, 'h4_tabA_25');
    // タブBが別試合 10 コインを共有ストレージへ書き込む
    sharedMap.set(pendingRewardsStorageKey('u1'), JSON.stringify([{ matchId: 'h4_tabB_10', amount: 10 }]));
    tabA.handleExternalStorageUpdate(pendingRewardsStorageKey('u1'));
    // 装備完了 -> タブAの 25 とタブBの 10 の両方が送信され合計 135 になること
    dEquip.resolve();
    await equipP;
    const resA = await rewardAP;
    assert.equal(resA.synced, true, 'H4: target matchId confirmed on server');
    assert.equal(fb.db.get('u1').coins, 135, 'H4: both tabA (25) and tabB (10) rewards must reach Firebase');
    failWrites = false;
}

// M6: タブAの購入応答が遅延中にタブBが報酬を確定しても、共有キャッシュ・表示が巻き戻らない
{
    const sharedStorage = createMemoryStorage();
    const fb = createMockFirebase({
        u1: { coins: 600, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 1 },
    });
    const dBuy = createDeferred();
    const origBuy = fb.api.buyAndEquip;
    fb.api.buyAndEquip = async (uid, cls, frameId) => {
        const res = await origBuy(uid, cls, frameId);
        await dBuy.promise;
        return res;
    };
    const tabA = createCosmeticsStore({ getStorage: () => sharedStorage, remote: fb.api });
    const tabB = createCosmeticsStore({ getStorage: () => sharedStorage, remote: fb.api });
    await tabA.syncCosmeticsWithFirebase('u1');
    const buyP = tabA.purchaseAndEquipFrame('u1', 'SENKA', 'b'); // 600->300
    await new Promise(r => setTimeout(r, 15));
    await tabB.awardMatchCoins('u1', 25, 'm6_tabB_25'); // 300->325
    dBuy.resolve();
    const buyRes = await buyP;
    assert.equal(buyRes.ok, true);
    assert.equal(buyRes.data.coins, 325, 'M6: delayed buy response must refetch latest 325');
    assert.equal(JSON.parse(sharedStorage.getItem(cosmeticsStorageKey('u1'))).coins, 325);
    assert.equal(fb.db.get('u1').coins, 325);
}

// M8: 未同期報酬が 500 件満杯で 501 件目が来ても最古の m_0 を切り捨てず、synced=false/persisted=false/queueFull=true を返す
{
    const storage = createMemoryStorage();
    const fb = createMockFirebase({ u1: { coins: 0, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 1 } });
    fb.setRewardError(true);
    const store = createCosmeticsStore({ getStorage: () => storage, remote: fb.api });
    await store.syncCosmeticsWithFirebase('u1');
    for (let i = 0; i < MAX_PENDING_REWARDS; i += 1) {
        await store.awardMatchCoins('u1', 25, `cap_${i}`);
    }
    const overflow = await store.awardMatchCoins('u1', 25, `cap_${MAX_PENDING_REWARDS}`);
    assert.equal(overflow.synced, false);
    assert.equal(overflow.persisted, false);
    assert.equal(overflow.queueFull, true);
    const savedPending = getPendingItemsInStorage(storage, 'u1');
    assert.equal(savedPending.length, MAX_PENDING_REWARDS);
    assert.ok(savedPending.some(item => item.matchId === 'cap_0'), 'M8: oldest pending reward must NOT be evicted');
}

// M9: ゲストでストレージ保存失敗時は報酬 synced=false/persisted=false、購入/装備は SAVE_FAILED + ロールバック
{
    const storage = createThrowingStorage();
    const fb = createMockFirebase();
    const store = createCosmeticsStore({ getStorage: () => storage, remote: fb.api });
    const gRew = await store.awardMatchCoins(null, 25, 'guest_fail_1');
    assert.equal(gRew.synced, false);
    assert.equal(gRew.persisted, false);
    // 正常ストレージで 500 コイン作って、直後だけ書き込み失敗させる
    let throwSave = false;
    const map = new Map();
    const flakyStorage = {
        getItem: (k) => (map.has(k) ? map.get(k) : null),
        setItem: (k, v) => {
            if (throwSave) throw new Error('QuotaExceededError');
            map.set(k, String(v));
        },
    };
    const store2 = createCosmeticsStore({ getStorage: () => flakyStorage, remote: fb.api });
    await store2.awardMatchCoins(null, 50, 'g_seed');
    flakyStorage.setItem(cosmeticsStorageKey('__local__'), JSON.stringify({ coins: 500, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 1 }));
    throwSave = true;
    const gBuy = await store2.purchaseAndEquipFrame(null, 'SENKA', 'b');
    assert.equal(gBuy.ok, false);
    assert.equal(gBuy.reason, 'SAVE_FAILED');
    assert.equal(store2.loadLocalCosmetics(null).coins, 500, 'M9: guest balance rolled back on save failure');
    assert.deepEqual(store2.loadLocalCosmetics(null).ownedFrames, ['n']);
}

// M10: 1,000履歴 + 500未同期でも applyPendingRewards と getEquippedFrame が高速
{
    const rewardedMatches = {};
    for (let i = 0; i < 1000; i += 1) rewardedMatches[`old_${i}`] = true;
    const bigData = { coins: 100, ownedFrames: ['n', 'b'], equippedByClass: { SENKA: 'b' }, updatedAt: 10, rewardedMatches };
    const manyPending = Array.from({ length: 500 }, (_, i) => ({ matchId: `new_${i}`, amount: 1 }));
    const t0 = performance.now();
    const applied = applyPendingRewards(bigData, manyPending);
    const eq = getEquippedFrame(applied.data, 'SENKA');
    const elapsedMs = performance.now() - t0;
    assert.equal(applied.data.coins, 600);
    assert.equal(eq, 'b');
    assert.ok(elapsedMs < 150, `M10: expected <150ms, took ${elapsedMs.toFixed(1)}ms`);
}

// L4: createFirebaseCosmeticsApi 単体の並列呼び出しでも最大同時実行数は 1（userCosmetics パス使用も確認）
{
    let activeTx = 0;
    let maxActiveTx = 0;
    const origRunTx = globalThis.__tenfubuTestFbDb.runTransaction;
    const origOnValue = globalThis.__tenfubuTestFbDb.onValue;
    const pathsSeen = [];
    const mockDb = {};
    globalThis.__tenfubuTestFbDb = {
        ...globalThis.__tenfubuTestFbDb,
        ref: (_db, p) => { pathsSeen.push(p); return { path: p }; },
        get: async () => ({ exists: () => true, val: () => ({ coins: 600, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 1 }) }),
        onValue: (r, cb) => {
            setTimeout(() => cb({ val: () => (r.path === '.info/connected' ? true : { coins: 600, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 1 }) }), 5);
            return () => {};
        },
        runTransaction: async (_r, updater) => {
            activeTx += 1;
            maxActiveTx = Math.max(maxActiveTx, activeTx);
            await new Promise(res => setTimeout(res, 25));
            const next = updater({ coins: 600, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 1 });
            activeTx -= 1;
            return { committed: true, snapshot: { exists: () => true, val: () => next } };
        },
    };
    const l4Bundle = await build({
        stdin: { contents: "export { createFirebaseCosmeticsApi, cosmeticsDbPath } from './src/firebase/playerData.ts';", resolveDir: projectDir },
        bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent', plugins: [stubConfigPlugin],
    });
    const { createFirebaseCosmeticsApi: createApiL4, cosmeticsDbPath } = await import(
        'data:text/javascript;base64,' + Buffer.from(l4Bundle.outputFiles[0].contents).toString('base64')
    );
    try {
        assert.equal(cosmeticsDbPath('abc'), 'userCosmetics/abc', 'M10: cosmetics moved out of /players');
        const apiL4 = createApiL4(mockDb, { timeoutMs: 2000 });
        await Promise.all([
            apiL4.buyAndEquip('abc', 'SENKA', 'b'),
            apiL4.buyAndEquip('abc', 'AJA', 'a'),
        ]);
        assert.equal(maxActiveTx, 1, 'L4: concurrent API calls must serialize to max 1 in-flight transaction');
        assert.ok(pathsSeen.includes('userCosmetics/abc'));
    } finally {
        globalThis.__tenfubuTestFbDb.runTransaction = origRunTx;
        globalThis.__tenfubuTestFbDb.onValue = origOnValue;
        globalThis.__tenfubuTestFbDb = firebaseDb;
    }
}

// 13. Codex Cycle 1 回帰テスト: H1・H2・M1・M2
// H1: saveMatchRecord が duration 未指定時に undefined プロパティを送らない（Firebase RTDB 互換）
{
    let capturedRecord = null;
    const origSet = globalThis.__tenfubuTestFbDb.set;
    const origPush = globalThis.__tenfubuTestFbDb.push;
    globalThis.__tenfubuTestFbDb = {
        ...globalThis.__tenfubuTestFbDb,
        ref: (_db, p) => ({ path: p }),
        push: () => ({ key: 'm_test_h1', path: 'matches/m_test_h1' }),
        set: async (_r, val) => { capturedRecord = val; },
    };
    const h1Bundle = await build({
        stdin: { contents: "export { saveMatchRecord } from './src/firebase/playerData.ts';", resolveDir: projectDir },
        bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent', plugins: [stubConfigPlugin],
    });
    const { saveMatchRecord } = await import(
        'data:text/javascript;base64,' + Buffer.from(h1Bundle.outputFiles[0].contents).toString('base64')
    );
    try {
        const origLogH1 = console.log;
        console.log = () => {};
        try {
            await saveMatchRecord({
                gameMode: 'RANKED_MATCH',
                myPlayerId: 'p1', myPlayerName: 'A', myPlayerClass: 'SENKA', myRatingBefore: 1000, myRatingAfter: 1020, myIsFirst: true,
                opponentPlayerId: 'p2', opponentPlayerName: 'B', opponentPlayerClass: 'AJA', opponentRatingBefore: 1000, opponentRatingAfter: 980,
                winnerId: 'p1',
            });
        } finally {
            console.log = origLogH1;
        }
        assert.equal(Object.prototype.hasOwnProperty.call(capturedRecord, 'duration'), false, 'H1: omit duration when undefined');
        assert.equal(Object.prototype.hasOwnProperty.call(capturedRecord, 'turnCount'), false, 'omit turnCount when undefined');
        assert.equal(Object.prototype.hasOwnProperty.call(capturedRecord, 'finishReason'), false, 'omit finishReason when undefined');
        assert.equal(Object.values(capturedRecord).includes(undefined), false, 'H1: no undefined properties sent to RTDB');
        const origLogH1b = console.log;
        console.log = () => {};
        try {
            await saveMatchRecord({
                gameMode: 'CASUAL_MATCH',
                myPlayerId: 'p1', myPlayerName: 'A', myPlayerClass: 'SENKA', myRatingBefore: 1000, myRatingAfter: 1000, myIsFirst: true,
                opponentPlayerId: 'p2', opponentPlayerName: 'B', opponentPlayerClass: 'AJA', opponentRatingBefore: 1000, opponentRatingAfter: 1000,
                winnerId: 'p1',
                turnCount: 4,
                finishReason: 'surrender',
            });
        } finally {
            console.log = origLogH1b;
        }
        assert.equal(capturedRecord.turnCount, 4, 'turnCount persisted when provided');
        assert.equal(capturedRecord.finishReason, 'surrender', 'finishReason persisted when provided');
        assert.equal(Object.values(capturedRecord).includes(undefined), false);
    } finally {
        globalThis.__tenfubuTestFbDb.set = origSet;
        globalThis.__tenfubuTestFbDb.push = origPush;
        globalThis.__tenfubuTestFbDb = firebaseDb;
    }
}

// H2: 2タブが両方とも保存成功で同時書き込みしても、独立キーによりどちらの未同期報酬も失わない
{
    const sharedStorage = createMemoryStorage();
    const fb = createMockFirebase({ u1: { coins: 0, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 1 } });
    fb.setRewardError(true);
    const tabA = createCosmeticsStore({ getStorage: () => sharedStorage, remote: fb.api });
    const tabB = createCosmeticsStore({ getStorage: () => sharedStorage, remote: fb.api });
    await tabA.syncCosmeticsWithFirebase('u1');
    await tabB.syncCosmeticsWithFirebase('u1');
    const [resA, resB] = await Promise.all([
        tabA.awardMatchCoins('u1', 20, 'h2_a1'),
        tabB.awardMatchCoins('u1', 50, 'h2_b1'),
    ]);
    assert.equal(resA.persisted, true);
    assert.equal(resB.persisted, true);
    tabA.handleExternalStorageUpdate(pendingRewardItemKey('u1', 'h2_b1'));
    tabB.handleExternalStorageUpdate(pendingRewardItemKey('u1', 'h2_a1'));
    assert.equal(tabA.loadLocalCosmetics('u1').coins, 70, 'H2: tabA sees both 20 and 50');
    assert.equal(tabB.loadLocalCosmetics('u1').coins, 70, 'H2: tabB sees both 20 and 50');
    fb.setRewardError(false);
    const flushed = await tabA.syncCosmeticsWithFirebase('u1');
    assert.equal(flushed.coins, 70, 'H2: both rewards synced to Firebase');
    assert.equal(fb.db.get('u1').coins, 70);
    assert.equal(countPendingInStorage(sharedStorage, 'u1'), 0);
}

// M1: タイムアウトが連続しても先行Tx完了前にUIDロックが解除されず、最大同時実行数 1 を維持する
{
    let activeTx = 0;
    let maxActiveTx = 0;
    const dTxA = createDeferred();
    const origRunTx = globalThis.__tenfubuTestFbDb.runTransaction;
    const origOnValue = globalThis.__tenfubuTestFbDb.onValue;
    globalThis.__tenfubuTestFbDb = {
        ...globalThis.__tenfubuTestFbDb,
        ref: (_db, p) => ({ path: p }),
        onValue: (r, cb) => {
            setTimeout(() => cb({ val: () => (r.path === '.info/connected' ? true : { coins: 600, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 1 }) }), 2);
            return () => {};
        },
        runTransaction: async (_r, updater) => {
            activeTx += 1;
            maxActiveTx = Math.max(maxActiveTx, activeTx);
            await dTxA.promise;
            const next = updater({ coins: 600, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 1 });
            activeTx -= 1;
            return { committed: true, snapshot: { exists: () => true, val: () => next } };
        },
    };
    const m1Bundle = await build({
        stdin: { contents: "export { createFirebaseCosmeticsApi } from './src/firebase/playerData.ts';", resolveDir: projectDir },
        bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent', plugins: [stubConfigPlugin],
    });
    const { createFirebaseCosmeticsApi: createApiM1 } = await import(
        'data:text/javascript;base64,' + Buffer.from(m1Bundle.outputFiles[0].contents).toString('base64')
    );
    const prevWarn = console.warn;
    console.warn = () => {};
    try {
        const apiM1 = createApiM1({}, { timeoutMs: 40 });
        const buyA = await apiM1.buyAndEquip('m1u', 'SENKA', 'b');
        const buyB = await apiM1.buyAndEquip('m1u', 'AJA', 'a');
        const buyC = await apiM1.buyAndEquip('m1u', 'YORUKA', 'c');
        assert.equal(buyA.ok, false);
        assert.equal(buyA.reason, 'TIMEOUT');
        assert.equal(buyB.ok, false);
        assert.equal(buyC.ok, false);
        assert.equal(maxActiveTx, 1, 'M1: lock must remain held across consecutive timeouts');
        dTxA.resolve();
        await new Promise(r => setTimeout(r, 30));
    } finally {
        console.warn = prevWarn;
        globalThis.__tenfubuTestFbDb.runTransaction = origRunTx;
        globalThis.__tenfubuTestFbDb.onValue = origOnValue;
        globalThis.__tenfubuTestFbDb = firebaseDb;
    }
}

// M2: タブ間競合後の再取得中に同一ストアで購入が確定しても、古い再取得結果で巻き戻らない
{
    const sharedStorage = createMemoryStorage();
    const fb = createMockFirebase({ u1: { coins: 400, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 2 } });
    const dRefetch = createDeferred();
    let fetchCount = 0;
    fb.setFetchHook((uid, db) => {
        fetchCount += 1;
        if (fetchCount === 1) {
            // 1回目の fetch の間に別タブがストレージを書き換えて commitRemoteSnapshot の再取得を起動する
            sharedStorage.setItem(cosmeticsStorageKey('u1'), JSON.stringify({ coins: 400, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 2, note: 'other_tab' }));
            return Promise.resolve({ status: 'found', data: { coins: 400, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 2 } });
        }
        if (fetchCount === 2) {
            return dRefetch.promise;
        }
        return Promise.resolve({ status: 'found', data: normalizeCosmetics(structuredClone(db.get(uid))) });
    });
    const store = createCosmeticsStore({ getStorage: () => sharedStorage, remote: fb.api });
    sharedStorage.setItem(cosmeticsStorageKey('u1'), JSON.stringify({ coins: 400, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 2 }));
    const syncP = store.syncCosmeticsWithFirebase('u1');
    await new Promise(r => setTimeout(r, 10));
    const buyRes = await store.purchaseAndEquipFrame('u1', 'SENKA', 'b');
    assert.equal(buyRes.ok, true);
    assert.equal(buyRes.data.coins, 100);
    assert.equal(fetchCount >= 2, true, 'M2: commitRemoteSnapshot refetch path must have been exercised');
    // 古い再取得応答（400）が後から到着しても 100 へ巻き戻らないこと
    dRefetch.resolve({ status: 'found', data: { coins: 400, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 2 } });
    const syncRes = await syncP;
    assert.equal(syncRes.coins, 100, 'M2: stale refetch must NOT revert newer purchase');
    assert.deepEqual(store.loadLocalCosmetics('u1').ownedFrames, ['n', 'b']);
}

// 14. Codex Cycle 2 回帰テスト: H2移行（書込失敗・別タブ同時保存）・M2外部storage通知中の再取得
// H2-a: 旧形式20コインを個別キーへ移行中に書込失敗しても旧形式キーを消さない
{
    let failPerItemWrite = true;
    const map = new Map();
    const flakyStorage = {
        get length() { return map.size; },
        key: (i) => Array.from(map.keys())[i] ?? null,
        getItem: (k) => (map.has(k) ? map.get(k) : null),
        setItem: (k, v) => {
            if (failPerItemWrite && k.startsWith(PENDING_REWARD_ITEM_PREFIX)) throw new Error('QuotaExceededError');
            map.set(k, String(v));
        },
        removeItem: (k) => { map.delete(k); },
    };
    map.set(pendingRewardsStorageKey('u1'), JSON.stringify([{ matchId: 'mig_fail_1', amount: 20 }]));
    const fb = createMockFirebase({ u1: { coins: 0, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 1 } });
    fb.setRewardError(true);
    const store = createCosmeticsStore({ getStorage: () => flakyStorage, remote: fb.api });
    await store.awardMatchCoins('u1', 10, 'mig_fail_2');
    // 強制的に旧形式キー更新通知を経由させても旧形式20は消えない
    store.handleExternalStorageUpdate(pendingRewardsStorageKey('u1'));
    failPerItemWrite = false;
    const reloaded = createCosmeticsStore({ getStorage: () => flakyStorage, remote: fb.api });
    assert.ok(reloaded.loadLocalCosmetics('u1').coins >= 20, 'H2-a: legacy 20 coins must survive failed per-item migration');
    assert.equal(getPendingItemsInStorage(flakyStorage, 'u1').some(i => i.matchId === 'mig_fail_1'), true);
}

// H2-b: 旧形式45コインの移行中に別タブが50コインを個別キーへ保存していても、合計95コインがすべて残る
{
    const sharedStorage = createMemoryStorage();
    const fb = createMockFirebase({ u1: { coins: 0, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 1 } });
    fb.setRewardError(true);
    const tabA = createCosmeticsStore({ getStorage: () => sharedStorage, remote: fb.api });
    const tabB = createCosmeticsStore({ getStorage: () => sharedStorage, remote: fb.api });
    sharedStorage.setItem(pendingRewardsStorageKey('u1'), JSON.stringify([{ matchId: 'mig_a', amount: 45 }]));
    // tabA が旧形式を読んだ後、tabB が個別キーに 50 コインを保存し、tabA が移行書き込みを行う
    tabA.loadLocalCosmetics('u1');
    await tabB.awardMatchCoins('u1', 50, 'mig_b');
    await tabA.awardMatchCoins('u1', 10, 'mig_a_dirty'); // dirty を立てる必要なし（以下で外部更新）
    // legacy キー更新経由の移行を実行しても tabB の mig_b は削除されない
    sharedStorage.setItem(pendingRewardsStorageKey('u1'), JSON.stringify([{ matchId: 'mig_a', amount: 45 }]));
    const origSetItem = sharedStorage.setItem;
    let firstItemFail = true;
    sharedStorage.setItem = (k, v) => {
        if (firstItemFail && k.startsWith(PENDING_REWARD_ITEM_PREFIX)) {
            firstItemFail = false;
            throw new Error('QuotaExceededError');
        }
        origSetItem(k, v);
    };
    await tabA.awardMatchCoins('u1', 15, 'mig_a_fail'); // dirty=true
    sharedStorage.setItem = origSetItem;
    tabA.handleExternalStorageUpdate(pendingRewardsStorageKey('u1'));
    const reloaded = createCosmeticsStore({ getStorage: () => sharedStorage, remote: fb.api });
    const items = getPendingItemsInStorage(sharedStorage, 'u1');
    assert.ok(items.some(i => i.matchId === 'mig_a'), 'H2-b: legacy 45 preserved');
    assert.ok(items.some(i => i.matchId === 'mig_b'), 'H2-b: tabB 50 MUST NOT be deleted during legacy migration');
    assert.ok(reloaded.loadLocalCosmetics('u1').coins >= 95);
}

// M2-b: 購入確定後の再取得中に、再取得の契機になった同一値の遅延 storage イベントが届いても確定値を反映する
{
    const sharedStorage = createMemoryStorage();
    const fb = createMockFirebase({ u1: { coins: 400, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 2 } });
    const dBuyRefetch = createDeferred();
    let tabBPayload = null;
    fb.setFetchHook((uid, db) => {
        return dBuyRefetch.promise;
    });
    const origBuy = fb.api.buyAndEquip;
    fb.api.buyAndEquip = async (uid, cls, frameId) => {
        // タブAの購入前に別タブBが共有残高を 420 に更新した状態を再現
        fb.db.set('u1', { coins: 420, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 3 });
        const res = await origBuy(uid, cls, frameId); // 420 -> 120, ownedFrames: ['n','b']
        tabBPayload = JSON.stringify({ coins: 420, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 3 });
        sharedStorage.setItem(cosmeticsStorageKey('u1'), tabBPayload);
        return res;
    };
    const tabA = createCosmeticsStore({ getStorage: () => sharedStorage, remote: fb.api });
    sharedStorage.setItem(cosmeticsStorageKey('u1'), JSON.stringify({ coins: 400, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 2 }));
    const buyP = tabA.purchaseAndEquipFrame('u1', 'SENKA', 'b');
    await new Promise(r => setTimeout(r, 15));
    // タブBの更新に対応する遅延 storage イベントが再取得中に到着（rawAfter.value と同じ値）
    tabA.handleExternalStorageUpdate(cosmeticsStorageKey('u1'));
    // Firebase 最新値（120, ['n','b']）が返ってくる
    dBuyRefetch.resolve({ status: 'found', data: normalizeCosmetics(structuredClone(fb.db.get('u1'))) });
    const buyRes = await buyP;
    assert.equal(buyRes.ok, true);
    assert.equal(buyRes.data.coins, 120, 'M2-b: confirmed buy value 120 must NOT be discarded by delayed storage event');
    assert.deepEqual(buyRes.data.ownedFrames, ['n', 'b']);
}

// 15. Codex Cycle 3 回帰テスト: H2-c（移行中の旧形式配列追記）・H2-d（初回旧形式読取失敗）
// H2-c: 個別キー移行中に旧形式配列へ別報酬50が追記された場合、旧形式キーを削除せず合計80を保持する
{
    const map = new Map();
    let injected = false;
    const hookedStorage = {
        get length() { return map.size; },
        key: (i) => Array.from(map.keys())[i] ?? null,
        getItem: (k) => (map.has(k) ? map.get(k) : null),
        setItem: (k, v) => {
            map.set(k, String(v));
            if (!injected && k === pendingRewardItemKey('u1', 'mig_c_30')) {
                injected = true;
                map.set(pendingRewardsStorageKey('u1'), JSON.stringify([
                    { matchId: 'mig_c_30', amount: 30 },
                    { matchId: 'mig_late_50', amount: 50 },
                ]));
            }
        },
        removeItem: (k) => { map.delete(k); },
    };
    map.set(pendingRewardsStorageKey('u1'), JSON.stringify([{ matchId: 'mig_c_30', amount: 30 }]));
    const fb = createMockFirebase({ u1: { coins: 0, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 1 } });
    fb.setRewardError(true);
    const store = createCosmeticsStore({ getStorage: () => hookedStorage, remote: fb.api });
    // pendingDirtyByUid を立てて handleExternalStorageUpdate(legacy) から writePendingRewards を確実に実行
    const origSet = hookedStorage.setItem;
    let failOnce = true;
    hookedStorage.setItem = (k, v) => {
        if (failOnce && k.startsWith(PENDING_REWARD_ITEM_PREFIX)) {
            failOnce = false;
            throw new Error('QuotaExceededError');
        }
        origSet(k, v);
    };
    await store.awardMatchCoins('u1', 10, 'mig_c_dirty');
    hookedStorage.setItem = origSet;
    store.handleExternalStorageUpdate(pendingRewardsStorageKey('u1'));
    assert.equal(injected, true, 'H2-c: mid-migration legacy append must have fired');
    assert.equal(map.has(pendingRewardsStorageKey('u1')), true, 'H2-c: legacy key MUST remain when unmigrated entry exists');
    const reloaded = createCosmeticsStore({ getStorage: () => hookedStorage, remote: fb.api });
    assert.ok(reloaded.loadLocalCosmetics('u1').coins >= 80, 'H2-c: both 30 and late 50 must survive reload');
}

// H2-d: 初回の旧形式キー読取だけが失敗してメモリに旧項目20が無くても、削除直前の再読込で確認できず旧形式キーを削除しないため合計30を保持する
{
    const map = new Map();
    map.set(pendingRewardsStorageKey('u1'), JSON.stringify([{ matchId: 'mig_d_20', amount: 20 }]));
    let failLegacyReads = true;
    const flakyReadStorage = {
        get length() { return map.size; },
        key: (i) => Array.from(map.keys())[i] ?? null,
        getItem: (k) => {
            if (failLegacyReads && k === pendingRewardsStorageKey('u1')) {
                throw new Error('transient read error');
            }
            return map.has(k) ? map.get(k) : null;
        },
        setItem: (k, v) => { map.set(k, String(v)); },
        removeItem: (k) => { map.delete(k); },
    };
    const fb = createMockFirebase({ u1: { coins: 0, ownedFrames: ['n'], equippedByClass: {}, updatedAt: 1 } });
    fb.setRewardError(true);
    const store = createCosmeticsStore({ getStorage: () => flakyReadStorage, remote: fb.api });
    const origSet = flakyReadStorage.setItem;
    let failOnce = true;
    flakyReadStorage.setItem = (k, v) => {
        if (failOnce && k.startsWith(PENDING_REWARD_ITEM_PREFIX)) {
            failOnce = false;
            throw new Error('QuotaExceededError');
        }
        origSet(k, v);
    };
    await store.awardMatchCoins('u1', 10, 'mig_d_10');
    flakyReadStorage.setItem = origSet;
    // handleExternalStorageUpdate 中の初回 readPendingFromStorage だけ失敗し、writePendingRewards 内の削除直前チェックでは読めるようにする
    let extReadCount = 0;
    const origGet = flakyReadStorage.getItem;
    flakyReadStorage.getItem = (k) => {
        if (k === pendingRewardsStorageKey('u1')) {
            extReadCount += 1;
            if (extReadCount === 1) throw new Error('transient read error');
            return map.has(k) ? map.get(k) : null;
        }
        return origGet(k);
    };
    failLegacyReads = false;
    store.handleExternalStorageUpdate(pendingRewardsStorageKey('u1'));
    flakyReadStorage.getItem = origGet;
    assert.equal(map.has(pendingRewardsStorageKey('u1')), true, 'H2-d: legacy 20 MUST NOT be deleted after initial read failure');
    const reloaded = createCosmeticsStore({ getStorage: () => flakyReadStorage, remote: fb.api });
    assert.equal(reloaded.loadLocalCosmetics('u1').coins, 30, 'H2-d: reload must see both 20 and 10');
}

console.log('check-leader-frames PASS');
