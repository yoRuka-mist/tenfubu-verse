"""仕上げ: s3 の余分な手の所だけ描き直した絵（s3g）を重ねる（右肩の房は元のまま）→ 色ムラ・グレイン取り → done/sN.webp（1024）・並べた絵"""
import sys
from pathlib import Path
from PIL import Image, ImageChops, ImageFilter, ImageDraw, ImageFont
sys.stdout.reconfigure(encoding="utf-8"); H = Path(__file__).resolve().parent; sys.path.insert(0, str(H.parent / "keishou")); from finish import clean
D = H / "done"; D.mkdir(exist_ok=True); C = H.parents[3] / "game/public/cards"
BOX = [(684, 455), (770, 380), (1030, 372), (1030, 520), (960, 625), (684, 625)]  # 描き直した絵を使う所（境目は平らな所を通す）
TASSEL = [(931, 392), (941, 387), (952, 391), (956, 400), (985, 410), (1008, 432), (1016, 452), (1010, 486), (990, 488), (970, 484), (958, 455), (944, 410)]  # 元の絵の房
def merged(n, fix="s3g"):
    a = Image.open(H / f"{n}.png").convert("RGB")
    if n == "s3":
        m = Image.new("L", a.size, 0); ImageDraw.Draw(m).polygon(BOX, fill=255); m = m.filter(ImageFilter.GaussianBlur(4)); t = Image.new("L", a.size, 255); ImageDraw.Draw(t).polygon(TASSEL, fill=0)
        a.paste(Image.open(H / f"{fix}.png").convert("RGB").resize(a.size, Image.LANCZOS), (0, 0), ImageChops.multiply(m, t.filter(ImageFilter.GaussianBlur(1.2))))
    return a
if __name__ == "__main__":
    W = Image.new("RGB", (3200, 1000), (24, 22, 30)); d = ImageDraw.Draw(W); F = ImageFont.truetype("C:/Windows/Fonts/meiryob.ttc", 40)
    for i, (f, t) in enumerate((("setsuna_2", "今の進化後"), ("setsuna", "進化前（そのまま）"))):
        W.paste(Image.open(C / f"{f}.webp").convert("RGB").resize((330, 330)), (20, 75 + i * 400)); d.text((20, 15 + i * 400), t, font=F, fill="white")
    for i, n in enumerate(("s1", "s2", "s3")):
        w = clean(merged(n), n).resize((1024, 1024), Image.LANCZOS); w.save(D / f"{n}.webp", quality=90, method=6)
        W.paste(w.resize((900, 900), Image.LANCZOS), (460 + i * 912, 75)); d.text((460 + i * 912, 15), "①②③"[i], font=F, fill="white"); W.paste(w.resize((120, 120), Image.LANCZOS), (20 + i * 136, 860))
    W.save(D / "compare.jpg", quality=92)
