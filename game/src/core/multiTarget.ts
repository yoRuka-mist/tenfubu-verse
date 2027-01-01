// 対象を複数選ぶ操作の、画面と CPU で共有する計算（エンジンの検証は engine.ts の isValidSelection）
import { cappedFollowerDamage, ENEMY_LEADER_TARGET_ID, hasLeaderEffect, LEADER_DAMAGE_CAP_VALUE, selectCandidates, selectEffectsOf, selectRange, slottedSelectEffectsOf } from './engine';
export { selectEffectsOf };
import type { AbilityEffect, BoardCard, Card, GameState, Player } from './types';

/** 1 発ずつダメージを当てた時に相手リーダーを倒せるか（シールド・上限・guts_once を消費順に計算） */
export function canHitsKillLeader(target: Player, hits: number[]): boolean {
    let hp = target.hp;
    let shield = !!target.leaderDamageShield;
    let guts = hasLeaderEffect(target, 'guts_once');
    const followerCap = target.board.some(c => c?.passiveAbilities?.includes('LEADER_DAMAGE_CAP'));
    const cap3 = hasLeaderEffect(target, 'damage_cap_3');
    for (const raw of hits) {
        if (hp <= 0) break;
        if (shield) { shield = false; continue; }
        let dmg = raw;
        if (followerCap) dmg = Math.min(dmg, 1);
        if (cap3) dmg = Math.min(dmg, LEADER_DAMAGE_CAP_VALUE);
        hp -= dmg;
        if (dmg > 0 && hp <= 0 && guts) { hp = 1; guts = false; }
    }
    return hp <= 0;
}

/** 1 発ずつダメージを当てた時に相手フォロワーを倒せるか（バリア・DAMAGE_CAP・GUTS_ONCE を消費順に計算） */
export function canHitsKillFollower(card: BoardCard, hits: number[]): boolean {
    if (card.immuneToEffects) return false;
    let hp = card.currentHealth;
    let barrier = !!card.hasBarrier;
    let guts = !!card.passiveAbilities?.includes('GUTS_ONCE');
    for (const raw of hits) {
        if (hp <= 0) break;
        if (barrier) { barrier = false; continue; }
        const dealt = cappedFollowerDamage(card, raw);
        hp -= dealt;
        if (dealt > 0 && hp <= 0 && guts) { hp = 1; guts = false; }
    }
    return hp <= 0;
}

export interface MultiSelection {
    min: number; // 選べる数で下げた後の最小
    max: number; // 選べる数で下げた後の最大
    picked: string[]; // 選んだ順の instanceId
}

/** 選び始め。選べる数が足りなければ min・max も下がる */
export function startSelection(state: GameState, playerId: string, effect: AbilityEffect, sourceInstanceId?: string): MultiSelection {
    const { min, max } = selectRange(effect, selectCandidates(state, playerId, effect, sourceInstanceId).length);
    return { min, max, picked: [] };
}

/** 選ぶ・外す。外すと後ろの番号が詰まる。上限に達していたら足さない */
export function toggleSelection(selection: MultiSelection, instanceId: string): MultiSelection {
    if (selection.picked.includes(instanceId)) {
        return { ...selection, picked: selection.picked.filter(id => id !== instanceId) };
    }
    if (selection.picked.length >= selection.max) return selection;
    return { ...selection, picked: [...selection.picked, instanceId] };
}

/** 上限に達したら、その場で発動する */
export const isSelectionFull = (selection: MultiSelection) => selection.max > 0 && selection.picked.length >= selection.max;
/** 『決定』: min 以上 max 未満の時（max に達したら決定を待たずに発動する） */
export const canConfirmSelection = (selection: MultiSelection) =>
    selection.picked.length > 0 && selection.picked.length >= selection.min && selection.picked.length < selection.max;
/** 『選ばない』: min が 0 の時、何も選ばずに発動 */
export const canSkipSelection = (selection: MultiSelection) => selection.min === 0;

/** 選んだ数の表示（例: 2/3、min≠max なら 1〜3 体: 2/3） */
export function selectionLabel(selection: MultiSelection): string {
    const range = selection.min === selection.max ? `${selection.max}体` : `${selection.min}〜${selection.max}体`;
    return `${range}選ぶ: ${selection.picked.length}/${selection.max}`;
}

// ===== CPU: 一番良さそうな物から順に選ぶ =====
const slotValue = (effect: AbilityEffect, index: number) => (effect.slots?.[index] ?? effect).value ?? 0;

/**
 * CPU の選び方。相手のフォロワーへの効果は、その順番の効果で倒せる物（攻撃力の高い順）→ 倒せない物は攻撃力の高い順。
 * 味方への効果は強い（攻撃力＋体力の高い）順。選べる上限まで選ぶ
 */
export function pickMultiTargets(state: GameState, playerId: string, effect: AbilityEffect, sourceInstanceId?: string): string[] {
    const candidates = selectCandidates(state, playerId, effect, sourceInstanceId);
    const { max } = selectRange(effect, candidates.length);
    const enemy = effect.targetType === 'SELECT_FOLLOWER' || effect.targetType === 'SELECT_ENEMY_OR_LEADER';
    const board = state.players[enemy ? (playerId === 'p1' ? 'p2' : 'p1') : playerId].board;
    const cardOf = (id: string) => board.find(card => card?.instanceId === id) as BoardCard;
    const remaining = [...candidates];
    const picked: string[] = [];
    for (let i = 0; i < max; i++) {
        const value = slotValue(effect, i);
        const score = (id: string) => {
            if (id === ENEMY_LEADER_TARGET_ID) {
                const foe = state.players[playerId === 'p1' ? 'p2' : 'p1'];
                if (canHitsKillLeader(foe, [(effect.slots?.[i] ?? effect).leaderValue ?? value])) return 1000;
                return foe.hp <= 6 ? 14 : 6;
            }
            const card = cardOf(id);
            if (!enemy) return card.currentAttack + card.currentHealth;
            if (card.immuneToEffects) return -100;
            const kills = (effect.slots?.[i] ?? effect).type.includes('DAMAGE') && canHitsKillFollower(card, [value]);
            return (kills ? 100 : 0) + card.currentAttack * 2 + card.currentHealth;
        };
        remaining.sort((a, b) => score(b) - score(a));
        picked.push(remaining.shift()!);
    }
    return picked;
}

// ===== CPU: カードを出す・進化する時の対象（1 体・複数とも）。エンジンと同じ候補から選ぶので検証を必ず通る =====
export type TargetChoiceKind = 'PLAY' | 'EVOLVE' | 'SUPER_EVOLVE';

const hasLastWord = (c: BoardCard) => !!c.triggers?.some(t => t.trigger === 'LAST_WORD');
export const sacrificeCost = (c: BoardCard) => {
    if (c.immuneToEffects || c.passiveAbilities?.includes('IMMUNE_TO_DAMAGE_MY_TURN')) return -1000;
    return (c.currentAttack || 0) * 2 + (c.currentHealth || 0)
        - (hasLastWord(c) ? 5 : 0)
        + (c.passiveAbilities?.includes('WARD') ? 2 : 0)
        + (c.passiveAbilities?.includes('BANE') ? 3 : 0);
};
export const enemyThreat = (c: BoardCard) => {
    if (c.immuneToEffects) return -100;
    return (c.currentAttack || 0) * 2 + (c.currentHealth || 0)
        + (c.passiveAbilities?.includes('BANE') ? 10 : 0)
        + (c.passiveAbilities?.includes('DOUBLE_ATTACK') ? 5 : 0)
        + (c.passiveAbilities?.includes('WARD') ? 4 : 0);
};

/** 味方破壊＋敵破壊のスロット型スペル（道連れの鬼火等）の CPU トレード値。非該当なら null、実行不可／耐性敵しかいない場合は -Infinity */
export function allyEnemyDestroyTradeValue(state: GameState, playerId: string, card: Card): number | null {
    const slotted = slottedSelectEffectsOf(selectEffectsOf(card, 'PLAY'));
    const hasAllyDestroy = slotted.some(e => e.type === 'DESTROY' && (e.targetType === 'SELECT_ALLY_FOLLOWER' || e.targetType === 'SELECT_OTHER_ALLY_FOLLOWER'));
    const hasEnemyDestroy = slotted.some(e => e.type === 'DESTROY' && e.targetType === 'SELECT_FOLLOWER');
    if (!hasAllyDestroy || !hasEnemyDestroy) return null;
    const picked = pickCpuTargets(state, playerId, card, 'PLAY', { best: true }).targetIds;
    if (!picked || picked.length < 2) return -Infinity;
    const selfBoard = state.players[playerId]?.board ?? [];
    const enemyBoard = state.players[playerId === 'p1' ? 'p2' : 'p1']?.board ?? [];
    const ally = selfBoard.find(c => c?.instanceId === picked[0]);
    const enemy = enemyBoard.find(c => c?.instanceId === picked[1]);
    if (!ally || !enemy || enemy.immuneToEffects) return -Infinity;
    return enemyThreat(enemy) - sacrificeCost(ally);
}

/**
 * CPU の対象選び。複数選ぶ効果は pickMultiTargets、スロット方式はスロットごとに最適対象、
 * 1 体の効果はその効果の側（相手・味方・他の味方）の候補から選ぶ。
 * best: 良さそうな物。false なら候補の先頭。選べる候補が無ければ対象なし（空の配列）
 */
export function pickCpuTargets(
    state: GameState, playerId: string, card: Card, kind: TargetChoiceKind,
    { best = true, allyScore }: { best?: boolean; allyScore?: (card: BoardCard) => number } = {},
): { targetId?: string; targetIds?: string[] } {
    const effects = selectEffectsOf(card, kind);
    if (!effects.length) return {};
    const slotted = slottedSelectEffectsOf(effects);
    if (slotted.length > 0) {
        const enemyPlayer = state.players[playerId === 'p1' ? 'p2' : 'p1'];
        const selfPlayer = state.players[playerId];
        const picked: string[] = [];
        for (const eff of slotted) {
            const cands = selectCandidates(state, playerId, eff, card.instanceId).filter(id => !picked.includes(id));
            if (!cands.length) return { targetIds: [] };
            const isEnemy = eff.targetType === 'SELECT_FOLLOWER' || eff.targetType === 'SELECT_ENEMY_OR_LEADER';
            const board = isEnemy ? enemyPlayer.board : selfPlayer.board;
            const find = (id: string) => board.find(c => c?.instanceId === id) as BoardCard;
            let chosenId = cands[0];
            if (best) {
                if (!isEnemy && eff.type === 'DESTROY') {
                    chosenId = [...cands].sort((a, b) => sacrificeCost(find(a)) - sacrificeCost(find(b)))[0];
                } else if (isEnemy) {
                    chosenId = [...cands].sort((a, b) => enemyThreat(find(b)) - enemyThreat(find(a)))[0];
                } else {
                    chosenId = [...cands].sort((a, b) => ((find(b).currentAttack || 0) + (find(b).currentHealth || 0)) - ((find(a).currentAttack || 0) + (find(a).currentHealth || 0)))[0];
                }
            }
            picked.push(chosenId);
        }
        return { targetId: picked[0], targetIds: picked };
    }
    const multi = effects.find(e => e.select);
    if (multi) {
        const ids = pickMultiTargets(state, playerId, multi, card.instanceId);
        return { targetId: ids[0], targetIds: ids };
    }
    const effect = effects[0];
    const candidates = selectCandidates(state, playerId, effect, card.instanceId);
    if (!candidates.length) return { targetIds: [] };
    const enemy = effect.targetType === 'SELECT_FOLLOWER' || effect.targetType === 'SELECT_ENEMY_OR_LEADER';
    const enemyPlayer = state.players[playerId === 'p1' ? 'p2' : 'p1'];
    const board = enemy ? enemyPlayer.board : state.players[playerId].board;
    const cardOf = (id: string) => board.find(c => c?.instanceId === id) as BoardCard;
    const allies = state.players[playerId].board.filter(c => c && c.instanceId !== card.instanceId).length;
    const activeDamageEffects = effects.filter(e =>
        e.type === 'DAMAGE' &&
        (e.conditions?.allyCount === undefined || allies >= e.conditions.allyCount)
    );
    const myGraveyard = state.players[playerId].graveyard.length;
    const evolvedAttack = ((card as BoardCard).currentAttack ?? card.attack ?? 0) + (kind === 'SUPER_EVOLVE' ? 3 : 2); // 進化した後の攻撃力
    const hits = activeDamageEffects.map(e => e.valueFromAttack ? evolvedAttack :
        e.graveyardOverride && myGraveyard >= e.graveyardOverride.min ? e.graveyardOverride.value : (e.value || 0)
    );
    const leaderHits = activeDamageEffects.map((e, i) => e.leaderValue ?? hits[i]);
    const scoreId = (id: string) => {
        if (id === ENEMY_LEADER_TARGET_ID) {
            if (hits.length > 0 && canHitsKillLeader(enemyPlayer, leaderHits)) return 1000;
            return enemyPlayer.hp <= 6 ? 14 : 6;
        }
        const c = cardOf(id);
        if (!enemy) {
            if (allyScore) return allyScore(c);
            if (effect.type === 'GRANT_PASSIVE' && effect.targetPassive === 'STORM') {
                if (c.immuneToEffects) return -1000;
                const alreadyStorm = c.passiveAbilities?.includes('STORM') ? -100 : 0;
                const freshThisTurn = c.turnPlayed === state.turnCount ? 60 : 0;
                const cantAttackYet = !c.canAttack ? 40 : 0;
                const spent = (c.attacksMade ?? 0) > 0 ? -50 : 0;
                return alreadyStorm + freshThisTurn + cantAttackYet + spent + (c.currentAttack || 0) * 2 + (c.currentHealth || 0);
            }
            return (c.currentAttack || 0) + (c.currentHealth || 0);
        }
        if (c.immuneToEffects) return -100;
        const kills = hits.length > 0 && canHitsKillFollower(c, hits);
        return (kills ? 35 : 0) + (c.currentAttack || 0) * 2 + (c.currentHealth || 0) + (c.passiveAbilities?.includes('BANE') ? 10 : 0) + (c.passiveAbilities?.includes('DOUBLE_ATTACK') ? 5 : 0);
    };
    const id = best ? [...candidates].sort((a, b) => scoreId(b) - scoreId(a))[0] : candidates[0];
    return { targetId: id, targetIds: [id] };
}
