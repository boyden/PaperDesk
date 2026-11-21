# ENG-20261119-002：纠正7篇旧派生末页阅读位置（HOF-20261118-005 准备）

- 日期与时区：2026-11-19，America/New_York。
- 维护人／角色：Claude，开发工程师（根工程任务派出的独立 worktree 子任务；分支 `worktree-agent-af605eb16b2f056de`，基于 61f1c1d）。
- 任务来源与目标：[HOF-20261118-005/r1](../product/2026-11-17-016-opening-position.md#hof-20261118-005-r1)。用户2026-11-18看过逐篇清单后回复“Authorize the 7”，授权只覆盖7篇的阅读位置字段。本记录交付可重复执行的纠正工具、计划文件及副本演练证据；**正式库未写入**，实际应用由根工程任务按下文命令执行并追加结果。
- 本次范围及关联编号：PD-DAT-010、PD-RDR-007；前序 [ENG-20261117-017](2026-11-17-017-opening-position.md)（只读影响清单9篇）及 PM-016 第4.3节只读复查（其中2篇已有用户实际阅读，排除）。
- 通信入口：固定 `docs/COMMUNICATION.md`；本工作未修改通信入口、FEATURE_STATUS 或工程索引，登记由根工程任务统一处理。
- 工作状态及结论适用范围：工具与计划已实现并自测；正式库副本完整演练 PASS；正式库应用 NOT_RUN（待根工程任务执行）。
- 版本身份：本人提交见分支 `worktree-agent-af605eb16b2f056de`（本记录同一提交）；源码 SHA256 见 `archive/engineering/ENG-20261119-002/source-sha256.txt`。

## 判定规则与7篇清单

规则（与 `reading_positions.position_evidence` 的 `legacy_derived_needs_review` 一致）：源记录 `readingStatus=READ`、源 `progress` 缺失（键存在、值为 null）或为0，而本地保存为“末页（page=pages）、偏移0、进度100、read_position_known 为空、证据为空”——即旧迁移 `progress or (100 if done)` 把“已读”补造成100%再换算到末页，不是实际阅读位置。

2026-11-19 以 `mode=ro` 只读核对正式库：全库仅这7篇判为 `legacy_derived_needs_review`；36fbb8e9…、3bc671ff… 现为 `pdf:scroll`/`pdf:selection`，不在范围内。7篇 `reading_activity` 均无记录，源迁移来源各1条且无冲突。逐篇题名按 PM-016 第4.3节做法不写入 Git 档案，只在交接回复中列出。

| paper_id | 短号 | 页数 | 纠正前 page / offset / progress / known / evidence | 保持不变的 last_read_at（UTC） | 计划纠正后 |
|---|---|---|---|---|---|
| 12e82ea477785da59f663f868a7ebb8f | rqybay | 13 | 13 / 0 / 100 / NULL / '' | 1706206332（2024-01-25） | 1 / 0 / 0 / 0 / legacy_derived_corrected |
| 314619dc7ef6506a988f278f6f1cfda8 | zytfjf | 14 | 14 / 0 / 100 / NULL / '' | 1715777461（2024-05-15） | 同上 |
| 526ba8ab6897533ea055534775418704 | kjhnqw | 22 | 22 / 0 / 100 / NULL / '' | 1701937693（2023-12-07） | 同上 |
| 69a5777df59b5ea4bb3c8c2ff4c22905 | dqiuuz | 13 | 13 / 0 / 100 / NULL / '' | 1698806155（2023-11-01） | 同上 |
| 7313d15e4de85ee0bbdaf72be3dca489 | dfwzoq | 11 | 11 / 0 / 100 / NULL / '' | 1702225479（2023-12-10） | 同上 |
| b303a5fa24a95437ae8dc61a2a9c8eb0 | uohmbe | 9 | 9 / 0 / 100 / NULL / '' | 1755833776（2025-08-22） | 同上 |
| cf7f08a6316e53ccaef5750137d81d9e | cvxhuc | 22 | 22 / 0 / 100 / NULL / '' | 1697008229（2023-10-11） | 同上 |

纠正后取值按交接原文“第1页、偏移0、进度0，位置证据标为已纠正的旧派生值；阅读状态、最后阅读时间……不变”：`page=1, read_offset=0, reading_progress=0, read_position_known=0, read_position_evidence='legacy_derived_corrected'`。只写这5个位置字段；`last_read_at`、`status=done`、`updated`、题录、笔记、源记录及台账不写。`read_position_known=0`（非 NULL）使 `position_evidence` 直接采用存储证据、判定无可靠位置且无警告；重复 ReadPaper 迁移因 `last_read_at` 非零仍按“本地已有阅读”保留，不会重新派生。

## 实际实施

| 本人改动与原因 | 文件或入口 | 数据是否已应用／行为结果 |
|---|---|---|
| 新增通用纠正工具：默认只读 dry-run；`--apply` 时 BEGIN IMMEDIATE 锁住写入→integrity_check→另一只读连接做 SQLite online backup→备份 integrity_check 并与库逻辑指纹比对→逐篇重核→守卫式 UPDATE 仅改计划字段→核对 schema、其他全部表、papers 非位置列、非目标行指纹不变→单事务提交→再查 integrity/foreign_key。逐篇状态 applied / already_corrected / skipped（paper_missing、local_reading_evidence、before_mismatch+字段、assessment_mismatch、invalid_after_position）。成功后另写可直接执行的 revert plan。 | `app/scripts/correct_reading_positions.py` | 副本演练通过；正式库未执行 |
| 本次授权的计划文件：7个 paper_id、短号及完整纠正前值（含 status、pages 守卫），统一 after，要求判定仍为 `legacy_derived_needs_review` | `app/scripts/reading_position_plans/hof-20261118-005.json` | 仅数据定义 |
| 只读影响清单把 `legacy_derived_corrected` 视为“无已记录位置”，不再列入待核对 | `app/backend/reading/positions.py`（`CORRECTED_EVIDENCE` 常量及 `impact_review` 集合） | 只影响审查报告；打开策略逻辑未改 |
| 合成库测试6项：dry-run 只读；apply 只改位置字段、备份逐行一致、打开为第1页顶部无续读无警告、审查不再列入；二次运行无写入无备份；revert plan 精确还原；计划后出现 `pdf:*` 实际阅读则跳过；危险参数拒绝；正式计划仅含授权7篇 | `app/tests/test_correct_reading_positions.py` | PASS |

开发中发现：同一连接持有写事务时无法对自身做 backup（Python `backup()` 在 SQLITE_LOCKED 上循环等待），首次副本演练因此挂起并被终止；终止时尚未写入，副本 SHA256 不变，空备份文件已删除。现改为写连接持 RESERVED 锁、另开只读连接复制，并在备份失败时删除不完整备份文件。

## 验证与证据

| 日期／命令或操作 | 环境与数据 | 实际结果 | 原始证据 |
|---|---|---|---|
| 2026-11-19 只读识别7篇（`mode=ro`，impact_review + 逐篇字段） | 正式库只读 | 全库 needs_review=7，正是授权7篇；字段与4.3节一致 | 本记录表格 |
| `copy_db.py`：SQLite backup API 只读复制正式库 | 副本（scratch） | integrity ok，papers 1184；副本 SHA256 `fdddd7cf…2a5f` | `archive/engineering/ENG-20261119-002/copy-run/copy_db.py` |
| dry-run | 副本 | would_apply 7；connection_changes 0；文件 SHA256 不变 | `copy-run/01-dry-run.json` |
| `--apply` | 副本 | applied 7；integrity 前后 ok；foreign_key 违规0；校验全部 true（schema、23张其他表、papers 非位置列、1177篇非目标行不变）；备份 SHA256 与副本原始一致 `fdddd7cf…2a5f`；约7秒 | `copy-run/02-apply.json`、`02-apply.revert-plan.json` |
| 再次 `--apply` | 副本 | already_corrected 7，applied 0，未建备份，文件 SHA256 不变 `dd9829bf…a071` | `copy-run/03-apply-again.json` |
| 打开策略前后（当前 backend 纯函数） | 副本 | 前：7篇 legacy_derived_needs_review、第1页、带“待核对”警告；后：legacy_derived_corrected、第1页偏移0、resume=null、无警告、重复迁移保留本地 | `copy-run/opening-before.json`、`opening-after.json` |
| `review_reading_positions.py` 前后 | 副本 | needs_review 7→0；无已记录位置 600→607 | `copy-run/review-before.json`、`review-after.json` |
| revert plan 应用于纠正后副本的再副本 | 副本 | applied 7；全库逻辑指纹（schema+24表）与纠正前备份完全相同 | `copy-run/04-revert.json`、`digest_compare.py` |
| `pytest tests/test_correct_reading_positions.py` 及相关阅读位置/打开/迁移套件 | 合成库 | 6 新增 PASS；相关4文件 96 passed | `archive/engineering/ENG-20261119-002/pytest-related.log` |
| `pytest -p scripts.qa_network_guard tests` 全量 | 合成库 | 669 passed / 5 failed；失败为本 worktree 环境：无 `app/dist` 构建（paper_routes 3项、workflows 静态资源1项 404）与无 `mcp/node_modules`（MCP 真实探针1项），与本改动无关 | `pytest-full.log` |

未执行：正式库 apply；浏览器打开这7篇的实际目视；独立 QA。

## 数据、备份与恢复

正式库本工作仅以 `mode=ro` 读取，未写入；副本、备份副本均在会话 scratch 目录，非正式数据。

正式应用命令（在主 checkout 执行；先 dry-run 核对仍为7篇 would_apply，再 apply）：

```bash
cd /Users/boyden/Documents/PaperDesk/app
.venv/bin/python scripts/correct_reading_positions.py \
  --database data/library.sqlite3 \
  --plan scripts/reading_position_plans/hof-20261118-005.json \
  --report ../archive/engineering/ENG-20261119-002/formal/dry-run.json
.venv/bin/python scripts/correct_reading_positions.py \
  --database data/library.sqlite3 \
  --plan scripts/reading_position_plans/hof-20261118-005.json \
  --report ../archive/engineering/ENG-20261119-002/formal/apply.json \
  --backup ../archive/engineering/ENG-20261119-002/formal/before-apply.sqlite3 \
  --apply
```

- 运行时机：建议按 ENG-017 惯例先正常停 8421 再执行、完成后启动。若不停服，工具持 RESERVED 锁约数秒（副本实测约7秒），服务端写入按 30 秒超时等待，不会读到中间状态；已打开阅读器中的后续真实滚动保存属于用户实际阅读，可合法覆盖。服务端无库缓存，纠正无需重新部署即可生效（`read_position_known=0` 由已部署的 `position_evidence` 直接处理）；`impact_review` 改动仅影响审查报告。
- 应用后核对：`apply.json` 中 applied 7（或逐篇 skipped 原因）、verification 全 true、integrity_check_after=ok、foreign_key_violations=0、backup.sha256；再跑 `review_reading_positions.py` 应为 needs_review 0。
- 定点回退（首选，只还原这7篇且跳过之后有 `pdf:*` 实际阅读的篇目）：

```bash
.venv/bin/python scripts/correct_reading_positions.py \
  --database data/library.sqlite3 \
  --plan ../archive/engineering/ENG-20261119-002/formal/apply.revert-plan.json \
  --report ../archive/engineering/ENG-20261119-002/formal/revert.json \
  --backup ../archive/engineering/ENG-20261119-002/formal/before-revert.sqlite3 \
  --apply
```

- 整库恢复（会丢失备份之后的所有用户写入）：停 8421，另用 SQLite backup 保存当前库，再以 `sqlite3 data/library.sqlite3 ".restore '../archive/engineering/ENG-20261119-002/formal/before-apply.sqlite3'"` 恢复，`PRAGMA integrity_check` 为 ok 后启动。

## 限制与下一步

- 正式库 apply 待根工程任务执行，并在本记录追加逐篇结果、备份路径/指纹及核对。
- 纠正后列表“阅读进度”行（`PaperTable` 在 `last_read_at>0` 时显示）将从“100% · 第 N/N 页”变为“0% · 第 1/N 页”，阅读状态仍为已读。这符合交接“进度0、最后阅读时间不变”，但“已读+0%”的显示是否需要调整属于产品取舍，交 PM 判断；本工作不改前端。
- 打开行为：纠正前这7篇已因 known=false 从第1页打开，纠正后打开位置相同，变化是去掉“待核对”警告并不再把末页/100%当作已存位置。
- 浏览器目视、独立 QA 未做。

## 协作与交接

- 本次接收：HOF-20261118-005/r1（经根工程任务转派）；接受范围为7篇位置字段的纠正准备，不含正式库写入、通信登记、FEATURE_STATUS、工程索引。
- 交产品经理：上述“已读+0%”显示是否调整（不影响本次数据纠正）。
- 交测试工程师：应用后可复核7篇打开为第1页顶部、无续读提示、无待核对警告；后续真实阅读正常保存并参与30天判定。
- 交付状态：已实现、已自测、副本演练通过；正式应用及独立 QA 未执行。未外发、未推送或合并。

## 2026-11-19 正式库执行（集成开发执行，用户授权“Authorize the 7”及“继续做 都做完”）

- 集成提交：脚本与计划随 cherry-pick 进入 `codex/paperdesk-layout-structure`；8421 服务运行中执行（脚本自身持写锁并先备份），未重启服务。
- 干运行：`archive/engineering/ENG-20261119-002/formal/dry-run.json`，`would_apply` 7。
- 执行：`archive/engineering/ENG-20261119-002/formal/apply.json`，`applied` 7；执行前备份 `formal/before-apply.sqlite3`，回退计划 `formal/apply.revert-plan.json`。
- 执行后只读核对：7 篇均为 `page=1, read_offset=0, reading_progress=0, read_position_known=0, read_position_evidence='legacy_derived_corrected'`，status 仍为 done、last_read_at 未改；服务健康检查 200。
- 显示：新版状态控件（ENG-20261118-005 r9）对 `read_position_known=0` 显示“阅读位置未知”，不显示“0% · 第1页”。
- 未做：真实浏览器打开这 7 篇、独立 QA。


## 2026-11-20 补记：脚本已按 ADR-08 删除（ENG-20261120-020 阶段 4）

- `app/scripts/correct_reading_positions.py` 与计划文件 `app/scripts/reading_position_plans/` 已从源码树移除：本记录中正式库的修正已完成（applied 7，并核对通过）。计划文件已存档到 `archive/engineering/ENG-20261119-002/plan/hof-20261118-005.json`（SHA-256 与原文件相同）。
- 需要定点回退时，先从 Git 历史取出脚本，例如 `git worktree add /tmp/pd-637d1ba 637d1ba`，再用其中的 `app/scripts/correct_reading_positions.py` 配合 `archive/engineering/ENG-20261119-002/formal/apply.revert-plan.json` 执行。其余回退方式不受影响。
