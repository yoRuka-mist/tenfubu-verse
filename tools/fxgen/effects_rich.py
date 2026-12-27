"""作り込んだ版（2 回目）。effects.py の同じ ID を上書きする。

1 回目の絵で「旧より小さく細い」「仮の絵に見える」と言われた種類を、量感のある塊・多くの粒・光と質感で描き直した物。
大きさの基準: 旧の PNG（v2.0）は当たりの頃に 1 コマの 7〜9 割の範囲を使い、5〜7 割の画素を埋めていた。
ここでも塊は半径 0.6〜0.8（端の 0.8 から外は書き出しで薄くなる）まで広げる。
"""
from __future__ import annotations

import math

import numpy as np
import torch

from fxlib import (Canvas, Noise, bands, blur, clamp01, ease_in, ease_out, ease_out_expo, glow_of, lerp, ramp, rng,
                   sd_circle, sd_segment, sd_streaks, seg, smooth_cov, smoothstep, soft, tt, union_cov, sd_box,
                   sd_ngon_star)
from effects import (Canvas_like, Sparks, crack_lines, draw_lines_progress, fx, glow_layer, ink_splat, radial_sparks,
                     ring, smoke, soft_ring, starburst, FIRE_RAMP)


def crisp_mix(v, f, a, b, levels=4):
    """当たりの頃はくっきりした段の塗り、a→b のコマでなめらかな塗りへ移す"""
    c = 1 - seg(f, a, b)
    if c <= 0:
        return v
    return bands(torch.clamp(v, 0, 1), levels, 0.012) * c + v * (1 - c)


# =====================================================================
# 火の玉（FIRE・BLUE_FIRE・EXPLOSION の芯）: 渦を巻く炎の塊が膨らみ、ふちから炎が舐め上がり、
# 崩れて煙と火の粉になる
# =====================================================================
def fireball(seed, pal, n_frames, R_max=0.74, burst=True, smoke_cols=None, ember_cols=('#ffd890', '#ff6a10'),
             rim='#fff2c0', glow='#ff4a0a', swirl_k=3.2, rise=0.14, smoke_alpha=0.75, edge_base=0.18, edge_up=0.30, die_a=10,
             smoke_from=8, lick_scale=3.2, swirl_amp=0.55, spin=0.22, shrink=0.0):
    noise = Noise(seed)
    noise2 = Noise(seed + 1)
    r = rng(seed + 2)
    ne = 60
    ang = r.uniform(0, 2 * math.pi, ne)
    sp = r.uniform(1.4, 4.2, ne)
    embers = Sparks(np.stack([np.cos(ang) * 0.25, np.sin(ang) * 0.25], 1), np.stack([np.cos(ang) * sp, np.sin(ang) * sp - 0.6], 1),
                    r.uniform(2, 10, ne), r.uniform(8, 16, ne), r.uniform(0.007, 0.016, ne), drag=2.6, grav=-1.0, stretch=0.7)
    smoke_cols = smoke_cols or [(0, '#1a1210'), (0.6, '#4a3a36'), (1, '#7a6a64')]
    n = n_frames

    def frame(cv: Canvas, f, n_):
        t = f / 30
        # 溜め: 小さく明るい芯に、外から筋が吸い込まれる
        if f == 0:
            cv.add(glow, glow_of(sd_circle(cv, 0, 0.02, 0.06), 0.12), 1.2)
            cv.over(rim, smooth_cov(sd_circle(cv, 0, 0.02, 0.07), cv.px))
            return
        g = ease_out_expo(seg(f, 0.4, 4.0))
        R = R_max * (0.80 * g + 0.20 * ease_out(seg(f, 3, 15), 2))
        die = ease_in(seg(f, die_a, n - 2), 1.3)          # 崩れていく量
        R = R * (1 - shrink * ease_out(seg(f, die_a, n - 2), 1.5))
        cy = 0.06 - rise * ease_out(seg(f, 3, n), 1.5)    # 熱で少し上がる
        # 煙（火の後ろ）: 崩れ始めから出る
        if f >= smoke_from:
            k = seg(f, smoke_from, n - 1)
            a_s = smoke_alpha * seg(f, smoke_from, smoke_from + 5) * (1 - ease_in(k, 1.4))
            for i, (ox, oy, sc) in enumerate(((0, 0, 1.0), (-0.28, 0.08, 0.7), (0.3, 0.06, 0.72), (0.05, -0.3, 0.75))):
                smoke(cv, noise2, ox * (1 + 0.5 * k), cy + oy - 0.35 * k, R * sc * (0.75 + 0.3 * k), k, smoke_cols, a_s,
                      seed_off=i * 5.0, erode=0.25 + 0.65 * k, scale=3.0)
        dx, dy = cv.x, cv.y - cy
        up = torch.clamp(-dy / max(R, 1e-3), 0, 1.5)
        # 上の方へ伸びた丸（炎は上へ舐め上がる）
        q = torch.sqrt(dx * dx + (dy * (1 - 0.18 * (dy < 0).float())) ** 2 + 1e-12) / max(R, 1e-3)
        a = torch.atan2(dy, dx)
        # ふちの炎: 上へ流れるノイズで、上ほど大きく崩す
        lick = noise.fbm(cv.x * lick_scale, cv.y * lick_scale * 0.8 + t * 7.0, 4)
        edge = 1 + (edge_base + edge_up * up) * lick + 0.08 * up
        d = (q - edge) * R
        # 渦: 角度を半径でねじったノイズ
        tw = a + swirl_k * (1 - torch.clamp(q, 0, 1)) - f * spin
        swirl = noise.fbm(torch.cos(tw) * 2.0 + q * 1.5, torch.sin(tw) * 2.0 - t * 2, 4)
        billow = noise2.fbm(cv.x * 4.5, cv.y * 4.5 - t * 2, 4)
        heat = (1 - q) * 1.25 + swirl * swirl_amp + billow * (0.6 - swirl_amp) + lick * 0.15 + 0.25 - die * 0.75
        # 崩れ: 穴が開いていく（外と薄い所から）
        if die > 0:
            hn = noise2.fbm(cv.x * 2.8, cv.y * 2.8 + t * 3, 4) * 0.5 + 0.5
            th = die * 1.15
            holes = smoothstep(th - 0.08, th + 0.08, hn + (1 - torch.clamp(q, 0, 1)) * 0.3)
        else:
            holes = 1.0
        cov = smooth_cov(d, cv.px * 2.5) * holes
        h = crisp_mix(torch.clamp(heat, 0, 1), f, 3, 11, 4)
        col = ramp(h, pal)
        a_all = 1 - ease_in(seg(f, n - 6, n - 1), 1.2)
        glow_layer(cv, cov, glow, 0.10, 1.0 * (1 - die * 0.7) * a_all)
        cv.over(col, cov, a_all)
        # 芯の白い熱（当たりの頃いちばん強い）
        core = glow_of(sd_circle(cv, 0, cy, R * 0.18), R * 0.25) * (1 - seg(f, 2, 12))
        cv.add(rim, core * cov, 0.9)
        # 左上からの縁の光（質感）
        rimk = torch.clamp((-dx * 0.6 - dy * 0.8) / max(R, 1e-3), 0, 1)
        band = smooth_cov((q - edge).abs() * R - 0.025 * R, cv.px * 2) * rimk
        cv.add(ember_cols[0], band * cov, 0.35 * (1 - die) * a_all)
        # 当たりの衝撃の輪（やわらかい光の帯。炎より目立たせない）
        if burst and 1 <= f <= 7:
            k = seg(f, 1, 7)
            Rr = 0.25 + 0.62 * ease_out_expo(k)
            w = 0.07 * (1 - k) + 0.008
            soft_ring(cv, 0, 0.04, Rr, w * 2.5, glow, 0.35 * (1 - k))
            soft_ring(cv, 0, 0.04, Rr, w, rim, 0.55 * (1 - ease_in(k, 1.3)))
        cov = embers.cov(cv, f, shrink=0.4)
        if cov is not None:
            glow_layer(cv, cov, ember_cols[1], 0.012, 1.2)
            cv.add(ember_cols[0], cov)
    return frame


@fx('FIRE', 'fire', frames=26)
def make_fire():
    return fireball(1301, FIRE_RAMP, 26, R_max=0.74)


BLUE_FIRE_RAMP2 = [(0.0, '#081050'), (0.28, '#1534c8'), (0.52, '#2f86ff'), (0.78, '#8fe6ff'), (1.0, '#f4feff')]


@fx('BLUE_FIRE', 'blue_fire', frames=26)
def make_blue_fire():
    base = fireball(1311, BLUE_FIRE_RAMP2, 26, R_max=0.70, smoke_cols=[(0, '#0a0c24'), (0.6, '#20305a'), (1, '#3a5a8a')],
                    ember_cols=('#d8f4ff', '#2f6bff'), rim='#e8fbff', glow='#2a5cff', swirl_k=4.2, smoke_alpha=0.45)
    r = rng(1312)
    wisps = [(i * 2 * math.pi / 3 + 0.4, r.uniform(0.05, 0.07)) for i in range(3)]

    def frame(cv: Canvas, f, n):
        base(cv, f, n)
        # 鬼火（尾を引いて外回りに飛ぶ）
        if 5 <= f <= n - 2:
            k = seg(f, 5, n - 2)
            a_w = seg(f, 5, 8) * (1 - ease_in(k, 1.5))
            for a0, rad in wisps:
                for j in range(6):
                    kk = max(k - j * 0.022, 0)
                    ang = a0 + kk * 4.5
                    R = 0.45 + 0.3 * kk
                    cx, cy = math.cos(ang) * R, math.sin(ang) * R - 0.2 * kk
                    rr = rad * (1 - j * 0.15)
                    d = sd_circle(cv, cx, cy, rr)
                    cv.add('#3a8bff', glow_of(d, 0.045), a_w * (1 - j * 0.16))
                    if j == 0:
                        cv.over('#e6fbff', smooth_cov(d + rr * 0.3, cv.px), a_w)
    return frame


# =====================================================================
# 水（WATER）: 水しぶきの輪 → 渦を巻く大きな水の玉（光の筋・泡・つや）→ 弾けてしぶき
# =====================================================================
WATER_RAMP2 = [(0, '#082a7a'), (0.35, '#1460d8'), (0.62, '#3aa6ff'), (0.85, '#9fe4ff'), (1, '#f4fdff')]


@fx('WATER', 'water', frames=26)
def make_water():
    noise = Noise(1401)
    noise2 = Noise(1402)
    r = rng(1403)
    nd = 70
    ang = r.uniform(0, 2 * math.pi, nd)
    sp = r.uniform(2.0, 5.0, nd)
    drops = Sparks(np.stack([np.cos(ang) * 0.5, np.sin(ang) * 0.45], 1), np.stack([np.cos(ang) * sp, np.sin(ang) * sp - 1.5], 1),
                   r.uniform(13, 16, nd), r.uniform(9, 13, nd), r.uniform(0.014, 0.032, nd), drag=2.2, grav=6.0, stretch=0.5)
    n1 = 30
    a1 = r.uniform(-math.pi, 0.0, n1)
    s1 = r.uniform(2.0, 4.0, n1)
    splash = Sparks(np.stack([np.cos(a1) * 0.2, np.sin(a1) * 0.12], 1), np.stack([np.cos(a1) * s1, np.sin(a1) * s1 - 1.0], 1),
                    r.uniform(1, 3, n1), r.uniform(10, 16, n1), r.uniform(0.012, 0.026, n1), drag=2.0, grav=6.5, stretch=0.5)
    nb = 14
    bubbles = dict(r0=r.uniform(0.15, 0.85, nb), a0=r.uniform(0, 2 * math.pi, nb), sz=r.uniform(0.018, 0.04, nb))

    def frame(cv: Canvas, f, n):
        t = f / 30
        if f == 0:
            d = sd_circle(cv, 0, -0.06, 0.08)
            cv.add('#2f8cff', glow_of(d, 0.08))
            cv.over('#3f9cff', smooth_cov(d, cv.px))
            cv.over('#ffffff', smooth_cov(sd_circle(cv, -0.025, -0.09, 0.025), cv.px))
            return
        g = ease_out_expo(seg(f, 0.5, 4.5))
        R = 0.66 * g + 0.08 * ease_out(seg(f, 4, 13), 2)
        burst = ease_in(seg(f, 12, n - 3), 1.2)      # 弾けて崩れる量
        rr, a = cv.polar(0, 0.02)
        q = rr / max(R, 1e-3)
        a_all = 1 - ease_in(seg(f, n - 6, n - 1), 1.2)
        # 水の玉: 波打つふち・渦の筋
        wave = noise.fbm(torch.cos(a) * 2.2 + t * 2, torch.sin(a) * 2.2 + 3, 3)
        edge = 1 + 0.07 * wave + 0.25 * burst * noise2.fbm(cv.x * 3, cv.y * 3, 3)
        d = (q - edge) * R
        ph = a - torch.log(rr + 0.04) * 2.0 + f * 0.36
        stripes = torch.cos(ph * 3) * 0.5 + 0.5
        tex = noise2.fbm(cv.x * 4 + t, cv.y * 4, 3)
        depth = torch.clamp(q, 0, 1)
        shade = 0.25 + depth * 0.45 + stripes * 0.25 + tex * 0.2 + burst * 0.35
        shade = crisp_mix(torch.clamp(shade, 0, 1), f, 3, 12, 4)
        if burst > 0:
            hn = noise2.fbm(cv.x * 3.0, cv.y * 3.0 - t * 2, 4) * 0.5 + 0.5
            holes = smoothstep(burst * 1.1 - 0.08, burst * 1.1 + 0.08, hn + (q - 0.5) * 0.4)
        else:
            holes = 1.0
        cov = smooth_cov(d, cv.px * 2) * holes
        glow_layer(cv, cov, '#2f8cff', 0.07, 0.8 * a_all * (1 - burst * 0.6))
        cv.over(ramp(shade, WATER_RAMP2), cov, 0.95 * a_all)
        # 渦の泡の白い筋（筋の山の上だけ）
        foam = smoothstep(0.86, 0.95, stripes) * smoothstep(0.25, 0.6, depth) * cov
        cv.over('#f0fbff', foam, 0.75 * a_all)
        # つや: 左上の三日月の光
        u, v = cv.x + R * 0.32, cv.y + 0.02 + R * 0.38
        spec = smooth_cov(torch.sqrt((u / 0.55) ** 2 + (v / 0.32) ** 2 + 1e-12) - R * 0.3, cv.px * 3)
        spec = spec * (1 - smooth_cov(torch.sqrt(((u - R * 0.06) / 0.55) ** 2 + ((v + R * 0.06) / 0.32) ** 2 + 1e-12) - R * 0.26, cv.px * 3))
        cv.over('#ffffff', spec * holes, 0.8 * a_all * (1 - burst))
        # ふちの光
        rim = smooth_cov((q - edge).abs() * R - 0.012, cv.px * 2) * cov
        cv.add('#bff0ff', rim, 0.7 * a_all * (1 - burst))
        # 中の泡（回りながら上がる）
        if f >= 3 and burst < 0.9:
            for i in range(nb):
                rb = bubbles['r0'][i] * R * (1 - 0.3 * seg(f, 3, n))
                ab = bubbles['a0'][i] + f * 0.3 * (1.2 - bubbles['r0'][i])
                bx, by = math.cos(ab) * rb, math.sin(ab) * rb + 0.02 - 0.1 * seg(f, 3, n)
                s = bubbles['sz'][i]
                dd = sd_circle(cv, bx, by, s)
                cv.over('#dff6ff', smooth_cov(dd.abs() - s * 0.18, cv.px), 0.8 * (1 - burst))
                cv.over('#ffffff', smooth_cov(sd_circle(cv, bx - s * 0.35, by - s * 0.35, s * 0.25), cv.px), 0.9 * (1 - burst))
        # 当たりの水の輪（くっきり。途切れて広がる）
        if 1 <= f <= 8:
            k = seg(f, 1, 8)
            Rr = 0.2 + 0.68 * ease_out_expo(k)
            w = 0.14 * (1 - ease_in(k)) + 0.012
            rr2, a2 = cv.polar(0, 0.02)
            brk = noise(torch.cos(a2) * 2.5 + 7, torch.sin(a2) * 2.5)
            dr = (rr2 - Rr).abs() - w * 0.5 * torch.clamp(0.55 + brk * 1.3, 0, 1.3)
            sh = torch.clamp(0.5 + (Rr - rr2) / max(w, 1e-3) * 0.8, 0, 1)
            cv.over(ramp(bands(sh, 3, 0.01), WATER_RAMP2), smooth_cov(dr, cv.px), 1 - ease_in(k, 1.5))
        # 弾けた輪のしぶき（崩れの頃に外へ）
        if f >= 12:
            k = seg(f, 12, n - 1)
            Rr = 0.55 + 0.35 * ease_out(k, 2)
            w = 0.1 * (1 - k) + 0.01
            rr2, a2 = cv.polar(0, 0.02)
            brk = noise2(torch.cos(a2) * 3.5 + 2, torch.sin(a2) * 3.5)
            dr = (rr2 - Rr).abs() - w * 0.5 * torch.clamp(0.3 + brk * 1.6, 0, 1.4)
            cv.over('#9fe4ff', smooth_cov(dr, cv.px * 1.5), 0.85 * (1 - ease_in(k, 1.2)))
        for sp_, col in ((splash, '#5ab8ff'), (drops, '#4aa8ff')):
            c = sp_.cov(cv, f, fade=1.0, shrink=0.3)
            if c is not None:
                cv.over(col, c)
                cv.add('#e8fbff', c * 0.55)
    return frame


# =====================================================================
# 墨（SUMI）: 墨の塊が叩きつけられて飛び散り、紫に光る大きな渦になって、水に溶けるように広がって消える
# =====================================================================
INK_RAMP2 = [(0, '#050309'), (0.45, '#140b22'), (0.7, '#3a1c66'), (0.88, '#7a42d8'), (1, '#d0b0ff')]


@fx('SUMI', 'sumi', frames=26)
def make_sumi():
    noise = Noise(1501)
    noise2 = Noise(1502)
    r = rng(1503)
    nd = 40
    ang = r.uniform(0, 2 * math.pi, nd)
    sp = r.uniform(2.0, 5.0, nd)
    drops = Sparks(np.stack([np.cos(ang) * 0.3, np.sin(ang) * 0.3], 1), np.stack([np.cos(ang) * sp, np.sin(ang) * sp], 1),
                   r.uniform(1, 4, nd), r.uniform(10, 18, nd), r.uniform(0.016, 0.04, nd), drag=4.5, grav=1.2, stretch=0.35)

    def frame(cv: Canvas, f, n):
        t = f / 30
        if f == 0:
            d = sd_segment(cv, 0.02, -0.7, 0, -0.08, 0.02, 0.07)
            cv.add('#6a2fd0', glow_of(d, 0.05), 0.8)
            cv.over('#0a0610', smooth_cov(d, cv.px))
            return
        g = ease_out_expo(seg(f, 0.5, 4))
        spread = ease_out(seg(f, 3, n - 1), 2)
        R = 0.46 * g + 0.14 * spread
        melt = ease_in(seg(f, 11, n - 2), 1.1)
        d = ink_splat(cv, noise, 0, 0, R, 1504, n_arms=18, arm_len=0.30 * g + 0.08 * spread, t=f * 0.04)
        # 墨のにじみ（溶けると外へ広がってぼける）
        d = d - 0.08 * melt
        rr, a = cv.polar(0, 0)
        tw = a + rr * 6.5 - f * 0.35
        swirl = noise.fbm(torch.cos(tw) * 2.2 + rr * 2, torch.sin(tw) * 2.2, 4)
        hn = noise2.fbm(cv.x * 3.2, cv.y * 3.2 + t * 1.5, 4) * 0.5 + 0.5
        holes = smoothstep(melt * 1.15 - 0.1, melt * 1.15 + 0.06, hn + (0.6 - rr) * 0.2)
        body = smooth_cov(d, cv.px * (2 + 14 * melt)) * holes
        # 光る渦の筋: 段の塗り → なめらか
        light = torch.clamp(0.52 + swirl * 1.45 - rr * 0.35, 0, 1)
        light = crisp_mix(light, f, 3, 12, 4)
        a_all = 1 - ease_in(seg(f, n - 6, n - 1), 1.2)
        glow_layer(cv, body, '#8a4cff', 0.07, 0.9 * a_all * (1 - 0.5 * melt))
        cv.over(ramp(light, INK_RAMP2), body, a_all * (1 - 0.35 * melt))
        # 渦の芯の紫の光
        cv.add('#a870ff', glow_of(sd_circle(cv, 0, 0, 0.05), 0.12) * body, 0.7 * (1 - seg(f, 2, 14)))
        # 墨のつや（上の縁にだけ細い光）
        rimk = torch.clamp(-cv.y / 0.6, 0, 1)
        cv.add('#c9a8ff', smooth_cov(d.abs() - 0.006, cv.px) * rimk * holes, 0.5 * a_all * (1 - melt))
        # 当たりの 2 コマだけ縁を白く（反転の光）
        if f <= 2:
            cv.over('#efe4ff', smooth_cov(d + 0.02, cv.px), 0.9 if f == 1 else 0.45)
        # 外へ走る墨の衝撃の輪
        if 1 <= f <= 7:
            k = seg(f, 1, 7)
            soft_ring(cv, 0, 0, 0.3 + 0.55 * ease_out_expo(k), 0.05 * (1 - k) + 0.006, '#b48cff', 0.6 * (1 - ease_in(k, 1.3)))
        c = drops.cov(cv, f, fade=0.8, shrink=0.5)
        if c is not None:
            cv.over('#0c0714', c)
            glow_layer(cv, c, '#7a3fe0', 0.012, 0.8)
    return frame


# =====================================================================
# 噛みつき（BITE）: 歯ぐきと牙の並んだ上下のあごが、加速して噛み合う（上下の牙が互い違いに組む）
# → 赤い閃光と衝撃 → 噛み跡と血の粒
# =====================================================================
def jaw_sd(cv: Canvas, y_base, upper, n_teeth, half_w, curve, lens, offset=0.0, ox=0.0):
    """あご 1 つ: 弓なりの歯ぐき＋内へ向いた牙。戻り値 (歯の距離, 歯ぐきの距離, 歯の横の位置 -1..1)"""
    sgn = 1 if upper else -1   # 上あごの牙は下（+y）を向く
    teeth = torch.full_like(cv.x, 9.0)
    side = torch.zeros_like(cv.x)
    for i in range(n_teeth):
        x = ox - half_w + 2 * half_w * ((i + 0.5) / n_teeth if offset == 0 else (i + 1) / (n_teeth + 1))
        xr = (x - ox) / half_w
        yb = y_base + sgn * curve * xr * xr
        L = lens[i]
        w0 = 2 * half_w / n_teeth * 0.46
        u = (cv.y - yb) * sgn                 # 牙の向きに沿った長さ
        v = cv.x - x + 0.10 * L * (u / L).clamp(0, 1) ** 2 * math.copysign(1, xr if abs(xr) > 0.05 else 1.0) * (abs(xr) > 0.05)
        k = torch.clamp(u / L, 0, 1)
        w = w0 * (1 - k) ** 0.85 + 1e-4
        d = torch.maximum(v.abs() - w, torch.maximum(-u - 0.02, u - L))
        better = d < teeth
        side = torch.where(better, torch.clamp(v / w, -1, 1), side)
        teeth = torch.minimum(teeth, d)
    # 歯ぐき（弓なりの太い帯）
    pts = []
    for j in range(17):
        xr = -1.08 + 2.16 * j / 16
        pts.append((ox + xr * half_w, y_base + sgn * curve * xr * xr - sgn * 0.035))
    from fxlib import sd_polyline
    gum = sd_polyline(cv, pts, [0.06 - 0.025 * abs(-1 + 2 * j / 16) for j in range(17)])
    return teeth, gum, side


@fx('BITE', 'bite', frames=22)
def make_bite():
    r = rng(1601)
    sparks = radial_sparks(1602, 40, speed=(2.5, 6.0), born=(3, 5), life=(6, 13), radius=(0.008, 0.016), drag=5, grav=1.5, start_r=0.08)
    nbl = 16
    ang = r.uniform(-math.pi, math.pi, nbl)
    sp = r.uniform(1.0, 3.0, nbl)
    blood = Sparks(np.stack([r.uniform(-0.35, 0.35, nbl), r.uniform(-0.06, 0.06, nbl)], 1), np.stack([np.cos(ang) * sp, np.sin(ang) * sp - 0.8], 1),
                   r.uniform(4, 7, nbl), r.uniform(9, 15, nbl), r.uniform(0.015, 0.03, nbl), drag=3.0, grav=5.0, stretch=0.4)
    up_lens = [0.13, 0.32, 0.19, 0.17, 0.19, 0.32, 0.13]
    lo_lens = [0.14, 0.26, 0.16, 0.16, 0.26, 0.14]

    def jaws(cv, gap, a, shake, squeeze, flash):
        for upper, nt, lens, off in ((True, 7, up_lens, 0.0), (False, 6, lo_lens, 0.5)):
            yb = (-0.20 - gap) if upper else (0.20 + gap)
            hw = 0.62 * (1 - 0.04 * squeeze)
            teeth, gum, side = jaw_sd(cv, yb, upper, nt, hw, 0.16, lens, offset=off if not upper else 0.0, ox=shake)
            # 暗い赤のもや（あごの影）
            cv.add('#ff1030', blur(smooth_cov(torch.minimum(teeth, gum), cv.px), 0.05, cv), 0.5 * a)
            cv.over('#3a0610', smooth_cov(gum - 0.012, cv.px), a)
            gcol = ramp(torch.clamp(0.5 - (cv.y - yb) * (3 if upper else -3), 0, 1), [(0, '#7a0c1e'), (1, '#e0465a')])
            cv.over(gcol, smooth_cov(gum, cv.px), a)
            cv.over('#2a040c', smooth_cov(teeth - 0.014, cv.px), a)
            tcol = ramp(torch.clamp(0.75 - side * 0.45, 0, 1), [(0, '#b8a8b0'), (0.5, '#efe6e0'), (1, '#fffdf8')])
            cv.over(tcol, smooth_cov(teeth, cv.px), a)
            # 牙の芯のつや
            cv.over('#ffffff', smooth_cov(teeth + 0.02, cv.px) * (side < -0.2).float(), 0.7 * a)
            if flash > 0:
                cv.over('#fff0f0', smooth_cov(torch.minimum(teeth, gum), cv.px), flash)

    def frame(cv: Canvas, f, n):
        close = ease_in(seg(f, 0, 3), 2.4)              # 加速して閉じる
        gap = lerp(0.36, -0.035, close)
        back = ease_out(seg(f, 9, 15), 2)
        gap += 0.22 * back
        shake = 0.025 * math.sin(f * 2.7) * (1 - seg(f, 3, 8)) if f >= 3 else 0.0
        squeeze = seg(f, 3, 4) * (1 - seg(f, 5, 8))
        a = 1 - ease_in(seg(f, 10, 16), 1.3)
        # 閉じる間の残像
        if 1 <= f <= 3:
            for j, ga in enumerate((0.12, 0.06)):
                jaws(cv, gap + ga, 0.18 / (j + 1), 0, 0, 0)
        # 噛んだ瞬間の赤い閃光（後ろ）
        if 3 <= f <= 10:
            k = seg(f, 3, 10)
            d = starburst(cv, 0, 0, 14, 0.18 * (1 + k), 0.85 * (1 - 0.45 * k), 1603, jitter=0.4, sharp=1.6)
            aa = 1 - ease_in(k, 1.2)
            glow_layer(cv, smooth_cov(d, cv.px), '#ff1838', 0.08, 1.1 * aa)
            cv.over('#e0102c', smooth_cov(d, cv.px), aa)
            cv.over('#ff8a9a', smooth_cov(d + 0.06, cv.px), aa)
            cv.over('#fff4f4', smooth_cov(d + 0.13, cv.px), aa)
            soft_ring(cv, 0, 0, 0.3 + 0.55 * ease_out_expo(k), 0.05 * (1 - k) + 0.006, '#ffd0d8', 0.5 * aa)
        if a > 0:
            jaws(cv, gap, a, shake, squeeze, 0.8 if f == 3 else 0.0)
        # 噛み跡（牙の当たった所に赤い傷）
        if 6 <= f:
            k = seg(f, 6, n - 1)
            aa = seg(f, 6, 8) * (1 - ease_in(k, 1.2))
            for x, y in ((-0.42, -0.04), (0.42, -0.04), (-0.36, 0.06), (0.36, 0.06), (-0.12, -0.02), (0.12, 0.03)):
                d = sd_segment(cv, x, y - 0.05, x * 0.97, y + 0.05, 0.022, 0.008)
                cv.add('#ff2040', blur(smooth_cov(d, cv.px), 0.02, cv), aa)
                cv.over('#a00820', smooth_cov(d, cv.px), aa)
        c = sparks.cov(cv, f)
        if c is not None:
            glow_layer(cv, c, '#ff3050', 0.012, 1.0)
            cv.add('#ffe0e6', c)
        c = blood.cov(cv, f, fade=1.0, shrink=0.3)
        if c is not None:
            cv.over('#c00a22', c)
            cv.add('#ff6a7a', c * 0.3)
    return frame


# =====================================================================
# 踏みつけ（STOMP）: 足の影が落ちて、地面が放射に割れ、岩の欠片が跳ね上がって落ち、土煙が低く広がって立ち上る
# =====================================================================
def rock_sd(cv: Canvas, cx, cy, size, rot, seed):
    """でこぼこの岩（凸の多角形）の距離と、明るい面（左上）の度合い"""
    r = rng(seed)
    m = r.integers(5, 8)
    u, v = cv.local(cx, cy, rot)
    d = torch.full_like(u, -9.0)
    lit = torch.zeros_like(u)
    best = torch.full_like(u, -9.0)
    for i in range(m):
        a = (i + r.uniform(-0.3, 0.3)) * 2 * math.pi / m
        h = size * r.uniform(0.75, 1.1)
        nx, ny = math.cos(a), math.sin(a)
        di = u * nx + v * ny - h
        d = torch.maximum(d, di)
        # 一番近い面の向きで明暗（左上が明るい）
        wa = a + rot
        light = clamp01(0.5 - 0.5 * (math.cos(wa) * 0.6 + math.sin(wa) * 0.8))
        lit = torch.where(di > best, torch.full_like(u, light), lit)
        best = torch.maximum(best, di)
    return d, lit


@fx('STOMP', 'stomp', frames=26)
def make_stomp():
    noise = Noise(1701)
    cy = 0.24
    cracks = crack_lines(1702, 10, 0.95, branches=2)
    cracks = [[(x, y * 0.42 + cy) for x, y in pts] for pts in cracks]
    r = rng(1703)
    nr = 22
    ang = r.uniform(-math.pi * 0.92, -math.pi * 0.08, nr)
    sp = r.uniform(1.8, 4.6, nr)
    rocks = dict(P0=np.stack([r.uniform(-0.35, 0.35, nr), np.full(nr, cy) + r.uniform(-0.04, 0.04, nr)], 1),
                 V=np.stack([np.cos(ang) * sp * 0.9, np.sin(ang) * sp], 1), size=r.uniform(0.03, 0.085, nr),
                 rot=r.uniform(0, 6, nr), spin=r.uniform(-0.6, 0.6, nr), seed=r.integers(0, 9999, nr), born=r.uniform(2, 4, nr))
    np_ = 50
    a2 = r.uniform(-math.pi * 0.95, -math.pi * 0.05, np_)
    s2 = r.uniform(1.5, 5.0, np_)
    pebbles = Sparks(np.stack([r.uniform(-0.4, 0.4, np_), np.full(np_, cy)], 1), np.stack([np.cos(a2) * s2, np.sin(a2) * s2], 1),
                     r.uniform(2, 4, np_), r.uniform(8, 16, np_), r.uniform(0.008, 0.016, np_), drag=1.5, grav=7.5, stretch=0.4)
    DUST = [(0, '#4a3628'), (0.45, '#8a6a4c'), (0.8, '#c8a880'), (1, '#f0dcb8')]

    def frame(cv: Canvas, f, n):
        t = f / 30
        gx, gy = cv.x, (cv.y - cy) / 0.42     # 地面の座標（奥行きでつぶす）
        gr = torch.sqrt(gx * gx + gy * gy + 1e-12)
        # 溜め: 足の影が落ちてきて、上から下へ速さの線
        if f <= 1:
            cv.over('#140c08', soft(gr - (0.32 + 0.12 * f), 0.12), 0.35 + 0.25 * f)
            for i in range(9):
                x = -0.4 + 0.1 * i
                d = sd_segment(cv, x, -0.85 + 0.2 * f, x, -0.2 + 0.25 * f, 0.004, 0.012)
                cv.add('#fff0d0', smooth_cov(d, cv.px), 0.35)
        # 土煙（後ろ）: 地面の輪に沿って外へ押し出され、立ち上る
        if f >= 3:
            k = seg(f, 3, n - 1)
            a_s = 0.95 * seg(f, 3, 6) * (1 - ease_in(k, 1.3))
            for i in range(9):
                aa = (i + 0.5) / 9 * 2 * math.pi
                rad = 0.35 + 0.45 * ease_out(k, 2.5)
                px, py = math.cos(aa) * rad, cy + math.sin(aa) * rad * 0.42 - 0.18 * ease_out(k) - 0.06
                smoke(cv, noise, px, py, 0.16 + 0.16 * ease_out(k), k, DUST, a_s * (0.8 if math.sin(aa) < 0 else 1.0),
                      seed_off=i * 3.7, erode=0.25 + 0.65 * k, scale=4.0, rise=0.0)
            # 真ん中に立ち上る煙の柱
            smoke(cv, noise, 0, cy - 0.15 - 0.35 * ease_out(k), 0.22 + 0.2 * k, k, DUST, a_s * 0.9, seed_off=40.0,
                  erode=0.3 + 0.6 * k, scale=3.2)
        # 当たり: 地面の閃光（つぶれたとげの星・白黄）と短い光の柱
        if 2 <= f <= 7:
            k = seg(f, 2, 7)
            cl = Canvas_like(cv, gx, gy)
            d = starburst(cl, 0, 0, 16, 0.3 * (1 + 0.5 * k), 1.0 * (1 - 0.25 * k), 1704, jitter=0.4, sharp=1.5) * 0.42
            aa = 1 - ease_in(k, 1.3)
            glow_layer(cv, smooth_cov(d, cv.px), '#ffb040', 0.06, 1.0 * aa)
            cv.over('#ffcf6a', smooth_cov(d, cv.px), aa)
            cv.over('#fffbe8', smooth_cov(d + 0.035, cv.px), aa)
            pil = sd_box(cv.x, cv.y - (cy - 0.3), 0.1 * (1 - k), 0.32)
            fadeup = smoothstep(cy - 0.62, cy - 0.05, cv.y)
            cv.add('#fff0c0', soft(pil, 0.08) * fadeup, 0.9 * (1 - ease_in(seg(f, 2, 5))))
        # 地割れ: 放射に走って、中から光がもれ、後でゆっくり消える
        if f >= 2:
            prog = ease_out_expo(seg(f, 2, 5))
            aa = 1 - ease_in(seg(f, 12, n - 1), 1.2)
            cov = draw_lines_progress(cv, cracks, prog, 0.026)
            cv.over('#1a0e06', blur(cov, 0.01, cv), 0.6 * aa)
            cv.over('#24140a', cov, aa)
            hot = 1 - seg(f, 4, 16)
            cv.add('#ff8a2a', blur(cov, 0.014, cv), aa * hot * 1.3)
            cv.add('#ffe0a0', cov * 0.6, aa * hot)
        # 衝撃の輪（つぶれた楕円・くっきり）
        if 2 <= f <= 10:
            k = ease_out_expo(seg(f, 2, 10))
            R = 0.25 + 0.75 * k
            w = 0.07 * (1 - k) + 0.008
            cov = smooth_cov((gr - R).abs() * 0.42 - w / 2, cv.px * 1.5)
            cv.over('#fff0d0', cov, 0.95 * (1 - ease_in(seg(f, 3, 10))))
        # 岩の欠片
        for i in range(nr):
            age = f - rocks['born'][i]
            if age < 0:
                continue
            tt_ = age / 30
            drag = 1.4
            e = math.exp(-drag * tt_)
            px = rocks['P0'][i, 0] + rocks['V'][i, 0] * (1 - e) / drag
            py = rocks['P0'][i, 1] + rocks['V'][i, 1] * (1 - e) / drag + 0.5 * 7.0 * tt_ * tt_
            a_r = 1 - ease_in(seg(age, 9, 18), 1.3)
            if a_r <= 0 or py > 1.0:
                continue
            s = rocks['size'][i]
            d, lit = rock_sd(cv, px, py, s, rocks['rot'][i] + rocks['spin'][i] * age, int(rocks['seed'][i]))
            cv.over('#1a100a', smooth_cov(d - 0.008, cv.px), a_r)
            col = ramp(lit, [(0, '#3e2a1c'), (0.5, '#7a5a3e'), (1, '#d2b088')])
            cv.over(col, smooth_cov(d, cv.px), a_r)
        c = pebbles.cov(cv, f, fade=1.0, shrink=0.3)
        if c is not None:
            cv.over('#5a4030', c)
            cv.add('#ffd8a0', c * 0.25)
    return frame


# =====================================================================
# 桜吹雪（SAKURA）: 花びらが風に乗って渦を巻いて集まり、桜の形の閃光で弾け、
# 大量の花びらが回りながら吹き散って、ひらひら落ちる
# =====================================================================
def petal_field(cv: Canvas, cx, cy, size, rot, squash):
    """花びら 1 枚（先に切れ込みのある楕円）。戻り値: 距離・根元→先 0..1"""
    u, v = cv.local(cx, cy, rot)
    v = v / max(squash, 0.12)
    d = torch.sqrt(((u + size * 0.15) / 1.0) ** 2 + (v / 0.6) ** 2 + 1e-12) - size
    notch = torch.sqrt((u - size * 1.0) ** 2 + v * v + 1e-12) - size * 0.3
    d = torch.maximum(d, -notch)
    k = torch.clamp((u / size + 1) * 0.5, 0, 1)
    return d, k


@fx('SAKURA', 'sakura', frames=28)
def make_sakura():
    r = rng(1801)
    N = 150
    P = dict(a0=r.uniform(0, 2 * math.pi, N), r_in=r.uniform(0.7, 1.25, N), r_out=r.uniform(0.25, 0.95, N),
             size=r.uniform(0.03, 0.068, N), rot0=r.uniform(0, 6.3, N), spin=r.uniform(-0.5, 0.5, N),
             flip=r.uniform(0.15, 0.5, N), fph=r.uniform(0, 6.3, N), swirl=r.uniform(1.6, 3.2, N), fall=r.uniform(0.15, 0.5, N),
             delay=r.uniform(0, 3, N), shade=r.uniform(0, 1, N))
    PET = [(0, '#e05a8a'), (0.5, '#ff9ec0'), (1, '#fff0f6')]
    PET_BACK = [(0, '#b84070'), (1, '#f0a0c0')]

    def petal_pos(i, f):
        # 集まる（0〜3 コマ）→ 弾けて渦を巻きながら外へ → 落ちる
        come = ease_in(seg(f, 0, 3), 1.6)
        go = ease_out(seg(f, 3 + P['delay'][i] * 0.4, 22), 2.2)
        rad = lerp(P['r_in'][i], 0.08, come) if f < 3 else lerp(0.08, P['r_out'][i], go)
        ang = P['a0'][i] + (1.6 * come if f < 3 else 1.6 + P['swirl'][i] * go)
        x = math.cos(ang) * rad
        y = math.sin(ang) * rad * 0.85 + P['fall'][i] * ease_in(seg(f, 8, 28), 1.6)
        return x, y

    def frame(cv: Canvas, f, n):
        # 風の筋（渦の弧）
        if 1 <= f <= 14:
            k = seg(f, 1, 14)
            for j in range(4):
                a0 = j * math.pi / 2 + 0.5 + k * 2.2
                R = 0.2 + 0.55 * ease_out(k, 2) + 0.05 * j
                from fxlib import arc_band
                rd, th, s = arc_band(cv, 0, 0, R, a0, a0 + 1.6, 0.022, head=1.0, tail=0.0)
                cov = blur(smooth_cov(rd.abs() - th, cv.px), 0.012, cv)   # 縁をぼかして線に見せない
                cv.add('#ffd0e4', cov, 0.55 * (1 - ease_in(k, 1.3)))
        # 当たり: 桜の形の閃光（くっきり 5 枚）→ 光が広がって消える
        if 2 <= f <= 10:
            k = seg(f, 2, 10)
            s = 0.2 + 0.42 * ease_out_expo(k)
            aa = 1 - ease_in(k, 1.3)
            fl = torch.full_like(cv.x, 9.0)
            for j in range(5):
                d, _ = petal_field(cv, math.cos(j * 2 * math.pi / 5 - math.pi / 2) * s * 0.55,
                                   math.sin(j * 2 * math.pi / 5 - math.pi / 2) * s * 0.55, s * 0.5, j * 2 * math.pi / 5 - math.pi / 2, 1.0)
                fl = torch.minimum(fl, d)
            glow_layer(cv, smooth_cov(fl, cv.px), '#ff5aa0', 0.07, 1.0 * aa)
            cv.over('#ff9ec8', smooth_cov(fl, cv.px), aa)
            cv.over('#fff4fa', smooth_cov(fl + 0.03, cv.px), aa)
            cv.add('#fff0a8', glow_of(sd_circle(cv, 0, 0, 0.04), 0.06), aa)
            soft_ring(cv, 0, 0, 0.3 + 0.55 * ease_out_expo(k), 0.04 * (1 - k) + 0.006, '#ffe0ee', 0.5 * aa)
        # 花びら（奥の小さい物から）
        a_all = 1 - ease_in(seg(f, n - 8, n - 1), 1.2)
        order = np.argsort(P['size'])
        glowc = torch.zeros_like(cv.x)
        for i in order:
            x, y = petal_pos(i, f)
            if abs(x) > 1.05 or abs(y) > 1.05:
                continue
            ap = a_all * (seg(f, 0, 1.5) if f < 3 else 1.0)
            if ap <= 0:
                continue
            sq = 0.25 + 0.75 * abs(math.cos(P['fph'][i] + f * P['flip'][i]))
            rot = P['rot0'][i] + P['spin'][i] * f
            d, k = petal_field(cv, x, y, P['size'][i], rot, sq)
            cov = smooth_cov(d, cv.px)
            back = math.cos(P['fph'][i] + f * P['flip'][i]) < 0
            col = ramp(k * 0.8 + P['shade'][i] * 0.2, PET_BACK if back else PET)
            cv.over(col, cov, ap)
            glowc = torch.maximum(glowc, cov)
        glow_layer(cv, glowc, '#ff6aa8', 0.02, 0.45 * a_all)
    return frame


# =====================================================================
# 爆発（EXPLOSION）: 白いとげの閃光（インパクトのコマ）→ 大きな火の玉 → 黒煙のきのこ雲と火の粉
# =====================================================================
EXPLO_RAMP = [(0.0, '#4a0a04'), (0.25, '#b8260a'), (0.5, '#ff6a10'), (0.75, '#ffc040'), (1.0, '#fffbe6')]


@fx('EXPLOSION', 'explosion', frames=30)
def make_explosion():
    noise = Noise(1901)
    base = fireball(1902, EXPLO_RAMP, 30, R_max=0.80, smoke_cols=[(0, '#100c0c'), (0.55, '#3a302e'), (1, '#6a5e58')],
                    rise=0.24, smoke_alpha=0.0, swirl_k=0.8, shrink=0.55, edge_base=0.30, edge_up=0.12, die_a=7, smoke_from=5,
                    lick_scale=2.2, swirl_amp=0.15, spin=0.06)  # noqa
    debris = radial_sparks(1903, 40, speed=(3.0, 7.0), born=(1, 3), life=(10, 20), radius=(0.01, 0.02), drag=3.0, grav=3.0, start_r=0.2, stretch=0.5)

    def frame(cv: Canvas, f, n):
        if 1 <= f <= 2:
            # インパクトのコマ: 白いとげの塊（反転気味の濃い縁）
            d = starburst(cv, 0, 0, 14, 0.5, 0.92, 1904, jitter=0.25, sharp=0.9) - noise(cv.x * 4, cv.y * 4) * 0.05
            cv.over('#ff5a10', smooth_cov(d, cv.px))
            cv.over('#fffbe8', smooth_cov(d + 0.05, cv.px))
            if f == 2:
                base(cv, f, n)
            return
        # 黒煙（火の後ろで大きく膨らみ、上へ立ち上る。火が縮むと煙が残る）
        if f >= 4:
            k = seg(f, 4, n - 1)
            a_s = 0.95 * ease_out(seg(f, 4, 9)) * (1 - ease_in(seg(f, 16, n - 1), 1.2))
            cols = [(0, '#241c1a'), (0.5, '#54443e'), (0.8, '#8a7266'), (1, '#c8a080')]
            for i, (ox, oy, sc) in enumerate(((0, 0, 1.0), (-0.3, 0.12, 0.7), (0.32, 0.1, 0.7), (0, -0.28, 0.8))):
                smoke(cv, noise, ox * (1 + 0.5 * k), 0.05 + oy - 0.35 * ease_out(k, 1.5), 0.62 * sc * (0.85 + 0.4 * k), k, cols, a_s,
                      seed_off=3.0 + i * 4, erode=0.2 + 0.7 * k, scale=2.6)
        base(cv, f, n)
        c = debris.cov(cv, f, shrink=0.3)
        if c is not None:
            cv.over('#2a1a10', c)
            glow_layer(cv, c, '#ff7a20', 0.012, 0.9 * (1 - seg(f, 6, 18)))
    return frame


# =====================================================================
# 爪（CLAW）: 太い 3 本の爪あとが順に裂け（ふちがぎざぎざ・中は深い赤）、裂けた所から光と火花
# =====================================================================
@fx('CLAW', 'claw', frames=20)
def make_claw():
    noise = Noise(2001)
    dx, dy = 0.85, 1.25
    L0 = math.hypot(dx, dy)
    nx, ny = -dy / L0, dx / L0
    lines = []
    for i in range(3):
        off = (i - 1) * 0.26
        sh = abs(i - 1) * 0.06
        lines.append(((-0.5 + nx * off + dx * sh, -0.72 + ny * off + dy * sh), (0.5 + nx * off - dx * sh, 0.72 + ny * off - dy * sh), i * 0.9))
    r = rng(2002)
    sparks = []
    for (a, b, t0) in lines:
        nn = 14
        s_ = r.uniform(0.1, 1.0, nn)
        P0 = np.array(a) + (np.array(b) - np.array(a)) * s_[:, None]
        dv = (np.array(b) - np.array(a)) / np.linalg.norm(np.array(b) - np.array(a))
        V = dv * r.uniform(1.5, 4.0, nn)[:, None] + np.array([-dv[1], dv[0]]) * r.uniform(-2.0, 2.0, nn)[:, None]
        sparks.append(Sparks(P0, V, t0 + s_ * 2 + 0.5, r.uniform(6, 12, nn), r.uniform(0.008, 0.016, nn), drag=5, grav=1.2))

    def frame(cv: Canvas, f, n):
        # 当たりの赤い閃光（2 本目が走った頃）
        if 2 <= f <= 8:
            k = seg(f, 2, 8)
            d = starburst(cv, 0, 0, 10, 0.12, 0.6 * (1 - 0.4 * k), 2003, jitter=0.4, sharp=1.8)
            aa = 1 - ease_in(k, 1.2)
            glow_layer(cv, smooth_cov(d, cv.px), '#ff2a10', 0.07, 0.9 * aa)
            cv.over('#ff6a3a', smooth_cov(d, cv.px), 0.8 * aa)
            cv.over('#fff0e0', smooth_cov(d + 0.05, cv.px), aa)
        for (a, b, t0), sp in zip(lines, sparks):
            head = ease_out_expo(seg(f, t0, t0 + 2.0))
            fade = 1 - ease_in(seg(f, t0 + 7, n - 2), 1.3)
            if head <= 0 or fade <= 0:
                continue
            ax, ay = a
            bx, by = a[0] + (b[0] - a[0]) * head, a[1] + (b[1] - a[1]) * head
            L = math.hypot(bx - ax, by - ay) + 1e-4
            u, v = cv.local((ax + bx) / 2, (ay + by) / 2, math.atan2(by - ay, bx - ax))
            k = torch.clamp(1 - (2 * u / L) ** 2, 0, 1)
            w = 0.085 * (1 - 0.45 * seg(f, t0 + 2, t0 + 12)) * k ** 0.6
            rag = noise.fbm(u * 18 + t0 * 5, v * 3, 2) * 0.018 * k
            d = torch.maximum(v.abs() - w - rag, u.abs() - L / 2)
            cov = smooth_cov(d, cv.px)
            # 走る瞬間の残像（爪の流れ）
            if f <= t0 + 2.5:
                cv.add('#ffb090', blur(cov, 0.03, cv), 0.6)
            glow_layer(cv, cov, '#ff3a1a', 0.06, 1.1 * fade)
            cv.over('#fff1dc', cov, fade)                                   # 光るふち
            cv.over('#ff5a2a', smooth_cov(d + w * 0.25 + 0.006, cv.px), fade)  # 裂け目
            cv.over('#7a0410', smooth_cov(d + w * 0.55 + 0.01, cv.px), fade)   # 深い所
            c = sp.cov(cv, f)
            if c is not None:
                glow_layer(cv, c, '#ff4a1a', 0.01, 1.0)
                cv.add('#ffe2c8', c)
    return frame


# =====================================================================
# 銃の連射（GUNFIRE）: 曳光弾の筋が次々に飛び込み、当たるたびに黄色い閃光・火花・弾痕、最後に硝煙
# =====================================================================
@fx('GUNFIRE', 'gunfire', frames=24)
def make_gunfire():
    noise = Noise(2101)
    r = rng(2102)
    hits = []
    for i in range(7):
        hits.append(dict(t=i * 1.6, x=r.uniform(-0.32, 0.32), y=r.uniform(-0.28, 0.28), s=r.uniform(0.75, 1.1), rot=r.uniform(0, 1),
                         sp=radial_sparks(2103 + i, 12, center=(0, 0), speed=(2.5, 6.0), born=(0, 1), life=(4, 9), radius=(0.006, 0.012),
                                          drag=6, grav=2.0, start_r=0.02)))

    def frame(cv: Canvas, f, n):
        # 硝煙（後ろ）
        if f >= 4:
            k = seg(f, 4, n - 1)
            smoke(cv, noise, 0, -0.05 - 0.2 * k, 0.3 + 0.25 * k, k, [(0, '#2a2a2e'), (0.6, '#5a5a60'), (1, '#9a9aa0')],
                  0.55 * seg(f, 4, 9) * (1 - ease_in(k, 1.3)), erode=0.3 + 0.6 * k, scale=4.0)
        for h in hits:
            age = f - h['t']
            if age < -1:
                continue
            x, y, s = h['x'], h['y'], h['s']
            # 曳光弾（当たる 1 コマ前に右から）
            if -1 <= age < 0.6:
                kk = clamp01(age + 1)
                sx, sy = x + 0.9 * (1 - kk) + 0.25, y - 0.35 * (1 - kk) - 0.1
                d = sd_segment(cv, sx, sy, x + 0.02, y - 0.01, 0.016, 0.004)
                glow_layer(cv, smooth_cov(d, cv.px), '#ff9a20', 0.025, 1.2)
                cv.add('#fff3c0', smooth_cov(d, cv.px))
            if age < 0:
                continue
            # 閃光（くっきりした 4〜6 本の光）
            if age <= 4:
                k = age / 4
                sz = 0.42 * s * (1 - ease_in(k, 1.4))
                d = starburst(cv, x, y, 6, sz * 0.25, sz, int(2110 + h['t'] * 10), rot=h['rot'], jitter=0.35, sharp=2.0)
                aa = 1 - ease_in(k, 1.2)
                glow_layer(cv, smooth_cov(d, cv.px), '#ff8a10', 0.04, 1.2 * aa)
                cv.over('#ffb020', smooth_cov(d, cv.px), aa)
                cv.over('#fffbe0', smooth_cov(d + 0.02, cv.px), aa)
            # 弾痕（黒い穴と赤く焼けたふち）
            aa = 1 - ease_in(seg(f, 14, n - 1), 1.2)
            if age >= 1 and aa > 0:
                hd = sd_circle(cv, x, y, 0.028 * s)
                hot = 1 - seg(age, 1, 10)
                cv.add('#ff6a10', glow_of(hd, 0.02), aa * hot)
                cv.over('#1a1210', smooth_cov(hd, cv.px), aa)
                cv.over('#ffb050', smooth_cov(hd.abs() - 0.005, cv.px), aa * (0.3 + 0.7 * hot))
        # 火花（(0,0) 起点で作った粒を、当たりの位置へずらして描く）
        for h in hits:
            age = f - h['t']
            if age < 0:
                continue
            alive, pos, vel, k = h['sp'].state(age)
            if not alive.any():
                continue
            idx = np.nonzero(alive)[0]
            P = pos[idx] + np.array([h['x'], h['y']])
            T = P - vel[idx] * 0.045
            d = sd_streaks(cv, tt(P), tt(T), tt(h['sp'].r[idx]), tt(h['sp'].r[idx] * 0.25))
            c = union_cov(smooth_cov(d, cv.px), tt(k[idx] ** 1.5))
            glow_layer(cv, c, '#ffa020', 0.01, 1.2)
            cv.add('#fff0c0', c)
    return frame


# =====================================================================
# 狙撃（SNIPE）: 赤い照準が絞られ（光るふち）→ 1 発: 白い閃光が貫いて画面を横切り、2 重の輪と破片が抜けていく
# =====================================================================
@fx('SNIPE', 'snipe', frames=24)
def make_snipe():
    SHOT = 4
    ANG = math.radians(-12)
    sparks = radial_sparks(2201, 36, speed=(3, 8), born=(SHOT, SHOT + 1), life=(5, 12), radius=(0.008, 0.015), drag=5, grav=1.0,
                           spread=(-0.8 + ANG, 0.8 + ANG), start_r=0.03)
    shards = radial_sparks(2202, 18, speed=(1.5, 4.0), born=(SHOT, SHOT + 2), life=(8, 15), radius=(0.014, 0.024), drag=3, grav=2.0,
                           spread=(-1.2 + ANG, 1.2 + ANG), stretch=0.3, start_r=0.05)
    back = radial_sparks(2203, 14, speed=(1.5, 3.0), born=(SHOT, SHOT + 1), life=(5, 9), radius=(0.008, 0.012), drag=5, grav=1.0,
                         spread=(math.pi - 0.6 + ANG, math.pi + 0.6 + ANG), start_r=0.03)

    def frame(cv: Canvas, f, n):
        rr, ang = cv.polar(0, 0)
        # 照準: 外から絞られる（ふちが光る赤い輪と十字）
        if f <= SHOT:
            k = ease_in(seg(f, 0, SHOT - 0.5), 1.5)
            R = lerp(0.7, 0.22, k)
            a = 1.0
            cross = torch.maximum(torch.minimum(cv.x.abs(), cv.y.abs()) - 0.008, (rr - R * 1.25).abs() - R * 0.5)
            cov = torch.maximum(smooth_cov(ring(cv, 0, 0, R, 0.02), cv.px), smooth_cov(cross, cv.px))
            ticks = smooth_cov(torch.maximum((rr - R).abs() - 0.05, (torch.remainder(ang + math.pi / 4, math.pi / 2) - math.pi / 4).abs() * rr - 0.012), cv.px)
            cov = torch.maximum(cov, ticks)
            glow_layer(cv, cov, '#ff1030', 0.02, 1.2 * a)
            cv.over('#ff3040', cov, a)
            cv.add('#ffd0d0', smooth_cov(sd_circle(cv, 0, 0, 0.016), cv.px), a)
        # 貫く光の筋（画面を横切る）
        if SHOT <= f <= SHOT + 9:
            k = seg(f, SHOT, SHOT + 9)
            w = 0.06 * (1 - ease_in(k)) + 0.004
            u, v = cv.local(0, 0, ANG)
            d = torch.maximum(v.abs() - w * torch.clamp(1 - (u / 1.2) ** 2, 0, 1), u.abs() - 1.2)
            aa = 1 - ease_in(k, 1.2)
            glow_layer(cv, smooth_cov(d, cv.px), '#40b8ff', 0.06, 1.5 * aa)
            cv.over('#bfe8ff', smooth_cov(d, cv.px), aa)
            cv.over('#ffffff', smooth_cov(d + w * 0.5, cv.px), aa)
        if SHOT <= f <= SHOT + 12:
            k = seg(f, SHOT, SHOT + 12)
            if f <= SHOT + 2:
                d = starburst(cv, 0, 0, 8, 0.1, 0.75 * (1 - 0.3 * (f - SHOT)), 2204, rot=ANG, jitter=0.25, sharp=2.5)
                glow_layer(cv, smooth_cov(d, cv.px), '#40b8ff', 0.05, 1.2)
                cv.over('#9fdcff', smooth_cov(d, cv.px))
                cv.over('#ffffff', smooth_cov(d + 0.03, cv.px))
            for j, dl in enumerate((0, 2)):
                kk = ease_out(seg(f, SHOT + dl, SHOT + 10 + dl), 2.5)
                soft_ring(cv, 0, 0, 0.1 + 0.75 * kk, 0.05 * (1 - kk) + 0.005, '#cfeeff', 0.55 * (1 - kk) * (1 - 0.35 * j))
            # 当たった穴の焼け
            hd = sd_circle(cv, 0, 0, 0.04)
            cv.add('#4ab8ff', glow_of(hd, 0.05), 1 - ease_in(k))
            cv.over('#0c1a28', smooth_cov(hd, cv.px), 1 - ease_in(k, 1.5))
        for spk, col in ((sparks, '#fff4d0'), (shards, '#cfefff'), (back, '#ffe0b0')):
            c = spk.cov(cv, f)
            if c is not None:
                glow_layer(cv, c, '#4aa8ff', 0.012, 1.0)
                cv.add(col, c)
    return frame


# =====================================================================
# 手裏剣（SHURIKEN）: 3 枚の大きな手裏剣が回りながら 3 方から飛び込み、次々に刺さって火花、最後に煙玉
# =====================================================================
def shuriken_sd(cv: Canvas, cx, cy, R, rot):
    u, v = cv.local(cx, cy, rot)
    d = sd_ngon_star(u, v, 4, R, R * 0.3)
    d = torch.maximum(d, -(torch.sqrt(u * u + v * v + 1e-12) - R * 0.12))
    a = torch.atan2(v, u)
    facet = (torch.sin(2 * a) > 0).float()   # 面の明暗（金属の刃）
    return d, facet


@fx('SHURIKEN', 'shuriken', frames=24)
def make_shuriken():
    noise = Noise(2301)
    stars = []
    for i, (a0, tx, ty) in enumerate(((math.radians(200), -0.22, -0.08), (math.radians(-30), 0.24, -0.14), (math.radians(80), 0.03, 0.24))):
        stars.append(dict(a0=a0, tx=tx, ty=ty, t=1.0 + i * 1.3, rot=i * 0.7,
                          sp=radial_sparks(2302 + i, 16, center=(tx, ty), speed=(2.5, 6), born=(0, 1), life=(4, 9),
                                           radius=(0.007, 0.012), drag=6, grav=1.5, start_r=0.03)))

    def frame(cv: Canvas, f, n):
        boom = seg(f, 9, 12)
        k_s = seg(f, 9, n - 1)
        for st in stars:
            age = f - st['t']
            if age < -2.5:
                continue
            R = 0.25
            if age < 0:
                kk = 1 - (-age / 2.5)
                dist = 1.0 * (1 - ease_in(kk, 1.3))
                cx, cy = st['tx'] + math.cos(st['a0']) * dist, st['ty'] + math.sin(st['a0']) * dist
                rot = st['rot'] + age * 2.2
                # 回転のぶれ（残像）
                for j in range(3):
                    dg, _ = shuriken_sd(cv, cx + math.cos(st['a0']) * 0.06 * (j + 1), cy + math.sin(st['a0']) * 0.06 * (j + 1), R, rot - 0.35 * (j + 1))
                    cv.add('#a8c0e0', smooth_cov(dg, cv.px), 0.18 / (j + 1))
            else:
                cx, cy = st['tx'], st['ty']
                rot = st['rot'] + 0.15 * (1 - math.exp(-age))
            a_st = 1 - ease_in(seg(f, 10, 14), 1.2)
            if a_st <= 0:
                continue
            d, facet = shuriken_sd(cv, cx, cy, R, rot)
            cv.over('#10141c', smooth_cov(d - 0.01, cv.px), a_st)
            col = facet * _col3('#e8f0ff') + (1 - facet) * _col3('#6a7890')
            cv.over(col, smooth_cov(d, cv.px), a_st)
            cv.add('#ffffff', smooth_cov(d.abs() - 0.003, cv.px) * facet, 0.6 * a_st)
            # 刺さった瞬間の閃光
            if 0 <= age <= 4:
                k = age / 4
                dd = starburst(cv, cx, cy, 8, 0.05, 0.38 * (1 - ease_in(k)), int(2310 + st['t'] * 10), jitter=0.3, sharp=2.0)
                cv.over('#fff4d0', smooth_cov(dd, cv.px), 1 - ease_in(k, 1.2))
                glow_layer(cv, smooth_cov(dd, cv.px), '#ffb040', 0.04, 1.0 * (1 - k))
        for st in stars:
            c = st['sp'].cov(cv, f - st['t'])
            if c is not None:
                glow_layer(cv, c, '#ffa030', 0.01, 1.0)
                cv.add('#fff0c8', c)
        # 煙玉（ぼふん）
        if f >= 9:
            a_s = ease_out(boom) * (1 - ease_in(k_s, 1.4))
            for i, (ox, oy, sc) in enumerate(((0, 0, 1.0), (-0.25, 0.1, 0.65), (0.27, 0.08, 0.65), (0.02, -0.25, 0.7))):
                smoke(cv, noise, ox * (1 + 0.5 * k_s), oy - 0.12 * k_s, (0.22 + 0.3 * ease_out(k_s)) * sc, k_s,
                      [(0, '#6a6a78'), (0.6, '#b8b8c8'), (1, '#f4f4fa')], a_s, seed_off=i * 4.0, erode=0.25 + 0.65 * k_s, scale=3.5)
            if f <= 11:
                cv.add('#ffffff', glow_of(sd_circle(cv, 0, 0, 0.1), 0.12), 1 - boom)
    return frame


def _col3(h):
    from fxlib import _col
    return _col(h)


# =====================================================================
# 影縫い（KAGENUI）: 足もとに影のたまりが広がり、影の太い針が四方から突き刺さって、紫の糸が縫い留める
# =====================================================================
@fx('KAGENUI', 'kagenui', frames=24)
def make_kagenui():
    noise = Noise(2401)
    r = rng(2402)
    nn = 7
    ang = (np.arange(nn) + r.uniform(-0.25, 0.25, nn)) * 2 * math.pi / nn
    tips = [(math.cos(a) * r.uniform(0.12, 0.22), math.sin(a) * r.uniform(0.12, 0.22) * 0.6 + 0.08) for a in ang]
    t_in = r.uniform(1, 4, nn)
    motes = radial_sparks(2403, 30, center=(0, 0.1), speed=(0.5, 1.8), born=(5, 12), life=(8, 14), radius=(0.008, 0.014),
                          drag=2, grav=-1.2, start_r=0.25)

    def frame(cv: Canvas, f, n):
        t = f / 30
        a_all = 1 - ease_in(seg(f, n - 8, n - 1), 1.2)
        # 影のたまり（つぶれた楕円。ふちが揺らぐ・紫のふち光）
        g = ease_out_expo(seg(f, 0, 5))
        gx, gy = cv.x, (cv.y - 0.1) / 0.5
        gr = torch.sqrt(gx * gx + gy * gy + 1e-12)
        wob = noise.fbm(torch.atan2(gy, gx) * 1.5 + t, gr * 3 - t * 2, 3)
        dpool = (gr - (0.75 * g) * (1 + 0.18 * wob)) * 0.5
        pc = smooth_cov(dpool, cv.px * 3)
        cv.add('#7a2fff', blur(pc, 0.05, cv), 0.6 * a_all)
        cv.over(ramp(torch.clamp(gr / 0.75, 0, 1), [(0, '#05020a'), (0.7, '#1a0a30'), (1, '#4a1e8a')]), pc, 0.92 * a_all)
        cv.add('#c090ff', smooth_cov(dpool.abs() - 0.004, cv.px) , 0.7 * a_all)
        # 影の針（外から突き刺さる。太い刃・光るふち）
        for i in range(nn):
            k = ease_in(seg(f, t_in[i] - 1.5, t_in[i]), 1.6)
            if k <= 0:
                continue
            a = ang[i]
            tx, ty = tips[i]
            L = 0.62
            ex, ey = tx + math.cos(a) * L, ty + math.sin(a) * L * 0.8 - 0.25
            sx, sy = ex + (tx - ex) * k, ey + (ty - ey) * k
            d = sd_segment(cv, ex + (sx - ex) * 0.0, ey, sx, sy, 0.032, 0.004)
            cv.add('#9a50ff', blur(smooth_cov(d, cv.px), 0.03, cv), 0.8 * a_all)
            cv.over('#120820', smooth_cov(d, cv.px), a_all)
            cv.over('#e0c8ff', smooth_cov(d.abs() - 0.003, cv.px), 0.8 * a_all)
            if 0 <= f - t_in[i] <= 3:
                kk = (f - t_in[i]) / 3
                dd = starburst(cv, sx, sy, 6, 0.02, 0.16 * (1 - kk), 2410 + i, jitter=0.3, sharp=2)
                cv.over('#f0e0ff', smooth_cov(dd, cv.px), 1 - kk)
        # 縫い留める紫の糸（針の先を結ぶ星形）
        if f >= 5:
            k = ease_out_expo(seg(f, 5, 9))
            cov = torch.zeros_like(cv.x)
            for i in range(nn):
                j = (i + 3) % nn
                ax, ay = tips[i]
                bx, by = tips[j]
                bx, by = ax + (bx - ax) * k, ay + (by - ay) * k
                cov = torch.maximum(cov, smooth_cov(sd_segment(cv, ax, ay, bx, by, 0.006), cv.px))
            glow_layer(cv, cov, '#a060ff', 0.03, 1.3 * a_all)
            cv.over('#f4ecff', cov, a_all)
        # 縫った瞬間の閃光
        if 8 <= f <= 14:
            k = seg(f, 8, 14)
            dd = starburst(cv, 0, 0.08, 10, 0.08, 0.6 * (1 - 0.4 * k), 2420, jitter=0.35, sharp=1.8)
            glow_layer(cv, smooth_cov(dd, cv.px), '#8a40ff', 0.06, 1.0 * (1 - k))
            cv.over('#d8b8ff', smooth_cov(dd, cv.px), 1 - ease_in(k, 1.2))
            cv.over('#ffffff', smooth_cov(dd + 0.04, cv.px), 1 - ease_in(k, 1.2))
        c = motes.cov(cv, f, shrink=0.3)
        if c is not None:
            glow_layer(cv, c, '#8a40ff', 0.012, 1.0)
            cv.add('#e0ccff', c)
    return frame


# =====================================================================
# 光の柱（HOLY_PILLAR）: 天から太い光の柱が叩きつけられ（くっきりした白）、足もとに光の魔法陣と衝撃の輪、
# 柱の中を光の筋が昇り、細って消える
# =====================================================================
@fx('HOLY_PILLAR', 'holy_pillar', frames=24)
def make_holy_pillar():
    noise = Noise(2501)
    r = rng(2502)
    nm = 40
    motes = Sparks(np.stack([r.uniform(-0.28, 0.28, nm), r.uniform(0.0, 0.45, nm)], 1), np.stack([r.uniform(-0.1, 0.1, nm), -r.uniform(1.0, 2.6, nm)], 1),
                   r.uniform(3, 14, nm), r.uniform(8, 14, nm), r.uniform(0.008, 0.016, nm), drag=0.5, grav=0, stretch=1.0)
    GY = 0.42

    def frame(cv: Canvas, f, n):
        t = f / 30
        a_all = 1 - ease_in(seg(f, n - 7, n - 1), 1.2)
        if f == 0:
            d = sd_segment(cv, 0, -1.0, 0, GY, 0.004, 0.004)
            cv.add('#fff0b0', smooth_cov(d, cv.px), 0.9)
            cv.add('#ffd860', glow_of(sd_circle(cv, 0, GY, 0.04), 0.06))
            return
        # 足もとの魔法陣（つぶれた円・2 重の輪と目盛り）
        k0 = ease_out_expo(seg(f, 1, 5))
        gx, gy = cv.x, (cv.y - GY) / 0.32
        gr = torch.sqrt(gx * gx + gy * gy + 1e-12)
        ga = torch.atan2(gy, gx) + t * 1.5
        R1 = 0.62 * k0
        circ = torch.maximum(smooth_cov(((gr - R1).abs() - 0.012) * 0.32, cv.px), smooth_cov(((gr - R1 * 0.78).abs() - 0.008) * 0.32, cv.px))
        tick = smooth_cov(torch.maximum(((gr - R1 * 0.89).abs() - 0.04) * 0.32, (torch.remainder(ga, math.pi / 8) - math.pi / 16).abs() * gr * 0.32 - 0.004), cv.px)
        mc = torch.maximum(circ, tick)
        glow_layer(cv, mc, '#ffb020', 0.03, 1.2 * a_all)
        cv.over('#fff0b8', mc, a_all)
        # 衝撃の輪（地面）
        if 1 <= f <= 10:
            k = ease_out_expo(seg(f, 1, 10))
            rc = smooth_cov(((gr - (0.3 + 0.75 * k)).abs() - 0.04 * (1 - k) - 0.004) * 0.32, cv.px)
            cv.over('#fff8e0', rc, 1 - ease_in(seg(f, 1, 10)))
        # 柱: 当たりの 2 コマは太くくっきり、あとは細りながら光の筋が昇る
        w = 0.30 * ease_out_expo(seg(f, 0.5, 2)) * (1 - 0.55 * ease_in(seg(f, 3, n - 2), 1.2))
        if w > 0.005:
            u = cv.x
            body = smooth_cov((u.abs() - w) , cv.px * 2) * smoothstep(GY + 0.05, GY - 0.02, cv.y)
            streak = noise.fbm(u / max(w, 1e-3) * 2.5, cv.y * 1.2 + t * 9, 3) * 0.5 + 0.5
            prof = torch.clamp(1 - (u / max(w, 1e-3)) ** 2, 0, 1)
            inten = prof ** 0.6 * (0.55 + 0.6 * streak)
            crisp = 1 - seg(f, 2, 8)
            inten = bands(torch.clamp(inten, 0, 1), 3, 0.02) * crisp + inten * (1 - crisp)
            cv.add('#ffc840', blur(body, 0.08, cv), 0.6 * a_all)
            cv.over(ramp(inten, [(0, '#ffb020'), (0.5, '#ffe080'), (1, '#ffffff')]), body * torch.clamp(0.35 + inten, 0, 1), a_all)
            cv.add('#ffffff', body * prof ** 3, 0.45 * a_all)
        # 当たりの横に走る光（地面に沿った閃き）
        if 1 <= f <= 6:
            k = seg(f, 1, 6)
            fl = sd_box(cv.x, (cv.y - GY) * 6, 0.9 * (1 - 0.5 * k), 0.12 * (1 - k) + 0.01, 0.1)
            cv.add('#fff4c0', soft(fl, 0.1), 1.2 * (1 - ease_in(k)))
        c = motes.cov(cv, f, shrink=0.3)
        if c is not None:
            glow_layer(cv, c, '#ffb020', 0.012, 1.1)
            cv.add('#fff8d8', c)
    return frame


# =====================================================================
# 月光（MOONLIGHT）: 夜の青いもやに大きな満月が昇り、三日月の刃が大きく斬り抜け、星がまたたいて光の羽が舞う
# =====================================================================
@fx('MOONLIGHT', 'moonlight', frames=24)
def make_moonlight():
    from effects import four_star
    from fxlib import arc_band
    r = rng(2601)
    ns = 14
    stars = [(r.uniform(-0.75, 0.75), r.uniform(-0.75, 0.6), r.uniform(0.04, 0.09), r.uniform(0, 6), r.uniform(2, 10)) for _ in range(ns)]
    dust = radial_sparks(2602, 36, speed=(0.8, 2.6), born=(3, 7), life=(10, 16), radius=(0.008, 0.014), drag=2.5, grav=-0.3, start_r=0.3)

    def frame(cv: Canvas, f, n):
        a_all = 1 - ease_in(seg(f, n - 7, n - 1), 1.2)
        # 夜のもや
        g = ease_out(seg(f, 0, 6))
        cv.add('#2a3a9a', glow_of(sd_circle(cv, 0, -0.05, 0.3), 0.3), 0.5 * g * a_all)
        # 満月（後ろ）
        mR = 0.36 * ease_out_expo(seg(f, 0, 5))
        if mR > 0.01:
            md = sd_circle(cv, 0.0, -0.12, mR)
            cv.add('#ffe8a0', glow_of(md, 0.12), 0.7 * a_all * (1 - ease_in(seg(f, 7, n - 3), 0.8)))
            shade = torch.clamp(0.6 - (cv.x + cv.y + 0.12) * 0.6, 0, 1)
            crater = Noise(2603).fbm(cv.x * 6, cv.y * 6, 3)
            cv.over(ramp(torch.clamp(shade + crater * 0.25, 0, 1), [(0, '#e8d090'), (0.6, '#fff4c8'), (1, '#fffdf0')]),
                    smooth_cov(md, cv.px), 0.85 * a_all * (1 - ease_in(seg(f, 7, n - 3), 0.8)))
        # 三日月の刃（2 コマで大きく斬り抜ける）
        for j, (cx, cy, R, a0, a1, t0) in enumerate(((0.35, 0.25, 0.85, math.radians(150), math.radians(300), 1.0),
                                                     (-0.3, 0.2, 0.7, math.radians(-20), math.radians(-160), 3.0))):
            head = ease_out_expo(seg(f, t0, t0 + 2))
            tail = ease_in(seg(f, t0 + 1, t0 + 8), 1.5)
            if head <= tail:
                continue
            rd, th, s = arc_band(cv, cx, cy, R, a0, a1, 0.13 * (1 - 0.3 * j), head=head, tail=tail, cw=True)
            d = rd.abs() - th
            cov = smooth_cov(d, cv.px)
            glow_layer(cv, cov, '#6aa8ff', 0.06, 1.3 * a_all)
            cv.over('#bcd8ff', cov, a_all)
            cv.over('#ffffff', smooth_cov(d + th * 0.45, cv.px), a_all)
        # 星のまたたき
        for (x, y, s, ph, t0) in stars:
            k = seg(f, t0, t0 + 6)
            if 0 < k < 1:
                tw = math.sin(k * math.pi)
                d = four_star(cv, x, y, s * tw, rot=ph * 0.1)
                cv.add('#e8f0ff', smooth_cov(d, cv.px), a_all)
                cv.add('#8ab0ff', glow_of(sd_circle(cv, x, y, 0.005), 0.03), tw * a_all)
        c = dust.cov(cv, f, shrink=0.3)
        if c is not None:
            glow_layer(cv, c, '#6a9aff', 0.012, 1.0)
            cv.add('#eef4ff', c)
    return frame


# =====================================================================
# 雷（THUNDER）: 1 回目の絵に、当たった所のはぜる電気の玉（ぎざぎざのふち）と、落雷の光の柱を足して重くする
# =====================================================================
@fx('THUNDER', 'thunder', frames=22)
def make_thunder():
    import effects
    base = effects.make_thunder()   # 1 回目の絵（effects.py）を土台にする
    noise = Noise(2701)

    def frame(cv: Canvas, f, n):
        # 落雷の光の柱（明滅に合わせて）
        lit = {1: 0.5, 2: 1.0, 3: 0.9, 5: 0.8, 6: 0.5, 7: 0.6, 8: 0.3}.get(f, 0)
        if lit > 0:
            col = sd_box(cv.x, cv.y + 0.5, 0.06, 0.55)
            cv.add('#4a90ff', soft(col, 0.18), 0.55 * lit)
        # はぜる電気の玉
        if 2 <= f <= n - 3:
            k = seg(f, 2, n - 3)
            R = 0.48 * ease_out_expo(seg(f, 1.5, 4)) * (1 - 0.35 * ease_in(k))
            rr, a = cv.polar(0, 0.02)
            jag = noise.fbm(torch.cos(a) * 3 + f * 1.7, torch.sin(a) * 3 - f * 1.3, 3)
            d = rr - R * (1 + 0.22 * jag)
            pl = noise.fbm(cv.x * 6 + f * 0.9, cv.y * 6 - f * 0.7, 3)
            veins = smoothstep(0.08, 0.0, pl.abs())          # 電気の筋（ノイズの 0 の線）
            body = smooth_cov(d, cv.px * 2)
            aa = (1 - ease_in(k, 1.1)) * (0.7 + 0.3 * math.sin(f * 2.3) ** 2)
            cv.add('#2a6aff', blur(body, 0.08, cv), 0.7 * aa)
            cv.add('#5ab0ff', body * (1 - rr / max(R, 1e-3)).clamp(0, 1), 0.6 * aa)
            cv.add('#e8fbff', veins * body, 0.9 * aa)
            cv.add('#bff2ff', smooth_cov((rr - R * (1 + 0.22 * jag)).abs() - 0.006, cv.px), 0.8 * aa)
        base(cv, f, n)
    return frame


# =====================================================================
# 斬撃（SLASH）: 1 回目の三日月に、当たりの十字のきらめきと、斬った線に沿って走る光の裂け目を足して重くする
# =====================================================================
@fx('SLASH', 'slash', frames=18)
def make_slash():
    import effects
    base = effects.make_slash()     # 1 回目の絵（effects.py）を土台にする

    def frame(cv: Canvas, f, n):
        base(cv, f, n)
        if 2 <= f <= 8:
            k = seg(f, 2, 8)
            d = starburst(cv, -0.02, 0.02, 4, 0.015, 0.36 * (1 - ease_in(k)), 2801, rot=math.radians(10), jitter=0.0, sharp=4.0)
            cv.add('#7ac8ff', blur(smooth_cov(d, cv.px), 0.03, cv), 1.0 * (1 - k))
            cv.over('#ffffff', smooth_cov(d, cv.px), 1 - ease_in(k, 1.3))
            soft_ring(cv, -0.02, 0.02, 0.15 + 0.5 * ease_out_expo(k), 0.035 * (1 - k) + 0.004, '#cfeeff', 0.55 * (1 - ease_in(k, 1.2)))
    return frame


# =====================================================================
# メテオフィスト（METEOR_FIST）: 天から燃え上がる橙の拳が落下して叩きつけられ、炎の衝撃波と地割れが走る
# =====================================================================
METEOR_RAMP = [(0.0, '#4a0c02'), (0.22, '#c82800'), (0.50, '#ff6808'), (0.78, '#ffba28'), (1.0, '#fff8dc')]


def _smin(a, b, k=0.05):
    h = torch.clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0)
    return b * (1.0 - h) + a * h - k * h * (1.0 - h)


def fist_sd(cv: Canvas, cx, cy, sx, sy):
    """下向きに振り下ろされる握り拳の符号付き距離（-y が上/手首、+y が下/ナックル）。
    戻り値: (全体距離 d, 指の溝・親指の輪郭強度 crease, 立体的な明暗 shade, 親指の距離 thumb_d, ローカルv)"""
    u = (cv.x - cx) / max(sx, 1e-3)
    v = (cv.y - cy) / max(sy, 1e-3)
    # 1) 短い手首（上に向かって細くなる＋炎に溶けるため長く伸ばさない）
    arm_hw = 0.255 - 0.045 * torch.clamp((-v - 0.18) / 0.45, 0.0, 1.0)
    arm = sd_box(u, v + 0.38, arm_hw, 0.22, 0.10)
    # 2) 手のひら・甲の本体（丸みのある塊）
    palm = sd_box(u, v + 0.06, 0.345, 0.20, 0.12)
    # 3) 握った 4 本の指（下の打撃面に向かってアーチ状に並ぶ）
    f_specs = [
        (-0.245, 0.24, 0.083),  # 人差し指
        (-0.082, 0.30, 0.086),  # 中指（一番下まで出る）
        (0.082, 0.28, 0.085),   # 薬指
        (0.242, 0.20, 0.080),   # 小指
    ]
    fingers = None
    creases = torch.zeros_like(u)
    knuckle_lit = torch.zeros_like(u)
    for idx, (fx_, fbot, fw) in enumerate(f_specs):
        ftop = -0.05
        fcy = (ftop + fbot) * 0.5
        fhh = (fbot - ftop) * 0.5
        fd = sd_box(u - fx_, v - fcy, fw, fhh, fw * 0.88)
        fingers = fd if fingers is None else _smin(fingers, fd, 0.018)
        kn = torch.exp(-((u - (fx_ - 0.015)) / (fw * 0.65)) ** 2 - ((v - (fbot - 0.10)) / 0.09) ** 2)
        knuckle_lit = torch.maximum(knuckle_lit, kn)
        if idx < 3:
            nx_ = (fx_ + f_specs[idx + 1][0]) * 0.5
            nbot = min(fbot, f_specs[idx + 1][1]) + 0.01
            gd = sd_box(u - nx_, v - (nbot * 0.5 + 0.01), 0.014, nbot * 0.5 + 0.03, 0.01)
            creases = torch.maximum(creases, smooth_cov(gd, cv.px / max(sx, 0.2) * 1.4))
    # 4) 正面左から斜めに巻き込む親指
    th_ax, th_ay = -0.34, 0.01
    th_bx, th_by = -0.04, 0.10
    th_px, th_py = u - th_ax, v - th_ay
    th_dx, th_dy = th_bx - th_ax, th_by - th_ay
    th_h = torch.clamp((th_px * th_dx + th_py * th_dy) / (th_dx * th_dx + th_dy * th_dy), 0.0, 1.0)
    thumb = torch.sqrt((th_px - th_dx * th_h) ** 2 + (th_py - th_dy * th_h) ** 2 + 1e-12) - 0.088
    thumb_outline = smooth_cov(thumb.abs() - 0.016, cv.px / max(sx, 0.2) * 1.3) * smoothstep(-0.28, -0.10, u)
    thumb_lit = torch.exp(-((u + 0.18) / 0.14) ** 2 - ((v - 0.03) / 0.06) ** 2)
    hand = _smin(palm, fingers, 0.035)
    body = _smin(arm, hand, 0.055)
    d_total = torch.minimum(body, thumb)
    # 関節の折れ線（指の第2関節あたり）と手首の薄い陰影
    joint_line = sd_box(u, v - 0.09, 0.28, 0.013, 0.01)
    joint_groove = smooth_cov(joint_line, cv.px / max(sx, 0.2) * 1.4) * (thumb > 0.025).float()
    wrist_line = sd_box(u, v + 0.22, 0.24, 0.014, 0.01)
    wrist_groove = smooth_cov(wrist_line, cv.px / max(sx, 0.2) * 1.5)
    crease = torch.clamp(torch.maximum(torch.maximum(creases, thumb_outline * 0.95), torch.maximum(wrist_groove * 0.35, joint_groove * 0.45)), 0.0, 1.0)
    # 立体シェーディング（ナックル側が熱い橙黄〜白、手首側は燃える赤橙）
    base_shade = 0.58 - 0.24 * u + 0.24 * torch.clamp(v + 0.15, -0.45, 0.5)
    base_shade = base_shade + 0.36 * knuckle_lit + 0.28 * thumb_lit - 0.14 * torch.clamp(-v - 0.18, 0.0, 0.5)
    base_shade = torch.clamp(base_shade, 0.12, 1.0)
    s_avg = (sx + sy) * 0.5
    return d_total * s_avg, crease, base_shade, thumb * s_avg, v


@fx('METEOR_FIST', 'meteor_fist', frames=26, cols=7)
def make_meteor_fist():
    noise = Noise(2901)
    noise2 = Noise(2902)
    GY = 0.26
    cracks = crack_lines(2903, 10, 0.94, branches=2)
    cracks = [[(x, y * 0.40 + GY) for x, y in pts] for pts in cracks]
    r = rng(2904)
    ns = 60
    ang = r.uniform(-math.pi * 0.96, -math.pi * 0.04, ns)
    sp = r.uniform(1.8, 5.4, ns)
    sparks = Sparks(
        np.stack([r.uniform(-0.28, 0.28, ns), np.full(ns, GY) + r.uniform(-0.05, 0.05, ns)], 1),
        np.stack([np.cos(ang) * sp, np.sin(ang) * sp - 0.6], 1),
        r.uniform(4, 9, ns), r.uniform(8, 16, ns), r.uniform(0.009, 0.020, ns),
        drag=2.5, grav=3.2, stretch=0.9,
    )
    nr = 14
    ra = r.uniform(-math.pi * 0.90, -math.pi * 0.10, nr)
    rsp = r.uniform(1.8, 4.2, nr)
    rocks = dict(
        P0=np.stack([r.uniform(-0.25, 0.25, nr), np.full(nr, GY) + r.uniform(-0.03, 0.03, nr)], 1),
        V=np.stack([np.cos(ra) * rsp * 0.95, np.sin(ra) * rsp], 1),
        size=r.uniform(0.026, 0.056, nr), rot=r.uniform(0, 6, nr),
        spin=r.uniform(-0.55, 0.55, nr), seed=r.integers(0, 9999, nr), born=r.uniform(4, 6, nr),
    )
    SMOKE_WARM = [(0.0, '#2a1206'), (0.45, '#6e2e0c'), (0.8, '#c86c28'), (1.0, '#ffd48a')]

    def frame(cv: Canvas, f, n):
        t = f / 30.0
        gx, gy = cv.x, (cv.y - GY) / 0.40
        gr = torch.sqrt(gx * gx + gy * gy + 1e-12)
        a_all = 1.0 - ease_in(seg(f, n - 6, n - 1), 1.2)

        # ---- 地面の標的グロー ----
        if f <= 6:
            gk = seg(f, 0, 4) if f <= 4 else 1.0 - seg(f, 4, 6)
            cv.add('#ff6808', soft(gr - (0.30 + 0.18 * gk), 0.25), 0.58 * (0.35 + 0.65 * gk))
            cv.over('#2b0800', soft(gr - (0.25 + 0.10 * gk), 0.14), 0.28 * gk)

        # ---- 落下〜着弾の豪快な彗星炎（拳を包み込んで上へ吹き抜ける） ----
        if f <= 10:
            pk = ease_in(seg(f, 0, 4), 1.7) if f <= 4 else 1.0
            fcy_t = -0.78 + (0.10 - (-0.78)) * pk if f <= 4 else 0.10 - 0.04 * seg(f, 4, 10)
            fade_tail = 1.0 if f <= 4 else max(0.0, 1.0 - ease_in(seg(f, 4, 10), 1.2))
            if fade_tail > 0.01:
                cone_h = max(0.18, fcy_t - (-1.05))
                up_d = torch.clamp((fcy_t + 0.18 - cv.y) / (cone_h + 0.18), 0.0, 1.3)
                # 下（拳の周囲）が太く、上に向かって炎が細りながら裂ける
                cone_hw = 0.40 * (1.0 - 0.60 * torch.clamp(up_d, 0.0, 1.0)) + 0.08
                streak_n = noise.fbm(cv.x * 6.5, cv.y * 2.6 + t * 24.0, 4)
                lick_n = noise2.fbm(cv.x * 9.0 + 3.0, cv.y * 3.8 + t * 30.0, 3)
                edge_d = cv.x.abs() - (cone_hw + 0.15 * streak_n + 0.06 * lick_n)
                cone_mask = smooth_cov(edge_d, cv.px * 3.5)
                cone_mask = cone_mask * smoothstep(-1.02, -0.72, cv.y) * smoothstep(fcy_t + 0.22, fcy_t - 0.04, cv.y)
                cone_heat = torch.clamp(1.0 - (cv.x.abs() / (cone_hw + 0.06)) ** 1.4 + streak_n * 0.30 - 0.28 * up_d, 0.0, 1.0)
                cv.add('#ff5000', blur(cone_mask, 0.09, cv), 1.05 * fade_tail)
                cv.over(ramp(cone_heat, METEOR_RAMP), cone_mask * torch.clamp(0.45 + 0.55 * cone_heat, 0.0, 1.0), 0.90 * fade_tail)
                # 縦の速さの線
                if f <= 6:
                    lf_ = 1.0 if f <= 4 else 0.5
                    for i in range(13):
                        lx = -0.58 + i * 0.096 + 0.02 * math.sin(i * 4.1 + f)
                        ly0 = max(-1.0, fcy_t - 0.95 - (i % 3) * 0.12)
                        ly1 = min(GY + 0.16, fcy_t + 0.18 + (i % 2) * 0.08)
                        d_ln = sd_segment(cv, lx, ly0, lx, ly1, 0.004, 0.012)
                        cv.add('#ffd680', smooth_cov(d_ln, cv.px), 0.60 * fade_tail * lf_)

        # ---- 炎の煙と噴き上がる火柱（後ろ側、f >= 5） ----
        if f >= 5:
            sk = seg(f, 5, n - 1)
            sa = 0.92 * seg(f, 5, 8) * (1.0 - ease_in(sk, 1.25))
            for i in range(9):
                aa = (i + 0.5) / 9.0 * 2.0 * math.pi
                rad = 0.28 + 0.50 * ease_out(sk, 2.2)
                px = math.cos(aa) * rad
                py = GY + math.sin(aa) * rad * 0.36 - 0.20 * ease_out(sk) - 0.04
                smoke(cv, noise2, px, py, 0.15 + 0.17 * ease_out(sk), sk, SMOKE_WARM, sa * 0.85,
                      seed_off=i * 3.1, erode=0.22 + 0.68 * sk, scale=3.8)
            if f <= 20:
                pk2 = seg(f, 5, 20)
                pl_hw = (0.36 - 0.14 * pk2) * (1.0 + 0.22 * math.sin(pk2 * math.pi))
                pn = noise.fbm(cv.x * 4.5, cv.y * 3.0 + t * 15.0, 4)
                py_top = GY - 0.92 * ease_out_expo(seg(f, 4.5, 9))
                pm = smooth_cov(cv.x.abs() - (pl_hw + 0.17 * pn), cv.px * 3.0)
                pm = pm * smoothstep(py_top - 0.18, py_top + 0.20, cv.y) * smoothstep(GY + 0.18, GY - 0.02, cv.y)
                die_p = ease_in(seg(f, 10, 20), 1.3)
                holes_p = smoothstep(die_p * 1.1 - 0.1, die_p * 1.1 + 0.1, noise2.fbm(cv.x * 3.6, cv.y * 3.2 + t * 6, 3) * 0.5 + 0.5) if die_p > 0 else 1.0
                ph = torch.clamp(0.76 - (cv.x.abs() / max(pl_hw, 0.05)) * 0.62 + pn * 0.35 - die_p * 0.35, 0.0, 1.0)
                glow_layer(cv, pm * holes_p, '#ff4800', 0.08, 0.72 * (1.0 - die_p))
                cv.over(ramp(ph, METEOR_RAMP), pm * holes_p, 0.74 * (1.0 - die_p) * a_all)

        # ---- 地割れ（マグマ色に光る亀裂、f >= 4） ----
        if f >= 4:
            prog = ease_out_expo(seg(f, 4, 7))
            ca = 1.0 - ease_in(seg(f, 13, n - 1), 1.2)
            cov_c = draw_lines_progress(cv, cracks, prog, 0.026)
            cv.over('#240800', blur(cov_c, 0.011, cv), 0.70 * ca)
            cv.over('#330b00', cov_c, ca)
            hot = 1.0 - seg(f, 6, 19)
            cv.add('#ff6808', blur(cov_c, 0.016, cv), ca * hot * 1.45)
            cv.add('#ffd86a', cov_c * 0.75, ca * hot)

        # ---- 地面の衝撃閃光と楕円衝撃波（f = 4..14） ----
        if 4 <= f <= 10:
            fk = seg(f, 4, 10)
            cl = Canvas_like(cv, gx, gy)
            sd_st = starburst(cl, 0, 0, 14, 0.32 * (1.0 + 0.45 * fk), 1.08 * (1.0 - 0.22 * fk), 2905, jitter=0.35, sharp=1.4) * 0.40
            fa = 1.0 - ease_in(fk, 1.25)
            glow_layer(cv, smooth_cov(sd_st, cv.px), '#ff6a00', 0.07, 1.05 * fa)
            cv.over('#ff8c18', smooth_cov(sd_st, cv.px), fa)
            cv.over('#fff4d0', smooth_cov(sd_st + 0.04, cv.px), fa)
            if f <= 7:
                hk = seg(f, 4, 7)
                fl = sd_box(cv.x, (cv.y - GY) * 5.0, 0.94 * (1.0 - 0.35 * hk), 0.14 * (1.0 - hk) + 0.01, 0.08)
                cv.add('#ffe8a8', soft(fl, 0.09), 1.15 * (1.0 - ease_in(hk)))
        if 4 <= f <= 14:
            rk = ease_out_expo(seg(f, 4, 14))
            Rr = 0.24 + 0.76 * rk
            rw = 0.095 * (1.0 - rk) + 0.012
            rcov = smooth_cov((gr - Rr).abs() * 0.40 - rw * 0.5, cv.px * 1.6)
            ra_ = 1.0 - ease_in(seg(f, 5, 14))
            glow_layer(cv, rcov, '#ff6800', 0.04, 0.95 * ra_)
            cv.over('#ffaa28', rcov, 0.95 * ra_)
            cv.over('#fff6dc', smooth_cov((gr - Rr).abs() * 0.40 - rw * 0.22, cv.px * 1.4), ra_)

        # ---- 主役の「橙の拳」（手首の上端は炎に溶けて平らな箱にならない） ----
        if f <= 13:
            if f < 4:
                pk = ease_in(seg(f, 0, 4), 1.7)
                fcy = -0.78 + (0.10 - (-0.78)) * pk
                sx, sy = 0.84 * (0.94 + 0.02 * pk), 0.84 * (1.10 - 0.02 * pk)
                erode = 0.0
                fa_fist = 1.0
            elif f == 4:
                fcy = 0.11
                sx, sy = 0.84 * 1.16, 0.84 * 0.84
                erode = 0.0
                fa_fist = 1.0
            elif f <= 8:
                bk = seg(f, 4, 8)
                fcy = 0.10 - 0.02 * ease_out(bk)
                sx = 0.84 * (1.16 - 0.14 * ease_out(bk))
                sy = 0.84 * (0.84 + 0.16 * ease_out(bk))
                erode = 0.0
                fa_fist = 1.0
            else:
                dk = seg(f, 8, 13)
                fcy = 0.08 - 0.09 * dk
                sx = 0.84 * (1.02 + 0.08 * dk)
                sy = 0.84 * (1.00 + 0.08 * dk)
                erode = ease_in(dk, 1.15)
                fa_fist = 1.0 - ease_in(dk, 1.2)

            fd, crease, shade, _, lv = fist_sd(cv, 0.0, fcy, sx, sy)
            en = noise.fbm(cv.x * 5.2, cv.y * 5.2 + t * 18.0, 3)
            # 手首の上端（lv < -0.22）を炎ノイズで揺らして滑らかに炎の尾へ溶かす！
            wrist_fade = smoothstep(-0.56, -0.18, lv + en * 0.10)
            outline_fade = smoothstep(-0.34, -0.08, lv + en * 0.05)
            if erode > 0:
                holes = smoothstep(erode * 1.08 - 0.08, erode * 1.08 + 0.08, en * 0.5 + 0.5 + (0.28 - (cv.y - fcy)) * 0.35)
                fd = fd + en * 0.045 * erode
            else:
                holes = 1.0
            body_cov = smooth_cov(fd, cv.px * 1.6) * holes * wrist_fade
            outline_cov = smooth_cov(fd - 0.020, cv.px * 1.6) * holes * outline_fade
            # 外側に燃える橙オーラ
            glow_layer(cv, body_cov, '#ff5500', 0.085, 1.15 * fa_fist)
            # アニメ調の濃い焼橙輪郭（上端の炎へ自然になじんで途切れる）
            cv.over('#4f1100', outline_cov, fa_fist)
            # 拳本体の塗り（くっきり4段の橙〜黄白グラデ）
            f_val = crisp_mix(torch.clamp(shade + (0.18 if f == 4 else 0.0), 0.0, 1.0), f, 4, 10, 4)
            f_col = ramp(f_val, METEOR_RAMP)
            cv.over(f_col, body_cov, fa_fist)
            # 指の間・親指・関節の濃い溝
            cv.over('#5e1200', crease * body_cov, 0.92 * fa_fist)
            # 着弾時の熱い白橙ハイライト縁（拳の下端ナックルが閃く）
            if 2 <= f <= 8:
                rim_cov = smooth_cov(fd.abs() - 0.013, cv.px * 1.6) * smoothstep(-0.10, 0.25, cv.y - fcy) * body_cov
                cv.add('#fff2b8', rim_cov, 0.95 * (1.0 - seg(f, 4, 8)))

        # ---- 跳ねる焼け石の欠片 ----
        for i in range(nr):
            age = f - rocks['born'][i]
            if age < 0:
                continue
            tt_ = age / 30.0
            drag = 1.5
            e = math.exp(-drag * tt_)
            px = rocks['P0'][i, 0] + rocks['V'][i, 0] * (1.0 - e) / drag
            py = rocks['P0'][i, 1] + rocks['V'][i, 1] * (1.0 - e) / drag + 0.5 * 7.2 * tt_ * tt_
            a_r = 1.0 - ease_in(seg(age, 8, 17), 1.3)
            if a_r <= 0 or py > 1.0:
                continue
            s = rocks['size'][i]
            d_rk, lit = rock_sd(cv, px, py, s, rocks['rot'][i] + rocks['spin'][i] * age, int(rocks['seed'][i]))
            cv.over('#220c04', smooth_cov(d_rk - 0.008, cv.px), a_r)
            col_rk = ramp(lit, [(0.0, '#441a0a'), (0.5, '#964214'), (1.0, '#ffb448')])
            cv.over(col_rk, smooth_cov(d_rk, cv.px), a_r)

        # ---- 飛び散る火花 ----
        sp_cov = sparks.cov(cv, f, fade=1.2, shrink=0.35)
        if sp_cov is not None:
            glow_layer(cv, sp_cov, '#ff5c00', 0.015, 1.3)
            cv.add('#ffea9e', sp_cov)

    return frame


# 一覧の並び（attackFx.ts と同じ: 作り直した 10 種 → 新しい種類）にそろえる
_ORDER = ['SLASH', 'IMPACT', 'FIRE', 'SHOT', 'SUMI', 'WATER', 'ICE', 'THUNDER', 'RAY', 'BLUE_FIRE',
          'BITE', 'CLAW', 'STOMP', 'TACKLE', 'FEATHER', 'RAPID_PUNCH', 'MOMIJI_FIST', 'METEOR_FIST', 'KICK', 'GUNFIRE', 'SNIPE',
          'SPEAR', 'SHURIKEN', 'CARD_THROW', 'IAI', 'SHADOW_SLASH', 'KAGENUI', 'INK_BRUSH', 'SAKURA', 'SOUNDWAVE',
          'HOLY_PILLAR', 'MOONLIGHT', 'ALCHEMY', 'EXPLOSION', 'SNOWSTORM', 'BARRIER_BREAK']


def _reorder():
    import effects
    assert set(_ORDER) == set(effects.FX), sorted(set(_ORDER) ^ set(effects.FX))
    items = {k: effects.FX[k] for k in _ORDER}
    effects.FX.clear()
    effects.FX.update(items)


_reorder()
