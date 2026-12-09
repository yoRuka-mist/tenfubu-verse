// Ver 2.0 デッキ構築の土台の確かめ: デッキの決まり（validateDeck・getDeckLimit）、既定デッキ、
// 保存（localStorage）と読み込み時の検証、initializeGame がデッキリストを使うこと／不正なら既定に戻ること。
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const bundle = await build({
    stdin: {
        contents: "export * from './src/core/engine.ts'; export * from './src/core/cardPool.ts'; export * from './src/core/deckStorage.ts';",
        resolveDir: fileURLToPath(new URL('..', import.meta.url)),
    },
    bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent',
});
const {
    validateDeck, getDeckLimit, getDefaultDeck, resolveDeckList, initializeGame, MOCK_CARDS, CARD_POOL,
    SENKA_DECK_TEMPLATE, AJA_DECK_TEMPLATE, YORUKA_DECK_TEMPLATE, TSUBUMARU_DECK_TEMPLATE,
    listDecks, saveDeck, deleteDeck, getActiveDeck, getActiveDeckId, setActiveDeck,
    DECK_STORAGE_KEY, MAX_DECKS_PER_CLASS,
} = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

// localStorage の代わり（ブラウザと同じ getItem / setItem / removeItem）
const memory = new Map();
Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
        getItem: key => memory.has(key) ? memory.get(key) : null,
        setItem: (key, value) => { memory.set(key, String(value)); },
        removeItem: key => { memory.delete(key); },
    },
});

const quiet = console.log; const quietWarn = console.warn;
console.log = () => {}; console.warn = () => {};
try {
    const CLASSES = ['SENKA', 'AJA', 'YORUKA', 'TSUBUMARU'];
    const TEMPLATES = { SENKA: SENKA_DECK_TEMPLATE, AJA: AJA_DECK_TEMPLATE, YORUKA: YORUKA_DECK_TEMPLATE, TSUBUMARU: TSUBUMARU_DECK_TEMPLATE };
    const total = list => list.reduce((sum, e) => sum + e.count, 0);
    const clone = list => list.map(e => ({ ...e }));
    const hasError = (result, word) => result.errors.some(message => message.includes(word));

    // --- 所属表: 載っているカードは全部定義があり、トークンは載っていない ---
    for (const id of Object.keys(CARD_POOL)) assert.ok(MOCK_CARDS.some(c => c.id === id), `表のカードに定義がある: ${id}`);
    for (const id of ['TOKEN_RICE', 'c_yunagi_ward', 'c_nayuta_ward', 'c_manary', 'c_cyoriena', 's_resignation_proxy', 's_yucho_of_the_abyss', 's_thats_mine']) {
        assert.ok(!(id in CARD_POOL), `生成されるだけのカードは表に無い: ${id}`);
    }
    for (const c of MOCK_CARDS) if (c.id.startsWith('TOKEN_')) assert.ok(!(c.id in CARD_POOL), `トークンは表に無い: ${c.id}`);

    // --- getDeckLimit ---
    assert.equal(getDeckLimit('c_y'), 3);
    assert.equal(getDeckLimit('c_yoruka'), 3);
    for (const id of ['s_final_cannon', 's_knuckle_four', 's_night_parade', 'c_kasuga', 's_animal_paradise']) assert.equal(getDeckLimit(id), 1, `コスト 10 は制限: ${id}`);
    assert.equal(getDeckLimit('TOKEN_RICE'), 0, 'トークンは 0');
    assert.equal(getDeckLimit('c_yunagi_ward'), 0, '生成専用は 0');
    assert.equal(getDeckLimit('no_such_card'), 0, '無いカードは 0');

    // --- 既定デッキは全部合格 ---
    for (const cls of CLASSES) {
        const result = validateDeck(cls, TEMPLATES[cls]);
        assert.deepEqual(result, { ok: true, errors: [] }, `既定デッキが合格: ${cls} ${result.errors.join(' / ')}`);
        assert.deepEqual(getDefaultDeck(cls), TEMPLATES[cls]);
        assert.notEqual(getDefaultDeck(cls), TEMPLATES[cls], '既定デッキは写しを返す');
    }

    // --- validateDeck の各違反 ---
    const base = () => clone(YORUKA_DECK_TEMPLATE); // y×3, yoruka×3, ..., kasuga×1
    // 39 枚
    let list = base(); list.find(e => e.cardId === 'c_y').count = 2;
    let r = validateDeck('YORUKA', list); assert.equal(r.ok, false); assert.ok(hasError(r, '40'), r.errors.join());
    // 41 枚
    list = base(); list.push({ cardId: 'c_yamato', count: 1 });
    r = validateDeck('YORUKA', list); assert.equal(r.ok, false); assert.ok(hasError(r, '40'), r.errors.join());
    // 4 枚目（同じカードを 2 行に分けても数える）
    list = base(); list.find(e => e.cardId === 'c_mono').count = 1; list.find(e => e.cardId === 'c_y').count = 4;
    r = validateDeck('YORUKA', list); assert.equal(r.ok, false); assert.ok(hasError(r, 'Y'), r.errors.join());
    list = base(); list.find(e => e.cardId === 'c_mono').count = 1; list.push({ cardId: 'c_y', count: 1 });
    r = validateDeck('YORUKA', list); assert.equal(r.ok, false, '2 行に分けた 4 枚目');
    // 制限カード 2 枚目
    list = base(); list.find(e => e.cardId === 'c_mono').count = 1; list.find(e => e.cardId === 'c_kasuga').count = 2;
    r = validateDeck('YORUKA', list); assert.equal(r.ok, false); assert.ok(hasError(r, 'かすが'), r.errors.join());
    // 他クラス専用
    list = base(); list.find(e => e.cardId === 'c_mono').count = 1; list.push({ cardId: 'c_azya', count: 1 });
    r = validateDeck('YORUKA', list); assert.equal(r.ok, false); assert.ok(hasError(r, 'あじゃ'), r.errors.join());
    // トークン
    list = base(); list.find(e => e.cardId === 'c_mono').count = 1; list.push({ cardId: 'TOKEN_HAMUCHAN', count: 1 });
    r = validateDeck('YORUKA', list); assert.equal(r.ok, false); assert.ok(hasError(r, 'ハムチャン'), r.errors.join());
    // 生成専用（トークン扱い）
    list = base(); list.find(e => e.cardId === 'c_mono').count = 1; list.push({ cardId: 'c_yunagi_ward', count: 1 });
    assert.equal(validateDeck('YORUKA', list).ok, false);
    // 共通カードは入る（2 枚の Mono を NEUTRAL の大和 2 枚に替える）
    list = base(); list.find(e => e.cardId === 'c_mono').count = 0; list.push({ cardId: 'c_yamato', count: 2 });
    r = validateDeck('YORUKA', list); assert.equal(r.ok, false, '0 枚の行は不正');
    list = list.filter(e => e.count > 0);
    assert.deepEqual(validateDeck('YORUKA', list), { ok: true, errors: [] }, '共通カードは入る');
    // 壊れた形
    for (const broken of [null, undefined, 'abc', 42, {}, [null], [{ cardId: 1, count: 1 }], [{ cardId: 'c_y', count: 1.5 }], [{ cardId: 'c_y', count: -1 }], [{ cardId: 'c_y' }]]) {
        assert.equal(validateDeck('YORUKA', broken).ok, false, `壊れた形は不合格: ${JSON.stringify(broken)}`);
    }
    assert.equal(validateDeck('NOPE', base()).ok, false, '無いクラス');
    // resolveDeckList: 合格ならその写し、不合格なら既定
    const good = list;
    assert.deepEqual(resolveDeckList('YORUKA', good), good);
    assert.deepEqual(resolveDeckList('YORUKA', undefined), YORUKA_DECK_TEMPLATE);
    assert.deepEqual(resolveDeckList('YORUKA', [{ cardId: 'c_y', count: 40 }]), YORUKA_DECK_TEMPLATE);

    // --- initializeGame: リストを使う／不正なら既定／リスト無しは今まで通り ---
    const deckIds = (state, pid) => [...state.players[pid].deck, ...state.players[pid].hand].map(c => c.name).sort();
    const namesOf = l => l.flatMap(e => Array(e.count).fill(MOCK_CARDS.find(c => c.id === e.cardId).name)).sort();
    const plain = initializeGame('A', 'YORUKA', 'B', 'SENKA', 777, true);
    const withUndefined = initializeGame('A', 'YORUKA', 'B', 'SENKA', 777, true, {});
    assert.deepEqual(withUndefined, plain, 'リスト無しは今までと同じ状態（決定性）');
    const invalid = initializeGame('A', 'YORUKA', 'B', 'SENKA', 777, true, { p1: [{ cardId: 'c_y', count: 40 }], p2: [{ cardId: 'TOKEN_RICE', count: 40 }] });
    assert.deepEqual(invalid, plain, '不正なリストは既定デッキ（状態もそっくり同じ）');
    const custom = initializeGame('A', 'YORUKA', 'B', 'SENKA', 777, true, { p1: good });
    assert.deepEqual(deckIds(custom, 'p1'), namesOf(good), 'p1 は渡したリストで組まれる');
    assert.deepEqual(deckIds(custom, 'p2'), namesOf(SENKA_DECK_TEMPLATE), 'p2 は既定');
    assert.equal(custom.players.p1.deck.length + custom.players.p1.hand.length, 40);
    assert.deepEqual(initializeGame('A', 'YORUKA', 'B', 'SENKA', 777, true, { p1: good }), custom, '同じシード・同じリストなら同じ状態');
    const customP2 = initializeGame('A', 'SENKA', 'B', 'YORUKA', 777, false, { p2: good });
    assert.deepEqual(deckIds(customP2, 'p2'), namesOf(good), 'p2 も渡したリストで組まれる');
    assert.equal(customP2.activePlayerId, 'p2');
    // 他クラスのリストは既定に戻る
    const otherCls = initializeGame('A', 'SENKA', 'B', 'SENKA', 777, true, { p1: good });
    assert.deepEqual(deckIds(otherCls, 'p1'), namesOf(SENKA_DECK_TEMPLATE));

    // --- 保存と読み込み ---
    memory.clear();
    assert.deepEqual(listDecks('YORUKA'), []);
    assert.equal(getActiveDeckId('YORUKA'), null);
    assert.deepEqual(getActiveDeck('YORUKA'), YORUKA_DECK_TEMPLATE, '何も無ければ既定');
    const saved = saveDeck({ name: '刹那デッキ', cls: 'YORUKA', cards: good });
    assert.equal(saved.ok, true, saved.errors?.join());
    assert.equal(typeof saved.deck.id, 'string');
    assert.equal(typeof saved.deck.updatedAt, 'number');
    assert.deepEqual(listDecks('YORUKA').map(d => d.name), ['刹那デッキ']);
    assert.deepEqual(listDecks('SENKA'), []);
    assert.equal(setActiveDeck('YORUKA', saved.deck.id), true);
    assert.equal(getActiveDeckId('YORUKA'), saved.deck.id);
    assert.deepEqual(getActiveDeck('YORUKA'), good, '使うデッキが返る');
    assert.deepEqual(getActiveDeck('SENKA'), SENKA_DECK_TEMPLATE, '他クラスは既定のまま');
    assert.equal(setActiveDeck('SENKA', saved.deck.id), false, '他クラスのデッキは使うデッキにできない');
    // 上書き（同じ id）
    const renamed = saveDeck({ ...saved.deck, name: '改名' });
    assert.equal(renamed.ok, true);
    assert.equal(renamed.deck.id, saved.deck.id);
    assert.deepEqual(listDecks('YORUKA').map(d => d.name), ['改名']);
    // 不正なデッキは保存しない
    const bad = saveDeck({ name: 'だめ', cls: 'YORUKA', cards: [{ cardId: 'c_y', count: 40 }] });
    assert.equal(bad.ok, false); assert.ok(bad.errors.length > 0);
    assert.equal(listDecks('YORUKA').length, 1);
    // 名前は切り詰め・空なら仮の名前
    const unnamed = saveDeck({ name: '   ', cls: 'YORUKA', cards: good });
    assert.equal(unnamed.ok, true); assert.ok(unnamed.deck.name.length > 0);
    assert.ok(saveDeck({ name: 'あ'.repeat(100), cls: 'YORUKA', cards: good }).deck.name.length <= 20);
    // 上限 10 個/クラス
    while (listDecks('YORUKA').length < MAX_DECKS_PER_CLASS) assert.equal(saveDeck({ name: 'x', cls: 'YORUKA', cards: good }).ok, true);
    const over = saveDeck({ name: 'あふれ', cls: 'YORUKA', cards: good });
    assert.equal(over.ok, false, '上限を超えて保存しない');
    assert.equal(saveDeck({ ...saved.deck, name: '上書きは可' }).ok, true, '上限でも上書きはできる');
    assert.equal(saveDeck({ name: 's', cls: 'SENKA', cards: SENKA_DECK_TEMPLATE }).ok, true, '上限はクラスごと');
    // 削除（使うデッキを消すと既定に戻る）
    assert.equal(deleteDeck(saved.deck.id), true);
    assert.equal(deleteDeck(saved.deck.id), false);
    assert.equal(getActiveDeckId('YORUKA'), null);
    assert.deepEqual(getActiveDeck('YORUKA'), YORUKA_DECK_TEMPLATE);

    // --- 壊れたデータは既定に戻る ---
    const again = saveDeck({ name: 'b', cls: 'YORUKA', cards: good });
    setActiveDeck('YORUKA', again.deck.id);
    assert.deepEqual(getActiveDeck('YORUKA'), good);
    // 保存後に決まり違反へ書き換えられた（例: 後で制限カードが増えた・手で書き換えた）
    const raw = JSON.parse(memory.get(DECK_STORAGE_KEY));
    raw.decks.find(d => d.id === again.deck.id).cards = [{ cardId: 'c_y', count: 40 }];
    memory.set(DECK_STORAGE_KEY, JSON.stringify(raw));
    assert.deepEqual(getActiveDeck('YORUKA'), YORUKA_DECK_TEMPLATE, '決まり違反のデッキは既定に戻る');
    assert.ok(!listDecks('YORUKA').some(d => d.id === again.deck.id), '決まり違反のデッキは一覧に出ない');
    for (const junk of ['{not json', 'null', '42', '[]', '{"decks":"x"}', '{"decks":[null,{"id":1}],"active":5}']) {
        memory.set(DECK_STORAGE_KEY, junk);
        assert.deepEqual(getActiveDeck('YORUKA'), YORUKA_DECK_TEMPLATE, `壊れたデータは既定: ${junk}`);
        assert.deepEqual(listDecks('YORUKA'), [], `壊れたデータの一覧は空: ${junk}`);
        assert.equal(saveDeck({ name: 'c', cls: 'YORUKA', cards: good }).ok, true, `壊れたデータの上に保存できる: ${junk}`);
    }
    // localStorage が使えない環境（例外を投げる）でも既定で動く
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('denied'); } });
    assert.deepEqual(getActiveDeck('AJA'), AJA_DECK_TEMPLATE);
    assert.deepEqual(listDecks('AJA'), []);
    assert.equal(saveDeck({ name: 'd', cls: 'AJA', cards: AJA_DECK_TEMPLATE }).ok, false);
} finally {
    console.log = quiet; console.warn = quietWarn;
}
console.log('check-deck-rules PASS');
