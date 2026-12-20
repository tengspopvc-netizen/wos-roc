#!/usr/bin/env python3
"""扫描 web/img/e/*.webp，改写 web/art.js 中 EVENT_IMG 索引（两行标记之间）。
新增/删除事件配图后运行：python3 tools/index_events.py
"""
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ART = os.path.join(ROOT, 'web', 'art.js')
D = os.path.join(ROOT, 'web', 'img', 'e')
ids = sorted(f[:-5] for f in os.listdir(D) if f.endswith('.webp')) if os.path.isdir(D) else []
src = open(ART, encoding='utf-8').read()
line = 'const EVENT_IMG = new Set([' + ','.join(f"'{i}'" for i in ids) + ']);'
new = re.sub(r'(// EVENT_IMG_INDEX_START\n).*?(\n// EVENT_IMG_INDEX_END)', lambda m: m.group(1) + line + m.group(2), src, flags=re.S)
open(ART, 'w', encoding='utf-8').write(new)
print(f'EVENT_IMG: {len(ids)} ids')
