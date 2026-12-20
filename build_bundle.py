# -*- coding: utf-8 -*-
"""Bundle WOS-ROC v2.1 into compact self-contained HTML, recursive source zip, docs, and initial Google Drive cloud save."""
import os, re, zipfile, subprocess

ROOT = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(ROOT, "web")
VERSION = "2.1"
LIVE_IMG_BASE = "https://tengspopvc-netizen.github.io/wos-roc/img/"


def read_text(path):
    with open(path, "r", encoding="utf-8") as f:
        return f.read()


def slim_css(css):
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    lines = [ln.strip() for ln in css.splitlines() if ln.strip()]
    return "\n".join(lines)


def slim_js(code):
    code = re.sub(r"^/\*.*?\*/\s*", "", code, flags=re.S)
    out = []
    for ln in code.splitlines():
        s = ln.strip()
        if not s or s.startswith("//"):
            continue
        out.append(s)
    return "\n".join(out)


def build_single_html():
    html = read_text(os.path.join(WEB, "index.html"))
    css = slim_css(read_text(os.path.join(WEB, "style.css")))
    html = html.replace('<link rel="manifest" href="./manifest.webmanifest">', '')
    html = re.sub(r'<link rel="stylesheet" href="\./style\.css(?:\?[^"]*)?">', lambda _: f'<style>\n{css}\n</style>', html)
    first_script = True
    for js in ("data.js", "art.js", "rules.js", "kernel.js", "council.js", "stories.js", "app.js"):
        code = slim_js(read_text(os.path.join(WEB, js))).replace("</script>", "<\\/script>")
        prefix = f'<script>window.WOS_IMG_BASE="{LIVE_IMG_BASE}";</script>\n' if first_script else ""
        first_script = False
        pat = rf'<script src="\./{re.escape(js)}(?:\?[^"]*)?"></script>'
        html = re.sub(pat, lambda _, c=code, p=prefix: f'{p}<script>\n{c}\n</script>', html)
    out = os.path.join(ROOT, f"WOS民国_v{VERSION}_单机直玩.html")
    with open(out, "w", encoding="utf-8") as f:
        f.write(html)
    n_bytes = len(html.encode("utf-8"))
    n_lines = html.count("\n") + 1
    print(f"Built {out} ({n_bytes:,} bytes, {n_lines} lines)")


def build_initial_save():
    save_dir = os.path.join(ROOT, "saves")
    os.makedirs(save_dir, exist_ok=True)
    out = os.path.join(save_dir, f"WOS民国_v{VERSION}_民国十四年春_初始云存档.json")
    node_script = f"""
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const webDir = process.argv[1];
const outFile = process.argv[2];
const ctx = {{ console, Math, Object, Array, JSON, Date, Number, String, Set, Map, RegExp, globalThis: {{}} }};
ctx.globalThis = ctx;
for (const f of ['data.js','art.js','rules.js','kernel.js','council.js','stories.js']) {{
  vm.runInNewContext(fs.readFileSync(path.join(webDir, f), 'utf8'), ctx, {{ filename: f }});
}}
const s = ctx.DB.buildStart(0, 'S_KMT');
const save = {{ schema:'wos-roc-save-v2-0', appVersion:'{VERSION}', s, orders:[], edits:[], report:[], highlights:[], changedCities:{{}}, eventDone:false, startT:0 }};
fs.writeFileSync(outFile, JSON.stringify(save, null, 2), 'utf8');
console.log('Saved initial cloud save:', outFile);
"""
    subprocess.check_call(["node", "-e", node_script, WEB, out])


def build_zip():
    out = os.path.join(ROOT, f"WOS民国_v{VERSION}_源码与网关.zip")
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for fname in (
            "atlas.json", "sites_spec.py", "build_atlas.py", "build_data.py", "build_bundle.py",
            f"WOS民国_v{VERSION}_单机直玩.html", "WOS民国_版本规范与实施方案.md", "UI与美术分叉交接手册.md",
        ):
            fp = os.path.join(ROOT, fname)
            if os.path.exists(fp):
                z.write(fp, arcname=fname)
        for folder in ("web", "tools"):
            fd = os.path.join(ROOT, folder)
            if not os.path.isdir(fd):
                continue
            for dirpath, dirnames, filenames in os.walk(fd):
                dirnames[:] = sorted(d for d in dirnames if d != "__pycache__")
                for name in sorted(filenames):
                    if name.endswith(".pyc"):
                        continue
                    fp = os.path.join(dirpath, name)
                    rel = os.path.relpath(fp, ROOT)
                    z.write(fp, arcname=rel)
        save_fp = os.path.join(ROOT, "saves", f"WOS民国_v{VERSION}_民国十四年春_初始云存档.json")
        if os.path.exists(save_fp):
            z.write(save_fp, arcname=os.path.relpath(save_fp, ROOT))
    print(f"Built {out} ({os.path.getsize(out):,} bytes)")


def count_webp(sub):
    d = os.path.join(WEB, "img", sub)
    if not os.path.isdir(d):
        return 0
    return sum(1 for f in os.listdir(d) if f.endswith(".webp"))


def write_docs():
    p_cnt = count_webp("p")
    c_cnt = count_webp("c")
    doc = f"""# 《WORLD OS · 民国沙盘》(WOS-ROC) 版本规范与实施方案

## 一、 在线直玩地址（手机与电脑通用）
- **在线网址**：https://tengspopvc-netizen.github.io/wos-roc/
- **单文件离线备用入口**：https://tengspopvc-netizen.github.io/wos-roc/standalone.html
- **更新方式**：浏览器直接刷新即可自动加载最新 `v{VERSION}`（内含 `?v={VERSION}` 缓存穿透）。
- **UI 与美术分叉交接**：详见同目录 [UI与美术分叉交接手册.md](./UI与美术分叉交接手册.md)。

## 二、 `v2.1` 迭代日志（人才档案与适配矩阵 × 派系化礼聘 × 动态派系每季演进）
1. **全新【人才名册】与四段式【人物档案】**：在【军工整军 → 人才名册】支持【本方在籍 / 待任闲员 / 在野名士】筛选、关键词检索与岗位专长排序；每张人物卡直观展示 5 格属性条、随机风险标签与 S/A/B/C 最适岗位推荐。点击任意人物头像/姓名即可打开完整四段式档案（基本档案 / 能力属性与确定性收益 / 观望·倒戈·策反概率三栏 / 全岗位适配矩阵与一键任免）。
2. **新增【各地督办任免】与智能择优委任**：【政局 → 内阁与法案】新增各地督办格，内阁/督办/部队主官选人弹窗均按岗位适配度降序排列并标注预计收益与低忠风险。
3. **移除随机生成将领**：全图内置 454 位实名历史人物，取消【军校拔擢军官】随机生成；【军校】城池改为实际增益（当地编练新军初始熟练 +6、驻地整训额外熟练 +3）。
4. **重做在野延揽逻辑与派系归属预告**：每季限聘 1–3 人、实扣银元礼聘费（婉拒耗 25% 礼使费），硬拦截立场冲突（民族气节拒仕附逆或民气 <45 政权、非统战时期难跨国共），并按法统/民气/宣传总长/籍贯/派系态度/风骨透明计算成率；卡片直接明示**入籍将归入或新立哪一派系**。
5. **势力内派系按人物标签每季自动演进**：彻底移除 0 人空壳派系！派系完全由当前在籍人物的派系标签动态聚合（新人入籍可自动新立派系，人员归零则消散）；每季结算按【成员拥戴牵引 / 有众无权 / 风骨标签构成 / 通胀与民气】自动调整态度并展示上季动因；同时接入 1926+ 历史人物适龄出山。
6. **无损保留全部美术分叉成果**：完整保留月份牌/Art-Deco 界面样式、`web/img/p/`（**{p_cnt}/454** 张写实人物肖像）、`web/img/c/`（**{c_cnt}/56** 张月份牌城景）与 `tools/` 美术工具链。
7. **iPhone 17 / 18 Pro Max 单机竖屏专项适配**：面向 `402–440×874–956` 逻辑分辨率优化竖屏体验，适配灵动岛与底部 Home 指示条安全区、输入框 `16px` 防 Safari 自动放大、触控惯性滚动、更易拇指点击的小按钮热区与 PWA 全屏元数据，默认单机本地自动存档。

## 三、 `v2.0` 基础架构摘要
- 4 栏精简导航、每季强制《号外急电》、顶部阶段战略目标卡、舆图直操划箭出兵、两档真实军械库存与 12 项项目制国家工程、两段式战后战役叙事卡。
- **`v2.0` 存档完全兼容升级至 `v2.1`**（共用 `wos-roc-save-v2-0` schema，导入时自动迁移至动态派系结构）。

## 四、 随包验证命令
```bash
node web/test_timeline.cjs
node web/test_kernel.cjs
node web/test_events.cjs
python3 tools/gateway.py --selftest
```
"""
    out = os.path.join(ROOT, "WOS民国_版本规范与实施方案.md")
    with open(out, "w", encoding="utf-8") as f:
        f.write(doc)
    print(f"Wrote {out}")


if __name__ == "__main__":
    write_docs()
    build_initial_save()
    build_single_html()
    build_zip()
