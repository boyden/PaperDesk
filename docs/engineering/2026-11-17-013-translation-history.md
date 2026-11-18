# ENG-20261117-013 翻译历史类型、保存与导出

- 来源：[PM-20261117-012/r2](../product/2026-11-17-012-lookup-history-classification.md#hof-20261117-007-r2)，用户持续授权按产品要求实施。
- 接收 HOF-20261117-007/r2，全范围H1–H5；复用[ENG-012](2026-11-17-012-translation-workflow.md)的窗口、草稿、Send及任务保存机制，不重做另一套。
- H1先补统一mode/真实任务元数据及三个写入口；H2接历史分类、独立来源和状态；H3按所选结果保存及固定批次导出；H4核对侧栏位置；H5提供候选源码/产物、独立样例及实际页面证据。记录数/ID/原文/结果保全的旧元数据升级先在独立副本验证，再确定本机应用步骤。
- 第一项：后端reader_features批次元数据、translation_jobs请求scope；前端ReaderTools历史区。候选及证据统一归档到 `archive/engineering/ENG-20261117-013/`。本记录创建时实现进行中，不能当作已通过验收。

## 实现与交付

- H1：沿用唯一mode；普通/模型/后台三个写入口记录实际范围、来源、服务、语言及完整性证据。旧数据不按provider/字数猜类型，原始无效页码保留raw_page，不伪造可靠来源。
- H2：新增TranslationHistory.jsx、translationHistoryModel.js，默认筛翻译；查词/全部/未确认有明确入口。历史独立选批次和来源页，显式定位才跳PDF；跨页整体译文不硬拆。读取失败保留已有结果并提供重试，下一次引擎与历史实际服务分开。
- H3：历史笔记按batch+result id复用现有台账，服务端推导来源、重复保存返回原笔记、已删不复活；未知须明确选类别，无来源仅page0普通笔记；不完整不能作为完整摘录。按批次范围确认后导出PDF/TXT，不存在或跨篇批次不回退。无页码笔记在笔记列表/编辑器不冒充当前页。
- H4：每个侧栏标签维护自己的scrollTop，首次翻译从顶，返回恢复自身位置。未添加sticky猜截图根因；浏览器矩阵未全验，不把实现等同原截图根因已证实。
- H5：固定源码、依赖锁及构建自测和本机更新已交。后端由本聊天subagent实施，根代理集成；均为工程自测，不代独立QA。

## 验证与候选

最终全量候选 `app/qa/runs/20261117-182132-201284-full/`：250 Python、131 JS、资源及构建PASS，snapshot_consistent/source_unchanged均true。`source.zip`与`source-manifest.json`保存真实源码，不只留指纹。涉及后端app/reader_features/translation_jobs/reading_exports及translation_history、升级脚本，前端ReaderTools/main、新历史组件/模型、英文文案及相应测试。

隔离8424三页合成PDF含intensity，四类API通过mock执行，另含unknown、无页码、截断、跨页模型整体。8次模拟服务调用全部来自样例准备，回看/定位/保存未新增执行。浏览器实测默认只列翻译，查词以原词及来源第2页显示；选历史第3页时PDF仍第1页，点击定位才到第3页；保存后SQLite只有1条vocabulary、page2、原词intensity。`browser-evidence.json`及`browser-fixture.py`保存证据及重建方式。

导出真实文件和Poppler逐页PNG见 `backend-export-samples-final/`：7类范围及9页长译文，共8个样本。根代理目视查词、跨页选区、本页、全文待处理/真空白页、unknown有来源和长结果尾页，未见截尾、图形变形或伪标整页成功。TXT无伪配页码；早期非final目录仅作历史证据。

浏览器下载回执等待超时后Chrome连接不可用，两次恢复失败。未完成项：最终同候选H4普通/窄高/200%完整滚动矩阵、历史读取失败交互、unknown类别全组合、下载回执及用户安装版完整主线。这些NOT_RUN不能用自动测试或PDF文件验证补成PASS。

## 本机应用与数据保全

独立副本升级 `upgrade-preview-report.json`：40条历史before==after（数量/ID/归属/原文结果摘要）。正式应用前用SQLite备份API保存 `before-history-update.sqlite3`，事务升级 `live-upgrade-report.json`再次验证40条before==after，foreign_key_check及integrity_check通过，没有改PDF或笔记内容。备份不可在用户继续使用后直接覆盖现库，回退须先保全后续更改。

正常本机构建和重启完成，8421 PID66110，bundle `index-CoQlaZXB.js`。`live-verification.json`核对实际HTTP页与dist字节相同，并验证真实库一篇20条历史的当前DTO字段。没有对真实服务发送翻译/查词测试，未强制刷新用户已有阅读器。新打开论文使用当前构建，旧标签需保留草稿后刷新。

## HOF-20261117-007/r2 交付回执

H1–H5范围已实施并提交以上候选、证据及缺口供PM/QA复核，不代PM关闭原失败。浏览器连接不可用是余下交互复验的具体环境限制。复测使用独立样例，正式库不是样例重置对象。

## 继续修正：历史来源与无页码笔记编辑

用户要求继续实施后，重新核对 PM-012/r2 与运行版本，发现并修正以下边界：

- 全文批次的每页结果现在显示、定位其自身来源页；导出确认仍保留整个批次实际请求范围。跨页整体选区继续保留全部来源，不硬拆译文。历史来源页按钮只列已有结果，避免为尚无结果的请求页制造空内容入口。
- 筛选后同一批次仍可见时保留其来源页；切到另一批次不继承前一批次页码。后台任务先选中、稍后结果才加载时也能进入对应历史，后续轮询不抢走用户手动选择。
- 历史保存弹窗补来源页和实际服务/语言；未知类型下修改笔记类别也计为未保存修改。英文来源标签去除与翻译函数trim冲突的键名空格。
- 根编辑器不随内容更新重传无意义page0；后端同时接受相同页码（包括0）与内容更新，严格校验真实移动。未知来源不能被补配PDF页；锚定笔记保留原规则，自由笔记有效页间移动仍可用。后端由本聊天subagent实施，根代理核对集成。

新增历史来源/批次选择模型回归，以及24项无页码编辑边界测试；后端相关58项通过。原始证据见 `archive/engineering/ENG-20261117-013/unlocated-note-edit/verification.json`。本次重新连接浏览器仍在10秒内超时；已结束该次CUA尝试，不能把它算成侧栏或下载验收。最终全量候选、运行身份及应用结果待本轮代码冻结后补在下方。

补查无来源但mode已确认的记录发现规则冲突：dictionary原先强制vocabulary，同时无页码禁止vocabulary，形成无法保存的死路。现按H3的未知页码规则统一为无来源时仅普通笔记；来源可靠时仍按任务类别保存。前端对应按钮和默认类型一起调整，未知mode仍须显式选类别，历史mode不改变；后端和反例测试由同一subagent继续补齐。


### 本轮固定候选与本机更新结果

完整候选 `app/qa/runs/20261117-183456-974241-full/`：**282 Python、134 JavaScript通过**，assets/build通过，snapshot_consistent与source_unchanged_during_run均true。本轮同时包含[ENG-014品牌实现](2026-11-17-014-brand-identity.md)，仅本聊天开发自测，不代独立QA。新的源码ZIP、逐文件摘要、完整运行摘要和实际构建日志保留在 `archive/engineering/ENG-20261117-013/continuation/`，没有覆盖上一轮证据。

`npm --prefix app run build` 后正常重启本机8421服务，PID82464，主bundle `index-CaSWQlrz.js`。实际HTTP首页与dist字节一致；脚本/CSS以及SVG、16/32/180 PNG、ICO共10个资源逐一核对字节和Content-Type，全部匹配当前产物，见同目录 `live-verification.json`。本轮没有修改正式库数据、重新迁移或调用真实翻译服务，也没有强制刷新用户阅读标签。旧页面保存草稿后刷新即可读取当前版本。

无来源查词新增8项反例及其相关后端82项回归见 `unlocated-dictionary-save/verification.json`；完整282项已覆盖这些用例。浏览器仍不可连接，所以H4尺寸/200%矩阵、用户安装页主线和下载回执继续NOT_RUN；实际资源返回正确不能替代favicon标签栏目视。HOF-007/r2保持待PM/QA复核。

文档补核发现操作手册末尾仍写ENG-013在实施，与正文已有操作和实际部署矛盾；已原位改为当前实现范围及明确未验项，未增加平行手册或跳转入口。
