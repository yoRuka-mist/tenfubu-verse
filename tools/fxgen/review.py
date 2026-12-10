"""見比べ用: 指定の ID の 1 行（*_row.png）を縦に並べる。python review.py out.png ID..."""
import os
import sys
from PIL import Image, ImageDraw, ImageFont
WORK = 'F:/DevMedia/cardgame_fx/work'
out, ids = sys.argv[1], sys.argv[2:]
rows = [Image.open(os.path.join(WORK, f'{i}_row.png')) for i in ids]
W = rows[0].width
img = Image.new('RGB', (W, sum(r.height for r in rows)))
font = ImageFont.truetype('C:/Windows/Fonts/meiryo.ttc', 16)
y = 0
for i, r in zip(ids, rows):
    img.paste(r, (0, y))
    ImageDraw.Draw(img).text((4, y + 2), i, fill=(255, 220, 120), font=font)
    y += r.height
img.save(out)
