# プレイマットの仕上げ: ノイズ除去 → 16:9 に切る → 1920x1080 の WebP と、一覧用の小さい絵（s/）。python mats.py [id ...]
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from PIL import Image, ImageFilter
sys.path.insert(0, "D:/Dev/tools/codex_image"); import denoise
H = Path(__file__).resolve().parent; out = H.parents[3] / "game/public/ui/mat"; out.mkdir(parents=True, exist_ok=True)
(out / "s").mkdir(exist_ok=True)
SHARP = ("momiji", "tsukishiro", "hanaikada", "chikurin"); BLUR = 3.2  # 街の風景はぼかして、手前のカードを立たせる（最初の 4 枚はぼかさない）

def one(n):
    im = Image.open(H / f"raw/mat_{n}.png").convert("RGB"); r = denoise.clean(im); im = (r[0] if isinstance(r, tuple) else r).convert("RGB")
    w, h = im.size; ch = min(h, round(w * 9 / 16)); cw = round(ch * 16 / 9)
    im = im.crop(((w - cw) // 2, (h - ch) // 2, (w + cw) // 2, (h + ch) // 2)).resize((1920, 1080), Image.LANCZOS)
    if n not in SHARP: im = im.filter(ImageFilter.GaussianBlur(BLUR))
    im.save(out / f"{n}.webp", quality=84, method=6); im.resize((640, 360), Image.LANCZOS).save(out / f"s/{n}.webp", quality=82, method=6)
    return f"{n} {(w, h)} {(out / f'{n}.webp').stat().st_size // 1024} KB"

if __name__ == "__main__":
    with ProcessPoolExecutor(4) as ex: print(*ex.map(one, sys.argv[1:] or [f.stem[4:] for f in sorted((H / "raw").glob("mat_*.png")) if "." not in f.stem]), sep="\n")
