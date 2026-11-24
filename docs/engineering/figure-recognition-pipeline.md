# 图表识别流程（图表识别 2.3.0）

本页说明 PaperDesk 自动识别论文图表的完整流程：每一步做什么、用什么规则和数字、调用哪个库，并配有真实论文页上的效果。代码在 `app/backend/analysis/figures.py`，文件开头的注释与本页的步骤编号一一对应。工作记录见 [ENG-20261123-001](2026-11-23-001-figures-structure.md)。

- 适用版本：**图表识别 2.3.0**（表注范围与图片表格，ENG-20261123-008）。规则变化时更新本页。
- 版本号：跟所用的库一样，用“名称 + 三段版本号”，例如 PyMuPDF 1.26.5、Claude Opus 5.5。名称说明这是什么，三段数字说明改动有多大，具体改了什么写在下表里。这个版本号只用在文档和对话里，应用界面不显示。
  - 第一位（主版本）：找图表的基本做法变了，例如从“先找图形”改成“从图注出发”。
  - 第二位（次版本）：能认出新的情形，例如侧边图注、表注在表格下方。
  - 第三位（修订号）：只修错，不新增能认出的情形。
  - 只整理代码、结果不变：不升版本。程序区分新旧结果不靠版本号，而是按规则代码文件自动算出的指纹（`backend.analysis.jobs.rules_version`）：代码一改，每篇论文下次打开时自动重新识别一次。

  | 版本 | 改了什么 | 200 篇样本：图号／表号找到率 | 工作记录 |
  |---|---|---|---|
  | 图表识别 1.0.0 | 先找图形区域，再在附近找图注 | 79.3%／50.9% | ENG-20261120-004 起 |
  | 图表识别 2.0.0 | 改为从可靠的“Figure N / Table N”图注出发找区域；“Figure 3 shows …”这类正文不算图注；文本框不算图 | 91.3%／90.8% | [ENG-20261122-009](2026-11-22-009-figures-caption-anchored.md) |
  | 图表识别 2.1.0 | 页眉页脚色条不算图；认出侧边图注；图注与整页图分在相邻两页时也能配上 | 94.0%／91.1% | [ENG-20261122-022](2026-11-22-022-figures-3.md) |
  | 图表识别 2.2.0 | 表格修补：按整篇判断表注在表格上方还是下方；三线表在表注上方、下方、侧边都找；分段画的横线、并排的两半表格、底色表头、中英双语表注、单列表 | 94.1%／94.5% | [ENG-20261123-005](2026-11-23-005-table-recognition-fixes.md) |
  | 图表识别 2.3.0 | 表注的范围：表注和表格文字在同一块时到表格顶线为止；只有编号的表注（“TABLE V”）并入下面的标题；编号后换行接数字的仍是表注；表注印在表格框里时配这张表。新增第 e 步图片表格：画出来或贴成图片的表格按整页统一方向配给表注，并框入顶线和底线 | 94.1%／96.0% | [ENG-20261123-008](2026-11-23-008-table-caption-extent.md) |
- 实例图：用论文页面截图标注，不进 Git，保存在本机 `archive/engineering/2026-11-23-001-figures-structure/steps/`（生成脚本 `render_steps.py`、`render_extra.py`，各步的决策记录在 `steps.json`）。同样的图和决策记录也发在私有 artifact [图表识别流程](https://claude.ai/artifact/CEGyWaWD78AbkhPwCEnU8H)（由 `build_page.py` 生成）。
- 图例：橙框为图注；绿实框为识别结果；灰色虚框为无图注候选（界面不显示）；蓝色虚框为表格线索；灰色底为正文；红框为页眉页脚或色条；紫框为位图；青框为矢量图。

## 用什么库、什么模型

| 用途 | 库与函数 | 说明 |
|---|---|---|
| 读文字块 | PyMuPDF 1.26.5 `page.get_text('dict', flags=…)` | 每块文字的位置、每行方向、每段的字体和字号 |
| 读位图 | PyMuPDF `page.get_image_info()` | 页面上每张嵌入图片的位置 |
| 读矢量图 | PyMuPDF `page.get_drawings(extended=True)`、`page.cluster_drawings(...)` | 读出所有画出的路径（含裁剪层级），相距 10pt 内的聚成一团 |
| 找有线表格 | PyMuPDF `page.find_tables(strategy='lines_strict')`；三线表用 `page.get_drawings()` 找横线，再在线框内调用 `find_tables(vertical_strategy='text', horizontal_strategy='text')` 切单元格 | 网格表与三线表 |
| 无线表格切单元格 | PyMuPDF `page.get_text('words', clip=…)` | 按基线分行，按竖向空白切列（本模块自写） |
| 坐标换算 | `backend.reading.pdf` 的 `extracted_bounds`、`normalized_rect` | 页面旋转时的坐标转换；结果存为相对页面的 0–1 坐标 |
| 图注判断、页眉比对 | Python 标准库 `re` | 正则表达式 |
| 结果缓存 | `backend.analysis` 分析服务 | 按 PDF 字节的 sha256 和规则代码指纹缓存，在独立子进程中运行 |

**模型：不使用任何机器学习模型。** 全部是基于 PDF 内部结构（文字、图片、画线）的规则。QA 曾试过版面检测模型（Docling heron / heron-101 / egret-m），只在测试原型中使用，没有进入产品（见 QA-20261122-001）。

## 一图看懂

**核心思路只有一句话：先找图注（“Figure 3”“Table 2”），再从图注出发去找它的图或表。** 找不到图注的图形不显示。

代码都在 `app/backend/analysis/figures.py`。图里每个框写着对应的函数名，在文件里搜函数名就能找到；这里不写行号，因为行号会随修改变。函数名不加下划线，名字直接说明做什么（`find_rules` 找横线、`pair_figures` 给图注配图、`vote_table_side` 投票判断表注方向）。

下面四张图从粗到细，建议按顺序看：

1. 总流程：一篇 PDF 依次经过哪几步。
2. 一个图注的去向：图注和表注各自依次试哪几步，在哪一步配上。
3. 每页共享的状态和共用函数：各步之间靠什么传递“谁被占了”，哪些函数被好几步共用。这是改代码时最容易出错的地方。
4. 改完代码怎么确认没改坏，附可以照抄的命令。

各步内部的细节（3a 有线表格、3b 图）在后面对应的小节里另有流程图。本节的说法在 2026-11-23 由三个独立 agent 对照代码逐句核过，核出的问题已改正。

### 图 1 总流程

```mermaid
flowchart TD
  PDF["一篇 PDF<br/>scan"] --> L
  subgraph L["① 整篇预扫描，每篇一次：read_layout"]
    direction TB
    L1["读每页文字块 read_blocks<br/>表注到表格顶线为止 caption_cut<br/>只有编号的表注并入标题 join_titles"]
    L2["全文事实 facts<br/>正文字号 body · 重复页眉页脚 repeated · 是否双栏 columns"]
    L3["表注在表格上方还是下方<br/>vote_table_side → table_side, table_side_sure"]
    L1 --> L2
    L1 --> L3
  end
  L --> P
  subgraph P["每一页重复：scan_page"]
    direction TB
    P2["② 每页分类 PageView<br/>文字：图注 / 正文 / 小字 / 页面杂项<br/>图形：位图 / 矢量图 / 色条 / 文本框"]
    PE["表格线索 table_evidence（本页有表注才找）<br/>网格表 find_tables · 三线表 find_ruled_tables"]
    PA["③a 有线表格 pair_line_tables"]
    PB["③b 图 pair_figures"]
    PC["③c 无线表格 pair_text_tables"]
    PD["③d 侧边 pair_side"]
    PX["③e 图片表格 pair_picture_tables"]
    P4["④ 同号去重，留框大的 one_per_label"]
    P5["⑤ 没人要的大图形 find_uncaptioned<br/>（保存但界面不显示）"]
    P2 --> PE --> PA --> PB --> PC --> PD --> PX --> P4 --> P5
  end
  P --> S6["⑥ 跨页图注 pair_facing_pages<br/>图注在这页、整页图在前一页或后一页"]
  S6 --> OUT["图表列表：页码、位置、类型、单元格、图注"]
  OUT --> C["缓存：PDF 字节 + 规则代码指纹 rules_version<br/>指纹算的是 figures.py 和 reading/pdf.py 两个文件"]
  C --> UI["打开论文时叠加人工校正<br/>FigureCatalog.overlay"]
```

### 图 2 一个图注的去向

第 ③ 步的五个小步按 a→b→c→d→e 的固定顺序执行。每一步只处理前面还没配上的图注；一旦配上，后面的步骤就不再碰它。

```mermaid
flowchart TD
  CAP{"图注还是表注？<br/>caption_label"}
  CAP -->|"图注 Figure / 图"| FB["③b 向上、向下串图形<br/>每一段空白（包括图注到第一块）≤ 45pt FIGURE_GAP"]
  FB -->|配上| OK["得到一个框"]
  FB -->|没配上| FD["③d 左右 40pt 内的图形 SIDE<br/>上下叠着的图形也按 45pt 串进来"]
  FD -->|配上| OK
  FD -->|没配上| F6["⑥ 先看前一页、再看后一页：<br/>那一页没有任何图注，<br/>又有占页面 25% 以上的没人要的图形"]
  F6 -->|配上| OK
  F6 -->|没配上| MISS["漏掉"]

  CAP -->|"表注 Table / 表"| TA["③a 第一轮：上下 60pt 内的网格表或三线表 NEAR<br/>几个表注抢同一张表时依次比：<br/>表注背后有没有表格文字 → 方向 → 距离 → 阅读顺序"]
  TA -->|配上| OK
  TA -->|没配上| TA2["③a 第二轮：左右 40pt 内<br/>还没被用掉、也不属于别的表注的表格线索"]
  TA2 -->|配上| OK
  TA2 -->|没配上| TC["③c 先下方、再上方<br/>对齐的文字块，块与块之间空白 ≤ 25pt TABLE_GAP"]
  TC -->|配上| OK
  TC -->|没配上| TE["③e 表格是图片或画出来的字：<br/>按整页统一方向取图形"]
  TE -->|配上| OK
  TE -->|没配上| MISS
```

- **表注不会走 ⑥**，跨页只给图注用。
- **③d 对表注也会再试一次，但实际不会多配上。** 它的条件和 ③a 第二轮完全相同，中间的 ③b、③c 又不会动表格线索。所以修侧边表格要改 ③a，不要改 ③d。
- **先后顺序有副作用：** 图（③b）在无线表格（③c）之前，一张紧挨图的无线表格，文字可能已经被图当作“图里的小字”包进去了。试过把 ③c 提前，全库整体变差，没有采用。

### 图 3 每页共享的状态和共用函数

一页之内，五个小步主要靠下面这块“共享状态”传递信息：**后面的步骤只能用前面剩下的。** 改任何一步，都可能改变它后面所有步骤能看到的东西。

```mermaid
flowchart LR
  P2["② PageView<br/>图注 captions · 障碍物 obstacles · 图形 graphics<br/>（建好后不再改，只有图形的“已占”标记会变）"]
  subgraph STEPS["③ 按顺序执行"]
    direction TB
    A["③a 有线表格"] --> B["③b 图"] --> C["③c 无线表格"] --> D["③d 侧边"] --> X["③e 图片表格"]
  end
  BOARD["共享状态，一页一份<br/>━━━━━━━━━━<br/>图形是否已被占 Graphic.claimed<br/>表格线索是否已用 evidence[i][3]<br/>已配好的区域 regions<br/>已配上的图注 matched<br/>结果 found"]
  P2 --> STEPS
  STEPS <-->|"每一步：先看还剩什么没被占<br/>配上以后：登记占了什么"| BOARD
  BOARD --> N["④ 去重 → ⑤ 没人要的大图形 → ⑥ 跨页"]
```

| 状态 | 在哪里 | 谁写 | 谁读 |
|---|---|---|---|
| 图形是否已被占 `Graphic.claimed` | `view.graphics` | 3a–3e 配上时（`PageView.claim`、`PageView.absorb`） | `grow`、`text_rows`、`side`、第 ⑤ 步 |
| 表格线索是否已用 `evidence[i][3]` | `scan_page` 里的 `evidence` | 3a、3d | 3a、3d |
| 已配区域 `regions` | `scan_page` | 3a–3e | 经 `band` 读：`grow`、`text_rows`、`with_labels`、3e；第 ⑤ 步。**③d 找侧边图形时不看它**，只看 `claimed` |
| 已配图注 `matched` | `scan_page` | 3a–3e | 3d、3e、`scan_page` 末尾（交给第 ⑥ 步的未配图注） |
| 结果 `found` | `scan_page` | 3a–3e | 第 ④ 步 |
| 整篇事实 `facts` | `read_layout` | 第 ① 步 | `PageView`（正文字号、页眉、双栏、表注方向） |

**被好几步共用的函数和常数。** 改其中任何一个，下表右列的步骤都会跟着变，不能只看自己负责的那一步：

| 函数或常数 | 做什么 | 用在 |
|---|---|---|
| `caption_label` | 判断一段文字是不是图注、什么编号 | ① 表注方向投票、② 分类、④ 去重 |
| `find_ruled_tables` 里自己的表注判断 | 三线表从哪些表注出发、到哪个表注为止 | 表格线索。**它不用 `caption_label`**，而是在原始文字块（`get_text('blocks')`）上用正则 `^\s*(?:Table\|表)\s*[\dIVX]+`：不认 `Table S3`；“Table 3 shows…”这类正文也会让它停；另一栏的表注也会让它停。改图注规则时两处要一起看 |
| `find_rules` | 找横线 | ① 表注截断和投票、表格线索、③e |
| `PageView.span` | 图注所在那一栏的左右范围（双栏且图注不跨中线时取半页，否则整页） | 3a、3b、3c、3e |
| `PageView.band` | 从图注往上或往下能找多高：到最近的挡路的东西为止。**只算左右和图注（或已找到的部分）重叠 30% 以上的障碍物**，同一栏里偏在一边的正文挡不住 | 3b、3c、3e、`with_labels`，以及经 `text_rows` 的 3a |
| `PageView.grow` | 在这个范围里把图形从近到远串起来 | 3b（间隔 45pt）、3e（间隔 25pt） |
| `PageView.text_rows` | 把对齐的文字块串成表格 | 3c 找无线表格；**3a 也用它**判断“表注背后有没有表格文字” |
| `is_beside`、`owned_by_other` | 是否在表注旁边；是否属于别的表注 | 3a 第二轮、3d |
| `FIGURE_GAP` | 图形之间允许的最大空白 | 3b，以及 3d 的侧边图 `PageView.side` |
| `PageView.claim`、`PageView.absorb` | 登记图形已被占 | 3a–3e 全部 |

很多阈值是直接写在代码里的数字，没有起名字，例如聚类距离 10pt、判断双栏的 55% 和中线 ±15pt、投票用的 20pt、各处的 0.8／0.6／0.3 重叠比例。改之前在函数里搜一下数字。

### 图 4 改完代码怎么确认没改坏

```mermaid
flowchart TD
  A0["改代码之前：保存当前版本，跑一遍全库作为基线"] --> A["改 figures.py"]
  A --> B["在 test_figure_catalog.py 加一条测试<br/>用构造出的小 PDF 复现这个情形"]
  B --> C["跑测试"]
  C --> D["改后再跑一遍全库，和基线对比"]
  D --> E{"有变化的页"}
  E --> F["画图：红虚框为改前，绿框为改后"]
  F --> G["逐页判断：变好 / 变差 / 相同 / 有好有坏<br/>按 JUDGE.md，可多个 agent 分批看"]
  G -->|有变差的页| H["用决策记录 trace 查是哪一步、为什么"]
  H --> A
  G -->|没有变差| I["按含义升版本号，更新本页版本表<br/>写工程记录"]
  I --> J["run_qa.py full → 提交 → 部署"]
```

**照抄的命令**（都在 `app/` 目录下、用 `.venv/bin/python` 运行；全库一遍约 5 分钟，6 个进程并行，只读正式库）：

```bash
cd /Users/boyden/Documents/PaperDesk/app
T=/Users/boyden/Documents/PaperDesk/archive/engineering/2026-11-23-008-table-caption-extent   # 对比和画图脚本
W=/Users/boyden/Documents/PaperDesk/archive/engineering/<你的工作编号>                       # 自己的文件夹，每人一个
mkdir -p $W/changes

# 0. 改代码之前：保存当前版本，跑基线
git show HEAD:app/backend/analysis/figures.py > $W/figures_before.py
.venv/bin/python $T/run_all.py $W/figures_before.py $W/before.jsonl.gz

# 1. 改代码、加测试之后
.venv/bin/python -m pytest -q tests/backend/test_figure_catalog.py tests/backend/test_analysis_jobs.py

# 2. 改后跑全库，对比（compare.py 把 changed.json 写到当前目录，所以在自己的文件夹里运行）
cp backend/analysis/figures.py $W/figures_after.py
.venv/bin/python $T/run_all.py $W/figures_after.py $W/after.jsonl.gz
(cd $W && /Users/boyden/Documents/PaperDesk/app/.venv/bin/python $T/compare.py before.jsonl.gz after.jsonl.gz)

# 3. 把有变化的页画出来，交给人或 agent 按 $T/changes3/JUDGE.md 判断
.venv/bin/python $T/render_changes.py $W/before.jsonl.gz $W/after.jsonl.gz $W/changes

# 4. 提交前的全量 QA（只想快一点时，可先跑 figures 套件）
.venv/bin/python scripts/qa/run_qa.py full
```

- `compare.py` 第一行输出 200 篇样本的图号、表号找到率（真值在 `archive/qa/runs/2026-11-22-001-figure-recognition/results.jsonl`）。它只说明“编号找没找到”，框全不全必须看图。
- **只整理代码、不改结果时**，对比应当是全库逐字相同。`compare.py` 允许 0.002 的位置误差，也不比单元格，所以这种情况要逐篇比较 `items` 是否完全一样；`seconds` 是计时，每次都不同，不要比。
- **正式库会变**（导入或删除论文）。两次运行之间若库有变化，只比两次都有的论文。
- **脚本只在这台电脑上能用：** 它们不在 Git 里，路径写死为 `/Users/boyden/Documents/PaperDesk/app`，在 git worktree 里运行时导入的仍是主目录的 `backend`。
- **用户的人工校正：** 框的位置一变，原来挂在这个框上的人工校正或隐藏，只有在新框与旧框重叠 50% 以上时才会自动挂回（`FigureCatalog.overlay`）。改动大时，查一下变化的论文在 `figure_regions` 里有没有校正。
- **决策记录（trace）的用法：**

  ```python
  # 在 app/ 下用 .venv/bin/python 运行
  import sqlite3, pymupdf
  from backend.analysis.figures import scan
  con = sqlite3.connect('file:data/library.sqlite3?mode=ro', uri=True)
  fn = con.execute("select filename from papers where id like ?", ('8508d341%',)).fetchone()[0]
  trace = []
  with pymupdf.open('data/pdfs/' + fn) as doc:
      scan(doc, lambda done, total: None, trace)
  print([t for t in trace if t['page'] == 10])
  ```

  每条是 `{'page', 'step', 'caption', 'result', 'why'}`。步骤名有：`1 layout`、`grid table`、`ruled table`、`a line table`、`b figure`、`c text table`、`d side`、`e picture table`、`4 one per label`、`5 uncaptioned`、`6 facing page`。几处要注意：
  - **3a 只记“配上了”，不记“没配上”和被排除的候选**；所有记录都不带框的位置。查“两个表注抢错表”时，要另外打印 `table_evidence(page)` 和 `facts['table_side']` 来看。
  - `1 layout` 的 page 是 0，result 是 `above` 或 `below`；`ruled table`、`grid table` 的 result 是 `skipped`，带 `rect`；`4 one per label` 的 caption 写作 `image 3`／`table 2`；`6 facing page` 的 caption 是图注原文的前 40 个字。

### 改什么，去哪里

| 想改的现象 | 先看哪一步 | 函数 | 相关常数 |
|---|---|---|---|
| 某段文字被当成（或没被当成）图注 | ①② | `LABEL`、`caption_label`、`PROSE`、`PROSE_NEXT_LINE`；块里中途开始的图注 `starts_caption`；表注截断 `caption_cut`；编号并标题 `join_titles`；双语图注合并 `PageView.sort_text`。**另外改 `find_ruled_tables` 里的表注正则** | `CAPTION_PAIR` |
| 正文被当成图里的小字，或反过来 | ② | `is_body`、`PageView.sort_text`、`PageView.settle_text` | — |
| 页眉页脚、色条被框进图里 | ①② | `read_layout`（`repeated`）、`PageView.mark_bars` | `PAGE_EDGE`、`HEADER_ZONE`、`BAR_*` |
| 图只框了一部分面板 / 框进了正文 | ③b | `pair_figures`、`PageView.grow`、`PageView.band`、`PageView.with_labels` | `FIGURE_GAP`（也影响 3d）、`BELOW_BIAS` |
| 三线表没找到、框少了行或表头 | 表格线索 | `find_rules`、`find_ruled_tables`、`start_levels`、`header_top`、`ruled_cells` | `RULE_REACH`、`RULE_BAND`、`RULED_DEPTH`、`RULED_ROW`、`MIN_RULES`、`PARTS_FILL`、`HEADER_GAP` |
| 两个表注抢错了表格 | ①、表格线索、③a | `vote_table_side`、`pair_line_tables`（第一轮的排除写在函数里面，第二轮才用 `owned_by_other`）、`PageView.text_rows`（排序第一条） | `NEAR` |
| 侧边表格没配上 | ③a 第二轮 | `pair_line_tables`、`is_beside`、`owned_by_other` | `SIDE` |
| 没有线的表格没找到 | ③c | `pair_text_tables`、`PageView.text_rows`、`TABLE_NOTE`（表注释让它停）、`text_cells` | `TABLE_GAP` |
| 图注在图旁边时没配上 | ③d | `pair_side`、`PageView.side`、`is_beside` | `SIDE`、`FIGURE_GAP` |
| 表格是图片，或者字是画出来的 | ③e | `pair_picture_tables`、`PageView.grow`、`find_rules`；`table_side_sure` | `TABLE_GAP` |
| 图注在另一页 | ⑥ | `pair_facing_pages`、`find_uncaptioned` | `FACING`、`SMALLEST_LEFTOVER` |

### 多人或多个 agent 同时改时

- **同一时间只让一个人（或一个 agent）改识别规则。** 范围是两个文件：`figures.py` 和 `backend/reading/pdf.py`（坐标换算）。缓存指纹算的是这两个文件，任何一处改动（哪怕只改注释，或者只改同一文件里管人工校正的 `FigureCatalog`）都会让每篇论文下次打开时重新识别一次。
- **按“问题页”分工，不要按步骤分工。** 上面的共用函数表说明，步骤之间共用很多函数，“我只管 3c”这种分法会互相踩。可以并行的是不改规则代码的事：找出错的页、看图判断、写测试用的小 PDF、写工程记录。
- **基线跟着提交走。** 每人用自己的文件夹（上面命令里的 `$W`），不要往别人的文件夹里写。前一个人的改动提交以后，下一个人必须从新的 HEAD 重新跑基线，不能沿用旧的 `before.jsonl.gz`。版本号由提交的那个人升。
- **看图判断可以分给多个 agent 并行：** 每个 agent 拿一批变化页，按 `JUDGE.md` 判断，把结果写到自己的 JSON 文件里（格式见 `JUDGE.md`），最后由改代码的人复核所有“变差”和“有好有坏”的页。
- 查“为什么这里没配上”时，用决策记录，不要猜；但要记住 3a 不记没配上的情况（见上）。

### 代码位置

| 步骤 | 入口函数 | 这一步用到的规则函数 |
|---|---|---|
| 总入口 | `scan` | 逐页调用 `scan_page` |
| 阈值数字 | 文件开头的常量 | `FIGURE_GAP`、`TABLE_GAP`、`NEAR`、`SIDE` 等 |
| 1 整篇预扫描 | `read_layout` | 读文字块 `read_blocks`；表注到顶线为止 `caption_cut`、`is_table_rule`；编号并标题 `is_label_only`、`join_titles`；表注方向 `vote_table_side` |
| 2 每页分类 | `PageView` | 认图注 `caption_label`；文字分类 `PageView.sort_text`；认正文 `is_body`；图形 `PageView.collect_graphics`、`visible_drawings`；色条 `PageView.mark_bars`；文本框 `PageView.mark_textboxes` |
| 表格线索 | `table_evidence` | 横线 `find_rules`；三线表 `find_ruled_tables`；补表头 `header_top`；切单元格 `ruled_cells`、`table_cells` |
| 3a 有线表格 | `pair_line_tables` | 第一轮的排除写在函数里面；排序第一条用 `PageView.text_rows`；第二轮（侧边）用 `is_beside`、`side_gap`、`owned_by_other` |
| 3b 图 | `pair_figures` | 串图形 `PageView.grow`；图内文字 `PageView.with_labels`；本栏范围 `PageView.span`；停止位置 `PageView.band` |
| 3c 无线表格 | `pair_text_tables` | 串行 `PageView.text_rows`；切列 `text_cells` |
| 3d 侧边 | `pair_side` | 旁边的图形 `PageView.side` |
| 3e 图片表格 | `pair_picture_tables` | 复用 `PageView.grow`、`find_rules` |
| 4 同号去重 | `one_per_label` | |
| 5 无图注大图形 | `find_uncaptioned` | |
| 6 跨页图注 | `pair_facing_pages` | |
| 缓存指纹 | `backend/analysis/jobs.py` 的 `rules_version` | |
| 叠加人工校正 | `FigureCatalog.overlay` | |
| 测试 | `app/tests/backend/test_figure_catalog.py` | |

调用 `scan` 时传入一个列表作为 `trace`，每个决定都会追加一条记录；用法、步骤名和注意事项见上文“图 4”下的“决策记录”。产品运行时不开启，结果与是否开启无关。

---

## 1. 整篇预扫描 `read_layout`

**做什么：** 先把整篇看一遍，得出全文统一的事实，后面每页都要用到。

**规则：**
- 读出每页所有文字块。如果一块中间有一行换了字体或字号，并且以“Table 2”“Figure 3”这类图注开头，就从这一行切开。这种情况常见于图注紧贴在表格注释下面。
- **正文字号：** 横排文字里字数最多的那个字号（按 0.5pt 取整）。
- **重复的页眉页脚：** 在页面上下各 12%（`HEADER_ZONE`）的范围内，同一段文字（数字都当成“#”，只取前 60 个字）出现在同一高度，并且至少出现在四分之一的页面上（最少 2 页），而且含有字母或汉字。
- **单栏还是双栏：** 看长段落（至少 150 字、至少 3 行）。宽度不到页宽 55% 的段落多于更宽的段落，就判为双栏。
- **表注在表格上方还是下方（`vote_table_side`）：** 每个表注投一票：下方 20pt 内有横线（表格的顶线），票投“上方”；上方 20pt 内有横线（表格的底线），票投“下方”。两边都有或都没有的不投。票多的一方为准，平票按“上方”；一票都没有时也按“上方”，并记 `table_side_sure = False`（意思是“这是猜的”）。用到这个方向的地方：3a 第一轮排除别人的表格和候选排序（排在“表注背后有没有表格文字”之后，见 3a），`owned_by_other`，以及 3e。**只有 3e 会看 `table_side_sure`**，3a 即使方向是猜的也照样用。投票用的是第 ① 步截断、并标题之后的表注；双语表注的两行各投一票。

**库：** `page.get_text('dict')`、`page.get_drawings()`（只在有表注的页上读一次画线）、`re`。

**实例：** `step1-layout.jpg`。论文为 *Computational image features of immune architecture…*（J Immunother Cancer），第 3 页。
- 结果：正文字号 10.0pt；双栏；重复页眉页脚有 3 条，分别是页脚的期刊引用行“azarianpour s, et al. j immunother cancer #;#:e#…”和两条“open access”。
- 图中红色虚线是页面上下 12% 和 6% 两条界线，红框是被认出的重复页眉页脚，灰底是参与单栏/双栏判断的长段落。

## 2. 每页分类 `PageView`

**做什么：** 把一页上的每个文字块和每个图形归类，并决定哪些东西会挡住后面找图。

**文字块分四类（竖排文字一律跳过，比如页边的“Downloaded from…”）：**
1. **图注：** 以 `Figure`、`Fig.`、`图`、`Table`、`表` 加编号开头（编号可以是 `S2`、`IV`）。编号后面紧接的如果是小写单词、`)`、`,`、`;` 或数字，就判为正文引用（如“Figure 3 shows…”），不算图注。
2. **页面杂项：** 在页面最上或最下 6%（`PAGE_EDGE`）以内；或者是第 1 步找出的重复页眉页脚，并且位于上下 12% 以内。
3. **正文：** 同时满足：字号与正文字号相差不超过 0.6pt；横排；数字占比不到 30%；平均每行至少 30 个字；总字数至少 80，或至少 2 行且至少 40 字。
4. **其他小字：** 剩下的文字，比如坐标轴标签、图中字母、表格单元格。

**图形分四类：**
- **位图：** 宽高都至少 8pt 的嵌入图片。
- **矢量图：** 画出的路径先按裁剪区域截掉看不见的部分；再去掉宽度超过页宽 60% 的细线（页眉线、分栏线）；剩下的相距 10pt 以内的聚成一团；去掉占页面 85% 以上的整页边框。
- **色条（页眉页脚条）：** 高度不到页高 6%（`BAR_HEIGHT`），并且下沿在页顶 9% 以内（`BAR_TOP`）或上沿在页底 7% 以内（`BAR_BOTTOM`）。当作页面杂项。
- **文本框：** 一个矢量框不和位图重叠，框里正文的面积超过框的 30%，并且框里画出的路径不超过 6 条。这是加了边框或底色的文字段，不算图。

**整理：** 落在图形里面的正文改为“其他小字”（图里的文字）；落在图形里面的页眉词也改为图里的文字。同类型、同编号、上下相距不到 12pt（允许重叠 3pt）的两个图注合并为一个，例如中文期刊的“表 3”下面紧接着“Table 3”，这样一张表只配对一次。

**挡路的东西（障碍物）：** 图注、正文、页面杂项、色条。第 3 步找图或找表时碰到它们就停。

**另外记下：** 以 `Note`、`Abbreviation`、`Source`、`*`、`†` 等开头的表格注释。无线表格串到这里就停。

**库：** `get_text('dict')`、`get_image_info()`、`get_drawings(extended=True)`、`cluster_drawings()`。

**实例：** `step2-classify.jpg`，与第 1 步是同一页。
- 这一页有 1 个图注（橙）、3 块正文（灰底）、1 张位图（紫，就是那张流程图）、1 条色条（红，页顶的深色“Open access”条）。
- 底部期刊引用行是页面杂项（红框）。
- 色条被认出来以后，2.0.0 中“图把页顶色条一起框进去”的错误就消失了。

## 3. 每页配对

五小步按 a→b→c→d→e 的顺序做（见图 2）。一个图形一旦被某个图注占走，后面的图注就不能再用；已经配好的区域对后面的 `band` 也算障碍物，但 3d 找侧边图形时只看图形是否已被占，不看已配区域。

### 3a. 有线表格 `pair_line_tables`

**做什么：** 把表注配给它旁边画了线的表格。

分两段：先在本页找出所有“表格线索”（不管属于哪个表注），再把线索分给表注。

```mermaid
flowchart TD
  subgraph EV["找线索 table_evidence（每页一次，3a 和 3d 共用）"]
    direction TB
    E1["网格表：find_tables(strategy='lines_strict')<br/>至少 2×2"]
    E2["横线 find_rules<br/>长于 60pt；分段画的拼成一条"]
    E3["三线表 find_ruled_tables<br/>从每个表注的下方、上方、侧边找起点线<br/>同宽的线 ≥ 3 条 MIN_RULES"]
    E4["补表头 header_top（只对往下找到的）<br/>排除柱状图 · 切单元格 ruled_cells<br/>切不出 3 行以上的整张丢掉"]
    E5["去重：与已有线索重叠 70% 以上的不再收"]
    E2 --> E3 --> E4
    E1 & E4 --> E5
  end
  EV --> PAIR
  subgraph PAIR["分给表注 pair_line_tables"]
    direction TB
    Q1["每个表注 × 每条线索：<br/>同一栏、上下相距 < 60pt NEAR？<br/>表注印在表格框里算 0pt"]
    Q2["排除属于别的表注的表格（写在函数里面）：<br/>表格在本表注“不习惯”的一侧，又紧挨另一个表注<br/>或在另一个表注旁边、又与本表注左右不重叠"]
    Q3["候选排序，依次比：<br/>① 表注背对这张表的那一边没有表格文字的优先（text_rows）<br/>② 表格在本篇表注习惯一侧的优先<br/>③ 距离近的优先 ④ 阅读顺序"]
    Q4["按顺序分配，每条线索、每个表注只用一次"]
    Q5["第二轮：剩下的表注找左右 40pt 内<br/>没被用掉、也不属于别的表注的线索<br/>is_beside · owned_by_other"]
    Q1 --> Q2 --> Q3 --> Q4 --> Q5
  end
  PAIR --> NEXT["还没配上的表注交给 ③c"]
```

**规则：**
- **横线：** 长于 60pt 的水平直线，或高不到 1.5pt 的细长实心矩形。同一高度上首尾相接的短线段（按列分段画的一条线）先拼成整条。
- 先在本页找表格线索，有两种：
  - **网格表：** `find_tables(strategy='lines_strict')` 找到的表，至少 2 行 2 列，至少有 2 个非空单元格。
  - **三线表：** 从每个表注向三个方向找起点：下方 85pt 内（`RULE_REACH`）、上方 85pt 内、侧边 40pt 内（`SIDE`，取和表注顶部齐平的那条线）。下方和上方都以离表注最近的那条线为准，取与它相距 16pt 内（`RULE_BAND`）的每种宽度各一条作起点，被更宽横线完全盖住的窄线（表头里的列下短线）不算。从起点沿同一方向，找左右端点相差不到 5pt 的同宽横线，直到下一个表注或 420pt（`RULED_DEPTH`）为止；往下和侧边找时，420pt 之后只要相邻两条线间隔不超过 100pt（`RULED_ROW`）就可以继续，但仍不越过下一个表注；往上找时没有这条延长。至少要有 3 条（`MIN_RULES`）。
  - **这里的“表注”是三线表这一步自己认的**：在原始文字块上用正则 `^\s*(?:Table|表)\s*[\dIVX]+` 判断，不用第 ② 步的 `caption_label`。所以 `Table S3` 不算；“Table 3 shows…”这类正文也会让搜索停下；另一栏的表注同样会让它停；图注不会让它停。
  - 一条整宽起点线下面凑不齐 3 条同宽线时，看它下面左右并排、更窄的几组线（左右两半或 3×2 的子表），每组单独成块；几组合起来要覆盖整宽线的 60% 以上（`PARTS_FILL`）；覆盖不到时，多半只是表头里的列下划线，不算。往上、侧边找时也用这条。同一表注、同一方向找到的几块合成一张表。
  - 表格最上面一行表头只有底色、没有横线时，把紧贴第一条横线、行距不超过 14pt（`HEADER_GAP`）的文字行补进来，遇到任何表注就停。只对从表注往下找到的表格做；往上、侧边找到的表格不补表头。
  - 区域里有 8 个以上里面没有字的窄实心色块（柱状图的柱子），就不算表格。
  - 再在这个线框里按文字对齐切单元格，至少 3 行、2–30 列；横线不少于 4 条时，允许只有 1 列。**切不出来时整张表都不算线索**（例如只有表头和一行数据的三线表）。
  - 网格表在前，三线表在后；一条三线表与已有线索（网格表或先找到的三线表）重叠 70% 以上就不再收，所以同一张表从两个表注各找到一次，也只留一条。
- 表格与表注在同一栏，上下相距不到 60pt（`NEAR`），就是一个配对候选。
  - 排除（第一轮，写在 `pair_line_tables` 里面，不是 `owned_by_other`）：本篇表注在表格上方时，位于本表注上方、又紧挨在另一个表注下方 60pt 内的表格，是那个表注的；表注在表格下方时反过来。注意：位于本表注“习惯一侧”的表格不做这项排除。
  - 与本表注在水平方向上完全不重叠、又在别的表注旁边的表格，留给那个表注。
- 多个表注抢同一张表时，依次比较：
  1. 表注背对这张表的那一边，如果用 `text_rows` 能串起 2 块以上文字（说明那边还有一张表），这个候选排后；改 `text_rows` 会影响这里；
  2. 表格位于本篇表注习惯的一侧的优先（方向是猜的也照样用）；
  3. 距离近的优先；
  4. 按阅读顺序。
- 上述都没配上的表注，如果旁边 40pt 内有还没用掉、也不属于别的表注（`owned_by_other`）的有线表格，在这一步直接配上（侧边表注），不再交给后面“按文字行串”。
- 决策记录里，这一步只记配上的，不记没配上和被排除的候选。

**库：** `find_tables`、`get_drawings`、`get_text('blocks')`。

**实例 1（正确）：** `step3a-ruled-ok.jpg`。*Hybrid Graph Convolutional Network…*（IEEE TMI）第 6 页。TABLE I 与 TABLE II 各自配上了下方的三线表（蓝色虚框是线索，绿框是结果）。决策记录：`table II paired, ruled table 4pt away`；`table I paired, ruled table 34pt away`。

**实例 2（2.1.0 有错，2.2.0 已修正）：** `step3ac-tables.jpg`。*Machine learning classification of texture features…*（BioMed Eng OnLine）第 6 页。Table 4 只框住了 AUC 一列，Table 5 只框住了 Features type 一列。原因是三线表规则在表注下方 85pt 内找“第一条横线”时，先碰到的是表头里某一列下面的短横线（比如 AUC 那一列），再往下又找到同样宽度的几条短线，于是凑出了一张只有一列宽的“三线表”（线索来源为 `ruled`），又因为离表注最近而先配上。只看“有没有找到 Table 4”的统计发现不了这类“框不全”的错，必须看图。

### 3b. 图 `pair_figures`（核心）

**做什么：** 从图注出发，把它上方或下方属于这张图的所有图形块串起来。

```mermaid
flowchart TD
  S["一个图注"] --> G1 & G2
  G1["向上 grow"] --> CH
  G2["向下 grow"] --> CH
  subgraph CH["grow 的做法（上下各做一次）"]
    direction TB
    C1["左右：在图注这一栏 span 里找图形<br/>高度：到挡住图注（或已找到的图形）的最近障碍物 band"]
    C2["范围内没被占的位图、矢量图<br/>小字可以当“桥”"]
    C3["从近到远串：每一段空白 ≤ 45pt 就接上<br/>（包括图注到第一块；小字桥也算一段）<br/>超过就停"]
    C4{"串到的图形比这一栏或图注更宽？"}
    C1 --> C2 --> C3 --> C4
    C4 -->|"是，按新宽度再来（最多 3 轮）"| C1
  end
  CH --> PICK{"两边都有？"}
  PICK -->|"选第一块离图注更近的一边<br/>向上那边少算 8pt BELOW_BIAS"| CORE
  PICK -->|只有一边| CORE
  CORE["先收与图注水平重叠的图形<br/>其余的逐个加：加了不吞进正文才收"] --> CLAIM["标记这些图形已被占 claim"]
  CLAIM --> LAB["包进贴着图形的小字<br/>面板字母、坐标轴标题 with_labels"]
  LAB --> CUT{"框盖住了正文？"}
  CUT -->|是| COL["裁回图注这一栏"]
  CUT -->|否| DONE
  COL --> DONE["记入 regions / found / matched<br/>框里剩下的小图形也标为已占 absorb"]
```

**规则：**
1. 只在图注所在的那一栏里找。双栏论文里，图注跨过页面中线时用整页宽度。
2. 向上找一遍、向下找一遍。每个方向都从图注一直延伸到最近的障碍物（正文、其他图注、页面杂项、色条、已配好的区域）为止。只有左右与图注（或已找到的图形）重叠 30% 以上的障碍物才算挡住；同一栏里偏在一边的正文挡不住。
3. 在这个范围里，把位图和矢量图按与图注的远近排好，从近到远串：每一段空白（包括图注到第一块）不超过 45pt（`FIGURE_GAP`）就接上，否则停止。所以把 45pt 调大，不只放宽“图注到图”的距离，也会把更远的、别的图的图形串进来。中间夹的其他小字可以当作“桥”。
4. 找到的图形比这一栏或比图注宽时，就按新的宽度重新找一遍，一共最多三轮。
5. 上下两边都找到图形时，选第一块更近的一边（这个距离从上一段的末尾量起，中间有小字桥时不是从图注量起）。判断时往上那边按少 8pt 算（`BELOW_BIAS`），因为图注通常在图的下方。
6. 先收下与图注水平重叠的那些块（一块都没有时，收最近的那一块）；其余的块按离当前框的远近逐一检查，加入后不能把任何一段正文的一半以上吞进框里。
7. 再把贴着图形的小字（面板字母 a、b，坐标轴标题）包进来。
8. 如果框最终还是盖住了正文，就裁回图注所在的那一栏。
9. 包住图和图注的大边框，会在图注处截断。

**实例 1（正确）：** `step3b-figure.jpg`，与第 1、2 步同一页。Figure 1 向上串到流程图，停在顶部色条下面。决策记录：`figure 1 paired, 1 of 1 parts above the caption, first 3pt away`。

**实例 2（失败）：** `fail-b-none.jpg`。*Evaluating the role of pretraining dataset size…*（Nature Methods）第 7 页 Fig. 5。图注上方 b 部分的热图与图注之间空了 47pt，比 45pt 的上限多 2pt。中间那排斜着写的药名标签本来可以当桥，但第 2 步只认横排文字，斜排的被丢掉了，所以没串上。决策记录：b 步 `none`，d 步 `none`，6 步 `none`。

### 3c. 无线表格 `pair_text_tables`

**做什么：** 第 a 步没配上的表注，把它下方（找不到再找上方）对齐的文字行串成一张表。

**规则：** 范围同样从表注延伸到最近的障碍物。文字行和底纹从近到远串，块与块之间的空白不超过 25pt（`TABLE_GAP`）。往下串时遇到表格注释（`TABLE_NOTE`，如 Note、Abbreviations、*）就停。至少要串到 2 个文字块才算（数的是文字块，不是行：整张表的文字如果在一个块里，只算 1 个，这张表就配不上）。总是先找下方、找不到再找上方，不看整篇的表注方向。单元格按基线把单词分行，再找几乎所有行都留空的竖条（允许约十分之一的行跨过，比如跨列的组名）作为列线，最多 30 列。

**库：** `get_text('words', clip=…)`。

**实例：** `step3ac-tables.jpg` 中的 Table 3。表下方的线不足以构成三线表，于是在这一步按文字行配上，框完整。决策记录：`table 3 paired, text rows below the caption`。

### 3d. 侧边 `pair_side`

**做什么：** 以上都没配上的图注或表注，到左右两侧找。适用于图注排在图旁边的期刊（如 European Radiology、Springer）。

**规则：** 在图注左右 40pt 以内（`SIDE`，允许 5pt 重叠），并且与图注上下重叠超过两者中较矮一方高度的一半：
- 图注取面积最大的空闲图形，再加上同一侧、左右与它重叠 30% 以上、上下相距不超过 45pt（`FIGURE_GAP`）、不会越到图注另一边、也不会吞进正文的图形。只看图形是否已被占，不看已配区域。
- 表注取最近的、还没被用掉、也不属于别的表注的有线表格。**这和 3a 第二轮的条件完全相同，中间又没有步骤动过表格线索，所以表注在这里实际上不会多配上。** 修侧边表格请改 3a。

**实例 1：** `step3d-side-figure.jpg`。*Deep learning radiomics of ultrasonography…*（European Radiology）第 7 页 Fig. 4，图注在左，图在右。决策记录：b 步 `none`，d 步 `figure 4 paired, figure beside the caption`。
- 同一页的 Table 3 也是侧边表注，但表格是按列画线的，没有可用的线索，所以仍然漏掉（d 步 `none, no unused table within 40pt beside it`）。

**实例 2：** `step3d-side-table.jpg`。*Swin Transformer*（ICCV）第 6 页 Table 1，表注在表格旁边。截图是 2.1.0 时做的，当时在 d 步配上；2.2.0 起在 3a 第二轮就配上了（决策记录 `a line table … grid table beside the caption`）。

### 3e. 图片表格 `pair_picture_tables`（2.3.0 新增）

- 对象：前四步之后仍没配上的表注。表格是贴进来的图片，或者文字被画成矢量路径（如部分 IEEE 论文），页面上读不出字。
- 做法：从表注出发，用找图形的同一个方法（`grow`，间隔不超过 25pt）向上、向下各试一次。整页只用一个方向：哪个方向能给更多表注配上图形就用哪个；一样多时，按整篇的表注方向，而且只有在整篇投票不是猜的（`table_side_sure`，第 ① 步）时才用，否则一张也不配，宁缺不错。两个表注串到同一批图形时，阅读顺序在前的拿走，后一个记“its graphics belong to another caption”。
- 范围：图形本身，再加上表格自己的横线（宽度覆盖图形 80% 以上，在表注和下一个障碍之间），这样画在图形外面的表头和最后一行也在框里。
- 为什么整页统一方向：表格都在表注上方、上下间隔又差不多（6pt 对 8pt）时，按“离谁近”分会把下一张表配给上一个表注。

**实例：** *IEEE TIP 2022*（8508d341）第 10 页，TABLE IV、V、VI 的表格都是矢量画的字，前四步都配不上；e 步向下配上，三张表各自完整。*Point cloud oversegmentation*（4f74e3d0）第 8 页，三张表都在表注上方，向上能配三张、向下只能配两张，所以向上。

## 4. 同号去重 `one_per_label`

**规则：** 同一页上同一种类型（图或表）、同一个编号出现两次，只保留面积大的那个。这一步本来是为图注被切成两块的情况准备的。

**实例（有错）：** `step4-one-per-label.jpg`。中文论文《乳腺癌新辅助化疗疗效评价体系》第 3 页。
- 每张表都有中英两行图注，“表1”和“Table 1”都被识别为 table 1，于是同一编号出现了两次。
- Table 1：一次在 a 步配上了三线表，另一次在 c 步配上了表格本身的文字行，留大的，结果正确。
- Table 2：一次配上了下方真正的三线表；另一次在 c 步把上方的中文正文当成了“表格文字行”。中文正文每行只有约 20 个字，达不到第 2 步“每行至少 30 字”的正文标准，被当成了其他小字。留大的时，留下了那块正文，真正的 Table 2 丢了。
- 决策记录里两次 `merged` 都出现了。

## 5. 无图注的大图形 `find_uncaptioned`

**规则：** 没被任何图注占用的位图或矢量图（不含文本框和色条），满足以下条件就记为无图注候选：
- 面积至少占页面 1.5%（`SMALLEST_LEFTOVER`）；
- 位图至少 60×40pt，矢量图至少 50×35pt；
- 与已配区域的重叠不超过 65%，与已收下的候选重叠不超过 85%；
- 矢量框里不能以文字为主。

这些候选会保存，但图表目录不显示（PD-FIG-001）。它们的用处有两个：第 6 步跨页配对时从中挑整页图；用户手动校正时可以用作起点。

**实例：** `step5-uncaptioned.jpg`。BMC 论文首页顶部的“RESEARCH / Open Access”条与标题区域成了一个候选（灰色虚框）。它离页顶约 12%，超出了色条要求的 9%，所以没有被当作色条。由于没有图注，界面不显示它。

## 6. 跨页图注 `pair_facing_pages`

**规则：** 整篇再看一遍。某页的图注在本页 a–e 都没配上（并且同一编号在本页没有别的图注配上），就先看前一页、再看后一页。只处理图注，表注不走这一步。如果那一页没有任何图注（表注不算），又有一个占页面至少 25%（`FACING`）的无图注候选，就把图注给面积最大的那个候选。每页最多借出一次。结果的页码是图所在的页，图注来自另一页。

**实例：** `step6-facing-figure.jpg` 与 `step6-facing-caption.jpg`。*Spatial transcriptomics AI agent…*（bioRxiv）。第 17 页是一整页的图，没有图注；Fig. 1 的图注印在第 18 页。决策记录：第 17 页 `5 uncaptioned kept`；第 18 页 b 步 `none`、d 步 `none`、6 步 `paired, full-page figure on page 17`。最终第 17 页的图带上了“Fig. 1: Spatial transcriptomics workflow…”这条图注。

---

## 已知的不足（从上面的实例看到的）

| 现象 | 在哪一步 | 原因 | 状态 |
|---|---|---|---|
| 表格只框住一列 | 3a | 三线表从表头里的列下短横线起算，凑出一张一列宽的表，又因为离表注最近而先配上 | 2.2.0已修正 |
| 中英双语图注时表格被正文顶替 | 2 与 4 | 中文正文每行字数少，没被认成正文；同号出现两次，“留大的”规则选错了 | 2.2.0合并双语图注，已修正；中文正文的认定仍未改 |
| 侧边表格按列画线时漏掉 | 3d | 只接受网格表或三线表作为线索 | 2.2.0从侧边找三线表，样本里的两例已修正 |
| 图在附近，却没串上 | 3b | 图形与图注的间隔刚好超过 45pt；中间的斜排标签不能当桥 | 未修 |
| 一个图被邻近的图注占走；无线表格紧挨图时被图吞掉 | 3 的先到先得 | 配对按 a→b→c→d→e 顺序，先配的先占，不做整页比较 | 未修（把无线表格提前到图之前，实测整体变差，未采用） |
| 有的表格少几行或缺表头 | 3a/3c | 见 QA 记录的留出检验 | 未修 |
| 表注的范围不对，整张表漏掉 | 1、2、3a | 表注和整张表的文字在同一个文字块里，表注看起来和表格一样高；或 IEEE 的“TABLE V”编号行和标题分成两块，顶线超出 20pt，整篇的表注方向被投错 | 2.3.0 已修正（第二轮的 3 个错误都改对；IEEE 那篇的表格是画出来的，靠第 e 步） |
| 图片表格框不全 | 3e | 只按图形和顶底线取范围，单独成行的表头文字会漏掉 | 未修；全库约 10 张表由“没框”变成“缺表头的框” |
| 三线表区域盖到正文 | 3a | 同宽的横线一直延续到正文下面 | 未修（例：f78650a9 第 6 页 Table 2） |
| 横排续表没框 | 2 | 内容旋转画在页面上、页面本身未设旋转，旋转的“Table 2 (Continued)”不算图注 | 未修 |
| 整页双线网格表、表注在下方时没框 | 3a | 表注上方找到了横线，却没有配上 | 原因待查 |
| 三线表搜索自己判断表注，与第 ② 步不一致 | 表格线索 | `find_ruled_tables` 用自己的正则：不认 `Table S3`，正文里的“Table 3 shows…”和另一栏的表注也会让它停 | 未修（2026-11-23 文档核对时发现） |
| 3d 对表注不起作用 | 3d | 条件与 3a 第二轮相同，中间没有步骤改变表格线索 | 未修；这段代码可删或改成新条件 |
| 3a 的决策记录不全 | 3a | 只记配上的，不记没配上和被排除的候选；所有记录都不带框的位置 | 未修；查表格配错时只能另外打印线索 |
| 整张表的文字在一个文字块里时，无线表格配不上 | 3c | `text_rows` 数的是文字块，至少 2 块 | 未修 |

这些问题由 QA（QA-20261122-001）评估取舍，改动另建工程记录。
