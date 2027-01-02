"""つぶまる紺の部分直し（進化前 c1 の左手の親指・進化後 b2 の封筒の形）: python ao_fix.py [t1 t2 e1 e2]"""
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.stdout.reconfigure(encoding="utf-8"); sys.path.insert(0, "C:/Dev/tools/codex_image"); import generation
H = Path(__file__).resolve().parent / "ao"
K = "Edit the attached finished illustration. Keep absolutely everything else pixel-identical: same face, hair, outfit, sleeves, animals, background, framing, colours and light. "
E = " Soft shading and line art matching the rest. No text, no letters, no grain, no noise. Square 1:1."
T = K + "Change ONLY her LEFT hand, the hand in the middle of the picture that grips the dark umbrella handle. At the moment its thumb cannot be seen, so the hand looks wrong. Redraw it as an anatomically correct LEFT hand holding the pole in a relaxed natural fist, same size, position and wrist as now: {t} Exactly one thumb and four fingers, natural lengths, slender, neat short nails. The umbrella handle stays one straight pole passing through the fist." + E
V = K + "Change ONLY the white envelope in the lower left foreground and the fingertips touching it. At the moment the envelope is a distorted skewed diamond. Redraw it as a plain real paper envelope that reads at once as a true RECTANGLE: a flat landscape rectangle about 1.6 times as wide as tall, opposite edges parallel and equally long, four clean right-angle corners, seen almost straight from the front with only a very slight tilt of about {d} degrees and almost no perspective distortion. Its closed triangular flap is symmetrical: the two flap lines run from the two top corners and meet at a point on the centre line, a little above the middle. Blank white paper, soft pale blue shadow, a thin paper edge. She holds it by the middle of its top edge: {g} About the same overall size as now, fully inside the picture, not cut off by the border. Where the old envelope covered the skirt, continue the striped skirt, frills and snow naturally." + E
J = {"t1": T.format(t="the four fingers wrap around the pole from the right and their tips show on the left side, and the THUMB is clearly visible at the top of the fist, crossing diagonally over the front of the pole above the index finger and pointing to the upper left."),
     "t2": T.format(t="the back of the hand faces the viewer on the right of the pole, the four fingers curl around behind the pole, and the THUMB is clearly visible lying upward along the near side of the pole at the top of the fist, its nail showing."),
     "e1": V.format(d=6, g="her thumb is on the front of the paper and her index and middle fingers are behind it, an anatomically correct right hand."),
     "e2": V.format(d=10, g="keep the hand as it is now, pinching the top edge between the thumb and the index finger, an anatomically correct right hand.")}
# 3 回目: t1 は人差し指が短く見えた。4 本の指の長さと見え方をそろえる
F = "The four fingers are stacked one below another on the pole like a natural fist seen from the back of the hand: index finger on top, then middle, ring and little finger, ALL FOUR clearly visible with the SAME visible length and thickness from the knuckle to the bend (the little finger only slightly shorter); the INDEX finger is a full long finger with its knuckle and two joints visible, wrapped fully around the front of the pole, NOT a short stub and NOT hidden by the thumb. "
J["t3"] = T.format(t=F + "The thumb rests on the far side of the pole, only its tip showing just above the index finger, without covering it.")
J["t4"] = T.format(t=F + "The thumb points up along the right side of the pole above the index finger, fully visible with its nail, not covering any finger.")
def draw(j):
    r = generation.generate("ao_" + j, J[j], out_path=H / f"{j}.png", prompts_dir=H / "sent", cwd=H, refs=[H / ("c1.png" if j[0] == "t" else "b2.png")], transparent=False, force=True); print(j, r.status, r.detail[:200], flush=True)
with ThreadPoolExecutor(3) as ex: list(ex.map(draw, sys.argv[1:] or J))
