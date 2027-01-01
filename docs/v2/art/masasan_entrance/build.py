# モアイの登場演出の絵をそろえる: python -X utf8 build.py <マキナスの Resources/Fx> <出力フォルダ(public/fx)>
#   moai.webp（落ちてくるモアイ）・moai_shards.webp（割れた破片 3×2）・blast.webp（爆発の連番。左 = 火の玉 8×4 コマ, 右 = 真上から見た爆風 8×4 コマ。R 陰影 G 炎 B 形）
import sys, pathlib
import numpy as np
from PIL import Image
sys.path.insert(0, 'C:/Dev/tools/codex_image')
import image_ops, denoise
here = pathlib.Path(__file__).parent; fx, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
def clean(n):
    im = Image.open(here / 'raw' / n).convert('RGBA'); r = image_ops.clean_alpha(im); r = r if isinstance(r, Image.Image) else im
    d = denoise.clean(r); return (d if isinstance(d, Image.Image) else d[0]).convert('RGBA')
m = clean('out1.png'); m = m.crop(m.getchannel('A').point(lambda v: 255 if v > 20 else 0).getbbox()); m.thumbnail((560, 560), Image.LANCZOS); m.save(out / 'moai.webp', quality=88, method=6)
s = clean('out2.png'); w, h = s.size; sheet = Image.new('RGBA', (600, 400))
for k in range(6):
    c = s.crop((k % 3 * w // 3, k // 3 * h // 2, (k % 3 + 1) * w // 3, (k // 3 + 1) * h // 2)); b = c.getchannel('A').point(lambda v: 255 if v > 20 else 0).getbbox(); c = c.crop(b); c.thumbnail((188, 188), Image.LANCZOS)
    sheet.alpha_composite(c, (k % 3 * 200 + 100 - c.width // 2, k // 3 * 200 + 100 - c.height // 2))
sheet.save(out / 'moai_shards.webp', quality=88, method=6)
def half(n, first):   # 8×8 の上半分（32 コマ）を、縁をぼかして取り出す
    a = np.asarray(Image.open(fx / n).convert('RGBA')).astype(np.float32) / 255; c = a.shape[0] // 8; y, x = np.mgrid[0:c, 0:c] / (c - 1) * 2 - 1
    e = np.clip((1 - np.maximum(abs(x), abs(y))) / 0.10, 0, 1); e = e * e * (3 - 2 * e); a = a[:c * 4]; al = a[..., 3] * np.tile(e, (4, 8))
    return np.dstack([a[..., 0] * np.minimum(1, al * 4), a[..., 1] * np.minimum(1, al * 4), al])
b = np.hstack([half('flip_fireball.png', 0), half('flip_shock.png', 0)]); im = Image.fromarray((b.clip(0, 1) * 255).astype(np.uint8)).resize((3072, 768), Image.LANCZOS); im.save(out / 'blast.webp', quality=80, method=6)
for f in sorted(out.glob('*.webp')): print(f.name, Image.open(f).size, f.stat().st_size // 1024, 'KB')
