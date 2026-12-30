// 観戦の写し（v2）→ GameState の組み直し（spectatorView.ts）の検査
import assert from 'node:assert/strict';
import { gameReducer, getCardDefinition, initializeGame } from '../src/core/engine.ts';
import { createSpectatorAliases, createSpectatorSnapshot, sanitizeSpectatorSnapshot } from '../src/network/spectatorSnapshot.ts';
import { appendSpectatorLogs, isSpectatorHiddenCard, MAX_SPECTATOR_VIEW_LOGS, mergeSpectatorLogs, SpectatorFxQueue, spectatorView } from '../src/network/spectatorView.ts';

const quiet = fn => {
    const log = console.log;
    console.log = () => {};
    try { return fn(); } finally { console.log = log; }
};
// ホストが送り、中継が通した後の形（JSON を一度くぐらせる）
const relay = (state, options, round = 1) =>
    sanitizeSpectatorSnapshot(JSON.parse(JSON.stringify(createSpectatorSnapshot(state, round, 'normal', true, options))));

// 実際の試合を数手進める
let real = quiet(() => initializeGame('ホスト', 'AJA', 'ゲスト', 'SENKA', 4242));
real.players.p1.pp = real.players.p1.maxPp = 10;
const follower = real.players.p1.hand.find(card => card.type === 'FOLLOWER') ?? real.players.p1.deck.find(card => card.type === 'FOLLOWER');
if (!real.players.p1.hand.includes(follower)) real.players.p1.hand = [...real.players.p1.hand, follower];
const alias = createSpectatorAliases();

// 1) 手札を見せる部屋: 手札の別名が盤面に出ても同じ（手札→盤面がつながる）
const beforeView = spectatorView(relay(real, { alias, handsVisible: true }));
const handAlias = beforeView.players.p1.hand.find(card => card.name === follower.name)?.instanceId;
assert.match(handAlias, /^c\d+$/);
real = quiet(() => {
    let next = gameReducer(real, {
        type: 'PLAY_CARD', playerId: 'p1',
        payload: { cardIndex: real.players.p1.hand.indexOf(follower), instanceId: follower.instanceId }
    });
    while (next.pendingEffects.length) {
        next = gameReducer(next, { type: 'RESOLVE_EFFECT', playerId: next.pendingEffects[0].sourcePlayerId, payload: {} });
    }
    return next;
});
const view = spectatorView(relay(real, { alias, handsVisible: true }));
const placed = view.players.p1.board.find(card => card?.name === follower.name);
assert.ok(placed, 'played follower is on the board');
assert.equal(placed.instanceId, handAlias, 'hand alias carries over to the board');

// 2) 盤面・数値・山札・墓地・手番が元の状態と一致し、効果の待ちは空
for (const pid of ['p1', 'p2']) {
    const a = real.players[pid];
    const b = view.players[pid];
    for (const key of ['name', 'class', 'hp', 'maxHp', 'pp', 'maxPp', 'sep', 'evolutionsUsed', 'canEvolveThisTurn', 'extraPpUsedEarly', 'extraPpUsedLate', 'extraPpActive', 'comboCount', 'hamuchanSummonedCount']) {
        assert.equal(b[key], a[key], `${pid}.${key}`);
    }
    assert.equal(b.id, pid);
    assert.equal(b.deck.length, a.deck.length, `${pid} deck count`);
    assert.deepEqual(b.hand.map(card => card.name), a.hand.map(card => card.name), `${pid} hand names`);
    assert.deepEqual(b.graveyard.map(card => card.name), a.graveyard.map(card => card.name), `${pid} graveyard`);
    const realBoard = a.board.filter(Boolean);
    const viewBoard = b.board.filter(Boolean);
    assert.equal(viewBoard.length, realBoard.length, `${pid} board size`);
    realBoard.forEach((card, index) => {
        const shown = viewBoard[index];
        for (const key of ['name', 'cost', 'currentAttack', 'currentHealth', 'maxHealth', 'canAttack', 'attacksMade', 'turnPlayed']) {
            assert.equal(shown[key], card[key], `${pid} board ${index} ${key}`);
        }
        // 絵・説明・ID は定義から組み直す（本物の instanceId ではなく別名）
        const definition = getCardDefinition(card.name);
        assert.equal(shown.id, definition.id);
        assert.equal(shown.imageUrl, definition.imageUrl);
        assert.equal(shown.description, definition.description);
        assert.notEqual(shown.instanceId, card.instanceId);
        assert.match(shown.instanceId, /^c\d+$/);
    });
    // 盤面は 5 枠（空きは null）
    assert.equal(b.board.length, 5);
}
for (const key of ['turnCount', 'activePlayerId', 'firstPlayerId', 'winnerId']) assert.equal(view[key], real[key], key);
assert.deepEqual(view.pendingEffects, []);
assert.equal(view.rngSeed, 0);
assert.deepEqual(view.logs, real.logs.slice(-30));
// engine の SYNC_STATE を通しても手札のコスト・ログが変わらない（手札で働く効果・節約を二重にかけない）
{
    const synced = quiet(() => gameReducer(beforeView, { type: 'SYNC_STATE', payload: view }));
    assert.deepEqual(synced.logs, view.logs);
    for (const pid of ['p1', 'p2']) assert.deepEqual(synced.players[pid].hand.map(card => card.cost), real.players[pid].hand.map(card => card.cost));
    const knuckler = getCardDefinition('c_senka_knuckler');
    const snapshot = relay(real, { alias, handsVisible: true });
    snapshot.players.p1.board = [{ ...snapshot.players.p1.board[0], name: knuckler.name, alias: 'c900' }];
    const reduced = snapshot.players.p1.hand.length;
    snapshot.players.p1.hand = [...snapshot.players.p1.hand, { alias: 'c901', name: knuckler.name, cost: 5 }];
    const withSenka = spectatorView(snapshot);
    const after = quiet(() => gameReducer(view, { type: 'SYNC_STATE', payload: withSenka }));
    assert.equal(after.players.p1.hand[reduced].cost, 5, 'Knuckler cost is not reduced a second time');
}
// instanceId は全部ちがう（React の key・演出の対象がぶつからない）
const ids = ['p1', 'p2'].flatMap(pid => [...view.players[pid].hand, ...view.players[pid].board.filter(Boolean)].map(card => card.instanceId));
assert.equal(new Set(ids).size, ids.length, 'unique instance IDs');
console.log('PASS: spectatorView (hands shown): board, numbers, deck/graveyard counts, aliases carry over, no pending effects');

// 3) 手札を見せない部屋: 枚数分の裏のカードだけ。名前は 1 文字も入らない
{
    const hidden = spectatorView(relay(real, { alias, handsVisible: false }));
    for (const pid of ['p1', 'p2']) {
        const hand = hidden.players[pid].hand;
        assert.equal(hand.length, real.players[pid].hand.length);
        assert.ok(hand.every(isSpectatorHiddenCard));
        assert.ok(hand.every(card => card.name === '' && card.cost === 0));
        assert.equal(new Set(hand.map(card => card.instanceId)).size, hand.length);
    }
    const names = new Set(['p1', 'p2'].flatMap(pid => real.players[pid].hand.map(card => card.name)));
    const shown = JSON.stringify(['p1', 'p2'].map(pid => hidden.players[pid].hand));
    for (const name of names) assert.equal(shown.includes(name), false, name);
    assert.equal(view.players.p1.hand.some(isSpectatorHiddenCard), false);
    console.log('PASS: spectatorView (hands hidden): only face-down placeholders of the right count');
}

// 4) 壊れた・知らない値でも落ちない（定義に無い名前は名前だけのカード、別名が無いカードにも重ならない ID）
{
    const snapshot = relay(real, { alias, handsVisible: true });
    snapshot.players.p2.board = [
        { ...snapshot.players.p1.board[0], name: '存在しないカード', alias: undefined },
        { ...snapshot.players.p1.board[0], alias: undefined }
    ];
    snapshot.players.p2.hand = [{ alias: '', name: '謎', cost: 3 }, { alias: '', name: '', cost: 0 }];
    snapshot.players.p2.graveyard = ['存在しないカード'];
    snapshot.winnerId = 'p2';
    snapshot.activePlayerId = undefined;
    const odd = spectatorView(snapshot);
    const board = odd.players.p2.board.filter(Boolean);
    assert.equal(board[0].name, '存在しないカード');
    assert.equal(board[0].description, '');
    assert.notEqual(board[0].instanceId, board[1].instanceId);
    assert.equal(odd.players.p2.hand.length, 2);
    assert.equal(odd.players.p2.hand[0].name, '謎');
    assert.notEqual(odd.players.p2.hand[0].instanceId, odd.players.p2.hand[1].instanceId);
    assert.equal(odd.winnerId, 'p2');
    assert.equal(odd.phase, 'GAME_OVER');
    assert.equal(odd.activePlayerId, 'p1');
    console.log('PASS: spectatorView tolerates unknown names, missing aliases and missing turn owner');
}

// 5) ログ: 末尾 30 行の窓を重ねて、新しい行だけを足していく（行数の増加で演出を出す画面のため）
{
    const lines = Array.from({ length: 80 }, (_, i) => `行${i}`);
    const window = end => lines.slice(Math.max(0, end - 30), end);
    let merged = [];
    for (const end of [3, 3, 10, 35, 36, 60]) merged = mergeSpectatorLogs(merged, window(end));
    assert.deepEqual(merged, lines.slice(0, 60));
    // 同じ文が続いても、変わっていない写しでは増えない
    const repeated = ['A', 'B', 'A', 'B'];
    assert.deepEqual(mergeSpectatorLogs(repeated, repeated), repeated);
    assert.deepEqual(mergeSpectatorLogs(repeated, ['A', 'B', 'A', 'B', 'A']), [...repeated, 'A']);
    // 30 行を超えて進んだ（重なりが無い）時は全部足す
    assert.deepEqual(mergeSpectatorLogs(window(10), window(75)), [...lines.slice(0, 10), ...lines.slice(45, 75)]);
    assert.equal(mergeSpectatorLogs(Array(MAX_SPECTATOR_VIEW_LOGS).fill('x'), ['y']).length, MAX_SPECTATOR_VIEW_LOGS);
    console.log('PASS: spectator logs grow by the new lines only (overlap of the 30-line window)');
}

// 6) ログの通し番号: 300 行で配列の長さが止まっても、足した行の数は数え続ける（演出は長さでなく通し番号で新しい行を見る）
{
    let logs = [];
    let total = 0;
    for (let i = 0; i < MAX_SPECTATOR_VIEW_LOGS + 50; i += 10) {
        const latest = Array.from({ length: 10 }, (_, k) => `行${i + k}`);
        const step = appendSpectatorLogs(logs, latest);
        logs = step.logs;
        total += step.added;
        assert.equal(step.added, 10);
    }
    assert.equal(logs.length, MAX_SPECTATOR_VIEW_LOGS);
    assert.equal(total, MAX_SPECTATOR_VIEW_LOGS + 50);
    const again = appendSpectatorLogs(logs, logs.slice(-30));
    assert.equal(again.added, 0, 'an unchanged snapshot adds nothing');
    const more = appendSpectatorLogs(logs, [...logs.slice(-29), 'ネクロ']);
    assert.equal(more.added, 1);
    assert.equal(more.logs.at(-1), 'ネクロ');
    assert.equal(more.logs.length, MAX_SPECTATOR_VIEW_LOGS);
    console.log('PASS: spectator log total keeps counting after the 300-line cap');
}

// 7) 演出の待ち行列: 前の写しが描き終わるまで出さず、届いた順に出す
{
    const queue = new SpectatorFxQueue();
    assert.deepEqual(queue.push('a', 1, 0), [], 'waits for snapshot 1');
    assert.deepEqual(queue.push('b', 1, 0), []);
    assert.deepEqual(queue.push('c', 2, 0), []);
    assert.deepEqual(queue.release(1), ['a', 'b']);
    assert.deepEqual(queue.release(1), []);
    assert.deepEqual(queue.push('d', 2, 1), [], 'keeps the order behind c');
    assert.deepEqual(queue.release(3), ['c', 'd']);
    assert.deepEqual(queue.push('e', 3, 3), ['e'], 'already drawn: play now');
    assert.deepEqual(queue.push('f', 0, 3), ['f']);
    console.log('PASS: spectator fx wait for the snapshot before them and keep their order');
}

// 8) SET_HP デバフ抑制: 盤面上の SET_HP 減少だけが別名付き statFxEvents として届き、不正値・盤面外は除外される
{
    const st = quiet(() => initializeGame('ホスト', 'AJA', 'ゲスト', 'SENKA', 99));
    st.turnCount = 9;
    st.activePlayerId = 'p1';
    st.players.p1.pp = st.players.p1.maxPp = 10;
    const foe = { ...getCardDefinition('c_masasan'), instanceId: 'real_foe_1', currentAttack: 5, currentHealth: 5, maxHealth: 5, canAttack: false, hasEvolved: false, attacksMade: 0, turnPlayed: 1 };
    st.players.p2.board = [foe, null, null, null, null];
    const amandava = { ...getCardDefinition('c_amandava'), instanceId: 'real_amandava' };
    st.players.p1.hand = [amandava];
    const after = quiet(() => {
        let next = gameReducer(st, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: amandava.instanceId } });
        while (next.pendingEffects.length) {
            next = gameReducer(next, { type: 'RESOLVE_EFFECT', playerId: next.pendingEffects[0].sourcePlayerId, payload: {} });
        }
        return next;
    });
    assert.ok((after.statFxEvents ?? []).some(e => e.reason === 'SET_HP' && e.targetInstanceId === foe.instanceId && e.hpDelta < 0));
    const withGhost = {
        ...after,
        statFxEvents: [
            ...(after.statFxEvents ?? []),
            { seq: (after.statFxSeq ?? 0) + 1, targetPid: 'p2', targetInstanceId: 'ghost_not_on_board', atkDelta: 0, hpDelta: -3, reason: 'SET_HP' },
        ],
    };
    const setAlias = createSpectatorAliases();
    const rawSnap = JSON.parse(JSON.stringify(createSpectatorSnapshot(withGhost, 1, 'normal', true, { alias: setAlias, handsVisible: false })));
    assert.equal(rawSnap.setHpEvents.length, 1, 'only live board SET_HP events are exported');
    assert.equal(rawSnap.setHpEvents[0].target, rawSnap.players.p2.board[0].alias, 'uses matching board alias');
    // 不正別名・seq=0・盤面外 c999/seq=1000000・順不同/重複 seq をサニタイズで整理
    const validSeq = rawSnap.setHpEvents[0].seq;
    rawSnap.setHpEvents.push(
        { seq: 0, target: 'c1' },
        { seq: 5, target: 'bad_id' },
        { seq: -1, target: 'c2' },
        { seq: 1000000, target: 'c999' },
        { seq: validSeq, target: rawSnap.setHpEvents[0].target },
        { seq: Math.max(1, validSeq - 1), target: rawSnap.setHpEvents[0].target },
    );
    const cleaned = sanitizeSpectatorSnapshot(rawSnap);
    assert.equal(cleaned.setHpEvents.length, validSeq > 1 ? 2 : 1);
    assert.deepEqual(cleaned.setHpEvents.map(e => e.seq), validSeq > 1 ? [validSeq - 1, validSeq] : [validSeq], 'sorted and deduplicated');
    const viewed = spectatorView(cleaned);
    assert.equal(viewed.statFxEvents.length, cleaned.setHpEvents.length);
    assert.equal(viewed.statFxEvents.at(-1).reason, 'SET_HP');
    assert.equal(viewed.statFxEvents.at(-1).targetPid, 'p2', 'targetPid matches p2 board owner');
    assert.equal(viewed.statFxEvents.at(-1).targetInstanceId, viewed.players.p2.board[0].instanceId);
    assert.ok(viewed.statFxEvents.at(-1).hpDelta < 0);
    assert.equal(viewed.statFxSeq, validSeq);
    console.log('PASS: spectator SET_HP events use live board aliases and drop invalid/off-board entries');
}

// 9) 〈ゴッド〉あじゃ超進化無敵（immuneToEffects）が観戦スナップショット経由で保持され、不正値は無視される
{
    const st = quiet(() => initializeGame('ホスト', 'AJA', 'ゲスト', 'SENKA', 101));
    const god = { ...getCardDefinition('c_god_aja'), instanceId: 'real_god', currentAttack: 10, currentHealth: 10, maxHealth: 10, canAttack: true, hasEvolved: true, immuneToEffects: true, attacksMade: 0, turnPlayed: 7 };
    const normal = { ...getCardDefinition('c_yuki'), instanceId: 'real_norm', currentAttack: 2, currentHealth: 2, maxHealth: 2, canAttack: true, hasEvolved: false, attacksMade: 0, turnPlayed: 7 };
    st.players.p1.board = [god, normal, null, null, null];
    const snap = JSON.parse(JSON.stringify(createSpectatorSnapshot(st, 1, 'normal', true, { alias: createSpectatorAliases(), handsVisible: false })));
    assert.equal(snap.players.p1.board[0].immuneToEffects, true);
    assert.equal(snap.players.p1.board[1].immuneToEffects, undefined);
    snap.players.p1.board[1].immuneToEffects = 'yes';
    const cleaned = sanitizeSpectatorSnapshot(snap);
    const viewed = spectatorView(cleaned);
    assert.equal(viewed.players.p1.board[0].immuneToEffects, true, 'immuneToEffects preserved');
    assert.equal(viewed.players.p1.board[1].immuneToEffects, undefined, 'invalid immuneToEffects dropped');
    console.log('PASS: spectator preserves immuneToEffects boolean and drops invalid values');
}

// 10. baseAttack / baseHealth が未設定なら undefined のままにし、明示的な 0 は 0 で保つ
{
    const st = quiet(() => initializeGame('ホスト', 'AJA', 'ゲスト', 'SENKA', 102));
    const unset = { ...getCardDefinition('c_yuki'), instanceId: 'b1', currentAttack: 3, currentHealth: 1, maxHealth: 2, canAttack: true, hasEvolved: false, attacksMade: 0, turnPlayed: 1 };
    const zero = { ...getCardDefinition('c_yuki'), instanceId: 'b2', currentAttack: 0, currentHealth: 0, maxHealth: 2, baseAttack: 0, baseHealth: 0, canAttack: false, hasEvolved: false, attacksMade: 0, turnPlayed: 1 };
    delete unset.baseAttack;
    delete unset.baseHealth;
    st.players.p1.board = [unset, zero, null, null, null];
    const snap = JSON.parse(JSON.stringify(createSpectatorSnapshot(st, 1, 'normal', true, { alias: createSpectatorAliases(), handsVisible: false })));
    const cleaned = sanitizeSpectatorSnapshot(snap);
    const viewed = spectatorView(cleaned);
    assert.equal(viewed.players.p1.board[0].baseAttack, undefined, 'unset baseAttack must remain undefined');
    assert.equal(viewed.players.p1.board[0].baseHealth, undefined, 'unset baseHealth must remain undefined');
    assert.equal(viewed.players.p1.board[1].baseAttack, 0, 'explicit 0 baseAttack preserved');
    assert.equal(viewed.players.p1.board[1].baseHealth, 0, 'explicit 0 baseHealth preserved');
    console.log('PASS: spectator preserves undefined vs 0 for baseAttack and baseHealth');
}

// 11. leaderFrame は有効IDのみ保持し、不正値は落とす
{
    const st = quiet(() => initializeGame('ホスト', 'SENKA', 'ゲスト', 'AJA', 103));
    const snap = JSON.parse(JSON.stringify(createSpectatorSnapshot(st, 1, 'normal', true, {
        alias: createSpectatorAliases(), handsVisible: false, frames: { p1: 'b', p2: 'c' }
    })));
    assert.equal(snap.players.p1.leaderFrame, 'b');
    assert.equal(snap.players.p2.leaderFrame, 'c');
    snap.players.p2.leaderFrame = 'hack';
    const cleaned = sanitizeSpectatorSnapshot(snap);
    assert.equal(cleaned.players.p1.leaderFrame, 'b', 'valid leaderFrame preserved');
    assert.equal(cleaned.players.p2.leaderFrame, undefined, 'invalid leaderFrame dropped');
    console.log('PASS: spectator preserves valid leaderFrame and drops invalid values');
}

console.log('check-spectator-view PASS');
