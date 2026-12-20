# -*- coding: utf-8 -*-
"""Ingest generated images into web/img as compact webp.

Usage:
  python3 tools/ingest.py p H001=/path/a.jpg H002=/path/b.jpg ...   # portraits -> web/img/p/H001.webp (240x320)
  python3 tools/ingest.py c C43=/path/x.jpg ...                     # cities    -> web/img/c/C43.webp (640x360)
  python3 tools/ingest.py status                                    # list missing ids
"""
import json, os, sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMG = os.path.join(ROOT, "web", "img")
SPEC = {"p": ((240, 320), 80), "c": ((640, 360), 78), "g": ((256, 256), 80), "e": ((640, 360), 76)}  # g = 编制装备插图 g0..g5；e = 《申报》历史事件配图


def fit(img, size):
    tw, th = size
    w, h = img.size
    tr, r = tw / th, w / h
    if r > tr:  # too wide -> crop sides
        nw = int(h * tr)
        x = (w - nw) // 2
        img = img.crop((x, 0, x + nw, h))
    else:  # too tall -> crop bottom-biased (keep head)
        nh = int(w / tr)
        y = int((h - nh) * 0.35)
        img = img.crop((0, y, w, y + nh))
    return img.resize(size, Image.LANCZOS)


def ingest(kind, pairs):
    size, q = SPEC[kind]
    out_dir = os.path.join(IMG, kind)
    os.makedirs(out_dir, exist_ok=True)
    for pair in pairs:
        key, src = pair.split("=", 1)
        img = Image.open(src).convert("RGB")
        out = os.path.join(out_dir, f"{key}.webp")
        fit(img, size).save(out, "WEBP", quality=q, method=6)
        print(f"ok {key} -> {os.path.relpath(out, ROOT)} ({os.path.getsize(out)//1024}KB)")


def status():
    man = json.load(open(os.path.join(ROOT, "tools", "art", "manifest.json"), encoding="utf-8"))
    for kind, lst in (("p", man["people"]), ("c", man["cities"])):
        have = {f[:-5] for f in os.listdir(os.path.join(IMG, kind))} if os.path.isdir(os.path.join(IMG, kind)) else set()
        miss = [x["id"] for x in lst if x["id"] not in have]
        print(f"{kind}: {len(lst) - len(miss)}/{len(lst)} done; missing: {' '.join(miss[:80])}{' ...' if len(miss) > 80 else ''}")


if __name__ == "__main__":
    if sys.argv[1] == "status":
        status()
    else:
        ingest(sys.argv[1], sys.argv[2:])
