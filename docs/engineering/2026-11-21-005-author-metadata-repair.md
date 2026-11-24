# ENG-20261121-005：元数据 repair 补作者

- 日期：2026-11-21（America/New_York）
- 角色：架构师兼开发工程师（用户明确授权实现）
- 来源：用户明确限定作者缺失处理规则：有 DOI 按 DOI 查 Crossref 并核对题名；无 DOI 按已有线索选择适用 API，查不到或不确定时换下一个适用来源；全部无法确认时留空，不查看 PDF 首页。
- 范围：PaperDesk 批量 metadata repair 增加空作者处理；保持查询前 Send、候选审阅、只填空缺与陈旧记录跳过。
- 数据影响：未查询外部文献 API，未写入 PaperDesk 正式数据库；未改数据库 schema。

## 实际实施

| 改动 | 文件 | 结果 |
|---|---|---|
| 作者缺失计入待处理；有 DOI 时查 Crossref DOI 单篇记录，要求 DOI 和标题匹配且有作者；没有 DOI 时按题名/期刊/已存 web 来源 URL 选择 arXiv、DBLP、medRxiv/bioRxiv API，未命中或候选不唯一时继续下一个适用来源 | [metadata_repair.py](../../app/backend/library/metadata_repair.py) | 写回仅补空作者，按顺序保存为姓名数组；陈旧记录拒绝写入。无 DOI/明确线索或无唯一匹配时作者留空；从不读取 PDF。 |
| 预览显示实际发送的来源和查询值；增加候选作者、来源与匹配度；允许仅作者候选可确认的记录进入保存 | [MetadataRepair.jsx](../../app/web/src/library/MetadataRepair.jsx) | 用户仍须点击 Send 并逐篇勾选候选；没有适用 API 时在预览中说明。 |
| 同步作者缺失规则、固定流程图、使用说明和当前状态 | [PRODUCT_PROMPT.md](../PRODUCT_PROMPT.md)、[03-data-and-flows.md](../architecture/03-data-and-flows.md)、[library.md](../manual/library.md)、[FEATURE_STATUS.md](../FEATURE_STATUS.md) | 文档明确作者流程不查看 PDF；其他 DOI/年份/期刊的既有 Crossref title repair 保持。 |
| 更新 API 术语和英文界面文案 | [02-module-boundaries.md](../architecture/02-module-boundaries.md)、[routes.py](../../app/backend/library/routes.py)、[en.json](../../app/web/src/shared/locales/en.json) | 将模块说明更新为多来源补作者，界面可显示英文翻译。 |

实现按官方接口文档核对了 [Crossref Works API](https://api.crossref.org/swagger-ui/index.html)、[DBLP Search API](https://dblp.org/faq/How+to+use+the+dblp+search+API.html)、[arXiv API](https://info.arxiv.org/help/api/user-manual.html) 和 [medRxiv/bioRxiv Details API](https://api.biorxiv.org/details/medrxiv/help)。本次只查阅文档，没有调用这些 API。

## 验证与限制

| 检查 | 结果 |
|---|---|
| Python 语法编译（`PYTHONPYCACHEPREFIX=/private/tmp/paperdesk-pycache python3 -m py_compile app/backend/library/metadata_repair.py`） | PASS |
| 英文 locale JSON 解析 | PASS |
| `git diff --check` | PASS |
| 测试套件、浏览器、真实 API 与 PaperDesk 正式库 | 未执行；不得据此声称端到端已验或已部署 |

- 无 DOI 作者查询仅在已存题名/期刊/web 来源 URL 能选中适用来源时执行。当前实现的来源包括 arXiv、DBLP、medRxiv/bioRxiv Details；没有线索或候选不唯一时保留空值。
- arXiv/DBLP 候选按题名相似度及歧义门槛筛选；medRxiv/bioRxiv 另核 API 返回 DOI。未通过检查的候选不会写入。
- 其他字段 DOI、年份、期刊既有 Crossref title flow 未替换；本工作只为作者空缺增加用户指定规则。
- 未构建前端、未部署到 8421，需后续构建及 QA 后才可作为已上线功能使用。
- 当前工作区已有其他未提交改动，本记录只认领上述文件和本次对应段落，不提交、不清理其他差异。

## 数据、备份与恢复

没有正式数据写入，无需数据库备份或回退。源码回退可在核对混合工作区后，仅撤销本记录所列的本人差异；不要重置整个工作区。
