# カードの絵から、アイコン（192px の丸の元になる正方形）と一覧の表を作る: python icons.py <cards.json>
import json, sys
from pathlib import Path
from PIL import Image
H = Path(__file__).resolve().parent; G = H.parents[3] / "game"
faces = json.load(open(H / "card_faces.json", encoding="utf-8")); cards = json.load(open(sys.argv[1], encoding="utf-8"))
out = G / "public/ui/icon"; out.mkdir(parents=True, exist_ok=True); rows = []; total = 0
for path, f in faces.items():
    card = next(c for c in cards if c["type"] == "FOLLOWER" and (c.get("img") or "").split("?")[0] == path)
    im = Image.open(G / "public" / path.lstrip("/")).convert("RGB"); w, h = im.size
    x, y, r = f["cx"] * w, f["cy"] * h, f["r"] * w
    p = out / f"{card['id']}.webp"; im.resize((192, 192), Image.LANCZOS, box=(x - r, y - r, x + r, y + r)).save(p, quality=86, method=6)
    total += p.stat().st_size; rows.append((card["id"], card["name"]))
ts = "// アイコンに選べるカードの顔（docs/v2/art/customize/icons.py が作る。直接書き換えない）\nexport const CARD_ICONS: readonly (readonly [id: string, name: string])[] = [\n"
ts += "".join(f"    ['{i}', '{n}'],\n" for i, n in rows) + "];\n"
(G / "src/core/cardIcons.ts").write_text(ts, encoding="utf-8", newline="\n"); print(len(rows), "icons", total // 1024, "KB")
