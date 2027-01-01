import React from 'react';
import { ENTRANCE_TIME, MOAI_ART, MOAI_FALL_MS, MOAI_LAND_MS, moaiUrl } from './entranceFxRender';
import { easeBetween } from './useScreenFx';

export interface MoaiHandle { frame: (ms: number, canDraw: boolean) => void }

/** モアイの高さ（カードの高さに対する倍率）と、絵の縦横比 */
const TALL = 2.35;
const RATIO = 368 / 560;
/** この倍の大きさで描いて縮めて使う（小さく描いて伸ばすと粗く見える） */
const SHARP = 2;
const { burst, end } = ENTRANCE_TIME.MASASAN;

/** 破片。sheet = 絵の番号, angle = 飛ぶ向き, far = 距離（カードの高さ）, size, spin = 回転（度 / 秒）, up = 手前へ跳ねる高さ */
const SHARDS = Array.from({ length: 14 }, (_, i) => {
    const r = (n: number) => { const x = Math.sin(i * 91.7 + n * 47.3) * 43758.5453; return x - Math.floor(x); };
    return { sheet: i % 6, angle: (i / 14 + 0.05 * r(1)) * Math.PI * 2, far: 2.2 + 3.4 * r(2), size: i < 6 ? 0.85 + 0.35 * r(3) : 0.35 + 0.35 * r(3), spin: (r(4) - 0.5) * 900, up: 0.3 + 0.9 * r(5) };
});

/**
 * まささんの登場で落ちてくるモアイと、爆発で飛び散る破片。子（手前の光）は、モアイの上・破片の下に重ねる。
 * 盤面を真上から見ているので、モアイは手前（大きい姿）から縮みながら、あお向けに盤面へ叩きつけられる
 */
export const MoaiFx = React.forwardRef<MoaiHandle, { land: { x: number; y: number }; height: number; onLand: () => void; children: React.ReactNode }>(({ land, height, onLand, children }, ref) => {
    const moai = React.useRef<HTMLImageElement>(null);
    const shards = React.useRef<(HTMLDivElement | null)[]>([]);
    const landed = React.useRef(false);
    React.useImperativeHandle(ref, () => ({
        frame: (ms, canDraw) => {
            // 画面の端にあるほど、手前の物は外へ寄って見える
            const lean = { x: (land.x - window.innerWidth / 2) * 0.3, y: (land.y - window.innerHeight / 2) * 0.3 };
            if (!landed.current && ms >= MOAI_LAND_MS) { landed.current = true; onLand(); }
            const stone = moai.current;
            if (stone) {
                const seen = canDraw && ms > MOAI_FALL_MS && ms < burst + 20;
                stone.style.opacity = seen ? String(easeBetween(MOAI_FALL_MS, MOAI_FALL_MS + 110, ms)) : '0';
                if (seen) {
                    const k = Math.min(1, (ms - MOAI_FALL_MS) / (MOAI_LAND_MS - MOAI_FALL_MS)), high = 0.84 * (1 - Math.pow(k, 1.7)), near = 1 / (1 - high), after = Math.max(0, ms - MOAI_LAND_MS);
                    // 突き刺さった瞬間につぶれて戻り、爆発の前は震えながら赤く膨らむ
                    const press = after > 0 ? Math.exp(-after / 45) : 0, heat = easeBetween(MOAI_LAND_MS + 60, burst, ms), shake = heat * 3.5;
                    const size = near + 0.10 * heat * heat - 0.10 * press;
                    stone.style.transform = `translate(${(Math.sin(ms * 0.9) * shake + lean.x * (near - 1)).toFixed(1)}px, ${(Math.cos(ms * 1.3) * shake + lean.y * (near - 1)).toFixed(1)}px) rotate(${(-20 * high).toFixed(2)}deg) scale(${(size / SHARP).toFixed(4)})`;
                    stone.style.filter = `brightness(${(1 + 1.5 * heat * heat).toFixed(2)}) sepia(${(0.75 * heat).toFixed(2)}) saturate(${(1 + 3.2 * heat).toFixed(2)}) blur(${(high * 2.5 * SHARP).toFixed(1)}px)`;
                }
            }
            const t = (ms - burst) / 1000, life = (end - burst - 100) / 1000;
            shards.current.forEach((piece, i) => {
                if (!piece) return;
                const s = SHARDS[i], k = t / (life * (0.72 + 0.28 * ((i * 7) % 5) / 4));
                if (!canDraw || t <= 0 || k >= 1) { piece.style.opacity = '0'; return; }
                const go = 1 - Math.pow(1 - k, 2.6), jump = 4 * k * (1 - k) * s.up, size = s.size * (1 + jump) * (1 - 0.25 * k);
                piece.style.opacity = String(1 - easeBetween(0.72, 1, k));
                piece.style.filter = `brightness(${(1 + 1.6 * Math.exp(-t * 7)).toFixed(2)}) drop-shadow(0 ${(jump * height * 0.16 + 2).toFixed(1)}px ${(jump * 7 + 2).toFixed(1)}px rgba(0, 0, 0, .55))`;
                piece.style.transform = `translate(${(Math.cos(s.angle) * (0.35 + s.far * go) * height).toFixed(1)}px, ${(Math.sin(s.angle) * (0.35 + s.far * go) * height).toFixed(1)}px) rotate(${(s.spin * go * 0.9 + i * 50).toFixed(1)}deg) scale(${size.toFixed(3)})`;
            });
        },
    }), [height, onLand, land.x, land.y]);
    const tall = height * TALL * SHARP, wide = tall * RATIO;
    return (
        <div aria-hidden style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
            <img ref={moai} src={moaiUrl(MOAI_ART.moai)} alt="" draggable={false} style={{ position: 'absolute', left: land.x - wide / 2, top: land.y - tall / 2, width: wide, height: tall, opacity: 0, willChange: 'transform' }} />
            {children}
            {SHARDS.map((s, i) => (
                <div key={i} ref={e => { shards.current[i] = e; }} style={{
                    position: 'absolute', left: land.x - height / 2, top: land.y - height / 2, width: height, height, opacity: 0, willChange: 'transform',
                    background: `url(${moaiUrl(MOAI_ART.shards)}) ${(s.sheet % 3) * 50}% ${Math.floor(s.sheet / 3) * 100}% / 300% 200%`,
                }} />
            ))}
        </div>
    );
});
MoaiFx.displayName = 'MoaiFx';
