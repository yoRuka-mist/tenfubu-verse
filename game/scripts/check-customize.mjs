// きせかえ（バナー・アイコン・プレイマット）とデッキごとのスリーブの確かめ:
// 絵のファイルがある事、購入と装備、コインの増減で持ち物が消えない事、保存と読み直し、相手から届いた値の検査
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = new URL('..', import.meta.url);
const bundle = await build({
    stdin: {
        contents: "export * from './src/core/looks.ts'; export * from './src/core/leaderFrames.ts'; export * from './src/core/leaderCosmeticsStore.ts'; export * from './src/core/deckStorage.ts'; export { getDefaultDeck } from './src/core/engine.ts';",
        resolveDir: fileURLToPath(root),
    },
    bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent',
});
const m = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
const memory = () => {
    const map = new Map();
    return { get length() { return map.size; }, key: i => [...map.keys()][i] ?? null, getItem: k => map.get(k) ?? null, setItem: (k, v) => void map.set(k, String(v)), removeItem: k => void map.delete(k) };
};

// 1. 一覧: id が重ならず、先頭は無料、絵のファイルがある
const exists = file => fs.existsSync(new URL(`public${file}`, root));
for (const [slot, items] of Object.entries(m.LOOK_ITEMS)) {
    assert.equal(new Set(items.map(i => i.id)).size, items.length, `${slot}: id が重なっている`);
    assert.equal(items[0].price, 0, `${slot}: 先頭（最初から使う物）は無料`);
    for (const item of items) if (item.file) assert.ok(exists(item.file), `${slot}/${item.id}: 絵が無い ${item.file}`);
}
for (const item of m.LOOK_ITEMS.mat) if (item.file) assert.ok(exists(m.matThumb(item.file)), `一覧用の小さい絵が無い: ${item.id}`);
for (const item of m.LOOK_ITEMS.icon) if (item.id !== m.LOOK_ITEMS.icon[0].id) assert.ok(exists(`/ui/icon/${item.id}.webp`), `アイコンの絵が無い: ${item.id}`);
for (const cls of ['SENKA', 'AJA', 'YORUKA', 'TSUBUMARU', 'GENEI']) for (const s of [...m.SLEEVES.map(x => x.id), undefined, 'nope', 5]) assert.ok(exists(m.sleeveFile(s, cls)), `スリーブの絵が無い: ${cls}/${s}`);

assert.equal(m.sleeveFile('auto', 'TSUBUMARU'), '/sleeves/tsubu_engawa.webp', 'つぶまるの標準は縁側'); assert.equal(m.sleeveFile('tsubu_nirami', 'SENKA'), '/sleeves/tsubu_nirami.webp');

// 2. 購入と装備
const paid = m.LOOK_ITEMS.banner.find(i => i.price > 0), mat = m.LOOK_ITEMS.mat.find(i => i.price > 0), icon = m.LOOK_ITEMS.icon[3];
const start = { ...m.createInitialCosmetics(), coins: paid.price };
assert.equal(m.changeLook(start, 'banner', 'nope', true, 1).reason, 'INVALID_ITEM');
assert.equal(m.changeLook(start, 'banner', mat.id, true, 1).reason, 'INVALID_ITEM', '別の種類の id は使えない');
assert.equal(m.changeLook(start, 'banner', paid.id, false, 1).reason, 'NOT_OWNED');
assert.equal(m.changeLook({ ...start, coins: paid.price - 1 }, 'banner', paid.id, true, 1).reason, 'INSUFFICIENT_COINS');
const bought = m.changeLook(start, 'banner', paid.id, true, 1);
assert.ok(bought.ok); assert.equal(bought.data.coins, 0); assert.equal(bought.data.look.banner, paid.id); assert.ok(m.ownsLook(bought.data, 'banner', paid.id));
const again = m.changeLook({ ...bought.data, coins: 999 }, 'banner', paid.id, true, 2);
assert.ok(!again.ok || again.data.coins === 999, '持っている物でコインが減らない');
const free = m.changeLook(bought.data, 'icon', icon.id, false, 2);
assert.ok(free.ok); assert.equal(free.data.look.icon, icon.id); assert.equal(free.data.look.banner, paid.id, 'ほかの装備は変わらない');

// 3. リーダー枠の購入・装備、対戦のコイン、読み直しで、持ち物と装備が残る
const keeps = (data, label) => { assert.deepEqual(data.items, free.data.items, `${label}: 持ち物`); assert.deepEqual(data.look, free.data.look, `${label}: 装備`); };
const rich = { ...free.data, coins: 1000 };
keeps(m.normalizeCosmetics(JSON.parse(JSON.stringify(rich))), '読み直し');
keeps(m.buyFrame(rich, 'b').data, 'リーダー枠の購入');
keeps(m.equipFrame(rich, 'SENKA', 'n').data, 'リーダー枠の装備');
keeps(m.applyMatchCoinReward(rich, 25, 'match_1').data, '対戦のコイン');
keeps(m.applyPendingRewards(rich, [{ matchId: 'match_2', amount: 25 }]).data, 'ためていたコイン');
const dirty = m.normalizeCosmetics({ ...rich, items: ['banner:nope', 5, `banner:${paid.id}`, `banner:${paid.id}`], look: { banner: 'nope', icon: 7, mat: mat.id } });
assert.deepEqual(dirty.items, [`banner:${paid.id}`], '知らない品物は捨てる');
assert.ok(!dirty.look?.banner && !dirty.look?.icon && !dirty.look?.mat, '知らない物・持っていない物は装備にしない');

// 4. ゲストの保存: 買った物が残り、対戦のコインを足しても消えない
const storage = memory();
const store = m.createCosmeticsStore({ getStorage: () => storage });
storage.setItem(m.cosmeticsStorageKey(m.LOCAL_GUEST_UID), JSON.stringify({ ...m.createInitialCosmetics(), coins: 700 }));
assert.ok((await store.changeLook(undefined, 'mat', mat.id, true)).ok);
await store.awardMatchCoins(undefined, 25, 'guest_1');
const saved = m.normalizeCosmetics(JSON.parse(storage.getItem(m.cosmeticsStorageKey(m.LOCAL_GUEST_UID))));
assert.equal(saved.coins, 700 - mat.price + 25); assert.equal(saved.look.mat, mat.id);

// 5. 相手から届いた値
assert.deepEqual(m.sanitizeMatchLook({ banner: paid.id, icon: icon.id, sleeve: 'azya', mat: mat.id, x: 1 }), { banner: paid.id, icon: icon.id, sleeve: 'azya' });
for (const bad of [null, 'x', 3, [], { banner: '../../x', icon: {}, sleeve: 'nope' }]) assert.deepEqual(m.sanitizeMatchLook(bad), {});

// 6. デッキごとのスリーブ
globalThis.localStorage = memory();
assert.equal(m.getActiveSleeve('SENKA'), 'auto');
assert.ok(m.setDeckSleeve('SENKA', null, 'azya')); assert.equal(m.getActiveSleeve('SENKA'), 'azya'); assert.equal(m.getActiveSleeve('AJA'), 'auto', 'ほかのリーダーには付かない');
const deck = m.saveDeck({ name: 'ためし', cls: 'SENKA', cards: m.getDefaultDeck('SENKA') });
assert.ok(deck.ok, JSON.stringify(deck)); const id = deck.deck.id;
assert.equal(m.getDeckSleeve('SENKA', id), 'auto'); assert.ok(m.setDeckSleeve('SENKA', id, 'yoruka'));
assert.ok(m.saveDeck({ id, name: '名前を変えた', cls: 'SENKA', cards: m.getDefaultDeck('SENKA') }).ok);
assert.equal(m.getDeckSleeve('SENKA', id), 'yoruka', '上書き保存でもスリーブが残る'); assert.equal(m.getDeckSleeve('SENKA', null), 'azya');
assert.equal(m.setDeckSleeve('SENKA', id, 'nope'), false); assert.equal(m.getDeckSleeve('SENKA', id), 'yoruka');
console.log('PASS きせかえ: 絵・購入・装備・コイン・保存・相手の値・デッキごとのスリーブ');
