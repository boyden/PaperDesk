# ENG-20261123-001：图表识别代码理顺结构（结果不变）

- 日期与时区：America/New_York，2026-11-22 至 2026-11-23。
- 维护人／角色：Claude 测试聊天（QA-20261122-001 的 QA），本工作**兼任开发**。用户直接指示“先理顺结构”，并在“先修补还是先结构”中选择“Structure first”。自测不是独立 QA 验收。
- 任务来源与目标：QA-20261122-001 的结构审查认为 `figures.py` 的识别思路简单，但实现难查。具体问题：一个 110 行的 `_scan_page` 里靠闭包分三段先到先得；阈值散落在代码里；图形用 `[rect, source, claimed]` 列表按位置取值；读表格时的异常被静默吞掉；没有决策记录。本工作只改代码组织，**任何 PDF 的识别结果都不变**。
- 本次范围及关联编号：PD-FIG-001；QA-20261122-001；建立在 ENG-20261122-022（figures-3，HOF-20261122-025）之上。没有跨角色交接，按轻量流程执行。
- 通信入口：固定 `docs/COMMUNICATION.md`；不涉及新交接。
- 工作状态：已实施、已自测（见下）；独立 QA 待做。
- 版本身份：基于 HEAD `6bcd851`；改动后 `app/backend/analysis/figures.py` 的 sha256 前缀为 `6dcb2c7b6249c080`。本人提交号见文末追加记录。

## 实际实施

| 本人改动与原因 | 文件或入口 | 行为结果 |
|---|---|---|
| 文件开头列出识别顺序：1 整篇预扫描 `_layout` → 2 单页材料 `_Page` → 3 配对（a 有线表格 `_pair_line_tables`、b 图 `_pair_figures`、c 无线表格 `_pair_text_tables`、d 侧边图注 `_pair_side`）→ 4 同号去重 `_one_per_label` → 5 无图注的大图形 `_uncaptioned` → 6 跨页图注 `_facing`。原 `_scan_page` 里的闭包和三段逻辑拆成以上具名函数；`_scan_page` 只负责按顺序调用 | `app/backend/analysis/figures.py` | 结果不变 |
| `_Page.__init__` 拆成 `_sort_text`、`_collect_graphics`、`_mark_bars`、`_mark_textboxes`、`_settle_text`；`claim`、`absorb` 改为 `_Page` 的方法；类说明列出各字段的含义 | 同上 | 结果不变 |
| 图形从 `[rect, source, claimed]` 改为 `_Graphic` 对象，带 `rect`、`source`、`claimed` 三个字段；侧边判断提成 `_beside`、`_side_gap`，表格与图两处共用 | 同上 | 结果不变 |
| 阈值集中命名并各配一句说明：`PAGE_EDGE`、`HEADER_ZONE`、`BAR_HEIGHT`、`BAR_TOP`、`BAR_BOTTOM`、`RULE_REACH`、`RULED_DEPTH`、`MIN_RULES`、`BELOW_BIAS`、`SMALLEST_LEFTOVER`，加上原有的 `FIGURE_GAP`、`TABLE_GAP`、`NEAR`、`SIDE`、`FACING`；数值均未改 | 同上 | 结果不变 |
| 决策记录：`scan(doc, progress, trace=None)`。传入列表时，每个图注在每一步的结果（paired 或 none 及原因）、同号合并、无图注大图形、跨页配对、读表格失败都追加为 `{'page', 'step', 'caption', 'result', 'why'}`。分析进程不传，行为与原来相同 | 同上 | 结果不变；缓存与 `ALGORITHM = 'figures-3'` 不变 |
| 读表格失败（`find_tables`、`extract`）仍然跳过，但不再无声：会写入决策记录。三线表一处的 `try` 范围保持原样 | 同上 | 结果不变 |
| 新增测试：开启与不开决策记录结果相同；每个图注都有记录；一页三个无图注的大图形 | `app/tests/backend/test_figure_catalog.py` | 新测试在旧版失败、新版通过 |

`migrate` 与 `FigureCatalog`（存储与校正）只移动了位置，放到“Stored corrections”小节，内容未改。

## 验证与证据

| 日期／命令或操作 | 环境与数据 | 实际结果 | 原始证据 |
|---|---|---|---|
| 2026-11-23 `pytest tests/backend/test_figure_catalog.py` | 临时库 | PASS（30 项） | 本聊天输出 |
| 2026-11-23 全库等价对比：用 HEAD 的 `figures.py` 与改动后的 `figures.py` 各跑一遍 `scan`，逐条比较每篇论文的全部识别结果 | 正式库只读（`?mode=ro`），全部 1174 篇有 PDF 的论文 | PASS：1174 篇全部比较，0 篇不同，0 篇报错；两版合计耗时 5228 s 与 5225 s | `archive/engineering/2026-11-23-001-figures-structure/`（`compare.txt`、`base3.jsonl.gz`、`step3.jsonl.gz`、两版源码、`same.py`、`diff.py`） |
| 2026-11-23 `scripts/qa/run_qa.py full` | 隔离临时库 | PASS（构建、后端、前端、MCP、依赖契约） | `archive/qa/runs/20261123-011540-418998-full/` |

前一版重组曾在 figures-2 上做过同样的全库对比。第一次跑出 353 篇报错，原因是本人写错了一处比较：`_uncaptioned` 中 `accepted` 改为二元组后，有一处仍当作单个框使用，单元测试没有覆盖“一页多个无图注大图形”的情况。修正后重跑这 353 篇，1174 篇全部与原版逐条一致。本次新增的测试覆盖了这种情况。

## 数据、备份与恢复

不写正式数据，不改 schema。识别结果、缓存键（`ALGORITHM`）和自动区域 id 均不变，所以已有缓存与用户校正照常匹配。回退方法：`git revert` 本人提交，数据无需恢复。

## 共享工作区事件（与 ENG-20261122-022 的记录对应）

2026-11-22 约 23:02，本聊天把同样的重组写入了当时 figures-2 的 `figures.py`。约 23:05，本人发现开发会话正在为 figures-3 写测试，为避免互相覆盖，先确认文件里只有本人的改动，然后恢复为 HEAD，并把改动存为补丁，未再写入。ENG-20261122-022 记作“所属会话未查明”的重构就是这次，所属会话为本 QA 聊天。figures-3 提交（`6bcd851`）后，经用户选择“Structure first”，本人在 figures-3 上重新实施。

## 限制与下一步

- 本工作只改组织方式。QA 报告中“结构不够健壮”的另外两项会改变结果，需要单独实测再决定：图注有两套定义（`_ruled_tables` 用自己的正则和第二次 `get_text('blocks')`），以及配对按阶段先到先得（可改为每个图注列出候选、统一打分）。
- 独立 QA 待做。

## 协作与交接

不涉及跨角色交接，没有登记 HOF 或 MSG。

## 追加记录

### 2026-11-23 部署、流程说明与实例

- 部署：全量 QA PASS 后执行 `run.py stop` 与 `run.py start --no-browser`，8421 于 01:30:53 启动。前端未改，未重新构建。`/`、`/api/library`、`/api/settings` 均返回 200；正式库部署前后都是 1176 篇论文、4026 条笔记。用 7ef9a726 抽查线上 `/api/papers/{id}/figures`，结果为 `complete`，共 6 项，与本地决策记录一致。没有写入正式数据。
- 应用户要求写了流程说明 [图表识别流程](../architecture/03-features/03.04-figure-table-parsing.md)：六步各自的规则和数字、用到的库与函数（PyMuPDF 1.26.5、Python `re`；不使用机器学习模型），以及真实论文页上的实例。实例图和决策记录在 `archive/engineering/2026-11-23-001-figures-structure/steps/`（`render_steps.py`、`render_extra.py`、`build_page.py`、`steps.json`）；带图版本是私有 artifact <https://claude.ai/artifact/CEGyWaWD78AbkhPwCEnU8H>。
- 画实例图时看到的现有错误（都是 figures-3 本来就有的，不是本次改动造成的；交 QA-20261122-001 评估）：
  - 3a：b0b941aa 第 6 页 Table 4、5 被三线表规则从表头的列下短横线起算，只框住一列；
  - 3b：d4fa1278 第 7 页 Fig. 5，间隔 47pt，超过 45pt 上限，中间的斜排标签不能当桥；
  - 2 与 4：16a5e90e 第 3 页 Table 2，中英双语图注导致同号出现两次，中文正文没被认成正文，“留大的”留下了正文而不是表格；
  - 3d：cbde4a72 第 7 页 Table 3，表格按列画线，没有可用的线索。
- 本人提交：`58ac2bd`（`figures.py`、测试、本记录、流程说明、索引中本人那一行）。

### 2026-11-23 流程图与改代码指南（文档）

- 用户反馈：文档里没有能看懂的核心算法流程图，别人改代码看不清楚，要能多人或多个 agent 协作。
- 本人改动，只改文档：
  - 在 [图表识别流程](../architecture/03-features/03.04-figure-table-parsing.md) 用 Mermaid 流程图替换了原来的文字框图：图 1 总流程、图 2 一个图注的去向、图 3 每页共享的状态，以及 3a、3b 两步的内部流程。
  - 新增三张表：被好几步共用的函数和常数、改什么去哪里、多人或多个 agent 同时改时的约定。
  - 新增可以照抄的验证命令：基线、测试、全库对比、画图、全量 QA，以及决策记录的用法。
  - 在 [03 数据模型与关键流程](../architecture/03-data-and-flows.md) 加了指向本文档的一句。
- 核对方式：
  - 三个独立 agent 各拿一个改代码的任务（图注间隔超限、两张三线表配错、新人照文档跑验证），先只看文档找代码，再逐句对照 `figures.py`。
  - 它们指出的问题，本人逐条在代码里复核后改正。例如：3d 也用 `FIGURE_GAP`；3a 调用 `text_rows`，并且它是候选排序的第一条；`band` 只算左右重叠的障碍物；三线表用自己的表注正则；3d 对表注实际不起作用；“2 行”实际是 2 个文字块；“a→b→c→d”应为五步；3a 的决策记录不记没配上的情况；验证命令缺少工作目录和基线步骤。
  - 有一条 agent 的说法与代码不符，没有采用：它说三线表之间不去重，实际上 `unrotated_table_evidence` 对已收的所有线索（包括三线表）都按 70% 重叠去重。
  - 6 张 Mermaid 图都用 mermaid 10.9.1 在本机浏览器渲染通过。文档里的 pytest 命令（40 项通过）和决策记录示例代码都实际跑过。
- 核对中发现、未修的代码问题已写入流程说明的“已知的不足”：三线表的表注判断与第 ② 步不一致、3d 对表注不起作用、3a 决策记录不全、整表一个文字块时无线表格配不上。
- 本人提交：`8b979c5`（流程说明、本记录，以及架构文档中本人加的那一句；架构文档里其他会话未提交的改动没有带入）。没有改代码，未部署（文档不影响运行）。
- 用户看后认为 Mermaid 自动排版的图不如对话里手画的卡片图好看。改为由 `docs/architecture/03-features/figure-recognition-diagrams/make.py` 按手排坐标生成 6 张 SVG（同一配色：每篇一次为紫色、每页为绿色、结果为灰色、漏掉为红色），替换文档里的 6 个 Mermaid 块。逐张在浏览器里看过，修掉了文字压线、箭头重叠和超出边界的地方。
- 用户要求图里标出每处用的函数：每个框加了一行等宽字体的函数名（以及关键常数），共 106 个名字，脚本核对过都在 `figures.py` 或 `jobs.py` 里。

2026-11-24 后续：SVG 手排生成链路已按用户反馈退出；当前流程图统一内嵌在[架构正文](../architecture/03-features/03.04-figure-table-parsing.md)，清理与核对证据追加到 [ENG-20261124-004](2026-11-24-004-figure-table-architecture.md#inline-diagram-cleanup)。本节 SVG／浏览器检查仍是当时记录，不再作为现行生成操作。
