"""つぶまる茶の別 ver から、スリーブ（3:4 の縦長）を切り出す: python sleeves.py。x は切り出す左端（幅 1 に対する割合。幅は 0.75）"""
from pathlib import Path
from PIL import Image
H = Path(__file__).resolve().parent; D = H / "shintsubu_alt/done"; O = H.parents[3] / "game/public/sleeves"
S = {"a1": ("tsubu_engawa", 0.14), "a2": ("tsubu_ishidan", 0.235), "b2": ("tsubu_nirami", 0.17)}
v = Image.new("RGB", (3 * 768, 1024))
for i, (src, (name, x)) in enumerate(S.items()):
    m = Image.open(D / f"{src}.webp").convert("RGB"); l = round(x * 1024); m = m.crop((l, 0, l + 768, 1024)); m.save(O / f"{name}.webp", quality=90, method=6); v.paste(m, (i * 768, 0)); print(name, (O / f"{name}.webp").stat().st_size // 1024, "KB")
v.save(H / "shintsubu_alt/sleeves.jpg", quality=90)
