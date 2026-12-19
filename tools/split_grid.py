#!/usr/bin/env python3
"""把一张“多宫格”生图切成单张并直接入库（省 token 的批量出图法）。

为什么：最终肖像只要 240×320，而一次生图返回 ≈864×1152（≈1.3k 图像 token）。
让模型一次画 2×2（每格 ≈430×575）或 3×3（每格 ≈288×384，仍 ≥240×320）个人物，
生图调用数与回传图像 token 降为 1/4 或 1/9。城市横幅最终 640×360，可用 1×2 竖排（16:9 → 两张 16:9 需 9:16 画布）。

用法：
  python3 tools/split_grid.py p 2x2 /path/grid.jpg H010,H012,H013,H014
  python3 tools/split_grid.py p 3x3 /path/grid.jpg H015,H016,...（按行从左到右，共 9 个；用 - 跳过某格）
  python3 tools/split_grid.py c 2x1 /path/grid.jpg C16,C17          # 2 行 1 列（9:16 画布上下两张横幅）
  加 --dry 只切片到 /tmp/wos_split/ 不入库；--sheet 额外输出入库结果的小联络图路径。
网格分隔线自动检测（寻找接近纯色的米白缝隙），检测不到时退化为等分并内缩 1.5%。
"""
import argparse
import os
import sys

from PIL import Image, ImageStat

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ingest import IMG, ROOT, SPEC, fit  # noqa: E402


def _line_scores(img, axis):
    """每一列(axis=0)或每一行(axis=1)的“像缝隙程度”：越亮越均匀分越高。"""
    g = img.convert('L')
    w, h = g.size
    n = w if axis == 0 else h
    scores = []
    for i in range(n):
        box = (i, 0, i + 1, h) if axis == 0 else (0, i, w, i + 1)
        st = ImageStat.Stat(g.crop(box))
        scores.append(st.mean[0] - 3 * st.stddev[0])
    return scores


def _cuts(scores, parts):
    """返回 parts+1 个边界：外边缘 + 内部缝隙中心。"""
    n = len(scores)
    thr = max(scores) - 25
    edges = [0]
    for k in range(1, parts):
        c = round(n * k / parts)
        win = range(max(0, c - n // 12), min(n, c + n // 12))
        gap = [i for i in win if scores[i] >= thr]
        edges.append((min(gap) + max(gap)) // 2 if gap else c)
    edges.append(n)
    return edges


def _trim(img):
    """去掉格子四周残留的缝隙色（亮且均匀的边），再内缩 1.5%。"""
    w, h = img.size
    sx, sy = _line_scores(img, 0), _line_scores(img, 1)
    thr = max(max(sx), max(sy)) - 25
    l = next((i for i in range(w // 4) if sx[i] < thr), 0)
    r = next((i for i in range(w - 1, w * 3 // 4, -1) if sx[i] < thr), w - 1)
    t = next((i for i in range(h // 4) if sy[i] < thr), 0)
    b = next((i for i in range(h - 1, h * 3 // 4, -1) if sy[i] < thr), h - 1)
    img = img.crop((l, t, r + 1, b + 1))
    w, h = img.size
    m = round(min(w, h) * 0.015)
    return img.crop((m, m, w - m, h - m))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('kind', choices=list(SPEC))
    ap.add_argument('grid', help='列x行，如 2x2 / 3x3 / 1x2（1 列 2 行）')
    ap.add_argument('src')
    ap.add_argument('ids', help='逗号分隔，按行优先顺序；- 表示跳过')
    ap.add_argument('--dry', action='store_true')
    a = ap.parse_args()

    cols, rows = map(int, a.grid.lower().split('x'))
    ids = a.ids.split(',')
    if len(ids) != cols * rows:
        sys.exit(f'需要 {cols * rows} 个 id，实际 {len(ids)}')
    img = Image.open(a.src).convert('RGB')
    xs = _cuts(_line_scores(img, 0), cols)
    ys = _cuts(_line_scores(img, 1), rows)
    size, q = SPEC[a.kind]
    out_dir = '/tmp/wos_split' if a.dry else os.path.join(IMG, a.kind)
    os.makedirs(out_dir, exist_ok=True)
    for r in range(rows):
        for c in range(cols):
            key = ids[r * cols + c]
            if key in ('-', ''):
                continue
            cell = _trim(img.crop((xs[c], ys[r], xs[c + 1], ys[r + 1])))
            out = os.path.join(out_dir, f'{key}.webp')
            fit(cell, size).save(out, 'WEBP', quality=q, method=6)
            print(f'ok {key} cell {cell.size[0]}x{cell.size[1]} -> {os.path.relpath(out, ROOT) if not a.dry else out} '
                  f'({os.path.getsize(out) // 1024}KB)')


if __name__ == '__main__':
    main()
