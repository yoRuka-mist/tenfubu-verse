"""B 案（k2）の直し（2027-01-02 ユーザー）: 遙の手前の左脚が無い／yoRuka を虚ろでなく決意の表情に。直した所だけを finish.py で重ねる"""
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.stdout.reconfigure(encoding="utf-8"); sys.path.insert(0, "C:/Dev/tools/codex_image"); import generation
from finish import merged
H = Path(__file__).resolve().parent; merged("k2").save(H / "k2m.png")
E = "Edit the FIRST attached image. Output the same picture at the same size, same crop, same composition, same colours, same line style: change ONLY the part described below and keep every other area exactly as it is. The SECOND image is the official character sheet of that woman. No text, no watermark, no grain, no noise. Change only this: "
LEG = "the masked dark-haired woman on the LEFT, who sits on the floor facing left. Only her far RIGHT leg is visible, with its knee raised and her right hand resting on it; her near LEFT leg is missing, which is an error. Add her LEFT leg, the one nearest to the viewer, in front of the raised leg: "
TAIL = " It starts naturally from her left hip under the dark navy pleated skirt, has the correct length and thickness to match the other leg, and wears the same outfit as on the sheet: a strip of fishnet at the thigh, a black thigh-high stocking, and a black boot with gold zigzag armour, a gold-rimmed knee plate and a red ribbon. Keep the raised right leg and the hand on it unchanged, keep her upper body unchanged; the cape may be moved slightly aside so that the leg is clearly readable. The skirt covers her properly. She has exactly two legs, both clearly readable as a left and a right leg, in the same dim moonlight."
FACE = "only the FACE of the horned lilac-haired woman on the RIGHT. Now she looks vacant and sleepy; she must look quietly DETERMINED. Same profile, same head angle, still looking a little upward to the upper right, same hair, same horns. Her eye is properly open, with a clear bright violet iris, a sharp small highlight and a focused gaze fixed on something far away; the upper eyelid line is firm; her eyebrow is slightly lowered and straight with resolve; her lips are closed in a calm firm line. Still calm and cool, NOT angry, NOT shouting, NOT smiling, NOT sad. "
J = {"leg1": ("haruka", LEG + "folded flat on the floor in a relaxed half cross-legged pose, the knee pointing to the lower left and lying low near the floor, the shin and boot folded back toward the centre in front of her." + TAIL),
     "leg2": ("haruka", LEG + "stretched out long and relaxed on the floor toward the lower left corner, knee very slightly bent, the boot leaving the picture at the left edge, like a mirror of the lilac-haired woman's low leg on the right side." + TAIL),
     "face1": ("yoruka", FACE), "face2": ("yoruka", FACE + "The eye is about one and a half times as open as now, and a small warm reflection of the lamplight shines in it.")}
def draw(j):
    r, t = J[j]; x = generation.generate("keishou_" + j, E + t, out_path=H / f"{j}.png", prompts_dir=H / "sent", cwd=H, refs=[H / "k2m.png", H / f"ref_{r}.png"], transparent=False, force=True); print(j, x.status, x.detail[:200], flush=True)
with ThreadPoolExecutor(3) as ex: list(ex.map(draw, sys.argv[1:] or J))
