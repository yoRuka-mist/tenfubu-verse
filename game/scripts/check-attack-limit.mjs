// 1 ターンに攻撃できる回数の確かめ（通常 1 回・[ダブル] 2 回）。
// 2026-12-09: 攻撃の可否を canAttack だけで見ていたため、攻撃済みのフォロワーに突進/疾走を付けたり
// 進化させたりすると canAttack が true に戻り、同じターンにもう一度攻撃できていた。
// 付与・進化は「召喚酔いを解く」だけで、使った攻撃回数（attacksMade）は戻さない。
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const bundle = await build({
    stdin: {
        contents: "export * from './src/core/engine.ts';",
        resolveDir: fileURLToPath(new URL('..', import.meta.url)),
    },
    bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent',
});
const { gameReducer, getCardDefinition, initializeGame } = await import(
    'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

const quiet = console.log; console.log = () => {};
try {
    // 場のフォロワー（前のターンから居る = 召喚酔いなし）
    const boardCard = (id, instanceId, extra = {}) => {
        const def = getCardDefinition(id);
        return {
            ...def, instanceId, currentAttack: def.attack, currentHealth: def.health, maxHealth: def.health,
            canAttack: true, attacksMade: 0, turnPlayed: -1, hasEvolved: false, hasBarrier: false,
            passiveAbilities: [...(def.passiveAbilities || [])], ...extra,
        };
    };
    const setup = (p1Board, turnCount = 7) => {
        let s = structuredClone(initializeGame('A', 'SENKA', 'B', 'AJA', 1234, true));
        s.phase = 'INIT';
        s.turnCount = turnCount;
        s.activePlayerId = 'p1';
        s.firstPlayerId = 'p1';
        s.coinTossPhase = 'DONE';
        s.players.p1.hand = [];
        s.players.p1.pp = 10; s.players.p1.maxPp = 10;
        s.players.p1.sep = 2; s.players.p1.evolutionsUsed = 0; s.players.p1.canEvolveThisTurn = true;
        s.players.p1.board = p1Board;
        s.players.p2.board = [];
        s.players.p2.hp = 20; s.players.p2.maxHp = 20;
        s.pendingEffects = [];
        return s;
    };
    const resolveAll = (s) => {
        for (let i = 0; i < 30 && s.pendingEffects?.length; i++) {
            s = gameReducer(s, { type: 'RESOLVE_EFFECT', playerId: s.pendingEffects[0].sourcePlayerId, payload: {} });
        }
        return s;
    };
    const find = (s, instanceId) => s.players.p1.board.find(c => c && c.instanceId === instanceId);
    const idx = (s, instanceId) => s.players.p1.board.findIndex(c => c && c.instanceId === instanceId);
    // リーダーを殴る。戻り値は相手リーダーの減った体力（0 なら攻撃が拒否された）
    const hitLeader = (s, instanceId) => {
        const before = s.players.p2.hp;
        const next = resolveAll(gameReducer(s, {
            type: 'ATTACK', playerId: 'p1',
            payload: { attackerIndex: idx(s, instanceId), attackerInstanceId: instanceId, targetIsLeader: true, targetIndex: -1 },
        }));
        return [next, before - next.players.p2.hp];
    };
    const playFromHand = (s, cardId, instanceId, targetId) => {
        s.players.p1.hand = [{ ...getCardDefinition(cardId), instanceId }];
        s = gameReducer(s, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId, targetId } });
        return resolveAll(s);
    };
    const grantDirect = (s, sourceId, targetType, passive, targetId) => {
        s.pendingEffects = [{
            sourceCard: find(s, sourceId), sourcePlayerId: 'p1', targetId,
            effect: { type: 'GRANT_PASSIVE', targetPassive: passive, targetType },
        }];
        return resolveAll(s);
    };
    let s, dmg;

    // --- 1. 翼（SELECT_ALLY_FOLLOWER で疾走）: 攻撃済みのユキは殴り直せない ---
    s = setup([boardCard('c_yuki', 'yuki_1')]);
    [s, dmg] = hitLeader(s, 'yuki_1');
    assert.equal(dmg, 3, '1 回目の攻撃は通る');
    s = playFromHand(s, 'TOKEN_TSUBASA', 'tsubasa_1', 'yuki_1');
    assert.ok(find(s, 'yuki_1').passiveAbilities.includes('STORM'), '翼で疾走を得る');
    assert.equal(find(s, 'yuki_1').canAttack, false, '攻撃済みなので攻撃できる表示にしない');
    [s, dmg] = hitLeader(s, 'yuki_1');
    assert.equal(dmg, 0, '翼で疾走を付けても同じターンに 2 回目は殴れない');

    // --- 2. GRANT_PASSIVE の各対象（SELF / ALL_FOLLOWERS / ALL_OTHER_FOLLOWERS） ---
    for (const [targetType, passive] of [['SELF', 'STORM'], ['ALL_FOLLOWERS', 'STORM'], ['ALL_OTHER_FOLLOWERS', 'RUSH']]) {
        s = setup([boardCard('c_white_tsubaki', 'tsubaki_1', { passiveAbilities: [] }), boardCard('c_yuki', 'src_1')]);
        [s, dmg] = hitLeader(s, 'tsubaki_1');
        assert.equal(dmg, 4, `${targetType}: 1 回目の攻撃は通る`);
        s = grantDirect(s, targetType === 'SELF' ? 'tsubaki_1' : 'src_1', targetType, passive);
        assert.ok(find(s, 'tsubaki_1').passiveAbilities.includes(passive), `${targetType}: ${passive} を得る`);
        [s, dmg] = hitLeader(s, 'tsubaki_1');
        assert.equal(dmg, 0, `${targetType}: 付与の後も 2 回目は殴れない`);
    }

    // --- 3. あじゃの超進化（他の味方に突進）: 先に殴ったフォロワーは殴り直せない ---
    s = setup([boardCard('c_azya', 'azya_1'), boardCard('c_white_tsubaki', 'tsubaki_1', { passiveAbilities: [] })]);
    [s, dmg] = hitLeader(s, 'tsubaki_1');
    assert.equal(dmg, 4);
    s = resolveAll(gameReducer(s, { type: 'EVOLVE', playerId: 'p1', payload: { followerIndex: idx(s, 'azya_1'), useSep: true } }));
    assert.ok(find(s, 'azya_1').hasEvolved, 'あじゃが超進化した');
    assert.ok(find(s, 'tsubaki_1').passiveAbilities.includes('RUSH'), '白ツバキが突進を得た');
    [s, dmg] = hitLeader(s, 'tsubaki_1');
    assert.equal(dmg, 0, 'あじゃの超進化の突進でも 2 回目は殴れない');

    // --- 4. 盞華を出す（既存のナックラーに疾走）: 先に殴ったユキ・白ツバキ・しゑこは殴り直せない ---
    s = setup([boardCard('c_yuki', 'yuki_1'), boardCard('c_white_tsubaki', 'tsubaki_1'), boardCard('c_shieko', 'shieko_1')]);
    let total = 0;
    for (const id of ['yuki_1', 'tsubaki_1', 'shieko_1']) { [s, dmg] = hitLeader(s, id); total += dmg; assert.ok(dmg > 0); }
    s = playFromHand(s, 'c_senka_knuckler', 'senka_1');
    for (const id of ['yuki_1', 'tsubaki_1', 'shieko_1']) {
        assert.ok(find(s, id).passiveAbilities.includes('STORM'), `${id} は盞華で疾走を得る`);
        assert.equal(find(s, id).canAttack, false, `${id} は攻撃済み`);
        [s, dmg] = hitLeader(s, id);
        assert.equal(dmg, 0, `${id} は盞華の疾走でも 2 回目は殴れない`);
    }

    // --- 5. 進化・超進化: 攻撃した後に進化しても殴り直せない ---
    for (const useSep of [false, true]) {
        s = setup([boardCard('c_white_tsubaki', 'tsubaki_1')]);
        [s, dmg] = hitLeader(s, 'tsubaki_1');
        assert.equal(dmg, 4);
        s = resolveAll(gameReducer(s, { type: 'EVOLVE', playerId: 'p1', payload: { followerIndex: idx(s, 'tsubaki_1'), useSep } }));
        assert.ok(find(s, 'tsubaki_1').hasEvolved, `${useSep ? '超進化' : '進化'}した`);
        assert.equal(find(s, 'tsubaki_1').canAttack, false, `${useSep ? '超進化' : '進化'}後も攻撃済み`);
        [s, dmg] = hitLeader(s, 'tsubaki_1');
        assert.equal(dmg, 0, `${useSep ? '超進化' : '進化'}の後に 2 回目は殴れない`);
    }

    // --- 6. このターンに出したフォロワー: 疾走を付ければ攻撃できる・進化すれば（フォロワーへ）攻撃できる ---
    s = setup([boardCard('c_yuki', 'yuki_old')]);
    s = playFromHand(s, 'c_kyokune', 'kyokune_new');
    const kyokuneFresh = find(s, 'kyokune_new');
    assert.equal(kyokuneFresh.canAttack, false, '能力の無いフォロワーは出した直後は召喚酔い');
    s = playFromHand(s, 'TOKEN_TSUBASA', 'tsubasa_2', 'kyokune_new');
    assert.ok(find(s, 'kyokune_new').passiveAbilities.includes('STORM'));
    assert.equal(find(s, 'kyokune_new').canAttack, true, '出したターンでも疾走を得れば攻撃できる');
    [s, dmg] = hitLeader(s, 'kyokune_new');
    assert.equal(dmg, kyokuneFresh.currentAttack, '疾走を得たので出したターンにリーダーを殴れる');
    [s, dmg] = hitLeader(s, 'kyokune_new');
    assert.equal(dmg, 0, 'そのフォロワーも 2 回目は殴れない');

    s = setup([]);
    s.players.p2.board = [boardCard('c_yuki', 'enemy_1', { currentHealth: 20, maxHealth: 20 })];
    s = playFromHand(s, 'c_kyokune', 'kyokune_new');
    assert.equal(find(s, 'kyokune_new').canAttack, false, '出した直後は召喚酔い');
    s = resolveAll(gameReducer(s, { type: 'EVOLVE', playerId: 'p1', payload: { followerIndex: idx(s, 'kyokune_new'), useSep: false } }));
    assert.equal(find(s, 'kyokune_new').canAttack, true, '進化で召喚酔いが解ける（突進）');
    const enemyHpBefore = s.players.p2.board[0].currentHealth;
    s = resolveAll(gameReducer(s, {
        type: 'ATTACK', playerId: 'p1',
        payload: { attackerIndex: idx(s, 'kyokune_new'), attackerInstanceId: 'kyokune_new', targetIsLeader: false, targetIndex: 0, targetInstanceId: 'enemy_1' },
    }));
    assert.ok(s.players.p2.board[0].currentHealth < enemyHpBefore, '進化した直後にフォロワーへ攻撃できる');

    // --- 7. [ダブル]: 2 回まで。間に進化しても 3 回目は無い ---
    s = setup([boardCard('c_senka_knuckler', 'senka_1')]);
    [s, dmg] = hitLeader(s, 'senka_1'); assert.equal(dmg, 3, 'ダブル 1 回目');
    s = resolveAll(gameReducer(s, { type: 'EVOLVE', playerId: 'p1', payload: { followerIndex: 0, useSep: false } }));
    assert.equal(find(s, 'senka_1').canAttack, true, '1 回しか殴っていないのでまだ攻撃できる');
    [s, dmg] = hitLeader(s, 'senka_1'); assert.equal(dmg, 5, 'ダブル 2 回目（進化で +2）');
    assert.equal(find(s, 'senka_1').canAttack, false);
    s = grantDirect(s, 'senka_1', 'SELF', 'RUSH');
    [s, dmg] = hitLeader(s, 'senka_1'); assert.equal(dmg, 0, 'ダブルでも 3 回目は殴れない');

    // --- 8. 次の自分のターンにはまた攻撃できる ---
    s = setup([boardCard('c_white_tsubaki', 'tsubaki_1')]);
    [s, dmg] = hitLeader(s, 'tsubaki_1'); assert.equal(dmg, 4);
    s = playFromHand(s, 'TOKEN_TSUBASA', 'tsubasa_3', 'tsubaki_1');
    [s, dmg] = hitLeader(s, 'tsubaki_1'); assert.equal(dmg, 0);
    s = resolveAll(gameReducer(s, { type: 'END_TURN', playerId: 'p1', payload: {} }));
    s = resolveAll(gameReducer(s, { type: 'END_TURN', playerId: 'p2', payload: {} }));
    assert.equal(s.activePlayerId, 'p1', '自分のターンに戻った');
    assert.equal(find(s, 'tsubaki_1').attacksMade, 0, 'ターン開始で攻撃回数が戻る');
    [s, dmg] = hitLeader(s, 'tsubaki_1');
    assert.equal(dmg, 4, '次のターンはまた殴れる');
} finally {
    console.log = quiet;
}
console.log('check-attack-limit PASS');
