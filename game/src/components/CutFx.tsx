import React from 'react';
import { ENTRANCE_TIME, type CutTheme } from './entranceFxRender';
import { FX_LAYER, easeBetween, useScreenFx } from './useScreenFx';

/**
 * yoRuka の効果の破壊。DARK_CUT = 墨絵の画面に闇の一太刀（1 体）、SPACE_CUT = 次元斬（2 体まで）。
 * 斬られるカードは画面の演出の手前に残して見せる。割れるのは、効果が解決した後の CardCleave
 */
export const CutFx: React.FC<{
    theme: CutTheme;
    /** 斬られるカード（画面の座標。カードの真ん中）。face は、もう割れたら null */
    targets: readonly { x: number; y: number; face: React.ReactNode }[];
    width: number;
    height: number;
    light?: boolean;
    onEnd: () => void;
}> = ({ theme, targets, width, height, light = false, onEnd }) => {
    const gray = React.useRef<HTMLDivElement>(null);
    const cards = React.useRef<HTMLDivElement>(null);
    const ended = React.useRef(false);
    const time = ENTRANCE_TIME[theme];
    const { root, back, front } = useScreenFx({
        theme, land: targets[0], second: targets[1], height, light,
        onFrame: ms => {
            const out = 1 - easeBetween(time.clear, time.end - 100, ms);
            if (cards.current) cards.current.style.opacity = String(easeBetween(0, 120, ms) * out);
            if (!gray.current) return;
            const g = (theme === 'DARK_CUT' ? 1 : 0.8) * easeBetween(0, 220, ms) * out;
            const filter = g > 0.01 ? `grayscale(${g.toFixed(3)}) contrast(${(1 + 0.5 * g).toFixed(3)}) brightness(${(1 + 0.08 * g).toFixed(3)})` : 'none';
            gray.current.style.backdropFilter = filter;
            gray.current.style.setProperty('-webkit-backdrop-filter', filter);
        },
        onEnd: () => {
            if (ended.current) return;
            ended.current = true;
            onEnd();
        },
    });
    return (
        <div ref={root} data-cut={theme} style={{ position: 'absolute', inset: 0, zIndex: 5050, pointerEvents: 'none', overflow: 'hidden' }}>
            <div ref={gray} style={FX_LAYER} />
            <canvas ref={back} aria-hidden style={FX_LAYER} />
            <div ref={cards} style={{ position: 'absolute', inset: 0, opacity: 0 }}>
                {targets.map((target, i) => (
                    <div key={i} style={{ position: 'absolute', left: target.x - width / 2, top: target.y - height / 2, width, height }}>{target.face}</div>
                ))}
            </div>
            <canvas ref={front} aria-hidden style={FX_LAYER} />
        </div>
    );
};
