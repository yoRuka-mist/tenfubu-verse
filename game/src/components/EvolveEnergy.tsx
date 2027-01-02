import React, { useEffect, useRef } from 'react';
import { EVOLVE_POUR_MS } from './evolveFxRender';
import { drawGlow, makeBokeh, makeHaze } from './softGlow';

interface Point { x: number; y: number }
/** ドラッグの線（2 次ベジェ）の、ふくらみの頂点。短すぎて線を出さない時は null */
export function dragArc(from: Point, to: Point): Point | null {
    const dx = to.x - from.x, dy = to.y - from.y, distance = Math.hypot(dx, dy);
    if (distance < 10) return null;
    // 横に引くほど大きくふくらむ。いつも上へふくらませ、横は引いた向きと反対へ（dx に比例させ、向きが急に変わらないようにする）
    const curve = Math.min(200, distance * 0.3) + Math.min(150, Math.abs(dx) * 0.4);
    return { x: (from.x + to.x) / 2 - (dx / (distance + 1)) * curve * 0.5, y: (from.y + to.y) / 2 - curve * 0.8 };
}

export interface EnergyDrag { from: Point; to: Point; superEvolve: boolean }
export interface EnergyPour { key: unknown; from: () => Point | null; to: Point; superEvolve: boolean }
interface Props {
    /** 玉をつかんでいる間の線（最新の位置を読む）。つかんでいなければ null */
    drag: () => EnergyDrag | null;
    dragging: boolean;
    /** 進化が始まった時。key が変わるたびに 1 回、玉からカードへ流し込む */
    pour: EnergyPour | null;
    scale: number;
    light?: boolean;
}

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (from: number, to: number, x: number) => { const k = clamp((x - from) / (to - from)); return k * k * (3 - 2 * k); };
/** 0〜1 のなめらかなゆらぎ */
const drift = (x: number) => 0.5 + 0.28 * Math.sin(x) + 0.14 * Math.sin(x * 2.3 + 1.7) + 0.08 * Math.sin(x * 4.1 + 0.4);

const makeLights = (superEvolve: boolean) => {
    const [deep, pale, white] = superEvolve ? ['138,92,255', '206,178,255', '250,245,255'] : ['255,194,98', '255,226,150', '255,250,234'];
    return { deep: makeHaze(deep), pale: makeHaze(pale), white: makeHaze(white, 1, 6), bokeh: makeBokeh(pale) };
};
interface Mote { phase: number; speed: number; side: number; wander: number; size: number; blur: boolean }
const makeMotes = (count: number): Mote[] => Array.from({ length: count }, (_, i) => ({
    phase: (i * 0.618) % 1, speed: 0.55 + Math.random() * 0.6, side: (Math.random() * 2 - 1) * (0.4 + Math.random()), wander: Math.random() * 20, size: Math.random(), blur: i % 4 === 0,
}));

/**
 * 進化の玉から、ドラッグの線をなぞって流れる光。つかんでいる間は玉から指先へ流れ続け、
 * 進化が始まると、残りの光が玉を離れて線の上を走り、カードへ流れ込む（EVOLVE_POUR_MS で届く）。
 * 玉を引かない進化（ボタン・相手・観戦）でも、玉からカードへ同じ線で流す
 */
export const EvolveEnergy: React.FC<Props> = props => {
    const canvas = useRef<HTMLCanvasElement>(null);
    const live = useRef(props);
    live.current = props;
    const run = useRef<{ frame: number; lights: Partial<Record<'ep' | 'sep', ReturnType<typeof makeLights>>>; motes: Mote[]; level: number; last: EnergyDrag | null; pour: { at: number; from: Point; start: Point; to: Point; superEvolve: boolean; held: number } | null; stamp: number }>({ frame: 0, lights: {}, motes: [], level: 0, last: null, pour: null, stamp: 0 });

    const wake = () => {
        const it = run.current, view = canvas.current;
        if (it.frame || !view) return;
        const ctx = view.getContext('2d');
        if (!ctx) return;
        const calm = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        const density = live.current.light ? 0.5 : 0.8, [vw, vh] = [window.innerWidth, window.innerHeight];
        view.width = Math.round(vw * density);
        view.height = Math.round(vh * density);
        view.style.visibility = 'visible';
        if (!it.motes.length) it.motes = makeMotes(live.current.light ? 26 : 64);
        it.stamp = performance.now();

        const tick = (now: number) => {
            const { drag, scale } = live.current, S = Math.max(0.55, scale), t = now / 1000, dt = Math.min(60, Math.max(0, now - it.stamp)); // 最初のコマの時刻は、起こした時刻より前の事がある
            it.stamp = now;
            const held = drag();
            if (held) it.last = held;
            it.level = held ? Math.min(1, it.level + dt / 220) : it.pour ? it.level : Math.max(0, it.level - dt / 200);
            const pour = it.pour, past = pour ? now - pour.at : 0;
            if (pour && past > EVOLVE_POUR_MS + 420) { it.pour = null; it.level = 0; it.last = held; }
            ctx.setTransform(density, 0, 0, density, 0, 0);
            ctx.globalCompositeOperation = 'source-over';
            ctx.clearRect(0, 0, vw, vh);
            const line = it.pour ? { from: it.pour.from, to: { x: mix(it.pour.start.x, it.pour.to.x, smooth(0, 160, past)), y: mix(it.pour.start.y, it.pour.to.y, smooth(0, 160, past)) }, superEvolve: it.pour.superEvolve } : it.last;
            if (!line || (!held && !it.pour && it.level <= 0)) { it.frame = 0; view.style.visibility = 'hidden'; return; }
            it.frame = requestAnimationFrame(tick);
            const kind = line.superEvolve ? 'sep' : 'ep', lights = it.lights[kind] ??= makeLights(line.superEvolve);
            const { from, to } = line, top = dragArc(from, to) ?? { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
            const at = (s: number) => {
                const a = (1 - s) ** 2, b = 2 * (1 - s) * s, c = s * s, tx = mix(top.x - from.x, to.x - top.x, s), ty = mix(top.y - from.y, to.y - top.y, s), n = Math.hypot(tx, ty) || 1;
                return { x: a * from.x + b * top.x + c * to.x, y: a * from.y + b * top.y + c * to.y, nx: -ty / n, ny: tx / n };
            };
            // 流し込み: 先頭が玉を離れて加速し、カードへ吸い込まれる。続いて、後ろの端も玉から離れる
            const head = it.pour ? clamp(past / (EVOLVE_POUR_MS - 50)) ** 1.55 : 1, tail = it.pour ? clamp((past - 130) / (EVOLVE_POUR_MS - 90)) ** 1.5 * 1.2 : 0;
            const gone = it.pour ? 1 - smooth(EVOLVE_POUR_MS, EVOLVE_POUR_MS + 130, past) : 1;
            const power = (s: number) => {
                const base = (it.pour ? it.pour.held : it.level) * 0.62;
                if (!it.pour) return base;
                const behind = head - s, surge = behind < 0 ? Math.exp(-((behind / 0.045) ** 2)) : 0.55 + 0.85 * Math.exp(-behind * 4.5);
                return Math.max(base, surge) * smooth(tail - 0.16, tail + 0.10, s + 0.001) * gone;
            };
            ctx.globalCompositeOperation = 'lighter';
            const length = Math.hypot(to.x - from.x, to.y - from.y) * 1.25, count = Math.max(2, Math.min(live.current.light ? 90 : 240, Math.round(length / (2.4 * S))));
            for (let i = 0; i <= count; i++) {
                const s = i / count, p = at(s), a = power(s);
                if (a < 0.01) continue;
                // 濃い所と淡い所が、玉からカードへ流れていく
                const flow = calm ? 0.6 : drift(s * 8 * Math.max(0.6, length / 420) - t * 7.5), swell = Math.sin(Math.PI * clamp(s * 0.92 + 0.04)) ** 0.5;
                drawGlow(ctx, lights.deep, p.x, p.y, (17 + 20 * flow) * S * (0.7 + 0.5 * a), 0.058 * a * (0.45 + 0.9 * flow));
                drawGlow(ctx, lights.pale, p.x, p.y, (7 + 8 * flow) * S, 0.10 * a * (0.35 + flow));
                drawGlow(ctx, lights.white, p.x, p.y, (3.6 + 3 * flow) * S, 0.20 * a * (0.3 + flow));
                if (calm) continue;
                // ほどけかけた光の糸が、線のまわりをゆるく巻く
                for (let k = 0; k < 2; k++) {
                    const turn = s * 7.5 * Math.max(0.7, length / 420) - t * 3.4 + k * 2.6 + Math.sin(t * 0.9 + k) * 0.6, off = Math.sin(turn) * swell * (9 + 5 * drift(t + k * 3)) * S, near = 0.5 + 0.5 * Math.cos(turn);
                    drawGlow(ctx, lights.pale, p.x + p.nx * off, p.y + p.ny * off, (3.4 + 4 * near) * S, 0.11 * a * (0.3 + 0.7 * near));
                }
            }
            if (!calm) for (const m of it.motes) { // 線に沿って運ばれる粒。一部はふわりと離れて消える
                const k = (t * m.speed + m.phase) % 1, s = k ** 1.35, a = power(s);
                if (a < 0.02) continue;
                const p = at(s), off = (m.side * (5 + 20 * k) + Math.sin(t * 2.1 + m.wander) * 5) * S, fade = Math.sin(Math.PI * k);
                const x = p.x + p.nx * off, y = p.y + p.ny * off - 10 * k * k * S;
                if (m.blur) drawGlow(ctx, lights.bokeh, x, y, (5 + 11 * m.size) * S, 0.17 * fade * Math.min(1, a));
                else { drawGlow(ctx, lights.pale, x, y, (3 + 5 * m.size) * S, 0.75 * fade * Math.min(1, a)); drawGlow(ctx, lights.white, x, y, (1.4 + 1.6 * m.size) * S, 0.9 * fade * Math.min(1, a)); }
            }
            // 玉: つかむと息づくように光り、流し込むと強く光ってから空になる
            const breath = calm ? 0.5 : 0.5 + 0.5 * Math.sin(t * 4.2);
            const orb = it.pour ? Math.max(it.pour.held * 0.6, smooth(0, 90, past) * 1.25) * (1 - smooth(0.02, 0.45, tail)) : it.level * (0.55 + 0.2 * breath);
            drawGlow(ctx, lights.deep, from.x, from.y, (58 + 10 * breath) * S, 0.55 * orb);
            drawGlow(ctx, lights.pale, from.x, from.y, (30 + 5 * breath) * S, 0.60 * orb);
            drawGlow(ctx, lights.white, from.x, from.y, 15 * S, 0.70 * orb);
            // 先頭の光（つかんでいる間は指先）
            const tip = at(it.pour ? head : 1), lead = it.pour ? Math.max(smooth(0, 70, past), it.pour.held) * (1 - smooth(EVOLVE_POUR_MS - 40, EVOLVE_POUR_MS + 160, past)) : it.level * 0.6;
            drawGlow(ctx, lights.deep, tip.x, tip.y, (62 + 8 * breath) * S, 0.50 * lead);
            drawGlow(ctx, lights.pale, tip.x, tip.y, (30 + 4 * breath) * S, 0.62 * lead);
            drawGlow(ctx, lights.white, tip.x, tip.y, 14 * S, 0.80 * lead);
            if (it.pour) { // カードへ染み込む光
                const soak = smooth(EVOLVE_POUR_MS - 190, EVOLVE_POUR_MS - 10, past) * (1 - smooth(EVOLVE_POUR_MS + 10, EVOLVE_POUR_MS + 300, past));
                drawGlow(ctx, lights.deep, to.x, to.y, 120 * S, 0.62 * soak, 145 * S);
                drawGlow(ctx, lights.pale, to.x, to.y, 74 * S, 0.50 * soak, 94 * S);
            }
        };
        it.frame = requestAnimationFrame(tick);
    };

    const { dragging, pour } = props;
    useEffect(() => { if (dragging) wake(); }, [dragging]);
    useEffect(() => {
        const it = run.current;
        if (!pour) return;
        const from = pour.from(), last = it.last;
        if (!from) return;
        // 玉を引いて離した直後なら、その線のまま流し込みへ続ける
        const held = last && it.level > 0 ? it.level * 0.62 : 0;
        it.pour = { at: performance.now(), from, start: held && last ? last.to : pour.to, to: pour.to, superEvolve: pour.superEvolve, held };
        wake();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pour?.key]);
    useEffect(() => () => { cancelAnimationFrame(run.current.frame); run.current.frame = 0; }, []);

    return <canvas ref={canvas} data-evolve-energy="" aria-hidden="true" style={{ position: 'fixed', inset: 0, width: '100%', height: '100%', zIndex: 10002, pointerEvents: 'none', visibility: 'hidden' }} />;
};
