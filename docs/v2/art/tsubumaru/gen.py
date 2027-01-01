"""つぶまるの新カードの絵（進化前＝本物の動物、進化後＝人の姿）を Codex で描かせ、1024x1024 の WebP にする
python gen.py [名前 ...]（名前を書くと描き直す）／ python gen.py --finish"""
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image
sys.stdout.reconfigure(encoding="utf-8")
sys.path.insert(0, "C:/Dev/tools/codex_image"); import denoise, generation
H = Path(__file__).resolve().parent; C = H.parents[3] / "game/public/cards"
COMMON = "Square 1:1 full-bleed illustration for a collectible card game. The main subject is large, centred and fully readable at thumbnail size, with a complete painted background. No text, no letters, no logo, no watermark, no small white sparkle mark in the corner, no frame, no border. Clean smooth paint, NO film grain, NO noise.\n"
BASE = COMMON + "The attached images are existing cards of the same animal series: match their warm storybook digital painting style, soft outlines and bright natural colours, but not their subjects. The animal is a REAL animal body (not humanoid), with a charming expressive face.\nSubject: "
EVO = COMMON + "The attached images are existing 'evolved' cards of the same series, in which each animal appears as an anime-style person with animal ears: match that polished anime rendering. One adult character with correct anatomy and five fingers on each hand, modest everyday clothes.\nSubject: "
jobs = {
 "norinorisu": (BASE + "a cheerful red squirrel in the party mood, standing upright on a tree stump in a sunny forest clearing, its big fluffy tail raised high, shaking an acorn maraca in each front paw with its mouth open in a happy shout. Around it, a small rabbit, a hedgehog and a little bird bounce along to the rhythm, smaller and behind. A few colourful leaves fly in the air.", ["panda", "dog"]),
 "norinorisu_2": (EVO + "a bright, high-spirited young woman with squirrel ears and a huge fluffy chestnut tail, wavy reddish-brown hair in a side ponytail, wearing an orange and cream cheer-squad track jacket and shorts over leggings with sneakers, jumping with golden pom-poms in both hands and a big open smile, at an outdoor sports festival with colourful flags (blank, no letters) and a cheering crowd softly blurred behind.", ["panda_2", "dog_2"]),
 "gekiokojo": (BASE + "a small white stoat (ermine) with a black tail tip, absolutely FURIOUS: fur puffed up, tiny fangs bared, brows slanted, little puffs of steam from its ears, charging straight toward the viewer through deep snow and kicking up a big spray of snow, with a fierce red-orange glow of anger around it. Comical and cute rather than scary. Snowy mountain forest behind.", ["irakuma", "tsulion"]),
 "gekiokojo_2": (EVO + "an angry but cute young woman with small round white stoat ears and a slim white tail with a black tip, short fluffy snow-white hair, sharp amber eyes, puffed cheeks and a small fang, wearing an oversized white bomber jacket with black cuffs over a black top and dark trousers with boots, dashing forward with one clenched fist pulled back, comic anger puffs and a blazing red-orange aura behind her, snow bursting under her feet on a winter city street at dusk (no readable signs).", ["tsulion_2", "panda_2"]),
 "samishika": (BASE + "a gentle young deer with antlers standing in a quiet misty forest at dusk, big shining lonely eyes now brightening into a shy smile because two little round hamsters have come to keep it company: one hamster sits on its antlers and one on its back. Exactly two hamsters, looking like the hamster in the last attached image. Soft warm light through the trees.", ["panda", "dog", "hamuchan"]),
 "samishika_2": (EVO + "a shy, gentle young woman with deer ears and small antlers, long wavy light-brown hair with a few pale spots like a fawn, slightly teary big brown eyes and a relieved happy smile, wearing a loose beige knit cardigan over a long brown dress, sitting on a park bench in late autumn and holding two little round hamsters (exactly two, looking like the hamster in the last attached image) gently in her two cupped hands near her chest. Falling golden leaves, warm evening light.", ["dog_2", "panda_2", "hamuchan"]),
 "doyagi": (BASE + "a super SMUG white billy goat with curved horns and a little beard, chin raised, half-closed eyes and a proud sly grin, standing with its front hooves up on a rock at the top of a grassy alpine cliff like a boss. Two little round hamsters stand right beside its hooves as its proud sidekicks, puffing out their chests (exactly two, looking like the hamster in the last attached image). Blue sky, mountains, sun rays behind.", ["irakuma", "elephant", "hamuchan"]),
 "doyagi_2": (EVO + "a smug, self-confident young man with curved goat horns and goat ears, tousled white hair and a tiny chin beard, half-closed golden eyes and a proud sly grin, chin up, arms crossed, wearing an open dark green varsity jacket with cream sleeves over a white shirt, a gold chain and black trousers, standing on a rooftop at sunset with the city behind (no readable signs). Two little round hamsters in tiny sunglasses stand on his two shoulders as his sidekicks (exactly two, looking like the hamster in the last attached image).", ["ikirin_2", "tsulion_2", "hamuchan"]),
}
def draw(j, force):
    body, refs = jobs[j]
    for r in refs:
        if not (H / f"ref/{r}.png").exists(): Image.open(C / f"{r}.webp").convert("RGB").save(H / f"ref/{r}.png")
    r = generation.generate(j, body, out_path=H / f"raw/{j}.png", prompts_dir=H / "sent", cwd=H, refs=[H / f"ref/{x}.png" for x in refs], transparent=False, force=force)
    print(j, r.status, r.detail[:200], flush=True)
def finish(j):
    im = Image.open(H / f"raw/{j}.png").convert("RGB"); r = denoise.clean(im); im = (r[0] if isinstance(r, tuple) else r).convert("RGB"); s = min(im.size)
    im.crop(((im.width - s) // 2, (im.height - s) // 2, (im.width + s) // 2, (im.height + s) // 2)).resize((1024, 1024), Image.LANCZOS).save(C / f"{j}.webp", quality=90, method=6)
if __name__ == "__main__":
    a = sys.argv[1:]
    if "--finish" not in a:
        for r in {x for _, rs in jobs.values() for x in rs}:
            if not (H / f"ref/{r}.png").exists(): Image.open(C / f"{r}.webp").convert("RGB").save(H / f"ref/{r}.png")
        with ThreadPoolExecutor(3) as ex: list(ex.map(lambda j: draw(j, bool(a)), a or jobs))
    with ThreadPoolExecutor(3) as ex: list(ex.map(finish, sorted(p.stem for p in (H / "raw").glob("*.png"))))  # MOSS（moss.py）で描いて raw に置いた絵も仕上げる
