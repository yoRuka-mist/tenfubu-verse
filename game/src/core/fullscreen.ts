// 全画面。Android・PC・iPad は全画面の命令（Fullscreen API）、iPhone はどのブラウザでも命令が使えないので
// 「ホーム画面に追加」（public/manifest.webmanifest の印で、アドレスバー無しで開く）の案内を出す
import { appShell } from './appShell';

export type FullscreenMode = 'api' | 'guide' | 'none';

type FsDocument = Document & { webkitFullscreenElement?: Element | null; webkitFullscreenEnabled?: boolean; webkitExitFullscreen?: () => void };
type FsElement = HTMLElement & { webkitRequestFullscreen?: () => void };

const KEY = 'tenfubu.fullscreen.v1';
/** 前に全画面を選んだか（次に開いた時、GAME START で全画面に戻す） */
export const readFullscreenPref = (): boolean => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
const writeFullscreenPref = (on: boolean): void => { try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* 覚えられなくても使える */ } };

export const isFullscreen = (): boolean => {
    const doc = document as FsDocument;
    return !!(doc.fullscreenElement ?? doc.webkitFullscreenElement);
};

// ホーム画面のアイコンから開いた時は、もうバーが無いので何も出さない
const openedAsApp = (): boolean =>
    !!appShell() || (navigator as Navigator & { standalone?: boolean }).standalone === true
    || (!isFullscreen() && ['standalone', 'fullscreen'].some(mode => window.matchMedia(`(display-mode: ${mode})`).matches));

const detect = (): FullscreenMode => {
    if (typeof window === 'undefined' || openedAsApp()) return 'none';
    const doc = document as FsDocument, root = document.documentElement as FsElement;
    if (/iPhone|iPod/.test(navigator.userAgent)) return 'guide';
    if (('requestFullscreen' in root && doc.fullscreenEnabled) || (root.webkitRequestFullscreen && doc.webkitFullscreenEnabled)) return 'api';
    return 'none';
};
export const FULLSCREEN_MODE: FullscreenMode = detect();
/** 指で使う端末か（タッチもできる PC は入れない） */
export const isTouchDevice = (): boolean => window.matchMedia('(pointer: coarse)').matches;

/** 押した時の処理の中から呼ぶ（ブラウザの決まり）。スマホは横向きにも固定する */
export async function enterFullscreen(): Promise<void> {
    if (FULLSCREEN_MODE !== 'api') return;
    writeFullscreenPref(true);
    const root = document.documentElement as FsElement;
    try {
        if ('requestFullscreen' in root) await root.requestFullscreen({ navigationUI: 'hide' });
        else (root as FsElement).webkitRequestFullscreen?.();
        if (isTouchDevice()) await (screen.orientation as ScreenOrientation & { lock?: (to: string) => Promise<void> }).lock?.('landscape');
    } catch { /* 断られても、そのまま遊べる */ }
}

export async function exitFullscreen(): Promise<void> {
    writeFullscreenPref(false);
    const doc = document as FsDocument;
    try {
        if (doc.exitFullscreen) await doc.exitFullscreen();
        else doc.webkitExitFullscreen?.();
    } catch { /* もう全画面でない */ }
}

export function subscribeFullscreen(listener: () => void): () => void {
    const events = ['fullscreenchange', 'webkitfullscreenchange'];
    events.forEach(name => document.addEventListener(name, listener));
    return () => events.forEach(name => document.removeEventListener(name, listener));
}
