import React from 'react';
import { resolveCardArt, useCardArtVersion } from '../core/cardArt';
import { defIdOf } from '../core/engine';
import { layout } from '../ui/boardLayout';
import { assetUrl } from '../ui/classInfo';
import { Card } from './Card';
import { DescentFx } from './DescentFx';
import { ShadowSeaFx } from './ShadowSeaFx';
import { EVOLVE_BEATS, EVOLVE_MS, EVOLVE_PERSPECTIVE, EVOLVE_POUR_MS, drawEvolve, warmEvolveFx } from './evolveFxRender';
import { FX_LAYER } from './useScreenFx';

/** 超進化した後の、専用の出方。DESCENT = 天から降りてくる（〈ゴッド〉あじゃ）, SHADOW_SEA = 影の海から上がってくる（yoRuka） */
export const superEntranceOf = (card: any, useSep?: boolean): 'DESCENT' | 'SHADOW_SEA' | undefined =>
    !useSep ? undefined : ({ c_god_aja: 'DESCENT', c_yoruka: 'SHADOW_SEA' } as const)[defIdOf(card) as 'c_god_aja'];
/** 超進化した後の見た目（数値と神の光）。演出の終わりに見せる。本物はエンジンが作る */
export const superEvolvedLook = (card: any, divine: boolean) => ({
    ...card, hasEvolved: true, immuneToEffects: divine, canAttack: false,
    currentAttack: (card.currentAttack ?? card.attack) + 3, currentHealth: (card.currentHealth ?? card.health) + 3, maxHealth: (card.maxHealth ?? card.health) + 3,
});

export type EvolvePhase = 'ZOOM_IN' | 'WHITE_FADE' | 'FLIP' | 'REVEAL' | 'ZOOM_OUT' | 'LAND' | 'DONE';
/** 段階が変わる時刻。音・効果の解決は、段階を受け取った側がする */
const PHASES: readonly (readonly [number, EvolvePhase])[] = [
    [EVOLVE_MS.lift, 'WHITE_FADE'], [EVOLVE_MS.flip, 'FLIP'], [EVOLVE_MS.wind, 'REVEAL'], [EVOLVE_MS.out, 'ZOOM_OUT'], [EVOLVE_MS.land, 'LAND'], [EVOLVE_MS.done, 'DONE'],
];

interface Props {
    card: any;
    evolvedImageUrl?: string;
    /** 場のカードの真ん中（画面の座標） */
    startX: number;
    startY: number;
    phase: Exclude<EvolvePhase, 'DONE'>;
    onPhaseChange: (phase: EvolvePhase) => void;
    onShake: (tier: 1 | 2 | 3) => void;
    useSep?: boolean;
    playSE?: (file: string, volume?: number) => void;
    scale: number;
    isLightMode?: boolean;
}

/** 手前に来たカードの真ん中。盤面の真ん中より少し左 */
const evolveSpot = (scale: number): { x: number; y: number } => { const log = 280 * scale; return { x: log + (window.innerWidth - log) * 0.4, y: window.innerHeight / 2 - 30 * scale }; };

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const between = (from: number, to: number, x: number) => clamp((x - from) / (to - from));
const smooth = (k: number) => k * k * (3 - 2 * k);
const easeOut = (k: number, power = 3) => 1 - (1 - k) ** power;
const noise = (t: number, seed: number) => Math.sin(t * 1.7 + seed) * 0.5 + Math.sin(t * 2.9 + seed * 2.3) * 0.3 + Math.sin(t * 5.3 + seed * 4.1) * 0.2;

/** 場のカードは、ここで使う 360×480 の絵の 1/4 */
const ON_BOARD = 0.25;
const HELD = 0.75;
/** 見せる時の大きさ。専用の出方（DescentFx・ShadowSeaFx）へは、この大きさ・この傾きのまま渡す */
const shownScale = (superEvolve: boolean) => (superEvolve ? 1.2 : 1.1);
const SHOWN_TILT = -3;

interface Pose { x: number; y: number; scale: number; yaw: number; pitch: number; tilt: number; heat: number }
/** 始まりから ms 後のカードの姿（x・y は画面の座標）。stays = 盤面へ叩きつけず、その姿のまま専用の出方へ渡す */
function poseAt(ms: number, start: { x: number; y: number }, home: { x: number; y: number }, unit: number, superEvolve: boolean, calm: boolean, stays: boolean): Pose {
    const { lift, gap, flip, edge, open, wind, out, land } = EVOLVE_MS;
    const shown = shownScale(superEvolve), pulse = calm ? 0 : EVOLVE_BEATS.reduce((sum, at) => sum + (ms > at ? Math.exp(-(ms - at) / 130) : 0), 0);
    const pose: Pose = { x: home.x, y: home.y, scale: HELD, yaw: 0, pitch: 0, tilt: -5, heat: 0 };
    if (ms <= 0) { // 玉からの光が届くのを、場で待つ。届くほど明るくなって、わずかに浮く
        const got = smooth(between(-240, 0, ms));
        Object.assign(pose, { x: start.x, y: start.y, scale: ON_BOARD * (1 + (calm ? 0 : 0.05 * got)), tilt: 0, heat: 0.5 * got });
    } else if (ms < lift) { // 場で一瞬沈んでから、弧を描いて手前へ
        const press = between(0, 90, ms), k = between(70, lift, ms), e = k < 1 ? easeOut(k, 3.2) : 1;
        pose.x = mix(start.x, home.x, e);
        pose.y = mix(start.y, home.y, e) - Math.sin(Math.PI * e) * unit * 0.16;
        pose.heat = 0.5 * (1 - smooth(between(60, 520, ms)));
        pose.scale = mix(ON_BOARD * (1.05 - 0.09 * Math.sin(Math.PI * press)), HELD, e) + Math.sin(Math.PI * k) * 0.06;
        pose.tilt = mix(0, -5, e) + (calm ? 0 : Math.sin(Math.PI * k) * 7 * Math.sign(start.x - home.x));
        pose.yaw = calm ? 0 : -Math.sin(Math.PI * k) * 26;
        pose.pitch = calm ? 0 : Math.sin(Math.PI * k) * 16;
    } else if (ms < flip) { // 溜め: 脈打つたびに膨らみ、揺れが大きくなる。最後に一気に縮む
        const c = between(lift, gap, ms), t = ms / 1000, squeeze = between(gap, flip - 25, ms);
        const swing = calm ? 0 : smooth(between(lift, lift + 400, ms)) * (1 - squeeze), shake = calm ? 0 : (c * c * 0.016 + pulse * 0.010) * (1 - squeeze);
        pose.scale = mix(HELD + 0.10 * c + 0.055 * pulse, 0.60, smooth(squeeze));
        pose.yaw = swing * (Math.sin(t * 4.2) * (7 + 6 * c));
        pose.pitch = swing * (Math.cos(t * 3.4) * (5 + 5 * c));
        pose.tilt = -5 + swing * Math.sin(t * 2.3) * 2;
        pose.x += noise(ms * 0.09, 1) * unit * shake;
        pose.y += noise(ms * 0.09, 7) * unit * shake - swing * Math.sin(t * 3) * unit * 0.012;
        pose.heat = clamp(0.10 * pulse + 0.55 * between(0.45, 1, c) ** 2 + squeeze);
    } else if (ms < out) {
        const u = ms - open;
        // 90 度で一瞬止めて光り、残りの半分が一気に開く。少し行き過ぎて戻る
        pose.yaw = ms < edge ? 90 * between(flip, edge, ms) ** 1.6 : ms < open ? 90 : mix(90, 180, easeOut(clamp(u / 230))) + (calm ? 0 : Math.sin(Math.PI * between(150, 620, u)) * 9);
        pose.scale = ms < edge ? 0.60 : ms < open ? 0.66 : mix(0.66, shown, easeOut(clamp(u / 200))) + (calm ? 0 : 0.26 * Math.sin(Math.PI * clamp(u / 560)) * Math.exp(-u / 420));
        pose.tilt = mix(-5, SHOWN_TILT, between(flip, open + 200, ms));
        pose.heat = ms < open ? 1 : Math.max(0, 1 - u / 210);
        const calmDown = (1 - smooth(between(wind - 260, wind, ms))) * (calm ? 0 : 1);
        if (u > 0) {
            const jolt = Math.exp(-u / 110) * (calm ? 0 : 0.045);
            pose.x += noise(ms * 0.11, 3) * unit * jolt;
            pose.y += noise(ms * 0.11, 9) * unit * jolt - (smooth(between(300, 1000, u)) * Math.sin((u - 300) / 420) * unit * 0.014) * calmDown;
            pose.yaw += smooth(between(600, 1100, u)) * Math.sin((u - 600) / 380) * 5 * calmDown;
            pose.pitch = smooth(between(300, 900, u)) * Math.cos((u - 300) / 460) * 4 * calmDown;
        }
    } else if (ms < land) { // 叩きつけ: 速くなりながら場へ
        const e = between(out, land, ms) ** 2.3;
        pose.x = mix(home.x, start.x, e);
        pose.y = mix(home.y, start.y, e) - Math.sin(Math.PI * e) * unit * 0.05;
        pose.scale = mix(shown, ON_BOARD, e);
        pose.yaw = 180;
        pose.tilt = mix(SHOWN_TILT, 0, e);
        pose.pitch = Math.sin(Math.PI * e) * 12;
    } else {
        const u = ms - land;
        Object.assign(pose, { x: start.x, y: start.y, yaw: 180, tilt: 0, scale: ON_BOARD * (1 - (calm ? 0 : 0.10 * Math.exp(-u / 55) * Math.cos(u / 34))) });
    }
    // 叩きつける前に、いったん手前へ引く
    if (!stays && ms >= wind && ms < land) {
        const pull = Math.sin(Math.PI / 2 * between(wind, out, ms)) * (1 - between(out, out + 90, ms));
        pose.scale += 0.09 * pull;
        pose.y -= unit * 0.035 * pull;
    }
    return pose;
}

const face: React.CSSProperties = { position: 'absolute', inset: 0, borderRadius: 16, overflow: 'hidden', background: '#1a202c' };
const cover: React.CSSProperties = { width: '100%', height: '100%', objectFit: 'cover', display: 'block' };

/**
 * 進化・超進化の演出。玉からの光（EvolveEnergy）を受けたカードが手前（左寄り）へ来て力を溜め、半回転で裏返って光があふれ、盤面へ叩きつけられる。
 * 光は evolveFxRender（WebGL）。描けない端末では、カードの動きと白い光だけになる（長さは同じ）
 */
export const EvolutionAnimation: React.FC<Props> = ({ card, evolvedImageUrl, startX, startY, phase, onPhaseChange, onShake, useSep, playSE, scale, isLightMode = false }) => {
    useCardArtVersion(); // 拡張の絵が読めないと分かったら元の絵で描き直す
    const superEvolve = !!useSep, superEntrance = superEntranceOf(card, useSep), descending = superEntrance === 'DESCENT';
    const width = 360 * scale, height = 480 * scale;
    const [home] = React.useState(() => evolveSpot(scale));
    const root = React.useRef<HTMLDivElement>(null), back = React.useRef<HTMLCanvasElement>(null), front = React.useRef<HTMLCanvasElement>(null);
    const body = React.useRef<HTMLDivElement>(null), before = React.useRef<HTMLDivElement>(null), after = React.useRef<HTMLDivElement>(null), heat = React.useRef<HTMLDivElement>(null);
    const calls = React.useRef({ onPhaseChange, onShake, playSE });
    calls.current = { onPhaseChange, onShake, playSE };
    const leaving = !!superEntrance && (phase === 'ZOOM_OUT' || phase === 'LAND');

    React.useLayoutEffect(() => {
        const calm = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        const start = { x: startX, y: startY }, unit = height * 0.82;
        const box = root.current!.getBoundingClientRect();
        const canDraw = warmEvolveFx();
        const limit = isLightMode ? 450_000 : 1_300_000;
        let density = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(limit / Math.max(1, box.width * box.height)));
        const resize = () => { for (const canvas of [back.current!, front.current!]) { canvas.width = Math.round(box.width * density); canvas.height = Math.round(box.height * density); } };
        if (canDraw) resize();
        const place = (ms: number): Pose => {
            const p = poseAt(ms, start, home, unit, superEvolve, calm, !!superEntrance), turned = p.yaw > 90;
            body.current!.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%) scale(${p.scale}) perspective(${EVOLVE_PERSPECTIVE}px) rotateX(${p.pitch}deg) rotateY(${p.yaw}deg) rotateZ(${p.tilt}deg)`;
            before.current!.style.visibility = turned ? 'hidden' : 'visible';
            after.current!.style.visibility = turned ? 'visible' : 'hidden';
            heat.current!.style.opacity = String(p.heat);
            return p;
        };
        place(-EVOLVE_POUR_MS);
        // 音（きらめきは、裏返る時に消していく）
        const sparkle = new Audio(assetUrl('/se/kirakira.mp3'));
        sparkle.volume = 0.35;
        const fade = { from: 0 };
        const cues: [number, () => void][] = [
            [600, () => { sparkle.play().catch(() => { /* 自動再生が止められた端末では鳴らさない */ }); }],
            [EVOLVE_MS.lift, () => calls.current.playSE?.('magic_charge.mp3', 0.3)],
            [EVOLVE_MS.flip, () => { calls.current.playSE?.('syakin.mp3', 0.8); calls.current.playSE?.('KO.mp3', 0.7); fade.from = performance.now(); }],
            [EVOLVE_MS.edge, () => calls.current.onShake(superEvolve ? 3 : 2)],
            [EVOLVE_MS.out, () => { if (superEntrance) calls.current.playSE?.(descending ? 'descent_god_aja' : 'emerge_yoruka', 0.9); }],
            [EVOLVE_MS.land, () => { if (!superEntrance) calls.current.onShake(superEvolve ? 3 : 2); }],
            // 専用の出方は、DescentFx・ShadowSeaFx が終わりまで受け持つ
            ...PHASES.filter(([at]) => !superEntrance || at <= EVOLVE_MS.out).map(([at, next]) => [at, () => calls.current.onPhaseChange(next)] as [number, () => void]),
        ];
        cues.sort((a, b) => a[0] - b[0]);
        const began = performance.now() + EVOLVE_POUR_MS;
        let frame = 0, last = performance.now(), slow = 0, stopped = false;
        const ring = () => { // 過ぎた時刻の分を、順番に 1 回ずつ
            const ms = performance.now() - began;
            while (!stopped && cues.length && cues[0][0] <= ms) cues.shift()![1]();
            if (fade.from) { const left = 1 - (performance.now() - fade.from) / 300; if (left > 0) sparkle.volume = 0.35 * left; else { sparkle.pause(); fade.from = 0; } }
        };
        const tick = (now: number) => {
            ring();
            if (stopped) return;
            const ms = now - began;
            slow = now - last > 26 ? slow + 1 : Math.max(0, slow - 0.5);
            last = now;
            if (canDraw && slow >= 5 && density > 0.4) { density *= 0.7; slow = 0; resize(); }
            const p = place(ms);
            const at = (q: { x: number; y: number }) => ({ x: (q.x - box.left) * density, y: (q.y - box.top) * density });
            if (canDraw && !(superEntrance && ms >= EVOLVE_MS.out)) {
                drawEvolve(back.current!, front.current!, { ms, ...at(p), home: at(home), land: at(start), landH: height * ON_BOARD * density, unit: unit * density, cardH: height * p.scale * density, zoom: p.scale * density, yaw: p.yaw, pitch: p.pitch, tilt: p.tilt, superEvolve, light: isLightMode });
            }
            frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
        // 裏に回したタブでは描画が止まるので、音と段階は時計でも進める
        const clock = setInterval(ring, 50);
        return () => { stopped = true; cancelAnimationFrame(frame); clearInterval(clock); sparkle.pause(); };
        // 始めた時の位置と設定のまま最後まで続ける
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const evolvedArt = assetUrl(resolveCardArt(evolvedImageUrl || card.imageUrl || ''));
    const size = { width: layout.cardW * scale, height: layout.cardH * scale }, zoom = scale * layout.cardZoom;
    const held = shownScale(superEvolve), from = { x: home.x, y: home.y, width: width * held, height: height * held, tilt: 3 };
    const glow = superEvolve ? '159, 122, 234' : '251, 211, 141';
    return (
        <div ref={root} style={{ position: 'fixed', inset: 0, zIndex: 10000, background: superEntrance && leaving ? 'rgba(0,0,0,0)' : `rgba(0,0,0,${phase === 'LAND' ? 0 : 0.75})`, transition: `background-color ${phase === 'LAND' ? 0.45 : 0.5}s`, pointerEvents: 'none' }}>
            {/* 神の光は描き始めが重いので、白く光っている間に見えない濃さで 1 度描いておく（降臨の途中で引っかからない） */}
            {descending && (phase === 'WHITE_FADE' || phase === 'FLIP') && (
                <div aria-hidden style={{ position: 'absolute', left: startX - size.width / 2, top: startY - size.height / 2, opacity: 0.004 }}>
                    <Card card={superEvolvedLook(card, true)} isOnBoard={true} isLightMode={isLightMode} scale={zoom} style={size} />
                </div>
            )}
            <canvas ref={back} style={{ ...FX_LAYER, display: leaving ? 'none' : undefined }} />
            <div ref={body} style={{ position: 'absolute', left: 0, top: 0, width, height, willChange: 'transform', transformStyle: 'preserve-3d', display: leaving ? 'none' : undefined }}>
                <div ref={before} style={{ ...face, boxShadow: `0 0 ${24 * scale}px rgba(${glow}, 0.5)` }}>
                    <img src={assetUrl(resolveCardArt(card.imageUrl || ''))} alt={card.name} style={cover} />
                </div>
                <div ref={after} style={{ ...face, transform: 'rotateY(180deg)', visibility: 'hidden', boxShadow: `0 0 ${24 * scale}px rgba(${glow}, 0.5)` }}>
                    <img src={evolvedArt} alt={`${card.name} 進化後`} style={cover} />
                </div>
                {/* 力が溜まるほど、絵が光に溶けていく */}
                <div ref={heat} style={{ position: 'absolute', inset: 0, borderRadius: 16, opacity: 0, background: superEvolve ? 'radial-gradient(ellipse, #ffffff 30%, #ecdcff 100%)' : 'radial-gradient(ellipse, #ffffff 30%, #fff0c4 100%)' }} />
            </div>
            <canvas ref={front} style={{ ...FX_LAYER, display: leaving ? 'none' : undefined }} />
            {descending && phase === 'ZOOM_OUT' && (
                <DescentFx
                    from={from}
                    land={{ x: startX, y: startY }}
                    width={size.width}
                    height={size.height}
                    light={isLightMode}
                    art={<img src={evolvedArt} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                    face={<Card card={superEvolvedLook(card, false)} isOnBoard={true} suppressPassives={true} scale={zoom} style={size} />}
                    divineFace={<Card card={superEvolvedLook(card, true)} isOnBoard={true} isLightMode={isLightMode} scale={zoom} style={size} />}
                    onEnd={() => calls.current.onPhaseChange('DONE')}
                />
            )}
            {superEntrance === 'SHADOW_SEA' && phase === 'ZOOM_OUT' && (
                <ShadowSeaFx
                    from={from}
                    land={{ x: startX, y: startY }}
                    width={size.width}
                    height={size.height}
                    light={isLightMode}
                    art={<img src={evolvedArt} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                    face={<Card card={superEvolvedLook(card, false)} isOnBoard={true} suppressPassives={true} scale={zoom} style={size} />}
                    onBurst={() => calls.current.onShake(2)}
                    onEnd={() => calls.current.onPhaseChange('DONE')}
                />
            )}
        </div>
    );
};
