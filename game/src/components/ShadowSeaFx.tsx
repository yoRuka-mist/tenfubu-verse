import React from 'react';
import { ENTRANCE_TIME, seaDepth } from './entranceFxRender';
import { FX_LAYER, easeBetween, useScreenFx } from './useScreenFx';

/** 進化した姿が、影に沈んで消える時間 */
const SINK_MS = 620;

/**
 * yoRuka の超進化。進化した姿が影に沈み、足元から広がった黒い海の水面を割って、墨を滴らせながら上がってくる。
 * 海はカードの影へ引いて消える（絵は entranceFxRender.ts の SHADOW_SEA）
 */
export const ShadowSeaFx: React.FC<{
    /** 進化した所（画面の座標。カードの真ん中）と大きさ */
    from: { x: number; y: number; width: number; height: number; tilt: number };
    land: { x: number; y: number };
    width: number;
    height: number;
    /** 進化した絵（大きい姿）と、場のカード */
    art: React.ReactNode;
    face: React.ReactNode;
    light?: boolean;
    /** 水面を割った時（揺れ） */
    onBurst: () => void;
    onEnd: () => void;
}> = ({ from, land, width, height, art, face, light = false, onBurst, onEnd }) => {
    const big = React.useRef<HTMLDivElement>(null);
    const card = React.useRef<HTMLDivElement>(null);
    const done = React.useRef({ burst: false, end: false });
    const time = ENTRANCE_TIME.SHADOW_SEA;
    const { root, back, front } = useScreenFx({
        theme: 'SHADOW_SEA', land, height, light,
        onFrame: (ms, canDraw) => {
            if (!done.current.burst && ms >= time.burst) { done.current.burst = true; onBurst(); }
            if (big.current) {
                const k = Math.min(1, ms / SINK_MS), dark = easeBetween(0, SINK_MS * 0.55, ms), sink = k * k;
                const mask = `linear-gradient(to top, transparent ${(sink * 125 - 25).toFixed(1)}%, #000 ${(sink * 125).toFixed(1)}%)`;
                big.current.style.opacity = k >= 1 ? '0' : '1';
                big.current.style.filter = `brightness(${(1 - 0.94 * dark).toFixed(3)}) blur(${(sink * 7).toFixed(1)}px)`;
                big.current.style.maskImage = mask;
                big.current.style.setProperty('-webkit-mask-image', mask);
                big.current.style.transform = `translate(-50%, -50%) translateY(${(sink * 0.34 * from.height).toFixed(1)}px) rotateZ(${from.tilt * (1 - sink)}deg) scale(${1 + 0.10 * sink}, ${1 - 0.12 * sink})`;
            }
            if (card.current) {
                card.current.style.opacity = String(canDraw ? (ms >= time.burst ? 1 : 0) : easeBetween(time.burst, time.clear, ms));
                card.current.style.transform = `translateY(${(canDraw ? seaDepth(ms) * height : 0).toFixed(2)}px)`;
            }
        },
        onEnd: () => {
            if (done.current.end) return;
            done.current.end = true;
            onEnd();
        },
    });
    return (
        <div ref={root} data-sea="" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }}>
            <canvas ref={back} aria-hidden style={FX_LAYER} />
            <div ref={card} style={{ position: 'absolute', left: land.x - width / 2, top: land.y - height / 2, width, height, opacity: 0, willChange: 'transform' }}>{face}</div>
            <canvas ref={front} aria-hidden style={FX_LAYER} />
            <div ref={big} style={{ position: 'absolute', left: from.x, top: from.y, width: from.width, height: from.height, transform: 'translate(-50%, -50%)', borderRadius: 16, overflow: 'hidden' }}>{art}</div>
        </div>
    );
};
