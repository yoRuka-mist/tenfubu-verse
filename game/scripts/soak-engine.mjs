import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { pack, unpack } from 'peerjs-js-binarypack';

const bundle = await build({
    stdin: {
        contents: "export * from './src/core/engine.ts'; export * from './src/network/battleSync.ts';",
        resolveDir: fileURLToPath(new URL('..', import.meta.url)),
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
});
const moduleUrl = 'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64');
const {
    battleReducer, canPlayCard, canPlayerEvolve, createRNG, gameReducer, getCardDefinition, getStateCheck, initializeGame,
    queueBattleAction, refreshQueuedAction, selectCandidates, selectEffectsOf, slottedSelectEffectsOf, unsentOutbox,
    SENKA_DECK_TEMPLATE, YORUKA_DECK_TEMPLATE,
} = await import(moduleUrl);

// 5 クラスの総当たり（i % 5 と floor(i / 5) % 5 で 25 通りを順に回す）
const classes = ['SENKA', 'AJA', 'YORUKA', 'TSUBUMARU', 'GENEI'];
const total = Number(process.argv[2] ?? 400);
assert.ok(Number.isSafeInteger(total) && total > 0);
const stats = {
    wins: 0, mirroredGames: 0, turns: 0, actions: 0, effects: 0, maxEffects: 0, overtakenEffectNotices: 0,
    extraPpOn: 0, extraPpPaid: 0, extraPpKept: 0,
    // つぶまる: コンボの最大値とリーダー効果が付いた回数（仕組みが動いたことの確かめ）
    maxCombo: 0, leaderEffects: 0,
    // 山札切れ（ドローできずに負け）で決着した試合
    deckOuts: 0,
    // 幻影の陣: 1 度だけ耐えた回数（フォロワー・リーダー）、2 倍になった回数
    gutsOnce: 0, leaderGuts: 0, faceDouble: 0,
    // 新規追加カード（メテオフィスト・合同稽古・道連れの鬼火・〈てんむほ〉盞華）・スタッツ演出のテスト確認
    meteorLeader: 0, meteorFollower: 0, jointTraining: 0, michizurePlayed: 0, tenmuhoPlayed: 0, statFxCount: 0,
};
const geneiPlayed = new Set();
const geneiIds = ['c_soushippu', 'c_masasan', 'c_yuri_nt', 'TOKEN_SHINANAIYO', 'TOKEN_HURRICANE_SENDER', 'TOKEN_CHAOS_RISER', 'TOKEN_ILLUSION_RAVE', 'TOKEN_DEADLY_CIRCLE', 's_shindara', 's_genei_jin', 'c_jinrai', 'c_tsukasa'];
// 決着した試合を数える（山札切れは理由も確かめる: 負けた側は本当に山札が 0 枚）
function finish(state) {
    if (state.winReason === 'DECK_OUT') {
        const loser = state.winnerId === 'p1' ? 'p2' : 'p1';
        assert.equal(state.players[loser].deck.length, 0, 'deck-out loser still had cards');
        stats.deckOuts++;
    }
}
const classPairs = new Set();
const failures = [];

function targets(player, other, card, trigger, allowMissing) {
    const effects = card.triggers?.filter(entry => entry.trigger === trigger).flatMap(entry => entry.effects) ?? [];
    if (card.triggerAbilities?.[trigger]) effects.push(card.triggerAbilities[trigger]);
    const selected = effects.find(effect =>
        ['SELECT_FOLLOWER', 'SELECT_ENEMY_OR_LEADER', 'SELECT_ALLY_FOLLOWER', 'SELECT_OTHER_ALLY_FOLLOWER'].includes(effect.targetType));
    if (!selected) return [undefined];
    const enemy = selected.targetType === 'SELECT_FOLLOWER' || selected.targetType === 'SELECT_ENEMY_OR_LEADER';
    const board = enemy ? other.board : player.board;
    const ids = board.filter(target => target &&
        (selected.targetType !== 'SELECT_OTHER_ALLY_FOLLOWER' || target.instanceId !== card.instanceId) &&
        (!enemy || selected.ignoreHidden || !target.passiveAbilities?.some(passive => passive === 'STEALTH' || passive === 'AURA')))
        .map(target => target.instanceId);
    if (selected.targetType === 'SELECT_ENEMY_OR_LEADER') ids.push('OPPONENT_LEADER');
    return ids.length || !allowMissing ? ids : [undefined];
}

function legalMoves(state) {
    const player = state.players[state.activePlayerId];
    const other = state.players[player.id === 'p1' ? 'p2' : 'p1'];
    const moves = [];
    const boardSize = player.board.filter(Boolean).length;
    player.hand.forEach((card, cardIndex) => {
        if (!canPlayCard(state, player.id, card)) return;
        for (const choice of card.playChoices?.map((_, i) => i + 1) ?? [undefined]) {
            const slotted = slottedSelectEffectsOf(selectEffectsOf(card, 'PLAY', choice));
            if (slotted.length > 0) {
                const c0 = selectCandidates(state, player.id, slotted[0], card.instanceId);
                const c1 = slotted[1] ? selectCandidates(state, player.id, slotted[1], card.instanceId) : [];
                for (const a of c0) {
                    for (const b of c1) {
                        if (a !== b) moves.push({ type: 'PLAY_CARD', playerId: player.id, payload: { cardIndex, instanceId: card.instanceId, targetIds: [a, b], choice } });
                    }
                }
                continue;
            }
            for (const targetId of targets(player, other, card, 'FANFARE', card.type === 'FOLLOWER')) {
                moves.push({ type: 'PLAY_CARD', playerId: player.id, payload: { cardIndex, instanceId: card.instanceId, targetId, choice } });
            }
        }
    });
    // Extra PP (second player): ask for the wanted state, as the screen does.
    const extraAllowed = player.id !== state.firstPlayerId &&
        !(state.turnCount <= 5 ? player.extraPpUsedEarly : player.extraPpUsedLate);
    if (player.extraPpActive) moves.push({ type: 'TOGGLE_EXTRA_PP', playerId: player.id, active: false });
    else if (extraAllowed) moves.push({ type: 'TOGGLE_EXTRA_PP', playerId: player.id, active: true });
    const ward = other.board.some(card => card?.passiveAbilities?.includes('WARD') && !card.passiveAbilities.includes('STEALTH'));
    player.board.forEach((card, attackerIndex) => {
        if (!card) return;
        if (!card.hasEvolved && player.canEvolveThisTurn) {
            for (const useSep of [false, true]) {
                if (!canPlayerEvolve(player, state.turnCount, player.id === state.firstPlayerId, useSep)) continue;
                for (const targetId of targets(player, other, card, useSep ? 'SUPER_EVOLVE' : 'EVOLVE', true)) {
                    for (const choice of (useSep && card.superEvolveChoices?.map((_, i) => i + 1)) || [undefined]) {
                        moves.push({ type: 'EVOLVE', playerId: player.id, payload: { followerIndex: attackerIndex, useSep, targetId, choice } });
                    }
                }
            }
        }
        if (!card.canAttack) return;
        const ignoresWard = card.hadStealth || card.passiveAbilities?.includes('STEALTH');
        const needsWard = ward && !ignoresWard;
        const freshRush = card.turnPlayed === state.turnCount && card.passiveAbilities?.includes('RUSH') &&
            !card.passiveAbilities.includes('STORM');
        if (!needsWard && !freshRush) {
            moves.push({ type: 'ATTACK', playerId: player.id, payload: { attackerIndex, targetIndex: -1, targetIsLeader: true } });
        }
        other.board.forEach((target, targetIndex) => {
            if (!target || target.passiveAbilities?.includes('STEALTH') || (needsWard && !target.passiveAbilities?.includes('WARD'))) return;
            moves.push({ type: 'ATTACK', playerId: player.id, payload: { attackerIndex, targetIndex, targetIsLeader: false } });
        });
    });
    return moves;
}

function drain(state, mirrored = false) {
    let count = 0;
    while (state.pendingEffects.length > 0 && !state.winnerId) {
        const effect = state.pendingEffects[0];
        if (++count > 128) throw new Error('effect chain exceeded 128: ' + effect.effect.type + ' / ' + effect.sourceCard.name);
        state = mirrored
            ? battleReducer(state, { type: 'EFFECT_RESOLUTION', expected: effect })
            : gameReducer(state, { type: 'RESOLVE_EFFECT', playerId: effect.sourcePlayerId, payload: {} });
        assert.notEqual(state.pendingEffects[0], effect, 'effect remained at the head of the queue');
    }
    stats.effects += count;
    stats.maxEffects = Math.max(stats.maxEffects, count);
    return state;
}

function play(seed, p1Class, p2Class, p1First, mirrored, decks) {
    const random = createRNG(seed);
    let state = initializeGame('p1', p1Class, 'p2', p2Class, seed, p1First, decks);
    let guest = mirrored ? unpack(pack(state)) : undefined;
    let sequence = 0;
    let lastNoticeDropped = false;
    const apply = action => {
        const before = state.players[action.playerId];
        const after = applyMove(action);
        const now = after.players[action.playerId];
        if (action.type === 'PLAY_CARD') {
            const card = before.hand.find(c => c.instanceId === action.payload.instanceId);
            if (geneiIds.includes(card?.defId) && !now.hand.some(c => c.instanceId === card.instanceId)) geneiPlayed.add(card.defId);
            if (card?.defId === 's_meteor_fist' && !now.hand.some(c => c.instanceId === card.instanceId)) {
                if (action.payload.targetId === 'OPPONENT_LEADER') stats.meteorLeader++;
                else if (action.payload.targetId) stats.meteorFollower++;
            }
            if (card?.defId === 's_joint_training' && !now.hand.some(c => c.instanceId === card.instanceId)) stats.jointTraining++;
            if (card?.defId === 's_michizure_onibi' && !now.hand.some(c => c.instanceId === card.instanceId)) stats.michizurePlayed++;
            if (card?.defId === 'c_tenmuho_senka' && !now.hand.some(c => c.instanceId === card.instanceId)) stats.tenmuhoPlayed++;
        }
        const fxDelta = (after.statFxSeq ?? 0) - (state.statFxSeq ?? 0);
        if (fxDelta > 0) stats.statFxCount += fxDelta;
        const newLogs = after.logs.slice(state.logs.length);
        stats.gutsOnce += newLogs.filter(line => /^.+ は体力1で耐えた！$/.test(line)).length;
        stats.leaderGuts += newLogs.filter(line => line.endsWith('のリーダーは体力1で耐えた！')).length;
        stats.faceDouble += newLogs.filter(line => line.includes('リーダー効果で2倍になった')).length;
        stats.maxCombo = Math.max(stats.maxCombo, now.comboCount ?? 0);
        if ((now.leaderEffects?.length ?? 0) > (before.leaderEffects?.length ?? 0)) stats.leaderEffects++;
        if (action.type === 'TOGGLE_EXTRA_PP' && now.extraPpActive && !before.extraPpActive) stats.extraPpOn++;
        if (now.extraPpUsedEarly !== before.extraPpUsedEarly || now.extraPpUsedLate !== before.extraPpUsedLate) {
            // S8: the right is spent only by paying past the base PP.
            assert.equal(action.type, 'PLAY_CARD', 'extra PP was spent by ' + action.type);
            stats.extraPpPaid++;
        }
        if (action.type === 'END_TURN' && before.extraPpActive && !after.winnerId) {
            assert.equal(now.extraPpActive, false);
            assert.equal(now.extraPpUsedEarly, before.extraPpUsedEarly, 'unused extra PP was spent at turn end');
            assert.equal(now.extraPpUsedLate, before.extraPpUsedLate, 'unused extra PP was spent at turn end');
            stats.extraPpKept++;
        }
        return after;
    };
    const applyMove = action => {
        if (!guest) return drain(gameReducer(state, action));
        const remote = action.playerId === 'p2';
        // Host: the reducer queues the ACTION with the effect count it saw (sent after render in GameScreen).
        state = battleReducer(state, { type: 'BATTLE_ACTION', action, sequence: ++sequence, remote, outbox: true });
        const sent = state.netOutbox.at(-1);
        assert.equal(sent.sequence, sequence);
        const wire = unpack(pack({ type: 'ACTION', payload: sent.action, sequence: sent.sequence, effectsBefore: sent.effectsBefore }));
        if (lastNoticeDropped && wire.effectsBefore > 0) stats.overtakenEffectNotices++;
        guest = battleReducer(guest, { type: 'BATTLE_ACTION', action: wire.payload, sequence: wire.sequence, remote, effectsBefore: wire.effectsBefore });
        assert.deepEqual(getStateCheck(guest), getStateCheck(state), 'guest skipped effects before ' + action.type);
        const resolved = drain(state, true);
        // R1: every other effect notice is overtaken by the next ACTION and lost; effectsBefore must cover it.
        lastNoticeDropped = resolved.effectSequence > 0 && sequence % 2 === 1 && !resolved.winnerId;
        if (resolved.effectSequence > 0 && !lastNoticeDropped) {
            guest = battleReducer(guest, { type: 'BATTLE_EFFECTS', sequence, through: resolved.effectSequence });
            assert.deepEqual(getStateCheck(guest), getStateCheck(resolved), 'host and guest diverged after ' + action.type);
        }
        return resolved;
    };
    for (let cycle = 0; cycle < 150; cycle++) {
        for (let move = 0; move < 24 && !state.winnerId; move++) {
            const choices = legalMoves(state);
            if (!choices.length || (move > 0 && random() < 0.12)) break;
            state = apply(choices[Math.floor(random() * choices.length)]);
            stats.actions++;
        }
        if (state.winnerId) return finish(state);
        const previous = state;
        state = apply({ type: 'END_TURN', playerId: previous.activePlayerId });
        stats.turns++;
        if (state.winnerId) return finish(state);
        assert.notEqual(state.activePlayerId, previous.activePlayerId, 'turn ' + previous.turnCount + ' did not advance');
        assert.equal(state.turnCount, previous.turnCount + Number(state.activePlayerId === state.firstPlayerId));
    }
    if (process.env.SOAK_DEBUG) {
        for (const pid of ['p1', 'p2']) {
            const pl = state.players[pid];
            console.error(pid, 'hp', pl.hp, pl.maxHp, 'deck', pl.deck.length, 'hand', pl.hand.map(c => c.name + ':' + c.cost).join(','), 'board', pl.board.map(c => c && `${c.name}${c.currentAttack}/${c.currentHealth}${c.canAttack ? '' : 'x'}`).join(','));
        }
        console.error(state.logs.slice(-40).join(String.fromCharCode(10)));
    }
    throw new Error('no winner after 150 turns');
}

function checkSyncAndMissingTargets() {
    const host = initializeGame('host', 'AJA', 'guest', 'SENKA', 13579, false);
    assert.deepEqual([host.firstPlayerId, host.activePlayerId, host.players.p1.pp, host.players.p2.pp], ['p2', 'p2', 0, 1]);
    const guest = unpack(pack(host));
    guest.players.p1.name = 'remote name';
    guest.logs = ['local log'];
    assert.deepEqual(getStateCheck(host), getStateCheck(guest));
    guest.activePlayerId = 'p1';
    assert.notEqual(getStateCheck(host).hash, getStateCheck(guest).hash);
    const move = { type: 'BATTLE_ACTION', action: { type: 'END_TURN', playerId: 'p2' }, sequence: 1, remote: true };
    const nextHost = battleReducer(host, move);
    const nextGuest = battleReducer(structuredClone(guest), move);
    assert.equal(nextGuest.rejectedEndTurn, true);
    assert.equal(getStateCheck(nextHost).action, getStateCheck(nextGuest).action);
    assert.notEqual(getStateCheck(nextHost).hash, getStateCheck(nextGuest).hash);
    const repaired = battleReducer(nextGuest, { type: 'SYNC_STATE', payload: structuredClone(nextHost) });
    assert.deepEqual(getStateCheck(repaired), getStateCheck(nextHost));
    assert.equal(battleReducer(repaired, move), repaired, 'a duplicated action must be ignored');

    const missing = initializeGame('p1', 'SENKA', 'p2', 'YORUKA', 7654);
    missing.pendingEffects = [{
        sourcePlayerId: 'p1', sourceCard: getCardDefinition('c_sara'),
        targetId: 'missing-follower', effect: { type: 'DAMAGE', targetType: 'SELECT_FOLLOWER', value: 5 },
    }];
    const settled = gameReducer(missing, { type: 'END_TURN', playerId: 'p1' });
    assert.equal(settled.activePlayerId, 'p2');
    assert.equal(settled.pendingEffects.length, 0);
    assert.equal(settled.players.p2.hp, missing.players.p2.hp);
}

function freeCard(card, cost) {
    return { ...card, type: 'SPELL', cost, baseCost: cost, triggers: [], triggerAbilities: undefined, tags: [] };
}

// S8: extra PP is spent last. S4: the wanted state makes a repeated toggle harmless.
function checkExtraPp() {
    let state = initializeGame('p1', 'SENKA', 'p2', 'AJA', 2468, true);
    state = gameReducer(state, { type: 'END_TURN', playerId: 'p1' });
    assert.equal(state.activePlayerId, 'p2');
    const setHand = (costs) => {
        const p2 = state.players.p2;
        state = { ...state, players: { ...state.players, p2: { ...p2, pp: 4, maxPp: 4, hand: costs.map((cost, i) => freeCard({ ...p2.hand[0], instanceId: 'x' + state.turnCount + '-' + i }, cost)) } } };
    };
    setHand([4, 5]);
    const on = { type: 'TOGGLE_EXTRA_PP', playerId: 'p2', active: true };
    state = gameReducer(state, on);
    assert.deepEqual([state.players.p2.pp, state.players.p2.extraPpActive], [5, true]);
    assert.equal(gameReducer(state, on).players.p2.pp, 5, 'a repeated "on" must not toggle off');
    state = gameReducer(state, { type: 'PLAY_CARD', playerId: 'p2', payload: { cardIndex: 0, instanceId: state.players.p2.hand[0].instanceId } });
    assert.deepEqual([state.players.p2.pp, state.players.p2.extraPpActive, state.players.p2.extraPpUsedEarly], [1, true, false],
        'paying within the base PP keeps the extra PP');
    state = gameReducer(state, { type: 'END_TURN', playerId: 'p2' });
    assert.deepEqual([state.players.p2.extraPpActive, state.players.p2.extraPpUsedEarly, state.players.p2.pp], [false, false, 0],
        'unused extra PP returns at turn end');
    state = gameReducer(state, { type: 'END_TURN', playerId: 'p1' });
    setHand([2, 3]);
    state = gameReducer(state, on);
    assert.equal(state.players.p2.pp, 5, 'the kept right can be used again');
    state = gameReducer(state, { type: 'PLAY_CARD', playerId: 'p2', payload: { cardIndex: 0, instanceId: state.players.p2.hand[0].instanceId } });
    assert.equal(state.players.p2.extraPpUsedEarly, false);
    state = gameReducer(state, { type: 'PLAY_CARD', playerId: 'p2', payload: { cardIndex: 0, instanceId: state.players.p2.hand[0].instanceId } });
    assert.deepEqual([state.players.p2.pp, state.players.p2.extraPpActive, state.players.p2.extraPpUsedEarly], [0, false, true],
        'paying the 5th PP spends the extra PP');
    const again = gameReducer(state, on).players.p2;
    assert.deepEqual([again.pp, again.extraPpActive], [0, false], 'a spent right cannot be turned on again');
    const off = gameReducer(gameReducer(state, { type: 'END_TURN', playerId: 'p2' }), { type: 'END_TURN', playerId: 'p1' });
    const stayOff = gameReducer(off, { type: 'TOGGLE_EXTRA_PP', playerId: 'p2', active: false }).players.p2;
    assert.deepEqual([stayOff.pp, stayOff.extraPpActive], [off.players.p2.pp, false], 'a repeated "off" does nothing');
}

// S1/S2: a queued guest move is looked up again by instance ID; S6: dropped unsent actions are reported.
function checkQueueAndOutbox() {
    const state = initializeGame('p1', 'SENKA', 'p2', 'AJA', 1357, true);
    state.players.p1.pp = 10; state.players.p1.maxPp = 10;
    const hand = state.players.p1.hand.map((c, i) => i === 1 ? freeCard(c, 1) : c);
    state.players.p1.hand = hand;
    const play = { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 1, instanceId: hand[1].instanceId } };
    const entry = queueBattleAction(state, play);
    const shrunk = { ...state, players: { ...state.players, p1: { ...state.players.p1, hand: hand.slice(1) } } };
    assert.equal(refreshQueuedAction(shrunk, entry).payload.cardIndex, 0, 'the queued card is found at its new index');
    const gone = { ...state, players: { ...state.players, p1: { ...state.players.p1, hand: hand.slice(2) } } };
    assert.equal(refreshQueuedAction(gone, entry), undefined, 'a card that left the hand is not played');
    assert.equal(refreshQueuedAction({ ...state, activePlayerId: 'p2' }, entry), undefined, 'a move from the last turn is dropped');

    const outbox = Array.from({ length: 16 }, (_, i) => ({ action: { type: 'END_TURN', playerId: 'p1' }, sequence: 5 + i, effectsBefore: 0 }));
    const warnings = [];
    const warn = console.warn;
    console.warn = (...args) => warnings.push(args.join(' '));
    try {
        assert.equal(unsentOutbox(outbox, 20).length, 0);
        assert.equal(unsentOutbox(outbox, 10).length, 10);
        assert.equal(warnings.length, 0);
        assert.equal(unsentOutbox(outbox, 2).length, 16);
        assert.equal(warnings.length, 1, 'dropped unsent actions must be reported');
    } finally {
        console.warn = warn;
    }
}

const senkaCardGames = 20;
const yorukaCardGames = 20;
const newCardGames = senkaCardGames + yorukaCardGames;
const saved = { log: console.log, warn: console.warn };
try {
    console.log = console.warn = () => {};
    checkSyncAndMissingTargets();
    checkExtraPp();
    checkQueueAndOutbox();
    for (let i = 0; i < total; i++) {
        const seed = 81 + i * 743;
        const p1 = classes[i % classes.length];
        const p2 = classes[Math.floor(i / classes.length) % classes.length];
        try {
            // 既定デッキの全 25 通りでホストとゲストを照合
            const mirrored = i < classes.length ** 2 * 3 + 2;
            classPairs.add(p1 + '-' + p2);
            play(seed, p1, p2, i % 2 === 0, mirrored);
            stats.wins++;
            if (mirrored) stats.mirroredGames++;
        } catch (error) {
            failures.push({ seed, p1, p2, first: i % 2 === 0 ? 'p1' : 'p2', cause: error.message });
        }
    }
    // 新カード（メテオフィスト・合同稽古・〈てんむほ〉盞華）入りテストデッキで追加検証
    const senkaTestDeck = SENKA_DECK_TEMPLATE.map(e =>
        e.cardId === 'c_blue_tsubaki' ? { cardId: 's_meteor_fist', count: e.count }
        : e.cardId === 's_tenfubu_yabe_hutari' ? { cardId: 's_joint_training', count: e.count }
        : e.cardId === 'c_potechi' ? { cardId: 'c_tenmuho_senka', count: e.count }
        : { ...e }
    );
    for (let j = 0; j < senkaCardGames; j++) {
        const seed = 90001 + j * 977;
        try {
            play(seed, 'SENKA', 'GENEI', j % 2 === 0, j < 4, { p1: senkaTestDeck });
            stats.wins++;
            if (j < 4) stats.mirroredGames++;
        } catch (error) {
            failures.push({ seed, p1: 'SENKA(new)', p2: 'GENEI', first: j % 2 === 0 ? 'p1' : 'p2', cause: error.message });
        }
    }
    // 新カード（道連れの鬼火・夢の残り火・刹那）入りテストデッキで追加検証
    const yorukaTestDeck = YORUKA_DECK_TEMPLATE.map(e =>
        e.cardId === 'c_blue_tsubaki' ? { cardId: 's_michizure_onibi', count: e.count }
        : e.cardId === 'c_nayuta' ? { cardId: 's_dream_ember', count: e.count }
        : { ...e }
    );
    for (let k = 0; k < yorukaCardGames; k++) {
        const seed = 95001 + k * 991;
        try {
            play(seed, 'YORUKA', 'SENKA', k % 2 === 0, k < 4, { p1: yorukaTestDeck });
            stats.wins++;
            if (k < 4) stats.mirroredGames++;
        } catch (error) {
            failures.push({ seed, p1: 'YORUKA(new)', p2: 'SENKA', first: k % 2 === 0 ? 'p1' : 'p2', cause: error.message });
        }
    }
} finally {
    Object.assign(console, saved);
}
if (!stats.meteorLeader || !stats.meteorFollower || !stats.jointTraining || !stats.michizurePlayed || !stats.tenmuhoPlayed || !stats.statFxCount) {
    failures.push({ cause: `new cards/fx not fully exercised: meteorLeader=${stats.meteorLeader} meteorFollower=${stats.meteorFollower} jointTraining=${stats.jointTraining} michizurePlayed=${stats.michizurePlayed} tenmuhoPlayed=${stats.tenmuhoPlayed} statFxCount=${stats.statFxCount}` });
}
if (stats.overtakenEffectNotices === 0) failures.push({ cause: 'no overtaken effect notice was exercised' });
if (!stats.extraPpOn || !stats.extraPpPaid || !stats.extraPpKept) failures.push({ cause: 'extra PP was not exercised' });
if (total >= classes.length ** 2 && classPairs.size !== classes.length ** 2) failures.push({ cause: 'not every class pair was played' });
if (total >= classes.length ** 2 && (!stats.maxCombo || !stats.leaderEffects)) failures.push({ cause: 'TSUBUMARU combo / leader effect was not exercised' });
// 幻影の陣の全カードと耐える効果を確認
if (total >= 200) {
    const geneiUnplayed = geneiIds.filter(id => !geneiPlayed.has(id));
    if (geneiUnplayed.length) failures.push({ cause: 'genei cards never played: ' + geneiUnplayed.join(', ') });
    if (!stats.gutsOnce) failures.push({ cause: 'genei guts was not exercised' });
}
console.log(JSON.stringify({ games: total + newCardGames, baseGames: total, newCardGames, classPairs: classPairs.size, ...stats, geneiCardsPlayed: geneiPlayed.size, stalls: failures.length, failures }, null, 2));
if (failures.length) process.exitCode = 1;
