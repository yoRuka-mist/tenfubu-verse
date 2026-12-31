import { get, ref, runTransaction } from 'firebase/database';
import { database } from './config';
import { createDeckCloud, type DeckCloudRemote } from '../core/deckCloud';
import { DECK_STORAGE_KEY } from '../core/deckStorage';

// userDecks/{uid} = { v: 1, json: デッキの保存（deckStorage.ts の文字列）, at: 書いた時刻 }。本人だけが読み書きできる
const TIMEOUT_MS = 12000;
const deckRef = (uid: string) => ref(database, `userDecks/${uid}`);

const withTimeout = <T>(promise: Promise<T>): Promise<T> => new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timed out')), TIMEOUT_MS);
    promise.then(value => { clearTimeout(timer); resolve(value); }, error => { clearTimeout(timer); reject(error); });
});

const jsonOf = (value: unknown): string | null => {
    if (value === null || value === undefined) return null;
    const { v, json } = value as { v?: unknown; json?: unknown };
    if (v !== 1 || typeof json !== 'string') throw new Error('unknown deck data version'); // 新しい版の保存を古い画面で上書きしない
    return json;
};

const remote: DeckCloudRemote = {
    fetch: async uid => jsonOf((await withTimeout(get(deckRef(uid)))).val()),
    commit: async (uid, update) => {
        const result = await withTimeout(runTransaction(deckRef(uid), current => {
            const json = update(jsonOf(current));
            return json === null ? undefined : { v: 1, json, at: Date.now() };
        }, { applyLocally: false }));
        return jsonOf(result.snapshot.val());
    },
};

export const deckCloud = createDeckCloud(remote);

if (typeof window !== 'undefined') {
    window.addEventListener('online', () => void deckCloud.refresh());
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void deckCloud.refresh(); });
    window.addEventListener('storage', event => { if (event.key === DECK_STORAGE_KEY) deckCloud.notifyDecks(); }); // 別のタブで変えた
}
