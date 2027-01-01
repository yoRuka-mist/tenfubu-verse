// 先行入力（予約）と、ターン終了の確認の計算の確かめ
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const bundle = await build({
    stdin: { contents: "export * from './src/core/engine.ts'; export * from './src/core/inputQueue.ts';", resolveDir: fileURLToPath(new URL('..', import.meta.url)) },
    bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent',
});
const { addReservation, canAimLater, canReserveAttack, canReservePlay, dropReservations, leftToDo, getCardDefinition, initializeGame } = await import(
    'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

const TURN = 7;
const plain = getCardDefinition('c_dog');
const unit = (instanceId, extra = {}) => ({ ...plain, triggers: [], instanceId, attack: 3, health: 3, currentAttack: 3, currentHealth: 3, maxHealth: 3, canAttack: true, attacksMade: 0, turnPlayed: 1, passiveAbilities: [], ...extra });
const hand = (instanceId, cost, extra = {}) => ({ ...plain, triggers: [], triggerAbilities: undefined, instanceId, cost, ...extra });
const setup = ({ mine = [], foes = [], cards = [], pp = 10 }) => {
    const s = structuredClone(initializeGame('A', 'SENKA', 'B', 'AJA', 1234, true));
    Object.assign(s, { phase: 'MAIN', turnCount: TURN, activePlayerId: 'p1', firstPlayerId: 'p1', pendingEffects: [], winnerId: undefined });
    Object.assign(s.players.p1, { board: mine, hand: cards, pp, maxPp: 10 });
    s.players.p2.board = foes;
    return s;
};
const still = { played: [], attacked: [] };
const attack = (cardId, targetId = null) => ({ kind: 'ATTACK', cardId, targetId });
const play = cardId => ({ kind: 'PLAY', cardId, x: 0, y: 0 });
const evolve = cardId => ({ kind: 'EVOLVE', cardId, useSep: false });
const end = { kind: 'END_TURN' };

// 列: 順番どおり・ターン終了はいつも最後・同じフォロワーは狙い直し（[ダブル] は 2 回まで）
{
    const s = setup({ mine: [unit('a'), unit('b'), unit('d', { passiveAbilities: ['DOUBLE_ATTACK'] })], foes: [unit('x'), unit('y')] });
    const add = (queue, next) => addReservation(queue, next, s, 'p1', still);
    let q = add(add(add([], attack('a', 'x')), end), attack('b'));
    assert.deepEqual(q, [attack('a', 'x'), attack('b'), end]);
    q = add(q, attack('a', 'y'));
    assert.deepEqual(q, [attack('b'), attack('a', 'y'), end], '狙い直しは置き換え');
    assert.deepEqual(add(add(add([], attack('d', 'x')), attack('d', 'y')), attack('d')), [attack('d', 'x'), attack('d')], '[ダブル] は 2 回まで');
    assert.deepEqual(add(add([], evolve('a')), evolve('b')), [evolve('b')], '進化は 1 つだけ');
    assert.deepEqual(add([end], end), [end]);
    assert.deepEqual(dropReservations([evolve('a'), attack('a'), attack('b'), end], 'a'), [attack('b'), end]);
}
// 攻撃: 召喚したターンでも、進化の途中なら相手フォロワーへ予約できる（リーダーは不可・疾走は可）
{
    const fresh = unit('a', { canAttack: false, turnPlayed: TURN });
    const s = setup({ mine: [fresh, unit('done', { attacksMade: 1, canAttack: false })], foes: [unit('x'), unit('h', { passiveAbilities: ['STEALTH'] })] });
    assert.equal(canAimLater(fresh, [], still), false);
    const evolving = { ...still, evolving: 'a' };
    assert.equal(canReserveAttack(s, 'p1', fresh, 'x', [], evolving), true);
    assert.equal(canReserveAttack(s, 'p1', fresh, 'x', [evolve('a')], still), true);
    assert.equal(canReserveAttack(s, 'p1', fresh, null, [], evolving), false);
    assert.equal(canReserveAttack(s, 'p1', fresh, 'h', [], evolving), false, '隠密');
    assert.equal(canReserveAttack(s, 'p1', fresh, 'none', [], evolving), false);
    assert.equal(canReserveAttack(s, 'p1', { ...fresh, canAttack: true, passiveAbilities: ['STORM'] }, null, [], evolving), true);
    assert.equal(canAimLater(s.players.p1.board[1], [], { ...still, evolving: 'done' }), false, '攻撃済みは進化しても不可');
    // 守護が居ても予約はできる（先の攻撃で居なくなるかもしれない）
    const ward = setup({ mine: [unit('a')], foes: [unit('w', { passiveAbilities: ['WARD'] })] });
    assert.equal(canReserveAttack(ward, 'p1', ward.players.p1.board[0], null, [], still), true);
}
// 使用: 先に出す分のコストと場の空きを引く
{
    const s = setup({ cards: [hand('c1', 4), hand('c2', 4), hand('c3', 4)] });
    const [c1, c2, c3] = s.players.p1.hand;
    assert.equal(canReservePlay(s, 'p1', c1, [], still), true);
    assert.equal(canReservePlay(s, 'p1', c1, [play('c1')], still), false, '同じカードは 1 回');
    assert.equal(canReservePlay(s, 'p1', c2, [play('c1')], still), true);
    assert.equal(canReservePlay(s, 'p1', c3, [play('c1'), play('c2')], still), false, 'PP が足りない');
    assert.equal(canReservePlay(s, 'p1', c3, [play('c2')], { ...still, played: ['c1'] }), false, '出している途中の分も引く');
    const full = setup({ mine: ['a', 'b', 'c', 'd'].map(id => unit(id)), cards: [hand('c1', 1), hand('c2', 1)] });
    assert.equal(canReservePlay(full, 'p1', full.players.p1.hand[1], [play('c1')], still), false, '場がいっぱい');
}
// 残っている事: 予約した分・攻撃力 0・狙える相手が居ない分は数えない
{
    const s = setup({ mine: [unit('a')], foes: [unit('x')], cards: [hand('c1', 4)], pp: 4 });
    assert.deepEqual(leftToDo(s, 'p1', [], still), { attack: true, play: true });
    assert.deepEqual(leftToDo(s, 'p1', [attack('a')], still), { attack: false, play: true });
    assert.deepEqual(leftToDo(s, 'p1', [attack('a'), play('c1')], still), { attack: false, play: false });
    assert.deepEqual(leftToDo(s, 'p1', [], { played: ['c1'], attacked: ['a'] }), { attack: false, play: false }, '送った分');
    const rush = { canAttack: true, turnPlayed: TURN, passiveAbilities: ['RUSH'] };
    assert.equal(leftToDo(setup({ mine: [unit('a', rush)] }), 'p1', [], still).attack, false, '突進は相手フォロワーが居ないと攻撃できない');
    assert.equal(leftToDo(setup({ mine: [unit('a', rush)], foes: [unit('x')] }), 'p1', [], still).attack, true);
    assert.equal(leftToDo(setup({ mine: [unit('a', { currentAttack: 0 })] }), 'p1', [], still).attack, false);
    assert.equal(leftToDo(setup({ mine: [unit('a', { canAttack: false, turnPlayed: TURN })], foes: [unit('x')] }), 'p1', [], { ...still, evolving: 'a' }).attack, true, '進化の途中');
    assert.equal(leftToDo(setup({ cards: [hand('c1', 5)], pp: 4 }), 'p1', [], still).play, false);
}
console.log('check-input-queue: OK');
