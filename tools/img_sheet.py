#!/usr/bin/env python3
"""已入库 WebP 素材的小尺寸联络图（省 token 质检）。

  python3 tools/img_sheet.py p H010 H012 H013 H014      # 指定 id
  python3 tools/img_sheet.py p --all --cell 40           # 全部已入库肖像（72 张 ≈ 600×330 ≈ 270 token）
  python3 tools/img_sheet.py c --all --cell 160          # 城市横幅
输出 PNG 路径与估算图像 token（宽×高/750），再 view_file 查看。
"""
import argparse
import glob
import math
import os

from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('kind', choices=['p', 'c', 'g', 'e'])
    ap.add_argument('ids', nargs='*')
    ap.add_argument('--all', action='store_true')
    ap.add_argument('--cell', type=int, default=0, help='单格宽 px（p 默认 60，c 默认 160，g 默认 64）')
    ap.add_argument('--cols', type=int, default=0)
    ap.add_argument('--labels', action='store_true')
    ap.add_argument('-o', '--out', default='')
    a = ap.parse_args()
    d = os.path.join(ROOT, 'web', 'img', a.kind)
    files = sorted(glob.glob(os.path.join(d, '*.webp'))) if a.all else [os.path.join(d, f'{i}.webp') for i in a.ids]
    files = [f for f in files if os.path.exists(f)]
    if not files:
        raise SystemExit('没有可用图片')
    cw = a.cell or {'p': 60, 'c': 160, 'g': 64, 'e': 160}[a.kind]
    ratio = {'p': 4 / 3, 'c': 9 / 16, 'g': 1, 'e': 9 / 16}[a.kind]
    ch = round(cw * ratio)
    cols = a.cols or max(1, min(len(files), 600 // (cw + 2)))
    lab = 11 if a.labels else 0
    rows = math.ceil(len(files) / cols)
    sheet = Image.new('RGB', (cols * (cw + 2) + 2, rows * (ch + lab + 2) + 2), (40, 52, 48))
    dr = ImageDraw.Draw(sheet)
    for i, f in enumerate(files):
        x, y = 2 + (i % cols) * (cw + 2), 2 + (i // cols) * (ch + lab + 2)
        sheet.paste(Image.open(f).convert('RGB').resize((cw, ch), Image.LANCZOS), (x, y))
        if lab:
            dr.text((x + 1, y + ch), os.path.basename(f)[:-5], fill=(240, 228, 196))
    out = a.out or f'/tmp/wos_sheet_{a.kind}.png'
    sheet.save(out)
    print(f'{out} {sheet.width}x{sheet.height}px ≈{math.ceil(sheet.width * sheet.height / 750)} image tokens ({len(files)} imgs)')


if __name__ == '__main__':
    main()
