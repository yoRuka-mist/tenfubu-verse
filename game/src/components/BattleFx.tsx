// 対戦の演出の部品（当たりの閃光・破壊の破片・ターン開始の帯・回復と強化の光の柱）。
// どれも位置と大きさだけを受け取る表示専用の部品で、盤面の状態には触らない。
import React from 'react';
import {
    DAMAGE_FADE_OUT_MS,
    DAMAGE_SETTLE_MS,
    DAMAGE_SLAM_IN_MS,
    DAMAGE_TIERS,
    type DamageKind,
    type HitTier,
    cutPieces,
    damageFontPx,
    damageTierSpec,
    reducedMotion,
    shardPolygons,
} from './battleFxMotion';
import { CUT_ANGLE, type CutTheme } from './entranceFxRender';
import './BattleFx.css';

const vars = (style: Record<string, string | number>) => style as React.CSSProperties;

function useDone(onComplete: () => void, ms: number) {
    const done = React.useRef(onComplete);
    done.current = onComplete;
    React.useEffect(() => {
        const timer = setTimeout(() => done.current(), ms);
        return () => clearTimeout(timer);
    }, [ms]);
}

// --- 当たりの瞬間の白い閃光（加算の光・十字の筋・輪・火花） ---
export const ImpactFlash = ({ x, y, tier, scale = 1, onComplete }: { x: number; y: number; tier: HitTier; scale?: number; onComplete: () => void }) => {
    useDone(onComplete, 440);
    const size = [170, 230, 300][tier - 1] * scale;
    const look = React.useMemo(() => {
        const count = [6, 9, 13][tier - 1];
        return {
            angle: Math.random() * 180,
            sparks: Array.from({ length: count }, (_, i) => ({
                angle: i * (360 / count) + Math.random() * 26,
                distance: size * (0.42 + Math.random() * 0.42),
                length: (14 + Math.random() * 24) * scale,
                delay: Math.random() * 40,
            })),
        };
    }, [tier, size, scale]);

    return (
        <div className="bfx-impact" style={{ left: x, top: y, width: size, height: size }}>
            <div className="bfx-impact-core" />
            <div className="bfx-impact-streak" style={vars({ '--r': `${look.angle}deg` })} />
            <div className="bfx-impact-streak bfx-impact-streak-short" style={vars({ '--r': `${look.angle + 90}deg` })} />
            <div className="bfx-impact-ring" style={{ borderWidth: Math.max(2, 5 * scale) }} />
            {look.sparks.map((spark, i) => (
                <i key={i} className="bfx-impact-spark" style={vars({
                    '--r': `${spark.angle}deg`, '--d': `${spark.distance}px`,
                    width: spark.length, height: Math.max(2, 3 * scale), animationDelay: `${spark.delay}ms`,
                })} />
            ))}
        </div>
    );
};

// --- 破壊: 一瞬白く光る → カードの絵を割った破片が厚みを持って散る＋光の粒 ---
const seedOf = (text: string) => {
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
    return hash >>> 0;
};

/** 何も描かず、演出が終わるまでの時間だけ場を待たせる */
export const FxWait = ({ ms, onComplete }: { ms: number; onComplete: () => void }) => {
    useDone(onComplete, ms);
    return null;
};
/** 斬られたカード。闇の一太刀は斜めに真っ二つにずれ、次元斬はいくつにも切れて散る。どれも墨に沈んで消える */
export const CardCleave = ({ x, y, width, height, image, cut, scale = 1, light = false, onComplete }: {
    x: number; y: number; width: number; height: number; image?: string; cut: CutTheme; scale?: number; light?: boolean; onComplete: () => void;
}) => {
    useDone(onComplete, 820);
    const pieces = React.useMemo(() => {
        const one = cut === 'DARK_CUT';
        const lines = one ? [{ angle: CUT_ANGLE, offset: 0 }]
            : [{ angle: 0.30, offset: 0.03 * height }, { angle: -0.95, offset: -0.08 * height }, { angle: 1.25, offset: 0.10 * height }].slice(0, light ? 2 : 3);
        return cutPieces(width, height, lines).map((piece, i) => {
            const dx = (piece.cx - 50) / 50, dy = (piece.cy - 50) / 50, up = dy < 0 ? 1 : -1;
            return {
                clip: `polygon(${piece.points.map(([px, py]) => `${px.toFixed(2)}% ${py.toFixed(2)}%`).join(',')})`,
                origin: `${piece.cx.toFixed(1)}% ${piece.cy.toFixed(1)}%`,
                // 一太刀: 上の半分は切り口に沿って滑り落ち、下の半分は沈む。次元斬: 外へ散る
                tx: one ? -up * Math.cos(CUT_ANGLE) * 46 * scale : dx * 74 * scale,
                ty: one ? up * Math.sin(CUT_ANGLE) * 46 * scale + (up > 0 ? -4 : 30) * scale : dy * 58 * scale + 34 * scale,
                spin: one ? -up * 9 : (i % 2 ? 1 : -1) * (22 + 13 * (i % 3)),
            };
        });
    }, [width, height, cut, scale, light]);
    return (
        <div className={`bfx-cleave${light ? ' bfx-cleave-light' : ''}`} style={{ left: x, top: y, width, height }}>
            {pieces.map((piece, i) => (
                <div key={i} className="bfx-cleave-piece" style={vars({
                    transformOrigin: piece.origin, '--tx': `${piece.tx.toFixed(1)}px`, '--ty': `${piece.ty.toFixed(1)}px`, '--spin': `${piece.spin}deg`,
                })}>
                    {/* 側面（厚み） */}
                    <div className="bfx-cleave-side" style={{ clipPath: piece.clip, transform: `translate(${2.5 * scale}px, ${3.5 * scale}px)` }} />
                    <div className="bfx-shard-face" style={{ clipPath: piece.clip, backgroundImage: image ? `url("${image}")` : undefined }} />
                    <div className="bfx-cleave-ink" style={{ clipPath: piece.clip }} />
                </div>
            ))}
        </div>
    );
};

export const CardShatter = ({ x, y, width, height, image, seed, scale = 1, light = false, onComplete }: {
    x: number; y: number; width: number; height: number;
    /** カードの絵（無ければ無地の破片） */
    image?: string;
    /** 割れ方の種（カードの instanceId） */
    seed: string;
    scale?: number;
    /** 軽量モード: 破片と粒を減らし、縁の光を省く */
    light?: boolean;
    onComplete: () => void;
}) => {
    useDone(onComplete, 820);
    const look = React.useMemo(() => {
        const base = seedOf(seed);
        const shards = shardPolygons(light ? 6 : 9, base).map((shard, i) => {
            // 中心から外へ。上の破片は高く、全体に少し落ちる
            const dx = shard.cx - 50;
            const dy = shard.cy - 50;
            const length = Math.hypot(dx, dy) || 1;
            const reach = (70 + ((base >> (i % 16)) & 63)) * scale;
            return {
                clip: `polygon(${shard.points.map(([px, py]) => `${px.toFixed(1)}% ${py.toFixed(1)}%`).join(',')})`,
                origin: `${shard.cx.toFixed(1)}% ${shard.cy.toFixed(1)}%`,
                tx: (dx / length) * reach,
                ty: (dy / length) * reach * 0.85 + 46 * scale,
                // 回る軸と量を破片ごとに変える
                ax: Math.cos(i * 2.4).toFixed(2),
                ay: Math.sin(i * 1.7).toFixed(2),
                spin: 160 + ((base >> ((i + 5) % 16)) & 127),
                delay: (i % 3) * 14,
            };
        });
        const motes = Array.from({ length: light ? 8 : 16 }, (_, i) => {
            const angle = (i / (light ? 8 : 16)) * Math.PI * 2 + ((base >> (i % 12)) & 15) / 16;
            const reach = (60 + ((base >> ((i + 3) % 14)) & 63) * 1.4) * scale;
            return {
                tx: Math.cos(angle) * reach,
                ty: Math.sin(angle) * reach - 20 * scale,
                size: (3 + ((base >> ((i + 7) % 13)) & 3) * 1.6) * scale,
                delay: 60 + (i % 4) * 22,
            };
        });
        return { shards, motes };
    }, [seed, scale, light]);

    return (
        <div className={`bfx-shatter${light ? ' bfx-shatter-light' : ''}`} style={{ left: x, top: y, width, height }}>
            <div className="bfx-shatter-flash" />
            {look.shards.map((shard, i) => (
                <div key={i} className="bfx-shard" style={vars({
                    transformOrigin: shard.origin, animationDelay: `${90 + shard.delay}ms`,
                    '--tx': `${shard.tx.toFixed(1)}px`, '--ty': `${shard.ty.toFixed(1)}px`,
                    '--ax': shard.ax, '--ay': shard.ay, '--spin': `${shard.spin}deg`,
                })}>
                    {/* 側面（厚み）: 同じ形を少しずらして暗い色で敷く */}
                    <div className="bfx-shard-side" style={{ clipPath: shard.clip, transform: `translate(${2.5 * scale}px, ${3 * scale}px)` }} />
                    <div className="bfx-shard-face" style={{ clipPath: shard.clip, backgroundImage: image ? `url("${image}")` : undefined }} />
                    {/* 縁の光 */}
                    <div className="bfx-shard-rim" style={{ clipPath: shard.clip }} />
                </div>
            ))}
            {look.motes.map((mote, i) => (
                <i key={i} className="bfx-mote" style={vars({
                    width: mote.size, height: mote.size, animationDelay: `${mote.delay}ms`,
                    '--tx': `${mote.tx.toFixed(1)}px`, '--ty': `${mote.ty.toFixed(1)}px`,
                })} />
            ))}
        </div>
    );
};

// --- ターン開始の帯（出る 200ms・見せ 600ms・抜け 250ms。操作は止めない） ---
export const TURN_BANNER_MS = 1050;
export const TurnBanner = ({ mine, text, scale = 1, left = 0, onComplete }: {
    mine: boolean;
    /** 文言を差し替える（観戦では「○○のターン」） */
    text?: string;
    scale?: number;
    /** 盤面の左端（左の情報欄の幅） */
    left?: number;
    onComplete: () => void;
}) => {
    useDone(onComplete, TURN_BANNER_MS);
    return (
        <div className={`bfx-turn ${mine ? 'bfx-turn-mine' : 'bfx-turn-opp'}`} style={{ left, width: `calc(100% - ${left}px)`, fontSize: `${scale}rem` }} role="status">
            <div className="bfx-turn-band">
                <div className="bfx-turn-sheen" />
                <span className="bfx-turn-text">{text ?? (mine ? 'あなたのターン' : '相手のターン')}</span>
            </div>
        </div>
    );
};

// --- 回復・強化の光の柱と、上へ昇る光の筋 ---
export const LightPillar = ({ color, glow, scale = 1, streaks = 7 }: { color: string; glow: string; scale?: number; streaks?: number }) => {
    const lines = React.useMemo(() => Array.from({ length: streaks }, (_, i) => ({
        x: ((i + 0.5) / streaks - 0.5) * 110 * scale + (Math.random() - 0.5) * 12 * scale,
        height: (36 + Math.random() * 50) * scale,
        delay: 40 + Math.random() * 260,
        rise: (120 + Math.random() * 80) * scale,
    })), [streaks, scale]);
    return (
        <div className="bfx-pillar" style={vars({ '--c': color, '--g': glow })}>
            <div className="bfx-pillar-beam" style={{ width: 84 * scale, height: 300 * scale, marginLeft: -42 * scale, bottom: -58 * scale }} />
            <div className="bfx-pillar-base" style={{ width: 150 * scale, height: 44 * scale, marginLeft: -75 * scale, top: 36 * scale }} />
            {lines.map((line, i) => (
                <i key={i} className="bfx-pillar-streak" style={vars({
                    left: line.x, top: 30 * scale - line.height, width: Math.max(2, 3 * scale), height: line.height,
                    animationDelay: `${line.delay}ms`, '--rise': `${-line.rise}px`,
                })} />
            ))}
        </div>
    );
};

// --- 弱体（デバフ）の青黒い霧と、上から下へ沈む暗青の筋（通常合成で黒を潰さない） ---
export const DebuffVeil = ({ scale = 1, streaks = 6 }: { scale?: number; streaks?: number }) => {
    const lines = React.useMemo(() => Array.from({ length: streaks }, (_, i) => ({
        x: ((i + 0.5) / streaks - 0.5) * 96 * scale + (Math.random() - 0.5) * 10 * scale,
        height: (34 + Math.random() * 44) * scale,
        delay: 20 + Math.random() * 220,
        drop: (90 + Math.random() * 65) * scale,
    })), [streaks, scale]);
    return (
        <div className="bfx-debuff">
            <div className="bfx-debuff-column" style={{ width: 92 * scale, height: 220 * scale, marginLeft: -46 * scale, top: -120 * scale }} />
            <div className="bfx-debuff-fog" style={{ width: 168 * scale, height: 156 * scale, marginLeft: -84 * scale, marginTop: -78 * scale }} />
            {lines.map((line, i) => (
                <i key={i} className="bfx-debuff-streak" style={vars({
                    left: line.x, top: -72 * scale, width: Math.max(2, 3.5 * scale), height: line.height,
                    animationDelay: `${line.delay}ms`, '--drop': `${line.drop}px`,
                })} />
            ))}
        </div>
    );
};

// --- ダメージ・回復・無効化（0）の数字（v2/battle-ux §2-7: 明朝太字・2層金縁・叩きつけ・衝撃の輪） ---
export const DamageNumber = ({ value, amount, x, y, kind = 'damage', scale = 1.25, onComplete }: {
    value: string | number;
    amount: number;
    x: number;
    y: number;
    kind?: DamageKind;
    scale?: number;
    onComplete: () => void;
}) => {
    const numRef = React.useRef<HTMLDivElement>(null);
    const spec = React.useMemo(() => (kind === 'damage' ? damageTierSpec(amount) : DAMAGE_TIERS[1]), [kind, amount]);
    const fontPx = React.useMemo(() => damageFontPx(amount, scale, kind), [amount, scale, kind]);
    const u = scale / 1.25;
    const strokePx = `${Math.max(1.8, 3.2 * u).toFixed(2)}px`;
    const ringSize = Math.round(120 * u);
    const tot = DAMAGE_SLAM_IN_MS + DAMAGE_SETTLE_MS + spec.holdMs + DAMAGE_FADE_OUT_MS;
    const rot = React.useMemo(() => (Math.random() * 8 - 4).toFixed(1), []);
    const showRingSpec = kind === 'damage' && spec.ring;
    const [ringOn, setRingOn] = React.useState(false);

    useDone(onComplete, tot + 40);

    React.useEffect(() => {
        const el = numRef.current;
        if (!el || typeof el.animate !== 'function') return;
        const calm = reducedMotion();
        const anim = calm
            ? el.animate([
                { opacity: 0, transform: 'translate(-50%, -50%) scale(1)' },
                { opacity: 1, transform: 'translate(-50%, -50%) scale(1)', offset: 0.12 },
                { opacity: 1, transform: 'translate(-50%, -50%) scale(1)', offset: 0.78 },
                { opacity: 0, transform: 'translate(-50%, -50%) scale(1)' },
            ], { duration: tot, fill: 'forwards' })
            : (() => {
                const startScale = kind === 'damage' && spec.tier >= 4 ? 1.55 : 2.0;
                const tr = (sc: number, dy = 0) => `translate(-50%, calc(-50% + ${dy}px)) rotate(${rot}deg) scale(${sc})`;
                return el.animate([
                    { opacity: 0, transform: tr(startScale), easing: 'cubic-bezier(.6,0,.9,.3)' },
                    { opacity: 1, transform: tr(0.9), offset: DAMAGE_SLAM_IN_MS / tot, easing: 'ease-out' },
                    { opacity: 1, transform: tr(1), offset: (DAMAGE_SLAM_IN_MS + DAMAGE_SETTLE_MS) / tot },
                    { opacity: 1, transform: tr(1, 2), offset: (DAMAGE_SLAM_IN_MS + DAMAGE_SETTLE_MS + spec.holdMs) / tot, easing: 'cubic-bezier(.6,0,.9,.3)' },
                    { opacity: 0, transform: tr(0.96, 14) },
                ], { duration: tot, fill: 'forwards' });
            })();
        return () => anim.cancel();
    }, [kind, rot, spec.holdMs, spec.tier, tot]);

    React.useEffect(() => {
        if (!showRingSpec || reducedMotion()) return;
        const timer = setTimeout(() => setRingOn(true), DAMAGE_SLAM_IN_MS);
        return () => clearTimeout(timer);
    }, [showRingSpec]);

    return (
        <>
            {ringOn && (
                <div
                    className="bfx-dmg-ring"
                    style={{
                        left: x,
                        top: y,
                        width: ringSize,
                        height: ringSize,
                        marginLeft: -ringSize / 2,
                        marginTop: -ringSize / 2,
                        borderWidth: Math.max(3, 6 * u),
                    }}
                />
            )}
            <div
                ref={numRef}
                className={`bfx-dmg-num bfx-dmg-${kind}`}
                style={{ left: x, top: y, fontSize: `${fontPx}px`, ...vars({ '--stroke': strokePx }) }}
            >
                <span className="bfx-dmg-stroke" aria-hidden="true">{value}</span>
                <span className="bfx-dmg-fill">{value}</span>
            </div>
        </>
    );
};

// --- 大ダメージ（実ダメージ12以上）の一瞬の白フラッシュ ---
export const DamageWhiteout = ({ onComplete }: { onComplete: () => void }) => {
    useDone(onComplete, 160);
    return <div className="bfx-dmg-whiteout" aria-hidden="true" />;
};
