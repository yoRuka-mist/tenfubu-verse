"""新つぶまる【仮】の絵を Codex に描かせる（見本は茶色の和服の三面図だけ）: python shintsubu.py a1 a2 b1 b2"""
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image
sys.stdout.reconfigure(encoding="utf-8"); sys.path.insert(0, "C:/Dev/tools/codex_image"); import generation
H = Path(__file__).resolve().parent / "shintsubu"; R = H / "sheet.png"
if not R.exists(): Image.open("D:/Dev/assets/天下布舞 素材/つぶまるデッキ/つぶまる人型_三面図.png").convert("RGB").resize((1376, 768), Image.LANCZOS).save(R)
C = """Square 1:1 full-bleed finished illustration for a Japanese collectible card game, polished anime rendering with clean line art and soft painterly shading. Keep the colours gentle and atmospheric, with the scene's light falling on the character, NOT over-saturated and NOT with hard thick black outlines. No text, no letters, no logo, no watermark, no small white sparkle mark, no frame. Smooth even paint, NO film grain, NO noise, NO blotchy colour.
The attached image is the official character sheet of ONE adult woman. Keep her design exactly: brown bob hair that fades to purple at the tips, a large dark purple ribbon on top of her head, calm purple eyes, a russet-brown kimono-style short dress with long wide sleeves and purple frilled cuffs, a houndstooth obi belt, a dark purple frilled apron, a big patterned purple bow at her back with houndstooth ribbon tails, purple-tinted tights, a thigh ribbon, brown lace-up boots with purple ribbons. Do not change or simplify the outfit. No weapon. Correct anatomy, five fingers on each hand. She is fully and modestly dressed.
Her personality: quiet and composed on the outside, but she adores tiny animals and will always stand up for them.
Scene: """
A = C + "An old Japanese teahouse street in late autumn at dusk, warm lantern light, a sudden strong wind blowing maple and ginkgo leaves. She is down on one knee, turned three-quarters, spreading one wide sleeve like a shield around exactly two tiny round orange-and-white hamsters that huddle at her knee, while she looks back over her shoulder straight at the viewer with a quiet, firm, protective glare. Full figure from head to boots visible, seen from slightly above. "
B = C + "Dynamic close, low camera angle, waist-up: she dashes straight toward the viewer with a determined smile, hair, ribbon and sleeves streaming behind her, one hand reaching forward past the camera as if giving the signal to charge. Exactly three small fluffy white long-tailed tits (shima-enaga, round snow-white birds with tiny black eyes and a long black tail) burst forward together with her, leaving soft trails of light. One tiny orange-and-white hamster holds on to her shoulder, excited. Background: the evening sky and teahouse roofs rushing past with swirling autumn leaves, golden and violet light. "
J = {"a1": A, "a2": A + "Composition: she is placed slightly left, the wind comes from the right.", "b1": B, "b2": B + "Composition: strong diagonal tilt, her reaching hand is large in the lower right foreground."}
def draw(j):
    r = generation.generate("shintsubu_" + j, J[j], out_path=H / f"{j}.png", prompts_dir=H / "sent", cwd=H, refs=[R], transparent=False, force=True); print(j, r.status, r.detail[:200], flush=True)
with ThreadPoolExecutor(3) as ex: list(ex.map(draw, sys.argv[1:] or J))
