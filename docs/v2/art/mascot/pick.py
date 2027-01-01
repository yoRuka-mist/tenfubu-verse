"""選んだ 1 枚ずつを、番号と仮の名前つきで並べる: python pick.py → picks.jpg"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
H = Path(__file__).resolve().parent
P = [("hitodama",0,"ひとだま"),("honeinu",0,"ほねわんこ"),("kyonshi",0,"ハムキョンシー"),("chochin",2,"ちょうちんおばけ"),
     ("karakasa",0,"からかさ"),("nekomata",1,"ねこまた"),("komori",0,"ちびこうもり"),("nurikabe",2,"ぬりかべ"),
     ("hinoko",1,"ひのこひよこ（盞華）"),("yukiusagi",2,"ゆきうさぎ（あじゃ）"),("kagegitsune",1,"かげぎつね（双疾風）"),("mameshiba",2,"まめしば武者（共通）")]
T, L = 600, 64; f = ImageFont.truetype("C:/Windows/Fonts/meiryob.ttc", 34); o = Image.new("RGB", (T * 4, (T + L) * 3), (24, 20, 40)); d = ImageDraw.Draw(o)
for i, (n, k, t) in enumerate(P):
    x, y = i % 4 * T, i // 4 * (T + L); o.paste(Image.open(sorted((H / "moss" / n).glob("*.png"))[k]).convert("RGB").resize((T - 8, T - 8), Image.LANCZOS), (x + 4, y + 4)); d.text((x + 14, y + T + 4), f"{i+1}. {t}", fill="white", font=f)
o.save(H / "picks.jpg", quality=90)
