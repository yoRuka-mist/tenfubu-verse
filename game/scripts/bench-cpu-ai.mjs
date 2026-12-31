// 本番 CPU AI ベンチマーク: 新 HARD（ビームサーチ）vs 簡易貪欲AI（旧HARD近似）、および新 HARD vs 新 NORMAL
// 使い方: node scripts/bench-cpu-ai.mjs [--pairs-per-matchup 2]  （総試合数 = 25通り × 先後2 × pairs）
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const arg = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i < 0 ? fallback : process.argv[i + 1]; };
const PAIRS_PER_MATCHUP = Number(arg('pairs-per-matchup', arg('games', 2)));

const origLog = console.log;
const origWarn = console.warn;
const origInfo = console.info;
console.log = console.warn = console.info = () => {};

const bundle = await build({
    stdin: {
        contents: `
            export * from './src/core/engine.ts';
            export * from './src/core/multiTarget.ts';
            export * from './src/core/cardsApproved.ts';
            export * from './src/core/cpuDecks.ts';
            export * from './src/ai/turnPlanner.ts';
            export * from './src/ai/opponentPolicy.ts';
        `,
        resolveDir: fileURLToPath(new URL('..', import.meta.url)),
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
    logLevel: 'silent',
});
const E = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
E.setEngineSimulationMode(true);

const CLASSES = ['SENKA', 'AJA', 'YORUKA', 'TSUBUMARU', 'GENEI'];
const CLASS_NAMES = { SENKA: '盞華', AJA: 'あじゃ', YORUKA: 'Y', TSUBUMARU: 'つぶまる', GENEI: '幻影の陣' };
const DECKS = Object.fromEntries(CLASSES.map(c => [c, E.getCpuDeck(c)]));

const drain = (s) => {
    let cur = s;
    for (let n = 0; cur.pendingEffects.length && !cur.winnerId && n < 128; n++) {
        cur = E.gameReducer(cur, { type: 'RESOLVE_EFFECT', playerId: cur.pendingEffects[0].sourcePlayerId, payload: {} });
    }
    return cur;
};

// 旧 GameScreen.tsx HARD 相当（3段階固定の貪欲法: Play最大5枚 → Evolve1回 → Attack、エクストラPP未使用）
function runLegacyGreedyTurn(state, pid) {
    const enemyPid = pid === 'p1' ? 'p2' : 'p1';
    const policy = E.getOpponentAwarePolicy(state.players[pid].class, state.players[enemyPid].class);
    let cur = state;

    const scoreCard = (c, st) => {
        let sc = c.cost * 10;
        const foeHp = st.players[enemyPid].hp;
        const foeBoard = st.players[enemyPid].board.filter(Boolean);
        if (c.passiveAbilities?.includes('STORM')) sc += foeHp <= 10 ? 100 : 30;
        if (foeBoard.length > 0) {
            for (const t of c.triggers ?? []) if (t.trigger === 'FANFARE') {
                for (const ef of t.effects ?? []) {
                    if (ef.type === 'DESTROY') sc += 70;
                    if (ef.type === 'RANDOM_DESTROY') sc += 45 * (ef.value || 1);
                    if (ef.type === 'DAMAGE' && ef.targetType !== 'SELF') sc += 35;
                    if (ef.type === 'AOE_DAMAGE') sc += 25 * Math.min(foeBoard.length, 3);
                }
            }
        }
        return sc;
    };

    // 1. Play (max 5)
    for (let played = 0; played < 5 && !cur.winnerId; played++) {
        const ai = cur.players[pid];
        const aiBoard = ai.board.filter(Boolean);
        const playable = ai.hand
            .map((c, idx) => ({ c, idx }))
            .filter(({ c }) => E.canPlayCard(cur, pid, c))
            .filter(({ c }) => E.defIdOf(c) !== 's_final_cannon' || cur.players[enemyPid].hp > 5)
            .filter(({ c }) => {
                const effs = E.selectEffectsOf(c, 'PLAY');
                if (effs.length > 0 && effs.every(e => e.targetType === 'SELECT_ALLY_FOLLOWER' || e.targetType === 'SELECT_OTHER_ALLY_FOLLOWER') && aiBoard.length === 0) return false;
                const trade = E.allyEnemyDestroyTradeValue(cur, pid, c);
                return trade === null || trade >= 0;
            })
            .sort((a, b) => scoreCard(b.c, cur) - scoreCard(a.c, cur));
        if (!playable.length) break;
        const pick = playable[0];
        const choice = E.cpuPlayChoice(pick.c, cur.players[pid], cur.players[enemyPid]);
        const targets = E.pickCpuTargets(cur, pid, pick.c, 'PLAY', { best: true });
        cur = drain(E.gameReducer(cur, {
            type: 'PLAY_CARD', playerId: pid,
            payload: { cardIndex: pick.idx, instanceId: pick.c.instanceId, choice, targetId: targets.targetId, targetIds: targets.targetIds },
        }));
    }

    // 2. Evolve (max 1)
    if (!cur.winnerId) {
        const ai = cur.players[pid];
        const isFirst = pid === cur.firstPlayerId;
        const useSep = E.canPlayerEvolve(ai, cur.turnCount, isFirst, true);
        const canEv = useSep || E.canPlayerEvolve(ai, cur.turnCount, isFirst, false);
        if (canEv) {
            const cands = ai.board
                .map((c, i) => ({ c, i }))
                .filter(({ c }) => c && !c.hasEvolved)
                .sort((a, b) => (b.c.cost + (b.c.triggers?.some(t => t.trigger === (useSep ? 'SUPER_EVOLVE' : 'EVOLVE')) ? 10 : 0)) - (a.c.cost + (a.c.triggers?.some(t => t.trigger === (useSep ? 'SUPER_EVOLVE' : 'EVOLVE')) ? 10 : 0)));
            if (cands.length) {
                const t = cands[0];
                const targets = E.pickCpuTargets(cur, pid, t.c, useSep ? 'SUPER_EVOLVE' : 'EVOLVE', { best: true });
                cur = drain(E.gameReducer(cur, {
                    type: 'EVOLVE', playerId: pid,
                    payload: { followerIndex: t.i, useSep, targetId: targets.targetId, targetIds: targets.targetIds, choice: E.cpuEvolveChoice(t.c, useSep, cur.players[enemyPid]) },
                }));
            }
        }
    }

    // 3. Attack
    const rejected = new Set();
    for (let att = 0; att < 15 && !cur.winnerId; att++) {
        const aiBoard = cur.players[pid].board;
        const foeBoard = cur.players[enemyPid].board;
        let moved = false;
        for (let i = 0; i < aiBoard.length; i++) {
            const a = aiBoard[i];
            if (!a || !a.canAttack || !E.hasAttacksLeft(a) || rejected.has(a.instanceId)) continue;
            const ignoresWard = a.passiveAbilities?.includes('STEALTH') || a.hadStealth;
            const wardIdx = ignoresWard ? -1 : foeBoard.findIndex(c => c && c.passiveAbilities?.includes('WARD') && !c.passiveAbilities?.includes('STEALTH'));
            const canFace = a.passiveAbilities?.includes('STORM') || a.turnPlayed !== cur.turnCount;
            let ti = -1;
            let isLeader = canFace;
            if (wardIdx >= 0) {
                ti = wardIdx;
                isLeader = false;
            } else {
                const targets = foeBoard.map((c, idx) => ({ c, idx })).filter(({ c }) => c && !c.passiveAbilities?.includes('STEALTH') && !c.passiveAbilities?.includes('AURA'));
                let bestScore = canFace ? 0 : -1000;
                for (const { c: d, idx } of targets) {
                    const kills = a.currentAttack > 0 && !d.hasBarrier && (a.passiveAbilities?.includes('BANE') || a.currentAttack >= d.currentHealth);
                    const dies = d.currentAttack > 0 && !a.hasBarrier && (d.passiveAbilities?.includes('BANE') || d.currentAttack >= a.currentHealth);
                    let sc = kills ? Math.round(44 * policy.tradeBias) + d.currentAttack * 5 + (dies ? 0 : 26) : (dies ? -72 : 4);
                    if (sc > bestScore) { bestScore = sc; ti = idx; isLeader = false; }
                }
                if (ti === -1 && !canFace) continue;
            }
            const beforeAttacks = a.attacksMade || 0;
            cur = drain(E.gameReducer(cur, {
                type: 'ATTACK', playerId: pid,
                payload: { attackerIndex: i, targetIndex: ti, targetIsLeader: isLeader, attackerInstanceId: a.instanceId, targetInstanceId: isLeader ? undefined : foeBoard[ti]?.instanceId },
            }));
            const afterA = cur.players[pid].board.find(c => c?.instanceId === a.instanceId);
            if (afterA && afterA.canAttack && (afterA.attacksMade || 0) === beforeAttacks) rejected.add(a.instanceId);
            moved = true;
            break;
        }
        if (!moved) break;
    }
    return cur;
}

function runPlannerTurn(state, pid, difficulty, stats, seedBase) {
    let cur = state;
    const totalBudgetMs = difficulty === 'HARD' ? 1200 : 500;
    let spent = 0;
    let searches = 0;
    let steps = 0;
    let queue = [];
    let idMap = new Map();
    const maxSteps = 24;
    const maxReplans = 10;

    while (steps < maxSteps && !cur.winnerId && cur.activePlayerId === pid) {
        if (queue.length === 0) {
            if (searches >= maxReplans || spent >= totalBudgetMs) break;
            searches++;
            if (searches === 1) stats.initialSearches++;
            else stats.replans++;
            const res = E.planCpuTurn(cur, {
                difficulty,
                timeBudgetMs: Math.max(20, totalBudgetMs - spent),
                seed: seedBase + searches * 131,
            });
            stats.thinkTimes.push(res.elapsedMs);
            if (res.timedOut) stats.timeouts++;
            spent += res.elapsedMs;
            if (!res.steps.length) break;
            queue = [...res.steps];
            idMap = new Map();
        }
        const step = queue.shift();
        const before = cur;
        const beforeKey = E.computeExpectedKey(before, pid);
        const action = E.resolvePlannedAction(before, pid, step.move, idMap);
        if (!action) { stats.resolveFailures++; queue = []; idMap = new Map(); continue; }
        cur = action.type === 'TOGGLE_EXTRA_PP' ? E.gameReducer(cur, action) : drain(E.gameReducer(cur, action));
        if (cur.winnerId || cur.activePlayerId !== pid) break;
        const afterKey = E.computeExpectedKey(cur, pid);
        if (afterKey === beforeKey) { stats.rejected++; queue = []; idMap = new Map(); continue; }
        const bound = E.bindStepSpawnedIds(idMap, step, before, cur, pid);
        if (!bound) { stats.bindFailures++; queue = []; idMap = new Map(); }
        else if (afterKey !== step.expectedKey) { stats.keyMismatches++; queue = []; idMap = new Map(); }
        steps++;
    }
    stats.turns++;
    stats.replanCounts.push(Math.max(0, searches - 1));
    return cur;
}

const makeStats = () => ({
    thinkTimes: [],
    turns: 0,
    initialSearches: 0,
    replans: 0,
    replanCounts: [],
    resolveFailures: 0,
    bindFailures: 0,
    keyMismatches: 0,
    rejected: 0,
    timeouts: 0,
});

function playMatch(clsA, agentA, clsB, agentB, seed, aFirst, statsA) {
    let st = E.initializeGame('A', clsA, 'B', clsB, seed, aFirst, { p1: DECKS[clsA], p2: DECKS[clsB] });
    for (let t = 0; t < 80 && !st.winnerId; t++) {
        const pid = st.activePlayerId;
        const agent = pid === 'p1' ? agentA : agentB;
        const turnSeed = seed * 31 + t * 97 + (pid === 'p1' ? 1 : 2);
        if (agent === 'LEGACY_HARD') st = runLegacyGreedyTurn(st, pid);
        else st = runPlannerTurn(st, pid, agent, pid === 'p1' ? statsA : makeStats(), turnSeed);
        if (!st.winnerId) st = drain(E.gameReducer(st, { type: 'END_TURN', playerId: st.activePlayerId }));
    }
    return st.winnerId === 'p1' ? 'A' : st.winnerId === 'p2' ? 'B' : 'DRAW';
}

function percentile(arr, p) {
    if (!arr.length) return 0;
    const s = [...arr].sort((a, b) => a - b);
    return s[Math.min(s.length - 1, Math.floor(s.length * p))];
}

function runSuite(label, agentA, agentB) {
    const statsA = makeStats();
    const byClass = Object.fromEntries(CLASSES.map(c => [c, { w: 0, l: 0, d: 0 }]));
    let w = 0, l = 0, d = 0;
    let seed = 1000;
    for (const cA of CLASSES) {
        for (const cB of CLASSES) {
            for (let k = 0; k < PAIRS_PER_MATCHUP; k++) {
                for (const aFirst of [true, false]) {
                    const res = playMatch(cA, agentA, cB, agentB, seed++, aFirst, statsA);
                    if (res === 'A') { w++; byClass[cA].w++; }
                    else if (res === 'B') { l++; byClass[cA].l++; }
                    else { d++; byClass[cA].d++; }
                }
            }
        }
    }
    const total = w + l + d;
    const avgReplans = statsA.replanCounts.length ? (statsA.replanCounts.reduce((a, b) => a + b, 0) / statsA.replanCounts.length).toFixed(2) : '0';
    origLog(`\n=== ${label} (${total}試合) ===`);
    origLog(`総合: ${w}勝 ${l}敗 ${d}分 (勝率 ${((w / total) * 100).toFixed(1)}%)`);
    origLog(`思考時間: P50=${percentile(statsA.thinkTimes, 0.5).toFixed(1)}ms / P95=${percentile(statsA.thinkTimes, 0.95).toFixed(1)}ms / 初回探索=${statsA.initialSearches} / 再探索=${statsA.replans} (平均${avgReplans}/手番) / 解決失敗=${statsA.resolveFailures} / ID対応付け失敗=${statsA.bindFailures} / 期待状態不一致=${statsA.keyMismatches} / 拒否=${statsA.rejected} / タイムアウト=${statsA.timeouts}`);
    origLog('クラス別（A側）:');
    for (const c of CLASSES) {
        const b = byClass[c];
        const t = b.w + b.l + b.d;
        origLog(`  ${CLASS_NAMES[c]}: ${b.w}勝 ${b.l}敗 (${((b.w / t) * 100).toFixed(1)}%)`);
    }
}

runSuite('新HARD（ビームサーチ） vs 簡易貪欲AI（旧HARD近似）', 'HARD', 'LEGACY_HARD');
runSuite('新HARD vs 新NORMAL', 'HARD', 'NORMAL');

console.log = origLog;
console.warn = origWarn;
console.info = origInfo;
E.setEngineSimulationMode(false);
