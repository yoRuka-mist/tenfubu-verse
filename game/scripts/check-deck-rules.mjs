// Ver 2.0 デッキ構築の土台の確かめ: デッキの決まり（validateDeck・getDeckLimit）、既定デッキ、
// 保存（localStorage）と読み込み時の検証、initializeGame がデッキリストを使うこと／不正なら既定に戻ること。
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const bundle = await build({
    stdin: {
        contents: "export * from './src/core/engine.ts'; export * from './src/core/cardPool.ts'; export * from './src/core/cpuDecks.ts'; export * from './src/core/deckStorage.ts'; export { countsFromList, deckSignature, fitDeckToRules } from './src/ui/deckUtil.ts';",
        resolveDir: fileURLToPath(new URL('..', import.meta.url)),
    },
    bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent',
});
const {
    validateDeck, getDeckLimit, getDefaultDeck, resolveDeckList, initializeGame, MOCK_CARDS, CARD_POOL,
    SENKA_DECK_TEMPLATE, AJA_DECK_TEMPLATE, YORUKA_DECK_TEMPLATE, TSUBUMARU_DECK_TEMPLATE, GENEI_DECK_TEMPLATE,
    CPU_DECK_TEMPLATES, getCpuDeck,
    listDecks, saveDeck, deleteDeck, getActiveDeck, getActiveDeckId, setActiveDeck,
    DECK_STORAGE_KEY, MAX_DECKS_PER_CLASS,
    countsFromList, deckSignature, fitDeckToRules, takeInvalidActiveDecks,
    validateDraft, listAllDecks, saveDeckDraft, getActiveClass, setActiveClass, ACTIVE_CLASS_KEY,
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
    const CLASSES = ['SENKA', 'AJA', 'YORUKA', 'TSUBUMARU', 'GENEI'];
    const TEMPLATES = { SENKA: SENKA_DECK_TEMPLATE, AJA: AJA_DECK_TEMPLATE, YORUKA: YORUKA_DECK_TEMPLATE, TSUBUMARU: TSUBUMARU_DECK_TEMPLATE, GENEI: GENEI_DECK_TEMPLATE };
    const total = list => list.reduce((sum, e) => sum + e.count, 0);
    const clone = list => list.map(e => ({ ...e }));
    const hasError = (result, word) => result.errors.some(message => message.includes(word));

    // --- 所属表: 載っているカードは全部定義があり、トークンは載っていない ---
    for (const id of Object.keys(CARD_POOL)) assert.ok(MOCK_CARDS.some(c => c.id === id), `表のカードに定義がある: ${id}`);
    for (const id of ['TOKEN_RICE', 'c_manary', 'c_cyoriena', 's_resignation_proxy', 's_yucho_of_the_abyss', 's_thats_mine']) {
        assert.ok(!(id in CARD_POOL), `生成されるだけのカードは表に無い: ${id}`);
    }
    for (const c of MOCK_CARDS) if (c.id.startsWith('TOKEN_')) assert.ok(!(c.id in CARD_POOL), `トークンは表に無い: ${c.id}`);
    // 12-09 の決定: 大和・曲音は出さない、イラックマは TSUBUMARU 専用、使われていない古い守護版は消した
    for (const id of ['c_yamato', 'c_kyokune']) assert.ok(!(id in CARD_POOL), `人物像と絵が決まるまで出さない: ${id}`);
    assert.equal(CARD_POOL.c_irakuma, 'TSUBUMARU');
    assert.equal(CARD_POOL.s_keishou, 'YORUKA', '12-11 の決定: 継承される力は yoRuka のデッキ専用');
    for (const id of ['c_yunagi_ward', 'c_nayuta_ward']) assert.ok(!MOCK_CARDS.some(c => c.id === id), `古い守護版は消した: ${id}`);
    // 旧拡張案はデッキ構築にもゲーム本体にも登録しない。
    for (const c of MOCK_CARDS) {
        assert.equal(c.pack, 'BASE', c.id);
        assert.ok(!c.id.startsWith('x1_'), c.id);
        assert.equal(c.defId, c.id, c.id);
    }
    assert.ok(!Object.keys(CARD_POOL).some(id => id.startsWith('x1_')));
    for (const id of ['c_jinrai', 'c_tsukasa']) {
        assert.equal(CARD_POOL[id], 'GENEI');
        assert.equal(GENEI_DECK_TEMPLATE.find(e => e.cardId === id).count, 3);
    }

    // --- getDeckLimit ---
    assert.equal(getDeckLimit('c_y'), 2, 'Y はふつう 2 枚まで');
    assert.equal(getDeckLimit('c_y', 'YORUKA'), 3, 'Y は yoRuka のデッキだけ 3 枚');
    for (const cls of ['SENKA', 'AJA', 'TSUBUMARU']) assert.equal(getDeckLimit('c_y', cls), 2, `Y は ${cls} では 2 枚`);
    assert.equal(getDeckLimit('c_yoruka'), 3);
    for (const id of ['s_final_cannon', 's_knuckle_four', 's_night_parade', 'c_kasuga', 's_animal_paradise']) assert.equal(getDeckLimit(id), 1, `コスト 10 は制限: ${id}`);
    assert.equal(getDeckLimit('x1_tsubumaru_hamuou'), 0);
    for (const id of ['c_sara', 'c_ruiyu']) assert.equal(getDeckLimit(id), 2, `2 枚まで: ${id}`);
    assert.equal(getDeckLimit('s_keishou', 'YORUKA'), 1, '2027-01-02 の決定: 継承される力は 1 枚まで');
    for (const id of ['c_jinrai', 'c_tsukasa']) assert.equal(getDeckLimit(id), 3, `制限にしない: ${id}`);
    assert.equal(getDeckLimit('c_yamato'), 0, '大和は入れられない');
    assert.equal(getDeckLimit('TOKEN_RICE'), 0, 'トークンは 0');
    assert.equal(getDeckLimit('c_manary'), 0, '生成専用は 0');
    assert.equal(getDeckLimit('no_such_card'), 0, '無いカードは 0');

    // --- AJA の既定デッキは sara を制限にした分の直し（sara 2→1・ユウリ 2→3） ---
    assert.equal(AJA_DECK_TEMPLATE.find(e => e.cardId === 'c_sara').count, 1);
    assert.equal(AJA_DECK_TEMPLATE.find(e => e.cardId === 'c_yuri').count, 3);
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
    list = base(); list.push({ cardId: 'c_valkyrie', count: 1 });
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
    // Y（YORUKA）専用カードを他クラスに入れた時のエラー表記
    const senkaWithYoruka = clone(SENKA_DECK_TEMPLATE);
    senkaWithYoruka[0].count -= 1;
    senkaWithYoruka.push({ cardId: 'c_yoruka', count: 1 });
    r = validateDeck('SENKA', senkaWithYoruka);
    assert.equal(r.ok, false);
    assert.ok(hasError(r, 'Y専用'), r.errors.join());
    // トークン
    list = base(); list.find(e => e.cardId === 'c_mono').count = 1; list.push({ cardId: 'TOKEN_HAMUCHAN', count: 1 });
    r = validateDeck('YORUKA', list); assert.equal(r.ok, false); assert.ok(hasError(r, 'ハムチャン'), r.errors.join());
    // 生成専用（トークン扱い）
    list = base(); list.find(e => e.cardId === 'c_mono').count = 1; list.push({ cardId: 'c_manary', count: 1 });
    assert.equal(validateDeck('YORUKA', list).ok, false);
    // 出さないカード（大和）
    list = base(); list.find(e => e.cardId === 'c_mono').count = 1; list.push({ cardId: 'c_yamato', count: 1 });
    r = validateDeck('YORUKA', list); assert.equal(r.ok, false); assert.ok(hasError(r, '大和'), r.errors.join());
    // sara は 2 枚まで（2 枚は合格・3 枚目は不合格）
    list = base(); list.find(e => e.cardId === 'c_mono').count = 1; list.find(e => e.cardId === 'c_sara').count = 2;
    r = validateDeck('YORUKA', list); assert.equal(r.ok, true, 'sara 2 枚は合格: ' + r.errors.join());
    list = base(); list.find(e => e.cardId === 'c_mono').count = 1; list.find(e => e.cardId === 'c_y').count -= 1; list.find(e => e.cardId === 'c_sara').count = 3;
    r = validateDeck('YORUKA', list); assert.equal(r.ok, false); assert.ok(hasError(r, 'sara'), r.errors.join());
    // イラックマ
    list = base(); list.find(e => e.cardId === 'c_mono').count = 1; list.push({ cardId: 'c_irakuma', count: 1 });
    assert.equal(validateDeck('YORUKA', list).ok, false, 'イラックマは TSUBUMARU 専用');
    // 旧拡張入りデッキは既定で対戦し、編集時は旧カードだけを外す。
    const oldX1 = base().filter(e => e.cardId !== 'c_mono');
    oldX1.push({ cardId: 'x1_mono_jusou', count: 2 });
    assert.equal(validateDeck('YORUKA', oldX1).ok, false);
    assert.deepEqual(resolveDeckList('YORUKA', oldX1), YORUKA_DECK_TEMPLATE);
    const repaired = fitDeckToRules('YORUKA', oldX1);
    assert.equal(repaired.removed, 2);
    assert.equal(total(repaired.cards), 38);
    assert.ok(!repaired.cards.some(e => e.cardId.startsWith('x1_')));
    // 共通カードを入れ替える
    list = base(); list.find(e => e.cardId === 'c_mono').count = 0; list.push({ cardId: 'c_valkyrie', count: 2 });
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

    // 旧 X1 を含む保存デッキは消さずに要修正で残し、対戦だけ既定に戻す。
    memory.set(DECK_STORAGE_KEY, JSON.stringify({
        decks: [{ id: 'legacy', cls: 'YORUKA', name: '旧拡張入り', cards: oldX1, updatedAt: 1 }],
        active: { YORUKA: 'legacy' },
    }));
    assert.equal(listAllDecks('YORUKA')[0].complete, false);
    assert.deepEqual(getActiveDeck('YORUKA'), YORUKA_DECK_TEMPLATE);
    assert.deepEqual(takeInvalidActiveDecks(), [{ cls: 'YORUKA', name: '旧拡張入り' }]);
    assert.deepEqual(listAllDecks('YORUKA')[0].cards, oldX1);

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

    // --- 作りかけのデッキ（デッキ構築の画面用）---
    memory.clear();
    {
        const full = clone(TSUBUMARU_DECK_TEMPLATE);
        const short = clone(full); short[0] = { ...short[0], count: short[0].count - 1 };
        if (short[0].count === 0) short.shift();
        assert.equal(total(short), 39);
        assert.equal(validateDraft('TSUBUMARU', short).ok, true, '39 枚は作りかけとして正しい');
        assert.equal(validateDraft('TSUBUMARU', []).ok, true, '空も作りかけとして正しい');
        assert.equal(validateDraft('TSUBUMARU', full).ok, true);
        assert.equal(validateDraft('TSUBUMARU', [{ cardId: 'c_y', count: 4 }]).ok, false, '4 枚目は入らない');
        assert.equal(validateDraft('TSUBUMARU', [{ cardId: 'c_kasuga', count: 2 }]).ok, false, '制限カードは 1 枚');
        assert.equal(validateDraft('TSUBUMARU', [{ cardId: 'c_azya', count: 1 }]).ok, false, '他クラス専用は入らない');
        assert.equal(validateDraft('TSUBUMARU', [{ cardId: 'TOKEN_RICE', count: 1 }]).ok, false, 'トークンは入らない');
        assert.equal(validateDraft('TSUBUMARU', [...full, { cardId: 'c_kyokune', count: 1 }]).ok, false, '41 枚は入らない');
        for (const junk of [null, 'x', [null], [{ cardId: 1, count: 1 }], [{ cardId: 'c_y', count: 0 }], [{ cardId: 'c_y', count: 1.5 }]]) {
            assert.equal(validateDraft('TSUBUMARU', junk).ok, false, `壊れた形: ${JSON.stringify(junk)}`);
        }

        assert.equal(saveDeck({ name: 'x', cls: 'TSUBUMARU', cards: short }).ok, false, 'saveDeck は作りかけを保存しない');
        const draft = saveDeckDraft({ name: '作りかけ', cls: 'TSUBUMARU', cards: short });
        assert.equal(draft.ok, true);
        assert.equal(saveDeckDraft({ name: 'だめ', cls: 'TSUBUMARU', cards: [{ cardId: 'c_azya', count: 1 }] }).ok, false);
        assert.deepEqual(listDecks('TSUBUMARU'), [], '作りかけは対戦用の一覧に出ない');
        let all = listAllDecks('TSUBUMARU');
        assert.equal(all.length, 1);
        assert.equal(all[0].complete, false); assert.equal(all[0].count, 39); assert.equal(all[0].name, '作りかけ');
        assert.equal(setActiveDeck('TSUBUMARU', draft.deck.id), false, '作りかけは使うデッキにできない');
        assert.deepEqual(getActiveDeck('TSUBUMARU'), TSUBUMARU_DECK_TEMPLATE);
        // 40 枚にして上書き → 対戦に使える
        const done = saveDeckDraft({ id: draft.deck.id, name: '完成', cls: 'TSUBUMARU', cards: full });
        assert.equal(done.ok, true); assert.equal(done.deck.id, draft.deck.id, '同じ id に上書き');
        all = listAllDecks('TSUBUMARU');
        assert.equal(all.length, 1); assert.equal(all[0].complete, true); assert.equal(all[0].count, 40);
        assert.equal(listDecks('TSUBUMARU').length, 1);
        assert.equal(setActiveDeck('TSUBUMARU', done.deck.id), true);
        // 使うデッキを作りかけに戻すと、対戦は既定のデッキになる
        assert.equal(saveDeckDraft({ id: done.deck.id, name: '完成', cls: 'TSUBUMARU', cards: short }).ok, true);
        assert.equal(getActiveDeckId('TSUBUMARU'), null);
        assert.deepEqual(getActiveDeck('TSUBUMARU'), TSUBUMARU_DECK_TEMPLATE);
        // 上限は作りかけも数える
        for (let i = 1; i < MAX_DECKS_PER_CLASS; i++) assert.equal(saveDeckDraft({ name: `d${i}`, cls: 'TSUBUMARU', cards: [] }).ok, true);
        assert.equal(saveDeckDraft({ name: 'over', cls: 'TSUBUMARU', cards: [] }).ok, false, '上限をこえて保存しない');
        assert.equal(listAllDecks('TSUBUMARU').length, MAX_DECKS_PER_CLASS);
        assert.equal(deleteDeck(draft.deck.id), true);
        assert.equal(listAllDecks('TSUBUMARU').length, MAX_DECKS_PER_CLASS - 1);
        // 形は正しいが決まりに違反した中身は『要修正』として一覧に出る（理由つき。対戦には使えない）
        const rawAll = JSON.parse(memory.get(DECK_STORAGE_KEY));
        rawAll.decks[0].cards = [{ cardId: 'c_y', count: 40 }];
        memory.set(DECK_STORAGE_KEY, JSON.stringify(rawAll));
        all = listAllDecks('TSUBUMARU');
        assert.equal(all.length, MAX_DECKS_PER_CLASS - 1, '要修正のデッキも一覧に出る');
        const broken = all.find(d => d.id === rawAll.decks[0].id);
        assert.equal(broken.complete, false);
        assert.ok(broken.problems.length > 0 && broken.problems[0].includes('枚まで'), `理由: ${broken.problems}`);
        // 形が壊れた中身だけは出さない
        rawAll.decks[0].cards = [{ cardId: 1, count: 'x' }];
        memory.set(DECK_STORAGE_KEY, JSON.stringify(rawAll));
        assert.equal(listAllDecks('TSUBUMARU').length, MAX_DECKS_PER_CLASS - 2);

        // 決まりが変わって違反になった保存デッキ（旧 AJA: 2 枚までのサラ 3 枚）: 一覧に要修正で出て、直す・消すができる
        memory.clear();
        {
            const old = clone(AJA_DECK_TEMPLATE);
            const sara = old.find(e => e.cardId === 'c_sara');
            const other = old.find(e => e.cardId !== 'c_sara' && e.count > 2);
            sara.count += 2; other.count -= 2;
            assert.equal(total(old), 40);
            assert.equal(validateDeck('AJA', old).ok, false, '今の決まりでは違反');
            const raw = { decks: Array.from({ length: MAX_DECKS_PER_CLASS }, (_, i) => ({ id: `old${i}`, name: `旧デッキ${i}`, cls: 'AJA', cards: clone(old), updatedAt: i })), active: { AJA: 'old3' } };
            memory.set(DECK_STORAGE_KEY, JSON.stringify(raw));
            const listed = listAllDecks('AJA');
            assert.equal(listed.length, MAX_DECKS_PER_CLASS, '10 個とも一覧に出る（一覧 0 個なのに保存できない、にならない）');
            assert.ok(listed.every(d => !d.complete && d.problems.some(p => p.includes('制限カード'))), '要修正の理由は制限カード');
            assert.equal(listed.every(d => d.count === 40), true);
            // 使うデッキは既定に戻り、そのことを 1 回だけ知らせる
            assert.equal(getActiveDeckId('AJA'), null);
            assert.deepEqual(getActiveDeck('AJA'), AJA_DECK_TEMPLATE);
            assert.deepEqual(takeInvalidActiveDecks(), [{ cls: 'AJA', name: '旧デッキ3' }]);
            assert.deepEqual(takeInvalidActiveDecks(), [], '知らせは 1 回だけ');
            // 開いて直す: 決まりに合わせて外す（サラ 2 枚）。直して保存すると対戦に使える
            const fit = fitDeckToRules('AJA', old);
            assert.equal(fit.removed, 1);
            assert.equal(countsFromList(fit.cards).get('c_sara'), 2);
            assert.equal(validateDraft('AJA', fit.cards).ok, true, '外した後は作りかけとして保存できる');
            const fixed = [...fit.cards.map(e => ({ ...e })), ];
            fixed.find(e => e.cardId === other.cardId).count += 1;
            const resaved = saveDeckDraft({ id: 'old0', name: '直した', cls: 'AJA', cards: fixed });
            assert.equal(resaved.ok, true); assert.equal(resaved.deck.id, 'old0');
            assert.equal(listAllDecks('AJA').find(d => d.id === 'old0').complete, true);
            assert.equal(setActiveDeck('AJA', 'old0'), true);
            // 消せば保存枠が空く
            assert.equal(deleteDeck('old1'), true);
            assert.equal(saveDeckDraft({ name: '新しい', cls: 'AJA', cards: [] }).ok, true);
            // 他クラス専用・入れられないカードも外す
            const mixed = fitDeckToRules('AJA', [{ cardId: 'c_haruka', count: 2 }, { cardId: 'TOKEN_RICE', count: 1 }, { cardId: 'c_sara', count: 3 }]);
            assert.deepEqual([mixed.removed, mixed.cards], [4, [{ cardId: 'c_sara', count: 2 }]]);
        }

        // 同じカードが 2 行に分かれた保存（validateDeck は許す）を開いても枚数が減らない
        {
            const split = clone(TSUBUMARU_DECK_TEMPLATE);
            const three = split.find(e => e.count === 3);
            three.count = 2; split.push({ cardId: three.cardId, count: 1 });
            assert.equal(validateDeck('TSUBUMARU', split).ok, true, '2 行に分けたデッキは合格');
            const counts = countsFromList(split);
            assert.equal(counts.get(three.cardId), 3, '2 行を足して 3 枚');
            assert.equal([...counts.values()].reduce((a, b) => a + b, 0), 40, '合計は 40 のまま');
            assert.equal(countsFromList(split, new Set([three.cardId])).size, 1, '入れられるカードだけに絞れる');
            // 署名: 行の順・分け方が違っても同じ、中身が違えば違う
            assert.equal(deckSignature(split), deckSignature(TSUBUMARU_DECK_TEMPLATE));
            assert.equal(deckSignature([...TSUBUMARU_DECK_TEMPLATE].reverse()), deckSignature(TSUBUMARU_DECK_TEMPLATE));
            const other = clone(TSUBUMARU_DECK_TEMPLATE); other[0].count -= 1;
            assert.notEqual(deckSignature(other), deckSignature(TSUBUMARU_DECK_TEMPLATE));
        }

        // 使うクラス
        assert.equal(getActiveClass(), 'SENKA', '未設定は SENKA');
        assert.equal(setActiveClass('YORUKA'), true); assert.equal(getActiveClass(), 'YORUKA');
        assert.equal(setActiveClass('NOPE'), false); assert.equal(getActiveClass(), 'YORUKA');
        memory.set(ACTIVE_CLASS_KEY, 'junk'); assert.equal(getActiveClass(), 'SENKA', '壊れた値は SENKA');
        memory.clear();
    }

    // --- CPU 固定デッキ（全5クラス: 40枚・ルール合格・写し返却・種別内訳・initializeGame 反映） ---
    const CPU_EXPECTED = {
        AJA: { followers: 36, spells: 4, kinds: 17 },
        SENKA: { followers: 27, spells: 13, kinds: 16 },
        TSUBUMARU: { followers: 36, spells: 4, kinds: 15 },
        GENEI: { followers: 36, spells: 4, kinds: 17 },
        YORUKA: { followers: 32, spells: 8, kinds: 17 },
    };
    for (const cls of CLASSES) {
        const cpuDeck = getCpuDeck(cls);
        const res = validateDeck(cls, cpuDeck);
        assert.deepEqual(res, { ok: true, errors: [] }, `CPU 固定デッキが合格: ${cls} ${res.errors.join(' / ')}`);
        assert.notEqual(cpuDeck, CPU_DECK_TEMPLATES[cls], `CPU 固定デッキは写しを返す: ${cls}`);
        assert.notEqual(getCpuDeck(cls), cpuDeck, `CPU 固定デッキは毎回新しい写しを返す: ${cls}`);
        assert.equal(total(cpuDeck), 40, `CPU 固定デッキは 40 枚: ${cls}`);
        let followers = 0;
        let spells = 0;
        for (const entry of cpuDeck) {
            const def = MOCK_CARDS.find(c => c.id === entry.cardId);
            assert.ok(def, `CPU 固定デッキのカード定義あり: ${entry.cardId}`);
            if (def.type === 'FOLLOWER') followers += entry.count;
            else if (def.type === 'SPELL') spells += entry.count;
        }
        assert.equal(followers, CPU_EXPECTED[cls].followers, `CPU フォロワー枚数: ${cls}`);
        assert.equal(spells, CPU_EXPECTED[cls].spells, `CPU スペル枚数: ${cls}`);
        assert.equal(cpuDeck.length, CPU_EXPECTED[cls].kinds, `CPU 種類数: ${cls}`);
        const cpuState = initializeGame('P', 'SENKA', 'CPU', cls, 777, true, { p2: getCpuDeck(cls) });
        assert.deepEqual(
            [...cpuState.players.p2.deck, ...cpuState.players.p2.hand].map(c => c.defId ?? c.id).sort(),
            cpuDeck.flatMap(e => Array(e.count).fill(e.cardId)).sort(),
            `initializeGame p2 に CPU 固定デッキが反映: ${cls}`
        );
    }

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
    assert.deepEqual(listAllDecks('AJA'), []);
    assert.equal(saveDeckDraft({ name: 'd', cls: 'AJA', cards: [] }).ok, false);
    assert.equal(getActiveClass(), 'SENKA'); assert.equal(setActiveClass('AJA'), false);
} finally {
    console.log = quiet; console.warn = quietWarn;
}
console.log('check-deck-rules PASS');
