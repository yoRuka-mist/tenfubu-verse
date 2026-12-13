"""攻撃エフェクトの連番を GPU（PyTorch）で描く道具。

座標: 1 コマの中心が (0,0)、左右・上下の端が ±1（y は下向き）。
ゲームでは 1 コマ = 240px（カード 90×120 の一回り外）で出すので、0.5 ≒ カードの縦の半分。
色は「乗算済み（premultiplied）」で重ねる。最後に普通の RGBA に戻して書き出す。
"""
from __future__ import annotations

import math
import numpy as np
import torch
import torch.nn.functional as F

DEV = 'cuda' if torch.cuda.is_available() else 'cpu'
T = torch.Tensor


# ---------- 時間のかかり方 ----------
def clamp01(v):
    return max(0.0, min(1.0, v))


def seg(t, a, b):
    """t が a→b の間を 0→1 に（外は 0 / 1）"""
    return clamp01((t - a) / (b - a)) if b > a else float(t >= a)


def ease_out(v, p=3):
    v = clamp01(v)
    return 1 - (1 - v) ** p


def ease_in(v, p=2):
    v = clamp01(v)
    return v ** p


def ease_out_expo(v):
    v = clamp01(v)
    return 1.0 if v >= 1 else 1 - 2 ** (-10 * v)


def ease_in_out(v):
    v = clamp01(v)
    return v * v * (3 - 2 * v)


def lerp(a, b, t):
    return a + (b - a) * t


def hexrgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


# ---------- 画素の形（SDF） ----------
def smooth_cov(d: T, px: float) -> T:
    """符号付き距離 → 覆う割合（縁は 1.5 画素でなめらかに）"""
    return torch.clamp(0.5 - d / (px * 1.5), 0, 1)


def soft(d: T, r: float) -> T:
    """外側へ r の幅でやわらかく消える"""
    return torch.clamp(1 - torch.clamp(d, min=0) / max(r, 1e-6), 0, 1) ** 2


def glow_of(d: T, r: float) -> T:
    return torch.exp(-torch.clamp(d, min=0) / max(r, 1e-6))


def smoothstep(e0, e1, v):
    t = torch.clamp((v - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


class Canvas:
    def __init__(self, size: int, ss: int = 2):
        self.size = size
        self.ss = ss
        R = size * ss
        self.R = R
        lin = (torch.arange(R, device=DEV, dtype=torch.float32) + 0.5) / R * 2 - 1
        self.y, self.x = torch.meshgrid(lin, lin, indexing='ij')
        self.px = 2.0 / R
        self.C = torch.zeros(3, R, R, device=DEV)
        self.A = torch.zeros(R, R, device=DEV)

    # 位置の変換
    def local(self, cx=0.0, cy=0.0, ang=0.0, sx=1.0, sy=1.0):
        """中心 (cx,cy)・角度 ang（ラジアン）の座標系での位置"""
        dx, dy = self.x - cx, self.y - cy
        c, s = math.cos(ang), math.sin(ang)
        u = (dx * c + dy * s) / sx
        v = (-dx * s + dy * c) / sy
        return u, v

    def polar(self, cx=0.0, cy=0.0):
        dx, dy = self.x - cx, self.y - cy
        return torch.sqrt(dx * dx + dy * dy + 1e-12), torch.atan2(dy, dx)

    # 重ね方
    def over(self, rgb, cov: T, alpha: float = 1.0):
        cov = torch.clamp(cov * alpha, 0, 1)
        col = _col(rgb)
        self.C = col * cov + self.C * (1 - cov)
        self.A = cov + self.A * (1 - cov)

    def add(self, rgb, inten: T, alpha: float = 1.0):
        """光を足す（不透明さは明るさの分だけ増える）"""
        inten = torch.clamp(inten * alpha, min=0)
        col = _col(rgb)
        self.C = self.C + col * inten
        self.A = torch.maximum(self.A, torch.clamp(inten * col.amax(0), 0, 1))

    def erase(self, cov: T):
        """形を抜く（墨の抜け・割れ目）"""
        cov = torch.clamp(cov, 0, 1)
        self.C = self.C * (1 - cov)
        self.A = self.A * (1 - cov)

    def result(self) -> np.ndarray:
        """乗算済み → 普通の RGBA（uint8, H×W×4）。縁は 1 画素ぶん外側に色を広げて、縮小・拡大でも黒い縁が出ないようにする"""
        A = torch.maximum(self.A, self.C.amax(0)).clamp(0, 1)
        C = torch.minimum(self.C, A.unsqueeze(0))
        if self.ss > 1:
            C = F.avg_pool2d(C.unsqueeze(0), self.ss)[0]
            A = F.avg_pool2d(A[None, None], self.ss)[0, 0]
        # 端で切れないように、外の 2 割でゆっくり消す。角を丸めた形（四角の名残が見えない）
        n = A.shape[0]
        lin = (torch.arange(n, device=DEV, dtype=torch.float32) + 0.5) / n * 2 - 1
        yy, xx = torch.meshgrid(lin, lin, indexing='ij')
        sq = (xx.abs() ** 4 + yy.abs() ** 4) ** 0.25
        edge = smoothstep(0.99, 0.80, sq)
        A = A * edge
        C = C * edge
        rgb = C / torch.clamp(A, min=1e-4)
        # 透けている所の色は近くの色で埋める（拡大・縮小で縁が黒ずまない）
        w = (A > 0.004).float()
        fill = rgb * w
        for _ in range(6):
            fs = F.avg_pool2d(fill.unsqueeze(0), 3, 1, 1)[0]
            ws = F.avg_pool2d(w[None, None], 3, 1, 1)[0, 0]
            fill = torch.where(w > 0, fill, fs / torch.clamp(ws, min=1e-6))
            w = torch.maximum(w, (ws > 0).float())
            fill = fill * w
        rgb = torch.where(A > 0.004, rgb, fill)
        out = torch.cat([rgb.clamp(0, 1), A.clamp(0, 1).unsqueeze(0)], 0)
        return (out.permute(1, 2, 0) * 255 + 0.5).clamp(0, 255).byte().cpu().numpy()


def _col(rgb):
    if isinstance(rgb, torch.Tensor):
        return rgb if rgb.dim() == 3 else rgb.view(3, 1, 1)
    if isinstance(rgb, str):
        rgb = hexrgb(rgb)
    return torch.tensor(rgb, device=DEV, dtype=torch.float32).view(3, 1, 1)


def ramp(v: T, stops):
    """0..1 の値を色の並び [(位置, '#rrggbb'), ...] で塗る → (3,H,W)"""
    v = torch.clamp(v, 0, 1)
    out = torch.zeros(3, *v.shape, device=DEV)
    pos = [p for p, _ in stops]
    cols = [_col(c).view(3, 1, 1) for _, c in stops]
    out = out + cols[0]
    for i in range(1, len(stops)):
        t = torch.clamp((v - pos[i - 1]) / max(pos[i] - pos[i - 1], 1e-6), 0, 1)
        out = out + (cols[i] - cols[i - 1]) * t
    return out


def bands(v: T, levels: int, softness: float = 0.02):
    """値を段に分ける（アニメ調のくっきりした塗り）。softness は段の縁の幅"""
    s = v * levels
    fl = torch.floor(s)
    fr = s - fl
    return (fl + smoothstep(1 - softness * levels, 1.0, fr)) / levels


# ---------- 形 ----------
def sd_circle(cv: Canvas, cx, cy, r):
    return torch.sqrt((cv.x - cx) ** 2 + (cv.y - cy) ** 2 + 1e-12) - r


def sd_segment(cv: Canvas, ax, ay, bx, by, ra, rb=None):
    """太さが ra→rb に変わる線分（端は丸い）"""
    rb = ra if rb is None else rb
    px, py = cv.x - ax, cv.y - ay
    dx, dy = bx - ax, by - ay
    L2 = dx * dx + dy * dy + 1e-12
    h = torch.clamp((px * dx + py * dy) / L2, 0, 1)
    d = torch.sqrt((px - dx * h) ** 2 + (py - dy * h) ** 2 + 1e-12)
    return d - (ra + (rb - ra) * h)


def sd_box(u, v, hw, hh, r=0.0):
    qx, qy = u.abs() - hw + r, v.abs() - hh + r
    return torch.sqrt(torch.clamp(qx, min=0) ** 2 + torch.clamp(qy, min=0) ** 2 + 1e-12) + torch.clamp(torch.maximum(qx, qy), max=0) - r


def sd_ngon_star(u, v, n, r_out, r_in, rot=0.0):
    """n 本の角の星（r_in = r_out で正多角形）"""
    r = torch.sqrt(u * u + v * v + 1e-12)
    a = torch.atan2(v, u) - rot
    seg_a = 2 * math.pi / n
    a = torch.remainder(a + seg_a / 2, seg_a) - seg_a / 2
    # 角の先 (r_out,0) と谷 (r_in*cos, r_in*sin) を結ぶ線までの距離（近似）
    px, py = r * torch.cos(a).abs(), r * torch.sin(a).abs()
    ax, ay = r_out, 0.0
    bx, by = r_in * math.cos(seg_a / 2), r_in * math.sin(seg_a / 2)
    ex, ey = bx - ax, by - ay
    L = math.hypot(ex, ey)
    nx, ny = -ey / L, ex / L  # 外向きの法線
    if nx * ax + ny * ay < 0:
        nx, ny = -nx, -ny
    return (px - ax) * nx + (py - ay) * ny


def arc_band(cv: Canvas, cx, cy, R, ang0, ang1, width, head=1.0, tail=0.0, taper=1.0, cw=True):
    """円弧の帯（斬撃の三日月）。ang0→ang1 を 0→1 として、tail..head の範囲だけ見せる。
    太さは範囲の真ん中が太く、両端で細くなる。
    戻り値: (中心線からの距離（外が +）, その位置の太さ, 弧に沿った位置 0..1)。見せない所の距離は 9"""
    r, a = cv.polar(cx, cy)
    span = ang1 - ang0
    rel = torch.remainder(a - ang0, 2 * math.pi) if span > 0 else torch.remainder(ang0 - a, 2 * math.pi)
    s = rel / abs(span)  # 0..1 が帯の中
    vis = (s >= tail) & (s <= head)
    k = torch.clamp((s - tail) / max(head - tail, 1e-4), 0, 1)
    thick = width * torch.sin(math.pi * k).clamp(min=0) ** taper
    rd = torch.where(vis, (r - R), torch.full_like(r, 9.0))
    return rd, thick, s


def sd_polyline(cv: Canvas, pts, radii):
    """折れ線（稲妻など）までの距離。pts: (N,2)、radii: (N,) 各点の太さ"""
    P = torch.tensor(pts, device=DEV, dtype=torch.float32)
    Rr = torch.tensor(radii, device=DEV, dtype=torch.float32)
    a, b = P[:-1], P[1:]
    ra, rb = Rr[:-1], Rr[1:]
    X = cv.x.unsqueeze(0)
    Y = cv.y.unsqueeze(0)
    px, py = X - a[:, 0, None, None], Y - a[:, 1, None, None]
    dx, dy = (b - a)[:, 0, None, None], (b - a)[:, 1, None, None]
    L2 = dx * dx + dy * dy + 1e-12
    h = torch.clamp((px * dx + py * dy) / L2, 0, 1)
    d = torch.sqrt((px - dx * h) ** 2 + (py - dy * h) ** 2 + 1e-12) - (ra[:, None, None] + (rb - ra)[:, None, None] * h)
    return d.amin(0)


# ---------- 粒 ----------
def sd_points(cv: Canvas, P: T, r: T):
    """円の粒（P: (N,2), r: (N,)）。粒ごとの距離 (N,H,W)"""
    return torch.sqrt((cv.x[None] - P[:, 0, None, None]) ** 2 + (cv.y[None] - P[:, 1, None, None]) ** 2 + 1e-12) - r[:, None, None]


def sd_streaks(cv: Canvas, A: T, B: T, ra: T, rb: T):
    """線の粒（流れ星の形）。A→B、太さ ra→rb。(N,H,W)"""
    px, py = cv.x[None] - A[:, 0, None, None], cv.y[None] - A[:, 1, None, None]
    dx, dy = (B - A)[:, 0, None, None], (B - A)[:, 1, None, None]
    L2 = dx * dx + dy * dy + 1e-12
    h = torch.clamp((px * dx + py * dy) / L2, 0, 1)
    d = torch.sqrt((px - dx * h) ** 2 + (py - dy * h) ** 2 + 1e-12)
    return d - (ra[:, None, None] + (rb - ra)[:, None, None] * h)


def union_cov(cov_n: T, alpha: T | None = None):
    """粒ごとの覆い (N,H,W) を 1 枚に（重なりは 1 - Π(1-c)）"""
    if alpha is not None:
        cov_n = cov_n * alpha[:, None, None]
    cov_n = torch.clamp(cov_n, 0, 0.999)
    return 1 - torch.exp(torch.log1p(-cov_n).sum(0))


def chunked(fn, n, chunk=96):
    """粒が多い時に分けて計算して重ねる（メモリ節約）"""
    out = None
    for i in range(0, n, chunk):
        c = fn(slice(i, min(n, i + chunk)))
        out = c if out is None else 1 - (1 - out) * (1 - c)
    return out


# ---------- ぼかし ----------
def blur(img: T, sigma_units: float, cv: Canvas):
    """ガウスぼかし（sigma は座標の単位）"""
    sig = sigma_units / cv.px
    if sig < 0.3:
        return img
    rad = int(min(sig * 3, 200))
    xs = torch.arange(-rad, rad + 1, device=DEV, dtype=torch.float32)
    k = torch.exp(-xs ** 2 / (2 * sig * sig))
    k = k / k.sum()
    squeeze = img.dim() == 2
    x = img[None, None] if squeeze else img[:, None]
    x = F.conv2d(F.pad(x, (rad, rad, 0, 0), mode='replicate'), k.view(1, 1, 1, -1))
    x = F.conv2d(F.pad(x, (0, 0, rad, rad), mode='replicate'), k.view(1, 1, -1, 1))
    return x[0, 0] if squeeze else x[:, 0]


# ---------- ノイズ ----------
class Noise:
    """2D のなめらかなノイズ（勾配ノイズ）。seed ごとに違う模様"""

    def __init__(self, seed=0, size=256):
        g = torch.Generator(device='cpu').manual_seed(seed)
        ang = torch.rand(size, size, generator=g) * 2 * math.pi
        self.gx = torch.cos(ang).to(DEV)
        self.gy = torch.sin(ang).to(DEV)
        self.n = size

    def __call__(self, x: T, y: T):
        n = self.n
        xi = torch.floor(x)
        yi = torch.floor(y)
        xf, yf = x - xi, y - yi
        xi = xi.long() % n
        yi = yi.long() % n
        x1 = (xi + 1) % n
        y1 = (yi + 1) % n

        def dot(ix, iy, dx, dy):
            return self.gx[iy, ix] * dx + self.gy[iy, ix] * dy

        n00 = dot(xi, yi, xf, yf)
        n10 = dot(x1, yi, xf - 1, yf)
        n01 = dot(xi, y1, xf, yf - 1)
        n11 = dot(x1, y1, xf - 1, yf - 1)
        u = xf * xf * xf * (xf * (xf * 6 - 15) + 10)
        v = yf * yf * yf * (yf * (yf * 6 - 15) + 10)
        return (n00 + (n10 - n00) * u + (n01 - n00) * v + (n00 - n10 - n01 + n11) * u * v) * 1.4

    def fbm(self, x: T, y: T, octaves=4, lac=2.0, gain=0.5):
        s, amp, freq, norm = 0, 1.0, 1.0, 0
        for i in range(octaves):
            s = s + amp * self(x * freq + i * 17.3, y * freq - i * 9.1)
            norm += amp
            amp *= gain
            freq *= lac
        return s / norm


def rng(seed):
    return np.random.default_rng(seed)


def tt(a):
    return torch.tensor(np.asarray(a), device=DEV, dtype=torch.float32)
