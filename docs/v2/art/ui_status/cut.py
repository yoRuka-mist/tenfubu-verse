"""紋章のシートを 1 個ずつ切り出して game/public/ui/status/*.webp にする: python cut.py <codex_image のフォルダ>"""
import sys, colorsys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as nd
sys.path.insert(0, sys.argv[1])
import denoise, image_ops
H = Path(__file__).parent; OUT = H / "../../../../game/public/ui/status"; OUT.mkdir(parents=True, exist_ok=True)
SHEETS = {"effects": (4, 2, ["hamu_storm", "hamu_king", "guts", "cap", "double", "curse", "shield", "fortress"]),
          "skills": (2, 2, ["skill_aja", "skill_yoruka", "skill_tsubumaru", "skill_genei"]),
          "skill_senka": (1, 1, ["skill_senka"]), "drain": (1, 1, ["drain"])}
if len(sys.argv) > 2: SHEETS = {k: SHEETS[k] for k in sys.argv[2:]}  # 足した分だけ作る
for sheet, (nx, ny, names) in SHEETS.items():
    im = Image.open(H / f"raw/{sheet}.png").convert("RGBA"); W, Hh = im.size
    for i, name in enumerate(names):
        x, y = i % nx, i // nx
        # 隣との間は透明なので、1 個のかたまりだけを残す（周りに散った薄い粒を落とす）
        cell = np.array(im.crop((x * W // nx, y * Hh // ny, (x + 1) * W // nx, (y + 1) * Hh // ny)))
        lab, n = nd.label(cell[..., 3] > 128); big = np.argmax(nd.sum(cell[..., 3] > 128, lab, range(1, n + 1))) + 1
        body = nd.binary_fill_holes(lab == big); cell[..., 3] = np.where(nd.binary_dilation(body, iterations=1), cell[..., 3], 0); cell[..., 3][nd.binary_erosion(body, iterations=3)] = 255
        if name == "skill_aja":  # 白地に赤い十字は使用が制限された印なので、緑の十字にする
            h, w = body.shape; yy, xx = np.mgrid[:h, :w]; c = cell[..., :3].astype(float)
            box = (abs(xx / w - .5) < .14) & (abs(yy / h - .575) < .14); red = c[..., 0] - c[..., 1:3].mean(-1)
            lb, _ = nd.label(box & (red > 70)); cross = nd.binary_dilation(lb == lb[int(h * .575), w // 2], iterations=3)  # 真ん中の十字だけ（ハートの地と、外の赤い地は塗らない）
            a = np.where(cross, np.clip((red - 30) / 80, 0, 1), 0)[..., None]; cell[..., :3] = c * (1 - a) + a * (np.array([22, 128, 74]) * (.75 + .25 * c[..., :1] / 170))
        ys, xs = np.where(cell[..., 3] > 8); one = Image.fromarray(cell).crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
        one = denoise.clean(one); one = one[0] if isinstance(one, tuple) else one
        s = max(one.size); sq = Image.new("RGBA", (s, s)); sq.paste(one, ((s - one.width) // 2, (s - one.height) // 2))
        sq.convert("RGBa").resize((192, 192), Image.LANCZOS).convert("RGBA").save(OUT / f"{name}.webp", quality=92, method=6); print(name, one.size)
