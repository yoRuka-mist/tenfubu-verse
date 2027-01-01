import React from 'react';
import { REVIVE_BELOW, REVIVE_H, REVIVE_MS, REVIVE_W, drawRevive, warmReviveFx } from './reviveFxRender';

/**
 * ネクロマンスで戻ってきたカードの演出。場の列の中に、カードたちの下の 1 枚（魔法陣）と手前の 1 枚（炎・魂の火）を置く。
 * カード自身の現れ方は Card.css の card-revive
 */
export const ReviveFx: React.FC<{ /** 列の真ん中からのずれ */ offsetX: number; height: number; seed: string; light?: boolean }> = ({ offsetX, height, seed, light = false }) => {
    const back = React.useRef<HTMLCanvasElement>(null);
    const front = React.useRef<HTMLCanvasElement>(null);
    const [done, setDone] = React.useState(false);

    React.useEffect(() => {
        if (!warmReviveFx()) { setDone(true); return; }
        const dpr = light ? 1 : Math.min(window.devicePixelRatio || 1, 2);
        for (const canvas of [back.current, front.current]) {
            if (!canvas) return;
            canvas.width = Math.round(height * REVIVE_W * dpr);
            canvas.height = Math.round(height * REVIVE_H * dpr);
        }
        const salt = [...seed].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 997, 7) / 50;
        const start = performance.now();
        let frame = 0;
        const tick = (now: number) => {
            const ms = Math.max(0, now - start);
            if (ms >= REVIVE_MS || !back.current || !front.current) { setDone(true); return; }
            drawRevive(back.current, front.current, ms, salt, height * dpr, light);
            frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(frame);
        // 大きさが変わっても、再生中はそのまま続ける
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    if (done) return null;
    const style = (zIndex: number): React.CSSProperties => ({
        position: 'absolute', zIndex, pointerEvents: 'none', maxWidth: 'none',
        width: height * REVIVE_W, height: height * REVIVE_H,
        left: '50%', transform: `translateX(calc(-50% + ${offsetX}px))`, transition: 'transform 0.4s cubic-bezier(0.2, 0.8, 0.2, 1)', bottom: height / 2 - height * REVIVE_BELOW,
    });
    return (
        <>
            <canvas ref={back} aria-hidden data-revive-fx="back" style={style(0)} />
            <canvas ref={front} aria-hidden data-revive-fx="front" style={style(3)} />
        </>
    );
};
