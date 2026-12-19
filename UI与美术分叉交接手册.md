# 《WORLD OS · 民国沙盘》(WOS-ROC) UI 与美术分叉交接手册

> 本文档面向分叉出去的 **UI / 美术重制专场新对话**，完整记录已拍板的视觉规范、当前资产进度、目录结构、续接命令与部署流程，新对话克隆 `tengspopvc-netizen/wos-roc`（默认 `main` 分支）后即可无缝继续。

---

## 一、已拍板的美术方向与红线约束

1. **整体 UI 与城市横幅**：**民国月份牌 / 老上海海报风**
   - 暖宣纸底色 + 金色装饰艺术（Art-Deco）双线角花边框 + 宋体系复古衬线标题 + 墨青（`#163632`）主色 + 朱砂（`#9f3020`）印章点缀。
   - 城市横幅保持暖色工笔月份牌绘景风（参考 [sample_city_guangzhou.jpg](tools/art/samples/sample_city_guangzhou.jpg)、[sample_city_shanghai.jpg](tools/art/samples/sample_city_shanghai.jpg)）。
2. **人物肖像（红线，用户明确反馈）**：
   - **必须写实照片风，严禁油画 / 插画感**。统一为 1920s 民国老照相馆手工上色复古写真风格（皮肤肌理、柔和窗光、细微胶片颗粒、暖棕米白影调）。
   - **服饰必须严格符合时代背景，整体向北洋时期靠拢**：不得出现现代领型、现代军装或时代错位元素。`tools/art_manifest.cjs` 已内置北洋高级礼服/常服、黄埔早期棉布军装、西北军灰布服、红军粗布军装、各省督军服、藏系/马军/列强军服及长衫/中山装/西装映射。
   - **统一无框纯底生成**：AI 自带相框风格不一，全部生成纯米灰底无框半身像；界面统一通过 CSS `.avatar` + `.avatar::after` 绘制 3:4 双线金框（参考 [real_beiyang_general.jpg](tools/art/samples/real_beiyang_general.jpg)、[real_civil_official.jpg](tools/art/samples/real_civil_official.jpg)、[real_nra_officer.jpg](tools/art/samples/real_nra_officer.jpg)、[real_female_figure.jpg](tools/art/samples/real_female_figure.jpg)）。
   - 注意：生图模型不识别中文人名长相，名人特征写在 `tools/art_manifest.cjs` 的 `LOOKS` 字典中（约 51 位核心人物），扩充名人时请同步补全。
3. **舆图风格（已完成首版重制并随 `v1.0` 上线）**：
   - 清爽低饱和政治舆图（浅米青刻线海面、灰蓝/赭红/橄榄/芥黄/藕紫/鼠尾草绿政区色、深色清晰国界、金边圆章点位、带白色描边光晕的宋体城名）。
   - **禁止绘制内河与地形贴图**；保留三级铁路虚线、要隘、海航、反选高亮与易帜脉冲环。
4. **其他硬约束**：
   - 严守 1925–1945 民国时代用语。
   - `Glossary.term()` 必须保持 `<span role="button">`，不得改为嵌套 `<button>`。
   - 美国保持纯场外外交席；列强丢失所有据点后仅保留外交选项。

---

## 二、当前进度与留存资产清单（截至 `v1.0` 正式版）

| 模块 | 状态 | 位置 / 说明 |
| --- | --- | --- |
| 舆图重制（浅海刻线、低饱和色板、金边圆章、无河流） | **已上线 `v1.0`** | `build_data.py` `buildAtlasSVG()` + `web/app.js` `paintMap()` |
| 零 404 渐进式图片加载框架 + 3:4 双线金框头像 + 102px 城景头图 | **已上线 `v1.0`** | `build_data.py` 自动索引 `imgP`/`imgC`/`imgG`；`web/app.js` 按索引渲染 `<img>`，缺失或失败无缝回退矢量 SVG |
| 人物写实肖像（240×320 WebP） | **94 / 454 已入库** | `web/img/p/`（缺 360 张，执行 `status` 查看明细；v1.1 起用 3×3 多宫格出图，见下行） |
| 城市月份牌横幅（640×360 WebP） | **17 / 56 已入库** | `web/img/c/`（缺 `C16`–`C27`、`C29`–`C42`、`C44`–`C50`、`F01`–`F06`，共 39 张） |
| 军务装备版画小图（256×256 WebP） | **0 / 6（已预留 `g` 类型）** | `tools/ingest.py` 已支持 `g`（`g0`–`g5` 对应重机枪连/骑兵侦察营/迫击炮营/山野炮兵营/工兵通信营/铁甲汽车队） |
| Prompt 生成器与分批清单 | **已完备** | `tools/art_manifest.cjs` → `tools/art/manifest.json`、`batch_p1..p8.json`、`batch_c1.json` |
| 图片压缩入库与缺口检查脚本 | **已完备** | `tools/ingest.py`（支持 `p` / `c` / `g` / `status`） |
| 已确认参考样稿库（8 张 JPG） | **已归档** | `tools/art/samples/`（2 张 UI 效果图 + 4 张写实人像 + 2 张月份牌城景）；**低清副本 `samples/lite/*.webp` 供 Agent 查看（图像 token ≈1/4）** |
| 省 token 美术工具（v1.1 UI 分支） | **已完备** | `tools/split_grid.py`（3×3 多宫格一次出 9 张并切图入库）、`tools/img_sheet.py`（入库素材低清联络图）、`tools/ui_shot.py`（本地无头 Chrome 手机截图）；技能 `.agents/skills/wos-roc-art/SKILL.md` |
| UI 月份牌深化第一轮 | **已完成（纯 CSS）** | `web/style.css` 末尾「v1.1 月份牌 / Art-Deco」分区：宣纸顶栏+圆印章+图标资源条、金色导航瓷砖、面板角花、墨青页眉、军务大头像卡与绶带晋升按钮 |

### 已确认 UI 目标效果图
- 舆图主界面：[ui_mockup_map.jpg](tools/art/samples/ui_mockup_map.jpg)
- 军务整编页：[ui_mockup_military.jpg](tools/art/samples/ui_mockup_military.jpg)

---

## 三、待新对话继续推进的任务

1. **深化 UI 月份牌 / 装饰艺术视觉（对照 `tools/art/samples/ui_mockup_*.jpg`）**：
   - 顶栏改造：米色宣纸底色 + 金色双线角花 + 圆形印章 + 带小图标的资源条。
   - 主按钮 / 行动按钮：墨青底金边、`.hot` 朱砂印章按钮、面板四角 Art-Deco 装饰角花（CSS 伪元素）。
   - 军务页深化：大尺寸金框主官头像卡、红色绶带式晋升按钮、6 种战术加装瓷砖格（配 `web/img/g/g0..g5.webp` 版画插图）。
   - 底部导航：墨青底金色高亮 + 重绘线条图标；可选接入 Noto Serif SC（须保留本地宋体回退）。
   - 《申报》号外头版保持民国报纸风格。
2. **分批补齐 AI 图片资源**：
   - 剩余 **382 张人物写实肖像**（`tools/art/batch_p1..p8.json`，先 `status` 跳过已入库 ID）。
   - 剩余 **39 张城市月份牌横幅**（`tools/art/batch_c1.json`）。
   - 新增 **6 张装备版画插图**（1:1 白/米纸底孤立器物线稿淡彩，分别对应 `g0` 重机枪连 / `g1` 骑兵侦察营 / `g2` 迫击炮营 / `g3` 山野炮兵营 / `g4` 工兵通信营 / `g5` 铁甲汽车队）。
   - **生图并发提示**：此前同时开 9 个生图子代理曾触发第三方配额限流（~70% 节流），建议新对话控制为 **2–3 个并行批次**、每批完成后立即入库、构建并提交上线。

---

## 四、续接命令速查

> 所有构建与测试脚本已解除硬编码路径，在克隆目录根路径直接可执行。

```bash
# 1. 查看当前肖像与城市图片缺口
python3 tools/ingest.py status

# 2. 入库新生成的图片（自动裁剪压缩为 webp）
python3 tools/ingest.py p H010=/path/to/h010.jpg ...   # 240x320 q80 -> web/img/p/
python3 tools/ingest.py c C16=/path/to/c16.jpg ...     # 640x360 q78 -> web/img/c/
python3 tools/ingest.py g g0=/path/to/g0.jpg ...       # 256x256 q80 -> web/img/g/

# 3. 若修改了 tools/art_manifest.cjs 的 Prompt 或 LOOKS 字典，重新导出清单
node tools/art_manifest.cjs

# 4. 重建数据索引（自动扫描 web/img/{p,c,g}/*.webp 写入 DB.imgP/imgC/imgG）与离线包
python3 build_data.py
python3 build_bundle.py

# 5. 全套自动化测试（须 100% 通过）
node web/test_timeline.cjs && node web/test_kernel.cjs && node web/test_events.cjs && python3 tools/gateway.py --selftest
```

### 部署与分支说明
- **仓库**：`tengspopvc-netizen/wos-roc`
  - `main`：完整源码 + `tools/` + `web/`（含 `img/` 与 `test_*.cjs`）+ `saves/` + 本文档（新对话默认克隆此分支）。
  - `gh-pages`：GitHub Pages 线上发布目录（仅放 `web/` 运行时文件及 `img/`、`standalone.html`、`README.md`、`UI与美术分叉交接手册.md`、`.nojekyll`）。
- **线上网址**：https://tengspopvc-netizen.github.io/wos-roc/（备用：`standalone.html`）
- **Google Drive 留存目录**：`WOS民国`（ID：`19I_03QubrAdc0Y7BgYzmCQKkqJZmPvvo`；存档子目录 `saves` ID：`1ydy9x-AsqUPF5bDnu0BV1puOpR4dop9k`）。
- **版本规范**：当前正式基线为 `v1.0`；UI 与美术大改完结后可按计划升为 `v1.1`（或按用户指定版本号），同时同步 `build_data.py`、`build_bundle.py`、`web/index.html`、`web/test_timeline.cjs`。
- **操作注意**：不要在同一条命令里串联 `gh` 与 `git`；不要打印 token。

---

## 五、新对话开场提示词模板（可直接复制使用）

```text
我们继续推进《WORLD OS · 民国沙盘》(WOS-ROC) 的 UI 与美术重制（代码与已产出素材已在 GitHub 仓库 tengspopvc-netizen/wos-roc 的 main 分支留存）。
请先阅读根目录的 UI与美术分叉交接手册.md，查看 tools/art/samples/ 下的样稿，并运行 `python3 tools/ingest.py status` 检查剩余图片缺口。
本轮要求：
1. 严格保持已拍板风格：UI 与城市横幅走民国月份牌/老上海海报风；人物头像必须写实照片风（1920s 照相馆手工上色写真、严禁油画感、服饰向北洋时期靠拢、统一无框纯底由 CSS 加双线金框）；地图保持清爽无河低饱和政治图。
2. 先完成 UI 深化（对照 ui_mockup_map.jpg / ui_mockup_military.jpg），同时用低并发（2–3 批）继续补齐剩余人物写实肖像、城市横幅与 6 张军务装备版画。
3. 每完成一批就运行测试并同步上线 gh-pages 和 main 分支，保持 v1.0+ 版本存档兼容。
```
