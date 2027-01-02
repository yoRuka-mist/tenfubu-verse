"""2 回目の候補（t1〜t3）の色ムラ取りと、並べた絵"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
sys.stdout.reconfigure(encoding="utf-8"); H = Path(__file__).resolve().parent; sys.path.insert(0, str(H.parent / "keishou")); from finish import clean
D = H / "done"; W = Image.new("RGB", (3200, 1000), (24, 22, 30)); d = ImageDraw.Draw(W); F = ImageFont.truetype("C:/Windows/Fonts/meiryob.ttc", 40)
W.paste(Image.open(D / "s2.webp").convert("RGB").resize((400, 400)), (20, 75)); d.text((20, 15), "前回の②", font=F, fill="white"); d.text((20, 560), "カードの形", font=F, fill="white")
for i, n in enumerate(("t1", "t2", "t3")):
    w = clean(Image.open(H / f"{n}.png").convert("RGB"), n).resize((1024, 1024), Image.LANCZOS); w.save(D / f"{n}.webp", quality=90, method=6)
    W.paste(w.resize((900, 900), Image.LANCZOS), (460 + i * 912, 75)); d.text((460 + i * 912, 15), "②-" + "123"[i], font=F, fill="white"); W.paste(w.crop((132, 0, 892, 1024)).resize((130, 175), Image.LANCZOS), (20 + i * 138, 630))
W.save(D / "compare2.jpg", quality=92)
