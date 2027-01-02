import { pack, unpack } from 'peerjs-js-binarypack';
import assert from 'node:assert/strict';
import { gameReducer, initializeGame, getCardDefinition, MOCK_CARDS, getDeckLimit, ENEMY_LEADER_TARGET_ID, canPlayCard, hasActivePlayBonus, isValidPlayTargets, withActivePlayTargets, selectEffectsOf } from '../src/core/engine.ts';
import { cpuPlayChoice } from '../src/core/cardsApproved.ts';
import { isCardAllowedInClass } from '../src/core/cardPool.ts';

let id = 0;
const hand = key => ({ ...getCardDefinition(key), instanceId: 'test' + ++id });
function unit(key = 'c_yuki') {
    const c = hand(key);
    return { ...c, currentAttack: c.attack, currentHealth: c.health, maxHealth: c.health, turnPlayed: 1, attacksMade: 0, canAttack: true, hasEvolved: false };
}
function setup() {
    const s = initializeGame('a', 'SENKA', 'b', 'AJA', 581, true);
    s.turnCount = 9;
    s.activePlayerId = 'p1';
    for (const p of Object.values(s.players)) Object.assign(p, { pp: 10, maxPp: 10, canEvolveThisTurn: true, hp: 12, sep: 1, hand: [], board: [], graveyard: [] });
    return s;
}
function drain(state) {
    let n = 0;
    while (state.pendingEffects.length && !state.winnerId) {
        assert.ok(n++ < 50);
        state = gameReducer(state, { type: 'RESOLVE_EFFECT', playerId: state.pendingEffects[0].sourcePlayerId, payload: {} });
    }
    return state;
}
function play(s, key, payload = {}, pid = 'p1') {
    const c = hand(key);
    const p = s.players[pid];
    p.hand = [c]; p.pp = 10; s.activePlayerId = pid;
    return drain(gameReducer(s, { type: 'PLAY_CARD', playerId: pid, payload: { cardIndex: 0, instanceId: c.instanceId, ...payload } }));
}
const evolve = (s, useSep, payload = {}) => drain(gameReducer(s, { type: 'EVOLVE', playerId: 'p1', payload: { followerIndex: 0, useSep, ...payload } }));
const stats = c => [c.currentAttack, c.currentHealth, c.maxHealth];
const log = console.log;
try {
    console.log = () => {};
    const ids = ['c_tenmuho_senka','s_joint_training','s_meteor_fist','c_god_aja','s_visitor','s_delete_data','s_dream_ember','s_michizure_onibi','c_hamu_king'];
    ids.forEach((key,i) => {
        assert.ok(getCardDefinition(key));
        for (const cls of ['SENKA','AJA','YORUKA','TSUBUMARU','GENEI'])
            assert.equal(isCardAllowedInClass(key,cls), cls === (i < 3 ? 'SENKA' : i < 6 ? 'AJA' : i < 8 ? 'YORUKA' : 'TSUBUMARU'));
    });
    assert.equal(getCardDefinition('s_dream_ember').imageUrl, '/cards/dream_ember.webp', '夢の残り火は専用絵に差し替え');
    assert.equal(getCardDefinition('s_michizure_onibi').cost, 2);
    assert.equal(getCardDefinition('s_michizure_onibi').type, 'SPELL');
    assert.equal(getCardDefinition('s_michizure_onibi').attackEffectType, 'FIRE');
    assert.equal(getCardDefinition('s_michizure_onibi').imageUrl, '/cards/michizure_onibi.webp');
    assert.ok(getCardDefinition('s_michizure_onibi').description.includes('その後、自分の墓地を1増やす。'), '鬼火の説明文に墓地+1を含む');
    assert.ok(!MOCK_CARDS.some(c => c.id.startsWith('x1_') || ['挟み撃ち','いけっ、ハムチャン！','身を切る一閃'].includes(c.name)));
    assert.equal(getDeckLimit('s_knuckle_four','SENKA'),1);
    for (const choice of [undefined, null, 0, 1.5, 3, '2']) {
        const s = play(setup(),'s_knuckle_four',{ choice });
        assert.equal(s.players.p1.hand.length,1); assert.equal(s.players.p1.pp,10);
        assert.equal(s.players.p1.graveyard.length,0);
    }
    // 通信を通すと通常カードの choice: undefined は null になる。選択式は番号を必須にする。
    for (const [key, choice] of [['s_joint_training', undefined], ['s_knuckle_four', 1], ['s_knuckle_four', 2]]) {
        const host = setup();
        host.players.p1.hand = [hand(key)];
        const action = { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, choice } };
        const local = drain(gameReducer(host, action));
        const remote = drain(gameReducer(unpack(pack(host)), unpack(pack(action))));
        assert.equal(local.players.p1.pp, 10 - getCardDefinition(key).cost);
        assert.equal(remote.players.p1.pp, local.players.p1.pp);
        assert.deepEqual(remote.players.p1.board.map(c => [c.defId,stats(c)]), local.players.p1.board.map(c => [c.defId,stats(c)]));
        assert.equal(remote.players.p1.hand.length,local.players.p1.hand.length);
    }
    // 通信を通すと送らなかった targetId・targetIds は null になる。対象を選ぶカードでも、手元と同じに出せる（ユウリ-NT が手札に戻った不具合）
    for (const enemy of [false, true]) for (const withIds of [false, true]) {
        const host = setup();
        host.players.p1.hand = [hand('c_yuri_nt')];
        if (enemy) host.players.p2.board = [unit()];
        const tid = host.players.p2.board[0]?.instanceId;
        const action = { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: host.players.p1.hand[0].instanceId, targetId: tid, targetIds: withIds && tid ? [tid] : undefined } };
        const local = drain(gameReducer(host, action));
        const remote = drain(gameReducer(unpack(pack(host)), unpack(pack(action))));
        assert.equal(local.players.p1.hand.length, 0, 'ユウリ-NT を出せる');
        assert.equal(remote.players.p1.hand.length, 0, '通信でもユウリ-NT を出せる');
        assert.deepEqual(remote.players.p2.board.map(c => c?.defId), local.players.p2.board.map(c => c?.defId));
    }
    let s = setup();
    const four = hand('s_knuckle_four');
    assert.equal(cpuPlayChoice(four, s.players.p1, s.players.p2),2);
    s.players.p2.board = Array.from({length: 5}, () => unit());
    assert.equal(cpuPlayChoice(four, s.players.p1, s.players.p2),1);
    const foeHp = s.players.p2.hp;
    s = play(s,'s_knuckle_four',{choice:1});
    assert.equal(s.players.p2.hp, foeHp - 4, '①は相手のリーダーに4ダメージ');
    assert.equal(s.players.p1.hp,16); assert.equal(s.players.p1.hand.length,4);
    assert.equal(s.players.p1.board.length,0); assert.equal(s.players.p2.board.length,1);
    s = setup();
    s.players.p1.sep = 0;
    s = play(s,'s_knuckle_four',{choice:2});
    assert.equal(s.players.p1.hp,12); assert.equal(s.players.p1.pp,0);
    assert.deepEqual(s.players.p1.board.map(c=>c.defId), ['c_tenmuho_senka','c_shieko']);
    assert.deepEqual(stats(s.players.p1.board[0]),[1,2,2], '空盤面なので〈てんむほ〉盞華は連携2未達');
    assert.deepEqual(stats(s.players.p1.board[1]),[2,1,1], 'しゑこ');
    assert.equal(s.players.p1.hand.length, 1, 'メテオフィストを1枚手札に加える');
    assert.equal(s.players.p1.hand[0].defId, 's_meteor_fist');
    assert.equal(s.players.p1.hand[0].cost, 1, 'ナックル・フォーが加えるメテオフィストは 1 コストのまま');
    assert.equal(s.players.p1.sep, 1, '超進化権を 0→1 に回復');
    const kfDef = getCardDefinition('s_knuckle_four');
    assert.deepEqual(kfDef.relatedCards, ['c_tenmuho_senka','c_shieko','s_meteor_fist']);
    assert.ok(kfDef.description.includes('「〈てんむほ〉盞華」「しゑこ」を1体ずつ自分の場に出す。「メテオフィスト」を1枚手札に加える。超進化権を1回復する。'));
    // その場で場に出た〈てんむほ〉盞華を回復した超進化権で超進化できる
    const kfSup = evolve(s, true, { targetId: s.players.p1.board[1].instanceId });
    assert.equal(kfSup.players.p1.sep, 0, '回復した超進化権を消費');
    assert.equal(kfSup.players.p1.board[0].hasEvolved, true, '〈てんむほ〉盞華を超進化できた');
    // 超進化権の上限 2 を超えない（1→2、2→2）
    for (const [startSep, expectedSep] of [[1, 2], [2, 2]]) {
        const tmp = setup();
        tmp.players.p1.sep = startSep;
        const after = play(tmp, 's_knuckle_four', { choice: 2 });
        assert.equal(after.players.p1.sep, expectedSep, `SEP ${startSep}→${expectedSep}`);
    }
    // 天下布舞・ファイナルキャノン: 相手リーダーの体力を5にする（最大値は変えない）
    {
        const fcDef = getCardDefinition('s_final_cannon');
        assert.equal(fcDef.description, '相手のリーダーの体力を5にする。');
        let fc = setup();
        fc.players.p2.hp = 20; fc.players.p2.maxHp = 20;
        fc = play(fc, 's_final_cannon');
        assert.equal(fc.players.p2.hp, 5, '20→5');
        assert.equal(fc.players.p2.maxHp, 20, '最大体力は20のまま');
        // 回復できる（大盛りごはん +3 → 8）
        const riceHeal = hand('TOKEN_OOMORI_RICE');
        fc.players.p2.hand = [riceHeal]; fc.players.p2.pp = 0; fc.activePlayerId = 'p2';
        fc = drain(gameReducer(fc, { type: 'PLAY_CARD', playerId: 'p2', payload: { cardIndex: 0, instanceId: riceHeal.instanceId } }));
        assert.equal(fc.players.p2.hp, 8, '最大値20なので回復できる');
        // 最大値10の相手にも5になる（最大値は10のまま）
        let fc10 = setup();
        fc10.players.p2.hp = 10; fc10.players.p2.maxHp = 10;
        fc10 = play(fc10, 's_final_cannon');
        assert.equal(fc10.players.p2.hp, 5);
        assert.equal(fc10.players.p2.maxHp, 10);
        // 体力3の相手は5になり、回復扱い（ON_LEADER_HEAL）にはならない
        let fcLow = setup();
        fcLow.players.p2.hp = 3; fcLow.players.p2.maxHp = 20;
        const healWatcher = {
            ...unit('c_yuki'),
            id: 'test_heal_watcher',
            instanceId: 'hw_1',
            triggers: [{ trigger: 'ON_LEADER_HEAL', effects: [{ type: 'BUFF_STATS', value: 1, value2: 1, targetType: 'ALL_FOLLOWERS' }] }],
        };
        fcLow.players.p2.board = [healWatcher];
        fcLow = play(fcLow, 's_final_cannon');
        assert.equal(fcLow.players.p2.hp, 5);
        assert.equal(fcLow.players.p2.maxHp, 20);
        assert.equal(fcLow.players.p2.board[0].currentAttack, healWatcher.attack, 'ON_LEADER_HEAL を誘発しない');
        // ゴッドあじゃ（攻撃力7）で相手HP20からファイナルキャノン→とどめ
        let fcLethal = setup();
        fcLethal.players.p1.board = [unit('c_god_aja')];
        fcLethal.players.p2.hp = 20; fcLethal.players.p2.maxHp = 20;
        fcLethal = play(fcLethal, 's_final_cannon');
        fcLethal = drain(gameReducer(fcLethal, { type: 'ATTACK', playerId: 'p1', payload: { attackerIndex: 0, targetIndex: -1, targetIsLeader: true } }));
        assert.equal(fcLethal.players.p2.hp, -2, '5 - 7 = -2');
        assert.equal(fcLethal.winnerId, 'p1');
    }
    s.players.p1.board.length=1;
    s = play(s,'s_joint_training');
    assert.deepEqual(stats(s.players.p1.board[0]),[3,6,6]);
    assert.ok(!s.players.p1.board[0].passiveAbilities.includes('WARD'), '既存の味方には守護を付けない');
    assert.deepEqual(stats(s.players.p1.board[1]),[3,3,3], 'ユキは +0/+1');
    assert.ok(s.players.p1.board[1].passiveAbilities.includes('WARD'), 'ユキは守護を得る');
    assert.deepEqual(stats(s.players.p1.board[2]),[2,2,2], 'しゑこは +0/+1');
    assert.ok(s.players.p1.board[2].passiveAbilities.includes('WARD'), 'しゑこは守護を得る');
    assert.deepEqual(stats(s.players.p1.board[3]),[4,4,4], '白ツバキは +0/+1');
    assert.ok(!s.players.p1.board[3].passiveAbilities.includes('WARD'), '白ツバキには守護を付けない');
    // 空の場に合同稽古を出したときも同様
    s = play(setup(),'s_joint_training');
    assert.equal(s.players.p1.hand.length, 1, '合同稽古は1枚ドローする');
    assert.deepEqual(s.players.p1.board.map(c => [c.defId, stats(c), c.passiveAbilities.includes('WARD')]), [
        ['c_yuki', [3,3,3], true],
        ['c_shieko', [2,2,2], true],
        ['c_white_tsubaki', [4,4,4], false]
    ]);
    s = play(setup(),'c_tenmuho_senka');
    assert.equal(getCardDefinition('c_tenmuho_senka').cost, 6, '〈てんむほ〉盞華は 6 コスト');
    assert.ok(getCardDefinition('c_tenmuho_senka').relatedCards?.includes('s_meteor_fist'), '関連カードにメテオフィスト');
    assert.equal(s.players.p1.pp, 4, '6 コスト消費');
    assert.deepEqual(s.players.p1.board.map(c=>c.defId),['c_tenmuho_senka','c_shieko'], 'ファンファーレでしゑこを出す');
    assert.equal(s.players.p1.hand.length, 1, 'ファンファーレでメテオフィストを 1 枚加える');
    assert.equal(s.players.p1.hand[0].defId, 's_meteor_fist', '生成カードは defId を保持');
    assert.equal(s.players.p1.hand[0].cost, 0, '〈てんむほ〉盞華が加えるメテオフィストは 0 コスト');
    assert.equal(getCardDefinition('s_meteor_fist').cost, 1, '元のメテオフィストは 1 コストのまま');
    {
        // PP 0 でも使え、ターンをまたいでコストが戻らない
        const next = drain(gameReducer(drain(gameReducer(s, { type: 'END_TURN', playerId: 'p1' })), { type: 'END_TURN', playerId: 'p2' }));
        assert.equal(next.players.p1.hand.find(c => c.defId === 's_meteor_fist')?.cost, 0, '次の自分のターンも 0 コスト');
        const zero = structuredClone(s); zero.players.p1.pp = 0;
        const used = drain(gameReducer(zero, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: zero.players.p1.hand[0].instanceId, targetId: ENEMY_LEADER_TARGET_ID } }));
        assert.equal(used.players.p1.hand.length, 0, 'PP 0 でも使える');
        assert.equal(used.players.p2.hp, zero.players.p2.hp - 2, '連携 2（盞華としゑこ）なのでリーダーに 1+1');
    }
    {
        // 盞華: ファンファーレでクエイクハウリング、超進化時は残りの 2 枚だけ
        const k = play(setup(), 'c_senka_knuckler');
        assert.deepEqual(k.players.p1.hand.map(c => c.defId), ['TOKEN_QUAKE_HOWLING'], '盞華のファンファーレ');
        const ks = evolve(k, true);
        assert.deepEqual(ks.players.p1.hand.map(c => c.defId), ['TOKEN_QUAKE_HOWLING', 'TOKEN_FLICKER_JAB', 'TOKEN_BACKHAND_SMASH'], '盞華の超進化時は 2 枚');
        assert.equal(evolve(k, false).players.p1.hand.length, 1, '通常の進化では増えない');
    }
    {
        // SELF_EVOLVE（EP・SEP を使わない進化）: つぶまる（人の姿）は、お互いの最大 PP が 10・ハムチャンが累計 10 体で、出した時に超進化する
        const start = (ham, pp1, pp2) => {
            const s = setup(); s.players.p1.hamuchanSummonedCount = ham; s.players.p1.maxPp = pp1; s.players.p2.maxPp = pp2;
            s.players.p1.sep = 0; s.players.p1.evolutionsUsed = 2; s.players.p1.canEvolveThisTurn = true;
            return s;
        };
        const me = s => s.players.p1.board.find(c => c.defId === 'c_tsubumaru_human');
        for (const [ham, pp1, pp2] of [[9, 10, 10], [10, 9, 10], [10, 10, 9]]) {
            const s = play(start(ham, pp1, pp2), 'c_tsubumaru_human');
            assert.equal(!!me(s).hasEvolved, false, `人の姿: 条件に足りない時は進化しない ${ham}/${pp1}/${pp2}`);
            assert.equal(me(s).selfEvolved, undefined);
        }
        const s = play(start(10, 10, 10), 'c_tsubumaru_human'), c = me(s), p = s.players.p1;
        assert.deepEqual([c.hasEvolved, c.selfEvolved, c.currentAttack, c.currentHealth, c.maxHealth], [true, 'SUPER_EVOLVE', 7, 7, 7], '人の姿: 超進化のステータス');
        assert.ok(c.passiveAbilities.includes('IMMUNE_TO_DAMAGE_MY_TURN') && c.passiveAbilities.includes('RUSH') && c.canAttack, '人の姿: 超進化の能力');
        assert.deepEqual([p.sep, p.evolutionsUsed, p.canEvolveThisTurn], [0, 2, true], 'EP・SEP・この番の進化の権利を使わない');
        assert.ok(p.leaderEffects.some(e => e.id === 'hamuchan_storm'), '超進化時のリーダー効果が付く');
        const hams = p.board.filter(x => x.defId === 'TOKEN_HAMUCHAN');
        assert.equal(hams.length, 2); assert.ok(hams.every(x => x.passiveAbilities.includes('STORM')), '出したハムチャンは疾走');
        assert.ok(!getCardDefinition('c_tsubumaru_human').passiveAbilities.includes('RUSH'), '定義の配列を書き換えない');
        // 手札に戻して出し直すと、印は残らない
        const back = structuredClone(s); back.players.p1.hand = [{ ...me(s) }]; back.players.p1.board = []; back.players.p1.hamuchanSummonedCount = 0; back.players.p1.pp = 10;
        const again = drain(gameReducer(back, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0 } }));
        assert.deepEqual([!!me(again).hasEvolved, me(again).selfEvolved], [false, undefined], '出し直したカードに進化の印が残らない');
    }
    {
        // つぶまる（人の姿）: 加えるハムチャン 2 枚は 0 コスト。元のハムチャンと、ほかのカードが加える分は 1 コストのまま
        const h = play(setup(), 'c_tsubumaru_human');
        assert.deepEqual(h.players.p1.hand.map(c => [c.defId, c.cost]), [['TOKEN_HAMUCHAN', 0], ['TOKEN_HAMUCHAN', 0]], 'つぶまる（人の姿）のファンファーレ');
        assert.equal(getCardDefinition('TOKEN_HAMUCHAN').cost, 1, '元のハムチャンは 1 コストのまま');
        const next = drain(gameReducer(drain(gameReducer(h, { type: 'END_TURN', playerId: 'p1' })), { type: 'END_TURN', playerId: 'p2' }));
        assert.deepEqual(next.players.p1.hand.filter(c => c.defId === 'TOKEN_HAMUCHAN').map(c => c.cost), [0, 0], '次の自分のターンも 0 コスト');
        const zero = structuredClone(h); zero.players.p1.pp = 0;
        const used = drain(gameReducer(zero, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: zero.players.p1.hand[0].instanceId } }));
        assert.equal(used.players.p1.hand.length, 1, 'PP 0 でもハムチャンを出せる');
        assert.equal(play(setup(), 's_hamuchan_gather').players.p1.hand[0].cost, 1, '集まれハムチャンの分は 1 コストのまま');
    }
    assert.ok(s.players.p1.board[0].canAttack);
    assert.deepEqual(stats(s.players.p1.board[0]),[1,2,2], '他味方 1 体なので連携 2 未達');
    assert.deepEqual(stats(s.players.p1.board[1]),[2,1,1], 'ファンファーレのしゑこ');
    const normal = evolve(s,false);
    assert.deepEqual(normal.players.p1.board.map(c=>c.defId),['c_tenmuho_senka','c_shieko','c_yuki'], '進化時: ユキ');
    assert.deepEqual(stats(normal.players.p1.board[0]),[4,6,6], '進化+2/+2 と連携2(+1/+2)');
    assert.deepEqual(stats(normal.players.p1.board[1]),[2,1,1], '進化時はしゑこをバフしない');
    assert.deepEqual(stats(normal.players.p1.board[2]),[3,2,2], '進化時はユキをバフしない');
    assert.equal(normal.players.p1.hand.length, 1, '進化時では追加生成しない');
    const shiekoId = s.players.p1.board[1].instanceId;
    const sup = evolve(s,true,{ targetId: shiekoId });
    assert.deepEqual(sup.players.p1.board.map(c=>c.defId),['c_tenmuho_senka','c_shieko','c_yuki','c_white_tsubaki'], '超進化時: 進化時(ユキ)+白ツバキ');
    assert.deepEqual(stats(sup.players.p1.board[0]),[6,9,9], '超進化+3/+3 と連携2・3(+2/+4)');
    assert.ok(sup.players.p1.board[1].passiveAbilities.includes('STORM'), '選んだしゑこが疾走を得る');
    assert.equal(sup.players.p1.board[1].canAttack, true, '疾走で即攻撃可');
    assert.deepEqual(stats(sup.players.p1.board[1]),[3,2,2], '超進化時: しゑこに +1/+1');
    assert.deepEqual(stats(sup.players.p1.board[2]),[4,3,3], '超進化時: ユキに +1/+1');
    assert.deepEqual(stats(sup.players.p1.board[3]),[5,4,4], '超進化時: 白ツバキに +1/+1');
    assert.equal(sup.players.p1.hand.length, 1, '超進化時ではメテオフィストを追加生成しない');
    // 単騎超進化（対象なし）と自分自身選択の拒否
    {
        const solo = setup();
        const senka = { ...unit('c_tenmuho_senka'), instanceId: 'senka_self' };
        solo.players.p1.board = [senka];
        const rejectedSelf = gameReducer(solo, { type: 'EVOLVE', playerId: 'p1', payload: { followerIndex: 0, useSep: true, targetId: senka.instanceId } });
        assert.equal(rejectedSelf.players.p1.board[0].hasEvolved, false, '自分自身は選べない');
        assert.equal(rejectedSelf.players.p1.sep, 1, 'SEP を消費しない');
        const supSolo = evolve(solo, true);
        assert.deepEqual(supSolo.players.p1.board.map(c => c.defId), ['c_tenmuho_senka', 'c_yuki', 'c_white_tsubaki']);
        assert.deepEqual(stats(supSolo.players.p1.board[0]), [5, 7, 7], '単騎超進化: +3/+3 と連携2(+1/+2)');
        assert.deepEqual(stats(supSolo.players.p1.board[1]), [4, 3, 3]);
        assert.deepEqual(stats(supSolo.players.p1.board[2]), [5, 4, 4]);
    }
    s = play(s,'s_joint_training');
    assert.deepEqual(stats(s.players.p1.board[0]),[3,6,6]);
    const senkaRally = (s.statFxEvents ?? []).filter(e => e.reason === 'RALLY' && e.targetInstanceId === s.players.p1.board[0].instanceId);
    assert.ok(senkaRally.some(e => e.atkDelta === 2 && e.hpDelta === 4) || senkaRally.reduce((a, e) => a + e.atkDelta, 0) === 2, '連携で RALLY イベントが出る');
    s = setup(); s.players.p1.board=[unit(),unit(),unit()];
    s = play(s,'c_tenmuho_senka');
    assert.equal(s.players.p1.board.length, 5, '味方3体＋盞華＋しゑこで5体');
    assert.deepEqual(stats(s.players.p1.board[3]),[3,6,6]);
    assert.ok((s.statFxEvents ?? []).some(e => e.reason === 'RALLY' && e.targetInstanceId === s.players.p1.board[3].instanceId && e.atkDelta === 2 && e.hpDelta === 4), '登場時連携2・3は +2/+4 で記録');
    {
        // [突進][ダブル]: 出したターンに、フォロワーへだけ 2 回攻撃できる
        assert.deepEqual([...getCardDefinition('c_tenmuho_senka').passiveAbilities].sort(), ['DOUBLE_ATTACK','RUSH']);
        let d = structuredClone(s);
        const wall = () => ({ ...unit(), currentAttack: 0, currentHealth: 9, maxHealth: 9 });
        d.players.p2.board = [wall()];
        const foeHp = d.players.p2.hp;
        const atk = leader => { d = drain(gameReducer(d, { type: 'ATTACK', playerId: 'p1', payload: { attackerIndex: 3, targetIndex: leader ? -1 : 0, targetIsLeader: leader } })); };
        atk(true); assert.equal(d.players.p2.hp, foeHp, '出したターンはリーダーを攻撃できない');
        atk(false); assert.equal(d.players.p2.board[0].currentHealth, 6, '1 回目の攻撃');
        atk(false); assert.equal(d.players.p2.board[0].currentHealth, 3, '[ダブル] で 2 回目の攻撃');
        atk(false); assert.equal(d.players.p2.board[0].currentHealth, 3, '3 回目は攻撃できない');
    }
    s = play(s,'s_joint_training');
    assert.equal(s.players.p1.board.length,5);
    for (const n of [4,5]) {
        s=setup(); s.players.p1.graveyard=Array.from({length:n},()=>unit());
        const enemy = unit('c_god_aja');
        s.players.p2.board=[enemy];
        s=play(s,'s_dream_ember',{targetId:enemy.instanceId});
        assert.equal(s.players.p1.graveyard.length,n+2);
        assert.equal(s.players.p2.board[0].currentHealth,n===4?5:2);
    }
    s = play(setup(),'c_god_aja');
    assert.equal(s.players.p1.hp,14);
    assert.ok(!evolve(s,false).players.p1.board[0].immuneToEffects);
    s = evolve(s,true);
    const god = s.players.p1.board[0];
    assert.deepEqual(stats(god),[10,10,10]);
    s = gameReducer(s,{type:'END_TURN',playerId:'p1'});
    assert.equal(s.activePlayerId,'p2');
    s = play(s,'s_visitor',{targetId:god.instanceId},'p2');
    assert.equal(s.players.p2.hp,13);
    assert.deepEqual(stats(s.players.p1.board[0]),[10,10,10]);
    const bane = {...unit(), passiveAbilities:['BANE'], currentAttack:20};
    s.players.p2.board=[bane];
    s = drain(gameReducer(s,{type:'ATTACK', playerId:'p2', payload:{attackerIndex:0,targetIndex:0,targetIsLeader:false}}));
    assert.equal(s.players.p2.board.filter(Boolean).length,0);
    assert.deepEqual(stats(s.players.p1.board[0]),[10,10,10]);
    for (const [type,targetType,pid] of [
        ['RANDOM_SET_HP','OPPONENT'],['TRANSFORM','OPPONENT'],['TRANSFORM','SELECT_FOLLOWER'],['RANDOM_BOUNCE','OPPONENT'],
        ['RETURN_TO_HAND','SELECT_FOLLOWER'],['DESTROY_AND_STEAL','SELECT_FOLLOWER'],
        ['BUFF_STATS','RANDOM_FOLLOWER'],['BUFF_STATS','ALL_FOLLOWERS','p1'],['GRANT_PASSIVE','ALL_FOLLOWERS','p1'],
        ['RETURN_TO_HAND_SELF','SELECT_ALLY_FOLLOWER','p1'],['GRANT_TAG','SELECT_ALLY_FOLLOWER','p1']
    ]) {
        const before = structuredClone(s.players.p1.board);
        s.pendingEffects=[{sourcePlayerId:pid??'p2',sourceCard:hand('s_visitor'),effect:{type,targetType,value:1,value2:1,targetPassive:'WARD',targetTag:'Knuckler',targetCardId:'c_yuki'},targetId:god.instanceId}];
        s = drain(s);
        assert.deepEqual(s.players.p1.board,before,type);
    }
    s.players.p1.board.push(unit()); s.players.p2.board.push(unit());
    s = play(s,'s_delete_data',{},'p2');
    assert.deepEqual(s.players.p1.board.map(c=>c.instanceId),[god.instanceId]);
    assert.equal(s.players.p2.board.filter(Boolean).length,0);
    s=setup();s.players.p2.board=[unit('c_god_aja')];
    s=play(s,'s_visitor',{targetId:s.players.p2.board[0].instanceId});
    assert.equal(s.players.p1.hp,13);assert.equal(s.players.p2.board[0].currentHealth,5);

    // ===== メテオフィスト（s_meteor_fist）: 相手のフォロワーかリーダーを選び 1 ダメージ。連携 2 で追加（フォロワー 3・リーダー 1） =====
    // 連携なし（味方 1 体）
    s = setup(); s.players.p1.board = [unit()];
    let foe = unit('c_masasan'); foe.currentHealth = 5; foe.maxHealth = 5;
    s.players.p2.board = [foe];
    s = play(s, 's_meteor_fist', { targetId: foe.instanceId });
    assert.equal(s.players.p1.pp, 9);
    assert.equal(s.players.p2.board[0].currentHealth, 4, '連携なし: フォロワーに 1 ダメージ');
    s = setup(); s.players.p1.board = [unit()];
    s = play(s, 's_meteor_fist', { targetId: ENEMY_LEADER_TARGET_ID });
    assert.equal(s.players.p2.hp, 11, '連携なし: 相手リーダーに 1 ダメージ');
    // 連携 2（味方 2 体）: フォロワーに 1+3 = 4 ダメージ
    s = setup(); s.players.p1.board = [unit(), unit()];
    foe = unit('c_masasan'); foe.currentHealth = 5; foe.maxHealth = 5;
    s.players.p2.board = [foe];
    s = play(s, 's_meteor_fist', { targetId: foe.instanceId });
    assert.equal(s.players.p2.board[0].currentHealth, 1, '連携2: フォロワーに 1+3=4 ダメージ');
    // バリア割り + 3 ダメージ
    s = setup(); s.players.p1.board = [unit(), unit()];
    foe = unit('c_yuki'); foe.hasBarrier = true; foe.passiveAbilities = ['BARRIER']; foe.currentHealth = 4; foe.maxHealth = 4;
    s.players.p2.board = [foe];
    s = play(s, 's_meteor_fist', { targetId: foe.instanceId });
    assert.equal(s.players.p2.board[0].hasBarrier, false, '1 発目でバリア破壊');
    assert.equal(s.players.p2.board[0].currentHealth, 1, '2 発目で 3 ダメージ');
    // GUTS_ONCE 体力 1 の相手を 2 発目で倒す
    s = setup(); s.players.p1.board = [unit(), unit()];
    foe = unit('c_yuki'); foe.passiveAbilities = ['GUTS_ONCE']; foe.currentHealth = 1; foe.maxHealth = 2;
    s.players.p2.board = [foe];
    s = play(s, 's_meteor_fist', { targetId: foe.instanceId });
    assert.equal(s.players.p2.board.filter(Boolean).length, 0, 'GUTS_ONCE 体力 1 は 1 発目で耐え 2 発目で破壊');
    // 体力 1 の通常フォロワー: 1 発目で破壊され 2 発目は空振りして止まらない
    s = setup(); s.players.p1.board = [unit(), unit()];
    foe = unit('c_yuki'); foe.currentHealth = 1; foe.maxHealth = 2;
    s.players.p2.board = [foe];
    s = play(s, 's_meteor_fist', { targetId: foe.instanceId });
    assert.equal(s.players.p2.board.filter(Boolean).length, 0);
    assert.equal(s.pendingEffects.length, 0);
    // 相手リーダー: 12→10、リーサル 2→0
    s = setup(); s.players.p1.board = [unit(), unit()];
    s = play(s, 's_meteor_fist', { targetId: ENEMY_LEADER_TARGET_ID });
    assert.equal(s.players.p2.hp, 10, '連携2: 相手リーダーに 1+1=2 ダメージ');
    s = setup(); s.players.p1.board = [unit(), unit()]; s.players.p2.hp = 2;
    s = play(s, 's_meteor_fist', { targetId: ENEMY_LEADER_TARGET_ID });
    assert.equal(s.players.p2.hp, 0); assert.equal(s.winnerId, 'p1');
    s = setup(); s.players.p1.board = [unit(), unit()]; s.players.p2.hp = 3;
    s = play(s, 's_meteor_fist', { targetId: ENEMY_LEADER_TARGET_ID });
    assert.equal(s.players.p2.hp, 1, '連携2でもリーダーへは 2 ダメージまで（フォロワー用の 3 は入らない）');
    // 無効な対象（undefined・味方・隠密・オーラ）は拒否される
    for (const bad of ['missing', 'ally', 'stealth', 'aura']) {
        s = setup();
        const ally = unit(); s.players.p1.board = [ally];
        const enemy = unit('c_mono');
        if (bad === 'stealth') enemy.passiveAbilities = ['STEALTH'];
        if (bad === 'aura') enemy.passiveAbilities = ['AURA'];
        s.players.p2.board = [enemy];
        const targetId = bad === 'missing' ? undefined : bad === 'ally' ? ally.instanceId : enemy.instanceId;
        const m = hand('s_meteor_fist'); s.players.p1.hand = [m];
        const after = gameReducer(s, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: m.instanceId, targetId } });
        assert.equal(after.players.p1.hand.length, 1, `不正対象拒否: ${bad}`);
        assert.equal(after.players.p1.pp, 10, `不正対象でPP消費しない: ${bad}`);
    }
    // 通信（PeerJS pack/unpack）で相手リーダー選択とフォロワー選択が一致
    for (const pickLeader of [true, false]) {
        const host = setup(); host.players.p1.board = [unit(), unit()];
        const e = unit('c_masasan'); e.currentHealth = 5; e.maxHealth = 5; host.players.p2.board = [e];
        const m = hand('s_meteor_fist'); host.players.p1.hand = [m];
        const tid = pickLeader ? ENEMY_LEADER_TARGET_ID : e.instanceId;
        const action = { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: m.instanceId, targetId: tid } };
        const local = drain(gameReducer(host, action));
        const remote = drain(gameReducer(unpack(pack(host)), unpack(pack(action))));
        assert.equal(remote.players.p2.hp, local.players.p2.hp);
        assert.deepEqual(remote.players.p2.board.map(c => c?.currentHealth), local.players.p2.board.map(c => c?.currentHealth));
    }

    // ===== ぽてち: 進化時に相手のフォロワー 1 体を選んで 3 ダメージ =====
    for (const sep of [false, true]) {
        s = setup(); s.players.p1.board = [unit('c_potechi')];
        const mark = unit('c_masasan'); mark.currentHealth = 5; mark.maxHealth = 5;
        const other = unit('c_masasan'); other.currentHealth = 5; other.maxHealth = 5;
        s.players.p2.board = [mark, other];
        s = evolve(s, sep, { targetId: mark.instanceId });
        assert.deepEqual(s.players.p2.board.map(c => c.currentHealth), [2, 5], `ぽてち: 選んだ 1 体だけに 3 ダメージ（超進化 ${sep}）`);
    }

    // ===== バランス変更: ウララ・大盛りごはん・amandava =====
    s = play(setup(), 'c_urara');
    assert.equal(s.players.p1.hp, 14, 'ウララのファンファーレで 2 回復');
    s = evolve(s, false);
    assert.equal(s.players.p1.hp, 16, 'ウララの進化時でさらに 2 回復');
    assert.equal(getCardDefinition('TOKEN_OOMORI_RICE').cost, 0, '大盛りごはんは 0 コスト');
    s = setup(); const rice = hand('TOKEN_OOMORI_RICE'); s.players.p1.hand = [rice]; s.players.p1.pp = 0;
    s = drain(gameReducer(s, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: rice.instanceId } }));
    assert.equal(s.players.p1.hp, 15, '大盛りごはんを 0 PP で使って 3 回復');
    s = setup();
    s.players.p2.board = [1,2,3,4].map(() => { const u = unit('c_masasan'); u.currentHealth = 5; u.maxHealth = 5; return u; });
    s = play(s, 'c_amandava');
    assert.deepEqual(s.players.p2.board.map(c => c.currentHealth).sort((a,b) => a - b), [1, 1, 1, 5], 'amandava はランダムな相手 3 体の体力を 1 にする');
    const setHpFx = (s.statFxEvents ?? []).filter(e => e.reason === 'SET_HP');
    assert.equal(setHpFx.length, 3, 'HP 5→1 の 3 体分 SET_HP イベント');
    assert.ok(setHpFx.every(e => e.atkDelta === 0 && e.hpDelta === -4 && e.targetPid === 'p2'), 'HP 差分が -4');
    // HP 1→1 と immuneToEffects では SET_HP イベントを出さない
    s = setup();
    const hp1 = unit('c_yuki'); hp1.currentHealth = 1; hp1.maxHealth = 2;
    const imm = unit('c_god_aja'); imm.immuneToEffects = true; imm.currentHealth = 7; imm.maxHealth = 7;
    s.players.p2.board = [hp1, imm];
    s = play(s, 'c_amandava');
    assert.equal((s.statFxEvents ?? []).filter(e => e.reason === 'SET_HP').length, 0, '変化なし・耐性持ちは SET_HP イベント無し');

    // ===== 道連れの鬼火（s_michizure_onibi）: 自分のフォロワー1体と相手のフォロワー1体を選び破壊 =====
    {
        const onibi = hand('s_michizure_onibi');
        const stEmptyAlly = setup(); stEmptyAlly.players.p1.hand = [onibi]; stEmptyAlly.players.p2.board = [unit()];
        assert.equal(canPlayCard(stEmptyAlly, 'p1', onibi), false, '味方 0 体はプレイ不可');
        const stEmptyEnemy = setup(); stEmptyEnemy.players.p1.hand = [onibi]; stEmptyEnemy.players.p1.board = [unit()];
        assert.equal(canPlayCard(stEmptyEnemy, 'p1', onibi), false, '相手 0 体はプレイ不可');
        for (const passive of ['STEALTH', 'AURA']) {
            const stHiddenEnemy = setup(); stHiddenEnemy.players.p1.hand = [onibi]; stHiddenEnemy.players.p1.board = [unit()];
            const h = unit(); h.passiveAbilities = [passive]; stHiddenEnemy.players.p2.board = [h];
            assert.equal(canPlayCard(stHiddenEnemy, 'p1', onibi), false, `相手が${passive}のみはプレイ不可`);
            const stHiddenAlly = setup(); stHiddenAlly.players.p1.hand = [onibi];
            const ha = unit(); ha.passiveAbilities = [passive]; stHiddenAlly.players.p1.board = [ha];
            stHiddenAlly.players.p2.board = [unit()];
            assert.equal(canPlayCard(stHiddenAlly, 'p1', onibi), true, `味方が${passive}でもプレイ可能`);
        }
        const stFull = setup(); stFull.players.p1.hand = [onibi];
        stFull.players.p1.board = [unit(), unit(), unit(), unit(), unit()];
        stFull.players.p2.board = [unit()];
        assert.equal(canPlayCard(stFull, 'p1', onibi), true, '味方盤面が5体でもスペルはプレイ可能');
        // 不正な targetIds は PP・手札・墓地・rngSeed を一切変えずに拒否
        const a1 = unit(); const a2 = unit(); const e1 = unit(); const e2 = unit();
        for (const badIds of [[], [a1.instanceId], [e1.instanceId, a1.instanceId], [a1.instanceId, a1.instanceId], [a1.instanceId, e1.instanceId, e2.instanceId], [1, 2], ['bad', e1.instanceId]]) {
            const base = setup();
            base.players.p1.board = [a1, a2]; base.players.p2.board = [e1, e2];
            const card = hand('s_michizure_onibi'); base.players.p1.hand = [card];
            const seedBefore = base.rngSeed;
            const after = gameReducer(base, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: card.instanceId, targetIds: badIds } });
            assert.equal(after.players.p1.hand.length, 1, `鬼火拒否: ${JSON.stringify(badIds)}`);
            assert.equal(after.players.p1.pp, 10, `鬼火PP維持: ${JSON.stringify(badIds)}`);
            assert.equal(after.players.p1.graveyard.length, 0, `鬼火墓地維持: ${JSON.stringify(badIds)}`);
            assert.equal(after.rngSeed, seedBefore, `鬼火乱数維持: ${JSON.stringify(badIds)}`);
        }
        // 正常破壊（両方）
        let st = setup(); st.players.p1.board = [unit()]; st.players.p2.board = [unit('c_masasan')];
        st = play(st, 's_michizure_onibi', { targetIds: [st.players.p1.board[0].instanceId, st.players.p2.board[0].instanceId] });
        assert.equal(st.players.p1.pp, 8);
        assert.equal(st.players.p1.board.filter(Boolean).length, 0, '味方を破壊');
        assert.equal(st.players.p2.board.filter(Boolean).length, 0, '相手を破壊');
        assert.equal(st.players.p1.graveyard.length, 3, 'スペル自身+破壊味方+墓地追加で+3');
        // 味方が破壊耐性なら生存し相手は破壊
        st = setup();
        const myGod = unit('c_god_aja'); myGod.immuneToEffects = true;
        st.players.p1.board = [myGod]; st.players.p2.board = [unit('c_masasan')];
        st = play(st, 's_michizure_onibi', { targetIds: [myGod.instanceId, st.players.p2.board[0].instanceId] });
        assert.equal(st.players.p1.board.filter(Boolean).length, 1, '耐性味方は生存');
        assert.equal(st.players.p2.board.filter(Boolean).length, 0, '相手は破壊');
        assert.equal(st.players.p1.graveyard.length, 2, '味方耐性生存時はスペル自身+墓地追加で+2');
        // 両者刹那: 味方破壊→相手破壊→自分の墓地+1→味方ラストワード→相手ラストワードの順で、味方のデバフは別相手へ
        st = setup();
        const mySet = unit('c_setsuna'); const foeSet = unit('c_setsuna'); const foeKeep = unit('c_masasan');
        st.players.p1.board = [mySet]; st.players.p2.board = [foeSet, foeKeep];
        const cardS = hand('s_michizure_onibi'); st.players.p1.hand = [cardS];
        let q = gameReducer(st, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: cardS.instanceId, targetIds: [mySet.instanceId, foeSet.instanceId] } });
        assert.equal(q.pendingEffects.length, 3);
        q = gameReducer(q, { type: 'RESOLVE_EFFECT', playerId: 'p1', payload: {} }); // 味方刹那破壊
        assert.equal(q.pendingEffects[0].effect.type, 'DESTROY', '2番目は相手破壊');
        q = gameReducer(q, { type: 'RESOLVE_EFFECT', playerId: 'p1', payload: {} }); // 相手刹那破壊
        assert.equal(q.pendingEffects[0].effect.type, 'ADD_GRAVEYARD', '3番目は自分の墓地+1');
        q = gameReducer(q, { type: 'RESOLVE_EFFECT', playerId: 'p1', payload: {} }); // 自分の墓地+1
        assert.equal(q.players.p1.graveyard.length, 3, 'ラストワード前はスペル自身+破壊味方+鬼火墓地追加で+3');
        assert.equal(q.pendingEffects[0].sourcePlayerId, 'p1', '先に味方ラストワード');
        assert.equal(q.pendingEffects[0].effect.type, 'BUFF_STATS');
        q = drain(q);
        assert.equal(q.players.p1.graveyard.length, 5, '両者刹那のラストワード(+2)後は自分の墓地+5');
        assert.equal(q.players.p2.board.find(c => c?.instanceId === foeKeep.instanceId).currentAttack, foeKeep.attack - 1, '味方刹那のデバフが生存相手に入る');
        assert.ok((q.statFxEvents ?? []).some(e => e.reason === 'BUFF_STATS' && e.targetPid === 'p2' && e.targetInstanceId === foeKeep.instanceId && e.atkDelta === -1 && e.hpDelta === 0), '鬼火後の刹那デバフ statFxEvent');
    }

    // ===== statFxEvents: 刹那（戦闘死・効果死・複数同時死・0攻撃力・耐性・空盤面）、COMBO_BUFF_SELF =====
    {
        // 効果死
        let st = setup(); const foe = unit('c_masasan'); st.players.p1.board = [unit('c_setsuna')]; st.players.p2.board = [foe];
        st = play(st, 's_delete_data');
        // delete_data wipes both, so use s_visitor on foe? Instead kill only my setsuna via direct pending effect
        st = setup(); const foe2 = unit('c_masasan'); const mySet = unit('c_setsuna');
        st.players.p1.board = [mySet]; st.players.p2.board = [foe2];
        st.pendingEffects = [{ sourcePlayerId: 'p2', sourceCard: hand('s_visitor'), effect: { type: 'DESTROY', targetType: 'SELECT_FOLLOWER' }, targetId: mySet.instanceId }];
        st = drain(st);
        assert.ok((st.statFxEvents ?? []).some(e => e.reason === 'BUFF_STATS' && e.targetPid === 'p2' && e.targetInstanceId === foe2.instanceId && e.atkDelta === -1 && e.hpDelta === 0), '刹那効果死の statFxEvent');
        // 戦闘死（必殺で交戦相手も倒れるので、別フォロワーを 1 体置いてデバフ先を残す）
        st = setup(); const mySetC = unit('c_setsuna'); const foeC = unit('c_masasan'); const foeC2 = unit('c_masasan');
        st.players.p1.board = [mySetC]; st.players.p2.board = [foeC, foeC2];
        st = drain(gameReducer(st, { type: 'ATTACK', playerId: 'p1', payload: { attackerIndex: 0, targetIndex: 0, targetIsLeader: false } }));
        assert.ok((st.statFxEvents ?? []).some(e => e.reason === 'BUFF_STATS' && e.targetPid === 'p2' && e.targetInstanceId === foeC2.instanceId && e.atkDelta === -1 && e.hpDelta === 0), '刹那戦闘死の statFxEvent');
        // 複数同時死亡
        st = setup(); const s1 = unit('c_setsuna'); const s2 = unit('c_setsuna'); const targetM = unit('c_masasan');
        st.players.p1.board = [s1, s2]; st.players.p2.board = [targetM];
        st.pendingEffects = [
            { sourcePlayerId: 'p2', sourceCard: hand('s_visitor'), effect: { type: 'DESTROY', targetType: 'SELECT_FOLLOWER' }, targetId: s1.instanceId },
            { sourcePlayerId: 'p2', sourceCard: hand('s_visitor'), effect: { type: 'DESTROY', targetType: 'SELECT_FOLLOWER' }, targetId: s2.instanceId },
        ];
        st = drain(st);
        const dblFx = (st.statFxEvents ?? []).filter(e => e.reason === 'BUFF_STATS' && e.targetInstanceId === targetM.instanceId && e.atkDelta === -1);
        assert.equal(dblFx.length, 2, '刹那2体同時死亡で2回分記録');
        assert.equal(st.players.p2.board.find(c => c?.instanceId === targetM.instanceId).currentAttack, targetM.attack - 2);
        // 0 攻撃力・耐性・空盤面は記録しない
        for (const [label, foes] of [['0攻撃力', [{ ...unit('c_yuki'), currentAttack: 0, attack: 0 }]], ['耐性', [{ ...unit('c_god_aja'), immuneToEffects: true }]], ['空盤面', []]]) {
            let z = setup(); const zs = unit('c_setsuna'); z.players.p1.board = [zs]; z.players.p2.board = foes;
            z.pendingEffects = [{ sourcePlayerId: 'p2', sourceCard: hand('s_visitor'), effect: { type: 'DESTROY', targetType: 'SELECT_FOLLOWER' }, targetId: zs.instanceId }];
            z = drain(z);
            assert.equal((z.statFxEvents ?? []).filter(e => e.reason === 'BUFF_STATS').length, 0, `刹那デバフ記録なし: ${label}`);
        }
        // COMBO_BUFF_SELF（つぶまる真の姿）
        let cbt = setup(); cbt.players.p1.comboCount = 2;
        cbt = play(cbt, 'c_tsubumaru_truth');
        const cbFx = (cbt.statFxEvents ?? []).filter(e => e.reason === 'COMBO');
        assert.equal(cbFx.length, 1);
        assert.equal(cbFx[0].atkDelta, 3, 'PLAY_CARD で comboCount が 2→3 になって +3/+0 記録');
        assert.equal(cbFx[0].hpDelta, 0);

        // つぶまるの動物 5 枚（Ver 2.29）
        const ham = c => c?.defId === 'TOKEN_HAMUCHAN' || c?.id === 'TOKEN_HAMUCHAN' || c?.name === 'ハムチャン';
        for (const [id, cost] of [['c_norinorisu', 2], ['c_gekiokojo', 2], ['c_samishika', 2], ['c_doyagi', 3]]) {
            assert.equal(getCardDefinition(id).cost, cost); assert.ok(isCardAllowedInClass(id, 'TSUBUMARU') && !isCardAllowedInClass(id, 'AJA'));
        }
        for (const [combo, want] of [[1, [2, 2, 2]], [2, [3, 3, 3]]]) { // 使う前のコンボ 1 → これで 2（発動しない）、2 → 3（発動）
            let n = setup(); n.players.p1.comboCount = combo; const mate = unit('c_dog'), foe = unit('c_dog'); n.players.p1.board = [mate]; n.players.p2.board = [foe];
            n = play(n, 'c_norinorisu');
            assert.deepEqual(stats(n.players.p1.board.find(c => c?.instanceId === mate.instanceId)), want, `ノリノリス: コンボ${combo + 1}`);
            assert.deepEqual(stats(n.players.p1.board.find(c => c?.name === 'ノリノリス')), [2, 1, 1], 'ノリノリス自身は強化しない');
            assert.deepEqual(stats(n.players.p2.board[0]), [2, 2, 2], '相手は強化しない');
        }
        for (const [combo, v] of [[0, 2], [3, 5]]) {
            let g = setup(); g.players.p1.comboCount = combo; g = play(g, 'c_gekiokojo');
            const gk = g.players.p1.board.find(Boolean); assert.deepEqual(stats(gk), [v, v, v], `激オコジョ: コンボ${combo + 1}`); assert.ok(gk.passiveAbilities.includes('RUSH') && gk.canAttack);
            const fx = g.statFxEvents.filter(e => e.reason === 'COMBO'); assert.deepEqual([fx[0].atkDelta, fx[0].hpDelta], [combo + 1, combo + 1]);
        }
        for (const useSep of [false, true]) for (const n of [0, 2, 4]) { // ノリノリス: 進化時、自分の場の数（自身を含む）だけ 1 ダメージ
            const big = () => ({ ...unit('c_dog'), health: 20, currentHealth: 20, maxHealth: 20 }), g = setup();
            g.players.p1.board = [unit('c_norinorisu'), ...Array.from({ length: n }, () => unit('c_dog'))]; g.players.p2.board = [big(), big()];
            const r = evolve(g, useSep); assert.equal(r.players.p2.board.reduce((a, c) => a - c.currentHealth, 40), n + 1, `ノリノリス: 自分の場 ${n + 1} 体`); assert.equal(r.pendingEffects.length, 0);
        }
        const nk = setup(); nk.players.p1.board = [unit('c_norinorisu'), unit('c_dog'), unit('c_dog')]; nk.players.p2.board = [1, 1, 1].map(h => ({ ...unit('c_dog'), currentHealth: h })); assert.equal(evolve(nk, false).players.p2.board.filter(Boolean).length, 0, 'ノリノリス: 倒れた相手には撃たない');
        const ne = setup(); ne.players.p1.board = [unit('c_norinorisu')]; ne.players.p2.board = []; assert.ok(evolve(ne, false).players.p1.board[0].hasEvolved, 'ノリノリス: 相手の場が空でも進化できる');
        for (const [useSep, atk, dmg] of [[false, 1, 3], [false, 4, 6], [true, 4, 7]]) { // 激オコジョ: 進化した後の攻撃力ぶん
            const g = setup(), hit = { ...unit('c_dog'), health: 9, currentHealth: 9, maxHealth: 9 }, other = { ...unit('c_dog'), health: 9, currentHealth: 9, maxHealth: 9 };
            g.players.p1.board = [{ ...unit('c_gekiokojo'), currentAttack: atk }]; g.players.p2.board = [other, hit];
            const r = evolve(g, useSep, { targetId: hit.instanceId, targetIds: [hit.instanceId] });
            assert.deepEqual(r.players.p2.board.map(c => c.currentHealth), [9, 9 - dmg], `激オコジョ: 進化時 ${dmg} ダメージ`); assert.equal(getCardDefinition('c_gekiokojo').triggers[1].effects[0].value, undefined);
            const empty = setup(); empty.players.p1.board = [unit('c_gekiokojo')]; empty.players.p2.board = []; assert.ok(evolve(empty, useSep).players.p1.board[0].hasEvolved, '激オコジョ: 相手の場が空でも進化できる');
        }
        for (const [combo, storm] of [[4, false], [5, true]]) { // ノリノリス: コンボ 6 で選んだ 1 体だけ疾走（出たばかりでもリーダーを攻撃できる）
            const g = setup(); g.players.p1.comboCount = combo; const a = { ...unit('c_dog'), turnPlayed: g.turnCount, canAttack: false }, b = { ...unit('c_dog'), turnPlayed: g.turnCount, canAttack: false }; g.players.p1.board = [a, b];
            const t = { targetId: b.instanceId, targetIds: [b.instanceId] }, r = play(g, 'c_norinorisu', storm ? t : {}), of = u => r.players.p1.board.find(c => c?.instanceId === u.instanceId);
            assert.equal(!!of(b).passiveAbilities?.includes('STORM'), storm, `ノリノリス: コンボ${combo + 1}`); assert.equal(!!of(b).canAttack, storm); assert.ok(!of(a).passiveAbilities?.includes('STORM')); assert.deepEqual(stats(of(b)), [3, 3, 3], 'コンボ 3 の強化も残る');
            assert.equal(selectEffectsOf(withActivePlayTargets(g, 'p1', getCardDefinition('c_norinorisu')), 'PLAY').length, storm ? 1 : 0);
            if (!storm) continue;
            const f = gameReducer(r, { type: 'ATTACK', playerId: 'p1', payload: { attackerIndex: r.players.p1.board.findIndex(c => c?.instanceId === b.instanceId), targetIndex: -1, targetIsLeader: true } }); assert.equal(f.players.p2.hp, r.players.p2.hp - 3, '疾走でリーダーを攻撃できる');
        }
        const n6 = setup(); n6.players.p1.comboCount = 5; n6.players.p1.board = []; assert.equal(play(n6, 'c_norinorisu').players.p1.board.filter(Boolean).length, 1, 'ノリノリス: 味方がいなくてもコンボ 6 で出せる');
        assert.equal(getCardDefinition('c_shintsubu').cost, 3); assert.ok(isCardAllowedInClass('c_shintsubu', 'TSUBUMARU') && !isCardAllowedInClass('c_shintsubu', 'GENEI'));
        for (const [combo, all] of [[0, false], [2, false], [3, true], [6, true]]) { // つぶまる茶: コンボ 4 から全体
            const big = () => ({ ...unit('c_dog'), health: 9, currentHealth: 9, maxHealth: 9 }), g = setup(); g.players.p1.comboCount = combo; const a = big(), b = big(); g.players.p2.board = [a, b];
            assert.equal(selectEffectsOf(withActivePlayTargets(g, 'p1', getCardDefinition('c_shintsubu')), 'PLAY').length, all ? 0 : 1);
            const r = play(g, 'c_shintsubu', all ? {} : { targetId: b.instanceId, targetIds: [b.instanceId] }); assert.deepEqual(r.players.p2.board.map(c => c.currentHealth), all ? [5, 5] : [9, 5], `つぶまる茶: コンボ${combo + 1}`); assert.deepEqual(stats(r.players.p1.board.find(Boolean)), [2, 2, 2]);
        }
        const sn = setup(); sn.players.p2.board = []; assert.equal(play(sn, 'c_shintsubu').players.p1.board.filter(Boolean).length, 1, 'つぶまる茶: 相手の場が空でも出せる');
        for (const useSep of [false, true]) { const g = setup(); g.players.p1.board = [{ ...unit('c_shintsubu'), turnPlayed: g.turnCount, canAttack: false }]; const r = evolve(g, useSep); assert.equal(!!r.players.p1.board[0].passiveAbilities?.includes('STORM'), useSep, 'つぶまる茶: 超進化だけ疾走');
            const f = gameReducer(r, { type: 'ATTACK', playerId: 'p1', payload: { attackerIndex: 0, targetIndex: -1, targetIsLeader: true } }); assert.equal(r.players.p2.hp - f.players.p2.hp, useSep ? 5 : 0, 'つぶまる茶: 出たターンのリーダー攻撃'); }
        { // 早退します: 選んだ味方だけ手札に戻し、相手 1 体だけに 3 ダメージ
            const big = () => ({ ...unit('c_dog'), health: 9, currentHealth: 9, maxHealth: 9 }), g = setup(), a = unit('c_mono'), b = unit('c_panda'); g.players.p1.board = [a, b]; g.players.p2.board = [big(), big()];
            const r = play(g, 's_leaving_early', { targetId: b.instanceId, targetIds: [b.instanceId] });
            assert.deepEqual(r.players.p2.board.map(c => c.currentHealth).sort(), [6, 9], '早退します: 3 ダメージ'); assert.ok(r.players.p1.hand.some(c => c.defId === 'c_panda')); assert.deepEqual(r.players.p1.board.filter(Boolean).map(c => c.defId), ['c_mono']);
            assert.ok(getCardDefinition('s_leaving_early').description.includes('3ダメージ'));
        }
        { // つぶまる紺
            const id = 'c_tsubumaru_ao', names = b => b.filter(Boolean).map(c => c.defId), big = () => ({ ...unit('c_dog'), health: 9, currentHealth: 9, maxHealth: 9 });
            assert.deepEqual([getCardDefinition(id).cost, getCardDefinition(id).attack, getCardDefinition(id).health], [8, 3, 3]); assert.ok(isCardAllowedInClass(id, 'TSUBUMARU') && !isCardAllowedInClass(id, 'SENKA'));
            let t = setup(); const x = big(), y = big(); t.players.p2.board = [x, y]; t.players.p1.board = []; t = play(t, id, { targetId: y.instanceId, targetIds: [y.instanceId] });
            assert.deepEqual(names(t.players.p2.board), ['c_dog', 'TOKEN_HAMUCHAN'], 'つぶまる紺: 選んだ 1 体だけハムチャンに'); assert.deepEqual(stats(t.players.p2.board[1]), [1, 1, 1]); assert.equal(t.players.p2.graveyard.length, setup().players.p2.graveyard.length, '変化は破壊ではない');
            assert.deepEqual(names(t.players.p1.board), [id, 'c_shintsubu', 'c_tsubumaru', 'TOKEN_HAMUCHAN']); assert.ok(t.players.p1.board[0].passiveAbilities.includes('WARD') && !t.players.p1.board[0].passiveAbilities.includes('RUSH'));
            for (const c of t.players.p1.board.slice(1)) assert.ok(c.passiveAbilities.includes('RUSH') && c.canAttack, c.name + ' は突進');
            assert.ok(t.players.p1.board[2].passiveAbilities.includes('WARD')); assert.equal(t.players.p2.board[0].currentHealth, 9, '場に出しただけではファンファーレは働かない');
            const at = i => gameReducer(t, { type: 'ATTACK', playerId: 'p1', payload: { attackerIndex: 1, targetIndex: i, targetIsLeader: i < 0 } }); assert.equal(at(-1).players.p2.hp, t.players.p2.hp, '突進ではリーダーを攻撃できない'); assert.equal(at(0).players.p2.board[0].currentHealth, 7);
            for (const [n, want] of [[2, 5], [3, 5], [4, 5]]) { let f = setup(); f.players.p2.board = []; f.players.p1.board = Array.from({ length: n }, () => unit('c_dog')); f = play(f, id); assert.equal(names(f.players.p1.board).length, want, '場は 5 体まで'); assert.equal(names(f.players.p1.board)[n], id); }
            for (const [held, want] of [[0, 7], [1, 7], [5, 7], [7, 7], [9, 9]]) { // 手札は最大枚数-3（つぶまるは 10 枚なので 7 枚）まで引く
                const f = setup(); f.players.p1.class = 'TSUBUMARU'; f.players.p2.board = []; f.players.p1.board = []; const ao = hand(id); f.players.p1.hand = [ao, ...Array.from({ length: held }, () => hand('c_dog'))]; f.players.p1.deck = Array.from({ length: 20 }, () => hand('c_mono'));
                const r = drain(gameReducer(f, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: ao.instanceId } })); assert.equal(r.players.p1.hand.length, want, `つぶまる紺: 手札 ${held} 枚から`); assert.equal(r.players.p1.deck.length, 20 - (want - held)); }
            for (const useSep of [false, true]) { let g = setup(); const s2 = names([]); g.players.p1.hand = []; g.players.p1.board = [unit(id), unit('c_dog')]; g.players.p2.board = [big(), big(), big()]; const d0 = stats(g.players.p1.board[1]); g = evolve(g, useSep);
                assert.equal(names(g.players.p2.board).filter(c => c === 'TOKEN_HAMUCHAN').length, useSep ? 2 : 0, 'つぶまる紺: 超進化だけ 2 体を変化'); assert.deepEqual(stats(g.players.p1.board[1]), d0.map(v => v + (useSep ? 1 : 0))); assert.deepEqual(stats(g.players.p1.board[0]), useSep ? [6, 6, 6] : [5, 5, 5], '自身は +1/+1 されない'); assert.deepEqual(g.players.p1.hand.map(c => c.defId), useSep ? ['s_resignation_proxy'] : s2); }
        }
        for (const [hams, dogs, want] of [[3, 2, 5], [4, 1, 5], [2, 0, 2], [1, 3, 3]]) for (let seed = 1; seed <= 20; seed++) { // つぶまる紺: 超進化は、もうハムチャンの相手を選ばない
            const g = setup(); g.rngSeed = seed * 7919; g.players.p1.board = [unit('c_tsubumaru_ao')]; const hs = Array.from({ length: hams }, () => ({ ...unit('TOKEN_HAMUCHAN'), currentAttack: 4 }));
            g.players.p2.board = [...hs, ...Array.from({ length: dogs }, () => unit('c_dog'))]; const r = evolve(g, true), b = r.players.p2.board.filter(Boolean);
            assert.equal(b.filter(ham).length, want, `つぶまる紺: ハムチャン ${hams} 体・ほか ${dogs} 体`); assert.ok(hs.every(h => b.some(c => c.instanceId === h.instanceId && c.currentAttack === 4)), '元からいるハムチャンはそのまま');
        }
        for (const [useSep, mine, want] of [[true, true, 1], [false, true, 2], [true, false, 2]]) { // 犬: 手札で働く（自分の超進化だけ）
            let d = setup(); d.players[mine ? 'p1' : 'p2'].hand = [hand('c_dog')]; d.players[mine ? 'p2' : 'p1'].hand = []; d.players.p1.board = [unit('c_mono')];
            d = evolve(d, useSep); assert.ok(d.players.p1.board[0].hasEvolved); assert.equal(d.players[mine ? 'p1' : 'p2'].hand[0].cost, want, `犬: 超進化 ${useSep} 自分 ${mine}`);
        }
        let dz = setup(); dz.players.p1.hand = [{ ...hand('c_dog'), cost: 0, baseCost: 0 }]; dz.players.p1.board = [unit('c_mono')]; dz = evolve(dz, true); assert.equal(dz.players.p1.hand[0].cost, 0, '犬: 0 より下がらない');
        const sm = play(setup(), 'c_samishika'); assert.deepEqual(stats(sm.players.p1.board.find(Boolean)), [2, 1, 1], 'サミシカ: 2/1'); assert.equal(sm.players.p1.hand.filter(ham).length, 2); assert.ok(sm.players.p1.hand.every(c => c.cost === 1), 'サミシカ: ハムチャンのコストは元のまま');
        for (const [combo, hp] of [[1, 6], [2, 1]]) {
            let y = setup(); y.players.p1.comboCount = combo; const foe = { ...unit('c_dog'), health: 6, currentHealth: 6, maxHealth: 6 }; y.players.p2.board = [foe];
            y = play(y, 'c_doyagi', { targetId: foe.instanceId, targetIds: [foe.instanceId] });
            assert.equal(y.players.p1.board.filter(ham).length, 2, 'ドヤギ: ハムチャンが 2 体出る'); assert.equal(y.players.p2.board[0].currentHealth, hp, `ドヤギ: コンボ${combo + 1}`);
        }
        for (const [combo, count] of [[0, 0], [1, 0], [2, 1]]) { // 画面: コンボが足りない時は相手を選ばせない（選ぶまで出せない不具合があった）
            const y = setup(); y.players.p1.comboCount = combo; y.players.p2.board = [unit('c_dog')]; const c = getCardDefinition('c_doyagi');
            assert.equal(selectEffectsOf(withActivePlayTargets(y, 'p1', c), 'PLAY').length, count, `ドヤギ: コンボ${combo + 1} で選ぶ効果の数`);
            assert.equal(selectEffectsOf(c, 'PLAY').length, 1, '元のカードは変えない'); assert.equal(isValidPlayTargets(y, 'p1', c, []), count === 0);
        }
        let yn = setup(); yn.players.p1.comboCount = 2; yn = play(yn, 'c_doyagi'); assert.equal(yn.players.p1.board.filter(Boolean).length, 3, 'ドヤギ: 相手の場が空でも出せる');
        const big = hp => ({ ...unit('c_dog'), health: hp, currentHealth: hp, maxHealth: hp }), lost = s => s.players.p2.board.reduce((a, c) => a - (c?.currentHealth ?? 0), 40);
        for (const n of [0, 1, 3, 4]) {
            let m = setup(); m.players.p1.board = Array.from({ length: n }, () => ({ ...unit('c_dog'), currentAttack: 9 })); m.players.p2.board = [big(20), big(20)];
            m = play(m, 'c_moukaeru'); const me = m.players.p1.board.filter(Boolean);
            assert.equal(me.length, 1); assert.deepEqual(stats(me[0]), [1 + n, 2 + n, 2 + n], `モウカエル: ${n} 体戻す`); assert.equal(m.players.p1.hand.length, n); assert.equal(lost(m), 2 * n, '2 ダメージを X 回'); assert.equal(m.pendingEffects.length, 0);
            assert.ok(m.players.p1.hand.every(c => c.attack === 2 && c.currentAttack === undefined), '戻したカードの強化は消える');
        }
        let mk = setup(); mk.players.p1.board = [unit('c_dog'), unit('c_dog'), unit('c_dog')]; mk.players.p2.board = [big(2), big(2)]; mk = play(mk, 'c_moukaeru'); assert.equal(mk.players.p2.board.filter(Boolean).length, 0, '倒れた相手には撃たず、次の相手に当たる');
        let me0 = setup(); me0.players.p1.board = [unit('c_dog')]; me0 = play(me0, 'c_moukaeru'); assert.deepEqual(stats(me0.players.p1.board.find(Boolean)), [2, 3, 3], '相手の場が空でも戻して強化する');
        let mi = setup(); mi.players.p1.board = [{ ...unit('c_dog'), immuneToEffects: true }]; mi = play(mi, 'c_moukaeru'); assert.equal(mi.players.p1.board.filter(Boolean).length, 2, '効果を受けないフォロワーは残る');
        let mev = setup(); const mf = big(5); mev.players.p1.board = [unit('c_moukaeru')]; mev.players.p2.board = [mf]; mev = evolve(mev, false, { targetId: mf.instanceId, targetIds: [mf.instanceId] }); assert.equal(mev.players.p2.board[0].currentHealth, 2, 'モウカエル: 進化時 3 ダメージ');

        // comboCount + 1 タイミングで requireTarget のコンボ条件を判定する
        const comboReqCard = {
            id: 'test_combo_req', instanceId: 't_cr', name: 'コンボ検証', cost: 1, type: 'SPELL', description: '',
            triggers: [{ trigger: 'FANFARE', effects: [{ type: 'DESTROY', targetType: 'SELECT_FOLLOWER', requireTarget: true, conditions: { combo: 3 } }] }],
        };
        const stC1 = setup(); stC1.players.p1.comboCount = 1; stC1.players.p1.hand = [comboReqCard];
        assert.equal(canPlayCard(stC1, 'p1', comboReqCard), true, 'プレイ後コンボ2: 条件未達なので対象不要で可');
        assert.equal(isValidPlayTargets(stC1, 'p1', comboReqCard, []), true, 'プレイ後コンボ2: 空対象も可');
        const stC2Empty = setup(); stC2Empty.players.p1.comboCount = 2; stC2Empty.players.p1.hand = [comboReqCard];
        assert.equal(canPlayCard(stC2Empty, 'p1', comboReqCard), false, 'プレイ後コンボ3: 対象不在のため不可');
        assert.equal(isValidPlayTargets(stC2Empty, 'p1', comboReqCard, []), false, 'プレイ後コンボ3: 空対象は拒否');
        const stC2WithFoe = setup(); stC2WithFoe.players.p1.comboCount = 2; stC2WithFoe.players.p1.hand = [comboReqCard];
        const cFoe = unit('c_yuki'); stC2WithFoe.players.p2.board = [cFoe];
        assert.equal(canPlayCard(stC2WithFoe, 'p1', comboReqCard), true, 'プレイ後コンボ3: 対象ありなら可');
        assert.equal(isValidPlayTargets(stC2WithFoe, 'p1', comboReqCard, [cFoe.instanceId]), true, 'プレイ後コンボ3: 有効対象で可');
    }

    // ハムキング（c_hamu_king）: つぶまる 5コスト 2/3・突進、リーダー効果先行・重複なし・10体以降+1/+0・進化時ランダム1体破壊
    {
        const hkDef = getCardDefinition('c_hamu_king');
        assert.equal(hkDef.name, 'ハムキング');
        assert.equal(hkDef.cost, 5);
        assert.equal(hkDef.type, 'FOLLOWER');
        assert.equal(hkDef.attack, 2);
        assert.equal(hkDef.health, 3);
        assert.deepEqual(hkDef.passiveAbilities, ['RUSH']);
        assert.equal(hkDef.imageUrl, '/cards/hamuking.webp');
        assert.equal(hkDef.evolvedImageUrl, '/cards/hamuking_2.webp');
        assert.deepEqual(hkDef.relatedCards, ['TOKEN_HAMUCHAN']);
        assert.equal(getDeckLimit('c_hamu_king', 'TSUBUMARU'), 3);
        assert.ok(hkDef.description.startsWith('[突進]\nファンファーレ：自分のリーダーは、'), '突進→リーダー効果の記載順');
        assert.ok(
            hkDef.description.indexOf('自分のリーダーは、') < hkDef.description.indexOf('「ハムチャン」2体を場に出す。'),
            'リーダー効果の記載が召喚より先'
        );
        assert.ok(hkDef.description.includes('進化時：相手のランダムなフォロワー1体を破壊する。'));

        // 1) Turn 1 からの累計カウント: 手札プレイは +1、TRANSFORM は加算しない、盤面満杯(5/5)で出ない時は加算しない
        {
            let ct = setup();
            ct.turnCount = 1;
            assert.equal(ct.players.p1.hamuchanSummonedCount, 0);
            ct = play(ct, 'TOKEN_HAMUCHAN');
            assert.equal(ct.players.p1.hamuchanSummonedCount, 1, '手札プレイで +1');

            // TRANSFORM で相手フォロワーをハムチャンに変化させても双方とも増えない
            ct.players.p2.board = [unit('c_yuki'), unit('c_shieko')];
            ct.players.p2.hamuchanSummonedCount = 0;
            ct.pendingEffects = [{
                sourcePlayerId: 'p1', sourceCard: hand('c_tsubumaru_human'),
                effect: { type: 'TRANSFORM', value: 2, targetCardId: 'TOKEN_HAMUCHAN', targetType: 'OPPONENT' },
            }];
            ct = drain(ct);
            assert.equal(ct.players.p1.hamuchanSummonedCount, 1, 'TRANSFORM では自分側は増えない');
            assert.equal(ct.players.p2.hamuchanSummonedCount, 0, 'TRANSFORM では相手側も増えない');

            // 盤面が5体で満杯なら召喚が起きず増えない
            ct.players.p1.board = [unit('c_mono'), unit('c_mono'), unit('c_mono'), unit('c_mono'), unit('c_mono')];
            ct.pendingEffects = [{
                sourcePlayerId: 'p1', sourceCard: hand('c_hamu_king'),
                effect: { type: 'SUMMON_CARD', targetCardId: 'TOKEN_HAMUCHAN' },
            }];
            ct = drain(ct);
            assert.equal(ct.players.p1.hamuchanSummonedCount, 1, '盤面満杯の失敗召喚は増えない');
        }

        // 2) 累計 0 からプレイ: 効果付与→2体召喚（両方 1/1、累計 2）
        {
            let s0 = setup();
            s0 = play(s0, 'c_hamu_king');
            assert.equal(s0.players.p1.pp, 5);
            assert.equal(s0.players.p1.leaderEffects?.filter(e => e.id === 'hamuchan_atk_10').length, 1);
            assert.equal(s0.players.p1.hamuchanSummonedCount, 2);
            const hams = s0.players.p1.board.filter(c => c?.defId === 'TOKEN_HAMUCHAN');
            assert.equal(hams.length, 2);
            assert.deepEqual(hams.map(stats), [[1, 1, 1], [1, 1, 1]]);
        }

        // 3) 累計 8 からプレイ: 1体目は9体目(1/1)、2体目は10体目(2/1 + SUMMON_BUFF)
        {
            let s8 = setup();
            s8.players.p1.hamuchanSummonedCount = 8;
            s8 = play(s8, 'c_hamu_king');
            assert.equal(s8.players.p1.hamuchanSummonedCount, 10);
            const hams = s8.players.p1.board.filter(c => c?.defId === 'TOKEN_HAMUCHAN');
            assert.equal(hams.length, 2);
            assert.deepEqual(stats(hams[0]), [1, 1, 1], '9体目は +0');
            assert.deepEqual(stats(hams[1]), [2, 1, 1], '10体目は +1/+0');
            assert.equal(hams[1].baseAttack, 1, 'バフ表示のため baseAttack は 1');
            assert.ok(
                (s8.statFxEvents ?? []).some(e => e.reason === 'SUMMON_BUFF' && e.targetInstanceId === hams[1].instanceId && e.atkDelta === 1 && e.hpDelta === 0),
                '10体目に SUMMON_BUFF +1/+0 を記録'
            );
        }

        // 4) 累計 9 からプレイ: 1体目(10体目)と2体目(11体目)がどちらも 2/1。既存場のハムチャンは遡及バフされない
        {
            let s9 = setup();
            const existingHam = unit('TOKEN_HAMUCHAN');
            s9.players.p1.board = [existingHam];
            s9.players.p1.hamuchanSummonedCount = 9;
            s9 = play(s9, 'c_hamu_king');
            assert.equal(s9.players.p1.hamuchanSummonedCount, 11);
            assert.deepEqual(stats(s9.players.p1.board[0]), [1, 1, 1], '既存のハムチャンは遡及強化しない');
            const summoned = s9.players.p1.board.slice(2).filter(c => c?.defId === 'TOKEN_HAMUCHAN');
            assert.deepEqual(summoned.map(stats), [[2, 1, 1], [2, 1, 1]]);
        }

        // 5) 2体目のハムキングを出しても重複しない（+1/+0 のまま）＋ hamuchan_storm と併用可能
        {
            let sd = setup();
            sd.players.p1.hamuchanSummonedCount = 10;
            sd.players.p1.leaderEffects = [{ id: 'hamuchan_storm', description: '' }];
            sd = play(sd, 'c_hamu_king');
            sd = play(sd, 'c_hamu_king');
            assert.equal(sd.players.p1.leaderEffects.filter(e => e.id === 'hamuchan_atk_10').length, 1, 'leaderEffect 重複なし');
            sd.players.p1.board = [];
            sd = play(sd, 'TOKEN_HAMUCHAN');
            const h = sd.players.p1.board[0];
            assert.deepEqual(stats(h), [2, 1, 1], '2体出しても +1/+0 のまま');
            assert.ok(h.passiveAbilities.includes('STORM'), 'hamuchan_storm と併用して疾走を得る');
            assert.equal(h.canAttack, true, '疾走で即攻撃可');
        }

        // 6) 進化時: 相手のランダムなフォロワー1体を破壊（耐性 immuneToEffects は破壊されない）
        {
            let se = setup();
            se = play(se, 'c_hamu_king');
            se.players.p2.board = [unit('c_yuki')];
            se = evolve(se, false);
            assert.equal(se.players.p2.board.filter(Boolean).length, 0, '通常フォロワーを破壊');

            let si = setup();
            si = play(si, 'c_hamu_king');
            const imm = { ...unit('c_god_aja'), immuneToEffects: true };
            si.players.p2.board = [imm];
            si = evolve(si, false);
            assert.equal(si.players.p2.board.filter(Boolean).length, 1, '耐性フォロワーは破壊されない');
            assert.equal(si.players.p2.board.find(Boolean).instanceId, imm.instanceId);
        }

        // 継承される力: 攻撃力（今の値）が最も高い相手を破壊して、コスト-9 で手札に加える
        {
            const cast = (board, seed = 1) => {
                const st = setup(); st.rngSeed = seed; st.players.p1.pp = st.players.p1.maxPp = 10; st.players.p2.board = board;
                return play(st, 's_keishou');
            };
            const ids = st => st.players.p2.board.filter(Boolean).map(c => c.defId);
            for (let seed = 1; seed <= 8; seed++) {
                const st = cast([{ ...unit('c_yuki'), currentAttack: 2 }, { ...unit('c_dog'), currentAttack: 6, passiveAbilities: ['STEALTH', 'AURA'] }, unit('c_tsubumaru')], seed);
                assert.deepEqual(ids(st), ['c_yuki', 'c_tsubumaru'], '強化で最も高くなった相手が対象。隠密・オーラでも外れない');
                const got = st.players.p1.hand.find(c => c.defId === 'c_dog');
                assert.deepEqual([got.cost, got.baseCost, got.currentAttack], [0, 0, undefined], '元のカードを、コスト-9 で手札に加える');
            }
            const ties = new Set();
            for (let seed = 1; seed <= 24; seed++) ties.add(ids(cast([{ ...unit('c_yuki'), currentAttack: 4 }, { ...unit('c_dog'), currentAttack: 4 }, unit('c_tsubumaru')], seed)).join());
            assert.deepEqual([...ties].sort(), ['c_dog,c_tsubumaru', 'c_yuki,c_tsubumaru'], '並んだら、その中からランダム。低い相手は選ばれない');
            const god = { ...unit('c_god_aja'), immuneToEffects: true, currentAttack: 10 };
            const blocked = cast([god, { ...unit('c_yuki'), currentAttack: 9 }]);
            assert.deepEqual(ids(blocked), ['c_god_aja', 'c_yuki'], '超進化した〈ゴッド〉あじゃが最も高ければ対象になるが、破壊できない。ほかの相手にも移らない');
            assert.ok(!blocked.players.p1.hand.some(c => ['c_god_aja', 'c_yuki'].includes(c.defId)), '手札にも加わらない');
            assert.equal(blocked.players.p2.graveyard.length, 0);
            assert.deepEqual(ids(cast([{ ...god, currentAttack: 3 }, { ...unit('c_yuki'), currentAttack: 9 }])), ['c_god_aja'], '〈ゴッド〉あじゃより高い相手がいれば、そちらを破壊する');
            assert.deepEqual(ids(cast([{ ...unit('c_god_aja'), currentAttack: 10 }])), [], '超進化していない〈ゴッド〉あじゃは破壊できる');
            assert.deepEqual(ids(cast([])), [], '相手がいなくても止まらない');
        }

        // 7) 突進: プレイ直後に RUSH/攻撃可、同ターンリーダー攻撃不可、同ターンフォロワー攻撃可、攻撃後進化で攻撃権復活なし・RUSH重複なし、次ターンリーダー攻撃可
        {
            let sr = setup();
            sr = play(sr, 'c_hamu_king');
            const hk = sr.players.p1.board[0];
            assert.equal(hk.defId, 'c_hamu_king');
            assert.ok(hk.passiveAbilities.includes('RUSH'), 'プレイ直後に RUSH を持つ');
            assert.equal(hk.canAttack, true, 'プレイ直後に攻撃可');

            // 同ターンに相手リーダーへ攻撃してもブロックされる
            sr = gameReducer(sr, { type: 'ATTACK', playerId: 'p1', payload: { attackerIndex: 0, targetIndex: -1, targetIsLeader: true } });
            assert.equal(sr.players.p2.hp, 12, '同ターンはリーダー攻撃不可');
            assert.equal(sr.players.p1.board[0].canAttack, true);
            assert.equal(sr.players.p1.board[0].attacksMade, 0);

            // 同ターンに相手フォロワーへ攻撃可能
            const foe = { ...unit('c_yuki'), currentAttack: 1, currentHealth: 4, maxHealth: 4 };
            sr.players.p2.board = [foe];
            sr = drain(gameReducer(sr, { type: 'ATTACK', playerId: 'p1', payload: { attackerIndex: 0, targetIndex: 0, targetIsLeader: false } }));
            assert.equal(sr.players.p2.board[0].currentHealth, 2, '同ターンに相手フォロワーへ2ダメージ');
            assert.equal(sr.players.p1.board[0].attacksMade, 1);
            assert.equal(sr.players.p1.board[0].canAttack, false);

            // 攻撃後に進化しても攻撃権が復活せず、RUSH が重複せず、進化時破壊が発動する
            sr = evolve(sr, false);
            assert.equal(sr.players.p1.board[0].canAttack, false, '攻撃後の進化で攻撃権は復活しない');
            assert.equal(sr.players.p1.board[0].passiveAbilities.filter(p => p === 'RUSH').length, 1, '進化で RUSH が重複しない');
            assert.equal(sr.players.p2.board.filter(Boolean).length, 0, '進化時ランダム破壊が発動');

            // 次ターン相当では相手リーダーへ攻撃可能
            let sn = setup();
            sn = play(sn, 'c_hamu_king');
            sn.turnCount += 1;
            sn.players.p1.board[0].canAttack = true;
            sn = gameReducer(sn, { type: 'ATTACK', playerId: 'p1', payload: { attackerIndex: 0, targetIndex: -1, targetIsLeader: true } });
            assert.equal(sn.players.p2.hp, 10, '次ターンはリーダーへ2ダメージ');
        }

        // hamuchan_storm 付与時、場の未攻撃ハムチャンは疾走＋canAttack=true、攻撃済みハムチャンは疾走＋canAttack=false のまま
        {
            let sh = setup();
            sh.players.p1.board = [
                { ...unit('c_tsubumaru_human'), canAttack: false, attacksMade: 0, turnPlayed: sh.turnCount - 1 },
                { ...unit('TOKEN_HAMUCHAN'), canAttack: false, attacksMade: 0, turnPlayed: sh.turnCount },
                { ...unit('TOKEN_HAMUCHAN'), canAttack: false, attacksMade: 1, turnPlayed: sh.turnCount },
            ];
            sh.players.p1.sep = 2;
            sh.players.p1.canEvolveThisTurn = true;
            sh = evolve(sh, true, 0);
            const freshHam = sh.players.p1.board[1];
            const spentHam = sh.players.p1.board[2];
            assert.ok(freshHam.passiveAbilities.includes('STORM'), '未攻撃ハムチャンに疾走付与');
            assert.equal(freshHam.canAttack, true, '未攻撃ハムチャンは canAttack=true になる');
            assert.ok(spentHam.passiveAbilities.includes('STORM'), '攻撃済みハムチャンに疾走付与');
            assert.equal(spentHam.canAttack, false, '攻撃済みハムチャンは canAttack=false のまま');
        }
    }

    // 悠霞（c_yuka）: スタッツ 1/5（遙ファンファーレ召喚時も [1, 5, 5]）
    {
        const yukaDef = getCardDefinition('c_yuka');
        assert.equal(yukaDef.attack, 1, '悠霞の攻撃力は 1');
        assert.equal(yukaDef.health, 5, '悠霞の体力は 5');
        let sh = setup();
        sh = play(sh, 'c_haruka');
        const summonedYuka = sh.players.p1.board.find(c => c?.defId === 'c_yuka');
        assert.ok(summonedYuka, '遙のファンファーレで悠霞が出る');
        assert.deepEqual(stats(summonedYuka), [1, 5, 5], '遙から出た悠霞のスタッツは [1, 5, 5]');
    }
    // 手札の黄緑の光（hasActivePlayBonus）: 今出すと条件つきの効果が発動するか
    {
        const ready = (key, { combo = 0, allies = 0, grave = 0, maxPp = 9, ham = 10 } = {}) => {
            const g = setup(); const p = g.players.p1; p.hamuchanSummonedCount = ham; p.comboCount = combo; p.maxPp = maxPp;
            p.board = Array.from({ length: allies }, () => unit()); p.graveyard = Array.from({ length: grave }, () => unit());
            return [hasActivePlayBonus(g, 'p1', hand(key)), g];
        };
        const at = (key, name, off, on) => { for (const [v, want] of [[off, false], [on, true]]) assert.equal(ready(key, { [name]: v })[0], want, `${key} ${name}=${v}`); };
        // 条件の数の 1 つ手前では光らず、ちょうどで光る（コンボは、今出すカードも 1 枚に数える）
        at('c_shintsubu', 'combo', 2, 3);
        at('s_meteor_fist', 'allies', 1, 2);
        at('s_dream_ember', 'grave', 4, 5);
        { // 人の姿は、最大 PP 10 でもハムチャンが 9 体なら光らない
            assert.equal(ready('c_tsubumaru_human', { maxPp: 10, ham: 9 })[0], false); assert.equal(ready('c_tsubumaru_human', { maxPp: 10, ham: 10 })[0], true);
        }
        for (const c of MOCK_CARDS) {
            const fan = (c.triggers ?? []).filter(t => t.trigger === 'FANFARE').flatMap(t => t.effects);
            const combos = fan.map(e => e.conditions?.combo).filter(Boolean);
            if (combos.length) at(c.id, 'combo', Math.min(...combos) - 2, Math.min(...combos) - 1);
            if (fan.some(e => e.type === 'COMBO_BUFF_SELF')) at(c.id, 'combo', 0, 1);
            if (fan.some(e => e.conditions?.bothMaxPpAtLeast)) at(c.id, 'maxPp', 9, 10);
            // 条件つきの効果が無いカードと、ラストワード・進化時にしか条件が無いカードは、何があっても光らない
            if (!c.rally && !fan.some(e => e.necromance || e.conditions || e.graveyardOverride || e.type === 'COMBO_BUFF_SELF') && !c.playChoices)
                assert.equal(ready(c.id, { combo: 9, allies: 4, grave: 20, maxPp: 10 })[0], false, `${c.id} は光らない`);
        }
        // 本当に出してみて、発動したかどうかと光り方が合う（連携は自分が出す しゑこ も数える・ネクロマンスは使ったスペル自身も墓地に数える）
        for (let allies = 0; allies <= 4; allies++) {
            const [on, g] = ready('c_tenmuho_senka', { allies });
            assert.equal(play(g, 'c_tenmuho_senka').logs.some(l => l.includes('の連携')), on, `てんむほ盞華 味方 ${allies}`);
        }
        const necro = MOCK_CARDS.filter(c => c.triggers?.some(t => t.trigger === 'FANFARE' && t.effects.some(e => e.necromance)));
        assert.ok(necro.length > 0);
        for (const c of necro) for (const allies of [0, 4, 5]) for (let grave = 0; grave <= 6; grave++) {
            const [on, g] = ready(c.id, { allies, grave });
            assert.equal(play(g, c.id).logs.some(l => /ネクロマンス \d+ (発動|を発動)/.test(l)), on, `${c.id} 味方 ${allies} 墓地 ${grave}`);
        }
    }
} finally { console.log = log; }
log('approved cards PASS');
