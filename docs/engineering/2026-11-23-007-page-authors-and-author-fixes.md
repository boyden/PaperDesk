# ENG-20261123-007：扩展读取页面作者，修正带学位的 XMP 比对与未印出的 Author 值

- 日期与时区：2026-11-23，America/New_York。
- 维护人／角色：Claude（本聊天为架构师，本项按用户直接授权兼任开发；自测不代替独立 QA）。
- 任务来源与目标：用户问扩展如何识别作者。核对后，扩展本身不读作者，作者全由后端从 PDF 读取。用全库 1174 个本机 PDF 做了只读评估，并试做了版面读取原型，结论是原型最多约 40% 正确、15–20% 读错，不宜自动写库。用户决定：“扩展读作者+两个修复”。
- 本次范围及关联 PD／PM／QA 编号：PD-LIB-016（导入作者）、PD-EXT-001（扩展提交）。用户直接决定，轻量流程，无 HOF。相关：[ENG-20261122-021](2026-11-22-021-authors-and-safe-source.md)（导入读取完整作者，本次在其规则上修补）、[ENG-20261123-006](2026-11-23-006-remove-reader-author-check.md)（同时段另一会话改 `metadata_repair.py`，本次未触及）。
- 通信入口：固定 `docs/COMMUNICATION.md`；不涉及跨角色交接。
- 工作状态及结论适用范围：已实现、已自测；后端已部署 8421（见验证）；扩展需在 Chrome 重新加载后生效；未经独立 QA，未在真实出版社页面实测。
- 版本身份：本记录与代码同一提交入库（`git log -- docs/engineering/2026-11-23-007-page-authors-and-author-fixes.md`）。`PRODUCT_PROMPT.md` 只提交本人新增的一句（PM 在同段有未提交改动，本人提交基于 HEAD 原文插入）。

## 实际实施

| 本人改动与原因 | 文件或入口 | 数据是否已应用／行为结果 |
|---|---|---|
| 扩展在文章页读取作者：`citation_author`，缺时 `dc.creator`，保持顺序；随候选与任务保存，提交时以 JSON 数组 `page_authors` 发送（仅页面来源） | `app/extension/lib/detect.js`、`lib/tasks.js`、`lib/paperdesk.js`、`background.js` | 旧任务无该字段时按空处理 |
| 后端接收 `page_authors`（非 JSON、非数组或超长即忽略）；仅当页面题名与 PDF 一致（与页面期刊同一判定 `page_venue_matches`）时随暂存保留，新论文用它替代 PDF 读取结果；补加/替换 PDF 不改作者 | `backend/integrations/extension/routes.py`、`access.py`，`backend/library/pending_imports.py`、`pdf_import.py`、`rules.py`（`page_authors`、`import_authors`） | “Family, Given” 转为 “Given Family”；去掉 Dr/Prof 与学位；去空、去重 |
| 修复一：Author 字段带学位或称谓（“Liron Pantanowitz MD”）时，与 XMP 第一项比对前同样去掉，避免整份正确 XMP 名单被丢弃 | `rules._creator_list` | 全库评估：XMP 采用数 576 → 599 |
| 修复二：Author 字段只有一个名字、且首两页正文找不到（忽略大小写、重音、空格标点，允许姓在前）时不记作者；无文本层（两页合计少于 200 个字母数字）的扫描件保持原值；单名返回时去掉学位 | `rules.pdf_authors`、`_printed` | 全库评估：读错 101 → 44 |
| 需求：PD-LIB-016 增加一句页面作者与两项修复规则 | `docs/PRODUCT_PROMPT.md` | — |

## 验证与证据

| 日期／命令或操作 | 环境与数据 | 实际结果 | 原始证据 |
|---|---|---|---|
| 2026-11-23 全库只读评估（`extract.py`／`score.py`，以库中已存作者为参照；该参照本身含 ReadPaper 时期错误） | 1174 个本机 PDF，只读 | 旧规则：完全一致 467、空 435、部分 160、错 101；新规则：完全一致 473、空 470、部分 175、错 44（空增加 35 为不再记录的未印出名字） | 会话 scratchpad，未入库 |
| 2026-11-23 版面读取原型评估（不实现，仅作取舍依据） | 以 576 份 XMP 名单为答案 | 第一版完全一致 222（39%）、错 76；收紧后完全一致 157、错 102 | 同上 |
| 2026-11-23 `pytest test_page_authors.py test_pdf_import_authors.py test_venue_recognition.py test_extension_same_title.py test_browser_extension.py` | 临时库 | PASS（新增 5 项） | 命令输出 |
| 2026-11-23 `node --test tests/extension/detect.test.mjs tests/extension/tasks.test.mjs` | — | PASS（新增 2 项） | 命令输出 |
| 2026-11-23 `run_qa.py full` | 临时构建与临时库 | PASS | `archive/qa/runs/20261123-144134-432268-full/RESULT.md` |
| 2026-11-23 重启 8421 后端（前端未改） | 本机服务 | 14:43 启动；`/openapi.json` 含 `page_authors`；论文 1176、笔记 4026 不变 | 命令输出 |

## 数据、备份与恢复

未改正式数据；已入库论文的作者不重读。回退：还原上述文件后重启后端、在 Chrome 重新加载扩展。

## 限制与下一步

- 真实出版社页面的 `citation_author` 格式未逐站核对；未在真实 Chrome 中试用。
- XMP 中的乱码（如 “PagÃ¨s”）未处理。
- 已入库论文不会自动按新规则重读；约 40% 的 PDF 既无 Author 字段也无 XMP，仍为空作者，可由元数据补全按 DOI 补齐（用户另行决定）。

## 追加记录

（无）

## 协作与交接

不涉及跨角色交接；无 HOF、无 MSG。
