import type { Card, ClassType } from '../core/types';
import { MOCK_CARDS, getDeckLimit, getDefaultDeck, type DeckList } from '../core/engine';
import { CARD_POOL, DECK_SIZE } from '../core/cardPool';
import { getActiveDeck, getActiveDeckId, listAllDecks } from '../core/deckStorage';
import { resolveCardArt } from '../core/cardArt';

// デッキの画面（選択・構築・ホームの板）で使う、絵に依らない計算

export const DEFAULT_DECK_NAME = 'はじめてのデッキ';

const CARD_BY_ID = new Map<string, Card>(MOCK_CARDS.map(card => [card.id, card]));
export const cardById = (id: string): Card | undefined => CARD_BY_ID.get(id);

// 拡張の絵が読めない時は元のカードの絵（描く部品は useCardArtVersion() で描き直しを購読する）
export const cardImage = (card: Card): string => resolveCardArt(card.imageUrl || `/cards/${card.id}.png`);

const byCostThenName = (a: Card, b: Card) => a.cost - b.cost || a.name.localeCompare(b.name, 'ja');

/** そのクラスのデッキに入れられるカード（専用＋共通）。所属表にカードが増えれば自動で増える */
export function poolFor(cls: ClassType): Card[] {
    return MOCK_CARDS
        .filter(card => Object.prototype.hasOwnProperty.call(CARD_POOL, card.id) && (CARD_POOL[card.id] === cls || CARD_POOL[card.id] === 'NEUTRAL'))
        .sort(byCostThenName);
}

export const isClassCard = (cardId: string): boolean => CARD_POOL[cardId] !== undefined && CARD_POOL[cardId] !== 'NEUTRAL';
// 3 枚より少ない上限のカード（1 枚まで・2 枚まで）
export const isRestricted = (cardId: string, cls?: ClassType): boolean => { const n = getDeckLimit(cardId, cls); return n > 0 && n < 3; };

export interface DeckSummary {
    count: number;
    /** コスト 0〜10+ の 11 本 */
    curve: number[];
    followers: number;
    spells: number;
    kinds: number;
    /** デッキの顔: いちばんコストの高い専用カード（無ければいちばん高いカード） */
    face?: Card;
}

export function summarize(cards: DeckList): DeckSummary {
    const curve = Array<number>(11).fill(0);
    let count = 0, followers = 0, spells = 0, kinds = 0;
    let face: Card | undefined;
    let faceOwn = false;
    for (const { cardId, count: n } of cards) {
        const card = cardById(cardId);
        if (!card || n <= 0) continue;
        kinds += 1;
        count += n;
        curve[Math.min(10, Math.max(0, card.cost))] += n;
        if (card.type === 'FOLLOWER') followers += n; else spells += n;
        const own = isClassCard(cardId);
        if (!face || (own && !faceOwn) || (own === faceOwn && card.cost > face.cost)) {
            face = card;
            faceOwn = own;
        }
    }
    return { count, curve, followers, spells, kinds, face };
}

/** デッキの行を コスト→名前 の順に */
export function sortedEntries(cards: DeckList): { card: Card; count: number }[] {
    return cards
        .map(entry => ({ card: cardById(entry.cardId), count: entry.count }))
        .filter((entry): entry is { card: Card; count: number } => !!entry.card && entry.count > 0)
        .sort((a, b) => byCostThenName(a.card, b.card));
}

/** あと 1 枚入れられるか */
export function canAdd(counts: ReadonlyMap<string, number>, cardId: string, total: number, cls?: ClassType): boolean {
    return total < DECK_SIZE && (counts.get(cardId) ?? 0) < getDeckLimit(cardId, cls);
}

/** 対戦で使われるデッキ（そのクラスの「使うデッキ」。選んでいなければ既定） */
export function activeDeckInfo(cls: ClassType): { id: string | null; name: string; cards: DeckList } {
    const id = getActiveDeckId(cls);
    if (!id) return { id: null, name: DEFAULT_DECK_NAME, cards: getDefaultDeck(cls) };
    const saved = listAllDecks(cls).find(deck => deck.id === id);
    return { id, name: saved?.name ?? DEFAULT_DECK_NAME, cards: getActiveDeck(cls) };
}

/** カードの所属パック。カード定義に pack 欄が無い間は BASE（基本）扱い。BASE 以外は拡張パック */
export const cardPack = (card: Card): string => (card as Card & { pack?: string }).pack ?? 'BASE';
export const isExpansion = (card: Card): boolean => cardPack(card) !== 'BASE';

/** デッキリストをカードごとの枚数にまとめる（同じカードが 2 行に分かれた保存も足し合わせる）。allowed があれば、その中のカードだけ */
export function countsFromList(cards: DeckList, allowed?: ReadonlySet<string>): Map<string, number> {
    const counts = new Map<string, number>();
    for (const { cardId, count } of cards) {
        if (count > 0 && (!allowed || allowed.has(cardId))) counts.set(cardId, (counts.get(cardId) ?? 0) + count);
    }
    return counts;
}

/**
 * 決まりに合わせて直したデッキ（要修正のデッキを開いた時）。そのクラスに入れられないカードを外し、上限を超えた枚数を減らし、
 * 40 枚を超えた分を後ろから外す。removed は外した枚数
 */
export function fitDeckToRules(cls: ClassType, cards: DeckList): { cards: DeckList; removed: number } {
    let removed = 0;
    let total = 0;
    const fitted: DeckList = [];
    for (const [cardId, count] of countsFromList(cards)) {
        const affiliation = Object.prototype.hasOwnProperty.call(CARD_POOL, cardId) ? CARD_POOL[cardId] : undefined;
        const allowed = affiliation === cls || affiliation === 'NEUTRAL' ? Math.min(count, getDeckLimit(cardId, cls), DECK_SIZE - total) : 0;
        removed += count - allowed;
        total += allowed;
        if (allowed > 0) fitted.push({ cardId, count: allowed });
    }
    return { cards: fitted, removed };
}

/** デッキの中身の署名（行の順番・行の分け方が違っても、中身が同じなら同じ）。中身が変わった事を見分けるのに使う */
export function deckSignature(cards: DeckList): string {
    return [...countsFromList(cards)].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([cardId, count]) => `${cardId}*${count}`).join(',');
}
