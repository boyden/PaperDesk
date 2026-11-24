# 03 · 数据模型与功能导航

| 字段 | 内容 |
|---|---|
| 文档类型 | 数据模型 |
| 说明范围 | 存储位置、数据表、身份与坐标；功能机制按 3.x 子页查阅 |
| 内容状态 | 当前源码解释；历史/操作规则在对应段标明 |
| 内容依据 | [源码与图核对](../engineering/2026-11-24-001-feature-mechanisms.md)；每项机制列具体入口；[本轮一致性复核](../engineering/2026-11-24-006-architecture-consistency-review.md) |
| 最后核对 | 源码核对 2026-11-24；格式核对 2026-11-24（America/New_York） |
| 维护角色 | 架构师 |
| 验证边界 | 本轮拆分功能正文与完善导航；数据与原业务结论沿原证据 |

格式遵循[目录编写规范](README.md#编写格式)。

本文不代替[产品需求](../PRODUCT_PROMPT.md#authority)和[操作手册](../USAGE.md)；数据身份是基础，功能机制在 03-features 子目录按统一六段式维护。

## 1. 数据保存在哪里

| 数据 | 位置与生命周期 |
|---|---|
| 原始 PDF | PAPERDESK_DATA/pdfs；论文 UUID 与文件哈希分别标识对象和内容 |
| 文献、笔记、译文、对话、持久任务、台账与附件 | library.sqlite3，附件正文为 BLOB；JSON 列保存结构化值 |
| 服务设置与凭据 | settings.json；服务端读取并隐藏秘密，写临时文件再替换 |
| MCP/扩展连接身份 | mcp-connections.json、extension-connections.json；独立于资料备份，秘密不进入普通工具结果 |
| 图表/引文派生分析 | analysis-cache.sqlite3；独立可重建缓存，不替代人工修正 |
| AI 派生上下文 | 主库 ai_context_snapshots、ai_paper_summaries；按来源身份和版本验证，不是原始资料 |
| 上传/恢复临时数据 | import-staging、restore-staging；有确认、取消、过期和启动恢复路径 |
| 恢复点与结果报告 | restore-points、restore-reports；与源码 QA 归档不同 |
| 浏览器偏好与草稿 | localStorage 或 React 状态；不自动进入应用 ZIP |
| 临时任务状态 | AppContext 的 previews/ai_runs/repair_batches 等；重启不能保证恢复 |
| 工程证据 | 仓库 archive；本机忽略，应用备份不包括它 |

完整备份的实际范围见 [3.9 · 备份与恢复](03-features/03.09-backup-and-restore.md)。截图笔记可由 PDF 页码与矩形重新裁剪，Markdown 也可能含 data URL，不能把所有插图都当成独立文件。

## 2. 核心数据表

| 数据组 | 主要表/表示 | 写入职责 |
|---|---|---|
| 文献及编号 | papers、paper_short_ids、page_text、paper_sources | library；其中 papers 阅读位置列归 reading |
| 文件夹与排序 | folders、folder_order、paper_folders、sidebar_order | library；当前归属唯一使用 folder_ids/关联表 |
| 笔记和历史 | notes、note_history、note_creation_receipts、attachments、translation_task_notes、translation_task_note_members | notes |
| 译文、对话和任务 | translations、translation_batches、chats、translation_jobs、translation_job_units、translation_history_upgrades | translation |
| AI 派生上下文 | ai_context_snapshots、ai_paper_summaries | translation；成功回答事务写入，恢复不直接合并旧摘要 |
| 阅读与人工图表 | reading_activity、figure_regions | 分别由 reading、analysis 写入 |
| 来源与导入台账 | readpaper_sources、readpaper_migrations；MCP/扩展各自任务和操作表 | 领域与适配器按 [07 D10](07-backend-architecture-style.md#d10表与列的写入所有权跨领域只读) 划分 |
| 升级与分析缓存 | schema_upgrades；缓存库 results/quarantine | 分别由 storage、analysis 写入 |

authors 当前接口是有序姓名数组，存于原列的 JSON 文本；不再维护 authors_text 双写。文件夹旧列搬迁与作者转换由 storage/schema_upgrades.py 的一次性升级处理。新库建表及可重复补列由 AppContext.initialize 调度各领域 migrate，再执行受控升级和中断恢复；这不是声称所有旧格式都已转换完成。

表级/列级所有权与公开模块以 [07 D10/D11](07-backend-architecture-style.md#d10表与列的写入所有权跨领域只读) 为约束，源码检查测试同步维护。历史隔离 [schema](../../archive/architecture/20261117-160232/probe-output/schema.json) 仅代表 2026-11-17，不能作为今天完整表结构清单。

```mermaid
erDiagram
    PAPERS ||--o{ NOTES : anchors
    PAPERS ||--o{ PAGE_TEXT : contains
    PAPERS ||--o{ PAPER_FOLDERS : belongs
    FOLDERS ||--o{ PAPER_FOLDERS : groups
    PAPERS ||--o{ TRANSLATIONS : has
    PAPERS ||--o{ CHATS : discusses
    PAPERS ||--o{ TRANSLATION_JOBS : starts
    TRANSLATION_JOBS ||--o{ TRANSLATION_JOB_UNITS : splits
    PAPERS ||--o{ FIGURE_REGIONS : corrects
```

图表示主要业务关联，不是完整外键声明；恢复映射、保留短号和派生数据失效须按领域规则处理。

## 3. 身份、页码与坐标

- 内部 UUID、页面六位短号、PDF SHA-256 分别表示业务对象、稳定链接和文件内容。短号不重用；旧书签解析不等于维护两套数据模型。
- 业务页码从 1 开始，PDF.js 页索引从 0 开始。持久矩形为旋转后 CropBox 可视页面中的归一化坐标；坐标转换见 [reading/pdf.py](../../app/backend/reading/pdf.py) 与 [CoordinateAdapter](../../app/web/src/viewer/CoordinateAdapter.js)。
- 跨页选区存 segments，绘图存 geometry；不能靠首个页码恢复所有片段。
- 替换 PDF 后保留笔记 ID 和内容，但旧文件的锚点不能直接应用到新字节；reading、notes、translation、analysis 分别处理位置、锚点、历史来源及缓存失效。

## 4. 功能机制目录

| 编号 | 机制正文 |
|---|---|
| 3.1 | [导入、判重与 PDF 替换](03-features/03.01-import-and-files.md) |
| 3.2 | [阅读、定位、搜索与缩放](03-features/03.02-reading-and-navigation.md) |
| 3.3 | [选区、笔记、撤销与附件](03-features/03.03-notes-and-attachments.md) |
| 3.4 | [PDF 图像与表格解析](03-features/03.04-figure-table-parsing.md) |
| 3.5 | [引文解析与正文引用导航](03-features/03.05-reference-parsing.md) |
| 3.6 | [AI、查词与在线翻译](03-features/03.06-ai-and-translation.md) |
| 3.7 | [本机逐页翻译任务](03-features/03.07-translation-jobs.md) |
| 3.8 | [ReadPaper 导入与转换](03-features/03.08-readpaper-import.md) |
| 3.9 | [备份、合并与故障恢复](03-features/03.09-backup-and-restore.md) |
| 3.10 | [文献库、文件夹与排序](03-features/03.10-library-and-folders.md) |
| 3.11 | [MCP 授权、操作与长任务](03-features/03.11-mcp-integration.md) |
| 3.12 | [浏览器扩展发现与导入](03-features/03.12-browser-extension.md) |
| 3.13 | [元数据候选与来源核对](03-features/03.13-metadata-repair.md) |
| 3.14 | [导出内容与制品](03-features/03.14-export.md) |
| 3.15 | [设置、模型与凭据](03-features/03.15-settings.md) |

每项机制只有一个当前正文；源码与验证入口在对应页末。工程记录保留当次行动和证据，不再承载另一份长期流程。
