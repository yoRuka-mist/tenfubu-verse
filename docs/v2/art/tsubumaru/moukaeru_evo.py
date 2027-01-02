"""モウカエルの進化後を Codex で描き直す（3 案）と、新つぶまるの進化前の髪飾りをバラにそろえる: python moukaeru_evo.py [名前 ...]"""
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image
sys.stdout.reconfigure(encoding="utf-8"); sys.path.insert(0, "C:/Dev/tools/codex_image"); import generation
H = Path(__file__).resolve().parent; M = H / "moukaeru_evo"; S = H / "shintsubu"
Image.open(S / "h1.png").convert("RGB").crop((620, 110, 860, 350)).resize((960, 960), Image.LANCZOS).save(S / "rose_ref.png")
WHO = ("Square 1:1 full-bleed illustration for a collectible card game, with a complete painted background. The attached images are existing 'evolved' cards of the same series, "
       "in which each animal appears as an anime-style person: match only their polished anime rendering (clean line art, soft cel shading, rich lighting), NOT their characters, clothes or poses.\n"
       "Character: one adult woman, the human form of a tree frog who has had enough for today and is going home. Messy moss-green bob haircut, droopy half-closed golden eyes, a lazy, relieved little smile. "
       "She wears an oversized fresh-green hoodie with its frog-face hood pulled up (two round frog eyes on top of the hood, cream-white inner lining and belly pocket, orange cuffs), loose dark-green knee-length shorts over black leggings, orange rubber rain boots, and a small beige cloth bundle tied with rope slung on her back.\n"
       "Scene: ")
END = ("\nHer face is large, clear and readable at thumbnail size. Correct anatomy, exactly two arms and two legs, each visible hand has five fingers with the thumb on the correct side. Layered greens with warm orange rim light, so the hoodie is not one flat green. "
       "No text, no letters, no signs, no logo, no watermark, no sparkle mark in the corner, no frame. Clean smooth paint, NO film grain, NO noise.")
R = [H / f"ref/{x}.png" for x in ("panda_2", "dog_2", "tsulion_2")]
J = {
 "m1": (WHO + "a big effortless frog leap toward home. Low camera angle from the puddle: she springs over a wide rain puddle on a country path between rice fields, knees tucked up like a frog, one hand lazily waving goodbye to the viewer, the other arm trailing behind, hoodie and bundle flying up, a crown of water splashing below and glittering drops in the air. Three tiny green tree frogs hop along with her. Dramatic orange and violet sunset sky behind." + END, M, R),
 "m2": (WHO + "her ride home. She lounges on one giant lily pad gliding quickly across a lotus pond like a small boat, half lying on her side with her cheek propped on one hand, the other hand giving a small lazy wave to the viewer. The pad cuts a curved bright wake through the water, pink lotus flowers and reeds in the foreground, two tiny green tree frogs sit dozing beside her. Seen from slightly above, golden sunset reflected on the water." + END, M, R),
 "m3": (WHO + "already leaving. She walks away from the viewer along a wet path between golden rice fields and turns her upper body and face back over her shoulder, one hand raised in a lazy wave, the other holding a huge lotus leaf over her shoulder as an umbrella with water drops sliding off it. Waist-up to knee-up, strong diagonal composition, face close and large. Three tiny green tree frogs follow her on the path. Low sunset sun shines through the leaf and makes it glow." + END, M, R),
 "a1r": ("Edit the FIRST attached image, a finished illustration. Change ONLY the small hair ornament on the side of her hair (right side of the picture, just under the purple ribbon) and keep absolutely everything else identical: same face, hair, outfit, pose, hamsters, leaves, background, framing, colours and light.\n"
         "Now the ornament is a flat flower with a purple tassel. Remove the flower and the tassel completely and replace them with the ornament shown in the SECOND attached image: a dark grey-green fabric ROSE with layered spiral petals, and two short flat brown ribbon tabs with thin gold edges hanging below it. Same position and about the same size as the old flower, turned to follow the angle of her head, lit by the same warm sunset light. Hair strands are painted naturally where the tassel was. "
         "Line art and shading match the rest. No text, no grain, no noise. Square 1:1.", S, [S / "a1.png", S / "rose_ref.png"]),
}
def draw(j):
    b, d, refs = J[j]
    r = generation.generate(j, b, out_path=d / f"{j}.png", prompts_dir=d / "sent", cwd=d, refs=refs, transparent=False, force=True); print(j, r.status, r.detail[:200], flush=True)
with ThreadPoolExecutor(3) as ex: list(ex.map(draw, sys.argv[1:] or ["a1r", "m1", "m2", "m3"]))
