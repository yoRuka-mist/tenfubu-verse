import React from 'react';
import { ENTRANCE_TIME, SEA_SHOW_MS, seaScale } from './entranceFxRender';
import { FX_LAYER, easeBetween, useScreenFx } from './useScreenFx';

/** 進化した姿が盤面へ落ちて、水に沈んで消えるまで */
const SINK_MS = 760;

/**
 * yoRuka の超進化。進化した姿が盤面へ落ちて沈み、盤面に広がった黒い水の下から近づいて、水面を割って現れる。
 * 盤面を真上から見た絵（波紋は正円、深い所ほど小さい）。水はカードの影へ引いて消える（絵は entranceFxRender.ts の SHADOW_SEA）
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
                // 手前から盤面へ落ちる（近い物ほど速く遠ざかる）→ 水に入って、暗く小さくなる
                const k = Math.min(1, ms / SINK_MS), fall = Math.pow(Math.min(1, k / 0.74), 2.2), under = easeBetween(0.70, 1, k);
                const size = (1 + (height / from.height - 1) * fall) * (1 - 0.34 * under);
                big.current.style.opacity = String(1 - under);
                big.current.style.filter = `brightness(${(1 - 0.5 * fall - 0.4 * under).toFixed(3)}) blur(${(under * 5).toFixed(1)}px)`;
                big.current.style.transform = `translate(-50%, -50%) translate(${((land.x - from.x) * fall).toFixed(1)}px, ${((land.y - from.y) * fall).toFixed(1)}px) rotateZ(${(from.tilt * (1 - fall)).toFixed(2)}deg) scale(${size.toFixed(4)})`;
            }
            if (card.current) {
                const near = easeBetween(SEA_SHOW_MS, time.burst, ms);
                card.current.style.opacity = String(canDraw ? easeBetween(SEA_SHOW_MS, SEA_SHOW_MS + 260, ms) : easeBetween(time.burst, time.clear, ms));
                card.current.style.filter = canDraw && ms < time.burst + 160 ? `brightness(${(0.10 + 0.45 * near + 0.45 * easeBetween(time.burst, time.burst + 150, ms)).toFixed(3)}) blur(${(3.5 * (1 - near)).toFixed(1)}px)` : 'none';
                card.current.style.transform = `scale(${(canDraw ? seaScale(ms) : 1).toFixed(4)})`;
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
