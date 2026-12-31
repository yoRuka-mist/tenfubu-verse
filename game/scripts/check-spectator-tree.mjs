import assert from 'node:assert/strict';
import { countSpectators, MAX_SPECTATORS, placeSpectator, SPECTATOR_FANOUT, SPECTATOR_PROTOCOL, spectatorProtocolOf } from '../src/network/spectatorTree.ts';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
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
    cost: 3, attack: 3, health: 4, imageUrl: '/cards/sample_follower.webp',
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
    logs: ['ホスト は 非公開カード を手札に加えた'], pendingEffects: [{ sourceCard: privateCard }],
    rngSeed: 987654321, lastHash: 'PRIVATE_HASH_MARKER'
};
const snapshot = createSpectatorSnapshot(state, 2, 'surrender');
const wire = JSON.stringify(snapshot);
for (const marker of ['PRIVATE_', 'rngSeed', '987654321', 'lastHash', 'pendingEffects', '"hand":', '"deck":', '非公開カード']) {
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
assert.deepEqual(snapshot.logs, ['ホスト はカードを手札に加えた']);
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
        assert.ok(publicState.players.p1.board.some(entry => entry?.name === card.name), card.name);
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
    for (const ok of ['/cards/a.webp', '/x']) assert.equal(safeImagePath(ok), ok);
    for (const bad of ['//evil.example/a.png', 'http://evil.example/a.png', 'https://x/a.png', 'javascript:alert(1)', 'cards/a.webp', '/' + String.fromCharCode(92) + 'evil', 7, undefined]) {
        assert.equal(safeImagePath(bad), undefined, String(bad));
    }
    const evil = JSON.parse(JSON.stringify(createSpectatorSnapshot(state, 1, 'normal')));
    evil.players.p1.handCount = 1e9;
    evil.players.p2.handCount = -5;
    evil.players.p1.deckCount = NaN;
    evil.players.p1.board = Array(50).fill({ ...publicFollower, imageUrl: '//evil.example/x.png', evolvedImageUrl: '/cards/ok.webp' });
    const clean = sanitizeSpectatorSnapshot(evil);
    assert.equal(clean.players.p1.handCount, 20);
    assert.equal(clean.players.p2.handCount, 0);
    assert.equal(clean.players.p1.deckCount, 0);
    assert.equal(clean.players.p1.board.length, 5);
    assert.equal(clean.players.p1.board[0].imageUrl, undefined);
    assert.equal(clean.players.p1.board[0].evolvedImageUrl, '/cards/ok.webp');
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

// つぶまる: クラス・コンボ数・ハムチャン累計・リーダー効果（ID だけ）が観戦者まで届き、中継の写しでは値を抑える
{
    const { sanitizeSpectatorSnapshot } = await import('../src/network/spectatorSnapshot.ts');
    const { spectatorView } = await import('../src/network/spectatorView.ts');
    const tsubumaru = {
        ...player, class: 'TSUBUMARU', comboCount: 3, hamuchanSummonedCount: 10,
        leaderEffects: [{ id: 'hamuchan_storm', description: 'PRIVATE_DESCRIPTION_MARKER' }, { id: 'hamuchan_atk_10', description: 'PRIVATE_DESCRIPTION_MARKER_2' }]
    };
    const made = createSpectatorSnapshot({ ...state, players: { p1: tsubumaru, p2: player } }, 1, 'normal');
    assert.equal(JSON.stringify(made).includes('PRIVATE_DESCRIPTION_MARKER'), false);
    const clean = sanitizeSpectatorSnapshot(JSON.parse(JSON.stringify(made)));
    assert.equal(clean.players.p1.class, 'TSUBUMARU');
    assert.equal(clean.players.p1.comboCount, 3);
    assert.equal(clean.players.p1.hamuchanSummonedCount, 10);
    assert.deepEqual(clean.players.p1.leaderEffects, ['hamuchan_storm', 'hamuchan_atk_10']);
    assert.equal(clean.players.p2.comboCount, 0);
    assert.equal(clean.players.p2.hamuchanSummonedCount, 0);
    assert.deepEqual(clean.players.p2.leaderEffects, []);
    assert.equal(spectatorView(clean).players.p1.hamuchanSummonedCount, 10);
    const evil = JSON.parse(JSON.stringify(made));
    evil.players.p1.comboCount = 1e9;
    evil.players.p1.hamuchanSummonedCount = 1e9;
    evil.players.p1.leaderEffects = Array(50).fill('x'.repeat(500));
    const clamped = sanitizeSpectatorSnapshot(evil);
    assert.equal(clamped.players.p1.comboCount, 99);
    assert.equal(clamped.players.p1.hamuchanSummonedCount, 999);
    assert.equal(clamped.players.p1.leaderEffects.length, 8);
    assert.equal(clamped.players.p1.leaderEffects[0].length, 40);
    console.log('PASS: TSUBUMARU class, combo count, hamuchan count and leader effects reach spectators (clamped)');
}

// 便1: 写し v2（別名・手札・ログ）と演出の出来事（SPECTATE_FX）
{
    const {
        createSpectatorAliases, createSpectatorFx, createSpectatorFxGate, sanitizeSpectatorFx, sanitizeSpectatorSnapshot,
        redactHandLog, MAX_SPECTATOR_FX_PER_SECOND
    } = await import('../src/network/spectatorSnapshot.ts');
    const SEED = 424242;
    const quiet = console.log;
    console.log = () => {};
    let game;
    let beforePlay;
    let played;
    const alias = createSpectatorAliases();
    try {
        game = initializeGame('ホスト', 'AJA', 'ゲスト', 'SENKA', SEED);
        const host = game.players.p1;
        host.pp = host.maxPp = 10;
        const deck = [...host.hand, ...host.deck];
        const cats = deck.find(card => card.name === '茶トラ');
        const follower = deck.find(card => card !== cats && card.type === 'FOLLOWER' && card.cost <= 4);
        host.hand = [cats, follower];
        host.deck = deck.filter(card => card !== cats && card !== follower);
        game = gameReducer(game, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: cats.instanceId } });
        while (game.pendingEffects.length) {
            game = gameReducer(game, { type: 'RESOLVE_EFFECT', playerId: game.pendingEffects[0].sourcePlayerId, payload: {} });
        }
        // 手札を見せる部屋: 手札に居る時から別名を振る
        beforePlay = createSpectatorSnapshot(game, 1, 'normal', true, { alias, handsVisible: true });
        played = follower;
        const cardIndex = game.players.p1.hand.findIndex(card => card.instanceId === follower.instanceId);
        game = gameReducer(game, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex, instanceId: follower.instanceId } });
    } finally {
        console.log = quiet;
    }
    assert.ok(game.logs.some(line => / は .+ を手札に加えた/.test(line)), 'the engine logged the name of a card added to the hand');

    const secrets = new Set();
    for (const side of Object.values(game.players)) {
        for (const card of [...side.hand, ...side.deck, ...side.graveyard, ...side.board]) {
            if (!card) continue;
            if (card.instanceId) secrets.add(card.instanceId);
            if (card.id && card.id !== card.name && !/^c_/.test(card.id)) secrets.add(card.id);
        }
    }
    assert.ok([...secrets].some(id => id.startsWith('token_')), 'a seeded token ID exists in the real state');
    const assertNoSecrets = (wire, label) => {
        for (const marker of ['PRIVATE_', 'rngSeed', String(SEED), 'lastHash', 'pendingEffects', 'netOutbox', '"deck":']) {
            assert.equal(wire.includes(marker), false, `${label}: ${marker}`);
        }
        assert.equal(/_c\d/.test(wire), false, `${label}: deck position pattern`);
        for (const id of secrets) assert.equal(wire.includes(`"${id}"`), false, `${label}: ${id}`);
    };

    const shown = createSpectatorSnapshot(game, 1, 'normal', true, { alias, handsVisible: true });
    const hidden = createSpectatorSnapshot(game, 1, 'normal', true, { handsVisible: false });
    const shownWire = JSON.stringify(shown);
    const hiddenWire = JSON.stringify(hidden);
    assertNoSecrets(shownWire, 'hands shown');
    assertNoSecrets(hiddenWire, 'hands hidden');
    assertNoSecrets(JSON.stringify(beforePlay), 'before play');

    // オフ: 手札の中身も別名も無く、ログから手札のカード名が消える
    assert.equal(hidden.v, 2);
    assert.equal(hidden.handsVisible, false);
    assert.equal(hiddenWire.includes('"hand":'), false);
    assert.equal(hidden.players.p1.handCount, game.players.p1.hand.length);
    assert.ok(hidden.logs.length > 0 && hidden.logs.length <= 30);
    assert.equal(hidden.logs.some(line => / は .+ を手札に加えた/.test(line)), false, 'hidden logs keep no hand card names');
    assert.ok(hidden.logs.some(line => line === 'ホスト はカードを手札に加えた'));
    for (const card of game.players.p1.hand) {
        if (!game.players.p1.board.some(entry => entry?.name === card.name)) {
            assert.equal(hiddenWire.includes(card.name), false, `hidden hand card ${card.name}`);
        }
    }
    assert.equal(redactHandLog('ホスト は 茶トラ を手札に加えた（コスト-1）'), 'ホスト はカードを手札に加えた');
    assert.equal(redactHandLog('茶トラ のコストが2下がった（手札で働く）'), null, 'hand-effect lines are dropped');
    // 手札で働く効果の行は丸ごと消し、消してから末尾 30 行を取る（範囲がずれない）。見せる部屋では残す
    {
        const base = Array.from({ length: 40 }, (_, i) => `行${i}`);
        const withHandEffect = [...base.slice(0, 35), '茶トラ のコストが2下がった（手札で働く）', ...base.slice(35)];
        const hiddenLogs = createSpectatorSnapshot({ ...game, logs: withHandEffect }, 1, 'normal', true, { handsVisible: false }).logs;
        const plainLogs = createSpectatorSnapshot({ ...game, logs: base }, 1, 'normal', true, { handsVisible: false }).logs;
        assert.deepEqual(hiddenLogs, plainLogs, 'dropping the line does not shift the 30-line window');
        assert.equal(hiddenLogs.length, 30);
        assert.equal(JSON.stringify(hiddenLogs).includes('手札で働く'), false);
        const shownLogs = createSpectatorSnapshot({ ...game, logs: withHandEffect }, 1, 'normal', true, { handsVisible: true }).logs;
        assert.ok(shownLogs.includes('茶トラ のコストが2下がった（手札で働く）'), 'shown rooms keep the line');
    }
    assert.equal(redactHandLog('ゲスト のターン'), 'ゲスト のターン');

    // オン: 両方の手札の名前が届き、手札 → 盤面で別名が変わらない
    assert.equal(shown.handsVisible, true);
    assert.deepEqual(shown.players.p1.hand.map(card => card.name), game.players.p1.hand.map(card => card.name));
    assert.deepEqual(shown.players.p2.hand.map(card => card.name), game.players.p2.hand.map(card => card.name));
    assert.ok(shown.players.p1.hand.every(card => /^c\d+$/.test(card.alias)));
    const handAlias = beforePlay.players.p1.hand.find(card => card.name === played.name).alias;
    const boardCard = shown.players.p1.board.find(card => card.name === played.name);
    assert.equal(boardCard.alias, handAlias, 'hand -> board keeps the alias');
    assert.equal(typeof boardCard.canAttack, 'boolean');
    assert.equal(boardCard.turnPlayed, game.turnCount);
    assert.ok(shown.logs.some(line => / は .+ を手札に加えた/.test(line)), 'shown logs keep the names');
    for (const key of ['evolutionsUsed', 'canEvolveThisTurn', 'extraPpUsedEarly', 'extraPpUsedLate']) {
        assert.ok(key in shown.players.p1, key);
    }

    // 写しの sanitize: 往復で中身が保たれ、2 回目は変わらない
    const relayed = sanitizeSpectatorSnapshot(JSON.parse(shownWire));
    assert.equal(relayed.v, 2);
    assert.equal(relayed.handsVisible, true);
    assert.deepEqual(relayed.players.p1.hand, shown.players.p1.hand);
    assert.deepEqual(relayed.players.p1.board.map(card => card.alias), shown.players.p1.board.map(card => card.alias));
    assert.deepEqual(relayed.logs, shown.logs);
    assert.equal(JSON.stringify(sanitizeSpectatorSnapshot(JSON.parse(JSON.stringify(relayed)))), JSON.stringify(relayed));
    assert.equal(sanitizeSpectatorSnapshot(JSON.parse(hiddenWire)).players.p1.hand, undefined);

    // 壊れた入力の丸め
    const evil = JSON.parse(shownWire);
    evil.v = 1e9;
    evil.players.p1.hand = Array(50).fill({ alias: '../x', name: 'あ'.repeat(500), cost: -3, instanceId: 'PRIVATE_X' });
    evil.players.p2.hand = 'nope';
    evil.players.p1.board[0].alias = 'token_1_2';
    evil.players.p1.board[0].attacksMade = 1e9;
    evil.logs = [...Array(100).fill('ロ'.repeat(500)), 7, null];
    const clamped = sanitizeSpectatorSnapshot(evil);
    assert.equal(clamped.v, 99);
    assert.equal(clamped.players.p1.hand.length, 20);
    assert.deepEqual(clamped.players.p1.hand[0], { alias: '', name: 'あ'.repeat(40), cost: 0 });
    assert.equal(clamped.players.p2.hand, undefined);
    assert.equal(clamped.players.p1.board[0].alias, undefined);
    assert.equal(clamped.players.p1.board[0].attacksMade, 9);
    assert.equal(clamped.logs.length, 30);
    assert.ok(clamped.logs.every(line => line.length === 120));
    assert.equal(JSON.stringify(clamped).includes('PRIVATE_'), false);
    const sneaky = JSON.parse(shownWire);
    sneaky.handsVisible = false;
    assert.equal(sanitizeSpectatorSnapshot(sneaky).players.p1.hand, undefined, 'a hidden room never forwards hands');
    console.log('PASS: snapshot v2 (aliases, hands shown/hidden, redacted logs, no seed or real IDs, sanitize round trip and clamps)');

    // 出来事: 本物の ID は別名に置き換わり、表と同じ別名を指す
    const attacker = game.players.p1.board.find(Boolean);
    const sources = [
        { kind: 'attack', pid: 'p1', attackerInstanceId: attacker.instanceId, targetIsLeader: true, effectType: 'SLASH', power: 3, counterEffectType: null },
        { kind: 'play', pid: 'p1', card: game.players.p1.hand[0], targetBoardIndex: 2 },
        { kind: 'evolve', pid: 'p1', instanceId: attacker.instanceId, useSep: true },
        { kind: 'effect', effectType: 'BUFF', targetPid: 'p1', targetIndex: 0, targetInstanceId: attacker.instanceId, buff: { atk: 2, hp: -1 } },
        { kind: 'effect', effectType: 'HEAL', targetPid: 'p2' }
    ];
    const fxs = sources.map(source => createSpectatorFx(source, alias));
    const fxWire = JSON.stringify(fxs);
    assertNoSecrets(fxWire, 'fx');
    assert.equal(fxs[0].attacker, shown.players.p1.board.find(card => card.name === attacker.name).alias);
    assert.equal(fxs[1].card.alias, shown.players.p1.hand[0].alias);
    assert.equal(fxs[2].card, fxs[0].attacker);
    assert.deepEqual(fxs[3].buff, { atk: 2, hp: -1 });
    assert.equal(fxs[4].targetIndex, -1);
    for (const fx of fxs) assert.equal(JSON.stringify(sanitizeSpectatorFx(JSON.parse(JSON.stringify(fx)))), JSON.stringify(fx));
    // 送れない物は作らない
    assert.equal(createSpectatorFx({ kind: 'attack', pid: 'p1', targetIsLeader: true, power: 1 }, alias), undefined);
    assert.equal(createSpectatorFx({ kind: 'attack', pid: 'p1', attackerInstanceId: attacker.instanceId, targetIsLeader: false, power: 1 }, alias), undefined);
    assert.equal(createSpectatorFx({ kind: 'effect', effectType: 'NUKE', targetPid: 'p1' }, alias), undefined);
    assert.equal(createSpectatorFx({ kind: 'effect', effectType: 'HEAL', targetPid: '' }, alias), undefined);

    // FX の sanitize: pid・種類・効果の種類は許可リスト、別名は c+数字、数は丸める
    for (const bad of [
        null, 'x', { kind: 'boom' }, { kind: 'attack', pid: 'p3', attacker: 'c1', targetIsLeader: true },
        { kind: 'attack', pid: 'p1', attacker: 'token_9', targetIsLeader: true },
        { kind: 'attack', pid: 'p1', attacker: 'c1', targetIsLeader: false },
        { kind: 'evolve', pid: 'p2', card: 'c1234567' },
        { kind: 'effect', effectType: 'EVIL', targetPid: 'p1' },
        { kind: 'play', pid: 'p1', card: { alias: 'zz', name: 'x', cost: 1 } }
    ]) assert.equal(sanitizeSpectatorFx(bad), undefined, JSON.stringify(bad));
    assert.deepEqual(sanitizeSpectatorFx({
        kind: 'effect', effectType: 'BUFF', targetPid: 'p2', targetIndex: 99, target: 'c3', buff: { atk: 1e9, hp: -1e9 }, extra: 'PRIVATE_'
    }), { kind: 'effect', effectType: 'BUFF', targetPid: 'p2', targetIndex: -1, target: 'c3', buff: { atk: 99, hp: -99 } });
    assert.deepEqual(sanitizeSpectatorFx({
        kind: 'attack', pid: 'p1', attacker: 'c1', targetIsLeader: true, target: 'c2', effectType: 'EVIL', power: 1e9, counterEffectType: 'FIRE'
    }), { kind: 'attack', pid: 'p1', attacker: 'c1', targetIsLeader: true, target: undefined, effectType: undefined, power: 99, counterEffectType: 'FIRE' });

    // 中継の関所: 知らない別名は捨て、出たばかりのカードは通し、1 秒 40 件を超えたら捨てる
    const gate = createSpectatorFxGate();
    gate.remember(relayed);
    const known = relayed.players.p1.board[0].alias;
    assert.ok(gate.accept({ kind: 'evolve', pid: 'p1', card: known }, 0));
    assert.equal(gate.accept({ kind: 'evolve', pid: 'p1', card: 'c999' }, 0), undefined);
    assert.ok(gate.accept({ kind: 'play', pid: 'p2', card: { alias: 'c998', name: '新顔', cost: 1 } }, 0));
    assert.ok(gate.accept({ kind: 'attack', pid: 'p2', attacker: 'c998', targetIsLeader: false, target: known }, 0));
    // 4 件（捨てた 1 件も数える）の後、同じ 1 秒で通るのは残りの 36 件だけ
    let passed = 0;
    for (let i = 0; i < 100; i++) if (gate.accept({ kind: 'effect', effectType: 'HEAL', targetPid: 'p1' }, 500)) passed++;
    assert.equal(passed, MAX_SPECTATOR_FX_PER_SECOND - 4, 'only 40 events per second');
    assert.ok(gate.accept({ kind: 'effect', effectType: 'HEAL', targetPid: 'p1' }, 1000), 'the next second opens again');
    gate.remember({ ...relayed, round: relayed.round + 1, players: { p1: { ...relayed.players.p1, board: [], hand: [] }, p2: { ...relayed.players.p2, board: [], hand: [] } } });
    assert.equal(gate.accept({ kind: 'evolve', pid: 'p1', card: known }, 1000), undefined, 'a new round forgets old aliases');
    console.log('PASS: SPECTATE_FX (aliases match the snapshot, no real IDs, sanitize allowlists, relay gate)');

    // 満杯の写し: 盤面 5+5・手札 9+9（見せる）・墓地 60+60・ログ 30 行でも 8KB 以下
    const pool = [...game.players.p1.deck, ...game.players.p2.deck];
    const followers = pool.filter(card => card.type === 'FOLLOWER');
    const toBoard = card => ({ ...card, currentAttack: 12, currentHealth: 12, maxHealth: 12, canAttack: true, attacksMade: 1,
        turnPlayed: 20, hasEvolved: true, hasBarrier: true, baseAttack: 10, baseHealth: 10, hadStealth: true });
    const fullState = (names, logs) => {
        const side = id => ({
            ...game.players[id],
            hand: names.slice(0, 9).map((card, i) => ({ ...card, instanceId: `${id}_hand_${i}` })),
            board: [...followers].sort((a, b) => (b.passiveAbilities?.length ?? 0) - (a.passiveAbilities?.length ?? 0))
                .slice(0, 5).map((card, i) => toBoard({ ...card, instanceId: `${id}_board_${i}` })),
            graveyard: Array.from({ length: 60 }, (_, i) => names[i % names.length]),
            leaderEffects: [{ id: 'hamuchan_storm', description: '' }]
        });
        return { ...game, turnCount: 20, players: { p1: side('p1'), p2: side('p2') }, logs };
    };
    const bytes = (state, handsVisible) => Buffer.byteLength(JSON.stringify(createSpectatorSnapshot(state, 1, 'normal', true, { handsVisible })), 'utf8');
    // 山札のカードを順に（ふつうの名前の長さ）、ログはエンジンの書き方の長めの行
    const typicalLogs = Array.from({ length: 30 }, (_, i) => `${pool[i].name} の効果で ${pool[i + 1].name} に 5 ダメージを与えた`);
    const typical = fullState(pool, typicalLogs);
    const fullBytes = bytes(typical, true);
    assert.ok(fullBytes <= 8 * 1024, `full snapshot ${fullBytes} bytes`);
    // 参考: いちばん長い名前だけ・ログ 30 行すべて 120 字（現実には無い上限）
    const longest = [...pool].sort((a, b) => b.name.length - a.name.length);
    const worst = bytes(fullState(longest.slice(0, 9), Array(30).fill('ロ'.repeat(120))), true);
    assert.ok(worst <= 8 * 1024, `worst case ${worst} bytes (logs are trimmed to the budget)`);
    // 墓地を含む最大負荷の例: 手札・盤面・墓地を名前のいちばん長いカードで埋め、墓地は 60 枚、ログ 30 行すべて 120 字
    const { MOCK_CARDS } = await import('../src/core/engine.ts');
    const { sanitizeSpectatorSnapshot: sanitize, MAX_SPECTATOR_GRAVEYARD } = await import('../src/network/spectatorSnapshot.ts');
    const stress = [...MOCK_CARDS].sort((a, b) => b.name.length - a.name.length);
    const stressFollowers = stress.filter(card => card.type === 'FOLLOWER');
    const stressSide = id => ({
        ...game.players[id],
        hand: Array.from({ length: 9 }, (_, i) => ({ ...stress[i % 3], instanceId: `${id}_xh_${i}` })),
        board: stressFollowers.slice(0, 5).map((card, i) => toBoard({ ...card, passiveAbilities: ['WARD', 'STORM', 'BARRIER', 'STEALTH', 'AURA'], instanceId: `${id}_xb_${i}` })),
        graveyard: Array.from({ length: 60 }, (_, i) => ({ ...stress[i % 3], instanceId: `${id}_xg_${i}` })),
        leaderEffects: [{ id: 'hamuchan_storm', description: '' }]
    });
    const stressState = { ...game, turnCount: 30, players: { p1: stressSide('p1'), p2: stressSide('p2') }, logs: Array(30).fill('ロ'.repeat(120)) };
    const stressSnap = createSpectatorSnapshot(stressState, 1, 'normal', true, { handsVisible: true });
    const stressBytes = Buffer.byteLength(JSON.stringify(stressSnap), 'utf8');
    assert.ok(stressBytes <= 8 * 1024, `large graveyard ${stressBytes} bytes`);
    assert.ok(stressSnap.logs.length > 0, 'logs are trimmed, not dropped entirely');
    // 墓地は枚数と新しい方の名前だけ。受け手は枚数を保つ
    assert.equal(stressSnap.players.p1.graveyard.length, MAX_SPECTATOR_GRAVEYARD);
    assert.equal(stressSnap.players.p1.graveyardCount, 60);
    const stressClean = sanitize(JSON.parse(JSON.stringify(stressSnap)));
    assert.equal(stressClean.players.p1.graveyardCount, 60);
    assert.deepEqual(stressClean.players.p1.graveyard, stressState.players.p1.graveyard.slice(-MAX_SPECTATOR_GRAVEYARD).map(card => card.name));
    const { spectatorView } = await import('../src/network/spectatorView.ts');
    assert.equal(spectatorView(stressClean).players.p1.graveyard.length, 60, 'the spectator screen still shows 60 in the graveyard');
    // ふつうの試合ではログは削らない
    assert.equal(createSpectatorSnapshot(typical, 1, 'normal', true, { handsVisible: true }).logs.length, 30);
    console.log(`PASS: full snapshot v2 ${fullBytes} bytes with hands shown, ${bytes(typical, false)} bytes hidden (limit 8192); ` +
        `worst case (longest names, 120-char logs) ${worst} bytes; large graveyard ${stressBytes} bytes (${stressSnap.logs.length} logs kept)`);
}

// ===== 観戦の版の確かめ: 古い版（版の印なし）は中継に入れない =====
// 古い版は受けた写しを古い形に整え直して転送する（墓地の枚数・山札切れの理由が落ちる）ので、中継役（深さ 1 の枝）には選ばない。
// 古い版も観戦だけはできる（葉として受け入れる。古い版の分かるメッセージだけで済む）
{
    assert.equal(spectatorProtocolOf({ role: 'spectator' }), 1, '版の印が無い = 古い版');
    assert.equal(spectatorProtocolOf({ role: 'spectator', protocol: SPECTATOR_PROTOCOL }), SPECTATOR_PROTOCOL);
    for (const junk of [undefined, null, 'x', { protocol: '2' }, { protocol: 2.5 }, { protocol: -1 }]) assert.equal(spectatorProtocolOf(junk), 1, JSON.stringify(junk));
    // 古い版の枝は振り分け先に出さない（新しい版の枝だけ、空いている順）
    const mixed = [
        { peerId: 'old', size: 1, relay: false },
        { peerId: 'new-a', size: 3, relay: true },
        { peerId: 'new-b', size: 2, relay: true },
        { peerId: 'new-c', size: 1 + SPECTATOR_FANOUT, relay: true },
    ];
    assert.deepEqual(placeSpectator(0, mixed), { kind: 'redirect', candidates: ['new-b', 'new-a'] }, '古い版と満杯の枝は候補にしない');
    // 新しい版の枝が全部満杯なら満員（古い版の葉の空きは数えない）
    assert.equal(placeSpectator(0, mixed.map(b => b.relay ? { ...b, size: 1 + SPECTATOR_FANOUT } : b)).kind, 'full');

    // 接続の受け入れ（SpectatorChildren）: 古い版も葉として受け入れて写しを送るが、中継の候補には出さない。歓迎に版を載せる
    const stub = { name: 'stub-peerjs', setup(b) { b.onResolve({ filter: /^peerjs$/ }, () => ({ path: 'peerjs', namespace: 'stub' })); b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export default class Peer {}' })); } };
    const bundled = await build({
        stdin: { contents: "export * from './src/network/SpectatorHub.ts';", resolveDir: fileURLToPath(new URL('..', import.meta.url)) },
        bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent', plugins: [stub],
    });
    const { SpectatorChildren } = await import('data:text/javascript;base64,' + Buffer.from(bundled.outputFiles[0].contents).toString('base64'));
    const fakeConn = (peer, metadata) => {
        const handlers = {};
        return {
            peer, metadata, open: true, sent: [], closed: false, dataChannel: { bufferedAmount: 0 },
            on(event, fn) { handlers[event] = fn; },
            send(message) { this.sent.push(message); },
            close() { this.closed = true; this.open = false; handlers.close?.(); },
            fire(event, data) { handlers[event]?.(data); },
        };
    };
    const quietLog = console.log; console.log = () => {};
    const children = new SpectatorChildren(() => 0, () => [{ type: 'SPECTATE_STATE', snapshot: '{}' }], () => {});
    const conns = [fakeConn('old-1', { role: 'spectator' }), fakeConn('new-1', { role: 'spectator', protocol: SPECTATOR_PROTOCOL })];
    for (const conn of conns) { children.accept(conn); conn.fire('open'); }
    console.log = quietLog;
    for (const conn of conns) {
        assert.equal(conn.sent[0].type, 'SPECTATE_WELCOME', `${conn.peer} は観戦できる`);
        assert.equal(conn.sent[0].protocol, SPECTATOR_PROTOCOL, '歓迎に版を載せる');
        assert.equal(conn.sent[1].type, 'SPECTATE_STATE', `${conn.peer} にも写しを送る`);
    }
    // 根が満杯になったら、振り分け先は新しい版の枝だけ
    const more = [1, 2].map(i => fakeConn(`new-${i + 1}`, { protocol: SPECTATOR_PROTOCOL }));
    for (const conn of more) { console.log = () => {}; children.accept(conn); conn.fire('open'); console.log = quietLog; }
    const late = fakeConn('late', { protocol: SPECTATOR_PROTOCOL });
    console.log = () => {}; children.accept(late); late.fire('open'); console.log = quietLog;
    assert.equal(late.sent[0].type, 'SPECTATE_REDIRECT');
    assert.ok(!late.sent[0].candidates.includes('old-1'), '古い版の枝には振り分けない');
    assert.deepEqual([...late.sent[0].candidates].sort(), ['new-1', 'new-2', 'new-3']);
    console.log = () => {}; children.close(); console.log = quietLog; // 心拍のタイマーを止める
    console.log('PASS: spectator protocol (old versions watch as leaves, never relay; welcome carries the protocol)');
}
