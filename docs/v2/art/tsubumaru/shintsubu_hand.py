"""進化後（b2）の、前に伸ばした左手だけを直させる（親指が逆側に付いていたため）: python shintsubu_hand.py"""
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.stdout.reconfigure(encoding="utf-8"); sys.path.insert(0, "C:/Dev/tools/codex_image"); import generation
H = Path(__file__).resolve().parent / "shintsubu"
C = """Edit the attached finished illustration. Change ONLY the large foreground hand at the lower right (the character's outstretched LEFT hand) and keep absolutely everything else identical: same face, hair, outfit, hamster, three white birds, leaves, background, framing, colours and light.
The problem: it is drawn as a right hand, its thumb is on the lower-left side. It is attached to her LEFT arm, so redraw it as an anatomically correct LEFT hand. """
T = """ Exactly five fingers with natural lengths, correct foreshortening, soft shading and line art matching the rest. No text, no grain, no noise. Square 1:1."""
J = {"h1": C + "She reaches toward the viewer with the open palm facing the viewer: the four fingers spread upward and to the right, and the shorter, thicker thumb is on the LEFT side of the hand pointing up-left toward her chest and face. Nothing finger-like at the bottom of the palm, only the heel of the hand and the wrist going into the purple frilled cuff." + T,
     "h2": C + "She gives the signal to charge: the hand points forward past the viewer with the index finger extended toward the lower right, the thumb on the upper side, and the other three fingers curled in, seen from the back of the hand / thumb side." + T}
def draw(j):
    r = generation.generate("shintsubu_" + j, J[j], out_path=H / f"{j}.png", prompts_dir=H / "sent", cwd=H, refs=[H / "b2.png"], transparent=False, force=True); print(j, r.status, r.detail[:200], flush=True)
with ThreadPoolExecutor(2) as ex: list(ex.map(draw, sys.argv[1:] or J))
