# ENG-20261117-001：ReadPaper 迁移与阅读、笔记流程改造

- 日期与时区：2026-11-17，America/New_York；正式迁移于 15:42 执行，最终证据记录时间 15:51。
- 维护人：全栈开发工程师聊天中的 Codex。
- 来源：用户要求落实 P0 搬家价值、P1 阅读上手和 P2 笔记沉淀建议；随后要求维护本人工作档案。本记录依据当次实际输出追记。
- 范围：本地转换既存 ReadPaper 载荷、阅读状态与进度、元数据补全流程、首页与翻译入口、结论字段、笔记回看及文档衔接。
- 版本边界：本轮业务改动尚未按本人范围提交；工作区同时包含产品、测试及其他开发聊天的修改。当次 [verification.json](../../archive/qa/migration-20261117/verification.json) 保存了 10 个关键源码文件的 SHA-256，**没有保存完整源码快照**，不能用当前 HEAD 或指纹重建当时全部代码。
- 关联需求：`PD-DAT-007`、`PD-DAT-008`、`PD-DAT-010`、`PD-LIB-014`、`PD-AI-010`、`PD-GEN-002`、`PD-QLT-006`。本记录引用归档时需求编号，不代表逐条全量验收。

## 本人实际实施

| 改动 | 文件／入口 | 本次结果与边界 |
|---|---|---|
| 把原归档载荷转换为原生标注、词汇和总结，保留异常及转换台账 | [readpaper_annotations.py](../../app/backend/integrations/readpaper/annotations.py)、[迁移命令](../../app/scripts/migrate_readpaper_annotations.py)；衔接 `readpaper_import.py`、`library_folders.py` | 正式库转换 3,921 marks：3,889 文字高亮、3 区域截图、29 待校对摘录；86 生词、15 总结；原载荷保留，颜色统一黄色 |
| 导入阅读状态、百分比及最近阅读时间，保护已有本地位置 | `readpaper_annotations.py`、`reader_features.py`、`app.py`、`libraryList.js` | 1,179 源组映射，5 源组保留本地位置；百分比为近似定位；补算保留位置的进度，资料更新时间与阅读时间分开 |
| Crossref 标题预览、明确 Send、候选核对后仅填空缺 | [metadata_repair.py](../../app/backend/library/metadata_repair.py)、[MetadataRepair.jsx](../../app/web/src/MetadataRepair.jsx) | 每批最多 50 篇，支持选批次；题录已变化或候选不确定时不自动应用。只做模拟和本地预览，没有真实查询 |
| 首页默认继续阅读、中文默认值、全空指标列分别隐藏 | `main.jsx`、`i18n.js`、`index.html`、`PaperTable.jsx`、`libraryList.js`、`paper-table.css`、`locales/en.json` | 保留已有语言选择；指标按完整筛选范围判断 |
| 右栏统一翻译范围与本次引擎切换，删除顶栏／AI 页重复按钮 | `ReaderTools.jsx`、`main.jsx`、`app.py` | 选区／本页／全文；常用引擎收敛，其余高级；本面板远程请求先完整预览再 Send。不是旧路径确认契约已全部统一的声明 |
| 一句话结论、跨论文时间／标签回看与分页 | [NotesReview.jsx](../../app/web/src/NotesReview.jsx)、`ReaderTools.jsx`、`PaperTable.jsx`、`main.jsx`、`app.py` | 高亮中 1,410 条想法／译注进入笔记回看与计数、Markdown／HTML 导出；纯高亮仍可独立浏览 |
| 增加迁移与外发门槛回归、阅读时间排序检查 | [test_migration_value.py](../../app/tests/test_migration_value.py)、[library-list.test.mjs](../../app/tests/library-list.test.mjs) | 包含跨页坐标、幂等、删除后重跑、现有进度保护、备份台账、标题发送门槛和只补空缺 |
| 统一当前状态和操作说明，冻结范围 | `FEATURE_STATUS.md`、`USAGE.md`、README、专项文档导航与 `.gitignore` | 本人建立状态总表并更新当次实现说明；产品聊天随后整理了详细需求和导航，不能把后续全部文档差异算作本人交付。官方 `extensions/` 未修改、不分发 |

既有文件夹导入、PDF.js、选区卡片、引文等基础改动已存在或由其他聊天修改；本记录只认领上表中的新增行为及衔接，不认领这些文件的全部差异。独立引文卡片改造也不属于本轮本人工作。

## 验证与原始证据

下列路径在本机 `archive/qa/migration-20261117/`，不随 Git 保存。

| 验证 | 实际结果 | 证据 |
|---|---|---|
| `cd app` 后 `.venv/bin/python -m pytest -q` | 当次 197 项通过；不是所有新 PRD 交互验收通过 | [python-tests.log](../../archive/qa/migration-20261117/python-tests.log) |
| `node --test tests/*.test.mjs` | 当次 124 项通过；包括工作区中其他聊天贡献的测试 | [javascript-tests.log](../../archive/qa/migration-20261117/javascript-tests.log) |
| `npm run build` | 生产构建通过；有大 chunk 提示 | [build.log](../../archive/qa/migration-20261117/build.log) |
| 迁移预演、正式应用、重复预演 | 正式转换完成；重跑跳过 1,184 源组、未重复生成笔记 | [migration-report.json](../../archive/qa/migration-20261117/migration-report.json)、[idempotence-preview.json](../../archive/qa/migration-20261117/idempotence-preview.json) |
| 与迁移前数据库比对 | 原有 4 条笔记、原始源载荷保留，题录与 PDF 路径未被迁移改写；期间有其他阅读操作改变更新时间 | [integrity-check.json](../../archive/qa/migration-20261117/integrity-check.json) |
| 保留的本地位置补算百分比 | 5 篇按保留页码及页内位置计算，未移动其阅读位置 | [preserved-position-fix.json](../../archive/qa/migration-20261117/preserved-position-fix.json) |
| 浏览器目视与操作 | 中文继续阅读首页显示 4,007/4,007 保留、3,978 已定位；标签回看可筛 29 条；Haiku 第 22 页高亮与原文对齐；Crossref 与翻译均停在发送预览并取消 | [verification.json](../../archive/qa/migration-20261117/verification.json) 记录观察；截图仅当时工具输出，未另存文件 |

浏览器观察在最后的笔记分页、计数及批次选择微调之前；这些微调用后续自动测试和构建验证，未再做浏览器复验。本轮没有真实外发论文标题、正文或笔记。

## 正式数据、备份与恢复

正式数据目录：`app/data/`。迁移前自动生成数据库快照：

`app/data/before-readpaper-notes-20261117-154231-472638.sqlite3`

PDF 由转换脚本只读打开，不保存改写。数据库备份是迁移前的回退点，恢复它会撤销该时点之后的数据库更改；本轮没有执行回退。

需要回退时：先停止本项目服务，另存当前 `data/library.sqlite3` 以保护迁移后的新笔记，再把上述备份复制为 `data/library.sqlite3`，然后启动服务核对。不要边运行边覆盖数据库，也不要删除当前副本。正常迁移使用脚本预演和转换台账，不需要回退或重复导入原 ZIP。

## 未完成与交接

1. **Crossref 待审批**：当次 1,183 个缺字段题录的最终待发内容已写为 [crossref-request-preview.txt](../../archive/qa/migration-20261117/crossref-request-preview.txt)，本地关联表在同目录 `crossref-request-local-map.json`。用户尚未说 Send 或 I approve submission；本次要求维护文档不构成外发授权。实际执行前核对标题清单是否变化，变化后重新预览审批。
2. **29 条批注待校对**：26 条没有原坐标；另各 1 条为无效矩形、原页码越界、专有手绘。原始内容留在数据库源载荷，已生成人可读待校对笔记。颜色编号未独立核实。
3. **独立测试发现待交接**：[QA-20261117-001](../qa/2026-11-17-001-test-effectiveness.md) 另记 A01 截断、A02 确认契约、A03 模型选区含标题、A04 失效文件夹、A05 模块套件覆盖。这些针对其发现快照；本轮没有按该问题表完成联合复验，不能用 197/124 全绿认定它们已关闭。
4. **缺少完整源码快照／本人代码提交**：后续先核对并行工作，按本人功能范围整理提交，不能把其他聊天的未提交文件一并收录。不要把旧运行指纹当成当前源码仍一致的证明。
5. **后续边界**：真实外部接口、复杂 PDF／硬件手势、性能目标及新 PRD 的全部异常分支未逐项验收；Zotero、自建插件未做，绘图／持久撤销／附件／版本／阅读统计停止深化。

## 追加记录

- 2026-11-17：按用户调档要求补建本记录，核对原始报告、日志及备份路径；与产品、测试档案相互引用。此动作不新增业务修复或真实服务验证。
