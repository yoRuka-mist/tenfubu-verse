"""k1・k2 の三面図と違う所だけを描き直す（直した所だけを finish.py で元の絵に重ねる）"""
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.stdout.reconfigure(encoding="utf-8"); sys.path.insert(0, "C:/Dev/tools/codex_image"); import generation
H = Path(__file__).resolve().parent
E = "Edit the FIRST attached image. Output the same picture at the same size, same crop, same poses, same faces, same colours, same lines: change ONLY the part described below and keep every other pixel area as it is. The SECOND image is the official character sheet for that part. No text, no watermark, no grain, no noise. Change only this: "
J = {"k1f": ("k1", "haruka", "the two hands of the masked woman on the LEFT. Her gloves are full black gloves that cover the whole hand, every finger and the thumb up to the fingertips; no bare skin is visible on either of her hands. Keep the position, size and pose of both hands and the gold trim. Five fingers each. Do not touch the hands of the lilac-haired woman."),
     "k2f": ("k2", "yoruka", "the near leg of the horned lilac-haired woman on the RIGHT, the leg that lies low in the lower right corner of the picture (her own right leg). On the sheet this leg wears only a short black sock that ends BELOW the knee, so here the knee and the thigh that show under the hem of her white skirt are bare natural skin in the same dim light, with black short shorts just hidden under the skirt hem. Her other, raised leg keeps its long black over-knee stocking. Keep the position and shape of both legs, the skirt covers her properly.")}
def draw(j):
    s, r, t = J[j]; x = generation.generate("keishou_" + j, E + t, out_path=H / f"{j}.png", prompts_dir=H / "sent", cwd=H, refs=[H / f"{s}.png", H / f"ref_{r}.png"], transparent=False, force=True); print(j, x.status, x.detail[:200], flush=True)
with ThreadPoolExecutor(2) as ex: list(ex.map(draw, sys.argv[1:] or J))
