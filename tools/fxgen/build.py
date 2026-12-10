"""攻撃エフェクトの連番を描いて、ゲームの絵（WebP のシート）と確認用の絵・動画を書き出す。

使い方（作業フォルダの専用 venv で）:
  tools/fxgen/.venv/Scripts/python.exe tools/fxgen/build.py            # 全部
  tools/fxgen/.venv/Scripts/python.exe tools/fxgen/build.py SLASH FIRE # 指定だけ
  --preview だけ付けると確認用の絵（F:/DevMedia/cardgame_fx/work）だけ書き、ゲームの絵は書かない

出る物:
  game/public/effects/<file>.webp   1 コマ SIZE px、COLS 列のシート
  tools/fxgen/manifest.json         ID ごとのコマ数・列・速さ・大きさ（game/scripts/check-attack-fx.mjs が attackFx.ts と照らす）
"""
from __future__ import annotations

import json
import math
import os
import sys
import time

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from fxlib import Canvas  # noqa: E402
import effects  # noqa: E402
import effects_rich  # noqa: E402,F401  作り込んだ版（同じ ID を上書き）

ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT_DIR = os.path.join(ROOT, 'game', 'public', 'effects')
MANIFEST = os.path.join(HERE, 'manifest.json')
MEDIA = os.environ.get('FX_MEDIA', 'F:/DevMedia/cardgame_fx')
WORK = os.path.join(MEDIA, 'work')

SIZE = 320          # 1 コマの画素
SS = 2              # 描く時の倍率（縁のなめらかさ）
QUALITY = 82        # WebP の画質
ALPHA_QUALITY = 90


def render(fx_id: str):
    spec = effects.FX[fx_id]
    frame_fn = spec['make']()
    frames = []
    for f in range(spec['frames']):
        cv = Canvas(SIZE, SS)
        frame_fn(cv, f, spec['frames'])
        # 最後の 3 コマで必ず消えきる（消える時にぱっと切れない）
        k = min(1.0, (spec['frames'] - 1 - f) / 3)
        cv.C, cv.A = cv.C * k, cv.A * k
        frames.append(cv.result())
    return frames


def sheet_of(frames, cols):
    n = len(frames)
    rows = math.ceil(n / cols)
    h, w = frames[0].shape[:2]
    out = np.zeros((rows * h, cols * w, 4), np.uint8)
    for i, fr in enumerate(frames):
        r, c = divmod(i, cols)
        out[r * h:(r + 1) * h, c * w:(c + 1) * w] = fr
    return Image.fromarray(out, 'RGBA'), rows


def preview(fx_id, frames, fps):
    """確認用: 暗い地・明るい地・カードの絵の上に並べた一覧と、実速度の GIF"""
    os.makedirs(WORK, exist_ok=True)
    s = 160
    bgs = [(24, 26, 34), (200, 196, 186)]
    n = len(frames)
    cols = 8
    rows = math.ceil(n / cols)
    strip = Image.new('RGB', (cols * s, rows * s * len(bgs)), (90, 90, 90))
    for i, fr in enumerate(frames):
        r, c = divmod(i, cols)
        for j, bg in enumerate(bgs):
            tile = Image.new('RGBA', (s, s), bg + (255,))
            tile.alpha_composite(Image.fromarray(fr).resize((s, s), Image.LANCZOS))
            strip.paste(tile.convert('RGB'), (c * s, (r * len(bgs) + j) * s))
    strip.save(os.path.join(WORK, f'{fx_id}_strip.png'))
    # 見比べ用の 1 行（暗い地に 12 コマを等間隔）
    k = 12
    row = Image.new('RGB', (k * 150, 150), (24, 26, 34))
    for i in range(k):
        fi = round(i * (n - 1) / (k - 1))
        tile = Image.new('RGBA', (150, 150), (24, 26, 34, 255))
        tile.alpha_composite(Image.fromarray(frames[fi]).resize((150, 150), Image.LANCZOS))
        row.paste(tile.convert('RGB'), (i * 150, 0))
    row.save(os.path.join(WORK, f'{fx_id}_row.png'))
    gif = []
    for fr in frames:
        tile = Image.new('RGBA', (SIZE, SIZE), (24, 26, 34, 255))
        tile.alpha_composite(Image.fromarray(fr))
        gif.append(tile.convert('RGB'))
    gif[0].save(os.path.join(WORK, f'{fx_id}.gif'), save_all=True, append_images=gif[1:], duration=int(1000 / fps), loop=0)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    only_preview = '--preview' in sys.argv
    ids = args or list(effects.FX)
    manifest = json.load(open(MANIFEST, encoding='utf8')) if os.path.exists(MANIFEST) else {}
    for fx_id in ids:
        spec = effects.FX[fx_id]
        t0 = time.time()
        frames = render(fx_id)
        cols = spec.get('cols') or min(8, math.ceil(math.sqrt(len(frames) * 1.5)))
        preview(fx_id, frames, spec['fps'])
        if only_preview:
            print(f'{fx_id}: preview {time.time() - t0:.1f}s')
            continue
        img, rows = sheet_of(frames, cols)
        path = os.path.join(OUT_DIR, spec['file'] + '.webp')
        img.save(path, 'WEBP', quality=QUALITY, alpha_quality=ALPHA_QUALITY, method=6)
        kb = os.path.getsize(path) / 1024
        manifest[fx_id] = {
            'file': spec['file'] + '.webp', 'frames': len(frames), 'cols': cols, 'rows': rows,
            'frameSize': SIZE, 'fps': spec['fps'], 'bytes': os.path.getsize(path),
        }
        print(f'{fx_id}: {len(frames)}f {cols}x{rows} {kb:.0f}KB {time.time() - t0:.1f}s')
    if not only_preview:
        manifest = {k: manifest[k] for k in effects.FX if k in manifest}
        with open(MANIFEST, 'w', encoding='utf8') as fp:
            json.dump(manifest, fp, ensure_ascii=False, indent=1)
            fp.write('\n')


if __name__ == '__main__':
    main()
