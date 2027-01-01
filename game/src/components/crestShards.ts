/**
 * 氷の家紋（あじゃの登場演出の終わり）。左下から順にひびが入り、厚みのある欠片に割れて手前へ飛び散る。
 * 欠片の形は最初に 1 回だけ作り、動きはシェーダーで付ける。座標は家紋の半径 = 1・真ん中が原点・上が +
 */
type P = [number, number];
/** 割れ始める所 */
const HIT: P = [-0.66, -0.72];
/** 1 頂点の数: 場所 2・欠片の真ん中 2・深さ・縁までの距離・乱数 2・側面の向き 2 */
export const SHARD_ATTRS = [['aPos', 2], ['aMid', 2], ['aDeep', 1], ['aEdge', 1], ['aRnd', 2], ['aSide', 2]] as const;
export const SHARD_STRIDE = 10;

/** 欠片の三角形の並び。割れるのが遅い物から（先に割れて飛ぶ物を上に描く） */
export function buildShards(): Float32Array {
    let s = 77;
    const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    // 当たった所から放射状に、近いほど細かく割れる（外へ向かって細長い破片）
    const seeds: P[] = [];
    for (let r = 0.09, k = 0; r < 2.1; r *= 1.52, k++) {
        const n = Math.round(13 + k * 3.2);
        for (let i = 0; i < n; i++) {
            const a = ((i + (k % 2) / 2 + (rnd() - 0.5) * 0.9) / n) * Math.PI * 2, d = r * (1 + (rnd() - 0.5) * 0.42);
            const p: P = [HIT[0] + Math.cos(a) * d, HIT[1] + Math.sin(a) * d];
            if (Math.hypot(...p) < 1.06) seeds.push(p);
        }
    }
    const disc: P[] = Array.from({ length: 48 }, (_, i) => [1.03 * Math.cos(i * Math.PI / 24), 1.03 * Math.sin(i * Math.PI / 24)]);
    const cut = (poly: P[], a: P, b: P): P[] => { // a に近い側だけ残す
        const nx = b[0] - a[0], ny = b[1] - a[1], c = (b[0] ** 2 + b[1] ** 2 - a[0] ** 2 - a[1] ** 2) / 2, f = (p: P) => p[0] * nx + p[1] * ny - c, out: P[] = [];
        poly.forEach((p, i) => {
            const q = poly[(i + 1) % poly.length], u = f(p), v = f(q);
            if (u <= 0) out.push(p);
            if (u * v < 0) out.push([p[0] + (q[0] - p[0]) * u / (u - v), p[1] + (q[1] - p[1]) * u / (u - v)]);
        });
        return out;
    };
    const far = (p: P) => Math.hypot(p[0] - HIT[0], p[1] - HIT[1]);
    const shards = seeds.map(a => seeds.reduce<P[]>((poly, b) => b === a || poly.length < 3 ? poly : cut(poly, a, b), disc)).filter(poly => poly.length > 2)
        .map(poly => ({ poly, mid: [poly.reduce((t, p) => t + p[0], 0) / poly.length, poly.reduce((t, p) => t + p[1], 0) / poly.length] as P, chip: false }));
    // 割れ目から散る細かい粒
    for (let i = 0; i < 110; i++) {
        const a = rnd() * 6.283, d = Math.sqrt(rnd()) * 0.98, m: P = [Math.cos(a) * d, Math.sin(a) * d], z = 0.016 + 0.034 * rnd() ** 2, t = rnd() * 6.283;
        shards.push({ poly: [0, 2.2, 4.0].map((o, j): P => [m[0] + Math.cos(t + o) * z * (j ? 1 : 2.8), m[1] + Math.sin(t + o) * z * (j ? 1 : 2.8)]), mid: m, chip: true });
    }
    shards.sort((a, b) => far(b.mid) - far(a.mid));
    const out: number[] = [];
    for (const { poly, mid, chip } of shards) {
        const r1 = rnd(), r2 = rnd(), put = (p: P, deep: number, edge: number, nx = 0, ny = 0) => out.push(p[0], p[1], mid[0], mid[1], deep, chip ? -1 : edge, r1, r2, nx, ny);
        const sides = poly.map((p, i) => { const q = poly[(i + 1) % poly.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return { p, q, nx: (q[1] - p[1]) / l, ny: (p[0] - q[0]) / l }; });
        for (const { p, q, nx, ny } of sides) { put(p, 0, 0, nx, ny); put(q, 0, 0, nx, ny); put(q, 1, 0, nx, ny); put(p, 0, 0, nx, ny); put(q, 1, 0, nx, ny); put(p, 1, 0, nx, ny); }
        for (const { p, q, nx, ny } of sides) { put(mid, 0, Math.abs((p[0] - mid[0]) * nx + (p[1] - mid[1]) * ny)); put(p, 0, 0); put(q, 0, 0); }
    }
    return new Float32Array(out);
}

export const SHARD_VS = `
precision highp float;
attribute vec2 aPos, aMid, aRnd, aSide; attribute float aDeep, aEdge;
uniform float uT, uH, K0, K1; uniform vec2 uRes, uPos;
varying vec2 vQ; varying vec3 vN; varying vec4 vInfo; varying float vRnd;   // vInfo: 縁までの距離, 割れてからの秒（割れる前は負）, 側面か, 粒か
vec3 turn(vec3 v, vec3 k, float a) { float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }
void main() {
  vec2 hit = vec2(${HIT[0].toFixed(2)}, ${HIT[1].toFixed(2)}), away = aMid - hit; float reach = length(away) / 2.0, chip = step(aEdge, -0.5);
  float since = uT - K1 - 0.36 * pow(reach, 0.85) - 0.05 * aRnd.x, u = max(since, 0.0), go = 1.0 - exp(-u * 4.6);
  float a = atan(away.y, away.x) + (aRnd.y - 0.5) * 1.5; vec2 dir = normalize(vec2(cos(a), sin(a)) + aMid * 0.7);
  // 手前へ跳ねて、盤面へ落ちていく
  float z = (1.0 + 2.0 * aRnd.x) * u * (1.0 + chip * 0.5) - 2.7 * u * u, size = 1.0 - 0.45 * smoothstep(0.25, 0.70, u);
  vec3 axis = normalize(vec3(-dir.y, dir.x, 0.5 * (aRnd.x - 0.5))); float spin = go * (0.9 + 2.3 * aRnd.y) * (1.0 + chip);
  vec3 v = turn(vec3(aPos - aMid, -aDeep * mix(0.085, 0.020, chip)) * size, axis, spin); vec2 w = aMid + dir * go * (0.20 + 0.75 * aRnd.y * aRnd.y + 0.35 * chip) + v.xy;
  float R = 0.64 - 0.20 * exp(-max(uT - K0, 0.0) * 6.5);
  vec2 at = uPos + uH * R * w / max(1.0 - 0.30 * (z + v.z), 0.35);
  vQ = aPos; vN = turn(vec3(aSide, aSide.x == 0.0 && aSide.y == 0.0 ? 1.0 : 0.0), axis, spin); vInfo = vec4(aEdge, since, abs(aSide.x) + abs(aSide.y) > 0.0 ? 1.0 : 0.0, chip); vRnd = aRnd.x;
  bool hide = (since <= 0.0 && (vInfo.z > 0.5 || chip > 0.5)) || u > 0.64;
  gl_Position = hide ? vec4(9.0, 9.0, 0.0, 1.0) : vec4(at / uRes * 2.0 - 1.0, 0.0, 1.0);
}`;
export const SHARD_FS = `
precision highp float;
uniform sampler2D uCrest; uniform float uT, K0;
varying vec2 vQ; varying vec3 vN; varying vec4 vInfo; varying float vRnd;
void main() {
  float t = uT - K0, seen = smoothstep(0.0, 0.20, t), u = max(vInfo.y, 0.0), broke = step(0.0001, u), life = 1.0 - smoothstep(0.26, 0.64, u);
  vec3 n = normalize(vN), l = normalize(vec3(-0.45, 0.60, 0.66)); float lit = abs(dot(n, l)), spark = pow(lit, 26.0);
  if (vInfo.w > 0.5) { float a = life * 0.9; gl_FragColor = vec4(min(mix(vec3(0.42, 0.78, 1.0), vec3(1.0), lit) * a, vec3(a)), a); return; }
  vec3 m = texture2D(uCrest, vQ * 0.3516 + 0.5).rgb; float plate = smoothstep(1.02, 0.97, length(vQ)), shape = mix(m.g, m.r, smoothstep(0.0, 0.30, t));
  if (vInfo.z > 0.5) { float a = (0.20 + 0.70 * max(shape, m.g)) * plate * life; vec3 c = mix(vec3(0.10, 0.36, 0.78), vec3(0.80, 0.97, 1.0), lit); gl_FragColor = vec4(c * a, a); return; }
  // 氷の面: 家紋の所は白く凍り、すき間は薄い氷。斜めの光の筋
  float band = smoothstep(0.35, 0.50, abs(fract(dot(vQ, vec2(0.62, 0.42)) * 1.3 - t * 0.22 + vRnd * 0.22 * broke) - 0.5)), frost = 0.5 + 0.5 * sin(vQ.x * 9.0 + 3.0 * sin(vQ.y * 7.0 + 1.0));
  vec3 ice = mix(vec3(0.40, 0.80, 1.0), vec3(0.88, 0.99, 1.0), clamp(0.34 + 0.34 * frost + 0.55 * band, 0.0, 1.0)); ice = mix(ice, ice * (0.55 + 0.75 * lit), broke);
  float a = (shape * 0.70 + (1.0 - shape) * 0.10 * plate) * seen, shade = smoothstep(0.08, 0.55, m.b) * plate * smoothstep(0.10, 0.42, t) * 0.64 * (1.0 - 0.6 * smoothstep(0.0, 0.25, u));
  // ひび: 割れる少し前に走る
  float crack = smoothstep(0.026, 0.004, vInfo.x) * smoothstep(-0.16, -0.05, vInfo.y) * plate, flash = exp(-abs(vInfo.y) * 16.0);
  vec3 add = vec3(0.80, 0.97, 1.0) * (crack * (0.55 + 0.5 * shape) + spark * broke * (0.25 + 0.75 * shape) * 0.9 + flash * shape * 0.35) + vec3(0.25, 0.68, 1.0) * max(m.g - m.r * 0.7, 0.0) * 0.45 * seen;
  float soft = mix(1.0, smoothstep(0.0, 0.022, vInfo.x), broke), al = a + shade * (1.0 - a);
  vec3 c = ice * a + vec3(0.01, 0.04, 0.12) * shade * (1.0 - a) + 1.0 - exp(-add); al = clamp(max(al, max(c.r, max(c.g, c.b))), 0.0, 1.0);
  gl_FragColor = vec4(min(c, vec3(al)), al) * soft * life;
}`;
