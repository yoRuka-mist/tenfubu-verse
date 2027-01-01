// 新クラス「幻影の陣」（GENEI）の確かめ。
// - カードの定義・絵・所属（ユウリ・ゆうなぎは AJA と GENEI の両方。幻影の陣のカードは GENEI 専用・死ぬなよ～！はトークン）
// - 新しい仕組み: 1度だけ体力1で耐える（フォロワー・リーダー）、ダメージの上限 3（フォロワー・リーダー）、
//   自分のフォロワーが相手のリーダーに与えるダメージ 2 倍、ターン終了時に自分のリーダーに 1 ダメージ、リーダーの最大体力 10
// - 既定デッキ・デッキの検証・観戦の写し
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const bundle = await build({
    stdin: {
        contents: "export * from './src/core/engine.ts'; export * from './src/core/cardPool.ts'; export * from './src/core/deckStorage.ts'; export * from './src/network/spectatorSnapshot.ts'; export { fitDeckToRules, poolFor, isClassCard } from './src/ui/deckUtil.ts';",
        resolveDir: root,
    },
    bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent',
});
const {
    canPlayCard, selectCandidates, selectEffectsOf,
    gameReducer, getCardDefinition, initializeGame, MOCK_CARDS, CARD_POOL, GENEI_DECK_TEMPLATE, AJA_DECK_TEMPLATE,
    validateDeck, getDeckLimit, getDefaultDeck, validateDraft, cardClassesOf, isCardAllowedInClass, LEADER_EFFECT_TEXT,
    createSpectatorSnapshot, sanitizeSpectatorSnapshot, fitDeckToRules, poolFor, isClassCard,
} = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

const quiet = console.log; const quietWarn = console.warn;
console.log = () => {}; console.warn = () => {};
let serial = 0;
try {
    const handCard = (defId, extra = {}) => ({ ...getCardDefinition(defId), id: `p1_c${900 + serial}`, instanceId: `hand_${serial++}`, ...extra });
    const boardCard = (defId, instanceId, extra = {}) => {
        const def = getCardDefinition(defId);
        return {
            ...def, id: `p1_c${800 + serial++}`, instanceId, currentAttack: def.attack, currentHealth: def.health, maxHealth: def.health,
            canAttack: true, attacksMade: 0, turnPlayed: -1, hasEvolved: false, hasBarrier: def.passiveAbilities?.includes('BARRIER') ?? false,
            passiveAbilities: [...(def.passiveAbilities || [])], ...extra,
        };
    };
    const setup = ({ mine = [], theirs = [], hand = [], pp = 10, turn = 8, hp = 20, oppHp = 20, deck } = {}) => {
        let s = structuredClone(initializeGame('A', 'GENEI', 'B', 'AJA', 1234, true));
        s.turnCount = turn; s.activePlayerId = 'p1'; s.firstPlayerId = 'p1';
        const p1 = s.players.p1, p2 = s.players.p2;
        p1.hand = hand; p1.pp = pp; p1.maxPp = Math.max(pp, 1); p1.sep = 2; p1.evolutionsUsed = 0; p1.canEvolveThisTurn = true;
        p1.board = mine; p1.hp = hp; p1.maxHp = 20; p1.comboCount = 0; p1.leaderEffects = [];
        if (deck) p1.deck = deck;
        p2.board = theirs; p2.hp = oppHp; p2.maxHp = 20; p2.leaderEffects = [];
        s.pendingEffects = [];
        return s;
    };
    const resolveAll = (s) => {
        for (let i = 0; i < 64 && s.pendingEffects?.length && !s.winnerId; i++) {
            s = gameReducer(s, { type: 'RESOLVE_EFFECT', playerId: s.pendingEffects[0].sourcePlayerId, payload: {} });
        }
        assert.equal(s.winnerId ? 0 : s.pendingEffects.length, 0, '効果の列が解決しきる');
        return s;
    };
    const mine = (s, id) => s.players.p1.board.find(c => c && c.instanceId === id);
    const theirs = (s, id) => s.players.p2.board.find(c => c && c.instanceId === id);
    const play = (s, instanceId, targetId) => resolveAll(gameReducer(s, {
        type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: s.players.p1.hand.findIndex(c => c.instanceId === instanceId), instanceId, targetId },
    }));
    const attack = (s, attackerId, targetId, side = 'p1') => {
        const me = s.players[side], foe = s.players[side === 'p1' ? 'p2' : 'p1'];
        const attackerIndex = me.board.findIndex(c => c?.instanceId === attackerId);
        const targetIndex = targetId ? foe.board.findIndex(c => c?.instanceId === targetId) : -1;
        return resolveAll(gameReducer(s, {
            type: 'ATTACK', playerId: side,
            payload: { attackerIndex, attackerInstanceId: attackerId, targetIsLeader: !targetId, targetIndex, targetInstanceId: targetId },
        }));
    };
    const evolve = (s, instanceId, useSep = false, targetId, choice) => resolveAll(gameReducer(s, {
        type: 'EVOLVE', playerId: 'p1', payload: { followerIndex: s.players.p1.board.findIndex(c => c?.instanceId === instanceId), useSep, targetId, choice },
    }));
    const effects = s => (s.players.p1.leaderEffects ?? []).map(e => e.id);
    let s, h;

    // ===== 0. 定義・絵 =====
    const IDS = ['c_soushippu', 'c_masasan', 'c_yuri_nt', 'TOKEN_SHINANAIYO', 's_shindara', 's_genei_jin', 'c_jinrai', 'c_tsukasa',
        'TOKEN_HURRICANE_SENDER', 'TOKEN_CHAOS_RISER', 'TOKEN_ILLUSION_RAVE', 'TOKEN_DEADLY_CIRCLE'];
    for (const id of IDS) {
        const c = getCardDefinition(id);
        assert.ok(c, `定義: ${id}`);
        assert.equal(c.defId, id);
        assert.ok(existsSync(`${root}public${c.imageUrl}`), `絵: ${c.imageUrl}`);
        if (c.type === 'FOLLOWER') assert.ok(existsSync(`${root}public${c.evolvedImageUrl}`), `進化後の絵: ${c.evolvedImageUrl}`);
        for (const line of c.description.split('\n')) if (line.includes('進化時')) assert.match(line, /^(進化時：|超進化時：)/, `${c.name}: ${line}`);
    }
    assert.equal(new Set(MOCK_CARDS.map(c => c.name)).size, MOCK_CARDS.length, 'カード名は全部違う');
    assert.equal(getCardDefinition('c_yuri_nt').character, 'ユウリ');
    const stat = id => { const c = getCardDefinition(id); return [c.cost, c.attack, c.health]; };
    assert.deepEqual(stat('c_soushippu'), [6, 4, 2]);
    assert.deepEqual(stat('c_masasan'), [8, 4, 4]);
    assert.deepEqual(stat('c_yuri_nt'), [4, 3, 4]);
    assert.deepEqual(stat('c_jinrai'), [3, 1, 3]);
    assert.deepEqual(stat('c_tsukasa'), [3, 3, 2]);
    assert.equal(getCardDefinition('TOKEN_SHINANAIYO').cost, 0);
    assert.equal(getCardDefinition('s_shindara').cost, 1);
    assert.equal(getCardDefinition('s_genei_jin').cost, 10);
    for (const id of Object.keys(LEADER_EFFECT_TEXT)) assert.ok(LEADER_EFFECT_TEXT[id], `リーダー効果の説明: ${id}`);

    // ===== 1. 所属（複数クラス）・デッキ =====
    assert.deepEqual([...cardClassesOf('c_yuri')], ['AJA', 'GENEI']);
    assert.deepEqual([...cardClassesOf('c_yunagi')], ['AJA', 'GENEI']);
    assert.deepEqual([...cardClassesOf('c_soushippu')], ['GENEI']);
    assert.equal(cardClassesOf('c_mono'), 'NEUTRAL');
    assert.equal(cardClassesOf('TOKEN_SHINANAIYO'), undefined, '死ぬなよ～！はトークン');
    for (const id of ['c_yuri', 'c_yunagi']) {
        for (const cls of ['AJA', 'GENEI']) assert.ok(isCardAllowedInClass(id, cls), `${id} は ${cls} に入る`);
        for (const cls of ['SENKA', 'YORUKA', 'TSUBUMARU']) assert.ok(!isCardAllowedInClass(id, cls), `${id} は ${cls} に入らない`);
        assert.ok(isClassCard(id), `${id} はクラスのカード`);
    }
    for (const id of IDS.filter(id => !id.startsWith('TOKEN_'))) {
        assert.equal(CARD_POOL[id], 'GENEI', `GENEI 専用: ${id}`);
        for (const cls of ['SENKA', 'AJA', 'YORUKA', 'TSUBUMARU']) assert.ok(!isCardAllowedInClass(id, cls), `${id} は ${cls} に入らない`);
    }
    assert.equal(getDeckLimit('s_genei_jin'), 1, 'コスト 10 は制限');
    assert.equal(getDeckLimit('TOKEN_SHINANAIYO'), 0);
    assert.equal(getDeckLimit('c_y', 'GENEI'), 2, 'Y は GENEI では 2 枚');
    // 既定デッキ（シートの 30 枚＋ニュートラル 10 枚）
    assert.deepEqual(validateDeck('GENEI', GENEI_DECK_TEMPLATE), { ok: true, errors: [] });
    assert.deepEqual(validateDeck('AJA', AJA_DECK_TEMPLATE), { ok: true, errors: [] });
    assert.deepEqual(getDefaultDeck('GENEI'), GENEI_DECK_TEMPLATE);
    const SHEET = { c_soushippu: 3, c_masasan: 3, c_yuri_nt: 3, c_yuri: 3, s_genei_jin: 1, c_kasuga: 1, c_y: 2, c_tsubumaru: 3, c_yunagi: 3, s_shindara: 2, c_jinrai: 3, c_tsukasa: 3 };
    for (const [id, count] of Object.entries(SHEET)) assert.equal(GENEI_DECK_TEMPLATE.find(e => e.cardId === id)?.count, count, `シートの枚数: ${id}`);
    for (const e of GENEI_DECK_TEMPLATE) if (!(e.cardId in SHEET)) assert.equal(CARD_POOL[e.cardId], 'NEUTRAL', `足した 10 枚はニュートラル: ${e.cardId}`);
    // 他クラスの専用カードは GENEI に入らない・GENEI のカードは他クラスに入らない（エラーに専用のクラス名）
    const genei = () => GENEI_DECK_TEMPLATE.map(e => e.cardId === 'c_mono' ? { ...e, count: 2 } : { ...e });
    let r = validateDeck('GENEI', [...genei(), { cardId: 'c_azya', count: 1 }]);
    assert.equal(r.ok, false); assert.ok(r.errors.some(e => e.includes('あじゃ専用')), r.errors.join());
    const aja = () => AJA_DECK_TEMPLATE.map(e => e.cardId === 'c_mono' ? { ...e, count: 1 } : { ...e });
    r = validateDeck('AJA', [...aja(), { cardId: 'c_soushippu', count: 1 }]);
    assert.equal(r.ok, false); assert.ok(r.errors.some(e => e.includes('幻影の陣専用')), r.errors.join());
    r = validateDeck('SENKA', [{ cardId: 'c_yuri', count: 1 }]);
    assert.ok(r.errors.some(e => e.includes('あじゃ・幻影の陣専用')), r.errors.join());
    assert.equal(validateDraft('GENEI', [{ cardId: 'c_yuri', count: 3 }, { cardId: 'c_yunagi', count: 3 }]).ok, true, '作りかけでもユウリ・ゆうなぎは GENEI に入る');
    assert.equal(validateDraft('SENKA', [{ cardId: 'c_yunagi', count: 1 }]).ok, false);
    // デッキ作りの一覧: GENEI にはユウリ・ゆうなぎ・自クラス・ニュートラルが出る。AJA にもユウリ・ゆうなぎが出る
    const geneiList = poolFor('GENEI').map(c => c.id);
    for (const id of ['c_yuri', 'c_yunagi', 'c_soushippu', 's_genei_jin', 'c_mono']) assert.ok(geneiList.includes(id), `GENEI の一覧: ${id}`);
    for (const id of ['c_azya', 'TOKEN_SHINANAIYO', 'c_senka_knuckler']) assert.ok(!geneiList.includes(id), `GENEI の一覧に無い: ${id}`);
    const ajaList = poolFor('AJA').map(c => c.id);
    for (const id of ['c_yuri', 'c_yunagi']) assert.ok(ajaList.includes(id), `AJA の一覧: ${id}`);
    assert.ok(!ajaList.includes('c_soushippu'));
    // 決まりに合わせる（他クラスに持ち込んだ時）: GENEI のデッキを AJA に移すと幻影の陣のカードだけ抜け、ユウリ・ゆうなぎは残る
    const fitted = fitDeckToRules('AJA', GENEI_DECK_TEMPLATE);
    const fittedIds = fitted.cards.map(e => e.cardId);
    assert.ok(fittedIds.includes('c_yuri') && fittedIds.includes('c_yunagi'), 'ユウリ・ゆうなぎは AJA に残る');
    assert.ok(!fittedIds.includes('c_soushippu'), '双疾風は AJA から抜ける');
    // 対戦で GENEI の既定デッキが使える
    s = initializeGame('A', 'GENEI', 'B', 'SENKA', 42, true);
    assert.equal(s.players.p1.deck.length + s.players.p1.hand.length, 40);

    // ===== 2. 双疾風 =====
    h = handCard('c_soushippu');
    s = play(setup({ hand: [h], theirs: [boardCard('c_mono', 'e1'), boardCard('c_valkyrie', 'e2')] }), h.instanceId);
    assert.equal(theirs(s, 'e1'), undefined, '相手のフォロワーすべてに 3 ダメージ（Mono 3/2 は破壊）');
    assert.ok(theirs(s, 'e2'), 'ヴァルキリーはバリアで無効');
    assert.ok(mine(s, h.instanceId).canAttack, '疾走');
    // 超進化: 最大体力 10・体力 10・リーダーのダメージ上限 3
    s = evolve(setup({ mine: [boardCard('c_soushippu', 'm1')], hp: 15 }), 'm1', true);
    assert.equal(s.players.p1.maxHp, 10); assert.equal(s.players.p1.hp, 10);
    assert.ok(effects(s).includes('damage_cap_3'));
    s = evolve(setup({ mine: [boardCard('c_soushippu', 'm1')], hp: 3 }), 'm1', true);
    assert.equal(s.players.p1.hp, 10, '体力 3 からでも 10 にする');
    // 上限 3: 相手の 8 点の攻撃は 3 点に
    s.activePlayerId = 'p2';
    s.players.p2.board = [boardCard('c_masasan', 'big', { currentAttack: 8 })];
    s = attack(s, 'big', undefined, 'p2');
    assert.equal(s.players.p1.hp, 7, '8 ダメージは 3 に');

    // ===== 3. まささん =====
    h = handCard('c_masasan');
    s = play(setup({ hand: [h], theirs: [boardCard('c_mono', 'e1')] }), h.instanceId);
    assert.ok(s.players.p1.hand.some(c => c.defId === 'TOKEN_SHINANAIYO'), '死ぬなよ～！を手札に加える');
    const yuriNt = s.players.p1.board.find(c => c && c.defId === 'c_yuri_nt');
    assert.ok(yuriNt, 'ユウリ-NT を場に出す');
    assert.ok(theirs(s, 'e1'), '場に出したユウリ-NT のファンファーレ（2 ダメージ）は動かない');
    assert.equal(s.players.p1.hp, 20, '場に出したユウリ-NT のファンファーレ（自分に 2）は動かない');
    assert.ok(mine(s, h.instanceId).passiveAbilities.includes('RUSH'));
    // 超進化: 自分に 5 ダメージ・2 倍のリーダー効果
    s = evolve(setup({ mine: [boardCard('c_masasan', 'm1'), boardCard('c_mono', 'm2')] }), 'm1', true);
    assert.equal(s.players.p1.hp, 15, '自分のリーダーは 5 ダメージ');
    assert.ok(effects(s).includes('follower_face_double'));
    s = attack(s, 'm2');
    const monoAtk = getCardDefinition('c_mono').attack;
    assert.equal(s.players.p2.hp, 20 - monoAtk * 2, 'Mono の攻撃は 2 倍');
    // フォロワーの効果のダメージも 2 倍（あじゃのファンファーレのダメージは Ver 2.28 で外したので、ここで付けて仕組みを見る。2 → 4）。スペルは 2 倍にしない（すみませんが… 5 → 5）
    let base = setup({ mine: [boardCard('c_mono', 'm2')] });
    base.players.p1.leaderEffects = [{ id: 'follower_face_double', description: '' }];
    h = { ...handCard('c_azya'), triggers: [{ trigger: 'FANFARE', effects: [{ type: 'DAMAGE', value: 2, targetType: 'OPPONENT' }] }] };
    s = play(structuredClone({ ...base, players: { ...base.players, p1: { ...base.players.p1, hand: [h] } } }), h.instanceId);
    assert.equal(s.players.p2.hp, 16, 'フォロワーのファンファーレ 2 → 4');
    h = handCard('c_azya');
    s = play(structuredClone({ ...base, players: { ...base.players, p1: { ...base.players.p1, hp: 10, hand: [h] } } }), h.instanceId);
    assert.deepEqual([s.players.p1.hp, s.players.p2.hp], [12, 20], 'あじゃ: 自分のリーダーを 2 回復するだけで、相手のリーダーは減らない');
    h = handCard('TOKEN_SORRY_THE_END');
    s = play(structuredClone({ ...base, players: { ...base.players, p1: { ...base.players.p1, hand: [h] } } }), h.instanceId);
    assert.equal(s.players.p2.hp, 15, 'スペルのダメージは 2 倍にしない');
    // 相手のリーダー効果は自分のフォロワーに効かない（2 倍は持ち主のリーダーだけ）
    base = setup({ mine: [boardCard('c_mono', 'm2')] });
    base.players.p2.leaderEffects = [{ id: 'follower_face_double', description: '' }];
    s = attack(base, 'm2');
    assert.equal(s.players.p2.hp, 20 - monoAtk);

    // ===== 4. ユウリ-NT =====
    h = handCard('c_yuri_nt');
    s = play(setup({ hand: [h], theirs: [boardCard('c_masasan', 'e1')] }), h.instanceId, 'e1');
    assert.equal(theirs(s, 'e1').currentHealth, 2, '相手のフォロワー 1 体に 2 ダメージ（破壊ではない）');
    assert.equal(s.players.p1.hp, 19, '自分のリーダーに 1 ダメージ');
    h = handCard('c_yuri_nt');
    s = play(setup({ hand: [h], theirs: [boardCard('c_mono', 'e1')] }), h.instanceId, 'e1');
    assert.equal(theirs(s, 'e1'), undefined, '体力 2 以下なら 2 ダメージで破壊');
    const nt = mine(s, h.instanceId);
    assert.ok(nt.hasBarrier && nt.passiveAbilities.includes('WARD') && nt.passiveAbilities.includes('RUSH'));
    // 選べる相手がいなくても出せる（自分に 1 ダメージだけ）
    h = handCard('c_yuri_nt');
    s = play(setup({ hand: [h] }), h.instanceId);
    assert.equal(s.players.p1.hp, 19);
    // 進化（敵あり）: 相手のフォロワー 1 体に 2 ダメージ、自分に 1 ダメージ、受けるダメージ最大 3
    s = evolve(setup({ mine: [boardCard('c_yuri_nt', 'm1', { hasBarrier: false })], theirs: [boardCard('c_masasan', 'e1')] }), 'm1', false, 'e1');
    assert.equal(theirs(s, 'e1').currentHealth, 2, '進化時: 相手のフォロワー 1 体に 2 ダメージ');
    assert.equal(s.players.p1.hp, 19, '進化時: 自分のリーダーに 1 ダメージ');
    assert.ok(mine(s, 'm1').passiveAbilities.includes('DAMAGE_CAP'));
    assert.equal(mine(s, 'm1').currentHealth, 6);
    // 進化（敵なし）: 対象なしでも進化でき、自分に 1 ダメージと DAMAGE_CAP が付く
    s = evolve(setup({ mine: [boardCard('c_yuri_nt', 'm1', { hasBarrier: false })] }), 'm1');
    assert.equal(s.players.p1.hp, 19, '進化時（敵なし）: 自分のリーダーに 1 ダメージ');
    assert.ok(mine(s, 'm1').passiveAbilities.includes('DAMAGE_CAP'));
    assert.equal(mine(s, 'm1').currentHealth, 6);
    s.players.p2.board = [boardCard('c_masasan', 'e9', { currentAttack: 9, currentHealth: 30, maxHealth: 30 })];
    s = attack(s, 'm1', 'e9');
    assert.equal(mine(s, 'm1').currentHealth, 3, '反撃 9 は 3 に');
    s.activePlayerId = 'p2';
    s.players.p2.board[0].attacksMade = 0; s.players.p2.board[0].canAttack = true;
    s = attack(s, 'e9', 'm1', 'p2');
    assert.equal(mine(s, 'm1'), undefined, '体力 3 に 3 ダメージで破壊（上限は耐えではない）');
    // 効果のダメージ（Mono の 5）も 3 に
    s = setup({ theirs: [boardCard('c_yuri_nt', 'e1', { passiveAbilities: ['DAMAGE_CAP'], hasBarrier: false, currentHealth: 6, maxHealth: 6 })] });
    h = handCard('c_mono'); s.players.p1.hand = [h];
    s = play(s, h.instanceId, 'e1');
    assert.equal(theirs(s, 'e1').currentHealth, 3, 'Mono の 5 ダメージは 3 に');

    // ===== 5. 死ぬなよ～！（フォロワーの 1 度だけ耐える） =====
    h = handCard('TOKEN_SHINANAIYO');
    s = play(setup({ hand: [h], pp: 0, mine: [boardCard('c_mono', 'm1'), boardCard('c_tsubumaru', 'm2')], theirs: [boardCard('c_mono', 'e1')] }), h.instanceId);
    assert.ok(mine(s, 'm1').passiveAbilities.includes('GUTS_ONCE') && mine(s, 'm2').passiveAbilities.includes('GUTS_ONCE'), '自分の場のフォロワーすべて');
    assert.ok(!theirs(s, 'e1').passiveAbilities.includes('GUTS_ONCE'), '相手のフォロワーには付かない');
    // 交戦: Mono(3/2) 同士 → 自分の Mono は体力 1 で残り、耐えは消える。相手は破壊
    s = attack(s, 'm1', 'e1');
    assert.equal(mine(s, 'm1').currentHealth, 1, '体力 1 で耐える');
    assert.ok(!mine(s, 'm1').passiveAbilities.includes('GUTS_ONCE'), '1 度だけ');
    assert.equal(theirs(s, 'e1'), undefined);
    // 2 回目は耐えない
    s.players.p2.board = [boardCard('c_mono', 'e2')];
    s.players.p1.board.find(c => c.instanceId === 'm1').attacksMade = 0;
    s.players.p1.board.find(c => c.instanceId === 'm1').canAttack = true;
    s = attack(s, 'm1', 'e2');
    assert.equal(mine(s, 'm1'), undefined, '2 回目は破壊');
    // 効果のダメージ（範囲）でも耐える
    s = setup({ theirs: [boardCard('c_mono', 'e1', { passiveAbilities: ['GUTS_ONCE'] })] });
    h = handCard('c_soushippu'); s.players.p1.hand = [h];
    s = play(s, h.instanceId);
    assert.equal(theirs(s, 'e1').currentHealth, 1, '範囲 3 ダメージでも耐える');
    // 破壊効果では耐えない
    s = setup({ theirs: [boardCard('c_mono', 'e1', { passiveAbilities: ['GUTS_ONCE'] })] });
    h = handCard('c_yoruka'); s.players.p1.hand = [h];
    s = play(s, h.instanceId, 'e1');
    assert.equal(theirs(s, 'e1'), undefined, '破壊は耐えない');
    // 必殺（破壊扱い）でも耐えない
    s = setup({ mine: [boardCard('c_setsuna', 'm1')], theirs: [boardCard('c_masasan', 'e1', { passiveAbilities: ['GUTS_ONCE'], currentHealth: 10, maxHealth: 10 })] });
    if (getCardDefinition('c_setsuna').passiveAbilities?.includes('BANE')) {
        s = attack(s, 'm1', 'e1');
        assert.equal(theirs(s, 'e1'), undefined, '必殺は耐えない');
    }

    // ===== 6. 死んだらごめん。（リーダーの 1 度だけ耐える） =====
    h = handCard('s_shindara');
    s = setup({ hand: [h], hp: 2 });
    const handBefore = s.players.p1.hand.length;
    s = play(s, h.instanceId);
    assert.equal(s.players.p1.hand.length, handBefore, '1 枚ドロー（出した分と引いた分で同じ）');
    assert.ok(effects(s).includes('guts_once'));
    h = handCard('c_tsukasa'); s.players.p1.hand = [h];
    s = play(s, h.instanceId);
    assert.equal(s.winnerId, undefined, '自分の効果のダメージで 0 になっても耐える');
    assert.equal(s.players.p1.hp, 1);
    assert.ok(effects(s).includes('guts_once'), '自傷はリーダースキルで残るので、耐えは使わない');
    // リーダースキルの無いクラスで、耐えは 1 度だけ・2 回目は倒れる
    s.players.p1.class = 'SENKA'; s.players.p1.hp = 2;
    h = handCard('c_tsukasa'); s.players.p1.hand = [h];
    s = play(s, h.instanceId);
    assert.equal(s.winnerId, undefined); assert.equal(s.players.p1.hp, 1);
    assert.ok(!effects(s).includes('guts_once'), '1 度だけ');
    h = handCard('c_tsukasa'); s.players.p1.hand = [h];
    s = play(s, h.instanceId);
    assert.equal(s.winnerId, 'p2', '2 回目は倒れる（自分のダメージで負ける）');
    // 相手の攻撃でも耐える・シールドが先
    s = setup({ hp: 3 });
    s.players.p1.leaderEffects = [{ id: 'guts_once', description: '' }];
    s.activePlayerId = 'p2';
    s.players.p2.board = [boardCard('c_masasan', 'e1', { currentAttack: 8 })];
    s = attack(s, 'e1', undefined, 'p2');
    assert.equal(s.players.p1.hp, 1); assert.equal(s.winnerId, undefined);
    // まささん超進化（follower_face_double）の単発2倍攻撃は2回攻撃ではなく、死んだらごめん。（guts_once）で必ず体力1で耐える
    for (const [defHp, atk] of [[5, 4], [10, 7], [4, 4]]) {
        let sd = setup({ hp: 20, oppHp: defHp, mine: [boardCard('c_masasan', 'm1'), boardCard('c_soushippu', 's1', { currentAttack: atk })] });
        sd.players.p2.leaderEffects = [{ id: 'guts_once', description: '' }];
        sd = evolve(sd, 'm1', true);
        assert.ok(sd.players.p1.leaderEffects.some(e => e.id === 'follower_face_double'));
        sd = attack(sd, 's1', undefined, 'p1');
        assert.equal(sd.players.p2.hp, 1, `HP=${defHp} vs ${atk}*2: 1度だけ耐えてHP1`);
        assert.equal(sd.winnerId, undefined, `HP=${defHp} vs ${atk}*2: 決着しない`);
        assert.ok(!sd.players.p2.leaderEffects.some(e => e.id === 'guts_once'), `HP=${defHp} vs ${atk}*2: guts_once が消費される`);
    }

    // ===== 7. 幻影の陣 =====
    h = handCard('s_genei_jin');
    s = play(setup({ hand: [h], theirs: [boardCard('c_masasan', 'e1'), boardCard('c_mono', 'e2'), boardCard('c_jinrai', 'e3')] }), h.instanceId);
    const summoned = s.players.p1.board.filter(Boolean);
    assert.deepEqual(summoned.map(c => c.defId), ['c_soushippu', 'c_masasan', 'c_yuri_nt']);
    for (const c of summoned) assert.ok(c.passiveAbilities.includes('GUTS_ONCE'), `耐えを得る: ${c.name}`);
    assert.equal(theirs(s, 'e1').currentHealth, getCardDefinition('c_masasan').health - 2, '相手のフォロワーすべてに2ダメージだけ（双疾風・ユウリ-NT のファンファーレは動かない）');
    assert.ok(!theirs(s, 'e2'), '体力 1 の相手は倒れる');
    assert.equal(theirs(s, 'e3').currentHealth, 3, 'バリアは 2 ダメージを防ぐ'); assert.equal(theirs(s, 'e3').hasBarrier, false);
    for (const c of summoned) assert.equal(c.currentHealth, getCardDefinition(c.defId).health, `自分の場には当たらない: ${c.name}`);
    assert.equal(s.players.p1.hp, 20);
    assert.ok(!s.players.p1.hand.some(c => c.defId === 'TOKEN_SHINANAIYO'), 'まささんのファンファーレは動かない');
    assert.ok(effects(s).includes('end_turn_self_damage'));
    assert.ok(summoned[0].canAttack, '出した双疾風は疾走で攻撃できる');
    // 場が埋まっていたら出せる分だけ
    h = handCard('s_genei_jin');
    s = play(setup({ hand: [h], mine: [1, 2, 3].map(i => boardCard('c_mono', `m${i}`)) }), h.instanceId);
    assert.equal(s.players.p1.board.filter(Boolean).length, 5);
    // ターン終了時に自分のリーダーに 1 ダメージ（相手のターン終了では受けない）
    s = gameReducer(s, { type: 'END_TURN', playerId: 'p1' });
    assert.equal(s.players.p1.hp, 19, '自分のターン終了時に 1 ダメージ');
    s = resolveAll(s);
    s = gameReducer(s, { type: 'END_TURN', playerId: 'p2' });
    assert.equal(s.players.p1.hp, 19, '相手のターン終了時には受けない');
    // 体力 1 でターンを終えると負け（耐えがあれば耐える）。幻影の陣はリーダースキルで倒れないので、ほかのクラスで見る
    s = setup({ hp: 1 }); s.players.p1.class = 'SENKA'; s.players.p1.leaderEffects = [{ id: 'end_turn_self_damage', description: '' }];
    s = gameReducer(s, { type: 'END_TURN', playerId: 'p1' });
    assert.equal(s.winnerId, 'p2'); assert.equal(s.activePlayerId, 'p1', '倒れたらターンを渡さない');
    s = setup({ hp: 1 }); s.players.p1.class = 'SENKA'; s.players.p1.leaderEffects = [{ id: 'end_turn_self_damage', description: '' }, { id: 'guts_once', description: '' }];
    s = gameReducer(s, { type: 'END_TURN', playerId: 'p1' });
    assert.equal(s.winnerId, undefined); assert.equal(s.players.p1.hp, 1);

    // ===== 8. ツカサの疾走・自傷・進化ダメージ、迅雷の守護・回復 =====
    for (const [id, name, fx] of [['tsukasa', 'ツカサ', 'RAY'], ['jinrai', '迅雷', 'THUNDER']]) {
        const card = getCardDefinition('c_' + id);
        assert.equal(card.name, name);
        assert.equal(card.attackEffectType, fx);
        assert.equal(card.imageUrl, '/cards/genei/' + id + '.webp');
        assert.equal(card.evolvedImageUrl, '/cards/genei/' + id + '_2.webp');
    }
    h = handCard('c_tsukasa');
    s = play(setup({ hand: [h], pp: 3 }), h.instanceId);
    assert.equal(s.players.p1.pp, 0);
    assert.equal(s.players.p1.hp, 18);
    s = attack(s, h.instanceId);
    assert.equal(s.players.p2.hp, 17, '疾走で出たターンにリーダーを攻撃できる');
    s = evolve(setup({ mine: [boardCard('c_tsukasa', 'm1')], theirs: [boardCard('c_masasan', 'e1')] }), 'm1', false, 'e1');
    assert.equal(theirs(s, 'e1').currentHealth, getCardDefinition('c_masasan').health - 3, '進化時: 3 ダメージ');
    h = handCard('c_jinrai');
    s = play(setup({ hand: [h], hp: 10, pp: 3, deck: [handCard('c_mono')] }), h.instanceId);
    assert.equal(s.players.p1.pp, 0);
    assert.equal(s.players.p1.hp, 12, 'ファンファーレ: 2 回復');
    assert.equal(s.players.p1.hand.length, 1, 'ファンファーレ: 1 枚ドロー');
    const jinrai = mine(s, h.instanceId);
    assert.ok(jinrai.passiveAbilities.includes('WARD') && jinrai.passiveAbilities.includes('BARRIER'), '守護・バリアを持つ');
    assert.equal(jinrai.hasBarrier, true, 'バリアが張られている');
    s = evolve(s, h.instanceId);
    assert.equal(s.players.p1.hp, 15, '進化時: 3 回復');

    // ===== 8b. 手札に加わる 4 枚のスペルと、それを加えるカード =====
    const stats = id => { const c = getCardDefinition(id); return [c.type, c.cost, getDeckLimit(id), cardClassesOf(id)]; };
    assert.deepEqual(stats('TOKEN_HURRICANE_SENDER'), ['SPELL', 1, 0, undefined]);
    assert.deepEqual(stats('TOKEN_CHAOS_RISER'), ['SPELL', 0, 0, undefined]);
    assert.deepEqual(stats('TOKEN_ILLUSION_RAVE'), ['SPELL', 1, 0, undefined]);
    assert.deepEqual(stats('TOKEN_DEADLY_CIRCLE'), ['SPELL', 4, 0, undefined]);
    const has = (s, defId) => s.players.p1.hand.filter(c => c.defId === defId).length;
    // ハリケーンセンダー: 1 ダメージを 3 回。バリアは 1 回目だけ防ぐ。リーダーには当たらない
    h = handCard('TOKEN_HURRICANE_SENDER');
    s = setup({ hand: [h], pp: 1, theirs: [boardCard('c_masasan', 'e1'), boardCard('c_yuri_nt', 'e2'), boardCard('c_mono', 'e3', { currentHealth: 2 })], mine: [boardCard('c_masasan', 'm1')] });
    assert.equal(gameReducer(s, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: h.instanceId } }).pendingEffects.length, 3, '3 回に分ける');
    s = play(s, h.instanceId);
    assert.equal(theirs(s, 'e1').currentHealth, 1, '4 - 3');
    assert.equal(theirs(s, 'e2').currentHealth, 2, 'バリアで 1 回防いで 4 - 2');
    assert.equal(theirs(s, 'e3'), undefined);
    assert.equal(mine(s, 'm1').currentHealth, 4, '味方には当たらない');
    assert.equal(s.players.p2.hp, 20); assert.equal(s.players.p1.pp, 0);
    // 続きの回は、その時に場にいる全員に当たる（途中で場に出たフォロワーにも）
    h = handCard('TOKEN_HURRICANE_SENDER');
    s = gameReducer(setup({ hand: [h], theirs: [boardCard('c_masasan', 'e1')] }), { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: h.instanceId } });
    s = gameReducer(s, { type: 'RESOLVE_EFFECT', playerId: 'p1', payload: {} });
    s = { ...s, players: { ...s.players, p2: { ...s.players.p2, board: [...s.players.p2.board, boardCard('c_masasan', 'late')] } } };
    s = resolveAll(s);
    assert.equal(theirs(s, 'e1').currentHealth, 1); assert.equal(theirs(s, 'late').currentHealth, 2, '後から出たフォロワーには残り 2 回');
    // ケイオスライザー: 守護だけを破壊（バリア・隠密・オーラでも）。守護なし・破壊無効・味方の守護は残る
    h = handCard('TOKEN_CHAOS_RISER');
    s = play(setup({
        hand: [h], pp: 0, mine: [boardCard('c_jinrai', 'm1')],
        theirs: [boardCard('c_jinrai', 'w1'), boardCard('c_masasan', 'n1'), boardCard('c_jinrai', 'w2', { passiveAbilities: ['WARD', 'STEALTH', 'AURA'] }), boardCard('c_jinrai', 'imm', { immuneToEffects: true })],
    }), h.instanceId);
    assert.deepEqual(s.players.p2.board.filter(Boolean).map(c => c.instanceId), ['n1', 'imm']);
    assert.equal(s.players.p2.graveyard.filter(c => ['w1', 'w2'].includes(c.instanceId)).length, 2, '破壊したカードは墓地へ');
    assert.ok(mine(s, 'm1'), '味方の守護は残る');
    h = handCard('TOKEN_CHAOS_RISER');
    s = play(setup({ hand: [h], theirs: [boardCard('c_masasan', 'n1')] }), h.instanceId);
    assert.ok(theirs(s, 'n1'), '守護がいなければ何も起きない');
    // イリュージョンレイヴ: ランダム 1 体に 5。場が空なら何も起きない
    h = handCard('TOKEN_ILLUSION_RAVE');
    s = play(setup({ hand: [h], pp: 1, theirs: ['a', 'b', 'c'].map(id => boardCard('c_masasan', id, { currentHealth: 9, maxHealth: 9 })) }), h.instanceId);
    assert.deepEqual(s.players.p2.board.map(c => c.currentHealth).sort(), [4, 9, 9]);
    h = handCard('TOKEN_ILLUSION_RAVE');
    s = play(setup({ hand: [h] }), h.instanceId);
    assert.equal(s.players.p2.hp, 20); assert.equal(s.players.p1.hand.length, 0);
    // デッドリーサークル: 隠密・オーラでも選べる。相手がいなければ使えない。味方・リーダーは選べない
    for (const passive of ['STEALTH', 'AURA']) {
        h = handCard('TOKEN_DEADLY_CIRCLE');
        s = setup({ hand: [h], pp: 4, theirs: [boardCard('c_masasan', 'e1', { passiveAbilities: [passive] }), boardCard('c_mono', 'e2')] });
        assert.deepEqual(selectCandidates(s, 'p1', selectEffectsOf(h, 'PLAY')[0]), ['e1', 'e2']);
        s = play(s, h.instanceId, 'e1');
        assert.equal(theirs(s, 'e1'), undefined, `${passive} でも破壊`); assert.ok(theirs(s, 'e2')); assert.equal(s.players.p1.pp, 0);
    }
    h = handCard('TOKEN_DEADLY_CIRCLE');
    assert.equal(canPlayCard(setup({ hand: [h] }), 'p1', h), false, '相手のフォロワーがいなければ使えない');
    s = setup({ hand: [h], mine: [boardCard('c_mono', 'm1')], theirs: [boardCard('c_mono', 'e1')] });
    for (const bad of ['m1', 'OPPONENT_LEADER', undefined]) assert.equal(play(s, h.instanceId, bad).players.p1.hand.length, 1, `選べない対象: ${bad}`);
    s.players.p2.board = [boardCard('c_masasan', 'e1', { passiveAbilities: ['STEALTH'] })];
    assert.deepEqual(selectCandidates(s, 'p1', { type: 'DESTROY', targetType: 'SELECT_FOLLOWER' }), [], 'ほかのカードは今まで通り隠密を選べない');
    // 双疾風: お互いの最大 PP が 10 以上の時だけ加える
    for (const [a, b, n] of [[10, 10, 1], [10, 9, 0], [9, 10, 0]]) {
        h = handCard('c_soushippu');
        s = setup({ hand: [h] }); s.players.p1.maxPp = a; s.players.p2.maxPp = b;
        assert.equal(has(play(s, h.instanceId), 'TOKEN_DEADLY_CIRCLE'), n, `最大 PP ${a}・${b}`);
    }
    // まささん: 超進化時だけイリュージョンレイヴ。今までの効果も残る
    s = evolve(setup({ mine: [boardCard('c_masasan', 'm1')] }), 'm1', true);
    assert.equal(has(s, 'TOKEN_ILLUSION_RAVE'), 1); assert.equal(s.players.p1.hp, 15); assert.ok(effects(s).includes('follower_face_double'));
    s = evolve(setup({ mine: [boardCard('c_masasan', 'm1')] }), 'm1', false);
    assert.equal(has(s, 'TOKEN_ILLUSION_RAVE'), 0);
    // ユウリ-NT: 超進化で 1 つ選ぶ。進化時の効果も働く。番号が無い・範囲外なら進化ごと無かった事に。ふつうの進化では選ばない
    for (const [choice, id, other] of [[1, 'TOKEN_HURRICANE_SENDER', 'TOKEN_CHAOS_RISER'], [2, 'TOKEN_CHAOS_RISER', 'TOKEN_HURRICANE_SENDER']]) {
        s = evolve(setup({ mine: [boardCard('c_yuri_nt', 'm1')], theirs: [boardCard('c_masasan', 'e1')] }), 'm1', true, 'e1', choice);
        assert.equal(has(s, id), 1); assert.equal(has(s, other), 0);
        assert.equal(theirs(s, 'e1').currentHealth, 2); assert.equal(s.players.p1.hp, 19); assert.equal(s.players.p1.sep, 1);
    }
    for (const bad of [undefined, null, 0, 3, 1.5, '1']) {
        s = evolve(setup({ mine: [boardCard('c_yuri_nt', 'm1')] }), 'm1', true, undefined, bad);
        assert.equal(mine(s, 'm1').hasEvolved, false, `正しくない番号: ${bad}`); assert.equal(s.players.p1.sep, 2);
    }
    s = evolve(setup({ mine: [boardCard('c_yuri_nt', 'm1')] }), 'm1', false, undefined, null);
    assert.equal(mine(s, 'm1').hasEvolved, true); assert.equal(s.players.p1.hand.length, 0);
    s = evolve(setup({ mine: [boardCard('c_yuri_nt', 'm1')] }), 'm1', false, undefined, 1);
    assert.equal(mine(s, 'm1').hasEvolved, false, 'ふつうの進化に番号は付けられない');
    // 数値の変更
    assert.deepEqual(stat('c_yuri'), [5, 3, 4]);
    assert.match(getCardDefinition('c_yoruka').description, /ネクロマンス 7：/);

    // ===== 9. 通信・観戦: 新しい状態は JSON で崩れず、観戦の写しにも乗る =====
    h = handCard('s_genei_jin');
    s = play(setup({ hand: [h] }), h.instanceId);
    s.players.p1.leaderEffects = [...s.players.p1.leaderEffects, { id: 'guts_once', description: LEADER_EFFECT_TEXT.guts_once }];
    const wire = JSON.parse(JSON.stringify(s));
    assert.deepEqual(wire.players.p1.leaderEffects, s.players.p1.leaderEffects, 'リーダー効果は JSON で送れる');
    assert.deepEqual(wire.players.p1.board.map(c => c.passiveAbilities), s.players.p1.board.map(c => c.passiveAbilities), '耐えの印は JSON で送れる');
    const snap = sanitizeSpectatorSnapshot(JSON.parse(JSON.stringify(createSpectatorSnapshot(s, 1, 'normal'))));
    assert.equal(snap.players.p1.class, 'GENEI', '観戦でも GENEI のまま');
    assert.deepEqual(snap.players.p1.leaderEffects, ['end_turn_self_damage', 'guts_once']);
    assert.ok(snap.players.p1.board.every(c => c.passiveAbilities.includes('GUTS_ONCE')), '耐えの印が観戦に届く');
    assert.equal(snap.players.p1.board[2].name, 'ユウリ-NT');

    console.log = quiet; console.warn = quietWarn;
    console.log('check-genei PASS');
} catch (error) {
    console.log = quiet; console.warn = quietWarn;
    throw error;
}
