import type { ClassType } from './types';
import { getDefaultDeck, validateDeck, type DeckList } from './engine.ts';

// ===== デッキの保存（Ver 2.0 デッキ構築・localStorage） =====
// クラスごとに名前付きのデッキを MAX_DECKS_PER_CLASS 個まで保存し、クラスごとに「使うデッキ」を 1 つ選べる。
// 読み込む時に毎回 validateDeck で確かめ、壊れている・決まりを満たさないデッキは無い物として扱う（使うデッキなら既定に戻る）。
// 保存した中身は消さない（決まりが変わって違反になったデッキも、決まりが戻れば使える）。

export interface SavedDeck {
    id: string;
    name: string;
    cls: ClassType;
    cards: DeckList;
    updatedAt: number;
}

export const DECK_STORAGE_KEY = 'tenfubu.decks.v1';
export const MAX_DECKS_PER_CLASS = 10;
export const DECK_NAME_MAX = 20;
const DEFAULT_DECK_NAME = '新しいデッキ';

interface DeckStore {
    decks: SavedDeck[];
    active: Partial<Record<ClassType, string>>;
}

type SaveResult = { ok: true; deck: SavedDeck; errors: [] } | { ok: false; errors: string[] };

const storage = (): Storage | undefined => {
    try {
        return globalThis.localStorage ?? undefined;
    } catch {
        return undefined;
    }
};

// 形の確かめ（中身の決まりは validateDeck で別に見る）
const isSavedDeck = (value: unknown): value is SavedDeck => {
    const deck = value as SavedDeck | null;
    return !!deck && typeof deck === 'object'
        && typeof deck.id === 'string' && typeof deck.name === 'string'
        && typeof deck.cls === 'string' && Array.isArray(deck.cards)
        && typeof deck.updatedAt === 'number';
};

function readStore(): DeckStore {
    const empty: DeckStore = { decks: [], active: {} };
    try {
        const raw = storage()?.getItem(DECK_STORAGE_KEY);
        if (!raw) return empty;
        const parsed = JSON.parse(raw) as Partial<DeckStore> | null;
        if (!parsed || typeof parsed !== 'object') return empty;
        const decks = Array.isArray(parsed.decks) ? parsed.decks.filter(isSavedDeck) : [];
        const active: DeckStore['active'] = {};
        if (parsed.active && typeof parsed.active === 'object') {
            for (const [cls, id] of Object.entries(parsed.active)) {
                if (typeof id === 'string') active[cls as ClassType] = id;
            }
        }
        return { decks, active };
    } catch {
        return empty;
    }
}

function writeStore(store: DeckStore): boolean {
    try {
        const target = storage();
        if (!target) return false;
        target.setItem(DECK_STORAGE_KEY, JSON.stringify(store));
        return true;
    } catch {
        return false;
    }
}

const isUsable = (deck: SavedDeck): boolean => validateDeck(deck.cls, deck.cards).ok;

const newDeckId = (): string =>
    `d${Date.now().toString(36)}${Math.floor(Math.random() * 0x100000000).toString(36)}`;

/** クラスの保存済みデッキ（決まりを満たす物だけ。新しく直した順） */
export function listDecks(cls: ClassType): SavedDeck[] {
    return readStore().decks
        .filter(deck => deck.cls === cls && isUsable(deck))
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .map(deck => ({ ...deck, cards: deck.cards.map(e => ({ cardId: e.cardId, count: e.count })) }));
}

/** 保存する。id が無い・知らない id なら新しく作る。決まりを満たさないデッキは保存しない */
export function saveDeck(input: { id?: string; name: string; cls: ClassType; cards: DeckList }): SaveResult {
    const check = validateDeck(input.cls, input.cards);
    if (!check.ok) return { ok: false, errors: check.errors };
    const store = readStore();
    const index = input.id ? store.decks.findIndex(deck => deck.id === input.id) : -1;
    // 上書きはクラスが同じ時だけ（違えば別のデッキとして作る）
    const overwrite = index >= 0 && store.decks[index].cls === input.cls;
    if (!overwrite && store.decks.filter(deck => deck.cls === input.cls).length >= MAX_DECKS_PER_CLASS) {
        return { ok: false, errors: [`デッキは1クラス${MAX_DECKS_PER_CLASS}個まで保存できます。`] };
    }
    const name = (typeof input.name === 'string' ? input.name.trim() : '').slice(0, DECK_NAME_MAX) || DEFAULT_DECK_NAME;
    const deck: SavedDeck = {
        id: overwrite ? store.decks[index].id : newDeckId(),
        name,
        cls: input.cls,
        cards: input.cards.map(({ cardId, count }) => ({ cardId, count })),
        updatedAt: Date.now(),
    };
    if (overwrite) store.decks[index] = deck;
    else store.decks.push(deck);
    if (!writeStore(store)) return { ok: false, errors: ['デッキを保存できませんでした。'] };
    return { ok: true, deck, errors: [] };
}

/** 消す。使うデッキだったら、そのクラスは既定のデッキに戻る */
export function deleteDeck(id: string): boolean {
    const store = readStore();
    const index = store.decks.findIndex(deck => deck.id === id);
    if (index < 0) return false;
    const [removed] = store.decks.splice(index, 1);
    if (store.active[removed.cls] === id) delete store.active[removed.cls];
    return writeStore(store);
}

/** クラスの使うデッキの id（既定のデッキを使う時は null） */
export function getActiveDeckId(cls: ClassType): string | null {
    const store = readStore();
    const id = store.active[cls];
    const deck = id ? store.decks.find(d => d.id === id && d.cls === cls) : undefined;
    return deck && isUsable(deck) ? deck.id : null;
}

/** 使うデッキを選ぶ。null なら既定のデッキに戻す */
export function setActiveDeck(cls: ClassType, id: string | null): boolean {
    const store = readStore();
    if (id === null) {
        delete store.active[cls];
        return writeStore(store);
    }
    const deck = store.decks.find(d => d.id === id);
    if (!deck || deck.cls !== cls || !isUsable(deck)) return false;
    store.active[cls] = id;
    return writeStore(store);
}

/** 対戦で使うデッキリスト。選んでいない・壊れている・決まり違反なら既定のデッキ */
export function getActiveDeck(cls: ClassType): DeckList {
    const store = readStore();
    const id = store.active[cls];
    const deck = id ? store.decks.find(d => d.id === id && d.cls === cls) : undefined;
    if (!deck || !isUsable(deck)) return getDefaultDeck(cls);
    return deck.cards.map(({ cardId, count }) => ({ cardId, count }));
}
