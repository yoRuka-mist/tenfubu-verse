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

// 和風フォントとタイトル背景の読み込み完了まで白い起動画面（天下布舞の家紋）を出す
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
    Promise.race([Promise.all([fontTask, bgTask]), timeoutTask]).then(hideSplash);
}
