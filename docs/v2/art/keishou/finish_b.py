"""決定した B 案の仕上げ: k2m に、遙の左脚（leg1）と yoRuka の表情（y2＝前向きな顔。前は face1＝不機嫌に見えた。y2 は base_b に face1 が入った絵から描いた）だけを重ねる → 色ムラ取り → game/public/cards/keisyopower.webp"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter
H = Path(__file__).resolve().parent; sys.path.insert(0, str(H)); from finish import clean, C
a = Image.open(H / "k2m.png").convert("RGB"); k = 1254 / 900
for f, p in (("leg1", [(-9, 600), (110, 520), (170, 475), (330, 488), (395, 490), (428, 600), (452, 760), (425, 835), (375, 875), (-9, 885)]), ("y2", [(562, 128), (640, 128), (668, 180), (674, 268), (600, 264), (588, 190)])):
    m = Image.new("L", a.size, 0); ImageDraw.Draw(m).polygon([(x * k, y * k) for x, y in p], fill=255)
    a.paste(Image.open(H / f"{f}.png").convert("RGB").resize(a.size, Image.LANCZOS), (0, 0), m.filter(ImageFilter.GaussianBlur(4)))
a.save(H / "base_b.png")
q = .8667; m = Image.new("L", a.size, 0); ImageDraw.Draw(m).polygon([(x * q, 604 + y * q) for x, y in [(285, 330), (425, 240), (440, 120), (540, 100), (590, 170), (650, 350), (655, 470), (610, 535), (480, 545), (290, 525)]], fill=255)
a.paste(Image.open(H / "hand1.png").convert("RGB").resize(a.size, Image.LANCZOS), (0, 0), m.filter(ImageFilter.GaussianBlur(4)))  # 遙の左手（fix3.py）
w = clean(a, "B").resize((1024, 1024), Image.LANCZOS); w.save(C / "keisyopower.webp", quality=90, method=6); w.save(H / "done/final.png")
o = Image.open(H / "done/k2.webp").convert("RGB"); W = Image.new("RGB", (2068, 1024), (24, 22, 30)); W.paste(o, (0, 0)); W.paste(w, (1044, 0)); W.save(H / "done/final_compare.jpg", quality=93)
