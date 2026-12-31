// リーダースキル（core/leaderSkills.ts）の確かめ: あじゃ・Y・つぶまる・幻影の陣のパッシブ。盞華は検討中（何も起きない）
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const bundle = await build({
    stdin: { contents: "export * from './src/core/engine.ts'; export * from './src/core/leaderSkills.ts';", resolveDir: fileURLToPath(new URL('..', import.meta.url)) },
    bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent',
});
const { gameReducer, initializeGame, getCardDefinition, LEADER_SKILLS, handLimitOf, isLeaderSkillReady }
    = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const quiet = console.log; console.log = () => {};
let n = 0;
try {
    const hand = (id, extra = {}) => ({ ...getCardDefinition(id), id: `h${n}`, defId: id, instanceId: `hand_${n++}`, ...extra });
    const setup = (cls, { hp = 20, foe = 'SENKA', cards = [], pp = 10 } = {}) => {
        const s = structuredClone(initializeGame('A', cls, 'B', foe, 77, true));
        Object.assign(s.players.p1, { hp, maxHp: 20, pp, maxPp: 10, hand: cards });
        s.turnCount = 8; s.players.p2.maxPp = 8;
        return s;
    };
    const drain = s => {
        for (let i = 0; i < 64 && s.pendingEffects?.length && !s.winnerId; i++)
            s = gameReducer(s, { type: 'RESOLVE_EFFECT', playerId: s.pendingEffects[0].sourcePlayerId, payload: {} });
        return s;
    };
    const end = s => drain(gameReducer(s, { type: 'END_TURN', playerId: s.activePlayerId, payload: {} }));
    const play = (s, i = 0, payload = {}) => drain(gameReducer(s, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: i, instanceId: s.players.p1.hand[i].instanceId, ...payload } }));
    let s;

    // あじゃ: 7 未満（6 以下）の時だけ、自分のターン終了時に 1 回復
    for (const [hp, after] of [[1, 2], [6, 7], [7, 7], [20, 20]]) assert.equal(end(setup('AJA', { hp })).players.p1.hp, after, `あじゃ ${hp} → ${after}`);
    s = setup('SENKA', { foe: 'AJA' }); s.players.p2.hp = 3;
    s = end(s); assert.equal(s.players.p2.hp, 3, '相手のターン終了時には回復しない');
    s = end(s); assert.equal(s.players.p2.hp, 4, 'p2 のあじゃも自分のターン終了時に回復する');

    // Y: 自分のターン開始時に墓地+1（先攻の最初のターンも含む）
    s = initializeGame('A', 'YORUKA', 'B', 'YORUKA', 5, true);
    assert.deepEqual([s.players.p1.graveyard.length, s.players.p2.graveyard.length], [1, 0], '最初のターンは先攻だけ');
    s = end(s); assert.deepEqual([s.players.p1.graveyard.length, s.players.p2.graveyard.length], [1, 1]);
    s = end(s); assert.deepEqual([s.players.p1.graveyard.length, s.players.p2.graveyard.length], [2, 1]);
    const ids = s.players.p1.graveyard.map(c => c.instanceId); assert.equal(new Set(ids).size, ids.length, '墓地の番号が重ならない');

    // つぶまる: 手札の最大 10 枚（ターン開始時のドロー・カードのドロー）
    const fill = k => Array.from({ length: k }, () => hand('c_yuri'));
    for (const [cls, max] of [['TSUBUMARU', 10], ['SENKA', 9]]) {
        s = setup('SENKA', { foe: cls }); s.players.p2.hand = fill(9);
        s = end(s); assert.equal(s.players.p2.hand.length, max, `${cls} の開始時のドロー`);
        assert.equal(handLimitOf(s.players.p2), max);
        s = setup(cls, { cards: [hand('s_joint_training', { cost: 0 }), ...fill(9)] });
        assert.equal(play(s).players.p1.hand.length, max, `${cls} のカードのドロー`);
        s = play(setup(cls, { cards: [hand('s_animal_paradise'), ...fill(2)] }));
        assert.equal(s.players.p1.hand.length, max, `${cls} のアニマル・パラダイスは最大枚数まで引く`);
        assert.equal(s.players.p1.graveyard.length, 1, '引きすぎて墓地へ送らない（墓地は使ったスペルだけ）');
        assert.equal(s.players.p1.pp, 7);
    }
    s = setup('SENKA', { foe: 'TSUBUMARU' }); s.players.p2.hand = fill(10);
    s = end(s); assert.equal(s.players.p2.hand.length, 10, '11 枚目は墓地へ'); assert.equal(s.players.p2.graveyard.length, 1);

    // 幻影の陣: ツカサのファンファーレ（自傷 2）・まささんの超進化（自傷 5）
    const nt = opts => play(setup('GENEI', { cards: [hand('c_tsukasa', { cost: 0 })], ...opts }));
    const selfDamage = 2;
    assert.equal(nt({ hp: 20 }).players.p1.hp, 20 - selfDamage, '6 以上ならそのまま');
    assert.equal(nt({ hp: 6 }).players.p1.hp, 6 - selfDamage);
    assert.equal(nt({ hp: 5 }).players.p1.hp, 5 - (selfDamage - 1), '5 以下なら -1');
    for (const hp of [1, 2, 3]) { s = nt({ hp }); assert.equal(s.players.p1.hp, Math.max(1, hp - (selfDamage - 1)), `自傷では倒れない（体力 ${hp}）`); assert.equal(s.winnerId, undefined); }
    for (const hp of [6, 5, 3]) {
        s = setup('GENEI', { hp }); s.players.p1.sep = 2; s.players.p1.canEvolveThisTurn = true;
        const def = getCardDefinition('c_masasan');
        s.players.p1.board = [{ ...def, instanceId: 'm', currentAttack: def.attack, currentHealth: def.health, maxHealth: def.health, canAttack: true, attacksMade: 0, turnPlayed: -1, hasEvolved: false, passiveAbilities: [] }];
        s = drain(gameReducer(s, { type: 'EVOLVE', playerId: 'p1', payload: { followerIndex: 0, useSep: true } }));
        assert.equal(s.players.p1.hp, 1, `まささんの超進化 ${hp} → 1`); assert.equal(s.winnerId, undefined);
    }
    // ターン終了時の 1 ダメージ（リーダー効果）も自傷
    for (const [hp, after] of [[6, 5], [5, 5], [1, 1]]) {
        s = setup('GENEI', { hp }); s.players.p1.leaderEffects = [{ id: 'end_turn_self_damage', description: '' }];
        assert.equal(end(s).players.p1.hp, after, `終了時の自傷 ${hp} → ${after}`);
    }
    // 耐え・シールドは減らない
    s = setup('GENEI', { hp: 2, cards: [hand('c_tsukasa', { cost: 0 })] }); s.players.p1.leaderEffects = [{ id: 'guts_once', description: '' }];
    s = play(s); assert.equal(s.players.p1.hp, 1); assert.ok(s.players.p1.leaderEffects.some(e => e.id === 'guts_once'), '1 度だけ耐える効果は残る');
    s = setup('GENEI', { hp: 5 }); s.players.p1.leaderDamageShield = true; s.players.p1.leaderEffects = [{ id: 'end_turn_self_damage', description: '' }];
    s = end(s); assert.equal(s.players.p1.leaderDamageShield, true, '0 ダメージではシールドを使わない');
    // 相手からのダメージは、減らないし倒れる
    s = setup('SENKA', { foe: 'GENEI', cards: [hand('s_knuckle_four')] }); s.players.p2.hp = 4;
    s = play(s, 0, { choice: 1 }); assert.equal(s.winnerId, 'p1', '相手のダメージでは倒れる');
    // ほかのクラスが自傷すると、今までどおり倒れる
    s = play(setup('AJA', { hp: 2, cards: [hand('c_tsukasa', { cost: 0 })] })); assert.equal(s.winnerId, 'p2');

    assert.equal(LEADER_SKILLS.SENKA.text, '強い。');
    assert.equal(isLeaderSkillReady({ class: 'SENKA', hp: 1 }), false, '盞華は文だけで、働く条件は無い');
    assert.deepEqual([6, 7].map(hp => isLeaderSkillReady({ class: 'AJA', hp })), [true, false]);
    assert.deepEqual([5, 6].map(hp => isLeaderSkillReady({ class: 'GENEI', hp })), [true, false]);
} finally { console.log = quiet; }
console.log('check-leader-skills PASS');
