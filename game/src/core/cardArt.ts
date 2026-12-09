import { MOCK_CARDS } from './engine';

// 拡張カードの絵（/cards/x1/<ID>.png・進化後 <ID>_2.png）がまだ無い時の代わりの絵。
// 元のカード（baseCardId）の絵を返す。進化後は元のカードの進化後の絵（無ければ通常の絵）。拡張の絵でなければ undefined。
export function getCardArtFallback(src: string): string | undefined {
    const match = /\/cards\/x1\/([A-Za-z0-9_]+?)(_2)?\.png(?:[?#].*)?$/.exec(src);
    if (!match) return undefined;
    const card = MOCK_CARDS.find(c => c.id === match[1]);
    const base = card?.baseCardId ? MOCK_CARDS.find(c => c.id === card.baseCardId) : undefined;
    if (!base) return undefined;
    return (match[2] ? base.evolvedImageUrl : undefined) ?? base.imageUrl;
}

// 画面のどこで描いた <img> でも、拡張カードの絵が読めなければ元のカードの絵に差し替える。
// 差し替え先は x1 の絵ではないので、差し替え先も読めなかった時に繰り返すことはない
export function installCardArtFallback(baseUrl: string): void {
    window.addEventListener('error', event => {
        const img = event.target;
        if (!(img instanceof HTMLImageElement)) return;
        const fallback = getCardArtFallback(img.src);
        if (!fallback) return;
        img.src = `${baseUrl}${fallback.startsWith('/') ? fallback.slice(1) : fallback}`;
    }, true);
}
