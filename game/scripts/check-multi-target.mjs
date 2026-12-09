// 対象を複数選ぶ仕組み: min/max・選ばない・上限で即発動・選べる数が少ない時・順番ごとの効果・ホストの検証・CPU の選び方
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const bundle = await build({
    stdin: {
        contents: "export * from './src/core/engine.ts'; export * from './src/core/multiTarget.ts'; export * from './src/core/cardsTest.ts'; export * from './src/network/battleSync.ts';",
        resolveDir: fileURLToPath(new URL('..', import.meta.url)),
    },
    bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent',
});
const m = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const { gameReducer, getCardDefinition, initializeGame, TEST_MULTI_CARDS, battleReducer, getStateCheck, MOCK_CARDS } = m;
const { selectRange, isValidSelection, startSelection, toggleSelection, isSelectionFull, canConfirmSelection, canSkipSelection, pickMultiTargets } = m;
const { CARD_POOL } = await import('data:text/javascript;base64,' + Buffer.from((await build({
    stdin: { contents: "export * from './src/core/cardPool.ts';", resolveDir: fileURLToPath(new URL('..', import.meta.url)) },
    bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent',
})).outputFiles[0].contents).toString('base64'));

const quiet = console.log; console.log = () => {}; const warn = console.warn; console.warn = () => {};
let serial = 0;
try {
    const BOLT = TEST_MULTI_CARDS.find(c => c.id === 'test_multi_bolt');
    const BLESS = TEST_MULTI_CARDS.find(c => c.id === 'test_multi_bless');
    // 試験用カードはデッキに入らない（所属表にも MOCK_CARDS にも無い）
    for (const c of TEST_MULTI_CARDS) {
        assert.equal(CARD_POOL[c.id], undefined, c.id);
        assert.equal(MOCK_CARDS.some(def => def.id === c.id), false, c.id);
    }
    const hand = (def) => ({ ...def, defId: def.id, instanceId: `h${serial++}` });
    const unit = (defId, instanceId, extra = {}) => {
        const def = getCardDefinition(defId);
        return { ...def, instanceId, currentAttack: def.attack, currentHealth: def.health, maxHealth: def.health, canAttack: true, attacksMade: 0,
            turnPlayed: -1, hasEvolved: false, hasBarrier: false, passiveAbilities: [...(def.passiveAbilities || [])].filter(p => p !== 'BARRIER'), ...extra };
    };
    // 相手の場: 体力 6 の 4 体（a〜d）
    const enemies = (n = 4, extra = {}) => Array.from({ length: n }, (_, i) => unit('c_mono', 'abcd'[i], { currentHealth: 6, maxHealth: 6, currentAttack: i + 1, ...extra }));
    const setup = ({ mine = [], theirs = enemies(), cards = [] } = {}) => {
        const s = structuredClone(initializeGame('A', 'SENKA', 'B', 'AJA', 77, true));
        s.turnCount = 6; s.activePlayerId = 'p1'; s.firstPlayerId = 'p1'; s.pendingEffects = [];
        Object.assign(s.players.p1, { hand: cards, pp: 10, maxPp: 10, board: mine });
        s.players.p2.board = theirs;
        return s;
    };
    const resolveAll = s => {
        for (let i = 0; i < 64 && s.pendingEffects?.length && !s.winnerId; i++) {
            s = gameReducer(s, { type: 'RESOLVE_EFFECT', playerId: s.pendingEffects[0].sourcePlayerId, payload: {} });
        }
        return s;
    };
    const play = (s, card, targetIds) => resolveAll(gameReducer(s, {
        type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: s.players.p1.hand.indexOf(card), instanceId: card.instanceId, targetIds },
    }));
    const hp = (s, id) => s.players.p2.board.find(c => c?.instanceId === id)?.currentHealth;
    const myStats = (s, id) => { const c = s.players.p1.board.find(c => c?.instanceId === id); return [c.currentAttack, c.currentHealth]; };
    let s, card;

    // ===== 順番ごとの効果: 1 体目 3・2 体目 2・3 体目 1。順番を変えると当たり方も変わる =====
    card = hand(BOLT);
    s = play(setup({ cards: [card] }), card, ['c', 'a', 'd']);
    assert.deepEqual(['a', 'b', 'c', 'd'].map(id => hp(s, id)), [4, 6, 3, 5]);
    assert.equal(s.players.p1.hand.length, 0, 'スペルを出した');
    card = hand(BOLT);
    s = play(setup({ cards: [card] }), card, ['d', 'c', 'a']);
    assert.deepEqual(['a', 'b', 'c', 'd'].map(id => hp(s, id)), [5, 6, 4, 3]);

    // ===== 数: min 1〜max 3。決定で 1・2 体も発動できる =====
    for (const ids of [['b'], ['b', 'a']]) {
        card = hand(BOLT);
        s = play(setup({ cards: [card] }), card, ids);
        assert.equal(hp(s, ids[0]), 3, `${ids.length} 体: 1 体目に 3`);
    }

    // ===== ホストの検証: 数・重複・選べない対象・形が違えば、出す操作ごと無かった事に（PP も手札もそのまま） =====
    const rejected = [
        [[], 'min 未満（0 体）'],
        [['a', 'b', 'c', 'd'], 'max 超え'],
        [['a', 'a'], '重複'],
        [['zz'], '場にいない'],
        [['mine1'], '味方は選べない（相手を選ぶ効果）'],
        [['st'], '隠密は選べない'],
        [['au'], 'オーラは選べない'],
        ['a', '配列でない'],
        [[1], '文字列でない'],
        [undefined, '無い'],
    ];
    for (const [ids, why] of rejected) {
        card = hand(BOLT);
        const before = setup({ mine: [unit('c_mono', 'mine1')], theirs: [...enemies(), unit('c_mono', 'st', { passiveAbilities: ['STEALTH'] })], cards: [card] });
        before.players.p2.board = [...before.players.p2.board.slice(0, 4), unit('c_mono', 'au', { passiveAbilities: ['AURA'] })];
        if (why === '隠密は選べない') before.players.p2.board[4] = unit('c_mono', 'st', { passiveAbilities: ['STEALTH'] });
        s = play(before, card, ids);
        assert.equal(s.players.p1.hand.length, 1, `拒否: ${why}`);
        assert.equal(s.players.p1.pp, 10, `PP そのまま: ${why}`);
        assert.deepEqual(['a', 'b', 'c', 'd'].map(id => hp(s, id)), [6, 6, 6, 6], `誰も傷つかない: ${why}`);
    }

    // ===== 選べる数が max より少ない: 選べる数まで下がる（min も）。全部選んだら発動 =====
    s = setup({ theirs: enemies(2) });
    assert.deepEqual(selectRange(BOLT.triggers[0].effects[0], 2), { min: 1, max: 2 });
    card = hand(BOLT); s.players.p1.hand = [card];
    s = play(s, card, ['b', 'a']);
    assert.deepEqual([hp(s, 'a'), hp(s, 'b')], [4, 3]);
    // 相手のフォロワーが 0 体: min も 0 に下がり、何も選ばずに出せる
    s = setup({ theirs: [] });
    assert.deepEqual(selectRange(BOLT.triggers[0].effects[0], 0), { min: 0, max: 0 });
    card = hand(BOLT); s.players.p1.hand = [card];
    s = play(s, card, []);
    assert.equal(s.players.p1.hand.length, 0, '対象 0 体でも出せる');
    // 選べない対象（隠密）しかいない時も同じ
    s = setup({ theirs: [unit('c_mono', 'st', { passiveAbilities: ['STEALTH'] })] });
    card = hand(BOLT); s.players.p1.hand = [card];
    assert.equal(play(s, card, []).players.p1.hand.length, 0);

    // ===== min 0（選ばない）: 0 体でも 1 体でも 2 体でも発動。自分自身は選べない（他の味方） =====
    for (const ids of [[], ['x'], ['y', 'x']]) {
        card = hand(BLESS);
        s = play(setup({ mine: [unit('c_mono', 'x'), unit('c_mono', 'y'), unit('c_mono', 'z')], cards: [card] }), card, ids);
        assert.equal(s.players.p1.board.filter(Boolean).length, 4, `出せた: ${ids.length} 体`);
        const base = [getCardDefinition('c_mono').attack, getCardDefinition('c_mono').health];
        for (const id of ['x', 'y', 'z']) {
            assert.deepEqual(myStats(s, id), ids.includes(id) ? [base[0] + 1, base[1] + 1] : base, `${id}: ${ids}`);
        }
    }
    card = hand(BLESS);
    s = play(setup({ mine: [unit('c_mono', 'x')], cards: [card] }), card, [card.instanceId]);
    assert.equal(s.players.p1.hand.length, 1, '出すカード自身は選べない');

    // ===== 対象がいなくなっていたら、その順番の効果は飛ばす =====
    card = hand(BOLT);
    s = setup({ theirs: enemies(3, { currentHealth: 3, maxHealth: 3 }), cards: [card] });
    s = play(s, card, ['a', 'b', 'c']);
    assert.deepEqual([hp(s, 'a'), hp(s, 'b'), hp(s, 'c')], [undefined, 1, 2]);

    // ===== 既存の 1 体を選ぶ効果は今まで通り（min 1・max 1 として同じ範囲の計算） =====
    const single = { type: 'DAMAGE', targetType: 'SELECT_FOLLOWER', value: 2 };
    assert.deepEqual(selectRange(single, 4), { min: 1, max: 1 });
    assert.equal(isValidSelection(setup(), 'p1', single, ['a']), true);
    assert.equal(isValidSelection(setup(), 'p1', single, ['a', 'b']), false);

    // ===== 1 体を選ぶ既存の効果も同じ検証を通る（旧 targetId は 1 要素の配列として扱う） =====
    const POTECHI = getCardDefinition('x1_potechi_sogeki');
    const potechiCase = (payload, theirs = enemies()) => {
        const c = hand(POTECHI);
        const before = setup({ theirs, cards: [c] });
        return resolveAll(gameReducer(before, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: c.instanceId, ...payload } }));
    };
    const hidden = () => [...enemies(2), unit('c_mono', 'st', { passiveAbilities: ['STEALTH'], currentHealth: 6 }), unit('c_mono', 'au', { passiveAbilities: ['AURA'], currentHealth: 6 })];
    s = potechiCase({ targetIds: ['a'] });
    assert.deepEqual([s.players.p1.hand.length, hp(s, 'a')], [0, 3], '新しい形（配列だけ）でも 1 体目に効く');
    s = potechiCase({ targetId: 'b' });
    assert.deepEqual([s.players.p1.hand.length, hp(s, 'b')], [0, 3], '旧 targetId も効く');
    for (const [payload, why] of [
        [{ targetId: 'st' }, '旧形式で隠密'], [{ targetId: 'au' }, '旧形式でオーラ'], [{ targetIds: ['st'] }, '配列で隠密'],
        [{}, '選べる相手がいるのに対象なし'], [{ targetIds: ['a', 'a'] }, '重複'], [{ targetIds: ['a', 'b'] }, '1 体の効果に 2 体'],
        [{ targetIds: 'a' }, '配列でない'], [{ targetId: 'zz' }, '場にいない'],
    ]) {
        s = potechiCase(payload, hidden());
        assert.deepEqual([s.players.p1.hand.length, s.players.p1.pp], [1, 10], `拒否（カードも PP もそのまま）: ${why}`);
        assert.deepEqual(['a', 'b', 'st', 'au'].map(id => hp(s, id)), [6, 6, 6, 6], `誰も傷つかない: ${why}`);
    }
    // 選べる相手がいない（隠密・オーラだけ・空）なら対象なしで出せる（空振り）
    for (const theirs of [[], [unit('c_mono', 'st', { passiveAbilities: ['STEALTH'] })]]) {
        s = potechiCase({}, theirs);
        assert.equal(s.players.p1.hand.length, 0, '選べる相手がいなければ対象なしで出せる');
    }
    // 進化時の 1 体選択（ゆうなぎ: 相手 1 体に 1 ダメージ）も同じ
    const evolveCase = (payload, theirs) => {
        const before = setup({ mine: [unit('c_yunagi', 'yn')], theirs });
        before.players.p1.sep = 2; before.players.p1.evolutionsUsed = 0; before.players.p1.canEvolveThisTurn = true;
        return resolveAll(gameReducer(before, { type: 'EVOLVE', playerId: 'p1', payload: { followerIndex: 0, ...payload } }));
    };
    s = evolveCase({ targetId: 'st' }, hidden());
    assert.equal(s.players.p1.board[0].hasEvolved, false, '進化: 隠密を選んだら進化ごと無かった事に');
    s = evolveCase({ targetIds: ['a'] }, hidden());
    assert.deepEqual([s.players.p1.board[0].hasEvolved, hp(s, 'a')], [true, 5], '進化: 配列の 1 体目に効く');

    // ===== 画面の操作: 番号・外すと詰まる・上限で発動・決定・選ばない =====
    let sel = startSelection(setup(), 'p1', BOLT.triggers[0].effects[0]);
    assert.deepEqual([sel.min, sel.max, sel.picked], [1, 3, []]);
    assert.equal(canSkipSelection(sel), false, 'min 1 は選ばないを出さない');
    assert.equal(canConfirmSelection(sel), false, '0 体では決定できない');
    sel = toggleSelection(toggleSelection(sel, 'c'), 'a');
    assert.deepEqual(sel.picked, ['c', 'a']);
    assert.equal(canConfirmSelection(sel), true, 'min 以上 max 未満は決定できる');
    sel = toggleSelection(sel, 'c');
    assert.deepEqual(sel.picked, ['a'], '外すと後ろの番号が詰まる');
    sel = toggleSelection(toggleSelection(sel, 'b'), 'd');
    assert.equal(isSelectionFull(sel), true, 'max に達したらその場で発動');
    assert.deepEqual(toggleSelection(sel, 'c').picked, ['a', 'b', 'd'], '上限を超えて足さない');
    sel = startSelection(setup({ mine: [unit('c_mono', 'x')] }), 'p1', BLESS.triggers[0].effects[0], 'self');
    assert.deepEqual([sel.min, sel.max], [0, 1], '選べる味方 1 体: max も 1 に');
    assert.equal(canSkipSelection(sel), true, 'min 0 は選ばないで発動');
    assert.equal(isSelectionFull(toggleSelection(sel, 'x')), true, '選べる数を全部選んだら発動');

    // ===== CPU: 一番良さそうな物から。1 体目（3 ダメージ）で倒せる物を先に =====
    s = setup({ theirs: [unit('c_mono', 'big', { currentAttack: 6, currentHealth: 8 }), unit('c_mono', 'k3', { currentAttack: 2, currentHealth: 3 }), unit('c_mono', 'k1', { currentAttack: 1, currentHealth: 1 })] });
    const picks = pickMultiTargets(s, 'p1', BOLT.triggers[0].effects[0]);
    assert.deepEqual(picks, ['k3', 'k1', 'big'], '3 で倒せる k3 → 2 で倒せる k1 → 残り');
    assert.equal(isValidSelection(s, 'p1', BOLT.triggers[0].effects[0], picks), true);
    s = setup({ mine: [unit('c_mono', 'weak', { currentAttack: 1, currentHealth: 1 }), unit('c_mono', 'strong', { currentAttack: 5, currentHealth: 5 }), unit('c_mono', 'mid', { currentAttack: 3, currentHealth: 2 })] });
    assert.deepEqual(pickMultiTargets(s, 'p1', BLESS.triggers[0].effects[0], 'self'), ['strong', 'mid'], '味方は強い順に上限まで');

    // ===== 通信: 順番つきの配列がそのまま届き、ホストとゲストが同じに。不正な配列はどちらでも無かった事に =====
    for (const [ids, ok] of [[['c', 'a'], true], [['a', 'a'], false]]) {
        card = hand(BOLT);
        const start = setup({ cards: [card] });
        start.actionSequence = 0; start.effectSequence = 0;
        const action = JSON.parse(JSON.stringify({ type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: card.instanceId, targetIds: ids } }));
        let host = battleReducer(start, { type: 'BATTLE_ACTION', action, sequence: 1, remote: true, outbox: true });
        let guest = battleReducer(structuredClone(start), { type: 'BATTLE_ACTION', action, sequence: 1, remote: false });
        while (host.pendingEffects.length) host = battleReducer(host, { type: 'RESOLVE_EFFECT', playerId: 'p1', payload: {} });
        guest = battleReducer(guest, { type: 'BATTLE_EFFECTS', sequence: 1, through: host.effectSequence });
        assert.deepEqual(getStateCheck(guest), getStateCheck(host), `host and guest agree: ${ids}`);
        assert.equal(host.players.p1.hand.length, ok ? 0 : 1, `host ${ok ? 'applies' : 'rejects'} ${ids}`);
        if (ok) assert.deepEqual([hp(host, 'c'), hp(host, 'a')], [3, 4]);
        assert.deepEqual(host.netOutbox.at(-1).action.payload.targetIds, ids, 'the ordered array is what goes on the wire');
    }
} finally {
    console.log = quiet; console.warn = warn;
}
console.log('check-multi-target PASS');
