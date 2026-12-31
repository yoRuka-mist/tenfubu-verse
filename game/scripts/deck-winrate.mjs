// デッキ同士の勝率を AI 対 AI で測る。全デッキで同じ頭脳（1 ターンの手順を先まで試し、終わりの盤面が一番良い手順を選ぶ）を使う。
// カードごとの専用の判断は入れない（デッキの有利・不利を頭脳の作り込みで変えないため）。
// 使い方: node scripts/deck-winrate.mjs [--games 200] [--set base|all|cpu] [--style normal|face|board] [--width 8] [--jobs 16] [--seed 1] [--out 結果.json] [--patch 変更.json]
//   --patch: { "カードID": { "attack": 3, ... } } の形で、ゲーム本体を変えずに数値だけ差し替えて試す
import { build } from 'esbuild';
import { fork } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const arg = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i < 0 ? fallback : process.argv[i + 1]; };
const GAMES = Number(arg('games', 200)), SET = arg('set', 'base'), STYLE = arg('style', 'normal'), BASE_SEED = Number(arg('seed', 1));

const log = console.log;
console.log = console.warn = console.info = () => {};
const bundle = await build({
    stdin: { contents: "export * from './src/core/engine.ts'; export * from './src/core/multiTarget.ts'; export * from './src/core/cpuDecks.ts'; export { canEvolve, canSuperEvolve } from './src/core/abilities.ts';", resolveDir: fileURLToPath(new URL('..', import.meta.url)) },
    bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent',
});
const E = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const patch = arg('patch') ? JSON.parse(readFileSync(arg('patch'), 'utf8')) : {};
for (const [id, change] of Object.entries(patch)) if (id !== '_decks') {
    const card = E.MOCK_CARDS.find(c => c.id === id); if (!card) throw new Error('no card ' + id);
    Object.assign(card, change);
}

// ===== デッキ（既定の 5 つ。現在は base と all が同じ。cpu は CPU 戦の相手が使う固定デッキ） =====
const deckOf = SET === 'cpu' ? E.getCpuDeck : E.getDefaultDeck;
const swap = (cls, out, add) => {
    const list = deckOf(cls).map(e => ({ ...e }));
    for (const [id, n] of Object.entries(out)) list.find(e => e.cardId === id).count -= n;
    for (const [id, n] of Object.entries(add)) { const e = list.find(x => x.cardId === id); if (e) e.count += n; else list.push({ cardId: id, count: n }); }
    return list.filter(e => e.count > 0);
};
const DECKS = {
    '盞華': ['SENKA', deckOf('SENKA')], 'あじゃ': ['AJA', deckOf('AJA')], 'yoRuka': ['YORUKA', deckOf('YORUKA')],
    'つぶまる': ['TSUBUMARU', deckOf('TSUBUMARU')], '幻影の陣': ['GENEI', deckOf('GENEI')],
};
for (const [name, change] of Object.entries(patch._decks ?? {})) DECKS[name] = [DECKS[name][0], swap(DECKS[name][0], change.out, change.add)];
for (const [name, [cls, list]] of Object.entries(DECKS)) { const v = E.validateDeck(cls, list); if (!v.ok) throw new Error(name + ': ' + v.errors.join(' / ')); }

// ===== 頭脳 =====
const W = { normal: { face: 1, board: 1 }, face: { face: 1.5, board: 0.8 }, board: { face: 0.7, board: 1.25 } }[STYLE];
const LEADER = { damage_cap_3: 8, follower_face_double: 6, guts_once: 5, hamuchan_atk_10: 6, end_turn_self_damage: -5 };
const has = (c, p) => c.passiveAbilities?.includes(p);
const other = id => id === 'p1' ? 'p2' : 'p1';
const hpValue = hp => hp <= 0 ? -50 : hp * 0.7 + Math.min(hp, 10) * 0.8; // 10 以下の体力は重い
const bodyValue = c => {
    let v = 1 + c.currentAttack + c.currentHealth * 0.9;
    if (has(c, 'WARD')) v += 1; if (has(c, 'BANE')) v += 2; if (c.hasBarrier) v += 1.5; if (has(c, 'DOUBLE_ATTACK')) v += c.currentAttack * 0.7;
    if (has(c, 'STEALTH')) v += 1.5; if (has(c, 'AURA')) v += 1; if (has(c, 'DAMAGE_CAP')) v += 1.5; if (has(c, 'GUTS_ONCE')) v += 1.5;
    for (const t of c.triggers ?? []) if (['END_OF_TURN', 'LAST_WORD', 'ON_ATTACK'].includes(t.trigger)) v += 1.2;
    return v;
};
function evaluate(state, me) {
    if (state.winnerId) return state.winnerId === me ? 1e6 : -1e6;
    const a = state.players[me], b = state.players[other(me)];
    const mine = a.board.filter(Boolean), foe = b.board.filter(Boolean);
    const sum = (list, f) => list.reduce((s, c) => s + f(c), 0);
    let v = W.board * (sum(mine, bodyValue) - sum(foe, bodyValue) * 1.1) + hpValue(a.hp) - W.face * hpValue(b.hp);
    v += Math.min(a.hand.length, 8) * 2.2 - Math.min(b.hand.length, 8) * 2.2;
    v += (2 - a.evolutionsUsed) * 2.5 + a.sep * 4; // 使わずに残した進化の値打ち
    v += sum(a.leaderEffects ?? [], e => LEADER[e.id] ?? 5) - sum(b.leaderEffects ?? [], e => LEADER[e.id] ?? 5);
    // 次の相手の番に倒されそうか（守護の体力ぶんは止まるとみる）
    const threat = sum(foe, c => c.currentAttack * (has(c, 'DOUBLE_ATTACK') ? 2 : 1)) - sum(mine.filter(c => has(c, 'WARD')), c => c.currentHealth);
    if (threat >= a.hp) v -= 30; else if (threat + 4 >= a.hp) v -= 8;
    // 次の自分の番に倒せそうか
    const reach = sum(mine, c => c.currentAttack * (has(c, 'DOUBLE_ATTACK') ? 2 : 1)) - sum(foe.filter(c => has(c, 'WARD')), c => c.currentHealth);
    if (reach >= b.hp) v += 8;
    if (a.deck.length < 3) v -= (3 - a.deck.length) * 15;
    return v;
}
function choices(state, me, card, kind, choice) {
    const effects = E.selectEffectsOf(card, kind, choice);
    if (!effects.length) return [{}];
    const slotted = E.slottedSelectEffectsOf(effects);
    if (slotted.length > 0) {
        const c0 = E.selectCandidates(state, me, slotted[0], card.instanceId);
        const c1 = slotted[1] ? E.selectCandidates(state, me, slotted[1], card.instanceId) : [];
        if (slotted.length === 2 && c0.length * c1.length > 0 && c0.length * c1.length <= 9) {
            const pairs = [];
            for (const a of c0) for (const b of c1) if (a !== b) pairs.push({ targetId: a, targetIds: [a, b] });
            if (pairs.length) return pairs;
        }
        return [E.pickCpuTargets(state, me, card, kind, { best: true })];
    }
    if (effects.length > 1 || effects.some(e => e.select)) return [E.pickCpuTargets(state, me, card, kind)];
    const ids = E.selectCandidates(state, me, effects[0], card.instanceId);
    return ids.length ? ids.map(id => ({ targetId: id, targetIds: [id] })) : [{ targetIds: [] }];
}
function moves(state) {
    const me = state.activePlayerId, a = state.players[me], b = state.players[other(me)], out = [];
    const seen = new Set(), first = me === state.firstPlayerId;
    a.hand.forEach((card, cardIndex) => {
        if (!E.canPlayCard(state, me, card) || seen.has(card.id + card.cost)) return;
        seen.add(card.id + card.cost);
        for (const choice of card.playChoices?.map((_, i) => i + 1) ?? [undefined]) {
            for (const t of choices(state, me, card, 'PLAY', choice)) out.push({ type: 'PLAY_CARD', playerId: me, payload: { cardIndex, instanceId: card.instanceId, choice, ...t } });
        }
    });
    if (!first && !a.extraPpActive && !(state.turnCount <= 5 ? a.extraPpUsedEarly : a.extraPpUsedLate) && a.hand.some(c => c.cost === a.pp + 1)) out.push({ type: 'TOGGLE_EXTRA_PP', playerId: me, active: true });
    const ward = b.board.some(c => c && has(c, 'WARD') && !has(c, 'STEALTH'));
    a.board.forEach((card, i) => {
        if (!card) return;
        if (!card.hasEvolved) for (const useSep of [false, true]) {
            if (!(useSep ? E.canSuperEvolve : E.canEvolve)(a, state.turnCount, first)) continue;
            for (const t of choices(state, me, card, useSep ? 'SUPER_EVOLVE' : 'EVOLVE')) for (const choice of (useSep && card.superEvolveChoices?.map((_, n) => n + 1)) || [undefined]) out.push({ type: 'EVOLVE', playerId: me, payload: { followerIndex: i, useSep, choice, ...t } });
        }
        if (!card.canAttack) return;
        const needsWard = ward && !(card.hadStealth || has(card, 'STEALTH'));
        const freshRush = card.turnPlayed === state.turnCount && has(card, 'RUSH') && !has(card, 'STORM');
        if (!needsWard && !freshRush) out.push({ type: 'ATTACK', playerId: me, payload: { attackerIndex: i, targetIndex: -1, targetIsLeader: true } });
        b.board.forEach((t, targetIndex) => { if (t && !has(t, 'STEALTH') && (!needsWard || has(t, 'WARD'))) out.push({ type: 'ATTACK', playerId: me, payload: { attackerIndex: i, targetIndex, targetIsLeader: false } }); });
    });
    return out;
}
const drain = state => {
    for (let n = 0; state.pendingEffects.length && !state.winnerId; n++) {
        if (n > 128) throw new Error('effect chain');
        state = E.gameReducer(state, { type: 'RESOLVE_EFFECT', playerId: state.pendingEffects[0].sourcePlayerId, payload: {} });
    }
    return state;
};
const step = (state, move) => drain(E.gameReducer(state, move));
const shape = s => ['p1', 'p2'].map(id => {
    const p = s.players[id];
    return [
        p.hp, p.pp, p.sep, p.evolutionsUsed, p.extraPpActive,
        p.comboCount ?? 0, p.graveyard.length,
        p.hand.map(c => c.id).sort(),
        p.board.map(c => c && [
            c.id, c.currentAttack, c.currentHealth, c.canAttack, c.attacksMade,
            c.hasBarrier, c.hasEvolved, c.turnPlayed, !!c.immuneToEffects, c.rallyReached ?? 0,
            [...(c.passiveAbilities ?? [])].sort(),
        ]),
        (p.leaderEffects ?? []).map(e => e.id).sort(),
    ];
});
const key = s => JSON.stringify(shape(s));
if (process.argv.includes('--selftest')) {
    const { strict: assert } = await import('node:assert');
    const s = E.initializeGame('p1', 'SENKA', 'p2', 'AJA', 42, true);
    s.turnCount = 10; s.activePlayerId = 'p1';
    const mk = (id, inst, extra = {}) => {
        const d = E.getCardDefinition(id);
        return { ...d, defId: id, instanceId: inst, currentAttack: d.attack, currentHealth: d.health, maxHealth: d.health, canAttack: false, attacksMade: 0, hasEvolved: false, turnPlayed: 10, hasBarrier: false, passiveAbilities: [...(d.passiveAbilities ?? [])], ...extra };
    };
    s.players.p1.sep = 2; s.players.p1.canEvolveThisTurn = true;
    s.players.p1.board = [mk('c_tenmuho_senka', 's0'), mk('c_yuki', 'u1'), mk('c_shieko', 'u2'), mk('c_white_tsubaki', 'u3')];
    const keys = ['u1', 'u2', 'u3'].map(tid => key(step(s, { type: 'EVOLVE', playerId: 'p1', payload: { followerIndex: 0, useSep: true, targetId: tid } })));
    assert.equal(new Set(keys).size, 3, 'storm target must distinguish search keys');
    log('deck-winrate selftest PASS');
    process.exit(0);
}
const WIDTH = Number(arg('width', 8)); // 1 ターンの中で同時に試す道筋の数
/** 1 ターンの手順を探す。引く札・乱数は本物を見ない（山札を混ぜ直し、乱数の種も変えた写しで試す） */
function plan(real, random) {
    const me = real.activePlayerId, root = structuredClone(real);
    root.rngSeed = Math.floor(random() * 1e6);
    const deck = root.players[me].deck;
    for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
    let best = { score: evaluate(root, me), path: [] }, beam = [{ state: root, path: [] }];
    const seen = new Set([key(root)]);
    for (let depth = 0; depth < 16 && beam.length; depth++) {
        const next = [];
        for (const node of beam) for (const move of moves(node.state)) {
            const state = step(node.state, move), k = key(state);
            if (seen.has(k)) continue; seen.add(k);
            const entry = { state, path: [...node.path, { move, after: k }], score: evaluate(state, me) - (state.players[me].extraPpActive ? 0.5 : 0) };
            if (entry.score > best.score) best = entry;
            if (state.winnerId === me) return entry.path;
            if (!state.winnerId) next.push(entry);
        }
        beam = next.sort((x, y) => y.score - x.score).slice(0, WIDTH);
    }
    return best.path;
}
function play(deckA, deckB, seed, aFirst) {
    const random = E.createRNG(seed * 7919 + 17);
    for (let i = 0; i < 5; i++) random();
    let state = E.initializeGame('p1', DECKS[deckA][0], 'p2', DECKS[deckB][0], seed, aFirst, { p1: DECKS[deckA][1], p2: DECKS[deckB][1] });
    for (let turn = 0; turn < 100 && !state.winnerId; turn++) {
        for (let tries = 0; tries < 30 && !state.winnerId; tries++) {
            const path = plan(state, random);
            if (!path.length) break;
            let off = false;
            for (const { move, after } of path) { // 引いた物などが予想と違ったら、そこで考え直す
                state = step(state, move);
                if (state.winnerId) break;
                if (key(state) !== after) { off = true; break; }
            }
            if (!off) break;
        }
        if (!state.winnerId) state = step(state, { type: 'END_TURN', playerId: state.activePlayerId });
    }
    return { winner: state.winnerId, first: state.firstPlayerId, turns: state.turnCount, deckOut: state.winReason === 'DECK_OUT' };
}

// ===== 実行（子プロセスで分けて回す） =====
const names = Object.keys(DECKS), pairs = [];
for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) if (DECKS[names[i]][0] !== DECKS[names[j]][0]) pairs.push([names[i], names[j]]);
if (process.send) {
    process.on('message', ({ a, b, from, to }) => {
        const r = { a, b, wins: 0, games: 0, firstWins: 0, turns: 0, deckOuts: 0, draws: 0, errors: [] };
        for (let g = from; g < to; g++) {
            try {
                const x = play(a, b, BASE_SEED * 100003 + g * 31 + names.indexOf(a) * 1009 + names.indexOf(b) * 9176, g % 2 === 0);
                if (!x.winner) { r.draws++; continue; }
                r.games++; r.turns += x.turns; if (x.winner === 'p1') r.wins++; if (x.winner === x.first) r.firstWins++; if (x.deckOut) r.deckOuts++;
            } catch (e) { r.errors.push(String(e.message).slice(0, 120)); }
        }
        process.send(r);
    });
    process.send('ready');
} else {
    const CHUNK = 10, queue = [], total = {};
    for (let g = 0; g < GAMES; g += CHUNK) for (const [a, b] of pairs) queue.push({ a, b, from: g, to: Math.min(GAMES, g + CHUNK) });
    const started = Date.now();
    await Promise.all(Array.from({ length: Math.min(Number(arg('jobs', 16)), queue.length) }, () => new Promise((done, fail) => {
        const child = fork(fileURLToPath(import.meta.url), process.argv.slice(2));
        const feed = () => { const job = queue.shift(); if (job) child.send(job); else { child.kill(); done(); } };
        child.on('error', fail);
        child.on('message', r => {
            if (r !== 'ready') { const t = total[r.a + '|' + r.b] ??= { wins: 0, games: 0, firstWins: 0, turns: 0, deckOuts: 0, draws: 0, errors: [] }; for (const k of Object.keys(t)) t[k] = k === 'errors' ? t[k].concat(r[k]) : t[k] + r[k]; }
            feed();
        });
    })));
    const all = Object.values(total), games = all.reduce((s, t) => s + t.games, 0), errors = all.flatMap(t => t.errors);
    const rate = (a, b) => { const x = total[a + '|' + b], y = total[b + '|' + a]; return x ? x.wins / x.games : y ? 1 - y.wins / y.games : null; };
    // 自分以外のクラスとの平均（クラスごとに同じ重さ）
    const overall = names.map(n => { const by = {}; for (const m of names) { const r = rate(n, m); if (r !== null) (by[DECKS[m][0]] ??= []).push(r); } const c = Object.values(by).map(l => l.reduce((s, x) => s + x, 0) / l.length); return [n, c.reduce((s, x) => s + x, 0) / c.length]; }).sort((x, y) => y[1] - x[1]);
    log(`${games} 試合・${STYLE}・${Math.round((Date.now() - started) / 1000)} 秒・引き分け ${all.reduce((s, t) => s + t.draws, 0)}・エラー ${errors.length}${errors.length ? ' ' + [...new Set(errors)].slice(0, 3).join(' / ') : ''}`);
    log(`先攻の勝率 ${(100 * all.reduce((s, t) => s + t.firstWins, 0) / games).toFixed(1)}%・平均 ${(all.reduce((s, t) => s + t.turns, 0) / games).toFixed(1)} ターン・山札切れ ${all.reduce((s, t) => s + t.deckOuts, 0)}`);
    for (const [n, r] of overall) log(`${(r * 100).toFixed(1)}%  ${n}   ` + names.map(m => { const x = rate(n, m); return x === null ? null : `${m} ${(x * 100).toFixed(0)}`; }).filter(Boolean).join(' / '));
    if (arg('out')) writeFileSync(arg('out'), JSON.stringify({ games: GAMES, style: STYLE, set: SET, patch, overall, total }, null, 1));
}
