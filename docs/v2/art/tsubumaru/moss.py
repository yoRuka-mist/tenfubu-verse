"""手元の MOSS-Image で、つぶまるの新カードの絵の候補を作る: python moss.py [名前 ...]
候補は moss/<名前>/ に 4 枚ずつ。選んだ物を raw/<名前>.png に置いて gen.py --finish で仕上げる"""
import subprocess
import sys
from pathlib import Path

H = Path(__file__).resolve().parent
PY = r"D:\ComfyUI\ComfyUI\.venv\Scripts\python.exe"
BASE = ("Warm storybook digital painting for a collectible card game, soft clean outlines, bright natural colours, smooth shading, "
        "full-bleed square illustration with a complete painted background. No text, no watermark, no frame. ")
EVO = ("Polished modern anime illustration for a collectible card game, clean line art, soft cel shading, bright detailed eyes, full-bleed square "
       "illustration with a complete painted background. One adult character, waist-up to knee-up, large and centred, natural hands with five fingers, "
       "modest everyday clothes. No text, no signs, no watermark, no frame. ")
P = {
    "gekiokojo_2": EVO + "An angry but cute young woman with short fluffy snow-white hair, small round white stoat ears on top of her head and a slim white tail with a black tip, sharp amber eyes, puffed cheeks and a tiny fang, angry slanted eyebrows. She wears an oversized white bomber jacket with black cuffs over a black top and dark trousers, and dashes forward toward the viewer with one clenched fist. A blazing red-orange aura of anger behind her, little steam puffs, snow bursting around her, a snowy city street at dusk.",
    "samishika": BASE + "A real young brown deer with a natural animal body, large and centred, with small antlers and white spots, stands in a quiet misty forest at dusk, with big shining teary eyes and a shy happy smile. One tiny round orange-and-white hamster sits on top of its head between the antlers, and another tiny round hamster sits on its back. Only two hamsters. Soft golden light through the trees.",
    "samishika_2": EVO + "A shy gentle young woman with long wavy light-brown hair, brown deer ears and small antlers, big teary brown eyes and a relieved soft smile. She wears a loose beige knit cardigan over a long brown dress, sits on a wooden park bench in late autumn, and holds two tiny round orange-and-white hamsters in her cupped hands at her chest. Golden falling leaves, warm evening light.",
    "doyagi": BASE + "A real white billy goat with a natural animal body, large and centred, with big curved horns and a little beard, looks extremely smug: chin raised high, half-closed eyes, a proud sly grin. It stands on top of a rock on a grassy alpine cliff like a boss, blue sky, mountains and sun rays behind. Two tiny round orange-and-white hamsters stand upright on the rock beside its front hooves as proud sidekicks, puffing out their chests. Only two hamsters.",
    "doyagi_2": EVO + "A smug self-confident young man with tousled white hair, curved goat horns, goat ears and a tiny chin beard, half-closed golden eyes and a proud sly grin, chin up and arms crossed. He wears an open dark green varsity jacket with cream sleeves over a white shirt and a gold chain. One tiny round orange-and-white hamster sits on each of his shoulders. A city rooftop at sunset behind him.",
    "moukaeru": BASE + "A real green tree frog with a natural frog body, large and centred, looks tired and sleepy with half-closed eyes and a relieved little smile. It has had enough for today and is going home: on a wet country path at sunset, a small cloth bundle tied on its back, it looks toward the viewer and waves goodbye with one front foot. A warm little lily pond and rice fields behind, orange sunset sky, puddles reflecting the light.",
    "moukaeru_2": EVO + "A sleepy laid-back young woman with a messy green bob haircut and droopy half-closed golden eyes, wearing an oversized bright green hoodie with its frog-face hood with two round frog eyes pulled over her head, and a shoulder bag. She waves goodbye with one raised hand and a lazy relieved smile, going home early, on a riverside walkway at sunset, warm orange light.",
    # 設定画（つぶまる人型_三面図.png の正面）を見本に渡す
    "shintsubu": EVO + "The woman in the reference image, same face, same short brown bob hair with purple tips, same large purple ribbon bow on her head, green flower hair ornament, calm purple eyes, same brown kimono dress with purple frills, houndstooth obi and purple frilled apron, purple-tinted stockings and brown lace-up boots. New pose and new scene. She steps protectively in front of two tiny round orange-and-white hamsters, one arm spread wide to shield them, long kimono sleeve billowing, with a quiet serious look at the enemy outside the picture. White feathers swirl around her in the wind and three small round white long-tailed tit birds fly beside her. An autumn garden with red maple leaves and a wooden veranda behind, late afternoon light. No weapon.",
    "shintsubu_2": EVO + "The woman in the reference image, same face, same short brown bob hair with purple tips, same large purple ribbon bow on her head, green flower hair ornament, calm purple eyes, same brown kimono dress with purple frills, houndstooth obi and purple frilled apron, purple-tinted stockings and brown lace-up boots. New pose and new scene. She dashes forward toward the viewer at full speed, leaning in, one hand reaching ahead, kimono sleeves and ribbons streaming behind her, a confident gentle smile. A big flock of small round white long-tailed tit birds rushes along with her, trailing white feathers and glowing purple wind. An avenue of red maple trees with flying leaves, bright dynamic light. No weapon.",
}
REFS = {"shintsubu": ["ref/human_front.png"], "shintsubu_2": ["ref/human_front.png"]}
for n in sys.argv[1:] or P:
    out = H / "moss" / n
    out.mkdir(parents=True, exist_ok=True)
    subprocess.run([PY, "D:/Dev/tools/comfy_moss/run_moss.py", "--prompt", P[n], "--out", str(out), "--count", "4", "--width", "1152", "--height", "1152", *[x for r in REFS.get(n, []) for x in ("--ref", str(H / r))], *(["--charref"] if n in REFS else [])],
                   check=True, stdout=subprocess.DEVNULL)
    print(n, flush=True)
