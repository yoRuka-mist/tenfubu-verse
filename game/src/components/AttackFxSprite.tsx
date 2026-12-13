import React from 'react';
import { preloadSe } from '../audio/se';
import { canonicalFxId, fxDef, type AttackFxDef } from '../fx/attackFx';
import './BattleFx.css';

const assetUrl = (path: string): string => {
    const base = import.meta.env.BASE_URL || '/';
    return `${base}${path.startsWith('/') ? path.slice(1) : path}`;
};

// 先読みした絵（Map の並び = 使った順。古い物から手放す）。
// 1 種を展開すると約 7〜14MiB になるので、上限を決めてスマホのメモリを食い続けないようにする
const WARM_LIMIT = 12;
const warmed = new Map<string, HTMLImageElement>();

/**
 * エフェクトの絵と音を先に読んで decode しておく（最初の 1 回が当たりの瞬間に遅れない・コマ落ちしない）。
 * 場に出たカード・手札のカードの分だけ呼ぶ（全部を先読みするとスマホで重い）
 */
export function warmAttackFx(id?: string | null): void {
    const def = fxDef(id);
    if (!def) return;
    const held = warmed.get(def.src);
    if (held) {
        // 今も場・手札にある種類は、使った順の後ろへ回して手放さない
        warmed.delete(def.src);
        warmed.set(def.src, held);
        return;
    }
    while (warmed.size >= WARM_LIMIT) {
        const oldest = warmed.keys().next().value;
        if (oldest === undefined) break;
        warmed.delete(oldest);
    }
    const image = new Image();
    image.decoding = 'async';
    image.src = assetUrl(def.src);
    warmed.set(def.src, image);
    void image.decode?.().catch(() => undefined);
    preloadSe(def.sounds.map(s => s.file));
}

/** ID ごとの keyframes（コマを 1 枚ずつ切り替える。1 度だけ作る） */
const keyframesDone = new Set<string>();
function keyframesFor(id: string, def: AttackFxDef): string {
    const name = `afx-${id}`;
    if (keyframesDone.has(name) || typeof document === 'undefined') return name;
    keyframesDone.add(name);
    const lines: string[] = [];
    for (let i = 0; i < def.frames; i++) {
        const col = i % def.cols;
        const row = Math.floor(i / def.cols);
        const x = def.cols > 1 ? (col * 100) / (def.cols - 1) : 0;
        const y = def.rows > 1 ? (row * 100) / (def.rows - 1) : 0;
        lines.push(`${((i / def.frames) * 100).toFixed(3)}% { background-position: ${x}% ${y}%; }`);
    }
    // 最後のコマの後は消す（絵の最後は透明に近いが、念のため）
    lines.push(`100% { background-position: 0% 0%; opacity: 0; }`);
    const style = document.createElement('style');
    style.dataset.attackFx = id;
    style.textContent = `@keyframes ${name} { ${lines.join(' ')} }`;
    document.head.appendChild(style);
    return name;
}

/**
 * 連番の絵を 1 回だけ再生する（CSS のアニメなので、再生中に React の描き直しは要らない）。
 * size は表示の一辺（px）。loop は見本の画面で繰り返す時だけ
 */
export const AttackFxSprite: React.FC<{
    id: string;
    size: number;
    light?: boolean;
    loop?: boolean;
    /** 見本の画面でコマを止めて見る時（0 から） */
    frame?: number;
    playbackRate?: number;
    style?: React.CSSProperties;
}> = ({ id, size, light = false, loop = false, frame, playbackRate = 1, style }) => {
    const key = canonicalFxId(id);
    const def = fxDef(key);
    if (!key || !def) return null;
    const name = keyframesFor(key, def);
    const duration = def.frames / def.fps / playbackRate;
    const still = frame !== undefined;
    const fcol = still ? frame! % def.cols : 0;
    const frow = still ? Math.floor(frame! / def.cols) : 0;
    const layer: React.CSSProperties = {
        position: 'absolute', inset: 0,
        backgroundImage: `url(${assetUrl(def.src)})`,
        backgroundSize: `${def.cols * 100}% ${def.rows * 100}%`,
        backgroundRepeat: 'no-repeat',
        ...(still
            ? { backgroundPosition: `${def.cols > 1 ? (fcol * 100) / (def.cols - 1) : 0}% ${def.rows > 1 ? (frow * 100) / (def.rows - 1) : 0}%` }
            : { animation: `${name} ${duration}s step-end ${loop ? 'infinite' : '1'} forwards` }),
    };
    const blend = def.blend === 'normal' ? undefined : def.blend;
    return (
        <div style={{ position: 'relative', width: size, height: size, pointerEvents: 'none', ...style }}>
            <div style={{ ...layer, mixBlendMode: blend as React.CSSProperties['mixBlendMode'] }} />
            {def.glow && !light && <div className="bfx-sprite-glow" style={layer} />}
        </div>
    );
};
