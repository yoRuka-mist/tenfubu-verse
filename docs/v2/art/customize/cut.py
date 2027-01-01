"""VS の文字とバナーの背景を切り出す: python cut.py"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image
sys.path.insert(0, "D:/Dev/tools/codex_image")
import denoise, image_ops
H = Path(__file__).parent; UI = H / "../../../../game/public/ui"; (UI / "banner").mkdir(parents=True, exist_ok=True)
one = lambda r: r[0] if isinstance(r, tuple) else r
v = one(denoise.clean(image_ops.clean_alpha(Image.open(H / "raw/vs.png").convert("RGBA")))); b = v.getchannel("A").point(lambda a: 255 * (a > 40)).getbbox(); v = v.crop(b)
s = max(v.size); q = Image.new("RGBA", (s, s)); q.paste(v, ((s - v.width) // 2, (s - v.height) // 2)); q.convert("RGBa").resize((900, 900), Image.LANCZOS).convert("RGBA").save(UI / "vs.webp", quality=90, method=6)
for sheet, names in (("ban1", ("guren", "sougetsu", "oukin")), ("ban2", ("kurourushi", "shiden", "suichiku")),
                     ("ban3", ("rikka", "hatou", "kitsunebi")), ("ban4", ("karakuri", "hakuyoku", "ryurin"))):
    im = Image.open(H / f"raw/{sheet}.png").convert("RGB"); a = np.asarray(im).astype(int).max(-1)
    rows = a[:, 40:-40].max(1) > 14; runs = []; st = None
    for y, on in enumerate(list(rows) + [False]):
        if on and st is None: st = y
        if not on and st is not None:
            if y - st > 150: runs.append((st, y))
            st = None
    assert len(runs) == 3, runs
    for (y0, y1), name in zip(runs, names):
        cols = np.where(a.max(0) > 14)[0]  # 左が真っ暗な帯もあるので、横の端は 3 本まとめて見る
        box = (cols[0] + 4, y0 + 4, cols[-1] - 3, y1 - 4)
        c = one(denoise.clean(im.crop(box))).convert("RGB"); w, h = c.size; t = round(w / 4.6)
        if t < h: c = c.crop((0, (h - t) // 2, w, (h - t) // 2 + t))
        c = c.resize((1380, 300), Image.LANCZOS); c.save(UI / f"banner/{name}.webp", quality=90, method=6); print(name, box, w, h)
