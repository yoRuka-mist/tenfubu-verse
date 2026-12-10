"""攻撃エフェクトの中身。1 つの関数 = 1 種類。

時間の配り方（共通の型・30fps）:
  溜め 0〜2 コマ（攻撃の体当たりの演出が先にあるので短く）
  → 当たり 1〜3 コマ（アニメ調のくっきりした形。いちばん明るく大きい）
  → 崩れ 4〜8 コマ（形が割れて、ぼかした光・粒・煙へ移る）
  → 余韻（粒と煙がゆっくり消える。最後のコマはほぼ透明）
等速では動かさない（出は ease_out、消えは ease_in）。
"""
from __future__ import annotations

import math

import numpy as np
import torch

from fxlib import (Canvas, Noise, arc_band, bands, blur, chunked, clamp01, ease_in, ease_in_out, ease_out,
                   ease_out_expo, glow_of, lerp, ramp, rng, sd_box, sd_circle, sd_ngon_star, sd_points,
                   sd_polyline, sd_segment, sd_streaks, seg, smooth_cov, smoothstep, soft, tt, union_cov)

FX: dict[str, dict] = {}


def fx(fx_id, file, frames=24, fps=30, cols=None):
    def deco(make):
        FX[fx_id] = dict(make=make, frames=frames, fps=fps, file=file, cols=cols)
        return make
    return deco


# =====================================================================
# 共通の部品
# =====================================================================
class Sparks:
    """飛び散る粒（線の形）。最初に全部の値を決め、コマごとに位置を計算する"""

    def __init__(self, P0, V, born, life, radius, drag=5.0, grav=0.0, stretch=1.0):
        self.P0 = np.asarray(P0, np.float32)
        self.V = np.asarray(V, np.float32)
        self.born = np.asarray(born, np.float32)
        self.life = np.asarray(life, np.float32)
        self.r = np.asarray(radius, np.float32)
        self.drag, self.grav, self.stretch = drag, grav, stretch

    def state(self, f, fps=30):
        age = f - self.born
        alive = (age >= 0) & (age < self.life)
        t = np.clip(age, 0, None) / fps
        e = np.exp(-self.drag * t)[:, None]
        pos = self.P0 + self.V * (1 - e) / self.drag
        pos[:, 1] += 0.5 * self.grav * t * t
        vel = self.V * e
        vel[:, 1] += self.grav * t
        k = np.clip(1 - age / self.life, 0, 1)
        return alive, pos, vel, k

    def cov(self, cv: Canvas, f, fade=1.5, shrink=0.6, min_len=0.0):
        alive, pos, vel, k = self.state(f)
        if not alive.any():
            return None
        idx = np.nonzero(alive)[0]
        pos, vel, k, r = pos[idx], vel[idx], k[idx], self.r[idx]
        tail = pos - vel * (0.045 * self.stretch) - np.sign(vel) * 0  # 速いほど長い
        sp = np.linalg.norm(vel, axis=1, keepdims=True) + 1e-6
        tail = np.where(sp < 1e-4, pos, tail)
        if min_len > 0:
            tail = pos - vel / sp * np.maximum(np.linalg.norm(pos - tail, axis=1, keepdims=True), min_len)
        rr = r * (1 - shrink + shrink * k)
        A, B = tt(pos), tt(tail)
        ra, rb = tt(rr), tt(rr * 0.25)
        alpha = tt(k ** fade)

        def part(sl):
            d = sd_streaks(cv, A[sl], B[sl], ra[sl], rb[sl])
            return union_cov(smooth_cov(d, cv.px), alpha[sl])
        return chunked(part, len(idx))


def radial_sparks(seed, n, center=(0, 0), speed=(2.0, 5.0), born=(0, 2), life=(8, 16), radius=(0.008, 0.016),
                  drag=5.0, grav=0.0, spread=None, stretch=1.0, start_r=0.0):
    r = rng(seed)
    if spread is None:
        ang = r.uniform(0, 2 * math.pi, n)
    else:
        ang = r.uniform(spread[0], spread[1], n)
    sp = r.uniform(*speed, n)
    V = np.stack([np.cos(ang) * sp, np.sin(ang) * sp], 1)
    P0 = np.array(center, np.float32)[None] + np.stack([np.cos(ang), np.sin(ang)], 1) * start_r
    return Sparks(P0, V, r.uniform(*born, n), r.uniform(*life, n), r.uniform(*radius, n), drag, grav, stretch)


def glow_layer(cv: Canvas, cov, color, sigma, strength=1.0):
    """形をぼかして外側ににじむ光として足す"""
    if cov is None:
        return
    cv.add(color, blur(cov, sigma, cv) * strength)


def smoke(cv: Canvas, noise: Noise, cx, cy, radius, t, color, alpha, seed_off=0.0, rise=0.0, erode=0.0, scale=3.0):
    """もこもこの煙（ノイズで縁を崩した丸）。t: 0..1 で広がる。erode で中から抜けていく"""
    u = (cv.x - cx) / radius
    v = (cv.y - cy + rise) / radius
    n = noise.fbm(cv.x * scale + seed_off, cv.y * scale - t * 1.5 + seed_off, 4)
    r = torch.sqrt(u * u + v * v)
    body = smoothstep(1.0, 0.55, r + n * 0.45)
    holes = smoothstep(erode - 0.15, erode + 0.15, n * 0.5 + 0.5 + (1 - r) * 0.2) if erode > 0 else 1.0
    shade = ramp(clamp_t(0.5 + n * 0.8 - v * 0.25), color)
    cv.over(shade, body * holes, alpha)


def clamp_t(v):
    return torch.clamp(v, 0, 1)


def starburst(cv: Canvas, cx, cy, n_spikes, r_in, r_out, seed, rot=0.0, jitter=0.35, sharp=1.5):
    """不ぞろいなとげの星（衝撃の形）の符号付き距離"""
    r = rng(seed)
    angs = (np.arange(n_spikes) + r.uniform(-0.3, 0.3, n_spikes)) * 2 * math.pi / n_spikes + rot
    lens = r.uniform(1 - jitter, 1 + jitter * 0.6, n_spikes)
    rr, a = cv.polar(cx, cy)
    prof = torch.zeros_like(rr)
    for ang, ln in zip(angs, lens):
        da = torch.remainder(a - ang + math.pi, 2 * math.pi) - math.pi
        w = 0.5 * 2 * math.pi / n_spikes
        spike = torch.clamp(1 - da.abs() / w, 0, 1) ** sharp * ln
        prof = torch.maximum(prof, spike)
    radius = r_in + (r_out - r_in) * prof
    return rr - radius


def ring(cv: Canvas, cx, cy, R, width):
    rr, _ = cv.polar(cx, cy)
    return (rr - R).abs() - width * 0.5


def speed_lines(cv: Canvas, cx, cy, n, r_from, r_to, width, seed, color, alpha):
    """中心へ集まる集中線"""
    r = rng(seed)
    ang = r.uniform(0, 2 * math.pi, n)
    a = np.stack([cx + np.cos(ang) * r_to, cy + np.sin(ang) * r_to], 1)
    b = np.stack([cx + np.cos(ang) * r_from * r.uniform(0.85, 1.15, n), cy + np.sin(ang) * r_from * r.uniform(0.85, 1.15, n)], 1)
    w = r.uniform(0.5, 1.0, n) * width
    d = sd_streaks(cv, tt(a), tt(b), tt(w), tt(w * 0.1))
    cv.over(color, union_cov(smooth_cov(d, cv.px)), alpha)


# =====================================================================
# 斬撃（SLASH）: 青白い三日月の一閃
# =====================================================================
@fx('SLASH', 'slash', frames=18)
def make_slash():
    c = (0.62, 0.62)
    R = 0.98
    a0, a1 = math.radians(-78), math.radians(-192)
    r = rng(5)
    # 刃先が通った所から、進む向きへ散る火花
    n = 34
    s_ = r.uniform(0.1, 0.95, n)
    ang = a0 + (a1 - a0) * s_
    P0 = np.stack([c[0] + np.cos(ang) * R, c[1] + np.sin(ang) * R], 1)
    tang = np.stack([np.sin(ang), -np.cos(ang)], 1)  # 角度が減る向き
    out = np.stack([np.cos(ang), np.sin(ang)], 1)
    V = tang * r.uniform(1.5, 4.5, n)[:, None] + out * r.uniform(-0.8, 1.6, n)[:, None]
    sparks = Sparks(P0, V, s_ * 2.2 + 0.5, r.uniform(8, 15, n), r.uniform(0.008, 0.016, n), drag=4.0, grav=0.8)
    chord = math.atan2(math.sin(a1) - math.sin(a0), math.cos(a1) - math.cos(a0))

    def frame(cv: Canvas, f, n_frames):
        head = ease_out_expo(f / 2.4)
        tail = ease_in(seg(f, 1.5, 11), 1.6)
        fade = 1 - ease_in(seg(f, 7, 16), 1.5)
        crisp = 1 - seg(f, 3, 8)
        width = 0.24 * (1 - 0.6 * seg(f, 3, 12))
        # 振り抜いた扇の面（うっすら）
        if 1 <= f <= 7:
            rd, _, sp = arc_band(cv, c[0], c[1], R, a0, a1, 1.0, head=head, tail=0.0, taper=0.01)
            band = torch.clamp(1 + rd / 0.38, 0, 1) * (rd < 0).float() * (rd > -0.38).float()
            cv.add('#3f86ff', band ** 2.5 * (1 - seg(f, 2, 7)) * 0.55)
        if fade > 0 and head > tail:
            rd, thick, _ = arc_band(cv, c[0], c[1], R, a0, a1, width, head=head, tail=tail, taper=0.8)
            # 外側に寄った三日月（外の縁が鋭く、内側へ太る）
            rdo = rd + thick * 0.25
            outer = smooth_cov(rdo.abs() - thick * 0.5, cv.px)
            mid = smooth_cov(rdo.abs() - thick * 0.30, cv.px)
            core = smooth_cov((rd + thick * 0.33).abs() - thick * 0.13, cv.px)
            glow_layer(cv, outer, '#3b78ff', 0.06, 1.0 * fade)
            cv.over('#2a55e8', outer, fade * (0.6 + 0.4 * crisp))
            cv.over('#8ee6ff', mid, fade)
            cv.over('#ffffff', core, fade)
            if f >= 1:
                rd2, th2, _ = arc_band(cv, c[0], c[1], R + 0.09, a0, a1, width * 0.4, head=ease_out_expo((f - 1) / 2.4), tail=ease_in(seg(f, 1, 9)), taper=1)
                cv.add('#6fc8ff', smooth_cov(rd2.abs() - th2 * 0.5, cv.px), 0.5 * fade)
        # 当たりの瞬間: 弦に沿った細い一線が走って、残り傷として薄れる
        if f >= 2:
            k = ease_out_expo(seg(f, 2, 4))
            a = 1 - ease_in(seg(f, 4, 15), 1.3)
            u, v = cv.local(-0.02, 0.02, chord)
            half = 0.9 * k
            thin = 0.016 * (1 - 0.6 * seg(f, 3, 10))
            d = sd_box(u, v * (1 + (u.abs() / max(half, 1e-3)) ** 2 * 3), half, thin)
            cov = smooth_cov(d, cv.px)
            glow_layer(cv, cov, '#4f9dff', 0.05, 1.4 * a)
            cv.add('#f0fbff', cov, a)
        cov = sparks.cov(cv, f)
        if cov is not None:
            glow_layer(cv, cov, '#4aa8ff', 0.015, 1.2)
            cv.add('#e6f8ff', cov)
    return frame


# =====================================================================
# 打撃（IMPACT）: アニメ調の衝撃の星 → 輪 → 火花と土煙
# =====================================================================
@fx('IMPACT', 'impact', frames=24)
def make_impact():
    noise = Noise(21)
    sparks = radial_sparks(22, 30, speed=(3.0, 7.0), born=(1, 3), life=(7, 15), radius=(0.008, 0.017), drag=5.5, grav=1.2, start_r=0.08)
    debris = radial_sparks(23, 14, speed=(1.5, 3.0), born=(2, 4), life=(10, 18), radius=(0.012, 0.022), drag=3.0, grav=3.0, start_r=0.1, stretch=0.3)

    def frame(cv: Canvas, f, n):
        # 溜め: 集中線が 1 コマ
        if f == 0:
            speed_lines(cv, 0, 0, 22, 0.25, 1.0, 0.014, 3, '#ffe9b0', 0.8)
            cv.add('#fff4d0', soft(sd_circle(cv, 0, 0, 0.05), 0.08))
        # 当たり: 黒い星（1 コマの反転）→ 白い星
        if f == 1:
            d = starburst(cv, 0, 0, 11, 0.30, 0.80, 7, jitter=0.25, sharp=1.2)
            cv.over('#ff3a10', smooth_cov(d, cv.px))
            cv.over('#1a0604', smooth_cov(d + 0.035, cv.px))
            cv.over('#fff2c0', smooth_cov(sd_circle(cv, 0, 0, 0.09), cv.px))
        if 2 <= f <= 7:
            k = seg(f, 2, 7)
            sc = 1.0 + 0.25 * ease_out(k)
            d = starburst(cv, 0, 0, 11, 0.30 * sc * (1 - 0.5 * k), 0.82 * sc * (1 - 0.6 * ease_in(k)), 7, rot=0.04 * f, jitter=0.25, sharp=1.2)
            a = 1 - ease_in(k, 1.4)
            glow_layer(cv, smooth_cov(d, cv.px), '#ff7a1a', 0.08, 0.9 * a)
            cv.over('#ff4d14', smooth_cov(d, cv.px), a)
            cv.over('#ffb21f', smooth_cov(d + 0.05, cv.px), a)
            cv.over('#fff6d8', smooth_cov(d + 0.11 + 0.05 * k, cv.px), a)
        # 衝撃の輪
        if 2 <= f <= 12:
            k = ease_out(seg(f, 2, 12), 2.5)
            R = 0.15 + 0.72 * k
            w = 0.07 * (1 - k) + 0.006
            cov = smooth_cov(ring(cv, 0, 0, R, w), cv.px)
            cv.add('#ffe2a8', cov, 1 - ease_in(seg(f, 4, 12)))
        # 土煙（後半）
        if f >= 4:
            k = seg(f, 4, n - 1)
            smoke(cv, noise, 0, 0.04, 0.25 + 0.35 * ease_out(k), k,
                  [(0, '#3a2a22'), (0.5, '#7a5a44'), (1, '#c9a27a')], 0.75 * (1 - ease_in(k, 1.3)) * seg(f, 4, 7), rise=0.1 * k, erode=0.3 + 0.6 * k)
        # 中心の残り火
        if 3 <= f <= 14:
            k = seg(f, 3, 14)
            cv.add('#ff9a3a', glow_of(sd_circle(cv, 0, 0, 0.05), 0.12) * (1 - ease_in(k)) * 0.9)
        for sp, col, glowc in ((sparks, '#fff0b8', '#ff8a1a'), (debris, '#ffcf6a', '#ff5a10')):
            cov = sp.cov(cv, f)
            if cov is not None:
                glow_layer(cv, cov, glowc, 0.015, 1.0)
                cv.add(col, cov)
    return frame


# =====================================================================
# 炎（FIRE）: くっきりした炎の塊が燃え上がり、火の粉と煙へ
# =====================================================================
FIRE_RAMP = [(0.0, '#6e0f05'), (0.30, '#d6300c'), (0.55, '#ff7a12'), (0.78, '#ffc63a'), (1.0, '#fff8dc')]


def tongue_heat(cv: Canvas, noise: Noise, t, base, ang, length, width, wobble=0.35, seed=0.0):
    """1 本の炎の舌（根元が太く先が細い）の熱さ。ノイズで横に揺らぐ"""
    u, v = cv.local(base[0], base[1], ang)  # u: 伸びる向き
    k = torch.clamp(u / max(length, 1e-4), 0, 1)
    sway = noise.fbm(u * 3.0 + seed, torch.full_like(u, seed) + t * 3.0, 2) * wobble * k
    w = width * (1 - k) ** 0.8 + 1e-4
    lat = (v - sway).abs() / w
    behind = torch.clamp(-u, min=0) / (width * 0.9)
    ahead = torch.clamp(u - length, min=0) / (width * 0.5)
    d = torch.sqrt(lat * lat + behind * behind + ahead * ahead)
    return 1 - d


def fire_heat(cv: Canvas, noise: Noise, t, tongues, body_r, cx=0.0, cy=0.1, grain=0.35):
    heat = 1 - torch.sqrt((cv.x - cx) ** 2 + ((cv.y - cy) * 1.15) ** 2) / max(body_r, 1e-4)
    for tg in tongues:
        heat = torch.maximum(heat, tongue_heat(cv, noise, t, *tg))
    n1 = noise.fbm(cv.x * 5.0, cv.y * 4.0 + t * 6.0, 4)
    return heat + n1 * grain


@fx('FIRE', 'fire', frames=24)
def make_fire():
    noise = Noise(31)
    r = rng(32)
    n_e = 30
    ang = r.uniform(-math.pi * 0.95, -math.pi * 0.05, n_e)
    sp = r.uniform(1.0, 3.2, n_e)
    embers = Sparks(np.stack([r.uniform(-0.3, 0.3, n_e), r.uniform(-0.1, 0.2, n_e)], 1),
                    np.stack([np.cos(ang) * sp, np.sin(ang) * sp], 1), r.uniform(2, 9, n_e), r.uniform(9, 16, n_e),
                    r.uniform(0.008, 0.016, n_e), drag=2.5, grav=-0.9, stretch=0.6)
    # 炎の舌: 根元・向き・最大の長さ・太さ・出る時刻
    nt = 9
    tongues = []
    for i in range(nt):
        a = -math.pi / 2 + r.uniform(-0.75, 0.75) * (1.0 if i > 1 else 0.3)
        tongues.append(dict(base=(r.uniform(-0.22, 0.22), r.uniform(0.05, 0.25)), ang=a, L=r.uniform(0.45, 0.85),
                            w=r.uniform(0.13, 0.22), t0=r.uniform(0, 3), seed=float(i * 7)))

    def frame(cv: Canvas, f, n):
        t = f / 30
        if f == 0:
            cv.add('#ffcf5a', glow_of(sd_circle(cv, 0, 0.12, 0.05), 0.1))
            cv.over('#fff2b0', smooth_cov(sd_circle(cv, 0, 0.12, 0.05), cv.px))
        die = ease_in(seg(f, 10, n - 2), 1.4)
        if f >= 1 and die < 1:
            tg = []
            for d in tongues:
                g = ease_out_expo(seg(f, d['t0'], d['t0'] + 3))
                # 伸びて、先から千切れるように縮む
                L = d['L'] * g * (1 - 0.7 * die) * (1 + 0.15 * math.sin(f * 0.9 + d['seed']))
                tg.append((d['base'], d['ang'], L, d['w'] * (0.6 + 0.4 * g) * (1 - 0.5 * die), 0.4, d['seed']))
            body = 0.30 * ease_out_expo(seg(f, 0.5, 3)) * (1 - 0.6 * die)
            heat = fire_heat(cv, noise, t, tg, body) - die * 0.55
            crisp = 1 - seg(f, 4, 12)
            h = torch.clamp(heat, 0, 1)
            h = bands(h, 4, 0.01) * crisp + h * (1 - crisp)
            cov = smooth_cov(0.02 - heat, cv.px * 3) * (1 - ease_in(seg(f, n - 7, n - 1), 1.2))
            col = ramp(h * 1.0, FIRE_RAMP)
            glow_layer(cv, cov, '#ff4a0a', 0.08, 0.8 * (1 - die))
            cv.over(col, cov)
            cv.add('#ffcf70', torch.clamp(heat - 0.8, 0, 1) * 1.0 * (1 - die))
        # 煙（燃えた後に上へ）
        if f >= 8:
            k = seg(f, 8, n - 1)
            smoke(cv, noise, 0, -0.35 - 0.3 * k, 0.22 + 0.22 * k, k, [(0, '#1e1414'), (1, '#5a4a46')],
                  0.5 * seg(f, 8, 12) * (1 - ease_in(k, 1.2)), erode=0.35 + 0.6 * k, scale=4.0)
        cov = embers.cov(cv, f, shrink=0.4)
        if cov is not None:
            glow_layer(cv, cov, '#ff6a10', 0.012, 1.2)
            cv.add('#ffd890', cov)
    return frame


# =====================================================================
# 射撃（SHOT）: 弾が走って当たり、ガラスのようなひびと火花
# =====================================================================
def crack_lines(seed, n, r_max, center=(0, 0), branches=2):
    """中心から外へ折れながら伸びるひびの線（折れ線のリスト）"""
    r = rng(seed)
    lines = []
    for i in range(n):
        a = (i + r.uniform(-0.3, 0.3)) * 2 * math.pi / n
        pts = [center]
        L = r_max * r.uniform(0.6, 1.0)
        steps = 5
        for k in range(1, steps + 1):
            a += r.uniform(-0.35, 0.35)
            rr = L * k / steps
            pts.append((center[0] + math.cos(a) * rr, center[1] + math.sin(a) * rr))
        lines.append(pts)
        for b in range(branches):
            j = r.integers(1, steps - 1)
            ba = a + r.choice([-1, 1]) * r.uniform(0.5, 1.0)
            p = pts[j]
            bl = L * r.uniform(0.2, 0.4)
            lines.append([p, (p[0] + math.cos(ba) * bl * 0.5, p[1] + math.sin(ba) * bl * 0.5), (p[0] + math.cos(ba + 0.2) * bl, p[1] + math.sin(ba + 0.2) * bl)])
    return lines


def draw_lines_progress(cv: Canvas, lines, prog, width):
    """折れ線を根元から prog（0..1）まで描いた時の覆い"""
    cov = torch.zeros_like(cv.x)
    for pts in lines:
        n = len(pts) - 1
        upto = prog * n
        k = int(math.floor(upto))
        sub = list(pts[:k + 1])
        if k < n:
            fr = upto - k
            a, b = pts[k], pts[k + 1]
            sub.append((a[0] + (b[0] - a[0]) * fr, a[1] + (b[1] - a[1]) * fr))
        if len(sub) < 2:
            continue
        rad = [width * (1 - 0.7 * i / max(len(sub) - 1, 1)) for i in range(len(sub))]
        d = sd_polyline(cv, sub, rad)
        cov = torch.maximum(cov, smooth_cov(d, cv.px))
    return cov


@fx('SHOT', 'shot', frames=16)
def make_shot():
    cracks = crack_lines(41, 9, 0.62)
    sparks = radial_sparks(42, 22, speed=(3, 7), born=(1, 2), life=(5, 11), radius=(0.007, 0.012), drag=6, grav=2.0, start_r=0.03)
    noise = Noise(43)

    def frame(cv: Canvas, f, n):
        # 弾の筋（左上から 1 コマで飛び込む）
        if f <= 1:
            k = 0.5 + 0.5 * f
            d = sd_segment(cv, -0.95 * (1 - k) - 0.1, -0.6 * (1 - k) - 0.06, -0.02, -0.01, 0.004, 0.018)
            cv.add('#fff3c0', smooth_cov(d, cv.px))
            glow_layer(cv, smooth_cov(d, cv.px), '#ffb030', 0.02, 1.0)
        # 当たりの閃光（くっきりした 4 本の光）
        if 1 <= f <= 6:
            k = seg(f, 1, 6)
            s = 1 - ease_in(k)
            u, v = cv.local(0, 0, math.radians(20))
            d = torch.minimum(sd_box(u, v * (1 + 4 * u.abs()), 0.42 * s, 0.03 * s), sd_box(u * (1 + 4 * v.abs()), v, 0.03 * s, 0.30 * s))
            d = torch.minimum(d, sd_circle(cv, 0, 0, 0.11 * s))
            cv.over('#ffb52a', smooth_cov(d - 0.012, cv.px), s)
            cv.over('#fffbe8', smooth_cov(d, cv.px), s)
            glow_layer(cv, smooth_cov(d, cv.px), '#ff9a20', 0.06, 1.0 * s)
        # ひび（ガラスが割れる）: 2 コマで走り、ゆっくり薄れる
        if f >= 2:
            prog = ease_out_expo(seg(f, 2, 5))
            a = 1 - ease_in(seg(f, 5, n - 1), 1.2)
            cov = draw_lines_progress(cv, cracks, prog, 0.012)
            glow_layer(cv, cov, '#26c6da', 0.02, 0.9 * a)
            cv.over('#d8fbff', cov, a)
            # 当たった穴
            hole = smooth_cov(sd_circle(cv, 0, 0, 0.045), cv.px)
            cv.over('#0d2a30', hole, a)
            cv.over('#7fe7f2', smooth_cov(ring(cv, 0, 0, 0.05, 0.012), cv.px), a)
        if 3 <= f:
            k = seg(f, 3, n - 1)
            smoke(cv, noise, 0.02, -0.02, 0.1 + 0.16 * ease_out(k), k, [(0, '#2a2a2e'), (1, '#8a8a90')],
                  0.5 * (1 - ease_in(k)), rise=0.12 * k, erode=0.3 + 0.6 * k, scale=6)
        cov = sparks.cov(cv, f)
        if cov is not None:
            glow_layer(cv, cov, '#ffa020', 0.01, 1.2)
            cv.add('#fff0c0', cov)
    return frame


# =====================================================================
# 墨（SUMI）: 墨が叩きつけられて紫に光る渦になり、水に溶けるように消える
# =====================================================================
INK_RAMP = [(0, '#07040c'), (0.55, '#1a0f2a'), (0.8, '#4b2378'), (1, '#a46cff')]


def ink_splat(cv: Canvas, noise: Noise, cx, cy, R, seed, n_arms=13, arm_len=0.55, t=0.0):
    """墨の飛び散り（中心の塊＋外へ細くなって伸びる腕＋腕の先の滴）の符号付き距離"""
    r = rng(seed)
    d = torch.sqrt((cv.x - cx) ** 2 + (cv.y - cy) ** 2 + 1e-12) - R
    for i in range(n_arms):
        ang = (i + r.uniform(-0.45, 0.45)) * 2 * math.pi / n_arms
        ln = R + r.uniform(0.35, 1.0) * arm_len
        w0 = r.uniform(0.035, 0.08)
        ex, ey = cx + math.cos(ang) * ln, cy + math.sin(ang) * ln
        arm = sd_segment(cv, cx, cy, ex, ey, w0 * 1.6, w0 * 0.25)
        tipr = w0 * r.uniform(0.5, 0.9)
        tip = sd_circle(cv, ex + math.cos(ang) * tipr * 1.8, ey + math.sin(ang) * tipr * 1.8, tipr)
        d = smin(d, torch.minimum(arm, tip), 0.04)
    n = noise.fbm(cv.x * 7 + seed, cv.y * 7 + t, 3)
    return d - n * 0.025


def smin(a, b, k):
    h = torch.clamp(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


@fx('SUMI', 'sumi', frames=24)
def make_sumi():
    noise = Noise(51)
    r = rng(52)
    nd = 22
    ang = r.uniform(0, 2 * math.pi, nd)
    sp = r.uniform(1.5, 4.0, nd)
    drops = Sparks(np.stack([np.cos(ang) * 0.12, np.sin(ang) * 0.12], 1), np.stack([np.cos(ang) * sp, np.sin(ang) * sp], 1),
                   r.uniform(1, 3, nd), r.uniform(10, 18, nd), r.uniform(0.015, 0.035, nd), drag=5, grav=1.5, stretch=0.35)

    def frame(cv: Canvas, f, n):
        if f == 0:
            d = sd_segment(cv, 0, -0.55, 0, -0.08, 0.015, 0.05)
            cv.over('#0a0610', smooth_cov(d, cv.px))
        if f >= 1:
            g = ease_out_expo(seg(f, 1, 4))
            spread = ease_out(seg(f, 3, n - 1), 2)
            R = 0.12 + 0.12 * g + 0.12 * spread
            d = ink_splat(cv, noise, 0, 0, R, 53, arm_len=0.42 * g + 0.05 + 0.12 * spread, t=f * 0.05)
            # 渦: 角度でねじったノイズで、紫の光の筋を回す
            rr, a = cv.polar(0, 0)
            swirl = noise.fbm(torch.cos(a + rr * 7 - f * 0.4) * 2 + rr * 3, torch.sin(a + rr * 7 - f * 0.4) * 2, 3)
            a_end = 1 - ease_in(seg(f, 9, n - 1), 1.2)
            # 溶けて抜ける（ノイズのしきい値を上げていく）
            melt = seg(f, 8, n - 1)
            holes = smoothstep(melt * 1.1 - 0.1, melt * 1.1 + 0.05, noise.fbm(cv.x * 3.5, cv.y * 3.5 + f * 0.03, 4) * 0.5 + 0.5)
            body = smooth_cov(d, cv.px * (1 + 6 * melt)) * holes
            shade = torch.clamp(0.45 + swirl * 1.3 - rr * 0.9, 0, 1)
            crisp = 1 - seg(f, 4, 12)
            shade = bands(shade, 3, 0.01) * crisp + shade * (1 - crisp)
            glow_layer(cv, body, '#8a4cff', 0.05, 0.7 * a_end)
            cv.over(ramp(shade, INK_RAMP), body, a_end)
            # 当たりの 1 コマだけ縁を白く
            if f <= 2:
                cv.over('#f4ecff', smooth_cov(d.abs() - 0.008, cv.px), 0.9)
        cov = drops.cov(cv, f, fade=0.8, shrink=0.5)
        if cov is not None:
            cv.over('#0c0714', cov)
            glow_layer(cv, cov, '#6a2fd0', 0.01, 0.6)
    return frame


# =====================================================================
# 水（WATER）: 水の王冠が弾けて渦を巻き、しぶきが落ちる
# =====================================================================
WATER_RAMP = [(0, '#0b3a9e'), (0.45, '#1f7ef0'), (0.75, '#6fd0ff'), (1, '#f2fdff')]


@fx('WATER', 'water', frames=24)
def make_water():
    noise = Noise(61)
    r = rng(62)
    nd = 34
    ang = r.uniform(-math.pi, 0.2, nd)
    sp = r.uniform(2.0, 4.5, nd)
    drops = Sparks(np.stack([np.cos(ang) * 0.2, np.sin(ang) * 0.12 + 0.05], 1), np.stack([np.cos(ang) * sp, np.sin(ang) * sp - 1.0], 1),
                   r.uniform(2, 5, nd), r.uniform(12, 20, nd), r.uniform(0.014, 0.03, nd), drag=2.0, grav=7.0, stretch=0.5)
    nt = 11
    tongues = []
    for i in range(nt):
        a_ = (i + r.uniform(-0.3, 0.3)) * 2 * math.pi / nt
        a_ = a_ - 0.35 * math.sin(a_ + math.pi / 2) * 0  # 全方向
        up = -math.sin(a_)  # 上向きほど長い
        tongues.append((a_, r.uniform(0.35, 0.55) * (1 + 0.5 * max(up, 0)), r.uniform(0.09, 0.14), float(i * 3)))

    def frame(cv: Canvas, f, n):
        if f == 0:
            d = sd_circle(cv, 0, -0.1, 0.06)
            cv.over('#3f9cff', smooth_cov(d, cv.px))
            cv.over('#ffffff', smooth_cov(sd_circle(cv, -0.02, -0.12, 0.02), cv.px))
        rr, a = cv.polar(0, 0.02)
        # 渦の 2 本の腕（回りながら広がって細る）
        if f >= 2:
            k = seg(f, 2, n - 1)
            g = ease_out_expo(seg(f, 2, 6))
            ph = torch.remainder(a - torch.log(rr + 0.05) * 1.6 + f * 0.32, math.pi) - math.pi / 2
            r_in, r_out = 0.08 + 0.15 * k, 0.35 + 0.35 * ease_out(k, 2)
            inside = smoothstep(r_in, r_in + 0.08, rr) * smoothstep(r_out, r_out - 0.15, rr)
            width = (0.75 * g) * (1 - 0.7 * ease_in(k))
            wave = noise.fbm(cv.x * 5 + f * 0.1, cv.y * 5, 2)
            d = (ph.abs() - width * inside) * rr - wave * 0.015
            cov = smooth_cov(d, cv.px * 1.5) * inside.clamp(0, 1)
            shade = torch.clamp(0.4 + (ph / max(width, 1e-3)) * 0.4 + wave * 0.6 + (0.5 - rr) * 0.6, 0, 1)
            crisp = 1 - seg(f, 5, 14)
            shade = bands(shade, 4, 0.01) * crisp + shade * (1 - crisp)
            a_end = 1 - ease_in(seg(f, 10, n - 1), 1.2)
            glow_layer(cv, cov, '#2f8cff', 0.04, 0.6 * a_end)
            cv.over(ramp(shade, WATER_RAMP), cov, a_end)
        # 当たりの水の輪（くっきり 3 段の塗り。途切れ途切れに広がる）
        if 1 <= f <= 7:
            k = seg(f, 1, 7)
            g = ease_out_expo(seg(f, 1, 4))
            R = 0.12 + 0.45 * g
            w = 0.16 * (1 - ease_in(k)) + 0.01
            brk = noise(torch.cos(a) * 2.5 + 7, torch.sin(a) * 2.5)
            d = (rr - R).abs() - w * 0.5 * torch.clamp(0.6 + brk * 1.2, 0, 1.3)
            cov = smooth_cov(d, cv.px)
            a_ = 1 - ease_in(k, 1.5)
            shade = torch.clamp(0.5 + (R - rr) / max(w, 1e-3) * 0.8, 0, 1)
            cv.over(ramp(bands(shade, 3, 0.01), WATER_RAMP), cov, a_)
            if f <= 3:
                cv.over('#ffffff', smooth_cov(sd_circle(cv, 0, 0.02, 0.1 * (1 - k * 2)), cv.px), 1)
        cov = drops.cov(cv, f, fade=1.0, shrink=0.3)
        if cov is not None:
            cv.over('#3a9cff', cov)
            cv.add('#e8fbff', cov * 0.5)
    return frame


# =====================================================================
# 氷（ICE）: 六角の雪の結晶が咲いて、鋭い氷の欠片になって砕ける
# =====================================================================
def snowflake_sd(cv: Canvas, cx, cy, R, rot=0.0, arm_w=0.035):
    """6 本の腕＋枝の雪の結晶の距離"""
    u0, v0 = cv.local(cx, cy, rot)
    rr = torch.sqrt(u0 * u0 + v0 * v0 + 1e-12)
    a = torch.atan2(v0, u0)
    seg_a = math.pi / 3
    a = torch.remainder(a + seg_a / 2, seg_a) - seg_a / 2
    u, v = rr * torch.cos(a), (rr * torch.sin(a)).abs()
    d = sd_box(u - R * 0.5, v, R * 0.5, arm_w * (1 - 0.4 * torch.clamp(u / R, 0, 1)))
    for pos, ln in ((0.45, 0.32), (0.72, 0.22)):
        bx, by = R * pos, 0.0
        ca, sa = math.cos(math.pi / 3), math.sin(math.pi / 3)
        pu, pv = u - bx, v - by
        lu = pu * ca + pv * sa
        lv = -pu * sa + pv * ca
        d = torch.minimum(d, sd_box(lu - R * ln * 0.5, lv, R * ln * 0.5, arm_w * 0.7))
    d = torch.minimum(d, sd_ngon_star(u0, v0, 6, R * 0.2, R * 0.2, rot=0))
    return d


ICE_RAMP = [(0, '#1a4fb8'), (0.4, '#3fa9f5'), (0.7, '#a8ecff'), (1, '#ffffff')]


@fx('ICE', 'ice', frames=24)
def make_ice():
    r = rng(71)
    ns = 16
    ang = (np.arange(ns) + r.uniform(-0.3, 0.3, ns)) * 2 * math.pi / ns
    sp = r.uniform(1.5, 3.5, ns)
    shards = dict(ang=ang, sp=sp, size=r.uniform(0.05, 0.11, ns), rot=r.uniform(0, 6, ns), spin=r.uniform(-0.4, 0.4, ns))
    dust = radial_sparks(72, 30, speed=(0.6, 2.2), born=(4, 8), life=(10, 18), radius=(0.006, 0.012), drag=2.5, grav=-0.2, start_r=0.2)
    noise = Noise(73)

    def frame(cv: Canvas, f, n):
        if f == 0:
            cv.add('#cfffff', glow_of(sd_circle(cv, 0, 0, 0.02), 0.07))
        # 結晶が咲く（2 コマ）→ 3 コマ止め → 割れる
        if 1 <= f <= 7:
            g = ease_out_expo(seg(f, 0.4, 2.5))
            R = max(0.62 * g, 0.02)
            d = snowflake_sd(cv, 0, 0, R, rot=0.08 * g, arm_w=0.045)
            crack = 1.0 if f < 6 else 0.0
            a = 1 - seg(f, 6, 8)
            cov = smooth_cov(d, cv.px)
            facet = torch.clamp(0.6 + noise(cv.x * 6, cv.y * 6) * 0.5 + (cv.x - cv.y) * 0.4, 0, 1)
            glow_layer(cv, cov, '#47b6ff', 0.05, 1.0 * a)
            cv.over(ramp(bands(facet, 3, 0.01), ICE_RAMP), cov, a)
            cv.over('#ffffff', smooth_cov(d + 0.02, cv.px), a * 0.9)
        # 鋭い欠片（ひし形）が外へ
        if f >= 5:
            t = (f - 5) / 30
            k = seg(f, 5, n - 1)
            for i in range(ns):
                dist = 0.15 + shards['sp'][i] * (1 - math.exp(-4 * t)) / 4
                px, py = math.cos(shards['ang'][i]) * dist, math.sin(shards['ang'][i]) * dist + 0.4 * t * t * 3
                rot = shards['ang'][i] + shards['spin'][i] * f
                s = shards['size'][i] * (1 - 0.5 * k)
                u, v = cv.local(px, py, rot)
                d = (u.abs() / (s * 1.8) + v.abs() / (s * 0.55)) - 1
                d = d * s * 0.5
                a = 1 - ease_in(k, 1.3)
                cov = smooth_cov(d, cv.px)
                cv.over('#3fa9f5', cov, a)
                cv.over('#e8fdff', smooth_cov(d + s * 0.12, cv.px) * (v > 0).float(), a)
        # 冷気のもや
        if f >= 3:
            k = seg(f, 3, n - 1)
            smoke(cv, noise, 0, 0, 0.3 + 0.3 * k, k, [(0, '#9fdcff'), (1, '#f0fdff')], 0.22 * (1 - ease_in(k)) * seg(f, 3, 6), erode=0.3 + 0.6 * k, scale=3)
        cov = dust.cov(cv, f, fade=1.0, shrink=0.2)
        if cov is not None:
            cv.add('#e6ffff', cov)
            glow_layer(cv, cov, '#5ac8ff', 0.01, 0.8)
    return frame


# =====================================================================
# 雷（THUNDER）: 上から稲妻が落ちて明滅し、当たった所に電気が這う
# =====================================================================
def bolt_path(seed, start, end, depth=6, disp=0.22):
    """中点をずらして作る稲妻の折れ線"""
    r = rng(seed)
    pts = [np.array(start, float), np.array(end, float)]
    d = disp
    for _ in range(depth):
        new = [pts[0]]
        for a, b in zip(pts[:-1], pts[1:]):
            m = (a + b) / 2
            dirv = b - a
            nrm = np.array([-dirv[1], dirv[0]]) / (np.linalg.norm(dirv) + 1e-9)
            new += [m + nrm * r.uniform(-d, d) * np.linalg.norm(dirv), b]
        pts = new
        d *= 0.62
    return [tuple(p) for p in pts]


def bolt_branches(seed, main, n=4, length=0.35):
    r = rng(seed)
    out = []
    for i in range(n):
        j = r.integers(len(main) // 5, len(main) * 4 // 5)
        p = np.array(main[j])
        q = np.array(main[min(j + 3, len(main) - 1)])
        dirv = (q - p) / (np.linalg.norm(q - p) + 1e-9)
        ang = math.atan2(dirv[1], dirv[0]) + r.choice([-1, 1]) * r.uniform(0.4, 0.9)
        L = length * r.uniform(0.5, 1.0)
        e = p + np.array([math.cos(ang), math.sin(ang)]) * L
        out.append(bolt_path(seed * 31 + i, p, e, depth=4, disp=0.25))
    return out


def draw_bolt(cv: Canvas, path, width, a=1.0, core='#ffffff', mid='#a8ecff', glow='#3f6dff'):
    n = len(path)
    rad = [width * (0.55 + 0.45 * (1 - i / (n - 1))) for i in range(n)]
    d = sd_polyline(cv, path, rad)
    cov = smooth_cov(d, cv.px)
    glow_layer(cv, cov, glow, 0.06, 1.6 * a)
    cv.add(mid, smooth_cov(d - width * 1.2, cv.px), 0.8 * a)
    cv.over(core, cov, a)


@fx('THUNDER', 'thunder', frames=22)
def make_thunder():
    bolts = []
    for k in range(3):
        main = bolt_path(80 + k, (0.08 * (k - 1), -1.02), (0.0, 0.02), depth=6, disp=0.2)
        bolts.append((main, bolt_branches(90 + k, main, 4)))
    crawl = [bolt_path(100 + i, (math.cos(i * 1.3) * 0.08, math.sin(i * 1.3) * 0.08), (math.cos(i * 1.3 + 0.4) * 0.42, math.sin(i * 1.3 + 0.4) * 0.42), depth=4, disp=0.3) for i in range(10)]
    sparks = radial_sparks(81, 26, speed=(2.5, 6), born=(2, 4), life=(6, 12), radius=(0.007, 0.013), drag=5, grav=1.5, start_r=0.04)
    noise = Noise(82)
    # コマごとの明滅: (どの稲妻, 明るさ)
    flick = {1: (0, 0.5), 2: (0, 1.0), 3: (0, 1.0), 4: (None, 0), 5: (1, 1.0), 6: (1, 0.6), 7: (2, 0.8), 8: (2, 0.35)}

    def frame(cv: Canvas, f, n):
        if f == 0:
            # 予兆: 細い先触れと、当たる所の小さな火花
            main = bolts[0][0]
            draw_bolt(cv, main[: len(main) // 3], 0.006, 0.6)
            cv.add('#bff2ff', glow_of(sd_circle(cv, 0, 0.02, 0.02), 0.05))
        b, br = flick.get(f, (None, 0))
        if b is not None and br > 0:
            main, branches = bolts[b]
            draw_bolt(cv, main, 0.042, br)
            for p in branches:
                draw_bolt(cv, p, 0.016, br * 0.8)
        # 当たった所の閃光（2〜3 コマはくっきりした星）
        if 2 <= f <= 4:
            d = starburst(cv, 0, 0.02, 13, 0.12, 0.5 if f == 2 else 0.34, 83 + f, jitter=0.6, sharp=3.0)
            cv.add('#6fb8ff', glow_of(sd_circle(cv, 0, 0.02, 0.1), 0.25), 1.0 if f == 2 else 0.6)
            cv.over('#8fe0ff', smooth_cov(d, cv.px), 0.9)
            cv.over('#ffffff', smooth_cov(d + 0.035, cv.px))
        if f >= 2:
            k = seg(f, 2, n - 1)
            cv.add('#5aa8ff', glow_of(sd_circle(cv, 0, 0.02, 0.05), 0.2) * (1 - ease_in(k, 0.8)) * 0.7)
            # 地面の輪
            R = 0.1 + 0.6 * ease_out(seg(f, 2, 12), 2.5)
            cv.add('#9fd8ff', blur(smooth_cov(ring(cv, 0, 0.02, R, 0.05 * (1 - seg(f, 2, 12)) + 0.006), cv.px), 0.01, cv), 0.6 * (1 - seg(f, 3, 12)))
        # 余韻: 当たった所を電気が這う（コマごとに違う線を点ける）
        if 6 <= f <= n - 3:
            a = 1 - ease_in(seg(f, 6, n - 2), 1.2)
            rr = rng(f)
            for i in rr.choice(len(crawl), 3, replace=False):
                draw_bolt(cv, crawl[i], 0.008, a * 0.9)
        cov = sparks.cov(cv, f)
        if cov is not None:
            glow_layer(cv, cov, '#4f8dff', 0.012, 1.2)
            cv.add('#eaf8ff', cov)
    return frame


# =====================================================================
# 光（RAY）: 光が集まって玉になり、弾けて光の筋が広がる
# =====================================================================
def four_star(cv: Canvas, cx, cy, size, rot=0.0, thin=0.18):
    """十字のきらめき（光の点）"""
    u, v = cv.local(cx, cy, rot)
    au, av = u.abs() / size, v.abs() / size
    d = torch.minimum(av - thin * torch.clamp(1 - au, 0, 1) ** 2, au - thin * torch.clamp(1 - av, 0, 1) ** 2)
    d = torch.where((au < 1) & (av < 1), d, torch.full_like(d, 1.0))
    return d * size


@fx('RAY', 'ray', frames=24)
def make_ray():
    r = rng(91)
    nin = 16
    ang = r.uniform(0, 2 * math.pi, nin)
    dist = r.uniform(0.55, 0.9, nin)
    tw = rng(92)
    stars = [(tw.uniform(-0.6, 0.6), tw.uniform(-0.6, 0.5), tw.uniform(0.04, 0.08), tw.uniform(5, 9)) for _ in range(9)]
    rays = r.uniform(0, 2 * math.pi, 10)
    ray_len = r.uniform(0.6, 0.95, 10)
    BURST = 4

    def frame(cv: Canvas, f, n):
        # 溜め: 光の筋が中心へ吸い込まれる（4 コマ）
        if f < BURST:
            k = ease_in(f / BURST, 1.5)
            A, B = [], []
            for a_, d_ in zip(ang, dist):
                d1 = d_ * (1 - k)
                d2 = d1 + 0.18 * (1 - k * 0.5)
                A.append((math.cos(a_) * d1, math.sin(a_) * d1))
                B.append((math.cos(a_) * d2, math.sin(a_) * d2))
            d = sd_streaks(cv, tt(A), tt(B), tt([0.01] * nin), tt([0.002] * nin))
            cov = union_cov(smooth_cov(d, cv.px))
            cv.add('#fff6cc', cov, 0.5 + 0.5 * k)
            cv.add('#ffd76a', glow_of(sd_circle(cv, 0, 0, 0.03 + 0.08 * k), 0.08 + 0.05 * k))
            cv.over('#ffffff', smooth_cov(sd_circle(cv, 0, 0, 0.02 + 0.07 * k), cv.px))
        if f >= BURST:
            k = seg(f, BURST, n - 1)
            # 光の筋（細い三角）がゆっくり回りながら伸びて消える
            a_r = 1 - ease_in(seg(f, BURST + 2, n - 2), 1.2)
            for a_, L in zip(rays, ray_len):
                rot = a_ + 0.15 * k
                L2 = L * ease_out_expo(seg(f, BURST, BURST + 3))
                u, v = cv.local(0, 0, rot)
                w = 0.045 * (1 - torch.clamp(u / max(L2, 1e-3), 0, 1)) + 1e-4
                d = torch.where(u > 0, v.abs() - w, torch.full_like(u, 1.0))
                d = torch.maximum(d, u - L2)
                cv.add('#ffe9a0', smooth_cov(d, cv.px) * a_r * 0.85)
            # 玉: 1 コマ目は白くくっきり大きく → 縮んで柔らかい光へ
            crisp = 1 - seg(f, BURST + 1, BURST + 5)
            R = 0.42 * (1 + 0.15 * ease_out(seg(f, BURST, BURST + 2))) * (1 - 0.75 * ease_out(seg(f, BURST + 1, n - 1), 2))
            disc = sd_circle(cv, 0, 0, R)
            a_o = 1 - ease_in(k, 1.4)
            cv.over('#ffc23a', smooth_cov(disc, cv.px), crisp * a_o)
            cv.over('#fff8dc', smooth_cov(disc + 0.035, cv.px), crisp * a_o)
            cv.add('#ffcf5a', glow_of(disc, 0.12) * (0.6 + 0.4 * (1 - crisp)) * a_o)
            cv.add('#ffffff', soft(disc, R * 0.6) * (1 - crisp) * a_o * 0.8)
            # 広がる輪
            Rr = 0.2 + 0.7 * ease_out(seg(f, BURST, BURST + 12), 2.5)
            cv.add('#ffe49a', smooth_cov(ring(cv, 0, 0, Rr, 0.04 * (1 - seg(f, BURST, BURST + 12)) + 0.004), cv.px), 1 - seg(f, BURST + 3, BURST + 12))
            # 漂うきらめき
            for (sx, sy, sz, ph) in stars:
                tw_ = math.sin((f - BURST) / ph * math.pi * 2) * 0.5 + 0.5
                a_s = seg(f, BURST + 2, BURST + 5) * (1 - seg(f, n - 8, n - 1)) * (0.4 + 0.6 * tw_)
                if a_s > 0:
                    d = four_star(cv, sx, sy - 0.15 * k, sz * (0.7 + 0.3 * tw_), rot=0.3)
                    cv.add('#fff4c8', smooth_cov(d, cv.px), a_s)
                    cv.add('#ffc94a', glow_of(sd_circle(cv, sx, sy - 0.15 * k, 0.005), 0.03), a_s * 0.8)
    return frame


# =====================================================================
# 青い炎（BLUE_FIRE）: 狐火。青い炎が渦を巻き、鬼火が飛ぶ
# =====================================================================
BLUE_FIRE_RAMP = [(0.0, '#0a1260'), (0.3, '#1838d8'), (0.55, '#2f8cff'), (0.8, '#8fe6ff'), (1.0, '#f4feff')]


@fx('BLUE_FIRE', 'blue_fire', frames=24)
def make_blue_fire():
    noise = Noise(111)
    r = rng(112)
    nt = 10
    tongues = []
    for i in range(nt):
        a_ = -math.pi / 2 + r.uniform(-0.8, 0.8) * (1.0 if i > 1 else 0.3)
        tongues.append((a_, r.uniform(0.45, 0.8), r.uniform(0.12, 0.2), r.uniform(0, 3), float(i * 5), (r.uniform(-0.22, 0.22), r.uniform(0.08, 0.25))))
    wisps = [(i * 2 * math.pi / 3 + 0.4, r.uniform(0.05, 0.07)) for i in range(3)]
    embers = radial_sparks(113, 24, speed=(0.8, 2.4), born=(3, 9), life=(8, 14), radius=(0.007, 0.013), drag=2.5, grav=-1.2, start_r=0.2)

    def frame(cv: Canvas, f, n):
        t = f / 30
        if f == 0:
            cv.add('#7fd0ff', glow_of(sd_circle(cv, 0, 0, 0.03), 0.08))
            cv.over('#e8fbff', smooth_cov(sd_circle(cv, 0, 0, 0.035), cv.px))
        die = ease_in(seg(f, 9, n - 2), 1.4)
        if f >= 1 and die < 1:
            spin = 0.9 * ease_out(seg(f, 1, n - 1), 2)  # 渦を巻く
            tg = []
            for a0, L, w, t0, sd_, base in tongues:
                g = ease_out_expo(seg(f, t0, t0 + 3))
                # 狐火: 炎の舌が左右へゆらりと揺れる
                ang = a0 + 0.25 * math.sin(spin * 4 + sd_)
                tg.append((base, ang, L * g * (1 - 0.6 * die), w * (0.6 + 0.4 * g) * (1 - 0.4 * die), 0.45, sd_))
            heat = fire_heat(cv, noise, t, tg, 0.28 * ease_out_expo(seg(f, 0.5, 3)) * (1 - 0.6 * die)) - die * 0.55
            crisp = 1 - seg(f, 4, 12)
            h = torch.clamp(heat, 0, 1)
            h = bands(h, 4, 0.01) * crisp + h * (1 - crisp)
            cov = smooth_cov(0.02 - heat, cv.px * 3) * (1 - ease_in(seg(f, n - 7, n - 1), 1.2))
            glow_layer(cv, cov, '#2a5cff', 0.08, 0.9 * (1 - die))
            cv.over(ramp(h, BLUE_FIRE_RAMP), cov)
        # 鬼火（尾を引いて外回りに飛ぶ）
        if 4 <= f <= n - 2:
            k = seg(f, 4, n - 2)
            a_w = seg(f, 4, 7) * (1 - ease_in(k, 1.5))
            for a0, rad in wisps:
                for j in range(5):
                    kk = max(k - j * 0.025, 0)
                    ang = a0 + kk * 4.5
                    R = 0.3 + 0.35 * kk
                    cx, cy = math.cos(ang) * R, math.sin(ang) * R - 0.2 * kk
                    rr = rad * (1 - j * 0.17)
                    d = sd_circle(cv, cx, cy, rr)
                    cv.add('#3a8bff', glow_of(d, 0.04), a_w * (1 - j * 0.18))
                    if j == 0:
                        cv.over('#e6fbff', smooth_cov(d + rr * 0.3, cv.px), a_w)
        cov = embers.cov(cv, f, shrink=0.4)
        if cov is not None:
            glow_layer(cv, cov, '#2f6bff', 0.012, 1.2)
            cv.add('#cfeeff', cov)
    return frame


# #####################################################################
# ここから新しい種類
# #####################################################################

# =====================================================================
# 噛みつき（BITE）: 上下の牙が閉じて、赤い当たり
# =====================================================================
def fang_row(cv: Canvas, y_base, n, width, h, down=True, cx=0.0):
    """牙の列（三角の並び）の距離。down=True で下向きの牙（上あご）"""
    d = torch.full_like(cv.x, 9.0)
    for i in range(n):
        t = (i + 0.5) / n
        x = cx - width / 2 + width * t
        hh = h * (1.0 if i in (0, n - 1) else 0.75) * (1.15 - 0.3 * abs(t - 0.5) * 2)
        sgn = 1 if down else -1
        u, v = cv.x - x, (cv.y - y_base) * sgn
        half = width / n * 0.5
        # 先がとがった牙（少し曲がる）
        k = torch.clamp(v / hh, 0, 1)
        w = half * (1 - k) ** 1.2
        dd = torch.maximum(u.abs() - w, torch.maximum(-v, v - hh))
        d = torch.minimum(d, dd)
    # 歯ぐき（帯）
    sgn = 1 if down else -1
    band = sd_box(cv.x - cx, (cv.y - y_base + sgn * h * 0.12), width / 2 + 0.03, h * 0.14, 0.03)
    return torch.minimum(d, band)


@fx('BITE', 'bite', frames=20)
def make_bite():
    sparks = radial_sparks(201, 22, speed=(2.5, 5.5), born=(3, 5), life=(6, 12), radius=(0.008, 0.014), drag=5, grav=1.2, start_r=0.05)

    def frame(cv: Canvas, f, n):
        # 開いた口が 3 コマで閉じる（最後は勢いよく）→ 2 コマ食い込む → 離れて消える
        close = ease_in(seg(f, 0, 3), 2.2)
        gap = lerp(0.42, 0.02, close)
        back = ease_out(seg(f, 6, 12))
        gap += 0.18 * back
        a = 1 - ease_in(seg(f, 7, 13), 1.3)
        if a > 0:
            sc = 1 + 0.08 * (1 - close) - 0.05 * seg(f, 3, 5)
            for down, yb in ((True, -gap - 0.1), (False, gap + 0.1)):
                d = fang_row(cv, yb * sc, 5, 0.95 * sc, 0.32 * sc, down=down)
                cov = smooth_cov(d, cv.px)
                cv.over('#5a0a14', smooth_cov(d - 0.018, cv.px), a)
                cv.over('#fff8f0', cov, a)
                cv.over('#d8d0e0', cov * (cv.x > 0.05).float() * 0.6, a)
        # 噛んだ瞬間: 赤い閃光の星
        if 3 <= f <= 8:
            k = seg(f, 3, 8)
            d = starburst(cv, 0, 0, 10, 0.12 * (1 + k), 0.55 * (1 - 0.5 * k), 202, jitter=0.4, sharp=1.6)
            aa = 1 - ease_in(k, 1.3)
            glow_layer(cv, smooth_cov(d, cv.px), '#ff2040', 0.06, 1.0 * aa)
            cv.over('#ff2a4a', smooth_cov(d, cv.px), aa)
            cv.over('#ffe6ea', smooth_cov(d + 0.05, cv.px), aa)
        # 牙の跡（赤い点）
        if 5 <= f:
            k = seg(f, 5, n - 1)
            for i in range(4):
                x = -0.27 + 0.18 * i
                for y in (-0.1, 0.1):
                    d = sd_circle(cv, x, y, 0.025 * (1 - 0.3 * k))
                    cv.over('#c8102e', smooth_cov(d, cv.px), (1 - ease_in(k)) * 0.9)
        cov = sparks.cov(cv, f)
        if cov is not None:
            glow_layer(cv, cov, '#ff3050', 0.012, 1.0)
            cv.add('#ffe0e6', cov)
    return frame


# =====================================================================
# 爪（CLAW）: 3 本の爪あとが順に走る
# =====================================================================
@fx('CLAW', 'claw', frames=20)
def make_claw():
    lines = []
    dx, dy = 0.92, 1.2
    L0 = math.hypot(dx, dy)
    nx, ny = -dy / L0, dx / L0  # 線に直角の向き
    for i in range(3):
        off = (i - 1) * 0.2
        sh = abs(i - 1) * 0.08  # 外の 2 本は短く
        lines.append(((-0.46 + nx * off + dx * sh, -0.6 + ny * off + dy * sh), (0.46 + nx * off - dx * sh, 0.6 + ny * off - dy * sh), i * 0.8))
    sparks = []
    r = rng(211)
    for i, (a, b, t0) in enumerate(lines):
        nn = 8
        s_ = r.uniform(0.2, 1.0, nn)
        P0 = np.array(a) + (np.array(b) - np.array(a)) * s_[:, None]
        dirv = (np.array(b) - np.array(a))
        dirv = dirv / np.linalg.norm(dirv)
        V = dirv * r.uniform(1.5, 3.5, nn)[:, None] + np.array([-dirv[1], dirv[0]]) * r.uniform(-1.5, 1.5, nn)[:, None]
        sparks.append(Sparks(P0, V, t0 + s_ * 2 + 1, r.uniform(6, 11, nn), r.uniform(0.008, 0.013, nn), drag=5, grav=1.0))

    def frame(cv: Canvas, f, n):
        for (a, b, t0), sp in zip(lines, sparks):
            head = ease_out_expo(seg(f, t0, t0 + 2.2))
            tail = ease_in(seg(f, t0 + 1.5, t0 + 9), 1.4)
            fade = 1 - ease_in(seg(f, t0 + 6, n - 2), 1.3)
            if head > tail and fade > 0:
                ax, ay = a[0] + (b[0] - a[0]) * tail, a[1] + (b[1] - a[1]) * tail
                bx, by = a[0] + (b[0] - a[0]) * head, a[1] + (b[1] - a[1]) * head
                # 真ん中が太い爪の線（両端が細い）
                L = math.hypot(bx - ax, by - ay) + 1e-4
                u, v = cv.local((ax + bx) / 2, (ay + by) / 2, math.atan2(by - ay, bx - ax))
                k = torch.clamp(1 - (2 * u / L) ** 2, 0, 1)
                w = 0.05 * (1 - 0.5 * seg(f, t0 + 2, t0 + 10)) * k ** 0.7
                d = torch.maximum(v.abs() - w, u.abs() - L / 2)
                cov = smooth_cov(d, cv.px)
                glow_layer(cv, cov, '#ff3a1a', 0.05, 1.0 * fade)
                cv.over('#b0101a', smooth_cov(d - 0.012, cv.px), fade)
                cv.over('#ff6a3a', cov, fade)
                cv.over('#fff1dc', smooth_cov(torch.maximum(v.abs() - w * 0.35, u.abs() - L / 2), cv.px), fade)
            cov = sp.cov(cv, f)
            if cov is not None:
                glow_layer(cv, cov, '#ff4a1a', 0.01, 1.0)
                cv.add('#ffe2c8', cov)
    return frame


# =====================================================================
# 踏みつけ（STOMP）: 地面が割れて輪が走り、岩と土煙が上がる
# =====================================================================
@fx('STOMP', 'stomp', frames=24)
def make_stomp():
    noise = Noise(221)
    cracks = crack_lines(222, 8, 0.75, branches=1)
    # 地面の割れ目は横につぶす（奥行き）
    cracks = [[(x, y * 0.45 + 0.12) for x, y in pts] for pts in [[(x, y - 0.0) for x, y in c] for c in cracks]]
    r = rng(223)
    nr = 12
    ang = r.uniform(-math.pi * 0.9, -math.pi * 0.1, nr)
    sp = r.uniform(2.0, 4.0, nr)
    rocks = dict(P0=np.stack([r.uniform(-0.3, 0.3, nr), np.full(nr, 0.15)], 1), V=np.stack([np.cos(ang) * sp * 0.8, np.sin(ang) * sp], 1),
                 size=r.uniform(0.035, 0.07, nr), rot=r.uniform(0, 6, nr), spin=r.uniform(-0.5, 0.5, nr), seed=r.integers(0, 999, nr))

    def frame(cv: Canvas, f, n):
        cy = 0.12
        # 溜め: 上から影が落ちてくる 2 コマ
        if f <= 1:
            d = sd_box(cv.x, (cv.y - cy) / 0.35, 0.35 + 0.1 * f, 0.35 + 0.1 * f, 0.3) * 0.35
            cv.over('#2a1a10', soft(d, 0.08), 0.25 + 0.2 * f)
        # 当たり: 地面の衝撃（つぶれた星）
        if 2 <= f <= 7:
            k = seg(f, 2, 7)
            u, v = cv.x, (cv.y - cy) / 0.45
            d = starburst(Canvas_like(cv, u, v), 0, 0, 12, 0.25 * (1 + 0.6 * k), 0.75 * (1 - 0.3 * k), 224, jitter=0.35, sharp=1.4) * 0.45
            aa = 1 - ease_in(k, 1.4)
            cv.over('#8a5a2a', smooth_cov(d, cv.px), aa)
            cv.over('#f0c070', smooth_cov(d + 0.03, cv.px), aa)
            cv.over('#fff6dc', smooth_cov(d + 0.07, cv.px), aa)
        # 地割れ
        if f >= 2:
            prog = ease_out_expo(seg(f, 2, 5))
            aa = 1 - ease_in(seg(f, 10, n - 1), 1.2)
            cov = draw_lines_progress(cv, cracks, prog, 0.02)
            cv.over('#1e120a', cov, aa)
            cv.add('#ff9a3a', blur(cov, 0.012, cv), aa * (1 - seg(f, 3, 10)) * 1.2)
        # 輪（横につぶれた楕円）
        if 2 <= f <= 14:
            k = ease_out(seg(f, 2, 14), 2.5)
            rr = torch.sqrt(cv.x ** 2 + ((cv.y - cy) / 0.42) ** 2)
            R = 0.2 + 0.7 * k
            w = 0.09 * (1 - k) + 0.01
            cov = smooth_cov((rr - R).abs() - w / 2, cv.px * 2)
            cv.over('#d9b07a', cov, 0.9 * (1 - ease_in(seg(f, 4, 14))))
        # 土煙（左右へ低く広がる）
        if f >= 3:
            k = seg(f, 3, n - 1)
            for side in (-1, 1):
                smoke(cv, noise, side * (0.2 + 0.35 * ease_out(k)), cy - 0.05 - 0.15 * k, 0.2 + 0.18 * k, k,
                      [(0, '#5a4030'), (0.6, '#a07a58'), (1, '#e0c49a')], 0.8 * seg(f, 3, 6) * (1 - ease_in(k, 1.2)), erode=0.3 + 0.6 * k, scale=3.5, seed_off=side * 3.0)
        # 岩
        if f >= 2:
            t = (f - 2) / 30
            for i in range(nr):
                drag = 1.5
                e = math.exp(-drag * t)
                px = rocks['P0'][i, 0] + rocks['V'][i, 0] * (1 - e) / drag
                py = rocks['P0'][i, 1] + rocks['V'][i, 1] * (1 - e) / drag + 0.5 * 9.0 * t * t
                if py > 0.95:
                    continue
                aa = 1 - ease_in(seg(f, 10, n - 1))
                s_ = rocks['size'][i]
                d = sd_ngon_star(*cv.local(px, py, rocks['rot'][i] + rocks['spin'][i] * f), 5, s_, s_ * 0.8)
                cv.over('#3a2416', smooth_cov(d, cv.px), aa)
                cv.over('#9a6a44', smooth_cov(d + s_ * 0.25, cv.px) * (cv.y < py).float(), aa)
    return frame


class Canvas_like:
    """starburst などを、つぶした座標で使うための入れ物"""

    def __init__(self, cv, u, v):
        self.x, self.y, self.px = u, v, cv.px

    def polar(self, cx=0.0, cy=0.0):
        dx, dy = self.x - cx, self.y - cy
        return torch.sqrt(dx * dx + dy * dy + 1e-12), torch.atan2(dy, dx)


# =====================================================================
# 体当たり（TACKLE）: 横から速さの線が流れ込み、楕円の衝撃と風の輪
# =====================================================================
@fx('TACKLE', 'tackle', frames=20)
def make_tackle():
    r = rng(231)
    nl = 26
    ys = r.uniform(-0.55, 0.55, nl)
    lens = r.uniform(0.3, 0.8, nl)
    noise = Noise(232)
    sparks = radial_sparks(233, 22, speed=(2, 5), born=(2, 4), life=(6, 12), radius=(0.008, 0.015), drag=5, grav=1.0, spread=(-1.2, 1.2), start_r=0.1)

    def frame(cv: Canvas, f, n):
        # 速さの線（左から右へ。当たりで止まって消える）
        if f <= 6:
            k = seg(f, 0, 3)
            aa = 1 - seg(f, 3, 6)
            A, B, rad = [], [], []
            for y, L in zip(ys, lens):
                head = -0.9 + 1.0 * ease_out(k) + abs(y) * -0.3
                A.append((head, y))
                B.append((head - L, y))
                rad.append(0.008 * (1 - abs(y)))
            d = sd_streaks(cv, tt(A), tt(B), tt(rad), tt([0.001] * nl))
            cov = union_cov(smooth_cov(d, cv.px))
            cv.add('#fff4c8', cov, aa * 0.9)
        # 当たり: 横長の楕円の衝撃
        if 2 <= f <= 8:
            k = seg(f, 2, 8)
            u, v = cv.x / 1.0, cv.y / 0.62
            d = starburst(Canvas_like(cv, u, v), 0.05, 0, 9, 0.3 * (1 + 0.4 * k), 0.75 * (1 - 0.4 * k), 234, jitter=0.3, sharp=1.2) * 0.62
            aa = 1 - ease_in(k, 1.3)
            glow_layer(cv, smooth_cov(d, cv.px), '#ffa020', 0.06, 0.9 * aa)
            cv.over('#ff8a1a', smooth_cov(d, cv.px), aa)
            cv.over('#ffe27a', smooth_cov(d + 0.04, cv.px), aa)
            cv.over('#ffffff', smooth_cov(d + 0.1, cv.px), aa)
        # 風の輪（右へ抜ける）
        if 3 <= f <= 14:
            k = ease_out(seg(f, 3, 14), 2)
            for j, off in enumerate((0.0, 0.18)):
                cx = 0.1 + 0.5 * k + off
                rr = torch.sqrt(((cv.x - cx) / 0.35) ** 2 + (cv.y / (0.35 + 0.45 * k)) ** 2)
                d = ((rr - 1).abs() - 0.06) * 0.35
                cov = smooth_cov(d, cv.px) * (cv.x > cx - 0.05).float()
                cv.add('#cfefff', cov, (1 - ease_in(k)) * (0.8 - 0.3 * j))
        if f >= 4:
            k = seg(f, 4, n - 1)
            smoke(cv, noise, -0.1 - 0.2 * k, 0.15, 0.2 + 0.2 * k, k, [(0, '#6a5a50'), (1, '#d8ccc0')], 0.55 * (1 - ease_in(k)), erode=0.3 + 0.6 * k, scale=4)
        cov = sparks.cov(cv, f)
        if cov is not None:
            glow_layer(cv, cov, '#ff9a20', 0.01, 1.0)
            cv.add('#fff0c0', cov)
    return frame


# =====================================================================
# 羽（FEATHER）: 小さくつついて、白い羽がふわっと舞う
# =====================================================================
def feather_sd(cv: Canvas, cx, cy, L, W, rot, curl=0.15):
    u, v = cv.local(cx, cy, rot)
    k = torch.clamp(u / L + 0.5, 0, 1)
    v = v - curl * L * (k - 0.5) ** 2 * 2
    w = W * torch.sin(math.pi * k).clamp(min=0) ** 0.7 * (0.65 + 0.35 * k)
    d = torch.maximum(v.abs() - w, u.abs() - L / 2)
    # 羽の切れ込み
    notch = torch.sin(u / L * 34 + torch.sign(v) * 1.0) * 0.5 + 0.5
    d = d + notch * 0.3 * W * torch.clamp(v.abs() / (w + 1e-4), 0, 1) ** 2
    shaft = torch.maximum(v.abs() - W * 0.06, u.abs() - L * 0.55)
    return d, shaft


@fx('FEATHER', 'feather', frames=24)
def make_feather():
    r = rng(241)
    nf = 11
    ang = (np.arange(nf) + r.uniform(-0.3, 0.3, nf)) * 2 * math.pi / nf
    sp = r.uniform(1.4, 2.6, nf)
    feathers = [dict(a=a, sp=s, L=r.uniform(0.16, 0.24), rot0=r.uniform(0, 6), spin=r.uniform(-0.25, 0.25), sw=r.uniform(0, 6),
                     tint=r.choice(['#ffffff', '#eef6ff', '#fff0f4'])) for a, s in zip(ang, sp)]
    sparks = radial_sparks(242, 16, speed=(1.5, 3.5), born=(1, 3), life=(6, 12), radius=(0.008, 0.012), drag=5, start_r=0.05)

    def frame(cv: Canvas, f, n):
        # つつき: 小さな星 2 コマ
        size = 0.35 * ease_out_expo(seg(f, 0, 1.5)) * (1 - ease_in(seg(f, 0, 4)))
        if f <= 4 and size > 0.08:
            d = sd_ngon_star(*cv.local(0, 0, 0.3), 4, size, 0.06)
            cv.over('#8ad0ff', smooth_cov(d - 0.01, cv.px))
            cv.over('#ffffff', smooth_cov(d, cv.px))
        if 1 <= f <= 10:
            k = seg(f, 1, 10)
            cv.add('#cfe8ff', glow_of(sd_circle(cv, 0, 0, 0.05), 0.2) * (1 - ease_in(k)) * 0.8)
        # 羽: 勢いよく散って、ゆらゆら落ちる
        if f >= 1:
            t = (f - 1) / 30
            for fe in feathers:
                drag = 4.0
                e = math.exp(-drag * t)
                d_ = fe['sp'] * (1 - e) / drag
                px = math.cos(fe['a']) * (0.08 + d_) + 0.06 * math.sin(f * 0.35 + fe['sw'])
                py = math.sin(fe['a']) * (0.08 + d_) + 0.25 * t * t * 6
                rot = fe['rot0'] + fe['spin'] * f + 0.4 * math.sin(f * 0.3 + fe['sw'])
                g = ease_out_expo(seg(f, 1, 3))
                aa = 1 - ease_in(seg(f, 10, n - 1), 1.3)
                d, shaft = feather_sd(cv, px, py, fe['L'] * g, fe['L'] * 0.26 * g, rot)
                cv.over('#9bb8d8', smooth_cov(d - 0.007, cv.px), aa * 0.8)
                cv.over(fe['tint'], smooth_cov(d, cv.px), aa)
                cv.over('#b8c8dc', smooth_cov(shaft, cv.px), aa * 0.8)
        cov = sparks.cov(cv, f)
        if cov is not None:
            cv.add('#ffffff', cov)
            glow_layer(cv, cov, '#7fc0ff', 0.01, 0.8)
    return frame


# =====================================================================
# 拳の連打（RAPID_PUNCH）: 小さな当たりが位置を変えて続き、最後に大きく
# =====================================================================
@fx('RAPID_PUNCH', 'rapid_punch', frames=24)
def make_rapid_punch():
    r = rng(251)
    hits = [(r.uniform(-0.32, 0.32), r.uniform(-0.3, 0.3), 1 + i * 2, 0.32) for i in range(6)] + [(0.0, 0.0, 13, 0.6)]
    sp = [radial_sparks(260 + i, 10 if i < 6 else 24, center=(x, y), speed=(2, 5), born=(t0, t0 + 1), life=(4, 9), radius=(0.007, 0.012), drag=6, start_r=0.03)
          for i, (x, y, t0, s) in enumerate(hits)]

    def frame(cv: Canvas, f, n):
        for i, (x, y, t0, s) in enumerate(hits):
            if f < t0 or f > t0 + 6:
                continue
            k = seg(f, t0, t0 + (6 if s > 0.5 else 4))
            if f == t0 and s > 0.5:
                # 最後の 1 発は反転のコマから
                d = starburst(cv, x, y, 10, s * 0.4, s, 270 + i, jitter=0.3, sharp=1.2)
                cv.over('#120404', smooth_cov(d, cv.px), 0.95)
                cv.over('#ff3a10', smooth_cov(d.abs() - 0.01, cv.px))
                continue
            sc = s * (1 + 0.3 * ease_out(k))
            d = starburst(cv, x, y, 7, sc * 0.55 * (1 - 0.6 * k), sc * (1 - 0.7 * ease_in(k)), 270 + i, jitter=0.3, sharp=1.0)
            aa = 1 - ease_in(k, 1.3)
            glow_layer(cv, smooth_cov(d, cv.px), '#ff6a1a', 0.05, aa)
            cv.over('#ff3a14', smooth_cov(d, cv.px), aa)
            cv.over('#ffc23a', smooth_cov(d + 0.025, cv.px), aa)
            cv.over('#fffbe8', smooth_cov(d + 0.06, cv.px), aa)
            R = s * (0.4 + 0.9 * ease_out(k, 2.5))
            cv.add('#ffe0a0', smooth_cov(ring(cv, x, y, R, 0.03 * (1 - k) + 0.004), cv.px), aa * 0.5)
        if f >= 13:
            k = seg(f, 13, n - 1)
            cv.add('#ff8a2a', glow_of(sd_circle(cv, 0, 0, 0.05), 0.15) * (1 - ease_in(k)) * 0.7)
        for spk in sp:
            cov = spk.cov(cv, f)
            if cov is not None:
                glow_layer(cv, cov, '#ff7a1a', 0.01, 1.0)
                cv.add('#fff0c0', cov)
    return frame


# =====================================================================
# 紅葉拳（MOMIJI_FIST）: 炎の拳の当たりと、舞い散る紅葉
# =====================================================================
def maple_sd(cv: Canvas, cx, cy, size, rot):
    u, v = cv.local(cx, cy, rot)
    rr = torch.sqrt(u * u + v * v + 1e-12)
    a = torch.atan2(v, u) + math.pi / 2  # 上が 0
    # 5 つの裂け目のある葉（上・左右・左右下）
    lobes = torch.zeros_like(rr)
    for ang, ln in ((0.0, 1.0), (1.15, 0.85), (-1.15, 0.85), (2.2, 0.55), (-2.2, 0.55)):
        da = torch.remainder(a - ang + math.pi, 2 * math.pi) - math.pi
        lobes = torch.maximum(lobes, torch.clamp(1 - (da / 0.5) ** 2, 0, 1) ** 0.6 * ln)
    teeth = torch.sin(a * 22).abs() * 0.08
    R = size * (0.35 + 0.65 * lobes - teeth * lobes)
    d = rr - R
    stem = sd_segment(Canvas_like(cv, u, v), 0, 0, 0, size * 0.75, size * 0.04)
    return torch.minimum(d, stem)


@fx('MOMIJI_FIST', 'momiji_fist', frames=24)
def make_momiji_fist():
    noise = Noise(281)
    r = rng(282)
    nl = 12
    ang = r.uniform(0, 2 * math.pi, nl)
    sp = r.uniform(1.5, 3.2, nl)
    leaves = [dict(a=a, sp=s, size=r.uniform(0.09, 0.14), rot=r.uniform(0, 6), spin=r.uniform(-0.35, 0.35), sw=r.uniform(0, 6),
                   col=r.choice(['#e8301a', '#ff5a1a', '#d81830', '#ff9a1a'])) for a, s in zip(ang, sp)]
    nt = 10
    tongues = [((0, 0), (i + r.uniform(-0.3, 0.3)) * 2 * math.pi / nt, r.uniform(0.4, 0.7), r.uniform(0.12, 0.18), float(i)) for i in range(nt)]

    def frame(cv: Canvas, f, n):
        if f == 0:
            speed_lines(cv, 0, 0, 20, 0.3, 1.0, 0.012, 283, '#ffd0a0', 0.8)
        # 当たり: 炎の爆ぜ（ふちを炎のノイズで崩した星。くっきり → 崩れる）
        if 1 <= f <= 12:
            k = seg(f, 1, 12)
            g = ease_out_expo(seg(f, 1, 3))
            d = starburst(cv, 0, 0, 9, 0.3 * g * (1 + 0.3 * k), 0.75 * g * (1 - 0.35 * k), 284, jitter=0.3, sharp=1.1)
            nz = noise.fbm(cv.x * 5, cv.y * 5 + f * 0.25, 3)
            heat = -d / 0.35 + nz * 0.5 - ease_in(k) * 1.1
            crisp = 1 - seg(f, 3, 9)
            h = torch.clamp(heat, 0, 1)
            h = bands(h, 4, 0.01) * crisp + h * (1 - crisp)
            cov = smooth_cov(-heat + 0.02, cv.px * 3)
            glow_layer(cv, cov, '#ff3010', 0.07, 0.8 * (1 - k))
            cv.over(ramp(h * 1.1, FIRE_RAMP), cov)
        if f == 1:
            cv.over('#fff8e0', smooth_cov(sd_circle(cv, 0, 0, 0.16), cv.px))
        # 紅葉が散って舞う
        if f >= 2:
            t = (f - 2) / 30
            for lf in leaves:
                e = math.exp(-3.5 * t)
                dd = 0.1 + lf['sp'] * (1 - e) / 3.5
                px = math.cos(lf['a']) * dd + 0.05 * math.sin(f * 0.4 + lf['sw'])
                py = math.sin(lf['a']) * dd + 1.2 * t * t
                aa = seg(f, 2, 4) * (1 - ease_in(seg(f, 12, n - 1), 1.3))
                d = maple_sd(cv, px, py, lf['size'], lf['rot'] + lf['spin'] * f)
                cv.over('#5a0808', smooth_cov(d - 0.006, cv.px), aa)
                cv.over(lf['col'], smooth_cov(d, cv.px), aa)
                cv.add('#ffb070', smooth_cov(d + lf['size'] * 0.35, cv.px), aa * 0.35)
    return frame


# =====================================================================
# 蹴り（KICK）: 大きな弧の風を切って、先で当たる
# =====================================================================
@fx('KICK', 'kick', frames=20)
def make_kick():
    c = (-0.1, 0.55)
    R = 0.78
    a0, a1 = math.radians(160), math.radians(330)  # 左下から上を回って右へ
    sparks = radial_sparks(291, 20, center=(0.5, 0.05), speed=(2, 5), born=(3, 5), life=(6, 12), radius=(0.008, 0.014), drag=5, grav=1.0, start_r=0.04)
    hit = (c[0] + math.cos(a1) * R * 0.98, c[1] + math.sin(a1) * R * 0.98)

    def frame(cv: Canvas, f, n):
        head = ease_out_expo(seg(f, 0, 3.2))
        tail = ease_in(seg(f, 2, 10), 1.5)
        fade = 1 - ease_in(seg(f, 6, 14), 1.3)
        if head > tail and fade > 0:
            for j, (dr, wmul, col, al) in enumerate(((0.0, 1.0, '#7fd0ff', 0.55), (-0.1, 0.6, '#cfefff', 0.6), (0.09, 0.4, '#ffffff', 0.5))):
                rd, thick, _ = arc_band(cv, c[0], c[1], R + dr, a1, a0, 0.2 * wmul, head=head, tail=tail, taper=0.7)
                cov = smooth_cov(rd.abs() - thick * 0.5, cv.px)
                if j == 0:
                    glow_layer(cv, cov, '#3aa0ff', 0.05, 0.7 * fade)
                cv.over(col, cov, al * fade + 0.3 * (1 - seg(f, 2, 6)))
        # 先で当たる
        if 3 <= f <= 9:
            k = seg(f, 3, 9)
            hx, hy = 0.5, 0.05
            d = starburst(cv, hx, hy, 9, 0.1 * (1 + k), 0.4 * (1 - 0.6 * ease_in(k)), 292, jitter=0.3, sharp=1.3)
            aa = 1 - ease_in(k, 1.3)
            glow_layer(cv, smooth_cov(d, cv.px), '#40a0ff', 0.05, aa)
            cv.over('#2f7cff', smooth_cov(d, cv.px), aa)
            cv.over('#ffffff', smooth_cov(d + 0.04, cv.px), aa)
            cv.add('#dff4ff', smooth_cov(ring(cv, hx, hy, 0.1 + 0.4 * ease_out(k, 2.5), 0.03 * (1 - k) + 0.004), cv.px), aa)
        cov = sparks.cov(cv, f)
        if cov is not None:
            glow_layer(cv, cov, '#40a0ff', 0.01, 1.0)
            cv.add('#eaf8ff', cov)
    return frame


# =====================================================================
# 銃の連射（GUNFIRE）: 弾が次々に当たり、火花と硝煙
# =====================================================================
@fx('GUNFIRE', 'gunfire', frames=24)
def make_gunfire():
    r = rng(301)
    hits = [(r.uniform(-0.35, 0.35), r.uniform(-0.32, 0.32), i * 2) for i in range(7)]
    noise = Noise(302)
    sp = [radial_sparks(310 + i, 9, center=(x, y), speed=(2.5, 6), born=(t0 + 0.5, t0 + 1.5), life=(4, 8), radius=(0.006, 0.01), drag=6, grav=2.0, start_r=0.02)
          for i, (x, y, t0) in enumerate(hits)]

    def frame(cv: Canvas, f, n):
        for i, (x, y, t0) in enumerate(hits):
            if f == t0:
                # 曳光弾の線（右上から）
                d = sd_segment(cv, x + 0.5, y - 0.35, x, y, 0.003, 0.012)
                cv.add('#ffe28a', smooth_cov(d, cv.px))
                glow_layer(cv, smooth_cov(d, cv.px), '#ff9a20', 0.02, 0.8)
            if t0 <= f <= t0 + 4:
                k = seg(f, t0, t0 + 4)
                s = 0.2 * (1 - ease_in(k))
                if s > 0.01:
                    d = sd_ngon_star(*cv.local(x, y, i * 0.7), 4, s, s * 0.3)
                    cv.over('#ff9a1a', smooth_cov(d - 0.01, cv.px))
                    cv.over('#fffbe0', smooth_cov(d, cv.px))
                    glow_layer(cv, smooth_cov(d, cv.px), '#ff8a10', 0.04, 0.9)
            if f >= t0 + 1:
                k = seg(f, t0 + 1, n - 1)
                a = 1 - ease_in(k, 1.2)
                cv.over('#1a1410', smooth_cov(sd_circle(cv, x, y, 0.022), cv.px), a)
                cv.add('#ff7a20', smooth_cov(ring(cv, x, y, 0.026, 0.008), cv.px), a * (1 - seg(f, t0 + 1, t0 + 8)))
        if f >= 3:
            k = seg(f, 3, n - 1)
            smoke(cv, noise, 0, -0.05 - 0.15 * k, 0.3 + 0.2 * k, k, [(0, '#3a3a3e'), (1, '#9a9aa0')], 0.4 * seg(f, 3, 8) * (1 - ease_in(k)), erode=0.35 + 0.55 * k, scale=4)
        for spk in sp:
            cov = spk.cov(cv, f)
            if cov is not None:
                glow_layer(cv, cov, '#ff9a20', 0.008, 1.0)
                cv.add('#fff2c0', cov)
    return frame


# =====================================================================
# 狙撃（SNIPE）: 赤い照準が絞られ、1 発が貫いて衝撃の輪
# =====================================================================
@fx('SNIPE', 'snipe', frames=24)
def make_snipe():
    SHOT = 5
    sparks = radial_sparks(321, 24, speed=(3, 7), born=(SHOT, SHOT + 1), life=(5, 11), radius=(0.007, 0.012), drag=5, grav=1.0, spread=(-0.9, 0.9), start_r=0.03)
    shards = radial_sparks(322, 12, speed=(1.5, 3.5), born=(SHOT, SHOT + 2), life=(8, 14), radius=(0.012, 0.02), drag=3, grav=2.0, spread=(-1.2, 1.2), stretch=0.3, start_r=0.05)

    def frame(cv: Canvas, f, n):
        # 照準（5 コマで縮んで合う）
        if f <= SHOT + 1:
            k = ease_in_out(seg(f, 0, SHOT - 1))
            R = lerp(0.6, 0.2, k)
            a = 1.0 if f <= SHOT else 0.5
            rr, ang = cv.polar(0, 0)
            ticks = (torch.cos(ang * 4) > 0.985).float()
            cov = smooth_cov(ring(cv, 0, 0, R, 0.014), cv.px)
            cov = torch.maximum(cov, smooth_cov(torch.maximum(torch.minimum(cv.x.abs(), cv.y.abs()) - 0.006, (rr - R * 1.3).abs() - R * 0.45), cv.px))
            cv.over('#ff2a3a', cov, a * (0.6 + 0.4 * k))
            cv.add('#ff6a7a', smooth_cov(sd_circle(cv, 0, 0, 0.012), cv.px), a)
        # 1 発: 長い光の筋が左から右へ貫く
        if SHOT <= f <= SHOT + 7:
            k = seg(f, SHOT, SHOT + 7)
            w = 0.035 * (1 - ease_in(k)) + 0.004
            u, v = cv.local(0, 0, math.radians(-12))
            d = torch.maximum(v.abs() - w * torch.clamp(1 - (u / 1.1) ** 2, 0, 1), u.abs() - 1.1)
            aa = 1 - ease_in(k, 1.2)
            glow_layer(cv, smooth_cov(d, cv.px), '#40b8ff', 0.04, 1.3 * aa)
            cv.add('#eaf8ff', smooth_cov(d, cv.px), aa)
        if SHOT <= f <= SHOT + 9:
            k = seg(f, SHOT, SHOT + 9)
            if f <= SHOT + 1:
                d = starburst(cv, 0, 0, 6, 0.08, 0.45, 323, jitter=0.2, sharp=2.5)
                cv.over('#ffffff', smooth_cov(d, cv.px))
            for j, dl in enumerate((0, 2)):
                kk = ease_out(seg(f, SHOT + dl, SHOT + 9 + dl), 2.5)
                cv.add('#bfe8ff', smooth_cov(ring(cv, 0, 0, 0.08 + 0.6 * kk, 0.03 * (1 - kk) + 0.004), cv.px), (1 - kk) * (1 - 0.4 * j))
        for spk, col in ((sparks, '#fff4d0'), (shards, '#cfefff')):
            cov = spk.cov(cv, f)
            if cov is not None:
                glow_layer(cv, cov, '#4aa8ff', 0.01, 0.9)
                cv.add(col, cov)
    return frame


# =====================================================================
# 槍の突き（SPEAR）: 金の光の槍が一直線に突き抜け、螺旋の風
# =====================================================================
@fx('SPEAR', 'spear', frames=20)
def make_spear():
    ang = math.radians(-28)
    ca, sa = math.cos(ang), math.sin(ang)
    sparks = radial_sparks(331, 22, speed=(2.5, 6), born=(2, 4), life=(6, 12), radius=(0.007, 0.013), drag=5, grav=0.5, spread=(ang - 0.8, ang + 0.8), start_r=0.05)

    def frame(cv: Canvas, f, n):
        u, v = cv.local(0, 0, ang)  # u: 突く向き
        # 槍: 2 コマで突き出る（後ろから先へ）
        tip = lerp(-1.1, 0.32, ease_out_expo(seg(f, 0, 2.2)))
        back = lerp(-1.2, 0.2, ease_in(seg(f, 3, 11), 1.4))
        aa = 1 - ease_in(seg(f, 6, 13), 1.2)
        if tip > back and aa > 0:
            # 穂先（ひし形）＋光の柄
            k = torch.clamp((tip - u) / 0.3, 0, 1)
            w_head = 0.075 * torch.where(u > tip - 0.3, torch.clamp((tip - u) / 0.3, 0, 1) ** 0.9 * (1 - k * 0.3), torch.zeros_like(u))
            w_shaft = torch.where((u < tip - 0.25) & (u > back), torch.full_like(u, 0.022) * torch.clamp((u - back) / 0.5, 0, 1), torch.zeros_like(u))
            w = torch.maximum(w_head, w_shaft)
            d = v.abs() - w
            d = torch.where(w > 0, d, torch.full_like(d, 1.0))
            cov = smooth_cov(d, cv.px)
            glow_layer(cv, cov, '#ffb020', 0.05, 1.1 * aa)
            cv.over('#ffb22a', cov, aa)
            cv.over('#fff8dc', smooth_cov(d + 0.012, cv.px), aa)
        # 螺旋の風の輪（柄に沿って 3 つ）
        if 2 <= f <= 12:
            for j, pos in enumerate((-0.45, -0.15, 0.12)):
                k = seg(f, 2 + j, 12)
                if k <= 0:
                    continue
                R = 0.08 + 0.18 * ease_out(k, 2)
                rr = torch.sqrt(((u - pos) / 0.35) ** 2 + (v / 1.0) ** 2)
                d = ((torch.sqrt(((u - pos) / 0.3) ** 2 + v ** 2) - R).abs() - 0.012)
                d = torch.maximum((u - pos).abs() * 3.0 - R, ((v.abs() - R).abs() - 0.012))
                elli = torch.sqrt(((u - pos) * 3.2) ** 2 + v ** 2) - R
                cov = smooth_cov(elli.abs() - 0.012, cv.px)
                cv.add('#ffe8a8', cov, (1 - ease_in(k)) * 0.8)
        # 当たり
        if 2 <= f <= 8:
            k = seg(f, 2, 8)
            d = starburst(cv, 0.28 * ca, 0.28 * sa, 8, 0.12 * (1 + k), 0.45 * (1 - 0.6 * ease_in(k)), 332, rot=ang, jitter=0.3, sharp=1.4)
            a2 = 1 - ease_in(k, 1.3)
            cv.over('#ffb020', smooth_cov(d, cv.px), a2)
            cv.over('#fffbe8', smooth_cov(d + 0.035, cv.px), a2)
        cov = sparks.cov(cv, f)
        if cov is not None:
            glow_layer(cv, cov, '#ffb020', 0.01, 1.0)
            cv.add('#fff4c8', cov)
    return frame


# =====================================================================
# 手裏剣（SHURIKEN）: 回る手裏剣が 3 方から刺さり、煙玉
# =====================================================================
@fx('SHURIKEN', 'shuriken', frames=24)
def make_shuriken():
    throws = [(-0.95, -0.55, (-0.12, -0.08), 0), (0.95, -0.4, (0.14, -0.02), 1), (-0.2, 0.95, (0.0, 0.14), 2)]
    noise = Noise(341)
    sp = [radial_sparks(342 + i, 10, center=end, speed=(2, 5), born=(t0 + 3, t0 + 4), life=(4, 9), radius=(0.006, 0.011), drag=6, grav=1.5, start_r=0.02)
          for i, (_, _, end, t0) in enumerate(throws)]

    def frame(cv: Canvas, f, n):
        for i, (sx, sy, end, t0) in enumerate(throws):
            k = ease_out(seg(f, t0, t0 + 3), 2)
            if f < t0:
                continue
            px, py = lerp(sx, end[0], k), lerp(sy, end[1], k)
            aa = 1 - ease_in(seg(f, 12, n - 3), 1.2)
            spin = f * 1.1 if f < t0 + 3 else (t0 + 3) * 1.1
            size = 0.19
            u, v = cv.local(px, py, spin)
            d = sd_ngon_star(u, v, 4, size, size * 0.3)
            hole = sd_circle(cv, px, py, size * 0.16)
            d = torch.maximum(d, -hole)
            # 飛んでいる間は回転のぶれ
            if f < t0 + 3:
                cv.add('#9ab0c8', smooth_cov(sd_circle(cv, px, py, size * 0.95), cv.px) * 0.25, aa)
            glow_layer(cv, smooth_cov(d, cv.px), '#9ad8ff', 0.03, 0.6 * aa)
            cv.over('#10141c', smooth_cov(d - 0.01, cv.px), aa)
            cv.over('#7a8aa0', smooth_cov(d, cv.px), aa)
            cv.over('#eef6ff', smooth_cov(d + 0.02, cv.px) * (u + v > 0).float(), aa)
            if t0 + 3 <= f <= t0 + 6:
                kk = seg(f, t0 + 3, t0 + 6)
                ds = starburst(cv, px, py, 6, 0.05, 0.22 * (1 - kk), 343 + i, jitter=0.3, sharp=2.0)
                cv.add('#fff4c0', smooth_cov(ds, cv.px), 1 - kk)
        # 煙玉（最後に）
        if f >= 9:
            k = seg(f, 9, n - 1)
            smoke(cv, noise, 0, 0, 0.18 + 0.4 * ease_out(k, 2), k, [(0, '#5a5e6a'), (0.6, '#b8bcc8'), (1, '#f0f2f8')],
                  0.85 * seg(f, 9, 11) * (1 - ease_in(k, 1.4)), erode=0.25 + 0.65 * k, scale=3.2)
        for spk in sp:
            cov = spk.cov(cv, f)
            if cov is not None:
                cv.add('#fff0c0', cov)
                glow_layer(cv, cov, '#ffb040', 0.008, 0.8)
    return frame


# =====================================================================
# トランプ（CARD_THROW）: 回るトランプが飛び込み、カードの花火
# =====================================================================
def card_draw(cv: Canvas, cx, cy, w, h, rot, a, suit_red=True, flip=1.0):
    u, v = cv.local(cx, cy, rot)
    u = u / max(abs(flip), 0.08)
    d = sd_box(u, v, w, h, 0.012)
    cv.over('#2a1a3a', smooth_cov(d - 0.006, cv.px), a)
    face = flip > 0
    cv.over('#fffaf0' if face else '#7a1a3a', smooth_cov(d, cv.px), a)
    if face:
        # ハート / スペードの代わりにひし形の印
        dm = (u.abs() / (w * 0.45) + v.abs() / (h * 0.45)) - 1
        cv.over('#e0203a' if suit_red else '#1a1a28', smooth_cov(dm * w * 0.3, cv.px), a)
    else:
        cv.over('#d8b040', smooth_cov(sd_box(u, v, w * 0.7, h * 0.8, 0.01).abs() - 0.004, cv.px), a)


@fx('CARD_THROW', 'card_throw', frames=24)
def make_card_throw():
    r = rng(351)
    flying = [(-0.9, -0.7, 0, True), (0.95, -0.5, 1, False), (-0.85, 0.6, 2, True)]
    nb = 14
    ang = (np.arange(nb) + r.uniform(-0.3, 0.3, nb)) * 2 * math.pi / nb
    burst = [dict(a=a, sp=r.uniform(1.6, 3.0), rot=r.uniform(0, 6), spin=r.uniform(-0.5, 0.5), red=bool(r.integers(0, 2)), fl=r.uniform(0, 6)) for a in ang]
    sparks = radial_sparks(352, 24, speed=(1.5, 4.5), born=(4, 6), life=(8, 14), radius=(0.007, 0.012), drag=4, start_r=0.05)

    def frame(cv: Canvas, f, n):
        for sx, sy, t0, red in flying:
            if t0 <= f <= t0 + 4:
                k = ease_in(seg(f, t0, t0 + 3.5), 1.6)
                card_draw(cv, lerp(sx, 0, k), lerp(sy, 0, k), 0.07, 0.1, f * 0.9 + t0, 1.0 - seg(f, t0 + 3, t0 + 4), red)
        if 4 <= f <= 9:
            k = seg(f, 4, 9)
            d = starburst(cv, 0, 0, 10, 0.12 * (1 + k), 0.5 * (1 - 0.6 * ease_in(k)), 353, jitter=0.3, sharp=1.4)
            aa = 1 - ease_in(k, 1.3)
            glow_layer(cv, smooth_cov(d, cv.px), '#c040ff', 0.05, aa)
            cv.over('#a020d0', smooth_cov(d, cv.px), aa)
            cv.over('#fff0ff', smooth_cov(d + 0.04, cv.px), aa)
        if f >= 4:
            t = (f - 4) / 30
            for b in burst:
                e = math.exp(-3.5 * t)
                dd = 0.05 + b['sp'] * (1 - e) / 3.5
                px, py = math.cos(b['a']) * dd, math.sin(b['a']) * dd + 0.8 * t * t
                aa = 1 - ease_in(seg(f, 12, n - 1), 1.3)
                card_draw(cv, px, py, 0.055, 0.08, b['rot'] + b['spin'] * f, aa, b['red'], flip=math.cos(f * 0.5 + b['fl']))
        cov = sparks.cov(cv, f)
        if cov is not None:
            glow_layer(cv, cov, '#c050ff', 0.01, 1.0)
            cv.add('#ffe0ff', cov)
    return frame


# =====================================================================
# 居合（IAI）: 一瞬の静寂のあと、横一文字の線が走り、遅れて裂ける
# =====================================================================
@fx('IAI', 'iai', frames=22)
def make_iai():
    ang = math.radians(-8)
    r = rng(361)
    ns = 26
    xs = r.uniform(-0.8, 0.8, ns)
    sp = Sparks(np.stack([xs, xs * math.tan(ang)], 1), np.stack([r.uniform(0.5, 2.5, ns) * np.sign(xs + 1e-3), r.uniform(-1.5, 1.5, ns)], 1),
                r.uniform(4, 7, ns), r.uniform(7, 13, ns), r.uniform(0.006, 0.011, ns), drag=4)

    def frame(cv: Canvas, f, n):
        u, v = cv.local(0, 0, ang)
        # 0〜1: 刃の光が 1 本の髪の毛のように走る
        if f <= 2:
            L = 1.05 * ease_out_expo(seg(f, 0, 1.5))
            d = torch.maximum(v.abs() - 0.004, u.abs() - L)
            cv.add('#ffffff', smooth_cov(d, cv.px))
            glow_layer(cv, smooth_cov(d, cv.px), '#8ab8ff', 0.02, 1.0)
        # 2〜3: 止め（線だけ・暗い帯）
        if 2 <= f <= 4:
            d = torch.maximum(v.abs() - 0.003, u.abs() - 1.05)
            cv.over('#0a0a18', smooth_cov(torch.maximum(v.abs() - 0.09, u.abs() - 1.1), cv.px * 6), 0.35)
            cv.add('#f4f8ff', smooth_cov(d, cv.px))
        # 4〜: 裂ける。上下に開く光の帯 → 細って消える
        if f >= 4:
            k = seg(f, 4, n - 1)
            open_ = ease_out_expo(seg(f, 4, 6))
            w = 0.07 * open_ * (1 - ease_in(k, 0.8))
            taper = torch.clamp(1 - (u / 1.05) ** 2, 0, 1) ** 0.5
            d = torch.maximum(v.abs() - w * taper, u.abs() - 1.05)
            aa = 1 - ease_in(k, 1.2)
            glow_layer(cv, smooth_cov(d, cv.px), '#5a7cff', 0.06, 1.2 * aa)
            cv.over('#c8302a', smooth_cov(d - 0.01, cv.px), aa * (1 - seg(f, 4, 10)) * 0.9)
            cv.over('#ffffff', smooth_cov(d, cv.px), aa)
            cv.add('#ffd880', smooth_cov(torch.maximum(v.abs() - w * 0.25 * taper, u.abs() - 1.05), cv.px), aa)
        cov = sp.cov(cv, f)
        if cov is not None:
            glow_layer(cv, cov, '#ffcc60', 0.008, 0.9)
            cv.add('#fff4d8', cov)
    return frame


# =====================================================================
# 影の斬撃（SHADOW_SLASH）: 紫と黒の三日月が十字に交わる
# =====================================================================
@fx('SHADOW_SLASH', 'shadow_slash', frames=22)
def make_shadow_slash():
    noise = Noise(371)
    cuts = [((0.55, 0.55), 0.95, math.radians(-80), math.radians(-190), 0),
            ((0.6, -0.6), 0.95, math.radians(190), math.radians(80), 2)]
    wisps = radial_sparks(372, 20, speed=(0.8, 2.2), born=(3, 7), life=(10, 16), radius=(0.012, 0.022), drag=2.5, grav=-0.6, start_r=0.15, stretch=0.4)

    def frame(cv: Canvas, f, n):
        for c, R, a0, a1, t0 in cuts:
            head = ease_out_expo(seg(f, t0, t0 + 2.4))
            tail = ease_in(seg(f, t0 + 1.5, t0 + 10), 1.5)
            fade = 1 - ease_in(seg(f, t0 + 7, n - 3), 1.3)
            if head <= tail or fade <= 0:
                continue
            rd, thick, _ = arc_band(cv, c[0], c[1], R, a0, a1, 0.22 * (1 - 0.5 * seg(f, t0 + 3, t0 + 12)), head=head, tail=tail, taper=0.8)
            rdo = rd + thick * 0.25
            outer = smooth_cov(rdo.abs() - thick * 0.5, cv.px)
            glow_layer(cv, outer, '#8a3cff', 0.06, 1.0 * fade)
            cv.over('#0c0614', outer, fade)
            cv.over('#5a1ea8', smooth_cov(rdo.abs() - thick * 0.28, cv.px), fade)
            cv.over('#e6d0ff', smooth_cov((rd + thick * 0.33).abs() - thick * 0.1, cv.px), fade)
        # 交わった所の黒い閃き
        if 3 <= f <= 8:
            k = seg(f, 3, 8)
            d = sd_ngon_star(*cv.local(0, -0.05, 0.78), 4, 0.5 * (1 - ease_in(k)) + 0.01, 0.05)
            cv.over('#b080ff', smooth_cov(d - 0.012, cv.px), 1 - k)
            cv.over('#120820', smooth_cov(d, cv.px), 1 - k)
        if f >= 5:
            k = seg(f, 5, n - 1)
            smoke(cv, noise, 0, -0.05 - 0.15 * k, 0.25 + 0.15 * k, k, [(0, '#0a0612'), (0.7, '#3a1a5a'), (1, '#7a4ab0')], 0.55 * seg(f, 5, 8) * (1 - ease_in(k)), erode=0.35 + 0.6 * k, scale=4)
        cov = wisps.cov(cv, f, fade=1.0, shrink=0.3)
        if cov is not None:
            cv.add('#b088ff', cov)
            glow_layer(cv, cov, '#7a30ff', 0.015, 1.0)
    return frame


# =====================================================================
# 影縫い（KAGENUI）: 影の針が四方から刺さり、紫の糸で縫い留める
# =====================================================================
@fx('KAGENUI', 'kagenui', frames=24)
def make_kagenui():
    r = rng(381)
    nn = 7
    ang = (np.arange(nn) + r.uniform(-0.25, 0.25, nn)) * 2 * math.pi / nn
    needles = [(a, r.uniform(0.1, 0.22), i * 0.7) for i, a in enumerate(ang)]
    wisps = radial_sparks(382, 16, speed=(0.5, 1.6), born=(6, 10), life=(10, 14), radius=(0.012, 0.02), drag=2, grav=-0.5, start_r=0.2, stretch=0.4)

    def frame(cv: Canvas, f, n):
        tips = []
        for a, stop, t0 in needles:
            k = ease_in(seg(f, t0, t0 + 2.5), 1.8)
            if f < t0:
                continue
            dist = lerp(1.2, stop, k)
            tx, ty = math.cos(a) * dist, math.sin(a) * dist
            ex, ey = math.cos(a) * (dist + 0.5), math.sin(a) * (dist + 0.5)
            aa = 1 - ease_in(seg(f, 13, n - 2), 1.2)
            d = sd_segment(cv, tx, ty, ex, ey, 0.004, 0.022)
            cv.over('#c090ff', smooth_cov(d - 0.008, cv.px), aa * 0.8)
            cv.over('#0e0818', smooth_cov(d, cv.px), aa)
            tips.append((tx, ty, t0))
            if t0 + 2.5 <= f <= t0 + 5:
                kk = seg(f, t0 + 2.5, t0 + 5)
                cv.add('#d0a8ff', smooth_cov(ring(cv, tx, ty, 0.02 + 0.08 * kk, 0.01), cv.px), 1 - kk)
        # 縫い糸（刺さった針の先を結ぶ）
        if f >= 6 and len(tips) >= 3:
            k = seg(f, 6, 10)
            aa = 1 - ease_in(seg(f, 13, n - 2), 1.2)
            pts = [(x, y) for x, y, _ in tips] + [(tips[0][0], tips[0][1])]
            m = min(len(pts), max(2, int(len(pts) * k) + 1))
            d = sd_polyline(cv, pts[:m], [0.005] * m)
            cov = smooth_cov(d, cv.px)
            glow_layer(cv, cov, '#9a40ff', 0.02, 1.2 * aa)
            cv.add('#e8d4ff', cov, aa)
        # 縫い留めた瞬間に影がきゅっと縮む
        if 9 <= f:
            k = seg(f, 9, n - 1)
            R = 0.3 * (1 - ease_out(seg(f, 9, 13))) + 0.06
            cv.over('#1a0a2a', soft(sd_circle(cv, 0, 0, R), 0.1), 0.7 * (1 - ease_in(k)))
            cv.add('#8a3cff', glow_of(sd_circle(cv, 0, 0, R), 0.08), 0.8 * (1 - ease_in(k)))
        cov = wisps.cov(cv, f, fade=1.0, shrink=0.3)
        if cov is not None:
            cv.add('#9a70e0', cov)
    return frame


# =====================================================================
# 墨の筆（INK_BRUSH）: 筆が一気に払われ、かすれて、朱の印が押される
# =====================================================================
@fx('INK_BRUSH', 'ink_brush', frames=24)
def make_ink_brush():
    noise = Noise(391)
    c = (0.05, 1.82)
    R = 1.75
    a0, a1 = math.radians(-118), math.radians(-62)  # 左から右へ、ゆるく弧を描く
    drops = radial_sparks(392, 18, center=(0.55, 0.15), speed=(1.0, 3.5), born=(2, 4), life=(10, 16), radius=(0.012, 0.03), drag=4, grav=1.0, spread=(-1.2, 0.8), stretch=0.3)

    def frame(cv: Canvas, f, n):
        rr, a = cv.polar(*c)
        s = torch.remainder(a - a0, 2 * math.pi) / (a1 - a0)
        inside = (s >= 0) & (s <= 1)
        head = ease_out_expo(seg(f, 0, 3))
        melt = seg(f, 11, n - 1)
        if head > 0:
            # 入りは太く（筆を押し付ける）、終わりへ細く、払いで割れる
            prof = torch.clamp(1.0 - s * 0.55, 0, 1) * torch.clamp(s / 0.06, 0, 1) ** 0.5
            prof = prof * torch.clamp((1 - s) / 0.18, 0, 1) ** 0.6
            thick = 0.42 * prof
            off = (rr - R)
            d = off.abs() - thick * 0.5
            shown = inside & (s <= head)
            # かすれ（筆の毛の筋）: 筋に沿ったノイズで抜く。払いほど強く
            stripes = noise(off / 0.03, s * 3.0)
            dry = smoothstep(0.35, 1.0, s) * 0.9 + 0.1
            keep = smoothstep(-0.25, 0.1, stripes + 0.6 - dry)
            holes = smoothstep(melt * 1.1 - 0.1, melt * 1.1 + 0.05, noise.fbm(cv.x * 4, cv.y * 4, 3) * 0.5 + 0.5)
            cov = smooth_cov(d - noise(cv.x * 18, cv.y * 18) * 0.008, cv.px) * shown.float() * keep * holes
            aa = 1 - ease_in(seg(f, 12, n - 1), 1.2)
            # 暗い盤面でも見えるように、紫の光をにじませて縁を明るく
            glow_layer(cv, cov, '#9a6cff', 0.03, 0.9 * aa)
            cv.over('#d8ccf0', smooth_cov(d - 0.012, cv.px) * shown.float() * keep * holes, 0.8 * aa)
            cv.over('#0b0a10', cov, aa)
            # 濡れた光り
            cv.add('#6a6880', cov * smoothstep(0.0, -0.06, off + thick * 0.2) * smoothstep(-0.3, 0.0, off), 0.35 * aa)
        # 朱の印（払い終わりに押す）
        if f >= 5:
            k = seg(f, 5, 7)
            sc = lerp(1.6, 1.0, ease_out(k, 3))
            aa = ease_out(k) * (1 - ease_in(seg(f, 13, n - 1), 1.2))
            u, v = cv.local(0.42, 0.3, math.radians(-6))
            u, v = u / sc, v / sc
            u, v = u / 1.35, v / 1.35
            d = sd_box(u, v, 0.11, 0.11, 0.015)
            inner = torch.minimum(torch.minimum(sd_box(u, v - 0.04, 0.07, 0.012), sd_box(u, v + 0.04, 0.07, 0.012)), sd_box(u, v, 0.012, 0.075))
            grain = noise(cv.x * 30, cv.y * 30) * 0.5 + 0.5
            cov = smooth_cov(d, cv.px) * smoothstep(0.15, 0.35, grain + 0.2)
            cv.over('#d42a1e', cov, aa)
            cv.erase(smooth_cov(inner, cv.px) * cov * aa)
            cv.over('#f8e8d8', smooth_cov(inner, cv.px) * smooth_cov(d, cv.px), aa * 0.15)
        cov = drops.cov(cv, f, fade=0.8, shrink=0.4)
        if cov is not None:
            cv.over('#0b0a10', cov)
    return frame


# =====================================================================
# 桜吹雪（SAKURA）: 花びらが渦を巻いて集まり、桜の花が咲いて散る
# =====================================================================
def petal_sd(cv: Canvas, cx, cy, size, rot, squash=1.0):
    u, v = cv.local(cx, cy, rot)
    v = v / max(squash, 0.15)
    d = torch.sqrt((u / 1.0) ** 2 + (v / 0.62) ** 2) - size
    notch = sd_circle(Canvas_like(cv, u, v), size * 1.05, 0, size * 0.28)
    return torch.maximum(d, -notch)


@fx('SAKURA', 'sakura', frames=26)
def make_sakura():
    r = rng(401)
    npt = 22
    pet = [dict(a=r.uniform(0, 2 * math.pi), r0=r.uniform(0.55, 0.9), sp=r.uniform(1.2, 2.8), size=r.uniform(0.04, 0.065),
                rot=r.uniform(0, 6), spin=r.uniform(-0.4, 0.4), fl=r.uniform(0, 6), col=r.choice(['#ffd6e4', '#ffb8cf', '#ff9abc', '#fff0f5'])) for _ in range(npt)]
    BLOOM = 5

    def frame(cv: Canvas, f, n):
        # 花びら: 渦を巻いて中心へ（5 コマ）→ 咲いたら外へ散って、ひらひら落ちる
        for p in pet:
            if f < BLOOM:
                k = ease_in(f / BLOOM, 1.6)
                ang = p['a'] + k * 2.2
                rr = p['r0'] * (1 - k) + 0.08
                px, py = math.cos(ang) * rr, math.sin(ang) * rr
                aa = 0.4 + 0.6 * k
            else:
                t = (f - BLOOM) / 30
                e = math.exp(-3.0 * t)
                dd = 0.1 + p['sp'] * (1 - e) / 3.0
                ang = p['a'] + 2.2 + 0.4 * (1 - e)
                px = math.cos(ang) * dd + 0.06 * math.sin(f * 0.35 + p['fl'])
                py = math.sin(ang) * dd + 1.0 * t * t
                aa = 1 - ease_in(seg(f, 14, n - 1), 1.3)
            sq = 0.35 + 0.65 * abs(math.cos(f * 0.45 + p['fl']))
            d = petal_sd(cv, px, py, p['size'], p['rot'] + p['spin'] * f, sq)
            cv.over('#e0608a', smooth_cov(d - 0.005, cv.px), aa * 0.8)
            cv.over(p['col'], smooth_cov(d, cv.px), aa)
        # 咲く: 5 枚の花びらの大きな花（くっきり）→ 薄れる
        if BLOOM <= f <= BLOOM + 8:
            k = seg(f, BLOOM, BLOOM + 8)
            g = ease_out_expo(seg(f, BLOOM, BLOOM + 2))
            aa = 1 - ease_in(k, 1.2)
            flower = torch.full_like(cv.x, 9.0)
            for i in range(5):
                ang = i * 2 * math.pi / 5 - math.pi / 2 + 0.2 * k
                flower = torch.minimum(flower, petal_sd(cv, math.cos(ang) * 0.22 * g, math.sin(ang) * 0.22 * g, 0.2 * g + 0.01, ang))
            glow_layer(cv, smooth_cov(flower, cv.px), '#ff6aa0', 0.06, 0.9 * aa)
            cv.over('#ff7aa8', smooth_cov(flower, cv.px), aa)
            cv.over('#ffe4ee', smooth_cov(flower + 0.03, cv.px), aa)
            cv.over('#ffd84a', smooth_cov(sd_circle(cv, 0, 0, 0.06 * g), cv.px), aa)
        if BLOOM - 1 <= f <= BLOOM + 12:
            k = seg(f, BLOOM - 1, BLOOM + 12)
            cv.add('#ffb0cc', glow_of(sd_circle(cv, 0, 0, 0.1), 0.25) * (1 - ease_in(k)) * 0.6)
    return frame


# =====================================================================
# 音波（SOUNDWAVE）: 拍に合わせて輪が 3 度はじけ、音符が舞う
# =====================================================================
def note_sd(cv: Canvas, cx, cy, size, rot):
    u, v = cv.local(cx, cy, rot)
    head = torch.sqrt(((u + 0.0) / 1.0) ** 2 + ((v) / 0.7) ** 2) - size * 0.38
    stem = sd_box(u - size * 0.32, v + size * 0.6, size * 0.06, size * 0.62)
    flag = sd_segment(Canvas_like(cv, u, v), size * 0.32, -size * 1.2, size * 0.7, -size * 0.75, size * 0.08, size * 0.05)
    return torch.minimum(torch.minimum(head, stem), flag)


@fx('SOUNDWAVE', 'soundwave', frames=24)
def make_soundwave():
    beats = [0, 4, 8]
    r = rng(411)
    notes = [dict(a=r.uniform(-math.pi, 0), sp=r.uniform(0.6, 1.1), t0=r.choice(beats) + 1, size=r.uniform(0.07, 0.1),
                  col=r.choice(['#ff5ab8', '#5ad8ff', '#ffd84a']), sw=r.uniform(0, 6)) for _ in range(7)]

    def frame(cv: Canvas, f, n):
        rr, a = cv.polar(0, 0)
        for i, b in enumerate(beats):
            if f < b:
                continue
            k = seg(f, b, b + 10)
            if k >= 1:
                continue
            R = 0.1 + 0.75 * ease_out(k, 2.5)
            w = 0.1 * (1 - ease_in(k)) + 0.01
            brk = (torch.cos(a * 3 + i * 1.1) > -0.6).float()  # 3 つに切れた弧
            d = (rr - R).abs() - w * 0.5
            cov = smooth_cov(d, cv.px) * brk
            aa = 1 - ease_in(k, 1.2)
            col = ['#ff4aa8', '#ff7ad0', '#5ad0ff'][i]
            glow_layer(cv, cov, col, 0.04, 1.0 * aa)
            cv.over(col, cov, aa)
            cv.over('#ffffff', smooth_cov(d + w * 0.3, cv.px) * brk, aa)
            # 拍の頭の 1 コマ: 中心の白い閃き
            if f == b:
                cv.over('#ffffff', smooth_cov(sd_circle(cv, 0, 0, 0.12 + 0.04 * i), cv.px))
        for nt in notes:
            if f < nt['t0']:
                continue
            t = (f - nt['t0']) / 30
            k = seg(f, nt['t0'], n - 1)
            dd = 0.15 + nt['sp'] * (1 - math.exp(-2.5 * t)) / 2.5 * 1.6
            px = math.cos(nt['a']) * dd + 0.04 * math.sin(f * 0.5 + nt['sw'])
            py = math.sin(nt['a']) * dd * 0.8 - 0.1 * t
            aa = seg(f, nt['t0'], nt['t0'] + 2) * (1 - ease_in(k, 1.5))
            sc = nt['size'] * (0.6 + 0.4 * ease_out_expo(seg(f, nt['t0'], nt['t0'] + 2)))
            d = note_sd(cv, px, py, sc, 0.2 * math.sin(f * 0.4 + nt['sw']))
            cv.over('#2a0a3a', smooth_cov(d - 0.008, cv.px), aa)
            cv.over(nt['col'], smooth_cov(d, cv.px), aa)
    return frame


# =====================================================================
# 光の柱（HOLY_PILLAR）: 天から光の柱が降りて、足もとで輪が広がる
# =====================================================================
@fx('HOLY_PILLAR', 'holy_pillar', frames=24)
def make_holy_pillar():
    r = rng(421)
    motes = Sparks(np.stack([r.uniform(-0.2, 0.2, 26), r.uniform(-0.1, 0.25, 26)], 1), np.stack([r.uniform(-0.2, 0.2, 26), r.uniform(-2.5, -1.0, 26)], 1),
                   r.uniform(3, 12, 26), r.uniform(8, 14, 26), r.uniform(0.008, 0.014, 26), drag=1.5, stretch=0.6)
    base_y = 0.25

    def frame(cv: Canvas, f, n):
        # 0〜2: 細い光が上から落ちる / 2: 太い柱が一気に開く / その後ゆっくり細って消える
        drop = ease_in(seg(f, 0, 2), 1.5)
        bottom = lerp(-1.0, base_y, drop)
        width = 0.02 if f < 2 else 0.2 * ease_out_expo(seg(f, 2, 3.5)) * (1 - 0.8 * ease_in(seg(f, 5, n - 3), 1.2)) + 0.01
        aa = 1 - ease_in(seg(f, 12, n - 1), 1.2)
        if aa > 0:
            u = cv.x
            vert = torch.clamp((bottom - cv.y) / 0.1, 0, 1)  # 下の端
            prof = torch.clamp(1 - (u.abs() / width) ** 2, 0, 1)
            cov = prof ** 0.5 * vert * smoothstep(-1.0, -0.85, cv.y) * 0 + (prof > 0).float() * vert
            core = (torch.clamp(1 - (u.abs() / (width * 0.45)) ** 2, 0, 1) > 0).float() * vert
            crisp = 1 - seg(f, 3, 9)
            cv.add('#ffcf5a', blur(cov, 0.05, cv), 0.9 * aa)
            cv.over('#ffd86a', smooth_cov(u.abs() - width, cv.px) * vert, aa * (0.5 + 0.5 * crisp))
            cv.over('#fff8e0', smooth_cov(u.abs() - width * 0.55, cv.px) * vert, aa)
            # 縦の筋（ゆらぎ）
            streak = (torch.sin(u / max(width, 1e-3) * 9 + f * 0.8) * 0.5 + 0.5) * prof
            cv.add('#ffffff', streak * vert, 0.25 * aa)
        # 足もとの輪（つぶれた楕円）と閃き
        if f >= 2:
            k = seg(f, 2, 16)
            rr = torch.sqrt(cv.x ** 2 + ((cv.y - base_y) / 0.3) ** 2)
            for j, dl in enumerate((0, 3)):
                kk = ease_out(seg(f, 2 + dl, 16 + dl), 2.5)
                R = 0.15 + 0.65 * kk
                cv.add('#ffe49a', smooth_cov((rr - R).abs() - (0.05 * (1 - kk) + 0.006), cv.px * 2), (1 - kk) * (1 - 0.4 * j))
            if f <= 5:
                d = starburst(cv, 0, base_y, 8, 0.06, 0.35 * (1 - seg(f, 2, 5)), 422, jitter=0.2, sharp=2.4)
                cv.over('#ffffff', smooth_cov(d, cv.px))
        cov = motes.cov(cv, f, fade=1.2, shrink=0.3)
        if cov is not None:
            cv.add('#fff4c8', cov)
            glow_layer(cv, cov, '#ffc040', 0.012, 1.0)
    return frame


# =====================================================================
# 月光（MOONLIGHT）: 夜の気配の中、三日月の光が斬り抜け、星がまたたく
# =====================================================================
@fx('MOONLIGHT', 'moonlight', frames=24)
def make_moonlight():
    r = rng(431)
    stars = [(r.uniform(-0.7, 0.7), r.uniform(-0.65, 0.65), r.uniform(0.03, 0.07), r.uniform(0, 6)) for _ in range(12)]

    def frame(cv: Canvas, f, n):
        # 夜のもや（うっすら紺）
        night = seg(f, 0, 3) * (1 - ease_in(seg(f, 12, n - 1)))
        cv.over('#141a48', soft(sd_circle(cv, 0, 0, 0.35), 0.45), 0.45 * night)
        # 三日月: 回りながら近づき（3 コマ）、当たりで大きく光る
        g = ease_out_expo(seg(f, 0, 3))
        k = seg(f, 3, n - 1)
        rot = lerp(-2.2, 0.0, g) + 0.25 * k
        R = 0.48 * (0.5 + 0.5 * g) * (1 + 0.12 * ease_out(seg(f, 3, 6))) * (1 - 0.3 * ease_in(k))
        u, v = cv.local(0, 0, rot)
        d1 = torch.sqrt(u * u + v * v) - R
        d2 = torch.sqrt((u - R * 0.42) ** 2 + (v + R * 0.12) ** 2) - R * 0.88
        moon = torch.maximum(d1, -d2)
        aa = 1 - ease_in(seg(f, 8, n - 2), 1.3)
        crisp = 1 - seg(f, 4, 10)
        glow_layer(cv, smooth_cov(moon, cv.px), '#ffe07a', 0.08, 1.0 * aa)
        cv.over('#f0c040', smooth_cov(moon, cv.px), aa * (0.5 + 0.5 * crisp))
        cv.over('#fff8d0', smooth_cov(moon + 0.02, cv.px), aa)
        # 当たり: 月の弧に沿った白い一閃
        if 3 <= f <= 7:
            kk = seg(f, 3, 7)
            rd = (torch.sqrt(u * u + v * v) - R * 1.08).abs() - 0.012 * (1 - kk)
            side = (u < R * 0.2).float()
            cv.add('#ffffff', smooth_cov(rd, cv.px) * side, 1 - kk)
        # 星のまたたき
        for sx, sy, sz, ph in stars:
            tw = math.sin(f * 0.7 + ph) * 0.5 + 0.5
            a_s = seg(f, 3, 6) * (1 - seg(f, n - 8, n - 1)) * (0.3 + 0.7 * tw)
            if a_s > 0.02:
                d = four_star(cv, sx, sy, sz * (0.6 + 0.4 * tw), rot=0.0)
                cv.add('#fff6c8', smooth_cov(d, cv.px), a_s)
                cv.add('#8aa0ff', glow_of(sd_circle(cv, sx, sy, 0.004), 0.03), a_s * 0.8)
    return frame


# =====================================================================
# 錬成（ALCHEMY）: 金の魔法陣が描かれ、薬の色の泡が弾ける
# =====================================================================
@fx('ALCHEMY', 'alchemy', frames=26)
def make_alchemy():
    r = rng(441)
    nb = 20
    bubbles = Sparks(np.stack([r.uniform(-0.15, 0.15, nb), r.uniform(-0.05, 0.1, nb)], 1),
                     np.stack([r.uniform(-1.8, 1.8, nb), r.uniform(-3.2, -0.8, nb)], 1), r.uniform(7, 10, nb), r.uniform(9, 15, nb),
                     r.uniform(0.02, 0.045, nb), drag=2.5, grav=-0.3, stretch=0.0)
    BURST = 7

    def frame(cv: Canvas, f, n):
        rr, a = cv.polar(0, 0)
        # 魔法陣: 輪が描かれ（4 コマ）、回る
        draw = ease_out(seg(f, 0, 5), 2)
        aa = 1 - ease_in(seg(f, BURST + 4, n - 2), 1.2)
        if draw > 0 and aa > 0:
            spin = f * 0.06
            prog = torch.remainder(a + math.pi / 2 - spin, 2 * math.pi) / (2 * math.pi)
            shown = (prog <= draw).float()
            cov = smooth_cov((rr - 0.62).abs() - 0.012, cv.px) * shown
            cov = torch.maximum(cov, smooth_cov((rr - 0.5).abs() - 0.008, cv.px) * shown)
            # 目盛り（ルーンの代わり）
            ticks = (torch.cos((a - spin) * 24) > 0.6).float() * smooth_cov((rr - 0.56).abs() - 0.03, cv.px) * shown
            cov = torch.maximum(cov, ticks)
            # 六芒星
            u, v = cv.local(0, 0, -spin * 2)
            hexa = torch.minimum(sd_ngon_star(u, v, 3, 0.5, 0.25).abs(), sd_ngon_star(u, v, 3, 0.5, 0.25, rot=math.pi / 3).abs()) - 0.006
            cov = torch.maximum(cov, smooth_cov(hexa, cv.px) * float(draw > 0.6) * seg(f, 3, 5))
            glow_layer(cv, cov, '#ffb020', 0.025, 1.2 * aa)
            cv.over('#ffe07a', cov, aa)
        # 弾ける（緑と紫の薬）
        if BURST <= f <= BURST + 8:
            k = seg(f, BURST, BURST + 8)
            d = starburst(cv, 0, 0, 10, 0.18 * (1 + k), 0.55 * (1 - 0.5 * ease_in(k)), 442, jitter=0.35, sharp=1.3)
            a2 = 1 - ease_in(k, 1.3)
            glow_layer(cv, smooth_cov(d, cv.px), '#40ff90', 0.06, a2)
            cv.over('#7a30d0', smooth_cov(d, cv.px), a2)
            cv.over('#40e890', smooth_cov(d + 0.035, cv.px), a2)
            cv.over('#f0fff4', smooth_cov(d + 0.09, cv.px), a2)
        if BURST - 1 <= f <= BURST:
            cv.add('#d0ffd8', glow_of(sd_circle(cv, 0, 0, 0.05), 0.15))
        # 泡
        alive, pos, vel, kk = bubbles.state(f)
        for i in np.nonzero(alive)[0]:
            rad = bubbles.r[i] * (0.6 + 0.4 * (1 - kk[i]))
            d = sd_circle(cv, pos[i, 0], pos[i, 1], rad)
            a_b = kk[i] ** 0.7
            col = '#50f0a0' if i % 2 else '#b070ff'
            cv.over(col, smooth_cov(d.abs() - rad * 0.18, cv.px), a_b)
            cv.over(col, smooth_cov(d, cv.px), a_b * 0.3)
            cv.over('#ffffff', smooth_cov(sd_circle(cv, pos[i, 0] - rad * 0.35, pos[i, 1] - rad * 0.35, rad * 0.22), cv.px), a_b)
    return frame


# =====================================================================
# 爆発（EXPLOSION）: 白い閃光 → くっきりした火の玉 → 黒煙と火の粉
# =====================================================================
@fx('EXPLOSION', 'explosion', frames=30)
def make_explosion():
    noise = Noise(451)
    embers = radial_sparks(452, 36, speed=(2.5, 6.5), born=(2, 5), life=(10, 20), radius=(0.008, 0.016), drag=3.5, grav=1.5, start_r=0.15)
    r = rng(453)
    puffs = [(r.uniform(0, 2 * math.pi), r.uniform(0.15, 0.32), r.uniform(0.18, 0.28)) for _ in range(7)]

    def frame(cv: Canvas, f, n):
        if f == 0:
            cv.over('#ffffff', smooth_cov(sd_circle(cv, 0, 0, 0.09), cv.px))
            cv.add('#ffe08a', glow_of(sd_circle(cv, 0, 0, 0.09), 0.1))
        # 1〜2: 白いシルエット（インパクトのコマ）
        if 1 <= f <= 2:
            d = starburst(cv, 0, 0, 12, 0.45, 0.85, 454, jitter=0.25, sharp=0.9) - noise(cv.x * 4, cv.y * 4) * 0.05
            cv.over('#ff7a1a', smooth_cov(d, cv.px))
            cv.over('#fffbe8', smooth_cov(d + 0.04, cv.px))
        # 3〜: 火の玉のもこもこ（段の塗り）→ 煙へ
        if f >= 3:
            k = seg(f, 3, n - 1)
            heat_phase = 1 - seg(f, 3, 13)  # 1: 炎 → 0: 煙
            body = torch.full_like(cv.x, 9.0)
            for ang, dist, rad in puffs:
                g = 0.6 + 0.4 * ease_out(k, 2)
                px, py = math.cos(ang) * dist * g, math.sin(ang) * dist * g - 0.25 * k
                body = smin(body, sd_circle(cv, px, py, rad * (0.8 + 0.5 * ease_out(k))), 0.08)
            body = smin(body, sd_circle(cv, 0, -0.1 * k, 0.32 * (0.9 + 0.3 * ease_out(k))), 0.08)
            nz = noise.fbm(cv.x * 3.5, cv.y * 3.5 + f * 0.06, 4)
            body = body - nz * 0.08
            melt = seg(f, 14, n - 1)
            holes = smoothstep(melt * 1.1 - 0.1, melt * 1.1 + 0.08, noise.fbm(cv.x * 3, cv.y * 3 - f * 0.04, 3) * 0.5 + 0.5)
            cov = smooth_cov(body, cv.px * (1 + 4 * melt)) * holes
            light = torch.clamp(0.5 - body * 2.5 + nz * 0.5 + (-cv.y) * 0.3, 0, 1)
            crisp = seg(f, 3, 3) * (1 - seg(f, 6, 14))
            lb = bands(light, 3, 0.01) * crisp + light * (1 - crisp)
            fire_col = ramp(lb * heat_phase + 0.0, FIRE_RAMP)
            smoke_col = ramp(lb, [(0, '#16100e'), (0.6, '#4a3a34'), (1, '#8a7468')])
            col = fire_col * heat_phase + smoke_col * (1 - heat_phase)
            aa = 1 - ease_in(seg(f, 18, n - 1), 1.2)
            if f <= 5:
                cv.over('#1a0804', smooth_cov(body - 0.02, cv.px), 0.9)
            glow_layer(cv, cov, '#ff5a10', 0.08, 0.8 * heat_phase * aa)
            cv.over(col, cov, aa)
            cv.add('#ffcf60', torch.clamp(light - 0.6, 0, 1) * cov * heat_phase * 1.5 * aa)
        # 衝撃の輪
        if 2 <= f <= 12:
            k = ease_out(seg(f, 2, 12), 2.5)
            cv.add('#ffe2a8', smooth_cov(ring(cv, 0, 0, 0.3 + 0.6 * k, 0.05 * (1 - k) + 0.005), cv.px), 1 - ease_in(seg(f, 4, 12)))
        cov = embers.cov(cv, f, shrink=0.5)
        if cov is not None:
            glow_layer(cv, cov, '#ff6a10', 0.012, 1.2)
            cv.add('#ffe0a0', cov)
    return frame


# =====================================================================
# 吹雪（SNOWSTORM）: 白い風が渦を巻いて雪を集め、凍てつく閃き
# =====================================================================
@fx('SNOWSTORM', 'snowstorm', frames=24)
def make_snowstorm():
    r = rng(461)
    flakes = [dict(a=r.uniform(0, 2 * math.pi), r0=r.uniform(0.35, 0.9), size=r.uniform(0.025, 0.05), sp=r.uniform(1.0, 2.2), rot=r.uniform(0, 6)) for _ in range(18)]
    winds = [(i * 2 * math.pi / 4 + r.uniform(-0.2, 0.2), r.uniform(0.45, 0.7)) for i in range(4)]
    noise = Noise(462)
    HIT = 6

    def frame(cv: Canvas, f, n):
        rr, a = cv.polar(0, 0)
        # 風の帯（渦）
        k = seg(f, 0, n - 1)
        aa = seg(f, 0, 2) * (1 - ease_in(seg(f, HIT + 4, n - 2), 1.2))
        for a0, R0 in winds:
            R = R0 * (1 - 0.45 * ease_in(seg(f, 0, HIT))) + 0.25 * ease_out(seg(f, HIT, n - 1))
            head = a0 + f * 0.45
            rel = torch.remainder(head - a, 2 * math.pi)
            span = 1.6
            inside = (rel < span).float()
            kk = rel / span
            w = 0.035 * torch.sin(math.pi * torch.clamp(kk, 0, 1)) * (1 - kk * 0.5)
            spiral = R + 0.12 * kk
            d = (rr - spiral).abs() - w
            cov = smooth_cov(d, cv.px) * inside
            cv.add('#d8f4ff', cov, 0.8 * aa)
            glow_layer(cv, cov, '#6ac8ff', 0.02, 0.5 * aa)
        # 雪の結晶: 渦に乗って寄り、閃きで散る
        for fl in flakes:
            if f < HIT:
                kk = ease_in(f / HIT, 1.5)
                ang = fl['a'] + kk * 2.0
                rad = fl['r0'] * (1 - 0.7 * kk)
                px, py = math.cos(ang) * rad, math.sin(ang) * rad
            else:
                t = (f - HIT) / 30
                ang = fl['a'] + 2.0
                rad = fl['r0'] * 0.3 + fl['sp'] * (1 - math.exp(-3 * t)) / 3
                px, py = math.cos(ang) * rad, math.sin(ang) * rad + 0.5 * t * t
            a_f = (1 - ease_in(seg(f, HIT + 5, n - 1), 1.2))
            d = snowflake_sd(cv, px, py, fl['size'], fl['rot'] + f * 0.15, arm_w=fl['size'] * 0.16)
            cv.over('#7ab8e8', smooth_cov(d - 0.004, cv.px), a_f * 0.8)
            cv.over('#ffffff', smooth_cov(d, cv.px), a_f)
        # 凍てつく閃き（中心）
        if HIT <= f <= HIT + 7:
            kk = seg(f, HIT, HIT + 7)
            d = snowflake_sd(cv, 0, 0, 0.42 * ease_out_expo(seg(f, HIT, HIT + 2)) * (1 - 0.3 * kk) + 0.02, 0.1 * kk, arm_w=0.03)
            a2 = 1 - ease_in(kk, 1.3)
            glow_layer(cv, smooth_cov(d, cv.px), '#5ab8ff', 0.05, a2)
            cv.over('#bff0ff', smooth_cov(d, cv.px), a2)
            cv.over('#ffffff', smooth_cov(d + 0.012, cv.px), a2)
        if f >= HIT:
            kk = seg(f, HIT, n - 1)
            smoke(cv, noise, 0, 0, 0.3 + 0.3 * kk, kk, [(0, '#bfe6ff'), (1, '#ffffff')], 0.3 * (1 - ease_in(kk)) * seg(f, HIT, HIT + 3), erode=0.3 + 0.6 * kk, scale=3)
    return frame


# =====================================================================
# 結界（BARRIER_BREAK）: 六角の結界が張られ、ひびが入って砕ける
# =====================================================================
def hex_cells(u, v, s):
    """六角の格子: (セルの縁までの距離, セルの中心 x, y)"""
    r3 = math.sqrt(3)
    q = u / (s * r3)
    # 2 つのずらした格子の近い方
    ax = torch.round(u / (s * r3)) * s * r3
    ay = torch.round(v / (s * 3)) * s * 3
    bx = torch.round((u - s * r3 / 2) / (s * r3)) * s * r3 + s * r3 / 2
    by = torch.round((v - s * 1.5) / (s * 3)) * s * 3 + s * 1.5
    da = (u - ax) ** 2 + (v - ay) ** 2
    db = (u - bx) ** 2 + (v - by) ** 2
    cx = torch.where(da < db, ax, bx)
    cy = torch.where(da < db, ay, by)
    lx, ly = (u - cx).abs(), (v - cy).abs()
    hexd = torch.maximum(lx * 0.5 * r3 + ly * 0.5, ly) - s * 0.5 * r3 * 0 - s
    # 上の式は「中心から縁まで」の近似。縁からの距離 = s - (中心からの六角距離)
    hx = torch.maximum(lx * (r3 / 2) + ly * 0.5, ly)
    return s * 0.866 - hx, cx, cy


@fx('BARRIER_BREAK', 'barrier_break', frames=24)
def make_barrier_break():
    cracks = crack_lines(471, 7, 0.55, branches=1)
    r = rng(472)
    nsh = 18
    ang = r.uniform(0, 2 * math.pi, nsh)
    dist = r.uniform(0.15, 0.5, nsh)
    shards = [dict(x=math.cos(a) * d, y=math.sin(a) * d, sp=r.uniform(1.0, 2.5), rot=r.uniform(0, 6), spin=r.uniform(-0.4, 0.4), s=r.uniform(0.04, 0.07)) for a, d in zip(ang, dist)]
    BREAK = 7
    R = 0.6

    def frame(cv: Canvas, f, n):
        rr, a = cv.polar(0, 0)
        # 結界が張られる（3 コマで中から広がる）→ ひび（BREAK-3）→ 砕ける（BREAK）
        if f < BREAK:
            g = ease_out_expo(seg(f, 0, 3))
            inside = smooth_cov(rr - R * g, cv.px)
            edge, _, _ = hex_cells(cv.x, cv.y, 0.09)
            lines = smooth_cov(edge - 0.008, cv.px) * 0 + smooth_cov(0.008 - edge.abs() + 0.0, cv.px)
            dome = torch.clamp(rr / max(R * g, 1e-3), 0, 1) ** 3  # 縁ほど濃い
            cv.over('#1a8ab0', inside * (0.15 + 0.35 * dome))
            cv.add('#7fe8ff', inside * lines, 0.8)
            cv.over('#cff8ff', smooth_cov((rr - R * g).abs() - 0.012, cv.px))
            glow_layer(cv, smooth_cov((rr - R * g).abs() - 0.02, cv.px), '#30c0ff', 0.04, 1.0)
            if f >= BREAK - 3:
                prog = ease_out_expo(seg(f, BREAK - 3, BREAK - 1))
                cov = draw_lines_progress(cv, cracks, prog, 0.012) * inside
                cv.over('#ffffff', cov)
                glow_layer(cv, cov, '#80f0ff', 0.015, 1.0)
        # 砕ける: 閃光と六角の欠片
        if BREAK <= f <= BREAK + 4:
            k = seg(f, BREAK, BREAK + 4)
            cv.add('#dffaff', glow_of((rr - R * (1 + 0.2 * k)).abs(), 0.05) * (1 - k))
            cv.over('#ffffff', smooth_cov((rr - R * (1 + 0.25 * k)).abs() - 0.03 * (1 - k), cv.px), 1 - k)
        if f >= BREAK:
            t = (f - BREAK) / 30
            aa = 1 - ease_in(seg(f, BREAK + 4, n - 1), 1.2)
            for sh in shards:
                e = math.exp(-3 * t)
                dd = sh['sp'] * (1 - e) / 3
                nrm = math.hypot(sh['x'], sh['y']) + 1e-6
                px, py = sh['x'] + sh['x'] / nrm * dd, sh['y'] + sh['y'] / nrm * dd + 0.6 * t * t
                u, v = cv.local(px, py, sh['rot'] + sh['spin'] * (f - BREAK))
                d = sd_ngon_star(u, v, 6, sh['s'] * 1.5, sh['s'] * 1.3)
                cv.over('#2aa8d8', smooth_cov(d, cv.px), aa * 0.8)
                cv.over('#dffaff', smooth_cov(d.abs() - 0.006, cv.px), aa)
    return frame
