"""別 ver の仕上げ: 直した所だけ元の絵に重ねる → 色ムラ取り（ao_finish.py と同じ） → done/*.webp（1024）と、並べた絵"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter
sys.stdout.reconfigure(encoding="utf-8"); sys.path.insert(0, "C:/Dev/tools/codex_image"); import denoise
H = Path(__file__).resolve().parent; A = H / "shintsubu_alt"; D = A / "done"; D.mkdir(exist_ok=True)
def clean(a, name):  # 平らな所だけならし、線や葉は元のまま
    x = np.asarray(a); s = np.asarray(denoise.clean(a, "normal").convert("RGB")).astype(float); d = np.abs(s - x).max(2)
    k = np.clip((14 - d) / 8, 0, 1); k = np.asarray(Image.fromarray((k * 255).astype("uint8")).filter(ImageFilter.MinFilter(5)).filter(ImageFilter.GaussianBlur(3)), float)[..., None] / 255
    b = Image.fromarray((s * k + x * (1 - k)).round().astype("uint8"))
    f = lambda m: (denoise.mottle(np.asarray(m)), denoise.grain(np.asarray(m))); print(name, "色ムラ %.2f / 粒 %.2f → 色ムラ %.2f / 粒 %.2f" % (f(a) + f(b))); return b
def patch(base, fix, box):
    a = Image.open(A / f"{base}.png").convert("RGB")
    if fix:
        b = Image.open(A / f"{fix}.png").convert("RGB").resize(a.size, Image.LANCZOS); m = Image.new("L", a.size, 0); m.paste(255, box); a.paste(b, (0, 0), m.filter(ImageFilter.GaussianBlur(7)))
    return a
S = [("a1", "a1t2", (395, 205, 640, 500)), ("a2", "a2t1", (650, 590, 965, 800)), ("d2", None, None), ("b2", "b2t1", (640, 1100, 1000, 1300))]
o = Image.new("RGB", (2048, 2048)); z = Image.new("RGB", (1600, 1070))
for i, (n, f, box) in enumerate(S):
    p = patch(n, f, box); w = clean(p, n); w = w.resize((1024, 1024), Image.LANCZOS); w.save(D / f"{n}.webp", quality=90, method=6); o.paste(w, (i % 2 * 1024, i // 2 * 1024))
    if f: c = (max(0, box[0] - 40), box[1] - 40, min(1254, box[2] + 40), min(1254, box[3] + 40)); z.paste(p.crop(c).resize((530, 530), Image.LANCZOS), ({"a1": 0, "a2": 535, "b2": 1070}[n], 0))
o.save(A / "sheet4.jpg", quality=92); z.save(A / "seam.jpg", quality=92)
C = H.parents[3] / "game/public/cards"  # カードに入れるのは A（進化前）と C の直し d2（進化後）
for n, c in (("a1", "shintsubu"), ("d2", "shintsubu_2")): (C / f"{c}.webp").write_bytes((D / f"{n}.webp").read_bytes())
