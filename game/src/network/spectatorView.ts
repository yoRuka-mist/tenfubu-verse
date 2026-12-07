// 拡張子付き: scripts/check-*.mjs が node でそのまま読み込むため
import { getCardDefinition } from '../core/engine.ts';
import type { BoardCard, Card, GameState, Player } from '../core/types';
import { MAX_SPECTATOR_BOARD, type SpectatorPlayer, type SpectatorSnapshot } from './spectatorSnapshot.ts';

// 観戦の写し（v2）を対戦画面がそのまま描ける GameState に組み直す。
// 写しに無い物（山札の中身・見せない部屋の手札）は枚数分の裏のカード、効果の待ち（pendingEffects）は常に空。
// instanceId は写しの別名（c1, c2…）。演出の出来事（SPECTATE_FX）も同じ別名で対象を指す。

export const SPECTATOR_HIDDEN_CARD_ID = '__spectator_hidden__';

export const isSpectatorHiddenCard = (card: Pick<Card, 'id'> | null | undefined) => card?.id === SPECTATOR_HIDDEN_CARD_ID;

const hiddenCard = (instanceId: string): Card => ({
    id: SPECTATOR_HIDDEN_CARD_ID, instanceId, name: '', cost: 0, type: 'FOLLOWER', description: ''
});

// 名前で定義を引く（ID では引かない）。定義に無い名前は名前だけのカード
function definitionByName(name: string): Card | undefined {
    const definition = name ? getCardDefinition(name) : undefined;
    return definition?.name === name ? definition : undefined;
}

// コストはホストが計算し終えた値。SYNC_STATE の後で engine が手札のコストを計算し直す（節約・手札で働く効果）ので、
// その材料（tags・handEffect）を外し、baseCost を今のコストにして二重にかからないようにする
const cardByName = (name: string, cost?: number): Card => {
    const definition = definitionByName(name);
    const shownCost = cost ?? definition?.cost ?? 0;
    return definition
        ? { ...definition, cost: shownCost, baseCost: shownCost, tags: undefined, handEffect: undefined }
        : { id: name, name, cost: shownCost, baseCost: shownCost, type: 'FOLLOWER', description: '' };
};

function viewPlayer(pid: 'p1' | 'p2', side: SpectatorPlayer, handsVisible: boolean): Player {
    const hand: Card[] = handsVisible && side.hand
        ? side.hand.map((card, index) => ({ ...cardByName(card.name, card.cost), instanceId: card.alias || `${pid}_h${index}` }))
        : Array.from({ length: side.handCount }, (_, index) => hiddenCard(`${pid}_h${index}`));
    const shown = side.board.filter(card => card !== null).slice(0, MAX_SPECTATOR_BOARD);
    const board: (BoardCard | null)[] = shown.map((card, index): BoardCard => {
        const definition = definitionByName(card.name);
        return {
            ...(definition ?? {}),
            ...card,
            id: definition?.id ?? card.name,
            description: definition?.description ?? '',
            passiveAbilities: card.passiveAbilities as BoardCard['passiveAbilities'],
            instanceId: card.alias || `${pid}_b${index}`
        };
    });
    while (board.length < MAX_SPECTATOR_BOARD) board.push(null);
    return {
        id: pid, name: side.name, class: side.class,
        hp: side.hp, maxHp: side.maxHp, pp: side.pp, maxPp: side.maxPp, sep: side.sep,
        deck: Array.from({ length: side.deckCount }, (_, index) => hiddenCard(`${pid}_d${index}`)),
        hand,
        graveyard: side.graveyard.map((name, index) => ({ ...cardByName(name), instanceId: `${pid}_g${index}` })),
        board,
        evolutionsUsed: side.evolutionsUsed, canEvolveThisTurn: side.canEvolveThisTurn,
        extraPpUsedEarly: side.extraPpUsedEarly, extraPpUsedLate: side.extraPpUsedLate, extraPpActive: side.extraPpActive,
        leaderDamageShield: side.leaderDamageShield,
        comboCount: side.comboCount,
        leaderEffects: side.leaderEffects.map(id => ({ id, description: '' }))
    };
}

export function spectatorView(snapshot: SpectatorSnapshot): GameState {
    const winnerId = snapshot.winnerId;
    return {
        phase: winnerId ? 'GAME_OVER' : (snapshot.phase || 'INIT'),
        turnCount: snapshot.turnCount,
        activePlayerId: snapshot.activePlayerId ?? 'p1',
        firstPlayerId: snapshot.firstPlayerId ?? 'p1',
        winnerId,
        players: {
            p1: viewPlayer('p1', snapshot.players.p1, snapshot.handsVisible),
            p2: viewPlayer('p2', snapshot.players.p2, snapshot.handsVisible)
        },
        logs: [...snapshot.logs],
        rngSeed: 0,
        pendingEffects: []
    };
}

// 写しのログは末尾 30 行だけ。観戦画面は行数の増加で新しい行を見る（ネクロマンス・ダメージ無効の表示）ので、
// 前の写しのログに、重なりの後ろの新しい行だけを足していく。重なりが無い（30 行を超えて進んだ）時はそのまま足す
export const MAX_SPECTATOR_VIEW_LOGS = 300;

export function mergeSpectatorLogs(previous: readonly string[], latest: readonly string[]): string[] {
    for (let overlap = Math.min(previous.length, latest.length); overlap > 0; overlap--) {
        let same = true;
        for (let i = 0; i < overlap && same; i++) same = previous[previous.length - overlap + i] === latest[i];
        if (same) return [...previous, ...latest.slice(overlap)].slice(-MAX_SPECTATOR_VIEW_LOGS);
    }
    return [...previous, ...latest].slice(-MAX_SPECTATOR_VIEW_LOGS);
}
