# ルイ・ユーの登場に使う狐の刻印。白い図形を SVG で組み、R くっきり G 少しぼかし B 大きくぼかし の 1 枚にする（天下布舞の家紋と同じ持ち方）
import math, io, sys
from pathlib import Path
from PIL import Image, ImageFilter
from playwright.sync_api import sync_playwright
H = Path(__file__).parent; OUT = H.parents[3] / "game/public/fx/fox_seal.webp"
pt = lambda r, a: (r * math.cos(a), r * math.sin(a))
path = lambda P: "M" + "L".join(f"{x:.1f},{y:.1f}" for x, y in P) + "Z"
def blade(r0, r1, a0, a1, w, bulge=.24, n=160):
    """弧に沿って先へ細くなる炎の舌（a0 が根元, a1 が先）"""
    up, lo = [], []
    for i in range(n + 1):
        k = i / n; a = math.radians(a0 + (a1 - a0) * k); r = r0 + (r1 - r0) * k ** 1.6
        j = (k - bulge) / (1 - bulge); half = w * (math.sqrt(max(1 - (1 - k / bulge) ** 2, 0)) if k < bulge else (1 - j) ** 1.15 * (1 + .55 * j))
        up.append(pt(r + half, a)); lo.append(pt(r - half, a))
    return path(up + lo[::-1])
W, K = [], []          # 白く塗る物, 黒く抜く物
S = []                 # 3 回くり返す狐火
# 丸い頭の狐火（巴）。外へ 2 枚、内へ 1 枚、舌が分かれる
S += [f'<path d="{blade(296, 352, -12, 108, 66)}" fill="#fff"/>', f'<path d="{blade(246, 236, 14, 84, 25, .12)}" fill="#fff"/>',
      f'<path d="{blade(352, 386, 10, 70, 19, .15)}" fill="#fff"/>',
      f'<path d="{blade(292, 332, 20, 88, 17, .18)}" fill="#000"/>', f'<path d="{blade(338, 366, 26, 80, 7, .18)}" fill="#000"/>', f'<path d="{blade(262, 262, 24, 74, 6, .18)}" fill="#000"/>']
S.append(f'<path d="{blade(318, 322, -2, 34, 9, .5)}" fill="#000"/>')   # 頭の内側の光
flames = "".join(f'<g transform="rotate({k * 120 - 90})">{"".join(S)}</g>' for k in range(3))
# 青海波の輪（外の段から順に重ねる）
N, cords = 30, ""
for row, R in enumerate((470, 446, 422)):
    for k in range(N):
        x, y = pt(R, (k + row * .5) / N * math.tau)
        cords += f'<g transform="translate({x:.1f},{y:.1f})"><circle r="48" fill="#000"/>' + "".join(f'<circle r="{r}" fill="none" stroke="#fff" stroke-width="{w}"/>' for r, w in ((45, 7), (28, 6))) + '<circle r="11" fill="#fff"/></g>'
cords = f'<clipPath id="ring"><path clip-rule="evenodd" d="M480,0A480,480 0 1 1 -480,0A480,480 0 1 1 480,0ZM408,0A408,408 0 1 0 -408,0A408,408 0 1 0 408,0Z"/></clipPath><g clip-path="url(#ring)">{cords}</g>'
# 狐の面（右半分を描いて左右に置く）
half = '''<path fill="#fff" d="M-1,-84 C12,-86 24,-90 34,-98 C46,-136 70,-172 104,-196 C124,-150 132,-104 126,-58 C140,-34 142,-4 126,20 C108,44 74,58 50,82 C38,98 30,122 16,138 C10,144 5,146 -1,146 Z"/>
<path fill="#000" d="M60,-104 C70,-132 82,-150 98,-166 C106,-134 108,-104 104,-76 C92,-92 78,-100 60,-104 Z"/>
<path fill="#000" d="M22,24 C36,-2 66,-26 112,-36 C106,-10 88,10 64,18 C48,23 34,20 22,24 Z"/><path fill="#fff" d="M50,8 C62,-6 76,-14 92,-20 C86,-4 70,8 50,8 Z"/>
<path fill="#000" d="M112,14 L60,42 L104,26 Z M100,34 L54,60 L90,46 Z"/><path fill="#000" d="M-1,112 L17,106 C13,119 7,125 2,127 L2,138 L-1,138 Z"/>'''
mark = '<path fill="#000" d="M0,-78 C10,-62 20,-52 20,-36 C20,-22 10,-14 0,-10 C-10,-14 -20,-22 -20,-36 C-20,-52 -10,-62 0,-78 Z"/><path fill="#fff" d="M0,-52 C6,-44 9,-38 9,-32 C9,-25 5,-21 0,-19 C-5,-21 -9,-25 -9,-32 C-9,-38 -6,-44 0,-52 Z"/>'
mask = f'<circle r="205" fill="#000"/><circle r="196" fill="none" stroke="#fff" stroke-width="7"/><g transform="translate(0,18) scale(.98)">{half}<g transform="scale(-1,1)">{half}</g>{mark}</g>'
svg = f'''<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="-512 -512 1024 1024"><rect x="-512" y="-512" width="1024" height="1024" fill="#000"/>
<circle r="488" fill="none" stroke="#fff" stroke-width="18"/><circle r="404" fill="none" stroke="#fff" stroke-width="7"/>{cords}{flames}{mask}</svg>'''
(H / "fox_seal.svg").write_text(svg, encoding="utf-8")
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True); g = b.new_page(viewport={"width": 1024, "height": 1024}); g.set_content(f'<body style="margin:0">{svg}'); raw = g.screenshot(); b.close()
a = Image.open(io.BytesIO(raw)).convert("L").resize((512, 512), 1)
Image.merge("RGB", [a, a.filter(ImageFilter.GaussianBlur(5)).point(lambda v: min(255, int(v * 1.5))), a.filter(ImageFilter.GaussianBlur(20)).point(lambda v: min(255, int(v * 1.5)))]).save(OUT, quality=90, method=6)
if len(sys.argv) > 1:
    s = Image.new("RGB", (900, 700)); big = Image.open(io.BytesIO(raw)).convert("RGB"); s.paste(big.resize((700, 700), 1), (0, 0)); s.paste(big.resize((180, 180), 1), (710, 10)); s.save(sys.argv[1])
print(OUT, OUT.stat().st_size)
