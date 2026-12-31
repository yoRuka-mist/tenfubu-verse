# プレイマットの仕上げ: ノイズ除去 → 16:9 に切る → 1920x1080 の WebP
import sys
from pathlib import Path
from PIL import Image
sys.path.insert(0, "D:/Dev/tools/codex_image"); import denoise
H = Path(__file__).resolve().parent; out = H.parents[3] / "game/public/ui/mat"; out.mkdir(parents=True, exist_ok=True)
for n in ("momiji", "tsukishiro", "hanaikada", "chikurin"):
    im = Image.open(H / f"raw/mat_{n}.png").convert("RGB"); r = denoise.clean(im); im = (r[0] if isinstance(r, tuple) else r).convert("RGB")
    w, h = im.size; ch = min(h, round(w * 9 / 16)); cw = round(ch * 16 / 9)
    im = im.crop(((w - cw) // 2, (h - ch) // 2, (w + cw) // 2, (h + ch) // 2)).resize((1920, 1080), Image.LANCZOS)
    im.save(out / f"{n}.webp", quality=84, method=6); print(n, (w, h), (out / f"{n}.webp").stat().st_size // 1024, "KB")
