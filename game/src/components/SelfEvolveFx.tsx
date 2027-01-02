import React from 'react';

/** カードの効果で進化した時の、盤面の上だけの簡単な演出（手前にカードは出さない）: 光って浮き上がる → くるっと半回転 → 着地。
 * 表が進化前、裏が進化後の 1 枚をめくる（スリーブは見せない）。時刻は Card.css の .self-evolve-* と合わせる */
export const SELF_EVOLVE_MS = 1000;
/** 進化後の絵が正面を向く時刻（声・きらめきの音） */
export const SELF_EVOLVE_REVEAL_MS = 500;

export const SelfEvolveFx: React.FC<{ superEvolve: boolean; before: React.ReactNode; after: React.ReactNode }> = ({ superEvolve, before, after }) => (
    <div className={`self-evolve-fx ${superEvolve ? 'is-super' : ''}`} aria-hidden="true">
        <i className="self-evolve-shadow" />
        <i className="self-evolve-glow" />
        <div className="self-evolve-lift">
            <div className="self-evolve-spin">
                <div className="self-evolve-face">{before}</div>
                <div className="self-evolve-face is-after">{after}<i className="self-evolve-flash" /></div>
            </div>
        </div>
        <i className="self-evolve-ring" />
    </div>
);
