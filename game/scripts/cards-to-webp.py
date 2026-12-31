# カードの絵（PNG）を WebP に替える: python scripts/cards-to-webp.py
# public/cards の PNG を同じ名前の .webp にして、PNG は消す。大きさ（画素数）は変えない。
# 新しいカードの絵を足した時も、PNG を置いてからこれを流す。
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent / 'public' / 'cards'
QUALITY = 92


def convert(src: Path):
    dst = src.with_suffix('.webp')
    with Image.open(src) as image:
        rgba = image.convert('RGBA')
        transparent = rgba.getchannel('A').getextrema()[0] < 255
        (rgba if transparent else rgba.convert('RGB')).save(dst, 'WEBP', quality=QUALITY, method=6, use_sharp_yuv=True)
        size = image.size
    with Image.open(dst) as check:
        check.load()
        if check.size != size:
            raise RuntimeError(f'大きさが変わった: {src}')
    before, after = src.stat().st_size, dst.stat().st_size
    os.remove(src)
    return before, after


if __name__ == '__main__':
    with ThreadPoolExecutor(8) as pool:
        results = list(pool.map(convert, sorted(ROOT.rglob('*.png'))))
    print(f'{len(results)} 枚: {sum(b for b, _ in results) / 2**20:.1f}MB → {sum(a for _, a in results) / 2**20:.1f}MB')
