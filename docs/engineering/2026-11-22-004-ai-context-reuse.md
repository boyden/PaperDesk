# ENG-20261122-004：压缩后复用上下文、压缩说明精简

- 2026-11-22（America/New_York）；开发工程师（Claude 开发聊天）。由本聊天派出的子代理实施，本人统一全量 QA、部署与文档。均为开发自测，不是独立 QA。
- 交接：
  - [HOF-20261122-006 r1](../product/2026-11-19-005-product-self-review.md#hof-20261122-006-r1)（精简 compact 回答说明）
  - [HOF-20261122-007 r1](../product/2026-11-19-005-product-self-review.md#hof-20261122-007-r1)（compact 后复用上下文继续对话）
- 前序：[ENG-20261122-003](2026-11-22-003-ai-compaction-and-bubbles.md)（自动压缩及 90% 阈值）。

## 上下文快照（HOF-007）

- **存储**：新增 `translation/context_memory.py`，拥有两张表，由 `context.py` 在 `translation_jobs.migrate` 旁调用 `migrate(c)`；两表加入 `test_architecture_sql.py` 中 translation 的 `TABLE_OWNERS`；均 `ON DELETE CASCADE`，随论文删除。
  - `ai_context_snapshots`：每篇论文一行；`summary`（对话摘要）、`covered`（所摘要的聊天 ID 的 JSON 列表）、`boundary`（最后一条被覆盖消息的 `created`）、`model`、`version`、`updated`。
  - `ai_paper_summaries`：键为 `(paper_id, content_key)`，`content_key` = sha256(`[SUMMARY_VERSION, papers.sha256, 实际发送的页分区]`)，另存 `pdf_sha256`、`segments`（标签、页、文字、是否截断）、`model`；每篇最多保留 4 行，保存新摘要时删除旧 PDF 版本的行；只缓存页范围（全文、页码、章节），不缓存选区。
- **组装请求**：开启对话上下文（未传 `history_ids`）且有有效快照时，请求为：论文 → `此前对话摘要…` 加快照摘要 → `boundary` 之后的全部对话原文 → 问题。放得进当前模型 90% 窗口（`planning_window`）时一次请求、不做摘要；放不下时 `compaction.plan` 做增量压缩，新摘要覆盖旧摘要（`PREFIX_TURN`）及放不下的较新对话，通常 1 次请求。论文分段摘要改为与问题无关（`SEGMENT_TASK` 不再含问题），从而可复用；能放进当前模型最终请求时复用（0 次分段请求），否则重新规划。
- **失效**：`delete_answer` 在同一事务中删除覆盖该消息的快照，并丢弃快照覆盖该消息的待发预览；发送前 `require_history_current` 核对所有被覆盖 ID 仍存在；被覆盖消息不全的快照不使用，`save_snapshot` 拒绝覆盖不存在的 ID，旧摘要不会泄漏已删内容。替换 PDF、改变范围或页文变化产生不同的键，不复用失效论文摘要。关闭对话上下文（`history_ids: []`）既不发送对话，也不读取或改动快照。
- **并发与失败**：两类记录都只在整次运行成功后、与保存回答同一事务中写入（`asking.save_context`）；快照只在预览读到的 `version` 上更新（`UPDATE … WHERE version=?`），无快照时 `INSERT … ON CONFLICT DO NOTHING`，过期的运行不会覆盖较新的快照、不重复计入消息；失败或取消不保存。
- **切换模型**：每次预览按所选模型重算预算，复用快照文字（不论哪个模型生成）；窗口更大则不摘要，更小则增量合并而非重建。
- **请求次数**（测试与浏览器记录）：首次压缩（对话）1 次摘要共 2 次；之后 3 个问题各 1 次、0 次摘要；再次超限恰好 1 次增量摘要共 2 次；论文压缩首问 n 段 + 1，同 PDF 同范围后续 1 次、0 次摘要。
- **限制**：快照失效后下一问回到“最近 6 轮”，仅再次超限才重建快照，原快照覆盖的更早对话不再重新摘要；有快照后，较新的对话（每条最多 4000 字）原样发送直到窗口填满；显式指定 `history_ids` 非空列表时不使用也不保存快照；两次同时进行的论文压缩可能都付出分段请求（结果相同）；超长重试的重新规划不查论文缓存（之后会保存）；备份恢复合并进来的、晚于快照边界的聊天视为较新对话。
- **备份**：完整备份 ZIP 的数据库副本原样包含这两张表；恢复不合并（不在 `BACKUP_TABLES`，与其他派生数据一致），下次压缩时重建（见 `context_memory.py` 说明）。

## 压缩说明精简（HOF-006）

- 新存储格式：页脚前一行详情 `> 压缩详情：…`（过程、模型、“本次共 N 次请求，其中整理 K 次”、重试、沿用已保存摘要、摘要截断、无法核验的页）；页脚如 `模型 · 摘要覆盖 6/6 页`（另有 `第 3–5 页（摘要覆盖 3/45 页）`、`选区摘要（第 2 页）`），适用时加 `· 较早对话已摘要`、`· 摘要可能不完整`。
- 单一显示路径：`aiAnswerFooter.answerFooter` 对新旧回答都返回 `{body, meta, details}`：从正文去掉新旧详情行（`压缩详情：` / `上下文已自动压缩：`），把旧的 `（分段压缩）`、`较早对话已压缩` 改写为新措辞，摘要截断时加“摘要可能不完整”，在引用处把无法核验的页标为 `[第 N 页]（不可验证）`；不改写已存数据；后端从之后的上下文中去掉两种说明。`AiChatMessage` 在一行信息下显示折叠的“详情”。“存为笔记”保存标注后的正文、联网来源和带覆盖/警示的信息行，不含长详情。en.json 新增“不可验证”。

## 改动文件

- 后端：新增 `translation/context_memory.py`；修改 `compaction.py`、`asking.py`、`assistant.py`、`service.py`（`run_model_single` 的 `answer_note`）、`context.py`。
- 网页：`reader/aiAnswerFooter.js`、`AiChatMessage.jsx`、`ReaderPage.jsx`、`ai-chat.css`、`shared/locales/en.json`。
- 测试：新增 `tests/backend/test_ai_context_reuse.py`（16 项）、`tests/web/ai-compaction-details.test.mjs`（5 项）；更新 `test_ai_compaction.py`、`test_architecture_sql.py`（表归属）、`ai-send-feedback-and-footer.test.mjs`。
- 文档（按交接，本人更新）：`docs/FEATURE_STATUS.md` 新增行（未验）、`docs/manual/ai-and-settings.md` 提问步骤 5、`docs/USAGE.md` 使用边界。

## 验证

- 后端 1088 项通过（1 项跳过）、网页 794/794、`lint-imports` 4 项契约（子代理）。
- 子代理临时实例（模拟模型窗口 16,000，合成 8 页论文 10,544 token 对可用 6,076）：模拟服务记录第 1 问 1 次摘要 + 1 次回答，第 2、3 问各 1 次回答、无摘要，详情为“沿用已保存的论文摘要（1 段…）…（本次共 1 次请求，其中整理 0 次）”；信息行“mock-small · 摘要覆盖 8/8 页”，“详情”默认折叠、点击展开，摘要未标出的引用页显示“（不可验证）”；注入临时库的旧格式回答显示为“mock-small · 摘要覆盖 8/8 页 · 摘要可能不完整”。
- 全量 QA `20261122-024344-339509-full` PASS（6 步）后构建并重启 8421 `index-DhPZCQ4j.js`。**正式库结构变化**：启动时自动新增空表 `ai_context_snapshots`、`ai_paper_summaries`，未改动已有行；部署前后论文 1174、笔记 4026、聊天 193。恢复方法：两表为派生数据，可直接删除，下次压缩时重建。
- 未测：真实 DeepSeek/Claude/OpenAI/Ollama、英文界面中的后端生成文字（仍为中文）、窄栏 200%、触屏、读屏、浏览器中的取消与并发；独立 QA。
