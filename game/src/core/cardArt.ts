import { useSyncExternalStore } from 'react';
import { MOCK_CARDS } from './engine';

// 拡張カードの絵（/cards/x1/<ID>.webp・進化後 <ID>_2.webp）がまだ無い時の代わりの絵。
// 元のカード（baseCardId）の絵を返す。進化後は元のカードの進化後の絵（無ければ通常の絵）。拡張の絵でなければ undefined。
export function getCardArtFallback(src: string): string | undefined {
    const match = /\/cards\/x1\/([A-Za-z0-9_]+?)(_2)?\.webp(?:[?#].*)?$/.exec(src);
    if (!match) return undefined;
    const card = MOCK_CARDS.find(c => c.id === match[1]);
    const base = card?.baseCardId ? MOCK_CARDS.find(c => c.id === card.baseCardId) : undefined;
    if (!base) return undefined;
    return (match[2] ? base.evolvedImageUrl : undefined) ?? base.imageUrl;
}

// カードの絵を PNG から WebP に替える前（Ver 2.14 まで）の版の相手からは、.png のパスが届く
const toWebp = (src: string): string => src.replace(/^(\/cards\/.+)\.png$/, '$1.webp');

// ===== 表示箇所で共有する絵の解決 =====
// 拡張の絵が読めないと分かったら、以後はどこで描いても（<img> も CSS の背景も）元のカードの絵を返す。
// 読めるかどうかは最初に聞かれた時に 1 回だけ確かめ、分かったら購読している画面を描き直す。
const failedArt = new Set<string>(); // 読めなかった拡張の絵（/cards/x1/... の形。土台の URL は付けない）
const probedArt = new Set<string>();
const artListeners = new Set<() => void>();
let artVersion = 0;
let artBaseUrl = '/';

const artKey = (src: string): string | undefined => {
    const match = /\/cards\/x1\/[A-Za-z0-9_]+\.webp/.exec(src);
    return match?.[0];
};

/** 拡張の絵が読めなかった事を記録して、購読している画面を描き直す */
export function markCardArtFailed(src: string): void {
    const key = artKey(src);
    if (!key || failedArt.has(key)) return;
    failedArt.add(key);
    artVersion++;
    artListeners.forEach(listener => listener());
}

/**
 * カードの絵のパス（土台の URL を付ける前）を、実際に描くパスにする。拡張の絵が読めないと分かっていれば元のカードの絵。
 * まだ確かめていなければ裏で読んでみる（ブラウザだけ）。拡張の絵でなければそのまま返す。
 */
export function resolveCardArt(src: string): string;
export function resolveCardArt(src: string | undefined): string | undefined;
export function resolveCardArt(src: string | undefined): string | undefined {
    if (!src) return src;
    src = toWebp(src);
    const key = artKey(src);
    if (!key) return src;
    const fallback = getCardArtFallback(key);
    if (!fallback) return src;
    if (failedArt.has(key)) return fallback;
    if (!probedArt.has(key) && typeof Image !== 'undefined') {
        probedArt.add(key);
        const probe = new Image();
        probe.onerror = () => markCardArtFailed(key);
        probe.src = `${artBaseUrl}${key.slice(1)}`;
    }
    return src;
}

/** 絵の解決結果が変わった時に描き直すための購読。カードの絵を描く部品で呼ぶ */
export function useCardArtVersion(): number {
    return useSyncExternalStore(
        listener => { artListeners.add(listener); return () => { artListeners.delete(listener); }; },
        () => artVersion,
        () => artVersion,
    );
}

// 画面のどこで描いた <img> でも、拡張カードの絵が読めなければその場で元のカードの絵に差し替え、記録する（記録で他の箇所・CSS の背景も描き直る）。
// 差し替え先は x1 の絵ではないので、差し替え先も読めなかった時に繰り返すことはない。
// 差し替え先も読めない時の非表示は、各箇所の onError（あれば）に任せる
export function installCardArtFallback(baseUrl: string): void {
    artBaseUrl = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    window.addEventListener('error', event => {
        const img = event.target;
        if (!(img instanceof HTMLImageElement)) return;
        const fallback = getCardArtFallback(img.src);
        if (!fallback) return;
        markCardArtFailed(img.src);
        img.src = `${artBaseUrl}${fallback.startsWith('/') ? fallback.slice(1) : fallback}`;
    }, true);
}
