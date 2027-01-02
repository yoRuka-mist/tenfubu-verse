"""B 案の続き: 遙の左手がスカートに埋まって見えないので、ももの上に置く（重ねるのは finish_b.py）"""
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.stdout.reconfigure(encoding="utf-8"); sys.path.insert(0, "C:/Dev/tools/codex_image"); import generation
H = Path(__file__).resolve().parent
E = """Edit the FIRST attached image. Output the same picture at the same size, same crop, same composition, same colours, same line style: change ONLY the part described below and keep every other area exactly as it is. The SECOND image is the official character sheet of that woman. No text, no watermark, no grain, no noise. Change only this: the LEFT forearm and hand of the masked dark-haired woman on the left (the arm nearest to the viewer, hanging down from the gold shoulder guard). Now her forearm disappears into the skirt and the hand is missing, which is an error. Her forearm with the gold zigzag lines must lie IN FRONT of the skirt, and her left hand must be fully visible: a full black glove covering every finger, five fingers, relaxed, """
J = {"hand1": "resting lightly on top of her own left thigh, on the dark navy pleated skirt, fingers pointing to the lower left, thumb on the side toward her body.",
     "hand2": "hanging down beside her hip with the palm resting flat on the wooden floor just behind her left boot, in front of the skirt and cape, fingers pointing to the lower left."}
def draw(j):
    x = generation.generate("keishou_" + j, E + J[j] + " The arm has a natural length. Keep both legs, the boots, the skirt shape and the candle unchanged.", out_path=H / f"{j}.png", prompts_dir=H / "sent", cwd=H, refs=[H / "base_b.png", H / "ref_haruka.png"], transparent=False, force=True); print(j, x.status, x.detail[:200], flush=True)
with ThreadPoolExecutor(2) as ex: list(ex.map(draw, sys.argv[1:] or J))
