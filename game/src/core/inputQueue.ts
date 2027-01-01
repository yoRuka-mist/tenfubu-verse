import { canFollowerAttackTarget, canPlayCard, hasAttacksLeft, MAX_BOARD_SIZE } from './engine';
import type { BoardCard, Card, GameState } from './types';

// ===== 先行入力（予約） =====
// 演出や効果の途中でした操作を覚えておき、動けるようになったら順に行う。ここは計算だけ（行うのは GameScreen）。
// できるかどうかは、予約した時にはゆるく見て、行う直前にいつもの決まりでもう一度確かめる

export type Reservation =
    /** targetId が null なら相手リーダー */
    | { kind: 'ATTACK'; cardId: string; targetId: string | null }
    | { kind: 'PLAY'; cardId: string; x: number; y: number }
    | { kind: 'EVOLVE'; cardId: string; useSep: boolean }
    | { kind: 'END_TURN' };

/** 盤面にまだ映っていない動き */
export interface InFlight {
    /** 今まさに進化しているフォロワー（終わると相手フォロワーを攻撃できる） */
    evolving?: string;
    /** もう出したが、まだ手札に残って見えるカード */
    played: readonly string[];
    /** もう攻撃したが、まだ結果が届いていないフォロワー */
    attacked: readonly string[];
}

const attacksLeft = (card: BoardCard, queue: readonly Reservation[], flying: InFlight): number =>
    (card.passiveAbilities?.includes('DOUBLE_ATTACK') ? 2 : 1) - (card.attacksMade || 0)
    - queue.filter(r => r.kind === 'ATTACK' && r.cardId === card.instanceId).length
    - (flying.attacked.includes(card.instanceId) ? 1 : 0);

/** これから進化するフォロワーは、進化した後の姿（召喚したターンでも相手フォロワーは攻撃できる）で考える */
const awake = (card: BoardCard, queue: readonly Reservation[], flying: InFlight): BoardCard => {
    const evolves = flying.evolving === card.instanceId || queue.some(r => r.kind === 'EVOLVE' && r.cardId === card.instanceId);
    return evolves && !card.canAttack && hasAttacksLeft(card)
        ? { ...card, canAttack: true, passiveAbilities: [...(card.passiveAbilities ?? []), 'RUSH'] } : card;
};

/** このフォロワーをつかんで、攻撃を予約できるか */
export const canAimLater = (card: BoardCard, queue: readonly Reservation[], flying: InFlight): boolean => {
    const c = awake(card, queue, flying);
    return c.canAttack && hasAttacksLeft(c);
};

/** この相手への攻撃を予約できるか。守護は、先の攻撃で居なくなるかもしれないので、行う直前に見る */
export function canReserveAttack(state: GameState, playerId: string, card: BoardCard, targetId: string | null, queue: readonly Reservation[], flying: InFlight): boolean {
    if (!canAimLater(card, queue, flying)) return false;
    if (targetId === null) {
        const passives = awake(card, queue, flying).passiveAbilities ?? [];
        return !(passives.includes('RUSH') && !passives.includes('STORM') && card.turnPlayed === state.turnCount);
    }
    const target = state.players[playerId === 'p1' ? 'p2' : 'p1'].board.find(c => c?.instanceId === targetId);
    return !!target && !target.passiveAbilities?.includes('STEALTH');
}

/** 先に出すカードの分を引いた残りで、このカードを出せるか */
export function canReservePlay(state: GameState, playerId: string, card: Card, queue: readonly Reservation[], flying: InFlight): boolean {
    const me = state.players[playerId];
    const ahead = new Set([...flying.played, ...queue.flatMap(r => r.kind === 'PLAY' ? [r.cardId] : [])]);
    if (!card.instanceId || ahead.has(card.instanceId)) return false;
    const before = me.hand.filter(c => c.instanceId && ahead.has(c.instanceId));
    if (card.type === 'FOLLOWER' && me.board.filter(Boolean).length + before.filter(c => c.type === 'FOLLOWER').length >= MAX_BOARD_SIZE) return false;
    const pp = me.pp - before.reduce((sum, c) => sum + c.cost, 0);
    return canPlayCard({ ...state, players: { ...state.players, [playerId]: { ...me, pp } } }, playerId, card);
}

/** 列に足す。ターン終了はいつも最後。攻撃の回数を超えたら、そのフォロワーの最後の予約を狙い直しとして置き換える */
export function addReservation(queue: readonly Reservation[], next: Reservation, state: GameState, playerId: string, flying: InFlight): Reservation[] {
    let rest = queue.filter(r => r.kind !== 'END_TURN');
    if (next.kind === 'END_TURN') return [...rest, next];
    if (next.kind === 'EVOLVE') rest = rest.filter(r => r.kind !== 'EVOLVE'); // 進化は 1 ターンに 1 回
    if (next.kind === 'PLAY') rest = rest.filter(r => r.kind !== 'PLAY' || r.cardId !== next.cardId);
    if (next.kind === 'ATTACK') {
        const card = state.players[playerId].board.find(c => c?.instanceId === next.cardId);
        if (card && attacksLeft(card, rest, flying) <= 0) {
            const last = rest.map(r => r.kind === 'ATTACK' && r.cardId === next.cardId).lastIndexOf(true);
            if (last >= 0) rest = rest.filter((_, i) => i !== last);
        }
    }
    return [...rest, next, ...queue.filter(r => r.kind === 'END_TURN')];
}

/** そのカードの予約を取り消す */
export const dropReservations = (queue: readonly Reservation[], cardId: string): Reservation[] =>
    queue.filter(r => r.kind === 'END_TURN' || r.cardId !== cardId);

/** ターンを終える前に、まだできる事が残っているか（予約した分は、もう行った物として数える） */
export function leftToDo(state: GameState, playerId: string, queue: readonly Reservation[], flying: InFlight): { attack: boolean; play: boolean } {
    const me = state.players[playerId];
    const foes = state.players[playerId === 'p1' ? 'p2' : 'p1'].board;
    return {
        attack: me.board.some(card => {
            if (!card || card.currentAttack <= 0 || attacksLeft(card, queue, flying) <= 0) return false;
            const c = awake(card, queue, flying);
            return canFollowerAttackTarget(state, playerId, c, true, -1) || foes.some((foe, i) => !!foe && canFollowerAttackTarget(state, playerId, c, false, i));
        }),
        play: me.hand.some(card => canReservePlay(state, playerId, card, queue, flying)),
    };
}
