# ENG-20261124-028：资源包与引用出口修复

- 日期与时区：2026-11-24，America/New_York。
- 角色：本聊天架构师兼任开发／内部子任务，开发自测不冒称独立QA。
- 来源：用户明确要求“按评估方案开始开发，做好测试和工作记录，完成后交QA复测”；[ENG-023评估](2026-11-24-023-qa-r3-repair-assessment.md)、PM-002/r3、HOF-007/r3。
- 本次范围：U07/U08/U17/U18；受控下载、MD资源ZIP、Bib字符保真和实际产物。
- 固定通信入口：`docs/COMMUNICATION.md`（角色通信入口），本记录文件名与编号保持一致。
- 当前状态：U07／U17／U18源码及出口自测已交根代理集成；U08实际GUI下载及独立QA复测待固定候选。不把模块自测等同于完整验收。
- 授权边界：本机源码、隔离合成测试及工作记录；不操作正式库／真实提供方、不部署或Git推送。完成固定候选后交QA复测，实际消息仍按AGENTS最终正文批准规则。
- 版本身份：混合共享工作区，起点及源码指纹见 `archive/engineering/ENG-20261124-024/before-source.json`；既有ENG-019～022许可证／词典与其他聊天改动保留原归属。

## 实施计划

依次落实同源下载、MD资源快照与引用序列化，再核对实际字节、故障响应与独立解析。来源为ENG-023；本内部子任务登记MSG-20261124-ENG-020，额外入口按根代理已登记的MSG-20261124-ENG-027／029协调所有权。Chrome真实拦截和扩展权限保持原判定，绝不放宽`backend/app.py`的校验。

## 实际实施

1. `app/web/src/shared/controlledDownload.js`及`DownloadLink.jsx`提供唯一受控下载：只接收同源`/api/`，GET使用`credentials:same-origin`、拒绝重定向，先检查HTTP状态及明确MIME，再创建Blob下载；解析UTF-8／普通文件名并去除路径与控制字符，下载后释放Object URL。失败留在原组件显示并提供重试，关闭菜单后反馈仍存在，取消或切换资料时终止旧请求。打开菜单本身零请求。
2. `ReaderExportMenu.jsx`、`AnnotatedPdfExport.jsx`、`ReaderTools.jsx`、`LibraryTools.jsx`、`LibraryActions.jsx`的原PDF／带批注PDF／笔记／Bib／RIS出口全部接此路径；批注PDF预览只在已获得有效文件后关闭。按补充分工也接入`PaperDeleteDialog.jsx`完整备份、`AttachmentManager.jsx`两处附件下载及`FigureCatalog.jsx`的CSV。只改下载行为，不改删除／上传／重命名／图表业务。`DataSettings.jsx`与翻译历史由其责任代理集成，不能把本记录作为这些文件的本人完成证明。
3. `app/backend/notes/exports.py`的唯一`kind=md`现在返回`reading-notes.zip`、`application/zip`，内含UTF-8 `notes.md`和相对`images/<sha256>.<ext>`；不保留旧单MD出口。使用CommonMark图片规则解析内联／引用／表格图片，保留其余Markdown及TeX源文，代码与公式中的相似文本不作为图片。资源根据实际字节去重；只接受可解码且MIME／签名匹配的PNG／JPEG／WebP，不读任意路径、不访问外网、不接SVG。缺少／损坏资源及缺少旧PDF截图的MD请求明确422，不生成冒称完整的包。原HTML保持安全自包含单文件及原CSP；缺失图片有可见说明且`complete=false`。
4. 生成笔记期间使用库的锁重读资料与笔记并完成截图、序列化，避免混合两个时点；ZIP成员时间／权限固定，同一快照HTTP与MCP bytes／SHA一致。`library/service.py`仍经唯一分派调用，MCP `access.py`的`notes_markdown`跟随真实ZIP文件名、MIME与details；未另建兼容入口。
5. `app/backend/library/service.py`移除删除括号／反斜线的clean：字段按字面UTF-8文本转义Bib／TeX控制字符，原题录不写回。引用键独立生成，完整资料身份编码且同批重号加后缀；包含恶意分隔符的ID／年份不能注入新条目。单篇、选择、筛选和MCP共用此序列化；RIS另取实际文件逐字段比较。
6. 新增`test_export_resource_contracts.py`、`export_contract_helpers.py`、`controlled-download.test.mjs`，更新旧出口测试为读取ZIP中的`notes.md`，不把ZIP按文本解码。新增英文词条交根代理：`archive/engineering/ENG-20261124-028/locale-additions.json`；本人没有编辑`en.json`。

## 验证与证据

证据根固定为`archive/engineering/ENG-20261124-028/`，实际字节在`artifacts/`，文件大小与SHA见`artifacts-manifest.json`。源码片段身份见`source-fingerprint.json`（共享集成修改后根代理须重新固定最终身份）；QA006六个原IAB产物只读重算全部大小／SHA一致，见`qa-original-six-audit.json`。原QA MD也送入现行资源打包器，得到`qa-original-md-resource-package.zip`，标明是资源转换证明，不能冒充浏览器新下载。

- 根目录：`PYTHONPATH=app PAPERDESK_EXPORT_EVIDENCE=/Users/boyden/Documents/PaperDesk/archive/engineering/ENG-20261124-028/artifacts app/.venv/bin/python -m pytest app/tests/backend/test_export_resource_contracts.py -q`：**11 PASS**，日志`backend-resource-tests.log`。覆盖实际ZIP／图片字节与哈希去重、截图解码、源Markdown／TeX／标签保留、无资料改写、旧PDF缺图、任意路径／外网／SVG／坏图拒绝，安全HTML及details诚实性。
- 扩大出口相邻集合：`PYTHONPATH=app ... pytest test_export_resource_contracts.py test_reading_exports.py test_reader_details.py test_paper_authors.py test_independent_note_tags.py test_readpaper_conversion_and_repair.py -q -k 'not backup_restore_includes_attachments_translations_and_new_columns and not older_backups_restore_with_schema_defaults and not existing_reader_position_is_not_overwritten_and_ledger_survives_restore'`：**56 PASS，3 deselected**，日志`backend-export-focused.log`。这是明确排除备份依赖的出口集合，绝不称全量PASS。
- 此前同集合未排除时**55 PASS／4 FAIL**，见`backend-export-tests.log`：本新增测试将动态`opening_position`临时票据当存储字段比较的问题已经改为比较数据库行，独立11项已复过；另3项为备份恢复`KeyError`400及旧测试试图删除已移除`note_history`表，已交根／数据责任代理。共享恢复候选集成后仍需全量重跑，未在此跳过后宣称修好。
- `PYTHONPATH=app app/.venv/bin/python -m pytest app/tests/backend/test_mcp_tasks.py -q -k export`：**2 PASS／8 deselected**，`mcp-export-tests.log`；核HTTP／MCP ZIP实际bytes、SHA、MIME、scope及分块／过期资源行为。
- `app/`内`node --test tests/web/controlled-download.test.mjs tests/web/reader-export-menu.test.mjs tests/web/annotated-pdf-export.test.mjs tests/web/library-controls.test.mjs tests/web/library-paper-delete.test.mjs tests/web/attachment-manager.test.mjs tests/web/figure-catalog.test.mjs`：**69 PASS**，`web-export-tests.log`。覆盖菜单打开零请求／焦点／选区、激活阻止导航、403 JSON错误在关闭菜单外保留、MIME不符／空文件／网络失败不触发保存、文件名与URL释放、取消及原组件邻接行为。
- 系统既有`/opt/homebrew/bin/pandoc`独立BibLaTeX→CSL JSON解析，不安装生产依赖。实际rich Bib／RIS中标题、期刊、中文及特殊字符逐字段相等；解析后经现行序列化再独立解析的round-trip相等；重复／恶意ID得到3个安全且唯一的条目，元数据数据库行完全未改。产物与两轮解析JSON均归档。

以上是隔离合成API／解析器／组件自测。没有新Chrome或IAB实际浏览器下载、没有向目标引用工具真实导入、没有剪贴板权限试验；根代理统一做GUI，QA对固定候选独立复测。旧IAB六文件成功不关闭Chrome／扩展导入问题。原PDF等其他格式完整U08矩阵仍待执行。

## 数据、备份与恢复

不操作正式资料；所有测试由既有临时库fixture和只读QA合成产物执行，未触发正式库备份、恢复或真实外发。导出不写回题录／笔记，未做资料升级。原QA文件及其SHA均保留。源码回退只撤本人上述导出hunks与新增helper／测试，同时撤对应新契约调用，不能只回退服务端而让前端继续期待ZIP；不reset共享工作区。Git与个人库备份分开。

## 限制与下一步

根代理集成AI来源字段及其他责任代理的正式出口后重新核源码指纹／构建；原PD-EXP-002/003全量要求不能因本轮包格式与字符修复就关闭。Chrome真实请求发起链／扩展授权仍BLOCKED／未验，保持ENG-023原判定，不绕过同源保护。独立QA待固定候选；没有真实服务访问、外发、部署或Git推送。
