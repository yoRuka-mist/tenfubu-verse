import { pack, unpack } from 'peerjs-js-binarypack';
import assert from 'node:assert/strict';
import { gameReducer, initializeGame, getCardDefinition, MOCK_CARDS, getDeckLimit, ENEMY_LEADER_TARGET_ID } from '../src/core/engine.ts';
import { cpuPlayChoice } from '../src/core/cardsApproved.ts';
import { isCardAllowedInClass } from '../src/core/cardPool.ts';

let id = 0;
const hand = key => ({ ...getCardDefinition(key), instanceId: 'test' + ++id });
function unit(key = 'c_yuki') {
    const c = hand(key);
    return { ...c, currentAttack: c.attack, currentHealth: c.health, maxHealth: c.health, turnPlayed: 1, attacksMade: 0, canAttack: true };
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
const evolve = (s, useSep) => drain(gameReducer(s, { type: 'EVOLVE', playerId: 'p1', payload: { followerIndex: 0, useSep } }));
const stats = c => [c.currentAttack, c.currentHealth, c.maxHealth];
const log = console.log;
try {
    console.log = () => {};
    const ids = ['c_tenmuho_senka','s_joint_training','s_meteor_fist','c_god_aja','s_visitor','s_delete_data','s_dream_ember'];
    ids.forEach((key,i) => {
        assert.ok(getCardDefinition(key));
        for (const cls of ['SENKA','AJA','YORUKA','TSUBUMARU','GENEI'])
            assert.equal(isCardAllowedInClass(key,cls), cls === (i < 3 ? 'SENKA' : i < 6 ? 'AJA' : 'YORUKA'));
    });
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
    s = play(s,'s_knuckle_four',{choice:1});
    assert.equal(s.players.p1.hp,16); assert.equal(s.players.p1.hand.length,4);
    assert.equal(s.players.p1.board.length,0); assert.equal(s.players.p2.board.length,1);
    s = play(setup(),'s_knuckle_four',{choice:2});
    assert.equal(s.players.p1.hp,12); assert.equal(s.players.p1.pp,0); assert.equal(s.players.p1.hand.length,0);
    assert.deepEqual(s.players.p1.board.map(c=>c.defId), ['c_tenmuho_senka','c_yuki','c_shieko','c_white_tsubaki']);
    assert.deepEqual(stats(s.players.p1.board[0]),[7,6,6]);
    s.players.p1.board.length=1;
    s = play(s,'s_joint_training');
    assert.deepEqual(stats(s.players.p1.board[0]),[7,6,6]);
    assert.ok(!s.players.p1.board[0].passiveAbilities.includes('WARD'), '既存の味方には守護を付けない');
    assert.deepEqual(stats(s.players.p1.board[1]),[3,3,3], 'ユキは +0/+1');
    assert.ok(s.players.p1.board[1].passiveAbilities.includes('WARD'), 'ユキは守護を得る');
    assert.deepEqual(stats(s.players.p1.board[2]),[2,2,2], 'しゑこは +0/+1');
    assert.ok(s.players.p1.board[2].passiveAbilities.includes('WARD'), 'しゑこは守護を得る');
    assert.deepEqual(stats(s.players.p1.board[3]),[4,4,4], '白ツバキは +0/+1');
    assert.ok(!s.players.p1.board[3].passiveAbilities.includes('WARD'), '白ツバキには守護を付けない');
    // 空の場に合同稽古を出したときも同様
    s = play(setup(),'s_joint_training');
    assert.deepEqual(s.players.p1.board.map(c => [c.defId, stats(c), c.passiveAbilities.includes('WARD')]), [
        ['c_yuki', [3,3,3], true],
        ['c_shieko', [2,2,2], true],
        ['c_white_tsubaki', [4,4,4], false]
    ]);
    s = play(setup(),'c_tenmuho_senka');
    assert.ok(s.players.p1.board[0].canAttack);
    assert.deepEqual(stats(s.players.p1.board[0]),[3,2,2]);
    const normal = evolve(s,false);
    assert.deepEqual(stats(normal.players.p1.board[0]),[7,6,6]);
    assert.equal(normal.players.p1.board[1].defId,'c_yuki');
    const sup = evolve(s,true);
    assert.deepEqual(sup.players.p1.board.map(c=>c.defId),['c_tenmuho_senka','c_yuki','c_white_tsubaki','c_shieko']);
    assert.deepEqual(stats(sup.players.p1.board[0]),[10,9,9]);
    s = play(s,'s_joint_training');
    assert.deepEqual(stats(s.players.p1.board[0]),[7,6,6]);
    s = setup(); s.players.p1.board=[unit(),unit(),unit()];
    s = play(s,'c_tenmuho_senka');
    assert.deepEqual(stats(s.players.p1.board[3]),[7,6,6]);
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
        ['RANDOM_SET_HP','OPPONENT'],['TRANSFORM','OPPONENT'],['RANDOM_BOUNCE','OPPONENT'],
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

    // ===== メテオフィスト（s_meteor_fist）: 相手のフォロワーかリーダーを選び 1 ダメージ。連携 3 で追加 1 ダメージ =====
    // 連携なし（味方 2 体）
    s = setup(); s.players.p1.board = [unit(), unit()];
    let foe = unit('c_masasan'); foe.currentHealth = 5; foe.maxHealth = 5;
    s.players.p2.board = [foe];
    s = play(s, 's_meteor_fist', { targetId: foe.instanceId });
    assert.equal(s.players.p1.pp, 9);
    assert.equal(s.players.p2.board[0].currentHealth, 4, '連携なし: フォロワーに 1 ダメージ');
    s = setup(); s.players.p1.board = [unit(), unit()];
    s = play(s, 's_meteor_fist', { targetId: ENEMY_LEADER_TARGET_ID });
    assert.equal(s.players.p2.hp, 11, '連携なし: 相手リーダーに 1 ダメージ');
    // 連携 3（味方 3 体）: 1+1 = 2 ダメージ
    s = setup(); s.players.p1.board = [unit(), unit(), unit()];
    foe = unit('c_masasan'); foe.currentHealth = 5; foe.maxHealth = 5;
    s.players.p2.board = [foe];
    s = play(s, 's_meteor_fist', { targetId: foe.instanceId });
    assert.equal(s.players.p2.board[0].currentHealth, 3, '連携3: 1+1=2 ダメージ');
    // バリア割り + 1 ダメージ
    s = setup(); s.players.p1.board = [unit(), unit(), unit()];
    foe = unit('c_yuki'); foe.hasBarrier = true; foe.passiveAbilities = ['BARRIER']; foe.currentHealth = 2; foe.maxHealth = 2;
    s.players.p2.board = [foe];
    s = play(s, 's_meteor_fist', { targetId: foe.instanceId });
    assert.equal(s.players.p2.board[0].hasBarrier, false, '1 発目でバリア破壊');
    assert.equal(s.players.p2.board[0].currentHealth, 1, '2 発目で 1 ダメージ');
    // GUTS_ONCE 体力 1 の相手を 2 発目で倒す
    s = setup(); s.players.p1.board = [unit(), unit(), unit()];
    foe = unit('c_yuki'); foe.passiveAbilities = ['GUTS_ONCE']; foe.currentHealth = 1; foe.maxHealth = 2;
    s.players.p2.board = [foe];
    s = play(s, 's_meteor_fist', { targetId: foe.instanceId });
    assert.equal(s.players.p2.board.filter(Boolean).length, 0, 'GUTS_ONCE 体力 1 は 1 発目で耐え 2 発目で破壊');
    // 体力 1 の通常フォロワー: 1 発目で破壊され 2 発目は空振りして止まらない
    s = setup(); s.players.p1.board = [unit(), unit(), unit()];
    foe = unit('c_yuki'); foe.currentHealth = 1; foe.maxHealth = 2;
    s.players.p2.board = [foe];
    s = play(s, 's_meteor_fist', { targetId: foe.instanceId });
    assert.equal(s.players.p2.board.filter(Boolean).length, 0);
    assert.equal(s.pendingEffects.length, 0);
    // 相手リーダー: 12→10、リーサル 2→0
    s = setup(); s.players.p1.board = [unit(), unit(), unit()];
    s = play(s, 's_meteor_fist', { targetId: ENEMY_LEADER_TARGET_ID });
    assert.equal(s.players.p2.hp, 10, '連携3: 相手リーダーに 1+1=2 ダメージ');
    s = setup(); s.players.p1.board = [unit(), unit(), unit()]; s.players.p2.hp = 2;
    s = play(s, 's_meteor_fist', { targetId: ENEMY_LEADER_TARGET_ID });
    assert.equal(s.players.p2.hp, 0); assert.equal(s.winnerId, 'p1');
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
        const host = setup(); host.players.p1.board = [unit(), unit(), unit()];
        const e = unit('c_masasan'); e.currentHealth = 5; e.maxHealth = 5; host.players.p2.board = [e];
        const m = hand('s_meteor_fist'); host.players.p1.hand = [m];
        const tid = pickLeader ? ENEMY_LEADER_TARGET_ID : e.instanceId;
        const action = { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: m.instanceId, targetId: tid } };
        const local = drain(gameReducer(host, action));
        const remote = drain(gameReducer(unpack(pack(host)), unpack(pack(action))));
        assert.equal(remote.players.p2.hp, local.players.p2.hp);
        assert.deepEqual(remote.players.p2.board.map(c => c?.currentHealth), local.players.p2.board.map(c => c?.currentHealth));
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
} finally { console.log = log; }
log('approved cards PASS');
