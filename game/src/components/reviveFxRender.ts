// ネクロマンスで戻ってくる時の演出を描く（WebGL）。1 つの描画面を使い回し、カードの裏と手前の 2 枚に分けて写す。
// 座標はカードの高さを 1 とし、カードの真ん中が原点・上が正。場を真上から見た形なので、魔法陣は正円でカードの真下に敷く。
// 裏の 1 枚は魔法陣と地面を走る輪（隣のカードより下）、手前の 1 枚は炎・魂の火・火の粉。
// 流れ: 魂の火が渦を巻いて集まる（0〜GATHER）→ 一瞬の溜め → 炎の噴き出し（BURST）→ 火の粉が昇って消える（END）

/** 炎が噴き出す時刻（ms）。カードの現れ方（Card.css の cardRevive）と音もこの時刻に合わせてある */
export const REVIVE_BURST_MS = 560;
export const REVIVE_MS = 1750;
/** 描く広さ（カードの高さに対する倍率）と、カードの真ん中から下にどれだけ取るか */
export const REVIVE_W = 3.5;
export const REVIVE_H = 3.5;
export const REVIVE_BELOW = 1.65;

const COMMON = `
precision highp float;
uniform float uT;      // 秒
uniform float uSeed;
uniform float uFront;  // 0 = カードの裏, 1 = 手前
const float BURST = ${(REVIVE_BURST_MS / 1000).toFixed(3)};
const vec2 CARD = vec2(0.372, 0.5);
`;

const QUAD_VS = `
attribute vec2 a;
varying vec2 vP;
void main() {
  vP = vec2(a.x * ${(REVIVE_W / 2).toFixed(3)}, (a.y * 0.5 + 0.5) * ${REVIVE_H.toFixed(3)} - ${REVIVE_BELOW.toFixed(3)});
  gl_Position = vec4(a, 0.0, 1.0);
}`;

const QUAD_FS = `${COMMON}
varying vec2 vP;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.7; a *= 0.5; }
  return v;
}
// 角度の向きに継ぎ目の無いノイズ（x は per で一周する）
float ring2(vec2 p, float per) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float x0 = mod(i.x, per), x1 = mod(i.x + 1.0, per);
  return mix(mix(hash(vec2(x0, i.y)), hash(vec2(x1, i.y)), f.x), mix(hash(vec2(x0, i.y + 1.0)), hash(vec2(x1, i.y + 1.0)), f.x), f.y);
}
float ringFbm(vec2 p, float per) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * ring2(p, per); p = p * 2.0 + vec2(0.0, 5.3); per *= 2.0; a *= 0.5; }
  return v;
}
float box(vec2 p, vec2 h, float c) { vec2 q = abs(p) - h + c; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - c; }
float line(float d, float w) { return smoothstep(w, 0.0, abs(d)) + 0.35 * exp(-abs(d) / (w * 3.5)); }
float seg(vec2 p, vec2 a, vec2 b) { vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0.0, 1.0)); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

// 魔法陣: 二重の輪・刻み・六つの角の紋・三日月
float seal(vec2 q, float open) {
  float r = length(q), g = 0.0, ang = atan(q.y, q.x);
  float sweep = smoothstep(0.0, 0.06, open * 1.08 - fract(ang / 6.2831853 + 0.25));
  g += line(r - 0.86, 0.014) * sweep;
  g += line(r - 0.74, 0.008) * sweep;
  vec2 a = rot(uT * 1.5) * q; float an = atan(a.y, a.x);
  float tick = smoothstep(0.10, 0.0, abs(fract(an * 24.0 / 6.2831853) - 0.5) - 0.12);
  g += tick * smoothstep(0.045, 0.02, abs(r - 0.80)) * 0.55 * sweep;
  vec2 b = rot(-uT * 2.1) * q; float s = 9.0;
  for (int i = 0; i < 6; i++) {
    float t0 = float(i) * 1.0471976, t1 = t0 + 2.0943951;
    s = min(s, seg(b, 0.72 * vec2(cos(t0), sin(t0)), 0.72 * vec2(cos(t1), sin(t1))));
  }
  g += line(s, 0.010) * smoothstep(0.35, 0.9, open);
  g += line(r - 0.36, 0.010) * smoothstep(0.3, 0.7, open);
  return g;
}

void main() {
  vec2 p = vP; float after = uT - BURST;
  vec3 col = vec3(0.0); float smoke = 0.0;
  float fadeAll = 1.0 - smoothstep(${((REVIVE_MS - 420) / 1000).toFixed(3)}, ${(REVIVE_MS / 1000).toFixed(3)}, uT);

  float d = length(p);
  float open = smoothstep(0.0, 0.42, uT);
  float flash = exp(-max(after, 0.0) * 7.0) * step(0.0, after);

  if (uFront < 0.5) {
    // --- 魔法陣（カードの真下の正円） ---
    float size = 1.10 - 0.10 * smoothstep(BURST - 0.16, BURST, uT) + 0.16 * (1.0 - exp(-max(after, 0.0) * 9.0));
    float sg = seal(p / size, open);
    float power = 0.75 + 0.5 * smoothstep(0.2, BURST, uT) + 2.0 * flash;
    float sealFade = 1.0 - smoothstep(0.60, 1.10, after);
    col += mix(vec3(0.52, 0.16, 1.0), vec3(0.95, 0.66, 1.0), clamp(sg * 0.55, 0.0, 1.0)) * sg * power * sealFade;
    float disc = smoothstep(1.0, 0.1, d / size);
    col += vec3(0.30, 0.05, 0.62) * disc * open * 0.50 * sealFade * power;
    smoke += smoothstep(1.02, 0.75, d / size) * open * 0.72 * sealFade;
    // 地面を走る輪（2 本）
    for (int i = 0; i < 2; i++) {
      float u = after - float(i) * 0.10;
      if (u > 0.0) {
        float R = 0.55 + 1.05 * (1.0 - exp(-u * 5.0));
        float w = 0.11 * exp(-u * 3.0) + 0.014;
        float ring = smoothstep(w, 0.0, abs(d - R)) * exp(-u * 3.8);
        col += mix(vec3(0.50, 0.12, 1.0), vec3(1.0, 0.85, 1.0), ring) * ring * (i == 0 ? 1.5 : 0.8);
      }
    }
  } else {
    // --- 溜め: 真ん中の一点へ集まる光 ---
    float charge = smoothstep(0.22, BURST, uT) * step(after, 0.0);
    float soft = smoothstep(0.85, 0.1, d);
    col += vec3(0.72, 0.35, 1.0) * charge * charge * 0.020 / (d * d + 0.012) * soft;
    col += vec3(1.0, 0.9, 1.0) * smoothstep(BURST - 0.10, BURST, uT) * step(after, 0.0) * 0.006 / (d * d + 0.003) * soft;

    // --- 炎: カードを包んで上へ噴き上がる。カードの姿は隠さない（縁の外だけに描く） ---
    if (after > 0.0) {
      float rise = 1.0 - exp(-after * 17.0);
      float grow = 1.0 + 0.15 * smoothstep(0.0, 0.10, after) * smoothstep(0.50, 0.20, after); // カードが浮いて大きく見える分
      float y = p.y + 0.56;
      float sway = (fbm(vec2(y * 1.1 - uT * 2.4, uSeed)) - 0.47) * 0.36 * smoothstep(0.3, 1.6, y);
      float wide = mix(0.80, 0.44, smoothstep(0.3, 2.0, y)) * (0.72 + 0.28 * exp(-after * 2.4));
      float x = (p.x + sway) / wide;
      vec2 n = vec2((p.x + sway) * 3.1, y * 1.05 - uT * 4.6);
      vec2 warp = vec2(fbm(n * 0.9 + uSeed), fbm(n * 0.9 + uSeed + 7.3)) - 0.47;
      float f = fbm(n + warp * 2.2);
      float ridge = 1.0 - abs(2.0 * fbm(n * vec2(1.5, 0.75) + warp * 3.0 + 11.0) - 0.94) * 2.6;
      float tongue = noise(vec2((p.x + sway) * 7.5 + uSeed * 3.0, y * 1.2 - uT * 3.2)); // 先が分かれた舌
      float top = (1.55 + 1.35 * tongue) * rise;
      float body = 1.0 - smoothstep(0.20, 1.10, abs(x) + (f - 0.45) * 1.7);
      // 下の縁は丸く、ゆらいで終わる
      body *= smoothstep(top, top * 0.62, y) * smoothstep(-0.16, 0.10, y - 0.16 * x * x + (f - 0.45) * 0.35);
      float eat = smoothstep(0.26, 0.98, after);          // 燃え尽きて穴が開く
      float heat = clamp(body * (0.62 + 0.42 * exp(-after * 3.5) + 0.95 * max(ridge, 0.0) * (0.45 + f)) - eat * (1.0 - f * 0.9) * 0.90, 0.0, 1.0);
      // 外は黒い紫の煙、中ほどは紫、筋は桃、噴き出した瞬間の根元だけ白
      float core = exp(-after * 4.5) * (1.0 - smoothstep(0.0, 1.1, y)) + 0.25 * exp(-after * 9.0);
      vec3 fire = mix(vec3(0.07, 0.0, 0.20), vec3(0.34, 0.05, 0.92), smoothstep(0.06, 0.44, heat));
      fire = mix(fire, vec3(0.78, 0.26, 1.0), smoothstep(0.46, 0.90, heat) * clamp(0.22 + 0.95 * ridge * (0.5 + f), 0.0, 1.0));
      fire = mix(fire, vec3(1.0, 0.90, 1.0), smoothstep(0.55, 1.0, heat) * clamp(core * 1.3, 0.0, 1.0));
      float lift = 0.11 * smoothstep(0.0, 0.22, after) * smoothstep(0.50, 0.22, after);
      float outside = smoothstep(-0.02, 0.03, box(p - vec2(0.0, lift), CARD * grow, 0.05));
      float keep = max(outside, max(exp(-after * 26.0), 0.7 * smoothstep(0.30, 0.05, y) * exp(-after * 2.2)));
      col += fire * heat * 1.55 * keep;
      smoke += smoothstep(0.0, 0.35, body * (1.0 - eat * 0.8) * (0.5 + f)) * 0.9 * outside;
      float a = atan(p.y, p.x) / 6.2831853 + 0.5;
      // 当たりの閃光と、四方へ抜ける光の筋
      col += vec3(0.92, 0.66, 1.0) * exp(-after * 24.0) * 1.9 * pow(smoothstep(1.15, 0.0, d), 2.0);
      float ray = pow(ring2(vec2(a * 26.0, uSeed), 26.0), 5.0) + 0.6 * pow(ring2(vec2(a * 60.0, uSeed + 4.0), 60.0), 7.0);
      col += vec3(0.80, 0.50, 1.0) * ray * exp(-after * 10.0) * 2.4 * smoothstep(0.35, 0.60, d) * smoothstep(0.75 + 0.9 * rise, 0.5, d);
    }
  }
  col *= fadeAll; smoke *= fadeAll;
  // 端で切れて見えないように、四辺をぼかす
  vec2 e = vec2(${(REVIVE_W / 2).toFixed(3)} - abs(p.x), min(p.y + ${REVIVE_BELOW.toFixed(3)}, ${(REVIVE_H - REVIVE_BELOW).toFixed(3)} - p.y));
  float edge = smoothstep(0.0, 0.22, min(e.x, e.y));
  col = 1.0 - exp(-col * 1.35);
  float alpha = clamp(max(max(col.r, max(col.g, col.b)), smoke * 0.72), 0.0, 1.0);
  gl_FragColor = vec4(min(col, vec3(alpha)), alpha) * edge;
}`;

// 粒: 前半は渦を巻いて集まる火、後半は柱と一緒に噴き上がる火の粉。大きい粒は魂の火（尾を引く）
const MOTE_VS = `${COMMON}
attribute vec4 a; // 乱数 4 つ
uniform float uPx;  // カードの高さの画素数
varying vec2 vDir; varying vec4 vCol; varying float vLong;
// xy = 場の上の位置, z = 手前へ浮いた高さ（大きく見える）
vec3 path(float t) {
  if (a.w < 0.45) {
    float begin = a.z * 0.22, k = clamp((t - begin) / (BURST - 0.03 - begin), 0.0, 1.0);
    float pull = pow(k, 2.3);
    float R = mix(0.95 + 0.60 * a.x, 0.02, pull);
    float ang = a.y * 6.2831853 + 2.2 * k + 6.0 * pull;
    return vec3(R * cos(ang), R * sin(ang), 0.5 * a.x * (1.0 - pull));
  }
  float u = max(t - BURST - a.z * 0.10 - (a.w > 0.97 ? 0.06 : 0.0), 0.0);
  float go = 1.0 - exp(-u * (2.6 + a.x * 2.2));
  float ang = a.y * 6.2831853 + 1.1 * go * (a.z - 0.2);
  float R = 0.25 + (0.45 + 0.95 * a.x) * go;
  return vec3(R * cos(ang) * 0.95, R * sin(ang) + 0.30 * u * (0.4 + a.z) + 0.03 * sin(u * 9.0 + a.y * 30.0), go * a.z);
}
vec2 flat_(vec3 v) { return v.xy * (1.0 + 0.10 * v.z); }
void main() {
  bool early = a.w < 0.45;
  bool soul = a.w < 0.030 || a.w > 0.97;
  vec3 v = path(uT); vec2 p = flat_(v), d = (p - flat_(path(uT - 0.024)));
  float speed = length(d);
  float life;
  if (early) { float b = a.z * 0.22; life = smoothstep(b, b + 0.14, uT) * step(uT, BURST - 0.015); }
  else { float u = uT - BURST - a.z * 0.10; float len = 0.55 + 0.55 * fract(a.x * 7.3 + a.y); life = step(0.0, u) * pow(max(1.0 - u / len, 0.0), 1.3) * (0.7 + 0.3 * sin(uT * 46.0 + a.y * 90.0)); }
  if (uFront < 0.5) life = 0.0; // 粒は手前だけ
  float size = (soul ? 0.17 : 0.022 + 0.040 * fract(a.x * 13.7)) * (0.85 + v.z * 0.55);
  vLong = clamp(speed / size * (soul ? 1.1 : 1.6), 0.0, 5.0);
  vDir = speed > 1e-4 ? d / speed : vec2(0.0, 1.0);
  vec3 hot = vec3(1.0, 0.80, 1.0), mid = vec3(0.72, 0.28, 1.0);
  vCol = vec4(mix(mid, hot, soul ? 0.35 : fract(a.y * 17.1)), life * (soul ? 0.95 : 1.0));
  gl_PointSize = life > 0.0 ? max(size * uPx * (1.0 + vLong) * 1.5, 2.0) : 0.0;
  gl_Position = vec4(p.x / ${(REVIVE_W / 2).toFixed(3)}, (p.y + ${REVIVE_BELOW.toFixed(3)}) / ${REVIVE_H.toFixed(3)} * 2.0 - 1.0, 0.0, life > 0.0 ? 1.0 : 0.0);
  if (life <= 0.0) gl_Position = vec4(9.0, 9.0, 0.0, 1.0);
}`;
const MOTE_FS = `
precision highp float;
varying vec2 vDir; varying vec4 vCol; varying float vLong;
void main() {
  vec2 c = (gl_PointCoord - 0.5) * 2.0; c.y = -c.y;
  float along = dot(c, vDir) * (1.0 + vLong), side = dot(c, vec2(-vDir.y, vDir.x)) * (1.0 + vLong);
  // 進む向きに頭、後ろへ細い尾
  float tail = along < 0.0 ? along / (1.0 + vLong * 0.85) : along * 1.25;
  float w = along < 0.0 ? 1.0 + 1.6 * clamp(-along / (1.0 + vLong), 0.0, 1.0) : 1.0;
  float r2 = tail * tail + side * side * w * w;
  float g = exp(-r2 * 4.5) + 0.9 * exp(-r2 * 22.0);
  g *= smoothstep(1.0, 0.75, length(c));
  vec3 col = 1.0 - exp(-(vCol.rgb * g + vec3(1.0) * exp(-r2 * 26.0) * 0.8) * vCol.a * 1.5);
  gl_FragColor = vec4(col, max(col.r, max(col.g, col.b)));
}`;

interface Gear {
    canvas: HTMLCanvasElement;
    gl: WebGLRenderingContext;
    quad: WebGLProgram;
    mote: WebGLProgram;
    quadBuf: WebGLBuffer;
    moteBuf: WebGLBuffer;
}
const MOTES = 420;
let gear: Gear | null | undefined;

function program(gl: WebGLRenderingContext, vs: string, fs: string): WebGLProgram {
    const p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
        const s = gl.createShader(type)!;
        gl.shaderSource(s, src);
        gl.compileShader(s);
        gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(p) || gl.getAttachedShaders(p)?.map(s => gl.getShaderInfoLog(s)).join('\n') || 'link');
    }
    return p;
}

function build(): Gear | null {
    try {
        const canvas = document.createElement('canvas');
        const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true });
        if (!gl) return null;
        canvas.addEventListener('webglcontextlost', () => { gear = undefined; });
        const quad = program(gl, QUAD_VS, QUAD_FS), mote = program(gl, MOTE_VS, MOTE_FS);
        const quadBuf = gl.createBuffer()!, moteBuf = gl.createBuffer()!;
        gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        // 乱数は毎回同じ並び（再生のたびに見え方が暴れない）
        let s = 20270101;
        const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
        gl.bindBuffer(gl.ARRAY_BUFFER, moteBuf);
        gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from({ length: MOTES * 4 }, rnd), gl.STATIC_DRAW);
        gl.enable(gl.BLEND);
        gl.disable(gl.DEPTH_TEST);
        return { canvas, gl, quad, mote, quadBuf, moteBuf };
    } catch (error) {
        console.warn('[reviveFx] WebGL で描けないので、簡単な見せ方にします', error);
        return null;
    }
}

/** 描く準備（初回だけ時間がかかるので、対戦が始まったら先に呼ぶ）。描けない端末では false */
export function warmReviveFx(): boolean {
    if (gear === undefined) gear = build();
    return !!gear;
}

/** 1 コマ描く。back・front は同じ大きさの canvas。cardPx はカードの高さ（canvas の画素） */
export function drawRevive(back: HTMLCanvasElement, front: HTMLCanvasElement, ms: number, seed: number, cardPx: number, light = false): void {
    if (!warmReviveFx() || !gear) return;
    const { canvas, gl, quad, mote, quadBuf, moteBuf } = gear;
    const w = back.width, h = back.height;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    [back, front].forEach((target, layer) => {
        gl.viewport(0, 0, w, h);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        for (const [prog, buf, size, mode, count] of [
            [quad, quadBuf, 2, gl.TRIANGLES, 3],
            [mote, moteBuf, 4, gl.POINTS, light ? MOTES / 2 : MOTES],
        ] as const) {
            gl.useProgram(prog);
            gl.bindBuffer(gl.ARRAY_BUFFER, buf);
            const at = gl.getAttribLocation(prog, 'a');
            gl.enableVertexAttribArray(at);
            gl.vertexAttribPointer(at, size, gl.FLOAT, false, 0, 0);
            gl.uniform1f(gl.getUniformLocation(prog, 'uT'), ms / 1000);
            gl.uniform1f(gl.getUniformLocation(prog, 'uSeed'), seed);
            gl.uniform1f(gl.getUniformLocation(prog, 'uFront'), layer);
            gl.uniform1f(gl.getUniformLocation(prog, 'uPx'), cardPx);
            // 粒は下の絵に光として重ねる（色も不透明度も上限で止まる）
            gl.blendFunc(gl.ONE, prog === quad ? gl.ZERO : gl.ONE_MINUS_SRC_COLOR);
            gl.drawArrays(mode, 0, count);
        }
        const ctx = target.getContext('2d');
        if (!ctx) return;
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(canvas, 0, 0);
    });
}
