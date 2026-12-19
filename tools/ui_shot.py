#!/usr/bin/env python3
"""省 token 的 UI 截图：本地无头 Chrome 以手机视口截一张小图，供 view_file 查看。

替代浏览器子代理（每张 ≈1.4k 图像 token + 往返对话）。默认 390×844 @1x ≈ 440 token，
--scale 0.6 可再降到 ≈160 token；--clip 只截局部（如顶栏）更省。

用法（仓库根目录）：
  python3 tools/ui_shot.py                                  # 首屏
  python3 tools/ui_shot.py --click "#nav button:nth-child(4)" -o /tmp/mil.png
  python3 tools/ui_shot.py --eval "document.querySelector('[data-a=start]')?.click()" --wait 800
  python3 tools/ui_shot.py --clip 0,0,390,120 --scale 1      # 只截顶栏
依赖：pip install playwright（已装）；浏览器用 /usr/bin/google-chrome。
"""
import argparse
import io
import math
import os
import sys

from playwright.sync_api import sync_playwright
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--page', default='web/index.html')
    ap.add_argument('--w', type=int, default=390)
    ap.add_argument('--h', type=int, default=844)
    ap.add_argument('--click', action='append', default=[], help='CSS 选择器，可多次，按顺序点击')
    ap.add_argument('--eval', action='append', default=[], help='页面内执行的 JS，可多次')
    ap.add_argument('--wait', type=int, default=500, help='每步后等待毫秒')
    ap.add_argument('--clip', default='', help='x,y,w,h 局部截图')
    ap.add_argument('--full', action='store_true', help='整页长截图（慎用，token 高）')
    ap.add_argument('--scale', type=float, default=1.0, help='输出缩放（0.6 ≈ 省 64% token）')
    ap.add_argument('-o', '--out', default='/tmp/wos_ui.png')
    a = ap.parse_args()

    url = 'file://' + os.path.join(ROOT, a.page)
    errors = []
    with sync_playwright() as p:
        exe = '/usr/bin/google-chrome' if os.path.exists('/usr/bin/google-chrome') else None
        b = p.chromium.launch(executable_path=exe, args=['--allow-file-access-from-files'])
        pg = b.new_page(viewport={'width': a.w, 'height': a.h}, device_scale_factor=1)
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('console', lambda m: m.type == 'error' and errors.append(m.text))
        pg.goto(url)
        pg.wait_for_timeout(a.wait)
        for js in a.eval:
            pg.evaluate(js)
            pg.wait_for_timeout(a.wait)
        for sel in a.click:
            pg.click(sel)
            pg.wait_for_timeout(a.wait)
        kw = {'full_page': a.full}
        if a.clip:
            x, y, w, h = map(float, a.clip.split(','))
            kw = {'clip': {'x': x, 'y': y, 'width': w, 'height': h}}
        png = pg.screenshot(**kw)
        b.close()
    img = Image.open(io.BytesIO(png)).convert('RGB')
    if a.scale != 1:
        img = img.resize((round(img.width * a.scale), round(img.height * a.scale)), Image.LANCZOS)
    img.save(a.out)
    W, H = img.size
    print(f'{a.out} {W}x{H}px ≈{math.ceil(W * H / 750)} image tokens')
    for e in errors[:10]:
        print('PAGE ERROR:', e[:300], file=sys.stderr)


if __name__ == '__main__':
    main()
