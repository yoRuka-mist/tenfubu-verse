"""別 ver の部分の直し（縁側の右手・石段の太もものリボンの左右・アップの胸の刺繍）: python shintsubu_alt_fix.py [名前...]"""
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.stdout.reconfigure(encoding="utf-8"); sys.path.insert(0, "C:/Dev/tools/codex_image"); import generation
H = Path(__file__).resolve().parent / "shintsubu_alt"
K = "Edit the attached finished illustration. Change ONLY the part described below and keep absolutely everything else identical: same face, hair, outfit, animals, background, framing, colours and light.\n"
T = "\nLine art, skin tone and soft shading match the rest. No text, no grain, no noise. Square 1:1, same framing."
HAND = K + "The part: her raised RIGHT hand that holds the small hamster at the left. Its fingers overlap so they cannot be counted and the wrist is bent too sharply. Redraw this hand, palm up like a shallow cup, the hamster sitting in the palm at the same place and size, the wrist bending gently and naturally into the frilled cuff. "
J = {"a1t1": ("a1", HAND + "All four fingers are clearly separated side by side, of natural length, pointing to the left and curling slightly upward, the little finger nearest to the viewer; the tip of the thumb shows behind the hamster on the far side of the palm." + T),
 "a1t2": ("a1", HAND + "The hand is relaxed: four slender fingers of natural, equal proportions fan out slightly toward the left so each one is visible and countable, little finger nearest to the viewer, thumb on the far side just visible behind the hamster's back." + T),
 "a2t1": ("a2", K + "The part: the thin dark ribbon band with a small bow around her thigh. Now it is on the leg at the RIGHT of the picture. Remove it from that leg completely (plain mauve tights there), and put the same thin band with a small bow on the OTHER thigh, the leg at the LEFT of the picture, just below the skirt frill, bow on its outer left side. Do not change the skirt length, the legs or the boots." + T),
 "b2t1": ("b2", K + "The part: the faint cherry-blossom embroidery on the brown cloth at the bottom right of the picture, below the small grey-purple chest bow. Remove the embroidery completely so that the cloth is plain russet-brown with the same folds and shading." + T)}
def draw(j):
    s, p = J[j]; r = generation.generate("shintsubu_alt_" + j, p, out_path=H / f"{j}.png", prompts_dir=H / "sent", cwd=H, refs=[H / f"{s}.png"], transparent=False, force=True); print(j, r.status, r.detail[:200], flush=True)
with ThreadPoolExecutor(3) as ex: list(ex.map(draw, sys.argv[1:] or J))
