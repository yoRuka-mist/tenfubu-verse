import React from 'react';
import { ENTRANCE_TIME, drawEntrance, warmEntranceFx, type ScreenFxTheme } from './entranceFxRender';

/**
 * 画面いっぱいの演出（裏と手前の 2 枚の canvas）を、始まりから終わりまで 1 コマずつ描く。
 * onFrame は描けない端末でも同じ時刻で呼ぶ（通信の相手とずれない）。land は画面の座標で、カードの真ん中
 */
export function useScreenFx({ theme, land, second, height, light, drawFrom = 0, onFrame, onEnd }: {
    theme: ScreenFxTheme;
    land: { x: number; y: number };
    /** 斬る相手の 2 枚目（途中で決まってもよい） */
    second?: { x: number; y: number };
    height: number;
    light: boolean;
    drawFrom?: number;
    onFrame: (ms: number, canDraw: boolean) => void;
    onEnd: () => void;
}) {
    const root = React.useRef<HTMLDivElement>(null);
    const back = React.useRef<HTMLCanvasElement>(null);
    const front = React.useRef<HTMLCanvasElement>(null);
    const startedAt = React.useRef(0);
    const calls = React.useRef({ onFrame, onEnd, second });
    calls.current = { onFrame, onEnd, second };

    React.useEffect(() => {
        const box = root.current!.getBoundingClientRect();
        const end = ENTRANCE_TIME[theme].rest ?? ENTRANCE_TIME[theme].end;
        const canDraw = warmEntranceFx(theme);
        // 画面いっぱいなので、画素の数に上限を置く。コマ落ちする端末では途中で粗くする
        const limit = light ? 500_000 : 1_300_000;
        let density = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(limit / Math.max(1, box.width * box.height)));
        const resize = () => {
            for (const canvas of [back.current!, front.current!]) {
                canvas.width = Math.round(box.width * density);
                canvas.height = Math.round(box.height * density);
            }
        };
        resize();
        const began = performance.now();
        startedAt.current = began;
        let frame = 0, last = began, slow = 0;
        const tick = (now: number) => {
            const ms = Math.max(0, now - began);
            slow = now - last > 26 ? slow + 1 : Math.max(0, slow - 0.5);
            last = now;
            if (slow >= 5 && density > 0.45) { density *= 0.7; slow = 0; resize(); }
            calls.current.onFrame(ms, canDraw);
            if (ms >= end) { calls.current.onEnd(); return; }
            const at = (p: { x: number; y: number }) => ({ x: (p.x - box.left) * density, y: (p.y - box.top) * density });
            if (canDraw && ms > drawFrom) drawEntrance(theme, back.current!, front.current!, ms, at(land).x, at(land).y, height * density, light, calls.current.second && at(calls.current.second));
            frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
        // 裏に回したタブでは描画が止まるので、時計でも終わらせる
        const timer = setTimeout(() => calls.current.onEnd(), end + 300);
        return () => { cancelAnimationFrame(frame); clearTimeout(timer); };
        // 出し始めの位置のまま最後まで続ける
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return { root, back, front, startedAt };
}
/** 0〜1 になめらかに変わる */
export const easeBetween = (from: number, to: number, x: number): number => { const k = Math.min(1, Math.max(0, (x - from) / (to - from))); return k * k * (3 - 2 * k); };
export const FX_LAYER: React.CSSProperties = { position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' };
