"""s3 の余分な手（柄の真ん中）を消す。直した所だけを finish.py で重ねる"""
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.stdout.reconfigure(encoding="utf-8"); sys.path.insert(0, "C:/Dev/tools/codex_image"); import generation
H = Path(__file__).resolve().parent
E = "Edit the FIRST attached image. Output the same picture at the same size, same crop, same pose, same face, same colours, same lines: change ONLY the part described below and keep every other area as it is. The SECOND image is the official character sheet. No text, no watermark, no grain, no noise. Change only this: "
T = "the woman has THREE hands on the golden shaft, which is an error. She must have exactly TWO. Keep the topmost hand (upper right, at the end of the sleeve on the right side) and keep the lowest hand (just above the gold crown socket of the blade, at the end of the arm coming from the sleeve on the left side). REMOVE the extra hand in the middle between them completely, and show the plain straight golden shaft there, with her corset, scarf and kimono cloth naturally visible behind it. Both remaining arms must connect naturally to their shoulders."
def draw(j):
    x = generation.generate("setsuna_" + j, E + T, out_path=H / f"{j}.png", prompts_dir=H / "sent", cwd=H, refs=[H / "s3.png", H / "ref_sheet.png"], transparent=False, force=True); print(j, x.status, x.detail[:200], flush=True)
with ThreadPoolExecutor(2) as ex: list(ex.map(draw, ["s3f", "s3g"]))
