// 切り札の登場演出を描く（WebGL）。画面いっぱいの絵を、現れるカードの裏と手前の 2 枚に分けて描く。
// 流れ（出し始めからの ms）: 手札から手前へ（0〜DISSOLVE）→ カードがほどけて消え、画面全体に演出がかかる
// → 現れる場所に演出が起きてカードを隠す → 演出が消えると、そこにカードがある
// カードの動きは EntranceFx.tsx の CSS、時刻はここの値を使う。

import { SHARD_ATTRS, SHARD_FS, SHARD_STRIDE, SHARD_VS, buildShards } from './crestShards.ts';

export type EntranceTheme = 'SENKA' | 'AJA' | 'GOD_AJA' | 'YORUKA' | 'TSUBUMARU' | 'SOUSHIPPU' | 'MASASAN' | 'YURI_NT' | 'RUIYU';

/**
 * DESCENT = 〈ゴッド〉あじゃの超進化の降臨（DescentFx.tsx）, SHADOW_SEA = yoRuka の超進化。影の海から上がってくる（ShadowSeaFx.tsx）,
 * DARK_CUT / SPACE_CUT = yoRuka の効果の破壊。闇の一太刀と、次元斬（CutFx.tsx）
 */
export type ScreenFxTheme = EntranceTheme | 'DESCENT' | 'SHADOW_SEA' | CutTheme;
export type CutTheme = 'DARK_CUT' | 'SPACE_CUT';

/** 登場演出のあるカード（元のカードの id） */
export const ENTRANCES: Readonly<Record<string, EntranceTheme>> = {
    c_senka_knuckler: 'SENKA',
    c_tenmuho_senka: 'SENKA',
    c_azya: 'AJA',
    c_god_aja: 'GOD_AJA',
    c_yoruka: 'YORUKA',
    c_tsubumaru_human: 'TSUBUMARU',
    c_tsubumaru_ao: 'TSUBUMARU',
    c_soushippu: 'SOUSHIPPU',
    c_masasan: 'MASASAN',
    c_yuri_nt: 'YURI_NT',
    c_ruiyu: 'RUIYU',
};
export const entranceOf = (card: { id: string; defId?: string } | null | undefined): EntranceTheme | undefined =>
    card ? ENTRANCES[card.defId ?? card.id] : undefined;

/** 手前に来たカードが、ほどけて消え始める時刻 */
export const ENTRANCE_DISSOLVE_MS = 600;
/** 降臨: 消えた後に天の光が差し始める時刻と、足が着く時刻 */
export const DESCENT_LIGHT_MS = 300;
export const DESCENT_LAND_MS = 2500;
/** まささん: モアイが落ち始める時刻と、盤面に突き刺さる時刻（爆発は ENTRANCE_TIME の burst） */
export const MOAI_FALL_MS = 1000;
export const MOAI_LAND_MS = 1420;
/** ルイ・ユー: 狐火が 1 つずつ灯る時刻と、刻印が浮き上がり始める時刻（大きな狐火は burst、弾けるのは clear） */
export const FOX_LIT_MS = [700, 890, 1080] as const;
export const FOX_SEAL_MS = 1180;
/** 影の海（盤面を真上から見た水面）: 海が広がり始める時刻、水の下に姿が見え始める時刻、水面を割ってから盤面に落ち着くまでの長さ */
export const SEA_FLOOD_MS = 250;
export const SEA_SHOW_MS = 950;
export const SEA_RISE_MS = 820;
/** 影の海のカードの大きさ（1 = 場のカード）。真上から見ているので、深い所ほど小さく、水面を割ると手前へ跳ねて盤面に落ち着く。ms は出し始めから */
export const seaScale = (ms: number): number => {
    const { burst } = ENTRANCE_TIME.SHADOW_SEA, u = Math.min(1, Math.max(0, (ms - burst) / SEA_RISE_MS));
    if (u <= 0) return 0.66 + 0.26 * Math.pow(Math.min(1, Math.max(0, (ms - SEA_SHOW_MS) / (burst - SEA_SHOW_MS))), 2);
    const up = 1 - Math.pow(1 - Math.min(1, u / 0.34), 3), down = Math.min(1, Math.max(0, (u - 0.34) / 0.66));
    return 0.92 + 0.26 * up - 0.18 * down * down * (3 - 2 * down);
};
/** 切り始めてから、斬られたカードが割れるまで（この時刻に効果を解決する）。太刀筋が残る「間」を含む */
export const CUT_SPLIT_MS: Readonly<Record<CutTheme, number>> = { DARK_CUT: 700, SPACE_CUT: 1100 };
/** 闇の一太刀の傾き（右へ行くほど上がる。ラジアン）。割れるカードの切り口も同じ向き */
export const CUT_ANGLE = 0.48;
/** カードごとの時刻（出し始めからの ms）。burst = 山場, show = 演出の下にカードを置く（まだ隠れている）, clear = 晴れ始める, end = 終わり, rest = 晴れた後も残る飾りの終わり（盞華とあじゃの家紋） */
export const ENTRANCE_TIME: Readonly<Record<ScreenFxTheme, { burst: number; show: number; clear: number; end: number; rest?: number }>> = {
    SENKA: { burst: 1300, show: 1450, clear: 1880, end: 2420, rest: 3080 },
    AJA: { burst: 1450, show: 1460, clear: 1600, end: 2450, rest: 3180 },
    GOD_AJA: { burst: 1450, show: 1460, clear: 1600, end: 2500 },
    YORUKA: { burst: 1300, show: 2080, clear: 2120, end: 2680 },
    TSUBUMARU: { burst: 1450, show: 1460, clear: 1600, end: 2450 },
    SOUSHIPPU: { burst: 1450, show: 1460, clear: 1600, end: 2400 },
    MASASAN: { burst: 1680, show: 1780, clear: 2200, end: 2950 },
    YURI_NT: { burst: 1120, show: 1350, clear: 2060, end: 2750 },
    RUIYU: { burst: 1760, show: 2050, clear: 2360, end: 3000 },
    DESCENT: { burst: 3150, show: 0, clear: 3250, end: 3850 },
    SHADOW_SEA: { burst: 1450, show: 1450, clear: 2550, end: 3200 },
    DARK_CUT: { burst: 380, show: 0, clear: 760, end: 1300 },
    SPACE_CUT: { burst: 1100, show: 0, clear: 1250, end: 1950 },
};

/** 揺れの強さ（1〜3）。つぶまると神は静かに着く */
export const ENTRANCE_SHAKE: Readonly<Record<EntranceTheme, 0 | 1 | 2 | 3>> = { SENKA: 3, AJA: 2, GOD_AJA: 1, YORUKA: 2, TSUBUMARU: 0, SOUSHIPPU: 2, MASASAN: 3, YURI_NT: 1, RUIYU: 2 };
export const entranceSe = (theme: EntranceTheme): string => `entrance_${theme.toLowerCase()}`;

export const HEAD = `
precision highp float;
uniform float uT, uSeed, uFront, uH;  // 秒, 乱数, 0 = 裏 / 1 = 手前, カードの高さ（画素）
uniform vec2 uRes, uPos, uPos2;       // 画面の大きさ, 現れる場所（下が 0 の画素）, 斬る相手の 2 枚目
uniform float B, CLR, END;            // 山場, 晴れ始め, 終わり（秒）
uniform float D0, uCard;              // 画面の演出が始まる時刻, 影の海のカードの大きさ
const float TOUCH = ${(DESCENT_LAND_MS / 1000).toFixed(3)}, CUTANG = ${CUT_ANGLE.toFixed(3)};
`;

export const LIB = `${HEAD}
const vec2 CARD = vec2(0.372, 0.5);
const float TAU = 6.2831853;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.7; a *= 0.5; } return v / 0.9375; }
float ring2(float x, float per) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(hash(vec2(mod(i, per), 7.0 + uSeed)), hash(vec2(mod(i + 1.0, per), 7.0 + uSeed)), f); }
float box(vec2 p, vec2 h, float c) { vec2 q = abs(p) - h + c; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - c; }
float seg(vec2 p, vec2 a, vec2 b) { vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0.0, 1.0)); }
float line(float d, float w) { return smoothstep(w, 0.0, abs(d)) + 0.35 * exp(-abs(d) / (w * 3.5)); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float ang(vec2 p) { return atan(p.y, p.x) / TAU + 0.5; }
// カードを包んで噴き上がる炎。x = 熱さ（0〜1）, y = 煙, z = 根元の白さ
vec3 flame(vec2 p, float u, float tall) {
  float rise = 1.0 - exp(-u * 17.0), y = p.y + 0.56;
  float sway = (fbm(vec2(y * 1.1 - uT * 2.4, uSeed)) - 0.5) * 0.36 * smoothstep(0.3, 1.6, y);
  float wide = mix(0.80, 0.44, smoothstep(0.3, 2.0, y)) * (0.72 + 0.28 * exp(-u * 2.4));
  float x = (p.x + sway) / wide;
  vec2 n = vec2((p.x + sway) * 3.1, y * 1.05 - uT * 4.6);
  vec2 warp = vec2(fbm(n * 0.9 + uSeed), fbm(n * 0.9 + uSeed + 7.3)) - 0.5;
  float f = fbm(n + warp * 2.2);
  float ridge = 1.0 - abs(2.0 * fbm(n * vec2(1.5, 0.75) + warp * 3.0 + 11.0) - 1.0) * 2.6;
  float top = (1.55 + 1.35 * noise(vec2((p.x + sway) * 7.5 + uSeed * 3.0, y * 1.2 - uT * 3.2))) * rise * tall;
  float body = (1.0 - smoothstep(0.20, 1.10, abs(x) + (f - 0.48) * 1.7)) * smoothstep(top, top * 0.62, y) * smoothstep(-0.16, 0.10, y - 0.16 * x * x + (f - 0.48) * 0.35);
  float eat = smoothstep(0.26, 1.0, u);
  float heat = clamp(body * (0.62 + 0.42 * exp(-u * 3.5) + 0.95 * max(ridge, 0.0) * (0.45 + f)) - eat * (1.0 - f * 0.9) * 0.90, 0.0, 1.0);
  heat *= 0.72 + 0.34 * clamp(ridge, 0.0, 1.0);
  return vec3(heat, smoothstep(0.0, 0.35, body * (1.0 - eat * 0.8) * (0.5 + f)), exp(-u * 4.5) * (1.0 - smoothstep(0.0, 1.1, y)) + 0.25 * exp(-u * 9.0));
}
vec3 pal(vec3 h, vec3 c0, vec3 c1, vec3 c2, vec3 c3) {
  vec3 c = mix(c0, c1, smoothstep(0.06, 0.44, h.x));
  c = mix(c, c2, smoothstep(0.44, 0.84, h.x));
  return mix(c, c3, smoothstep(0.55, 1.0, h.x) * clamp(h.z * 1.3, 0.0, 1.0));
}
// 現れたカードの外だけ 1（山場の光が引いたら、カードの上には描かない）
float outside(vec2 p, float u) { return mix(1.0, smoothstep(-0.02, 0.03, box(p, CARD, 0.05)), smoothstep(0.06, 0.30, u)); }
// 角度で一周してつながる雑音（x = 0〜1 の角度 × per）
float pnoise(vec2 x, float per) { vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); float a = mod(i.x, per), b = mod(i.x + 1.0, per); return mix(mix(hash(vec2(a, i.y)), hash(vec2(b, i.y)), f.x), mix(hash(vec2(a, i.y + 1.0)), hash(vec2(b, i.y + 1.0)), f.x), f.y); }
// しぶき: 真上から見た、外へ飛び散る雫。角度で n 個に分けて 1 つずつ。x = 濃さ, y = 光
vec2 drops(float r, float th, float u, float n, float reach, float seed) {
  float s = th * n, id = floor(s), h1 = hash(vec2(id, seed)), h2 = hash(vec2(id, seed + 2.0)), h3 = hash(vec2(id, seed + 5.0)), L = (u - 0.05 * h3) / (0.40 + 0.34 * h1);
  if (L <= 0.0 || L >= 1.0 || h3 > 0.80) return vec2(0.0);
  float at_ = 0.42 + reach * (0.25 + 0.75 * h1) * (1.0 - pow(1.0 - L, 2.4)), x = (fract(s) - 0.5 - 0.5 * (h2 - 0.5)) * TAU / n * at_, w = (0.022 + 0.060 * h2 * h2) * min(L * 9.0, 1.0) * pow(1.0 - L, 0.45);
  vec2 q = vec2(x, (r - at_) / (1.0 + 2.6 * pow(1.0 - L, 2.0))) / max(w, 0.001); float d = length(q) - 1.0;   // 速い間は外向きに伸びる
  return vec2(smoothstep(0.25, -0.25, d), exp(-dot(q - vec2(-0.25, 0.35), q - vec2(-0.25, 0.35)) * 3.5));
}
// 角度で一周してつながる、細かい雑音
float ringFbm(vec2 x, float per) { return pnoise(x, per) * 0.56 + pnoise(x * vec2(2.0, 2.1) + vec2(0.0, 3.7), per * 2.0) * 0.28 + pnoise(x * vec2(4.0, 4.3) + vec2(0.0, 8.1), per * 4.0) * 0.16; }
// 盤面は真上から見ている。高さ = 手前（画面の上ではない）。盤面から手前へ立つ半径 r の筒をのぞき込む時の、筒の壁の場所。
// x = 近さ（1 = 盤面, 大きいほど手前 = 画面では外側）, y = 壁の角度（0〜1）。画面の端にあるほど、手前は外へ傾く
vec2 bore(vec2 p, float r) {
  vec2 c = (0.5 * uRes - uPos) / uH; c *= min(1.0, 0.27 * r / max(length(c), 0.001)); vec2 m = p - c; float a = dot(c, c) - r * r, b = dot(m, c);
  float k = (-b - sqrt(max(b * b - a * dot(m, m), 0.0))) / a; return vec2(k, ang(p - c * (1.0 - k)));
}
float shock(float d, float u, float r0, float r1, float speed) {
  if (u <= 0.0) return 0.0;
  float R = r0 + r1 * (1.0 - exp(-u * speed)), w = 0.16 * exp(-u * 3.0) + 0.02;
  return smoothstep(w, 0.0, abs(d - R)) * exp(-u * 3.2);
}
// 光の魔法陣（sides 角形の星）
float seal(vec2 q, float open, float sides, float step_, float spin) {
  float r = length(q), g = 0.0;
  float sweep = smoothstep(0.0, 0.06, open * 1.08 - fract(ang(q) + 0.25));
  g += (line(r - 0.95, 0.016) + line(r - 0.82, 0.009)) * sweep;
  float an = ang(rot(spin) * q);
  g += smoothstep(0.10, 0.0, abs(fract(an * 24.0) - 0.5) - 0.12) * smoothstep(0.045, 0.02, abs(r - 0.885)) * 0.6 * sweep;
  vec2 b = rot(-spin * 1.4) * q; float s = 9.0;
  for (int i = 0; i < 8; i++) {
    if (float(i) >= sides) break;
    float t0 = float(i) * TAU / sides, t1 = t0 + step_ * TAU / sides;
    s = min(s, seg(b, 0.80 * vec2(cos(t0), sin(t0)), 0.80 * vec2(cos(t1), sin(t1))));
  }
  g += line(s, 0.011) * smoothstep(0.35, 0.9, open);
  g += line(r - 0.42, 0.011) * smoothstep(0.3, 0.7, open);
  return g;
}
float fieldEnv() { return smoothstep(D0, D0 + 0.38, uT) * (1.0 - smoothstep(CLR, END - 0.1, uT)); }
float closeEnv() { return smoothstep(0.95, B, uT); }
`;

const QUAD_VS = 'attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }';
/** それぞれの絵: paint(s = 画面の真ん中が原点・高さ 1, p = 現れる場所が原点・カードの高さ 1, u = BURST からの秒, col に光, tint と dark に画面の色と濃さ) */
const MAIN = `
void main() {
  vec2 s = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y, p = (gl_FragCoord.xy - uPos) / uH;
  vec3 col = vec3(0.0), tint = vec3(0.0); float dark = 0.0;
  paint(s, p, uT - B, col, tint, dark);
  if (uFront < 0.5) dark = max(dark, step(0.5, D0) * 0.45 * smoothstep(0.0, 0.18, uT) * (1.0 - smoothstep(D0, D0 + 0.5, uT)));
  float out_ = 1.0 - smoothstep(END - 0.3, END, uT); col *= out_; dark *= out_;
  col = 1.0 - exp(-max(col, 0.0) * 1.3);
  vec3 c = tint * dark * (1.0 - max(col.r, max(col.g, col.b))) + col;
  float al = clamp(max(dark, max(c.r, max(c.g, c.b))), 0.0, 1.0);
  gl_FragColor = vec4(min(c, vec3(al)), al);
#ifdef OVER
  vec4 top_ = OVER(p); gl_FragColor = top_ + gl_FragColor * (1.0 - top_.a);
#endif
}`;

const PAINT: Record<ScreenFxTheme, string> = {
    // 盞華: 夕焼けに紅葉が舞い、カードの場所から大きな火柱が上がる。火柱が消えるとカードがある
    SENKA: `
#define OVER crest
uniform sampler2D uCrest;   // 天下布舞の家紋。R くっきり G 少しぼかし B 大きくぼかし
// 火柱が開くのと一緒に、家紋がふわっと開いて止まる（初めが速く、なめらかに止まる。カードより一回り大きい）。その場で左下から、紙のように燃えて消える
vec4 crest(vec2 p) {
  float t = uT - CLR + 0.02, L = 1.22; if (uFront < 0.5 || t < 0.0 || t > L) return vec4(0.0);
  float R = 0.64 - 0.20 * exp(-t * 6.5), seen = smoothstep(0.0, 0.20, t);
  vec2 q = p / R, uv = q * 0.3516 + 0.5; if (abs(uv.x - 0.5) > 0.5 || abs(uv.y - 0.5) > 0.5) return vec4(0.0);
  vec3 m = texture2D(uCrest, uv).rgb; float shape = mix(m.g, m.r, smoothstep(0.0, 0.30, t));
  // 焼けていく順番。左下の縁から火が付き、むらのある線で進む
  float n = fbm(q * 1.9 + uSeed) * 0.50 + fbm(q * 5.5 + 3.0) * 0.20 + 0.34 * length(q - vec2(-0.62, -0.70)) - 0.05 * sin(uT * 30.0) * noise(q * 9.0);
  float left = n - mix(0.10, 1.22, smoothstep(0.42, 0.96 * L, t)), keep = smoothstep(0.0, 0.04, left), on = smoothstep(0.42, 0.56, t);
  float fire = exp(-abs(left) * 20.0), glow = exp(-abs(left) * 6.5), burnt = smoothstep(0.22, 0.04, left) * keep;
  float a = shape * keep * seen * 0.53 * (0.80 + 0.35 * fbm(q * 1.7 + vec2(0.0, -uT * 0.9)));
  vec3 c = mix(mix(vec3(1.0, 0.97, 0.88), vec3(1.0, 0.84, 0.56), fbm(q * 2.2 + 5.0)), vec3(0.16, 0.05, 0.02), burnt * on);
  float shade = smoothstep(0.08, 0.55, m.b) * keep * smoothstep(0.10, 0.42, t) * 0.52, out2 = 1.0 - smoothstep(0.88 * L, L, t);   // 明るい絵の上でも読めるように、下に淡い影
  vec3 lit = (vec3(1.0, 0.72, 0.30) * fire * 1.7 + vec3(1.0, 0.26, 0.03) * glow * 0.75) * max(shape, m.b * 0.75) * on * out2;
  lit += vec3(1.0, 0.62, 0.22) * max(m.g - m.r * 0.7, 0.0) * keep * seen * 0.35;   // ふちの淡い光
  // 焼けた所から、手前（外）へ舞う火の粉
  vec2 sp = q * 7.5 / (0.75 + 0.75 * t), id = floor(sp); float h = hash(id + 9.0), behind = smoothstep(0.02, -0.06, left) * smoothstep(-0.50, -0.06, left);
  lit += vec3(1.0, 0.48, 0.12) * smoothstep(0.05 + 0.13 * hash(id + 2.0), 0.01, length(fract(sp) - 0.5 - 0.72 * (vec2(hash(id + 6.0), hash(id + 4.0)) - 0.5))) * step(0.55, h) * behind * smoothstep(0.0, 0.25, m.b) * on * out2 * 1.8;
  float al = a + shade * (1.0 - a); lit = 1.0 - exp(-lit);
  return vec4(min(c * a + lit, vec3(1.0)), clamp(max(al, max(lit.r, max(lit.g, lit.b))), 0.0, 1.0));
}
const vec3 C0 = vec3(0.30, 0.02, 0.0), C1 = vec3(0.92, 0.13, 0.02), C2 = vec3(1.0, 0.50, 0.07), C3 = vec3(1.0, 0.93, 0.66);
// 手前へ噴き上がる火柱を真上から見る。x = 熱さ, y = 体（不透明さ）。炎は中心から外（手前）へ流れる
vec2 pillar(vec2 p, float u, float wide, float seed) {
  vec2 w = bore(p, wide); float d = length(p), gone = smoothstep(CLR - B, CLR - B + 0.52, u), lk = log(max(w.x, 0.03)), top = log(1.0 + 4.4 * (1.0 - exp(-u * 5.0)) * (1.0 + 0.5 * exp(-u * 8.0)));
  vec2 n = vec2(w.y * 9.0 + seed + lk * 0.5, lk * 2.1 - uT * 4.4); float q1 = ringFbm(n, 9.0), f = ringFbm(n * vec2(1.0, 1.25) + vec2(1.3 * (q1 - 0.5), 3.0 * (q1 - 0.5)) + vec2(0.0, 5.0), 9.0);
  vec2 cn = p * 2.6 + vec2(uT * 1.1, -uT * 0.8) + seed; float cf = fbm(cn + (fbm(cn * 1.3 - uT * 2.0) - 0.5) * 2.4), near = smoothstep(0.75, 0.25, d); f = mix(f, cf, near);
  float lick = pnoise(vec2(w.y * 17.0 + seed, lk * 1.2 - uT * 5.5), 17.0), edge = lk / max(top, 0.05) + (f - 0.5) * 1.15 + (lick - 0.5) * 0.75;
  float body = smoothstep(1.02, 0.86, edge) * smoothstep(1.22, 0.92, lk / max(top, 0.05)), hole = 5.2 * pow(gone, 1.35); body *= smoothstep(hole - 0.25, hole + 0.35, d + (f - 0.5) * 2.2 * step(0.001, gone) + (1.0 - step(0.001, gone)));
  float strand = 1.0 - abs(2.0 * ringFbm(vec2(w.y * 14.0 + seed * 2.0, lk * 1.3 - uT * 5.0) + (f - 0.5) * 2.0, 14.0) - 1.0) * 2.2; strand = mix(strand, 0.8, near);
  float heat = (1.0 - smoothstep(-0.1, 1.05, edge)) * 0.95 + 0.42 * clamp(strand, 0.0, 1.0) * (0.35 + f) + 0.30 * (f - 0.5);
  return vec2(clamp(heat - gone * 0.45, 0.0, 1.0), body);
}
void paint(vec2 s, vec2 p, float u, inout vec3 col, inout vec3 tint, inout float dark) {
  float e = fieldEnv(), d = length(p), on = step(0.0, u), k = smoothstep(0.95, B, uT), gone = smoothstep(CLR - 0.05, END - 0.15, uT);
  if (uFront < 0.5) {
    // 夕焼けの色に染まる
    tint = mix(vec3(0.20, 0.035, 0.015), vec3(0.085, 0.012, 0.035), smoothstep(-0.4, 0.5, s.y)); dark = 0.74 * e;
    float haze = fbm(vec2(s.x * 1.5 - uT * 0.35, s.y * 3.4)); col += mix(vec3(0.55, 0.10, 0.02), vec3(0.95, 0.42, 0.10), haze) * smoothstep(0.35, 0.8, haze) * (0.35 + 0.65 * smoothstep(0.15, 0.75, length(s * vec2(0.6, 1.0)))) * 0.50 * e;
    // 足元が熱くなっていく
    float gl = exp(-d * d * 1.6);
    col += vec3(1.0, 0.36, 0.05) * gl * k * k * (1.0 - on) * (0.8 + 0.3 * sin(uT * 60.0));
    float em = ringFbm(vec2(ang(p) * 12.0, log(d + 0.15) * 1.8 - uT * 4.0), 12.0), area = exp(-d * d * 2.0), hot = clamp((em * 1.5 - 0.35) * area * (0.5 + k), 0.0, 1.0); col += pal(vec3(hot, 0.0, hot), C0, C1, C2, C3) * hot * 2.0 * k * (1.0 - on);
    if (u > 0.0) {
      // 火柱の照り返しと、広がる火の輪
      col += vec3(1.0, 0.34, 0.05) * (0.85 * exp(-d * 0.45) + 0.18) * (1.0 - gone) * (0.85 + 0.15 * noise(vec2(uT * 22.0, 1.0)));
      // 広がる熱の波（線にせず、炎の帯で）
      float a = ang(p), R = 0.6 + 3.6 * (1.0 - exp(-u * 4.2)), fl = pnoise(vec2(a * 34.0, d * 2.2 - uT * 9.0), 34.0), band = smoothstep(1.5, 0.3, R - d) * smoothstep(R + 0.15, R - 0.85, d + (fl - 0.5) * 1.3);
      col += mix(C1, C2, fl) * band * fl * exp(-u * 4.2) * 1.7;
      vec2 q = pillar(p, u, 0.84, 5.0); col += pal(vec3(q.x * 0.72, 0.0, 0.0), C0, C1, C2, C3) * q.y * 1.1;
    }
  } else if (u > 0.0) {
    vec2 q = pillar(p, u, 0.62, 0.0); vec3 c = pal(vec3(q.x, 0.0, 1.0), C0, C1, C2, C3);
    tint = c; dark = q.y; col += c * q.y * 0.55 * smoothstep(0.35, 0.9, q.x);
    col += vec3(1.0, 0.85, 0.55) * exp(-u * 24.0) * 1.3 * smoothstep(1.6, 0.0, d);
  }
}`,
    // まささん: 火山の空になり、モアイの影が広がる。モアイが突き刺さって盤面が割れ、一拍おいて大爆発。煙が晴れるとカードがある
    // （モアイと破片の絵は EntranceFx.tsx。爆発は連番の絵 uBlast: 左 = 火の玉, 右 = 真上から見た爆風。R 陰影 G 炎 B 形）
    MASASAN: `
uniform sampler2D uBlast;
const float LAND = ${(MOAI_LAND_MS / 1000).toFixed(3)}, FALL = ${(MOAI_FALL_MS / 1000).toFixed(3)};
vec3 cell(vec2 q, float f, float side) { f = clamp(f, 0.0, 31.0); vec2 c = vec2(mod(f, 8.0) + side * 8.0, 3.0 - floor(f / 8.0)); return texture2D(uBlast, (c + clamp(q, 0.008, 0.992)) / vec2(16.0, 4.0)).rgb; }
vec3 blast(vec2 q, float f, float side) { if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) return vec3(0.0); float a = floor(f); return mix(cell(q, a, side), cell(q, a + 1.0, side), f - a); }
// 段の塗り（出だし）→ なめらか（後半）
float steps(float x, float n, float soft) { float y = x * n, i = floor(y), f = y - i; return mix((i + smoothstep(0.42, 0.58, f)) / n, x, soft); }
vec3 fire(float h, float shade, float soft) {
  h = steps(clamp(h, 0.0, 1.0), 4.0, soft); shade = steps(clamp(shade, 0.0, 1.0), 3.0, soft);
  vec3 smoke = mix(vec3(0.045, 0.030, 0.030), vec3(0.42, 0.32, 0.28), shade);
  vec3 c = mix(vec3(0.42, 0.035, 0.01), vec3(1.0, 0.27, 0.02), smoothstep(0.10, 0.38, h)); c = mix(c, vec3(1.0, 0.66, 0.12), smoothstep(0.38, 0.66, h)); c = mix(c, vec3(1.0, 0.96, 0.72), smoothstep(0.66, 0.92, h));
  return mix(smoke, c, smoothstep(0.04, 0.22, h));
}
// 盤面のひび。x = 割れ目, y = まわりの熱
vec2 cracks(vec2 p, float grow) {
  float d = length(p), g = 0.0, w = 0.0;
  for (int i = 0; i < 9; i++) { float n = float(i), a0 = (n + 0.5 * hash(vec2(n, 4.0))) / 9.0 * TAU, L = (1.5 + 2.1 * hash(vec2(n, 8.0))) * grow; vec2 dir = vec2(cos(a0), sin(a0)); float al = dot(p, dir), sd = dot(p, vec2(-dir.y, dir.x));
    float k = al * 1.9 + n * 1.3, zig = mix(hash(vec2(floor(k), n)), hash(vec2(floor(k) + 1.0, n)), fract(k)) - 0.5; sd += zig * 0.62 * smoothstep(0.1, 0.8, al);   // まっすぐな折れ線
    float th = (0.055 + 0.085 * hash(vec2(n, 2.0))) * (1.0 - al / max(L, 0.01)) * (0.75 + 0.5 * noise(vec2(al * 6.0, n))) * smoothstep(-0.05, 0.10, al); g = max(g, smoothstep(th, th * 0.55, abs(sd)) * step(al, L) * step(0.004, th)); w = max(w, exp(-abs(sd) * 5.0) * step(0.0, al) * smoothstep(L, L * 0.3, al)); }
  return vec2(g, w);
}
void paint(vec2 s, vec2 p, float u, inout vec3 col, inout vec3 tint, inout float dark) {
  float e = fieldEnv(), d = length(p), l = uT - LAND, on = step(0.0, u), heat = smoothstep(0.0, B - LAND, l);
  if (uFront < 0.5) {
    // 火山の空の色と、流れる火山灰の煙
    float ash = fbm(vec2(s.x * 1.7 - uT * 0.30, s.y * 2.6 - uT * 0.16) + 0.8 * fbm(s * 2.2 + uT * 0.2));
    tint = mix(vec3(0.060, 0.020, 0.014), vec3(0.200, 0.060, 0.022), smoothstep(0.35, 0.80, ash)); dark = 0.80 * e;
    col += vec3(1.0, 0.24, 0.03) * smoothstep(0.58, 0.86, ash) * 0.20 * e;
    // 落ちてくる物の影（真上から。近づくほど小さく濃くなる）
    float k = smoothstep(FALL - 0.28, LAND, uT), R = mix(4.6, 0.95, pow(k, 1.6)), sh = smoothstep(R, R * mix(0.25, 0.72, k), length(p * vec2(1.25, 0.86))) * mix(0.25, 0.92, k) * smoothstep(FALL - 0.28, FALL, uT) * (1.0 - on);
    tint = mix(tint, vec3(0.006, 0.003, 0.003), sh); dark = max(dark, sh); col *= 1.0 - sh;
    if (l > 0.0) {
      vec2 c = cracks(p, 1.0 - exp(-l * 16.0)); float pulse = 0.55 + 0.9 * heat + 1.2 * on * exp(-u * 3.0), keep = mix(1.0, 1.0 - smoothstep(0.02, 0.28, u), on);
      tint = mix(tint, vec3(0.012, 0.004, 0.002), c.x * keep); dark = max(dark, c.x * keep);
      col += (vec3(1.0, 0.26, 0.02) * c.y * 0.34 + mix(vec3(0.95, 0.20, 0.02), vec3(1.0, 0.74, 0.28), heat) * c.x * (0.35 + 1.1 * heat)) * pulse * keep;
      // 突き刺さった時の砂ぼこりの輪
      float n = pnoise(vec2(ang(p) * 22.0, d * 1.6 - l * 5.0), 22.0) * 0.6 + pnoise(vec2(ang(p) * 48.0, d * 3.6 - l * 7.0), 48.0) * 0.4, rr = 0.8 + 3.4 * (1.0 - exp(-l * 5.0)), du = smoothstep(0.9, 0.0, abs(d - rr + (n - 0.5) * 0.9)) * exp(-l * 4.5) * smoothstep(0.25, 0.60, n + 0.15);
      tint = mix(tint, vec3(0.42, 0.33, 0.28) * (0.6 + 0.7 * n), du * 0.62); dark = max(dark, du * 0.72);
      // 爆発の前: 中から光がもれる
      col += vec3(1.0, 0.45, 0.08) * exp(-d * 1.3) * heat * heat * 1.3 * (1.0 - on);
    }
    if (u > 0.0) {
      // 盤面を走る爆風（真上から見た輪）
      vec3 b = blast(p / 12.5 + 0.5, 31.0 * (1.0 - exp(-u * 2.7)), 1.0); vec3 c = fire(b.g * 1.15 * exp(-u * 0.9), b.r, smoothstep(0.25, 0.7, u)); float a = b.b * (1.0 - smoothstep(0.5, 1.1, u));
      tint = mix(tint, c, a); dark = max(dark, a); col *= 1.0 - a; col += c * a * smoothstep(0.25, 0.8, b.g) * 0.55;
      col += vec3(1.0, 0.42, 0.10) * (exp(-d * 0.42) * exp(-u * 2.6) * 1.3);
    }
  } else if (u > 0.0) {
    // 火の玉。上半分と下半分を別のコマで重ねて、盤面から丸く膨らませる
    float f = 2.0 + 29.0 * (1.0 - exp(-u * 2.9)), soft = smoothstep(0.22, 0.70, u), S = 7.4; vec2 wob = (vec2(fbm(p * 1.1 + uT * 1.6), fbm(p * 1.1 + 9.0 - uT * 1.4)) - 0.5) * 0.30;
    vec2 q = p + wob; vec3 b = vec3(0.0); float sum = 0.001, near = smoothstep(2.2, 0.0, length(q));
    for (int i = 0; i < 4; i++) { float n = float(i), a0 = n * TAU / 4.0 + 0.35; vec2 r0 = rot(-a0) * q; float z = S * (1.0 - 0.05 * n); vec3 k = blast(vec2((mod(n, 2.0) < 0.5 ? r0.x : -r0.x) / z + 0.5, (r0.y + 0.75) / z + 0.125), max(f - n * 0.9, 0.0), 0.0);
      float w = k.b * mix(pow(max(r0.y / max(length(q), 0.01), 0.0), 2.0) + 0.02, 1.0, near); b.rg += k.rg * w; sum += w; b.b = max(b.b, k.b); }
    b.rg /= sum;
    float gone = smoothstep(CLR - B - 0.10, END - B - 0.15, u), er = fbm(p * 1.3 + vec2(0.0, -uT * 0.9)), a = b.b * smoothstep(gone * 1.25 - 0.22, gone * 1.25, er + 0.10);
    float core = exp(-d * d * 0.35) * exp(-u * 4.0); vec3 c = fire(b.g * (1.10 - 0.55 * smoothstep(0.1, 0.8, u)) + core * 0.5, b.r * 1.1, soft);
    tint = c; dark = a; col += c * a * smoothstep(0.35, 0.9, b.g) * (0.75 - 0.5 * soft);
    // 一番最初の 2 コマ: 白い閃光と、鋭い光の筋
    float ray = pow(ring2(ang(p) * 26.0, 26.0), 3.0); col += vec3(1.0, 0.94, 0.78) * (exp(-u * 26.0) * 2.4 * smoothstep(7.0, 0.0, d) + ray * exp(-u * 9.0) * 1.6 * smoothstep(1.0 + 7.0 * (1.0 - exp(-u * 12.0)), 0.6, d));
  } else if (l > -0.45) {
    // 落ちてくる時の風の筋と、突き刺さった時の火花の光
    float k = smoothstep(FALL, LAND, uT) * step(l, 0.0), st = pnoise(vec2(ang(p) * 70.0, log(d + 0.3) * 0.9 + uT * 7.0), 70.0);   // 手前から盤面へ吸い込まれる筋
    col += vec3(1.0, 0.55, 0.22) * smoothstep(0.66, 0.92, st) * k * smoothstep(0.9, 2.4, d) * 0.60;
    if (l > 0.0) col += vec3(1.0, 0.72, 0.38) * exp(-l * 20.0) * 1.3 * smoothstep(3.0, 0.6, d);
  }
}`,
    // ユウリ-NT: 盤面に渦が巻き、渦ごと水柱が立ち上がる。水柱が細く締まって、弾けるとカードがある
    YURI_NT: `
const vec3 W0 = vec3(0.010, 0.050, 0.140), W1 = vec3(0.030, 0.250, 0.560), W2 = vec3(0.25, 0.72, 0.96), W3 = vec3(0.93, 1.0, 1.0);
float gone() { return uT - CLR; }
const float BASE = 0.80;
// 水柱の口（手前の縁）の近さ。立ち上がって、弾ける前に細く締まる
float mouth(float th) { return (1.0 + 3.0 * (1.0 - exp(-max(uT - B, 0.0) * 3.4))) * (1.0 - 0.40 * smoothstep(-0.26, -0.01, gone())) * (1.0 + 0.26 * (pnoise(vec2(th * 8.0 - uT * 5.0, uT * 2.2), 8.0) - 0.5) + 0.13 * (pnoise(vec2(th * 21.0 - uT * 8.0, uT * 4.0), 21.0) - 0.5)); }
// 渦を巻いて手前へ昇る水の壁。x = 明るさ, y = 泡の筋
vec2 skin(float th, float lk) {
  vec2 q = vec2(th * 7.0 - lk * 1.5 - uT * 3.4, lk * 2.6 - uT * 2.6); float w = ringFbm(q * vec2(1.0, 0.8) + vec2(0.0, 9.0), 7.0) - 0.5;
  float r = 1.0 - abs(2.0 * ringFbm(vec2(th * 11.0 - lk * 3.4 - uT * 5.2 + w * 1.6, lk * 0.9 - uT * 1.3), 11.0) - 1.0);
  return vec2(ringFbm(q + w * 1.4, 7.0), pow(r, 10.0));
}
void paint(vec2 s, vec2 p, float u, inout vec3 col, inout vec3 tint, inout float dark) {
  float e = fieldEnv(), d = length(p), g = gone(), pop = step(0.0, g), live = step(0.0, u) * (1.0 - pop); vec2 wall = bore(p, BASE);
  if (uFront < 0.5) {
    float dr = fbm(vec2(s.x * 1.5 + uT * 0.25, s.y * 2.4)); tint = mix(vec3(0.006, 0.020, 0.070), vec3(0.020, 0.085, 0.190), smoothstep(0.35, 0.8, dr)); dark = 0.80 * e;
    // 盤面の渦（真上から見た水面。中心へ巻き込む）
    float grow = smoothstep(D0 + 0.05, B + 0.10, uT), calm = 1.0 - smoothstep(0.15, 0.62, g), R = 4.4 * grow, an = ang(p), lg = log(d + 0.10);
    float arm = an * 5.0 + lg * 2.1 + uT * 2.6, sw = pnoise(vec2(arm * 3.0, lg * 2.2 + uT * 1.6), 15.0) * 0.6 + pnoise(vec2(arm * 7.0, lg * 4.0 + uT * 2.4), 35.0) * 0.4, band = 0.5 + 0.5 * sin(arm * TAU);
    float area = smoothstep(R, R * 0.55, d + (sw - 0.5) * 1.2) * step(0.05, R) * calm; vec3 wc = mix(W0, W1, smoothstep(0.25, 0.75, sw * 0.6 + band * 0.45)); wc += mix(W1, W3, 0.55) * smoothstep(0.62, 0.84, sw * 0.62 + band * 0.40) * 0.75;
    wc *= 0.45 + 0.75 * smoothstep(0.0, 1.5, d); tint = mix(tint, wc, area); dark = max(dark, area * 0.95); col += W2 * smoothstep(0.72, 0.92, sw * 0.62 + band * 0.40) * area * 0.35;
    // 手前へ立つ水柱が、盤面に落とす影と照り返し
    float out_ = wall.x / mouth(wall.y); float sh = smoothstep(1.75, 0.9, out_) * live; tint = mix(tint, vec3(0.002, 0.012, 0.035), sh * 0.75); dark = max(dark, sh * 0.8); col *= 1.0 - 0.6 * sh;
    col += W2 * smoothstep(1.16, 1.0, out_) * live * 0.35;
    if (g > 0.0) for (int i = 0; i < 3; i++) { float t = g - 0.09 * float(i); if (t > 0.0) { float r0 = 0.5 + 6.0 * (1.0 - exp(-t * 2.6)), w = 0.10 + 0.22 * t, x = (d - r0) / w; col += mix(W2, W3, 0.4) * exp(-x * x) * exp(-t * 3.6) * (0.85 - 0.2 * float(i)); } }
  } else {
    float body = 0.0, foam = 0.0; vec3 c = W1;
    if (live > 0.5) {
      float k = wall.x, th = wall.y, lk = log(max(k, 0.02)), m = mouth(th), deep = clamp((k - 1.0) / max(m - 1.0, 0.05), 0.0, 1.0); body = smoothstep(m, m * 0.965, k);
      vec2 f = skin(th, lk); float lum = f.x + 0.16 * (deep - 0.5), lit = 0.5 + 0.5 * dot(normalize(p + 0.0001), vec2(0.55, -0.83));   // 光は左上から（内側の壁は右下が明るい）
      c = mix(W0, W1, smoothstep(0.26, 0.56, lum)); c = mix(c, W2, smoothstep(0.54, 0.76, lum) * 0.85);
      // 太い流れの帯（渦の腕）
      float arm = 0.5 + 0.5 * sin(TAU * (th * 3.0 - lk * 1.15 - uT * 1.9) + (f.x - 0.5) * 3.0); c = mix(c, W2, smoothstep(0.62, 0.95, arm) * 0.55);
      foam = clamp(f.y * 1.2 + smoothstep(0.86, 1.0, arm) * smoothstep(0.45, 0.70, f.x) * 0.9, 0.0, 1.2); c = mix(c, W3, smoothstep(0.42, 0.95, foam) * 0.92);
      c *= (0.34 + 0.80 * sqrt(deep)) * (0.72 + 0.50 * lit);
      // 底（盤面）: 光る水の渦。カードはこの下
      float pit = smoothstep(1.25, 0.75, k), sp = 0.5 + 0.5 * sin(TAU * (ang(p) * 3.0 + log(d + 0.12) * 1.1 + uT * 2.2)); c = mix(c, mix(W1, W3, smoothstep(0.45, 0.95, sp) * 0.75) * (0.55 + 0.6 * smoothstep(0.0, 0.5, u)), pit);
      // 口の縁: 手前で砕ける泡
      float lip = smoothstep(0.80, 0.97, k / m), fr = ringFbm(vec2(th * 16.0 - uT * 6.0, lk * 5.0 - uT * 4.0), 16.0); c = mix(c, W3, lip * smoothstep(0.34, 0.60, fr)); foam = max(foam, lip * smoothstep(0.45, 0.7, fr));
      // 縁から手前へ飛ぶしぶき
      float s0 = 0.0, s1 = 0.0; for (int i = 0; i < 3; i++) { float n = float(i), cyc = (u + 0.19 * n) / 0.56; vec2 q = drops(max(d - BASE * m * 0.92 + 0.42, 0.0), fract(th + n * 0.31 + floor(cyc) * 0.173), fract(cyc) * 0.56, 21.0 + 6.0 * n, 1.7, 2.0 + n * 3.0 + floor(cyc)); s0 = max(s0, q.x); s1 = max(s1, q.x * q.y); }
      s0 *= smoothstep(0.9, 1.0, k / m); c = mix(c, mix(W2, W3, 0.35 + 0.65 * s1), s0); body = max(body, s0);
      float tight = smoothstep(-0.20, 0.0, g); c += mix(W2, W3, 0.4) * tight * 0.32;
    }
    tint = c; dark = body; col += c * body * 0.14 + W2 * smoothstep(0.55, 1.0, foam) * body * 0.22;
    if (u > 0.0 && u < 0.3) col += mix(W1, W2, 0.7) * exp(-u * 20.0) * smoothstep(2.2, 0.0, d) * 1.0;
    if (g > 0.0) {
      // 弾ける: 水の塊が外へちぎれて飛ぶ
      vec2 nq = p * 4.4 / (1.0 + g * 4.2) + 2.0; float th = ang(p), rr = 1.5 + 5.2 * (1.0 - exp(-g * 3.0)), tear = noise(nq) * 0.70 + noise(nq * 2.3 + 5.0) * 0.24 + 0.03, n = pnoise(vec2(th * 19.0, 3.0), 19.0), sheet = smoothstep(rr * (0.55 + 0.55 * n) + 0.15, rr * (0.55 + 0.55 * n) - 0.10, d) * smoothstep(4.4 * g - 0.3, 4.4 * g + 0.5, d);
      float lim = mix(0.30, 0.80, smoothstep(0.0, 0.46, g)), blob = sheet * smoothstep(lim, lim + 0.05, tear), rim = smoothstep(lim + 0.13, lim + 0.02, tear) * blob;
      vec2 sl = vec2(noise(nq + vec2(0.12, 0.0)), noise(nq + vec2(0.0, 0.12))) - noise(nq); float hi = smoothstep(0.03, 0.10, dot(sl, vec2(0.55, -0.83)));   // 左上からの光
      vec3 k = mix(W1 * 0.8, W2, smoothstep(0.35, 0.85, tear)) + W3 * hi * 0.55 + W2 * rim * 0.35; float fade = 1.0 - smoothstep(0.34, 0.58, g); blob *= fade; tint = k; dark = blob; col += W3 * hi * blob * 0.25 * fade;
      float sp = 0.0, gl = 0.0; for (int i = 0; i < 4; i++) { float m = float(i); vec2 q = drops(d, fract(th + m * 0.137), g - 0.02 * m, 15.0 + 7.0 * m, 5.2 - 0.8 * m, 2.0 + 3.0 * m); sp = max(sp, q.x); gl = max(gl, q.x * q.y); }
      tint = mix(tint, mix(W1, W2, 0.6), sp); dark = max(dark, sp * 0.92); col += W3 * gl * 0.9;
      float o = box(p, CARD, 0.05); col += mix(W2, W3, smoothstep(2.4, 0.3, d)) * exp(-g * 15.0) * 1.5 * smoothstep(4.0, 0.0, d) + W2 * exp(-max(o, 0.0) * 8.0) * exp(-g * 3.2) * 1.0 * outside(p, g);
    }
  }
}`,
    // ルイ・ユー: 夜の盤面に狐火が 3 つ、三つ巴に灯る。狐の刻印が手前へ浮き上がり、3 つが吸い込まれて大きな狐火になり、弾けるとカードがある
    RUIYU: `
uniform sampler2D uSeal;   // 狐の刻印。R くっきり G 少しぼかし B 大きくぼかし
const vec3 F0 = vec3(0.012, 0.030, 0.20), F1 = vec3(0.03, 0.24, 0.92), F2 = vec3(0.22, 0.78, 1.0), F3 = vec3(0.93, 1.0, 1.0);
vec3 foxCol(float h) { vec3 c = mix(F0, F1, smoothstep(0.02, 0.34, h)); c = mix(c, F2, smoothstep(0.34, 0.62, h)); return mix(c, F3, smoothstep(0.66, 0.90, h)); }
float lit(int i) { return i == 0 ? ${(FOX_LIT_MS[0] / 1000).toFixed(3)} : i == 1 ? ${(FOX_LIT_MS[1] / 1000).toFixed(3)} : ${(FOX_LIT_MS[2] / 1000).toFixed(3)}; }
// 狐火 1 つ。q は頭の半径を 1 とした座標で、尾は +y へ伸びる。返すのは熱さ（0 = 外）
float fox(vec2 q, float len, float sd) {
  float k = clamp(q.y / len, 0.0, 1.0), t = uT * 1.15 + sd;
  float n = fbm(vec2(q.x * 0.9 + sd, q.y * 0.85 - t * 4.2)) - 0.5, n2 = noise(vec2(q.x * 2.6 - sd, q.y * 2.0 - t * 8.0)) - 0.5;
  float x = q.x + (n * 2.0 + 0.34 * sin(q.y * 1.5 - t * 7.0)) * k + n2 * 0.55 * k;
  float w = q.y < 0.0 ? sqrt(max(1.0 - q.y * q.y, 0.0)) : pow(1.0 - k, 0.85) * (1.0 + 0.30 * sin(k * 3.1416));
  float f = q.y < -0.6 ? length(vec2(x, q.y)) - 1.0 : (abs(x) - w) * (q.y > 0.0 ? 1.0 : 0.9);
  f = max(f, length(vec2(x, min(q.y, 0.0))) - 1.35); f += (n * 0.5 + n2 * 0.25) * (0.35 + k);
  return smoothstep(0.16, -0.95, f) * (1.0 - 0.45 * k);
}
void paint(vec2 s, vec2 p, float u, inout vec3 col, inout vec3 tint, inout float dark) {
  float e = fieldEnv(), d = length(p), th = ang(p), g = uT - CLR, suck = smoothstep(B - 0.30, B + 0.02, uT); suck *= suck;
  float S0 = ${(FOX_SEAL_MS / 1000).toFixed(3)}, up = clamp((uT - S0) / 0.34, 0.0, 1.0); up = 1.0 - pow(1.0 - up, 3.0);
  // 3 つの狐火の場所（ゆっくり回り、山場の前に渦を巻いて真ん中へ）
  float R = mix(1.30, 0.0, suck), turn = 0.16 * (uT - lit(0)) + 2.4 * suck;
  if (uFront < 0.5) {
    float fog = fbm(s * 2.4 + vec2(uT * 0.16, -uT * 0.10)), fog2 = fbm(s * 4.2 - vec2(uT * 0.24, uT * 0.05) + 4.0);
    tint = mix(vec3(0.006, 0.010, 0.050), vec3(0.030, 0.050, 0.17), smoothstep(0.35, 0.75, fog)); dark = 0.84 * e;
    col += vec3(0.04, 0.11, 0.32) * smoothstep(0.48, 0.85, fog2) * smoothstep(5.0, 0.8, d) * 0.9 * e;
    // 狐火が盤面を照らす
    for (int i = 0; i < 3; i++) { float k = uT - lit(i); if (k > 0.0) {
      float a = TAU * (float(i) / 3.0 + 0.25) - turn; vec2 c = R * vec2(cos(a), sin(a)), q = p - c; float fl = 0.85 + 0.15 * noise(vec2(uT * 13.0, float(i) * 9.0));
      col += F1 * (0.55 * exp(-dot(q, q) * 1.5) + 0.9 * exp(-k * 9.0) * exp(-dot(q, q) * 0.7)) * fl * (1.0 - suck);
      float rr = 0.25 + 1.1 * (1.0 - exp(-k * 7.0)); col += F2 * smoothstep(0.07, 0.0, abs(length(q) - rr)) * exp(-k * 7.0) * 0.8; } }
    // 刻印: 小さく暗い所から、線が燃えながら一周つながり、手前へ浮き上がる（下に影が残る）
    if (uT > S0) {
      float beat = exp(-max(uT - S0 - 0.30, 0.0) * 7.0) * step(S0 + 0.30, uT), sz = 1.16 * (0.70 + 0.30 * up + 0.05 * beat) * (1.0 - 0.16 * suck) * (1.0 + 0.55 * (1.0 - exp(-max(u, 0.0) * 7.0)) * step(0.0, u));
      float spin = 0.30 * (1.0 - up) - 0.9 * suck * suck, gone = smoothstep(0.0, 0.34, u);
      vec2 q = rot(spin) * p / sz; vec3 m = abs(q.x) < 1.0 && abs(q.y) < 1.0 ? texture2D(uSeal, q * 0.5 + 0.5).rgb * smoothstep(1.0, 0.965, length(q)) : vec3(0.0);
      float sweep = fract(3.0 * (0.75 - turn / TAU - th) + 0.85 * (1.0 - length(q)) + 0.10 * (fbm(p * 5.0) - 0.5)), head = up * 1.45, on = smoothstep(head, head - 0.26, sweep) * mix(smoothstep(0.0, 0.22, sweep), 1.0, smoothstep(0.55, 0.95, up)), hot = on * smoothstep(head - 0.42, head - 0.06, sweep) * (1.0 - up);   // 3 つの狐火から、それぞれ線が走る
      vec2 qs = (p - vec2(0.05, -0.09) * up) / sz; float sh = abs(qs.x) < 1.0 && abs(qs.y) < 1.0 ? texture2D(uSeal, qs * 0.5 + 0.5).g * on * up : 0.0;
      dark = mix(dark, 0.97, sh * 0.5 * (1.0 - gone)); tint *= 1.0 - 0.8 * sh;
      float eat = smoothstep(gone * 1.25 - 0.18, gone * 1.25, fbm(q * 5.0 + 3.0)), pw = (0.95 + 0.9 * beat + 1.3 * suck) * (1.0 - gone) * eat;
      float run = 0.72 + 0.28 * sin(length(q) * 9.0 - uT * 9.0);
      col += (mix(F1, F2, 0.45 + 0.55 * run) * m.r * 1.15 + F3 * m.r * (0.28 + 1.6 * hot + 0.5 * beat) + F1 * (m.g * 0.35 + m.b * 0.75)) * on * pw;
      col += F1 * (smoothstep(1.25, 0.0, length(q)) * 0.22 + 0.55 * exp(-abs(length(q) - 0.96) * 9.0)) * up * (1.0 - gone);
    }
    if (u > 0.0) col += F2 * (shock(d, u, 0.6, 2.6, 4.2) * 1.1 + shock(d, u - 0.10, 0.4, 1.8, 4.2) * 0.5) + F1 * exp(-d * 0.9) * (0.65 * exp(-u * 1.2) + 0.5 * exp(-u * 10.0)) * (1.0 - smoothstep(0.0, 0.4, g));
    if (g > 0.0) col += F2 * (shock(d, g, 0.6, 3.4, 4.0) * 0.8 + shock(d, g - 0.08, 0.5, 2.5, 4.0) * 0.35) + F1 * exp(-d * 1.1) * exp(-g * 5.0) * 1.2;
  } else {
    // ボッ・ボッ・ボッ
    for (int i = 0; i < 3; i++) { float k = uT - lit(i); if (k > 0.0 && uT < B + 0.05) {
      float fi = float(i), a = TAU * (fi / 3.0 + 0.25) - turn; vec2 c = R * vec2(cos(a), sin(a)), o = vec2(cos(a), sin(a)), tl = normalize(o * 0.72 + vec2(-o.y, o.x) * (0.70 + 1.6 * suck));
      float pop = 1.0 - exp(-k * 24.0), sz = 0.27 * pop * (1.0 + 0.95 * exp(-k * 8.0) * sin(min(k * 26.0, 3.1416))) * (1.0 - 0.45 * suck);
      vec2 q = p - c; q = vec2(dot(q, vec2(tl.y, -tl.x)), dot(q, tl)) / max(sz, 0.001); q.x += 0.055 * q.y * abs(q.y);   // 尾は外へ流れながら曲がる
      float h = fox(q, 3.7 + 1.2 * exp(-k * 6.0), fi * 5.3), al = smoothstep(0.02, 0.12, h); h = min(h * 1.25 + 0.55 * exp(-k * 13.0) * al, 1.0);
      float core = smoothstep(1.0, 0.15, length(q + vec2(0.0, -0.15))); h = clamp(h * (0.72 + 0.42 * core), 0.0, 1.0);
      tint = mix(tint, foxCol(h), al); dark = max(dark, al); col += F2 * smoothstep(0.55, 0.95, h) * 0.25 + F1 * exp(-length(q - vec2(0.0, 0.8)) * 0.85) * 0.50 * (1.0 - al) * pop + F3 * exp(-k * 20.0) * exp(-dot(q, q) * 0.35) * 0.9;
    } }
    // 大きな狐火: 手前へ燃え上がる炎を真上から見る。舌は外へ流れ、3 本の腕が巻く
    if (u > -0.06) {
      float rise = 1.0 - exp(-max(u + 0.06, 0.0) * 11.0), over = 1.0 + 0.24 * exp(-max(u, 0.0) * 6.0) * sin(min(max(u, 0.0) * 16.0, 3.1416)), pinch = smoothstep(CLR - 0.17, CLR - 0.01, uT);
      float Rb = 1.42 * rise * over * (1.0 + 0.05 * sin(uT * 17.0)) * (1.0 - 0.24 * pinch), lg = log(d + 0.16), tw = th + 0.13 * lg + 0.05 * uT;
      float a1 = ringFbm(vec2(tw * 9.0, lg * 1.5 - uT * 3.4), 9.0), a2 = ringFbm(vec2(tw * 22.0 + a1 * 1.6, lg * 3.0 - uT * 5.6), 22.0), arm = 0.5 + 0.5 * cos(TAU * (th * 3.0 + 0.42 * lg * 3.0 - uT * 1.05));
      float tip = 0.62 + 0.50 * smoothstep(0.30, 0.75, a1) + 0.34 * arm * arm + 0.26 * (a2 - 0.5), f = d / max(Rb, 0.001) / tip;
      float body = smoothstep(1.0, 0.93, f);
      if (g < 0.0) {
        float vein = 1.0 - abs(2.0 * a2 - 1.0) * 2.2, h = clamp((1.0 - f) * 0.85 + 0.30 * smoothstep(0.35, 0.75, a1) + 0.30 * max(vein, 0.0) + 0.18 * arm - 0.12, 0.0, 1.0);
        h = mix(h, floor(h * 5.0 + 0.5) / 5.0, 0.55); h = min(h + 0.9 * exp(-max(u, 0.0) * 13.0) + 0.45 * pinch * smoothstep(1.0, 0.2, f), 1.0);
        h = max(h, smoothstep(0.62, 0.20, f) * 0.72);
        tint = mix(tint, foxCol(h), body); dark = max(dark, body); col += F2 * smoothstep(0.6, 1.0, h) * body * 0.16 + F1 * exp(-max(d - Rb * tip, 0.0) * 3.2) * (1.0 - body) * 0.65 * rise;
      } else {
        // 弾ける: 炎がちぎれて外へ。真ん中から晴れてカードが出る
        float go = 1.0 - exp(-g * 5.4), rr = 1.15 + 2.7 * go, hole = 0.20 + 3.3 * (1.0 - exp(-g * 5.6)), lim = mix(0.30, 0.74, smoothstep(0.0, 0.50, g));
        vec2 nq = vec2(tw * 11.0, lg * 2.4 - g * 2.6); float b1 = ringFbm(nq, 11.0), b2 = ringFbm(vec2(tw * 27.0 + b1 * 2.0, lg * 5.0 - g * 4.0), 27.0), tear = b1 * 0.66 + b2 * 0.34;
        float edge = rr * (0.50 + 0.85 * b1), zone = smoothstep(edge + 0.02, edge - 0.10, d) * smoothstep(hole - 0.10, hole + 0.10, d + 1.1 * (b2 - 0.5)), sheet = zone * smoothstep(lim, lim + 0.035, tear);
        sheet = max(sheet, body * (1.0 - smoothstep(0.0, 0.045, g))); sheet *= 1.0 - smoothstep(0.36, 0.58, g);
        float h = clamp(0.10 + 2.4 * (tear - lim) + 0.5 * exp(-g * 20.0), 0.0, 1.0); h = mix(h, floor(h * 5.0 + 0.5) / 5.0, 0.55); tint = foxCol(h); dark = sheet; col += F2 * sheet * smoothstep(0.6, 1.0, h) * 0.12;
        float sp = 0.0, gl = 0.0; for (int i = 0; i < 4; i++) { float m = float(i); vec2 q = drops(d, fract(th + m * 0.137), g - 0.02 * m, 13.0 + 6.0 * m, 4.6 - 0.7 * m, 2.0 + 3.0 * m); sp = max(sp, q.x); gl = max(gl, q.x * q.y); }
        col += mix(F1, F2, 0.55) * sp * 0.95 + F3 * gl * 0.8;
        col += F3 * exp(-g * 30.0) * 1.3 * smoothstep(1.9, 0.0, d);
        float o = box(p, CARD, 0.05); col += mix(F1, F2, 0.5) * exp(-max(o, 0.0) * 9.0) * exp(-g * 3.0) * 1.1 * outside(p, g);
      }
    }
  }
}`,
    // あじゃ: 月夜と星、氷の風。桃色の魔法陣に 8 本の氷の槍が集まって砕ける
    AJA: `
void paint(vec2 s, vec2 p, float u, inout vec3 col, inout vec3 tint, inout float dark) {
  float e = fieldEnv(), d = length(p), c = closeEnv();
  if (uFront < 0.5) {
    tint = mix(vec3(0.015, 0.02, 0.11), vec3(0.06, 0.05, 0.24), smoothstep(-0.5, 0.5, s.y)); dark = 0.84 * e;
    // 三日月と星
    vec2 m = s - vec2(0.30, 0.27); float moon = smoothstep(0.100, 0.096, length(m)) * smoothstep(0.086, 0.092, length(m - vec2(-0.040, 0.022)));
    col += (vec3(0.80, 0.92, 1.0) * moon * 1.7 + vec3(0.20, 0.38, 0.85) * 0.010 / (dot(m, m) + 0.020)) * e;
    vec2 g = s * 15.0, gi = floor(g), gf = fract(g) - 0.5; float h = hash(gi);
    vec2 o = gf - (vec2(hash(gi + 3.1), hash(gi + 7.7)) - 0.5) * 0.7; float tw = 0.5 + 0.5 * sin(uT * 9.0 + h * 40.0);
    col += vec3(0.75, 0.86, 1.0) * step(0.72, h) * tw * (0.0016 / (dot(o, o) + 0.0012) + 0.9 * smoothstep(0.02, 0.0, abs(o.x)) * smoothstep(0.22, 0.0, abs(o.y)) + 0.9 * smoothstep(0.02, 0.0, abs(o.y)) * smoothstep(0.22, 0.0, abs(o.x))) * e;
    // 氷の風（流れる帯）
    for (int i = 0; i < 3; i++) { float fi = float(i); float y = s.y + 0.26 - fi * 0.24 + 0.11 * sin(s.x * (2.3 + fi * 0.5) - uT * 3.4 + fi * 2.0) + 0.03 * sin(s.x * 9.0 - uT * 6.0);
      float th = 0.006 + 0.030 * noise(vec2(s.x * 3.0 - uT * 4.0, fi * 9.0)); float run = smoothstep(0.0, 0.5, (uT - D0) * 3.2 - (s.x + 0.9));
      col += vec3(0.35, 0.75, 1.0) * (smoothstep(th, 0.0, abs(y)) * 0.75 + 0.20 * exp(-abs(y) * 30.0)) * e * run; }
    // 魔法陣
    float open = smoothstep(0.85, 1.25, uT), sz = 1.30 + 0.22 * (1.0 - exp(-max(u, 0.0) * 8.0)) * step(0.0, u), fade = 1.0 - smoothstep(0.06, 0.42, u);   // 氷の家紋（crestShards.ts）に入れ替わる
    float sg = seal(p / sz, open, 8.0, 3.0, uT * 1.3);
    float pw = 0.9 + 2.0 * exp(-max(u, 0.0) * 7.0) * step(0.0, u);
    col += mix(vec3(0.95, 0.22, 0.75), vec3(1.0, 0.80, 0.98), clamp(sg * 0.6, 0.0, 1.0)) * sg * pw * fade;
    col += vec3(0.55, 0.10, 0.50) * smoothstep(1.0, 0.0, d / sz) * open * 0.55 * fade * pw;
    if (u > 0.0) {
      col += vec3(0.55, 0.88, 1.0) * (shock(d, u, 0.6, 2.2, 4.5) * 1.3 + shock(d, u - 0.1, 0.4, 1.6, 4.5) * 0.7);
      float a = ang(p); float mist = fbm(vec2(d * 2.2 - u * 4.5, a * 14.0)) * smoothstep(2.2 * (1.0 - exp(-u * 4.0)), 0.2, d) * exp(-u * 2.2);
      col += vec3(0.30, 0.60, 0.95) * mist * 1.1 + vec3(0.55, 0.80, 1.0) * exp(-u * 10.0) * 0.45;
    }
  } else {
    // 氷の槍
    float k = clamp((uT - 1.0) / (B - 1.0), 0.0, 1.0);
    if (k > 0.0 && u < 0.10) for (int i = 0; i < 8; i++) {
      float fi = float(i), t = (fi + 0.25) / 8.0 * TAU, kk = clamp(k * 1.25 - mod(fi * 3.0, 8.0) * 0.03, 0.0, 1.0);
      vec2 q = rot(-t) * p; q.x -= mix(3.6, 1.02, 1.0 - pow(1.0 - min(kk * 1.35, 1.0), 3.0)) - 0.62 * pow(clamp(k * 5.0 - 4.0, 0.0, 1.0), 2.0);
      float w = 0.085 * (q.x < 0.0 ? 1.0 + q.x / 0.42 : 1.0 - q.x / 0.95), in_ = smoothstep(0.0, 0.012, w - abs(q.y)) * step(-0.42, q.x) * step(q.x, 0.95);
      vec3 ice = mix(vec3(0.30, 0.62, 1.0), vec3(0.92, 0.99, 1.0), smoothstep(-0.02, 0.03, q.y) * 0.75 + 0.25 * step(0.6, noise(q * 16.0)));
      float gone = 1.0 - smoothstep(0.0, 0.09, u);
      col += (ice * in_ * 1.5 + vec3(0.25, 0.6, 1.0) * exp(-max(length(q * vec2(0.5, 1.6)) - 0.1, 0.0) * 9.0) * 0.7) * smoothstep(0.0, 0.15, kk) * gone;
    }
    if (u > 0.0) {
      float a = ang(p), ray = pow(ring2(a * 30.0, 30.0), 4.0);
      col += vec3(0.65, 0.92, 1.0) * ray * exp(-u * 7.0) * 2.4 * smoothstep(0.40, 0.65, d) * smoothstep(0.8 + 1.5 * (1.0 - exp(-u * 14.0)), 0.5, d) * outside(p, u);
      col += vec3(0.85, 0.96, 1.0) * exp(-u * 22.0) * 1.8 * smoothstep(1.4, 0.0, d);
      float o = box(p, CARD, 0.05); col += vec3(0.45, 0.82, 1.0) * exp(-abs(o) * 16.0) * exp(-u * 2.4) * 1.0 * outside(p, u);
    }
  }
}`,
    // 〈ゴッド〉あじゃ: 天から金の光。光の柱の中を降りてきて、後光が回る
    GOD_AJA: `
void paint(vec2 s, vec2 p, float u, inout vec3 col, inout vec3 tint, inout float dark) {
  float e = fieldEnv(), d = length(p), c = closeEnv();
  if (uFront < 0.5) {
    tint = mix(vec3(0.10, 0.055, 0.02), vec3(0.05, 0.06, 0.16), smoothstep(-0.2, 0.6, s.y)); dark = 0.74 * e;
    // 手前から盤面へ注ぐ光を、真上から見る: カードの所に丸い光だまり、まわりに光の筋
    float a = ang(p), lg = log(d + 0.25), r = pnoise(vec2(a * 22.0 + uT * 0.5, lg * 0.35 + uT * 0.8), 22.0) * pnoise(vec2(a * 57.0 - uT * 0.9, lg * 0.5 + uT * 1.3), 57.0); r = smoothstep(0.16, 0.62, r);
    float reach = smoothstep(0.0, 1.0, (uT - D0) * 2.6);
    col += vec3(1.0, 0.74, 0.30) * r * exp(-d * 0.34) * 0.95 * e * reach + vec3(1.0, 0.82, 0.45) * exp(-d * d * 0.55) * 0.42 * e * reach;
    // 金の雲（画面の縁をゆっくり回る）
    float rim = length(s * vec2(0.62, 1.0)), cl = fbm(rot(uT * 0.10) * s * 3.4 + 4.0), low = smoothstep(0.26, 0.62, rim + (cl - 0.5) * 0.42);
    col += mix(vec3(0.55, 0.28, 0.08), vec3(1.0, 0.86, 0.60), smoothstep(0.35, 0.75, cl)) * low * 0.62 * e;
    // 光の柱: のぞき込む筒の壁と、底の光
    float w = mix(0.34, 1.0, c) * (1.0 + 0.5 * exp(-max(u, 0.0) * 5.0) * step(0.0, u)) * (1.0 - 0.75 * smoothstep(0.35, 1.0, u)); vec2 bw = bore(p, max(w, 0.08)); float lk = log(max(bw.x, 0.05)), on = smoothstep(0.90, 1.15, uT) * (1.0 - smoothstep(0.45, 1.05, u));
    float st = pnoise(vec2(bw.y * 26.0, lk * 0.45 + uT * 2.6), 26.0) * 0.6 + pnoise(vec2(bw.y * 61.0 + 4.0, lk * 0.7 + uT * 3.6), 61.0) * 0.4, core = exp(-d * d / (w * w) * 1.5), wall = smoothstep(-0.9, 0.25, lk) * smoothstep(1.55, 0.15, lk);
    col += (mix(vec3(1.0, 0.62, 0.16), vec3(1.0, 0.90, 0.62), core) * core * (0.75 + 0.35 * st) + vec3(1.0, 0.70, 0.25) * wall * smoothstep(0.38, 0.72, st) * 0.95) * on;
    // 後光（回る日輪）
    float h = smoothstep(0.0, 0.16, u) * (1.0 - smoothstep(0.70, 1.15, u)) + 0.35 * c * step(u, 0.0); float R = length(p - vec2(0.0, 0.06));
    float an = ang(rot(uT * 0.7) * (p - vec2(0.0, 0.06))), tooth = abs(fract(an * 24.0) - 0.5) * 2.0, lng = 1.16 + 0.34 * (0.5 + 0.5 * cos(an * TAU * 12.0));
    col += vec3(1.0, 0.80, 0.34) * (line(R - 0.90, 0.030) * 1.3 + line(R - 1.02, 0.010) + smoothstep(0.0, 0.25, tooth - (R - 1.05) / (lng - 1.05)) * step(1.05, R) * step(R, lng) * 0.9) * h;
    if (u > 0.0) col += vec3(1.0, 0.84, 0.48) * (shock(d, u, 0.5, 2.8, 3.2) * 1.0 + exp(-u * 7.0) * 0.55);
  } else {
    if (u > 0.0) { col += vec3(1.0, 0.95, 0.80) * exp(-u * 14.0) * 1.9 * smoothstep(1.7, 0.0, d);
      float o = box(p, CARD, 0.05); col += vec3(1.0, 0.80, 0.40) * exp(-max(o, 0.0) * 9.0) * exp(-u * 2.2) * 1.1 * outside(p, u); }
  }
}`,
    // yoRuka: 画面が墨絵になり、黒い霞が立つ。刀が空間を切り、影とも墨ともつかない物がカードの場所へ集まる。それが消えるとカードがある
    // （画面の色を抜くのは EntranceFx.tsx）
    YORUKA: `
const float GATHER = 1.46;
vec2 swirl(vec2 p, float k) { float d = length(p); return rot(k * 1.5 / (d + 0.35)) * p; }
void paint(vec2 s, vec2 p, float u, inout vec3 col, inout vec3 tint, inout float dark) {
  float e = smoothstep(0.50, 0.90, uT) * (1.0 - smoothstep(CLR + 0.02, CLR + 0.50, uT)), g = smoothstep(GATHER, CLR - 0.05, uT), d = length(p);
  vec2 dir = normalize(vec2(1.0, 0.42)), nrm = vec2(-dir.y, dir.x), mid = vec2(0.0);
  float sd = dot(s - mid, nrm), al = dot(s - mid, dir), sideC = sd > 0.0 ? 1.0 : -1.0;
  float slip = u > 0.0 ? sideC * 0.085 * (1.0 - exp(-u * 16.0)) * (1.0 - 0.8 * g) : 0.0;     // 切られた空間がずれる
  vec2 s2 = s + dir * slip, p2 = p + dir * slip * uRes.y / uH;
  if (uFront < 0.5) {
    // 和紙
    float fib = noise(vec2(s2.x * 260.0, s2.y * 34.0)) * 0.5 + noise(vec2(s2.x * 30.0, s2.y * 240.0)) * 0.5, wash = fbm(s2 * 2.6 + 5.0);
    vec3 paper = vec3(0.80, 0.77, 0.71) * (0.90 + 0.14 * fib) * (0.82 + 0.26 * wash); float pa = 0.50 * e;
    // 霞と墨のにじみ
    vec2 q = s2 * mix(1.0, 1.7, g); q = mix(q, swirl(p2, 1.6 * g) * 0.34, g * 0.75);
    vec2 w = vec2(fbm(q * 1.7 + vec2(-uT * 0.55, 1.0)), fbm(q * 1.7 + vec2(uT * 0.25, 8.0))) - 0.5;
    float m = fbm(vec2(q.x * 1.5 - uT * 0.50, q.y * 3.6) + w * 2.1), come = smoothstep(0.66, 1.26, uT);
    float vig = length(s2 * vec2(0.60, 1.05)), th = mix(1.05, 0.44, come) - 0.34 * smoothstep(0.22, 0.75, vig);
    float mist = smoothstep(th, th + 0.30, m), rim = smoothstep(0.05, 0.0, abs(m - th - 0.035)) * 0.35 * come;  // にじみの縁は濃い
    float keep = 1.0 - smoothstep(mix(9.0, 0.7, g) - 1.1, mix(9.0, 0.7, g), d + (m - 0.5) * 2.0);
    float ink = clamp(mist * 0.93 + rim, 0.0, 1.0) * keep * e;
    // 集まる筋（墨が吸い寄せられる）
    float pull = smoothstep(GATHER - 0.04, GATHER + 0.20, uT) * (1.0 - smoothstep(CLR - 0.03, CLR + 0.25, uT)), lg = log(d + 0.25), a = ang(p) + 0.16 * lg + 0.10 * uT;
    float st = pnoise(vec2(a * 13.0, lg * 1.3 + uT * 4.6), 13.0) * 0.62 + pnoise(vec2(a * 41.0 + 3.0, lg * 2.2 + uT * 6.8), 41.0) * 0.38;
    float reach = smoothstep(4.6, 1.2, d + 2.4 * g); ink = max(ink, smoothstep(0.50, 0.66, st + 0.16 * reach - 0.05) * reach * pull * 0.96);
    float halo = smoothstep(1.35, 0.35, d + (st - 0.5) * 0.8) * g * (1.0 - smoothstep(CLR, CLR + 0.35, uT)); ink = max(ink, halo * 0.92);
    dark = max(pa, ink); tint = mix(paper, vec3(0.018, 0.014, 0.026), smoothstep(0.0, 0.55, ink));
  } else {
    // 影とも墨ともつかない塊。晴れる時は、むらに溶けて上へほどける
    float grow = smoothstep(GATHER + 0.10, CLR - 0.06, uT), gone = clamp((uT - CLR) / 0.52, 0.0, 1.0), t = uT * 1.1;
    vec2 q = swirl(p, 0.75 * (1.0 - gone)) ; q.y -= 0.35 * gone;
    vec2 w = vec2(fbm(q * 1.8 + vec2(t, 2.0)), fbm(q * 1.8 + vec2(5.0, -t))) - 0.5; float f = fbm(q * vec2(2.9, 2.1) + w * 2.3 + vec2(0.0, -uT * 1.3));
    float shp = box(p - vec2(0.0, 0.10 * gone), CARD, 0.06) + (f - 0.52) * 0.62, R = mix(-0.75, 0.30, grow);
    float mass = smoothstep(R + 0.05, R - 0.09, shp) * step(0.001, grow);
    float th = mix(0.05, 0.92, gone); mass *= smoothstep(th - 0.05, th + 0.06, 1.0 - f + 0.14 * p.y * (1.0 - gone));
    float rim = mass * (1.0 - mass) * 4.0;
    tint = mix(vec3(0.014, 0.010, 0.022), vec3(0.17, 0.14, 0.20), smoothstep(0.50, 0.78, f) * 0.55) + vec3(0.20, 0.06, 0.34) * rim * 0.30 * step(CLR, uT); dark = mass;
    // 一太刀。真っ黒の中に白い筋が走り、切り口が開いて閉じる
    float k = uT - (B - 0.07);
    if (k > 0.0 && u < 0.6) {
      float asp = 0.5 * uRes.x / uRes.y * 1.12, head = mix(-asp, asp, smoothstep(0.0, 0.065, k)), on = step(al, head), taper = smoothstep(asp, asp * 0.15, abs(al));
      float black = smoothstep(0.0, 0.03, k) * (1.0 - smoothstep(0.075, 0.13, k)) * 0.88; dark = max(dark, black); tint = mix(tint, vec3(0.008, 0.006, 0.014), black);
      float open = 0.030 * smoothstep(0.02, 0.10, k) * exp(-max(k - 0.12, 0.0) * 7.5) * taper, gap = smoothstep(open + 0.0015, open - 0.0015, abs(sd)) * step(0.0008, open) * on;
      dark = max(dark, gap); tint = mix(tint, vec3(0.006, 0.0, 0.016), gap);
      float wl = 0.0042 * taper * exp(-max(k - 0.10, 0.0) * 4.0) + 0.0003, ed = min(abs(abs(sd) - open), 1.0);
      col += (vec3(1.0, 0.98, 1.0) * smoothstep(wl, wl * 0.3, ed) * 2.6 + vec3(0.50, 0.26, 0.80) * exp(-ed / (wl * 2.6)) * 0.55) * on * (1.0 - smoothstep(0.24, 0.46, k));
    }
  }
}`,
    // つぶまる（人の姿）: 雪明かり。大きな雪の結晶が咲く（鳥の群れは粒で描く）
    TSUBUMARU: `
float crystal(vec2 q, float grow) {
  float a = atan(q.y, q.x), r = length(q); a = abs(mod(a + TAU / 12.0, TAU / 6.0) - TAU / 12.0); vec2 v = r * vec2(cos(a), sin(a)); float g = 0.0;
  g += line(v.y, 0.018) * smoothstep(grow, grow - 0.06, v.x);
  for (int i = 0; i < 4; i++) { float x = 0.30 + 0.19 * float(i), L = (0.30 - 0.045 * float(i)) * smoothstep(x, x + 0.25, grow); g += line(seg(v, vec2(x, 0.0), vec2(x, 0.0) + L * vec2(0.5, 0.866)), 0.013) * step(0.01, L); }
  float hx = v.x * 0.966 + v.y * 0.259; g += line(hx - 0.26 * min(grow * 2.0, 1.0), 0.013) * 0.9;
  return g;
}
void paint(vec2 s, vec2 p, float u, inout vec3 col, inout vec3 tint, inout float dark) {
  float e = fieldEnv(), d = length(p), c = closeEnv();
  if (uFront < 0.5) {
    tint = mix(vec3(0.16, 0.22, 0.36), vec3(0.34, 0.42, 0.58), smoothstep(-0.4, 0.5, s.y + 0.15 * fbm(s * 2.0 + uT * 0.2))); dark = 0.72 * e;
    // 雪明かり（やわらかい玉の光）と、下に積もる雪
    for (int i = 0; i < 9; i++) { float fi = float(i); vec2 o = vec2((hash(vec2(fi, 1.0)) - 0.5) * 1.8, (hash(vec2(fi, 2.0)) - 0.5) * 1.0 - 0.06 * uT); float R = 0.05 + 0.08 * hash(vec2(fi, 3.0)); col += vec3(0.55, 0.72, 0.95) * smoothstep(R, R * 0.6, length(s - o)) * 0.10 * e; }
    float snow = s.y + 0.5 - (0.06 + 0.05 * sin(s.x * 3.0) + 0.02 * noise(vec2(s.x * 12.0, 1.0))) * e * 1.5; col += vec3(0.82, 0.90, 1.0) * smoothstep(0.01, -0.01, snow) * 0.95 * e;
    float grow = 1.45 * (1.0 - pow(1.0 - clamp((uT - 0.95) / (B - 0.95), 0.0, 1.0), 2.0)) + 0.25 * (1.0 - exp(-max(u, 0.0) * 8.0)) * step(0.0, u), fade = 1.0 - smoothstep(0.55, 1.15, u);
    float g = crystal(rot(0.35 * (uT - B)) * p, grow); float pw = 0.8 + 1.8 * exp(-max(u, 0.0) * 6.0) * step(0.0, u);
    col += mix(vec3(0.50, 0.78, 1.0), vec3(1.0), clamp(g * 0.6, 0.0, 1.0)) * g * pw * fade * step(0.95, uT);
    col += vec3(0.50, 0.70, 0.95) * smoothstep(1.5, 0.0, d) * c * 0.50 * fade;
    if (u > 0.0) col += vec3(0.85, 0.94, 1.0) * (shock(d, u, 0.5, 2.3, 3.6) * 0.9 + shock(d, u - 0.12, 0.4, 1.7, 3.6) * 0.5 + exp(-u * 7.0) * 0.32);
  } else if (u > 0.0) {
    col += vec3(0.95, 0.98, 1.0) * exp(-u * 15.0) * 1.7 * smoothstep(1.5, 0.0, d);
    float o = box(p, CARD, 0.05); col += vec3(0.70, 0.86, 1.0) * exp(-max(o, 0.0) * 10.0) * exp(-u * 2.2) * outside(p, u);
  }
}`,
    // 双疾風: 青い風が走り、2 枚の大きな刃が画面を横切る。両刃が回りながら降りて、十字に斬る
    SOUSHIPPU: `
float cres(vec2 q, float r) { float a = length(q) - r, b = length(q - vec2(-0.26 * r, 0.0)) - r * 0.98; return max(a, -b); }
void paint(vec2 s, vec2 p, float u, inout vec3 col, inout vec3 tint, inout float dark) {
  float e = fieldEnv(), d = length(p);
  if (uFront < 0.5) {
    tint = vec3(0.008, 0.035, 0.10); dark = 0.82 * e;
    // 風の筋
    float y = s.y + 0.06 * sin(s.x * 2.2 + uT * 1.6); float st = 0.0;
    for (int i = 0; i < 3; i++) { float fi = float(i), sc = 26.0 + fi * 22.0, row = floor(y * sc), rn = hash(vec2(row, fi)); float x = fract(s.x * 0.38 - uT * (1.3 + rn * 1.3) + rn * 9.0); st += smoothstep(0.0, 0.5, x) * smoothstep(1.0, 0.93, x) * step(0.62, rn) * smoothstep(0.5, 0.1, abs(fract(y * sc) - 0.5)) * (0.75 - fi * 0.18); }
    col += vec3(0.25, 0.68, 1.0) * st * 0.55 * e;
    col += vec3(0.03, 0.16, 0.42) * fbm(vec2(s.x * 1.6 - uT * 2.6, y * 6.0)) * e;
    // 横切る 2 枚の刃
    for (int i = 0; i < 2; i++) { float sg = i == 0 ? 1.0 : -1.0, k = (uT - 0.78 - float(i) * 0.16) / 0.42; if (k > 0.0 && k < 1.3) {
      vec2 c = vec2(mix(-1.5, 1.5, k) * sg, mix(0.34, -0.22, k) * sg), q = (s - c) * vec2(sg, sg); q = rot(0.35) * q; float f = cres(q, 0.34);
      col += (mix(vec3(0.20, 0.66, 1.0), vec3(0.95, 1.0, 1.0), smoothstep(0.0, -0.05, f)) * smoothstep(0.004, -0.004, f) * 1.7 + vec3(0.15, 0.55, 1.0) * exp(-max(f, 0.0) * 26.0) * 0.8);
      float tr = smoothstep(0.0, -0.9, q.x) * 0.0 + smoothstep(-1.0, 0.1, q.x) * step(q.x, 0.1) * smoothstep(0.33, 0.22, abs(q.y)); col += vec3(0.10, 0.42, 0.95) * tr * (0.3 + 0.7 * noise(vec2(q.x * 2.0, q.y * 46.0))) * 0.55; } }
    // 回る両刃（軌跡の輪）
    float k = clamp((uT - 1.0) / (B - 1.0), 0.0, 1.0), sz = mix(2.6, 1.15, 1.0 - pow(1.0 - k, 2.0)) * (1.0 + 0.9 * (1.0 - exp(-max(u, 0.0) * 6.0)) * step(0.0, u)), R = d / sz;
    vec2 bq = rot(uT * 21.0) * p / sz; float an = fract((ang(bq) + 0.0) * 2.0), trail = pow(1.0 - an, 2.6) * smoothstep(0.02, 0.35, R) * smoothstep(1.02, 0.80, R);
    float bl = abs(bq.x) + abs(bq.y) / 0.13 * (1.0 + 0.5 * step(0.0, bq.x * bq.y)) - 1.0, facet = bq.y * sign(bq.x) > 0.0 ? 1.0 : 0.55;
    float on = smoothstep(0.0, 0.25, k) * (1.0 - smoothstep(0.0, 0.45, u));
    col += (mix(vec3(0.03, 0.26, 0.85), vec3(0.30, 0.80, 1.0), trail) * trail * 1.3 + mix(vec3(0.20, 0.66, 1.0), vec3(0.94, 1.0, 1.0), facet) * smoothstep(0.03, -0.03, bl) * 2.2 + vec3(0.10, 0.45, 1.0) * exp(-max(bl, 0.0) * 7.0) * 0.6) * on;
    if (u > 0.0) col += vec3(0.40, 0.82, 1.0) * (shock(d, u, 0.5, 2.6, 5.0) * 1.3 + shock(d, u - 0.1, 0.4, 1.9, 5.0) * 0.7 + exp(-u * 11.0) * 0.38);
  } else {
    // 十字斬り（2 太刀）
    for (int i = 0; i < 2; i++) { float k = uT - (B - 0.10 + float(i) * 0.09); if (k > 0.0) {
      vec2 dir = normalize(vec2(i == 0 ? 1.0 : -1.0, 0.72)); float al = dot(p, dir), sd = dot(p, vec2(-dir.y, dir.x)) + 0.05 * al * al * 0.3, L = 3.4, head = mix(-L, L, smoothstep(0.0, 0.07, k));
      float w = 0.085 * smoothstep(0.0, 0.04, k) * exp(-max(k - 0.07, 0.0) * 8.0) * smoothstep(L, L * 0.1, abs(al)) + 0.001, m = mix(1.0, outside(p, u), smoothstep(0.06, 0.14, u));
      col += (vec3(0.95, 1.0, 1.0) * smoothstep(w, w * 0.4, abs(sd)) * 2.3 + vec3(0.12, 0.58, 1.0) * exp(-abs(sd) / (w * 2.6 + 0.004)) * 1.3) * step(al, head) * exp(-max(k - 0.10, 0.0) * 5.5) * m; } }
    if (u > 0.0) { col += vec3(0.75, 0.94, 1.0) * exp(-u * 24.0) * 1.5 * smoothstep(1.3, 0.0, d);
      float a = ang(p) + d * 0.10 - u * 0.5, sw = smoothstep(0.55, 0.95, fbm(vec2(cos(a * TAU), sin(a * TAU)) * 2.6 + vec2(d * 1.2 - u * 6.0, uSeed)) * 1.25); col += vec3(0.20, 0.62, 1.0) * sw * outside(p, u) * smoothstep(1.5, 0.5, d) * exp(-u * 3.0) * 1.5; }
  }
}`,
    // 降臨: 天から光が差し、羽が舞う。着地したら光が集まって、ぴかっと光る
    DESCENT: `
void paint(vec2 s, vec2 p, float u, inout vec3 col, inout vec3 tint, inout float dark) {
  float e = smoothstep(D0, D0 + 0.55, uT) * (1.0 - smoothstep(CLR, END - 0.1, uT)), d = length(p), g = smoothstep(TOUCH + 0.05, B, uT), on = step(0.0, u), land = uT - TOUCH;
  if (uFront < 0.5) {
    tint = mix(vec3(0.075, 0.050, 0.045), vec3(0.085, 0.090, 0.19), smoothstep(-0.4, 0.5, s.y)); dark = 0.74 * max(e, smoothstep(0.0, 0.30, uT) * (1.0 - smoothstep(0.5, 0.9, uT)));
    // 手前から盤面へ差す光を、真上から見る: 雲の切れ間（画面の縁に雲）と、カードの所へ注ぐ光の筋
    float a = ang(p), lz = log(d + 0.25), r = pnoise(vec2(a * 18.0 + uT * 0.25, lz * 0.3 + uT * 0.45), 18.0) * 0.6 + pnoise(vec2(a * 47.0 - uT * 0.4, lz * 0.5 + uT * 0.8), 47.0) * 0.4; r = smoothstep(0.42, 0.86, r);
    float reach = smoothstep(0.0, 1.0, (uT - D0) * 1.5), down = smoothstep(0.65, TOUCH, uT);
    col += mix(vec3(1.0, 0.72, 0.34), vec3(1.0, 0.94, 0.80), exp(-d * 0.6)) * r * exp(-d * 0.30) * 0.85 * e * reach;
    float rim = length(s * vec2(0.62, 1.0)), cl = fbm(rot(uT * 0.05) * s * 3.0 + 4.0), cloud = smoothstep(0.24, 0.60, rim + (cl - 0.5) * 0.45);
    col += mix(vec3(0.30, 0.22, 0.24), vec3(1.0, 0.86, 0.62), smoothstep(0.38, 0.78, cl)) * cloud * 0.55 * e;
    // 光だまり。降りてくるほど小さく、明るくなる
    float w = mix(2.3, 1.05, down) * (1.0 - 0.5 * g); col += mix(vec3(1.0, 0.74, 0.34), vec3(1.0, 0.96, 0.84), exp(-d * 1.2)) * smoothstep(w, w * 0.15, d) * (0.34 + 0.42 * down) * e * reach * (1.0 - smoothstep(0.05, 0.50, u));
    // 降りてくる姿の影（高いほど大きく薄く、離れて落ちる）
    float hi = pow(1.0 - clamp((uT - 0.65) / (TOUCH - 0.65), 0.0, 1.0), 1.9), sh = smoothstep(0.10 + 1.1 * hi, -0.10 - 0.4 * hi, box(p - vec2(0.55, -0.85) * hi, CARD * (1.0 + 0.5 * hi), 0.05)) * mix(0.55, 0.18, hi) * smoothstep(0.65, 1.1, uT) * (1.0 - smoothstep(0.0, 0.25, land));
    col *= 1.0 - sh;
    // 着いたら静かな輪が広がる
    if (land > 0.0) for (int i = 0; i < 2; i++) { float q = land - float(i) * 0.14; if (q > 0.0) { float R = 0.45 + 2.3 * (1.0 - exp(-q * 3.0)); col += vec3(1.0, 0.86, 0.54) * smoothstep(0.16, 0.0, abs(d - R)) * exp(-q * 3.4) * 0.80; } }
    // 光が集まる: 吸い込まれる光の筋と、縮む輪
    float an = ang(p), lg = log(d + 0.2), st = pow(pnoise(vec2(an * 40.0, lg * 1.6 + uT * 5.0), 40.0), 3.0), k = g * (1.0 - on);
    col += vec3(1.0, 0.86, 0.52) * st * smoothstep(3.4 - 2.0 * g, 0.6, d) * k * 1.5;
    col += vec3(1.0, 0.88, 0.58) * exp(-d * (3.2 - 1.6 * g)) * k * 1.0;
    if (u > 0.0) {
      col += vec3(1.0, 0.86, 0.50) * (shock(d, u, 0.5, 2.6, 3.8) * 1.0 + exp(-u * 8.0) * 0.50);
      // 一瞬だけ開く後光
      vec2 h = p - vec2(0.0, 0.05); float R = length(h), sp = ang(rot(uT * 0.5) * h), ray = pow(0.5 + 0.5 * cos(sp * TAU * 16.0), 5.0);
      col += vec3(1.0, 0.82, 0.42) * (ray * smoothstep(0.50, 0.75, R) * smoothstep(0.9 + 1.5 * (1.0 - exp(-u * 9.0)), 0.6, R) * 1.2 + line(R - 0.92, 0.022) * 0.8) * exp(-u * 3.6);
    }
  } else {
    float gl = box(p, CARD, 0.05), k = g * (1.0 - on);
    col += vec3(1.0, 0.90, 0.62) * exp(-max(gl, 0.0) * 12.0) * k * k * 0.95;
    if (u > 0.0) {
      // ぴかっ: 十字の光
      float q = exp(-u * 9.0), L = 2.6 * (1.0 - exp(-u * 26.0)); vec2 c = abs(p - vec2(0.0, 0.05));
      float fl = smoothstep(0.075 * q + 0.004, 0.0, c.y) * smoothstep(L, 0.0, c.x) + smoothstep(0.075 * q + 0.004, 0.0, c.x) * smoothstep(L * 0.8, 0.0, c.y);
      vec2 x = abs(rot(0.785) * (p - vec2(0.0, 0.05))); fl += 0.5 * (smoothstep(0.05 * q + 0.003, 0.0, x.y) * smoothstep(L * 0.5, 0.0, x.x) + smoothstep(0.05 * q + 0.003, 0.0, x.x) * smoothstep(L * 0.5, 0.0, x.y));
      col += vec3(1.0, 0.96, 0.84) * (fl * exp(-u * 6.5) * 2.4 + exp(-u * 15.0) * 2.0 * smoothstep(1.6, 0.0, d));
      col += vec3(1.0, 0.84, 0.48) * exp(-max(gl, 0.0) * 8.0) * exp(-u * 3.5) * 0.7 * outside(p, u);
    }
  }
}`,
    // yoRuka の超進化: 盤面に影が広がって黒い水面になり、水の下から姿が近づいて、水面を割って現れる。真上から見た絵なので、波紋は正円
    SHADOW_SEA: `
float seaCover(vec2 p) {   // 影の広がり（カードの所から丸く広がり、そこへ引く）
  float n = fbm(p * 1.1 + vec2(uT * 0.4, 3.0)) - 0.5, d = length(p) + n * 1.5;
  float R = 14.0 * pow(smoothstep(D0, B - 0.25, uT), 1.6) * (1.0 - pow(smoothstep(CLR - 0.1, END - 0.12, uT), 0.5));
  return smoothstep(R, R - 0.45, d) * smoothstep(0.02, 0.3, R);
}
// 丸く広がる波紋 1 つ。x = 外向きの傾き, y = 波の頂（2〜3 本連なる）
vec2 ripple(float r, float R, float w) { float x = (r - R) / w, e = exp(-x * x * 0.5); return vec2(-sin(x * 2.4), max(cos(x * 2.4), 0.0) * e) * e; }
// 平らな黒い水面。ゆっくり動く暗い映り込みの上に、正円の波紋の光だけが立つ
vec3 sea(vec2 p) {
  float r = length(p), u = uT - B, near = exp(-r * 0.36); vec2 dir = p / max(r, 0.001), rp = vec2(0.0);
  for (int i = 0; i < 3; i++) { float n = float(i), t1 = uT - (0.56 + 0.22 * n), t2 = u - 0.20 * n;
    if (t1 > 0.0) rp += ripple(r, t1 * 2.4, 0.07 + 0.05 * t1) * exp(-t1 * 1.8) * 0.9;
    if (t2 > 0.0) rp += ripple(r, 0.35 + 5.6 * (1.0 - exp(-t2 * 1.2)), 0.10 + 0.10 * t2) * exp(-t2 * 1.25) * (1.35 - 0.3 * n); }
  // 映り込み: 横に長くゆれる。波紋の所で少しずれる
  vec2 q = vec2(p.x * 0.30, p.y * 0.62) + dir * rp.x * 0.16; vec2 w = vec2(noise(q * 2.2 + vec2(uT * 0.30, 1.0)), noise(q * 2.2 + vec2(8.0, -uT * 0.26))) - 0.5;
  float env = fbm(q * 1.5 + w * 0.9 + vec2(uT * 0.10, uT * 0.05)), fine = noise(vec2(p.x * 2.1 + w.x * 3.0 + uT * 0.5, p.y * 7.5 + w.y * 5.0 - uT * 0.7)) * noise(vec2(p.x * 1.3 - uT * 0.4, p.y * 3.1 + w.x * 4.0 + 5.0));
  vec3 k = mix(vec3(0.007, 0.006, 0.011), vec3(0.098, 0.090, 0.118), smoothstep(0.36, 0.80, env));
  k += mix(vec3(0.19, 0.18, 0.22), vec3(0.36, 0.28, 0.54), near) * smoothstep(0.38, 0.72, fine) * (0.25 + 0.6 * near) * smoothstep(0.5, 2.0, r);
  float lit = max(rp.x * dot(dir, vec2(-0.55, 0.83)), 0.0);
  k *= 1.0 - 0.55 * clamp(-rp.x * dot(dir, vec2(-0.55, 0.83)), 0.0, 1.0);
  return k + mix(vec3(0.40, 0.37, 0.48), vec3(0.62, 0.50, 0.88), near) * (lit * 0.80 + rp.y * rp.y * 0.42) * (0.55 + 0.9 * env);
}
void paint(vec2 s, vec2 p, float u, inout vec3 col, inout vec3 tint, inout float dark) {
  float cov = seaCover(p), r = length(p), bx = box(p / uCard, CARD, 0.05) * uCard, out_ = smoothstep(-0.015, 0.02, bx);
  float come = smoothstep(${(SEA_SHOW_MS / 1000).toFixed(3)}, B, uT), calm = 1.0 - smoothstep(CLR - 0.1, CLR + 0.35, uT);
  if (uFront < 0.5) {
    float edge = cov * (1.0 - cov) * 4.0;
    tint = sea(p); dark = cov * mix(0.965, 0.90, smoothstep(2.0, 6.0, r));   // 盤面がうっすら透ける
    col += vec3(0.24, 0.20, 0.33) * edge * edge * 0.20;
    // 水の下から近づく光と、現れた後にカードの縁からもれる光
    col += vec3(0.46, 0.28, 0.80) * exp(-max(bx, 0.0) * 3.2) * calm * (come * come * 0.34 * step(u, 0.0) + step(0.0, u) * (0.20 + 0.45 * exp(-u * 4.0))) * cov;
    // 手前へ浮いた分だけ、水面に影が離れて落ちる
    float lift = max(uCard - 1.0, 0.0) * step(0.0, u), sh = smoothstep(0.16, -0.06, box(p - vec2(0.5, -0.8) * lift, CARD * uCard, 0.05));
    col *= 1.0 - 0.7 * sh * smoothstep(0.0, 0.06, lift);
  } else {
    // 水の下: ゆらぐ水がカードにかかっている
    float inn = 1.0 - out_, wet = inn * (1.0 - smoothstep(0.0, 0.05, u)) * cov;
    // 水面を割った後: 黒い水が、カードの真ん中から縁へ流れ落ちる
    vec2 q = p / uCard; float cd = 1.0 + box(q, CARD, 0.05) / 0.372, n = noise(q * 7.0 + vec2(3.0, uT * 1.5)) * 0.6 + noise(q * 17.0 + vec2(uT * 2.0, 9.0)) * 0.4;
    float cut = mix(0.16, 1.45, pow(clamp(u / 0.58, 0.0, 1.0), 0.75)), cv = cd * 0.75 + n * 0.62 - cut, coat = inn * smoothstep(-0.02, 0.05, cv) * step(0.0, u), lip = inn * smoothstep(0.10, 0.0, abs(cv)) * step(0.0, u) * (1.0 - smoothstep(0.45, 0.7, u));
    // しぶき: 真上から見た水の冠。外へ走って、ちぎれて消える
    float th = ang(p), sp = 0.0, rimS = 0.0;
    for (int i = 0; i < 4; i++) { float n = float(i); vec2 c = drops(r, fract(th + n * 0.137), u - 0.02 * n, 15.0 + 7.0 * n, 2.9 - 0.45 * n, 2.0 + 3.0 * n); sp = max(sp, c.x); rimS = max(rimS, c.x * c.y); }
    sp *= out_; rimS *= out_;
    vec3 k = sea(p); k = mix(k, vec3(0.010, 0.008, 0.016) + vec3(0.17, 0.15, 0.22) * n * n, coat);
    k = mix(k, vec3(0.014, 0.011, 0.022) + vec3(0.62, 0.54, 0.80) * rimS + vec3(0.075, 0.058, 0.115), sp);
    tint = k; dark = max(max(wet * mix(1.0, 0.46, come), coat * mix(0.5, 0.92, smoothstep(0.0, 0.10, u))), sp * 0.95);
    col += vec3(0.60, 0.42, 0.95) * lip * 0.45;
    float flash = exp(-max(u, 0.0) * 9.0) * step(0.0, u); col += vec3(0.60, 0.42, 1.0) * exp(-abs(bx) * 7.0) * flash * 0.9;
    // 盤面に落ち着いた時、縁に紫の光が走る
    col += vec3(0.62, 0.34, 1.0) * exp(-abs(bx) * 22.0) * smoothstep(0.45, 0.78, u) * (1.0 - smoothstep(0.95, 1.6, u)) * 1.0;
  }
}`,
    // yoRuka の登場時の破壊: 闇が落ち、一太刀。黒い裂け目が残り、一拍おいて切れる
    DARK_CUT: `
void paint(vec2 s, vec2 p, float u, inout vec3 col, inout vec3 tint, inout float dark) {
  vec2 dir = vec2(cos(CUTANG), sin(CUTANG)), nrm = vec2(-dir.y, dir.x); float al = dot(p, dir), sd = dot(p, nrm);
  float k = uT - (B - 0.055), e = smoothstep(0.0, B - 0.10, uT) * (1.0 - smoothstep(CLR, END - 0.05, uT)), L = 3.6;
  vec2 w = vec2(fbm(s * 2.0 + vec2(-uT * 0.9, 1.0)), fbm(s * 2.0 + vec2(uT * 0.5, 8.0))) - 0.5; float m = fbm(vec2(s.x * 1.7 - uT * 0.8, s.y * 3.4) + w * 2.2);
  if (uFront < 0.5) {
    // 登場と同じ墨絵の画面（和紙と黒い霞）。霞は刃の方へ流れる
    float fib = noise(vec2(s.x * 260.0, s.y * 34.0)) * 0.5 + noise(vec2(s.x * 30.0, s.y * 240.0)) * 0.5, wash = fbm(s * 2.6 + 5.0);
    vec3 paper = vec3(0.80, 0.77, 0.72) * (0.90 + 0.14 * fib) * (0.78 + 0.30 * wash);
    float vig = smoothstep(0.30, 0.95, length(s * vec2(0.62, 1.05))), ink = clamp(smoothstep(0.66, 0.92, m + 0.30 * vig) * 0.85 + vig * 0.30, 0.0, 1.0);
    dark = e * mix(0.56, 0.92, ink); tint = mix(paper, vec3(0.018, 0.014, 0.026), smoothstep(0.0, 0.6, ink));
  } else {
    // 抜く前: 細い闇の筋が、切る線へ集まる
    float pre = smoothstep(0.08, B - 0.06, uT) * step(k, 0.0), pr = pnoise(vec2(al * 1.6 - uT * 9.0, 2.0), 999.0);
    float pl = smoothstep(0.13 * (1.0 - pre) + 0.014, 0.0, abs(sd)) * smoothstep(L * pre, L * pre - 1.2, abs(al)) * pre; dark = pl * smoothstep(0.25, 0.6, pr) * 0.9; tint = vec3(0.01, 0.006, 0.02);
    if (k > 0.0) {
      float head = mix(-L, L + 0.9, smoothstep(0.0, 0.065, k)), on = smoothstep(0.0, 0.9, head - al), tp = max(1.0 - al * al / (L * L), 0.0), keep = 1.0 - smoothstep(CLR - B + 0.02, CLR - B + 0.36, k);
      // 一瞬だけ、まわりが真っ黒に落ちる
      float black = smoothstep(0.0, 0.02, k) * (1.0 - smoothstep(0.06, 0.13, k)) * 0.90; dark = max(dark, black); tint = vec3(0.008, 0.005, 0.014);
      // 裂け目: 真っ黒の芯 + 両側へ燃え立つ闇
      float open = (0.060 * exp(-k * 7.0) + 0.026) * pow(tp, 0.8) * keep * smoothstep(0.0, 0.03, k), side = abs(sd);
      float f = fbm(vec2(al * 2.2 - sign(sd) * 3.0, side * 3.2 - uT * 4.2)), f2 = fbm(vec2(al * 5.5 + 4.0, side * 5.0 - uT * 6.5));
      float flame = (0.14 + 0.52 * (1.0 - exp(-k * 16.0))) * pow(tp, 1.1) * keep * (0.42 + 0.7 * exp(-k * 2.4)), fl = smoothstep(0.03, -0.07, side - flame * (f * 1.5 + f2 * 0.7 - 0.30)) * on * smoothstep(0.0, 0.14, tp);
      float gap = smoothstep(open + 0.006, open - 0.004, side) * step(0.002, open) * on;
      tint = mix(tint, mix(vec3(0.010, 0.007, 0.018), vec3(0.17, 0.12, 0.25), smoothstep(0.48, 0.80, f2) * 0.7), fl * (1.0 - black)); dark = max(dark, fl * 0.96);
      float fe = fl * (1.0 - fl) * 4.0; col += vec3(0.42, 0.22, 0.72) * fe * 0.22 * keep * exp(-k * 4.0);
      tint = mix(tint, vec3(0.004, 0.0, 0.010), gap); dark = max(dark, gap);
      // 刃の光: 当たりは太く白く、その後は細い筋で残る
      float wl = (0.030 * exp(-k * 11.0) + 0.0055) * (0.25 + 0.75 * tp) , ed = abs(side - open);
      col += (vec3(1.0, 0.97, 1.0) * smoothstep(wl, wl * 0.25, ed) * (2.6 * exp(-k * 2.6) + 0.35) + vec3(0.50, 0.26, 0.84) * exp(-ed / (wl * 2.8)) * (0.8 * exp(-k * 4.0) + 0.12)) * on * keep * smoothstep(0.0, 0.12, tp);
      // 切れた時、切り口からもう一度光がもれる
      float v = uT - ${(CUT_SPLIT_MS.DARK_CUT / 1000).toFixed(3)}; if (v > 0.0) col += vec3(0.62, 0.34, 1.0) * exp(-side * 9.0) * smoothstep(1.5, 0.0, abs(al)) * exp(-v * 9.0) * 1.4;
    }
  }
}`,
    // yoRuka の超進化時の破壊（次元斬）: 無数の太刀筋が空間に走って止まり、空間ごと砕ける
    SPACE_CUT: `
const float CUTS = 13.0;
void paint(vec2 s, vec2 p, float u, inout vec3 col, inout vec3 tint, inout float dark) {
  float e = smoothstep(0.0, 0.16, uT) * (1.0 - smoothstep(CLR, END - 0.1, uT)), px = uH / uRes.y, gone = max(u, 0.0);
  vec2 a = (uPos - 0.5 * uRes) / uRes.y, b = (uPos2 - 0.5 * uRes) / uRes.y, c = 0.5 * (a + b);
  // 砕けた後は、かけらがまわりへ広がって落ちる
  vec2 q = c + (s - c) / (1.0 + 0.55 * gone); q.y += 0.30 * gone * gone;
  float id = 0.0, edge = 9.0, lines = 0.0, glow = 0.0, hot = 0.0, seam = 0.0;
  for (int i = 0; i < 13; i++) {
    float n = float(i), h1 = hash(vec2(n * 3.1 + 1.0, 4.7)), h2 = hash(vec2(n * 7.7 + 2.0, 1.3)), t = uT - (0.16 + 0.052 * n);
    if (t < 0.0) continue;
    vec2 mid = i == 12 ? c : mod(n, 3.0) < 0.5 ? a : mod(n, 3.0) < 1.5 ? b : mix(a, b, h1);
    float an = i == 12 ? 0.30 : n * 2.399 + (h2 - 0.5) * 0.7; vec2 d = vec2(cos(an), sin(an)), nm = vec2(-d.y, d.x);
    float off = i == 12 ? 0.0 : (h1 - 0.5) * (mod(n, 3.0) < 1.5 ? 0.55 : 1.5) * px;
    vec2 v = s - mid; float sd = dot(v, nm) - off, al = dot(v, d), Ln = 0.55 + 0.9 * h2 + (i == 12 ? 1.0 : 0.0), on = smoothstep(0.0, 0.30, mix(-Ln, Ln + 0.30, smoothstep(0.0, 0.060, t)) - al), tp = clamp(1.0 - abs(al) / Ln, 0.0, 1.0);
    float wd = (0.0075 * exp(-t * 15.0) + max(0.0013, 1.5 / uRes.y)) * (0.55 + 0.7 * tp) * (i == 12 ? 1.9 : 1.0), x = abs(sd);
    lines += smoothstep(wd, wd * 0.2, x) * on * smoothstep(0.0, 0.10, tp) * (2.2 * exp(-t * 9.0) + 0.55);
    glow += exp(-x / (wd * 3.4)) * on * tp * (1.1 * exp(-t * 7.0) + 0.16);
    seam = max(seam, smoothstep(wd * 4.0, wd * 1.5, x) * on * tp);
    hot += exp(-t * 20.0);
    // かけらの番号（切られた線のどちら側にいるか）
    float sq = dot(q - mid, nm) - off; id = fract(id * 1.63 + step(0.0, sq) * (0.37 + 0.31 * h2) + 0.11); edge = min(edge, abs(sq));
  }
  float still = smoothstep(0.84, 0.90, uT) * step(u, 0.0), r1 = hash(vec2(id * 91.0, 3.0)), r2 = hash(vec2(id * 57.0, 8.0));
  if (uFront < 0.5) {
    vec2 w = vec2(fbm(s * 2.0 + vec2(-uT * 0.4, 1.0)), fbm(s * 2.0 + vec2(uT * 0.3, 8.0))) - 0.5; float m = fbm(vec2(s.x * 1.7 - uT * 0.3, s.y * 3.0) + w * 2.0);
    dark = e * clamp(0.60 + 0.26 * smoothstep(0.35, 0.75, m) + 0.16 * (r1 - 0.5) * step(0.2, uT) * step(u, 0.0) + 0.14 * still, 0.0, 0.95);
    tint = mix(vec3(0.008, 0.007, 0.014), vec3(0.130, 0.115, 0.165), smoothstep(0.35, 0.7, m) * 0.7 + 0.35 * r1 * step(u, 0.0));
    col += vec3(0.24, 0.15, 0.40) * (exp(-length(s - a) * 5.0) + exp(-length(s - b) * 5.0)) * 0.55 * e;
  } else if (u < 0.0) {
    // かけらごとに、ガラスのように光の向きが変わる
    float sheen = pow(0.5 + 0.5 * sin(dot(s, vec2(cos(id * 40.0), sin(id * 40.0))) * 9.0 + id * 30.0), 4.0);
    dark = seam * 0.8; tint = vec3(0.01, 0.0, 0.02);
    col += vec3(0.34, 0.28, 0.48) * sheen * (0.10 + 0.14 * still) * step(0.22, uT) * e;
    col += vec3(1.0, 0.97, 1.0) * lines * (1.0 - 0.45 * still) + vec3(0.56, 0.27, 1.0) * glow * 0.75;
    // 砕ける直前、太刀筋がいっせいに光る
    float fl = smoothstep(B - 0.07, B, uT); col += (vec3(1.0, 0.95, 1.0) * seam + vec3(0.55, 0.28, 1.0) * glow) * fl * 1.5;
  } else {
    // 空間が砕けて落ちる
    float life = 1.0 - smoothstep(0.06 + 0.42 * r1, 0.24 + 0.55 * r1, u), sheen = pow(0.5 + 0.5 * sin(dot(q, vec2(cos(id * 40.0 + u * 5.0), sin(id * 40.0 + u * 5.0))) * 9.0 + id * 30.0 + u * 9.0), 3.0);
    float wd = 0.0018 + 0.010 * u * (0.4 + r2), crack = smoothstep(wd, wd * 0.4, edge), rim = smoothstep(wd + 0.0052, wd, edge) * (1.0 - crack);
    dark = life * (1.0 - crack) * (0.16 + 0.50 * r2) ; tint = mix(vec3(0.014, 0.011, 0.022), vec3(0.19, 0.165, 0.25), sheen);
    col += (vec3(0.86, 0.74, 1.0) * rim * 0.85 + vec3(0.44, 0.36, 0.62) * sheen * 0.16) * life;
    col += vec3(0.80, 0.72, 0.95) * exp(-u * 24.0) * 0.34;
    vec2 pa = (gl_FragCoord.xy - uPos) / uH, pb = (gl_FragCoord.xy - uPos2) / uH; col += vec3(0.58, 0.30, 1.0) * (exp(-dot(pa, pa) * 2.4) + exp(-dot(pb, pb) * 2.4)) * exp(-u * 8.0) * 0.75;
  }
}`,
};

// 粒の形: 0 火花・光の筋, 1 紅葉, 2 花びら, 3 羽根, 4 雪, 5 結晶のかけら, 6 墨のしぶき, 7 鳥
interface Look {
    /** 画面を流れる粒・集まる粒・弾ける粒の形 */
    shapes: [number, number, number];
    /** 大きさ（カードの高さに対する倍率） */
    sizes: [number, number, number];
    c1: [number, number, number];
    c2: [number, number, number];
    /** 流れる向きと速さ（画面の高さ / 秒） */
    wind: [number, number];
    /** 弾けた後に落ちる（正）・昇る（負） */
    fall: number;
    /** 山場の粒が、火柱のまわりを回りながら昇る */
    helix?: boolean;
}
const LOOK: Record<ScreenFxTheme, Look> = {
    SENKA: { shapes: [1, 0, 1], sizes: [0.34, 0.060, 0.34], c1: [0.86, 0.10, 0.04], c2: [1.0, 0.50, 0.10], wind: [0.95, -0.20], fall: 0, helix: true },
    AJA: { shapes: [2, 5, 5], sizes: [0.13, 0.10, 0.15], c1: [0.62, 0.86, 1.0], c2: [1.0, 0.72, 0.92], wind: [0.75, -0.22], fall: 0.8 },
    GOD_AJA: { shapes: [3, 0, 3], sizes: [0.22, 0.055, 0.22], c1: [1.0, 0.94, 0.80], c2: [1.0, 0.78, 0.34], wind: [0.06, -0.07], fall: 0 },
    YORUKA: { shapes: [6, 6, 6], sizes: [0.075, 0.15, 0.085], c1: [0.02, 0.012, 0.03], c2: [0.02, 0.012, 0.03], wind: [-0.5, 0.05], fall: -0.25 },
    TSUBUMARU: { shapes: [7, 4, 7], sizes: [0.34, 0.07, 0.50], c1: [0.97, 0.99, 1.0], c2: [0.78, 0.89, 1.0], wind: [0.95, 0.20], fall: -0.75 },
    SOUSHIPPU: { shapes: [0, 0, 5], sizes: [0.045, 0.050, 0.17], c1: [0.55, 0.88, 1.0], c2: [0.16, 0.58, 1.0], wind: [2.4, -0.15], fall: 0.25 },
    MASASAN: { shapes: [0, 0, 5], sizes: [0.050, 0.055, 0.20], c1: [0.34, 0.25, 0.21], c2: [1.0, 0.45, 0.10], wind: [0.07, 0.10], fall: 0 },
    YURI_NT: { shapes: [4, 0, 5], sizes: [0.075, 0.050, 0.13], c1: [0.30, 0.78, 1.0], c2: [0.85, 1.0, 1.0], wind: [0.06, 0.22], fall: 0.25 },
    RUIYU: { shapes: [2, 0, 0], sizes: [0.17, 0.055, 0.060], c1: [0.38, 0.66, 1.0], c2: [0.94, 0.82, 1.0], wind: [0.10, -0.08], fall: 0 },
    DESCENT: { shapes: [3, 0, 0], sizes: [0.27, 0.060, 0.055], c1: [1.0, 0.98, 0.92], c2: [1.0, 0.86, 0.56], wind: [0.05, -0.05], fall: 0.1 },
    SHADOW_SEA: { shapes: [6, 6, 6], sizes: [0.050, 0.075, 0.11], c1: [0.02, 0.012, 0.035], c2: [0.30, 0.23, 0.44], wind: [-0.07, 0.04], fall: 0 },
    DARK_CUT: { shapes: [6, 6, 6], sizes: [0.05, 0.10, 0.10], c1: [0.02, 0.012, 0.03], c2: [0.22, 0.12, 0.38], wind: [-0.5, 0.05], fall: 0.35 },
    SPACE_CUT: { shapes: [0, 0, 5], sizes: [0.03, 0.04, 0.13], c1: [0.34, 0.20, 0.62], c2: [0.86, 0.76, 1.0], wind: [0.05, 0.10], fall: 0.9 },
};

const MOTE_VS = `${HEAD}
attribute vec4 a;
uniform vec3 uShapes, uSizes, uC1, uC2; uniform vec2 uWind; uniform float uFall, uHelix, uGather, uCut;
varying vec2 vDir, vRot; varying vec4 vCol; varying float vLong, vShape, vTurn;
const float TAU = 6.2831853;
vec2 at(float t) {
  if (a.w < 0.42) {
    float dep = 0.55 + 0.9 * a.z; vec2 span = uRes + 2.0 * uH;
    vec2 q = vec2(a.x, a.y) * span + uWind * uRes.y * dep * (t - D0);
    q += vec2(sin(t * 2.3 + a.z * 30.0), cos(t * 1.9 + a.x * 30.0)) * 0.10 * uH;
    return mod(q, span) - uH;
  }
  if (a.w < 0.66) {
    float b = uGather - 0.60 + a.z * 0.28, k = clamp((t - b) / (uGather - 0.03 - b), 0.0, 1.0), pull = pow(k, 2.3), R = mix(2.2 + 2.6 * a.x, 0.02, pull), g = a.y * TAU + 1.6 * k + 4.5 * pull;
    return uPos + uH * R * vec2(cos(g), sin(g));
  }
  if (uHelix > 0.5) {
    float u = max(t - B - a.z * 0.45, 0.0), g = a.y * TAU + u * (5.0 + 3.0 * a.x), R = 0.55 + 0.45 * a.x + 0.9 * u;
    return uPos + uH * R * (1.0 + (1.5 + 3.0 * a.x) * u * (0.8 + u)) * vec2(cos(g), sin(g));   // 手前へ昇るほど外へ
  }
  float u = max(t - uGather - a.z * 0.07, 0.0), go = 1.0 - exp(-u * (2.4 + a.x * 2.4)), g = a.y * TAU, R = 0.30 + (0.8 + 2.3 * a.x * a.x + 0.5 * a.z) * go;
  vec2 home = fract(a.x * 7.3 + a.z) > 0.5 ? uPos2 : uPos;
  if (uCut > 0.5) { g = CUTANG + (a.y - 0.5) * 0.9 + (a.z > 0.5 ? 3.1416 : 0.0); R *= 1.35; home += uH * (a.y - 0.5) * 1.6 * vec2(cos(CUTANG), sin(CUTANG)); }   // 太刀筋に沿って飛ぶ
  return home + uH * (R * vec2(cos(g), sin(g)) - vec2(0.0, uFall * u * u * 1.4));
}
void main() {
  float kind = a.w < 0.42 ? 0.0 : a.w < 0.66 ? 1.0 : 2.0;
  vec2 q = at(uT), m = q - at(uT - 0.022); float speed = length(m), life;
  float r1 = fract(a.x * 13.7 + a.y * 5.1), r2 = fract(a.y * 17.1 + a.z * 3.3);
  vShape = kind < 0.5 ? uShapes.x : kind < 1.5 ? uShapes.y : uShapes.z;
  if (kind < 0.5 && vShape == 7.0 && r1 < 0.62) vShape = 4.0;   // 鳥の間に雪
  float size = (kind < 0.5 ? uSizes.x : kind < 1.5 ? uSizes.y : uSizes.z) * uH * (0.45 + 0.9 * r1);
  if (kind < 0.5 && vShape == 4.0) size *= 0.42;
  if (kind < 0.5) { size *= 0.55 + 0.6 * a.z + 1.6 * smoothstep(0.86, 1.0, a.z); life = smoothstep(D0 + 0.05 + 0.25 * r2, D0 + 0.35 + 0.25 * r2, uT) * (1.0 - smoothstep(CLR + 0.15 * r2, END - 0.1, uT)); }
  else if (kind < 1.5) { float b = uGather - 0.60 + a.z * 0.28; life = smoothstep(b, b + 0.14, uT) * step(uT, uGather - 0.015); }
  else { float u = uT - (uHelix > 0.5 ? B + a.z * 0.45 : uGather + a.z * 0.07), L = uHelix > 0.5 ? 0.9 : 0.55 + 0.45 * r2; life = step(0.0, u) * pow(max(1.0 - u / L, 0.0), 0.9); if (vShape > 0.5) life = min(life * 2.2, 1.0); }
  // 流れる粒は奥行きで、集まる・弾ける粒は半分ずつ、裏と手前に分ける
  float near = kind < 0.5 ? step(0.62, a.z) : step(0.45, r2);
  if (kind > 1.5 && uHelix > 0.5) { near = 1.0; size *= 1.0 + 1.5 * max(uT - B - a.z * 0.45, 0.0); }
  if (abs(near - uFront) > 0.5) life = 0.0;
  vLong = vShape < 0.5 ? clamp(speed / size * 1.7, 0.0, 6.0) : vShape == 6.0 ? clamp(speed / size * 0.8, 0.0, 2.0) : 0.0;
  vDir = speed > 1e-3 ? m / speed : vec2(0.0, 1.0);
  float spin = a.y * TAU + uT * (kind < 0.5 ? 2.5 : 6.0) * (r1 - 0.5) * 2.0; if (vShape == 7.0) spin = 0.15 * sin(uT * 3.0 + a.y * 9.0);
  vRot = vec2(cos(spin), sin(spin));
  vTurn = vShape == 7.0 ? sin(uT * (26.0 + 9.0 * r1) + a.y * 40.0) : cos(uT * (3.0 + 5.0 * r2) + a.x * 40.0);
  vCol = vec4(mix(uC1, uC2, vShape == 6.0 ? step(0.72, r2) : r2), life);
  gl_PointSize = max(size * (1.0 + vLong) * 1.5, 2.0);
  gl_Position = life > 0.003 ? vec4(q / uRes * 2.0 - 1.0, 0.0, 1.0) : vec4(9.0, 9.0, 0.0, 1.0);
}`;
export const MOTE_FS = `
precision highp float;
varying vec2 vDir, vRot; varying vec4 vCol; varying float vLong, vShape, vTurn;
float fill(float d, float w) { return smoothstep(w, -w, d); }
void main() {
  vec2 c = (gl_PointCoord - 0.5) * 2.0; c.y = -c.y; vec3 col = vec3(0.0); float al = 0.0;
  if (vShape < 0.5 || vShape == 6.0) {
    float along = dot(c, vDir) * (1.0 + vLong), side = dot(c, vec2(-vDir.y, vDir.x)) * (1.0 + vLong);
    float tail = along < 0.0 ? along / (1.0 + vLong * 0.85) : along * 1.25, w = along < 0.0 ? 1.0 + 1.6 * clamp(-along / (1.0 + vLong), 0.0, 1.0) : 1.0, r2 = tail * tail + side * side * w * w;
    if (vShape < 0.5) { float g = (exp(-r2 * 4.5) + 0.9 * exp(-r2 * 22.0)) * smoothstep(1.0, 0.75, length(c)); col = 1.0 - exp(-(vCol.rgb * g + vec3(1.0) * exp(-r2 * 26.0) * 0.7) * vCol.a * 1.6); al = max(col.r, max(col.g, col.b)); }
    else { float f = smoothstep(0.62, 0.40, sqrt(r2)); al = f * vCol.a; col = vCol.rgb * al; }
  } else {
    vec2 q = mat2(vRot.x, -vRot.y, vRot.y, vRot.x) * c * 1.5; float d, shade = 1.0;
    if (vShape < 1.5) { q.x /= 0.35 + 0.65 * abs(vTurn); float t = atan(q.x, q.y), r = length(q), k = abs(fract(t / 6.2831853 * 7.0 + 0.5) - 0.5) * 2.0;
      float R = mix(0.34, 0.98, pow(1.0 - k, 1.5)) * (0.70 + 0.30 * cos(t)) ; if (abs(t) > 2.75) R = 0.26; d = r - R; float stem = max(abs(q.x) - 0.035, abs(q.y + 0.55) - 0.42); d = min(d, stem); shade = 0.72 + 0.28 * smoothstep(0.0, 0.10, k) + 0.25 * vTurn; }
    else if (vShape < 2.5) { q.x /= 0.30 + 0.70 * abs(vTurn); q.y += 0.15; float w = 0.52 * sqrt(max(1.0 - pow((q.y - 0.10) / 0.80, 2.0), 0.0)) * (0.72 + 0.30 * q.y); d = abs(q.x) - w; d = max(d, 0.10 - length(q - vec2(0.0, 0.95))); d = max(d, abs(q.y - 0.1) - 0.8); shade = 0.80 + 0.25 * q.y; }
    else if (vShape < 3.5) { q.x += 0.18 * q.y * q.y; q.x /= 0.45 + 0.55 * abs(vTurn); float w = 0.25 * sqrt(max(1.0 - q.y * q.y, 0.0)) * (1.0 - 0.35 * q.y); w *= 1.0 - 0.25 * step(0.80, fract(q.y * 5.0 + abs(q.x) * 3.0)); d = max(abs(q.x) - w, abs(q.y) - 0.98); shade = 0.74 + 0.26 * smoothstep(0.0, 0.05, abs(q.x)); }
    else if (vShape < 4.5) { d = length(c) * 1.25 - 0.62; shade = 1.0; al = exp(-dot(c, c) * 5.0) * vCol.a; col = vCol.rgb * al; gl_FragColor = vec4(col, al); return; }
    else if (vShape < 5.5) { q.x /= 0.40 + 0.60 * abs(vTurn); d = abs(q.x) / 0.30 + abs(q.y) / 0.98 - 1.0; d *= 0.25; shade = q.x > 0.0 ? 1.15 : 0.62 + 0.25 * step(0.0, q.y); }
    else { // 鳥: 羽ばたく 2 枚の翼と体
      vec2 b = c * 1.12; b.x += 0.10 * b.y; float f = vTurn, w = abs(b.x), arch = 0.02 + f * (0.95 * w - 0.62 * w * w) - 0.10 * w * (1.0 - f), th = 0.235 * pow(max(1.0 - w, 0.0), 0.75) * smoothstep(-0.25, 0.30, w);
      d = max(abs(b.y - arch + 0.35 * th) - th, w - 0.96); vec2 bd = b - vec2(0.0, -0.05); float body = length(bd * vec2(1.25, 0.72)) - 0.235, tail = max(abs(bd.x) - 0.10 - 0.18 * (-bd.y - 0.3), abs(bd.y + 0.45) - 0.20); d = min(d, min(body, tail)); shade = 0.80 + 0.22 * step(arch, b.y); }
    float f = fill(d, 0.035); al = f * vCol.a; col = clamp(vCol.rgb * shade, 0.0, 1.0) * al;
    if (vShape > 4.5 && vShape < 5.5) col = min(col + vec3(0.5) * f * vCol.a * smoothstep(0.86, 1.0, abs(vTurn)), vec3(al));
  }
  gl_FragColor = vec4(min(col, vec3(al)), al);
}`;

interface Gear {
    canvas: HTMLCanvasElement;
    gl: WebGLRenderingContext;
    quads: Partial<Record<ScreenFxTheme, WebGLProgram>>;
    /** 裏で組み立てている途中の物 */
    started: Partial<Record<ScreenFxTheme, WebGLProgram>>;
    mote: WebGLProgram;
    quadBuf: WebGLBuffer;
    moteBuf: WebGLBuffer;
    /** シェーダーに渡す絵（読み終わるまでは透明） */
    art: Partial<Record<ScreenFxTheme, WebGLTexture>>;
    /** 氷の家紋の欠片（あじゃ） */
    shards?: { prog: WebGLProgram; buf: WebGLBuffer; count: number };
}
const MOTES = 520;
let gear: Gear | null | undefined;
/** 最後に画面へ描いた時刻 */
let drawnAt = -1000;

/** 組み立てを始めるだけ（端末によっては裏で進む）。できたかは finishProgram が確かめる */
export function startProgram(gl: WebGLRenderingContext, vs: string, fs: string): WebGLProgram {
    const p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
        const s = gl.createShader(type)!;
        gl.shaderSource(s, src);
        gl.compileShader(s);
        gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    return p;
}
export function finishProgram(gl: WebGLRenderingContext, p: WebGLProgram): WebGLProgram {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        throw new Error((gl.getAttachedShaders(p) ?? []).map(s => gl.getShaderInfoLog(s)).filter(Boolean).join('\n') || gl.getProgramInfoLog(p) || 'link');
    }
    return p;
}
const quadSource = (theme: ScreenFxTheme) => LIB + PAINT[theme] + MAIN;

export function openGear(): Gear | null {
    if (gear !== undefined) return gear;
    gear = null;
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true });
    if (!gl) return null;
    canvas.addEventListener('webglcontextlost', () => { gear = undefined; });
    const quadBuf = gl.createBuffer()!, moteBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    let s = 20270102;
    const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    gl.bindBuffer(gl.ARRAY_BUFFER, moteBuf);
    gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from({ length: MOTES * 4 }, rnd), gl.STATIC_DRAW);
    gl.enable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gear = { canvas, gl, quads: {}, started: {}, art: {}, mote: finishProgram(gl, startProgram(gl, MOTE_VS, MOTE_FS)), quadBuf, moteBuf };
    return gear;
}

/** まささんの登場に使う絵 */
export const MOAI_ART = { moai: 'fx/moai.webp', shards: 'fx/moai_shards.webp', blast: 'fx/blast.webp' };
/** シェーダーに渡す絵と、一緒に読んでおく絵 */
const FX_ART: Partial<Record<ScreenFxTheme, { file: string; uniform: string; also: string[] }>> = {
    MASASAN: { file: MOAI_ART.blast, uniform: 'uBlast', also: [MOAI_ART.moai, MOAI_ART.shards] },
    SENKA: { file: 'fx/crest.webp', uniform: 'uCrest', also: [] },
    AJA: { file: 'fx/crest.webp', uniform: 'uCrest', also: [] },
    RUIYU: { file: 'fx/fox_seal.webp', uniform: 'uSeal', also: [] },
};
const artUrl = (file: string) => import.meta.env.BASE_URL + file;
export const moaiUrl = artUrl;
const held: HTMLImageElement[] = [];
function loadArt(mine: Gear, theme: ScreenFxTheme): void {
    const art = FX_ART[theme];
    if (!art || mine.art[theme]) return;
    const { gl } = mine, texture = mine.art[theme] = gl.createTexture()!;
    const put = (source?: HTMLImageElement) => {
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        if (source) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source);
        else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array(3));
        for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, key, value);
    };
    put();
    for (const file of [art.file, ...art.also]) {
        const image = new Image();
        image.src = artUrl(file);
        held.push(image);
        void image.decode().then(() => { if (file === art.file && gear === mine) afterScreenFx(() => put(image)); }).catch(() => { /* 絵が読めない時は、光と粒だけで見せる */ });
    }
}

/** 氷の家紋が現れる時刻と、左下から割れ始める時刻 */
const ICE_SHOW_MS = 1470, ICE_BREAK_MS = 2130;
function drawShards(mine: Gear, ms: number, w: number, h: number, x: number, y: number, cardPx: number): void {
    const { gl } = mine;
    if (!mine.shards) {
        const mesh = buildShards(), buf = gl.createBuffer()!;
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW);
        mine.shards = { prog: finishProgram(gl, startProgram(gl, SHARD_VS, SHARD_FS)), buf, count: mesh.length / SHARD_STRIDE };
    }
    const { prog, buf, count } = mine.shards, used: number[] = [];
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    let from = 0;
    for (const [name, size] of SHARD_ATTRS) {
        const at = gl.getAttribLocation(prog, name);
        if (at >= 0) { gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, size, gl.FLOAT, false, SHARD_STRIDE * 4, from * 4); used.push(at); }
        from += size;
    }
    const u = (name: string) => gl.getUniformLocation(prog, name);
    gl.uniform1f(u('uT'), ms / 1000);
    gl.uniform1f(u('uH'), cardPx);
    gl.uniform1f(u('K0'), ICE_SHOW_MS / 1000);
    gl.uniform1f(u('K1'), ICE_BREAK_MS / 1000);
    gl.uniform2f(u('uRes'), w, h);
    gl.uniform2f(u('uPos'), x, h - y);
    if (mine.art.AJA) gl.bindTexture(gl.TEXTURE_2D, mine.art.AJA);
    gl.uniform1i(u('uCrest'), 0);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, count);
    for (const at of used) gl.disableVertexAttribArray(at);
}

const busy = () => performance.now() - drawnAt < 500;
/** ほかの演出（カードの進化）も同じ WebGL で描く。描いた時刻を記しておくと、その間は重い準備を始めない */
export const markScreenFxDrawn = (): void => { drawnAt = performance.now(); };
/** 画面いっぱいの演出が終わってから run を呼ぶ（重い準備で演出を引っかけない） */
export function afterScreenFx(run: () => void): void {
    if (busy()) setTimeout(() => afterScreenFx(run), 400); else run();
}

/** 手の空いている間に、裏で準備を進める（対戦を止めない）。裏で進められない端末では、その場で準備する */
export function prepareEntranceFx(theme: ScreenFxTheme): void {
    try {
        const mine = openGear();
        if (!mine || mine.quads[theme] || mine.started[theme]) return;
        loadArt(mine, theme);
        // ほかの演出を描いている間は始めない・仕上げない（引っかかる）
        if (busy()) { afterScreenFx(() => prepareEntranceFx(theme)); return; }
        const ext = mine.gl.getExtension('KHR_parallel_shader_compile');
        if (!ext) { warmEntranceFx(theme); return; }
        const p = mine.started[theme] = startProgram(mine.gl, QUAD_VS, quadSource(theme));
        const poll = () => {
            if (gear !== mine || mine.quads[theme]) return;
            if (!busy() && mine.gl.getProgramParameter(p, ext.COMPLETION_STATUS_KHR)) warmEntranceFx(theme);
            else setTimeout(poll, 60);
        };
        setTimeout(poll, 60);
    } catch { /* 出す時に warmEntranceFx がもう一度試す */ }
}

/** 描く準備（最初だけ時間がかかるので、手札に来たら先に呼ぶ）。描けない端末では false（今までどおりの出し方にする） */
export function warmEntranceFx(theme: ScreenFxTheme): boolean {
    try {
        openGear();
        if (!gear) return false;
        loadArt(gear, theme);
        if (!gear.quads[theme]) {
            gear.quads[theme] = finishProgram(gear.gl, gear.started[theme] ?? startProgram(gear.gl, QUAD_VS, quadSource(theme)));
            // 本当の準備は最初に描いた時に走る端末があるので、小さく 1 回描いておく
            const tiny = [0, 1].map(() => Object.assign(document.createElement('canvas'), { width: 32, height: 18 }));
            drawEntrance(theme, tiny[0], tiny[1], ENTRANCE_TIME[theme].burst, 16, 9, 3);
        }
        return true;
    } catch (error) {
        console.warn('[entranceFx] WebGL で描けないので、今までどおりの出し方にします', error);
        gear = null;
        return false;
    }
}

/** 1 コマ描く。second は斬る相手の 2 枚目。x・y は現れる場所の真ん中（canvas の画素・上が 0）、cardPx はカードの高さ（canvas の画素） */
export function drawEntrance(theme: ScreenFxTheme, back: HTMLCanvasElement, front: HTMLCanvasElement, ms: number, x: number, y: number, cardPx: number, light = false, second?: { x: number; y: number }): void {
    if (!warmEntranceFx(theme) || !gear) return;
    const { canvas, gl, quads, mote, quadBuf, moteBuf } = gear;
    const w = back.width, h = back.height, look = LOOK[theme], time = ENTRANCE_TIME[theme];
    if (w > 32) drawnAt = performance.now();
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    [back, front].forEach((target, layer) => {
        gl.viewport(0, 0, w, h);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        for (const [prog, buf, size, mode, count] of [
            [quads[theme]!, quadBuf, 2, gl.TRIANGLES, 3],
            [mote, moteBuf, 4, gl.POINTS, light ? MOTES / 2 : MOTES],
        ] as const) {
            gl.useProgram(prog);
            gl.bindBuffer(gl.ARRAY_BUFFER, buf);
            const at = gl.getAttribLocation(prog, 'a');
            gl.enableVertexAttribArray(at);
            gl.vertexAttribPointer(at, size, gl.FLOAT, false, 0, 0);
            const u = (name: string) => gl.getUniformLocation(prog, name);
            gl.uniform1f(u('uT'), ms / 1000);
            gl.uniform1f(u('D0'), (theme === 'DESCENT' ? DESCENT_LIGHT_MS : theme === 'SHADOW_SEA' ? SEA_FLOOD_MS : theme === 'DARK_CUT' || theme === 'SPACE_CUT' ? 0 : ENTRANCE_DISSOLVE_MS) / 1000);
            gl.uniform1f(u('B'), time.burst / 1000);
            gl.uniform1f(u('CLR'), time.clear / 1000);
            gl.uniform1f(u('END'), time.end / 1000);
            gl.uniform1f(u('uSeed'), 3.7);
            gl.uniform1f(u('uFront'), layer);
            gl.uniform1f(u('uH'), cardPx);
            gl.uniform1f(u('uCard'), theme === 'SHADOW_SEA' ? seaScale(ms) : 1);
            gl.uniform2f(u('uRes'), w, h);
            gl.uniform2f(u('uPos'), x, h - y);
            gl.uniform2f(u('uPos2'), second?.x ?? x, h - (second?.y ?? y));
            const art = gear!.art[theme];
            if (art && prog !== mote) { gl.bindTexture(gl.TEXTURE_2D, art); gl.uniform1i(u(FX_ART[theme]!.uniform), 0); }
            if (prog === mote) {
                gl.uniform3fv(u('uShapes'), look.shapes);
                gl.uniform3fv(u('uSizes'), look.sizes);
                gl.uniform3fv(u('uC1'), look.c1);
                gl.uniform3fv(u('uC2'), look.c2);
                gl.uniform2fv(u('uWind'), look.wind);
                gl.uniform1f(u('uFall'), look.fall);
                gl.uniform1f(u('uHelix'), look.helix ? 1 : 0);
                gl.uniform1f(u('uCut'), theme === 'DARK_CUT' ? 1 : 0);
                // 粒が集まりきる時刻（yoRuka は切った後、ユウリ-NT は水柱、ルイ・ユーは大きな狐火が弾ける前に集まる）
                gl.uniform1f(u('uGather'), (theme === 'YORUKA' || theme === 'YURI_NT' || theme === 'RUIYU' ? time.clear : time.burst) / 1000);
            }
            gl.blendFunc(gl.ONE, prog === mote ? gl.ONE_MINUS_SRC_ALPHA : gl.ZERO);
            gl.drawArrays(mode, 0, count);
        }
        // 準備の時（w = 32）にも 1 回描いて、出す時に引っかからないようにする
        if (theme === 'AJA' && layer === 1 && (ms >= ICE_SHOW_MS || w === 32)) drawShards(gear!, ms, w, h, x, y, cardPx);
        const ctx = target.getContext('2d');
        if (!ctx) return;
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(canvas, 0, 0);
    });
}
