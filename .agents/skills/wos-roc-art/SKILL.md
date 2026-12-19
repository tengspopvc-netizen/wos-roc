---
name: wos-roc-art
description: >-
  《WORLD OS · 民国沙盘》(WOS-ROC v1.0+) 的 UI 与美术分支专用技能：月份牌/Art-Deco 界面样式 (web/style.css)、
  写实人物肖像与城市月份牌横幅 WebP 素材 (web/img/p|c|g)、矢量回退图 (web/art.js)、生图清单与入库工具 (tools/)。
  只改图片与 UI，不与主策划（玩法/史料/内核/数据）冲突；内置省 token 的多宫格生图、低清质检与本地截图流程。
---

# WOS-ROC UI / 美术分支技能（v1.0 布局）

仓库：`/home/antigravity/tengspopvc-netizen/wos-roc`（GitHub `tengspopvc-netizen/wos-roc`）。
开工先读根目录 `UI与美术分叉交接手册.md` 第一节（已拍板风格与红线），参考图一律看 **`tools/art/samples/lite/*.webp`**（原 JPG 每张 ≈1.3k 图像 token，lite 版 ≈300–400）。

## 一、可改 / 不可改（避免与主策划冲突）

| 可以改 | 不要改 |
| :--- | :--- |
| `web/style.css`（新样式**追加在文件末尾 v1.1 分区**，尽量覆盖而非改原规则） | `web/rules.js` `kernel.js` `council.js` `stories.js` |
| `web/img/p|c|g/*.webp`（素材） | `build_data.py` `sites_spec.py` `atlas.json` `saves/`（数值/史料/舆图数据） |
| `web/art.js` 中的矢量回退图（`personSVG` / `citySVG` 等） | `web/app.js` 的逻辑；确需加钩子时只加 class/包裹元素并在提交说明里写明 |
| `tools/art/**` `tools/art_manifest.cjs` `tools/ingest.py` `tools/split_grid.py` `tools/img_sheet.py` `tools/ui_shot.py` | 版本号（由主策划统一升级） |
| 交接手册中美术/UI 相关小节 | |

`web/data.js` 只能经 `python3 build_data.py` 重建（它会自动扫描 `web/img` 写入 `imgP/imgC/imgG`）；提交前用下方命令确认 diff 只有这几个键。

## 二、红线（摘自交接手册）
- UI 与城市横幅：民国月份牌 / 老上海海报风，暖宣纸 + 金色 Art-Deco 双线角花 + 宋体标题 + 墨青 `#163632` + 朱砂 `#9f3020`。
- 人物：**写实照片风**（1920s 照相馆手工上色），严禁油画/插画感；服饰向北洋时期靠拢；**无框纯米灰底**，金框由 CSS `.avatar` 画。
- 舆图：清爽低饱和政治图，禁止内河与地形贴图。
- `Glossary.term()` 保持 `<span role="button">`；严守 1925–1945 用语。

## 三、省 Token 工作法

| 动作 | 开销 | 做法 |
| :--- | :--- | :--- |
| 读 `standalone.html` / `WOS民国_*_单机直玩.html` | ≈125k | **禁止**，打包产物 |
| 读 `build_data.py`(107KB) / `atlas.json`(113KB) / `saves/*.json` | 数万 | 不读；只 `rg` 定位 |
| 读 `web/app.js` / `web/data.js` | ≈25k / ≈28k | `rg -n` 后局部 `view_file` |
| 看参考样稿原 JPG | ≈1.3k/张 | 看 `samples/lite/` ≈0.3–0.4k |
| 浏览器子代理截图 | ≈1.4k/张 + 往返 | 用 `tools/ui_shot.py`（390×844 ≈440；`--scale 0.6` ≈160；`--clip` 更省） |
| 单张生图 | 1 次调用 + ≈1.3k 回传 | **多宫格**：3×3 一次出 9 张（每格≈264×360，仍 ≥240×320），token 与调用数降到 1/9 |
| 逐张看入库结果 | n × 图 | `tools/img_sheet.py` 一张联络图（9 张 ≈35 token） |

## 四、出图流程（肖像，3×3 多宫格）
1. 列缺口：`python3 tools/ingest.py status`；取描述：读 `tools/art/batch_p*.json` 中对应 id 的 `prompt`（只截取 “depicted as … Clothing strictly” 段）。
2. 同一服饰类别的 9 人凑一格（同衣冠更稳定），`generate_image` 用 `AspectRatio: "3:4"`，提示词骨架：
   > A 3x3 grid of nine separate authentic Republic of China era photo-studio portraits, nine equal cells…separated by thin plain cream gaps, no borders, no frames, no text… hand-tinted vintage photograph, photorealistic… NOT a painting… Each cell: head-and-shoulders bust… plain warm grey-cream studio backdrop… Uniform A = … Row 1 left: … Row 3 right: … Nine clearly different individuals.
3. 切图入库：`python3 tools/split_grid.py p 3x3 <grid.jpg> H015,H016,…`（按行优先，`-` 跳过坏格）。
4. 质检：`python3 tools/img_sheet.py p H015 … --cell 44` → `view_file`。坏格单独重出或下一宫格补。
5. 城市横幅（最终 640×360）：`AspectRatio: "9:16"` 上下两张 16:9，`split_grid.py c 1x2 …`；或单张 16:9。
6. 并发：同时最多 2–3 个生图批次（之前 9 并发触发限流）。

## 五、UI 迭代流程
1. 改 `web/style.css` 末尾 v1.1 分区。
2. 截图：`python3 tools/ui_shot.py --wait 1000`；切页：`--click "#nav button:nth-child(4)"`（1 舆图 2 政经 3 科技 4 军务 5 人事 6 电报）；局部：`--clip 0,0,390,100`。
3. 关注：浅色顶栏上的 `.term` 颜色、深色 `.pagehead` 内按钮对比度、资源条 6 项是否溢出。

## 六、验证与发布
```bash
python3 build_data.py      # 仅当新增/删除了 web/img 素材
node -e "const fs=require('fs'),cp=require('child_process');const g=s=>JSON.parse(s.match(/const R=(\{.*?\});\n/s)[1]);const a=g(cp.execSync('git show HEAD:web/data.js').toString()),b=g(fs.readFileSync('web/data.js','utf8'));console.log(Object.keys({...a,...b}).filter(k=>JSON.stringify(a[k])!==JSON.stringify(b[k])))"   # 应只含 imgP/imgC/imgG
node web/test_timeline.cjs && node web/test_kernel.cjs && node web/test_events.cjs && python3 tools/gateway.py --selftest
python3 build_bundle.py && cp "WOS民国_v1.0_单机直玩.html" standalone.html && rm -f "WOS民国_v1.0_单机直玩.html" WOS民国_v1.0_源码与网关.zip
```
发布前 `git fetch && git rebase origin/main`，确保只含美术/UI 文件；`gh` 与 `git` 不要串在同一条命令里；`gh-pages` 只放 `web/` 运行时文件、`img/`、`standalone.html`、README、交接手册、`.nojekyll`。
