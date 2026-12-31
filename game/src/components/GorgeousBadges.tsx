import React from 'react';
import { getFrameDef, type LeaderFrameId } from '../core/leaderFrames';
import './GorgeousBadges.css';

// GitHub Pages サブパス配信に対応した素材 URL 解決
export const getUiAssetUrl = (path: string): string => {
    const base = import.meta.env.BASE_URL || '/';
    const cleanPath = path.startsWith('/') ? path.slice(1) : path;
    return `${base}${cleanPath}`;
};

export const MINCHO_FONT = '"Yu Mincho", "游明朝", "Hiragino Mincho ProN", serif';

// docs/v2/battle_ux/mock/assets/stat_meta.json の実測値
export const STAT_META = {
    atk: { cx: 0.4971, cy: 0.4664, fw: 0.676, fh: 0.684, fs: 0.6 },
    def: { cx: 0.4949, cy: 0.4369, fw: 0.695, fh: 0.723, fs: 0.6 },
} as const;

// docs/v2/battle_ux/mock/assets/cost_meta.json の実測値
export const COST_META = { cx: 0.4971, cy: 0.4913, fw: 0.668, fh: 0.645, fs: 0.6 } as const;

// hp_a.png の赤い面の重心（王冠と月桂樹を除く）
export const LEADER_HP_META = { cx: 0.498, cy: 0.488 } as const;

// 攻撃力（剣）の数字の高さを体力（盾）の数字の高さにそろえるための縦ずらし（負値＝上方向）
export const statNumDy = (atkSize: number, defSize: number): number =>
    (defSize * STAT_META.def.cy - defSize / 2) - (atkSize * STAT_META.atk.cy - atkSize / 2);

type GlyphPlacement =
    | { mode: 'box'; x: number; y: number; fontSize: number }
    | { mode: 'fallback'; x: number; y: number; fontSize: number };

let cachedMeasureCtx: CanvasRenderingContext2D | null | undefined;
const placementCache = new Map<string, GlyphPlacement>();

const getMeasureContext = (): CanvasRenderingContext2D | null => {
    if (cachedMeasureCtx !== undefined) return cachedMeasureCtx;
    if (typeof document === 'undefined') {
        cachedMeasureCtx = null;
        return null;
    }
    try {
        cachedMeasureCtx = document.createElement('canvas').getContext('2d');
    } catch {
        cachedMeasureCtx = null;
    }
    return cachedMeasureCtx;
};

/**
 * viewBox="0 0 100 100" 空間上で、文字の「見える形（actualBoundingBox）」の中心を
 * (cx * 100, cy * 100) に合わせる座標とフォントサイズを算出する。
 * 2桁以上の数字で面の幅を超える場合は自動縮小する。
 */
export const measureGlyphPlacement = (
    text: string,
    cxRatio: number,
    cyRatio: number,
    targetFontSize: number,
    maxFaceWidth: number,
): GlyphPlacement => {
    const cx = cxRatio * 100;
    const cy = cyRatio * 100;
    const key = `${text}|${cxRatio}|${cyRatio}|${targetFontSize}|${maxFaceWidth}`;
    const hit = placementCache.get(key);
    if (hit) return hit;

    const ctx = getMeasureContext();
    if (!ctx) {
        return { mode: 'fallback', x: cx, y: cy, fontSize: targetFontSize };
    }

    let fontSize = targetFontSize;
    ctx.font = `900 ${fontSize}px ${MINCHO_FONT}`;
    let m = ctx.measureText(text);

    if (
        typeof m.actualBoundingBoxLeft !== 'number' ||
        typeof m.actualBoundingBoxRight !== 'number' ||
        typeof m.actualBoundingBoxAscent !== 'number' ||
        typeof m.actualBoundingBoxDescent !== 'number'
    ) {
        return { mode: 'fallback', x: cx, y: cy, fontSize };
    }

    const measuredWidth = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
    if (measuredWidth > maxFaceWidth && measuredWidth > 0) {
        fontSize = Math.max(18, fontSize * (maxFaceWidth / measuredWidth));
        ctx.font = `900 ${fontSize}px ${MINCHO_FONT}`;
        m = ctx.measureText(text);
    }

    const placement: GlyphPlacement = {
        mode: 'box',
        x: cx + (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2,
        y: cy + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2,
        fontSize,
    };
    placementCache.set(key, placement);
    return placement;
};

const renderPlacedText = (text: string, placement: GlyphPlacement) => {
    if (placement.mode === 'fallback') {
        return (
            <text
                x={placement.x.toFixed(2)}
                y={placement.y.toFixed(2)}
                textAnchor="middle"
                dominantBaseline="central"
                style={{ fontSize: `${placement.fontSize.toFixed(1)}px` }}
            >
                {text}
            </text>
        );
    }
    return (
        <text
            x={placement.x.toFixed(2)}
            y={placement.y.toFixed(2)}
            style={{ fontSize: `${placement.fontSize.toFixed(1)}px` }}
        >
            {text}
        </text>
    );
};

export interface StatBadgeProps {
    kind: 'atk' | 'def';
    value: number | string | undefined;
    size?: number;
    fill?: boolean;
    state?: 'normal' | 'buff' | 'hurt';
    style?: React.CSSProperties;
    className?: string;
}

export const StatBadge: React.FC<StatBadgeProps> = ({
    kind,
    value,
    size,
    fill = false,
    state = 'normal',
    style,
    className,
}) => {
    const meta = STAT_META[kind];
    const src = getUiAssetUrl(kind === 'atk' ? '/ui/stat_atk_c2.png' : '/ui/stat_def_c.png');
    const text = String(value ?? '');
    const placement = measureGlyphPlacement(text, meta.cx, meta.cy, 52, 100 * meta.fw * 0.9);
    const sizeStyle: React.CSSProperties = fill
        ? { width: '100%', height: '100%' }
        : { width: size ?? 34, height: size ?? 34 };
    const stateClass = state === 'buff' ? ' is-buff' : state === 'hurt' ? ' is-hurt' : '';

    return (
        <div
            role="img"
            aria-label={`${kind === 'atk' ? '攻撃力' : '体力'} ${text}`}
            className={`g-badge g-stat${stateClass}${className ? ` ${className}` : ''}`}
            style={{ ...sizeStyle, ...style }}
        >
            <img src={src} alt="" draggable={false} />
            <svg viewBox="0 0 100 100" aria-hidden="true">
                {renderPlacedText(text, placement)}
            </svg>
        </div>
    );
};

export interface CostBadgeProps {
    value: number | string | undefined;
    size?: number;
    fill?: boolean;
    isShort?: boolean;
    style?: React.CSSProperties;
    className?: string;
}

export const CostBadge: React.FC<CostBadgeProps> = ({
    value,
    size,
    fill = false,
    isShort = false,
    style,
    className,
}) => {
    const src = getUiAssetUrl('/ui/cost_a.png');
    const maskUrl = `url(${getUiAssetUrl('/ui/cost_a_gem.png')}) 0 0 / 100% 100% no-repeat`;
    const text = String(value ?? '');
    const placement = measureGlyphPlacement(text, COST_META.cx, COST_META.cy, 48, 100 * COST_META.fw * 0.9);
    const sizeStyle: React.CSSProperties = fill
        ? { width: '100%', height: '100%' }
        : { width: size ?? 28, height: size ?? 28 };

    return (
        <div
            role="img"
            aria-label={`コスト ${text}${isShort ? '（PP不足）' : ''}`}
            className={`g-badge g-cost${isShort ? ' is-short' : ''}${className ? ` ${className}` : ''}`}
            style={{ ...sizeStyle, ...style }}
        >
            <img src={src} alt="" draggable={false} />
            {isShort && (
                <img
                    className="g-cost-bad"
                    src={src}
                    alt=""
                    draggable={false}
                    style={{ WebkitMask: maskUrl, mask: maskUrl }}
                />
            )}
            <svg viewBox="0 0 100 100" aria-hidden="true">
                {renderPlacedText(text, placement)}
            </svg>
        </div>
    );
};

export interface LeaderHpBadgeProps {
    value: number | string;
    size: number;
    style?: React.CSSProperties;
    className?: string;
}

export const LeaderHpBadge: React.FC<LeaderHpBadgeProps> = ({
    value,
    size,
    style,
    className,
}) => {
    const text = String(value);
    const placement = measureGlyphPlacement(text, LEADER_HP_META.cx, LEADER_HP_META.cy, 38.5, 52);

    return (
        <div
            role="img"
            aria-label={`リーダー体力 ${text}`}
            data-fx-hp=""
            className={`g-leader-hp${className ? ` ${className}` : ''}`}
            style={{ width: size, height: size, ...style }}
        >
            <img src={getUiAssetUrl('/ui/hp_a.png')} alt="" draggable={false} />
            <div
                data-fx-hp-number=""
                className="g-leader-hp-num"
                style={{ transformOrigin: `${LEADER_HP_META.cx * 100}% ${LEADER_HP_META.cy * 100}%` }}
            >
                <svg viewBox="0 0 100 100" aria-hidden="true">
                    {renderPlacedText(text, placement)}
                </svg>
            </div>
        </div>
    );
};

export interface LeaderFrameProps {
    leaderSizePx: number;
    frameId?: LeaderFrameId;
    isMyActiveTurn?: boolean;
    /** 相手のリーダーか（いつも赤く光らせる） */
    isEnemy?: boolean;
    isTargetable?: boolean;
    isHovered?: boolean;
    auraColor?: 'cyan' | 'green' | null;
    outroStyle?: React.CSSProperties;
}

export const LeaderFrame: React.FC<LeaderFrameProps> = ({
    leaderSizePx,
    frameId = 'n',
    isMyActiveTurn = false,
    isEnemy = false,
    isTargetable = false,
    isHovered = false,
    auraColor = null,
    outroStyle,
}) => {
    const def = getFrameDef(frameId);
    const innerR = leaderSizePx / 2 - Math.max(1, leaderSizePx * 0.008);
    const frameSize = innerR / def.rin;
    const modClass = isTargetable || isHovered
        ? ' is-targetable'
        : auraColor === 'cyan'
            ? ' is-aura-cyan'
            : auraColor === 'green'
                ? ' is-aura-green'
                : isMyActiveTurn
                    ? ' is-my-turn'
                    : isEnemy
                        ? ' is-enemy'
                        : '';

    return (
        <img
            src={getUiAssetUrl(def.file)}
            alt=""
            draggable={false}
            className={`g-leader-frame${modClass}`}
            style={{
                width: frameSize,
                height: frameSize,
                zIndex: 5,
                ...outroStyle,
            }}
        />
    );
};

/** HUD 用 SVG アイコン（墓地のドクロ・コンボの炎） */
export const HudSkullIcon: React.FC<{ style?: React.CSSProperties }> = ({ style }) => (
    <svg viewBox="0 0 24 24" aria-hidden="true" style={{ color: '#c9b8e8', filter: 'drop-shadow(0 0 3px rgba(128, 90, 213, 0.7))', ...style }}>
        <path
            fill="currentColor"
            d="M12 2C6.8 2 3 5.7 3 10.5c0 2.8 1.3 5 3.5 6.4V20h3v-2h1.5v2h2v-2h1.5v2h3v-3.1c2.2-1.4 3.5-3.6 3.5-6.4C21 5.7 17.2 2 12 2zM8.5 13a2.2 2.2 0 1 1 0-4.4 2.2 2.2 0 0 1 0 4.4zm7 0a2.2 2.2 0 1 1 0-4.4 2.2 2.2 0 0 1 0 4.4z"
        />
    </svg>
);

export const HudFlameIcon: React.FC<{ style?: React.CSSProperties }> = ({ style }) => (
    <svg viewBox="0 0 24 24" aria-hidden="true" style={{ color: '#f6ad55', filter: 'drop-shadow(0 0 3px rgba(255, 165, 0, 0.7))', ...style }}>
        <path
            fill="currentColor"
            d="M13.5 2s.8 3.2-1.1 5.5c-.9 1.1-2.2 1.8-2.4 3.5-.1-1-.4-2.1-1.3-2.9C7 9.9 5.5 12.1 5.5 14.8 5.5 18.8 8.4 22 12 22s6.5-3.2 6.5-7.2c0-4.3-2.6-7.7-5-12.8zM12 19.6c-1.8 0-3.2-1.5-3.2-3.3 0-1.2.6-2.3 1.5-3.2.2 1 .8 1.7 1.6 2 .1-1.4.8-2.6 1.7-3.4.9 1.5 1.6 3 1.6 4.6 0 1.8-1.4 3.3-3.2 3.3z"
        />
    </svg>
);
