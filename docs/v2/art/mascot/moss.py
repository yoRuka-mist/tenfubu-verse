"""クラス共通のマスコット枠の案を MOSS-Image で描く: python moss.py [名前 ...]（moss/<名前>/ に 3 枚ずつ・描いてある物は飛ばす）"""
import subprocess, sys
from pathlib import Path
H = Path(__file__).resolve().parent
PY = r"D:\ComfyUI\ComfyUI\.venv\Scripts\python.exe"
B = ("Warm storybook digital painting for a collectible card game, soft clean outlines, smooth shading, one cute small mascot creature large and centred, "
     "full-bleed square illustration with a complete painted background. No people. No text, no letters, no watermark, no frame. ")
N = B + "Night scene in an old Japanese town, deep indigo and violet colours with soft glowing light, spooky but adorable. "
P = {
    "hitodama": N + "A tiny round will-o'-the-wisp ghost: a pale blue-violet flame-shaped body like a soft mochi, two small black bean eyes, blushing cheeks and a tiny open smile, two stubby flame hands. It floats above a mossy stone lantern, lighting the dark path, little sparks around it.",
    "honeinu": N + "A tiny puppy skeleton made only of clean rounded white cartoon bones, oversized round skull head with floppy bone ears, small violet lights glowing in the eye sockets, a red cord collar with a little bell. It happily wags its bone tail and holds a bone in its mouth, standing in a moonlit graveyard with spider lilies.",
    "kyonshi": N + "A tiny chubby zombie hamster dressed as a jiangshi: pale grey-lavender fur, a small dark blue round hat, a long-sleeved dark blue robe, a blank yellow paper strip hanging over its forehead, sleepy round eyes and one tiny fang. It hops forward with both short arms stretched straight out, in a moonlit alley with red lanterns.",
    "chochin": N + "A small round red paper lantern monster with one big friendly round eye, a wide mouth in a horizontal tear of the paper with a cute pink tongue sticking out, warm orange light shining from inside, two little paper hands. It hangs from a wooden eave and swings cheerfully, with fireflies around it.",
    "karakasa": N + "A cute one-legged umbrella monster: a closed purple oiled-paper Japanese umbrella as its body, one big round shiny eye, a small smiling mouth with a pink tongue, one single leg wearing a wooden geta sandal. It hops in a puddle in soft night rain, splashes and glowing ripples.",
    "nekomata": N + "A small fluffy black kitten monster with exactly two tails, each tail tip burning with a small blue-violet flame, big round golden eyes, a red cord with a little bell on its neck. It sits on a tiled temple roof and looks back at the viewer, in front of a huge full moon.",
    "komori": N + "A tiny round fluffy dark purple baby bat with big ears, huge shiny eyes, one small fang and little wings, hanging on to a crescent-shaped paper charm string, flying out from a big yellow moon with a mischievous grin.",
    "nurikabe": N + "A small chubby square stone wall spirit, light grey plaster body like a block of tofu with small moss patches, two tiny sleepy eyes, short stubby arms and legs, standing in the middle of a narrow night street with both arms spread to block the way, trying its best to look strong.",
    "hinoko": B + "A tiny round fluffy chick whose tail and head feathers are small orange flames, angry determined eyebrows, wearing a little red headband, throwing a punch with one tiny wing, sparks flying, in a dojo yard at sunset with warm red and orange light.",
    "yukiusagi": B + "A tiny snow bunny made of smooth packed snow, two green leaves as its ears and two round red berries as its eyes, a small light-blue scarf, sitting on a snowy veranda in front of a frozen blue garden, glittering ice crystals in the air, soft pale blue light.",
    "kagegitsune": B + "A tiny fox made of soft black shadow with glowing cyan eyes and a smoky tail that dissolves into wisps, a small white fox mask tilted on its head, sneaking along a rooftop in a neon-lit misty night, cool teal and magenta light.",
    "mameshiba": B + "A tiny round shiba puppy wearing a small paper samurai helmet folded from plain newspaper-coloured paper and holding a small wooden stick in its mouth like a sword, charging forward bravely across a grassy field, cherry petals in the wind, bright morning light.",
}
for n in sys.argv[1:] or P:
    out = H / "moss" / n
    if len(list(out.glob("*.png"))) >= 3: continue
    out.mkdir(parents=True, exist_ok=True)
    subprocess.run([PY, "D:/Dev/tools/comfy_moss/run_moss.py", "--prompt", P[n], "--out", str(out), "--count", "3", "--width", "1152", "--height", "1152"], check=True, stdout=subprocess.DEVNULL)
    print(n, flush=True)
