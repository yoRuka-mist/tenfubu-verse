"""確かめ用: 指定の ID のコマを等倍（320px）で暗い地に並べる。python peek.py out.png ID f1 f2 ..."""
import os
import sys
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build  # noqa: E402
out, fx_id, fs = sys.argv[1], sys.argv[2], [int(x) for x in sys.argv[3:]]
frames = build.render(fx_id)
img = Image.new('RGBA', (320 * len(fs), 320), (24, 26, 34, 255))
for i, f in enumerate(fs):
    img.alpha_composite(Image.fromarray(frames[f]), (320 * i, 0))
img.convert('RGB').save(out)
