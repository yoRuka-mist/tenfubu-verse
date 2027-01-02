/**
 * 丸くにじむ光。先に絵にしておき、本番は貼るだけにする
 * （毎コマ createRadialGradient で描くと、初めて描く時に端末の準備で 0.2 秒ほど止まり、演出の出だしが引っかかった）
 */
export function makeGlow(stops: readonly (readonly [number, string])[], inner = 0): HTMLCanvasElement {
    const glow = document.createElement('canvas');
    glow.width = glow.height = 256;
    const ctx = glow.getContext('2d')!;
    const fill = ctx.createRadialGradient(128, 128, inner * 128, 128, 128, 128);
    for (const [at, color] of stops) fill.addColorStop(at, color);
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, 256, 256);
    return glow;
}
/** 写真のにじみ: 真ん中から遠くまで、段差なく薄くなる光 */
export const makeHaze = (rgb: string, strength = 1, tight = 4.5): HTMLCanvasElement =>
    makeGlow(Array.from({ length: 13 }, (_, i) => [i / 12, `rgba(${rgb},${(strength * Math.exp(-tight * (i / 12) ** 2) * (1 - (i / 12) ** 3)).toFixed(4)})`] as const));
/** ピントの外れた丸い光（縁がわずかに明るい） */
export const makeBokeh = (rgb: string): HTMLCanvasElement =>
    makeGlow([[0, `rgba(${rgb},.55)`], [0.55, `rgba(${rgb},.62)`], [0.8, `rgba(${rgb},.9)`], [0.9, `rgba(${rgb},.5)`], [1, `rgba(${rgb},0)`]]);
export function drawGlow(ctx: CanvasRenderingContext2D, glow: HTMLCanvasElement, x: number, y: number, r: number, alpha: number, ry = r) {
    if (alpha <= 0.002) return;
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.drawImage(glow, x - r, y - ry, r * 2, ry * 2);
    ctx.globalAlpha = 1;
}
