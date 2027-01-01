"""Ver 2.29 の着せ替え（プレイマット 12・リーダー枠 8・バナー 6）を Codex で描かせる: python gen_2_29.py [id ...]
マットは世界観の資料（work/game/worldbuilding/art/concept_spots）を場所の見本にする。仕上げは mats.py・frames.py・cut.py"""
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.stdout.reconfigure(encoding="utf-8")
sys.path.insert(0, "C:/Dev/tools/codex_image"); import generation
H = Path(__file__).resolve().parent; UI = H.parents[3] / "game/public/ui"
SPOT = Path("D:/Dev/work/game/worldbuilding/art/concept_spots")

MAT = """Wide 16:9 landscape illustration used as the PLAY MAT (table background) of a digital card game with a Japanese gold-and-lacquer fantasy look. Painterly anime background art, high quality, rich but restrained colour.
Composition rules (important, cards and two round character portraits sit on top of it): seen from slightly above, wide calm view. The centre 60% of the picture must be quiet, low-contrast and evenly lit (water, mist, open ground or sky haze) with no focal object. Put the interesting scenery along the left edge, right edge and top corners. Overall brightness dark to medium-dark, no pure white areas, no strong sparkles in the middle.
The distant city is only SUGGESTED: soft focus, hazy silhouettes and blurred small lights dissolving into mist, as if remembered. Only the nearest things at the edges are a little sharper.
No people, no animals, no cards, no text, no letters, no signs, no logo, no frame, no border, no UI. NO film grain, NO noise, clean smooth paint.
"""
# 1 回目（MAT）は暗く平らで街が見えなかったので、12 枚ともこの決まり（MAT2）で描き直した。ゲームの盤面では上から暗くなる
MAT2 = """Wide 16:9 landscape illustration used as the PLAY MAT (table background) of a digital card game with a Japanese gold-and-lacquer fantasy look. Painterly anime background art, high quality, rich but restrained colour.
Composition (cards and two round character portraits sit on top of it): a grand wide view. The city and scenery fill the WHOLE upper 40% of the picture from the left edge to the right edge, LARGE and clearly recognisable at a glance, and also run down the left and right edges. They are seen through soft haze with gently blurred edges (soft focus, like a memory), but their shapes and warm lights stay readable. The lower middle is calm and low-contrast with no focal object, yet it is a real surface with gentle visible form and soft light, not a flat empty colour.
Overall brightness medium-dark (a moonlit or twilight picture, not black), no pure white areas.
No people, no animals, no cards, no text, no letters, no signs, no logo, no frame, no border, no UI. NO film grain, NO noise, clean smooth paint.
The attached image shows the PLACE (its architecture and land shape): keep that identity, but recompose it by the rules above and change the time of day as written. Ignore any people in it.
Scene: """
WIDE = {
 "unjou": "blue hour just before dawn above the clouds. The great white castle with many slender spires on its floating rock, thin waterfalls falling from it, stands large at the upper right with small warm windows; smaller floating rocks with white towers at the upper left; a band of rose-gold light on the horizon behind them. Below is a wide sea of soft rolling clouds in slate blue and lavender with faint gold on their tops.",
 "matenrou": "night over a bay beside a technologically advanced FUTURE city. A long skyline of tall slim glass skyscrapers with blue-white and a little amber window light spans the top from the centre to the right edge, tallest at the upper right, an elevated railway curving over the water at the right, low dark hills with scattered lights at the left. No old buildings, no domes, no stone towers. Below is calm navy water with long soft blurred reflections of the lights.",
 "taiju": "dusk at a lake in a great forest. A gigantic ancient tree, as big as a mountain, with a whole city of balconies, little houses and warm lamps built into its trunk and roots, stands at the upper left; rope bridges lead to other giant trees across the top and at the right edge. Below is a calm deep green lake with low mist and soft warm reflections.",
 "shurou": "sunset over a grand Chinese-style capital. Layers of tiled palaces and towers spread across the top in glowing amber haze, needle-like mountains behind them, a vermilion pillar and eave with a tassel at the left edge, a tiled watchtower at the right edge. Below is a wide slow river under thin mist reflecting the muted amber and plum sky.",
 "yukiakari": "a deep winter night under a soft green and violet aurora. An old northern city of stone towers and golden onion domes with many warm little windows spans the top right to the centre behind a low stone bridge, snowy mountains at the upper left, snow-laden fir trees at the left and right edges. Below is a wide frozen river covered with snow in blue-grey twilight shade with gentle drifts and a faint aurora tint.",
 "hanagasumi": "early spring dawn in a Japanese city of canals, a Japanese Venice. Rows of tiled-roof wooden houses with warm windows and old stone embankments line both sides and continue across the top into pink haze, cherry trees in full bloom everywhere, small moored wooden boats, an arched bridge in the distance at the upper centre-right. Below is a wide canal whose dusky rose-lavender water is softly covered with drifting petals.",
 "kihou": "blue hour in a sacred highland. Many tall needle-shaped rock peaks with twisted pines, little temple halls with warm lamps on the tops and hanging bridges between them rise across the whole top out of the mist, thin waterfalls, one vermilion gate at the left edge. Below is a wide sea of softly rolling jade-blue mist with faint warm light.",
 "minasoko": "the deep sea at night. A large pale palace city with domes, arches and spires, its many windows glowing soft gold and aqua, spreads over the reef across the top right to the centre; smaller towers at the upper left; kelp and glowing coral at the left and right edges; soft slanting light from above. Below is a wide pale sandy sea floor with gentle ripples under clear teal-blue water.",
 "hinoyama": "dusk below a smoking volcano. The great volcano with thin glowing orange lava lines stands at the upper right; old dark stone towers, arches and terraces of a city with many small warm lamps spread from the centre to the right edge below it; dark tropical trees and waterfalls at the left edge. Below is a wide misty valley of dark treetops and warm maroon haze.",
}
NEW = MAT2.split("The attached image shows")[0] + "Scene: "
EXTRA = {
 "tourou": "a night festival in a hillside Japanese fox-shrine town. Hundreds of round paper lanterns (blank, no letters) hang in strings over tiled roofs and climb a long stone stairway with many small vermilion torii gates up the hill at the upper right; more old wooden houses with warm windows across the top to the left edge; silver pampas grass at the left and right edges; an indigo starry sky. Below is a wide old stone-paved plaza with a visible soft paving pattern and warm lantern glow.",
 "amaji": "a rainy night in an old downtown quarter under the elevated railway of a future city. Stacked small shops and apartments with pipes, stairs, awnings and blank glowing lamps in warm amber, teal and a little magenta fill both sides and continue across the top, the elevated railway crosses above, faint tall glass towers far behind in the rain haze. No readable signs. Below is a wide wet pavement with long soft colourful blurred reflections and a few puddle ripples.",
}
DESERT = MAT2.split("The attached image shows")[0] + "Scene: a moonlit desert night, natural and untouched, without ruins. Big wind-carved sandstone arches and cliffs at the upper left, an oasis town of pale tents and low clay houses with palm trees and many warm lamps at the upper right, a large pale moon and a soft milky way above. Below are smooth blue-violet sand dunes with clearly visible flowing ridges and soft ripples."
REF = "The first attached image shows the PLACE (its architecture and land shape): keep that identity, but recompose it freely by the rules above and change the time of day as written. Ignore any people in it. The second attached image is an existing play mat of the same game: match its darkness, calm centre and paint finish, not its subject.\nScene: "
ONLY = "The attached image is an existing play mat of the same game: match its darkness, calm centre and paint finish, not its subject.\nScene: "
mats = {
 "unjou": ("S01_empyreo_v1_clean", "before dawn above the clouds. A white castle with slender spires on a floating rock with thin waterfalls, hazy at the upper right; a few small floating rocks at the left edge; faint first gold light on the horizon. The middle is a wide soft sea of slate-blue and dusky lavender clouds."),
 "matenrou": ("S02_capital_bay_v3_clean", "night over a bay beside a technologically advanced FUTURE city. Tall slim glass skyscrapers with cool blue-white and a little amber window light at the right edge and upper right, an elevated railway curving along the right, low hills at the left edge. One very thin vertical line of light far away in the sky. No old buildings, no domes, no stone towers. The middle is dark calm navy water with faint blurred reflections."),
 "amaji": (None, "a rainy night in an old downtown alley under a tall elevated railway of a future city. Stacked small shops with pipes, awnings and blank softly glowing lamps in warm amber and a little teal at the left and right edges, the dark underside of the railway across the top, thin rain. No readable signs. The middle is a wide wet dark pavement with soft blurred reflections of the lights."),
 "minasoko": ("S06_undersea_capital_v1_clean", "the deep sea floor at night. A pale palace city with domes and arches glowing faintly through blue water at the upper right, dark kelp and dim coral at the left and right edges, soft slanting light from above. The middle is open dark teal-blue water above smooth sand."),
 "taiju": ("S07_forest_capital_v1_clean", "late dusk at a lake in a great forest. A gigantic ancient tree with a city of small balconies and warm lamps built into its trunk at the upper left, rope bridges and branches with leaves framing the right edge. The middle is calm dark green water under low mist."),
 "hanagasumi": ("S09_water_city_v1_clean", "early spring dawn in a Japanese city of canals. Cherry trees in full bloom over stone embankments, tiled-roof houses and moored small wooden boats at the left and right edges, a low bridge far away at the top in pink haze. The middle is a wide canal, its dusky rose-grey water softly covered with drifting petals, low contrast."),
 "shurou": ("S08b_dragon_capital_v1_clean", "sunset over a grand Chinese-style capital. Vermilion pillars and a hanging tassel of a high pavilion at the left edge, layered tiled towers and a palace far away at the upper right as hazy silhouettes, needle-like mountains on the horizon. The middle is a wide misty river valley in muted amber-brown and plum haze."),
 "yukiakari": ("S10_north_snowfield_v1_clean", "a deep winter night with a faint green aurora low in the sky. A stone-and-gold-dome old northern city with warm small windows at the upper right, snow-laden dark fir trees at the left and right edges. The middle is a wide frozen river under snow in dark blue-grey shade, never white."),
 "tourou": (None, "a night festival in a hillside Japanese fox-shrine town. A stone stairway lined with rows of round paper lanterns (blank, no letters) and small vermilion torii gates climbing at the upper right, silver pampas grass at the left edge and lower right corner, tiled roofs in haze. The middle is a wide dark open stone plaza in warm umber and indigo shade with a soft lantern glow."),
 "hinoyama": ("S11_volcano_land_v1_clean", "dusk below a smoking volcano. The volcano with a thin glowing orange lava line at the upper right, ruined dark stone towers and cliffs at the right edge, tropical dark foliage and black rock at the left edge. The middle is a wide low-contrast plain of dark ash and warm maroon mist."),
 "sakai": (None, "a moonlit desert at night, untouched natural desert without ruins. Wind-carved rock arches at the left edge, a small oasis with palm trees and a few tiny warm caravan tents at the lower right edge, a pale moon and the milky way in the upper right corner. The middle is smooth blue-violet sand dunes with very soft ripples."),
 "kihou": ("S13_sanctuary_v1_clean", "blue hour in a sacred highland. Tall needle-shaped rock peaks with twisted pines and a thin hanging bridge at the right edge and upper left, one small vermilion gate at the left edge. The middle is a wide sea of soft jade-grey mist over a hidden pool."),
}

FRAME = """Game UI asset for a Japanese fantasy digital card game (dark navy interface with thin gold lines, elegant and mature).
A circular PORTRAIT FRAME (a ring) seen straight from the front, perfectly round, centered, outer diameter about 92% of a square canvas.
The ring band is thin: its thickness is only about 7% of the diameter, so the hole in the middle is very large. Ornaments may stick out a little outside the ring but must NOT enter the hole more than slightly.
The INSIDE of the ring (the hole) must be completely EMPTY and fully TRANSPARENT, and the outside must be fully transparent too. Do not draw any character, face, glass, or fill inside the hole.
No text. No drop shadow, no outer glow haze. Clean painted rendering with crisp edges, flat even fills, NO grain, NO noise.
The attached image is an existing frame of the same set: match its ring size, ring thickness and rendering quality, but NOT its colours, pattern or ornaments.
Design of this variant: """
frames = {
 "suichiku": "'Jade bamboo': a ring made of polished deep green jade divided like bamboo joints with thin gold bands at each joint, a cluster of slender bamboo leaves at the upper left, and a small jade bead with a short gold tassel at the bottom.",
 "shiden": "'Violet lightning': a black-violet lacquer ring with a jagged lightning inlay in bright amethyst and silver running all around, sharp angular silver lightning-bolt ornaments at the upper right and the lower left, and an amethyst gem at the top.",
 "rikka": "'Snow crystal': a frosted silver-white ring with pale ice-blue enamel, a large delicate six-pointed snow crystal at the upper left, a smaller one beside it, and small icicle points along the bottom.",
 "hatou": "'Great wave': a deep ultramarine lacquer ring engraved with Japanese seigaiha wave scales in silver, a stylised curling wave with pearl-white foam at the lower left sweeping along the bottom, and three pearls at the upper right.",
 "karakuri": "'Clockwork': a gunmetal steel and brass mechanical ring with fine panel lines, rivets and thin cyan light lines, brass gears interlocking at the lower right, and a small round gauge-like lens at the top.",
 "kitsunebi": "'Fox fire': a vermilion lacquer ring with thin gold edges, a braided white-and-gold shrine rope wrapped along the lower part with two small folded white paper streamers, and pale blue-white ghostly flames at the upper left and right.",
 "hakuyoku": "'White wing': an ivory-white and pale gold ring with fine engraved feathers, one elegant layered white feathered wing on the left and one on the right, both hugging the OUTSIDE of the ring from the middle down to the bottom, and a small gold star ornament at the top.",
 "ryurin": "'Dragon scale': an antique gold ring covered by overlapping emerald-green dragon scales, a slim golden eastern dragon whose body coils around the lower half of the ring with its head at the lower right, and a red jewel at the top.",
}
ban = (H / "p/ban_common.txt").read_text(encoding="utf-8").strip() + "\nThe attached image shows existing banners of the same set: match their layout, darkness of the left half and finish, not their motifs.\n"
bans = {
 "ban3": 'Top: "Snow crystal": deep blue-grey winter night, large glittering ice crystals and drifting snow on the right, silver mist.\nMiddle: "Great wave": ultramarine darkness, a huge stylised curling wave with pearl foam on the right, thin gold-leaf cloud bands.\nBottom: "Fox fire": dark vermilion and black, a row of small torii gates fading into the dark on the right with pale blue ghostly flames floating.',
 "ban4": 'Top: "Clockwork": dark gunmetal, interlocking brass gears and thin cyan light lines on the right.\nMiddle: "White wing": dusky slate blue turning to pale gold, large layered white feathers sweeping in from the right with soft light, a few loose feathers.\nBottom: "Dragon scale": black-green darkness, overlapping emerald dragon scales edged with gold curving through the right half like a coiling body, thin gold clouds.',
}
jobs = {}
for n, (spot, scene) in mats.items():
    jobs["mat_" + n] = (MAT + (REF if spot else ONLY) + scene, ([SPOT / f"{spot}.png"] if spot else []) + [H / "raw/mat_hanaikada.png"], False)
for n, d in WIDE.items(): jobs["mat_" + n] = (MAT2 + d, [SPOT / f"{mats[n][0]}.png"], False)
jobs["mat_sakai"] = (DESERT, [], False)
for n, d in EXTRA.items(): jobs["mat_" + n] = (NEW + d, [], False)
for n, d in frames.items(): jobs["frame_" + n] = (FRAME + d, [UI / "frame_a.png"], True)
for n, d in bans.items(): jobs[n] = (ban + d, [H / "raw/ban1.png"], False)

if __name__ == "__main__":
    want = sys.argv[1:] or list(jobs)
    def one(j):
        body, refs, alpha = jobs[j]
        r = generation.generate(j, body, out_path=H / f"raw/{j}.png", prompts_dir=H / "sent", cwd=H, refs=refs, transparent=alpha, force=bool(sys.argv[1:]))
        print(j, r.status, r.detail[:200], flush=True)
    with ThreadPoolExecutor(3) as ex: list(ex.map(one, want))
