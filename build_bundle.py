# -*- coding: utf-8 -*-
"""Bundle WOS-ROC v1.0 into compact self-contained HTML, recursive source zip, docs, and initial Google Drive cloud save."""
import os, re, zipfile, subprocess

ROOT = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(ROOT, "web")
VERSION = "1.0"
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
const save = {{ schema:'wos-roc-save-v2', appVersion:'{VERSION}', s, orders:[], edits:[], report:[], highlights:[], changedCities:{{}}, eventDone:false, startT:0 }};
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

## 二、 `v1.0` 正式版更新日志
1. **清爽民国政治舆图重制**：升级为浅米青刻线海面、低饱和政区色板（灰蓝/赭红/橄榄/芥黄/藕紫/鼠尾草绿）、深色国界、金边圆章点位与带光晕宋体城名；全程无内河、无地形贴图。
2. **零 404 渐进式美术资源框架 + 首批写实肖像与月份牌城景**：`build_data.py` 自动索引已入库 WebP 资源（当前 `v1.0` 首批入库 **{p_cnt}/454** 张 1920s 照相馆写实人物肖像、**{c_cnt}/56** 张月份牌城市横幅）；前端统一套用 3:4 双线金框，未入库或离线加载失败时无缝回退矢量 SVG，零裂图零 404。
3. **工程路径可移植化 & 递归打包**：解除 `build_atlas.py`、`build_data.py`、`build_bundle.py` 与 3 套自动化测试中的绝对路径硬编码；修复 `build_bundle.py` 打包遗漏子目录问题，完整囊括 `web/img/`、`tools/art/` 与样稿库。
4. **继承 `v0.2` 全部核心玩法**：游戏手册与 114 条可点击专业名词、政经法案与公债通胀、16 项科技树、三级铁路与广州↔海口直通、25 支部队编制与 5v5 正面交战、四阶晋升与战术加装槽、属地概念及国民政府 22 个历史事件。

## 三、 版本号治理规范
- `v0.1`：内测首发基线。
- `v0.2`：内测重大机制与视觉升级。
- **`v1.0`（当前）**：正式上线版（含新政治舆图、首批写实肖像/城景与完整美术交接工程）。
- 完局复盘 + Grill 后升级次版本（如 `v1.1`）；大改升主版本（`v2.0`）；局中阻断热修升小版本（`v1.0.1`），通过 `migrateSave()` 自动兼容迁移 `v0.1 / v0.2 / v0.3` 存档。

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
