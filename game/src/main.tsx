import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { installCardArtFallback } from './core/cardArt';

// 拡張カードの絵がまだ無い間は元のカードの絵を出す
installCardArtFallback(import.meta.env.BASE_URL || '/');

ReactDOM.createRoot(document.getElementById('root')!).render(
    // <React.StrictMode>
    <App />
    // </React.StrictMode>,
)

// 白い起動画面（天下布舞の家紋と注意書き）を、和風フォントとタイトル背景の読み込みが済み、注意書きを読める時間が経つまで出す。
// 読み終えた人は、押せば待たずに進める（受け付けは index.html）
const NOTICE_MS = 3500;
const splash = document.getElementById('boot-splash');
if (splash) {
    const base = import.meta.env.BASE_URL || '/';
    const fontTask = document.fonts
        ? Promise.allSettled([
            document.fonts.load("400 1em 'Tamanegi'", 'てんふぶバース'),
            document.fonts.ready,
        ])
        : Promise.resolve();
    const bgTask = new Promise<void>(resolve => {
        const img = new Image();
        img.onload = () => resolve();
        img.onerror = () => resolve();
        img.src = `${base}title/background.png`;
        if (img.complete) resolve();
    });
    const noticeTask = new Promise<void>(resolve => {
        const shownFor = performance.now() - ((window as any).__bootSplashAt ?? 0);
        setTimeout(resolve, Math.max(0, NOTICE_MS - shownFor));
        void (window as any).__bootSplashSkip?.then(() => resolve());
    });
    const timeoutTask = new Promise<void>(resolve => setTimeout(resolve, 4500));
    let closed = false;
    const hideSplash = () => {
        if (closed || (window as any).__bootSplashClosed) return;
        closed = true;
        (window as any).__bootSplashClosed = true;
        requestAnimationFrame(() => requestAnimationFrame(() => {
            splash.classList.add('is-done');
            setTimeout(() => splash.remove(), 420);
        }));
    };
    Promise.race([Promise.all([fontTask, bgTask, noticeTask]), timeoutTask]).then(hideSplash);
}
