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
        // 名前が来ていない古い墓地は裏のカードで枚数だけ合わせる（新しい方の名前は後ろ）
        graveyard: [
            ...Array.from({ length: Math.max(0, side.graveyardCount - side.graveyard.length) }, (_, index) => hiddenCard(`${pid}_go${index}`)),
            ...side.graveyard.map((name, index) => ({ ...cardByName(name), instanceId: `${pid}_g${index}` })),
        ],
        board,
        evolutionsUsed: side.evolutionsUsed, canEvolveThisTurn: side.canEvolveThisTurn,
        extraPpUsedEarly: side.extraPpUsedEarly, extraPpUsedLate: side.extraPpUsedLate, extraPpActive: side.extraPpActive,
        leaderDamageShield: side.leaderDamageShield,
        comboCount: side.comboCount,
        hamuchanSummonedCount: side.hamuchanSummonedCount,
        leaderEffects: side.leaderEffects.map(id => ({ id, description: '' }))
    };
}

export function spectatorView(snapshot: SpectatorSnapshot): GameState {
    const winnerId = snapshot.winnerId;
    const p1 = viewPlayer('p1', snapshot.players.p1, snapshot.handsVisible);
    const p2 = viewPlayer('p2', snapshot.players.p2, snapshot.handsVisible);
    const p1Aliases = new Set(p1.board.filter((c): c is BoardCard => !!c).map(c => c.instanceId));
    const p2Aliases = new Set(p2.board.filter((c): c is BoardCard => !!c).map(c => c.instanceId));
    const setHpEvents = (snapshot.setHpEvents ?? []).filter(ev => p1Aliases.has(ev.target) || p2Aliases.has(ev.target));
    return {
        phase: winnerId ? 'GAME_OVER' : (snapshot.phase || 'INIT'),
        turnCount: snapshot.turnCount,
        activePlayerId: snapshot.activePlayerId ?? 'p1',
        firstPlayerId: snapshot.firstPlayerId ?? 'p1',
        winnerId,
        players: { p1, p2 },
        logs: [...snapshot.logs],
        rngSeed: 0,
        pendingEffects: [],
        ...(setHpEvents.length ? {
            statFxSeq: setHpEvents[setHpEvents.length - 1].seq,
            statFxEvents: setHpEvents.map(ev => ({
                seq: ev.seq,
                targetPid: p2Aliases.has(ev.target) ? 'p2' : 'p1',
                targetInstanceId: ev.target,
                atkDelta: 0,
                hpDelta: -1,
                reason: 'SET_HP' as const,
            })),
        } : {})
    };
}

// 写しのログは末尾 30 行だけ。観戦画面は新しい行を見て演出を出す（ネクロマンス・ダメージ無効の表示）ので、
// 前の写しのログに、重なりの後ろの新しい行だけを足していく。重なりが無い（30 行を超えて進んだ）時はそのまま足す。
// 300 行で古い方を捨てるので配列の長さは止まる。新しい行は長さでなく added（足した行の数）の通し番号で数える
export const MAX_SPECTATOR_VIEW_LOGS = 300;

export function appendSpectatorLogs(previous: readonly string[], latest: readonly string[]): { logs: string[]; added: number } {
    let overlap = Math.min(previous.length, latest.length);
    for (; overlap > 0; overlap--) {
        let same = true;
        for (let i = 0; i < overlap && same; i++) same = previous[previous.length - overlap + i] === latest[i];
        if (same) break;
    }
    const fresh = latest.slice(overlap);
    return { logs: [...previous, ...fresh].slice(-MAX_SPECTATOR_VIEW_LOGS), added: fresh.length };
}

export function mergeSpectatorLogs(previous: readonly string[], latest: readonly string[]): string[] {
    return appendSpectatorLogs(previous, latest).logs;
}

/**
 * 演出の出来事（SPECTATE_FX）の待ち行列。写しの反映（dispatch）は描画まで遅れるので、
 * 出来事はその前に届いた写し（after: 写しの通し番号）が描き終わるまで待たせ、届いた順に出す。
 */
export class SpectatorFxQueue<T> {
    private readonly waiting: { item: T; after: number }[] = [];

    /** 届いた時。drawn は描き終わった写しの番号。今すぐ出す物を返す */
    push(item: T, after: number, drawn: number): T[] {
        this.waiting.push({ item, after });
        return this.release(drawn);
    }

    /** 写しを描き終わった時。出せる物を先頭から順に返す（待っている物を追い越さない） */
    release(drawn: number): T[] {
        const ready: T[] = [];
        while (this.waiting.length && this.waiting[0].after <= drawn) ready.push(this.waiting.shift()!.item);
        return ready;
    }
}
