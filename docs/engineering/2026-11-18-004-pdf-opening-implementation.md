# ENG-20261118-004：PDF 打开性能 P1/P2 实施

- 日期与时区：2026-11-18，America/New_York。
- 维护人／角色：开发工程师（Claude 聊天，用户指定兼任开发）。自测不代替独立 QA。
- 任务来源与目标：[HOF-20261118-006/r1](2026-11-18-003-pdf-opening-performance.md#hof-20261118-006-r1)，用户回复“开始 HOF-006”。按 [06 · PDF 打开性能](../architecture/06-pdf-opening-performance.md) 的 D1–D5 分 P1、P2 两批实施。
- 本次范围及关联：PD-QLT-001、PD-RDR-004/007/010、PD-FIG-001/002、PD-REF-001/002；[QA-20261117-002](../qa/2026-11-17-002-pdf-opening-performance.md) A02；[PM-20261117-005](../product/2026-11-17-005-pdf-opening-plan.md) 阶段 2。架构实测记录是 [ENG-20261118-003](2026-11-18-003-pdf-opening-performance.md)（架构师），本记录只写开发实施。
- 通信入口：固定 `docs/COMMUNICATION.md`。
- 工作状态：P1 代码与自动回归已完成并本地提交；P1 性能实测未完成（用户改派产品需求，测量中止）；P2 未开始。
- 版本身份：开工基线 `9fb6771`。

<a id="receipt"></a>
## MSG-20261118-ENG-001 接收回执（回复 MSG-20261118-ARC-001）

**接受** HOF-20261118-006/r1，按 06 第 3 节分批实施：

| 批次 | 内容 | 开工前按 `9fb6771` 重核的源码事实 |
|---|---|---|
| P1-D1 | Reader 挂载时不再请求 `/figures`、`/references`。触发条件：PDF 控制器 `onReady`（目标页已定位）后浏览器空闲时，或打开/恢复到图表、引文标签，或恢复了固定图表，或点击图号/引文 | `main.jsx` 挂载 effect 同时请求两者；`onReady` 在目标页定位、两次 `scrollToPosition` 后触发 |
| P1-D1 附带 | 固定图表的自动取消依据从“图表不在列表里”改为“图表至少加载过一次后仍不在列表里”，避免延迟加载把用户保存的固定图表误清掉 | `main.jsx:338` 的现有判断只看 `figuresLoading` |
| P1-D1 点击 | PM 确认前**保持现有点击结果**：点图号/引文时若数据未到，先触发加载并等待这一次结果，再按原逻辑显示（匹配到的卡片、或原有的“尚未识别/未能匹配”提示）。不新增“先跳原文、后补卡片”的行为 | `openLink` 只读当前 `figures`/`refs` |
| P1-D2 | 单篇 `library_rows` 改为只对命中论文统计 `organized_note`；`memberships` 对少量论文按 id 查 `paper_folders`；启动迁移补 `notes(paper_id)` 索引。`/api/library` 全库计数不变 | 单篇查询的子查询对全库笔记分组，`memberships` 读全表。`paper_folders` 主键 `(paper_id,folder_id)` 已覆盖按论文查询，不再另建索引 |
| P2 | D3 单个分析工作进程与调度器、D4 `200/202/failed` 接口与 `prioritize`、D5 `data/analysis-cache.sqlite3` | P1 交付并提交后开始；对 D4/D5 格式如有异议，先回架构师 |

遵守的限制：只在隔离 `PAPERDESK_DATA` 测量，不在正式服务 8421 上用浏览器打开论文；不加 worker，不引入 Celery/Redis；不改 `/api/library` 全库计数；PM-005 阶段 3 暂缓。

## 实际实施

### P1（2026-11-18）

| 本人改动与原因 | 文件 | 行为结果 |
|---|---|---|
| D2：单篇 `library_rows` 用相关子查询只对命中论文计 `organized_note`；全库路径原样不变 | `app/backend/app.py` | 单篇与全库笔记计数逐篇一致（回归用例），单篇只评估本篇笔记 |
| D2：启动迁移 `CREATE INDEX IF NOT EXISTS notes_paper ON notes(paper_id)` | `app/backend/app.py` | 单篇计数查询计划走 `notes_paper` |
| D2：`memberships` 对 ≤64 篇按 `paper_id IN (...)` 查（走主键覆盖索引），否则全表；两条路径都 `ORDER BY rowid` | `app/backend/library/folders.py` | 实测发现按主键查会改成按文件夹 id 排序，加 `ORDER BY rowid` 保持原插入顺序；单篇与全库 `folder_ids` 逐项一致 |
| D1：新增分析加载器，挂载时不请求；`onReady` 后空闲（`requestIdleCallback`，2 s 上限，无该 API 时 200 ms 定时）请求两项；打开/恢复到图表或引文栏、恢复了固定图表时立即请求；同类请求共享、失败可由下一触发重试、离开论文取消 | `app/web/src/analysisLoader.js`、`app/web/src/main.jsx` | 打开路径只剩元数据→PDF→目标页 |
| D1 附带：固定图表自动取消改为“图表至少加载过一次后仍不在列表”才触发 | `main.jsx` | 避免延迟加载误清用户保存的固定图表 |
| D1 点击：`openLink` 对正文 [n]、作者年份、图号，若数据未到先等这一次加载，再按原逻辑显示；失败沿用原有空数据提示 | `main.jsx` | 原点击结果不变，只是不再因“还没加载”显示未识别 |

新增测试：`app/tests/test_paper_opening_scope.py`（4：单篇=全库计数与文件夹顺序、只评估本篇笔记、索引被使用、单篇不扫全表）；`app/tests/analysis-loader.test.mjs`（8：ready 前不请求、显式触发共享、离开取消、失败重试、触发条件、点击等待/回退、空闲调度回退、挂载 effect 不再含两项请求）。

**交 PM 的剩余点（D1 点击取舍的一部分）**：PDF 自带的文内链接（含上标引用）在点击瞬间用已加载的参考文献判断是否落在条目上（`installReferenceLinks`）。参考文献尚未到达时按 PD-REF-001 的“无法对应则按原链接跳转”处理，即跳到文末。改动前同样存在此窗口（挂载时请求，解析 0.4–3 s，争抢时可达约 20 s）；改动后窗口从 ready＋空闲开始。确认前不改这一点击行为。

**过程纠正（8421 前端）**：18:07:34 本人在共享工作区执行 `npm run build`，输出到 8421 直接服务的 `app/dist`，使正式服务前端在未经批准的情况下切到本人未提交候选（只是前端，后端与数据未动，新前端与旧后端接口兼容）。18:08:08 已恢复：在临时 worktree 重建 `e9c4540`，哈希与记录的部署件 `index-Nqap7ud1.js`/`index-BfT6N3NX.css` 一致，逐一核对其引用资源与 `app/dist` 现存文件字节相同后只替换 `index.html`，并用 `curl http://127.0.0.1:8421/` 确认已回到原资源。之后的构建都输出到临时目录，`run_qa.py` 本身在临时副本中构建，不写 `app/dist`。

### 隔离测量方法

- 数据：正式库以只读方式（`mode=ro`）在线备份到 scratch，复制 8 篇样本 PDF；测完删除。服务从 scratch 中的源码副本运行，自带本次构建的 `dist`，端口 8431，`PAPERDESK_DATA` 指向副本。正式库只被只读备份读取一次、未写入；测量全程不访问 8421。
- 工具：沿用架构师 `harness.mjs`/`analyze.py`，无界面 Chrome 157，1440×900、DPR 2；先做一次丢弃的预热打开，使前端资源进入浏览器缓存（与 06 §1.4 条件一致）。
- 矩阵：5 样本 × 冷/热/并发 × 5 次＝75 次。第一次矩阵在第 29 次时发现重启不可靠（SIGTERM 后 uvicorn 等在途图表扫描，新进程绑定端口失败），已中止并整批重跑；重跑脚本先 `kill -9` 端口占用者、确认端口释放，再核对新 PID 应答后才开始计时。中止批次的原始数据另存 `results-aborted-run1.jsonl`，不计入结论。

## 验证与证据

| 检查 | 环境 | 结果 | 证据 |
|---|---|---|---|
| 共同回归 `20261118-180815-300972-full` | 临时副本 | assets/build PASS；656 Python／428 JS／21 MCP 全部 PASS；源码快照一致且运行中未变 | `archive/qa/runs/20261118-180815-300972-full/` |
| 06 §3 P1 隔离计时（冷/热/并发各 5 次） | scratch 隔离实例 8431 | **NOT_RUN（中止）**：第一次矩阵因重启不可靠作废；第二次只完成 3 次后，用户要求转去实施产品需求，按指示停止。已采集的数据不足以判定门槛，也未作结论 | 无有效结论数据 |
| 分析期间单篇元数据 ≤0.5 s | 同上 | NOT_RUN | 探针脚本已写，未运行 |

作废批次中多次出现 37/47/120 页样本“目标页文字层未出现”的超时。原因尚未核实，可能与 30 天打开位置规则使旧样本不再恢复到脚本假定的目标页有关；重测前须先核对每个样本实际打开的页码，不能直接当作性能结论或缺陷。

## 数据、备份与恢复

P1：新增一个索引，由启动迁移以 `CREATE INDEX IF NOT EXISTS` 建立，不改动任何行；回退代码后索引留存也无副作用，如需删除可执行 `DROP INDEX notes_paper`。正式库在服务下次启动时才会建立该索引，本记录不重启 8421。

## 限制与下一步

PM 需在 PD-FIG/PD-REF 原条目确认“点击未完成分析的图号/引文”的最终交互；确认前按上表保持原点击结果。
