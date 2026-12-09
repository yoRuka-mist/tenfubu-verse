// 対象を複数選ぶ操作の、画面と CPU で共有する計算（エンジンの検証は engine.ts の isValidSelection）
import { selectCandidates, selectRange } from './engine';
import type { AbilityEffect, BoardCard, GameState } from './types';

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
