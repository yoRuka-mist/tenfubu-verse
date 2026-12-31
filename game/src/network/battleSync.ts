import { canPlayCard, chosenTargetIds, gameReducer, isValidEvolveChoice, isValidEvolveTargets, isValidPlayTargets } from '../core/engine';
import type { GameAction, GameState } from '../core/types';

export type BattleAction = Extract<GameAction, {
    type: 'PLAY_CARD' | 'ATTACK' | 'EVOLVE' | 'END_TURN' | 'TOGGLE_EXTRA_PP' | 'CONCEDE';
}>;

export type StateCheck = {
    action: number;
    effect: number;
    hash: string;
    resync?: boolean;
};

type ScreenAction = GameAction | {
    type: 'OPPONENT_DISCONNECT';
    winnerId: string;
    log: string;
} | {
    type: 'EFFECT_RESOLUTION';
    expected: GameState['pendingEffects'][number];
} | {
    type: 'BATTLE_EFFECTS';
    sequence: number;
    through: number;
} | {
    type: 'BATTLE_ACTION';
    action: BattleAction;
    sequence: number;
    remote: boolean;
    // Guest: effects the host had resolved under the previous action before applying this one.
    effectsBefore?: number;
    // Host: queue the action for sending after render (with the effect count the reducer saw).
    outbox?: boolean;
    request?: number;
};

export function battleReducer(state: GameState, action: ScreenAction): GameState {
    if (action.type === 'OPPONENT_DISCONNECT') {
        if (state.phase === 'GAME_OVER' || state.winnerId) return state;
        return {
            ...state,
            phase: 'GAME_OVER',
            winnerId: action.winnerId,
            winReason: 'DISCONNECT',
            logs: [...state.logs, action.log],
        };
    }
    if (action.type === 'SYNC_STATE') return gameReducer(state, action);
    if (action.type === 'EFFECT_RESOLUTION') {
        if (state.winnerId || state.pendingEffects[0] !== action.expected) return state;
        return battleReducer(state, { type: 'RESOLVE_EFFECT', playerId: action.expected.sourcePlayerId, payload: {} });
    }
    if (action.type === 'BATTLE_EFFECTS') {
        if (action.sequence !== state.actionSequence || action.through - (state.effectSequence ?? 0) > 128) return state;
        while ((state.effectSequence ?? 0) < action.through && !state.winnerId && state.pendingEffects.length) {
            state = battleReducer(state, { type: 'EFFECT_RESOLUTION', expected: state.pendingEffects[0] });
        }
        return state;
    }
    if (action.type === 'BATTLE_ACTION') {
        if (action.sequence !== (state.actionSequence ?? 0) + 1) return state;
        const { action: move, sequence, remote, effectsBefore, outbox, request } = action;
        // The effect notice for the previous action may be overtaken by this action, so catch up first.
        if (effectsBefore !== undefined && effectsBefore > (state.effectSequence ?? 0) && state.actionSequence !== undefined) {
            state = battleReducer(state, { type: 'BATTLE_EFFECTS', sequence: state.actionSequence, through: effectsBefore });
        }
        const resolvedBefore = state.effectSequence ?? 0;
        const wrongTurn = move.type !== 'CONCEDE' && move.playerId !== state.activePlayerId;
        const next = !state.winnerId && (!wrongTurn || move.type === 'END_TURN')
            ? gameReducer(state, wrongTurn ? { ...move, isRemote: remote } : move)
            : state;
        return {
            ...next,
            actionSequence: sequence,
            effectSequence: 0,
            rejectedEndTurn: remote && wrongTurn && move.type === 'END_TURN',
            // Sent entries stay a little while so a repeated request can be answered again (see unsentOutbox).
            netOutbox: outbox
                ? [...(state.netOutbox ?? []), { action: move, sequence, effectsBefore: resolvedBefore, request }].slice(-16)
                : state.netOutbox,
        };
    }
    const next = gameReducer(state, action);
    if (action.type !== 'RESOLVE_EFFECT' || state.actionSequence === undefined) return next;
    return { ...next, effectSequence: (state.effectSequence ?? 0) + 1 };
}

// Host: the queued actions not sent yet. The outbox keeps only the last 16, so warn when unsent ones fell off.
export function unsentOutbox(outbox: GameState['netOutbox'], sentThrough: number): NonNullable<GameState['netOutbox']> {
    const entries = (outbox ?? []).filter(entry => entry.sequence > sentThrough);
    if (entries.length && entries[0].sequence > sentThrough + 1) {
        console.warn('[battleSync] Unsent actions were dropped from the outbox', sentThrough + 1, 'to', entries[0].sequence - 1);
    }
    return entries;
}

// Guest: a confirmed move that waits behind the request in flight. Indexes go stale while it waits,
// so the cards are remembered by instance ID and looked up again just before sending.
export type QueuedBattleAction = { action: BattleAction; sourceId?: string; targetId?: string };

export function queueBattleAction(state: GameState, action: BattleAction): QueuedBattleAction {
    if (action.type === 'PLAY_CARD') return { action, sourceId: action.payload.instanceId };
    if (action.type === 'EVOLVE') {
        return { action, sourceId: state.players[action.playerId]?.board[action.payload.followerIndex]?.instanceId };
    }
    if (action.type === 'ATTACK') {
        const enemy = state.players[action.playerId === 'p1' ? 'p2' : 'p1'];
        return {
            action,
            sourceId: state.players[action.playerId]?.board[action.payload.attackerIndex]?.instanceId,
            targetId: action.payload.targetIsLeader ? undefined : enemy?.board[action.payload.targetIndex]?.instanceId,
        };
    }
    return { action };
}

// The queued move rebuilt against the current state, or undefined when it no longer applies.
export function refreshQueuedAction(state: GameState, entry: QueuedBattleAction): BattleAction | undefined {
    const { action, sourceId, targetId } = entry;
    if (state.winnerId || (action.type !== 'CONCEDE' && action.playerId !== state.activePlayerId)) return undefined;
    const player = state.players[action.playerId];
    if (!player) return undefined;
    if (!sourceId) return action;
    if (action.type === 'PLAY_CARD') {
        const cardIndex = player.hand.findIndex(card => card.instanceId === sourceId);
        if (cardIndex < 0) return undefined;
        const card = player.hand[cardIndex];
        if (!canPlayCard(state, action.playerId, card) || !isValidPlayTargets(state, action.playerId, card, chosenTargetIds(action.payload), action.payload.choice)) return undefined;
        return { ...action, payload: { ...action.payload, cardIndex } };
    }
    if (action.type === 'EVOLVE') {
        const followerIndex = player.board.findIndex(card => card?.instanceId === sourceId);
        if (followerIndex < 0) return undefined;
        const follower = player.board[followerIndex]!;
        if (!isValidEvolveChoice(follower, !!action.payload.useSep, action.payload.choice)) return undefined;
        if (!isValidEvolveTargets(state, action.playerId, follower, !!action.payload.useSep, chosenTargetIds(action.payload))) return undefined;
        return { ...action, payload: { ...action.payload, followerIndex } };
    }
    if (action.type === 'ATTACK') {
        const attackerIndex = player.board.findIndex(card => card?.instanceId === sourceId);
        const enemy = state.players[action.playerId === 'p1' ? 'p2' : 'p1'];
        const targetIndex = action.payload.targetIsLeader ? -1 : enemy.board.findIndex(card => card?.instanceId === targetId);
        if (attackerIndex < 0 || (!action.payload.targetIsLeader && targetIndex < 0)) return undefined;
        return { ...action, payload: { ...action.payload, attackerIndex, targetIndex } };
    }
    return action;
}

export function getStateCheck(state: GameState): StateCheck {
    const { p1, p2 } = state.players;
    const { name: _p1Name, ...first } = p1;
    const { name: _p2Name, ...second } = p2;
    const rules = {
        phase: state.phase,
        turn: state.turnCount,
        active: state.activePlayerId,
        first: state.firstPlayerId,
        winner: state.winnerId,
        winReason: state.winReason,
        rng: state.rngSeed,
        players: [first, second],
        pending: state.pendingEffects,
    };
    // The wire format may omit undefined properties or change their order.
    const canonical = JSON.stringify(rules, (_key, value) => {
        if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
        return Object.fromEntries(Object.keys(value).sort().filter(key => value[key] != null).map(key => [key, value[key]]));
    });
    let hash = 2166136261;
    for (let i = 0; i < canonical.length; i++) {
        hash = Math.imul(hash ^ canonical.charCodeAt(i), 16777619);
    }
    return { action: state.actionSequence ?? 0, effect: state.effectSequence ?? 0, hash: (hash >>> 0).toString(16) };
}
