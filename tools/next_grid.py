#!/usr/bin/env python3
"""为下一张 3×3 肖像宫格挑 9 个缺图人物（同服饰类别优先凑一格），输出精简描述。

  python3 tools/next_grid.py            # 打印下一组 9 人：id | 描述（年龄/面貌/服饰）
  python3 tools/next_grid.py --skip H040,H041   # 跳过某些 id（如已知难出）
输出最后一行是可直接粘到 split_grid.py 的 id 串。
"""
import argparse
import glob
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--skip', default='')
    ap.add_argument('-n', type=int, default=9)
    a = ap.parse_args()
    skip = set(filter(None, a.skip.split(',')))
    have = {os.path.basename(f)[:-5] for f in glob.glob(os.path.join(ROOT, 'web/img/p/*.webp'))}
    todo = []
    for b in sorted(glob.glob(os.path.join(ROOT, 'tools/art/batch_p*.json'))):
        for x in json.load(open(b, encoding='utf-8')):
            if x['id'] in have or x['id'] in skip:
                continue
            p = x['prompt']
            m = re.search(r'depicted as (.*?)Clothing strictly', p, re.S)
            d = (m.group(1) if m else p).replace(' Chinese', '').strip()
            wear = re.search(r'(?:wears|wearing) (.*)', d)
            todo.append((wear.group(1)[:60] if wear else '', x['id'], d))
    if not todo:
        print('全部完成')
        return
    key = todo[0][0]
    pick = [t for t in todo if t[0] == key][:a.n]
    pick += [t for t in todo if t not in pick][:a.n - len(pick)]
    for _, i, d in pick:
        print(f'{i} | {d}')
    print(f'剩余 {len(todo)} 人')
    print(','.join(i for _, i, _ in pick))


if __name__ == '__main__':
    main()
