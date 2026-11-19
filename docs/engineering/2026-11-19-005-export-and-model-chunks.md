# ENG-20261119-005：带标注 PDF 导出清单与远程模型按请求分段

- 日期与时区：2026-11-19，America/New_York。
- 维护人／角色：开发工程师（ENG），Claude 开发子聊天，在独立 worktree `worktree-agent-a403843d9f7c86369`（起点 `c612a9a`）内工作；本记录只含开发自测，不是独立 QA。
- 任务来源与目标：实施 [ENG-20261119-003](2026-11-19-003-restriction-audit-assessment.md) 建议批次 E2（A04）与 E3（A06），对应 [HOF-20261117-001 / r1](../product/2026-11-17-009-restriction-audit.md#hof-20261117-001-r1)（PM-009）。E1（A08）不在本次范围。
- 本次范围及关联 PD／PM／QA 编号：PD-EXP-001（A04）；PD-AI-004、PD-AI-006（A06）；PM-20261117-009 A04/A06；TEST_PLAN N10/N11、TR04/TR10 的相关边界。PRD 读取主 checkout 2026-11-19 尚未提交的最新副本（只读）。
- 通信入口：固定 `docs/COMMUNICATION.md`；本记录 `docs/engineering/2026-11-19-005-export-and-model-chunks.md`。本人未改 COMMUNICATION、FEATURE_STATUS、工程索引及使用说明，登记由集成人完成。
- 工作状态及结论适用范围：已实现并自测（自动回归＋隔离 8443 浏览器子集）；未提测、未部署 8421、未接触正式库；远程模型只用模拟传输，没有真实外发。
- 版本身份：本人提交见分支 `worktree-agent-a403843d9f7c86369` 上 `c612a9a` 之后的提交（提交说明 “Report annotated-PDF export gaps and split remote model translation into reviewed requests”）。

## 依据的规则

- **PD-EXP-001**：带标注副本保留可导笔记正文批注；“复杂Markdown、公式或本地图片无法原样转成PDF批注时列明降级范围并提供完整独立笔记导出”；“对不支持的标注类型显示具体清单，不能静默漏掉后宣称完整”；“无可靠页码的旧笔记不能猜页放置，列未导清单并可完整独立导出”；导出不改原文件、库内笔记或坐标。
- **PD-AI-004**：远程完整预览含全部待发段，总任务上限 200,000 码点；模型服务“按每次完整请求的提示词、原文、历史及输出预留校验上下文，能可靠分段时先展示全部分段，不能可靠容纳时提示缩小范围或改本机任务”；不能把整项任务字符数当作单次上下文占用；远程 Send 只批准本次展示的完整任务。
- **PD-AI-006**：分段失败保留已完成段；模型截断不记完成；只有全部应译段成功才标完整。

## 实际实施

| 本人改动与原因 | 文件或入口 | 数据是否已应用／行为结果 |
|---|---|---|
| E2：`annotate` 改为返回每条笔记结果（exported / simplified / skipped＋原因码），新增 `annotation_export` 汇总；页码未知不猜页，跨页片段只写有效页并列明；单条写入中途失败时删除已建的部分批注并列为“无法生成” | `app/backend/reader_features.py`（`EXPORT_REASONS`、`annotate`、`write_annotations`、`annotation_export`） | 不写库、不改原 PDF；仅改导出副本的生成与报告 |
| E2：用与 PDF 导出同一笔记解析器判断正文中的 Markdown 格式、`$…$` 公式、插图，只用于列明降级，正文仍原样写入批注 | `app/backend/reading_exports.py`（`pdf_comment_simplifications`） | 只读判断 |
| E2：新增 `GET /api/papers/{pid}/export/pdf/report`（下载前清单，与下载用同一例程）；`/export/pdf` 响应附 `X-PaperDesk-Annotation-Report: exported=…; simplified=…; skipped=…` 计数，避免 API 调用方静默得到不完整文件 | `app/backend/app.py`（`export_pdf_report`、`export_paper`） | 新增只读入口；原有下载入口保持唯一 |
| E2：导出菜单“带标注的 PDF…”改为打开清单对话框：列出简化写入与不写入的笔记（类型、页码/未关联页码、摘要、原因），提供 Markdown/HTML 完整独立笔记导出链接，标明纯标注不在独立笔记导出中；核对后才出现下载链接 | `app/web/src/AnnotatedPdfExport.jsx`（新）、`ReaderExportMenu.jsx`、`reader-export-menu.css` | 其他四个导出项仍是原生下载链接 |
| E3：远程/兼容模型的本页、全文改为按请求分段：每段仅含一页的一部分文字，校验“翻译要求＋本段请求文字＋等长译文预留 ≤ context_chars”，单段上限 4000 字符以留在 8192 token 输出预留内；保留 20 万码点总上限；预留不足时 400 并提示提高上限、缩小范围或改本机 Ollama 逐页任务；空白页不发送并记为跳过 | `app/backend/app.py`（`model_document_requests`、`model_document_preview`；`ai_preview` 页/全文分支改走它，删除旧的整任务对 `context_chars` 比较及旧单请求页/全文路径） | 预览阶段零传输 |
| E3：Send 预览列出“翻译要求（每次请求相同）”及每个请求的完整用户消息（“第 N 页 · 请求 i / k”），`payload.requests[*].json` 即实际发送体；执行时 `run_model_requests` 按序只发送这些请求；某段失败或截断即停止后续发送，已完成段逐段保存，批次标 partial 及 completed/total；首段即失败时返回错误且不建批次 | `app/backend/app.py`（`run_model_requests`，`ai_run` 对分段快照转入）；`app/web/src/UserRequestPreview.jsx`（请求数说明）；`app/web/src/main.jsx`（`runPreview` 部分完成时提示） | Send 确认流程不变；令牌一次性 |
| 界面英文文案 | `app/web/src/locales/en.json` | — |
| 测试：新增 `test_annotated_pdf_report.py`、`test_model_translation_chunks.py`、`annotated-pdf-export.test.mjs`、`request-preview-chunks.test.mjs`；更新 `reader-export-menu.test.mjs`（PDF 项改为按钮）、`test_translation_task_notes.py`（页/全文按请求列表比对） | `app/tests/` | — |

协议说明：远程模型页/全文只有一条当前路径（分段快照 `requests`）；旧的单请求整任务页/全文路径已删除，没有别名或兼容分支。本机 Ollama 逐页后台任务（`translation_jobs`）未改动，本次复用其 `split_text`（保留全部字符、优先段落/词边界）。

## 验证与证据

| 日期／命令或操作 | 环境与数据 | 实际结果 | 原始证据 |
|---|---|---|---|
| 2026-11-19 `cd app && .venv/bin/python scripts/run_qa.py full`（运行 ID `20261119-025301-640910-full`） | 临时库、网络守卫、模拟服务；主 checkout 的 `.venv`/`node_modules` 符号链接 | PASS：assets、build、Python 691 passed、JS 465/465、MCP 21/21 | worktree `archive/qa/runs/20261119-025301-640910-full/`，副本 `archive/engineering/ENG-20261119-005/qa-run/`（不随 Git） |
| 新增后端用例：清单与下载计数一致、未知页不放置、跨页无效片段、Markdown/公式/插图降级、失败回滚无残留批注、导出不改笔记与原文件哈希 | 同上 | PASS（4 项） | `app/tests/test_annotated_pdf_report.py` |
| 新增后端用例：长全文在 context_chars=4000 下拆为多请求且每请求满足预算、各页分段拼回原文、预览段落＝发送体、全部 Send 后批次完整；中段 HTTP 500 停止后续发送并保留 1 段；截断不计完成；20 万上限/上下文不足/空白页在传输前拒绝；无 Send 403 | 模拟 `httpx.AsyncClient` | PASS（5 项） | `app/tests/test_model_translation_chunks.py` |
| 隔离浏览器子集：8443、临时 `PAPERDESK_DATA`（会话 scratchpad），合成 3 页 PDF＋4 条笔记（含 1 条未知页、1 条 Markdown/公式）；导出菜单→“带标注的 PDF…” | 内置浏览器 | 对话框显示“共 4 条…2 条按原样写入”、1 条简化（Markdown、公式）、1 条不写入（未关联页码），提供 Markdown/HTML 链接；Esc 关闭后焦点回“导出”；`/export/pdf` 头为 `exported=2; simplified=1; skipped=1` | `archive/engineering/ENG-20261119-005/annotated-pdf-dialog.jpg` |
| 同库设置为远程兼容模型（`https://model.example/v1`，context 4000），翻译面板“全文 → 准备翻译” | 内置浏览器；只打开预览，点“取消”，未点 Send、未外发 | 预览说明“按模型上下文分为 6 次请求”，列出“翻译要求（每次请求相同）”及第 1–3 页的请求 1–6，按钮“开始翻译 · Send” | `archive/engineering/ENG-20261119-005/chunked-send-preview.jpg` |
| 独立 PDF 阅读器打开导出副本、真实远程模型、窄窗/200%/英文界面 | — | NOT_RUN | — |

## 数据、备份与恢复

不涉及正式数据：未访问 `app/data`、8421 服务或真实外部服务。8443 临时库位于会话 scratchpad，可直接删除。回退方法：还原本人提交即可，无数据迁移。

## 限制与下一步

- 清单与下载是两次生成：若在打开清单后、点击下载前修改笔记，下载内容以下载时为准（响应头计数可核对），清单不自动刷新。
- 降级判定针对正文的 Markdown 结构、`$…$` 公式和图片语法；简单列表、加粗也会被列为“Markdown 格式以源文本写入批注”，属如实陈述而非错误。
- PD-AI-006 “重试缺失段重新预览”未实现：部分完成后目前需重新准备整项任务（会新建批次，不覆盖旧批次）。按段重试依赖 T02/T03 统一计划与按段结果，另开工作。
- 分段预算以字符计（与现有 `context_chars` 单位一致），等长译文预留和 4000 字符单段上限是工程取舍；不同模型的 token 比例不同，真实服务验证待审批后另做。
- 远程模型分段在同一 HTTP 请求内顺序执行，无前台取消按钮（与普通翻译引擎页/全文一致）；较长全文的整体等待时间较长。
- 待 QA：N10/N11（独立 PDF 阅读器核对批注与清单）、TR04/TR10（远程分段边界、Send 预览与执行一致、失败/截断状态）、导出对话框键盘/200%/窄窗/英文。

## 协作与交接

- 本次接收：HOF-20261117-001 / r1 的 E2、E3 实施（由用户经集成人分派；评估见 ENG-20261119-003）。
- 交产品经理：无新的行为取舍；按 PRD 原文实施。“纯标注不在独立笔记导出中”在对话框中如实说明，若 PM 希望独立导出包含纯标注报告，属 PD-EXP-002 范围另议。
- 交测试工程师：受影响入口为阅读器“导出 → 带标注的 PDF…”、`GET /api/papers/{pid}/export/pdf/report`、`/api/papers/{pid}/export/pdf`、翻译面板远程/兼容模型的本页与全文（`/api/translation/preview`→`/api/ai/preview`、`/api/ai/run`）。固定身份为本人提交；运行身份与依赖同 QA 运行 `20261119-025301-640910-full`。期望验证范围见上节待 QA。
- 交付状态：已实现、已自测；待集成、待 QA；未部署。
- 通知、接收与结果：本记录落盘于本人分支；未发送任何角色消息，登记与通知由集成人按角色通信入口执行。

## 2026-11-19 集成与部署 8421（集成开发）

- cherry-pick 为 `4ca8be7`：`reader_features.py` 与 MCP 第三批新增函数相邻冲突，两边独立代码均保留；en.json 键并集。集成尖端全量回归 `archive/qa/runs/20261119-025704-613340-full` PASS。
- 部署：构建并重启 8421；部署前后逐表摘要（`archive/engineering/ENG-20261119-005/deploy-20261119/`）无任何表变化；健康检查 200，页面资源 `index-DtZ-7Upm.js` 与磁盘一致。未在正式页面执行导出或远程模型翻译。
