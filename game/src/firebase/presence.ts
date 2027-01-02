import { increment, onDisconnect, onValue, push, ref, remove, serverTimestamp, set } from 'firebase/database';
import { countWaiting, type WaitingCounts } from '../core/liveCounts';
import { onAuthStateChange } from './auth';
import { database } from './config';

// presence/<ブラウザの番号>/<接続の番号> … 開いている間だけある。名前やアカウントは書かない
// stats/visits … 開かれた回数の累計
// どちらも docs/firebase_rules.json の決まりが要る。まだ無い時は書けないだけで、遊ぶ事には影響しない

const BROWSER_KEY = 'tenfubu.browserId';
const VISITED_KEY = 'tenfubu.visited';

/** 同じブラウザで何枚も開いても 1 人と数えるための、でたらめな番号 */
function browserId(): string {
    const fresh = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), n => n.toString(16).padStart(2, '0')).join('');
    try {
        const saved = localStorage.getItem(BROWSER_KEY);
        if (saved && /^[0-9a-f]{24}$/.test(saved)) return saved;
        const made = fresh();
        localStorage.setItem(BROWSER_KEY, made);
        return made;
    } catch {
        return fresh();
    }
}

let counting = false;
/** 累計を 1 増やす。同じタブでの再読み込みは数えない */
async function countVisit(): Promise<void> {
    if (!import.meta.env.PROD || counting) return;
    try { if (sessionStorage.getItem(VISITED_KEY)) return; } catch { /* 覚えておけない端末では、開くたびに数える */ }
    counting = true;
    await set(ref(database, 'stats/visits'), increment(1));
    try { sessionStorage.setItem(VISITED_KEY, '1'); } catch { /* 同上 */ }
}

/** このページを開いている間、アクセス中の 1 人として載せる。切れたらサーバーが消し、つながり直したら載せ直す */
export function startPresence(): () => void {
    const mine = ref(database, `presence/${browserId()}`);
    let stopConnection: (() => void) | undefined;
    let entry: ReturnType<typeof push> | undefined;
    const stopAuth = onAuthStateChange(user => {
        if (!user || stopConnection) return;
        countVisit().catch(error => { counting = false; console.warn('[presence] 累計を数えられませんでした', error); });
        stopConnection = onValue(ref(database, '.info/connected'), snapshot => {
            if (!snapshot.val()) return;
            const here = entry = push(mine);
            // 消す予約が先。載せた直後に切れても残らない
            onDisconnect(here).remove()
                .then(() => entry === here ? set(here, serverTimestamp()) : undefined)
                .catch(error => console.warn('[presence] アクセス中の人数に載せられませんでした', error));
        });
    });
    return () => {
        stopAuth();
        stopConnection?.();
        const here = entry;
        entry = undefined;
        if (here) void remove(here).catch(() => { /* 切断の時にサーバーが消す */ });
    };
}

/** アクセス中の人数（読めない時は null） */
export const watchOnline = (show: (count: number | null) => void): (() => void) =>
    onValue(ref(database, 'presence'), snapshot => show(snapshot.size), () => show(null));

/** 累計のアクセス数（読めない時・まだ無い時は null） */
export const watchVisits = (show: (count: number | null) => void): (() => void) =>
    onValue(ref(database, 'stats/visits'), snapshot => show(snapshot.val()), () => show(null));

/** ランダムマッチで待っている人数（読めない時は null） */
export function watchWaiting(show: (counts: WaitingCounts | null) => void): () => void {
    let value: unknown;
    let ready = false;
    const update = () => { if (ready) show(countWaiting(value, Date.now())); };
    const stop = onValue(ref(database, 'matchmaking'), snapshot => { value = snapshot.val(); ready = true; update(); }, () => { ready = false; show(null); });
    // 時間が過ぎて古くなった登録を外す
    const timer = setInterval(update, 20_000);
    return () => { clearInterval(timer); stop(); };
}
