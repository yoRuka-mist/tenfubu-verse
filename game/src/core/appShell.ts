// iPhone・iPad のホーム画面のアイコンから開いた時の外枠（public/app.html）。縦向きのままでも、ゲームを 90 度回して横画面で見せる
interface AppShell { flip: () => void; isFlipped: () => boolean; isPortrait: () => boolean }

/** 外枠の中で動いていればそれを返す */
export const appShell = (): AppShell | undefined => {
    if (typeof window === 'undefined' || window.parent === window) return undefined;
    try {
        return (window.parent as Window & { __tenfubuShell?: AppShell }).__tenfubuShell;
    } catch {
        return undefined; // 別のサイトに埋め込まれている
    }
};
