// 対戦の手ごたえ（攻撃・被弾・破片）の時間の配り方と、DOM を直接動かす部分。
// 動きは Web Animations API で内側の要素だけに掛ける（React の描き直しを挟まない・終わると元の姿に戻る）。
// 盤面の状態（エンジン）には触らない。見た目だけ。

/** 重さの 3 段階（1 = 軽い / 2 = 中 / 3 = 重い） */
export type HitTier = 1 | 2 | 3;

const tierOf = (amount: number): HitTier => (amount >= 6 ? 3 : amount >= 3 ? 2 : 1);
/** 攻撃力から、止めの長さ・光の大きさの段階を決める */
export const hitTier = (attackPower: number): HitTier => tierOf(attackPower);
/** ダメージ量から、画面の揺れの段階を決める */
export const shakeTier = (damage: number): HitTier => tierOf(damage);

export interface AttackPlan {
    /** 溜め（少し引いて沈む） */
    windup: number;
    /** 突っ込み（加速） */
    lunge: number;
    /** 当たりの瞬間（= windup + lunge） */
    impact: number;
    /** ヒットストップ（攻撃側と対象を止める） */
    stop: number;
    /** 反撃が当たる瞬間（反撃が無ければ undefined） */
    counterImpact?: number;
    /** 反撃のヒットストップ */
    counterStop: number;
    /** やり取りが終わる瞬間（ここで破壊を見せる） */
    settle: number;
    /** 元の位置へ戻り切るまで */
    total: number;
}

const WINDUP_MS = 150;
const LUNGE_MS = 110;
const STOP_MS: Record<HitTier, number> = { 1: 60, 2: 75, 3: 90 };
const COUNTER_RECOIL_MS = 60; // 反撃の溜め（のけぞりを兼ねる）
const COUNTER_LUNGE_MS = 70;
const COUNTER_STOP_MS = 45;
const RETURN_MS = 260;
/** 攻撃 1 回の演出の上限。これより長い演出は作らない（進行を止めない） */
export const ATTACK_FX_LIMIT_MS = 900;

/** 攻撃 1 回の時間の配り方（ms・攻撃の始まりからの時刻） */
export function planAttack(tier: HitTier, counter: boolean): AttackPlan {
    const impact = WINDUP_MS + LUNGE_MS;
    const stop = STOP_MS[tier];
    const counterImpact = counter ? impact + stop + COUNTER_RECOIL_MS + COUNTER_LUNGE_MS : undefined;
    const settle = counterImpact !== undefined ? counterImpact + COUNTER_STOP_MS : impact + stop;
    return {
        windup: WINDUP_MS, lunge: LUNGE_MS, impact, stop,
        counterImpact, counterStop: counter ? COUNTER_STOP_MS : 0,
        settle, total: settle + RETURN_MS,
    };
}

/** ユーザーの「動きを減らす」設定 */
export const reducedMotion = (): boolean =>
    typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const EASE_SETTLE = 'cubic-bezier(.2,.7,.3,1)';   // 溜めへ入る・元へ戻る（減速）
const EASE_STRIKE = 'cubic-bezier(.6,0,.9,.35)';  // 突っ込む（加速して当たる）
const EASE_RETURN = 'cubic-bezier(.12,.7,.25,1)';

const px = (x: number, y: number) => `${x.toFixed(1)}px ${y.toFixed(1)}px`;
const FILTER_NONE = 'brightness(1) sepia(0) saturate(1) hue-rotate(0deg)';
const FILTER_WHITE = 'brightness(2.8) sepia(0) saturate(0.3) hue-rotate(0deg)';
const FILTER_RED = 'brightness(1.15) sepia(1) saturate(7) hue-rotate(-50deg)';
const FILTER_RED_SOFT = 'brightness(1.05) sepia(0.6) saturate(4) hue-rotate(-50deg)';

// base（performance.now() の時刻）を渡すと、動きの始まりをその時刻にそろえる。
// 画面の描き直しで始まりが 2〜3 コマ遅れても、setTimeout で出す閃光・数字と当たりの瞬間がずれない。
function run(el: HTMLElement | null | undefined, frames: Keyframe[], duration: number, delay = 0, base?: number): Animation | undefined {
    if (!el || typeof el.animate !== 'function' || duration <= 0) return undefined;
    try {
        const animation = el.animate(frames, { duration, delay, fill: 'none' });
        if (base !== undefined) animation.startTime = base;
        return animation;
    } catch {
        return undefined; // 古いブラウザで個別の transform が使えない時は、動かさないだけ
    }
}

// 攻撃中だけ列ごと手前に出す（相手の列が自分の列の下に潜らないように）
const raised = new WeakMap<HTMLElement, { original: string; count: number }>();
export function raiseDuring(el: HTMLElement | null | undefined, zIndex: number, ms: number): void {
    if (!el) return;
    const entry = raised.get(el) ?? { original: el.style.zIndex, count: 0 };
    entry.count++;
    raised.set(el, entry);
    el.style.zIndex = String(zIndex);
    setTimeout(() => {
        entry.count--;
        if (entry.count <= 0) {
            el.style.zIndex = entry.original;
            raised.delete(el);
        }
    }, ms);
}

/**
 * 攻撃側: 溜め → 突っ込み → 止め →（反撃を受ける）→ 戻る。
 * (vx, vy) は当たりの位置までの移動量（px）。unit は画面の倍率。
 */
export function animateLunge(body: HTMLElement | null | undefined, vx: number, vy: number, plan: AttackPlan, unit: number, base?: number): Animation | undefined {
    const calm = reducedMotion();
    const length = Math.hypot(vx, vy) || 1;
    const ux = vx / length;
    const uy = vy / length;
    const travel = calm ? Math.min(length, 26 * unit) : length;
    const back = calm ? 0 : 16 * unit;
    const tilt = calm ? 0 : (ux >= 0 ? 4 : -4);
    const T = plan.total;
    const at = (ms: number) => Math.min(1, ms / T);
    const hit = px(ux * travel, uy * travel);
    const frames: Keyframe[] = [
        { offset: 0, translate: '0px 0px', scale: '1', rotate: '0deg', easing: EASE_SETTLE },
        // 溜めの姿を 2 コマ見せる
        { offset: at(plan.windup * 0.8), translate: px(-ux * back, -uy * back), scale: '0.93', rotate: `${-tilt}deg`, easing: 'linear' },
        { offset: at(plan.windup), translate: px(-ux * back, -uy * back), scale: '0.93', rotate: `${-tilt}deg`, easing: EASE_STRIKE },
        // 当たり → ヒットストップ（同じ姿で止める）
        { offset: at(plan.impact), translate: hit, scale: '1.08', rotate: `${tilt}deg`, easing: 'linear' },
    ];
    if (plan.counterImpact === undefined) {
        frames.push({ offset: at(plan.impact + plan.stop), translate: hit, scale: '1.08', rotate: `${tilt}deg`, easing: EASE_RETURN });
    } else {
        const pressed = px(ux * travel * 0.9, uy * travel * 0.9);
        const knocked = px(ux * (travel * 0.9 - 14 * unit), uy * (travel * 0.9 - 14 * unit));
        frames.push(
            { offset: at(plan.impact + plan.stop), translate: hit, scale: '1.08', rotate: `${tilt}deg`, easing: 'linear' },
            // 反撃が来るまで当たりの位置に残る
            { offset: at(plan.counterImpact - 1), translate: pressed, scale: '1.04', rotate: `${tilt * 0.5}deg`, easing: 'linear' },
            // 反撃を受けて弾かれ、止まる
            { offset: at(plan.counterImpact), translate: knocked, scale: '0.97', rotate: `${-tilt}deg`, easing: 'linear' },
            { offset: at(plan.settle), translate: knocked, scale: '0.97', rotate: `${-tilt}deg`, easing: EASE_RETURN },
        );
    }
    frames.push({ offset: 1, translate: '0px 0px', scale: '1', rotate: '0deg' });
    return run(body, frames, T, 0, base);
}

/** 白い閃光 →（止めの後）赤い点滅。delay は攻撃の始まりからの時刻 */
export function animateFlash(body: HTMLElement | null | undefined, stop: number, delay = 0, base?: number): Animation | undefined {
    if (reducedMotion()) {
        // 点滅させず、色を一度だけ薄く乗せる
        return run(body, [
            { offset: 0, filter: FILTER_RED_SOFT },
            { offset: 1, filter: FILTER_NONE },
        ], stop + 240, delay, base);
    }
    const T = stop + 300;
    const at = (ms: number) => Math.min(1, ms / T);
    return run(body, [
        { offset: 0, filter: FILTER_WHITE, easing: 'linear' },
        { offset: at(stop), filter: FILTER_WHITE, easing: 'steps(1, jump-start)' },
        { offset: at(stop + 70), filter: FILTER_RED, easing: 'steps(1, jump-start)' },
        { offset: at(stop + 130), filter: FILTER_NONE, easing: 'steps(1, jump-start)' },
        { offset: at(stop + 200), filter: FILTER_RED_SOFT, easing: 'ease-out' },
        { offset: 1, filter: FILTER_NONE },
    ], T, delay, base);
}

/**
 * 受けた側（フォロワー）: 止めの間は白く光って動かず、解けた瞬間に押し出されて戻る。
 * (ux, uy) は攻撃が来た向き（単位ベクトル）。plan.counterImpact がある時は、のけぞりを溜めにして突き返す。
 */
export function animateHit(body: HTMLElement | null | undefined, ux: number, uy: number, tier: HitTier, plan: AttackPlan, unit: number, jab = 0, base?: number): void {
    const calm = reducedMotion();
    const push = (calm ? 5 : [14, 22, 32][tier - 1]) * unit;
    const stop = plan.stop;
    animateFlash(body, stop, plan.impact, base);
    if (plan.counterImpact === undefined || jab <= 0) {
        const T = stop + 300;
        const at = (ms: number) => Math.min(1, ms / T);
        run(body, [
            { offset: 0, translate: '0px 0px', scale: '1', easing: 'linear' },
            { offset: at(stop), translate: '0px 0px', scale: '0.96', easing: 'cubic-bezier(0,.8,.2,1)' },
            { offset: at(stop + 55), translate: px(ux * push, uy * push), scale: '0.96', easing: EASE_RETURN },
            { offset: 1, translate: '0px 0px', scale: '1' },
        ], T, plan.impact, base);
        return;
    }
    // 反撃あり: のけぞり（溜め）→ 突き返す → 止め → 戻る
    const reach = calm ? Math.min(jab, 10 * unit) : jab;
    const end = plan.total - plan.impact;
    const at = (ms: number) => Math.min(1, ms / end);
    const counterAt = plan.counterImpact - plan.impact;
    const struck = px(-ux * reach, -uy * reach);
    run(body, [
        { offset: 0, translate: '0px 0px', scale: '1', easing: 'linear' },
        { offset: at(stop), translate: '0px 0px', scale: '0.96', easing: 'cubic-bezier(0,.8,.2,1)' },
        { offset: at(stop + COUNTER_RECOIL_MS), translate: px(ux * push * 0.7, uy * push * 0.7), scale: '0.95', easing: EASE_STRIKE },
        { offset: at(counterAt), translate: struck, scale: '1.06', easing: 'linear' },
        { offset: at(counterAt + plan.counterStop), translate: struck, scale: '1.06', easing: EASE_RETURN },
        { offset: 1, translate: '0px 0px', scale: '1' },
    ], end, plan.impact, base);
}

/**
 * リーダーへの被弾: 顔を赤く点滅・枠と体力の丸を揺らし・数字を弾ませる。
 * frame = リーダーの枠全体 / face = 顔の絵 / hpOrb = 体力の丸 / hpNumber = 中の数字
 */
export function animateLeaderHit(
    parts: { frame?: HTMLElement | null; face?: HTMLElement | null; hpOrb?: HTMLElement | null; hpNumber?: HTMLElement | null },
    tier: HitTier, unit: number,
): void {
    const calm = reducedMotion();
    const amp = (calm ? 2 : [5, 9, 14][tier - 1]) * unit;
    const duration = [260, 340, 420][tier - 1];
    // 減衰する揺れ（毎コマ乱数にしない。向きを交互にして振れ幅を落とす）
    const swings = [1, -0.85, 0.65, -0.45, 0.3, -0.15, 0];
    const shake = (scaleY: number): Keyframe[] => [
        { offset: 0, translate: '0px 0px' },
        ...swings.map((s, i) => ({
            offset: (i + 1) / swings.length,
            translate: px(s * amp, -s * amp * scaleY),
            easing: 'ease-out',
        })),
    ];
    run(parts.frame, shake(0.35), duration);
    run(parts.hpOrb, shake(-0.8).map(f => ({ ...f })), duration + 60);
    animateFlash(parts.face, calm ? 0 : 50);
    // 数字は大きく弾んで（行き過ぎて）から落ち着く
    run(parts.hpNumber, calm ? [
        { offset: 0, scale: '1.2' },
        { offset: 1, scale: '1' },
    ] : [
        { offset: 0, scale: '1', easing: 'cubic-bezier(.2,1.4,.4,1)' },
        { offset: 0.18, scale: String(1.5 + tier * 0.15), easing: 'ease-in-out' },
        { offset: 0.45, scale: '0.9', easing: 'ease-in-out' },
        { offset: 0.7, scale: '1.12', easing: 'ease-out' },
        { offset: 1, scale: '1' },
    ], 420);
}

// ---- 破壊の破片 ----

export interface Shard {
    /** カードの左上を (0,0)・右下を (100,100) とした多角形 */
    points: [number, number][];
    /** 重心（飛ぶ向きと回転の中心に使う） */
    cx: number;
    cy: number;
}

// 種から決まる乱数（同じカードは描き直しても同じ割れ方にする）
function seeded(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// 外周を 0〜4 でたどる（0 = 左上から時計回り）
function onEdge(t: number): [number, number] {
    const u = ((t % 4) + 4) % 4;
    const side = Math.floor(u);
    const f = (u - side) * 100;
    if (side === 0) return [f, 0];
    if (side === 1) return [100, f];
    if (side === 2) return [100 - f, 100];
    return [0, 100 - f];
}

/** カードを、中ほどの 1 点から外周へ走るひびで count 枚に割る */
export function shardPolygons(count: number, seed: number): Shard[] {
    const random = seeded(seed);
    const center: [number, number] = [42 + random() * 16, 38 + random() * 18];
    const first = random() * 4;
    const cuts = Array.from({ length: count }, (_, i) => first + (i + (random() - 0.5) * 0.5) * (4 / count));
    cuts.push(cuts[0] + 4);
    const shards: Shard[] = [];
    for (let i = 0; i < count; i++) {
        const from = cuts[i];
        const to = cuts[i + 1];
        const points: [number, number][] = [center, onEdge(from)];
        // 間にある角も頂点に入れる
        for (let corner = Math.floor(from) + 1; corner < to; corner++) points.push(onEdge(corner));
        points.push(onEdge(to));
        const cx = points.reduce((sum, p) => sum + p[0], 0) / points.length;
        const cy = points.reduce((sum, p) => sum + p[1], 0) / points.length;
        shards.push({ points, cx, cy });
    }
    return shards;
}

/** 幅 w・高さ h のカードを、直線（真ん中からのずれ offset と傾き angle。右へ行くほど上がる）で切り分ける。形は % で返す */
export function cutPieces(w: number, h: number, lines: readonly { angle: number; offset: number }[]): Shard[] {
    let pieces: [number, number][][] = [[[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]];
    for (const { angle, offset } of lines) {
        // 切り口の上側が正
        const side = ([x, y]: [number, number]) => -x * Math.sin(angle) - y * Math.cos(angle) - offset;
        pieces = pieces.flatMap(points => [1, -1].map(sign => points.flatMap((p, i) => {
            const q = points[(i + 1) % points.length], a = side(p) * sign, b = side(q) * sign;
            const out: [number, number][] = a >= 0 ? [p] : [];
            if (a * b < 0) { const t = a / (a - b); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
            return out;
        })).filter(part => part.length >= 3));
    }
    return pieces.map(part => {
        const points = part.map(([x, y]) => [(x / w + 0.5) * 100, (y / h + 0.5) * 100] as [number, number]);
        return { points, cx: points.reduce((sum, p) => sum + p[0], 0) / points.length, cy: points.reduce((sum, p) => sum + p[1], 0) / points.length };
    });
}

// ---- ダメージ数字の 5 段階（v2/battle-ux §2-7）。既存の 3 段階 HitTier/hitTier/shakeTier は維持する ----
export type DamageKind = 'damage' | 'heal' | 'zero';
export type DamageTier = 1 | 2 | 3 | 4 | 5;

export interface DamageTierSpec {
    tier: DamageTier;
    min: number;
    px: number;
    stopMs: number;
    holdMs: number;
    shakePx: number;
    shakeMs: number;
    ring: boolean;
    whiteout: boolean;
}

export const DAMAGE_TIERS: readonly DamageTierSpec[] = [
    { tier: 1, min: 1,  px: 50,  stopMs: 50,  holdMs: 570, shakePx: 0,  shakeMs: 0,   ring: false, whiteout: false },
    { tier: 2, min: 3,  px: 62,  stopMs: 70,  holdMs: 590, shakePx: 4,  shakeMs: 160, ring: false, whiteout: false },
    { tier: 3, min: 5,  px: 78,  stopMs: 90,  holdMs: 610, shakePx: 7,  shakeMs: 230, ring: false, whiteout: false },
    { tier: 4, min: 8,  px: 98,  stopMs: 110, holdMs: 630, shakePx: 11, shakeMs: 300, ring: true,  whiteout: false },
    { tier: 5, min: 12, px: 122, stopMs: 130, holdMs: 650, shakePx: 16, shakeMs: 380, ring: true,  whiteout: true  },
];

export const DAMAGE_SLAM_IN_MS = 90;
export const DAMAGE_SETTLE_MS = 60;
export const DAMAGE_FADE_OUT_MS = 240;

export const damageTier = (amount: number): DamageTier =>
    amount >= 12 ? 5 : amount >= 8 ? 4 : amount >= 5 ? 3 : amount >= 3 ? 2 : 1;

export const damageTierSpec = (amount: number): DamageTierSpec =>
    DAMAGE_TIERS[damageTier(amount) - 1];

/** 揺れの段階（リーダー被弾は +1 段・上限 5。0 以下は揺らさない） */
export const damageShakeTier = (amount: number, isLeader: boolean): 0 | DamageTier => {
    if (amount <= 0) return 0;
    const boosted = Math.min(5, damageTier(amount) + (isLeader ? 1 : 0)) as DamageTier;
    return DAMAGE_TIERS[boosted - 1].shakePx > 0 ? boosted : 0;
};

/** 画面倍率（1600×900 時に scale=1.25）に応じた文字サイズ。スマホ横でも 24px 未満にしない */
export const damageFontPx = (amount: number, scale: number, kind: DamageKind = 'damage'): number => {
    const basePx = kind === 'damage' ? damageTierSpec(amount).px : DAMAGE_TIERS[1].px;
    return Math.max(24, Math.round(basePx * (scale / 1.25)));
};
