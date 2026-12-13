import React, { useEffect, useRef } from 'react';
import type { AudioSettings } from '../core/types';
import { playSe, preloadSe } from '../audio/se';

// 押した所に小さな光（金の輪・火花・一瞬の光）を出し、押せる物なら音を鳴らす。
// ホーム・デッキ・ランキング・設定とその上に重ねる板で使う（対戦の画面には付けない）。
// 光は DOM を直接足して、終わったら消す（React の描き直しを起こさない）。

/** 同時に出す光の上限（連打した時は古い物から消す） */
const MAX_BURSTS = 8;
/** 1 回の光の長さ（ms）。CSS の一番長い動き（輪 .42s）より少し長く */
const BURST_MS = 480;
const SPARKS = 8;
/** 音を鳴らす物（押せる物）。何も無い所を押した時は光だけ */
const SOUNDED = 'button, a[href], [role="button"], .v-card, input[type="checkbox"], input[type="range"], select';
/** 同じ押下で 2 度鳴らさない間隔 */
const SE_GAP_MS = 60;

export const ClickFx: React.FC<{ audioSettings: AudioSettings }> = ({ audioSettings }) => {
    const layerRef = useRef<HTMLDivElement>(null);
    const settingsRef = useRef(audioSettings);
    settingsRef.current = audioSettings;

    useEffect(() => {
        preloadSe(['button']);
        let lastSe = 0;
        const timers = new Set<number>();
        const onDown = (event: PointerEvent) => {
            if (event.pointerType === 'mouse' && event.button !== 0) return;
            const layer = layerRef.current;
            if (!layer) return;
            while (layer.childElementCount >= MAX_BURSTS) layer.firstElementChild?.remove();
            const burst = document.createElement('div');
            burst.className = 'v-clk';
            burst.style.left = `${event.clientX}px`;
            burst.style.top = `${event.clientY}px`;
            const turn = Math.random() * 360;
            let html = '<b class="ring"></b><b class="flash"></b>';
            for (let i = 0; i < SPARKS; i++) {
                const angle = turn + (360 / SPARKS) * i + (Math.random() - 0.5) * 24;
                const dist = 2.2 + Math.random() * 1.3;
                html += `<i style="--a:${angle.toFixed(1)}deg;--d:${dist.toFixed(2)}rem"></i>`;
            }
            burst.innerHTML = html;
            layer.appendChild(burst);
            const timer = window.setTimeout(() => { burst.remove(); timers.delete(timer); }, BURST_MS);
            timers.add(timer);

            const target = (event.target as Element | null)?.closest?.(SOUNDED) as HTMLButtonElement | null;
            if (!target || target.disabled) return;
            const now = performance.now();
            const settings = settingsRef.current;
            if (now - lastSe < SE_GAP_MS || !settings.seEnabled) return;
            lastSe = now;
            playSe('button', settings.se * 0.5);
        };
        window.addEventListener('pointerdown', onDown, { capture: true, passive: true });
        return () => {
            window.removeEventListener('pointerdown', onDown, { capture: true });
            timers.forEach(timer => window.clearTimeout(timer));
        };
    }, []);

    return <div ref={layerRef} className="v-clickfx" aria-hidden="true" />;
};
