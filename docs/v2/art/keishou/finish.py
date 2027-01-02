"""仕上げ: 直した所だけを元の絵に重ねる → 色ムラ・グレイン取り → done/kN.webp（1024）・並べた絵"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter, ImageDraw, ImageFont
sys.stdout.reconfigure(encoding="utf-8"); sys.path.insert(0, "C:/Dev/tools/codex_image"); import denoise
H = Path(__file__).resolve().parent; D = H / "done"; D.mkdir(exist_ok=True); C = H.parents[3] / "game/public/cards"
def clean(a, name):  # tsubumaru/ao_finish.py と同じ: 平らな所だけならし、線は元のまま
    x = np.asarray(a); s = np.asarray(denoise.clean(a, "normal").convert("RGB")).astype(float); d = np.abs(s - x).max(2)
    k = np.clip((14 - d) / 8, 0, 1); k = np.asarray(Image.fromarray((k * 255).astype("uint8")).filter(ImageFilter.MinFilter(5)).filter(ImageFilter.GaussianBlur(3)), float)[..., None] / 255
    b = Image.fromarray((s * k + x * (1 - k)).round().astype("uint8"))
    f = lambda m: (denoise.mottle(np.asarray(m)), denoise.grain(np.asarray(m))); print(name, "色ムラ %.2f / 粒 %.2f → 色ムラ %.2f / 粒 %.2f" % (f(a) + f(b))); return b
FIX = {"k1": ("k1f", [(60, 1030, 200, 1260), (355, 1060, 460, 1260)]), "k2": ("k2f", [(975, 905, 1260, 1140)])}
def merged(n):
    a = Image.open(H / f"{n}.png").convert("RGB")
    if n in FIX:
        m = Image.new("L", a.size, 0); [m.paste(255, b) for b in FIX[n][1]]; a.paste(Image.open(H / f"{FIX[n][0]}.png").convert("RGB"), (0, 0), m.filter(ImageFilter.GaussianBlur(5)))
    return a
if __name__ == "__main__":
    W = Image.new("RGB", (3200, 1120), (24, 22, 30)); d = ImageDraw.Draw(W); F = ImageFont.truetype("C:/Windows/Fonts/meiryob.ttc", 40)
    W.paste(Image.open(C / "keisyopower.webp").convert("RGB").resize((400, 400)), (20, 80)); d.text((20, 15), "今の絵", font=F, fill="white"); d.text((20, 520), "カードの大きさ", font=F, fill="white")
    for i, n in enumerate(("k1", "k2", "k3")):
        w = clean(merged(n), n).resize((1024, 1024), Image.LANCZOS); w.save(D / f"{n}.webp", quality=90, method=6)
        W.paste(w.resize((900, 900), Image.LANCZOS), (460 + i * 912, 80)); d.text((460 + i * 912, 15), "ABC"[i], font=F, fill="white"); W.paste(w.resize((130, 130), Image.LANCZOS), (20 + i * 136, 590))
    W.save(D / "compare.jpg", quality=92)
