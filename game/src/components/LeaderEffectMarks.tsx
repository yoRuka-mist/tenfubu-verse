import React from 'react';
import type { LeaderEffect } from '../core/types';
import { LEADER_EFFECT_TEXT } from '../core/engine';

// リーダーが持っている効果（Player.leaderEffects）を、リーダーの横に小さな印で並べる。説明文は印に重ねると出る。
// 説明文は ID から引く（観戦の写しは ID だけ届く）。ハムチャンの疾走はリーダーの緑の光で見せているので、ここには出さない
const MARKS: Readonly<Record<string, { label: string; color: string }>> = {
    hamuchan_atk_10: { label: '王', color: '#d69e2e' },
    guts_once: { label: '耐', color: '#d53f8c' },
    damage_cap_3: { label: '≤3', color: '#718096' },
    follower_face_double: { label: '×2', color: '#dd6b20' },
    end_turn_self_damage: { label: '-1', color: '#805ad5' },
};

export const LeaderEffectMarks: React.FC<{ effects?: LeaderEffect[]; hamuchanSummonedCount?: number; scale: number; style?: React.CSSProperties }> = ({ effects, hamuchanSummonedCount = 0, scale, style }) => {
    const shown = (effects ?? []).filter(effect => MARKS[effect.id]);
    if (shown.length === 0) return null;
    const count = Math.max(0, Math.floor(hamuchanSummonedCount));
    return (
        <div style={{ position: 'absolute', display: 'flex', gap: 4 * scale, zIndex: 11, ...style }}>
            {shown.map(effect => {
                const mark = MARKS[effect.id];
                const isHamuKing = effect.id === 'hamuchan_atk_10';
                const label = isHamuKing ? (count >= 10 ? '王+1' : `王${count}/10`) : mark.label;
                const baseTitle = LEADER_EFFECT_TEXT[effect.id] ?? effect.description;
                const title = isHamuKing ? `${baseTitle}（累計 ${count}/10体）` : baseTitle;
                return (
                    <div key={effect.id} title={title} style={{
                        minWidth: 30 * scale, height: 30 * scale, padding: `0 ${5 * scale}px`, boxSizing: 'border-box',
                        borderRadius: 15 * scale, display: 'flex', alignItems: 'center', justifyContent: 'center',
                        background: `radial-gradient(circle at 35% 30%, color-mix(in srgb, ${mark.color} 45%, #fff), ${mark.color} 75%)`,
                        border: `${Math.max(1, 2 * scale)}px solid rgba(255,255,255,0.85)`,
                        color: '#fff', fontSize: `${0.8 * scale}rem`, fontWeight: 900, textShadow: '0 1px 2px rgba(0,0,0,0.7)',
                        boxShadow: `0 0 8px ${mark.color}, 0 2px 4px rgba(0,0,0,0.5)`,
                        animation: 'leaderEffectMarkIn 0.35s cubic-bezier(0.22, 1, 0.36, 1)'
                    }}>{label}</div>
                );
            })}
            <style>{`@keyframes leaderEffectMarkIn { 0% { opacity: 0; transform: scale(0.4); } 70% { transform: scale(1.15); } 100% { opacity: 1; transform: scale(1); } }`}</style>
        </div>
    );
};
