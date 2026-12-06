import assert from 'node:assert/strict';
import { countSpectators, MAX_SPECTATORS, placeSpectator, SPECTATOR_FANOUT } from '../src/network/spectatorTree.ts';
import { createSpectatorSnapshot } from '../src/network/spectatorSnapshot.ts';
import { gameReducer, initializeGame } from '../src/core/engine.ts';

const tree = new Map();
const branches = () => Array.from(tree, ([peerId, children]) => ({ peerId, size: 1 + children.length }));

function join(id) {
    const route = placeSpectator(0, branches());
    if (route.kind === 'accept') {
        tree.set(id, []);
        return true;
    }
    if (route.kind === 'full') return false;

    for (const peer of route.candidates) {
        const children = tree.get(peer);
        if (placeSpectator(1, children.map(peerId => ({ peerId, size: 1 }))).kind === 'accept') {
            children.push(id);
            return true;
        }
    }
    return false;
}

assert.equal(MAX_SPECTATORS, 20);
for (let i = 0; i < MAX_SPECTATORS; i++) assert.equal(join(`viewer-${i}`), true);
assert.equal(tree.size, SPECTATOR_FANOUT);
for (const children of tree.values()) assert.equal(children.length, SPECTATOR_FANOUT);
assert.equal(countSpectators(branches()), 20);
assert.equal(placeSpectator(0, branches()).kind, 'full');
assert.equal(join('overflow'), false);
assert.deepEqual(placeSpectator(2, []), { kind: 'redirect', candidates: [] });

const orphaned = tree.get('viewer-0');
tree.delete('viewer-0');
assert.equal(countSpectators(branches()), 15);
for (const id of orphaned) assert.equal(join(id), true);
assert.equal(countSpectators(branches()), 19);
assert.equal(join('replacement'), true);
assert.equal(countSpectators(branches()), 20);
assert.equal(join('overflow'), false);

const privateCard = { id: 'PRIVATE_CARD_MARKER', name: '非公開カード', instanceId: 'PRIVATE_INSTANCE_MARKER' };
const publicFollower = {
    ...privateCard, id: 'sample_follower', name: '盤面のフォロワー', type: 'FOLLOWER',
    cost: 3, attack: 3, health: 4, imageUrl: '/cards/sample_follower.png',
    currentAttack: 4, currentHealth: 2, maxHealth: 4,
    hasEvolved: true, passiveAbilities: ['WARD']
};
const player = {
    name: 'ホスト', class: 'SENKA', hp: 18, maxHp: 20, pp: 3, maxPp: 5, sep: 1,
    board: [publicFollower, null, null, null, null],
    hand: [privateCard], deck: [privateCard, privateCard],
    graveyard: [{ ...privateCard, name: '公開済みのカード' }]
};
const state = {
    phase: 'GAME_OVER', turnCount: 5, activePlayerId: 'p2', firstPlayerId: 'p1', winnerId: 'p1',
    players: { p1: player, p2: { ...player, name: 'ゲスト', class: 'AJA' } },
    logs: ['PRIVATE_LOG_MARKER'], pendingEffects: [{ sourceCard: privateCard }],
    rngSeed: 987654321, lastHash: 'PRIVATE_HASH_MARKER'
};
const snapshot = createSpectatorSnapshot(state, 2, 'surrender');
const wire = JSON.stringify(snapshot);
for (const marker of ['PRIVATE_', 'rngSeed', '987654321', 'lastHash', 'logs', 'pendingEffects', '"hand":', '"deck":']) {
    assert.equal(wire.includes(marker), false, marker);
}
for (const side of Object.values(snapshot.players)) {
    assert.equal(side.handCount, 1);
    assert.equal(side.deckCount, 2);
    assert.equal(side.hp, 18);
    assert.equal(side.pp, 3);
    assert.equal(side.board[0].currentAttack, 4);
    assert.deepEqual(side.graveyard, ['公開済みのカード']);
}
assert.equal(snapshot.round, 2);
assert.equal(snapshot.winnerId, 'p1');
assert.equal(snapshot.reason, 'surrender');
assert.equal(state.players.p1.hand[0], privateCard);

const originalLog = console.log;
try {
    console.log = () => {};
    let real = initializeGame('ホスト', 'AJA', 'ゲスト', 'SENKA', 12345);
    const host = real.players.p1;
    host.pp = host.maxPp = 10;
    const deck = [...host.hand, ...host.deck];
    const cats = deck.find(card => card.name === '茶トラ');
    const follower = deck.find(card => card.type === 'FOLLOWER' && card.cost <= 4);
    assert.ok(cats && follower);
    host.hand = [cats, follower];
    real = gameReducer(real, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: cats.instanceId } });
    while (real.pendingEffects.length) {
        real = gameReducer(real, { type: 'RESOLVE_EFFECT', playerId: real.pendingEffects[0].sourcePlayerId, payload: {} });
    }
    const token = real.players.p1.hand.find(card => card.id.startsWith('token_') && card.type === 'FOLLOWER');
    assert.ok(token, 'The engine generated a follower with a seeded runtime ID');
    for (const card of [follower, token]) {
        const cardIndex = real.players.p1.hand.findIndex(entry => entry.instanceId === card.instanceId);
        real = gameReducer(real, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex, instanceId: card.instanceId } });
    }
    const publicState = createSpectatorSnapshot(real, 1, 'normal');
    const encoded = JSON.stringify(publicState);
    for (const card of [follower, token]) {
        assert.equal(encoded.includes(card.id), false, card.id);
        assert.equal(encoded.includes(card.instanceId), false, card.instanceId);
        assert.ok(publicState.players.p1.board.some(entry => entry?.id === card.name), card.name);
    }
} finally {
    console.log = originalLog;
}

const initialPlayer = { ...player, board: Array(5).fill(null), graveyard: [] };
const busyPlayer = { ...player, board: Array(5).fill(publicFollower), graveyard: Array(30).fill({ name: '公開済みのカード' }) };
const measure = (p1, p2) => Buffer.byteLength(JSON.stringify(createSpectatorSnapshot({
    ...state, phase: 'MAIN', winnerId: undefined, players: { p1, p2 }
}, 1, 'normal')), 'utf8');

console.log('PASS: 20 viewers, full room, depth limit, relay departure and reconnection, public snapshot');
console.log(`Snapshot JSON (UTF-8): empty boards ${measure(initialPlayer, initialPlayer)} bytes, ` +
    `two followers ${Buffer.byteLength(wire, 'utf8')} bytes, ten followers and 60 graveyard cards ${measure(busyPlayer, busyPlayer)} bytes`);

// G4: a relay's snapshot is clamped and image paths are restricted before forwarding
{
    const { sanitizeSpectatorSnapshot, safeImagePath } = await import('../src/network/spectatorSnapshot.ts');
    for (const ok of ['/cards/a.png', '/x']) assert.equal(safeImagePath(ok), ok);
    for (const bad of ['//evil.example/a.png', 'http://evil.example/a.png', 'https://x/a.png', 'javascript:alert(1)', 'cards/a.png', '/' + String.fromCharCode(92) + 'evil', 7, undefined]) {
        assert.equal(safeImagePath(bad), undefined, String(bad));
    }
    const evil = JSON.parse(JSON.stringify(createSpectatorSnapshot(state, 1, 'normal')));
    evil.players.p1.handCount = 1e9;
    evil.players.p2.handCount = -5;
    evil.players.p1.deckCount = NaN;
    evil.players.p1.board = Array(50).fill({ ...publicFollower, imageUrl: '//evil.example/x.png', evolvedImageUrl: '/cards/ok.png' });
    const clean = sanitizeSpectatorSnapshot(evil);
    assert.equal(clean.players.p1.handCount, 20);
    assert.equal(clean.players.p2.handCount, 0);
    assert.equal(clean.players.p1.deckCount, 0);
    assert.equal(clean.players.p1.board.length, 5);
    assert.equal(clean.players.p1.board[0].imageUrl, undefined);
    assert.equal(clean.players.p1.board[0].evolvedImageUrl, '/cards/ok.png');
    assert.equal(sanitizeSpectatorSnapshot({ players: { p1: {}, p2: {} } }), undefined);
    assert.equal(sanitizeSpectatorSnapshot(null), undefined);
    console.log('PASS: snapshot sanitizing (counts, board size, image paths)');
}

// R8: a follower behind an empty slot must not be cut off ([null, a, b, c, d, e] shows all five)
{
    const { sanitizeSpectatorSnapshot } = await import('../src/network/spectatorSnapshot.ts');
    const names = ['a', 'b', 'c', 'd', 'e'];
    const gapped = { ...player, board: [null, ...names.map(name => ({ ...publicFollower, name }))] };
    const made = createSpectatorSnapshot({ ...state, players: { p1: gapped, p2: gapped } }, 1, 'normal');
    assert.deepEqual(made.players.p1.board.map(card => card?.name), names);
    const relayed = JSON.parse(JSON.stringify(made));
    relayed.players.p2.board = [null, ...relayed.players.p2.board];
    const clean = sanitizeSpectatorSnapshot(relayed);
    assert.deepEqual(clean.players.p1.board.map(card => card?.name), names);
    assert.deepEqual(clean.players.p2.board.map(card => card?.name), names);
    console.log('PASS: board with an empty slot before five followers keeps all five');
}

// つぶまる: クラス・コンボ数・リーダー効果（ID だけ）が観戦者まで届き、中継の写しでは値を抑える
{
    const { sanitizeSpectatorSnapshot } = await import('../src/network/spectatorSnapshot.ts');
    const tsubumaru = {
        ...player, class: 'TSUBUMARU', comboCount: 3,
        leaderEffects: [{ id: 'hamuchan_storm', description: 'PRIVATE_DESCRIPTION_MARKER' }]
    };
    const made = createSpectatorSnapshot({ ...state, players: { p1: tsubumaru, p2: player } }, 1, 'normal');
    assert.equal(JSON.stringify(made).includes('PRIVATE_DESCRIPTION_MARKER'), false);
    const clean = sanitizeSpectatorSnapshot(JSON.parse(JSON.stringify(made)));
    assert.equal(clean.players.p1.class, 'TSUBUMARU');
    assert.equal(clean.players.p1.comboCount, 3);
    assert.deepEqual(clean.players.p1.leaderEffects, ['hamuchan_storm']);
    assert.equal(clean.players.p2.comboCount, 0);
    assert.deepEqual(clean.players.p2.leaderEffects, []);
    const evil = JSON.parse(JSON.stringify(made));
    evil.players.p1.comboCount = 1e9;
    evil.players.p1.leaderEffects = Array(50).fill('x'.repeat(500));
    const clamped = sanitizeSpectatorSnapshot(evil);
    assert.equal(clamped.players.p1.comboCount, 99);
    assert.equal(clamped.players.p1.leaderEffects.length, 8);
    assert.equal(clamped.players.p1.leaderEffects[0].length, 40);
    console.log('PASS: TSUBUMARU class, combo count and leader effects reach spectators (clamped)');
}
