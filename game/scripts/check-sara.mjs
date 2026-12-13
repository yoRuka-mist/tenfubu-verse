// sara のファンファーレ。先攻と後攻の10ターン目の境界を実際のターン交代で確認する。
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const bundle = await build({
    entryPoints: [fileURLToPath(new URL('../src/core/engine.ts', import.meta.url))],
    bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent',
});
const { gameReducer, getCardDefinition, initializeGame } = await import(
    'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

const checkSara = (state, expected) => {
    let s = structuredClone(state);
    const playerId = s.activePlayerId;
    const opponentId = playerId === 'p1' ? 'p2' : 'p1';
    const player = s.players[playerId];
    const pp = player.pp;
    player.hand = [{ ...getCardDefinition('c_sara'), instanceId: 'sara' }];
    const target = getCardDefinition('c_mono');
    s.players[opponentId].board = ['one', 'two'].map(instanceId => ({
        ...target, instanceId, currentAttack: target.attack, currentHealth: target.health, maxHealth: target.health,
    }));
    s = gameReducer(s, { type: 'PLAY_CARD', playerId, payload: { cardIndex: 0, instanceId: 'sara' } });
    for (let i = 0; i < 10 && s.pendingEffects.length; i++) {
        s = gameReducer(s, { type: 'RESOLVE_EFFECT', playerId: s.pendingEffects[0].sourcePlayerId, payload: {} });
    }
    assert.equal(s.pendingEffects.length, 0);
    assert.equal(s.players[playerId].pp, pp - 7);
    assert.equal(s.players[opponentId].board.filter(Boolean).length, 0, '2体破壊は常に発動');
    assert.deepEqual(s.players[playerId].hand.map(c => c.name),
        expected ? [getCardDefinition('TOKEN_SORRY_THE_END').name] : [],
        `turn=${state.turnCount} player=${playerId} maxPp=${player.maxPp}/${state.players[opponentId].maxPp}`);
};

const log = console.log;
try {
    console.log = () => {};
    for (const first of ['p1', 'p2']) {
        const second = first === 'p1' ? 'p2' : 'p1';
        let s = initializeGame('A', 'AJA', 'B', 'SENKA', 1234, true);
        Object.assign(s, { turnCount: 10, firstPlayerId: first, activePlayerId: first, pendingEffects: [] });
        Object.assign(s.players[first], { pp: 10, maxPp: 10 });
        Object.assign(s.players[second], { pp: 9, maxPp: 9 });
        checkSara(s, false);
        s = gameReducer(s, { type: 'END_TURN', playerId: first });
        assert.equal(s.turnCount, 10);
        assert.equal(s.activePlayerId, second);
        assert.equal(s.players[second].maxPp, 10);
        checkSara(s, true);
        s = gameReducer(s, { type: 'END_TURN', playerId: second });
        assert.equal(s.turnCount, 11);
        s.players[first].pp = 7;
        checkSara(s, true); // 残りPPは条件に含めない
        s.players[first].maxPp = 9;
        checkSara(s, false); // 11ターン目でも自分の最大PPが足りない
        s.players[first].maxPp = 11;
        s.turnCount = 9;
        checkSara(s, true); // 10以上であればターン数を問わない
    }
} finally {
    console.log = log;
}
console.log('check-sara PASS');
