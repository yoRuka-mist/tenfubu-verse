"""リーダー枠の仕上げ: 透明とノイズの掃除 → 輪の穴に円を当てて真ん中に置く → 640x640 の WebP。内径の比率（leaderFrames.ts の rin）を出す
python frames.py [id ...]"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image
sys.path.insert(0, "C:/Dev/tools/codex_image"); import denoise, image_ops
H = Path(__file__).resolve().parent; UI = H.parents[3] / "game/public/ui"; N, R = 640, 266  # R = 仕上がりの穴の半径
one = lambda r: r[0] if isinstance(r, tuple) else r

def hole(a):
    """穴の縁の点に円を当てる（飾りが穴へ入った所は外れとして捨てる）→ 中心 x, y, 半径"""
    n = a.shape[0]; cx = cy = n / 2; ts = np.linspace(0, 2 * np.pi, 720, endpoint=False); d = np.arange(n * .2, n * .5, .5)
    for _ in range(4):
        X, Y = cx + np.outer(np.cos(ts), d), cy + np.outer(np.sin(ts), d)
        on = a[np.clip(Y.astype(int), 0, n - 1), np.clip(X.astype(int), 0, n - 1)] > 128
        ok = on.any(1); e = d[on.argmax(1)]; x, y = (cx + e * np.cos(ts))[ok], (cy + e * np.sin(ts))[ok]; keep = np.ones(len(x), bool)
        for _ in range(12):
            s = np.linalg.lstsq(np.c_[2 * x[keep], 2 * y[keep], np.ones(keep.sum())], x[keep] ** 2 + y[keep] ** 2, rcond=None)[0]
            r = np.sqrt(s[2] + s[0] ** 2 + s[1] ** 2); err = np.hypot(x - s[0], y - s[1]) - r; keep = np.abs(err - np.median(err)) < max(n * .003, 1.5 * np.median(np.abs(err)))
        cx, cy = s[0], s[1]
    return cx, cy, r, keep.mean(), err.min()

for f in sorted((H / "raw").glob("frame_*.png")):
    name = f.stem[6:]
    if sys.argv[1:] and name not in sys.argv[1:]: continue
    im = one(denoise.clean(image_ops.clean_alpha(Image.open(f).convert("RGBA")))).convert("RGBA")
    a = np.asarray(im)[..., 3]; cx, cy, r, good, dent = hole(a); ys, xs = np.where(a > 20)
    reach = max(cx - xs.min(), xs.max() - cx, cy - ys.min(), ys.max() - cy); k = min(R / r, (N / 2 - 3) / reach)
    box = (cx - N / 2 / k, cy - N / 2 / k, cx + N / 2 / k, cy + N / 2 / k)
    out = im.convert("RGBa").transform((N * 2, N * 2), Image.EXTENT, box, Image.BICUBIC).resize((N, N), Image.LANCZOS).convert("RGBA")
    out.save(UI / f"frame_{name}.webp", quality=92, method=6)
    print(f"{name}: rin {r * k / N:.4f} 円に乗る点 {good:.0%} 穴への食い込み {-dent * k:.0f}px 中心のずれ {cx - im.width / 2:.0f},{cy - im.height / 2:.0f} {(UI / f'frame_{name}.webp').stat().st_size // 1024}KB")
