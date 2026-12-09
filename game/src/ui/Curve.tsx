import React from 'react';

/** コストの山（0〜10+ の 11 本）。big は数字つき */
export const Curve: React.FC<{ curve: number[]; big?: boolean }> = ({ curve, big }) => {
    const max = Math.max(...curve, 1);
    return (
        <div className={`v-curve${big ? ' big' : ''}`}>
            {curve.map((value, cost) => (
                <i key={cost}>
                    <b style={{ height: `${Math.round(value / max * 100)}%` }} />
                    <u>{value || ''}</u>
                    <s>{cost === 10 ? '10+' : cost}</s>
                </i>
            ))}
        </div>
    );
};
