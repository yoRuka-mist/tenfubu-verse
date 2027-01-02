"""刹那の進化後・3 回目（2027-01-02 ユーザー: 身長 155cm くらい・構図は②のまま変えなくていい・ショートパンツを履いている）。塗りは 2 回目の綺麗めのまま"""
import re, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.stdout.reconfigure(encoding="utf-8"); sys.path.insert(0, "C:/Dev/tools/codex_image"); import generation
H = Path(__file__).resolve().parent; C = re.search(r'C = """(.*?)"""', (H / "draw2.py").read_text(encoding="utf-8"), re.S).group(1)
A = C[:C.index("IMPORTANT, her age")]; W = C[C.index("The SECOND attached"):C.index("Her personality")]
B = """IMPORTANT, her build: she is a young teenage girl, about 155 cm tall, slim and slight: narrow shoulders, straight slender figure, flat chest, thin arms and slim straight legs, about six and a half heads tall, a young face with clear eyes. The sheet makes her look too grown-up and too full-figured; do NOT copy that body. But she is NOT a small child either: no oversized head, no toddler proportions. The weapon is about as long as she is tall. This is a wholesome heroic action picture: she is fully and modestly dressed, the kimono is worn properly closed up to the scarf with both shoulders covered by white cloth. Below the black corset belt she wears a white-to-purple peplum with gold and red trim, a dark navy pleated skirt and, clearly visible under it, dark navy SHORT PANTS, then plain opaque black tights and black high boots with gold armour. No bare skin on her legs.
"""
S = """Her personality: calm and cool-headed, quiet and precise.
The THIRD attached image is the approved composition. Keep this composition: the same framing from head to just above the knees, the same back-half-turned stance with the upper body twisted, the same diagonal line of the polearm from her hands at the left down to the big blade in the lower right foreground, the same ink crescent sweeping from the upper left around her to the blade, the same large moon at the upper right and the same wide misty sky. Change only the painting quality (as described above), her build, the covered shoulder and the clothing of the legs.
Scene: the instant AFTER one perfect cut. She looks back over her shoulder with a calm, clear sidelong glance, as if the matter is already finished. The path of the cut hangs in the air as ONE enormous crescent of black brushed INK with dry-brush streaks and a thin violet edge. Her long ponytail, sleeves and scarf tails follow the turn in one clean curve. Exactly two arms, five fingers on each hand, both hands grip the shaft naturally, exactly two legs. The camera is level with her chest. """
J = {"u1": "", "u2": "Brighter, more luminous moonlight and a pale blue-violet sky. ", "u3": "Her face is a little larger and nearer to the viewer, and the blade in the foreground is bigger with stronger perspective. "}
def draw(j):
    x = generation.generate("setsuna_" + j, A + B + W + S + J[j], out_path=H / f"{j}.png", prompts_dir=H / "sent", cwd=H, refs=[H / "ref_sheet_top.png", H / "ref_weapon.png", H / "s2.png"], transparent=False, force=True); print(j, x.status, x.detail[:200], flush=True)
with ThreadPoolExecutor(3) as ex: list(ex.map(draw, sys.argv[1:] or J))
