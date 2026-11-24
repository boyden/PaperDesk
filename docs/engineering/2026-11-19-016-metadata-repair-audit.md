# ENG-20261119-016：文献元数据缺失审查与补全

- 日期与时区：2026-11-19，America/New_York。
- 维护人／角色：本聊天架构师，按用户直接授权兼任开发；多个 agent 分别执行只读来源、PDF 与补全流程审查。
- 任务来源与目标：用户要求盘点正式数据库并尽量补齐作者、年份和来源。
- 本次范围及关联 PD／PM／QA 编号：补齐空的作者、年份和来源；来源即现有 `papers.journal` 字段（界面称“来源”），不增加字段。Crossref 只查公开题录；MCP 只改明确匹配且仍为空的字段。
- 通信入口：固定 `docs/COMMUNICATION.md`；无跨角色交接。
- 工作状态及结论适用范围：本地 ReadPaper 来源先补年份 13 篇；用户回复 `Send` 后，向 Crossref 查询 1,174 个去重题名并经 PaperDesk MCP 更新 812 篇；另按用户授权通过 MCP 为 21 篇首页与 PDF Subject 一致的记录补了 20 个来源和 9 个年份。最终缺作者 97、年份 218、来源 373。完整性、字段计数、临时连接撤销及 MCP 关闭均已核验；未做独立 QA。
- 工作状态及结论适用范围：本地 ReadPaper 来源先补年份 13 篇；用户回复 `Send` 后，向 Crossref 查询 1,174 个去重题名并经 PaperDesk MCP 更新 812 篇；另按用户授权通过 MCP 为 21 篇首页与 PDF Subject 一致的记录补了 20 个来源和 9 个年份。2026-11-19 后续按用户截图纠正 1 条 UUID PDF 文件名标题，并根据本地 PDF 作者页和期刊官方目录补齐该记录作者、年份和来源。全库当前剩作者 96、年份 217、来源 372 篇缺失；完整性、字段计数、临时连接撤销及 MCP 关闭均已核验；未做独立 QA。
- 版本身份：共享混合工作区，未提交。元数据补全后的数据库主文件 SHA-256：`0cd171e93495feb18ef99ba5ee15d6448ce9196fda9adc055d80cced65c0bfa6`。

## 实际实施

| 本人改动与原因 | 文件／入口 | 数据是否已应用／行为结果 |
|---|---|---|
| 检查 1,188 篇正式库，按 JSON 作者数组语义计缺失；检查 `readpaper_sources`、PDF 元数据与首页文本；保留完整待查询题名预览。 | 正式库 `app/data/library.sqlite3`；[Crossref 标题查询预览](../../archive/engineering/ENG-20261119-016/crossref-title-query-preview.txt) | 首轮缺作者 207、缺年份 585、缺期刊/来源 1,178；本地源可唯一支持 13 个年份、0 个来源。未把不可靠 PDF Info 字段当完整作者或发表年。 |
| 按唯一非空 `publishDate`、标题和字段为空的守卫，补入 13 个本地年份。此批由上一轮直接经 SQLite 事务写入，不是 MCP。 | `app/data/library.sqlite3`；[本地年份报告](../../archive/engineering/ENG-20261119-016/local-year-fill-report.json) | 缺年份从 585 降至 572。在线备份和逐行核对确认只改 13 行的 `year` 与 `updated`。 |
| 用户回复 `Send` 后，将 MCP 读出的缺字段论文题名发至 Crossref API；请求只含题名，不含 PDF、笔记、批注、个人信息或本地数据库 ID。按题名相似度 ≥0.96、DOI 冲突检查及重复记录歧义筛选候选；只构造仍为空字段。 | [完整题名预览](../../archive/engineering/ENG-20261119-016/crossref-title-query-preview.txt)；[Crossref 响应归档](../../archive/engineering/ENG-20261119-016/crossref-responses.jsonl)；[候选筛选表](../../archive/engineering/ENG-20261119-016/crossref-candidates.jsonl) | 1,174 个去重题名均获得响应；812 篇通过筛选，可填作者 110 项、年份 345 项、来源 785 项。372 条因题名不匹配、重复歧义或无候选而跳过。 |
| 通过获准的本机 PaperDesk MCP `paperdesk_update_paper`，逐篇提供 `expected_fields` 做 compare-and-swap；连接范围仅为 read/organize，无导入目录和翻译许可。 | [MCP 写入报告](../../archive/engineering/ENG-20261119-016/crossref-mcp-write-report.jsonl)；正式库 `app/data/library.sqlite3` | 812/812 写入成功，0 冲突、0 失败；MCP 操作台账 812 条。最终剩作者 97、年份 227、来源/期刊 393 篇缺失。 |
| 用户批准临时创建本机 MCP 连接后，用每篇 PDF 的 `Subject` 引文线索，与 PDF 首页标题及可见 DOI 交叉核对；仅保留 21 条 `candidate_consistent_with_pdf`，不填作者。对缺失字段再次检查空值，并用 `expected_fields` 做 compare-and-swap；跳过 1 条 `manual_review`。 | [PDF Subject 核验表](../../archive/engineering/ENG-20261119-016/pdf-subject-verified.jsonl)；[MCP 写入报告](../../archive/engineering/ENG-20261119-016/pdf-subject-mcp-write-report.jsonl)；[执行脚本](../../archive/engineering/ENG-20261119-016/pdf_subject_apply.mjs) | 21/21 成功：来源 20 项、年份 9 项，0 跳过、0 失败。MCP 操作台账总计 833 条；最终剩作者 97、年份 218、来源/期刊 373 篇缺失。 |
| 按用户截图核实 UUID PDF 文件名对应论文；以 PDF 首页核对正式标题和 17 位作者，以 DOI 及 Nature 目录核对正式刊名与年份。使用两个临时 PaperDesk MCP 整理连接分别纠正标题、补作者/年份/来源，每次均通过 `expected_fields` compare-and-swap 并回读核验；两连接随后撤销。 | [标题 MCP 报告](../../archive/engineering/ENG-20261119-016/title-correction-mcp-report.json)；[元数据 MCP 报告](../../archive/engineering/ENG-20261119-016/qutils-metadata-mcp-report.json)；[执行脚本](../../archive/engineering/ENG-20261119-016/quTILs_complete_metadata.mjs)；[更新后核验快照](../../archive/engineering/ENG-20261119-016/post-write-verification.json) | 标题 `e55e2c8e-6597-49e5-b4f3-2e0040ffc7f6.pdf` → `QuTILs: open-source image-based infiltrating immune cell detection for research application`；作者 17 位、年份 2026、来源 `npj Breast Cancer` 均补入。MCP 回读与只读 SQLite 核对一致，SQLite 完整性 `ok`；操作台账 835 条，临时连接已撤销，全局 MCP 关闭。 |

PDF 只读审查显示：不少 `Author` 元数据是邮箱、数字或文档制作人；文件创建日期不代表论文发表年；Subject/Keywords 混有摘要和关键词。因此没有将这些字段批量写入论文元数据。

## 验证与证据

| 日期／命令或操作 | 环境与数据 | 实际结果 | 原始证据 |
|---|---|---|---|
| SQLite `mode=ro`、`PRAGMA integrity_check`、字段计数与源表核查 | 正式库，写入前 | 1,188 篇；缺 authors 207、year 585、journal/source 1,178；完整性 `ok` | 只读核查结果；详细应用前后见下方报告 |
| PyMuPDF 检查缺字段 PDF 元数据与前两页文本 | 正式 PDF，只读 | 可打开 1,182 份，2 个文件缺失；PDF 字段语义不够可靠，不用于自动回写 | agent 只读审查结论；未另存 PDF 文本或论文正文 |
| SQLite online backup、守卫式事务、提交后 integrity 与逐行差异核对 | 正式库 | 13 篇年份已应用；完整性 `ok`；仅 13 行的 year/updated 改变 | [应用报告](../../archive/engineering/ENG-20261119-016/local-year-fill-report.json)、[写前备份](../../archive/engineering/ENG-20261119-016/before-year-fill.sqlite3) |
| 两批 MCP 操作后读取全库并核对计数；本地 SQLite `PRAGMA integrity_check`；核对连接状态 | 正式库 | 1,188 篇；缺 authors 97、year 218、journal/source 373；完整性 `ok`。MCP 操作台账 833 条。21 条 PDF 候选写入均成功；MCP 临时连接已撤销、全局 MCP 关闭，PaperDesk 服务已恢复停止状态 | [PDF 写入报告](../../archive/engineering/ENG-20261119-016/pdf-subject-mcp-write-report.jsonl)、[最终核验快照](../../archive/engineering/ENG-20261119-016/post-write-verification.json) |
| 撤销临时 MCP 连接并关闭 MCP | PaperDesk 本机设置 | 连接显示已撤销，MCP disabled；旧配置失效，恢复到任务开始前关闭状态 | PaperDesk 设置页截图（本次对话工具证据） |
| 通过本机 PaperDesk MCP 更新截图所示论文标题与缺失书目字段，再用 MCP 回读、只读 SQLite 查值及 `PRAGMA integrity_check` 核验 | 正式库 `app/data/library.sqlite3` | 已更正题名并补 17 位作者、2026 年及 `npj Breast Cancer` 来源；MCP 连接均已撤销，全局 MCP 关闭。最终数据库 SHA-256 为 `0cd171e93495feb18ef99ba5ee15d6448ce9196fda9adc055d80cced65c0bfa6` | [标题与元数据报告](../../archive/engineering/ENG-20261119-016/title-correction-mcp-report.json)、[元数据补全报告](../../archive/engineering/ENG-20261119-016/qutils-metadata-mcp-report.json)、[标题纠正前备份](../../archive/engineering/ENG-20261119-016/before-title-correction.sqlite3)、[最终快照](../../archive/engineering/ENG-20261119-016/post-write-verification.json) |
| 按本地 PDF 首页候选经临时 MCP 批量补来源、年份和作者并修正异常标题；逐项回读后比较固定备份与正式库 | 正式库 `app/data/library.sqlite3` | 新增 292 篇写入成功（来源 283、年份 125、标题 28、作者 7 组），0 跳过/失败；1,188 篇，缺 authors/year/source 89/92/89，完整性 `ok`。单篇阅读位置变化分类为保留的同步阅读活动，非元数据写入 | [MCP 写入报告](../../archive/engineering/ENG-20261119-016/page1-mcp-write-report.json)、[应用后核验](../../archive/engineering/ENG-20261119-016/post-page1-verification.json)、[批次前备份](../../archive/engineering/ENG-20261119-016/before-venue-source-fill.sqlite3) |
| 根据用户提供的 PDF 首页 ICCV 标记及 CVF 官方 ICCV 2021 会议录，将 Point Transformer 的来源设为 ICCV 会议录、年份由预印本年 2020 改为会议年 2021；用 MCP `expected_fields` 守卫写入并回读 | 正式库 `app/data/library.sqlite3`，论文短 ID `hhbhrq` | 1 篇成功；现为 `Proceedings of the IEEE/CVF International Conference on Computer Vision (ICCV)`, 2021。完整性 `ok`；缺 authors/year/source 为 89/92/88 | [MCP 写入及回读报告](../../archive/engineering/ENG-20261119-016/point-transformer-mcp-write-report.json)、[写前备份](../../archive/engineering/ENG-20261119-016/before-point-transformer-iccv-fill.sqlite3) |

未运行测试：本次没有代码变更。未做独立 QA；多 agent 的任务均为只读专项盘点，不是 QA 验收。

## 数据、备份与恢复

- 正式数据目录：`app/data/`。Crossref 阶段 MCP 写入前 SQLite online backup：[before-mcp-crossref.sqlite3](../../archive/engineering/ENG-20261119-016/before-mcp-crossref.sqlite3)，SHA-256：`fb8baddccd0afbb976ccd47791f99b3af90579363ebf5a10a6bb784637a56061`。PDF 阶段写入前另存[在线备份](../../archive/engineering/ENG-20261119-016/before-pdf-subject-mcp.sqlite3)，SHA-256：`13e1d00a70a3c95c59185240c37a4df5dac9ab0f51f048aa5a5b467c73d026e6`。更早的 13 年本地年份批次另有 [before-year-fill.sqlite3](../../archive/engineering/ENG-20261119-016/before-year-fill.sqlite3)。
- 最新正式数据库 SHA-256：`03559d57351b7ab48413479ce5a4c0c4678eaf75b62175960b2b587cc954c5a9`；本轮及此前 `PRAGMA integrity_check=ok`。MCP 写入字段限于目标元数据；另有一篇论文的阅读位置与进度在前轮会话期间变化，作为阅读活动保留。Point Transformer 单篇更正的写前备份：[before-point-transformer-iccv-fill.sqlite3](../../archive/engineering/ENG-20261119-016/before-point-transformer-iccv-fill.sqlite3)，SHA-256：`6731702c254851fa58ce0647a682364adbf01eb7ec6885e2fdd3c5fe111acaaa`。标题纠正前备份：[before-title-correction.sqlite3](../../archive/engineering/ENG-20261119-016/before-title-correction.sqlite3)，SHA-256：`3aa314788392f1f7c7d74f27e6a3389eca907a641dabc93bd7010b2fe9a3c3c0`。PaperDesk 本机服务保持运行；本次临时 MCP 连接已撤销且 MCP 已关闭。
- 精确回退到 MCP 写入前：停止 PaperDesk 服务，将当前 `app/data/library.sqlite3` 另存，再用 SQLite backup/restore API 把 `before-mcp-crossref.sqlite3` 恢复为正式库；确认完整性为 `ok` 后再启动。回退会移除该批 MCP 补全及之后的数据库写入，恢复前须另存当前库。
- 外发：已按用户明确回复 `Send` 执行；仅向 `https://api.crossref.org/works` 发送缺字段记录的题名，未发送数据库 ID、已有 DOI、作者、摘要、PDF 正文、笔记或批注。接收的 Crossref 公开题录与筛选候选存于上述忽略目录证据文件。

## 限制与下一步

- 早期批次后的剩余缺失曾为作者 96 篇、年份 217 篇、来源/journal 372 篇；经后续首页批次后，最新缺失为作者 89 篇、年份 92 篇、来源/journal 89 篇。剩余项多为未收录、题名/文件名不匹配或重复标题歧义；不根据低相似候选猜填。PDF Subject 发现的 1 条 `manual_review` 仍未写入，且 PDF Info 作者字段未用于自动补作者。
- 本轮多 agent 对本地 PDF、来源日志和 MCP 更新协议做了只读审查；作者文本、PDF Subject 和 PDF 创建时间不能支持全库无审阅补录。未把自审称为独立 QA。
- 若后续继续补剩余项，可逐篇用 MCP 本地首页文本与 DOI 做证据核对；需另建工作记录，继续只填空并保留 CAS。

## 追加记录

- 2026-11-19：首轮本地只读审查并补 13 个唯一来源支持的年份；用户明确回复 `Send` 后，将 1,174 个去重题名查询 Crossref，并经 MCP 写入 812 篇。继续经 21 篇首页核实的 PDF 元数据补来源 20 项、年份 9 项；完整性通过，撤销临时连接并关闭 MCP。最终缺作者 97、年份 218、来源 373。
- 2026-11-19：根据后续截图，经本地 PDF 首页、DOI 和 Nature 目录核验，将 `pnyjqi` 标题由 UUID PDF 文件名改为正式题名；同一记录的 17 位作者来自 PDF 首页，2026 年和 `npj Breast Cancer` 来源由期刊目录核实后补入。MCP 回读与 SQLite 均核对成功，完整性 `ok`；临时连接已撤销、MCP 已关闭。
- 2026-11-19：按用户反馈修复会议/预印本/期刊来源及明显异常标题，MCP 成功更新 292 篇，0 跳过/失败；最新缺 authors/year/source 为 89/92/89，完整性 `ok`，MCP 已关闭。
- 2026-11-20：补查被旧 Crossref 匹配程序标为 `ambiguous` 的 Point Transformer。用户提供的本地 PDF 首页明确标注 ICCV；CVF 官方 ICCV 2021 目录列出同一题名、作者及页码 16259–16268。经用户再次确认重建临时 MCP 连接，CAS 更新来源为 ICCV 会议录并将年份从 2020 预印本年改为 2021 会议年；MCP 回读、SQLite 只读核对成功，`integrity_check=ok`。更新后缺 authors/year/source 为 89/92/88。完成后撤销临时连接并关闭 MCP。

## 2026-11-19 后续：会议、预印本与明显标题候选（已完成）

- 用户指出缺失来源中有会议论文与 arXiv 等预印本，并要求修复明显异常名称。并行只读审查、校正 arXiv YYMM 年份解析后，在缺来源记录里整理出 283 条有明确首页依据的候选：arXiv 129、会议/会议录 65、bioRxiv/medRxiv/TechRxiv 41、期刊 48。新增的 Nature/npj 及 Nature Portfolio 栏目头来自第二轮独立只读复核；`warjzk` 的排版连字也经人工纳入 AISTATS 2017，保留已存年份 2016。
- 125 条具备可安全补入的年份；28 条已有年份与首页刊年冲突，只补空来源、不改年份；另 35 条暂不补年份。所有字段仍以 MCP compare-and-swap 守卫写入，标题只在当前值与候选文件名/ID 精确一致时修正。
- 首页可直接确认的异常标题已整理 28 条，包括 7 个纯 arXiv ID 标题，另有 7 组作者名单可由首页逐名确认。候选与实施脚本：[来源候选](../../archive/engineering/ENG-20261119-016/page1-source-candidates.jsonl)、[标题候选](../../archive/engineering/ENG-20261119-016/title-page1-candidates.jsonl)、[批量 MCP 脚本](../../archive/engineering/ENG-20261119-016/page1_metadata_apply.mjs)。已对备份 `before-venue-source-fill.sqlite3` 固定批次前恢复点。
- 用户明确确认本轮创建并撤销本机临时 MCP 连接；用户已批准向 Crossref 发送题名的授权仅用于先前批次，本轮仅依据本地 PDF 首页候选写回。通过 MCP 成功更新 292 篇：来源 283 项、年份 125 项、标题 28 项、作者 7 组；0 跳过、0 失败。标题修正涵盖明显错误的 ID/文件名标题。MCP 连接已撤销，全局 MCP 已关闭。最新计数：1,188 篇，缺 authors/year/source 为 89/92/89，`PRAGMA integrity_check=ok`。

- 批次前在线备份：[before-venue-source-fill.sqlite3](../../archive/engineering/ENG-20261119-016/before-venue-source-fill.sqlite3)，SHA-256 `da9fff6b218be06c603210f3e27aaf3bfaeafa40015ba124d8458e8bdb40993d`。本轮数据库 SHA-256 `fed62dbb171edf4f9f166a636aed948a056ee5ffb6b3e8f4bb3192ac623306df`；详细字段差异见[核验报告](../../archive/engineering/ENG-20261119-016/post-page1-verification.json)。

## 2026-11-20 后续：剩余来源的首页漏检复核与修复

- 对 Point Transformer 更正后仍缺来源的 88 篇做逐篇首页只读复核，确认另有 42 条明确来源此前没进候选：arXiv/正式会议录及期刊刊头或正式引文。例子包括 SCOPE 首页 arXiv 标记、MedBLIP 首页说明与 ACCV 2024 LNCS 正式版相同、UAI 2022 proceedings、ICIAR 2018 LNCS、Nature Communications/Nature Cancer/Lancet/JCO 等刊头，以及 *Nondestructive 3D pathology…* 的 *The Journal of Pathology* DOI/刊头。
- 经 MCP `expected_fields` compare-and-swap 执行 42/42 来源写入，并对首页明确出版年的空白年份补 21 项；0 跳过、0 失败。只补空年份；7 条现存年份和首页出版年冲突，均保留原值待后续人工核对。`qjxlzb` 仅标记 ICLR under review、并非录用证明，排除；`ecntcs` 是 AASLD 海报展示而非 proceedings，作为中等置信待单独整理，不混作正式论文会议录。
- 当前正式库 1,188 篇，缺 authors/year/source 为 89/71/46，`PRAGMA integrity_check=ok`。本轮已撤销临时 MCP 连接、关闭全局 MCP；本机 PaperDesk 服务保持运行。
- 候选及执行证据：[42 条来源与年份计划](../../archive/engineering/ENG-20261119-016/followup-source-false-negative-candidates.json)、[MCP 写入/回读报告](../../archive/engineering/ENG-20261119-016/followup-source-false-negative-write-report.json)、[执行脚本](../../archive/engineering/ENG-20261119-016/followup_source_false_negative_apply.mjs)。写前备份 [before-followup-source-false-negatives.sqlite3](../../archive/engineering/ENG-20261119-016/before-followup-source-false-negatives.sqlite3)，SHA-256 `97a9f07a7b4d82c2f32ef287b934c8a3445534f708956c2777067fa67e749c16`；写后库 SHA-256 `301b1e6a844b65a7ad429a7246562e7543ba3b1843aaaea60ece59e32cb82bbd`。

## 协作与交接

- 本次接收：用户直接授权本地数据库元数据修复；无 HOF。
- agent 任务：`audit_source_metadata`、`audit_pdf_metadata`、`audit_repair_flow` 均只读；题名外发和数据库修改由主 agent 在用户授权后执行。
- 交产品经理／测试工程师：没有请求产品取舍或独立 QA；数据库级差异和完整性为开发自核。
- 交付状态：13 个本地年份（先前直接 SQLite 写入）、812 篇 Crossref 题录、21 篇 PDF 核对记录、QuTILs 标题及书目字段修正、新增 292 篇首页来源/年份/标题/作者更新、Point Transformer ICCV 2021 更正，以及本轮 42 条来源和 21 条年份补录均已应用并自核；MCP 临时连接已撤销、MCP 已关闭，本机 PaperDesk 服务保持运行。

## 2026-11-20 后续：全库 PDF 元数据与异常标题复核

- 按“全库字段盘点 → 缺项 PDF 首页文本和视觉检查 → Crossref 精确 DOI/题名核对 → DBLP 正式会议录核对 → arXiv 精确编号核对 → 版本冲突复核”的顺序复查；Crossref 用于期刊题录，DBLP 用于会议录，arXiv API 用于预印本记录。对补充材料，仅在首页明确指向母文献时复用母文献来源/年份，不臆造补充材料作者。会议 under-review 标记不视为录用证明；poster 单独标为 poster。已审阅 1,188 条馆藏字段，1,186 条有 PDF；143 条至少缺一个目标字段的 PDF 完成第一页文本及缩略图复核。
- 用户已授权此批 Crossref 查询题名。未向外部服务发送 PDF、摘要、笔记、批注、个人信息或数据库 ID。DBLP 直连 API 曾返回错误，之后用 DBLP 正式会议录记录交叉核验；arXiv 首次只取前 10 条的结果被发现不完整，改用 `max_results=100` 并按精确编号核对。
- 经 PaperDesk MCP 更新 107 篇、176 个字段（作者 69、年份 57、来源 35、标题 15）；MCP 逐条检查身份与原字段，采用 `expected_fields` compare-and-swap，并逐项读回，0 跳过、0 错误。对漏出的 9 个明确年份再经 MCP 写入与读回，均成功。累计本轮更新 116 篇、185 个字段：作者 69、年份 66、来源 35、标题 15。
- 年份采用 PDF 正式卷期页的年份；如仅有 online-first，则使用该公开发表年。Nature Biomedical Engineering 两条同 DOI 记录的 Crossref online-first 年为 2025，但已编入 PDF 正式卷期为 2026，故使用正式卷期年 2026。其余本批年份冲突记录仍保留空值，不按 arXiv 编号或占位刊期猜填。
- 写入后只读 SQLite 显示 1,188 条记录、1,186 份 PDF、缺作者 0、缺年份 6、缺来源 11，`PRAGMA integrity_check=ok`。对照写前备份，107+9 条目标行之外没有其他论文字段变化；所有目标字段均通过 MCP 回读与只读数据库核对。
- 仍缺年份的 6 条：`bbeqks`、`dmwslk`、`nftexx`、`nxjnxa`、`pxjmld`、`sxtwqe`。其中 `dmwslk` 的 `UNI`/`Der Neue Pauly` 与 DOI 命中的 Nature Medicine 题录冲突；`nftexx` 首页 IEEE 刊期为占位文本且与 arXiv 2025 不一致；`nxjnxa` 是产品说明书，没有出版年；其余未找到足以确认的精确题录。
- 仍缺来源的 11 条：`bbeqks`、`flyqde`、`ganlel`、`gwnuei`、`kcimzs`、`lhxnki`、`nxjnxa`、`pmdfuy`、`pxjmld`、`sxtwqe`、`wcrpfc`。`lhxnki` 的 NuCLS 题名与 Crossref 记录不一致；`pmdfuy` 的 DBLP/arXiv CoRR 记录与 Crossref SSRN 记录存在来源/版本冲突；`wcrpfc` 本地 PDF 是预印本版本，尚无能证实本地版本已是 Nature Methods 正式版的证据。其余项目未找到唯一、可靠的出版社/会议来源；不以相似题名填入。
- 原始证据与计划：[143 条第一页审查记录](../../archive/engineering/ENG-20261119-016/inventory-page1-audit.jsonl)、[Crossref DOI 查询响应](../../archive/engineering/ENG-20261119-016/crossref-doi-responses.jsonl)、[arXiv API 响应](../../archive/engineering/ENG-20261119-016/arxiv-api-responses.json)、[附加 arXiv 记录](../../archive/engineering/ENG-20261119-016/arxiv-extra-api-responses.json)、[首批修复计划](../../archive/engineering/ENG-20261119-016/all-pdf-metadata-repair-plan.json)、[首批写入与读回报告](../../archive/engineering/ENG-20261119-016/all-pdf-metadata-mcp-write-report.json)、[年份补写计划](../../archive/engineering/ENG-20261119-016/all-pdf-metadata-year-followup-plan.json)、[年份补写报告](../../archive/engineering/ENG-20261119-016/all-pdf-metadata-year-followup-write-report.json)、[最终只读核验](../../archive/engineering/ENG-20261119-016/all-pdf-metadata-final-verification.json)。写前在线备份：[before-all-pdf-metadata-repair.sqlite3](../../archive/engineering/ENG-20261119-016/before-all-pdf-metadata-repair.sqlite3)，SHA-256 `ac05c11d485dfbead0d41a8036e55344ad1920dce0d5cf2c943582ac4512facd`；写后数据库 SHA-256 `9e8a878e86690db9df253a680cd0645f24b6f2a4e8bad8c3df8bdc9c111295bc`。
- 当时清理状态：本节 DOI 深审启动前，临时连接 `Codex metadata repair with visual review` 尚未撤销（权限 read/organize），全局 MCP 仍启用；因设置管理会话失效，当时没有绕过管理会话或直接改密钥配置。该连接随后在本工作记录的 DOI 核查部分通过 PaperDesk 设置页撤销。全局 MCP 仍启用；未运行测试、未修改应用源码；没有独立 QA 验收。

## 2026-11-20 后续：全库 DOI 核对与补入

- 用户追加要求补齐所有可确认 DOI。按既有 Crossref 题名查询档案、PDF 首页 DOI、Crossref 精确题名/作者/来源结果、DBLP 正式会议录及 arXiv 记录核对；只写入当前为空且能确认属于该记录正式期刊/会议版本的 DOI。BioRxiv/medRxiv 的 DOI 仅在它标识所附预印本本身时写入；arXiv 自分配 DOI 不进入规范出版 DOI 字段。补充材料、附录中属于母文献的 DOI 不写入，版本或身份冲突保留空值。
- 将剩余 290 篇 DOI 空值 PDF 的首页通过 PaperDesk MCP 只读提取，0 条读取失败，66 篇首页出现 DOI 字符串；其中母文献 DOI、正文引用 DOI、来源版本冲突先行排除。并行审查 Crossref ambiguous 项、会议录/DBLP、arXiv 与非会议期刊项。用户先前已授权仅发送题名到 Crossref；本轮未上传 PDF、笔记、批注或个人信息。
- 经 PaperDesk MCP `paperdesk_update_paper`，逐条在写前确认 DOI 为空，使用 `expected_fields` compare-and-swap，并逐项回读。通过确认的批次更新 978 条 DOI（开始时已填 4/1,188，现为 982/1,188）；包含 Crossref 精确题名、PDF 首页自带 DOI、DBLP/Springer 正式会议 DOI、arXiv 关联到正式发表版本的 DOI，以及最后经 RSNA、PubMed、GigaScience/AACR/出版社记录确认的 6 条。无字段覆盖冲突或写入失败。格式检查 982 条全部通过。
- 空 DOI 最终 206 条：118 条 arXiv 来源（114 条没有确认到正式期刊/会议 DOI，4 条题名/版本关系冲突）；66 条 Crossref 标题候选与正式会议论文不吻合且未找到精确出版商/DBLP DOI；其他为空来源/版本未定、题名冲突、没有公开 DOI 记录，或补充材料 DOI 仅指向母文献。逐条类别、短 ID、Crossref 状态和原因见最终核验 JSON。具体冲突包括 `pmdfuy` 的 SSRN 与 CoRR 版本冲突、`dyjfjj` 的 PDF 与数据库身份冲突、`nftexx` 的预印本与 IEEE 刊期版本未确认、`vtcnce` 的 JMLR 记录未给 DOI、`ltgclk` 和 `wyqyba` 是母文献补充材料/附录。
- 最后 6 条新增正式 DOI：`msdrzs` Radiology、`palwxt` Lancet Oncology、`tygafu` Current Biology、`pnyjqi` npj Breast Cancer、`lhxnki` GigaScience、`kcimzs` Cancer Discovery；均经首页身份及出版社/PubMed 精确题录核对后写入。
- 最终只读核验：1,188 篇论文，DOI 有值 982、空值 206；`PRAGMA integrity_check=ok`；写后正式库 SHA-256 `4d316035cb6b3cd1d750034ec238246ece8c7f8da118818a6f3d4b6afef1bc6d`。写最后 6 条前的备份为 [before-doi-last-six.sqlite3](../../archive/engineering/ENG-20261119-016/before-doi-last-six.sqlite3)，SHA-256 `b41dedbcd6a6b81d0e254a19b7fab3e35f4755fcc1772a2e5a7f50463a6bcd68`；更早的 [before-doi-fill.sqlite3](../../archive/engineering/ENG-20261119-016/before-doi-fill.sqlite3) 可回到 DOI 批次开始前（仍保留之前作者/年份/来源修复）。完整计划、MCP 写入报告与逐条剩余原因见 [最终 DOI 核验](../../archive/engineering/ENG-20261119-016/all-doi-final-verification.json)。
- 用户确认重新建立相同权限的临时连接后，创建 `Codex DOI final repair`，完成最后 6 条写入后立即通过 PaperDesk 设置页撤销；此前 `Codex metadata repair with visual review` 也已撤销。设置页回执与只读连接配置确认两条临时连接均已撤销；全局 MCP 保持启用。未关闭 PaperDesk 服务；未运行测试、未改应用源码；本聊天执行并自核，不代表独立 QA。

## 2026-11-20 后续：冲突 DOI 按第一页复核

后续批量元数据工作沿用[固定流程](../architecture/03-features/03.13-metadata-repair.md#metadata-repair-workflow)；本节及归档报告保留本批的实际证据与结果。

2026-11-20 流程文档更正：按用户图示，将 Crossref、DBLP、arXiv、medRxiv/bioRxiv 和较后优先级的通用 API 纳入同一来源队列；A 无命中或字段不足就换 B，不以论文类型预判阻断换源。PDF 首页仅在适用来源仍无法判定后复核。本次只改固定流程与本记录，未接入新 API 或修改馆藏数据。

- 用户要求给冲突项明确解决路径，优先检查 PDF 第一页。复核 9 条版本/身份冲突和 5 条 Crossref 标题不匹配项；另对 66 条未确认会议 DOI 的记录核对首页。流程为：从首页取标题、作者、会议/期刊、印出的 DOI 和 arXiv 编号；若物理第一页是上一文参考文献，继续定位本篇题名块；对全角/OCR 标点做规范化，再对出版商或预印本条目核对标题、作者和版本。只写入可对应到本馆记录的正式出版/版本 DOI。
- 通过此法及正式来源确认并经 MCP 写入 3 条：`ahlqgs` → `10.1007/978-3-032-04981-0_39`（arXiv 首页与 MICCAI 2025 PathoCellBench 正式论文对应）；`pmdfuy` → `10.2139/ssrn.4835620`（首页题名/作者与 SSRN 版本记录对应）；`dyjfjj` → `10.3760/cma.j.issn.1673-422x.2011.04.021`（PDF 起始页为参考文献页，但同一首页文本随后出现本篇 DOI 和题名/作者，且期刊目录吻合）。官方核对链接见[第一页冲突计划](../../archive/engineering/ENG-20261119-016/all-doi-conflict-firstpage-plan.json)。
- 其他首页解决了身份或出版类型、但没有 DOI 的项目继续留空：`bbeqks` 可确认 RECPAD 2020 会议论文集，但论文集没有给该文 DOI；`dxibpy` 为头豹行业报告，`ecntcs` 为 AASLD poster，`iycppa` 为 AJCC 手册章节，`kqrzph` 为 IARC 新闻稿，`njbszw` 为 Lund 硕士论文。会议批次 66 条的首页均无 DOI；经会议录/DBLP 核对仍没有精确 DOI 的条目不凭会议名称推造 DOI。剩余 5 条版本/身份冲突及 5 条题名候选错配仍逐条列在最终报告。
- MCP 使用 `paperdesk_update_paper`、`expected_fields: {doi: ""}` compare-and-swap；3/3 写入成功并由 `paperdesk_get_paper` 逐条回读确认。连接 `Codex DOI conflict first-page repair` 随后在 PaperDesk 设置页撤销；全局 MCP 仍启用。自核库为 1,188 条，DOI 非空 985、空 203，较 DOI 批次前新增 981；完整性 `ok`，格式无异常。写前备份 [before-doi-conflict-firstpage.sqlite3](../../archive/engineering/ENG-20261119-016/before-doi-conflict-firstpage.sqlite3)，SHA-256 `37cf5db99d6706927a4b26584538fd919d2eff02e07335797fc99a75c7caeffd`；写后库 SHA-256 `1168f49bcacc4d1ddb5ef230ea67b5bbc8c758d7c07eed5a2f666b86a6056dae`。执行计划、写入回读报告和[更新后的最终 DOI 核验](../../archive/engineering/ENG-20261119-016/all-doi-final-verification.json)已归档。未运行测试、未改应用源码；本聊天自核，不代表独立 QA。

## 2026-11-20 后续：全库 DOI 对照与预印本 API 复核

- 按用户新范围只读检查全部 985 条已有 DOI，并对无 DOI 的 arXiv 记录走 arXiv API；不扩查无 DOI 的其他出版类型。Crossref 对 985 个 DOI 返回 979 条题录；6 条未被 Crossref 收录，另用 DOI resolver 复查后，4 条可解析（包含修正 Unicode 连字符后的 `krdmpx`），`uelicc` 暂时未获响应，`wqzaip` 遇重定向循环。Crossref 与库字段自动对照出现题名 15、年份 146、来源 18 个候选差异；这些不直接等同错误，可能涉及简称、预印本年与正式刊年或来源版本，需按 DOI/PDF 证据区别。
- 对全部 985 篇带 DOI 论文抽取 PDF 首页 DOI：677 篇首页含 DOI 文本，661 篇首页出现库内 DOI。人工核对 16 个文本候选后确认 3 条 DOI 与所附 PDF 不一致：`bfketv`（PDF medRxiv DOI `10.1101/2025.05.08.25327250`，库内为 Research Square DOI）、`dmwslk`（PDF Nature Medicine DOI `10.1038/s41591-024-02857-3`，库内为 Der Neue Pauly DOI）、`vhtkpu`（PDF medRxiv DOI `10.64898/2025.12.31.25343151`，库内为 Research Square DOI）。其余候选为 DOI 文本截断、引用 DOI、URL 后缀或模板占位符，不列作已确认冲突。
- 对 117 条 DOI 为空且来源为 arXiv 的记录，首页提取出 115 个编号（112 个唯一编号），其余 2 篇以题名检索 API；arXiv API 返回 5 个正式 DOI 候选：`dfasez`、`dgqpaz`、`pakrll`、`prirwt`、`wyrzsm`。另有 `hvrgqh` 的 arXiv 记录给出 AAAI 会议引用但无 DOI。库中无 DOI 且来源为 medRxiv/bioRxiv 的记录为 0。
- 本次仅比对，没有写入数据库。全量 Crossref 原始返回见 [doi-crossref-full-audit.jsonl](../../archive/engineering/ENG-20261119-016/doi-crossref-full-audit.jsonl)，PDF 首页 DOI 候选见 [doi-page1-candidates.json](../../archive/engineering/ENG-20261119-016/doi-page1-candidates.json)，arXiv API 结果见 [arxiv-no-doi-api-audit.json](../../archive/engineering/ENG-20261119-016/arxiv-no-doi-api-audit.json)，汇总见 [full-doi-comparison-summary.json](../../archive/engineering/ENG-20261119-016/full-doi-comparison-summary.json)。

## 2026-11-20 后续：已确认 DOI 与 arXiv 字段待写入

- 用户确认按先前核实结果更新：3 条 PDF 首页 DOI 更正（`bfketv`、`dmwslk`、`vhtkpu`）、5 条 arXiv API 已确认的正式出版 DOI 补入（`dfasez`、`dgqpaz`、`pakrll`、`prirwt`、`wyrzsm`），并更正 `nftexx` 与 `sxtwqe` 的 arXiv 来源年份。执行前创建了临时 PaperDesk MCP 连接；但当前 Codex 会话没有已注册的 PaperDesk MCP 调用工具，本机终端 UI 启动也被 CUA 安全策略阻止，无法在不泄露配对令牌或绕过界面的情况下启动已安装的 stdio 适配器。
- 未调用 `paperdesk_update_paper`，数据库未写入；没有改用 SQL 或网页编辑器规避用户指定的 MCP 路径。临时连接已立即撤销，MCP 全局设置未关闭。先前已核实候选和当前执行证据继续见上文/归档，不应将本次待执行候选计为已完成。

## 2026-11-20 后续：按 DOI 统一馆藏标题

- 用户明确要求将馆藏 `title` 字段按现有 DOI 统一为 DOI 题录中的正式题名；这是题名元数据字段，不是另一个文件名/别名字段。此前全库 DOI 对照中有 15 个 Crossref 标题差异候选，含 `ymxsll`（当前 `CHIEF`；DOI `10.1038/s41586-024-07894-z` 对应 *A pathology foundation model for cancer diagnosis and prognosis prediction*）。依据用户的新指示，标题对照范围为整批有 DOI 记录，只有确有差异的 `title` 才需写入；不顺带改作者、来源或其他字段。
- 本次仍未能通过 MCP 执行写入：当前 Codex 会话未提供 PaperDesk MCP 工具，临时连接无法配置到本会话，且未用 SQL/网页编辑器代替。馆藏没有因本次指示发生变化；需在有可直接调用 PaperDesk MCP 的会话中按 DOI 对照后写入并逐条回读。原始对照见 [全库 DOI 对照汇总](../../archive/engineering/ENG-20261119-016/full-doi-comparison-summary.json)。


## 2026-11-20 后续：常驻 PaperDesk MCP 与 DOI 标题批量修正

- 按用户明确授权，在 Codex 本机注册常驻 `paperdesk` stdio MCP，连接权限为读取、控制并整理资料；配对令牌仅保存在本机权限受限配置，不写入工程档案。通过 `codex mcp get/list` 核对已启用，并经本机 MCP 握手确认 32 个工具可用。用户要求保留常驻连接，因此本次完成后没有撤销。
- 通过 `paperdesk_update_paper` 按 `expected_fields` compare-and-swap 写回，并对每条通过 `paperdesk_get_paper` 读回。依据已有 Crossref DOI 全库对照，修正 15 条既有 DOI 标题差异；同步完成 5 条已核实 DOI 补入并将标题改成 DOI 题录标题，以及 3 条已由 PDF 首页核实的 DOI 更正（其中 `dmwslk` 同时将错误标题 `UNI` 改为 DOI 对应题名）。合计改动 24 条记录，标题字段 21 次、DOI 字段 8 次。
- 另外仅对 arXiv API 已确认的 `nftexx` 补年份 `2025`、来源 `arXiv`。`sxtwqe` 没有可核实的 arXiv API 证据，本次不擅自填来源或年份。未批量改作者或未带 DOI 的其他来源记录。
- 写入结果：24 条全部成功并逐条回读匹配；0 跳过、0 冲突、0 失败。逐条前后值、修改字段及回读值见[本批 MCP 报告](../../archive/engineering/ENG-20261119-016/doi-title-repair-mcp-write-report.json)。本次只改正式题名及用户确认的 DOI / arXiv 字段；未运行测试、未改应用源码。执行者兼任开发并自核，不代表独立 QA。
- 连接验证：PaperDesk `http://127.0.0.1:8421` 在运行；`codex mcp get paperdesk` 显示 enabled/stdio，此前本机 MCP 握手及本批 24 条真实写入均成功。保留本机常驻配对，不撤销、不关闭用户资料服务。写后数据库 SHA-256：`87f3755d464365cfc63e95eab55cadfdd12c36c21d80f98a705faa12ac661b43`。历史中“待 MCP 写入/连接已撤销”的条目准确描述当时状态，现已由本节完成记录取代。
- 根据用户进一步澄清，固定执行方式是 Python 批量整理和生成确定的更新集，再经 MCP 写入；不让 AI 逐行构造 JSON。当前 MCP `update_paper` 是单记录接口，因此由 Python 自动循环调用并逐条 compare-and-swap、回读，而不是人工逐条操作，也不直接绕过 MCP 修改正式库。架构流程图已同步更新。

## 2026-11-20 后续：标题中的文件名残留

- 按用户举例扫描整库标题。未发现标题含 `s41746-026-02674-7` 这类 DOI 尾号；发现 5 条 DOI 对应题名带有文件扩展名或前缀。第一轮曾按 Crossref 标题移除这些前缀；用户随后澄清前缀是个人标识，应保留，已按下节恢复。原始第一轮记录见[标题扫描与初次写入报告](../../archive/engineering/ENG-20261119-016/title-filename-anomaly-repair-report.json)。年份、样本数、数据集名称中的数字不单独作为错误判据。
- 最终仅移除 `mpirsd` 与 `cxbtin` 标题末尾的 `.pdf`；保留其他标题前缀及标识。MCP 与只读 SQLite 均报告馆藏 1,187 篇；本批只改标题，没有执行删除。当前库 SHA-256 见下方标题标识恢复记录。


## 2026-11-20 后续：保留用户自定义标题标识

- 用户澄清：标题中的 `Faisal_NatMed_`、`HTA_MEL`、`Virchow_NM_` 等是用户自己的标识，应保留；`2019_` 也保留。根据该更正，经 PaperDesk MCP 恢复 `wfrkku`、`kcimzs`、`rslrzm`、`mpirsd` 的原标识；只移除 `mpirsd` 与 `cxbtin` 标题末尾的 `.pdf`。其余字符未改。
- MCP 写回 4 条并逐条回读通过；`cxbtin` 已符合“只去掉 `.pdf`”的目标，故不重复写入。无冲突、无失败。详见[标题标识恢复报告](../../archive/engineering/ENG-20261119-016/title-label-restore-report.json)。数据库 SHA-256：`287699d55726460e9172e4f1ccd925f65938166a9dfc9cda234c6a65e55af01a`。

## 2026-11-21 后续：删除用户选定的两条重复记录

- 用户明确指定删除 `pyavfi` 与 `wyrzsm`，并在得知操作不可恢复、会移除 PDF 与阅读记录后再次确认。PaperDesk MCP 当前不提供删除论文工具，因此按用户确认在 PaperDesk 界面分别删除；未执行 SQL 删除。两篇各有 PDF 和阅读进度，无笔记、附件或已存译文；界面确认提示 PDF 与阅读记录将一并永久删除。
- 删除后通过 MCP 全库清单核对：总数 1,185，`pyavfi`、`wyrzsm` 均不存在；用户指定保留的同名记录 `tpxuop`、`onradp` 仍在。界面结果截图见[pyavfi 删除核验](../../archive/engineering/ENG-20261119-016/paper-delete-pyavfi-proof.jpg)和[wyrzsm 删除核验](../../archive/engineering/ENG-20261119-016/paper-delete-wyrzsm-proof.jpg)，结构化操作报告见[重复记录删除报告](../../archive/engineering/ENG-20261119-016/duplicate-paper-deletion-report.json)。数据库 SHA-256：`2c44d699f67c937c70a4f549c48a7f19484c7b1de274e767483b46c0d7e6c852`。

## 2026-11-21 后续：按笔记数保留同名论文

- 用户要求在 `fgmfot`、`rknrey`、`vwbuqw` 三条同名记录中只保留笔记最多者。MCP 核对笔记数分别为 3、0、1；保留 `fgmfot`，删除 `rknrey` 和 `vwbuqw`。用户已明确确认永久删除。两条删除记录各有 PDF；`vwbuqw` 还含 1 条笔记和阅读进度，均按界面提示随该记录一并删除。三条均无附件或存储译文。
- PaperDesk MCP 不提供删除论文工具，因此使用 PaperDesk UI 完成永久删除。随后 MCP 全库读取确认文库 1,183 篇，`fgmfot` 仍在且仍有 3 条笔记，`rknrey`、`vwbuqw` 已不存在。核验截图见[保留 fgmfot 的结果](../../archive/engineering/ENG-20261119-016/duplicate-records-retained-fgmfot.jpg)，结构化记录见[同名记录去重报告](../../archive/engineering/ENG-20261119-016/duplicate-records-fgmfot-keep-report.json)。数据库 SHA-256：`7b71738504814ed1c35a882bdeb3d2d99a268aedc6e56984fa3ba0fc1516c267`。

## 2026-11-21 后续：按文件夹优先清理 11 组重复论文

- 用户确认 11 组每组只留一条，并指定有文件夹的记录优先保留。写操作前经 PaperDesk MCP 对 22 条重新读取文件夹数量和笔记数：22 条均无笔记；除 `zxztik` 外均已归入至少一个文件夹。双方文件夹数不同的组保留关联更多者；`ysuvis` 有文件夹而 `zxztik` 没有，故删 `zxztik`；同文件夹数的组按用户授权任选一条，其中题名格式有误的记录优先删除。详细的 11 组保留/删除对应关系见[本批结构化报告](../../archive/engineering/ENG-20261119-016/duplicate-records-folder-priority-report.json)。
- 用户随后在 PaperDesk 永久删除确认前再次确认这 11 个目标 ID：`cqvmdj`、`zjdqpu`、`epowhx`、`wahnam`、`zxztik`、`kkshju`、`nvsmml`、`mfprvx`、`kjhnqw`、`nqwpai`、`jipplg`。PaperDesk MCP 没有删除论文接口，因此使用界面逐条删除；每条均按 ID 定位，核对编辑器标题与不可撤销确认对话框后操作，未用 SQL 删除。删除记录的笔记数均为 0，界面说明会连同 PDF 与阅读记录永久移除。`cqvmdj` 原有 40% 阅读进度；同组 `gwzjdf` 保留，故该进度随记录删除。
- 删除前没有创建新的完整馆藏备份；PaperDesk 删除对话框提供备份导出入口，但本次按用户确认删除，未触发额外导出。删除不能通过应用撤销；若需恢复，只能从已有完整馆藏备份恢复或重新导入原 PDF 并重建元数据/阅读记录。未改应用源码或其他馆藏字段，未运行测试。
- 删除后经 MCP 全库读取核验总数由 1,183 降至 1,172：11 个目标 ID 全部不存在，11 个对应保留 ID 均仍在且笔记数仍为 0。PaperDesk 界面截图见[删除结果核验](../../archive/engineering/ENG-20261119-016/paper-delete-eleven-duplicates-proof.png)；逐组文件夹数、目标 ID、核验范围见[结构化报告](../../archive/engineering/ENG-20261119-016/duplicate-records-folder-priority-report.json)。本轮是用户授权的馆藏数据操作，由本聊天执行并自核，不代表独立 QA。

## 2026-11-23 Git 集成时的证据可用性核对

本段由 ENG-20261123-012 的 Git 集成人追加，不改写上述原作者的历史执行记载。当前本机 `archive/` 中未找到本记录所引用的 10 份 SQLite 备份：`before-year-fill.sqlite3`、`before-title-correction.sqlite3`、`before-venue-source-fill.sqlite3`、`before-point-transformer-iccv-fill.sqlite3`、`before-mcp-crossref.sqlite3`、`before-pdf-subject-mcp.sqlite3`、`before-followup-source-false-negatives.sqlite3`、`before-all-pdf-metadata-repair.sqlite3`、`before-doi-last-six.sqlite3`、`before-doi-fill.sqlite3`（共 14 处引用）。保留原文件名、历史哈希及记录，不生成替代文件或据此宣称当前有可用恢复点；若在其他介质留有副本，需取得并核对后才能恢复。此核对不涉及正式库读写或数据恢复。
