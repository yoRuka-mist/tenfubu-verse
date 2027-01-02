"""つぶまる青の進化前（a1）の、両手だけを直させる: python ao_hand.py [h1 h2]"""
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.stdout.reconfigure(encoding="utf-8"); sys.path.insert(0, "C:/Dev/tools/codex_image"); import generation
H = Path(__file__).resolve().parent / "ao"
C = """Edit the attached finished illustration. Change ONLY the character's two hands and keep absolutely everything else identical: same face, hair, outfit, sleeves, bird, hamster, helmet, lanterns, snow, background, framing, colours and light.
1) The hand at the far LEFT of the picture is her RIGHT hand on her outstretched right arm. Its thumb is wrongly at the bottom. Redraw it as an anatomically correct RIGHT hand: {h}
2) The raised hand at the RIGHT of the picture is her LEFT hand, palm turned up, holding the swirl of light. It shows only three fingers. Redraw it so that four slender, gently curved fingers pointing to the upper right are clearly visible one behind another, with the tip of the thumb showing on the far side of the palm.
Both hands the same size and position as now, exactly five fingers each, natural lengths, soft shading and line art matching the rest. No text, no grain, no noise. Square 1:1."""
J = {"h1": C.format(h="the open palm faces the viewer, the four fingers point to the left and slightly fan out, and the thumb is on the UPPER side of the hand, pointing up."),
     "h2": C.format(h="the BACK of the hand faces the viewer, relaxed and graceful, the four fingers point to the lower left, and the thumb is on the LOWER side, close to her skirt, partly hidden behind the hand.")}
def draw(j):
    r = generation.generate("ao_" + j, J[j], out_path=H / f"{j}.png", prompts_dir=H / "sent", cwd=H, refs=[H / "a1.png"], transparent=False, force=True); print(j, r.status, r.detail[:200], flush=True)
with ThreadPoolExecutor(2) as ex: list(ex.map(draw, sys.argv[1:] or J))
