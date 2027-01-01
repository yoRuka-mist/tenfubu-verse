"""新つぶまる【仮】の仕上げ: a1（進化前）と h1（進化後・手を直した物）→ denoise → 1024 の WebP と、前後の比べ"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image
sys.stdout.reconfigure(encoding="utf-8"); sys.path.insert(0, "C:/Dev/tools/codex_image"); import denoise
H = Path(__file__).resolve().parent / "shintsubu"; D = H / "done"; D.mkdir(exist_ok=True)
def grain(m):
    """平らな所の粒: 8×8 のます目ごとの輝度のばらつきの、下から 30% の位置"""
    g = np.asarray(m.convert("L"), float); h, w = (n // 8 * 8 for n in g.shape)
    return np.percentile(g[:h, :w].reshape(h // 8, 8, w // 8, 8).std((1, 3)), 30)
cmp = Image.new("RGB", (1600, 1600))
for i, (src, name, box) in enumerate([("a1", "shintsubu", (540, 160, 780, 400)), ("h1", "shintsubu_2", (500, 250, 740, 490))]):
    a = Image.open(H / f"{src}.png").convert("RGB"); b = denoise.clean(a).convert("RGB")
    print(name, "粒 %.2f → %.2f" % (grain(a), grain(b)))
    for k, m in enumerate((a, b)): cmp.paste(m.crop(box).resize((800, 800), Image.LANCZOS), (k * 800, i * 800))
    b.resize((1024, 1024), Image.LANCZOS).save(D / f"{name}.webp", quality=90)
cmp.save(D / "denoise_cmp.jpg", quality=92)
