# -*- coding: utf-8 -*-
"""Bundle WOS-ROC v2.0 into compact self-contained HTML, recursive source zip, docs, and initial Google Drive cloud save."""
import os, re, zipfile, subprocess

ROOT = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(ROOT, "web")
VERSION = "2.0"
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

## 二、 `v2.0` 重大重构日志（强叙事政局 × 军政工业因果链 × 直操划箭）
1. **彻底重构单季操作闭环与 4 栏精简导航**：精简为【舆图 / 政局 / 军工整军 / 外交电报】；每季开局**强制自动弹出**《号外急电》（历史主线/派系危机/时代大事）；地图顶部常驻可展开的【阶段战略目标卡】。
2. **舆图直操划箭出兵 + 彻底修复战斗触发**：点击己方城池→`划箭出兵`→直接点击高亮目标城（红=进攻/绿=调防/蓝=铁运），地图实时画出箭头并滑出单层【作战部署条】（红绿常识对比：兵力/齐装/重炮/补给/城防/主官忠诚风险/宣战与空城提醒）。移除 `mustGuard` 硬拦截；多路攻同城绝不静默折返；AI 严格遵守外交交战态（告别首季全图乱打）。
3. **双层政治派系（派系权柄 + 关键大佬）**：按内阁要职、督办与统兵动态计算派系权柄；颁布法案前预告派系态度增减；财团不满压低税收、地方不满截留自治、派系态度 <35 触发紧急危机急电、低忠诚主官会在战场**消极观战甚至临阵倒戈**。
4. **两档真实军械库存 + 12 项项目制国家工程**：取消抽象 RP，改为【常规军械】与【重炮/外械】真实库存（编练/补兵实耗，缺械打折，攻打坚城无重炮直降 22%）；12 项具体历史工程需银元与前置条件耗时 2–3 季推进，同时可并推 2 项。
5. **两段式战后高光演出**：推进下季后，先单独弹出【战况快报 · 战役叙事卡】（主官写实头像、伤亡、因果标签与 2–3 句战况叙事），再阅《申报》季报，关闭后无缝切入下季《号外急电》。
6. **保留全部已产出美术资产**：完整保留 `v1.0` 清爽政治舆图、`web/img/p/`（**{p_cnt}/454** 张写实人物肖像）、`web/img/c/`（**{c_cnt}/56** 张月份牌城景）与 `tools/art/` 交接体系。

## 三、 版本号治理规范
- `v0.1` / `v0.2` / `v1.0`：旧架构版本（存档不互通，已自动开启全新 `v2.0` 战役）。
- **`v2.0`（当前）**：强叙事政局与军政工业重构版。
- 完局复盘 + Grill 后升级次版本（如 `v2.1`）；局中阻断热修升小版本（`v2.0.1`）。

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
