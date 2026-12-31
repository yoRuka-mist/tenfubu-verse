// アカウントへの保存の確かめ: デッキを 2 台の端末とアカウントで足し合わせる・消したデッキが戻らない・人が替わっても混ざらない・
// 失敗しても端末の分が残る。ゲストで貯めたコインを、ログインしたアカウントへ 1 回だけ移す
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const bundle = await build({
    stdin: {
        contents: "export * from './src/core/leaderFrames.ts'; export * from './src/core/leaderCosmeticsStore.ts'; export * from './src/core/deckStorage.ts'; export * from './src/core/deckCloud.ts'; export { getDefaultDeck } from './src/core/engine.ts';",
        resolveDir: fileURLToPath(new URL('..', import.meta.url)),
    },
    bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent',
});
const url = `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`;
const m = await import(url);
const memory = () => {
    const map = new Map();
    return { map, get length() { return map.size; }, key: i => [...map.keys()][i] ?? null, getItem: k => map.get(k) ?? null, setItem: (k, v) => void map.set(k, String(v)), removeItem: k => void map.delete(k) };
};
const use = device => { globalThis.localStorage = device; };
const quiet = console.warn; console.warn = () => {};
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// ===== デッキ =====
const server = new Map();
let fail = null, commits = 0;
const remote = {
    fetch: async uid => { if (fail) throw fail; await wait(1); return server.get(uid) ?? null; },
    commit: async (uid, update) => {
        if (fail) throw fail;
        update(null); // 本物も、手元の控えが無いと最初は null で呼ばれる
        const next = update(server.get(uid) ?? null);
        if (next !== null) { server.set(uid, next); commits += 1; }
        return server.get(uid) ?? null;
    },
};
const cards = cls => m.getDefaultDeck(cls);
const names = cls => m.listAllDecks(cls).map(d => d.name).sort();
const save = (name, cls = 'SENKA', id) => { const r = m.saveDeck({ id, name, cls, cards: cards(cls) }); assert.ok(r.ok, r.errors?.join()); return r.deck.id; };
const open = async (device, uid) => { use(device); const cloud = m.createDeckCloud(remote, { saveDelayMs: 1, retryMs: 20 }); await cloud.setUser(uid); return cloud; };
try {
    const pc = memory(), phone = memory();
    // ゲストで作ったデッキは送らず、ログインしたら足される
    let a = await open(pc, null);
    const d1 = save('ゲスト作'); m.setActiveDeck('SENKA', d1); m.setDeckSleeve('SENKA', d1, 'auto');
    await wait(10); assert.equal(server.size, 0, 'ゲストの間は送らない'); assert.equal(a.getStatus(), 'off');
    await a.setUser('U'); assert.equal(a.getStatus(), 'saved'); assert.ok(server.get('U').includes('ゲスト作'));
    // 新しい端末でログインすると同じデッキ・使うデッキになる
    let changed = 0; use(phone); let b = m.createDeckCloud(remote, { saveDelayMs: 1, retryMs: 20 }); b.subscribeDecks(() => { changed += 1; });
    await b.setUser('U'); assert.deepEqual(names('SENKA'), ['ゲスト作']); assert.equal(m.getActiveDeckId('SENKA'), d1); assert.ok(changed > 0, '画面に知らせる');
    const before = commits; await b.refresh(); await b.refresh(); assert.equal(commits, before, '違いが無ければ書かない');
    // 両方の端末で別々に変えても、どちらも残る。同じデッキは後から変えた方
    save('スマホ作'); await wait(3); save('改名(スマホ)', 'SENKA', d1); // まだ送らない（b のタイマーは次の await で動くので先に pc も変える）
    use(pc); const d2 = save('PC作', 'AJA');
    use(phone); await b.refresh(); use(pc); await a.refresh(); use(phone); await b.refresh();
    for (const device of [pc, phone]) { use(device); assert.deepEqual(names('SENKA'), ['スマホ作', '改名(スマホ)'].sort()); assert.deepEqual(names('AJA'), ['PC作']); assert.equal(m.getActiveDeckId('SENKA'), d1); }
    assert.equal(pc.getItem(m.DECK_STORAGE_KEY), phone.getItem(m.DECK_STORAGE_KEY), '2 台が同じ中身に落ち着く');
    // 消したデッキは、もう 1 台に残っていても戻ってこない
    use(pc); assert.ok(m.deleteDeck(d2)); await a.refresh(); use(phone); await b.refresh(); assert.deepEqual(names('AJA'), []); await b.refresh(); use(pc); await a.refresh(); assert.deepEqual(names('AJA'), []);
    // スリーブだけ・使うデッキだけの変更も届く
    use(pc); m.setActiveDeck('SENKA', null); await a.refresh(); use(phone); await b.refresh(); assert.equal(m.getActiveDeckId('SENKA'), null);
    // 変えると自動で送る
    save('自動'); await wait(30); assert.ok(server.get('U').includes('自動'));

    // 通信できない・許可が無い: 端末の分は残り、直ったら送る
    fail = new Error('timed out'); save('圏外'); await wait(8); assert.equal(b.getStatus(), 'error'); assert.ok(names('SENKA').includes('圏外'));
    fail = null; await wait(60); assert.equal(b.getStatus(), 'saved'); assert.ok(server.get('U').includes('圏外'), '自動でやり直す');
    fail = Object.assign(new Error('Permission denied'), { code: 'PERMISSION_DENIED' }); await b.refresh(); assert.equal(b.getStatus(), 'error'); fail = null;
    // アカウントの保存が読めない形なら、上書きしない
    const good = server.get('U'); server.set('U', '{broken'); save('壊れ中'); await b.refresh(); assert.equal(server.get('U'), '{broken'); assert.equal(b.getStatus(), 'error'); assert.ok(names('SENKA').includes('壊れ中')); server.set('U', good); await b.refresh(); assert.ok(server.get('U').includes('壊れ中'));

    // 同じ端末で人が替わる: 前の人のデッキは混ざらず、戻れば元どおり。ログアウト中に作った物は次の人にも付く
    const mine = names('SENKA');
    await b.setUser(null); assert.deepEqual(names('SENKA'), mine, 'ログアウトしても端末のデッキは使える');
    await wait(3); save('ログアウト中');
    await b.setUser('V'); assert.deepEqual(names('SENKA'), ['ログアウト中']); assert.ok(!server.get('V').includes('圏外'), '前の人のデッキを送らない');
    save('Vの'); await b.refresh();
    await b.setUser('U'); assert.deepEqual(names('SENKA'), [...mine, 'ログアウト中'].sort()); assert.ok(!server.get('U').includes('Vの'));
    // 通信の途中で人が替わっても、前の人の返事を取り込まない
    use(phone); const slow = b.refresh(); const swap = b.setUser('V'); await slow; await swap; await wait(20); assert.deepEqual(names('SENKA'), ['Vの', 'ログアウト中'].sort());
    // 前の版の保存（時刻の印が無い）も読める
    const old = memory(); use(old); old.setItem(m.DECK_STORAGE_KEY, JSON.stringify({ decks: [{ id: 'old1', name: '昔の', cls: 'YORUKA', cards: cards('YORUKA'), updatedAt: 5 }], active: { YORUKA: 'old1' } }));
    const c = await open(old, 'W'); assert.deepEqual(names('YORUKA'), ['昔の']); assert.equal(m.getActiveDeckId('YORUKA'), 'old1'); assert.ok(server.get('W').includes('昔の')); await c.setUser(null);
    const fresh = memory(); const f = await open(fresh, 'W'); assert.equal(m.getActiveDeckId('YORUKA'), 'old1', '印の無い「使うデッキ」も、空の端末に消されない'); await f.setUser(null);

    // ===== コイン =====
    const accounts = new Map([['ACC', { ...m.createInitialCosmetics(), coins: 100 }]]), registered = new Set(['OTHER']);
    let coinFail = true, calls = 0;
    const box = memory();
    const make = () => m.createCosmeticsStore({ getStorage: () => box, remote: {
        fetchCosmetics: async uid => accounts.has(uid) ? { status: 'found', data: accounts.get(uid) } : { status: 'missing' },
        applyRewards: async () => ({ ok: false }), isRegistered: async uid => registered.has(uid),
        absorbGuest: async (uid, guest, id) => {
            calls += 1; if (coinFail) return { ok: false };
            const r = m.absorbGuestCosmetics(accounts.get(uid) ?? m.createInitialCosmetics(), guest, id); accounts.set(uid, r.data); return { ok: true, data: r.data };
        },
    } });
    let store = make();
    // ゲスト: 送れなかった対戦の分だけ／保存済みの分＋買った物／登録済みの別の人／通信できなかった時の分
    for (let i = 0; i < 5; i += 1) await store.awardMatchCoins('GUEST1', 50, `g1_${i}`);
    box.setItem(m.cosmeticsStorageKey('GUEST2'), JSON.stringify({ ...m.createInitialCosmetics(), coins: 30, ownedFrames: ['n', 'b'], equippedByClass: { SENKA: 'b' }, updatedAt: 9 }));
    box.setItem(m.cosmeticsStorageKey('OTHER'), JSON.stringify({ ...m.createInitialCosmetics(), coins: 777 }));
    await store.awardMatchCoins(null, 20, 'offline_1');
    assert.equal(store.loadLocalCosmetics('GUEST1').coins, 250);
    assert.equal(await store.absorbGuests('ACC'), 0); assert.equal(store.loadLocalCosmetics('GUEST1').coins, 250, '失敗したらゲストの分は残る');
    coinFail = false; store = make();
    assert.equal(await store.absorbGuests('ACC'), 300);
    assert.equal(accounts.get('ACC').coins, 400); assert.deepEqual(accounts.get('ACC').ownedFrames, ['n', 'b']); assert.equal(accounts.get('ACC').equippedByClass.SENKA, 'b');
    assert.equal(store.loadLocalCosmetics('ACC').coins, 400, '画面の枚数も増える');
    assert.equal(store.loadLocalCosmetics('GUEST1').coins, 0); assert.equal(store.loadLocalCosmetics('OTHER').coins, 777, '登録済みの別の人の分は触らない');
    const n = calls; assert.equal(await make().absorbGuests('ACC'), 0); assert.equal(calls, n, '2 回目は何もしない');
    // 足した直後に落ちてゲストの分が残っていても、2 重には足さない
    box.setItem(m.cosmeticsStorageKey('GUEST2'), JSON.stringify({ ...m.createInitialCosmetics(), coins: 30 })); await make().absorbGuests('ACC'); assert.equal(accounts.get('ACC').coins, 400);
    // 通信できない時のゲストは、もう一度貯めたらまた移せる
    store = make(); await wait(2); await store.awardMatchCoins(null, 20, 'offline_2'); assert.equal(await store.absorbGuests('ACC'), 20); assert.equal(accounts.get('ACC').coins, 420);
} finally { console.warn = quiet; }
console.log('check-account-sync PASS');
process.exit(0);
