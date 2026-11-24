# ENG-20261123-009：图表识别函数去掉下划线

- 日期与时区：America/New_York，2026-11-23。
- 维护人／角色：Claude 测试聊天（QA-20261122-001），本工作**兼任开发**。用户问为什么函数多以 `_` 开头，选择不拆文件，在原文件里去掉下划线。
- 任务来源与目标：`app/backend/analysis/figures.py` 的内部函数全部以 `_` 开头，读流程说明时不直观。改成不带下划线的名字，结果完全不变。
- 本次范围及关联编号：PD-FIG-001；接在 [ENG-20261123-008](2026-11-23-008-table-caption-extent.md)（图表识别 2.3.0）之后；流程说明见 [图表识别流程](../architecture/03-features/03.04-figure-table-parsing.md)。
- 通信入口：固定 `docs/COMMUNICATION.md`；不涉及新交接。
- 工作状态：已实施、已自测（见下）；独立 QA 待做。
- 版本身份：基于 HEAD `6a4f03e`。只整理名字、结果不变，按版本号约定不升版本，仍是图表识别 2.3.0。

## 实际实施

- `figures.py` 中 55 个以 `_` 开头的名字全部改名，共 204 处；测试中的 2 个导入（`caption_label`、`automatic_id`）同步改名。没有其他模块导入这些名字。
- 不能只去掉下划线：`_rules`→`rules`、`_tables`→`tables`、`_blocks`→`blocks`、`_region`→`region` 会和已有的局部变量重名，`_sorted`→`sorted` 会盖住 Python 自带的 `sorted`。这些名字改成说明用途的动词短语。`_tables` 改成 `table_evidence`，避免和 PyMuPDF 的 `page.find_tables` 混淆。
- 一次性改名脚本：`archive/engineering/2026-11-23-009-figures-names/rename.py`。脚本先检查三件事：新名字两两不同、不和文件里已有的名字或 Python 内置名重名、改完没有剩下的 `_` 开头名字。
- 流程说明的流程图、代码位置表改用新名字，并补一句命名规则。历史工程记录和 QA 记录保持当时的写法。

| 旧名字 | 新名字 |
|---|---|
| `_quiet` | `no_log` |
| `_caption_label` | `caption_label` |
| `_ratio` | `inside_share` |
| `_overlaps` | `overlaps` |
| `_summary` | `summarize_lines` |
| `_starts_caption` | `starts_caption` |
| `_table_caption` | `is_table_caption` |
| `_label_only` | `is_label_only` |
| `_table_rule` | `is_table_rule` |
| `_caption_cut` | `caption_cut` |
| `_blocks` | `read_blocks` |
| `_join_titles` | `join_titles` |
| `_furniture_key` | `furniture_key` |
| `_layout` | `read_layout` |
| `_is_body` | `is_body` |
| `_cells` | `table_cells` |
| `_rules` | `find_rules` |
| `_levels` | `start_levels` |
| `_same` | `same_width` |
| `_ruled_tables` | `find_ruled_tables` |
| `_header_top` | `header_top` |
| `_ruled_cells` | `ruled_cells` |
| `_tables` | `table_evidence` |
| `_unrotated_tables` | `unrotated_table_evidence` |
| `_text_cells` | `text_cells` |
| `_item` | `make_item` |
| `_automatic_id` | `automatic_id` |
| `_visible_drawings` | `visible_drawings` |
| `_Graphic` | `Graphic` |
| `_Page` | `PageView` |
| `_sort_text` | `sort_text` |
| `_collect_graphics` | `collect_graphics` |
| `_mark_bars` | `mark_bars` |
| `_mark_textboxes` | `mark_textboxes` |
| `_settle_text` | `settle_text` |
| `_side_gap` | `side_gap` |
| `_owned` | `owned_by_other` |
| `_beside` | `is_beside` |
| `_name` | `caption_name` |
| `_pair_line_tables` | `pair_line_tables` |
| `_pair_figures` | `pair_figures` |
| `_pair_text_tables` | `pair_text_tables` |
| `_pair_side` | `pair_side` |
| `_pair_picture_tables` | `pair_picture_tables` |
| `_one_per_label` | `one_per_label` |
| `_uncaptioned` | `find_uncaptioned` |
| `_scan_page` | `scan_page` |
| `_facing` | `pair_facing_pages` |
| `_table_side` | `vote_table_side` |
| `_stored` | `stored_item` |
| `_norm_rect` | `norm_rect` |
| `_iou` | `iou` |
| `_sorted` | `sorted_items` |
| `_region` | `region_from_body` |
| `_spreadsheet_value` | `spreadsheet_value` |

## 验证与证据

| 日期／命令或操作 | 环境与数据 | 实际结果 | 原始证据 |
|---|---|---|---|
| `pytest tests/backend/test_figure_catalog.py tests/backend/test_analysis_jobs.py` | 临时库 | PASS（55 项） | 本聊天输出 |
| 全库改名前后逐篇对比 | 正式库只读，6 进程 | 两次运行之间用户删了 1 篇（49ca4987）、加了 1 篇（4da9d39b）；两边都有的 1173 篇结果逐字相同，0 差别，0 报错 | `archive/engineering/2026-11-23-009-figures-names/renamed.jsonl.gz` 对照 `../2026-11-23-008-table-caption-extent/after3.jsonl.gz` |

## 数据、备份与恢复

不写正式数据，不改 schema。规则代码文件变了，缓存指纹随之变化，每篇论文下次打开时会重新识别一次，结果与改名前相同。人工校正按 PD-FIG-001 保留。恢复：回退本人提交即可。

## 限制与下一步

无行为变化。文件仍是一个（用户决定不拆）。

## 协作与交接

不涉及跨角色交接，没有登记 HOF 或 MSG。

## 追加记录

### 2026-11-23 提交与部署

- 全量 QA：`run_qa.py full` PASS（`20261123-172859-990086-full`），代码与全库对比所用的副本 `figures_renamed.py` 逐字相同。
- 本人提交：见本节所在提交；包含 `figures.py`、两个测试文件、流程说明、本记录与索引中本人新增的一行。
- 部署：重启 8421，见下一条记录。
- 部署：本人提交 `09b9f24` 后执行 `run.py stop` 与 `run.py start --no-browser` 重启 8421。`/`、`/api/library`、`/api/settings` 均返回 200；正式库 1176 篇论文、4026 条笔记、0 条图表校正，没有写入数据。线上抽查 8508d341 第 10 页 TABLE IV、V、VI 识别状态为 `complete`，表号正确。
