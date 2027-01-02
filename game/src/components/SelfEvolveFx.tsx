import React from 'react';

/** カードの効果で進化した時の、盤面の上だけの簡単な演出（手前にカードは出さない）:
 * 光が四方から集まる → カードが白く輝く → くるっと半回転 → 着地して、カードの裏から四方へ光の波が広がる。
 * 盤面は真上から見ているので、浮く = 手前（大きくなる）、地面 = カードの裏。輪や影をカードの下側に置かない。
 * 表が進化前、裏が進化後の 1 枚をめくる（スリーブは見せない）。時刻は Card.css の .self-evolve-* と合わせる */
export const SELF_EVOLVE_MS = 1650;
/** 回り始め */
export const SELF_EVOLVE_SPIN_MS = 600;
/** 進化後の絵が正面を向く時刻（声・きらめきの音） */
export const SELF_EVOLVE_REVEAL_MS = 780;
/** 盤面に着く時刻 */
export const SELF_EVOLVE_LAND_MS = 1280;

// 角度をばらけさせて並べる（毎回同じ形でよいので、乱数は使わない）
const around = (n: number, near: number, far: number, seed: number) => Array.from({ length: n }, (_, i) => {
    const angle = (i / n) * 360 + ((i * seed) % 23) - 11;
    return { angle, r: near + (((i * 37 + seed) % 100) / 100) * (far - near), k: ((i * 61 + seed) % 100) / 100 };
});
const GATHER = around(40, 130, 250, 17).map(({ angle, r, k }) => ({ '--a': `${angle}deg`, '--r': `${-r}cqw`, '--l': `${45 + k * 45}cqw`, '--w': `${3.5 + k * 3.5}cqw`, animationDelay: `${Math.round(k * 250)}ms` }) as React.CSSProperties);
const BURST = around(18, 95, 165, 29).map(({ angle, r, k }) => ({ '--a': `${angle}deg`, '--r': `${-r}cqw`, '--s': `${6 + k * 9}cqw`, animationDelay: `${690 + Math.round(k * 50)}ms` }) as React.CSSProperties);
const LAND = around(18, 110, 185, 41).map(({ angle, r, k }) => ({ '--a': `${angle}deg`, '--r': `${-r}cqw`, '--s': `${6 + k * 8}cqw`, animationDelay: `${SELF_EVOLVE_LAND_MS + Math.round(k * 30)}ms` }) as React.CSSProperties);

export const SelfEvolveFx: React.FC<{ superEvolve: boolean; before: React.ReactNode; after: React.ReactNode }> = ({ superEvolve, before, after }) => (
    <div className={`self-evolve-fx ${superEvolve ? 'is-super' : ''}`} aria-hidden="true">
        {/* カードの裏（盤面の上） */}
        <i className="self-evolve-shadow" />
        <i className="self-evolve-wave is-ground" />
        <i className="self-evolve-wave" />
        {LAND.map((style, i) => <i key={i} className="self-evolve-spark" style={style} />)}
        <i className="self-evolve-rays" />
        <i className="self-evolve-glow" />
        <div className="self-evolve-lift">
            <div className="self-evolve-spin">
                <div className="self-evolve-face">{before}<i className="self-evolve-charge" /></div>
                <div className="self-evolve-face is-after">{after}<i className="self-evolve-flash" /></div>
            </div>
        </div>
        {GATHER.map((style, i) => <i key={i} className="self-evolve-gather" style={style} />)}
        {BURST.map((style, i) => <i key={i} className="self-evolve-spark" style={style} />)}
    </div>
);
