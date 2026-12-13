// 対象を複数選ぶ操作の、画面と CPU で共有する計算（エンジンの検証は engine.ts の isValidSelection）
import { SELECT_TARGET_TYPES, selectCandidates, selectRange } from './engine';
import type { AbilityEffect, BoardCard, Card, GameState } from './types';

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
    const enemy = effect.targetType === 'SELECT_FOLLOWER';
    const board = state.players[enemy ? (playerId === 'p1' ? 'p2' : 'p1') : playerId].board;
    const cardOf = (id: string) => board.find(card => card?.instanceId === id) as BoardCard;
    const remaining = [...candidates];
    const picked: string[] = [];
    for (let i = 0; i < max; i++) {
        const value = slotValue(effect, i);
        const score = (id: string) => {
            const card = cardOf(id);
            if (!enemy) return card.currentAttack + card.currentHealth;
            const kills = (effect.slots?.[i] ?? effect).type.includes('DAMAGE') && !card.hasBarrier && card.currentHealth <= value;
            return (kills ? 100 : 0) + card.currentAttack * 2 + card.currentHealth;
        };
        remaining.sort((a, b) => score(b) - score(a));
        picked.push(remaining.shift()!);
    }
    return picked;
}

// ===== CPU: カードを出す・進化する時の対象（1 体・複数とも）。エンジンと同じ候補から選ぶので検証を必ず通る =====
export type TargetChoiceKind = 'PLAY' | 'EVOLVE' | 'SUPER_EVOLVE';

/** その時に並ぶ、対象を選ぶ効果（出す: ファンファーレ。進化: 進化時。超進化: 進化時＋超進化時。古い書き方も含む） */
export function selectEffectsOf(card: Card, kind: TargetChoiceKind): AbilityEffect[] {
    const triggers = kind === 'PLAY' ? ['FANFARE'] : kind === 'EVOLVE' ? ['EVOLVE'] : ['EVOLVE', 'SUPER_EVOLVE'];
    const effects = (card.triggers ?? []).filter(t => triggers.includes(t.trigger)).flatMap(t => t.effects);
    const legacy = card.triggerAbilities?.[kind === 'PLAY' ? 'FANFARE' : 'EVOLVE'];
    if (legacy) effects.push(legacy);
    return effects.filter(e => e.targetType && SELECT_TARGET_TYPES.includes(e.targetType));
}

/**
 * CPU の対象選び。複数選ぶ効果は pickMultiTargets、1 体の効果はその効果の側（相手・味方・他の味方）の候補から選ぶ。
 * best: 良さそうな物（相手は攻撃力×2＋体力・必殺・2 回攻撃を重く、味方は allyScore か攻撃力＋体力）。false なら候補の先頭。
 * 選べる候補が無ければ対象なし（空の配列）
 */
export function pickCpuTargets(
    state: GameState, playerId: string, card: Card, kind: TargetChoiceKind,
    { best = true, allyScore }: { best?: boolean; allyScore?: (card: BoardCard) => number } = {},
): { targetId?: string; targetIds?: string[] } {
    const effects = selectEffectsOf(card, kind);
    if (!effects.length) return {};
    const multi = effects.find(e => e.select);
    if (multi) {
        const ids = pickMultiTargets(state, playerId, multi, card.instanceId);
        return { targetId: ids[0], targetIds: ids };
    }
    const effect = effects[0];
    const candidates = selectCandidates(state, playerId, effect, card.instanceId);
    if (!candidates.length) return { targetIds: [] };
    const enemy = effect.targetType === 'SELECT_FOLLOWER';
    const board = state.players[enemy ? (playerId === 'p1' ? 'p2' : 'p1') : playerId].board;
    const cardOf = (id: string) => board.find(c => c?.instanceId === id) as BoardCard;
    const score = (c: BoardCard) => enemy
        ? (c.currentAttack || 0) * 2 + (c.currentHealth || 0) + (c.passiveAbilities?.includes('BANE') ? 10 : 0) + (c.passiveAbilities?.includes('DOUBLE_ATTACK') ? 5 : 0)
        : allyScore ? allyScore(c) : (c.currentAttack || 0) + (c.currentHealth || 0);
    const id = best ? [...candidates].sort((a, b) => score(cardOf(b)) - score(cardOf(a)))[0] : candidates[0];
    return { targetId: id, targetIds: [id] };
}
