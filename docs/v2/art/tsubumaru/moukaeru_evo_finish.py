"""仕上げ: モウカエル進化後（m2）と、新つぶまる進化前（a1 に a1r の髪飾りの所だけを重ねる）→ denoise → 1024 の WebP と、前後の比べ"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter
sys.stdout.reconfigure(encoding="utf-8"); sys.path.insert(0, "C:/Dev/tools/codex_image"); import denoise
H = Path(__file__).resolve().parent; S = H / "shintsubu"; M = H / "moukaeru_evo"; C = H.parents[3] / "game/public/cards"
def clean(a, name):
    x = np.asarray(a); s = np.asarray(denoise.clean(a, "normal").convert("RGB")).astype(float); d = np.abs(s - x).max(2)
    k = np.clip((14 - d) / 8, 0, 1); k = np.asarray(Image.fromarray((k * 255).astype("uint8")).filter(ImageFilter.MinFilter(5)).filter(ImageFilter.GaussianBlur(3)), float)[..., None] / 255  # 大きく変わる所＝線や葉は元のまま
    b = Image.fromarray((s * k + x * (1 - k)).round().astype("uint8"))
    f = lambda m: (denoise.mottle(np.asarray(m)), denoise.grain(np.asarray(m))); print(name, "色ムラ %.2f / 粒 %.2f → 色ムラ %.2f / 粒 %.2f" % (f(a) + f(b))); return b
a = Image.open(S / "a1.png").convert("RGB"); r = Image.open(S / "a1r.png").convert("RGB")
k = Image.new("L", a.size, 0); ImageDraw.Draw(k).ellipse((698, 180, 790, 290), fill=255); k = k.filter(ImageFilter.GaussianBlur(5))
f = Image.composite(r, a, k); f.save(S / "a1_rose.png")
d = np.asarray(ImageChops.difference(a, f)).max(2); print("変わった範囲", Image.fromarray((d > 0).astype("uint8") * 255).getbbox())
fc = clean(f, "shintsubu"); fc.resize((1024, 1024), Image.LANCZOS).save(S / "done/shintsubu.webp", quality=90)
m = Image.open(M / "m2.png").convert("RGB"); mc = clean(m, "moukaeru_2")
p = Image.new("RGB", (2048, 1024)); p.paste(Image.open(M / "before.webp").convert("RGB"), (0, 0)); p.paste(mc.resize((1024, 1024), Image.LANCZOS), (1024, 0)); p.save(M / "before_after.jpg", quality=92)
mc.resize((1024, 1024), Image.LANCZOS).save(C / "moukaeru_2.webp", quality=90, method=6)
q = Image.new("RGB", (2048, 1024)); [q.paste(Image.open(S / f"done/{n}.webp").convert("RGB"), (1024 * i, 0)) for i, n in enumerate(("shintsubu", "shintsubu_2"))]; q.save(S / "done/pair.jpg", quality=92)
z = Image.new("RGB", (1600, 2400))
for i, (x, y, b) in enumerate([(a, fc, (610, 150, 850, 390)), (m, mc, (230, 300, 560, 630)), (m, mc, (590, 370, 810, 590))]):
    for j, v in enumerate((x, y)): z.paste(v.crop(b).resize((800, 800), Image.LANCZOS), (800 * j, 800 * i))
z.save(M / "zoom_cmp.jpg", quality=92)
