// 本番 CPU（NORMAL / HARD）用 1ターン・ビームサーチ思考モジュール（React / DOM 非依存）
import {
    canFollowerAttackTarget,
    canPlayCard,
    canPlayerEvolve,
    consumeSimulationRandomFlag,
    createRNG,
    defIdOf,
    enterSimulationMode,
    gameReducer,
    hasAttacksLeft,
    isValidEvolveTargets,
    isValidPlayTargets,
    resetSimulationRandomFlag,
    restoreSimulationMode,
    selectCandidates,
    selectEffectsOf,
    withActivePlayTargets,
    slottedSelectEffectsOf,
    getCardDefinition,
} from '../core/engine';
import { selfDamageAmount, survivesSelfDamage } from '../core/leaderSkills';
import { pickCpuTargets } from '../core/multiTarget';
import type { AIDifficulty, BoardCard, Card, ClassType, GameAction, GameState, Player } from '../core/types';
import { getOpponentAwarePolicy } from './opponentPolicy';

export type PlannedAction =
    | {
        type: 'TOGGLE_EXTRA_PP';
        active: true;
    }
    | {
        type: 'PLAY_CARD';
        cardIndex: number;
        instanceId: string;
        defId: string;
        cost: number;
        choice?: number;
        targetId?: string;
        targetIds?: string[];
    }
    | {
        type: 'EVOLVE';
        followerIndex: number;
        followerInstanceId: string;
        followerDefId: string;
        useSep: boolean;
        targetId?: string;
        targetIds?: string[];
        choice?: number;
    }
    | {
        type: 'ATTACK';
        attackerIndex: number;
        attackerInstanceId: string;
        attackerDefId: string;
        targetIndex: number;
        targetInstanceId?: string;
        targetDefId?: string;
        targetIsLeader: boolean;
    };

export interface SpawnedBoardRef {
    simId: string;
    defId: string;
    slot: number;
}

export interface SpawnedHandRef {
    simId: string;
    defId: string;
    cost: number;
    baseCost: number;
}

export interface PlannedStep {
    move: PlannedAction;
    expectedKey: string;
    score: number;
    spawnedSelfBoard?: SpawnedBoardRef[];
    spawnedFoeBoard?: SpawnedBoardRef[];
    spawnedSelfHand?: SpawnedHandRef[];
}

export interface PlanOptions {
    difficulty?: Exclude<AIDifficulty, 'EASY'> | 'EASY';
    width?: number;
    maxDepth?: number;
    timeBudgetMs?: number;
    maxNodes?: number;
    sliceMs?: number;
    seed?: number;
    now?: () => number;
    onPhase?: (phase: 'reeval_start' | 'reeval_step' | 'reeval_trial_done' | 'slice_yield') => void;
}

export interface PlanResult {
    steps: PlannedStep[];
    bestScore: number;
    nodesExpanded: number;
    elapsedMs: number;
    timedOut: boolean;
    isDeterministicLethal: boolean;
}

const PRESETS: Record<'NORMAL' | 'HARD', { width: number; maxDepth: number; timeBudgetMs: number; maxNodes: number }> = {
    NORMAL: { width: 5, maxDepth: 10, timeBudgetMs: 80, maxNodes: 650 },
    HARD: { width: 14, maxDepth: 18, timeBudgetMs: 200, maxNodes: 2400 },
};

const MAX_PENDING_DRAIN = 128;
const HIDDEN_CARD_ID = '__hidden__';
/** 出すのが遅いほど、コンボ数の分だけ強くなるカード */
const COMBO_SCALERS: ReadonlySet<string> = new Set(['c_tsubumaru_truth', 'c_gekiokojo']);

const nowMs = (): number => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now());
const otherId = (pid: string): 'p1' | 'p2' => (pid === 'p1' ? 'p2' : 'p1');
const hasPassive = (c: BoardCard, p: string): boolean => !!c.passiveAbilities?.includes(p as never);

const noop = () => {};

function withSimulationQuiet<T>(fn: () => T): T {
    const origLog = console.log;
    const origWarn = console.warn;
    const origInfo = console.info;
    const prevSim = enterSimulationMode(true);
    console.log = noop;
    console.warn = noop;
    console.info = noop;
    try {
        return fn();
    } finally {
        console.log = origLog;
        console.warn = origWarn;
        console.info = origInfo;
        restoreSimulationMode(prevSim);
    }
}

function drainEffects(state: GameState): GameState {
    let cur = state;
    for (let n = 0; cur.pendingEffects.length > 0 && !cur.winnerId; n++) {
        if (n >= MAX_PENDING_DRAIN) break;
        cur = gameReducer(cur, { type: 'RESOLVE_EFFECT', playerId: cur.pendingEffects[0].sourcePlayerId, payload: {} });
    }
    return cur;
}

function captureSpawned(before: GameState, after: GameState, me: 'p1' | 'p2'): Pick<PlannedStep, 'spawnedSelfBoard' | 'spawnedFoeBoard' | 'spawnedSelfHand'> {
    const foeId = otherId(me);
    const diffBoard = (prev: (BoardCard | null)[], next: (BoardCard | null)[]): SpawnedBoardRef[] => {
        const prevIds = new Set(prev.filter((c): c is BoardCard => !!c).map(c => c.instanceId));
        const out: SpawnedBoardRef[] = [];
        next.forEach((c, slot) => {
            if (c && !prevIds.has(c.instanceId)) {
                out.push({ simId: c.instanceId, defId: defIdOf(c) ?? c.id, slot });
            }
        });
        return out;
    };
    const prevHandIds = new Set(before.players[me].hand.map(c => c.instanceId).filter((id): id is string => !!id));
    const spawnedSelfHand: SpawnedHandRef[] = after.players[me].hand
        .filter((c): c is Card & { instanceId: string } => !!c.instanceId && !prevHandIds.has(c.instanceId))
        .map(c => ({ simId: c.instanceId, defId: defIdOf(c) ?? c.id, cost: c.cost, baseCost: c.baseCost ?? c.cost }));
    const spawnedSelfBoard = diffBoard(before.players[me].board, after.players[me].board);
    const spawnedFoeBoard = diffBoard(before.players[foeId].board, after.players[foeId].board);
    return {
        ...(spawnedSelfBoard.length ? { spawnedSelfBoard } : {}),
        ...(spawnedFoeBoard.length ? { spawnedFoeBoard } : {}),
        ...(spawnedSelfHand.length ? { spawnedSelfHand } : {}),
    };
}

function collectReferencedIds(steps: PlannedStep[], fromIdx: number): Set<string> {
    const ids = new Set<string>();
    for (let i = fromIdx; i < steps.length; i++) {
        const m = steps[i].move;
        if (m.type === 'PLAY_CARD') {
            if (m.instanceId) ids.add(m.instanceId);
            if (m.targetId) ids.add(m.targetId);
            for (const tid of m.targetIds ?? []) ids.add(tid);
        } else if (m.type === 'EVOLVE') {
            if (m.followerInstanceId) ids.add(m.followerInstanceId);
            if (m.targetId) ids.add(m.targetId);
            for (const tid of m.targetIds ?? []) ids.add(tid);
        } else if (m.type === 'ATTACK') {
            if (m.attackerInstanceId) ids.add(m.attackerInstanceId);
            if (m.targetInstanceId) ids.add(m.targetInstanceId);
        }
    }
    return ids;
}

/** 探索時の生成カード simId を、実戦 state の instanceId へ 1 対 1 で対応付ける。requiredIds 指定時は未参照カードの不一致を許容 */
export function bindStepSpawnedIds(
    idMap: Map<string, string>,
    step: PlannedStep,
    beforeReal: GameState,
    afterReal: GameState,
    me: string,
    requiredIds?: Set<string>
): boolean {
    const selfId: 'p1' | 'p2' = me === 'p2' ? 'p2' : 'p1';
    const foeId = otherId(selfId);

    const bindBoard = (refs: SpawnedBoardRef[] | undefined, prev: (BoardCard | null)[], next: (BoardCard | null)[]): boolean => {
        if (!refs?.length) return true;
        const prevIds = new Set(prev.filter((c): c is BoardCard => !!c).map(c => c.instanceId));
        for (const ref of refs) {
            const realCard = next[ref.slot];
            const ok = !!realCard && !prevIds.has(realCard.instanceId) && (defIdOf(realCard) ?? realCard.id) === ref.defId;
            if (!ok) {
                if (!requiredIds || requiredIds.has(ref.simId)) return false;
                continue;
            }
            idMap.set(ref.simId, realCard.instanceId);
        }
        return true;
    };

    if (!bindBoard(step.spawnedSelfBoard, beforeReal.players[selfId].board, afterReal.players[selfId].board)) return false;
    if (!bindBoard(step.spawnedFoeBoard, beforeReal.players[foeId].board, afterReal.players[foeId].board)) return false;

    if (step.spawnedSelfHand?.length) {
        const prevHandIds = new Set(beforeReal.players[selfId].hand.map(c => c.instanceId).filter((id): id is string => !!id));
        const usedRealIds = new Set<string>();
        const newRealCards = afterReal.players[selfId].hand.filter((c): c is Card & { instanceId: string } => !!c.instanceId && !prevHandIds.has(c.instanceId));
        if (!requiredIds && newRealCards.length !== step.spawnedSelfHand.length) return false;
        const orderedRefs = requiredIds
            ? [...step.spawnedSelfHand].sort((a, b) => Number(requiredIds.has(b.simId)) - Number(requiredIds.has(a.simId)))
            : step.spawnedSelfHand;
        for (const ref of orderedRefs) {
            const matches = newRealCards.filter(c =>
                !usedRealIds.has(c.instanceId) &&
                (defIdOf(c) ?? c.id) === ref.defId &&
                c.cost === ref.cost &&
                (c.baseCost ?? c.cost) === ref.baseCost
            );
            if (matches.length === 0) {
                if (!requiredIds || requiredIds.has(ref.simId)) return false;
                continue;
            }
            const match = matches[0];
            usedRealIds.add(match.instanceId);
            idMap.set(ref.simId, match.instanceId);
        }
    }
    return true;
}

const mapId = (idMap: Map<string, string>, id: string | undefined): string | undefined =>
    id === undefined ? undefined : (idMap.get(id) ?? id);

/** 計画の 1 手を実戦 state の instanceId / index へ厳密に解決する。解決不能・曖昧なら null（再探索トリガー） */
export function resolvePlannedAction(
    realState: GameState,
    me: string,
    move: PlannedAction,
    idMap: Map<string, string>
): GameAction | null {
    const selfId: 'p1' | 'p2' = me === 'p2' ? 'p2' : 'p1';
    const foeId = otherId(selfId);
    const self = realState.players[selfId];
    const foe = realState.players[foeId];
    if (move.type === 'TOGGLE_EXTRA_PP') {
        return { type: 'TOGGLE_EXTRA_PP', playerId: selfId, active: move.active };
    }
    const resolveTargetIds = (ids: string[] | undefined): string[] | undefined => {
        if (!ids) return undefined;
        return ids.map(id => mapId(idMap, id)!);
    };
    if (move.type === 'PLAY_CARD') {
        const realInstId = mapId(idMap, move.instanceId)!;
        const cardIndex = self.hand.findIndex(c => c.instanceId === realInstId);
        if (cardIndex < 0) return null;
        const card = self.hand[cardIndex];
        if ((defIdOf(card) ?? card.id) !== move.defId || card.cost !== move.cost) return null;
        const targetId = mapId(idMap, move.targetId);
        const targetIds = resolveTargetIds(move.targetIds);
        const chosen = targetIds ?? (targetId ? [targetId] : []);
        if (!canPlayCard(realState, selfId, card)) return null;
        if (!isValidPlayTargets(realState, selfId, card, chosen, move.choice)) return null;
        return {
            type: 'PLAY_CARD',
            playerId: selfId,
            payload: { cardIndex, instanceId: card.instanceId, choice: move.choice, targetId, targetIds },
        };
    }
    if (move.type === 'EVOLVE') {
        const realFollowerId = mapId(idMap, move.followerInstanceId)!;
        const followerIndex = self.board.findIndex(c => c?.instanceId === realFollowerId);
        const follower = followerIndex >= 0 ? self.board[followerIndex] : null;
        if (!follower || (defIdOf(follower) ?? follower.id) !== move.followerDefId) return null;
        const targetId = mapId(idMap, move.targetId);
        const targetIds = resolveTargetIds(move.targetIds);
        const chosen = targetIds ?? (targetId ? [targetId] : []);
        if (!isValidEvolveTargets(realState, selfId, follower, move.useSep, chosen)) return null;
        return {
            type: 'EVOLVE',
            playerId: selfId,
            payload: { followerIndex, useSep: move.useSep, targetId, targetIds, choice: move.choice },
        };
    }
    const realAttackerId = mapId(idMap, move.attackerInstanceId)!;
    const attackerIndex = self.board.findIndex(c => c?.instanceId === realAttackerId);
    const attacker = attackerIndex >= 0 ? self.board[attackerIndex] : null;
    if (!attacker || (defIdOf(attacker) ?? attacker.id) !== move.attackerDefId || !attacker.canAttack || !hasAttacksLeft(attacker)) return null;
    if (move.targetIsLeader) {
        if (!canFollowerAttackTarget(realState, selfId, attacker, true, -1)) return null;
        return {
            type: 'ATTACK',
            playerId: selfId,
            payload: { attackerIndex, targetIndex: -1, targetIsLeader: true, attackerInstanceId: attacker.instanceId },
        };
    }
    const realTargetId = move.targetInstanceId ? mapId(idMap, move.targetInstanceId) : undefined;
    const targetIndex = realTargetId ? foe.board.findIndex(c => c?.instanceId === realTargetId) : -1;
    const target = targetIndex >= 0 ? foe.board[targetIndex] : null;
    if (!target || (move.targetDefId && (defIdOf(target) ?? target.id) !== move.targetDefId)) return null;
    if (!canFollowerAttackTarget(realState, selfId, attacker, false, targetIndex)) return null;
    return {
        type: 'ATTACK',
        playerId: selfId,
        payload: {
            attackerIndex,
            targetIndex,
            targetIsLeader: false,
            attackerInstanceId: attacker.instanceId,
            targetInstanceId: target.instanceId,
        },
    };
}

function toEngineAction(state: GameState, me: 'p1' | 'p2', move: PlannedAction): GameAction | null {
    const self = state.players[me];
    const foe = state.players[otherId(me)];
    if (move.type === 'TOGGLE_EXTRA_PP') {
        return { type: 'TOGGLE_EXTRA_PP', playerId: me, active: move.active };
    }
    if (move.type === 'PLAY_CARD') {
        const idx = self.hand.findIndex(c => c.instanceId === move.instanceId);
        const cardIndex = idx >= 0 ? idx : self.hand.findIndex(c => (defIdOf(c) ?? c.id) === move.defId && c.cost === move.cost);
        if (cardIndex < 0) return null;
        const card = self.hand[cardIndex];
        return {
            type: 'PLAY_CARD',
            playerId: me,
            payload: { cardIndex, instanceId: card.instanceId, choice: move.choice, targetId: move.targetId, targetIds: move.targetIds },
        };
    }
    if (move.type === 'EVOLVE') {
        const idx = self.board.findIndex(c => c?.instanceId === move.followerInstanceId);
        const followerIndex = idx >= 0 ? idx : move.followerIndex;
        if (!self.board[followerIndex]) return null;
        return {
            type: 'EVOLVE',
            playerId: me,
            payload: { followerIndex, useSep: move.useSep, targetId: move.targetId, targetIds: move.targetIds, choice: move.choice },
        };
    }
    const ai = self.board.findIndex(c => c?.instanceId === move.attackerInstanceId);
    const attackerIndex = ai >= 0 ? ai : move.attackerIndex;
    if (!self.board[attackerIndex]) return null;
    if (move.targetIsLeader) {
        return {
            type: 'ATTACK',
            playerId: me,
            payload: { attackerIndex, targetIndex: -1, targetIsLeader: true, attackerInstanceId: self.board[attackerIndex]!.instanceId },
        };
    }
    const ti = move.targetInstanceId ? foe.board.findIndex(c => c?.instanceId === move.targetInstanceId) : move.targetIndex;
    const targetIndex = ti >= 0 ? ti : move.targetIndex;
    const target = foe.board[targetIndex];
    if (!target) return null;
    return {
        type: 'ATTACK',
        playerId: me,
        payload: {
            attackerIndex,
            targetIndex,
            targetIsLeader: false,
            attackerInstanceId: self.board[attackerIndex]!.instanceId,
            targetInstanceId: target.instanceId,
        },
    };
}

function applyMove(state: GameState, me: 'p1' | 'p2', move: PlannedAction): GameState | null {
    const action = toEngineAction(state, me, move);
    if (!action) return null;
    return drainEffects(gameReducer(state, action));
}

function shuffleInPlace<T>(arr: T[], random: () => number): void {
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        const tmp = arr[i];
        arr[i] = arr[j];
        arr[j] = tmp;
    }
}

/** 探索用状態を作る（1回だけ structuredClone し、山札順・相手手札・相手山札・rngSeed を完全に遮蔽） */
function sanitizeStateForSearch(real: GameState, me: 'p1' | 'p2', random: () => number): GameState {
    const root = structuredClone(real);
    const foe = otherId(me);
    const makeHidden = (prefix: string, idx: number): Card => ({
        id: HIDDEN_CARD_ID,
        defId: HIDDEN_CARD_ID,
        name: '?',
        cost: 0,
        type: 'SPELL',
        description: '',
        imageUrl: '',
        instanceId: `${prefix}_${idx}`,
    }) as Card;
    root.logs = [];
    root.rngSeed = Math.floor(random() * 1_000_000) || 1;
    // 自分の山札は元順に依存しないよう定義IDで正規化してからシャッフルする
    root.players[me].deck.sort((a, b) => (defIdOf(a) ?? a.id).localeCompare(defIdOf(b) ?? b.id));
    shuffleInPlace(root.players[me].deck, random);
    // 相手の非公開カード（手札・山札）は枚数だけ残してダミー化
    root.players[foe].deck = root.players[foe].deck.map((_, idx) => makeHidden('__hidden_deck', idx));
    root.players[foe].hand = root.players[foe].hand.map((_, idx) => makeHidden('__hidden_hand', idx));
    return root;
}

/** 状態比較用の正規化キー（rngSeed / instanceId / logs / 相手手札の中身を含めない） */
export function computeExpectedKey(state: GameState, me: string): string {
    const selfId: 'p1' | 'p2' = me === 'p2' ? 'p2' : 'p1';
    const foeId = otherId(selfId);
    const normBoard = (board: (BoardCard | null)[]) =>
        board.filter((c): c is BoardCard => !!c).map(c => ([
            defIdOf(c) ?? c.id,
            c.currentAttack ?? 0,
            c.currentHealth ?? 0,
            c.maxHealth ?? 0,
            !!c.canAttack,
            c.attacksMade ?? 0,
            !!c.hasBarrier,
            !!c.hasEvolved,
            c.turnPlayed ?? 0,
            !!c.immuneToEffects,
            !!c.hadStealth,
            c.rallyReached ?? 0,
            [...(c.passiveAbilities ?? [])].sort(),
        ]));
    const normPlayer = (p: Player, revealHand: boolean) => ([
        p.hp,
        p.maxHp,
        p.pp,
        p.maxPp,
        p.sep,
        p.evolutionsUsed,
        !!p.canEvolveThisTurn,
        !!p.extraPpActive,
        !!p.extraPpUsedEarly,
        !!p.extraPpUsedLate,
        !!p.leaderDamageShield,
        p.comboCount ?? 0,
        p.hamuchanSummonedCount ?? 0,
        p.graveyard.length,
        p.deck.length,
        revealHand
            ? p.hand.map(c => `${defIdOf(c) ?? c.id}:${c.cost}:${c.baseCost ?? c.cost}`).sort()
            : p.hand.length,
        normBoard(p.board),
        (p.leaderEffects ?? []).map(e => e.id).sort(),
    ]);
    return JSON.stringify([
        state.turnCount,
        state.activePlayerId,
        state.winnerId ?? '',
        state.pendingEffects.length,
        normPlayer(state.players[selfId], true),
        normPlayer(state.players[foeId], false),
    ]);
}

const hpValue = (hp: number): number => (hp <= 0 ? -50 : hp * 0.72 + Math.min(hp, 10) * 0.85);

function bodyValue(c: BoardCard): number {
    let v = 1 + (c.currentAttack ?? 0) + (c.currentHealth ?? 0) * 0.92;
    if (hasPassive(c, 'WARD')) v += 1.4;
    if (hasPassive(c, 'BANE')) v += 2.3;
    if (c.hasBarrier) v += 1.6;
    if (hasPassive(c, 'DOUBLE_ATTACK')) v += (c.currentAttack ?? 0) * 0.75;
    if (hasPassive(c, 'STEALTH')) v += 1.5;
    if (hasPassive(c, 'AURA')) v += 1.0;
    if (hasPassive(c, 'DAMAGE_CAP')) v += 1.8;
    if (hasPassive(c, 'GUTS_ONCE')) v += 1.6;
    if (hasPassive(c, 'DRAIN')) v += (c.currentAttack ?? 0) * 0.5;
    if (hasPassive(c, 'IMMUNE_TO_FOLLOWER_DAMAGE')) v += 2.2;
    if (hasPassive(c, 'GUTS_MY_TURN')) v += 0.9;
    if (c.immuneToEffects) v += 16;
    for (const t of c.triggers ?? []) {
        if (['END_OF_TURN', 'LAST_WORD', 'ON_ATTACK'].includes(t.trigger)) v += 1.3;
    }
    return v;
}

function leaderEffectValue(p: Player, effId: string, isSelf: boolean): number {
    if (effId === 'damage_cap_3') return 8;
    if (effId === 'guts_once') {
        // 相手側は定数（顔面ダメージで相手の評価が跳ね上がる段差を防ぎ、割り切りで +9 の利得を得る）。
        // 自分側は低HPほど緩やかに加点（傾き 0.45 < hpValue の 1.57 で自傷逆転を防ぐ）。
        return isSelf ? 6 + Math.max(0, 10 - p.hp) * 0.45 : 9;
    }
    if (effId === 'follower_face_double') {
        const atkCount = p.board.filter(c => !!c).length;
        return 4 + Math.min(3, atkCount) * 2.5;
    }
    if (effId === 'hamuchan_atk_10') {
        return 3 + Math.min(p.hamuchanSummonedCount ?? 0, 10) * 0.55;
    }
    if (effId === 'hamuchan_storm') {
        // 手札の供給源数に連動させると、発動後に手札からハムチャンを出す行為が減点されるため定数評価にする
        return isSelf ? 7.5 : 6;
    }
    if (effId === 'end_turn_self_damage') {
        if (selfDamageAmount(p, 1) <= 0) return -1; // 幻影の陣のリーダースキル: 体力 5 以下なら 0 ダメージ
        if (survivesSelfDamage(p)) return -4;
        return p.hp <= 2 ? -24 : p.hp <= 6 ? -10 : -5;
    }
    return 3;
}

/** 超進化を残すか考える時に、先に引けると見込む枚数 */
const HOLD_DRAWS = 6;

/**
 * 超進化を残しておく「切り札」。次の物は数えない
 * - 相手のフォロワーを 1 体壊すだけ（sara など）: 相手の場が空なら空振りになる。2 体以上壊す yoRuka は数える
 * - PP が戻るだけ（犬）
 */
function isSuperFinisher(c: Card | BoardCard): boolean {
    return !!c.immuneOnSuperEvolve || !!c.superEvolveChoices ||
        !!c.triggers?.some(t => t.trigger === 'SUPER_EVOLVE' && t.effects.some(e =>
            e.type === 'RANDOM_DESTROY' ? (e.value ?? 1) >= 2 : e.type !== 'DESTROY' && e.type !== 'PP_RESTORE'));
}

function evaluateState(state: GameState, me: 'p1' | 'p2', afterEndTurn = false, rootTurnCount = state.turnCount): number {
    if (state.winnerId) return state.winnerId === me ? 1_000_000 : -1_000_000;
    const foeId = otherId(me);
    const a = state.players[me];
    const b = state.players[foeId];
    const policy = getOpponentAwarePolicy((a.class || 'SENKA') as ClassType, (b.class || 'SENKA') as ClassType);
    const mine = a.board.filter((c): c is BoardCard => !!c);
    const foe = b.board.filter((c): c is BoardCard => !!c);
    const sum = <T>(list: T[], fn: (item: T) => number): number => list.reduce((s, item) => s + fn(item), 0);

    let v = policy.tradeBias * (sum(mine, bodyValue) - sum(foe, bodyValue) * 1.12);
    v += hpValue(a.hp) - policy.faceBias * hpValue(b.hp);

    // 相手ターン開始の 1 ドロー分は afterEndTurn では全員共通なので手札評価の差には響かない
    v += Math.min(a.hand.length, 8) * 2.15 - Math.min(b.hand.length, 8) * 2.15;

    // 進化権・超進化権の温存価値（逓減テーブル＋バニラ純増超え。1枚につき1カテゴリのみ数え、場も重み付けしてプレイ崖を防止）
    const isSuperPayoff = (c: Card | BoardCard): boolean =>
        !!c.immuneOnSuperEvolve || !!c.superEvolveChoices || !!c.triggers?.some(t => t.trigger === 'SUPER_EVOLVE');
    const isEvolvePayoff = (c: Card | BoardCard): boolean =>
        !isSuperPayoff(c) && !!c.triggers?.some(t => t.trigger === 'EVOLVE');
    const boardWeight = afterEndTurn ? 0.5 : 1.0;
    const superPayoffs = a.hand.filter(isSuperPayoff).length + mine.filter(c => !c.hasEvolved && isSuperPayoff(c)).length * boardWeight;
    const evolvePayoffs = a.hand.filter(isEvolvePayoff).length + mine.filter(c => !c.hasEvolved && isEvolvePayoff(c)).length * boardWeight;
    const EP_RESERVE = [0, 5.6, 10.6];
    // 2 回目の重みが軽いと（16.0 の時は差が 7.6）、ほかの手で取れる小さい相手にも超進化を切ってしまう
    const SEP_RESERVE = [0, 8.4, 20.0];
    const evoDecay = rootTurnCount >= 10 ? 0.90 : 1.0;
    const epLeft = Math.max(0, Math.min(2, 2 - a.evolutionsUsed));
    const sepLeft = Math.max(0, Math.min(2, a.sep));
    v += evoDecay * (
        EP_RESERVE[epLeft] + Math.min(epLeft, evolvePayoffs) * 0.9 +
        SEP_RESERVE[sepLeft] + Math.min(sepLeft, superPayoffs) * 2.2
    );
    // 本命（あじゃ等）がまだ山札にあるうちは、つなぎのカードに超進化を切らない。山札の分は、この先の数ターンで引けそうな枚数だけ数える。
    // 本命に使った分は減点しない（超進化したカードは自分のターン中は倒れないので、攻撃の損得には響かない）
    if (policy.superEvolveHold) {
        const inHand = a.hand.filter(isSuperFinisher).length + mine.filter(c => !c.hasEvolved && isSuperFinisher(c)).length * boardWeight;
        const soon = a.deck.filter(isSuperFinisher).length * Math.min(1, HOLD_DRAWS / Math.max(1, a.deck.length));
        const spentWell = mine.filter(c => c.hasEvolved && isSuperFinisher(c) && hasPassive(c, 'IMMUNE_TO_DAMAGE_MY_TURN')).length;
        v += policy.superEvolveHold * (Math.min(sepLeft, inHand + soon) + spentWell);
    }

    // リーダー効果
    v += sum(a.leaderEffects ?? [], e => leaderEffectValue(a, e.id, true));
    v -= sum(b.leaderEffects ?? [], e => leaderEffectValue(b, e.id, false));
    if (a.leaderDamageShield) v += 3;
    if (b.leaderDamageShield) v -= 3;

    // アーキタイプ固有進捗（つぶまる: ハム累計 & 手札のコンボ数で強くなるカード / YORUKA: 墓地閾値）
    const hamCount = a.hamuchanSummonedCount ?? 0;
    if (a.class === 'TSUBUMARU' || hamCount > 0) {
        v += Math.min(hamCount, 10) * 1.2 + (hamCount >= 10 ? 7 : 0);
        if (!afterEndTurn && a.hand.some(c => COMBO_SCALERS.has(defIdOf(c) ?? c.id))) {
            v += (a.comboCount ?? 0) * 1.6;
        }
    }
    if (a.class === 'YORUKA') {
        const g = a.graveyard.length;
        v += Math.min(g, 15) * 0.35;
        if (g >= 5) v += 1.5;
        if (g >= 8) v += 2.0;
        if (g >= 15) v += 2.5;
    }
    // 相手の墓地は、ネクロマンスの残り回数。倒しても同じ姿で戻ってくる yoRuka でも、ただで殴れるなら倒して墓地を使わせる。
    // フォロワーの体力 1 点（0.92）より軽くして、損な攻撃はさせない
    if (b.class === 'YORUKA') v -= b.graveyard.length * 0.06;

    // エクストラ PP 温存価値（後攻 5 ターン目は前半権利が失効するため無理に温存しない）
    const isSecond = me !== state.firstPlayerId;
    if (isSecond) {
        const earlyAvail = state.turnCount <= 5 && !a.extraPpUsedEarly;
        const lateAvail = state.turnCount >= 6 && !a.extraPpUsedLate;
        if (earlyAvail) v += state.turnCount === 5 ? 0.2 : 1.1;
        if (lateAvail) v += 0.9;
    }

    // 相手の次ターン盤面圧力（見えている盤面と公開リーダー効果のみ使用）
    const wardHp = sum(mine.filter(c => hasPassive(c, 'WARD') && !hasPassive(c, 'STEALTH')), c => c.currentHealth ?? 0);
    const foeAtkMult = b.leaderEffects?.some(e => e.id === 'follower_face_double') ? 2 : 1;
    const foeThreat = sum(foe, c => (c.currentAttack ?? 0) * (hasPassive(c, 'DOUBLE_ATTACK') ? 2 : 1) * foeAtkMult) - wardHp;
    if (foeThreat >= a.hp) v -= 32;
    else if (foeThreat + 4 >= a.hp) v -= 9;

    // 自分の次ターン圧力
    const foeWardHp = sum(foe.filter(c => hasPassive(c, 'WARD') && !hasPassive(c, 'STEALTH')), c => c.currentHealth ?? 0);
    const myAtkMult = a.leaderEffects?.some(e => e.id === 'follower_face_double') ? 2 : 1;
    const myReach = sum(mine, c => (c.currentAttack ?? 0) * (hasPassive(c, 'DOUBLE_ATTACK') ? 2 : 1) * myAtkMult) - foeWardHp;
    if (myReach >= b.hp) v += 8;

    // 山札切れ警戒
    if (a.deck.length < 3) v -= (3 - a.deck.length) * 14;
    return v;
}

function evaluateEndOfTurn(state: GameState, me: 'p1' | 'p2', rootTurnCount = state.turnCount): number {
    if (state.winnerId) return state.winnerId === me ? 1_000_000 : -1_000_000;
    const ended = drainEffects(gameReducer(state, { type: 'END_TURN', playerId: me }));
    return evaluateState(ended, me, true, rootTurnCount);
}

type EvolvedRef = { instanceId: string; useSep: boolean };

/** 探索途中（beamScore 専用）の未消化進化攻撃ポテンシャル。rawScore / endScore には絶対に含めない */
function pendingEvolveAttackBonus(state: GameState, me: 'p1' | 'p2', evolvedThisTurn?: EvolvedRef): number {
    if (!evolvedThisTurn) return 0;
    const foeId = otherId(me);
    const c = state.players[me].board.find(x => x?.instanceId === evolvedThisTurn.instanceId);
    if (!c || !c.canAttack || !hasAttacksLeft(c)) return 0;
    const canHitLeader = canFollowerAttackTarget(state, me, c, true, -1);
    const canHitFoe = !canHitLeader && state.players[foeId].board.some((t, i) => !!t && canFollowerAttackTarget(state, me, c, false, i));
    if (!canHitLeader && !canHitFoe) return 0;
    return evolvedThisTurn.useSep ? 3.6 : 2.4;
}

function targetOptions(
    state: GameState,
    me: 'p1' | 'p2',
    card: Card,
    kind: 'PLAY' | 'EVOLVE' | 'SUPER_EVOLVE',
    choice?: number
): Array<{ targetId?: string; targetIds?: string[] }> {
    if (kind === 'PLAY') card = withActivePlayTargets(state, me, card); // コンボなどの条件を満たさない効果の対象は選ばない
    const effects = selectEffectsOf(card, kind, choice);
    if (!effects.length) return [{}];
    const slotted = slottedSelectEffectsOf(effects);
    if (slotted.length > 0) {
        const c0 = selectCandidates(state, me, slotted[0], card.instanceId);
        const c1 = slotted[1] ? selectCandidates(state, me, slotted[1], card.instanceId) : [];
        if (slotted.length === 2 && c0.length > 0 && c1.length > 0 && c0.length * c1.length <= 16) {
            const pairs: Array<{ targetId: string; targetIds: string[] }> = [];
            for (const a of c0) {
                for (const b of c1) {
                    if (a !== b) pairs.push({ targetId: a, targetIds: [a, b] });
                }
            }
            if (pairs.length) return pairs;
        }
        return [pickCpuTargets(state, me, card, kind, { best: true })];
    }
    if (effects.some(e => e.select)) {
        return [pickCpuTargets(state, me, card, kind, { best: true })];
    }
    const idSet = new Set<string>();
    for (const e of effects) {
        for (const id of selectCandidates(state, me, e, card.instanceId)) {
            idSet.add(id);
        }
    }
    const ids = [...idSet];
    return ids.length ? ids.map(id => ({ targetId: id, targetIds: [id] })) : [{ targetIds: [] }];
}

type SearchMove = {
    actions: PlannedAction[];
    category: 'PLAY' | 'EXTRA_PLAY' | 'EVOLVE' | 'ATTACK';
};

function generatePlayMoves(state: GameState, me: 'p1' | 'p2', a: Player, withExtraPp: boolean, baseState: GameState): SearchMove[] {
    const out: SearchMove[] = [];
    const seen = new Set<string>();
    a.hand.forEach((card, cardIndex) => {
        if (!canPlayCard(state, me, card)) return;
        if (withExtraPp && canPlayCard(baseState, me, card)) return;
        const id = defIdOf(card) ?? card.id;
        // s_final_cannon は相手 HP <= 5 だと回復/浪費になるため基本避ける（他に手がない時も効果薄い）
        if (id === 's_final_cannon' && state.players[otherId(me)].hp <= 5) return;
        const dedupKey = `${id}:${card.cost}:${card.baseCost ?? card.cost}`;
        if (seen.has(dedupKey)) return;
        seen.add(dedupKey);
        const choices = card.playChoices ? card.playChoices.map((_, i) => i + 1) : [undefined];
        for (const choice of choices) {
            const opts = targetOptions(state, me, card, 'PLAY', choice);
            for (const t of opts) {
                const chosen = t.targetIds ?? (t.targetId ? [t.targetId] : []);
                if (!isValidPlayTargets(state, me, card, chosen, choice)) continue;
                const playAction: PlannedAction = {
                    type: 'PLAY_CARD',
                    cardIndex,
                    instanceId: card.instanceId ?? '',
                    defId: id,
                    cost: card.cost,
                    choice,
                    targetId: t.targetId,
                    targetIds: t.targetIds,
                };
                out.push({
                    actions: withExtraPp ? [{ type: 'TOGGLE_EXTRA_PP', active: true }, playAction] : [playAction],
                    category: withExtraPp ? 'EXTRA_PLAY' : 'PLAY',
                });
            }
        }
    });
    return out;
}

function generateLegalMoves(state: GameState, me: 'p1' | 'p2'): SearchMove[] {
    const a = state.players[me];
    const b = state.players[otherId(me)];
    const first = me === state.firstPlayerId;
    const out: SearchMove[] = [];

    // 1) 通常プレイ
    out.push(...generatePlayMoves(state, me, a, false, state));

    // 2) エクストラPP同梱プレイ（+1PP で初めて出せるカードとセット。単独の有効化枝は作らない）
    const extraAvailable = !first && !a.extraPpActive && !(state.turnCount <= 5 ? a.extraPpUsedEarly : a.extraPpUsedLate);
    if (extraAvailable) {
        const ppState = gameReducer(state, { type: 'TOGGLE_EXTRA_PP', playerId: me, active: true });
        if (ppState.players[me].extraPpActive) {
            out.push(...generatePlayMoves(ppState, me, ppState.players[me], true, state));
        }
    }

    // 3) 進化 / 超進化 & 攻撃
    a.board.forEach((card, i) => {
        if (!card) return;
        if (!card.hasEvolved) {
            for (const useSep of [false, true]) {
                if (!canPlayerEvolve(a, state.turnCount, first, useSep)) continue;
                const kind = useSep ? 'SUPER_EVOLVE' : 'EVOLVE';
                for (const t of targetOptions(state, me, card, kind)) {
                    const chosen = t.targetIds ?? (t.targetId ? [t.targetId] : []);
                    if (!isValidEvolveTargets(state, me, card, useSep, chosen)) continue;
                    const evolveChoices = useSep && card.superEvolveChoices ? card.superEvolveChoices.map((_, n) => n + 1) : [undefined];
                    for (const choice of evolveChoices) {
                        out.push({
                            actions: [{
                                type: 'EVOLVE',
                                followerIndex: i,
                                followerInstanceId: card.instanceId,
                                followerDefId: defIdOf(card) ?? card.id,
                                useSep,
                                targetId: t.targetId,
                                targetIds: t.targetIds,
                                choice,
                            }],
                            category: 'EVOLVE',
                        });
                    }
                }
            }
        }
        if (canFollowerAttackTarget(state, me, card, true, -1)) {
            out.push({
                actions: [{
                    type: 'ATTACK',
                    attackerIndex: i,
                    attackerInstanceId: card.instanceId,
                    attackerDefId: defIdOf(card) ?? card.id,
                    targetIndex: -1,
                    targetIsLeader: true,
                }],
                category: 'ATTACK',
            });
        }
        b.board.forEach((target, targetIndex) => {
            if (!target || !canFollowerAttackTarget(state, me, card, false, targetIndex)) return;
            out.push({
                actions: [{
                    type: 'ATTACK',
                    attackerIndex: i,
                    attackerInstanceId: card.instanceId,
                    attackerDefId: defIdOf(card) ?? card.id,
                    targetIndex,
                    targetInstanceId: target.instanceId,
                    targetDefId: defIdOf(target) ?? target.id,
                    targetIsLeader: false,
                }],
                category: 'ATTACK',
            });
        });
    });

    return out;
}

interface BeamNode {
    state: GameState;
    steps: PlannedStep[];
    rawScore: number;
    beamScore: number;
    endScore: number;
    hasRandomStep: boolean;
    evolvedThisTurn?: EvolvedRef;
    key: string;
}

const compareBeamPreferDet = (x: BeamNode, y: BeamNode): number => {
    const diff = y.beamScore - x.beamScore;
    return Math.abs(diff) > 1e-9 ? diff : Number(x.hasRandomStep) - Number(y.hasRandomStep);
};

const compareRawPreferDet = (x: BeamNode, y: BeamNode): number => {
    const diff = y.rawScore - x.rawScore;
    return Math.abs(diff) > 1e-9 ? diff : Number(x.hasRandomStep) - Number(y.hasRandomStep);
};

function ensureEvolvedSlot(chosen: BeamNode[], candidates: BeamNode[], replaceIdx: number): void {
    if (chosen.length === 0 || chosen.some(n => n.beamScore > n.rawScore)) return;
    const used = new Set(chosen.map(n => n.key));
    const bestEvo = candidates
        .filter(n => n.beamScore > n.rawScore && !used.has(n.key))
        .sort(compareBeamPreferDet)[0];
    if (!bestEvo) return;
    const idx = Math.max(0, Math.min(chosen.length - 1, replaceIdx));
    chosen[idx] = bestEvo;
}

function pickDiverseBeam(candidates: BeamNode[], width: number, me: 'p1' | 'p2', root: GameState, isHard: boolean): BeamNode[] {
    if (!isHard || candidates.length <= width) {
        const sorted = [...candidates].sort(compareBeamPreferDet);
        const chosen = sorted.slice(0, width);
        if (candidates.length > width) ensureEvolvedSlot(chosen, sorted, chosen.length - 1);
        return chosen;
    }
    const foeId = otherId(me);
    const rootFoeHp = root.players[foeId].hp;
    const rootBoardLen = root.players[me].board.filter(Boolean).length;
    const rootFoeWards = root.players[foeId].board.filter(c => c && hasPassive(c, 'WARD') && !hasPassive(c, 'STEALTH')).length;
    const rootCombo = root.players[me].comboCount ?? 0;
    const rootHam = root.players[me].hamuchanSummonedCount ?? 0;

    const chosen: BeamNode[] = [];
    const used = new Set<string>();
    const take = (list: BeamNode[], count: number) => {
        let taken = 0;
        for (const n of list) {
            if (taken >= count || chosen.length >= width) break;
            if (used.has(n.key)) continue;
            used.add(n.key);
            chosen.push(n);
            taken++;
        }
    };

    const byOverall = [...candidates].sort(compareBeamPreferDet);
    // 総合 8 枠（有効な進化後未消化攻撃がある場合は最低 1 枠確保）
    take(byOverall, Math.min(8, width));
    ensureEvolvedSlot(chosen, byOverall, chosen.length - 1);
    used.clear();
    for (const n of chosen) used.add(n.key);

    // 即時打点・守護突破 2 枠
    const byPressure = [...candidates]
        .filter(n => n.state.players[foeId].hp < rootFoeHp || n.state.players[foeId].board.filter(c => c && hasPassive(c, 'WARD') && !hasPassive(c, 'STEALTH')).length < rootFoeWards)
        .sort((x, y) => {
            const dx = (rootFoeHp - x.state.players[foeId].hp) * 3 - x.state.players[foeId].board.filter(c => c && hasPassive(c, 'WARD')).length * 6;
            const dy = (rootFoeHp - y.state.players[foeId].hp) * 3 - y.state.players[foeId].board.filter(c => c && hasPassive(c, 'WARD')).length * 6;
            return dy - dx || compareBeamPreferDet(x, y);
        });
    take(byPressure, 2);

    // コンボ数・PP回復・コスト軽減 2 枠
    const byCombo = [...candidates]
        .filter(n => (n.state.players[me].comboCount ?? 0) > rootCombo || n.state.players[me].hand.some(c => c.cost < (c.baseCost ?? c.cost)))
        .sort((x, y) => {
            const cx = (x.state.players[me].comboCount ?? 0) * 4 + x.state.players[me].pp;
            const cy = (y.state.players[me].comboCount ?? 0) * 4 + y.state.players[me].pp;
            return cy - cx || compareBeamPreferDet(x, y);
        });
    take(byCombo, 2);

    // 盤面空き作り（満盤から減らす）・ハム展開 2 枠
    const byBoardOrHam = [...candidates]
        .filter(n =>
            (rootBoardLen >= 5 && n.state.players[me].board.filter(Boolean).length < rootBoardLen) ||
            (n.state.players[me].hamuchanSummonedCount ?? 0) > rootHam
        )
        .sort((x, y) => {
            const bx = ((x.state.players[me].hamuchanSummonedCount ?? 0) - rootHam) * 10 + (rootBoardLen >= 5 ? (5 - x.state.players[me].board.filter(Boolean).length) * 6 : 0);
            const by = ((y.state.players[me].hamuchanSummonedCount ?? 0) - rootHam) * 10 + (rootBoardLen >= 5 ? (5 - y.state.players[me].board.filter(Boolean).length) * 6 : 0);
            return by - bx || compareBeamPreferDet(x, y);
        });
    take(byBoardOrHam, 2);

    // 余り枠を総合評価上位で補填
    take(byOverall, width - chosen.length);
    return chosen;
}

function shouldEvalEndOfTurn(node: BeamNode, me: 'p1' | 'p2'): boolean {
    const p = node.state.players[me];
    if (p.leaderEffects?.some(e => e.id === 'end_turn_self_damage')) return true;
    return node.state.players[me].board.some(c => !!c?.triggers?.some(t => t.trigger === 'END_OF_TURN'));
}

interface ReevalState {
    candidates: BeamNode[];
    candIdx: number;
    trialIdx: number;
    stepIdx: number;
    trialTotal: number;
    trialRuns: number;
    curState: GameState | null;
    idMap: Map<string, string> | null;
    winner: BeamNode;
    winnerScore: number;
}

interface SearchContext {
    real: GameState;
    me: 'p1' | 'p2';
    isHard: boolean;
    width: number;
    maxDepth: number;
    maxNodes: number;
    deadlineMs: number;
    startedAt: number;
    seed: number;
    root: GameState;
    beam: BeamNode[];
    best: BeamNode;
    bestDeterministic: BeamNode;
    topCandidates: BeamNode[];
    seen: Map<string, boolean>;
    depth: number;
    nodeIdx: number;
    nextLevel: BeamNode[];
    nodesExpanded: number;
    timedOut: boolean;
    done: boolean;
    movesCache: SearchMove[] | null;
    moveIdx: number;
    flushQueue: BeamNode[] | null;
    flushIdx: number;
    flushFinish: boolean;
    reeval: ReevalState | null;
    finalWinner: BeamNode | null;
    finalWinnerScore: number;
    now: () => number;
    onPhase?: PlanOptions['onPhase'];
}

/** 場のフォロワーすべてを強化する手（ユキの進化・侍茶・〈てんむほ〉盞華の超進化など）か */
function isTeamBuffMove(state: GameState, me: 'p1' | 'p2', action: GameAction): boolean {
    const p = state.players[me];
    const buffs = (card: Card | BoardCard | null | undefined, kinds: string[]): boolean =>
        !!card?.triggers?.some(t => kinds.includes(t.trigger) && t.effects.some(e =>
            e.type === 'BUFF_STATS' && (e.targetType === 'ALL_FOLLOWERS' || e.targetType === 'ALL_OTHER_FOLLOWERS')));
    if (action.type === 'PLAY_CARD') return buffs(p.hand[action.payload.cardIndex], ['FANFARE']);
    if (action.type === 'EVOLVE') return buffs(p.board[action.payload.followerIndex], action.payload.useSep ? ['EVOLVE', 'SUPER_EVOLVE'] : ['EVOLVE']);
    return false;
}

/** 並べ替えで通らなくなった手を、今の盤面に合わせて選び直す（コストの変化・先に倒れた的）。攻撃で狙える的が無ければ 'drop'、直せなければ null */
function adaptMove(ctx: SearchContext, state: GameState, move: PlannedAction, idMap: Map<string, string>): PlannedAction | 'drop' | null {
    const me = ctx.me;
    const self = state.players[me];
    const best = (moves: PlannedAction[], floor: number): PlannedAction | null => {
        let pick: PlannedAction | null = null;
        let top = floor;
        for (const m of moves) {
            const next = applyMove(state, me, m);
            if (!next) continue;
            const score = evaluateState(next, me, false, ctx.root.turnCount);
            if (score > top) { top = score; pick = m; }
        }
        return pick;
    };
    if (move.type === 'TOGGLE_EXTRA_PP') return null;
    if (move.type === 'ATTACK') {
        const id = mapId(idMap, move.attackerInstanceId);
        const attacks = generateLegalMoves(state, me).flatMap(m => m.actions).filter(m => m.type === 'ATTACK' && m.attackerInstanceId === id);
        return best(attacks, evaluateState(state, me, false, ctx.root.turnCount)) ?? 'drop';
    }
    const id = mapId(idMap, move.type === 'PLAY_CARD' ? move.instanceId : move.followerInstanceId)!;
    if (move.type === 'PLAY_CARD') {
        const cardIndex = self.hand.findIndex(c => c.instanceId === id);
        const card = self.hand[cardIndex];
        if (!card) return null;
        const now = { ...move, cardIndex, instanceId: id, cost: card.cost };
        const kept = { ...now, targetId: mapId(idMap, move.targetId), targetIds: move.targetIds?.map(t => mapId(idMap, t)!) };
        if (resolvePlannedAction(state, me, kept, new Map())) return kept;
        return best(targetOptions(state, me, card, 'PLAY', move.choice).map(t => ({ ...now, ...t })), -Infinity);
    }
    const followerIndex = self.board.findIndex(c => c?.instanceId === id);
    const follower = self.board[followerIndex];
    if (!follower) return null;
    return best(targetOptions(state, me, follower, move.useSep ? 'SUPER_EVOLVE' : 'EVOLVE', move.choice)
        .map(t => ({ ...move, followerIndex, followerInstanceId: id, targetId: t.targetId, targetIds: t.targetIds })), -Infinity);
}

/** 決めた手順を探索の最初の状態からなぞり直す。並べ替えで変わるカードの番号と場所は付け直す。通らない順なら null（adapt なら、通らない手を選び直す） */
function replaySteps(ctx: SearchContext, steps: PlannedStep[], adapt = false): { steps: PlannedStep[]; score: number; teamBuffs: number[] } | null {
    const idMap = new Map<string, string>();
    const out: PlannedStep[] = [];
    const teamBuffs: number[] = [];
    let cur = ctx.root;
    for (const step of steps) {
        let m = step.move;
        let adapted = false;
        let action = resolvePlannedAction(cur, ctx.me, m, idMap);
        if (!action && adapt) {
            const fixed = adaptMove(ctx, cur, m, idMap);
            if (fixed === 'drop') continue;
            if (fixed) {
                m = fixed;
                adapted = true;
                action = toEngineAction(cur, ctx.me, m);
            }
        }
        if (!action) return null;
        if (isTeamBuffMove(cur, ctx.me, action)) teamBuffs.push(out.length);
        const next = drainEffects(gameReducer(cur, action));
        const expectedKey = computeExpectedKey(next, ctx.me);
        if (next.winnerId || expectedKey === computeExpectedKey(cur, ctx.me)) return null;
        const spawned = captureSpawned(cur, next, ctx.me);
        const link = (from: { simId: string; defId: string }[] = [], to: { simId: string; defId: string }[] = []) => {
            const rest = [...to];
            for (const ref of from) {
                const i = rest.findIndex(r => r.defId === ref.defId);
                if (i >= 0) idMap.set(ref.simId, rest.splice(i, 1)[0].simId);
            }
        };
        const ids = (x: { targetId?: string; targetIds?: string[] }) => ({ targetId: mapId(idMap, x.targetId), targetIds: x.targetIds?.map(id => mapId(idMap, id)!) });
        let move: PlannedAction = m;
        if (adapted) {
            // 選び直した手は、もう今の盤面の番号になっている
        } else if (m.type === 'PLAY_CARD' && action.type === 'PLAY_CARD') {
            move = { ...m, ...ids(m), cardIndex: action.payload.cardIndex, instanceId: mapId(idMap, m.instanceId)! };
        } else if (m.type === 'EVOLVE' && action.type === 'EVOLVE') {
            move = { ...m, ...ids(m), followerIndex: action.payload.followerIndex, followerInstanceId: mapId(idMap, m.followerInstanceId)! };
        } else if (m.type === 'ATTACK' && action.type === 'ATTACK') {
            move = { ...m, attackerIndex: action.payload.attackerIndex, attackerInstanceId: mapId(idMap, m.attackerInstanceId)!, targetIndex: action.payload.targetIndex, targetInstanceId: mapId(idMap, m.targetInstanceId) };
        }
        link(step.spawnedSelfBoard, spawned.spawnedSelfBoard);
        link(step.spawnedFoeBoard, spawned.spawnedFoeBoard);
        link(step.spawnedSelfHand, spawned.spawnedSelfHand);
        out.push({ move, expectedKey, score: evaluateState(next, ctx.me, false, ctx.root.turnCount), ...spawned });
        cur = next;
    }
    return { steps: out, score: evaluateEndOfTurn(cur, ctx.me, ctx.root.turnCount), teamBuffs };
}

/** 並べ替えを採る最小の得（フォロワー 1 体への +1/+1 がおよそ 1.9 点） */
const REORDER_MIN_GAIN = 0.9;

/**
 * 全体強化の後に出すつもりのカードを、強化の前に出した方が良ければ入れ替える。
 * 探索は途中の点が高い形だけを残すので、「先に全部出してから強化」が途中で落ちることがある
 */
function summonBeforeTeamBuff(ctx: SearchContext, steps: PlannedStep[]): PlannedStep[] {
    if (steps.length < 2) return steps;
    let best = replaySteps(ctx, steps);
    if (!best || best.teamBuffs.length === 0) return steps;
    let changed = false;
    for (let pass = 0; pass < 4; pass++) {
        let better: ReturnType<typeof replaySteps> = null;
        for (const buffAt of best.teamBuffs) {
            for (let i = buffAt + 1; i < best.steps.length; i++) {
                if (best.steps[i].move.type !== 'PLAY_CARD') continue;
                // エクストラ PP とセットの手は、セットのまま動かす
                const from = i - 1 > buffAt && best.steps[i - 1].move.type === 'TOGGLE_EXTRA_PP' ? i - 1 : i;
                const order = [...best.steps.slice(0, buffAt), ...best.steps.slice(from, i + 1), ...best.steps.slice(buffAt, from), ...best.steps.slice(i + 1)];
                const r = replaySteps(ctx, order);
                if (r && r.score > (better ?? best).score + (better ? 0 : REORDER_MIN_GAIN)) better = r;
            }
        }
        if (!better) break;
        best = better;
        changed = true;
    }
    return changed ? best.steps : steps;
}

/** 出す時のコンボ数で効果が増えるカードに必要なコンボ数。0＝コンボの効果なし、Infinity＝多いほど良い（COMBO_BUFF_SELF） */
function comboNeed(defId: string): number {
    let need = 0;
    for (const t of getCardDefinition(defId)?.triggers ?? []) {
        if (t.trigger !== 'FANFARE') continue;
        for (const e of t.effects) need = Math.max(need, e.type === 'COMBO_BUFF_SELF' ? Infinity : e.conditions?.combo ?? 0);
    }
    return need;
}

/** コンボの並べ替えを採る最小の得。「コンボ N」は同じ点なら効果が乗る順を選ぶ。多いほど良いカードは、はっきり得な時だけ */
const comboReorderMinGain = (need: number): number => need === Infinity ? 0.3 : -0.05;

/** 同じターンに後から出すつもりのカードを、コンボで効果が増えるカード（ゴリラなど）の前に出した方が良ければ入れ替える */
function playBeforeCombo(ctx: SearchContext, steps: PlannedStep[]): PlannedStep[] {
    const isPlay = (s: PlannedStep): boolean => s.move.type === 'PLAY_CARD';
    if (steps.filter(isPlay).length < 2) return steps;
    let best: ReturnType<typeof replaySteps> = null;
    let changed = false;
    for (let pass = 0; pass < 3; pass++) {
        const cur: PlannedStep[] = best?.steps ?? steps;
        let better: ReturnType<typeof replaySteps> = null;
        let combo = ctx.root.players[ctx.me].comboCount ?? 0;
        for (let at = 0; at < cur.length; at++) {
            const move = cur[at].move;
            if (move.type !== 'PLAY_CARD') continue;
            combo++;
            const need = comboNeed(move.defId);
            if (combo >= need) continue;
            const later = cur.map((_, i) => i).filter(i => i > at && isPlay(cur[i]));
            const counts = need === Infinity ? later.map((_, i) => i + 1) : later.length >= need - combo ? [need - combo, later.length] : [];
            for (const count of new Set(counts)) {
                const moved = new Set<number>();
                for (const i of later.slice(0, count)) {
                    // エクストラ PP とセットの手は、セットのまま動かす
                    if (i - 1 > at && cur[i - 1].move.type === 'TOGGLE_EXTRA_PP') moved.add(i - 1);
                    moved.add(i);
                }
                best ??= replaySteps(ctx, steps);
                if (!best) return steps;
                const end = later[count - 1];
                const from = at > 0 && cur[at - 1].move.type === 'TOGGLE_EXTRA_PP' ? at - 1 : at;
                const orders = [
                    // 後のカードだけを前へ
                    [...cur.slice(0, at), ...cur.filter((_, i) => moved.has(i)), ...cur.filter((_, i) => i >= at && !moved.has(i))],
                    // 間の攻撃ごと先に済ませ、このカードを後ろへ（場が埋まっている時など）
                    [...cur.slice(0, from), ...cur.slice(at + 1, end + 1), ...cur.slice(from, at + 1), ...cur.slice(end + 1)],
                ];
                for (const order of orders) {
                    const r = replaySteps(ctx, order, true);
                    if (r && r.score > (better?.score ?? best.score + comboReorderMinGain(need))) better = r;
                }
            }
        }
        if (!better) break;
        best = better;
        changed = true;
    }
    return changed && best ? best.steps : steps;
}

function buildFinalResult(ctx: SearchContext): PlanResult {
    let winner: BeamNode;
    let winnerScore: number;
    if (ctx.finalWinner) {
        winner = ctx.finalWinner;
        winnerScore = ctx.finalWinnerScore;
    } else if (ctx.reeval) {
        winner = ctx.reeval.winner;
        winnerScore = ctx.reeval.winnerScore;
        if (ctx.reeval.candIdx < ctx.reeval.candidates.length && ctx.reeval.trialRuns > 0) {
            const avg = ctx.reeval.trialTotal / ctx.reeval.trialRuns;
            if (avg > winnerScore) {
                winner = ctx.reeval.candidates[ctx.reeval.candIdx];
                winnerScore = avg;
            }
        }
    } else if (!ctx.isHard && ctx.best.endScore > ctx.bestDeterministic.endScore) {
        winner = ctx.best;
        winnerScore = ctx.best.endScore;
    } else {
        winner = ctx.bestDeterministic;
        winnerScore = ctx.bestDeterministic.endScore;
    }

    return {
        steps: winner.state.winnerId ? winner.steps : playBeforeCombo(ctx, summonBeforeTeamBuff(ctx, winner.steps)),
        bestScore: winnerScore,
        nodesExpanded: ctx.nodesExpanded,
        elapsedMs: ctx.now() - ctx.startedAt,
        timedOut: ctx.timedOut,
        isDeterministicLethal: winner.state.winnerId === ctx.me && !winner.hasRandomStep,
    };
}

function initReevalPhase(ctx: SearchContext): void {
    // 確定リーサルが見つかっている場合は即採用
    if (ctx.bestDeterministic.state.winnerId === ctx.me && !ctx.bestDeterministic.hasRandomStep) {
        ctx.finalWinner = ctx.bestDeterministic;
        ctx.finalWinnerScore = ctx.bestDeterministic.endScore;
        ctx.done = true;
        return;
    }

    const baseWinner = ctx.bestDeterministic;
    const baseScore = ctx.bestDeterministic.endScore;

    if (!ctx.isHard) {
        if (ctx.best.endScore > baseScore) {
            ctx.finalWinner = ctx.best;
            ctx.finalWinnerScore = ctx.best.endScore;
        } else {
            ctx.finalWinner = baseWinner;
            ctx.finalWinnerScore = baseScore;
        }
        ctx.done = true;
        return;
    }

    const ranked = [...ctx.topCandidates]
        .filter(c => c.steps.length > 0)
        .sort((x, y) => {
            const diff = y.endScore - x.endScore;
            return Math.abs(diff) > 1e-9 ? diff : Number(x.hasRandomStep) - Number(y.hasRandomStep);
        });
    const picked: BeamNode[] = [];
    const seenSig = new Set<string>();
    for (const c of ranked) {
        const sig = JSON.stringify(c.steps.map(s =>
            s.move.type === 'PLAY_CARD'
                ? `P:${s.move.defId}`
                : s.move.type === 'EVOLVE'
                    ? `E:${s.move.followerDefId}:${s.move.useSep ? 'S' : 'N'}`
                    : s.move.type === 'ATTACK'
                        ? `A:${s.move.targetIsLeader}`
                        : s.move.type
        ));
        if (seenSig.has(sig)) continue;
        seenSig.add(sig);
        picked.push(c);
        if (picked.length >= 3) break;
    }

    if (picked.length === 0) {
        ctx.finalWinner = baseWinner;
        ctx.finalWinnerScore = baseScore;
        ctx.done = true;
        return;
    }

    ctx.reeval = {
        candidates: picked,
        candIdx: 0,
        trialIdx: 0,
        stepIdx: 0,
        trialTotal: 0,
        trialRuns: 0,
        curState: null,
        idMap: null,
        winner: baseWinner,
        winnerScore: baseScore,
    };
    ctx.onPhase?.('reeval_start');
}

function createSearchContext(real: GameState, opts: PlanOptions): SearchContext {
    const now = opts.now ?? nowMs;
    const startedAt = now();
    const diff = opts.difficulty === 'NORMAL' ? 'NORMAL' : 'HARD';
    const preset = PRESETS[diff];
    const width = opts.width ?? preset.width;
    const maxDepth = opts.maxDepth ?? preset.maxDepth;
    const timeBudgetMs = opts.timeBudgetMs ?? preset.timeBudgetMs;
    const maxNodes = opts.maxNodes ?? preset.maxNodes;
    const seed = opts.seed ?? Math.floor(Math.random() * 1_000_000_000);
    const me: 'p1' | 'p2' = real.activePlayerId === 'p2' ? 'p2' : 'p1';
    const random = createRNG(seed);
    const root = sanitizeStateForSearch(real, me, random);
    const rootKey = computeExpectedKey(root, me);
    const rootScore = evaluateState(root, me, false, root.turnCount);
    const rootEndScore = evaluateEndOfTurn(root, me, root.turnCount);
    const rootNode: BeamNode = {
        state: root,
        steps: [],
        rawScore: rootScore,
        beamScore: rootScore,
        endScore: rootEndScore,
        hasRandomStep: false,
        key: rootKey,
    };
    return {
        real,
        me,
        isHard: diff === 'HARD',
        width,
        maxDepth,
        maxNodes,
        deadlineMs: startedAt + timeBudgetMs,
        startedAt,
        seed,
        root,
        beam: [rootNode],
        best: rootNode,
        bestDeterministic: rootNode,
        topCandidates: [rootNode],
        seen: new Map([[rootKey, false]]),
        depth: 0,
        nodeIdx: 0,
        nextLevel: [],
        nodesExpanded: 0,
        timedOut: false,
        done: false,
        movesCache: null,
        moveIdx: 0,
        flushQueue: null,
        flushIdx: 0,
        flushFinish: false,
        reeval: null,
        finalWinner: null,
        finalWinnerScore: rootEndScore,
        now,
        onPhase: opts.onPhase,
    };
}

function recordCandidate(ctx: SearchContext, node: BeamNode): void {
    const isBetter = (a: BeamNode, b: BeamNode): boolean => {
        const diff = (a.endScore - a.steps.length * 0.01) - (b.endScore - b.steps.length * 0.01);
        if (Math.abs(diff) > 1e-9) return diff > 0;
        return !a.hasRandomStep && b.hasRandomStep;
    };
    if (isBetter(node, ctx.best)) ctx.best = node;
    if (!node.hasRandomStep && isBetter(node, ctx.bestDeterministic)) ctx.bestDeterministic = node;
    ctx.topCandidates.push(node);
    if (ctx.topCandidates.length > 24) {
        ctx.topCandidates.sort((x, y) => (isBetter(x, y) ? -1 : isBetter(y, x) ? 1 : 0));
        ctx.topCandidates.length = 12;
    }
}

function prepareFlushQueue(ctx: SearchContext, finishAfter: boolean): void {
    // 終了時評価の候補選別は純粋な rawScore 基準（未消化進化攻撃ポテンシャルによる温存枝の押し出しを防止）
    const ranked = [...ctx.nextLevel].sort(compareRawPreferDet);
    const evalTopCount = ctx.isHard ? 6 : 4;
    const queue: BeamNode[] = [];
    let extraEndTurn = 0;
    for (let i = 0; i < ranked.length; i++) {
        const cand = ranked[i];
        if (i < evalTopCount) {
            queue.push(cand);
        } else if (extraEndTurn < 2 && shouldEvalEndOfTurn(cand, ctx.me)) {
            queue.push(cand);
            extraEndTurn++;
        }
    }
    ctx.flushQueue = queue;
    ctx.flushIdx = 0;
    ctx.flushFinish = finishAfter;
}

function stepSearchSlice(ctx: SearchContext, sliceDeadlineMs: number): void {
    while (!ctx.done) {
        if (ctx.now() >= ctx.deadlineMs) {
            ctx.timedOut = true;
            ctx.done = true;
            return;
        }
        if (ctx.now() >= sliceDeadlineMs) {
            return;
        }

        // 最終再評価を 1 試行 1 ステップずつ分割実行（スライス期限・総期限を毎回確認）
        if (ctx.reeval !== null) {
            const r = ctx.reeval;
            if (r.candIdx >= r.candidates.length) {
                ctx.finalWinner = r.winner;
                ctx.finalWinnerScore = r.winnerScore;
                ctx.reeval = null;
                ctx.done = true;
                return;
            }
            const cand = r.candidates[r.candIdx];
            if (!cand.hasRandomStep) {
                if (cand.endScore > r.winnerScore || (Math.abs(cand.endScore - r.winnerScore) <= 1e-9 && r.winner.hasRandomStep)) {
                    r.winner = cand;
                    r.winnerScore = cand.endScore;
                }
                r.candIdx++;
                continue;
            }
            if (r.trialIdx >= 3) {
                if (r.trialRuns > 0) {
                    const avg = r.trialTotal / r.trialRuns;
                    if (avg > r.winnerScore) {
                        r.winner = cand;
                        r.winnerScore = avg;
                    }
                }
                r.candIdx++;
                r.trialIdx = 0;
                r.stepIdx = 0;
                r.trialTotal = 0;
                r.trialRuns = 0;
                r.curState = null;
                r.idMap = null;
                continue;
            }
            if (r.curState === null) {
                const rng = createRNG(ctx.seed + 1777 + r.trialIdx * 9973 + 31);
                r.curState = sanitizeStateForSearch(ctx.real, ctx.me, rng);
                r.idMap = new Map();
                r.stepIdx = 0;
                continue;
            }
            if (r.stepIdx < cand.steps.length && !r.curState.winnerId) {
                ctx.onPhase?.('reeval_step');
                const step = cand.steps[r.stepIdx++];
                const before = r.curState;
                const beforeKey = computeExpectedKey(before, ctx.me);
                const action = resolvePlannedAction(before, ctx.me, step.move, r.idMap!);
                if (!action) {
                    r.stepIdx = cand.steps.length;
                    continue;
                }
                const next = action.type === 'TOGGLE_EXTRA_PP' ? gameReducer(before, action) : drainEffects(gameReducer(before, action));
                const afterKey = computeExpectedKey(next, ctx.me);
                if (afterKey === beforeKey) {
                    r.stepIdx = cand.steps.length;
                    continue;
                }
                r.curState = next;
                const requiredIds = collectReferencedIds(cand.steps, r.stepIdx);
                if (!next.winnerId && requiredIds.size > 0 && !bindStepSpawnedIds(r.idMap!, step, before, next, ctx.me, requiredIds)) {
                    r.stepIdx = cand.steps.length;
                }
                continue;
            }
            const s = evaluateEndOfTurn(r.curState, ctx.me, ctx.root.turnCount);
            r.trialTotal += s >= 999_000 ? s * 0.999 : s;
            r.trialRuns++;
            r.trialIdx++;
            r.curState = null;
            r.idMap = null;
            r.stepIdx = 0;
            ctx.onPhase?.('reeval_trial_done');
            continue;
        }

        // 終了時評価キューを 1 件ずつ処理（スライス期限・総期限を毎回確認）
        if (ctx.flushQueue !== null) {
            if (ctx.flushIdx < ctx.flushQueue.length) {
                const cand = ctx.flushQueue[ctx.flushIdx++];
                cand.endScore = evaluateEndOfTurn(cand.state, ctx.me, ctx.root.turnCount);
                recordCandidate(ctx, cand);
                continue;
            }
            const shouldFinish = ctx.flushFinish;
            ctx.flushQueue = null;
            ctx.flushIdx = 0;
            if (shouldFinish) {
                initReevalPhase(ctx);
                continue;
            }
            ctx.beam = pickDiverseBeam(ctx.nextLevel, ctx.width, ctx.me, ctx.root, ctx.isHard);
            ctx.nextLevel = [];
            ctx.depth++;
            ctx.nodeIdx = 0;
            ctx.movesCache = null;
            ctx.moveIdx = 0;
            continue;
        }

        if (ctx.nodesExpanded >= ctx.maxNodes || ctx.depth >= ctx.maxDepth || ctx.beam.length === 0) {
            if (ctx.nextLevel.length > 0) {
                prepareFlushQueue(ctx, true);
                continue;
            }
            initReevalPhase(ctx);
            continue;
        }

        if (ctx.nodeIdx >= ctx.beam.length) {
            prepareFlushQueue(ctx, false);
            continue;
        }

        const parent = ctx.beam[ctx.nodeIdx];
        if (!ctx.movesCache) {
            ctx.movesCache = generateLegalMoves(parent.state, ctx.me);
            ctx.moveIdx = 0;
        }
        if (ctx.moveIdx >= ctx.movesCache.length) {
            ctx.nodeIdx++;
            ctx.movesCache = null;
            ctx.moveIdx = 0;
            continue;
        }

        const sm = ctx.movesCache[ctx.moveIdx++];
        let cur = parent.state;
        const addedSteps: PlannedStep[] = [];
        let evolvedThisTurn = parent.evolvedThisTurn;
        let ok = true;
        resetSimulationRandomFlag();
        for (const action of sm.actions) {
            const next = applyMove(cur, ctx.me, action);
            if (!next) { ok = false; break; }
            if (action.type === 'EVOLVE') {
                evolvedThisTurn = { instanceId: action.followerInstanceId, useSep: action.useSep };
            }
            const k = computeExpectedKey(next, ctx.me);
            const sc = evaluateState(next, ctx.me, false, ctx.root.turnCount);
            const spawned = captureSpawned(cur, next, ctx.me);
            addedSteps.push({ move: action, expectedKey: k, score: sc, ...spawned });
            cur = next;
            if (cur.winnerId) break;
        }
        const simHitRandom = consumeSimulationRandomFlag();
        if (!ok || addedSteps.length === 0) continue;

        ctx.nodesExpanded++;
        const finalKey = addedSteps[addedSteps.length - 1].expectedKey;
        const hasRandomStep = parent.hasRandomStep || simHitRandom;
        const prevRandom = ctx.seen.get(finalKey);
        if (prevRandom !== undefined && (!prevRandom || hasRandomStep)) continue;
        ctx.seen.set(finalKey, hasRandomStep);

        const rawScore = evaluateState(cur, ctx.me, false, ctx.root.turnCount);
        const beamScore = cur.winnerId ? rawScore : rawScore + pendingEvolveAttackBonus(cur, ctx.me, evolvedThisTurn);
        const endScore = cur.winnerId ? (cur.winnerId === ctx.me ? 1_000_000 - (ctx.depth + 1) * 10 : -1_000_000) : rawScore;
        const node: BeamNode = {
            state: cur,
            steps: [...parent.steps, ...addedSteps],
            rawScore,
            beamScore,
            endScore,
            hasRandomStep,
            evolvedThisTurn,
            key: finalKey,
        };

        if (cur.winnerId === ctx.me) {
            recordCandidate(ctx, node);
            if (!node.hasRandomStep) {
                // 確定リーサル発見 → 即座に終了
                ctx.best = node;
                ctx.bestDeterministic = node;
                ctx.finalWinner = node;
                ctx.finalWinnerScore = node.endScore;
                ctx.done = true;
                return;
            }
            continue;
        }
        if (cur.winnerId) continue;

        if (prevRandom === true && !hasRandomStep) {
            const existingIdx = ctx.nextLevel.findIndex(n => n.key === finalKey);
            if (existingIdx >= 0) ctx.nextLevel[existingIdx] = node;
            else ctx.nextLevel.push(node);
        } else {
            ctx.nextLevel.push(node);
        }
    }
}

/** Node テスト・ベンチマーク向けの同期探索 */
export function planCpuTurn(real: GameState, opts: PlanOptions = {}): PlanResult {
    return withSimulationQuiet(() => {
        if (real.winnerId || real.pendingEffects.length > 0) {
            return { steps: [], bestScore: 0, nodesExpanded: 0, elapsedMs: 0, timedOut: false, isDeterministicLethal: false };
        }
        const ctx = createSearchContext(real, opts);
        stepSearchSlice(ctx, Infinity);
        return buildFinalResult(ctx);
    });
}

/** ブラウザ向けの非同期探索（sliceMs ごとに setTimeout(0) で UI スレッドを解放） */
export async function planCpuTurnAsync(real: GameState, opts: PlanOptions = {}): Promise<PlanResult> {
    if (real.winnerId || real.pendingEffects.length > 0) {
        return { steps: [], bestScore: 0, nodesExpanded: 0, elapsedMs: 0, timedOut: false, isDeterministicLethal: false };
    }
    const sliceMs = opts.sliceMs ?? 8;
    const ctx = withSimulationQuiet(() => createSearchContext(real, opts));
    while (!ctx.done) {
        withSimulationQuiet(() => {
            stepSearchSlice(ctx, ctx.now() + sliceMs);
        });
        if (!ctx.done) {
            ctx.onPhase?.('slice_yield');
            await new Promise(resolve => setTimeout(resolve, 0));
        }
    }
    return withSimulationQuiet(() => buildFinalResult(ctx));
}
