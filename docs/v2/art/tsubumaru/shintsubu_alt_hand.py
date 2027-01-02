"""別 ver C（b1・月夜の屋根）の、袖に隠れていた右手を見せる: python shintsubu_alt_hand.py [名前...]"""
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.stdout.reconfigure(encoding="utf-8"); sys.path.insert(0, "C:/Dev/tools/codex_image"); import generation
H = Path(__file__).resolve().parent / "shintsubu_alt"
K = """Edit the attached finished illustration. Keep everything else identical: same face, hair, ribbon, rose ornament, outfit, back bow, two hamsters, skirt, legs, moon, buildings, roof, colours, light and framing.
The problem: she sweeps her outstretched arm toward the LEFT edge of the picture, but the wide sleeve opening looks empty and no hand is visible. This is her RIGHT arm, stretched out to her right side. Show her RIGHT HAND. """
T = """ The hand must be connected naturally to the arm inside the sleeve: shoulder, elbow, forearm, wrist and hand lie on one believable line, and the hand is in proportion to her face (hand length about the same as from her chin to her brow). Correct anatomy: exactly four fingers and one thumb, natural equal lengths; the palm faces down and slightly forward, so the THUMB is on the side nearest to the viewer and the back of the hand faces up. Bare skin, no glove. Cool moonlight on the skin, clean line art and soft shading like her face. A few red maple leaves may pass near the hand but must not hide the fingers. No text, no grain, no noise. Square 1:1."""
J = {"c1": K + "The wind pushes the frilled purple cuff back along her forearm, so the whole hand and a little of the wrist come out of the sleeve opening, fully inside the frame, fingers together in an elegant sweeping gesture pointing to the left, as if commanding the whirlwind of leaves." + T,
     "c2": K + "The hand comes out of the sleeve opening with the fingers relaxed and slightly spread, like a dancer's hand at the end of a wide sweep; the wide sleeve hangs and billows BELOW the forearm, and its frilled cuff edge surrounds the wrist. The whole hand is fully inside the frame with a small gap to the left edge." + T,
     "c3": K + "Only the front half of the hand peeks out: four fingers and the thumb tip emerge from the purple frilled cuff, pointing to the left, the back of the hand still covered by the frill. The cuff is a little shorter than now so that the fingers are fully inside the frame." + T}
def draw(j):
    r = generation.generate("shintsubu_alt_" + j, J[j], out_path=H / f"{j}.png", prompts_dir=H / "sent", cwd=H, refs=[H / "b1.png"], transparent=False, force=True); print(j, r.status, r.detail[:200], flush=True)
with ThreadPoolExecutor(3) as ex: list(ex.map(draw, sys.argv[1:] or J))
