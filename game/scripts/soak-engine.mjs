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
    battleReducer, createRNG, gameReducer, getCardDefinition, getStateCheck, initializeGame,
    queueBattleAction, refreshQueuedAction, unsentOutbox, validateDeck, getDefaultDeck, MOCK_CARDS,
} = await import(moduleUrl);

// 拡張 1 弾入りのデッキ: 設計書 3.5 の入れ替えの例（クラスごとに 2 つの型）。NEUTRAL の新カードも 1 枚ずつ混ぜる
const swap = (cls, out, add) => {
    const list = getDefaultDeck(cls);
    for (const [cardId, count] of Object.entries(out)) list.find(e => e.cardId === cardId).count -= count;
    return [...list.filter(e => e.count > 0), ...Object.entries(add).map(([cardId, count]) => ({ cardId, count }))];
};
const X1_DECKS = {
    SENKA: [
        swap('SENKA', { c_potechi: 3, c_sia: 2, c_bucchi: 1, c_valkyrie: 1 }, { x1_yuki_momiji: 3, x1_shieko_kitsune: 2, x1_senka_kensei: 1, x1_kasuga_setchu: 1 }), // 拳撃型
        swap('SENKA', { c_sia: 2, c_blue_tsubaki: 2, c_bucchi: 2, c_ruiyu: 1 }, { x1_white_tsubaki_shihan: 3, x1_potechi_sogeki: 2, x1_senka_gourei: 1, x1_bucchi_bucchiin: 1 }), // 総力型
    ],
    AJA: [
        swap('AJA', { c_alice: 3, s_3cats: 2, c_amandava: 2, c_y: 1 }, { x1_urara_banshaku: 3, x1_yunagi_hosaku: 2, x1_ruiyu_hanamizake: 2, x1_manary_ashiyu: 1 }), // 宴型
        swap('AJA', { c_alice: 1, s_3cats: 2, c_amandava: 1, c_ruiyu: 1 }, { x1_azya_mamore: 1, x1_barura_chushin: 2, x1_azya_shikikan: 1, x1_tsubumaru_yofukashi: 1 }), // 親衛隊型
    ],
    YORUKA: [
        swap('YORUKA', { c_yoruka: 2, s_night_parade: 1, c_nayuta: 3, c_alice: 1 }, { x1_y_suminagashi: 3, x1_haruka_kagenui: 2, x1_yoruka_sumizome: 1, x1_alice_renkin: 1 }), // 残夢型
        swap('YORUKA', { c_tsubumaru: 2, s_3cats: 3, c_mono: 1 }, { x1_setsuna_kagebashiri: 3, x1_yuka_gekka: 1, x1_haruka_genei: 1, x1_mono_jusou: 1 }), // 影討ち型
    ],
    TSUBUMARU: [
        swap('TSUBUMARU', { c_ruiyu: 2, s_3cats: 3, c_y: 1 }, { x1_tsubumaru_oyabun: 3, x1_ikirin_totsugeki: 2, x1_tsubumaru_hamuou: 1 }), // 軍団型
        swap('TSUBUMARU', { s_3cats: 3, c_tsulion: 2 }, { x1_tsubumaru_osakini: 3, x1_panda_okawari: 1, x1_gorilla_drumming: 1 }), // 早退型
    ],
    // 幻影の陣: 拡張のカードは NEUTRAL だけ入れられる
    GENEI: [
        swap('GENEI', { c_alice: 2, c_blue_tsubaki: 1 }, { x1_manary_ashiyu: 2, x1_alice_renkin: 1 }),
        swap('GENEI', { c_mono: 2, c_ruiyu: 1 }, { x1_mono_jusou: 2, x1_kasuga_setchu: 1 }),
    ],
};
for (const [cls, decks] of Object.entries(X1_DECKS)) {
    for (const deck of decks) assert.deepEqual(validateDeck(cls, deck), { ok: true, errors: [] }, `拡張入りのデッキが合格: ${cls}`);
}
// 0: 既定のデッキ、1・2: 拡張入りの型（16 試合ごとに切り替える）
const deckFor = (cls, variant) => variant === 0 ? undefined : X1_DECKS[cls][variant - 1];
const x1Ids = MOCK_CARDS.filter(c => c.pack === 'X1').map(c => c.id);

// 5 クラスの総当たり（i % 5 と floor(i / 5) % 5 で 25 通りを順に回す）
const classes = ['SENKA', 'AJA', 'YORUKA', 'TSUBUMARU', 'GENEI'];
const total = Number(process.argv[2] ?? 400);
assert.ok(Number.isSafeInteger(total) && total > 0);
const stats = {
    wins: 0, mirroredGames: 0, turns: 0, actions: 0, effects: 0, maxEffects: 0, overtakenEffectNotices: 0,
    extraPpOn: 0, extraPpPaid: 0, extraPpKept: 0,
    // つぶまる: コンボの最大値とリーダー効果が付いた回数（仕組みが動いたことの確かめ）
    maxCombo: 0, leaderEffects: 0,
    // 拡張: 新しい仕組みが動いた回数
    x1Games: 0, onAttack: 0, onLeaderHeal: 0, allyCountHit: 0,
    // 山札切れ（ドローできずに負け）で決着した試合
    deckOuts: 0,
    // 幻影の陣: 1 度だけ耐えた回数（フォロワー・リーダー）、2 倍になった回数
    gutsOnce: 0, leaderGuts: 0, faceDouble: 0,
};
const x1Played = new Set();
const geneiPlayed = new Set();
const geneiIds = ['c_soushippu', 'c_masasan', 'c_yuri_nt', 'TOKEN_SHINANAIYO', 's_shindara', 's_genei_jin', 'c_jinrai', 'c_tsukasa'];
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
        ['SELECT_FOLLOWER', 'SELECT_ALLY_FOLLOWER', 'SELECT_OTHER_ALLY_FOLLOWER'].includes(effect.targetType));
    if (!selected) return [undefined];
    const enemy = selected.targetType === 'SELECT_FOLLOWER';
    const board = enemy ? other.board : player.board;
    const ids = board.filter(target => target &&
        (selected.targetType !== 'SELECT_OTHER_ALLY_FOLLOWER' || target.instanceId !== card.instanceId) &&
        (!enemy || !target.passiveAbilities?.some(passive => passive === 'STEALTH' || passive === 'AURA')))
        .map(target => target.instanceId);
    return ids.length || !allowMissing ? ids : [undefined];
}

function legalMoves(state) {
    const player = state.players[state.activePlayerId];
    const other = state.players[player.id === 'p1' ? 'p2' : 'p1'];
    const moves = [];
    const boardSize = player.board.filter(Boolean).length;
    player.hand.forEach((card, cardIndex) => {
        if (card.cost > player.pp || (card.type === 'FOLLOWER' && boardSize >= 5)) return;
        for (const targetId of targets(player, other, card, 'FANFARE', card.type === 'FOLLOWER')) {
            moves.push({ type: 'PLAY_CARD', playerId: player.id, payload: { cardIndex, instanceId: card.instanceId, targetId } });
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
                const minimum = useSep ? 6 : player.id === state.firstPlayerId ? 5 : 4;
                if (state.turnCount < minimum || (useSep ? player.sep <= 0 : player.evolutionsUsed >= 2)) continue;
                for (const targetId of targets(player, other, card, useSep ? 'SUPER_EVOLVE' : 'EVOLVE', true)) {
                    moves.push({ type: 'EVOLVE', playerId: player.id, payload: { followerIndex: attackerIndex, useSep, targetId } });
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

function play(seed, p1Class, p2Class, p1First, mirrored, variant = 0) {
    const random = createRNG(seed);
    let state = initializeGame('p1', p1Class, 'p2', p2Class, seed, p1First, { p1: deckFor(p1Class, variant), p2: deckFor(p2Class, variant) });
    let guest = mirrored ? unpack(pack(state)) : undefined;
    let sequence = 0;
    let lastNoticeDropped = false;
    const apply = action => {
        const before = state.players[action.playerId];
        const after = applyMove(action);
        const now = after.players[action.playerId];
        if (action.type === 'PLAY_CARD') {
            const card = before.hand.find(c => c.instanceId === action.payload.instanceId);
            if (card?.pack === 'X1' && !now.hand.some(c => c.instanceId === card.instanceId)) x1Played.add(card.defId);
            if (geneiIds.includes(card?.defId) && !now.hand.some(c => c.instanceId === card.instanceId)) geneiPlayed.add(card.defId);
        }
        const newLogs = after.logs.slice(state.logs.length);
        stats.gutsOnce += newLogs.filter(line => /^.+ は体力1で耐えた！$/.test(line)).length;
        stats.leaderGuts += newLogs.filter(line => line.endsWith('のリーダーは体力1で耐えた！')).length;
        stats.faceDouble += newLogs.filter(line => line.includes('リーダー効果で2倍になった')).length;
        stats.onAttack += newLogs.filter(line => line.includes('の攻撃時の効果！')).length;
        if (after.players.p1.board.concat(after.players.p2.board).some(c => c?.triggers?.some(t => t.trigger === 'ON_LEADER_HEAL')) &&
            newLogs.some(line => line.includes('HP回復しました'))) stats.onLeaderHeal++;
        if (newLogs.some(line => line.includes('他の味方フォロワー') && line.includes('突進'))) stats.allyCountHit++;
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
    const hand = state.players.p1.hand;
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
            // 全 16 通りをホストとゲストの照合つきで（既定のデッキ・拡張入りのデッキの両方）
            const variant = Math.floor(i / classes.length ** 2) % 3;
            const mirrored = i < classes.length ** 2 * 3 + 2;
            classPairs.add(p1 + '-' + p2);
            play(seed, p1, p2, i % 2 === 0, mirrored, variant);
            stats.wins++;
            if (variant > 0) stats.x1Games++;
            if (mirrored) stats.mirroredGames++;
        } catch (error) {
            failures.push({ seed, p1, p2, first: i % 2 === 0 ? 'p1' : 'p2', variant: Math.floor(i / classes.length ** 2) % 3, cause: error.message });
        }
    }
} finally {
    Object.assign(console, saved);
}
if (stats.overtakenEffectNotices === 0) failures.push({ cause: 'no overtaken effect notice was exercised' });
if (!stats.extraPpOn || !stats.extraPpPaid || !stats.extraPpKept) failures.push({ cause: 'extra PP was not exercised' });
if (total >= classes.length ** 2 && classPairs.size !== classes.length ** 2) failures.push({ cause: 'not every class pair was played' });
if (total >= classes.length ** 2 && (!stats.maxCombo || !stats.leaderEffects)) failures.push({ cause: 'TSUBUMARU combo / leader effect was not exercised' });
// 拡張入りのデッキを十分に回した時は、30 枚が全部 1 回は出て、攻撃時・回復時・連携が動いていること
if (total >= 200) {
    const unplayed = x1Ids.filter(id => !x1Played.has(id));
    if (unplayed.length) failures.push({ cause: 'x1 cards never played: ' + unplayed.join(', ') });
    if (!stats.onAttack || !stats.onLeaderHeal || !stats.allyCountHit) failures.push({ cause: 'x1 mechanics were not exercised' });
    const geneiUnplayed = geneiIds.filter(id => !geneiPlayed.has(id));
    if (geneiUnplayed.length) failures.push({ cause: 'genei cards never played: ' + geneiUnplayed.join(', ') });
    if (!stats.gutsOnce) failures.push({ cause: 'genei guts was not exercised' });
}
console.log(JSON.stringify({ games: total, classPairs: classPairs.size, ...stats, x1CardsPlayed: x1Played.size, geneiCardsPlayed: geneiPlayed.size, stalls: failures.length, failures }, null, 2));
if (failures.length) process.exitCode = 1;
