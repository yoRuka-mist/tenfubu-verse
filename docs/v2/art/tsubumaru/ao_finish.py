"""仕上げ: つぶまる紺（進化前 c1＝構図を変えて描き直した物。前は h2。t4 の左手を重ねる・進化後 b2 に e1 の封筒を重ねる）→ 色ムラ取り → 1024 の WebP、並べた絵、きせかえのアイコン（茶・青）"""
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter
sys.stdout.reconfigure(encoding="utf-8"); sys.path.insert(0, "C:/Dev/tools/codex_image"); import denoise
H = Path(__file__).resolve().parent; A = H / "ao"; G = H.parents[3] / "game"; C = G / "public/cards"
def clean(a, name):  # moukaeru_evo_finish.py と同じ: 平らな所だけならし、線や葉は元のまま
    x = np.asarray(a); s = np.asarray(denoise.clean(a, "normal").convert("RGB")).astype(float); d = np.abs(s - x).max(2)
    k = np.clip((14 - d) / 8, 0, 1); k = np.asarray(Image.fromarray((k * 255).astype("uint8")).filter(ImageFilter.MinFilter(5)).filter(ImageFilter.GaussianBlur(3)), float)[..., None] / 255
    b = Image.fromarray((s * k + x * (1 - k)).round().astype("uint8"))
    f = lambda m: (denoise.mottle(np.asarray(m)), denoise.grain(np.asarray(m))); print(name, "色ムラ %.2f / 粒 %.2f → 色ムラ %.2f / 粒 %.2f" % (f(a) + f(b))); return b
def patch(base, fix, box):  # 直した所（box の中）だけを元の絵に重ねる。縁はぼかす
    a = Image.open(A / f"{base}.png").convert("RGB"); b = Image.open(A / f"{fix}.png").convert("RGB").resize(a.size, Image.LANCZOS); m = Image.new("L", a.size, 0); m.paste(255, box); m = m.filter(ImageFilter.GaussianBlur(7))
    a.paste(b, (0, 0), m); a.save(A / f"{base}{fix}.png")
patch("c1", "t4", (612, 525, 800, 725)); patch("b2", "e1", (-40, 640, 640, 1150))
pair = Image.new("RGB", (2048, 1024)); z = Image.new("RGB", (1600, 1600))
for i, (src, name, box) in enumerate([("c1t4", "tsubumaru_ao", (530, 220, 810, 500)), ("b2e1", "tsubumaru_ao_2", (460, 110, 740, 390))]):
    a = Image.open(A / f"{src}.png").convert("RGB"); b = clean(a, name); w = b.resize((1024, 1024), Image.LANCZOS); w.save(C / f"{name}.webp", quality=90, method=6); pair.paste(w, (1024 * i, 0))
    for j, v in enumerate((a, b)): z.paste(v.crop(box).resize((800, 800), Image.LANCZOS), (800 * j, 800 * i))
pair.save(A / "pair.jpg", quality=92); z.save(A / "zoom_cmp.jpg", quality=92)
for n in ("shintsubu", "shintsubu_2"): (C / f"{n}.webp").write_bytes((H / f"shintsubu/done/{n}.webp").read_bytes())
F = H.parent / "customize/card_faces.json"; faces = json.loads(F.read_text(encoding="utf-8"))
faces["/cards/shintsubu.webp"] = {"name": "つぶまる茶", "cx": 0.52, "cy": 0.19, "r": 0.14, "px": 287}
faces["/cards/tsubumaru_ao.webp"] = {"name": "つぶまる紺", "cx": 0.555, "cy": 0.25, "r": 0.155, "px": 317}
F.write_text(json.dumps(faces, ensure_ascii=False, indent=1), encoding="utf-8", newline="\n")
