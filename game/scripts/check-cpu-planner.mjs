// 本番 CPU ビームサーチ（src/ai/turnPlanner.ts）および reducer 不変性の TDD 単体テスト
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const resolveDir = fileURLToPath(new URL('..', import.meta.url));
let E;
const log = console.log;
const warn = console.warn;
const info = console.info;

try {
    const bundle = await build({
        stdin: {
            contents: `
                export * from './src/core/engine.ts';
                export * from './src/core/multiTarget.ts';
                export * from './src/ai/turnPlanner.ts';
            `,
            resolveDir,
        },
        bundle: true,
        platform: 'node',
        format: 'esm',
        write: false,
        logLevel: 'silent',
    });
    E = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
} catch (err) {
    console.error('RED (expected before turnPlanner.ts exists):', err.message);
    process.exit(1);
}

const {
    gameReducer, initializeGame, getCardDefinition,
    canPlayCard, isValidPlayTargets, isValidEvolveTargets, canPlayerEvolve,
    planCpuTurn, planCpuTurnAsync, computeExpectedKey, resolvePlannedAction, bindStepSpawnedIds,
    setEngineSimulationMode, resetSimulationRandomFlag, consumeSimulationRandomFlag,
} = E;

let seq = 0;
const hand = (id, extra = {}) => ({ ...getCardDefinition(id), instanceId: `cp_${++seq}`, ...extra });
const unit = (id, extra = {}) => {
    const c = hand(id);
    return {
        ...c,
        defId: c.defId ?? c.id,
        currentAttack: c.attack ?? 0,
        currentHealth: c.health ?? 1,
        maxHealth: c.health ?? 1,
        canAttack: true,
        attacksMade: 0,
        hasEvolved: false,
        turnPlayed: 1,
        hasBarrier: c.passiveAbilities?.includes('BARRIER') ?? false,
        passiveAbilities: c.passiveAbilities ? [...c.passiveAbilities] : [],
        ...extra,
    };
};
const setup = (p1Cls = 'TSUBUMARU', p2Cls = 'AJA', first = true) => {
    const s = initializeGame('CPU', p1Cls, 'YOU', p2Cls, 12345, first);
    s.turnCount = 9;
    s.activePlayerId = 'p1';
    for (const p of Object.values(s.players)) {
        Object.assign(p, {
            pp: 10, maxPp: 10, hp: 20, maxHp: 20, sep: 1, evolutionsUsed: 0,
            canEvolveThisTurn: true, extraPpActive: false, extraPpUsedEarly: false, extraPpUsedLate: false,
            comboCount: 0, hamuchanSummonedCount: 0, leaderEffects: [],
            hand: [], board: [], graveyard: [],
        });
    }
    s.pendingEffects = [];
    return s;
};
const drain = (s) => {
    let n = 0;
    while (s.pendingEffects.length && !s.winnerId) {
        assert.ok(n++ < 128, 'pendingEffects loop');
        s = gameReducer(s, { type: 'RESOLVE_EFFECT', playerId: s.pendingEffects[0].sourcePlayerId, payload: {} });
    }
    return s;
};
const applyPlan = (s, plan, { allowReplanStop = false } = {}) => {
    let cur = s;
    const idMap = new Map();
    for (const step of plan) {
        const before = cur;
        const action = resolvePlannedAction(cur, cur.activePlayerId, step.move, idMap);
        assert.ok(action, `action must resolve cleanly: ${JSON.stringify(step.move)}`);
        if (action.type === 'TOGGLE_EXTRA_PP') {
            cur = gameReducer(cur, action);
        } else {
            cur = drain(gameReducer(cur, action));
        }
        const bound = bindStepSpawnedIds(idMap, step, before, cur, before.activePlayerId);
        if (!bound) {
            if (allowReplanStop) return cur;
            assert.fail(`spawned IDs must bind cleanly: ${step.move.type}`);
        }
        if (cur.winnerId) break;
    }
    return cur;
};

try {
    console.log = () => {};
    console.warn = () => {};
    console.info = () => {};

    // 1) Reducer 不変性: REDUCE_ALL_HAND_COST / ON_ENEMY_FOLLOWER_DESTROY / ON_EVOLVE で親状態が書き換わらず、子状態だけ軽減される
    {
        const s1 = setup();
        const original = hand('c_irakuma');
        const originalCost = original.cost;
        s1.players.p1.hand = [original, hand('s_animal_paradise')];
        s1.players.p1.pp = 10;
        const s1After = drain(gameReducer(s1, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 1, instanceId: s1.players.p1.hand[1].instanceId } }));
        assert.equal(original.cost, originalCost, 'REDUCE_ALL_HAND_COST must not mutate parent hand card');
        assert.equal(original.baseCost, undefined, 'REDUCE_ALL_HAND_COST must not mutate parent baseCost');
        assert.equal(s1After.players.p1.hand.find(c => c.instanceId === original.instanceId).cost, 5, 'child cost must reduce 6 -> 5');

        const s2 = setup();
        const irakuma = hand('c_irakuma');
        s2.players.p1.hand = [irakuma];
        s2.players.p1.board = [unit('c_yuki', { currentAttack: 4, currentHealth: 4 })];
        s2.players.p2.board = [unit('c_dog', { currentAttack: 1, currentHealth: 1 })];
        const s2After = gameReducer(s2, { type: 'ATTACK', playerId: 'p1', payload: { attackerIndex: 0, targetIndex: 0, targetIsLeader: false } });
        assert.equal(irakuma.cost, 6, 'ON_ENEMY_FOLLOWER_DESTROY must not mutate parent hand card');
        assert.equal(s2After.players.p1.hand[0].cost, 5, 'child irakuma cost must reduce 6 -> 5');

        const s3 = setup();
        const evoDiscount = hand('c_dog', { cost: 4, handEffect: { trigger: 'ON_EVOLVE', effect: 'COST_REDUCTION', value: 2 } });
        s3.players.p1.hand = [evoDiscount];
        s3.players.p1.board = [unit('c_yuki')];
        const s3After = gameReducer(s3, { type: 'EVOLVE', playerId: 'p1', payload: { followerIndex: 0, useSep: false } });
        assert.equal(evoDiscount.cost, 4, 'ON_EVOLVE must not mutate parent hand card');
        assert.equal(s3After.players.p1.hand[0].cost, 2, 'child ON_EVOLVE cost must reduce 4 -> 2');
    }

    // 2) 情報遮蔽（ズル防止）: 必須ドローを含む局面 & 相手 hamuchan_storm の非公開手札で完全一致を検証
    {
        // 2a: 必須ドロー（c_tsubumaru のみ）で自分山札の元順・相手手札・相手山札・rngSeed を変えても一致
        const sA = setup('TSUBUMARU', 'SENKA', true);
        sA.players.p1.pp = 10;
        sA.players.p1.canEvolveThisTurn = false;
        sA.players.p1.hand = [hand('c_tsubumaru')];
        sA.players.p1.board = [];
        sA.players.p1.deck = [hand('c_dog'), hand('c_panda'), hand('TOKEN_HAMUCHAN'), hand('c_ikirin')];
        sA.players.p2.board = [];
        sA.players.p2.hand = [hand('s_final_cannon'), hand('c_senka_knuckler')];
        sA.players.p2.deck = [hand('c_senka_knuckler'), hand('c_yuki')];
        const sB = structuredClone(sA);
        sB.players.p2.hand = [hand('TOKEN_HAMUCHAN'), hand('TOKEN_HAMUCHAN')];
        sB.players.p2.deck = [hand('TOKEN_HAMUCHAN'), hand('TOKEN_OOMORI_RICE')];
        sB.players.p1.deck.reverse();
        sB.rngSeed = 987654;
        const pA = planCpuTurn(sA, { difficulty: 'HARD', seed: 999, timeBudgetMs: 10000, maxNodes: 300 });
        const pB = planCpuTurn(sB, { difficulty: 'HARD', seed: 999, timeBudgetMs: 10000, maxNodes: 300 });
        assert.ok(pA.steps.length > 0, 'forced draw plan must not be empty');
        assert.equal(pA.steps[0].move.type, 'PLAY_CARD', 'step 0 must play c_tsubumaru');
        const afterDrawA = applyPlan(sA, [pA.steps[0]], { allowReplanStop: true });
        assert.ok(afterDrawA.players.p1.deck.length < sA.players.p1.deck.length, 'forced draw test must actually shrink deck');
        assert.deepEqual(pA.steps.map(x => x.move.type), pB.steps.map(x => x.move.type), 'hidden info must not affect plan');
        assert.deepEqual(pA.steps.map(x => x.expectedKey), pB.steps.map(x => x.expectedKey), 'hidden info must not affect expected keys');
        assert.equal(pA.bestScore, pB.bestScore, 'hidden info must not affect bestScore');

        // 2b: 相手の hamuchan_storm 評価は相手手札の中身を参照しない
        const hA = setup('SENKA', 'TSUBUMARU', true);
        hA.players.p1.pp = 0;
        hA.players.p1.canEvolveThisTurn = false;
        hA.players.p2.leaderEffects = [{ id: 'hamuchan_storm', description: '' }];
        hA.players.p2.hand = [hand('c_hamu_king'), hand('s_hamuchan_gather'), hand('c_tsubumaru_human')];
        const hB = structuredClone(hA);
        hB.players.p2.hand = [hand('c_dog'), hand('c_dog'), hand('c_dog')];
        const rHA = planCpuTurn(hA, { difficulty: 'HARD', seed: 123, timeBudgetMs: 10000, maxNodes: 200 });
        const rHB = planCpuTurn(hB, { difficulty: 'HARD', seed: 123, timeBudgetMs: 10000, maxNodes: 200 });
        assert.equal(rHA.bestScore, rHB.bestScore, 'opponent hamuchan_storm must not leak opponent hand');
        assert.deepEqual(rHA.steps.map(x => x.move.type), rHB.steps.map(x => x.move.type));
        assert.deepEqual(rHA.steps.map(x => x.expectedKey), rHB.steps.map(x => x.expectedKey));
    }

    // 3) つぶまるコンボ・リーサル: 0コスト→1コスト→真の姿(3コスト疾走・コンボバフ) で HP3 を倒す
    {
        const s = setup('TSUBUMARU', 'AJA', true);
        s.players.p1.pp = 4;
        s.players.p1.hp = 15;
        s.players.p2.hp = 3;
        s.players.p1.canEvolveThisTurn = false;
        s.players.p1.hand = [hand('c_tsubumaru_truth'), hand('TOKEN_OOMORI_RICE'), hand('TOKEN_HAMUCHAN')];
        const beforeSnap = structuredClone(s);
        const res = planCpuTurn(s, { difficulty: 'HARD', seed: 7 });
        assert.deepEqual(s.players.p1.hand, beforeSnap.players.p1.hand, 'planCpuTurn must not mutate parent state');
        const end = applyPlan(s, res.steps);
        assert.equal(end.winnerId, 'p1', 'combo order must achieve lethal on HP 3');
    }

    // 4) 満盤→相打ち空き作り→10体目ハムチャン＋疾走リーサル
    {
        const s = setup('TSUBUMARU', 'AJA', true);
        s.turnCount = 10;
        s.players.p1.pp = 1;
        s.players.p1.canEvolveThisTurn = false;
        s.players.p1.hamuchanSummonedCount = 9;
        s.players.p1.leaderEffects = [
            { id: 'hamuchan_storm', description: '' },
            { id: 'hamuchan_atk_10', description: '' },
        ];
        s.players.p1.board = [
            unit('TOKEN_HAMUCHAN', { currentAttack: 1, currentHealth: 1, canAttack: true, turnPlayed: 10, passiveAbilities: ['RUSH'] }),
            unit('c_shieko', { currentAttack: 0, currentHealth: 3, canAttack: false, turnPlayed: 10 }),
            unit('c_shieko', { currentAttack: 0, currentHealth: 3, canAttack: false, turnPlayed: 10 }),
            unit('c_shieko', { currentAttack: 0, currentHealth: 3, canAttack: false, turnPlayed: 10 }),
            unit('c_shieko', { currentAttack: 0, currentHealth: 3, canAttack: false, turnPlayed: 10 }),
        ];
        s.players.p1.hand = [hand('TOKEN_HAMUCHAN')];
        s.players.p2.hp = 2;
        s.players.p2.board = [unit('c_barura', { currentAttack: 3, currentHealth: 4 })];
        const res = planCpuTurn(s, { difficulty: 'HARD', seed: 11 });
        const end = applyPlan(s, res.steps);
        assert.equal(end.winnerId, 'p1', 'must free board slot and play 10th hamuchan for 2 damage storm lethal');
    }

    // 5) 守護突破→疾走リーサル
    {
        const s = setup('SENKA', 'AJA', true);
        s.turnCount = 10;
        s.players.p1.pp = 3;
        s.players.p1.canEvolveThisTurn = false;
        s.players.p1.board = [
            unit('c_yuki', { currentAttack: 3, currentHealth: 2, canAttack: true, turnPlayed: 10, passiveAbilities: ['RUSH'] }),
            unit('c_shieko', { currentAttack: 4, currentHealth: 2, canAttack: true, turnPlayed: 9 }),
        ];
        s.players.p2.hp = 4;
        s.players.p2.board = [unit('c_tsubumaru', { currentAttack: 1, currentHealth: 3, passiveAbilities: ['WARD'] })];
        const res = planCpuTurn(s, { difficulty: 'HARD', seed: 13 });
        const end = applyPlan(s, res.steps);
        assert.equal(end.winnerId, 'p1', 'must clear ward with rush unit before lethal face attack');
    }

    // 6) エクストラPP同梱プレイ & 無駄撃ち防止
    {
        // 後攻4PPで5コスト(c_tsulion)を出せる
        const sNeed = setup('TSUBUMARU', 'AJA', false); // p2 first => p1 second
        sNeed.turnCount = 4;
        sNeed.players.p1.pp = 4;
        sNeed.players.p1.maxPp = 4;
        sNeed.players.p1.canEvolveThisTurn = false;
        sNeed.players.p1.hand = [hand('c_tsulion')];
        sNeed.players.p2.board = [unit('c_shieko', { currentAttack: 2, currentHealth: 3 })];
        const rNeed = planCpuTurn(sNeed, { difficulty: 'HARD', seed: 17 });
        assert.ok(rNeed.steps.some(st => st.move.type === 'TOGGLE_EXTRA_PP'), 'must bundle TOGGLE_EXTRA_PP when extra 1 PP enables play');
        const endNeed = applyPlan(sNeed, rNeed.steps, { allowReplanStop: true });
        assert.equal(endNeed.players.p1.board.filter(c => c?.defId === 'c_tsulion').length, 1);

        // 後攻4PPで3コスト1枚しか無い場合はエクストラPPを使わない
        const sIdle = setup('TSUBUMARU', 'AJA', false);
        sIdle.turnCount = 4;
        sIdle.players.p1.pp = 4;
        sIdle.players.p1.maxPp = 4;
        sIdle.players.p1.canEvolveThisTurn = false;
        sIdle.players.p1.hand = [hand('c_ikirin')];
        const rIdle = planCpuTurn(sIdle, { difficulty: 'HARD', seed: 19 });
        assert.equal(rIdle.steps.some(st => st.move.type === 'TOGGLE_EXTRA_PP'), false, 'must NOT waste TOGGLE_EXTRA_PP when unnecessary');
    }

    // 7) ターン終了時自傷の敗北回避: HP=1 で end_turn_self_damage あり、回復か guts_once を選べる
    {
        const s = setup('GENEI', 'AJA', true);
        s.players.p1.hp = 1;
        s.players.p1.pp = 3;
        s.players.p1.canEvolveThisTurn = false;
        s.players.p1.leaderEffects = [{ id: 'end_turn_self_damage', description: '' }];
        s.players.p1.hand = [hand('TOKEN_OOMORI_RICE')]; // 0コスト 3回復
        const res = planCpuTurn(s, { difficulty: 'HARD', seed: 23 });
        const after = drain(gameReducer(applyPlan(s, res.steps), { type: 'END_TURN', playerId: 'p1' }));
        assert.equal(after.winnerId, undefined, 'must heal to avoid end_turn_self_damage suicide');
        assert.ok(after.players.p1.hp >= 1);
    }

    // 8) 対象・選択式の合法性: s_michizure_onibi / s_knuckle_four / c_tenmuho_senka 超進化
    {
        const s1 = setup('YORUKA', 'AJA', true);
        s1.players.p1.pp = 2;
        s1.players.p1.canEvolveThisTurn = false;
        s1.players.p1.board = [unit('TOKEN_HAMUCHAN')];
        s1.players.p1.hand = [hand('s_michizure_onibi')];
        s1.players.p2.board = [unit('c_god_aja', { currentAttack: 7, currentHealth: 7 })];
        const r1 = planCpuTurn(s1, { difficulty: 'HARD', seed: 29 });
        assert.ok(r1.steps.length > 0, 's_michizure_onibi plan must not be empty');
        assert.ok(r1.steps.some(st => st.move.type === 'PLAY_CARD' && st.move.defId === 's_michizure_onibi'), 'must play s_michizure_onibi');
        applyPlan(s1, r1.steps);

        const s2 = setup('SENKA', 'AJA', true);
        s2.players.p1.pp = 10;
        s2.players.p1.hand = [hand('s_knuckle_four')];
        s2.players.p2.board = [unit('c_yuki'), unit('c_shieko'), unit('c_barura')];
        const r2 = planCpuTurn(s2, { difficulty: 'HARD', seed: 31 });
        assert.ok(r2.steps.length > 0, 's_knuckle_four plan must not be empty');
        assert.ok(r2.steps.some(st => st.move.type === 'PLAY_CARD' && st.move.defId === 's_knuckle_four'), 'must play s_knuckle_four');
        applyPlan(s2, r2.steps);

        const s3 = setup('SENKA', 'AJA', true);
        s3.turnCount = 10;
        s3.players.p1.pp = 0;
        s3.players.p1.sep = 2;
        s3.players.p1.board = [unit('c_tenmuho_senka', { turnPlayed: 10 }), unit('c_yuki', { turnPlayed: 10, canAttack: false })];
        s3.players.p2.hp = 8;
        const r3 = planCpuTurn(s3, { difficulty: 'HARD', seed: 37 });
        assert.ok(r3.steps.some(st => st.move.type === 'EVOLVE' && st.move.useSep && st.move.followerDefId === 'c_tenmuho_senka'), 'must super-evolve tenmuho senka');
        applyPlan(s3, r3.steps);
    }

    // 9) expectedKey による差分検知
    {
        const s = setup('TSUBUMARU', 'AJA', true);
        const k1 = computeExpectedKey(s, 'p1');
        const s2 = structuredClone(s);
        s2.players.p1.hand.push(hand('c_dog'));
        const k2 = computeExpectedKey(s2, 'p1');
        assert.notEqual(k1, k2, 'drawing a card must change expectedKey');
        const s3 = structuredClone(s);
        s3.players.p1.hamuchanSummonedCount = 1;
        assert.notEqual(k1, computeExpectedKey(s3, 'p1'), 'hamuchanSummonedCount must affect expectedKey');
    }

    // 10) 非同期探索の予算遵守 & console.log / simulationMode 復元
    {
        const s = setup('TSUBUMARU', 'SENKA', true);
        s.turnCount = 10;
        s.players.p1.pp = 10;
        s.players.p1.hand = [hand('c_tsubumaru_human'), hand('c_hamu_king'), hand('c_tsubumaru_truth'), hand('s_hamuchan_gather'), hand('c_ikirin')];
        s.players.p2.board = [unit('c_yuki'), unit('c_shieko')];
        let restoredLogCalled = false;
        const origLog = console.log;
        console.log = () => { restoredLogCalled = true; };
        try {
            const res = await planCpuTurnAsync(s, { difficulty: 'NORMAL', maxNodes: 80, timeBudgetMs: 120, sliceMs: 6, seed: 41 });
            assert.ok(res.nodesExpanded <= 80, `expected <=80 nodes, got ${res.nodesExpanded}`);
            assert.ok(res.elapsedMs < 350, `expected bounded elapsed time, got ${res.elapsedMs}`);
            console.log('probe');
            assert.equal(restoredLogCalled, true, 'console.log must be restored after planCpuTurnAsync');
            // simulationMode が false に戻っていること（logs が記録される）
            const realAfter = gameReducer(s, { type: 'END_TURN', playerId: 'p1' });
            assert.ok(realAfter.logs.length > 0, 'simulation mode must be reset after planning');
        } finally {
            console.log = origLog;
        }
    }

    // 11) 回帰テスト（Codex #1）: s_keishou は、攻撃力が最も高い相手が並ぶとランダムなので、確定リーサル扱いしない。1 体に決まる時は確定リーサル
    {
        const s = setup('YORUKA', 'TSUBUMARU', true);
        s.turnCount = 10;
        s.players.p1.pp = 9;
        s.players.p1.canEvolveThisTurn = false;
        s.players.p1.board = [unit('c_yuka', { currentAttack: 3, currentHealth: 3, canAttack: true, turnPlayed: 9 })];
        s.players.p1.hand = [hand('s_keishou')];
        s.players.p2.hp = 1;
        s.players.p2.board = [unit('c_tsubumaru', { passiveAbilities: ['WARD'], currentAttack: 3 }), unit('c_yuki')];
        const r = planCpuTurn(s, { difficulty: 'HARD', seed: 1, timeBudgetMs: 5000, maxNodes: 500 });
        assert.equal(r.isDeterministicLethal, false, 'a tie-broken kill must never be flagged deterministic lethal');
        s.players.p2.board[0].currentAttack = 1; // ユキだけが最も高い: 奪ったユキの突進で守護を倒し、悠霞で決まる
        const sure = planCpuTurn(s, { difficulty: 'HARD', seed: 1, timeBudgetMs: 5000, maxNodes: 500 });
        assert.equal(sure.isDeterministicLethal, true, 'a unique highest-attack target is deterministic');
    }

    // 12) 回帰テスト（Codex #2）: ランダム候補の再評価がすべてパスより悪い場合はパス（[]）を選び、bestScore も一致する
    {
        const s = setup('TSUBUMARU', 'SENKA', true);
        Object.assign(s.players.p1, {
            hand: [hand('s_resignation_proxy')],
            pp: 0,
            canEvolveThisTurn: false,
            deck: ['c_dog', 'c_dog', 'c_panda'].map(id => hand(id)),
        });
        s.players.p2.board = [
            unit('c_senka_knuckler', { currentAttack: 10, currentHealth: 10, maxHealth: 10 }),
            unit('c_shieko'),
            unit('c_shieko'),
        ];
        const opts = { difficulty: 'HARD', seed: 17, timeBudgetMs: 5000, maxNodes: 300 };
        const passScore = planCpuTurn(s, { ...opts, maxDepth: 0 }).bestScore;
        const r = planCpuTurn(s, opts);
        assert.ok(r.bestScore >= passScore - 1e-6, `bestScore ${r.bestScore} must not fall below pass ${passScore}`);
        assert.equal(r.steps.length, 0, 'must fall back to pass when random re-evaluations are all worse than pass');
    }

    // 13) 回帰テスト（Codex #6 & サイクル2 #7）: 外側で simulationMode=true かつランダム発生済みのとき、planCpuTurn 後も両方を維持する
    {
        const s = setup();
        s.players.p1.hand = [hand('c_tsubumaru')];
        s.players.p1.deck = [hand('c_dog'), hand('c_panda')];
        const prev = setEngineSimulationMode(true);
        try {
            resetSimulationRandomFlag();
            drain(gameReducer(s, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: s.players.p1.hand[0].instanceId } }));
            planCpuTurn(s, { difficulty: 'NORMAL', maxNodes: 10, seed: 5 });
            assert.equal(consumeSimulationRandomFlag(), true, 'nested planCpuTurn must preserve outer randomHit flag');
            const simAfter = gameReducer(s, { type: 'END_TURN', playerId: 'p1' });
            assert.equal(simAfter.logs.length, 0, 'nested simulationMode must be preserved after planCpuTurn');
        } finally {
            setEngineSimulationMode(prev);
        }
    }

    // 14) 回帰テスト（Codex #7）: resolvePlannedAction が defId / cost 不一致を拒否し、bindStepSpawnedIds が baseCost 不一致を拒否する
    {
        const s = setup('TSUBUMARU', 'AJA', true);
        const card = hand('c_dog', { cost: 2, baseCost: 2 });
        s.players.p1.hand = [card];
        const wrongCostMove = { type: 'PLAY_CARD', cardIndex: 0, instanceId: card.instanceId, defId: 'c_dog', cost: 1 };
        assert.equal(resolvePlannedAction(s, 'p1', wrongCostMove, new Map()), null, 'cost mismatch must be rejected');
        const wrongDefMove = { type: 'PLAY_CARD', cardIndex: 0, instanceId: card.instanceId, defId: 'c_yuki', cost: 2 };
        assert.equal(resolvePlannedAction(s, 'p1', wrongDefMove, new Map()), null, 'defId mismatch must be rejected');

        const before = setup('TSUBUMARU', 'AJA', true);
        const after = structuredClone(before);
        after.players.p1.hand = [hand('c_dog', { cost: 2, baseCost: 3 })];
        const step = {
            move: { type: 'TOGGLE_EXTRA_PP', active: true },
            expectedKey: '',
            score: 0,
            spawnedSelfHand: [{ simId: 'sim_1', defId: 'c_dog', cost: 2, baseCost: 2 }],
        };
        assert.equal(bindStepSpawnedIds(new Map(), step, before, after, 'p1'), false, 'baseCost mismatch must reject hand ID binding');
    }

    // 15) 回帰テスト（サイクル2 #1）: s_keishou 絡みでランダム経由の状態が先に見つかっても、確定リーサルを取りこぼさない
    {
        const s = setup('YORUKA', 'TSUBUMARU', true);
        s.turnCount = 10;
        s.players.p1.pp = 9;
        s.players.p1.canEvolveThisTurn = false;
        s.players.p1.hand = [hand('s_keishou')];
        s.players.p1.board = [unit('c_mono'), unit('c_mono')];
        s.players.p2.hp = 2;
        s.players.p2.board = [unit('c_tsubumaru', { currentHealth: 1 }), unit('c_tsubumaru')];
        for (let seed = 1; seed <= 6; seed++) {
            const r = planCpuTurn(s, { difficulty: 'HARD', seed, timeBudgetMs: 5000, maxNodes: 500 });
            assert.equal(r.isDeterministicLethal, true, `seed ${seed} must find deterministic lethal`);
            assert.equal(r.steps[0]?.move.type, 'ATTACK', `seed ${seed} must attack 1-HP ward first`);
            assert.equal(r.steps[0]?.move.targetIndex, 0, `seed ${seed} must target 1-HP ward`);
            const end = applyPlan(s, r.steps);
            assert.equal(end.winnerId, 'p1', `seed ${seed} must win`);
        }
        for (let rngSeed = 1; rngSeed <= 5; rngSeed++) {
            const live = structuredClone(s);
            live.rngSeed = rngSeed;
            const r = planCpuTurn(live, { difficulty: 'HARD', seed: 2, timeBudgetMs: 5000, maxNodes: 500 });
            const end = applyPlan(live, r.steps);
            assert.equal(end.winnerId, 'p1', `rngSeed ${rngSeed} must win deterministically`);
        }
    }

    // 16) 回帰テスト（サイクル2 #2）: 未実行のランダム効果（2 点先に倒れる。c_azya のダメージは Ver 2.28 で外したので、ここで付ける）は確定リーサルを否定せず、実行時はランダム検知する
    {
        const sKill = setup('AJA', 'TSUBUMARU', true);
        sKill.turnCount = 10;
        sKill.players.p1.pp = 8;
        sKill.players.p1.canEvolveThisTurn = false;
        sKill.players.p1.hand = [hand('c_azya', { triggers: [{ trigger: 'FANFARE', effects: [{ type: 'DAMAGE', value: 2, targetType: 'OPPONENT' }, { type: 'RANDOM_DESTROY', value: 1 }] }] }), hand('c_yuri')];
        sKill.players.p2.hp = 2;
        sKill.players.p2.board = [unit('c_tsubumaru'), unit('c_yuki')];
        const r = planCpuTurn(sKill, { difficulty: 'HARD', seed: 1, timeBudgetMs: 20, maxNodes: 500 });
        assert.equal(r.isDeterministicLethal, true, 'c_azya killing HP 2 before random destroy must be deterministic lethal');
        assert.equal(r.steps[0]?.move.type, 'PLAY_CARD');
        assert.equal(r.steps[0]?.move.defId, 'c_azya', 'must choose c_azya immediately');
        assert.equal(applyPlan(sKill, r.steps).winnerId, 'p1');

        // 相手 HP 10 のときは RANDOM_DESTROY が実際に解決されるのでランダムフラグが立つ
        const sAlive = structuredClone(sKill);
        sAlive.players.p2.hp = 10;
        const prev = setEngineSimulationMode(true);
        try {
            resetSimulationRandomFlag();
            drain(gameReducer(sAlive, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: sAlive.players.p1.hand[0].instanceId } }));
            assert.equal(consumeSimulationRandomFlag(), true, 'resolved RANDOM_DESTROY must flag random hit');
        } finally {
            setEngineSimulationMode(prev);
        }
    }

    // 17) 回帰テスト（サイクル2 #4 & サイクル3 #3）: 再評価ステートマシンのスライス中断/再開・タイムアウト時の未完了試行除外・復元
    {
        const s = setup('YORUKA', 'TSUBUMARU', true);
        s.turnCount = 10;
        s.players.p1.pp = 9;
        s.players.p1.canEvolveThisTurn = false;
        s.players.p1.hand = [hand('s_keishou')];
        s.players.p2.hp = 20;
        s.players.p2.board = [unit('c_dog', { currentAttack: 5 }), unit('c_yuki', { currentAttack: 5, currentHealth: 5 })]; // 攻撃力が並ぶ＝対象はランダム

        // 17a: 再評価フェーズ進入 → スライス中断＆再開 → 全 3 試行完了
        {
            let t = 0;
            const events = [];
            let trialDone = 0;
            const orig = console.log;
            let restored = false;
            console.log = () => { restored = true; };
            try {
                const res = await planCpuTurnAsync(s, {
                    difficulty: 'HARD',
                    maxDepth: 1,
                    maxNodes: 8,
                    timeBudgetMs: 1000,
                    sliceMs: 5,
                    seed: 1,
                    now: () => (t += 1),
                    onPhase: (ph) => {
                        events.push(ph);
                        if (ph === 'reeval_trial_done') trialDone++;
                    },
                });
                const startIdx = events.indexOf('reeval_start');
                assert.ok(startIdx >= 0, `must enter reeval phase, events=${events.join(',')}`);
                assert.ok(events.indexOf('slice_yield', startIdx) > startIdx, `must yield inside reeval phase, events=${events.join(',')}`);
                assert.equal(trialDone, 3, `must complete all 3 reeval trials, got ${trialDone}`);
                assert.equal(res.timedOut, false, 'generous virtual budget must not time out');
                console.log('check');
                assert.equal(restored, true, 'console.log must be restored after reeval async');
                const after = gameReducer(s, { type: 'END_TURN', playerId: 'p1' });
                assert.ok(after.logs.length > 0, 'simulationMode must be restored after reeval async');
            } finally {
                console.log = orig;
            }
        }

        // 17b: seed 1（1試行目と2試行目で評価値が異なる）で、途中打切り時に未完了の2試行目が平均に含まれないことを厳密検証
        {
            const runCut = async (cutMode) => {
                let t = 0;
                let trialDone = 0;
                let sawStart = false;
                const res = await planCpuTurnAsync(s, {
                    difficulty: 'HARD',
                    maxDepth: 1,
                    maxNodes: 8,
                    timeBudgetMs: 100,
                    sliceMs: 500,
                    seed: 1,
                    now: () => t,
                    onPhase: (ph) => {
                        if (ph === 'reeval_start') sawStart = true;
                        if (ph === 'reeval_trial_done') {
                            trialDone++;
                            if ((cutMode === 'before2' && trialDone === 1) || (cutMode === 'after2' && trialDone === 2)) t = 10_000;
                        }
                        if (ph === 'reeval_step' && cutMode === 'mid2' && trialDone === 1) t = 10_000;
                    },
                });
                return { res, trialDone, sawStart };
            };
            const orig = console.log;
            let restored = false;
            console.log = () => { restored = true; };
            try {
                const passScore = planCpuTurn(s, { difficulty: 'HARD', maxDepth: 0, seed: 1 }).bestScore;
                const cutBefore2 = await runCut('before2');
                const cutMid2 = await runCut('mid2');
                const cutAfter2 = await runCut('after2');
                assert.equal(cutMid2.sawStart, true, 'timeout test must enter reeval phase');
                assert.equal(cutMid2.trialDone, 1, `incomplete trial 2 must not finish, got ${cutMid2.trialDone}`);
                assert.equal(cutMid2.res.timedOut, true, 'must report timedOut=true when deadline expires mid-reeval');
                assert.ok(cutBefore2.res.bestScore > passScore, `trial 1 score ${cutBefore2.res.bestScore} must beat pass ${passScore}`);
                assert.ok(Math.abs(cutAfter2.res.bestScore - cutBefore2.res.bestScore) > 0.5, 'trial 2 must differ from trial 1 for non-vacuous test');
                assert.equal(cutMid2.res.steps.length, 1, 'must keep winning 1-trial candidate instead of dropping to pass');
                assert.ok(Math.abs(cutMid2.res.bestScore - cutBefore2.res.bestScore) < 1e-9, `incomplete trial 2 leaked into average: mid=${cutMid2.res.bestScore} vs t1=${cutBefore2.res.bestScore}`);
                console.log('check');
                assert.equal(restored, true, 'console.log must be restored after mid-reeval timeout');
                const after = gameReducer(s, { type: 'END_TURN', playerId: 'p1' });
                assert.ok(after.logs.length > 0, 'simulationMode must be restored after mid-reeval timeout');
            } finally {
                console.log = orig;
            }
        }
    }

    // 18) 回帰テスト（サイクル2 #5 & サイクル3 #5）: resolvePlannedAction が守護・隠密・召喚ターンの突進を拒否し、隠密/元隠密の守護無視は許可する
    {
        const s = setup('SENKA', 'AJA', true);
        s.turnCount = 10;
        const attacker = unit('c_yuki', { turnPlayed: 9, canAttack: true });
        const rushFresh = unit('c_yuki', { turnPlayed: 10, canAttack: true, passiveAbilities: ['RUSH'] });
        const stealthAttacker = unit('c_yuki', { turnPlayed: 9, canAttack: true, passiveAbilities: ['STEALTH'] });
        const hadStealthAttacker = unit('c_yuki', { turnPlayed: 9, canAttack: true, hadStealth: true });
        const ward = unit('c_tsubumaru', { passiveAbilities: ['WARD'] });
        const plain = unit('c_dog');
        const stealthed = unit('c_dog', { passiveAbilities: ['STEALTH'] });

        s.players.p1.board = [attacker, rushFresh, stealthAttacker, hadStealthAttacker];
        s.players.p2.board = [ward, plain, stealthed];

        const mkAtk = (att, tgt, targetIsLeader) => ({
            type: 'ATTACK',
            attackerIndex: s.players.p1.board.indexOf(att),
            attackerInstanceId: att.instanceId,
            attackerDefId: att.defId,
            targetIndex: targetIsLeader ? -1 : s.players.p2.board.indexOf(tgt),
            ...(targetIsLeader ? {} : { targetInstanceId: tgt.instanceId, targetDefId: tgt.defId }),
            targetIsLeader,
        });

        assert.equal(resolvePlannedAction(s, 'p1', mkAtk(attacker, null, true), new Map()), null, 'must block leader attack into WARD');
        assert.equal(resolvePlannedAction(s, 'p1', mkAtk(attacker, plain, false), new Map()), null, 'must block non-ward follower attack into WARD');
        assert.equal(resolvePlannedAction(s, 'p1', mkAtk(stealthAttacker, stealthed, false), new Map()), null, 'must block STEALTH target even when attacker ignores WARD');
        assert.ok(resolvePlannedAction(s, 'p1', mkAtk(stealthAttacker, null, true), new Map()), 'STEALTH attacker must ignore WARD');
        assert.ok(resolvePlannedAction(s, 'p1', mkAtk(hadStealthAttacker, null, true), new Map()), 'hadStealth attacker must ignore WARD');

        // 守護なし盤面で召喚ターンの突進によるリーダー攻撃・隠密対象への攻撃をそれぞれ独立して拒否
        const sNoWard = structuredClone(s);
        sNoWard.players.p2.board = [plain, stealthed];
        assert.equal(resolvePlannedAction(sNoWard, 'p1', mkAtk(rushFresh, null, true), new Map()), null, 'must block fresh RUSH attacking leader');
        const atkStealthNoWard = { ...mkAtk(attacker, stealthed, false), targetIndex: 1 };
        assert.equal(resolvePlannedAction(sNoWard, 'p1', atkStealthNoWard, new Map()), null, 'must block attack on STEALTH target without WARD');
    }

    // 19) 回帰テスト（サイクル3 #1）: s_meteor_fist のような同一対象共有・複数効果スペルで守護を破壊し確定リーサルを取る
    {
        const s = setup('SENKA', 'TSUBUMARU', true);
        s.turnCount = 10;
        s.players.p1.pp = 1;
        s.players.p1.canEvolveThisTurn = false;
        s.players.p1.hand = [hand('s_meteor_fist')];
        s.players.p1.board = [unit('c_mono', { currentAttack: 2, currentHealth: 2, canAttack: true, turnPlayed: 9 })];
        s.players.p2.hp = 2;
        const wardId = 'ward_tsubumaru';
        s.players.p2.board = [
            unit('c_barura', { currentHealth: 1 }),
            unit('c_tsubumaru', { instanceId: wardId, currentHealth: 1, passiveAbilities: ['WARD'] }),
        ];
        for (const difficulty of ['NORMAL', 'HARD']) {
            const r = planCpuTurn(s, { difficulty, seed: 1, timeBudgetMs: 5000, maxNodes: 200 });
            assert.equal(r.isDeterministicLethal, true, `${difficulty} must find deterministic lethal with s_meteor_fist`);
            assert.equal(r.steps[0]?.move.type, 'PLAY_CARD', `${difficulty} must play s_meteor_fist first`);
            assert.equal(r.steps[0]?.move.defId, 's_meteor_fist');
            assert.equal(r.steps[0]?.move.targetId, wardId, `${difficulty} must target WARD unit`);
            assert.equal(applyPlan(s, r.steps).winnerId, 'p1', `${difficulty} must win`);
        }
    }

    // 20) 回帰テスト（サイクル3 #2）: 対象数と破壊数が一致していても LAST_WORD 順序依存があればランダム扱いする
    {
        const sLw = setup('AJA', 'YORUKA', true);
        sLw.turnCount = 10;
        sLw.players.p1.pp = 7;
        sLw.players.p1.canEvolveThisTurn = false;
        sLw.players.p1.hand = [hand('c_sara')];
        sLw.players.p2.board = [unit('c_yoruka'), unit('c_yuka')];
        sLw.players.p2.graveyard = [hand('c_dog'), hand('c_dog'), hand('c_dog')];

        const sNoLw = structuredClone(sLw);
        sNoLw.players.p2.board = [unit('c_dog'), unit('c_dog')];

        const prev = setEngineSimulationMode(true);
        try {
            resetSimulationRandomFlag();
            drain(gameReducer(sLw, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: sLw.players.p1.hand[0].instanceId } }));
            assert.equal(consumeSimulationRandomFlag(), true, 'full-board destroy with LAST_WORD order dependence must flag random hit');

            resetSimulationRandomFlag();
            drain(gameReducer(sNoLw, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: sNoLw.players.p1.hand[0].instanceId } }));
            assert.equal(consumeSimulationRandomFlag(), false, 'full-board destroy without LAST_WORD must stay deterministic');
        } finally {
            setEngineSimulationMode(prev);
        }
    }

    // 21) 回帰テスト（サイクル4 #1）: s_samurai_tea のドロー結果が予想と違っても未使用なら再評価を続行し、確定勝利を選ぶ
    {
        const s = setup('SENKA', 'TSUBUMARU', true);
        s.turnCount = 10;
        s.players.p1.pp = 2;
        s.players.p1.canEvolveThisTurn = false;
        s.players.p1.hand = [hand('s_samurai_tea')];
        s.players.p1.board = [unit('c_mono', { currentAttack: 2, currentHealth: 2, canAttack: true, turnPlayed: 9 })];
        s.players.p2.hp = 3;
        s.players.p2.board = [];
        for (let seed = 1; seed <= 10; seed++) {
            const r = planCpuTurn(s, { difficulty: 'HARD', seed, timeBudgetMs: 5000 });
            assert.deepEqual(
                r.steps.map(st => st.move.type),
                ['PLAY_CARD', 'ATTACK'],
                `seed ${seed} must play s_samurai_tea before attacking for lethal`
            );
            assert.equal(r.steps[0].move.defId, 's_samurai_tea');
        }
        // 山札先頭を変えても実戦で勝利する
        const samplePlan = planCpuTurn(s, { difficulty: 'HARD', seed: 8, timeBudgetMs: 5000 }).steps;
        for (const topCardId of ['c_dog', 'c_mono', 's_knuckle_four', 'c_white_tsubaki']) {
            let live = structuredClone(s);
            live.players.p1.deck.push(hand(topCardId));
            for (const step of samplePlan) {
                const action = resolvePlannedAction(live, live.activePlayerId, step.move, new Map());
                assert.ok(action, `action must resolve even with drawn card ${topCardId}`);
                live = drain(gameReducer(live, action));
                if (live.winnerId) break;
            }
            assert.equal(live.winnerId, 'p1', `must win regardless of drawn card ${topCardId}`);
        }
    }

    // 22) 進化・超進化の切り所改善（空盤面バニラ抑制・エース温存・EP優先・突進トレード・リーサル／被リーサル回避）
    {
        // 22a: 空盤面バニラ進化の抑制（通常EP）
        const sEmpty = setup('SENKA', 'AJA', true);
        sEmpty.turnCount = 5;
        sEmpty.players.p1.pp = 0;
        sEmpty.players.p1.sep = 0;
        sEmpty.players.p1.evolutionsUsed = 0;
        sEmpty.players.p1.board = [unit('c_valkyrie', { currentAttack: 2, currentHealth: 2, maxHealth: 2, turnPlayed: 5, canAttack: false, triggers: [], passiveAbilities: [], hasBarrier: false })];
        sEmpty.players.p2.board = [];
        sEmpty.players.p2.hp = 20;
        for (const diff of ['NORMAL', 'HARD']) {
            const r = planCpuTurn(sEmpty, { difficulty: diff, seed: 101 });
            assert.equal(r.steps.some(st => st.move.type === 'EVOLVE'), false, `${diff}: must NOT waste normal EP on empty board vanilla`);
        }

        // 22b: 手札エース（〈ゴッド〉あじゃ）温存のため空盤面バニラ超進化（SEP）を抑制
        const sSaveSep = setup('AJA', 'SENKA', false);
        sSaveSep.turnCount = 6;
        sSaveSep.players.p1.pp = 0;
        sSaveSep.players.p1.evolutionsUsed = 2;
        sSaveSep.players.p1.sep = 1;
        sSaveSep.players.p1.hand = [hand('c_god_aja')];
        sSaveSep.players.p1.board = [unit('c_valkyrie', { currentAttack: 2, currentHealth: 2, maxHealth: 2, turnPlayed: 6, canAttack: false, triggers: [], passiveAbilities: [], hasBarrier: false })];
        sSaveSep.players.p2.board = [];
        sSaveSep.players.p2.hp = 20;
        for (const diff of ['NORMAL', 'HARD']) {
            const r = planCpuTurn(sSaveSep, { difficulty: diff, seed: 103 });
            assert.equal(r.steps.some(st => st.move.type === 'EVOLVE'), false, `${diff}: must NOT waste SEP on empty board vanilla while holding c_god_aja`);
        }

        // 22c: EP・SEP 両方ある盤面では通常EPを優先しSEPを温存
        const sEpFirst = setup('SENKA', 'AJA', true);
        sEpFirst.turnCount = 7;
        sEpFirst.players.p1.pp = 0;
        sEpFirst.players.p1.evolutionsUsed = 0;
        sEpFirst.players.p1.sep = 2;
        sEpFirst.players.p1.board = [unit('c_mono', { turnPlayed: 7, canAttack: false })];
        sEpFirst.players.p2.board = [unit('c_valkyrie', { currentAttack: 3, currentHealth: 3, maxHealth: 3, triggers: [], passiveAbilities: [], hasBarrier: false })];
        for (const diff of ['NORMAL', 'HARD']) {
            const r = planCpuTurn(sEpFirst, { difficulty: diff, seed: 107 });
            const evo = r.steps.find(st => st.move.type === 'EVOLVE');
            assert.ok(evo, `${diff}: must evolve c_mono to clear 3/3`);
            assert.equal(evo.move.useSep, false, `${diff}: must prefer normal EP over SEP`);
        }

        // 22d: 突進トレードで必ず進化する（NORMAL のビーム幅5を圧迫しても落ちない）
        const sRushTrade = setup('TSUBUMARU', 'AJA', true);
        sRushTrade.turnCount = 5;
        sRushTrade.players.p1.pp = 2;
        sRushTrade.players.p1.evolutionsUsed = 0;
        sRushTrade.players.p1.sep = 0;
        sRushTrade.players.p1.hand = [
            hand('c_valkyrie', { cost: 2, attack: 2, health: 2, triggers: [], passiveAbilities: [] }),
            hand('c_panda', { cost: 1, attack: 1, health: 1, triggers: [], passiveAbilities: [] }),
        ];
        sRushTrade.players.p1.board = [
            unit('c_valkyrie', { currentAttack: 1, currentHealth: 1, maxHealth: 1, turnPlayed: 4, canAttack: true, triggers: [], passiveAbilities: [], hasBarrier: false }),
        ];
        sRushTrade.players.p2.hp = 20;
        sRushTrade.players.p2.board = [
            unit('c_valkyrie', { currentAttack: 3, currentHealth: 3, maxHealth: 3, triggers: [], passiveAbilities: [], hasBarrier: false }),
        ];
        for (const diff of ['NORMAL', 'HARD']) {
            const r = planCpuTurn(sRushTrade, { difficulty: diff, seed: 109 });
            const after = applyPlan(sRushTrade, r.steps);
            assert.equal(after.players.p2.board.filter(Boolean).length, 0, `${diff}: must play, evolve, and rush-trade to clear 3/3`);
            assert.equal(r.steps.some(st => st.move.type === 'EVOLVE' && !st.move.useSep), true, `${diff}: must use normal evolve for rush trade`);
        }

        // 22e: 高価値超進化エース（〈ゴッド〉あじゃ・ナックル・フォー②→〈てんむほ〉盞華）は必ず切る
        const sGod = setup('AJA', 'SENKA', true);
        sGod.turnCount = 8;
        sGod.players.p1.pp = 8;
        sGod.players.p1.evolutionsUsed = 2;
        sGod.players.p1.sep = 1;
        sGod.players.p1.hand = [hand('c_god_aja')];
        sGod.players.p2.board = [];
        sGod.players.p2.hp = 20;
        {
            const r = planCpuTurn(sGod, { difficulty: 'HARD', seed: 113 });
            const after = applyPlan(sGod, r.steps);
            assert.ok(after.players.p1.board.some(c => c?.defId === 'c_god_aja' && c.immuneToEffects), 'HARD: must play and super-evolve c_god_aja even on empty board');
        }
        const sKf = setup('SENKA', 'AJA', true);
        sKf.turnCount = 9;
        sKf.players.p1.pp = 10;
        sKf.players.p1.evolutionsUsed = 2;
        sKf.players.p1.sep = 0;
        sKf.players.p1.hand = [hand('s_knuckle_four')];
        sKf.players.p2.board = [unit('c_valkyrie', { currentAttack: 3, currentHealth: 3, maxHealth: 3, triggers: [], passiveAbilities: [], hasBarrier: false })];
        {
            const r = planCpuTurn(sKf, { difficulty: 'HARD', seed: 127 });
            const playKf = r.steps.find(st => st.move.type === 'PLAY_CARD' && st.move.defId === 's_knuckle_four');
            assert.ok(playKf && playKf.move.choice === 2, 'HARD: must pick s_knuckle_four choice 2');
            assert.ok(r.steps.some(st => st.move.type === 'EVOLVE' && st.move.useSep && st.move.followerDefId === 'c_tenmuho_senka'), 'HARD: must super-evolve c_tenmuho_senka after SEP recovery');
        }

        // 22f: リーサル・被リーサル回避ではバニラでも必ず進化する
        const sLethal = setup('SENKA', 'AJA', true);
        sLethal.turnCount = 5;
        sLethal.players.p1.pp = 0;
        sLethal.players.p1.evolutionsUsed = 1;
        sLethal.players.p1.sep = 0;
        sLethal.players.p1.board = [unit('c_valkyrie', { currentAttack: 3, currentHealth: 3, maxHealth: 3, turnPlayed: 4, canAttack: true, triggers: [], passiveAbilities: [], hasBarrier: false })];
        sLethal.players.p2.hp = 5;
        sLethal.players.p2.board = [];
        {
            const r = planCpuTurn(sLethal, { difficulty: 'HARD', seed: 131 });
            const after = applyPlan(sLethal, r.steps);
            assert.equal(after.winnerId, 'p1', 'must evolve vanilla for lethal');
            assert.equal(r.isDeterministicLethal, true);
        }
        const sSurvive = setup('SENKA', 'AJA', true);
        sSurvive.turnCount = 5;
        sSurvive.players.p1.hp = 5;
        sSurvive.players.p1.pp = 0;
        sSurvive.players.p1.evolutionsUsed = 1;
        sSurvive.players.p1.sep = 0;
        sSurvive.players.p1.board = [unit('c_valkyrie', { currentAttack: 3, currentHealth: 4, maxHealth: 4, turnPlayed: 5, canAttack: false, triggers: [], passiveAbilities: [], hasBarrier: false })];
        sSurvive.players.p2.hp = 20;
        sSurvive.players.p2.board = [unit('c_valkyrie', { currentAttack: 5, currentHealth: 5, maxHealth: 5, triggers: [], passiveAbilities: [], hasBarrier: false })];
        {
            const r = planCpuTurn(sSurvive, { difficulty: 'HARD', seed: 137 });
            const after = applyPlan(sSurvive, r.steps);
            assert.equal(after.players.p2.board.filter(Boolean).length, 0, 'must evolve vanilla to clear lethal threat');
        }
    }

    // 23) 死んだらごめん。(guts_once)段差・hamuchan_storm 手札抱え込みによる未攻撃回帰テスト
    {
        // 23a: 相手 guts_once + damage_cap_3（HP 9/10/12）に対して、2/1 疾走ハムチャン 2 体が両方顔面攻撃する
        for (const hp of [10, 9, 12]) {
            const s = setup('TSUBUMARU', 'GENEI', true);
            s.turnCount = 9;
            s.players.p1.pp = 0;
            s.players.p1.sep = 0;
            s.players.p1.evolutionsUsed = 2;
            s.players.p1.canEvolveThisTurn = false;
            s.players.p1.hamuchanSummonedCount = 11;
            s.players.p1.leaderEffects = [
                { id: 'hamuchan_storm', description: '' },
                { id: 'hamuchan_atk_10', description: '' },
            ];
            s.players.p1.board = [
                unit('TOKEN_HAMUCHAN', { currentAttack: 2, turnPlayed: 9, canAttack: true, passiveAbilities: ['RUSH', 'STORM'] }),
                unit('TOKEN_HAMUCHAN', { currentAttack: 2, turnPlayed: 9, canAttack: true, passiveAbilities: ['RUSH', 'STORM'] }),
            ];
            s.players.p2.hp = hp;
            s.players.p2.board = [];
            s.players.p2.leaderEffects = [
                { id: 'guts_once', description: '' },
                { id: 'damage_cap_3', description: '' },
            ];
            for (const diff of ['NORMAL', 'HARD']) {
                const r = planCpuTurn(s, { difficulty: diff, seed: 230 + hp });
                const after = applyPlan(s, r.steps);
                assert.equal(r.steps.filter(st => st.move.type === 'ATTACK' && st.move.targetIsLeader).length, 2, `${diff} hp=${hp}: both storm Hamuchans must attack face`);
                assert.equal(after.players.p2.hp, hp - 4, `${diff} hp=${hp}: opponent HP must drop by 4`);
            }
        }

        // 23b-1: hamuchan_storm 単体でも、手札のハムチャンを抱え込まず展開して顔面攻撃する
        {
            const s = setup('TSUBUMARU', 'AJA', true);
            s.turnCount = 9;
            s.players.p1.pp = 5;
            s.players.p1.sep = 0;
            s.players.p1.evolutionsUsed = 2;
            s.players.p1.canEvolveThisTurn = false;
            s.players.p1.hamuchanSummonedCount = 10;
            s.players.p1.leaderEffects = [{ id: 'hamuchan_storm', description: '' }];
            s.players.p1.hand = [hand('TOKEN_HAMUCHAN'), hand('TOKEN_HAMUCHAN')];
            s.players.p1.board = [];
            s.players.p2.hp = 20;
            s.players.p2.board = [];
            for (const diff of ['NORMAL', 'HARD']) {
                const r = planCpuTurn(s, { difficulty: diff, seed: 241 });
                const after = applyPlan(s, r.steps);
                assert.ok(after.players.p2.hp <= 18, `${diff}: must play and attack face with both Hamuchans (got hp=${after.players.p2.hp})`);
            }
        }

        // 23b-2: hamuchan_storm + hamuchan_atk_10 併用で、相手の 2/2 守護（キジトラ猫のごはん）と 3/4 守護をハムチャンで処理する
        // （1/3 守護に 2/1×2 を相打ちさせるのは盤面交換で損になるため、交換効率が正になる 2/2 守護・3/4 守護で確認する）
        {
            const s = setup('TSUBUMARU', 'SENKA', true);
            s.turnCount = 9;
            s.players.p1.pp = 5;
            s.players.p1.sep = 0;
            s.players.p1.evolutionsUsed = 2;
            s.players.p1.canEvolveThisTurn = false;
            s.players.p1.hamuchanSummonedCount = 10;
            s.players.p1.leaderEffects = [
                { id: 'hamuchan_storm', description: '' },
                { id: 'hamuchan_atk_10', description: '' },
            ];
            s.players.p1.hand = [hand('TOKEN_HAMUCHAN'), hand('TOKEN_HAMUCHAN')];
            s.players.p1.board = [];
            s.players.p2.hp = 20;
            s.players.p2.board = [unit('TOKEN_KIJITORA')];
            for (const diff of ['NORMAL', 'HARD']) {
                const r = planCpuTurn(s, { difficulty: diff, seed: 242 });
                const after = applyPlan(s, r.steps);
                assert.equal(after.players.p2.board.filter(Boolean).length, 0, `${diff}: must clear 2/2 ward with boosted Hamuchans`);
                assert.equal(after.players.p2.hp, 18, `${diff}: remaining Hamuchan must attack face after clearing 2/2 ward`);
            }

            const s34 = setup('TSUBUMARU', 'SENKA', true);
            s34.turnCount = 9;
            s34.players.p1.pp = 5;
            s34.players.p1.sep = 0;
            s34.players.p1.evolutionsUsed = 2;
            s34.players.p1.canEvolveThisTurn = false;
            s34.players.p1.hamuchanSummonedCount = 10;
            s34.players.p1.leaderEffects = [
                { id: 'hamuchan_storm', description: '' },
                { id: 'hamuchan_atk_10', description: '' },
            ];
            s34.players.p1.hand = [hand('TOKEN_HAMUCHAN'), hand('TOKEN_HAMUCHAN')];
            s34.players.p1.board = [];
            s34.players.p2.hp = 20;
            s34.players.p2.board = [unit('c_nayuta', { currentAttack: 3, currentHealth: 4, maxHealth: 4 })];
            for (const diff of ['NORMAL', 'HARD']) {
                const r = planCpuTurn(s34, { difficulty: diff, seed: 242 });
                const after = applyPlan(s34, r.steps);
                assert.equal(after.players.p2.board.filter(Boolean).length, 0, `${diff}: must clear 3/4 ward with boosted Hamuchans`);
            }
        }

        // 23c: 自分側の guts_once 単調性（HP10→8 の自傷目的で無価値な 0/1 自傷2ダメージカードを出さない）
        {
            const s = setup('GENEI', 'AJA', true);
            s.turnCount = 9;
            s.players.p1.pp = 1;
            s.players.p1.hp = 10;
            s.players.p1.sep = 0;
            s.players.p1.evolutionsUsed = 2;
            s.players.p1.canEvolveThisTurn = false;
            s.players.p1.leaderEffects = [{ id: 'guts_once', description: '' }];
            s.players.p1.hand = [hand('c_yuri_nt', {
                cost: 1,
                attack: 0,
                health: 1,
                passiveAbilities: [],
                triggers: [{ trigger: 'FANFARE', effects: [{ type: 'DAMAGE', value: 2, targetType: 'SELF' }] }],
            })];
            s.players.p1.board = [];
            s.players.p2.hp = 20;
            s.players.p2.board = [];
            for (const diff of ['NORMAL', 'HARD']) {
                const r = planCpuTurn(s, { difficulty: diff, seed: 243 });
                assert.equal(r.steps.length, 0, `${diff}: must NOT play pure 0/1 self-damage-2 card to cross guts_once HP threshold`);
            }
        }
    }

    // あじゃ（終盤まで粘るデッキ）は、本命が山札に残るうちは、なゆたに超進化を切らない
    {
        const make = (deckIds) => {
            const s = setup('AJA', 'YORUKA', false);
            s.turnCount = 6;
            Object.assign(s.players.p1, { pp: 0, maxPp: 6, hp: 19, sep: 2, evolutionsUsed: 2, canEvolveThisTurn: true });
            s.players.p1.extraPpUsedEarly = s.players.p1.extraPpUsedLate = true;
            s.players.p1.hand = [hand('c_ruiyu')];
            s.players.p1.deck = Array.from({ length: 28 }, (_, i) => hand(deckIds[i % deckIds.length]));
            s.players.p1.board = [unit('c_nayuta', { canAttack: false }), unit('c_nayuta', { canAttack: false })];
            s.players.p2.hp = 17;
            s.players.p2.board = [unit('c_y')];
            return s;
        };
        const supers = (s, diff) => planCpuTurn(s, { difficulty: diff, seed: 77 }).steps.filter(x => x.move.type === 'EVOLVE' && x.move.useSep);
        for (const diff of ['NORMAL', 'HARD']) {
            assert.equal(supers(make(['c_azya', 'c_god_aja', 'c_tsubumaru', 'c_mono']), diff).length, 0, `${diff}: 本命が山札にあるのに、なゆたに超進化を切った`);
            // 相手の場が空の時に、sara（超進化時：相手のフォロワー 1 体を破壊）へ切らない
            {
                const s = make(['c_azya', 'c_god_aja', 'c_tsubumaru', 'c_mono']);
                s.players.p1.hand = ['c_y', 'c_mono', 'c_amandava', 'c_urara', 'c_tsubumaru', 'c_yuri'].map(id => hand(id));
                s.players.p1.board = [unit('c_valkyrie', { canAttack: false, hasEvolved: true }), unit('c_sara', { canAttack: false })];
                s.players.p2.hp = 12;
                s.players.p2.board = [];
                assert.equal(supers(s, diff).length, 0, `${diff}: 相手の場が空なのに、sara に超進化を切った`);
            }
            // 本命がもう無いなら、しまい込まずに使う
            assert.ok(supers(make(['c_tsubumaru', 'c_mono']), diff).length > 0, `${diff}: 本命が無いのに超進化を使わない`);
            // 本命が場に出たら使う
            const s = make(['c_azya', 'c_tsubumaru', 'c_mono']);
            s.turnCount = 8;
            s.players.p1.board = [unit('c_azya', { canAttack: false })];
            assert.equal(supers(s, diff)[0]?.move.followerDefId, 'c_azya', `${diff}: あじゃに超進化を使わない`);
        }
    }

    // ほかのデッキも、切り札が残っているうちは、中盤のなゆたに超進化を切らない（切り札が無ければ使う・切り札が場に出たら使う）
    for (const [cls, ace, rest] of [['SENKA', 'c_senka_knuckler', 'c_tenmuho_senka'], ['YORUKA', 'c_haruka', 'c_yoruka'], ['TSUBUMARU', 'c_tsubumaru_human', 'c_tsubumaru_human'], ['GENEI', 'c_soushippu', 'c_masasan']]) for (const diff of ['NORMAL', 'HARD']) {
        const make = (handIds, deckIds, board, turn = 6) => {
            const s = setup(cls, 'AJA', false);
            s.turnCount = turn;
            Object.assign(s.players.p1, { pp: 0, maxPp: turn, hp: 19, sep: 2, evolutionsUsed: 2, canEvolveThisTurn: true });
            s.players.p1.extraPpUsedEarly = s.players.p1.extraPpUsedLate = true;
            s.players.p1.hand = handIds.map(id => hand(id));
            s.players.p1.deck = Array.from({ length: 28 }, (_, i) => hand(deckIds[i % deckIds.length]));
            s.players.p1.board = board.map(id => unit(id, { canAttack: false }));
            s.players.p2.hp = 17;
            s.players.p2.board = [unit('c_y')];
            return planCpuTurn(s, { difficulty: diff, seed: 77 }).steps.filter(x => x.move.type === 'EVOLVE' && x.move.useSep);
        };
        assert.equal(make([ace, rest], [ace, rest, 'c_tsubumaru', 'c_mono'], ['c_nayuta', 'c_nayuta']).length, 0, `${cls}/${diff}: 切り札があるのに、なゆたに超進化を切った`);
        assert.ok(make(['c_mono'], ['c_tsubumaru', 'c_mono'], ['c_nayuta', 'c_nayuta']).length > 0, `${cls}/${diff}: 切り札が無いのに超進化を使わない`);
        assert.equal(make(['c_mono'], [ace, 'c_tsubumaru', 'c_mono'], [ace], 8)[0]?.move.followerDefId, ace, `${cls}/${diff}: 切り札に超進化を使わない`);
    }

    // ハムチャンなどで取れる小さい相手には、ハムキングの超進化を切らない（大きい相手には使う）
    for (const diff of ['NORMAL', 'HARD']) for (const seed of [77, 90, 103]) {
        const supers = (foes) => {
            const s = setup('TSUBUMARU', 'TSUBUMARU', false);
            s.turnCount = 6;
            Object.assign(s.players.p1, { pp: 6, maxPp: 6, hp: 18, sep: 2, evolutionsUsed: 2, canEvolveThisTurn: true, hamuchanSummonedCount: 6 });
            s.players.p1.extraPpUsedEarly = s.players.p1.extraPpUsedLate = true;
            s.players.p1.hand = ['c_hamu_king', 'c_gorilla', 'c_gorilla', 'c_sara', 'c_tsulion', 'TOKEN_HAMUCHAN'].map(id => hand(id));
            s.players.p1.deck = Array.from({ length: 28 }, (_, i) => hand(i < 2 ? 'c_tsubumaru_human' : ['c_tsubumaru', 'c_mono', 'c_ikirin', 'c_panda'][i % 4]));
            s.players.p1.board = [];
            s.players.p2.hp = 19;
            s.players.p2.board = foes.map(([id, a, h]) => unit(id, { currentAttack: a, currentHealth: h, maxHealth: h }));
            return planCpuTurn(s, { difficulty: diff, seed }).steps.filter(x => x.move.type === 'EVOLVE' && x.move.useSep).length;
        };
        assert.equal(supers([['TOKEN_HAMUCHAN', 1, 1], ['c_tsubumaru', 2, 1]]), 0, `${diff}/${seed}: ハムチャンで取れる相手に超進化を切った`);
        assert.equal(supers([['TOKEN_HAMUCHAN', 1, 1], ['TOKEN_HAMUCHAN', 1, 1]]), 0, `${diff}/${seed}: ハムチャン 2 体に超進化を切った`);
        assert.ok(supers([['c_sara', 5, 5]]) > 0, `${diff}/${seed}: 大きい相手に超進化を使わない`);
    }

    // ゴリラ（コンボ 3：さらに 3 ダメージ）は、同じターンに出すほかのカードの後に出す
    for (const diff of ['NORMAL', 'HARD']) for (const [name, pp, handIds, foes] of [
        ['ハムチャンと Mono', 9, [['c_gorilla', 4], ['TOKEN_HAMUCHAN', 1], ['TOKEN_HAMUCHAN', 1], ['c_mono', 3]], [['c_soushippu', 7, 5], ['c_y', 3, 3], ['c_tsukasa', 5, 4]]],
        ['ハムチャン 2 体', 6, [['c_gorilla', 4], ['TOKEN_HAMUCHAN', 1], ['TOKEN_HAMUCHAN', 1]], [['c_sara', 4, 4], ['c_nayuta', 3, 3]]],
    ]) for (const seed of [5, 18, 31]) {
        const s = setup('TSUBUMARU', 'GENEI', false);
        s.turnCount = pp;
        Object.assign(s.players.p1, { pp, maxPp: pp, hp: 15, sep: 0, evolutionsUsed: 2, canEvolveThisTurn: false, extraPpUsedEarly: true, extraPpUsedLate: true });
        s.players.p1.hand = handIds.map(([id, cost]) => hand(id, { cost, baseCost: cost }));
        s.players.p1.deck = Array.from({ length: 20 }, () => hand('c_tsubumaru'));
        s.players.p1.board = [];
        s.players.p2.hp = 17;
        s.players.p2.board = foes.map(([id, a, h]) => unit(id, { currentAttack: a, currentHealth: h, maxHealth: h }));
        const plays = planCpuTurn(s, { difficulty: diff, seed }).steps.filter(x => x.move.type === 'PLAY_CARD').map(x => x.move.defId);
        assert.ok(plays.indexOf('c_gorilla') >= 2, `${diff}/${seed} ${name}: ゴリラをコンボ 3 より前に出した（${plays.join(' → ')}）`);
    }

    // 全体強化（侍茶・ユキの進化）は、出せるフォロワーを出した後に使う
    for (const diff of ['NORMAL', 'HARD']) for (let seed = 1; seed <= 20; seed++) {
        const tea = setup('SENKA', 'AJA', false);
        tea.turnCount = 6;
        Object.assign(tea.players.p1, { pp: 4, maxPp: 6, sep: 0, evolutionsUsed: 2, canEvolveThisTurn: false });
        tea.players.p1.extraPpUsedEarly = tea.players.p1.extraPpUsedLate = true;
        tea.players.p1.hand = [hand('s_samurai_tea'), hand('c_shieko')];
        tea.players.p1.deck = Array.from({ length: 20 }, () => hand('c_senka_knuckler'));
        tea.players.p1.board = [unit('c_tsubumaru', { canAttack: false })];
        const a = planCpuTurn(tea, { difficulty: diff, seed }).steps.filter(x => x.move.type === 'PLAY_CARD').map(x => x.move.defId);
        if (a.includes('s_samurai_tea') && a.includes('c_shieko')) assert.ok(a.indexOf('c_shieko') < a.indexOf('s_samurai_tea'), `${diff}/${seed}: 侍茶を先に使ってからフォロワーを出した`);

    }
    // ユキの超進化（自分のフォロワーすべてを+1/+1）は、しゑこを出してから
    {
        const scene = (turn, pp, handIds, other, otherReady) => {
            const s = setup('SENKA', 'AJA', false);
            s.turnCount = turn;
            Object.assign(s.players.p1, { pp, maxPp: turn, hp: 15, sep: 2, evolutionsUsed: 0, canEvolveThisTurn: true, extraPpUsedEarly: true, extraPpUsedLate: true });
            s.players.p1.hand = handIds.map(id => hand(id));
            s.players.p1.deck = Array.from({ length: 20 }, () => hand('c_senka_knuckler'));
            s.players.p1.board = [unit('c_yuki', { canAttack: false }), unit(other, { canAttack: otherReady })];
            s.players.p2.hp = 14;
            s.players.p2.board = [];
            return s;
        };
        const order = (s, diff) => planCpuTurn(s, { difficulty: diff, seed: 7, timeBudgetMs: 5000 }).steps.map(x => x.move);
        for (const [diff, s] of [
            ['NORMAL', scene(7, 2, ['c_nayuta', 's_crazy_knucklers', 'c_shieko'], 'c_shieko', true)],
            ['NORMAL', scene(8, 6, ['c_mono', 'c_alice', 'c_shieko'], 'c_tsubumaru', false)],
            ['HARD', scene(8, 6, ['c_mono', 'c_alice', 'c_shieko'], 'c_tsubumaru', false)],
        ]) {
            const m = order(s, diff);
            const evo = m.findIndex(x => x.type === 'EVOLVE' && x.followerDefId === 'c_yuki'), play = m.findIndex(x => x.type === 'PLAY_CARD' && x.defId === 'c_shieko');
            assert.ok(evo >= 0 && play >= 0, `${diff}: ユキの超進化としゑこの両方を使う場面のはず`);
            assert.ok(play < evo, `${diff}: しゑこを出す前にユキを超進化した`);
        }
    }

    // 相手の墓地が多くて yoRuka が同じ姿で戻ってくる場面でも、ただで倒せる攻撃はする。損になる攻撃はしない
    {
        const scene = (target = {}, immune = true) => {
            const s = setup('SENKA', 'YORUKA');
            s.turnCount = 15;
            Object.assign(s.players.p1, { hand: [], pp: 0, maxPp: 10, hp: 17, sep: 0, evolutionsUsed: 2, canEvolveThisTurn: false, extraPpUsedEarly: true, extraPpUsedLate: true });
            s.players.p1.deck = Array.from({ length: 11 }, () => hand('c_shieko'));
            s.players.p1.board = [unit('c_tenmuho_senka', { currentAttack: 6, currentHealth: 9, maxHealth: 9, hasEvolved: true, turnPlayed: 15 })];
            if (immune) s.players.p1.board[0].passiveAbilities.push('IMMUNE_TO_DAMAGE_MY_TURN');
            Object.assign(s.players.p2, { hp: 16, board: [unit('c_yoruka', target)], graveyard: Array.from({ length: 68 }, () => hand('c_setsuna')) });
            return s;
        };
        const attacks = (s, difficulty) => planCpuTurn(s, { difficulty, seed: 7, timeBudgetMs: 5000 }).steps.filter(x => x.move.type === 'ATTACK').length;
        for (const diff of ['NORMAL', 'HARD']) {
            assert.equal(attacks(scene(), diff), 2, `${diff}: 戻ってくる yoRuka も、ただで倒せるなら 2 回とも殴る`);
            assert.equal(attacks(scene({ currentHealth: 1 }), diff), 0, `${diff}: 傷ついた yoRuka を倒して、元気な姿で戻させない`);
            assert.equal(attacks(scene({}, false), diff), 0, `${diff}: 反撃を受けてまで、戻ってくる yoRuka を殴らない`);
        }
    }

    // つぶまる紺: 出せる場面で出し、いちばん強い相手のフォロワーをハムチャンに変える
    for (const diff of ['NORMAL', 'HARD']) {
        const s = setup('TSUBUMARU', 'YORUKA');
        s.players.p1.hand = [hand('c_tsubumaru_ao')]; s.players.p1.pp = 8; s.players.p1.deck = Array.from({ length: 15 }, () => hand('c_dog')); Object.assign(s.players.p1, { extraPpUsedEarly: true, extraPpUsedLate: true });
        const strong = unit('c_dog', { currentAttack: 8, currentHealth: 9, maxHealth: 9 });
        s.players.p2.board = [unit('c_dog'), strong]; s.players.p2.deck = Array.from({ length: 15 }, () => hand('c_y'));
        const m = planCpuTurn(s, { difficulty: diff, seed: 5, timeBudgetMs: 5000 }).steps.map(x => x.move).find(x => x.type === 'PLAY_CARD' && x.defId === 'c_tsubumaru_ao');
        assert.ok(m, `${diff}: つぶまる紺を出す`);
        assert.deepEqual(m.targetIds, [strong.instanceId], `${diff}: つぶまる紺はいちばん強い相手を変化させる`);
    }

    // setEngineSimulationMode の切替確認
    {
        const s = setup();
        setEngineSimulationMode(true);
        let sim;
        try { sim = gameReducer(s, { type: 'END_TURN', playerId: 'p1' }); } finally { setEngineSimulationMode(false); }
        assert.equal(sim.logs.length, 0, 'logs suppressed in simulation mode');
    }
} finally {
    console.log = log;
    console.warn = warn;
    console.info = info;
}
console.log('check-cpu-planner PASS');
