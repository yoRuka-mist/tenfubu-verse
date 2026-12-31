import type { ClassType } from './types';
import { getDefaultDeck, getDeckLimit, validateDeck, type DeckList } from './engine.ts';
import { isSleeveId } from './looks.ts';
import { DECK_SIZE, isCardAllowedInClass } from './cardPool.ts';

// ===== デッキの保存（Ver 2.0 デッキ構築・localStorage） =====
// クラスごとに名前付きのデッキを MAX_DECKS_PER_CLASS 個まで保存し、クラスごとに「使うデッキ」を 1 つ選べる。
// 読み込む時に毎回 validateDeck で確かめ、決まりを満たさないデッキは対戦に使わない（使うデッキなら既定に戻る）。
// 形が正しければ一覧（listAllDecks）には『要修正』として理由つきで出し、開いて直す・消すができる。形が壊れた物だけ出さない。
// 保存した中身は消さない（決まりが変わって違反になったデッキも、決まりが戻れば使える）。

export interface SavedDeck {
    id: string;
    name: string;
    cls: ClassType;
    cards: DeckList;
    updatedAt: number;
    /** スリーブ（looks.ts の SLEEVES）。標準なら書かない */
    sleeve?: string;
    /** 最後に変えた時刻（中身・名前・スリーブのどれでも）。別の端末の保存と合わせる時、新しい方を採る。無ければ updatedAt */
    rev?: number;
}

export const DECK_STORAGE_KEY = 'tenfubu.decks.v1';
export const MAX_DECKS_PER_CLASS = 10;
export const DECK_NAME_MAX = 20;
const DEFAULT_DECK_NAME = '新しいデッキ';

interface DeckStore {
    decks: SavedDeck[];
    active: Partial<Record<ClassType, string>>;
    /** 既定のデッキのスリーブ（保存したデッキは SavedDeck.sleeve） */
    sleeves?: Partial<Record<ClassType, string>>;
    /** active・sleeves を最後に変えた時刻 */
    metaAt?: number;
    /** 消したデッキの id と消した時刻（別の端末に残っている同じデッキが、合わせた時に戻ってこないように） */
    deleted?: Record<string, number>;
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
    try {
        return parseStore(storage()?.getItem(DECK_STORAGE_KEY)) ?? { decks: [], active: {} };
    } catch {
        return { decks: [], active: {} };
    }
}

/** 保存の文字列を読む。形が壊れていれば null */
function parseStore(raw: unknown): DeckStore | null {
    if (typeof raw !== 'string' || !raw) return null;
    try {
        const parsed = JSON.parse(raw) as Partial<DeckStore> | null;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
        const decks = Array.isArray(parsed.decks) ? parsed.decks.filter(isSavedDeck) : [];
        const active: DeckStore['active'] = {};
        if (parsed.active && typeof parsed.active === 'object') {
            for (const [cls, id] of Object.entries(parsed.active)) {
                if (typeof id === 'string') active[cls as ClassType] = id;
            }
        }
        const sleeves: NonNullable<DeckStore['sleeves']> = {};
        for (const [cls, id] of Object.entries(parsed.sleeves && typeof parsed.sleeves === 'object' ? parsed.sleeves : {})) {
            if (isSleeveId(id)) sleeves[cls as ClassType] = id;
        }
        const deleted: Record<string, number> = {};
        for (const [id, at] of Object.entries(parsed.deleted && typeof parsed.deleted === 'object' ? parsed.deleted : {})) {
            if (typeof at === 'number' && Number.isFinite(at)) deleted[id] = at;
        }
        return {
            decks, active,
            ...(Object.keys(sleeves).length > 0 ? { sleeves } : {}),
            ...(typeof parsed.metaAt === 'number' && Number.isFinite(parsed.metaAt) ? { metaAt: parsed.metaAt } : {}),
            ...(Object.keys(deleted).length > 0 ? { deleted } : {}),
        };
    } catch {
        return null;
    }
}

const localWriteListeners = new Set<() => void>();
/** この端末でデッキを変えた時（保存・削除・使うデッキ・スリーブ）に呼ばれる */
export function onDeckWrite(listener: () => void): () => void {
    localWriteListeners.add(listener);
    return () => { localWriteListeners.delete(listener); };
}

// 端末の時計が戻っていても、前の変更より必ず後になる時刻
const nextStamp = (previous = 0): number => Math.max(Date.now(), previous + 1);

function writeStore(store: DeckStore): boolean {
    try {
        const target = storage();
        if (!target) return false;
        target.setItem(DECK_STORAGE_KEY, JSON.stringify(store));
        localWriteListeners.forEach(listener => listener());
        return true;
    } catch {
        return false;
    }
}

/** 最後に変えた時刻 */
const revOf = (deck: SavedDeck): number => deck.rev ?? deck.updatedAt;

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
        rev: nextStamp(overwrite ? revOf(store.decks[index]) : 0),
        ...(overwrite && store.decks[index].sleeve ? { sleeve: store.decks[index].sleeve } : {}),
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
    store.deleted = { ...store.deleted, [id]: nextStamp(revOf(removed)) };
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
        store.metaAt = nextStamp(store.metaAt);
        return writeStore(store);
    }
    const deck = store.decks.find(d => d.id === id);
    if (!deck || deck.cls !== cls || !isUsable(deck)) return false;
    store.active[cls] = id;
    store.metaAt = nextStamp(store.metaAt);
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

// ===== スリーブ（デッキごと。id が null なら、そのクラスの既定のデッキ） =====
export function getDeckSleeve(cls: ClassType, id: string | null): string {
    const store = readStore();
    const sleeve = id === null ? store.sleeves?.[cls] : store.decks.find(deck => deck.id === id && deck.cls === cls)?.sleeve;
    return isSleeveId(sleeve) ? sleeve : 'auto';
}

export function setDeckSleeve(cls: ClassType, id: string | null, sleeve: string): boolean {
    if (!isSleeveId(sleeve)) return false;
    const store = readStore();
    const value = sleeve === 'auto' ? undefined : sleeve;
    if (id === null) {
        store.sleeves = { ...store.sleeves, [cls]: value };
        store.metaAt = nextStamp(store.metaAt);
    } else {
        const deck = store.decks.find(d => d.id === id && d.cls === cls);
        if (!deck) return false;
        deck.sleeve = value; // undefined は JSON に書かれない
        deck.rev = nextStamp(revOf(deck));
    }
    return writeStore(store);
}

/** 対戦で使うデッキのスリーブ */
export const getActiveSleeve = (cls: ClassType): string => getDeckSleeve(cls, getActiveDeckId(cls));

// ===== 作りかけのデッキ（デッキ構築の画面用） =====
// 40 枚に足りないデッキも保存できる。入れられないカード・枚数の上限は完成したデッキと同じに確かめる。
// 作りかけは listDecks・getActiveDeck・setActiveDeck からは見えない（対戦では使えない）。

export interface DeckEntry extends SavedDeck {
    /** 入っている枚数 */
    count: number;
    /** 決まりを全部満たしていて対戦に使える */
    complete: boolean;
    /** 要修正の理由（入れられないカード・枚数の上限こえ・41 枚以上）。作りかけ（40 枚に足りないだけ）は空 */
    problems: string[];
}

/** 形だけの確かめ（カードの ID は文字列・枚数は 1 以上の整数）。決まりは見ない */
const isDeckShape = (list: unknown): list is DeckList => Array.isArray(list) && list.length <= 200 && list.every(entry => {
    const { cardId, count } = (entry ?? {}) as { cardId?: unknown; count?: unknown };
    return typeof cardId === 'string' && typeof count === 'number' && Number.isInteger(count) && count >= 1;
});

const countCards = (cards: DeckList): number => cards.reduce((sum, entry) => sum + entry.count, 0);

/** 作りかけとして正しいか（枚数は DECK_SIZE 以下でよい。ほかの決まりは validateDeck と同じ） */
export function validateDraft(cls: ClassType, list: unknown): { ok: boolean; errors: string[] } {
    if (!Array.isArray(list) || list.length > 200) return { ok: false, errors: ['デッキの形が正しくありません。'] };
    const counts = new Map<string, number>();
    for (const entry of list) {
        const cardId = (entry as { cardId?: unknown } | null)?.cardId;
        const count = (entry as { count?: unknown } | null)?.count;
        if (typeof cardId !== 'string' || typeof count !== 'number' || !Number.isInteger(count) || count < 1) {
            return { ok: false, errors: ['デッキの形が正しくありません。'] };
        }
        counts.set(cardId, (counts.get(cardId) ?? 0) + count);
    }
    const errors: string[] = [];
    let total = 0;
    for (const [cardId, count] of counts) {
        total += count;
        if (!isCardAllowedInClass(cardId, cls)) errors.push(`${cardId} はこのデッキに入れられません。`);
        else if (count > getDeckLimit(cardId, cls)) errors.push(`${cardId} は${getDeckLimit(cardId, cls)}枚までです。`);
    }
    if (total > DECK_SIZE) errors.push(`デッキは${DECK_SIZE}枚までです（今は${total}枚）。`);
    return { ok: errors.length === 0, errors };
}

/** クラスの保存済みデッキ全部（作りかけ・要修正も含む。新しく直した順）。形が壊れている物だけ出さない */
export function listAllDecks(cls: ClassType): DeckEntry[] {
    return readStore().decks
        .filter(deck => deck.cls === cls && isDeckShape(deck.cards))
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .map(deck => {
            const count = countCards(deck.cards);
            const check = validateDeck(cls, deck.cards);
            // 40 枚に足りないだけなら作りかけ（要修正ではない）
            const problems = check.errors.filter(error => !(count < DECK_SIZE && error.startsWith(`デッキは${DECK_SIZE}枚ちょうど`)));
            return {
                ...deck,
                cards: deck.cards.map(e => ({ cardId: e.cardId, count: e.count })),
                count,
                complete: check.ok,
                problems,
            };
        });
}

/**
 * 使うデッキが対戦に使えなくなっていた（決まりの変更・作りかけに戻した）クラスを返し、そのクラスを既定のデッキに戻す。
 * 戻した事を画面で 1 回だけ知らせるため、返すのは 1 回だけ（デッキ自体は消さない。一覧に要修正で残る）
 */
export function takeInvalidActiveDecks(): { cls: ClassType; name: string }[] {
    const store = readStore();
    const taken: { cls: ClassType; name: string }[] = [];
    for (const [cls, id] of Object.entries(store.active) as [ClassType, string][]) {
        const deck = store.decks.find(d => d.id === id && d.cls === cls);
        if (deck && isUsable(deck)) continue;
        delete store.active[cls];
        if (deck) taken.push({ cls, name: deck.name });
    }
    if (Object.keys(store.active).length !== Object.keys(readStore().active).length) {
        store.metaAt = nextStamp(store.metaAt);
        writeStore(store);
    }
    return taken;
}

/** 作りかけでも保存する（40 枚そろっていれば saveDeck と同じ結果）。入れられないカード・上限こえは保存しない */
export function saveDeckDraft(input: { id?: string; name: string; cls: ClassType; cards: DeckList }): SaveResult {
    const check = validateDraft(input.cls, input.cards);
    if (!check.ok) return { ok: false, errors: check.errors };
    const store = readStore();
    const index = input.id ? store.decks.findIndex(deck => deck.id === input.id) : -1;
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
        rev: nextStamp(overwrite ? revOf(store.decks[index]) : 0),
        ...(overwrite && store.decks[index].sleeve ? { sleeve: store.decks[index].sleeve } : {}),
    };
    if (overwrite) store.decks[index] = deck;
    else store.decks.push(deck);
    if (!writeStore(store)) return { ok: false, errors: ['デッキを保存できませんでした。'] };
    return { ok: true, deck, errors: [] };
}

// ===== 使うクラス（ホームの「使うデッキ」がどのクラスの物か） =====
export const ACTIVE_CLASS_KEY = 'tenfubu.activeClass.v1';
const DECK_CLASSES: readonly ClassType[] = ['SENKA', 'AJA', 'YORUKA', 'TSUBUMARU', 'GENEI'];

/** 最後に選んだクラス（未設定・壊れていれば SENKA） */
export function getActiveClass(): ClassType {
    try {
        const value = storage()?.getItem(ACTIVE_CLASS_KEY);
        return DECK_CLASSES.includes(value as ClassType) ? value as ClassType : 'SENKA';
    } catch {
        return 'SENKA';
    }
}

export function setActiveClass(cls: ClassType): boolean {
    if (!DECK_CLASSES.includes(cls)) return false;
    try {
        const target = storage();
        if (!target) return false;
        target.setItem(ACTIVE_CLASS_KEY, cls);
        return true;
    } catch {
        return false;
    }
}

// ===== アカウントとの合わせ（deckCloud.ts から使う） =====
// 端末の保存は今までどおり正本の 1 つで、アカウントの保存と「足し合わせる」。どちらかで丸ごと上書きはしない。
// ・同じデッキは、後から変えた方を採る。消したデッキは、消した後に変えられていなければ消えたまま
// ・DECK_OWNER_KEY: 端末の保存がどのアカウントの物か（無ければゲストの物で、ログインした時にそのアカウントへ足す）
// ・別のアカウントに替わる時は、前の人の分を DECK_STASH_PREFIX に取っておき、混ざらないようにする
export const DECK_OWNER_KEY = 'tenfubu.decks.owner.v1';
export const DECK_GUEST_SINCE_KEY = 'tenfubu.decks.guestSince.v1';
export const DECK_STASH_PREFIX = 'tenfubu.decks.stash.v1.';
const MAX_TOMBSTONES = 200;

const byKey = ([a]: [string, unknown], [b]: [string, unknown]): number => a < b ? -1 : a > b ? 1 : 0;
const sortedObject = <T>(value: Record<string, T | undefined> | undefined): Record<string, T> =>
    Object.fromEntries(Object.entries(value ?? {}).filter((entry): entry is [string, T] => entry[1] !== undefined).sort(byKey));

/** 中身が同じなら必ず同じ文字列になる書き出し（変わったかどうかの見分けにも使う） */
function serializeStore(store: DeckStore): string {
    return JSON.stringify({
        decks: [...store.decks].sort((a, b) => byKey([a.id, 0], [b.id, 0])).map(deck => ({
            id: deck.id, name: deck.name, cls: deck.cls, cards: deck.cards.map(e => ({ cardId: e.cardId, count: e.count })),
            updatedAt: deck.updatedAt, rev: revOf(deck), sleeve: deck.sleeve,
        })),
        active: sortedObject(store.active as Record<string, string>),
        sleeves: sortedObject(store.sleeves as Record<string, string>),
        metaAt: store.metaAt ?? 0,
        deleted: sortedObject(store.deleted),
    });
}

// どちらの端末で合わせても同じ結果になるように、引き分けは中身の文字列で決める
function pickMap(a: Record<string, string | undefined> = {}, b: Record<string, string | undefined> = {}): Record<string, string> {
    const out: Record<string, string> = {};
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
        const values = [a[key], b[key]].filter((v): v is string => typeof v === 'string').sort();
        if (values.length > 0) out[key] = values[0];
    }
    return out;
}

function mergeStores(a: DeckStore, b: DeckStore): DeckStore {
    const deleted: Record<string, number> = { ...a.deleted };
    for (const [id, at] of Object.entries(b.deleted ?? {})) deleted[id] = Math.max(deleted[id] ?? 0, at);
    const decks = new Map<string, SavedDeck>();
    for (const deck of [...a.decks, ...b.decks]) {
        const other = decks.get(deck.id);
        if (!other || revOf(deck) > revOf(other) || (revOf(deck) === revOf(other) && JSON.stringify(deck) < JSON.stringify(other))) decks.set(deck.id, deck);
    }
    for (const [id, deck] of decks) if ((deleted[id] ?? 0) >= revOf(deck)) decks.delete(id);
    const [am, bm] = [a.metaAt ?? 0, b.metaAt ?? 0];
    const active = am === bm ? pickMap(a.active, b.active) : { ...(am > bm ? a : b).active } as Record<string, string>;
    const sleeves = am === bm ? pickMap(a.sleeves, b.sleeves) : { ...(am > bm ? a : b).sleeves } as Record<string, string>;
    for (const [cls, id] of Object.entries(active)) if (decks.get(id)?.cls !== cls) delete active[cls];
    return {
        decks: [...decks.values()], active, sleeves, metaAt: Math.max(am, bm),
        deleted: Object.fromEntries(Object.entries(deleted).sort((x, y) => y[1] - x[1]).slice(0, MAX_TOMBSTONES)),
    };
}

/** 端末の保存とアカウントの保存（文字列。無ければ null）を合わせた文字列。アカウントの保存が読めない形なら null（上書きしない） */
export function mergeWithCloud(cloud: string | null): string | null {
    const local = readStore();
    if (cloud === null) return serializeStore(local);
    const parsed = parseStore(cloud);
    return parsed && serializeStore(mergeStores(local, parsed));
}

/** 端末の保存がこのアカウントの物か */
export const decksBelongTo = (uid: string): boolean => {
    try { return storage()?.getItem(DECK_OWNER_KEY) === uid; } catch { return false; }
};

/** アカウントの保存を端末に取り込む。端末の中身が変わったら true（この書き込みは onDeckWrite を呼ばない） */
export function applyCloudDecks(uid: string, cloud: string): boolean {
    const parsed = parseStore(cloud);
    if (!parsed || !decksBelongTo(uid)) return false;
    const local = readStore();
    const next = serializeStore(mergeStores(local, parsed));
    if (next === serializeStore(local)) return false;
    try {
        storage()!.setItem(DECK_STORAGE_KEY, next);
        return true;
    } catch {
        return false;
    }
}

/** ログアウトした（ゲストで遊び始めた）時刻を覚える。端末のデッキはそのまま使える */
export function markDecksGuest(): void {
    try {
        const target = storage();
        if (target?.getItem(DECK_OWNER_KEY) && !target.getItem(DECK_GUEST_SINCE_KEY)) target.setItem(DECK_GUEST_SINCE_KEY, String(Date.now()));
    } catch { /* 覚えられなくても遊べる */ }
}

/** 端末の保存をこのアカウントの物にする。取っておけなかった時は何も変えずに false */
export function claimDecksFor(uid: string): boolean {
    try {
        const target = storage();
        if (!target) return false;
        const owner = target.getItem(DECK_OWNER_KEY);
        if (owner && owner !== uid) {
            const local = readStore();
            const stash = parseStore(target.getItem(DECK_STASH_PREFIX + owner));
            target.setItem(DECK_STASH_PREFIX + owner, serializeStore(stash ? mergeStores(local, stash) : local));
            // 前の人がログアウトした後にゲストで作ったデッキは、これからログインする人の物でもある
            const since = Number(target.getItem(DECK_GUEST_SINCE_KEY)) || Infinity;
            const guest: DeckStore = { decks: local.decks.filter(deck => revOf(deck) > since), active: {} };
            const own = parseStore(target.getItem(DECK_STASH_PREFIX + uid));
            target.setItem(DECK_STORAGE_KEY, serializeStore(own ? mergeStores(guest, own) : guest));
        }
        target.setItem(DECK_OWNER_KEY, uid);
        target.removeItem(DECK_GUEST_SINCE_KEY);
        return true;
    } catch {
        return false;
    }
}
