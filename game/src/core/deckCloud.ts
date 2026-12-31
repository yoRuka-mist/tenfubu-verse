import { applyCloudDecks, claimDecksFor, decksBelongTo, markDecksGuest, mergeWithCloud, onDeckWrite } from './deckStorage.ts';

// ===== デッキをアカウントにも保存する =====
// 登録したアカウントでログインしている間だけ動く（ゲストは、ブラウザのデータが消えると本人と分からず取り出せないので送らない）。
// 開いた時・デッキを変えた少し後・画面に戻った時に、アカウントの保存を読んで端末と足し合わせ、違いがあれば書く。
// 失敗しても端末の保存はそのまま残り、次の機会にまた送る。

export type DeckCloudStatus = 'off' | 'syncing' | 'saved' | 'error';

export interface DeckCloudRemote {
    /** 保存の文字列。まだ無ければ null。読めなければ例外 */
    fetch(uid: string): Promise<string | null>;
    /** 今の保存を受け取って次の保存を返す関数で書き換える（null を返したら書かない）。書いた後の保存を返す */
    commit(uid: string, update: (current: string | null) => string | null): Promise<string | null>;
}

const isDenied = (error: unknown): boolean => /permission[_ -]?denied/i.test(`${(error as { code?: unknown })?.code ?? ''} ${(error as Error)?.message ?? ''}`);

export function createDeckCloud(remote: DeckCloudRemote, { saveDelayMs = 1200, retryMs = 60000 } = {}) {
    let uid: string | null = null;
    let status: DeckCloudStatus = 'off';
    let timer: ReturnType<typeof setTimeout> | undefined;
    let running: Promise<void> | null = null;
    let again = false;
    const statusListeners = new Set<() => void>();
    const deckListeners = new Set<() => void>();

    const setStatus = (next: DeckCloudStatus) => {
        if (status === next) return;
        status = next;
        statusListeners.forEach(listener => listener());
    };
    const take = (user: string, cloud: string | null) => {
        if (cloud !== null && applyCloudDecks(user, cloud)) deckListeners.forEach(listener => listener());
    };

    const syncOnce = async (user: string): Promise<void> => {
        const current = () => uid === user && decksBelongTo(user);
        const cloud = await remote.fetch(user);
        if (!current()) return;
        if (mergeWithCloud(cloud) === null) throw new Error('deck data in the account is unreadable');
        take(user, cloud);
        if (mergeWithCloud(cloud) === cloud) return;
        const saved = await remote.commit(user, latest => current() ? mergeWithCloud(latest) : null);
        if (current()) take(user, saved);
    };

    const sync = (): Promise<void> => {
        clearTimeout(timer);
        if (running) { again = true; return running; }
        const user = uid;
        if (!user) return Promise.resolve();
        setStatus('syncing');
        running = syncOnce(user).then(() => {
            if (uid === user) setStatus('saved');
        }, error => {
            if (uid !== user) return;
            console.warn('[Decks] アカウントに保存できませんでした:', error);
            setStatus('error');
            if (!isDenied(error)) schedule(retryMs);
        }).finally(() => {
            running = null;
            if (again) { again = false; void sync(); }
        });
        return running;
    };
    const schedule = (delay = saveDelayMs) => {
        clearTimeout(timer);
        if (uid) timer = setTimeout(() => void sync(), delay);
    };

    onDeckWrite(() => schedule());

    return {
        /** ログイン中のアカウント（ゲスト・未ログインは null） */
        setUser(next: string | null): Promise<void> {
            if (next === uid) return next ? sync() : (markDecksGuest(), Promise.resolve());
            clearTimeout(timer);
            uid = null;
            if (next === null) { markDecksGuest(); setStatus('off'); return Promise.resolve(); }
            if (!claimDecksFor(next)) { setStatus('error'); return Promise.resolve(); }
            uid = next;
            deckListeners.forEach(listener => listener()); // 前のアカウントのデッキと入れ替わったかもしれない
            return sync();
        },
        /** 画面に戻った・通信が戻った時など */
        refresh: (): Promise<void> => uid ? sync() : Promise.resolve(),
        getStatus: (): DeckCloudStatus => status,
        subscribeStatus(listener: () => void): () => void {
            statusListeners.add(listener);
            return () => { statusListeners.delete(listener); };
        },
        /** アカウントから取り込んで、端末のデッキが変わった時 */
        subscribeDecks(listener: () => void): () => void {
            deckListeners.add(listener);
            return () => { deckListeners.delete(listener); };
        },
        notifyDecks: () => deckListeners.forEach(listener => listener()),
    };
}
