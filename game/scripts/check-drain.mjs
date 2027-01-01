// [ドレイン]（攻撃時に与えたダメージと同じ量、自分のリーダーを回復する）と、ぶっちー・まなりーの確かめ。
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const bundle = await build({
    stdin: { contents: "export * from './src/core/engine.ts'; export { createSpectatorSnapshot, sanitizeSpectatorSnapshot } from './src/network/spectatorSnapshot.ts';", resolveDir: root },
    bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent',
});
const { gameReducer, getCardDefinition, initializeGame, createSpectatorSnapshot, sanitizeSpectatorSnapshot } =
    await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

const quiet = console.log;
console.log = () => {};
let serial = 0;
try {
    const boardCard = (defId, instanceId, extra = {}) => {
        const def = getCardDefinition(defId);
        return {
            ...def, id: `p1_c${800 + serial++}`, instanceId, currentAttack: def.attack, currentHealth: def.health, maxHealth: def.health,
            canAttack: true, attacksMade: 0, turnPlayed: -1, hasEvolved: false, hasBarrier: def.passiveAbilities?.includes('BARRIER') ?? false,
            passiveAbilities: [...(def.passiveAbilities || [])], ...extra,
        };
    };
    // 攻める側は p1・p2 の両方で確かめる（処理が左右で分かれているため）
    const setup = (me, { mine = [], theirs = [], hp = 10, oppHp = 20 } = {}) => {
        const s = structuredClone(initializeGame('A', 'AJA', 'B', 'YORUKA', 1234, true));
        const foe = me === 'p1' ? 'p2' : 'p1';
        s.turnCount = 8; s.activePlayerId = me; s.firstPlayerId = 'p1'; s.pendingEffects = [];
        Object.assign(s.players[me], { board: mine, hp, maxHp: 20, pp: 10, maxPp: 10, hand: [], leaderEffects: [] });
        Object.assign(s.players[foe], { board: theirs, hp: oppHp, maxHp: 20, leaderEffects: [] });
        return s;
    };
    const attack = (s, attackerId, targetId) => {
        const me = s.activePlayerId, foe = me === 'p1' ? 'p2' : 'p1';
        return gameReducer(s, { type: 'ATTACK', playerId: me, payload: {
            attackerIndex: s.players[me].board.findIndex(c => c?.instanceId === attackerId), attackerInstanceId: attackerId,
            targetIsLeader: !targetId, targetIndex: targetId ? s.players[foe].board.findIndex(c => c?.instanceId === targetId) : -1, targetInstanceId: targetId,
        } });
    };

    const manary = getCardDefinition('c_manary'), bucchi = getCardDefinition('c_bucchi');
    assert.deepEqual([manary.passiveAbilities, manary.description], [['WARD', 'DRAIN'], '[守護] [ドレイン]']);
    assert.deepEqual([bucchi.passiveAbilities, bucchi.description], [['STEALTH'], '[隠密]\nファンファーレ：「まなりー」3体を出す。']);

    for (const me of ['p1', 'p2']) {
        const foe = me === 'p1' ? 'p2' : 'p1';
        const m = (extra) => boardCard('c_manary', 'm', { currentAttack: 3, currentHealth: 9, ...extra });
        const hp = (s) => s.players[me].hp;

        let s = attack(setup(me, { mine: [m()] }), 'm');
        assert.deepEqual([hp(s), s.players[foe].hp], [13, 17], 'リーダーへの攻撃: 与えた 3 だけ回復');
        s = attack(setup(me, { mine: [m()], theirs: [boardCard('c_ruiyu', 'r', { currentHealth: 9 })] }), 'm', 'r');
        assert.equal(hp(s), 13, 'フォロワーへの攻撃: 与えた 3 だけ回復');
        s = attack(setup(me, { mine: [m()], theirs: [boardCard('c_mono', 'r', { currentHealth: 1 })] }), 'm', 'r');
        assert.equal(hp(s), 13, '体力を超えた分も、与えたダメージに数える');
        s = attack(setup(me, { mine: [m()], hp: 19 }), 'm');
        assert.equal(hp(s), 20, '最大体力は超えない');
        s = attack(setup(me, { mine: [m({ currentHealth: 1 })], theirs: [boardCard('c_mono', 'r', { currentHealth: 1, currentAttack: 5 })] }), 'm', 'r');
        assert.deepEqual([hp(s), s.players[me].board.filter(Boolean).length], [13, 0], '相打ちで倒れても回復する');

        // 実際に与えたダメージだけ
        s = attack(setup(me, { mine: [m()], theirs: [boardCard('c_ruiyu', 'r', { hasBarrier: true })] }), 'm', 'r');
        assert.equal(hp(s), 10, 'バリアで 0 なら回復しない');
        s = attack(setup(me, { mine: [m({ currentAttack: 5 })], theirs: [boardCard('c_ruiyu', 'r', { passiveAbilities: ['DAMAGE_CAP'] })] }), 'm', 'r');
        assert.equal(hp(s), 13, '受けるダメージが最大 3 の相手なら 3');
        s = setup(me, { mine: [m()] }); s.players[foe].leaderDamageShield = true; s = attack(s, 'm');
        assert.deepEqual([hp(s), s.players[foe].hp], [10, 20], 'リーダーのシールドで 0 なら回復しない');
        s = setup(me, { mine: [m({ currentAttack: 5 })] }); s.players[foe].leaderEffects = [{ id: 'damage_cap_3', description: '' }]; s = attack(s, 'm');
        assert.equal(hp(s), 13, '相手のリーダーが受けるダメージが最大 3 なら 3');
        s = setup(me, { mine: [m()] }); s.players[me].leaderEffects = [{ id: 'follower_face_double', description: '' }]; s = attack(s, 'm');
        assert.deepEqual([hp(s), s.players[foe].hp], [16, 14], 'リーダーへのダメージが 2 倍なら回復も 2 倍');

        // 攻撃した時だけ
        s = setup(me, { mine: [boardCard('c_ruiyu', 'r', { currentHealth: 9 })], theirs: [m()] }); s.players[foe].hp = 10; s = attack(s, 'r', 'm');
        assert.equal(s.players[foe].hp, 10, '攻撃された時の反撃では回復しない');
        s = attack(setup(me, { mine: [boardCard('c_manary', 'm', { currentAttack: 3, passiveAbilities: ['WARD'] })] }), 'm');
        assert.equal(hp(s), 10, 'ドレインが無ければ回復しない');
    }

    // ぶっちー: 出すと隠密のまま場に残り、まなりー 3 体はドレインを持つ。攻撃すると隠密は解ける（守護の無視は残る）
    let s = setup('p1');
    s.players.p1.hand = [{ ...bucchi, id: 'p1_c900', instanceId: 'h' }];
    s = gameReducer(s, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: 'h' } });
    while (s.pendingEffects.length) s = gameReducer(s, { type: 'RESOLVE_EFFECT', playerId: 'p1', payload: {} });
    const board = s.players.p1.board.filter(Boolean);
    assert.deepEqual(board.map(c => c.name), ['ぶっちー', 'まなりー', 'まなりー', 'まなりー']);
    assert.ok(board[0].passiveAbilities.includes('STEALTH') && board[0].hadStealth);
    assert.ok(board.slice(1).every(c => c.passiveAbilities.includes('DRAIN')));
    board[0].canAttack = true; board[0].turnPlayed = 1;
    s.players.p2.board = [boardCard('c_manary', 'w')];
    s = attack(s, board[0].instanceId);
    assert.equal(s.players.p2.hp, 19, '守護を無視してリーダーを攻撃できる');
    assert.ok(!s.players.p1.board[0].passiveAbilities.includes('STEALTH'));

    // 観戦の写しにも届く
    const shot = sanitizeSpectatorSnapshot(JSON.parse(JSON.stringify(createSpectatorSnapshot(s, 'p1'))));
    assert.ok(JSON.stringify(shot).includes('"DRAIN"'), '観戦の写しにドレインが残る');
} finally {
    console.log = quiet;
}
console.log('check-drain PASS');
