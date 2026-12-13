// 山札切れ: 山札が無くてドローできないと、そのプレイヤーの負け（Shadowverse と同じ。ターン開始のドローも効果のドローも）
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const bundle = await build({
    stdin: {
        contents: "export * from './src/core/engine.ts'; export * from './src/network/spectatorSnapshot.ts';",
        resolveDir: fileURLToPath(new URL('..', import.meta.url)),
    },
    bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent',
});
const { gameReducer, getCardDefinition, initializeGame, createSpectatorSnapshot, sanitizeSpectatorSnapshot } = await import(
    'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

const quiet = console.log; console.log = () => {}; console.warn = () => {};
let serial = 0;
try {
    const card = (defId, extra = {}) => ({ ...getCardDefinition(defId), id: `p1_c${900 + serial}`, instanceId: `c_${serial++}`, ...extra });
    const setup = ({ hand = [], deck1 = 5, deck2 = 5, pp = 10 } = {}) => {
        const s = structuredClone(initializeGame('A', 'SENKA', 'B', 'AJA', 1234, true));
        s.turnCount = 8; s.activePlayerId = 'p1'; s.firstPlayerId = 'p1'; s.pendingEffects = [];
        s.players.p1.hand = hand; s.players.p1.pp = pp; s.players.p1.maxPp = pp; s.players.p1.board = [];
        s.players.p2.board = [];
        s.players.p1.deck = Array.from({ length: deck1 }, () => card('c_mono'));
        s.players.p2.deck = Array.from({ length: deck2 }, () => card('c_mono'));
        return s;
    };
    const resolveAll = s => {
        for (let i = 0; i < 64 && s.pendingEffects?.length && !s.winnerId; i++) {
            s = gameReducer(s, { type: 'RESOLVE_EFFECT', playerId: s.pendingEffects[0].sourcePlayerId, payload: {} });
        }
        return s;
    };
    const play = (s, instanceId) => resolveAll(gameReducer(s, {
        type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: s.players.p1.hand.findIndex(c => c.instanceId === instanceId), instanceId },
    }));
    let s, h;

    // ターン開始のドロー: 山札 0 枚の相手はターンが来た時点で負け
    s = resolveAll(gameReducer(setup({ deck2: 0 }), { type: 'END_TURN', playerId: 'p1' }));
    assert.equal(s.winnerId, 'p1', 'ターン開始に引けない p2 の負け');
    assert.equal(s.winReason, 'DECK_OUT');
    assert.ok(s.logs.some(line => line.includes('山札')), 'ログに山札切れ');
    // 山札 1 枚なら引けるので負けない（最後の 1 枚を引いた時点ではまだ負けない）
    s = resolveAll(gameReducer(setup({ deck2: 1 }), { type: 'END_TURN', playerId: 'p1' }));
    assert.equal(s.winnerId, undefined);
    assert.equal(s.players.p2.deck.length, 0);

    // 効果のドロー: 1 枚ドローで山札 0 枚なら自分の負け
    h = card('c_yunagi');
    s = play(setup({ hand: [h], deck1: 0 }), h.instanceId);
    assert.equal(s.winnerId, 'p2', 'ゆうなぎのドローで引けない p1 の負け');
    assert.equal(s.winReason, 'DECK_OUT');
    // 足りる分は引ける
    h = card('c_yunagi');
    s = play(setup({ hand: [h], deck1: 1 }), h.instanceId);
    assert.equal(s.winnerId, undefined);
    assert.equal(s.players.p1.hand.length, 1);
    // 3 枚ドローで山札 2 枚: 2 枚引いて 3 枚目で負け
    s = setup({ deck1: 2 });
    s = resolveAll({
        ...s, pendingEffects: [{ sourceCard: card('c_mono'), effect: { type: 'DRAW', value: 3 }, sourcePlayerId: 'p1' }],
    });
    assert.equal(s.winnerId, 'p2', '3 枚目が引けずに負け');
    assert.equal(s.winReason, 'DECK_OUT');
    // 手札が N 枚になるまでドロー: 引く必要があるのに山札が無ければ負け。引く必要が無ければ負けない
    s = setup({ deck1: 0, hand: [card('c_mono')] });
    s = resolveAll({ ...s, pendingEffects: [{ sourceCard: card('c_mono'), effect: { type: 'DRAW_UNTIL', value: 3 }, sourcePlayerId: 'p1' }] });
    assert.equal(s.winnerId, 'p2');
    s = setup({ deck1: 0, hand: [card('c_mono'), card('c_mono'), card('c_mono')] });
    s = resolveAll({ ...s, pendingEffects: [{ sourceCard: card('c_mono'), effect: { type: 'DRAW_UNTIL', value: 3 }, sourcePlayerId: 'p1' }] });
    assert.equal(s.winnerId, undefined);

    // 山札切れで決着したら終了の状態。その後の降参・操作・効果の解決では勝者も理由も変わらない（状態の写しだけは受ける）
    s = resolveAll(gameReducer(setup({ deck2: 0 }), { type: 'END_TURN', playerId: 'p1' }));
    assert.equal(s.phase, 'GAME_OVER');
    for (const action of [
        { type: 'CONCEDE', playerId: 'p1' }, { type: 'CONCEDE', playerId: 'p2' }, { type: 'END_TURN', playerId: s.activePlayerId },
        { type: 'PLAY_CARD', playerId: 'p2', payload: { cardIndex: 0 } }, { type: 'RESOLVE_EFFECT', playerId: 'p1', payload: {} },
        { type: 'ATTACK', playerId: 'p2', payload: { attackerIndex: 0, targetIndex: -1, targetIsLeader: true } },
    ]) {
        const after = gameReducer(s, action);
        assert.deepEqual([after.winnerId, after.winReason, after.phase], ['p1', 'DECK_OUT', 'GAME_OVER'], `勝敗確定後の ${action.type} は拒否`);
    }
    const synced = gameReducer(s, { type: 'SYNC_STATE', payload: { ...setup(), winnerId: undefined } });
    assert.equal(synced.winnerId, undefined, 'SYNC_STATE は勝敗確定後も受ける');
    // 勝敗の理由は観戦の写しにも『山札切れ』で載る
    s = resolveAll(gameReducer(setup({ deck2: 0 }), { type: 'END_TURN', playerId: 'p1' }));
    const snap = sanitizeSpectatorSnapshot(JSON.parse(JSON.stringify(createSpectatorSnapshot(s, 1, 'deckout', true))));
    assert.equal(snap.reason, 'deckout');
} finally {
    console.log = quiet;
}
console.log('check-deck-out PASS');
