import React from 'react';
import type { Player } from '../core/types';
import { HudFlameIcon, HudSkullIcon } from './GorgeousBadges';

/**
 * 手札・墓地の枚数（つぶまるはコンボとハムチャンの数も）。
 * つぶまるの 4 つは 2 段 × 2 列にそろえる。1 列に並べると、リーダーの体力やリーダーの枠に重なるため
 */
export const BattleCounters: React.FC<{
    owner: Player;
    fontSize: string;
    padding: string;
    /** 2 段の時の余白（縦の場所が狭いスマホ用。無ければ padding） */
    compactPadding?: string;
    gap: number;
    necromance: { key: React.Key; amount: number }[];
    /** ネクロマンスの -N を枠の下に出す（画面の上端にある相手側） */
    necromanceBelow?: boolean;
    /** 観戦で、手札を開け閉めできる時だけ渡す（今開いているか） */
    handOpen?: boolean;
    style?: React.CSSProperties;
}> = ({ owner, fontSize, padding, compactPadding, gap, necromance, necromanceBelow, handOpen, style }) => {
    const twoRows = owner.class === 'TSUBUMARU';
    const plate: React.CSSProperties = { padding: twoRows ? compactPadding ?? padding : padding, fontSize, boxSizing: 'border-box' };
    const spread: React.CSSProperties = twoRows ? { ...plate, justifyContent: 'space-between' } : plate;
    return (
        <div data-battle-counters="" style={{ display: 'grid', gridTemplateColumns: 'auto auto', columnGap: gap, rowGap: twoRows ? gap * 0.6 : gap, pointerEvents: 'none', ...style }}>
            <div className="g-hud-plate" data-spx-opphand-toggle={handOpen === undefined ? undefined : ''} style={{ ...spread, pointerEvents: handOpen === undefined ? undefined : 'auto' }}>
                <span>手札</span><b>{owner.hand.length}</b>
                {handOpen !== undefined && (
                    <svg viewBox="0 0 24 24" aria-hidden="true" style={{ color: '#f6e05e', transform: handOpen ? 'rotate(180deg)' : 'none', transition: 'transform .3s cubic-bezier(.22,1,.36,1)' }}>
                        <path fill="currentColor" d="M12 17.5L3.5 8.2 6 6l6 6.6L18 6l2.5 2.2z" />
                    </svg>
                )}
            </div>
            <div className="g-hud-plate" style={{ ...spread, position: 'relative' }}>
                <HudSkullIcon />
                <span>墓地</span><b>{owner.graveyard.length}</b>
                {necromance.map(effect => (
                    <div key={effect.key} style={{
                        position: 'absolute', left: '50%', transform: 'translateX(-50%)', color: '#d946ef', fontWeight: 'bold', pointerEvents: 'none', whiteSpace: 'nowrap', zIndex: 1,
                        ...(necromanceBelow
                            ? { bottom: -25, fontSize: '1.2rem', textShadow: '0 0 8px #d946ef, 0 0 15px #a855f7, 0 0 25px #7c3aed', animation: 'necromanceFloatOpponent 1.5s ease-out forwards' }
                            : { top: -30, fontSize: '1.5rem', textShadow: '0 0 10px #d946ef, 0 0 20px #a855f7, 0 0 30px #7c3aed', animation: 'necromanceFloat 1.5s ease-out forwards' })
                    }}>
                        -{effect.amount}
                    </div>
                ))}
            </div>
            {twoRows && <>
                <div className="g-hud-plate" style={spread}><HudFlameIcon /><span>コンボ</span><b>{owner.comboCount || 0}</b></div>
                <div className="g-hud-plate" style={spread}><span>ハム</span><b>{owner.hamuchanSummonedCount || 0}</b></div>
            </>}
        </div>
    );
};
