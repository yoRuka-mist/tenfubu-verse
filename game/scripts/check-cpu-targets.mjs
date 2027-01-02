// CPU の対象選び（pickCpuTargets）が、全部のカードのファンファーレ・進化・超進化でエンジンの検証を通る事を確かめる。
// 場の形を変えて回す: 相手に普通・隠密・オーラ＋味方あり / 相手が空で味方あり / 相手だけ / 隠密・オーラだけで味方なし
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const bundle = await build({
    stdin: {
        contents: "export * from './src/core/engine.ts'; export * from './src/core/multiTarget.ts'; export * from './src/core/cardsTest.ts'; export { cpuEvolveChoice } from './src/core/cardsApproved.ts';",
        resolveDir: fileURLToPath(new URL('..', import.meta.url)),
    },
    bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent',
});
const { gameReducer, getCardDefinition, initializeGame, MOCK_CARDS, TEST_MULTI_CARDS, pickCpuTargets, allyEnemyDestroyTradeValue, selectEffectsOf, canPlayCard, cpuEvolveChoice } = await import(
    'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

const quiet = console.log, warn = console.warn;
const rejections = [];
console.log = () => {};
console.warn = (...args) => { if (String(args[0]).includes('rejected')) rejections.push(String(args[0])); };
let checked = 0;
try {
    const unit = (defId, instanceId, passives = []) => {
        const def = getCardDefinition(defId);
        return { ...def, instanceId, currentAttack: def.attack, currentHealth: 9, maxHealth: 9, canAttack: true, attacksMade: 0,
            turnPlayed: -1, hasEvolved: false, hasBarrier: false, passiveAbilities: passives };
    };
    const boards = {
        '相手に普通・隠密・オーラ＋味方': [[unit('c_mono', 'e1'), unit('c_mono', 'e2', ['STEALTH']), unit('c_mono', 'e3', ['AURA'])], [unit('c_mono', 'a1'), unit('c_dog', 'a2')]],
        '相手が空で味方あり': [[], [unit('c_mono', 'a1'), unit('c_dog', 'a2')]],
        '相手だけ': [[unit('c_mono', 'e1')], []],
        '隠密・オーラだけで味方なし': [[unit('c_mono', 'e2', ['STEALTH']), unit('c_mono', 'e3', ['AURA'])], []],
    };
    const setup = (theirs, mine, hand = []) => {
        const s = structuredClone(initializeGame('A', 'SENKA', 'B', 'AJA', 9, true));
        s.turnCount = 8; s.activePlayerId = 'p2'; s.firstPlayerId = 'p1'; s.pendingEffects = [];
        // CPU は p2。相手（人）は p1
        Object.assign(s.players.p2, { hand, pp: 10, maxPp: 10, board: structuredClone(mine), sep: 2, evolutionsUsed: 0, canEvolveThisTurn: true, comboCount: 0 });
        s.players.p1.board = structuredClone(theirs);
        return s;
    };
    const cards = [...MOCK_CARDS, ...TEST_MULTI_CARDS];
    for (const def of cards) {
        for (const kind of ['PLAY', 'EVOLVE', 'SUPER_EVOLVE']) {
            if (kind !== 'PLAY' && def.type !== 'FOLLOWER') continue;
            if (!selectEffectsOf(def, kind).length) continue;
            for (const [label, [theirs, mine]] of Object.entries(boards)) {
                for (const best of [true, false]) {
                    rejections.length = 0;
                    let s;
                    if (kind === 'PLAY') {
                        const card = { ...def, defId: def.id, id: 'p2_c99', instanceId: 'cpu_h' };
                        s = setup(theirs, mine, [card]);
                        if (!canPlayCard(s, 'p2', card)) continue;
                        const picked = pickCpuTargets(s, 'p2', card, kind, { best });
                        s = gameReducer(s, { type: 'PLAY_CARD', playerId: 'p2', payload: { cardIndex: 0, instanceId: 'cpu_h', ...picked } });
                        assert.deepEqual(rejections, [], `${def.id} を出す（${label}）: ${JSON.stringify(picked)}`);
                        assert.equal(s.players.p2.hand.length, 0, `${def.id} を出せた（${label}）`);
                    } else {
                        const self = { ...unit(def.id, 'cpu_self'), passiveAbilities: [...(def.passiveAbilities ?? [])] };
                        s = setup(theirs, [self, ...mine]);
                        const picked = pickCpuTargets(s, 'p2', self, kind, { best });
                        s = gameReducer(s, { type: 'EVOLVE', playerId: 'p2', payload: { followerIndex: 0, useSep: kind === 'SUPER_EVOLVE', ...picked, choice: cpuEvolveChoice(s.players.p2.board[0], kind === 'SUPER_EVOLVE', s.players.p1) } });
                        assert.deepEqual(rejections, [], `${def.id} の${kind}（${label}）: ${JSON.stringify(picked)}`);
                        assert.equal(s.players.p2.board.find(c => c?.instanceId === 'cpu_self')?.hasEvolved, true, `${def.id} の${kind}が通った（${label}）`);
                    }
                    checked++;
                }
            }
        }
    }
    assert.ok(checked > 50, `回した数 ${checked}`);
    // 激オコジョ: 進化した後の攻撃力（+2／超進化 +3）で倒せる相手を選ぶ
    for (const [kind, damage] of [['EVOLVE', 6], ['SUPER_EVOLVE', 7]]) {
        const oko = { ...unit('c_gekiokojo', 'cpu_self'), currentAttack: 4 };
        const g = setup([{ ...unit('c_dog', 'e_big'), currentAttack: 6, currentHealth: damage + 1 }, { ...unit('c_dog', 'e_kill'), currentAttack: 5, currentHealth: damage }], [oko]);
        assert.equal(pickCpuTargets(g, 'p2', oko, kind, { best: true }).targetId, 'e_kill', `激オコジョ ${kind}`);
    }
    // しゑこ（他の味方を選ぶ進化）は味方から選ぶ。相手が空でも対象なしにならない
    const shieko = { ...unit('c_shieko', 'cpu_self') };
    if (selectEffectsOf(shieko, 'EVOLVE').some(e => e.targetType === 'SELECT_OTHER_ALLY_FOLLOWER')) {
        const s = setup([], [shieko, unit('c_mono', 'a1')]);
        assert.deepEqual(pickCpuTargets(s, 'p2', shieko, 'EVOLVE').targetIds, ['a1']);
    }
    // 1発ごとの撃破判定: シールドありHP1に連携2メテオフィストでリーサル（敵1/1殺傷点>低HP点14なのでリーサル判定が効く）、連携1はフォロワー優先
    for (const [allies, expected] of [[1, 'e1'], [2, 'OPPONENT_LEADER']]) {
        const foe = { ...unit('c_mono', 'e1'), currentAttack: 3, currentHealth: 1, maxHealth: 1 };
        const s = setup([foe], Array.from({ length: allies }, (_, i) => unit('c_mono', `a${i}`)));
        s.players.p1.hp = 1; s.players.p1.leaderDamageShield = true;
        const mf = { ...getCardDefinition('s_meteor_fist'), defId: 's_meteor_fist', id: 'p2_mf', instanceId: 'cpu_mf' };
        assert.equal(pickCpuTargets(s, 'p2', mf, 'PLAY', { best: true }).targetId, expected, `シールド貫通テスト allies=${allies}`);
    }
    {
        const foe = { ...unit('c_mono', 'e1'), currentAttack: 3, currentHealth: 4, maxHealth: 4 };
        const mf = { ...getCardDefinition('s_meteor_fist'), defId: 's_meteor_fist', id: 'p2_mf', instanceId: 'cpu_mf' };
        for (const [leaderHp, expected] of [[2, 'OPPONENT_LEADER'], [3, 'e1']]) {
            const s = setup([foe], Array.from({ length: 2 }, (_, i) => unit('c_mono', `a${i}`)));
            s.players.p1.hp = leaderHp;
            assert.equal(pickCpuTargets(s, 'p2', mf, 'PLAY', { best: true }).targetId, expected, `メテオフィスト連携2: リーダーの体力 ${leaderHp}`);
        }
    }
    {
        const gUnit = { ...unit('c_masasan', 'g1', ['GUTS_ONCE']), currentAttack: 4, currentHealth: 4, maxHealth: 4 };
        const capUnit = { ...unit('c_masasan', 'cap1', ['DAMAGE_CAP']), currentAttack: 4, currentHealth: 4, maxHealth: 4 };
        const plainUnit = { ...unit('c_masasan', 'p1'), currentAttack: 4, currentHealth: 3, maxHealth: 3 };
        const s = setup([gUnit, capUnit, plainUnit], []);
        const bhs = { ...getCardDefinition('TOKEN_BACKHAND_SMASH'), defId: 'TOKEN_BACKHAND_SMASH', id: 'p2_bhs', instanceId: 'cpu_bhs' };
        assert.equal(pickCpuTargets(s, 'p2', bhs, 'PLAY', { best: true }).targetId, 'p1', '根性/上限の4/4より倒せる4/3');
        // 夢の残り火（残夢5で5ダメージ）も墓地数を見て撃破できる4/3を選ぶ
        s.players.p2.graveyard = Array.from({ length: 5 }, (_, i) => unit('c_mono', `gy${i}`));
        const ember = { ...getCardDefinition('s_dream_ember'), defId: 's_dream_ember', id: 'p2_em', instanceId: 'cpu_em' };
        assert.equal(pickCpuTargets(s, 'p2', ember, 'PLAY', { best: true }).targetId, 'p1', '残夢5の5ダメージで倒せる4/3');
    }
    // 道連れの鬼火: 味方は犠牲価値が低い/ラストワード持ち/耐性持ちを優先し、相手は最大脅威（耐性回避）
    {
        const onibi = { ...getCardDefinition('s_michizure_onibi'), defId: 's_michizure_onibi', id: 'p2_on', instanceId: 'cpu_on' };
        const strongAlly = { ...unit('c_masasan', 'a_big'), currentAttack: 5, currentHealth: 5, maxHealth: 5 };
        const setsunaAlly = { ...unit('c_setsuna', 'a_lw'), currentAttack: 1, currentHealth: 1, maxHealth: 1 };
        const immAlly = { ...unit('c_god_aja', 'a_imm'), immuneToEffects: true, currentAttack: 10, currentHealth: 10, maxHealth: 10 };
        const smallEnemy = { ...unit('c_yuki', 'e_small'), currentAttack: 1, currentHealth: 1, maxHealth: 1 };
        const bigEnemy = { ...unit('c_masasan', 'e_big'), currentAttack: 6, currentHealth: 6, maxHealth: 6 };
        const immEnemy = { ...unit('c_god_aja', 'e_imm'), immuneToEffects: true, currentAttack: 10, currentHealth: 10, maxHealth: 10 };
        const s1 = setup([smallEnemy, bigEnemy, immEnemy], [strongAlly, setsunaAlly]);
        assert.deepEqual(pickCpuTargets(s1, 'p2', onibi, 'PLAY', { best: true }).targetIds, ['a_lw', 'e_big'], '通常時はラストワード軽量味方×最大脅威敵');
        const s2 = setup([smallEnemy, bigEnemy], [strongAlly, setsunaAlly, immAlly]);
        assert.deepEqual(pickCpuTargets(s2, 'p2', onibi, 'PLAY', { best: true }).targetIds, ['a_imm', 'e_big'], '耐性味方がいれば優先');
        assert.deepEqual(pickCpuTargets(setup([bigEnemy], []), 'p2', onibi, 'PLAY', { best: true }).targetIds, [], '味方0体は空');
        assert.deepEqual(pickCpuTargets(setup([unit('c_mono', 'e_st', ['STEALTH'])], [strongAlly]), 'p2', onibi, 'PLAY', { best: true }).targetIds, [], '敵隠密のみは空');
        // Codex Cycle 2 再現盤面: つぶまる 1/3 守護(cost=7) + 青ツバキ 2/2(cost=6) vs しゑこ 2/1(threat=5) → 不利トレード見送り
        const tsubumaru = { ...unit('c_tsubumaru', 'a_tsubu', ['WARD']), currentAttack: 1, currentHealth: 3, maxHealth: 3 };
        const aotsubaki = { ...unit('c_blue_tsubaki', 'a_ao', []), currentAttack: 2, currentHealth: 2, maxHealth: 2 };
        const foeShieko = { ...unit('c_shieko', 'e_shieko', []), currentAttack: 2, currentHealth: 1, maxHealth: 1 };
        const badTradeState = setup([foeShieko], [tsubumaru, aotsubaki]);
        assert.ok(allyEnemyDestroyTradeValue(badTradeState, 'p2', onibi) < 0, '守護補正込みで不利トレード（5 - 6 < 0）は見送り');
        assert.equal(allyEnemyDestroyTradeValue(setup([immEnemy], [setsunaAlly]), 'p2', onibi), -Infinity, '耐性敵のみは -Infinity');
        assert.ok(allyEnemyDestroyTradeValue(s1, 'p2', onibi) > 0, '刹那 vs まささんは有利トレード（> 0）');
        assert.equal(allyEnemyDestroyTradeValue(s1, 'p2', getCardDefinition('c_mono')), null, '非該当カードは null');
    }
    // 〈てんむほ〉盞華の超進化: 自分自身は選ばず、未攻撃・非疾走の味方を優先（前ターンからの攻撃可能味方より同ターン召喚を優先、耐性持ちは避ける）
    {
        const senka = { ...unit('c_tenmuho_senka', 'cpu_senka'), turnPlayed: 5 };
        const hasStorm = { ...unit('c_masasan', 'a_storm', ['STORM']), currentAttack: 8, currentHealth: 8, attacksMade: 0, turnPlayed: 5 };
        const readyPlain = { ...unit('c_mono', 'a_plain', []), currentAttack: 4, currentHealth: 4, attacksMade: 0, turnPlayed: 5 };
        const spentPlain = { ...unit('c_mono', 'a_spent', []), currentAttack: 6, currentHealth: 6, attacksMade: 1, turnPlayed: 5 };
        const s = setup([], [senka, hasStorm, spentPlain, readyPlain]);
        assert.deepEqual(pickCpuTargets(s, 'p2', senka, 'SUPER_EVOLVE', { best: true }).targetIds, ['a_plain'], '未攻撃・非疾走の味方を優先して疾走付与');

        const s2 = setup([], [senka]);
        const oldTsubaki = { ...unit('c_white_tsubaki', 'a_old_tsubaki', ['WARD']), currentAttack: 3, currentHealth: 4, canAttack: true, attacksMade: 0, turnPlayed: s2.turnCount - 1 };
        const freshShieko = { ...unit('c_shieko', 'a_fresh_shieko', ['RUSH']), currentAttack: 2, currentHealth: 2, canAttack: true, attacksMade: 0, turnPlayed: s2.turnCount };
        const immUnit = { ...unit('c_god_aja', 'a_imm_ally', []), immuneToEffects: true, currentAttack: 10, currentHealth: 10, canAttack: false, attacksMade: 0, turnPlayed: s2.turnCount };
        s2.players.p2.board = [senka, oldTsubaki, freshShieko, immUnit];
        assert.deepEqual(pickCpuTargets(s2, 'p2', senka, 'SUPER_EVOLVE', { best: true }).targetIds, ['a_fresh_shieko'], '同ターン召喚のしゑこを前ターンの白ツバキより優先し、耐性持ちは避ける');
    }
} finally {
    console.log = quiet; console.warn = warn;
}
console.log(`check-cpu-targets PASS (${checked} cases)`);
