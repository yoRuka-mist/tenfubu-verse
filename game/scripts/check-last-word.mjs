// 「悠長・オブ・ジ・アビス」（RANDOM_DAMAGE_BY_TURN）で倒れたフォロワーのラストワードが発動するかの確かめ。
// 2026-12-07: この効果だけ pendingEffects に直接 push していて、RESOLVE_EFFECT が新しい効果として拾わず、
// yoRuka のネクロマンスでの復活が消えていた。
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
    const boardCard = (id, instanceId, health) => {
        const def = getCardDefinition(id);
        return { ...def, instanceId, currentAttack: def.attack, currentHealth: health, maxHealth: def.health, canAttack: false, turnPlayed: 0 };
    };
    const run = (graveCount) => {
        let s = initializeGame('A', 'AJA', 'B', 'YORUKA', 1234, true);
        s = structuredClone(s);
        s.phase = 'INIT';
        s.turnCount = 3; // 3 回の 1 ダメージ
        s.activePlayerId = 'p1';
        s.coinTossPhase = 'DONE';
        const spell = { ...getCardDefinition('s_yucho_of_the_abyss'), instanceId: 'yucho_1' };
        s.players.p1.hand = [spell];
        s.players.p1.pp = 10; s.players.p1.maxPp = 10;
        s.players.p2.board = [boardCard('c_yoruka', 'yoruka_1', 1), null, null, null, null];
        const filler = s.players.p2.deck.slice(0, graveCount);
        s.players.p2.graveyard = filler.map((c, i) => ({ ...c, instanceId: `g_${i}` }));
        s.pendingEffects = [];
        s = gameReducer(s, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: 'yucho_1' } });
        for (let i = 0; i < 20 && s.pendingEffects?.length; i++) {
            s = gameReducer(s, { type: 'RESOLVE_EFFECT', playerId: s.pendingEffects[0].sourcePlayerId, payload: {} });
        }
        return s;
    };

    // 墓地 9 枚: yoRuka が倒れて 10 枚 → ネクロマンス 7 で 3 枚残り、yoRuka が場に戻る
    const ok = run(9);
    const revived = ok.players.p2.board.filter(c => c && c.id === 'c_yoruka');
    assert.equal(revived.length, 1, 'ネクロマンスで yoRuka が場に戻ること');
    assert.notEqual(revived[0].instanceId, 'yoruka_1', '戻ったのは新しい yoRuka');
    assert.equal(ok.players.p2.graveyard.length, 3, '墓地は 9 + 1 - 7 = 3 枚');

    // 墓地 6 枚: 倒れてちょうど 7 枚 → 復活する
    assert.equal(run(6).players.p2.board.filter(c => c && c.id === 'c_yoruka').length, 1, 'ちょうど 7 枚で戻る');

    // 墓地 5 枚: 倒れて 6 枚 < 7 → 復活しない
    const ng = run(5);
    assert.equal(ng.players.p2.board.filter(c => c && c.id === 'c_yoruka').length, 0, '墓地が足りない時は戻らない');
    assert.equal(ng.players.p2.graveyard.length, 6);
} finally {
    console.log = quiet;
}
console.log('check-last-word PASS');
