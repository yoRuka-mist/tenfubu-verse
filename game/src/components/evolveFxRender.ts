// カードを進化させる時の演出を描く（WebGL）。手前に来たカードの裏と表の 2 枚に分けて描く。
// 見た目は「写真に写った光」: にじみ・もや・玉ボケ・差し込む光・レンズの光。はっきりした縁（炎・稲妻・欠片・細い線）は使わない
// 流れ: 玉からの光がカードへ届く（−EVOLVE_POUR_MS〜0。EvolveEnergy.tsx）→ 手前へ来る（〜LIFT）→ 溜める（〜GAP。もやと光の帯がカードへ巻き付く）
// → 光が全部カードへ吸い込まれる（〜EDGE）→ 裏返りと同時にあふれる → 進化後の姿を見せる（〜OUT）→ 盤面へ（LAND）
// カードの動きは EvolutionAnimation.tsx。時刻はここの値を使う。
import { LIB, HEAD, afterScreenFx, finishProgram, markScreenFxDrawn, openGear, startProgram } from './entranceFxRender';

export const EVOLVE_MS = { lift: 700, gap: 2470, flip: 2610, edge: 2700, open: 2750, wind: 4270, out: 4430, land: 4690, done: 5290 } as const;
/** カードが動き出す前に、進化の玉から光が流れてくる長さ。EVOLVE_MS はその後（光が届いた時）からの時刻 */
export const EVOLVE_POUR_MS = 520;
/** 力が脈打つ時刻。だんだん速くなる */
export const EVOLVE_BEATS = [900, 1450, 1900, 2230] as const;

const sec = (ms: number) => (ms / 1000).toFixed(3);
const TIMES = `
const float LIFT = ${sec(EVOLVE_MS.lift)}, GAP = ${sec(EVOLVE_MS.gap)}, EDGE = ${sec(EVOLVE_MS.edge)}, OUT = ${sec(EVOLVE_MS.out)}, LAND = ${sec(EVOLVE_MS.land)};
uniform float uS, uYaw, uSup, uLandH;   // 場面の大きさの基準（画素）, カードの見える幅の割合, 1 = 超進化, 着く所のカードの高さ（画素）
uniform mat3 uCardInv;                         // 画素 → カードの面（縁が ±1）。CSS の perspective・rotate と同じ傾き
uniform vec2 uHome;                            // 手前に来たカードの場所
`;

const QUAD_VS = 'attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }';
const QUAD_FS = `${LIB}${TIMES}
float beats() { float s = 0.0; ${EVOLVE_BEATS.map(b => `s += step(${sec(b)}, uT) * exp(-(uT - ${sec(b)}) * 4.2) * (1.0 - exp(-(uT - ${sec(b)}) * 22.0));`).join(' ')} return s * 1.35; }
// 光の色。弱い所は淡い色、強い所は写真のように白へ飛ぶ（最後に露出をかける）
vec3 lit(float g) {
  vec3 a = mix(vec3(1.0, 0.73, 0.30), vec3(0.47, 0.27, 1.0), uSup), b = mix(vec3(1.0, 0.88, 0.58), vec3(0.80, 0.66, 1.0), uSup), w = mix(vec3(1.0, 0.97, 0.91), vec3(0.97, 0.94, 1.0), uSup);
  g = max(g, 0.0); g *= 0.45 + 0.55 * smoothstep(0.0, 0.50, g); return mix(a, b, smoothstep(0.0, 0.85, g)) * g + w * max(g - 0.5, 0.0) * 0.9;
}
float gauss(float x, float w) { x /= w; return exp(-x * x); }
float soft3(vec2 p) { return noise(p) * 0.56 + noise(mat2(1.6, 1.2, -1.2, 1.6) * p + 3.7) * 0.29 + noise(mat2(1.1, 3.8, -3.8, 1.1) * p + 9.1) * 0.15; }
// ゆっくり渦巻く、光のもや（境目を作らない）。turn = 渦の向き
float mist(vec2 p, float turn, float flow) {
  float r = length(p); vec2 q = rot(turn / (0.55 + r) + uT * 0.10 * sign(turn)) * p * 1.5;
  vec2 w = vec2(soft3(q * 0.8 + vec2(uT * 0.16, uSeed)), soft3(q * 0.8 + vec2(5.2, -uT * 0.13 + uSeed))) - 0.5;
  float m = soft3(q * 0.85 + w * 1.25 + normalize(p + 1e-4) * flow); return 1.25 * m * m * smoothstep(0.20, 0.95, m);
}
// 差し込む光の筋。太さの違う帯がゆっくりすれ違う
float shafts(float th) { float a = pnoise(vec2(th * 9.0 + uT * 0.10, 1.5), 9.0), b = pnoise(vec2(th * 17.0 - uT * 0.16, 5.5), 17.0), c = pnoise(vec2(th * 41.0 + uT * 0.22, 8.5), 41.0); return smoothstep(0.10, 0.80, a * b * 1.75) * (0.75 + 0.5 * c); }
// 傾いた輪の上を流れる、ピントの外れた光の帯。x = 明るさ, y = 奥行き（負 = 手前）。手前ほど太くぼける
vec2 ribbon(vec2 p, float lean, float flat_, float R, float wide, float speed, float seed) {
  vec2 q = rot(lean) * p; q.y /= flat_; float r = length(q), t = ang(q), near = smoothstep(0.35, -0.35, q.y / max(r, 0.001));
  float way = sign(speed), lap = fract((t - uT * abs(speed) * way) * way + seed); R *= 1.0 + 0.07 * sin(t * TAU * 2.0 + uT * 1.1 + seed * 20.0);
  float side = (r - R) * length(vec2(q.x, q.y * flat_)) / max(r, 0.001), w = wide * mix(0.65, 1.7, near) * (0.45 + 0.75 * lap), tail = lap * lap * smoothstep(1.0, 0.93, lap);
  return vec2((gauss(side, w * 0.42) * 0.85 + gauss(side, w) * 0.50 + exp(-abs(side) / (w * 2.6)) * 0.22) * tail * mix(1.0, 0.72, near), q.y);
}
// 奥の半分は裏、手前の半分は表に描く。境目は両方に描いて、つなぎ目を暗くしない
float half2(float y) { return uFront > 0.5 ? smoothstep(0.07, -0.02, y) : smoothstep(-0.14, -0.05, y); }
void main() {
  vec2 p = (gl_FragCoord.xy - uPos) / uS, pl = (gl_FragCoord.xy - uPos2) / uLandH;
  float r = length(p), th = ang(p), front = uFront;
  vec3 flat_ = uCardInv * vec3(gl_FragCoord.xy - uPos, 1.0);
  vec2 half_ = CARD * uH / uS * vec2(max(uYaw, 0.02), 1.0), q = flat_.xy / max(flat_.z, 0.05) * half_, s = q / half_;
  float d = box(q, half_, 0.03), dd = max(d, 0.0), inside = smoothstep(0.006, -0.006, d), rc = uH / uS;
  // 明るい物のまわりに出る、写真のにじみ。近くは濃く、遠くまで薄く届く
  float halo = exp(-dd * 20.0) * 0.55 + exp(-dd * 6.5) * 0.34 + exp(-dd * 2.3) * 0.17;
  vec3 col = vec3(0.0), tint = mix(vec3(0.030, 0.018, 0.006), vec3(0.028, 0.006, 0.066), uSup); float dark = 0.0;

  // ---- 玉からの光を受け取って、カードが光をまとう
  float take = smoothstep(-0.26, 0.0, uT) * exp(-max(uT, 0.0) * 2.6);
  if (take > 0.002) col += lit((front < 0.5 ? (exp(-dd / rc * 5.0) * 0.95 + exp(-dd / rc * 1.7) * 0.42) : inside * 0.34 + exp(-dd / rc * 9.0) * 0.20) * take);

  // ---- 溜め: もやが渦を巻いてカードへ寄り、光がふくらむ
  float c = clamp((uT - 0.50) / (GAP - 0.50), 0.0, 1.0), on = smoothstep(0.25, 1.05, uT) * (1.0 - smoothstep(GAP, GAP + 0.14, uT)), beat = beats();
  if (on > 0.0) {
    float pull = 1.0 - 0.88 * pow(clamp((uT - GAP + 0.10) / 0.22, 0.0, 1.0), 2.0);   // 弾ける前に、光が全部カードへ吸い込まれる
    float charge = 0.22 + 0.78 * c * c + 0.34 * beat;
    if (front < 0.5) {
      float m = mist(p / pull, 1.5 + 1.1 * c, uT * 0.75);
      col += lit((halo * (0.35 + 1.05 * charge) + m * exp(-r * r * 0.55 / pull) * (0.45 + 1.25 * charge) + shafts(th) * exp(-dd * 1.5 / pull) * smoothstep(0.0, 0.25, dd) * (0.10 + 0.62 * c * c + 0.22 * beat)) * on);
      float k; ${EVOLVE_BEATS.map(b => `k = (uT - ${sec(b)} + 0.42) / 0.42; if (k > 0.0 && k < 1.0) col += lit(gauss(r - mix(1.9, 0.42, k * k), 0.24) * k * 0.20 * (0.6 + 1.3 * m) * on);`).join('\n      ')}
      dark = on * 0.34 * exp(-r * r * 0.5);
    } else {
      float seep = exp(d * (15.0 - 7.0 * c)) * (0.16 + 0.55 * charge), glide = gauss(fract(uT * 0.42 + 0.35) * 4.4 - 2.2 - (s.x + 0.40 * s.y), 0.55);   // 縁から絵の中へ光がしみて、やわらかい照りがゆっくり渡る
      col += lit((seep + glide * (0.10 + 0.16 * c) + mist(q * 1.6 + 3.0, 1.0, uT * 0.5) * 0.55 * c) * inside * on) * 0.85;
      col += lit(exp(-dd * 9.0) * 0.16 * charge * on * (1.0 - inside));   // 縁の光は、絵の上にも少しかぶる
    }
    float grow = 1.0 - pow(1.0 - clamp((uT - 0.30) / 0.85, 0.0, 1.0), 3.0), R = mix(1.75, 0.92 - 0.10 * c + 0.05 * beat, grow) * pull;
    for (int i = 0; i < 3; i++) {
      float k = float(i), come = smoothstep(0.30 + 0.45 * k, 0.95 + 0.45 * k, uT);
      vec2 o = ribbon(p, mix(-0.34, 0.62, k * 0.5) + 0.12 * sin(uT * 0.9 + k * 2.1), 0.30 - 0.05 * k, R * (1.0 + 0.13 * k), 0.070 + 0.022 * k, (k == 1.0 ? -1.0 : 1.0) * (0.42 + 0.50 * c + 0.08 * k), k * 0.37);
      col += lit(o.x * half2(o.y) * come * on * (0.50 + 0.72 * charge));
    }
  }

  // ---- 裏返りと同時に、光があふれる
  float u = uT - EDGE;
  if (u > -0.10) {
    float v = max(u, 0.0), leave = 1.0 - smoothstep(OUT - 0.18, OUT + 0.08, uT), big = 1.0 + 0.25 * uSup, born = smoothstep(0.0, 0.05, u);
    if (front < 0.5 && u > 0.0) {
      float open = 1.0 - exp(-v * 2.7), m = mist(p / (0.55 + 0.75 * open), 1.3 * exp(-v * 0.7) + 0.35, -v * 0.55);
      col += lit(2.6 * exp(-v * 5.0) * exp(-r * r * 0.75) + 1.05 * exp(-v * 1.5) * exp(-r * 1.25));
      col += lit(m * exp(-r * r * 0.26 / big) * (1.9 * exp(-v * 1.5) + 0.42) * leave * born);
      col += lit(shafts(th) * exp(-r * (0.62 - 0.12 * uSup)) * (1.35 * exp(-v * 1.5) + 0.40) * leave * born);
      col += lit(halo * (0.62 + 1.0 * exp(-v * 2.2)) * (0.92 + 0.08 * sin(uT * 2.6)) * leave * born);
      // 広がる光の波。縁が少しだけ虹色にずれる（レンズを通した光）
      float R = 0.25 + 2.9 * big * open, w = 0.09 + 0.42 * open, a = exp(-v * 2.5) * born * (0.55 + 0.9 * m);
      col += lit(1.0).rgb * vec3(gauss(r - R - 0.035, w), gauss(r - R, w), gauss(r - R + 0.035, w)) * a * 0.42;
      if (uSup > 0.5) { float v2 = max(v - 0.20, 0.0); col += lit(gauss(r - 0.25 - 2.7 * (1.0 - exp(-v2 * 2.3)), 0.08 + 0.34 * (1.0 - exp(-v2 * 2.3))) * exp(-v2 * 2.3) * smoothstep(0.0, 0.05, v2) * 0.55); }
      dark = max(dark, mix(0.20, 0.55, uSup) * leave * smoothstep(0.0, 0.35, v) * exp(-r * r * 0.45));
    }
    // 巻いていた帯がほどけて、外へ流れていく
    if (u > 0.0 && v < 1.5) for (int i = 0; i < 2; i++) {
      float k = float(i); vec2 o = ribbon(p, mix(-0.30, 0.50, k), 0.30, 0.45 + (1.5 + 0.5 * k) * big * (1.0 - exp(-v * 2.4)), 0.085 + 0.16 * (1.0 - exp(-v * 1.6)), mix(1.0, -1.0, k) * 0.55, 0.2 + k * 0.4);
      col += lit(o.x * half2(o.y) * 1.5 * exp(-v * 2.3) * smoothstep(1.5, 1.0, v) * born);
    }
    if (front > 0.5) {
      // 真横を向いた一瞬: レンズに入った強い光。横に長くにじむ
      float flash = smoothstep(-0.10, 0.0, u) * exp(-v * 5.5);
      col += lit(1.0) * flash * (gauss(p.y, 0.030) * exp(-abs(p.x) * 0.95) * 0.55 + gauss(p.y, 0.13) * exp(-abs(p.x) * 1.3) * 0.34 + gauss(p.x, 0.09) * exp(-abs(p.y) * 1.7) * 0.40 + exp(-r * r * 5.0) * 0.85 + exp(-r * 1.7) * 0.34);
      col += lit(0.5 * exp(-v * 2.6) * exp(-r * 1.15) * born);   // 手前の空気まで明るくなる
      // 現れた絵の上を、やわらかい照りが 2 回なでる
      float a1 = (v - 0.34) / 0.75, a2 = (v - 1.02) / 0.62, k = s.x + 0.42 * s.y, shine = 0.0;
      if (a1 > 0.0 && a1 < 1.0) shine += gauss(k - mix(-2.0, 2.0, a1 * a1 * (3.0 - 2.0 * a1)), 0.50) * 0.40;
      if (a2 > 0.0 && a2 < 1.0) shine += gauss(k - mix(-2.0, 2.0, a2 * a2 * (3.0 - 2.0 * a2)), 0.28) * 0.24;
      col += lit(1.0) * shine * inside * 0.62;
      col += lit((exp(d * 22.0) * inside * (0.24 + 0.8 * exp(-v * 2.4)) + exp(-dd * 12.0) * (1.0 - inside) * 0.10) * leave * born);
    }
  }

  // ---- 盤面へ: 光の尾を引いて落ち、着いた所からやわらかい光が広がる
  float go = uT - OUT, ul = uT - LAND;
  if (front < 0.5 && go > 0.0 && ul < 0.30) {
    float e = clamp(go / (LAND - OUT), 0.0, 1.0), rr = r / max(rc, 0.02), rush = ringFbm(vec2(th * 21.0, log(rr + 0.05) * 0.9 + uT * 6.5), 21.0), wide = ringFbm(vec2(th * 8.0, log(rr + 0.05) * 0.7 + uT * 4.0), 8.0);
    float cone = smoothstep(0.35, 0.95, rr) * exp(-max(rr - 1.0, 0.0) * 0.72);
    col += lit(((smoothstep(0.38, 0.92, rush) * 0.75 + smoothstep(0.30, 0.90, wide) * 0.50) * cone * smoothstep(0.08, 0.75, e) + (exp(-dd / max(rc, 0.02) * 4.5) * 0.75 + exp(-dd / max(rc, 0.02) * 1.5) * 0.30) * e) * (1.0 - smoothstep(0.0, 0.28, ul)));
  }
  if (ul > 0.0) {
    float rl = length(pl), open = 1.0 - exp(-ul * 6.0), R = 0.35 + (1.7 + 0.6 * uSup) * open, m = soft3(pl * 0.8 - normalize(pl + 1e-4) * open + uSeed);
    float g = exp(-ul * 7.0) * exp(-rl * rl * 0.55) * 1.5 + gauss(rl - R, 0.16 + 0.55 * open) * exp(-ul * 5.0) * (0.42 + 0.35 * m) + exp(-rl * 1.5) * exp(-ul * 4.5) * (0.75 + 0.5 * m) + shafts(ang(pl)) * exp(-rl * 0.9) * exp(-ul * 6.0) * 0.9;
    g *= 1.0 - smoothstep(0.42, 0.60, ul);
    col += lit(g * (front < 0.5 ? 1.0 : 0.30));
  }

  col = 1.0 - exp(-max(col, 0.0) * 1.35);
  float peak = max(col.r, max(col.g, col.b));
  col = max(col + (hash(gl_FragCoord.xy + fract(uT) * 61.0) - 0.5) * 0.010 * smoothstep(0.0, 0.03, peak), 0.0);   // 淡い光の段差を消す
  vec3 o = tint * dark * (1.0 - peak) + col;
  float al = clamp(max(dark, max(o.r, max(o.g, o.b))), 0.0, 1.0);
  gl_FragColor = vec4(min(o, vec3(al)), al);
}`;

const MOTE_VS = `${HEAD}${TIMES}
attribute vec4 a;
varying vec2 vDir; varying vec4 vCol; varying float vLong, vBlur;
const float TAU = 6.2831853;
float r1() { return fract(a.x * 13.7 + a.y * 5.1); }
float r2() { return fract(a.y * 17.1 + a.z * 3.3); }
vec2 sway(float t, float n) { return vec2(sin(t * (0.9 + a.x) + a.z * 40.0), cos(t * (0.7 + a.z) + a.x * 50.0)) * n; }
vec2 at(float t) {
  float g = a.y * TAU;
  if (a.w < 0.40) {   // ふわふわ漂いながら、カードへ寄っていく
    float b = 0.20 + a.z * 1.55, k = clamp((t - b) / (0.75 + 0.55 * a.x), 0.0, 1.0), pull = k * k * k;
    g += 0.5 * k + 1.3 * pull; return uPos + uS * (mix(0.80 + 1.35 * a.x, 0.16, pull) * vec2(cos(g), sin(g)) + sway(t, 0.06) * (1.0 - pull));
  }
  if (a.w < 0.78) {   // あふれた光に押されて広がり、そのまま漂う
    float u = max(t - EDGE - a.z * 0.06, 0.0), go = 1.0 - exp(-u * (2.0 + 1.6 * a.x));
    return uHome + uS * ((0.20 + (0.55 + 1.9 * a.x + 0.4 * uSup) * go) * vec2(cos(g), sin(g)) + vec2(0.0, 0.07 * u) + sway(t, 0.045) * go);
  }
  if (a.w < 0.90) {   // 姿を見せている間、下から昇る
    float u = max(t - EDGE - 0.10 - a.z * 1.0, 0.0);
    return uHome + uS * (vec2(cos(g) * (0.50 + 0.65 * a.x), sin(g) * (0.55 + 0.40 * a.x) - 0.12) + sway(t, 0.05) + vec2(0.0, 0.15 * u));
  }
  float u = max(t - LAND, 0.0), go = 1.0 - exp(-u * (4.5 + 3.0 * a.x));
  return uPos2 + uLandH * (0.40 + (0.4 + 1.5 * a.x) * go) * vec2(cos(g), sin(g));
}
void main() {
  float kind = a.w < 0.40 ? 0.0 : a.w < 0.78 ? 1.0 : a.w < 0.90 ? 2.0 : 3.0, life, size, near = step(0.5, r2());
  vec2 q = at(uT), m = q - at(uT - 0.020); float speed = length(m), ball = smoothstep(0.60, 1.0, r1());   // ball = ピントの外れた大きな玉
  size = mix(0.030 + 0.030 * r1(), 0.10 + 0.17 * r2() * r2(), step(0.001, ball)); vBlur = step(0.001, ball);
  if (kind < 0.5) { float b = 0.20 + a.z * 1.55, L = 0.75 + 0.55 * a.x; life = smoothstep(b, b + 0.30, uT) * (1.0 - smoothstep(b + L - 0.14, b + L, uT)) * (1.0 - smoothstep(GAP, GAP + 0.10, uT)); }
  else if (kind < 1.5) { float u = uT - EDGE - a.z * 0.06, L = 0.75 + 0.95 * r2(); life = step(0.0, u) * smoothstep(L, L * 0.25, u) * (1.0 - smoothstep(OUT - 0.10, OUT + 0.10, uT)); }
  else if (kind < 2.5) { float u = uT - EDGE - 0.10 - a.z * 1.0; life = smoothstep(0.0, 0.35, u) * (1.0 - smoothstep(0.75, 1.25, u)) * (1.0 - smoothstep(OUT - 0.15, OUT + 0.05, uT)); }
  else { float u = uT - LAND; life = step(0.0, u) * smoothstep(0.30 + 0.28 * r1(), 0.04, u); near = 0.0; }
  life *= 0.72 + 0.28 * sin(uT * (3.0 + 5.0 * a.x) + a.z * 60.0);
  if (near > 0.5) size *= 1.25;
  size *= kind > 2.5 ? uLandH * 1.5 : uS; if (abs(near - uFront) > 0.5) life = 0.0;
  vLong = vBlur > 0.5 ? 0.0 : clamp(speed / size * 0.9 - 0.15, 0.0, 2.2); vDir = speed > 1e-3 ? m / speed : vec2(0.0, 1.0);
  vCol = vec4(mix(mix(vec3(1.0, 0.72, 0.40), vec3(1.0, 0.91, 0.74), r2()), mix(vec3(0.60, 0.38, 1.0), vec3(0.88, 0.78, 1.0), r2()), uSup), life * (vBlur > 0.5 ? 0.10 + 0.16 * a.x : 0.9));
  gl_PointSize = max(size * (1.0 + vLong) * 1.5, 2.0);
  gl_Position = life > 0.003 ? vec4(q / uRes * 2.0 - 1.0, 0.0, 1.0) : vec4(9.0, 9.0, 0.0, 1.0);
}`;
// 小さい粒はにじむ光、大きい玉はピントの外れた丸（縁がわずかに明るい）
const MOTE_FS = `
precision highp float;
varying vec2 vDir; varying vec4 vCol; varying float vLong, vBlur;
void main() {
  vec2 c = (gl_PointCoord - 0.5) * 2.0; c.y = -c.y; float r = length(c); vec3 col;
  if (vBlur > 0.5) col = vCol.rgb * vCol.a * smoothstep(0.96, 0.66, r) * (0.62 + 0.38 * smoothstep(0.25, 0.80, r));
  else {
    float along = dot(c, vDir) * (1.0 + vLong), side = dot(c, vec2(-vDir.y, vDir.x)) * (1.0 + vLong), tail = along / (1.0 + vLong * 0.8), r2 = tail * tail + side * side;
    col = 1.0 - exp(-(vCol.rgb * (exp(-r2 * 5.0) * 0.55 + exp(-r2 * 30.0)) + vec3(exp(-r2 * 46.0) * 0.8)) * smoothstep(1.0, 0.6, r) * vCol.a * 1.5);
  }
  gl_FragColor = vec4(col, max(col.r, max(col.g, col.b)));
}`;

const MOTES = 460;
interface Kit { gl: WebGLRenderingContext; quad: WebGLProgram; mote: WebGLProgram; motes: WebGLBuffer; done: boolean }
let kit: Kit | null | undefined;

function begin(): Kit | null {
    const gear = openGear();
    if (!gear) return null;
    const { gl } = gear;
    if (kit && kit.gl === gl) return kit;
    let s = 20270103;
    const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    const motes = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, motes);
    gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from({ length: MOTES * 4 }, rnd), gl.STATIC_DRAW);
    kit = { gl, quad: startProgram(gl, QUAD_VS, QUAD_FS), mote: startProgram(gl, MOTE_VS, MOTE_FS), motes, done: false };
    return kit;
}

/** 手の空いている間に、裏で準備を始める（最初の進化で引っかからない） */
export function prepareEvolveFx(): void {
    try {
        if (kit?.done) return;
        const mine = begin(), ext = mine?.gl.getExtension('KHR_parallel_shader_compile');
        if (!mine) return;
        const poll = () => {
            if (kit !== mine || mine.done) return;
            if (!ext || mine.gl.getProgramParameter(mine.quad, ext.COMPLETION_STATUS_KHR)) afterScreenFx(() => { warmEvolveFx(); });
            else setTimeout(poll, 80);
        };
        setTimeout(poll, 80);
    } catch { /* 出す時に warmEvolveFx がもう一度試す */ }
}

/** 描ける状態にする。描けない端末では false（カードの動きだけになる） */
export function warmEvolveFx(): boolean {
    try {
        const mine = begin();
        if (!mine) return false;
        if (!mine.done) {
            finishProgram(mine.gl, mine.quad);
            finishProgram(mine.gl, mine.mote);
            mine.done = true;
            // 本当の準備は最初に描いた時に走る端末があるので、小さく描いておく
            const tiny = [0, 1].map(() => Object.assign(document.createElement('canvas'), { width: 32, height: 18 }));
            drawEvolve(tiny[0], tiny[1], { ms: EVOLVE_MS.open, x: 16, y: 9, home: { x: 16, y: 9 }, land: { x: 16, y: 9 }, landH: 4, unit: 8, cardH: 8, zoom: 0.02, yaw: 0, pitch: 0, tilt: 0, superEvolve: true, light: true });
        }
        return true;
    } catch (error) {
        console.warn('[evolveFx] WebGL で描けないので、カードの動きだけにします', error);
        kit = null;
        return false;
    }
}

export interface EvolveFrame {
    ms: number;
    /** 今のカードの真ん中・手前に来た時の真ん中・着く所の真ん中（canvas の画素・上が 0） */
    x: number; y: number;
    home: { x: number; y: number };
    land: { x: number; y: number };
    landH: number;
    /** 場面の大きさの基準（手前に来たカードの高さ）と、今のカードの高さ */
    unit: number;
    cardH: number;
    /** CSS の rotateX・rotateY・rotateZ（度）と、perspective の前にかける大きさ（canvas の画素 / CSS の画素） */
    zoom: number;
    yaw: number;
    pitch: number;
    tilt: number;
    superEvolve: boolean;
    light: boolean;
}
/** EvolutionAnimation の CSS（scale → perspective → rotateX → rotateY → rotateZ）で傾けたカードの、画面の画素 → カードの面（縁が ±1・上が正）の行列 */
export const EVOLVE_PERSPECTIVE = 1200;
function cardInverse(f: EvolveFrame): Float32Array {
    const rad = Math.PI / 180, off = Math.abs(Math.abs(f.yaw) - 90) < 2 ? 88 : f.yaw; // 真横では面が無くなるので、少し手前で止める
    const [cx, sx, cy, sy, cz, sz] = [f.pitch, off, f.tilt].flatMap(a => [Math.cos(a * rad), Math.sin(a * rad)]);
    const halfH = f.cardH / f.zoom / 2, halfW = halfH * 0.75, k = f.zoom;
    // 列 = カードの右・上（画面は下が正なので、上は符号を返す）・真ん中。行 = 画面の x・y（上が正）・遠近
    const a = [cy * cz * halfW * k, -(cx * sz + sx * sy * cz) * halfW * k, -(sx * sz - cx * sy * cz) * halfW / EVOLVE_PERSPECTIVE];
    const b = [cy * sz * halfH * k, (cx * cz - sx * sy * sz) * halfH * k, (sx * cz + cx * sy * sz) * halfH / EVOLVE_PERSPECTIVE];
    const det = a[0] * b[1] - b[0] * a[1];
    // [a b (0,0,1)] の逆
    return new Float32Array([b[1] / det, -a[1] / det, (a[1] * b[2] - b[1] * a[2]) / det, -b[0] / det, a[0] / det, (b[0] * a[2] - a[0] * b[2]) / det, 0, 0, 1]);
}
export function drawEvolve(back: HTMLCanvasElement, front: HTMLCanvasElement, f: EvolveFrame): void {
    const gear = openGear();
    if (!gear || !kit?.done) return;
    const { canvas, gl, quadBuf } = gear, w = back.width, h = back.height;
    if (w > 32) markScreenFxDrawn();
    const inverse = cardInverse(f);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    [back, front].forEach((target, layer) => {
        gl.viewport(0, 0, w, h);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        for (const [prog, buf, size, mode, count] of [
            [kit!.quad, quadBuf, 2, gl.TRIANGLES, 3],
            [kit!.mote, kit!.motes, 4, gl.POINTS, f.light ? MOTES / 2 : MOTES],
        ] as const) {
            gl.useProgram(prog);
            gl.bindBuffer(gl.ARRAY_BUFFER, buf);
            const at = gl.getAttribLocation(prog, 'a');
            gl.enableVertexAttribArray(at);
            gl.vertexAttribPointer(at, size, gl.FLOAT, false, 0, 0);
            const one = (name: string, value: number) => gl.uniform1f(gl.getUniformLocation(prog, name), value);
            const two = (name: string, x: number, y: number) => gl.uniform2f(gl.getUniformLocation(prog, name), x, y);
            one('uT', f.ms / 1000);
            one('uSeed', 3.7);
            one('uFront', layer);
            one('uH', f.cardH);
            one('uS', f.unit);
            one('uLandH', f.landH);
            one('uYaw', Math.abs(Math.cos(f.yaw * Math.PI / 180)));
            gl.uniformMatrix3fv(gl.getUniformLocation(prog, 'uCardInv'), false, inverse);
            one('uSup', f.superEvolve ? 1 : 0);
            two('uRes', w, h);
            two('uPos', f.x, h - f.y);
            two('uHome', f.home.x, h - f.home.y);
            two('uPos2', f.land.x, h - f.land.y);
            gl.blendFunc(gl.ONE, prog === kit!.mote ? gl.ONE_MINUS_SRC_ALPHA : gl.ZERO);
            gl.drawArrays(mode, 0, count);
        }
        const ctx = target.getContext('2d');
        if (!ctx) return;
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(canvas, 0, 0);
    });
}
