# PaperDesk 完整功能树、实现状态与检查覆盖

## 当前交付结论（2026-11-28）

以下是已交到实际版本的限定结果与仍未完成的事项。历史日期分节保留当时证据，不代表整轮完成。

| 事项 | 当前结论 | 证据／下一步 |
|---|---|---|
| Reading status及整界面视觉 | **本批正常界面与已证视觉红修复已交实际r27/8421，QA071独立新页限定PASS**：Status/状态列13px与日期分开、灰橙绿；字号/间距/对齐、窄窗搜索/分析卡片、portal遮挡、dark六栏/辅助文字及稳定选中态均按各固定候选原样例独立复测。361资源/59旧源新鲜点另处真实还原；发布时1096源/358构建匹配r27；当前Web部分仍DMQW，扩展5路径增量及全源身份见下行 | [QA071实际视觉](qa/2026-11-26-001-whole-product-review-assessment.md#eng014-r27-actual-visual-delivery)、[实际发布/恢复](engineering/2026-11-27-014-product-followup-delivery.md#pm101-r27-actual-deployment)；真实200%/未构造hover及QA070深状态保具体未验，不冒全产品 |
| 实际8421网页与正常阅读 | **当前r29/Crkos已上线并获QA实际新页限定通过**：继续阅读原范围题名命中2/正文命中16，清空各回原首50；1440/320及既有PDF就绪页2/100正常。原r27视觉证据按未变范围保留；原88588/be74后台未重启，旧assets/页面/输入/真实稿保持。普通阅读可能记录原偏好 | [本批实际交付](engineering/2026-11-27-014-product-followup-delivery.md#pm120-library-search-plan)，[原r27实际范围](qa/2026-11-26-001-whole-product-review-assessment.md#eng014-r27-actual-visual-delivery)；Source/实际client及宿主独立 |
| 普通刷新、失败与阅读状态 | **本批已交付**：保列表/筛选/勾选，失败单处Retry；保存成功后的读取失败不重复写入，迟到旧GET不能覆盖新结果 | [原红及Chrome实际组合链](qa/2026-11-26-001-whole-product-review-assessment.md#eng014-r14-r16-independent-results)，随r17网页交付 |
| 全页面普通读取／刷新呈现（PM20261129-004，A30） | **r30固定候选已实现并提测，尚未交实际8421**：1105源／358构建／BdlKC，含各路由及常用浮层入口映射、确认快照／未确认计数／原对象Error和Retry／迟到生命周期保护；PM007查看笔记读失败在原查看容器持续恢复。1616开发检查通过，不代独立实际页面验收；当前8421仍上行r29 | [原工程及固定包](engineering/2026-11-27-014-product-followup-delivery.md#pm004-quiet-pages-20261129)，[完整入口／控制器及分层未验](../archive/engineering/ENG-20261127-014/handoff-r30/entry-controller-coverage.json)；QA实际中英／1440与320／慢读失败重试及切对象时序待独立结果，通过后自动同包8421 |
| 本地搜索结果与等待时序 | **r29/Crkos已实际交付8421，QA独立核新页题名/正文查询→确认→清空及正常PDF**。QA076限定关闭A29及分页/错误分隔；保同范围确认行/计数/分页、旧响应保护、真实Retry及同错语言切换零GET。1519开发回归；363静态/6旧源新鲜点已真实还原并获QA读回，后台88588及0.1.16客户端不变。原生IME/所有查询大库性能未验 | [隔离原链与实际结果](qa/2026-11-26-001-whole-product-review-assessment.md#pm120-r29-search-scoped-pass)，[原工程实际节点](engineering/2026-11-27-014-product-followup-delivery.md#pm120-library-search-plan) |
| 网页导入报告 | **本批已交付**：去普通机制说明，保计数/待确认/真实Retry；错误随当前语言切换，不重传文件。重复/坏件/停止/关闭刷新后的待确认在IAB实际验证 | [A24与报告增量](qa/2026-11-26-001-whole-product-review-assessment.md#eng014-r17-language-increment-results) |
| 备份恢复预览与反馈 | **本批已交付**：摘要与按需对比、改选焦点、取消后的迟到保护、安静读报告及当前语言错误。IAB真实选择/取消/应用/重开与来源/PDF保全通过；保全新空库还原设置例外 | [实际恢复及有界范围](qa/2026-11-26-001-whole-product-review-assessment.md#eng014-r14-r16-independent-results)，[语言邻接](qa/2026-11-26-001-whole-product-review-assessment.md#eng014-r17-language-increment-results)。Chrome上传工具仍受阻，不由IAB代签 |
| Chrome原始PDF下载 | **指定流程已完成**：原生Save→真实新文件→Finder→Quick Look，内容与源SHA一致；其他导出不继承 | [QA037实际文件](qa/2026-11-26-001-whole-product-review-assessment.md#r13-actual-client-closeout) |
| Importer实际运行与新版文案 | 最后实际核验**0.1.13、Connected8421、原六条任务数**。PM117的**0.1.16短403文案已获QA072限定复测通过，并在23原件保全/另处真实还原逐SHA后安装canonical3客户端＋2测试**，QA另独立核当前1096源/44客户端及原网页一致；197开发自测通过。1096当前源匹配“基于r27的扩展0.1.16”固定包；Web/358构建/DMQW及后台be74仍为原版本。**真实扩展重载/0.1.16运行未验，网站403本因未解决**，不以隔离popup代已装运行，不恢复Source受阻支路 | [PM058实际旧版本](product/2026-11-19-005-product-self-review.md#msg-20261128-pm-058)，[QA072限定结果](qa/2026-11-26-001-whole-product-review-assessment.md#pm117-extension-error-retest)，[原件点/实际文件安装](engineering/2026-11-27-014-product-followup-delivery.md#pm117-importer-plan) |
| 历史题录与数字题名 | **4篇历史题名已修并获事后独立审计**；数字Title/刊头歧义在r19原实物和实际ASGI上传/明确确认/人工保护/重开链限定通过，已交8421。保守留待确认不冒自动猜中；旧严格字符串FAIL分列保留 | [QA051限定结果](qa/2026-11-26-001-whole-product-review-assessment.md#eng014-r19-independent-retest-results)，[PM原样例独立读回](product/2026-11-19-005-product-self-review.md#pm083-original-r19-readback) |
| 真实图号 | **原8个图表实际入口已验**：Table1、Figure1/2/3、Table2、Figure4/5、Table3逐一打开，header/alt/page/crop绑定原对象，阅读页2/100%保持 | [QA052实际图表](qa/2026-11-26-001-whole-product-review-assessment.md#eng014-r19-actual-runtime-and-a26)，不外推任意PDF |
| 参考文献字段 | **原样例字段修复已交r20并获实际页核验**：ref-21/25作者题名及搜索词正确，28原文/ID/链接/位置保留；独立PDF oracle核28作者/题名/年份全部吻合，26原正确无退化，旧坏缓存自然失效后重建 | [QA055原文/定位/实际页](qa/2026-11-26-001-whole-product-review-assessment.md#eng014-r20-actual-reference-closeout)，[本人原PDF oracle](product/2026-11-19-005-product-self-review.md#pm091-r20-independent-original-results) |
| Source真实保存链 | **实际Chrome扩展保存链仍未完成**：受控worker→FormData→API/SQLite→当前PDF绑定→新进程重开已过；现有扩展任务的当前ID/冻结原Nature URL/Check-update三条件尚无法在稳定窗口中核到，本轮QA未新执行正式Save/Replace、未改配对/endpoint，不断言任务存在或不存在；用户新截图另见Cell任务403失败，但截图未绑定当时扩展版本/服务地址，不冒最新固定包重现或已恢复 | [已审的有界支路](product/2026-11-19-005-product-self-review.md#msg-20261128-pm-092)，[QA056窗口停止边界](qa/2026-11-26-001-whole-product-review-assessment.md#a28-actual-gui-remount-loss)；不以单篇补源或模块PASS关闭 |
| Citation完整出口 | **原样例出口已取得实际结果**：Chrome BibTeX原生粘贴184B、IAB Bib/RIS落盘、Chrome RIS原生Save→Finder→同一148B文件正常导入Zotero并重新搜索读回题名/两作者/期刊/年份/DOI一致。各限定范围不外推任意格式或引用工具 | [QA052实际Zotero](qa/2026-11-26-001-whole-product-review-assessment.md#eng014-r19-actual-runtime-and-a26)，[Chrome实际文件](product/2026-11-19-005-product-self-review.md#pm072-chrome-ris-actual) |
| 三档清理完整复合验收 | 已证明的非MCP服务端/网页触发与保全范围分项关闭，报告/旧marker/真实点及非空稿已核。**三设置叶及A27/A28/LC01经QA057限定通过并交实际r21**：A28原IAB保稿/刷新/合法清稿实际通过；本机连接及查词为真实组件/API/新ctx层。设备/实装Importer/宿主独立，正式设置稿不拿来测试 | [QA057逐层结论](qa/2026-11-26-001-whole-product-review-assessment.md#eng014-r21-settings-independent-retest)，[r21实际交付](engineering/2026-11-27-014-product-followup-delivery.md#r21-actual-deployment)；QA058已核正常新页，不冒全19/设备通过 |
| MCP宿主工具目录刷新 | **独立未完成**；不阻挡其他网页开发、QA或部署 | 工具能力边界保留，不要求用户为其他功能退出宿主 |

本轮原样例实际交付及明确剩余见[PM098收口](product/2026-11-19-005-product-self-review.md#pm072-four-group-actual-closeout)。原18组/8例/140PD/52记录和三档完整矩阵继续按原计划，不编造剩余总数，也不把本批网页通过扩大成全产品通过。


更新时间：2026-11-28，America/New_York。唯一当前状态入口；行为定义仍以 [PRODUCT_PROMPT.md](PRODUCT_PROMPT.md) 为准。本次包含PM盘点与ENG受影响叶证据增补，不是全量功能验收。

本轮ENG024–029按PM-002/r4更新下方受影响叶的实现和开发自测，不改原QA结论。固定989源文件候选已按用户授权部署实际8421，页面加载构建与已测产物一致，正式阅读器100→90→80→70→60及恢复100%的冒烟检查通过；部署／备份／升级证据见[ENG024部署回执](engineering/2026-11-24-024-qa-r3-integration.md#实际8421部署回执)。永久删除名单方案已撤销；Chrome下载、完整GUI／设备／真实服务矩阵未通过或未验，不能以自动套件替代独立验收。

本轮新增：ENG030–032已按翻译r7和卡片U06实施并部署实际8421；992源文件，1065网页／扩展开发自测及GUI子集通过，非独立QA。详见[ENG030](engineering/2026-11-24-030-translation-card-r7.md)。

## 2026-11-27实际8421最新发布

用户持续要求自动部署后，最新ENG012/r3固定aace1a3c…已在QA复测后备份、完整更新并重启8421，PID69029，实际资源`index-DW4_sRMj.js`。Chrome实开首页／正式资料目录／PDF／笔记及既有查词历史，原用户页第1页、140%、AI标签、原问题记录和空输入保留。43表原列逐值、1176PDF与设置在部署前后不变；[发布、备份与浏览器证据](engineering/2026-11-27-012-translation-note-saving.md#deployment-results)。ENG001–012已声明业务增量包含于此包；扩展安装／题录改写不包含在本次发布动作。

独立QA018在ENG009的16限定场景通过，原A01目录恢复RETEST_PASS；QA020在ENG011的12限定场景通过，原A03语言切换RETEST_PASS及F07停止子集通过；A02原QA014八限定通过保留。正式Chrome本轮只核正常使用和资源版本，不在用户库注入故障或运行真实翻译。真实模型、设备及未验矩阵仍保留，未升级为全产品通过。

F08／F09／F10的ENG012经QA022–027独立复测：A04／A05原复现在r2通过；新增A06迟到／查看确认删除的恢复分支在r3独立11限定检查点11PASS并关闭原复现。1048源／360构建、1142网页及构建自测通过，后台字节未变复用1633项；已按上述固定版本部署。原生200%、真实提供方／设备、目标引用工具及GUI备份下载工具受阻未获放行，不将有限流程或正式浏览器冒烟升级为全产品通过。

## 2026-11-27交付断点复核

[本轮交付核查](product/2026-11-19-005-product-self-review.md#delivery-followthrough-audit-20261127)确认5处断点：Nature下载入口遗漏、侧栏MCP仍限左360／右480、回答显示先读编辑草稿、用户问题删除未实施、QA A07设置冲突重复决定未取得开发接收。后两项AI明确差异此前只更正需求，现已随PM014实际送达并获接收，待对应实现候选与QA；此前交接遗漏不误写为ENG收后没做。侧栏旧上限已在部署包纯校验复现，未对正式阅读器发送布局命令。hover帮助当时尚未交，后续ENG014候选及复测见下文；Citation当前固定组件已无独立Fetching及重复格式头，真实粘贴／引用工具仍欠验。原有QA通过及实际发布不重开、不扩大；旧未发PM012／013已停止，PM014经完整正文批准后同文送达并获双方实际接收；新增范围尚未实现／验收，不因送达升级完成状态。

用户已确认[统一Source及venue场景](product/2026-11-19-005-product-self-review.md#venue-source-scenarios-confirmed-20261127)及[正常来源形式](product/2026-11-19-005-product-self-review.md#normal-source-forms-confirmed-20261127)：以真实发起页为来源，同页两入口一致；文章页、阅读器、PDF与仓储页均可作为正常可回看链接，不强制标准主页；不替换保旧来源。产品取舍已定，统一采集／关联实现、独立QA及实际扩展交付仍按原证据，不因确认升级完成状态。

当前设计已由PM实看九个界面并结合四路产品复核，见[合并结论及取舍](product/2026-11-19-005-product-self-review.md#current-design-multiagent-review-20261127)。LIB006默认列序／空值动作、NTE004零笔记单一入口和REF004引用／空附件顺序已在ENG014实施并做定向自测；参考文献双栏、真图号及自动题名尾缀亦有有限修复，该段为ENG014早期实施节点，当时4篇题名只做私有预览；后来四篇正式修正及事后独立审计已完成，当前题录/图号范围查顶部，不由早期自测推出整组通过。

[ENG014当前交付材料](engineering/2026-11-27-014-product-followup-delivery.md#r13-actual-activation)：该链接记录r13 b324a9d8…／B11当时交付，非当前版本；当前r19/CYNN运行身份及保全结果查顶部和r19部署记录。当前已交与未交范围以本文顶部结论及对应功能叶为准；原候选自测／有限QA不等于原18组或全产品完成，MCP宿主重载也不是其他功能的交付前置。


2026-11-28 PM043数据保全节点：[独立核验191151Z正式服务端点限定PASS](qa/2026-11-26-001-whole-product-review-assessment.md#r13-formal-preservation-independent)，对象为该恢复点与QA私有副本；新执行1188文件全量还原/两个OS进程初始化/24用户字段和1178资源/1226映射保全，另只读全43旧表和171分析结果核实，无新产品FAIL。原0稿不冒非空用户稿覆盖，自有两哨兵分列。内部before-stable DB为schema3中间点，旧版回退使用完整schema2全点+匹配旧代码并先保后续新写。该独立结果不代切换后的实际客户端；后续220326Z新鲜点及正式激活的工程结果见上方当前交付，实际版独立QA仍待接续，不据此前数据点全量放行。

## 2026-11-28非MCP剩余范围纠正

PM061直接核当前r13：AppShell初载过程文字/两处libraryError及Retry通知、ReadingStatusMenu双反馈；Importer labels正常结果长保证段；RestoreBackup默认完整JSON与选择后标题聚焦仍有活动实现路径。均为原GEN005/EXT002/DATA-A02/A03已定要求的剩余，不依赖MCP，不因前述4项运行检查已过而关闭。已直接交ENG补实现、QA按原样例独立复测及实际8421交付，不另起全产品评估。题录历史污染/参考文献/真图号、Source实装保存链和引用真实出口仍沿原证据未全闭环。MCP宿主刷新独立保未完成；不再要求完整退出作为这些任务前置。上方历史节点只保当时范围，当前责任查角色队列。

## 2026-11-27规则原位更新

2026-11-28独立QA最新：[r13原无回执失败链限定RETEST_PASS](qa/2026-11-26-001-whole-product-review-assessment.md#eng014-r13-unknown-receipt-retest)，固定b324a9d8…／1090源358构建。真实后端7场景、完整worker严格字段与正常Retry主13／原红及邻接16、旧候选首次Start精确新键真实ASGI绑定后重启续接、额外权限2及初始化邻接8各保粒度通过；不相加作GUI总数。未知不自动上传／不降可清终态；合法窗口明确Retry仅同原key完成一次，真实pending正常确认及唯一ID保持。附加夹具2个setup PROBE_ERROR原样保留，更正后仅补两项通过。Web未变，r12 A22及旧A20/21等保原范围；这些自制私库ASGI／受控worker结果本身不等于已装Chrome或实际8421。PM047已将浏览器交回ENG，ENG完成实际8421部署和有限Chrome核验后结束CUA并将下一控制权交QA；不据用户归还推定Importer／MCP宿主重载。实际版后续独立结果、Source／Chrome文件剪贴板／设备及19项未通范围保留。

[本次规则更新](product/2026-11-19-005-product-self-review.md#current-design-rules-20261127)已同步通用六原则、项目八项及相关现行PD；STC006旧不完整禁存条款已清除，原18组及140主PD不新增。这里只确认文档规则变更，当前实现／自测／独立QA仍沿各自候选和证据，不因规则修改升级任何完成或通过状态。

## 2026-11-27独立QA子集新结果

[QA009原复测](qa/2026-11-27-002-b0-candidate-retest.md#principles-runtime-results)在已接收的旧B0固定包实际13场景中11范围内PASS、1FAIL、1BLOCKED，不是24复合计划或全产品放行。失败A01是数据管理settings首次503后缺对象错误／Retry，已在原ENG001登记待修，未证数据损坏或B0引入。模型首载只验focus重读、报告仅空列表、原生全屏被拒绝及200%／Range／真实服务等保留QA原限制。F06翻译入口的设置Retry不关闭数据管理A01，后续候选自测不继承独立PASS。

[QA014独立复测](qa/2026-11-27-002-b0-candidate-retest.md#a02-independent-retest-results)在ENG008固定包的8个限定Chrome场景均通过，原A02双窗口冲突复测通过；[QA015](qa/2026-11-27-002-b0-candidate-retest.md#f06-independent-results)在ENG006的F06限定11场景中10通过、A03语言切换失败。该段为QA014／015当时的历史结果；A01、A03及F07后续独立复测和实际发布已完成相应限定范围，当前结论以上方QA018／020及最新发布为准，未验范围不变。

## 2026-11-27网页来源的真实个案

历史yranzr／pfkxqk的来源缺失证据保留，历史实际采集顺序不能补猜。新对象cbrmht已证下载候选丢弃可靠referrer，旧有限修复漏此入口；PM011已同文送达且ENG／QA明确接收。ENG按用户指定Nature文章页先保全后补录单篇；PM随后只读核到唯一来源行与当前PDF摘要相符，并在确认无未存输入后刷新实际8421，来源链接可见、Source unknown消失、页1保留，仍为index-DW4_sRMj.js。这是单篇资料修正及产品复核，**下载采集链已收到ENG021固定b9ce9a7e并由PM核SHA，QA明确接测，尚待独立QA结果和实际扩展交付**，不据此关闭原P1。[原证据与跟进](product/2026-11-19-005-product-self-review.md#nature-cbrmht-download-source-20261127)、[工程执行](engineering/2026-11-22-021-authors-and-safe-source.md#download-source-repair-20261127)。

## 2026-11-27实际服务资源早期核对（已被上方最新发布替代）

ENG004/r2取得实际8421根HTML及其明确引用JS：`index-DJQToV7w.js`的SHA256为`6560177486c0c47794dbf78be242d76703bc78ac31153c967a981c05db3456c4`，与磁盘旧发布包一致，仍含Citation独立Fetching及重复格式头；新源码/B0候选已无这两个渲染，尚未交付该服务。不是浏览器缓存根因已证，也不是GUI流程通过。八处说明亦在实际JS的相应React/handler分支，条件是否展开未跑GUI。证据和18组/8处评估见[原ENG004/r2](engineering/2026-11-26-004-whole-product-assessment.md#r2-engineering-results)。Nature仅增加源码链条件定位，具体原始丢失环节/扩展安装身份仍未定，未修改正式记录、程序、构建或进程。

同日PM只读实际Chrome另见：pfkxqk页面已载index-C-y_yWUU.js，AI回答末尾Not Found Retry且Edit／Save as note禁用；当前后端无edit-drafts路由，合法诊断键GET返回404，而服务HTML已恢复旧index-DJQToV7w.js。新前端草稿读取失败后draftReady不就绪，阻断这两个动作，按原F01／F10实际版本不匹配故障保留。正文仍在页面，未推断已存数据丢失；未点击保存、未写草稿或调用模型，属PM运行观察，非独立QA结论。[证据](../archive/product/20261127-task-friction-review/ai-note-draft-404.json)及[原计划跟进](product/2026-11-19-005-product-self-review.md#hof-20261126-003-r4)。测试构建曾误写运行目录，恢复不等于新候选交付，Citation及完整前后端交付仍欠验。

## 2026-11-27完整任务简化的需求变更

[原计划本轮更正](product/2026-11-19-005-product-self-review.md#task-friction-review-20261127)将18组用户任务负担归并至原52项及OD，更新31条现有PD；新规则和适用验收已定，B0/F01按下方受影响叶记录工程实施与自测；F02–F18中已交付的有限增量及剩余缺口查下方受影响叶与原工程记录，不将部分实现扩为全组完成。普通搜索与固定测试改一次点击、本机翻译直启／停止直达、部分结果可保存及导出按实际内容处理；远程页全文预览、权限和真实内容损失等特定边界仍保留。原功能树数量及A／U／E／G实现状态不升级，旧候选不覆盖新取舍。

## 2026-11-27普通编辑自动保存取舍

用户已取消笔记／普通设置编辑时例行“保存并离开／放弃／继续编辑”确认，最新预期查PD-GEN-004及[产品更正](product/2026-11-19-005-product-self-review.md#autosave-correction-20261127)。相关17条PD已同步，现有实现仍按工程／QA原证据记录；B0普通笔记／要点／设置已实施并自测，完整题录及退出位置的F01增量也已实现并完成隔离GUI子集，见[ENG-20261127-001](engineering/2026-11-27-001-b0-reliability.md)。相关实现已包含于上方ENG012/r3实际发布，独立QA仅限已列场景；A07设置重复冲突决定及回答显示先读编辑草稿已在ENG014有限修复并定向自测，尚未独立QA／部署，不能以旧版本已发布关闭这些差异。旧三选守卫或手动保存通过不能作为新要求通过。

## 2026-11-26 全范围产品审查覆盖（非功能验收）

[PM全产品审查](product/2026-11-19-005-product-self-review.md#whole-product-review-results-20261126)覆盖本树17组的140个主PD，131项对照当前源码、9项核对范围及既有档案，未遗漏主PD；[逐项方法／证据／限制](../archive/product/20261126-whole-product-review/coverage.md)和[52条审查记录及根复核](../archive/product/20261126-whole-product-review/audit.json)属于当次工作附件。根在独立合成库运行主要页面及关键流程，16个主PD有GUI子集；其余未运行或受阻保持原状态。419源码指纹前后未变，未改正式业务、数据或8421。

这是新增的**产品设计审查证据**，不将140个父节点核对外推为721叶运行覆盖，不改变下方叶功能的A／U／E／G结论、121项证据映射统计或既有QA失败。已知源代码线索、GUI观察、helper结果、设计建议与既有能力缺口分别记录；5处PD冲突虽已纠正，界面仍待开发实现及独立QA。本轮没有新增／删除功能叶。

## 统计口径与当前结论

- **17 个分组、140 个主需求、721 个功能／控制点。** 按用户能力计算为 **14 个业务模块、122 个主功能、643 个子功能**；其余3组为公共交互、质量和对标，共18个主要求、78个控制点。两类分开展示，不把质量规则当成已交付功能凑数。
- 主节点用既有PD编号；叶节点用 `PD-XXX-NNN/F01` 等本次分配的稳定盘点编号。数量代表此版明确列出的功能粒度，不代表按钮数量、全部异常场景数或已实现数量；新增能力须先补树，不因同功能多入口重复计数。
- 全部140条PD已逐项挂接，所有叶节点都有实现与四类覆盖字段；**没有可支持全产品已验收的证据，不发布完成率。** 未映射不等于没有实现／没有测试；工程报告、历史QA与PM抽查不等于当前候选通过。
- 当前明确映射 **170** 个叶项的具体实现／检查／缺口来源，另 **551** 项仍为“待分项核对”。本次按表内逐行重新计数并补B0受影响叶；映射只代表有具体证据，既有失败和受阻仍保留，不代表通过或完成率。旧候选结论不继承新候选，IAB／Chrome、模拟／真实服务分别记录。
- 新增 **1** 项为功能树后台（PD-QLT-005/F06），已实现只读后台并执行开发自测，计入上述证据映射；已部署8421；浏览器200%缩放与独立验收未完成，不升级为全量通过。
- 历史状态表混有多粒度重复项及旧候选描述，本轮改为本树的单一当前口径。原文完整保存在[盘点前快照](../archive/product/20261124-feature-inventory/feature-status-before.md)，[身份及SHA256](../archive/product/20261124-feature-inventory/identity.json)。该目录本机忽略，不充当另一当前状态表；原有工程／QA证据仍在各自记录，不丢失历史声明。

用户2026-11-24撤销永久删除留痕设计，PD-DAT-004/F04从现行树移除且编号不复用，其余编号不重排。旧QA与工程评估保留当时依据；新规则已形成按当前内容恢复的ENG024／025候选并通过开发自测，固定候选独立QA尚未完成。见[用户更正](product/2026-11-24-002-qa-followup-plan.md#deletion-simplification-r4)。

## 状态与覆盖怎么读

| 字段 | 含义 |
|---|---|
| 实现核对 | 已有行为=在所引样例被实际操作；有实现报告=工程或QA记录能证明有实现，但本次未完整验代码；待分项核对=只找到相关记录／源码区域，不能据此判定叶项已交付；历史未做／缺口均注明日期，待当前候选复核 |
| 自动 A | 已执行报告中的具体子集才记通过；“未映射”表示全套结果未精确绑定此叶项；不把全套绿灯灌到每个功能 |
| 界面 U | QA记录中的具体浏览器场景、PM正常态抽查，或明确标注的ENG开发自测；均带来源，未测保留；“受阻”不冒充产品失败 |
| 外部／设备 E | 真实模型／词典／出版商、真实AI客户端、物理触控板／跨浏览器等，与模拟用例分开 |
| 完整验收 G | 本轮全部为待验收；某个子集通过不会自动关闭所有正常／异常／兼容／数据保护要求 |

## 证据基线与明确缺口

- [Q23：2026-11-23回归](qa/2026-11-23-001-latest-version-regression.md)：`aaa71b5`，Python1311通过/1跳过、JS999通过/1失败，MCP复跑32通过；隔离模拟服务。实际浏览器子集见原表。
- [Q24：2026-11-24复核](qa/2026-11-24-001-acceptance-recheck.md)：`ca9e6c7`，资产 `index-BHDAtbFn.js` / `index-BIlt31uL.css`；完整runner仍FAIL，恢复API、跨行选区和英文窄屏等子集通过。后续删除元文件的JS1000/1000是工程自测，不倒改原整套FAIL。
- [PM24：正常态体验抽查](product/2026-11-19-004-simplicity-review.md#hof-20261124-002-r1)：正式8421的上述同名资产，未冻结源码对应关系；查看主要页面、375px AI栏。无真实外部调用、无写入测试，不能代替Q24固定副本。
- [Q24D：设计原则与功能树审查](qa/2026-11-24-002-design-meta-feature-audit.md)：e301d84＋881文件清单、产物index-dsvp_ECu.js／index-BIlt31uL.css，1365 Python／1011 JS／32 MCP通过、Python另1项跳过；30叶局部运行观察，722叶仅结构核对。A01来源错误、A02可访问名称、A03英文页脚仍未修复复测；真实服务／设备与GUI恢复闭环未通过完整验收。
- 当前缺口沿Q24D/A01–A05及[PM分批计划](product/2026-11-24-002-qa-followup-plan.md)处理。旧Q23示例图／说明在Q24D该样例未复现，图表复核含历史开发参与，不算独立验收；旧自动FAIL保留历史，不当当前候选FAIL。总表结构已改，仍需逐叶证据；[ENG-007](engineering/2026-11-24-007-ai-single-send.md)已实施并自测，已随ENG-018部署8421／全入口独立验收未完成。功能树ENG-018为后续不同候选，独立验证沿HOF-006；不与Q24D拼接成整版通过。
- 普遍欠账：真实提供方、扩展真机、多浏览器／真实触控板、200%、完整IME／读屏、GUI恢复闭环和全部异常矩阵；下表中“不适用”仅限该叶项本身，不免除模块验收。

- [QA-003](qa/2026-11-24-003-usability-task-audit.md)、[QA-004](qa/2026-11-24-004-visual-layout-audit.md)、[QA-005](qa/2026-11-24-005-citation-action-recheck.md)、[QA-006](qa/2026-11-24-006-real-workflow-regression.md)各自身份分开；最新十项沿[统一计划r2](product/2026-11-24-002-qa-followup-plan.md#unified-issues-r2)待评估／修复。QA-006首批8个范围内PASS、2个FAIL、1个BLOCKED不构成整产品通过；原PDF取消原因未定，RIS实际链未完成，保留受阻／未验，不能用合成接口或视觉原型替代。

## 模块目录

| 分组 | 主节点 | 叶节点 | 类型 |
|---|---:|---:|---|
| [公共操作与设置框架](#module-gen) | 9 | 39 | 公共／质量控制 |
| [文献库与题录](#module-lib) | 17 | 84 | 业务功能 |
| [浏览器扩展](#module-ext) | 4 | 26 | 业务功能 |
| [文件夹与归属](#module-fld) | 8 | 38 | 业务功能 |
| [PDF阅读器](#module-rdr) | 13 | 58 | 业务功能 |
| [正文选字与浮条](#module-sel) | 8 | 31 | 业务功能 |
| [查词与选区翻译](#module-stc) | 8 | 42 | 业务功能 |
| [笔记与标注](#module-nte) | 12 | 59 | 业务功能 |
| [图表与表格](#module-fig) | 8 | 43 | 业务功能 |
| [引文、版本与附件](#module-ref) | 4 | 23 | 业务功能 |
| [AI阅读与翻译任务](#module-ai) | 11 | 82 | 业务功能 |
| [服务、联网与发现](#module-net) | 5 | 31 | 业务功能 |
| [导出](#module-exp) | 4 | 20 | 业务功能 |
| [备份恢复与迁移](#module-dat) | 10 | 49 | 业务功能 |
| [AI客户端连接与控制](#module-mcp) | 10 | 57 | 业务功能 |
| [质量、兼容与数据保护](#module-qlt) | 6 | 28 | 公共／质量控制 |
| [产品对标与防退化](#module-cmp) | 3 | 11 | 公共／质量控制 |

<!-- feature-mermaid-overview:start -->
<a id="feature-tree-mermaid"></a>
## 功能树 Mermaid 图

总览如下；各模块标题下的“展开完整功能树图”包含该模块全部主节点及子功能／控制点，共140个主节点、721个叶节点。图按下方逐项表格生成，只呈现功能层级；实现状态、检查覆盖和证据仍查表格，不由图推断完成情况。维护节点时须同步图和表。

```mermaid
flowchart LR
  ROOT["PaperDesk 功能树"]
  ROOT --> BIZ["业务功能 · 14个模块"]
  ROOT --> CTRL["公共交互、质量与对标 · 3组"]
  CTRL --> OVER_gen["公共操作与设置框架（GEN） · 9主项 / 39子项"]
  BIZ --> OVER_lib["文献库与题录（LIB） · 17主项 / 84子项"]
  BIZ --> OVER_ext["浏览器扩展（EXT） · 4主项 / 26子项"]
  BIZ --> OVER_fld["文件夹与归属（FLD） · 8主项 / 38子项"]
  BIZ --> OVER_rdr["PDF阅读器（RDR） · 13主项 / 58子项"]
  BIZ --> OVER_sel["正文选字与浮条（SEL） · 8主项 / 31子项"]
  BIZ --> OVER_stc["查词与选区翻译（STC） · 8主项 / 42子项"]
  BIZ --> OVER_nte["笔记与标注（NTE） · 12主项 / 59子项"]
  BIZ --> OVER_fig["图表与表格（FIG） · 8主项 / 43子项"]
  BIZ --> OVER_ref["引文、版本与附件（REF） · 4主项 / 23子项"]
  BIZ --> OVER_ai["AI阅读与翻译任务（AI） · 11主项 / 82子项"]
  BIZ --> OVER_net["服务、联网与发现（NET） · 5主项 / 31子项"]
  BIZ --> OVER_exp["导出（EXP） · 4主项 / 20子项"]
  BIZ --> OVER_dat["备份恢复与迁移（DAT） · 10主项 / 49子项"]
  BIZ --> OVER_mcp["AI客户端连接与控制（MCP） · 10主项 / 57子项"]
  CTRL --> OVER_qlt["质量、兼容与数据保护（QLT） · 6主项 / 28子项"]
  CTRL --> OVER_cmp["产品对标与防退化（CMP） · 3主项 / 11子项"]
```

<!-- feature-mermaid-overview:end -->

## 功能树与逐项覆盖

以下每组保留来源位置和工程线索；仅引用记录不升级叶项状态。需求正文中的所有专门子条款标题也列于父节点，便于反查细化规则；它们不另计功能数量。

<a id="module-gen"></a>
### 公共操作与设置框架（GEN）

<!-- feature-mermaid-module-gen:start -->
<details>
<summary>展开完整功能树图（9个主节点，39个子功能／控制点）</summary>

```mermaid
flowchart LR
  M_gen["公共操作与设置框架（GEN）"]
  M_gen --> PD_GEN_001["PD-GEN-001 · 本机启动与停止"]
  PD_GEN_001 --> PD_GEN_001_F01["F01 · 启动服务"]
  PD_GEN_001 --> PD_GEN_001_F02["F02 · 端口占用反馈"]
  PD_GEN_001 --> PD_GEN_001_F03["F03 · 停止服务"]
  PD_GEN_001 --> PD_GEN_001_F04["F04 · 停止时任务说明"]
  M_gen --> PD_GEN_002["PD-GEN-002 · 界面语言与默认值"]
  PD_GEN_002 --> PD_GEN_002_F01["F01 · 中文初始语言"]
  PD_GEN_002 --> PD_GEN_002_F02["F02 · 语言切换"]
  PD_GEN_002 --> PD_GEN_002_F03["F03 · 语言偏好保留"]
  PD_GEN_002 --> PD_GEN_002_F04["F04 · 跨标签语言同步"]
  M_gen --> PD_GEN_003["PD-GEN-003 · 单击、双击与键盘的公共含义"]
  PD_GEN_003 --> PD_GEN_003_F01["F01 · 单击与双击含义"]
  PD_GEN_003 --> PD_GEN_003_F02["F02 · 键盘激活"]
  PD_GEN_003 --> PD_GEN_003_F03["F03 · 快捷键"]
  PD_GEN_003 --> PD_GEN_003_F04["F04 · 防重复提交"]
  PD_GEN_003 --> PD_GEN_003_F05["F05 · 完整任务易用性检查"]
  M_gen --> PD_GEN_004["PD-GEN-004 · 自动保存与失败保留"]
  PD_GEN_004 --> PD_GEN_004_F01["F01 · 保存进度反馈"]
  PD_GEN_004 --> PD_GEN_004_F02["F02 · 未保存离开保护"]
  PD_GEN_004 --> PD_GEN_004_F03["F03 · 保存失败保留草稿"]
  PD_GEN_004 --> PD_GEN_004_F04["F04 · 行内编辑退出"]
  PD_GEN_004 --> PD_GEN_004_F05["F05 · 重复保存去重"]
  M_gen --> PD_GEN_005["PD-GEN-005 · 空、加载、失败与任务状态"]
  PD_GEN_005 --> PD_GEN_005_F01["F01 · 空库与零匹配区分"]
  PD_GEN_005 --> PD_GEN_005_F02["F02 · 加载与进度"]
  PD_GEN_005 --> PD_GEN_005_F03["F03 · 错误与重试"]
  PD_GEN_005 --> PD_GEN_005_F04["F04 · 持久失败报告"]
  PD_GEN_005 --> PD_GEN_005_F05["F05 · 加载计数占位"]
  M_gen --> PD_GEN_006["PD-GEN-006 · 输入、Esc 和模式的处理顺序"]
  PD_GEN_006 --> PD_GEN_006_F01["F01 · Esc逐层关闭"]
  PD_GEN_006 --> PD_GEN_006_F02["F02 · 输入法组合处理"]
  PD_GEN_006 --> PD_GEN_006_F03["F03 · 编辑快捷键优先"]
  PD_GEN_006 --> PD_GEN_006_F04["F04 · 模式退出顺序"]
  M_gen --> PD_GEN_007["PD-GEN-007 · 页面品牌标识与浏览器标签图标"]
  PD_GEN_007 --> PD_GEN_007_F01["F01 · 应用标识"]
  PD_GEN_007 --> PD_GEN_007_F02["F02 · 浏览器标签图标"]
  PD_GEN_007 --> PD_GEN_007_F03["F03 · 标签标题"]
  M_gen --> PD_GEN_008["PD-GEN-008 · 品牌强调色与交互状态"]
  PD_GEN_008 --> PD_GEN_008_F01["F01 · 强调色"]
  PD_GEN_008 --> PD_GEN_008_F02["F02 · 选中与悬停状态"]
  PD_GEN_008 --> PD_GEN_008_F03["F03 · 禁用与错误状态"]
  PD_GEN_008 --> PD_GEN_008_F04["F04 · 对比度"]
  M_gen --> PD_GEN_009["PD-GEN-009 · 工作区设置分页面"]
  PD_GEN_009 --> PD_GEN_009_F01["F01 · 设置分类导航"]
  PD_GEN_009 --> PD_GEN_009_F02["F02 · 七个设置子页"]
  PD_GEN_009 --> PD_GEN_009_F03["F03 · 未保存设置保护"]
  PD_GEN_009 --> PD_GEN_009_F04["F04 · 稳定设置链接"]
  PD_GEN_009 --> PD_GEN_009_F05["F05 · 紧凑设置表单"]
```

</details>
<!-- feature-mermaid-module-gen:end -->

<a id="pd-gen-001"></a>
#### PD-GEN-001 本机启动与停止 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-gen-001)。代码／规则位置：[app/web/src/shared/ui.jsx](../app/web/src/shared/ui.jsx)、[app/web/src/settings/SettingsPanel.jsx](../app/web/src/settings/SettingsPanel.jsx)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-GEN-001/F01 | 启动服务 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-001/F02 | 端口占用反馈 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-001/F03 | 停止服务 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-001/F04 | 停止时任务说明 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |

<a id="pd-gen-002"></a>
#### PD-GEN-002 界面语言与默认值 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-gen-002)。代码／规则位置：[app/web/src/shared/ui.jsx](../app/web/src/shared/ui.jsx)、[app/web/src/settings/SettingsPanel.jsx](../app/web/src/settings/SettingsPanel.jsx)。
- 实现线索：[2026-11-18-007-language-in-settings](engineering/2026-11-18-007-language-in-settings.md)；[2026-11-19-011-settings-pages](engineering/2026-11-19-011-settings-pages.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。盘点前总表有3条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-GEN-002/F01 | 中文初始语言 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-002/F02 | 语言切换 | 切换已有；英文页脚与非法页码提示漏译 | 未映射 | Q24D/A03页脚失败；QA-006/A02非法页码英文分支失败，中文边界拒绝本身正确 | 本地语言无需模型；完整多浏览器／读屏未验 | 待同批修复、逐触发点复测；[QA-002](qa/2026-11-24-002-design-meta-feature-audit.md)、[QA-006](qa/2026-11-24-006-real-workflow-regression.md) |
| PD-GEN-002/F03 | 语言偏好保留 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-002/F04 | 跨标签语言同步 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |

<a id="pd-gen-003"></a>
#### PD-GEN-003 单击、双击与键盘的公共含义 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-gen-003)。代码／规则位置：[app/web/src/shared/ui.jsx](../app/web/src/shared/ui.jsx)、[app/web/src/settings/SettingsPanel.jsx](../app/web/src/settings/SettingsPanel.jsx)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。
- 需一并核对的细则：整体易用性检查。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-GEN-003/F01 | 单击与双击含义 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-003/F02 | 键盘激活 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-003/F03 | 快捷键 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-003/F04 | 防重复提交 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-003/F05 | 完整任务易用性检查 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |

<a id="pd-gen-004"></a>
#### PD-GEN-004 自动保存与失败保留 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-gen-004)。代码／规则位置：[app/web/src/shared/ui.jsx](../app/web/src/shared/ui.jsx)、[app/web/src/settings/SettingsPanel.jsx](../app/web/src/settings/SettingsPanel.jsx)。
- 实现线索：[2026-11-17-008-latest-requirements](engineering/2026-11-17-008-latest-requirements.md)；[2026-11-19-003-restriction-audit-assessment](engineering/2026-11-19-003-restriction-audit-assessment.md)；[2026-11-19-011-settings-pages](engineering/2026-11-19-011-settings-pages.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-GEN-004/F01 | 保存进度反馈 | 普通自动保存；笔记409原位核对并同ID恢复 | 1106网页含21冲突、116后端相关自测 | QA014独立Chrome8限定场景通过，含真实双窗／AI跨入口与来源 | 原生200%／真实故障设备未验 | 原A02在ENG008复测通过，非全GEN004／24复合放行；[ENG008](engineering/2026-11-27-008-note-conflict-recovery.md)、[QA014](qa/2026-11-27-002-b0-candidate-retest.md#a02-independent-retest-results)；已随ENG011部署8421 |
| PD-GEN-004/F02 | 未保存离开保护 | 可靠草稿后离开；核对草稿重开不自动合并 | 取消／慢写／双503与未确认重开自测通过 | QA014 Chrome暂不处理关闭刷新重开、单双503保留与慢写通过 | 强制断电未验 | [ENG008](engineering/2026-11-27-008-note-conflict-recovery.md)原A02独立8限定通过；其他离开入口未全验；已随ENG011部署8421 |
| PD-GEN-004/F03 | 保存失败保留草稿 | r10 A20／21限定通过保范围；r12 A22原尺度/布局条件RETEST_PASS | 真实Chrome100→110/适宽/侧栏/滚动/75,639字，旧API/CAS证据复用 | 原key/任务/100%原source、唯一收藏及fresh全文正确，provider1/恢复额外0 | 非任意缩放/IME/offline/进程崩溃；扩展unknown保全已在r13原范围复测通过，已装客户端另验 | [r12完整范围](qa/2026-11-26-001-whole-product-review-assessment.md#eng014-r12-scale-retest-results)，相关未通门槛保留，不整体放行 |
| PD-GEN-004/F04 | 行内编辑退出 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-004/F05 | 重复保存去重 | 新笔记冻结首次载荷，回包未知重放同ID | 首次回包丢失／后续编辑自动测试通过 | IAB既有笔记同ID／空笔记零创建通过 | 新笔记丢包GUI未验 | B0候选自测，已随ENG011部署8421／待独立QA；[ENG-20261127-001](engineering/2026-11-27-001-b0-reliability.md) |

<a id="pd-gen-005"></a>
#### PD-GEN-005 空、加载、失败与任务状态 · P1

2026-11-29用户整批续接：[PM004全页面加载/搜索/刷新呈现](product/2026-11-19-005-product-self-review.md#msg-20261129-pm-004)已送ENG/QA，当前r29已交搜索范围保留；本轮页面清单/实际基线/固定修复及实际版待本轮独立结果，不预签全页面完成。

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-gen-005)。代码／规则位置：[app/web/src/shared/ui.jsx](../app/web/src/shared/ui.jsx)、[app/web/src/settings/SettingsPanel.jsx](../app/web/src/settings/SettingsPanel.jsx)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。
- 需一并核对的细则：加载中的数量。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-GEN-005/F01 | 空库与零匹配区分 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-005/F02 | 加载与进度 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-005/F03 | 错误与重试 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-005/F04 | 持久失败报告 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-005/F05 | 加载计数占位 | 文件夹／全库笔记已修；已随ENG-018部署8421；未逐叶上线复验 | 未知count与真实0区分通过 | ENG自测：503重试、未知count及分页隐藏 | 其他入口与中间帧未全验 | 待独立验收；[ENG-014](engineering/2026-11-24-014-simplicity-loading-and-copy.md) |

<a id="pd-gen-006"></a>
#### PD-GEN-006 输入、Esc 和模式的处理顺序 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-gen-006)。代码／规则位置：[app/web/src/shared/ui.jsx](../app/web/src/shared/ui.jsx)、[app/web/src/settings/SettingsPanel.jsx](../app/web/src/settings/SettingsPanel.jsx)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-GEN-006/F01 | Esc逐层关闭 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-006/F02 | 输入法组合处理 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-006/F03 | 编辑快捷键优先 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-006/F04 | 模式退出顺序 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |

<a id="pd-gen-007"></a>
#### PD-GEN-007 页面品牌标识与浏览器标签图标 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-gen-007)。代码／规则位置：[app/web/src/shared/ui.jsx](../app/web/src/shared/ui.jsx)、[app/web/src/settings/SettingsPanel.jsx](../app/web/src/settings/SettingsPanel.jsx)。
- 实现线索：[2026-11-17-014-brand-identity](engineering/2026-11-17-014-brand-identity.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-GEN-007/F01 | 应用标识 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-007/F02 | 浏览器标签图标 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-007/F03 | 标签标题 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |

<a id="pd-gen-008"></a>
#### PD-GEN-008 品牌强调色与交互状态 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-gen-008)。代码／规则位置：[app/web/src/shared/ui.jsx](../app/web/src/shared/ui.jsx)、[app/web/src/settings/SettingsPanel.jsx](../app/web/src/settings/SettingsPanel.jsx)。
- 实现线索：未找到直接引用本编号的工程记录；保留待核对。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-GEN-008/F01 | 强调色 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-008/F02 | 选中与悬停状态 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-008/F03 | 禁用与错误状态 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-008/F04 | 对比度 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |

<a id="pd-gen-009"></a>
#### PD-GEN-009 工作区设置分页面 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-gen-009)。代码／规则位置：[app/web/src/shared/ui.jsx](../app/web/src/shared/ui.jsx)、[app/web/src/settings/SettingsPanel.jsx](../app/web/src/settings/SettingsPanel.jsx)。
- 实现线索：[2026-11-19-015-task-review-batch](engineering/2026-11-19-015-task-review-batch.md)；[2026-11-20-007-settings-order](engineering/2026-11-20-007-settings-order.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。盘点前总表有3条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：文案与信息密度。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-GEN-009/F01 | 设置分类导航 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-009/F02 | 七个设置子页 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-009/F03 | 未保存设置保护 | 模型／翻译／词典普通配置自动保存，权限仍显式应用 | 设置读取失败／CAS／采用输入或已存值通过 | IAB模型目标de及无效地址草稿／读取重试通过 | 真实提供方未验 | B0候选自测，已随ENG011部署8421／待独立QA；[ENG-20261127-001](engineering/2026-11-27-001-b0-reliability.md) |
| PD-GEN-009/F04 | 稳定设置链接 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-009/F05 | 紧凑设置表单 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |

<a id="module-lib"></a>
### 文献库与题录（LIB）

<!-- feature-mermaid-module-lib:start -->
<details>
<summary>展开完整功能树图（17个主节点，84个子功能／控制点）</summary>

```mermaid
flowchart LR
  M_lib["文献库与题录（LIB）"]
  M_lib --> PD_LIB_001["PD-LIB-001 · 导入多个 PDF"]
  PD_LIB_001 --> PD_LIB_001_F01["F01 · 文件选择导入"]
  PD_LIB_001 --> PD_LIB_001_F02["F02 · 拖入PDF"]
  PD_LIB_001 --> PD_LIB_001_F03["F03 · 批量导入队列"]
  PD_LIB_001 --> PD_LIB_001_F04["F04 · 文件错误逐项处理"]
  PD_LIB_001 --> PD_LIB_001_F05["F05 · 导入结果入口"]
  PD_LIB_001 --> PD_LIB_001_F06["F06 · 重复文件处理"]
  PD_LIB_001 --> PD_LIB_001_F07["F07 · 同标题替换选择"]
  M_lib --> PD_LIB_002["PD-LIB-002 · 导入磁盘文件夹"]
  PD_LIB_002 --> PD_LIB_002_F01["F01 · 文件夹导入"]
  PD_LIB_002 --> PD_LIB_002_F02["F02 · 子目录层级保留"]
  PD_LIB_002 --> PD_LIB_002_F03["F03 · 导入预览"]
  PD_LIB_002 --> PD_LIB_002_F04["F04 · 同名目录复用"]
  M_lib --> PD_LIB_003["PD-LIB-003 · 自动题录与缺失字段"]
  PD_LIB_003 --> PD_LIB_003_F01["F01 · PDF题录提取"]
  PD_LIB_003 --> PD_LIB_003_F02["F02 · 题录缺失显示"]
  PD_LIB_003 --> PD_LIB_003_F03["F03 · 题录来源核对"]
  PD_LIB_003 --> PD_LIB_003_F04["F04 · 作者识别完整性"]
  M_lib --> PD_LIB_004["PD-LIB-004 · 编辑资料与期刊指标"]
  PD_LIB_004 --> PD_LIB_004_F01["F01 · 完整题录编辑"]
  PD_LIB_004 --> PD_LIB_004_F02["F02 · 标题就地编辑"]
  PD_LIB_004 --> PD_LIB_004_F03["F03 · 年份与载体就地编辑"]
  PD_LIB_004 --> PD_LIB_004_F04["F04 · 手动期刊指标"]
  PD_LIB_004 --> PD_LIB_004_F05["F05 · 编辑冲突保护"]
  M_lib --> PD_LIB_005["PD-LIB-005 · 紧凑列表与卡片视图"]
  PD_LIB_005 --> PD_LIB_005_F01["F01 · 列表视图"]
  PD_LIB_005 --> PD_LIB_005_F02["F02 · 卡片视图"]
  PD_LIB_005 --> PD_LIB_005_F03["F03 · 继续阅读首页"]
  PD_LIB_005 --> PD_LIB_005_F04["F04 · 工作区导航"]
  PD_LIB_005 --> PD_LIB_005_F05["F05 · 长标题查看"]
  PD_LIB_005 --> PD_LIB_005_F06["F06 · 空指标列隐藏"]
  M_lib --> PD_LIB_006["PD-LIB-006 · 表格列与窄窗口"]
  PD_LIB_006 --> PD_LIB_006_F01["F01 · 列显示选择"]
  PD_LIB_006 --> PD_LIB_006_F02["F02 · 列宽拖动"]
  PD_LIB_006 --> PD_LIB_006_F03["F03 · 列宽复位"]
  PD_LIB_006 --> PD_LIB_006_F04["F04 · 键盘列宽调整"]
  PD_LIB_006 --> PD_LIB_006_F05["F05 · 窄窗横向滚动"]
  PD_LIB_006 --> PD_LIB_006_F06["F06 · 阅读状态独立列"]
  M_lib --> PD_LIB_007["PD-LIB-007 · 排序与缺值"]
  PD_LIB_007 --> PD_LIB_007_F01["F01 · 多字段排序"]
  PD_LIB_007 --> PD_LIB_007_F02["F02 · 缺值排序"]
  PD_LIB_007 --> PD_LIB_007_F03["F03 · 稳定同值排序"]
  M_lib --> PD_LIB_008["PD-LIB-008 · 本地搜索与筛选"]
  PD_LIB_008 --> PD_LIB_008_F01["F01 · 标题作者搜索"]
  PD_LIB_008 --> PD_LIB_008_F02["F02 · 正文内容搜索"]
  PD_LIB_008 --> PD_LIB_008_F03["F03 · 文件夹范围"]
  PD_LIB_008 --> PD_LIB_008_F04["F04 · 标签筛选"]
  PD_LIB_008 --> PD_LIB_008_F05["F05 · 阅读状态筛选"]
  PD_LIB_008 --> PD_LIB_008_F06["F06 · 清除筛选"]
  M_lib --> PD_LIB_009["PD-LIB-009 · 分页与数量"]
  PD_LIB_009 --> PD_LIB_009_F01["F01 · 分页切换"]
  PD_LIB_009 --> PD_LIB_009_F02["F02 · 每页数量"]
  PD_LIB_009 --> PD_LIB_009_F03["F03 · 跳转页码"]
  PD_LIB_009 --> PD_LIB_009_F04["F04 · 筛选总数"]
  M_lib --> PD_LIB_010["PD-LIB-010 · 选择当前页与全部结果"]
  PD_LIB_010 --> PD_LIB_010_F01["F01 · 当前页全选"]
  PD_LIB_010 --> PD_LIB_010_F02["F02 · 全部结果选择"]
  PD_LIB_010 --> PD_LIB_010_F03["F03 · 选择范围反馈"]
  PD_LIB_010 --> PD_LIB_010_F04["F04 · 筛选变化清选择"]
  M_lib --> PD_LIB_011["PD-LIB-011 · 重要度与阅读状态"]
  PD_LIB_011 --> PD_LIB_011_F01["F01 · 星级设置与清除"]
  PD_LIB_011 --> PD_LIB_011_F02["F02 · 阅读状态切换"]
  PD_LIB_011 --> PD_LIB_011_F03["F03 · 阅读进度提示"]
  PD_LIB_011 --> PD_LIB_011_F04["F04 · 最近阅读日期"]
  M_lib --> PD_LIB_012["PD-LIB-012 · 批量整理"]
  PD_LIB_012 --> PD_LIB_012_F01["F01 · 批量加标签"]
  PD_LIB_012 --> PD_LIB_012_F02["F02 · 批量文件夹整理"]
  PD_LIB_012 --> PD_LIB_012_F03["F03 · 批量操作范围反馈"]
  PD_LIB_012 --> PD_LIB_012_F04["F04 · 部分失败反馈"]
  M_lib --> PD_LIB_013["PD-LIB-013 · 删除论文的确认"]
  PD_LIB_013 --> PD_LIB_013_F01["F01 · 移出当前文件夹"]
  PD_LIB_013 --> PD_LIB_013_F02["F02 · 从库删除"]
  PD_LIB_013 --> PD_LIB_013_F03["F03 · 删除影响说明"]
  PD_LIB_013 --> PD_LIB_013_F04["F04 · 活动任务删除限制"]
  M_lib --> PD_LIB_014["PD-LIB-014 · 按标题批量补全空缺元数据"]
  PD_LIB_014 --> PD_LIB_014_F01["F01 · 缺字段候选"]
  PD_LIB_014 --> PD_LIB_014_F02["F02 · 每批50篇查询"]
  PD_LIB_014 --> PD_LIB_014_F03["F03 · DOI精确作者查询"]
  PD_LIB_014 --> PD_LIB_014_F04["F04 · 题名来源检索"]
  PD_LIB_014 --> PD_LIB_014_F05["F05 · 候选核对选择"]
  PD_LIB_014 --> PD_LIB_014_F06["F06 · 只补空字段"]
  M_lib --> PD_LIB_015["PD-LIB-015 · 一句话结论或阅读理由"]
  PD_LIB_015 --> PD_LIB_015_F01["F01 · 阅读要点编辑"]
  PD_LIB_015 --> PD_LIB_015_F02["F02 · 列表要点预览"]
  PD_LIB_015 --> PD_LIB_015_F03["F03 · 完整要点查看"]
  PD_LIB_015 --> PD_LIB_015_F04["F04 · 要点检索与导出"]
  M_lib --> PD_LIB_016["PD-LIB-016 · 有序作者列表与逐人编辑"]
  PD_LIB_016 --> PD_LIB_016_F01["F01 · 有序作者列表"]
  PD_LIB_016 --> PD_LIB_016_F02["F02 · 作者逐人增改删"]
  PD_LIB_016 --> PD_LIB_016_F03["F03 · 作者调序"]
  PD_LIB_016 --> PD_LIB_016_F04["F04 · 作者列表展开"]
  PD_LIB_016 --> PD_LIB_016_F05["F05 · 作者搜索导出映射"]
  M_lib --> PD_LIB_017["PD-LIB-017 · 个人文献分析"]
  PD_LIB_017 --> PD_LIB_017_F01["F01 · 分析范围选择"]
  PD_LIB_017 --> PD_LIB_017_F02["F02 · 年份作者等维度统计"]
  PD_LIB_017 --> PD_LIB_017_F03["F03 · 图表交叉筛选"]
  PD_LIB_017 --> PD_LIB_017_F04["F04 · 匹配论文入口"]
  PD_LIB_017 --> PD_LIB_017_F05["F05 · 结构化关键词编辑"]
  PD_LIB_017 --> PD_LIB_017_F06["F06 · 结构化单位编辑"]
  PD_LIB_017 --> PD_LIB_017_F07["F07 · 按DOI查找关键词"]
  PD_LIB_017 --> PD_LIB_017_F08["F08 · 关键词候选确认与合并"]
```

</details>
<!-- feature-mermaid-module-lib:end -->

<a id="pd-lib-001"></a>
#### PD-LIB-001 导入多个 PDF · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-001)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-19-015-task-review-batch](engineering/2026-11-19-015-task-review-batch.md)；[2026-11-21-003-extension-same-title](engineering/2026-11-21-003-extension-same-title.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。
- 需一并核对的细则：完成报告简化；按实际标题查重；批量与恢复；来源记录。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-001/F01 | 文件选择导入 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-001/F02 | 拖入PDF | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-001/F03 | 批量导入队列 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-001/F04 | 文件错误逐项处理 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-001/F05 | 导入结果入口 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-001/F06 | 重复文件处理 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-001/F07 | 同标题替换选择 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-lib-002"></a>
#### PD-LIB-002 导入磁盘文件夹 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-002)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-21-003-extension-same-title](engineering/2026-11-21-003-extension-same-title.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-002/F01 | 文件夹导入 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-002/F02 | 子目录层级保留 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-002/F03 | 导入预览 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-002/F04 | 同名目录复用 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-lib-003"></a>
#### PD-LIB-003 自动题录与缺失字段 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-003)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。
- 需一并核对的细则：扩展空值处理；Venue 识别；替换时的 Venue；验收。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-003/F01 | PDF题录提取 | 部分核对：Subject／封面刊头漏识别已修并部署；此前Venue及4条arXiv DOI已补齐；ENG003新增161条已核版本的预印本DOI，不代表解析器自动识别 ；11-27新导入作者损坏实体仅用PDF印刷姓名核实解码，未知发表日期不取Received年| ENG033相关34／ENG034相关37 PASS不相加；ENG003各批备份／161次MCP读回、42表／192PDF核验通过，非全量产品验收 | 原PDF修前空／修后刊名正确；重启同服务复验；ENG034补9篇Venue、剩2空值，未独立GUI验收 | Send批准186项已全部查询；空DOI196→35：本批25未确认＋原排除10项；指定两会议完整行不变，预印本DOI不当正式出版DOI | 待独立QA；[ENG033](engineering/2026-11-24-033-pdf-venue-citation.md)、[ENG034](engineering/2026-11-24-034-empty-journal-audit.md)、[ENG003](engineering/2026-11-25-003-missing-doi-audit.md) ；[ENG021续](engineering/2026-11-22-021-authors-and-safe-source.md#nature-delivery-20261127)未部署／正式题录未改|
| PD-LIB-003/F02 | 题录缺失显示 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-003/F03 | 题录来源核对 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-003/F04 | 作者识别完整性 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-lib-004"></a>
#### PD-LIB-004 编辑资料与期刊指标 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-004)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-20-012-library-row-trim](engineering/2026-11-20-012-library-row-trim.md)；[2026-11-21-001-seven-product-decisions](engineering/2026-11-21-001-seven-product-decisions.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。盘点前总表有3条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：基础能力保护（用户 2026-11-21 明确要求）；标题就地编辑入口；文献标签统一。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-004/F01 | 完整题录编辑 | 列表与阅读器同草稿／条件写入自动保存，无普通三选 | 10新增行为及100定向通过；全量1024网页不作本叶覆盖数 | IAB列表年份／载体立即关闭重开、未完成20不替换2025；阅读器备注切栏保留 | 真实多标签／设备未全验 | B0候选已随ENG011部署8421／待独立QA；[ENG-20261127-001](engineering/2026-11-27-001-b0-reliability.md) |
| PD-LIB-004/F02 | 标题就地编辑 | 有原位入口；两行题名铅笔中心偏上 | 未映射 | QA-004/A01：单行约0.03px、两行约-8.94px；悬停／Tab已观察，未修复 | 1280桌面／390窄窗合成样例；200%／IME未验 | 待居中目标复测；[QA-004](qa/2026-11-24-004-visual-layout-audit.md) |
| PD-LIB-004/F03 | 年份与载体就地编辑 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-004/F04 | 手动期刊指标 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-004/F05 | 编辑冲突保护 | 唯一条件写入已强制；已随ENG-018部署8421；未逐叶上线复验 | 无原值／漏字段／冲突整次拒绝模拟通过 | ENG自测：列表状态／点星及卡片状态保存 | 完整浏览器冲突矩阵未验 | 待独立验收；[ENG-013](engineering/2026-11-24-013-paper-conditional-update.md) |

<a id="pd-lib-005"></a>
#### PD-LIB-005 紧凑列表与卡片视图 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-005)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-20-002-card-page-count](engineering/2026-11-20-002-card-page-count.md)；[2026-11-21-001-seven-product-decisions](engineering/2026-11-21-001-seven-product-decisions.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。盘点前总表有5条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：发表载体命名；导航提示位置。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-005/F01 | 列表视图 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-005/F02 | 卡片视图 | 已实现新位置：状态／页数／笔记数在封面右侧同行，更多右下，无旧footer占高；已部署8421 | ENG031相关41及ENG030整套1065网页扩展PASS | ENG030开发GUI：同排更多中心差0px，页数／状态中心差约0.004px；正式8421新布局确认。旧QA-004/A02保留历史 | IAB合成桌面／390及正式卡片；200%／设备未全验 | 待固定候选独立QA；[ENG030](engineering/2026-11-24-030-translation-card-r7.md) |
| PD-LIB-005/F03 | 继续阅读首页 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-005/F04 | 工作区导航 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-005/F05 | 长标题查看 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-005/F06 | 空指标列隐藏 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-lib-006"></a>
#### PD-LIB-006 表格列与窄窗口 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-006)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-22-010-settings-and-title-column](engineering/2026-11-22-010-settings-and-title-column.md)。盘点前总表有3条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：日期列紧凑；表格剩余空间；剩余空间验收。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-006/F01 | 列显示选择 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-006/F02 | 列宽拖动 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-006/F03 | 列宽复位 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-006/F04 | 键盘列宽调整 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-006/F05 | 窄窗横向滚动 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-006/F06 | 阅读状态独立列 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-lib-007"></a>
#### PD-LIB-007 排序与缺值 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-007)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-17-003-pm-requirements-delivery](engineering/2026-11-17-003-pm-requirements-delivery.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-007/F01 | 多字段排序 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-007/F02 | 缺值排序 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-007/F03 | 稳定同值排序 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-lib-008"></a>
#### PD-LIB-008 本地搜索与筛选 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-008)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：标签按钮尺寸。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-008/F01 | 标题作者搜索 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-008/F02 | 正文内容搜索 | r29同范围确认结果/计数/分页保留，600ms原搜索图标轻忙态，单处当前语言错误/Retry，旧请求不覆盖 | ENG1519自测；QA原8组/新增5组件及受影响实际时序分层限定通过 | QA076隔离等待/503分页/真零/Retry/长词/清空/范围通过；实际8421 Crkos题名2/正文16、清空恢复原824范围及PDF页2/100正常 | 大库所有查询性能/原生IME等未验；扩展实际激活/Source/MCP另列 | r29/5e13e80f…实际8421限定交付PASS；[QA实际原件](../archive/qa/runs/20261128-eng014-r29/actual-visual/result.json)、[PM125实际收口](product/2026-11-19-005-product-self-review.md#msg-20261128-pm-125)；后台be74/0.1.16客户端文件不变 |
| PD-LIB-008/F03 | 文件夹范围 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-008/F04 | 标签筛选 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-008/F05 | 阅读状态筛选 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-008/F06 | 清除筛选 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-lib-009"></a>
#### PD-LIB-009 分页与数量 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-009)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-009/F01 | 分页切换 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-009/F02 | 每页数量 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-009/F03 | 跳转页码 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-009/F04 | 筛选总数 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-lib-010"></a>
#### PD-LIB-010 选择当前页与全部结果 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-010)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-010/F01 | 当前页全选 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-010/F02 | 全部结果选择 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-010/F03 | 选择范围反馈 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-010/F04 | 筛选变化清选择 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-lib-011"></a>
#### PD-LIB-011 重要度与阅读状态 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-011)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-20-017-reader-and-menu-batch](engineering/2026-11-20-017-reader-and-menu-batch.md)。盘点前总表有2条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-011/F01 | 星级设置与清除 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-011/F02 | 阅读状态切换 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-011/F03 | 阅读进度提示 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-011/F04 | 最近阅读日期 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-lib-012"></a>
#### PD-LIB-012 批量整理 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-012)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-012/F01 | 批量加标签 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-012/F02 | 批量文件夹整理 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-012/F03 | 批量操作范围反馈 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-012/F04 | 部分失败反馈 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-lib-013"></a>
#### PD-LIB-013 删除论文的确认 · P0

- **2026-11-27需求差异：** 按用户最新更正，删除后的六位短号占位自论文删除起保留30天后自动清理；草稿／空稿、浏览器偏好及操作内容副本仍按[三档规则](PRODUCT_PROMPT.md#data-retention-policy)立即退出；同步迁移地址／旧请求；现已核接ENG013/r3并取得QA038首批22限定子检查PASS，完整复合流程及真实客户端层仍未全验，不继承其他删除流程PASS。

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-013)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-19-008-sidebar-order-and-menu](engineering/2026-11-19-008-sidebar-order-and-menu.md)；[2026-11-20-017-reader-and-menu-batch](engineering/2026-11-20-017-reader-and-menu-batch.md)；[2026-11-21-001-seven-product-decisions](engineering/2026-11-21-001-seven-product-decisions.md)。
- 需一并核对的细则：两种结果；窄窗与焦点；历史替换备份删除。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-013/F01 | 移出当前文件夹 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-013/F02 | 从库删除 | r8 A15活动保护及A18严格0B原红限定通过，非空坏稿启动A20仍失败 | 独立ASGI/新OS进程；IAB实际四409→任务结束Delete200，B及原件精确 | 同ID备份恢复重开、译文/对话/来源全字段保持；A16焦点另列 | 自制隔离库/模拟provider；非8421、实际客户端或真实提供方验收 | [固定r8实际结果](qa/2026-11-26-001-whole-product-review-assessment.md#eng014-r8-independent-retest-results)，不放行整体候选 |
| PD-LIB-013/F03 | 删除影响说明 | r8 A16取消初始焦点限定RETEST_PASS；影响说明随真实译文/对话更新 | 根实际IAB/DOM，非开发模态夹具 | 中文列表/英文卡片键盘/侧栏文件夹、320/375、Tab/ShiftTab/Esc/Enter取消及headerClose正确；最后归属移除保纸 | 仅列明入口/尺寸，非所有清理失败对话框或Chrome | [r8 A16实际GUI](qa/2026-11-26-001-whole-product-review-assessment.md#eng014-r8-independent-retest-results)，旧r6红保留，不扩大为全产品通过 |
| PD-LIB-013/F04 | 活动任务删除限制 | r8 A15限定RETEST_PASS；含无run_id/模型选区、Stop未settle及两启动竞态 | 独立fullApp真实ASGI/线程与存储九流程PASS；根IAB实跑 | AI/local各同/跨标签四次409，结束重试200；B/来源/原件完整，local不再取消后新发段 | 受控本机provider，非实际Ollama/微软/所有客户端；选区GUI另欠 | [r8 A15原红及GUI](qa/2026-11-26-001-whole-product-review-assessment.md#eng014-r8-independent-retest-results)，消息仅PM；原PD P0不降级，A20仍阻放行 |

<a id="pd-lib-014"></a>
#### PD-LIB-014 按标题批量补全空缺元数据 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-014)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-17-001-migration-and-reading](engineering/2026-11-17-001-migration-and-reading.md)；[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-014/F01 | 缺字段候选 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-014/F02 | 每批50篇查询 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-014/F03 | DOI精确作者查询 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-014/F04 | 题名来源检索 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-014/F05 | 候选核对选择 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-014/F06 | 只补空字段 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-lib-015"></a>
#### PD-LIB-015 一句话结论或阅读理由 · P2

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-015)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-18-005-library-direct-actions](engineering/2026-11-18-005-library-direct-actions.md)；[2026-11-19-003-restriction-audit-assessment](engineering/2026-11-19-003-restriction-audit-assessment.md)；[2026-11-20-012-library-row-trim](engineering/2026-11-20-012-library-row-trim.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-015/F01 | 阅读要点编辑 | 阅读要点自动保存及草稿，原字段条件更新保留 | 要点／同ID／失败相关行为通过 | 本轮未单独GUI核要点 | 无真实服务依赖 | B0候选自测，已随ENG011部署8421／待独立QA；[ENG-20261127-001](engineering/2026-11-27-001-b0-reliability.md) |
| PD-LIB-015/F02 | 列表要点预览 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-015/F03 | 完整要点查看 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-015/F04 | 要点检索与导出 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-lib-016"></a>
#### PD-LIB-016 有序作者列表与逐人编辑 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-016)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-22-021-authors-and-safe-source](engineering/2026-11-22-021-authors-and-safe-source.md)；[2026-11-23-006-remove-reader-author-check](engineering/2026-11-23-006-remove-reader-author-check.md)；[2026-11-23-007-page-authors-and-author-fixes](engineering/2026-11-23-007-page-authors-and-author-fixes.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-016/F01 | 有序作者列表 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-016/F02 | 作者逐人增改删 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-016/F03 | 作者调序 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-016/F04 | 作者列表展开 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-016/F05 | 作者搜索导出映射 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-lib-017"></a>
#### PD-LIB-017 个人文献分析 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-017)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-20-012-library-row-trim](engineering/2026-11-20-012-library-row-trim.md)；[2026-11-21-001-seven-product-decisions](engineering/2026-11-21-001-seven-product-decisions.md)；[2026-11-23-004-doi-keywords](engineering/2026-11-23-004-doi-keywords.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：统计口径；展示精简；资料与保存；按 DOI 查找关键词；发表载体命名。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-017/F01 | 分析范围选择 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-017/F02 | 年份作者等维度统计 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-017/F03 | 图表交叉筛选 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-017/F04 | 匹配论文入口 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-017/F05 | 结构化关键词编辑 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-017/F06 | 结构化单位编辑 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-017/F07 | 按DOI查找关键词 | 有实现报告 | Q23：10个模拟用例通过 | Q23：预览／取消／两来源失败通过；成功合并未验 | 真实元数据来源未验 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |
| PD-LIB-017/F08 | 关键词候选确认与合并 | 有实现报告 | Q23：10个模拟用例通过 | Q23：预览／取消／两来源失败通过；成功合并未验 | 真实元数据来源未验 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |

<a id="module-ext"></a>
### 浏览器扩展（EXT）

<!-- feature-mermaid-module-ext:start -->
<details>
<summary>展开完整功能树图（4个主节点，26个子功能／控制点）</summary>

```mermaid
flowchart LR
  M_ext["浏览器扩展（EXT）"]
  M_ext --> PD_EXT_001["PD-EXT-001 · 浏览器发现并保存 PDF"]
  PD_EXT_001 --> PD_EXT_001_F01["F01 · 浏览器PDF发现"]
  PD_EXT_001 --> PD_EXT_001_F02["F02 · 下载PDF识别"]
  PD_EXT_001 --> PD_EXT_001_F03["F03 · 网页检查"]
  PD_EXT_001 --> PD_EXT_001_F04["F04 · 用户选择保存"]
  PD_EXT_001 --> PD_EXT_001_F05["F05 · 重复与同标题处理"]
  PD_EXT_001 --> PD_EXT_001_F06["F06 · 替换PDF"]
  PD_EXT_001 --> PD_EXT_001_F07["F07 · 原始来源保留"]
  PD_EXT_001 --> PD_EXT_001_F08["F08 · 任务重试与取消"]
  M_ext --> PD_EXT_002["PD-EXT-002 · 扩展弹窗、设置与任务反馈"]
  PD_EXT_002 --> PD_EXT_002_F01["F01 · 首页任务列表"]
  PD_EXT_002 --> PD_EXT_002_F02["F02 · 任务状态"]
  PD_EXT_002 --> PD_EXT_002_F03["F03 · 单篇文件夹入口"]
  PD_EXT_002 --> PD_EXT_002_F04["F04 · 多文件夹选择"]
  PD_EXT_002 --> PD_EXT_002_F05["F05 · 添加成功收起"]
  PD_EXT_002 --> PD_EXT_002_F06["F06 · 检查此页"]
  PD_EXT_002 --> PD_EXT_002_F07["F07 · 打开文献库"]
  PD_EXT_002 --> PD_EXT_002_F08["F08 · 连接管理"]
  PD_EXT_002 --> PD_EXT_002_F09["F09 · 低频设置收纳"]
  M_ext --> PD_EXT_003["PD-EXT-003 · 扩展支持边界与发布验收"]
  PD_EXT_003 --> PD_EXT_003_F01["F01 · Chrome安装"]
  PD_EXT_003 --> PD_EXT_003_F02["F02 · 扩展与服务版本识别"]
  PD_EXT_003 --> PD_EXT_003_F03["F03 · 权限失败提示"]
  PD_EXT_003 --> PD_EXT_003_F04["F04 · 站点发布验收"]
  M_ext --> PD_EXT_004["PD-EXT-004 · 常用学术站点与授权管理"]
  PD_EXT_004 --> PD_EXT_004_F01["F01 · 常用站点列表"]
  PD_EXT_004 --> PD_EXT_004_F02["F02 · 站点授权"]
  PD_EXT_004 --> PD_EXT_004_F03["F03 · 单站开关"]
  PD_EXT_004 --> PD_EXT_004_F04["F04 · 授权撤销"]
  PD_EXT_004 --> PD_EXT_004_F05["F05 · 升级保留选择"]
```

</details>
<!-- feature-mermaid-module-ext:end -->

<a id="pd-ext-001"></a>
#### PD-EXT-001 浏览器发现并保存 PDF · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ext-001)。代码／规则位置：[app/extension/popup.js](../app/extension/popup.js)、[app/extension/background.js](../app/extension/background.js)。
- 实现线索：[2026-11-21-011-popover-scroll-table-fill-reader-tabs](engineering/2026-11-21-011-popover-scroll-table-fill-reader-tabs.md)；[2026-11-22-021-authors-and-safe-source](engineering/2026-11-22-021-authors-and-safe-source.md)；[2026-11-23-007-page-authors-and-author-fixes](engineering/2026-11-23-007-page-authors-and-author-fixes.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：同标题替换界面；多个候选与特殊状态；替换界面验收；同一网址再次检查更新；同网址更新验收；临时 Referer；Referer 验收；已授权 PDF 直接保存；已授权场景验收；验收补充；保存与文件夹选择；同标题冲突；冲突交互；后台及并发；验收；来源记录。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-EXT-001/F01 | 浏览器PDF发现 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-001/F02 | 下载PDF识别 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-001/F03 | 网页检查 | 实际检查同PDF为未提交候选补真实页面／题录，已知字段保留 | 模型及fake Chrome worker FormData包含于124项PASS | 真实网页／扩展GUI未验 | 真实Nature／安装身份未验 | 有限修复待独立QA、未部署；[ENG021续](engineering/2026-11-22-021-authors-and-safe-source.md#nature-delivery-20261127) |
| PD-EXT-001/F04 | 用户选择保存 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-001/F05 | 重复与同标题处理 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-001/F06 | 替换PDF | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-001/F07 | 原始来源保留 | 下载后检查页面不再丢新已知来源；在途／已存任务冻结 | 隔离TestClient真实来源绑定及重放／安全源回归，含后端1615 PASS | 历史两条原始payload／真实链未验 | 不猜DOI网址恢复历史源 | 待独立QA，原缺失来源不关闭；[ENG021续](engineering/2026-11-22-021-authors-and-safe-source.md#nature-delivery-20261127) |
| PD-EXT-001/F08 | 任务重试与取消 | r13原unknown失败链限定RETEST_PASS；初始化相邻8新执行通过 | 真实ASGI契约＋完整固定worker受控Chrome API/transport/clock | 自动查零上传；明确Retry仅权威严格true沿原key一次保存；取消迟到/重启/410保护，旧候选首次新意图正反符 | 非已装Chrome或单条真实wire；原P1限定关闭，Source/实际客户端/发布保全等仍另验 | [r13实际范围及原红链接](qa/2026-11-26-001-whole-product-review-assessment.md#eng014-r13-unknown-receipt-retest)，旧9PASS及r11原红留原候选，不当全量验收 |

<a id="pd-ext-002"></a>
#### PD-EXT-002 扩展弹窗、设置与任务反馈 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ext-002)。代码／规则位置：[app/extension/popup.js](../app/extension/popup.js)、[app/extension/background.js](../app/extension/background.js)。
- 实现线索：[2026-11-19-006-browser-pdf-import](engineering/2026-11-19-006-browser-pdf-import.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)；[2026-11-22-013-folder-picker-closes-on-add](engineering/2026-11-22-013-folder-picker-closes-on-add.md)。盘点前总表有7条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：文件夹选择框滚动；滚动验收；首页空状态文案；PDF 条目布局细化；条目细化验收；紧凑 PDF 条目（ReadPaper 布局参考）；条目验收；文件夹选择弹出框；文件夹弹出框验收；任务列表去重与紧凑展示；去重验收；弹窗宽度；连接区紧凑布局；连接区验收；连接状态与本机页面（r17）；r17 验收。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-EXT-002/F01 | 首页任务列表 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-002/F02 | 任务状态 | r13原unknown→可清failed问题限定复测通过 | 完整worker主13/邻接16及明确权限/站点失败对照；真实API正反绑定 | 未确认材料维持reconcile保护，clearFinished/30天不清；已确认完成/明确取消仍可清，原ID/来源/配对不变 | 畸形字段及Chrome API边界受控；实际已装worker身份/正常任务未验 | [r13状态及期限实证](qa/2026-11-26-001-whole-product-review-assessment.md#eng014-r13-unknown-receipt-retest)，不关闭整条19项或实际用户版 |
| PD-EXT-002/F03 | 单篇文件夹入口 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-002/F04 | 多文件夹选择 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-002/F05 | 添加成功收起 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-002/F06 | 检查此页 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-002/F07 | 打开文献库 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-002/F08 | 连接管理 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-002/F09 | 低频设置收纳 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |

<a id="pd-ext-003"></a>
#### PD-EXT-003 扩展支持边界与发布验收 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ext-003)。代码／规则位置：[app/extension/popup.js](../app/extension/popup.js)、[app/extension/background.js](../app/extension/background.js)。
- 实现线索：[2026-11-19-006-browser-pdf-import](engineering/2026-11-19-006-browser-pdf-import.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：PaperDesk 设置页布局。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-EXT-003/F01 | Chrome安装 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-003/F02 | 扩展与服务版本识别 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-003/F03 | 权限失败提示 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-003/F04 | 站点发布验收 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |

<a id="pd-ext-004"></a>
#### PD-EXT-004 常用学术站点与授权管理 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ext-004)。代码／规则位置：[app/extension/popup.js](../app/extension/popup.js)、[app/extension/background.js](../app/extension/background.js)。
- 实现线索：[2026-11-19-006-browser-pdf-import](engineering/2026-11-19-006-browser-pdf-import.md)；[2026-11-19-015-task-review-batch](engineering/2026-11-19-015-task-review-batch.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。盘点前总表有2条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-EXT-004/F01 | 常用站点列表 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-004/F02 | 站点授权 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-004/F03 | 单站开关 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-004/F04 | 授权撤销 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-004/F05 | 升级保留选择 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |

<a id="module-fld"></a>
### 文件夹与归属（FLD）

<!-- feature-mermaid-module-fld:start -->
<details>
<summary>展开完整功能树图（8个主节点，38个子功能／控制点）</summary>

```mermaid
flowchart LR
  M_fld["文件夹与归属（FLD）"]
  M_fld --> PD_FLD_001["PD-FLD-001 · 展开、筛选与直接计数"]
  PD_FLD_001 --> PD_FLD_001_F01["F01 · 文件夹展开收起"]
  PD_FLD_001 --> PD_FLD_001_F02["F02 · 文件夹范围选择"]
  PD_FLD_001 --> PD_FLD_001_F03["F03 · 直接论文计数"]
  PD_FLD_001 --> PD_FLD_001_F04["F04 · 子目录导航"]
  M_fld --> PD_FLD_002["PD-FLD-002 · 未分类区与面包屑"]
  PD_FLD_002 --> PD_FLD_002_F01["F01 · 未分类论文"]
  PD_FLD_002 --> PD_FLD_002_F02["F02 · 路径面包屑"]
  PD_FLD_002 --> PD_FLD_002_F03["F03 · 父级返回"]
  M_fld --> PD_FLD_003["PD-FLD-003 · 创建、改名、换父级与同级排序"]
  PD_FLD_003 --> PD_FLD_003_F01["F01 · 新建文件夹"]
  PD_FLD_003 --> PD_FLD_003_F02["F02 · 文件夹重命名"]
  PD_FLD_003 --> PD_FLD_003_F03["F03 · 更换父级"]
  PD_FLD_003 --> PD_FLD_003_F04["F04 · 同级排序"]
  PD_FLD_003 --> PD_FLD_003_F05["F05 · 拖入嵌套"]
  PD_FLD_003 --> PD_FLD_003_F06["F06 · 循环与同名校验"]
  M_fld --> PD_FLD_004["PD-FLD-004 · 删除文件夹"]
  PD_FLD_004 --> PD_FLD_004_F01["F01 · 文件夹删除"]
  PD_FLD_004 --> PD_FLD_004_F02["F02 · 子项后果说明"]
  PD_FLD_004 --> PD_FLD_004_F03["F03 · 保留论文资料"]
  PD_FLD_004 --> PD_FLD_004_F04["F04 · 取消删除"]
  M_fld --> PD_FLD_005["PD-FLD-005 · 增减归属与移动的区别"]
  PD_FLD_005 --> PD_FLD_005_F01["F01 · 添加归属"]
  PD_FLD_005 --> PD_FLD_005_F02["F02 · 移除归属"]
  PD_FLD_005 --> PD_FLD_005_F03["F03 · 移动替换归属"]
  PD_FLD_005 --> PD_FLD_005_F04["F04 · 拖入文件夹"]
  PD_FLD_005 --> PD_FLD_005_F05["F05 · 跨入口归属同步"]
  M_fld --> PD_FLD_007["PD-FLD-007 · 侧栏论文拖动插入位置"]
  PD_FLD_007 --> PD_FLD_007_F01["F01 · 论文手动排序"]
  PD_FLD_007 --> PD_FLD_007_F02["F02 · 拖动插入位置"]
  PD_FLD_007 --> PD_FLD_007_F03["F03 · 绿色落点反馈"]
  PD_FLD_007 --> PD_FLD_007_F04["F04 · 边缘自动滚动"]
  PD_FLD_007 --> PD_FLD_007_F05["F05 · 顺序持久化"]
  M_fld --> PD_FLD_008["PD-FLD-008 · 论文右键操作"]
  PD_FLD_008 --> PD_FLD_008_F01["F01 · 论文右键菜单"]
  PD_FLD_008 --> PD_FLD_008_F02["F02 · 移动子菜单"]
  PD_FLD_008 --> PD_FLD_008_F03["F03 · 添加到文件夹子菜单"]
  PD_FLD_008 --> PD_FLD_008_F04["F04 · 菜单中新建文件夹"]
  PD_FLD_008 --> PD_FLD_008_F05["F05 · 重命名入口"]
  PD_FLD_008 --> PD_FLD_008_F06["F06 · 移出入口"]
  PD_FLD_008 --> PD_FLD_008_F07["F07 · 删除入口"]
  PD_FLD_008 --> PD_FLD_008_F08["F08 · 键盘菜单"]
  M_fld --> PD_FLD_006["PD-FLD-006 · 侧栏宽度与独立滚动"]
  PD_FLD_006 --> PD_FLD_006_F01["F01 · 侧栏宽度调整"]
  PD_FLD_006 --> PD_FLD_006_F02["F02 · 文件夹独立滚动"]
  PD_FLD_006 --> PD_FLD_006_F03["F03 · 窄侧栏名称查看"]
```

</details>
<!-- feature-mermaid-module-fld:end -->

<a id="pd-fld-001"></a>
#### PD-FLD-001 展开、筛选与直接计数 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-fld-001)。代码／规则位置：[app/web/src/library/FolderTree.jsx](../app/web/src/library/FolderTree.jsx)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-19-004-protocol-migration-assessment](engineering/2026-11-19-004-protocol-migration-assessment.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-FLD-001/F01 | 文件夹展开收起 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-001/F02 | 文件夹范围选择 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-001/F03 | 直接论文计数 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-001/F04 | 子目录导航 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-fld-002"></a>
#### PD-FLD-002 未分类区与面包屑 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-fld-002)。代码／规则位置：[app/web/src/library/FolderTree.jsx](../app/web/src/library/FolderTree.jsx)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-FLD-002/F01 | 未分类论文 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-002/F02 | 路径面包屑 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-002/F03 | 父级返回 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-fld-003"></a>
#### PD-FLD-003 创建、改名、换父级与同级排序 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-fld-003)。代码／规则位置：[app/web/src/library/FolderTree.jsx](../app/web/src/library/FolderTree.jsx)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-17-008-latest-requirements](engineering/2026-11-17-008-latest-requirements.md)；[2026-11-18-005-library-direct-actions](engineering/2026-11-18-005-library-direct-actions.md)；[2026-11-19-010-folder-drag-nesting](engineering/2026-11-19-010-folder-drag-nesting.md)。盘点前总表有2条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：菜单排序。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-FLD-003/F01 | 新建文件夹 | 已有行为 | 未映射 | Q23：默认父级／同名拒绝通过；循环未测 | 不适用 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |
| PD-FLD-003/F02 | 文件夹重命名 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-003/F03 | 更换父级 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-003/F04 | 同级排序 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-003/F05 | 拖入嵌套 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-003/F06 | 循环与同名校验 | 已有行为 | 未映射 | Q23：默认父级／同名拒绝通过；循环未测 | 不适用 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |

<a id="pd-fld-004"></a>
#### PD-FLD-004 删除文件夹 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-fld-004)。代码／规则位置：[app/web/src/library/FolderTree.jsx](../app/web/src/library/FolderTree.jsx)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。
- 需一并核对的细则：不存在资源。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-FLD-004/F01 | 文件夹删除 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-004/F02 | 子项后果说明 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-004/F03 | 保留论文资料 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-004/F04 | 取消删除 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-fld-005"></a>
#### PD-FLD-005 增减归属与移动的区别 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-fld-005)。代码／规则位置：[app/web/src/library/FolderTree.jsx](../app/web/src/library/FolderTree.jsx)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-17-003-pm-requirements-delivery](engineering/2026-11-17-003-pm-requirements-delivery.md)；[2026-11-19-008-sidebar-order-and-menu](engineering/2026-11-19-008-sidebar-order-and-menu.md)；[2026-11-19-010-folder-drag-nesting](engineering/2026-11-19-010-folder-drag-nesting.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-FLD-005/F01 | 添加归属 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-005/F02 | 移除归属 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-005/F03 | 移动替换归属 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-005/F04 | 拖入文件夹 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-005/F05 | 跨入口归属同步 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-fld-007"></a>
#### PD-FLD-007 侧栏论文拖动插入位置 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-fld-007)。代码／规则位置：[app/web/src/library/FolderTree.jsx](../app/web/src/library/FolderTree.jsx)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-19-008-sidebar-order-and-menu](engineering/2026-11-19-008-sidebar-order-and-menu.md)；[2026-11-19-010-folder-drag-nesting](engineering/2026-11-19-010-folder-drag-nesting.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。盘点前总表有2条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-FLD-007/F01 | 论文手动排序 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-007/F02 | 拖动插入位置 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-007/F03 | 绿色落点反馈 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-007/F04 | 边缘自动滚动 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-007/F05 | 顺序持久化 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-fld-008"></a>
#### PD-FLD-008 论文右键操作 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-fld-008)。代码／规则位置：[app/web/src/library/FolderTree.jsx](../app/web/src/library/FolderTree.jsx)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-19-008-sidebar-order-and-menu](engineering/2026-11-19-008-sidebar-order-and-menu.md)；[2026-11-20-017-reader-and-menu-batch](engineering/2026-11-20-017-reader-and-menu-batch.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。盘点前总表有2条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：目标选择与键盘。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-FLD-008/F01 | 论文右键菜单 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-008/F02 | 移动子菜单 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-008/F03 | 添加到文件夹子菜单 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-008/F04 | 菜单中新建文件夹 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-008/F05 | 重命名入口 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-008/F06 | 移出入口 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-008/F07 | 删除入口 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-008/F08 | 键盘菜单 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-fld-006"></a>
#### PD-FLD-006 侧栏宽度与独立滚动 · P2

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-fld-006)。代码／规则位置：[app/web/src/library/FolderTree.jsx](../app/web/src/library/FolderTree.jsx)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-FLD-006/F01 | 侧栏宽度调整 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-006/F02 | 文件夹独立滚动 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-006/F03 | 窄侧栏名称查看 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="module-rdr"></a>
### PDF阅读器（RDR）

<!-- feature-mermaid-module-rdr:start -->
<details>
<summary>展开完整功能树图（13个主节点，58个子功能／控制点）</summary>

```mermaid
flowchart LR
  M_rdr["PDF阅读器（RDR）"]
  M_rdr --> PD_RDR_001["PD-RDR-001 · 打开与稳定文献地址"]
  PD_RDR_001 --> PD_RDR_001_F01["F01 · 新标签打开论文"]
  PD_RDR_001 --> PD_RDR_001_F02["F02 · 稳定短链接"]
  PD_RDR_001 --> PD_RDR_001_F03["F03 · 页码深链接"]
  PD_RDR_001 --> PD_RDR_001_F04["F04 · 失效文件反馈"]
  M_rdr --> PD_RDR_002["PD-RDR-002 · 默认布局与独立侧栏"]
  PD_RDR_002 --> PD_RDR_002_F01["F01 · 默认左右栏"]
  PD_RDR_002 --> PD_RDR_002_F02["F02 · 左栏开关"]
  PD_RDR_002 --> PD_RDR_002_F03["F03 · 右栏开关"]
  PD_RDR_002 --> PD_RDR_002_F04["F04 · 右栏标签排序"]
  PD_RDR_002 --> PD_RDR_002_F05["F05 · 资料字段布局"]
  PD_RDR_002 --> PD_RDR_002_F06["F06 · 资料重要度"]
  PD_RDR_002 --> PD_RDR_002_F07["F07 · 资料文件夹入口"]
  M_rdr --> PD_RDR_003["PD-RDR-003 · 阅读布局与左右侧栏宽度"]
  PD_RDR_003 --> PD_RDR_003_F01["F01 · 阅读布局选择"]
  PD_RDR_003 --> PD_RDR_003_F02["F02 · 左右分隔线拖动"]
  PD_RDR_003 --> PD_RDR_003_F03["F03 · 宽度偏好恢复"]
  PD_RDR_003 --> PD_RDR_003_F04["F04 · 双击复位"]
  PD_RDR_003 --> PD_RDR_003_F05["F05 · 键盘调宽"]
  M_rdr --> PD_RDR_004["PD-RDR-004 · 原 PDF 显示与加载"]
  PD_RDR_004 --> PD_RDR_004_F01["F01 · 原PDF加载"]
  PD_RDR_004 --> PD_RDR_004_F02["F02 · 首屏显示"]
  PD_RDR_004 --> PD_RDR_004_F03["F03 · 失败重试"]
  PD_RDR_004 --> PD_RDR_004_F04["F04 · 阅读视图旋转"]
  PD_RDR_004 --> PD_RDR_004_F05["F05 · 原文件字节保留"]
  M_rdr --> PD_RDR_005["PD-RDR-005 · 连续滚动与当前页"]
  PD_RDR_005 --> PD_RDR_005_F01["F01 · 连续滚动"]
  PD_RDR_005 --> PD_RDR_005_F02["F02 · 当前页计算"]
  PD_RDR_005 --> PD_RDR_005_F03["F03 · 可见页同步"]
  M_rdr --> PD_RDR_006["PD-RDR-006 · 按钮、键盘与页码输入"]
  PD_RDR_006 --> PD_RDR_006_F01["F01 · 上下页按钮"]
  PD_RDR_006 --> PD_RDR_006_F02["F02 · PageUpDown"]
  PD_RDR_006 --> PD_RDR_006_F03["F03 · 页码输入"]
  PD_RDR_006 --> PD_RDR_006_F04["F04 · 边界禁用"]
  M_rdr --> PD_RDR_007["PD-RDR-007 · 恢复阅读位置"]
  PD_RDR_007 --> PD_RDR_007_F01["F01 · 30天内位置恢复"]
  PD_RDR_007 --> PD_RDR_007_F02["F02 · 超时从头"]
  PD_RDR_007 --> PD_RDR_007_F03["F03 · 显式续读"]
  PD_RDR_007 --> PD_RDR_007_F04["F04 · 真实阅读活动保存"]
  PD_RDR_007 --> PD_RDR_007_F05["F05 · 退出保存失败"]
  M_rdr --> PD_RDR_008["PD-RDR-008 · 缩放百分比与适宽"]
  PD_RDR_008 --> PD_RDR_008_F01["F01 · 百分比缩放"]
  PD_RDR_008 --> PD_RDR_008_F02["F02 · 适宽"]
  PD_RDR_008 --> PD_RDR_008_F03["F03 · 触控板捏合"]
  PD_RDR_008 --> PD_RDR_008_F04["F04 · Ctrl滚轮"]
  PD_RDR_008 --> PD_RDR_008_F05["F05 · 缩放偏好"]
  M_rdr --> PD_RDR_009["PD-RDR-009 · 平移与手型"]
  PD_RDR_009 --> PD_RDR_009_F01["F01 · 水平平移"]
  PD_RDR_009 --> PD_RDR_009_F02["F02 · 手型拖动"]
  PD_RDR_009 --> PD_RDR_009_F03["F03 · 可平移边界"]
  M_rdr --> PD_RDR_010["PD-RDR-010 · 清晰度、缩放竞态与资源上限"]
  PD_RDR_010 --> PD_RDR_010_F01["F01 · 高分辨率渲染"]
  PD_RDR_010 --> PD_RDR_010_F02["F02 · 缩放竞态丢弃"]
  PD_RDR_010 --> PD_RDR_010_F03["F03 · 页面资源上限"]
  PD_RDR_010 --> PD_RDR_010_F04["F04 · 大PDF资源回收"]
  M_rdr --> PD_RDR_011["PD-RDR-011 · 目录、缩略图和文内搜索"]
  PD_RDR_011 --> PD_RDR_011_F01["F01 · PDF目录"]
  PD_RDR_011 --> PD_RDR_011_F02["F02 · 页面缩略图"]
  PD_RDR_011 --> PD_RDR_011_F03["F03 · 文内查找"]
  PD_RDR_011 --> PD_RDR_011_F04["F04 · 逐命中跳转"]
  PD_RDR_011 --> PD_RDR_011_F05["F05 · 顶部查找入口"]
  PD_RDR_011 --> PD_RDR_011_F06["F06 · 无文字反馈"]
  M_rdr --> PD_RDR_012["PD-RDR-012 · 外观、工具栏与全屏"]
  PD_RDR_012 --> PD_RDR_012_F01["F01 · 阅读外观"]
  PD_RDR_012 --> PD_RDR_012_F02["F02 · 工具栏显示"]
  PD_RDR_012 --> PD_RDR_012_F03["F03 · 全屏"]
  M_rdr --> PD_RDR_013["PD-RDR-013 · 双文献对照与单窗恢复"]
  PD_RDR_013 --> PD_RDR_013_F01["F01 · 第二篇选择"]
  PD_RDR_013 --> PD_RDR_013_F02["F02 · 双文献左右阅读"]
  PD_RDR_013 --> PD_RDR_013_F03["F03 · 独立阅读位置"]
  PD_RDR_013 --> PD_RDR_013_F04["F04 · 退出对照恢复"]
```

</details>
<!-- feature-mermaid-module-rdr:end -->

<a id="pd-rdr-001"></a>
#### PD-RDR-001 打开与稳定文献地址 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-rdr-001)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-requirements-delivery](engineering/2026-11-17-003-pm-requirements-delivery.md)；[2026-11-17-010-paper-new-tab](engineering/2026-11-17-010-paper-new-tab.md)；[2026-11-19-008-sidebar-order-and-menu](engineering/2026-11-19-008-sidebar-order-and-menu.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：不存在页面体验。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-RDR-001/F01 | 新标签打开论文 | 已有行为 | 未映射 | Q23／Q24：单篇打开子集通过 | 不适用 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-RDR-001/F02 | 稳定短链接 | 已有行为 | 未映射 | Q23／Q24：单篇打开子集通过 | 不适用 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-RDR-001/F03 | 页码深链接 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-001/F04 | 失效文件反馈 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |

<a id="pd-rdr-002"></a>
#### PD-RDR-002 默认布局与独立侧栏 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-rdr-002)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-20-017-reader-and-menu-batch](engineering/2026-11-20-017-reader-and-menu-batch.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)；[2026-11-22-021-authors-and-safe-source](engineering/2026-11-22-021-authors-and-safe-source.md)。盘点前总表有3条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：顶部导出按钮；右侧标签排序与名称；右侧标签验收；Venue 直接填写；文件夹直接管理；文件夹验收；发表信息与来源；重要度；DOI。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-RDR-002/F01 | 默认左右栏 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-002/F02 | 左栏开关 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-002/F03 | 右栏开关 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-002/F04 | 右栏标签排序 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-002/F05 | 资料字段布局 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-002/F06 | 资料重要度 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-002/F07 | 资料文件夹入口 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |

<a id="pd-rdr-003"></a>
#### PD-RDR-003 阅读布局与左右侧栏宽度 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-rdr-003)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-020-reader-space](engineering/2026-11-17-020-reader-space.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)；[2026-11-22-001-ai-send-feedback-footer-panel-widths](engineering/2026-11-22-001-ai-send-feedback-footer-panel-widths.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-RDR-003/F01 | 阅读布局选择 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-003/F02 | 左右分隔线拖动 | 已取消600px限制，按实际空间停住，两8px手柄独立；零宽恢复漂页／ARIA越界实测后修复 | 100项侧栏及邻接；共同961网页通过，不相加 | Chrome左右到近0再重抓拖回：页3／110%／草稿／另一侧宽不变，矩形不交 | 正式8421两侧边界回拖通过；首次2→1后未复现，待QA；原生200%／同次按住反向GUI／触屏未验 | 已部署8421，待独立QA；[ENG002](engineering/2026-11-26-002-reader-panel-source-summary.md) |
| PD-RDR-003/F03 | 宽度偏好恢复 | 当前浏览器跨论文宽度保留，临时视口只夹显示 | 宽度恢复／取消回归通过 | Chrome跨篇及刷新左395.994／右743.636一致；窄窗抽屉后恢复通过 | 其他设备／原生200%未验 | 已部署8421，自测／待QA；[ENG002](engineering/2026-11-26-002-reader-panel-source-summary.md) |
| PD-RDR-003/F04 | 双击复位 | 沿同一提交路径，仅恢复本侧默认 | 组件回归通过 | 本轮未做实际双击GUI | 触屏未验 | 待独立QA；[ENG002](engineering/2026-11-26-002-reader-panel-source-summary.md) |
| PD-RDR-003/F05 | 键盘调宽 | 同一实际边界及保锚路径，分数ARIA不越界 | 方向键／Esc／边界回归通过 | Chrome End到界后反向恢复8px空间，页码不变 | 原生200%未验 | 已部署8421，自测／待QA；[ENG002](engineering/2026-11-26-002-reader-panel-source-summary.md) |

<a id="pd-rdr-004"></a>
#### PD-RDR-004 原 PDF 显示与加载 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-rdr-004)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-18-003-pdf-opening-performance](engineering/2026-11-18-003-pdf-opening-performance.md)；[2026-11-18-004-pdf-opening-implementation](engineering/2026-11-18-004-pdf-opening-implementation.md)；[2026-11-22-016-reader-view-rotation](engineering/2026-11-22-016-reader-view-rotation.md)。
- 需一并核对的细则：阅读旋转；旋转验收。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-RDR-004/F01 | 原PDF加载 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-004/F02 | 首屏显示 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-004/F03 | 失败重试 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-004/F04 | 阅读视图旋转 | 已有行为 | 未映射 | Q23：普通文本四次旋转／哈希通过 | 不适用 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |
| PD-RDR-004/F05 | 原文件字节保留 | 已有行为 | 未映射 | Q23：普通文本四次旋转／哈希通过 | 不适用 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |

<a id="pd-rdr-005"></a>
#### PD-RDR-005 连续滚动与当前页 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-rdr-005)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-19-003-restriction-audit-assessment](engineering/2026-11-19-003-restriction-audit-assessment.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-RDR-005/F01 | 连续滚动 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-005/F02 | 当前页计算 | 候选修复：最大可见面积／普通同面积较上页；末页全可见且到底时末页优先 | ENG029合成controller回归；ENG024 IAB25%稳定45/45、Next禁用，恢复锚点独立 | QA-006/A01：45页完整可见，工具栏仍44／45 | 真实Chrome与45页PDF；其他几何矩阵未验 | 本轮实现／开发自测，待固定候选独立QA；原QA证据保留历史；[ENG024集成](engineering/2026-11-24-024-qa-r3-integration.md) |
| PD-RDR-005/F03 | 可见页同步 | 候选修复：显示页与恢复锚点分责，不修改旧来源 | ENG024先复现44/45后修复复测；全缩放／旋转与Chrome矩阵仍待独立QA | QA-006/A01：滚到底且稳定后仍44／45，再Next相同 | 真实Chrome／高视口；缩放／旋转全矩阵未验 | 本轮实现／开发自测，待固定候选独立QA；原QA证据保留历史；[ENG024集成](engineering/2026-11-24-024-qa-r3-integration.md) |

<a id="pd-rdr-006"></a>
#### PD-RDR-006 按钮、键盘与页码输入 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-rdr-006)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-RDR-006/F01 | 上下页按钮 | 有翻页行为；真实末页Next状态错误 | 未映射 | 旧Q23／Q24三页子集通过；QA-006/A01末页Next仍可点 | 真实Chrome45页样例；其他设备未验 | 待修复复测，不倒改旧样例；[QA-006](qa/2026-11-24-006-real-workflow-regression.md) |
| PD-RDR-006/F02 | PageUpDown | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-006/F03 | 页码输入 | 输入拒绝边界已有；末页显示／英文错误存在缺陷 | 未映射 | 旧三页子集通过；QA-006：0被拒回3正确但漏译，45跳转后框仍44 | 真实ChromeEnglish；其他输入与设备未全验 | 待分别复测；[QA-006](qa/2026-11-24-006-real-workflow-regression.md) |
| PD-RDR-006/F04 | 边界禁用 | 首末页禁用有行为；真实末页边界失败 | 未映射 | 旧三页子集通过；QA-006/A01末页Next未禁，回1后Previous禁用通过子集 | 真实Chrome45页样例 | 待修复复测；[QA-006](qa/2026-11-24-006-real-workflow-regression.md) |

<a id="pd-rdr-007"></a>
#### PD-RDR-007 恢复阅读位置 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-rdr-007)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-19-002-reading-position-correction](engineering/2026-11-19-002-reading-position-correction.md)；[2026-11-19-012-resume-prompt-toolbar](engineering/2026-11-19-012-resume-prompt-toolbar.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。盘点前总表有2条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-RDR-007/F01 | 30天内位置恢复 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-007/F02 | 超时从头 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-007/F03 | 显式续读 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-007/F04 | 真实阅读活动保存 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-007/F05 | 退出保存失败 | 普通退出位置后台收尾，不弹三选 | 串行位置写入相关测试；新退出GUI待核 | IAB下一页后立即返回，慢503迟到只提示不拦导航 | 真实断网／强制终止未验 | B0候选自测，已随ENG011部署8421／待独立QA；[ENG-20261127-001](engineering/2026-11-27-001-b0-reliability.md) |

<a id="pd-rdr-008"></a>
#### PD-RDR-008 缩放百分比与适宽 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-rdr-008)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-19-007-pdf-gesture-zoom](engineering/2026-11-19-007-pdf-gesture-zoom.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-RDR-008/F01 | 百分比缩放 | 手工缩放与适宽模式分开，非法输入拒绝 | 模式／resize／锚点／非法输入通过 | IAB144%收起目录933px不变 | 物理捏合／200%未验 | B0候选自测，已随ENG011部署8421／待独立QA；[ENG-20261127-001](engineering/2026-11-27-001-b0-reliability.md) |
| PD-RDR-008/F02 | 适宽 | 适宽跟随实际空间，手工100%不冒充适宽 | fit/manual转换通过 | IAB适宽无左栏889px→有左栏653px通过 | 跨设备未验 | B0候选自测，已随ENG011部署8421／待独立QA；[ENG-20261127-001](engineering/2026-11-27-001-b0-reliability.md) |
| PD-RDR-008/F03 | 触控板捏合 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-008/F04 | Ctrl滚轮 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-008/F05 | 缩放偏好 | 按篇记录模式及比例，重开重建适宽基准 | 偏好读写／损坏值回退通过 | 刷新恢复完整矩阵未验 | 其他浏览器未验 | B0候选自测，已随ENG011部署8421／待独立QA；[ENG-20261127-001](engineering/2026-11-27-001-b0-reliability.md) |

<a id="pd-rdr-009"></a>
#### PD-RDR-009 平移与手型 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-rdr-009)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-19-003-restriction-audit-assessment](engineering/2026-11-19-003-restriction-audit-assessment.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-RDR-009/F01 | 水平平移 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-009/F02 | 手型拖动 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-009/F03 | 可平移边界 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |

<a id="pd-rdr-010"></a>
#### PD-RDR-010 清晰度、缩放竞态与资源上限 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-rdr-010)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-19-007-pdf-gesture-zoom](engineering/2026-11-19-007-pdf-gesture-zoom.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-RDR-010/F01 | 高分辨率渲染 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-010/F02 | 缩放竞态丢弃 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-010/F03 | 页面资源上限 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-010/F04 | 大PDF资源回收 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |

<a id="pd-rdr-011"></a>
#### PD-RDR-011 目录、缩略图和文内搜索 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-rdr-011)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。
- 需一并核对的细则：顶部查找入口。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-RDR-011/F01 | PDF目录 | 目录错误与无目录分开，原位重试 | 目录错误／迟到跨篇回包通过 | IAB503→重试恢复两章节／页1通过 | 复杂PDF未全验 | B0候选自测，已随ENG011部署8421／待独立QA；[ENG-20261127-001](engineering/2026-11-27-001-b0-reliability.md) |
| PD-RDR-011/F02 | 页面缩略图 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-011/F03 | 文内查找 | 已有行为 | 未映射 | Q23：八命中跳第七处通过 | 不适用 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |
| PD-RDR-011/F04 | 逐命中跳转 | 已有行为 | 未映射 | Q23：八命中跳第七处通过 | 不适用 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |
| PD-RDR-011/F05 | 顶部查找入口 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-011/F06 | 无文字反馈 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |

<a id="pd-rdr-012"></a>
#### PD-RDR-012 外观、工具栏与全屏 · P2

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-rdr-012)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-RDR-012/F01 | 阅读外观 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-012/F02 | 工具栏显示 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-012/F03 | 全屏 | 弹层宿主统一当前fullscreenElement或body | portal宿主／相邻组件通过 | IAB实际点全屏被拒，BLOCKED | 原生全屏菜单可用性未证 | B0候选自测，已随ENG011部署8421／待独立QA；[ENG-20261127-001](engineering/2026-11-27-001-b0-reliability.md) |

<a id="pd-rdr-013"></a>
#### PD-RDR-013 双文献对照与单窗恢复 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-rdr-013)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-RDR-013/F01 | 第二篇选择 | Q21记录未实现；当前待复核 | 未映射 | 未验 | 不适用 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |
| PD-RDR-013/F02 | 双文献左右阅读 | Q21记录未实现；当前待复核 | 未映射 | 未验 | 不适用 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |
| PD-RDR-013/F03 | 独立阅读位置 | Q21记录未实现；当前待复核 | 未映射 | 未验 | 不适用 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |
| PD-RDR-013/F04 | 退出对照恢复 | Q21记录未实现；当前待复核 | 未映射 | 未验 | 不适用 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |

<a id="module-sel"></a>
### 正文选字与浮条（SEL）

<!-- feature-mermaid-module-sel:start -->
<details>
<summary>展开完整功能树图（8个主节点，31个子功能／控制点）</summary>

```mermaid
flowchart LR
  M_sel["正文选字与浮条（SEL）"]
  M_sel --> PD_SEL_001["PD-SEL-001 · 单击正文"]
  PD_SEL_001 --> PD_SEL_001_F01["F01 · 单击正文清选区"]
  PD_SEL_001 --> PD_SEL_001_F02["F02 · 链接点击"]
  PD_SEL_001 --> PD_SEL_001_F03["F03 · 空白点击"]
  M_sel --> PD_SEL_002["PD-SEL-002 · 双击选中完整词"]
  PD_SEL_002 --> PD_SEL_002_F01["F01 · 完整词双击"]
  PD_SEL_002 --> PD_SEL_002_F02["F02 · 连字符词边界"]
  PD_SEL_002 --> PD_SEL_002_F03["F03 · 音标与特殊符号边界"]
  M_sel --> PD_SEL_003["PD-SEL-003 · 按字符拖选与反向选择"]
  PD_SEL_003 --> PD_SEL_003_F01["F01 · 字符拖选"]
  PD_SEL_003 --> PD_SEL_003_F02["F02 · 反向拖选"]
  PD_SEL_003 --> PD_SEL_003_F03["F03 · 跨行选区"]
  PD_SEL_003 --> PD_SEL_003_F04["F04 · 精确原文保留"]
  M_sel --> PD_SEL_004["PD-SEL-004 · 多段与跨页追加"]
  PD_SEL_004 --> PD_SEL_004_F01["F01 · 多段追加"]
  PD_SEL_004 --> PD_SEL_004_F02["F02 · 跨页追加"]
  PD_SEL_004 --> PD_SEL_004_F03["F03 · 片段次序"]
  PD_SEL_004 --> PD_SEL_004_F04["F04 · 段数反馈"]
  M_sel --> PD_SEL_005["PD-SEL-005 · 淡蓝色反馈与复制"]
  PD_SEL_005 --> PD_SEL_005_F01["F01 · 淡蓝选区反馈"]
  PD_SEL_005 --> PD_SEL_005_F02["F02 · 原生复制"]
  PD_SEL_005 --> PD_SEL_005_F03["F03 · 浮条复制"]
  PD_SEL_005 --> PD_SEL_005_F04["F04 · 多段复制顺序"]
  M_sel --> PD_SEL_006["PD-SEL-006 · 浮条内容、翻译设置和禁用项"]
  PD_SEL_006 --> PD_SEL_006_F01["F01 · 七图标浮条"]
  PD_SEL_006 --> PD_SEL_006_F02["F02 · 名称提示"]
  PD_SEL_006 --> PD_SEL_006_F03["F03 · 禁用原因"]
  PD_SEL_006 --> PD_SEL_006_F04["F04 · 默认翻译来源菜单"]
  PD_SEL_006 --> PD_SEL_006_F05["F05 · 长选区行为设置"]
  M_sel --> PD_SEL_007["PD-SEL-007 · 浮条位置与跟随"]
  PD_SEL_007 --> PD_SEL_007_F01["F01 · 选区附近定位"]
  PD_SEL_007 --> PD_SEL_007_F02["F02 · 滚动跟随"]
  PD_SEL_007 --> PD_SEL_007_F03["F03 · 窗口边缘避让"]
  PD_SEL_007 --> PD_SEL_007_F04["F04 · 离屏收起"]
  M_sel --> PD_SEL_008["PD-SEL-008 · 清理动作与功能区保留"]
  PD_SEL_008 --> PD_SEL_008_F01["F01 · 正文清理选区"]
  PD_SEL_008 --> PD_SEL_008_F02["F02 · 功能区保留选区"]
  PD_SEL_008 --> PD_SEL_008_F03["F03 · 截图手型模式暂停"]
  PD_SEL_008 --> PD_SEL_008_F04["F04 · 恢复选区与草稿"]
```

</details>
<!-- feature-mermaid-module-sel:end -->

<a id="pd-sel-001"></a>
#### PD-SEL-001 单击正文 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-sel-001)。代码／规则位置：[app/web/src/reader/SelectionToolbar.jsx](../app/web/src/reader/SelectionToolbar.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-19-003-restriction-audit-assessment](engineering/2026-11-19-003-restriction-audit-assessment.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-SEL-001/F01 | 单击正文清选区 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-001/F02 | 链接点击 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-001/F03 | 空白点击 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |

<a id="pd-sel-002"></a>
#### PD-SEL-002 双击选中完整词 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-sel-002)。代码／规则位置：[app/web/src/reader/SelectionToolbar.jsx](../app/web/src/reader/SelectionToolbar.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-SEL-002/F01 | 完整词双击 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-002/F02 | 连字符词边界 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-002/F03 | 音标与特殊符号边界 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |

<a id="pd-sel-003"></a>
#### PD-SEL-003 按字符拖选与反向选择 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-sel-003)。代码／规则位置：[app/web/src/reader/SelectionToolbar.jsx](../app/web/src/reader/SelectionToolbar.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-SEL-003/F01 | 字符拖选 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-003/F02 | 反向拖选 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-003/F03 | 跨行选区 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-003/F04 | 精确原文保留 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |

<a id="pd-sel-004"></a>
#### PD-SEL-004 多段与跨页追加 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-sel-004)。代码／规则位置：[app/web/src/reader/SelectionToolbar.jsx](../app/web/src/reader/SelectionToolbar.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-SEL-004/F01 | 多段追加 | 确证同文档文字层范围减去跨次局部重叠 | 37项相关自动通过；非原生RangeGUI | 原生重复拖选／保存／定位NOT_RUN | 触屏／跨浏览器未验 | B0候选自测，已随ENG011部署8421／待独立QA；[ENG-20261127-001](engineering/2026-11-27-001-b0-reliability.md) |
| PD-SEL-004/F02 | 跨页追加 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-004/F03 | 片段次序 | 保追加顺序，不同位置同字不误删；旧无证据不猜 | 分割／逆向／跨页／旧值回归通过 | 本轮原生选文NOT_RUN | 真实设备未验 | B0候选自测，已随ENG011部署8421／待独立QA；[ENG-20261127-001](engineering/2026-11-27-001-b0-reliability.md) |
| PD-SEL-004/F04 | 段数反馈 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |

<a id="pd-sel-005"></a>
#### PD-SEL-005 淡蓝色反馈与复制 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-sel-005)。代码／规则位置：[app/web/src/reader/SelectionToolbar.jsx](../app/web/src/reader/SelectionToolbar.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-SEL-005/F01 | 淡蓝选区反馈 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-005/F02 | 原生复制 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-005/F03 | 浮条复制 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-005/F04 | 多段复制顺序 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |

<a id="pd-sel-006"></a>
#### PD-SEL-006 浮条内容、翻译设置和禁用项 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-sel-006)。代码／规则位置：[app/web/src/reader/SelectionToolbar.jsx](../app/web/src/reader/SelectionToolbar.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)；[2026-11-22-017-popup-density-and-dictionary-audio](engineering/2026-11-22-017-popup-density-and-dictionary-audio.md)。
- 需一并核对的细则：统一查词与翻译；统一入口验收。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-SEL-006/F01 | 七图标浮条 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-006/F02 | 名称提示 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-006/F03 | 禁用原因 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-006/F04 | 默认翻译来源菜单 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-006/F05 | 长选区行为设置 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |

<a id="pd-sel-007"></a>
#### PD-SEL-007 浮条位置与跟随 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-sel-007)。代码／规则位置：[app/web/src/reader/SelectionToolbar.jsx](../app/web/src/reader/SelectionToolbar.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-SEL-007/F01 | 选区附近定位 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-007/F02 | 滚动跟随 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-007/F03 | 窗口边缘避让 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-007/F04 | 离屏收起 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |

<a id="pd-sel-008"></a>
#### PD-SEL-008 清理动作与功能区保留 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-sel-008)。代码／规则位置：[app/web/src/reader/SelectionToolbar.jsx](../app/web/src/reader/SelectionToolbar.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-SEL-008/F01 | 正文清理选区 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-008/F02 | 功能区保留选区 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-008/F03 | 截图手型模式暂停 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-008/F04 | 恢复选区与草稿 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |

<a id="module-stc"></a>
### 查词与选区翻译（STC）

<!-- feature-mermaid-module-stc:start -->
<details>
<summary>展开完整功能树图（8个主节点，42个子功能／控制点）</summary>

```mermaid
flowchart LR
  M_stc["查词与选区翻译（STC）"]
  M_stc --> PD_STC_001["PD-STC-001 · 长短边界与自动开卡"]
  PD_STC_001 --> PD_STC_001_F01["F01 · 短词长段判别"]
  PD_STC_001 --> PD_STC_001_F02["F02 · 长选区自动开卡"]
  PD_STC_001 --> PD_STC_001_F03["F03 · 工具栏模式"]
  PD_STC_001 --> PD_STC_001_F04["F04 · 自动开卡不外发"]
  M_stc --> PD_STC_002["PD-STC-002 · 查词的一次点击查询"]
  PD_STC_002 --> PD_STC_002_F01["F01 · 一次点击查词"]
  PD_STC_002 --> PD_STC_002_F02["F02 · 来源选择"]
  PD_STC_002 --> PD_STC_002_F03["F03 · 切来源重新查询"]
  PD_STC_002 --> PD_STC_002_F04["F04 · 重复来源不重查"]
  PD_STC_002 --> PD_STC_002_F05["F05 · 原声发音"]
  PD_STC_002 --> PD_STC_002_F06["F06 · 英美音标"]
  PD_STC_002 --> PD_STC_002_F07["F07 · 无结果反馈"]
  M_stc --> PD_STC_003["PD-STC-003 · 选区翻译的一次点击与浮窗"]
  PD_STC_003 --> PD_STC_003_F01["F01 · 一次点击选区翻译"]
  PD_STC_003 --> PD_STC_003_F02["F02 · 附近结果浮窗"]
  PD_STC_003 --> PD_STC_003_F03["F03 · 排版换行清理"]
  PD_STC_003 --> PD_STC_003_F04["F04 · 跨页来源"]
  PD_STC_003 --> PD_STC_003_F05["F05 · 输入无效拒绝"]
  M_stc --> PD_STC_004["PD-STC-004 · 卡片移动、边框缩放、关闭与草稿"]
  PD_STC_004 --> PD_STC_004_F01["F01 · 卡片拖动"]
  PD_STC_004 --> PD_STC_004_F02["F02 · 八向缩放"]
  PD_STC_004 --> PD_STC_004_F03["F03 · 自适应内容高度"]
  PD_STC_004 --> PD_STC_004_F04["F04 · 最大化还原"]
  PD_STC_004 --> PD_STC_004_F05["F05 · 尺寸偏好"]
  PD_STC_004 --> PD_STC_004_F06["F06 · 关闭草稿保护"]
  M_stc --> PD_STC_005["PD-STC-005 · 任务与选区身份"]
  PD_STC_005 --> PD_STC_005_F01["F01 · 选区快照"]
  PD_STC_005 --> PD_STC_005_F02["F02 · 任务身份"]
  PD_STC_005 --> PD_STC_005_F03["F03 · 迟到结果丢弃"]
  PD_STC_005 --> PD_STC_005_F04["F04 · 切来源隔离"]
  M_stc --> PD_STC_006["PD-STC-006 · 查词结果与译文编辑"]
  PD_STC_006 --> PD_STC_006_F01["F01 · 词典结构化释义"]
  PD_STC_006 --> PD_STC_006_F02["F02 · 译文编辑"]
  PD_STC_006 --> PD_STC_006_F03["F03 · 复制结果"]
  PD_STC_006 --> PD_STC_006_F04["F04 · 出处按需查看"]
  PD_STC_006 --> PD_STC_006_F05["F05 · 紧凑来源菜单"]
  M_stc --> PD_STC_007["PD-STC-007 · 慢响应、部分失败与重试"]
  PD_STC_007 --> PD_STC_007_F01["F01 · 加载状态"]
  PD_STC_007 --> PD_STC_007_F02["F02 · 超时错误"]
  PD_STC_007 --> PD_STC_007_F03["F03 · 部分结果"]
  PD_STC_007 --> PD_STC_007_F04["F04 · 失败段重试"]
  PD_STC_007 --> PD_STC_007_F05["F05 · 结果不明不重发"]
  M_stc --> PD_STC_008["PD-STC-008 · 结果保存与防重复"]
  PD_STC_008 --> PD_STC_008_F01["F01 · 保存生词"]
  PD_STC_008 --> PD_STC_008_F02["F02 · 保存摘录"]
  PD_STC_008 --> PD_STC_008_F03["F03 · 原文片段锚点"]
  PD_STC_008 --> PD_STC_008_F04["F04 · 同任务幂等保存"]
  PD_STC_008 --> PD_STC_008_F05["F05 · 已存笔记原ID编辑"]
  PD_STC_008 --> PD_STC_008_F06["F06 · 部分结果保存"]
```

</details>
<!-- feature-mermaid-module-stc:end -->

<a id="pd-stc-001"></a>
#### PD-STC-001 长短边界与自动开卡 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-stc-001)。代码／规则位置：[app/web/src/translation/SelectionTranslation.jsx](../app/web/src/translation/SelectionTranslation.jsx)、[app/web/src/translation/DictionaryResult.jsx](../app/web/src/translation/DictionaryResult.jsx)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-21-007-referer-venue-lookup-list](engineering/2026-11-21-007-referer-venue-lookup-list.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-STC-001/F01 | 短词长段判别 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-001/F02 | 长选区自动开卡 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-001/F03 | 工具栏模式 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-001/F04 | 自动开卡不外发 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="pd-stc-002"></a>
#### PD-STC-002 查词的一次点击查询 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-stc-002)。代码／规则位置：[app/web/src/translation/SelectionTranslation.jsx](../app/web/src/translation/SelectionTranslation.jsx)、[app/web/src/translation/DictionaryResult.jsx](../app/web/src/translation/DictionaryResult.jsx)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-17-015-dictionary-interactions](engineering/2026-11-17-015-dictionary-interactions.md)；[2026-11-22-017-popup-density-and-dictionary-audio](engineering/2026-11-22-017-popup-density-and-dictionary-audio.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-STC-002/F01 | 一次点击查词 | 已有行为 | 未映射 | Q23：合成词一次请求通过 | 真实词典未验 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |
| PD-STC-002/F02 | 来源选择 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-002/F03 | 切来源重新查询 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-002/F04 | 重复来源不重查 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-002/F05 | 原声发音 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-002/F06 | 英美音标 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-002/F07 | 无结果反馈 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="pd-stc-003"></a>
#### PD-STC-003 选区翻译的一次点击与浮窗 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-stc-003)。代码／规则位置：[app/web/src/translation/SelectionTranslation.jsx](../app/web/src/translation/SelectionTranslation.jsx)、[app/web/src/translation/DictionaryResult.jsx](../app/web/src/translation/DictionaryResult.jsx)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-17-003-pm-requirements-delivery](engineering/2026-11-17-003-pm-requirements-delivery.md)；[2026-11-20-003-selection-note-save](engineering/2026-11-20-003-selection-note-save.md)。盘点前总表有2条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-STC-003/F01 | 一次点击选区翻译 | 已有行为 | Q24：载荷核对通过 | Q24：同页跨行子集通过；跨页未验 | 真实提供方未验 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-STC-003/F02 | 附近结果浮窗 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-003/F03 | 排版换行清理 | 已有行为 | Q24：载荷核对通过 | Q24：同页跨行子集通过；跨页未验 | 真实提供方未验 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-STC-003/F04 | 跨页来源 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-003/F05 | 输入无效拒绝 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="pd-stc-004"></a>
#### PD-STC-004 卡片移动、边框缩放、关闭与草稿 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-stc-004)。代码／规则位置：[app/web/src/translation/SelectionTranslation.jsx](../app/web/src/translation/SelectionTranslation.jsx)、[app/web/src/translation/DictionaryResult.jsx](../app/web/src/translation/DictionaryResult.jsx)。
- 实现线索：[2026-11-19-013-compact-dictionary-card](engineering/2026-11-19-013-compact-dictionary-card.md)；[2026-11-22-012-dictionary-sizes-and-audio](engineering/2026-11-22-012-dictionary-sizes-and-audio.md)；[2026-11-22-017-popup-density-and-dictionary-audio](engineering/2026-11-22-017-popup-density-and-dictionary-audio.md)。盘点前总表有2条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-STC-004/F01 | 卡片拖动 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-004/F02 | 八向缩放 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-004/F03 | 自适应内容高度 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-004/F04 | 最大化还原 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-004/F05 | 尺寸偏好 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-004/F06 | 关闭草稿保护 | r12原100/110与本例布局变化恢复RETEST_PASS | 原生两行/99字A与75,639字B/两503/刷新/真关页 | 适宽/右栏360→400/滚动后Edit同原key、唯一原task原source收藏/fresh同ID全文，额外provider0 | helper异位/页/PDF负对照不冒实际GUI；原生200/IME/offline未验 | [r12证据及边界](qa/2026-11-26-001-whole-product-review-assessment.md#eng014-r12-scale-retest-results)，A22只关列明条件，RT09/10仍FAIL |

<a id="pd-stc-005"></a>
#### PD-STC-005 任务与选区身份 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-stc-005)。代码／规则位置：[app/web/src/translation/SelectionTranslation.jsx](../app/web/src/translation/SelectionTranslation.jsx)、[app/web/src/translation/DictionaryResult.jsx](../app/web/src/translation/DictionaryResult.jsx)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。盘点前总表有2条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-STC-005/F01 | 选区快照 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-005/F02 | 任务身份 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-005/F03 | 迟到结果丢弃 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-005/F04 | 切来源隔离 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="pd-stc-006"></a>
#### PD-STC-006 查词结果与译文编辑 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-stc-006)。代码／规则位置：[app/web/src/translation/SelectionTranslation.jsx](../app/web/src/translation/SelectionTranslation.jsx)、[app/web/src/translation/DictionaryResult.jsx](../app/web/src/translation/DictionaryResult.jsx)。
- 实现线索：[2026-11-19-013-compact-dictionary-card](engineering/2026-11-19-013-compact-dictionary-card.md)；[2026-11-22-012-dictionary-sizes-and-audio](engineering/2026-11-22-012-dictionary-sizes-and-audio.md)；[2026-11-22-017-popup-density-and-dictionary-audio](engineering/2026-11-22-017-popup-density-and-dictionary-audio.md)。盘点前总表有2条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：菜单与内容自适应。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-STC-006/F01 | 词典结构化释义 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-006/F02 | 译文编辑 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-006/F03 | 复制结果 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-006/F04 | 出处按需查看 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-006/F05 | 紧凑来源菜单 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="pd-stc-007"></a>
#### PD-STC-007 慢响应、部分失败与重试 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-stc-007)。代码／规则位置：[app/web/src/translation/SelectionTranslation.jsx](../app/web/src/translation/SelectionTranslation.jsx)、[app/web/src/translation/DictionaryResult.jsx](../app/web/src/translation/DictionaryResult.jsx)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-17-003-pm-requirements-delivery](engineering/2026-11-17-003-pm-requirements-delivery.md)。盘点前总表有2条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-STC-007/F01 | 加载状态 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-007/F02 | 超时错误 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-007/F03 | 部分结果 | 有实际文字可保原类别收藏，保存时未完成状态独立保留 | ENG012截断模型／部分API／补缺后不覆盖及备份恢复实际API通过 | QA024／027实际原生多词截断→保存摘录→编辑→补译／关联Retry／重开，原坐标和保存时未完成保留 | 真实提供方／设备、浏览器原生200%及未声明组合未验；GUI备份下载工具受阻保留 | 限定范围独立QA024–027通过；已部署ENG012/r3到8421，实际Chrome冒烟通过；[证据](engineering/2026-11-27-012-translation-note-saving.md#deployment-results) |
| PD-STC-007/F04 | 失败段重试 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-007/F05 | 结果不明不重发 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="pd-stc-008"></a>
#### PD-STC-008 结果保存与防重复 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-stc-008)。代码／规则位置：[app/web/src/translation/SelectionTranslation.jsx](../app/web/src/translation/SelectionTranslation.jsx)、[app/web/src/translation/DictionaryResult.jsx](../app/web/src/translation/DictionaryResult.jsx)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。盘点前总表有3条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-STC-008/F01 | 保存生词 | 原生词类别保留；部分词典结果一次保存，不读编辑草稿 | 原已有证据保留；ENG012词典partial真实API／音标无音频地址用例通过 | QA024实际词典历史一次存为vocabulary，原词／释义和已有音标保留；正式Chrome已有查词历史可读 | 真实提供方／设备、浏览器原生200%及未声明组合未验；GUI备份下载工具受阻保留 | 限定范围独立QA024–027通过；已部署ENG012/r3到8421，实际Chrome冒烟通过；[证据](engineering/2026-11-27-012-translation-note-saving.md#deployment-results) |
| PD-STC-008/F02 | 保存摘录 | 部分译文可直接保存摘录；保来源和保存时状态 | ENG012真实API部分／跨链归属／空结果拒绝及重存并发通过；旧Q24范围保留 | QA024／027实际原生选区部分保存、个人编辑／后补不覆盖；再存后原页／quote／坐标一致 | 真实提供方／设备、浏览器原生200%及未声明组合未验；GUI备份下载工具受阻保留 | 限定范围独立QA024–027通过；已部署ENG012/r3到8421，实际Chrome冒烟通过；[证据](engineering/2026-11-27-012-translation-note-saving.md#deployment-results) |
| PD-STC-008/F03 | 原文片段锚点 | 已有行为 | Q24：落盘核对通过 | Q24：同页跨行／原ID编辑通过 | 不适用 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-STC-008/F04 | 同任务幂等保存 | 保存重放同ID；删后明确recreate和原被删ID才新建，同轮并发唯一 | 4线程重存、旧请求／过时ID拒绝、两入口单结果同ID及未知回包冻结Retry通过 | QA024／025／027旧请求409、双击唯一新ID、三代ID及跨入口／刷新同ID均有实际GUI和HTTP证据 | 真实提供方／设备、浏览器原生200%及未声明组合未验；GUI备份下载工具受阻保留 | 限定范围独立QA024–027通过；已部署ENG012/r3到8421，实际Chrome冒烟通过；[证据](engineering/2026-11-27-012-translation-note-saving.md#deployment-results) |
| PD-STC-008/F05 | 已存笔记原ID编辑 | 已有行为 | Q24：落盘核对通过 | Q24：同页跨行／原ID编辑通过 | 不适用 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-STC-008/F06 | 部分结果保存 | 有内容即保存；无内容禁用；新source_json保保存时未完成／未知，不改正文 | 截断模型／API部分／完成后不重标、旧行{}一次升级及恢复JSON验证通过 | QA024／027部分结果原类别可存；保存时状态不随补译改写；QA024／025真实备份恢复保关联和来源 | 真实提供方／设备、浏览器原生200%及未声明组合未验；GUI备份下载工具受阻保留 | 限定范围独立QA024–027通过；已部署ENG012/r3到8421，实际Chrome冒烟通过；[证据](engineering/2026-11-27-012-translation-note-saving.md#deployment-results) |

<a id="module-nte"></a>
### 笔记与标注（NTE）

<!-- feature-mermaid-module-nte:start -->
<details>
<summary>展开完整功能树图（12个主节点，59个子功能／控制点）</summary>

```mermaid
flowchart LR
  M_nte["笔记与标注（NTE）"]
  M_nte --> PD_NTE_001["PD-NTE-001 · 即时高亮"]
  PD_NTE_001 --> PD_NTE_001_F01["F01 · 选区高亮"]
  PD_NTE_001 --> PD_NTE_001_F02["F02 · 高亮颜色"]
  PD_NTE_001 --> PD_NTE_001_F03["F03 · 高亮即时持久化"]
  PD_NTE_001 --> PD_NTE_001_F04["F04 · 高亮来源"]
  M_nte --> PD_NTE_002["PD-NTE-002 · 摘录与来源分离"]
  PD_NTE_002 --> PD_NTE_002_F01["F01 · 原文与个人正文分离"]
  PD_NTE_002 --> PD_NTE_002_F02["F02 · 摘录编辑"]
  PD_NTE_002 --> PD_NTE_002_F03["F03 · 跨页片段来源"]
  M_nte --> PD_NTE_003["PD-NTE-003 · 自由笔记与双击空白"]
  PD_NTE_003 --> PD_NTE_003_F01["F01 · 新建自由笔记"]
  PD_NTE_003 --> PD_NTE_003_F02["F02 · 正文空白双击"]
  PD_NTE_003 --> PD_NTE_003_F03["F03 · 归属页"]
  PD_NTE_003 --> PD_NTE_003_F04["F04 · 空笔记取消"]
  M_nte --> PD_NTE_004["PD-NTE-004 · 笔记与标注分组、数量及全库入口"]
  PD_NTE_004 --> PD_NTE_004_F01["F01 · 笔记标注分类"]
  PD_NTE_004 --> PD_NTE_004_F02["F02 · 类别数量"]
  PD_NTE_004 --> PD_NTE_004_F03["F03 · 筛选浮层"]
  PD_NTE_004 --> PD_NTE_004_F04["F04 · 全库入口"]
  PD_NTE_004 --> PD_NTE_004_F05["F05 · 短卡片密度"]
  PD_NTE_004 --> PD_NTE_004_F06["F06 · 来源页呈现"]
  PD_NTE_004 --> PD_NTE_004_F07["F07 · 空态"]
  PD_NTE_004 --> PD_NTE_004_F08["F08 · 保存文案"]
  M_nte --> PD_NTE_005["PD-NTE-005 · 笔记定位与编辑"]
  PD_NTE_005 --> PD_NTE_005_F01["F01 · 定位原文"]
  PD_NTE_005 --> PD_NTE_005_F02["F02 · 未知来源提示"]
  PD_NTE_005 --> PD_NTE_005_F03["F03 · 编辑原对象"]
  PD_NTE_005 --> PD_NTE_005_F04["F04 · 原页与滚动保留"]
  M_nte --> PD_NTE_006["PD-NTE-006 · Markdown、公式、本地图片与标签"]
  PD_NTE_006 --> PD_NTE_006_F01["F01 · Markdown编辑预览"]
  PD_NTE_006 --> PD_NTE_006_F02["F02 · 公式"]
  PD_NTE_006 --> PD_NTE_006_F03["F03 · 本地插图"]
  PD_NTE_006 --> PD_NTE_006_F04["F04 · 链接"]
  PD_NTE_006 --> PD_NTE_006_F05["F05 · 笔记标签"]
  PD_NTE_006 --> PD_NTE_006_F06["F06 · 颜色选择"]
  PD_NTE_006 --> PD_NTE_006_F07["F07 · 编辑快捷键"]
  M_nte --> PD_NTE_007["PD-NTE-007 · 截图笔记"]
  PD_NTE_007 --> PD_NTE_007_F01["F01 · 区域截图"]
  PD_NTE_007 --> PD_NTE_007_F02["F02 · 截图来源坐标"]
  PD_NTE_007 --> PD_NTE_007_F03["F03 · 截图保存"]
  PD_NTE_007 --> PD_NTE_007_F04["F04 · 截图查看"]
  M_nte --> PD_NTE_008["PD-NTE-008 · 绘图和 PDF 自由文字"]
  PD_NTE_008 --> PD_NTE_008_F01["F01 · 自由绘图"]
  PD_NTE_008 --> PD_NTE_008_F02["F02 · PDF文字标注"]
  PD_NTE_008 --> PD_NTE_008_F03["F03 · 绘图样式"]
  PD_NTE_008 --> PD_NTE_008_F04["F04 · 笔画编辑"]
  PD_NTE_008 --> PD_NTE_008_F05["F05 · 绘图保存"]
  M_nte --> PD_NTE_009["PD-NTE-009 · 排序、删除与撤销重做"]
  PD_NTE_009 --> PD_NTE_009_F01["F01 · 笔记顺序"]
  PD_NTE_009 --> PD_NTE_009_F02["F02 · 笔记删除"]
  PD_NTE_009 --> PD_NTE_009_F03["F03 · 撤销"]
  PD_NTE_009 --> PD_NTE_009_F04["F04 · 重做"]
  PD_NTE_009 --> PD_NTE_009_F05["F05 · 共享篇内历史"]
  M_nte --> PD_NTE_010["PD-NTE-010 · 全库笔记按时间或标签整理"]
  PD_NTE_010 --> PD_NTE_010_F01["F01 · 全库日期分组"]
  PD_NTE_010 --> PD_NTE_010_F02["F02 · 标签整理"]
  PD_NTE_010 --> PD_NTE_010_F03["F03 · 笔记搜索"]
  PD_NTE_010 --> PD_NTE_010_F04["F04 · 分页"]
  PD_NTE_010 --> PD_NTE_010_F05["F05 · 按论文来源过滤"]
  M_nte --> PD_NTE_011["PD-NTE-011 · 带原文语境的生词回顾"]
  PD_NTE_011 --> PD_NTE_011_F01["F01 · 生词隐藏释义"]
  PD_NTE_011 --> PD_NTE_011_F02["F02 · 逐词揭示"]
  PD_NTE_011 --> PD_NTE_011_F03["F03 · 切词复习"]
  PD_NTE_011 --> PD_NTE_011_F04["F04 · 原文语境"]
  PD_NTE_011 --> PD_NTE_011_F05["F05 · 缺来源反馈"]
  M_nte --> PD_NTE_012["PD-NTE-012 · 生词笔记的紧凑显示"]
  PD_NTE_012 --> PD_NTE_012_F01["F01 · 紧凑词头"]
  PD_NTE_012 --> PD_NTE_012_F02["F02 · 英美音标一行"]
  PD_NTE_012 --> PD_NTE_012_F03["F03 · 短释义"]
  PD_NTE_012 --> PD_NTE_012_F04["F04 · 按需来源"]
  PD_NTE_012 --> PD_NTE_012_F05["F05 · 长内容展开"]
```

</details>
<!-- feature-mermaid-module-nte:end -->

<a id="pd-nte-001"></a>
#### PD-NTE-001 即时高亮 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-nte-001)。代码／规则位置：[app/web/src/notes](../app/web/src/notes)、[app/backend/notes](../app/backend/notes)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NTE-001/F01 | 选区高亮 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-001/F02 | 高亮颜色 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-001/F03 | 高亮即时持久化 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-001/F04 | 高亮来源 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-nte-002"></a>
#### PD-NTE-002 摘录与来源分离 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-nte-002)。代码／规则位置：[app/web/src/notes](../app/web/src/notes)、[app/backend/notes](../app/backend/notes)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NTE-002/F01 | 原文与个人正文分离 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-002/F02 | 摘录编辑 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-002/F03 | 跨页片段来源 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-nte-003"></a>
#### PD-NTE-003 自由笔记与双击空白 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-nte-003)。代码／规则位置：[app/web/src/notes](../app/web/src/notes)、[app/backend/notes](../app/backend/notes)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NTE-003/F01 | 新建自由笔记 | 已有行为 | 未映射 | Q23：第3页自由笔记通过 | 不适用 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |
| PD-NTE-003/F02 | 正文空白双击 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-003/F03 | 归属页 | 已有行为 | 未映射 | Q23：第3页自由笔记通过 | 不适用 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |
| PD-NTE-003/F04 | 空笔记取消 | 空自由笔记不创建，普通关闭无确认 | 空内容／私有草稿通过 | IAB新建空编辑器→关闭仍2条／零POST通过 | 无提供方依赖 | B0候选自测，已随ENG011部署8421／待独立QA；[ENG-20261127-001](engineering/2026-11-27-001-b0-reliability.md) |

<a id="pd-nte-004"></a>
#### PD-NTE-004 笔记与标注分组、数量及全库入口 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-nte-004)。代码／规则位置：[app/web/src/notes](../app/web/src/notes)、[app/backend/notes](../app/backend/notes)。
- 实现线索：[2026-11-19-015-task-review-batch](engineering/2026-11-19-015-task-review-batch.md)；[2026-11-20-009-note-page-label](engineering/2026-11-20-009-note-page-label.md)；[2026-11-20-017-reader-and-menu-batch](engineering/2026-11-20-017-reader-and-menu-batch.md)。
- 需一并核对的细则：空状态与密度；空状态；保存文案；笔记和标注密度；页码呈现；笔记接口的不存在资源。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NTE-004/F01 | 笔记标注分类 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-004/F02 | 类别数量 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-004/F03 | 筛选浮层 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-004/F04 | 全库入口 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-004/F05 | 短卡片密度 | 候选修复：scoped12px及引用间距；原覆盖缺陷待独立复测 | ENG029样式／交互自测；ENG024 IAB短例高129.695px、字号未缩 | QA-003/A01：短摘录178px，12px规则被23px覆盖 | 1280×720合成库；全类型／200%未验 | 本轮实现／开发自测，待固定候选独立QA；原QA证据保留历史；[ENG024集成](engineering/2026-11-24-024-qa-r3-integration.md) |
| PD-NTE-004/F06 | 来源页呈现 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-004/F07 | 空态 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-004/F08 | 保存文案 | 候选修正：中文页脚无前导空格，英文实际调用命中字典 | ENG024 IAB390英文页脚可见，非法页码错误译文与焦点通过子集 | ENG自测：阅读器页脚可见 | 本地操作不涉及提供方 | 本轮实现／开发自测，待固定候选独立QA；原QA证据保留历史；[ENG024集成](engineering/2026-11-24-024-qa-r3-integration.md) |

<a id="pd-nte-005"></a>
#### PD-NTE-005 笔记定位与编辑 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-nte-005)。代码／规则位置：[app/web/src/notes](../app/web/src/notes)、[app/backend/notes](../app/backend/notes)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NTE-005/F01 | 定位原文 | AI笔记跨页保存来源有缺陷 | 未映射；旧全量通过未拦截组合缺陷 | Q24D/A01：第1页提问后第3页保存错误定位3页 | 假模型样例；真实模型未验，本地定位无需提供方 | 待修复复测；[Q24D](qa/2026-11-24-002-design-meta-feature-audit.md) |
| PD-NTE-005/F02 | 未知来源提示 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-005/F03 | 编辑原对象 | B0原对象自动保存；新候选“查看”只读／显式编辑、正文与可靠来源分开 | 旧正文不写／CAS同ID／标签不重写／成功写失败读等自动覆盖；共同1037网页／1540后端不作本叶总数 | IAB原问题／片段／附图、编辑关闭重开原ID及503恢复通过子集 | Chrome／原生200%／设备未验；复制／实际笔记包下载BLOCKED | NTE-A09原QA FAIL仍保留，ENG修复自测待新独立复测；已随ENG011部署8421；[ENG-20261127-002](engineering/2026-11-27-002-note-reading-and-source.md) |
| PD-NTE-005/F04 | 原页与滚动保留 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-nte-006"></a>
#### PD-NTE-006 Markdown、公式、本地图片与标签 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-nte-006)。代码／规则位置：[app/web/src/notes](../app/web/src/notes)、[app/backend/notes](../app/backend/notes)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-19-003-restriction-audit-assessment](engineering/2026-11-19-003-restriction-audit-assessment.md)；[2026-11-20-011-note-tags-color](engineering/2026-11-20-011-note-tags-color.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：标签与颜色。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NTE-006/F01 | Markdown编辑预览 | 已有行为 | 未映射 | Q23：正文保存／导出通过；全工具未验 | 不适用 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |
| PD-NTE-006/F02 | 公式 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-006/F03 | 本地插图 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-006/F04 | 链接 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-006/F05 | 笔记标签 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-006/F06 | 颜色选择 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-006/F07 | 编辑快捷键 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-nte-007"></a>
#### PD-NTE-007 截图笔记 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-nte-007)。代码／规则位置：[app/web/src/notes](../app/web/src/notes)、[app/backend/notes](../app/backend/notes)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NTE-007/F01 | 区域截图 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-007/F02 | 截图来源坐标 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-007/F03 | 截图保存 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-007/F04 | 截图查看 | 旧文件截图列表和编辑一致，不裁新PDF | 旧文件标记及草稿恢复保护通过 | IAB旧截图编辑警告及0图片通过 | A替换B整链待QA | B0候选自测，已随ENG011部署8421／待独立QA；[ENG-20261127-001](engineering/2026-11-27-001-b0-reliability.md) |

<a id="pd-nte-008"></a>
#### PD-NTE-008 绘图和 PDF 自由文字 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-nte-008)。代码／规则位置：[app/web/src/notes](../app/web/src/notes)、[app/backend/notes](../app/backend/notes)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NTE-008/F01 | 自由绘图 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-008/F02 | PDF文字标注 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-008/F03 | 绘图样式 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-008/F04 | 笔画编辑 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-008/F05 | 绘图保存 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-nte-009"></a>
#### PD-NTE-009 排序、删除与撤销重做 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-nte-009)。代码／规则位置：[app/web/src/notes](../app/web/src/notes)、[app/backend/notes](../app/backend/notes)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NTE-009/F01 | 笔记顺序 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-009/F02 | 笔记删除 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-009/F03 | 撤销 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-009/F04 | 重做 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-009/F05 | 共享篇内历史 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-nte-010"></a>
#### PD-NTE-010 全库笔记按时间或标签整理 · P2

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-nte-010)。代码／规则位置：[app/web/src/notes](../app/web/src/notes)、[app/backend/notes](../app/backend/notes)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NTE-010/F01 | 全库日期分组 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-010/F02 | 标签整理 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-010/F03 | 笔记搜索 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-010/F04 | 分页 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-010/F05 | 按论文来源过滤 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-nte-011"></a>
#### PD-NTE-011 带原文语境的生词回顾 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-nte-011)。代码／规则位置：[app/web/src/notes](../app/web/src/notes)、[app/backend/notes](../app/backend/notes)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-17-003-pm-requirements-delivery](engineering/2026-11-17-003-pm-requirements-delivery.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NTE-011/F01 | 生词隐藏释义 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-011/F02 | 逐词揭示 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-011/F03 | 切词复习 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-011/F04 | 原文语境 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-011/F05 | 缺来源反馈 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-nte-012"></a>
#### PD-NTE-012 生词笔记的紧凑显示 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-nte-012)。代码／规则位置：[app/web/src/notes](../app/web/src/notes)、[app/backend/notes](../app/backend/notes)。
- 实现线索：[2026-11-18-006-compact-vocabulary-notes](engineering/2026-11-18-006-compact-vocabulary-notes.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NTE-012/F01 | 紧凑词头 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-012/F02 | 英美音标一行 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-012/F03 | 短释义 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-012/F04 | 按需来源 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-012/F05 | 长内容展开 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="module-fig"></a>
### 图表与表格（FIG）

<!-- feature-mermaid-module-fig:start -->
<details>
<summary>展开完整功能树图（8个主节点，43个子功能／控制点）</summary>

```mermaid
flowchart LR
  M_fig["图表与表格（FIG）"]
  M_fig --> PD_FIG_001["PD-FIG-001 · 按真实图号组织图表"]
  PD_FIG_001 --> PD_FIG_001_F01["F01 · 图表识别"]
  PD_FIG_001 --> PD_FIG_001_F02["F02 · 真实图号"]
  PD_FIG_001 --> PD_FIG_001_F03["F03 · 图片表格分类"]
  PD_FIG_001 --> PD_FIG_001_F04["F04 · 图注匹配"]
  PD_FIG_001 --> PD_FIG_001_F05["F05 · 隐藏不可靠候选"]
  PD_FIG_001 --> PD_FIG_001_F06["F06 · 手工优先"]
  PD_FIG_001 --> PD_FIG_001_F07["F07 · 筛选计数"]
  M_fig --> PD_FIG_002["PD-FIG-002 · 从正文与缩略图打开"]
  PD_FIG_002 --> PD_FIG_002_F01["F01 · 正文图号打开"]
  PD_FIG_002 --> PD_FIG_002_F02["F02 · 缩略图打开"]
  PD_FIG_002 --> PD_FIG_002_F03["F03 · 匹配等待"]
  PD_FIG_002 --> PD_FIG_002_F04["F04 · 无法定位提示"]
  M_fig --> PD_FIG_003["PD-FIG-003 · 浮窗默认尺寸与窗口移动"]
  PD_FIG_003 --> PD_FIG_003_F01["F01 · 图窗初始尺寸"]
  PD_FIG_003 --> PD_FIG_003_F02["F02 · 窗口拖动"]
  PD_FIG_003 --> PD_FIG_003_F03["F03 · 边角调整"]
  PD_FIG_003 --> PD_FIG_003_F04["F04 · 最大化还原"]
  PD_FIG_003 --> PD_FIG_003_F05["F05 · 紧凑窗口"]
  PD_FIG_003 --> PD_FIG_003_F06["F06 · 窗口偏好"]
  M_fig --> PD_FIG_004["PD-FIG-004 · 图片缩放与平移"]
  PD_FIG_004 --> PD_FIG_004_F01["F01 · 图像滚轮缩放"]
  PD_FIG_004 --> PD_FIG_004_F02["F02 · 按钮缩放"]
  PD_FIG_004 --> PD_FIG_004_F03["F03 · 指针锚点"]
  PD_FIG_004 --> PD_FIG_004_F04["F04 · 图内拖动"]
  PD_FIG_004 --> PD_FIG_004_F05["F05 · 双击缩放"]
  PD_FIG_004 --> PD_FIG_004_F06["F06 · 适应窗口"]
  M_fig --> PD_FIG_005["PD-FIG-005 · 图表切换、关闭与固定旁览"]
  PD_FIG_005 --> PD_FIG_005_F01["F01 · 上一张下一张"]
  PD_FIG_005 --> PD_FIG_005_F02["F02 · 关闭图窗"]
  PD_FIG_005 --> PD_FIG_005_F03["F03 · 固定旁览"]
  PD_FIG_005 --> PD_FIG_005_F04["F04 · 取消固定"]
  PD_FIG_005 --> PD_FIG_005_F05["F05 · 定位原文"]
  PD_FIG_005 --> PD_FIG_005_F06["F06 · 筛选内切图"]
  M_fig --> PD_FIG_006["PD-FIG-006 · 添加、重框与编辑图注"]
  PD_FIG_006 --> PD_FIG_006_F01["F01 · 添加图表"]
  PD_FIG_006 --> PD_FIG_006_F02["F02 · 修改图号图注"]
  PD_FIG_006 --> PD_FIG_006_F03["F03 · 图片表格类型"]
  PD_FIG_006 --> PD_FIG_006_F04["F04 · 重新框选"]
  PD_FIG_006 --> PD_FIG_006_F05["F05 · 同对象保存"]
  PD_FIG_006 --> PD_FIG_006_F06["F06 · 人工校正保护"]
  M_fig --> PD_FIG_007["PD-FIG-007 · 隐藏、恢复与手工项删除"]
  PD_FIG_007 --> PD_FIG_007_F01["F01 · 隐藏自动项"]
  PD_FIG_007 --> PD_FIG_007_F02["F02 · 已隐藏列表"]
  PD_FIG_007 --> PD_FIG_007_F03["F03 · 恢复隐藏项"]
  PD_FIG_007 --> PD_FIG_007_F04["F04 · 删除手工项"]
  M_fig --> PD_FIG_008["PD-FIG-008 · 表格单元格、复制与 CSV"]
  PD_FIG_008 --> PD_FIG_008_F01["F01 · 表格单元格查看"]
  PD_FIG_008 --> PD_FIG_008_F02["F02 · 复制表格"]
  PD_FIG_008 --> PD_FIG_008_F03["F03 · CSV导出"]
  PD_FIG_008 --> PD_FIG_008_F04["F04 · 不可解析反馈"]
```

</details>
<!-- feature-mermaid-module-fig:end -->

<a id="pd-fig-001"></a>
#### PD-FIG-001 按真实图号组织图表 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-fig-001)。代码／规则位置：[app/web/src/reader/FigureCatalog.jsx](../app/web/src/reader/FigureCatalog.jsx)、[app/web/src/reader/FigureViewer.jsx](../app/web/src/reader/FigureViewer.jsx)、[app/backend/analysis](../app/backend/analysis)。
- 实现线索：[2026-11-23-009-figures-names](engineering/2026-11-23-009-figures-names.md)；[2026-11-23-010-text-table-rows](engineering/2026-11-23-010-text-table-rows.md)；[2026-11-24-004-figure-table-architecture](engineering/2026-11-24-004-figure-table-architecture.md)。
- 需一并核对的细则：列表密度。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-FIG-001/F01 | 图表识别 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-001/F02 | 真实图号 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-001/F03 | 图片表格分类 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-001/F04 | 图注匹配 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-001/F05 | 隐藏不可靠候选 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-001/F06 | 手工优先 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-001/F07 | 筛选计数 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-fig-002"></a>
#### PD-FIG-002 从正文与缩略图打开 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-fig-002)。代码／规则位置：[app/web/src/reader/FigureCatalog.jsx](../app/web/src/reader/FigureCatalog.jsx)、[app/web/src/reader/FigureViewer.jsx](../app/web/src/reader/FigureViewer.jsx)、[app/backend/analysis](../app/backend/analysis)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-19-014-d1-analysis-wait](engineering/2026-11-19-014-d1-analysis-wait.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-FIG-002/F01 | 正文图号打开 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-002/F02 | 缩略图打开 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-002/F03 | 匹配等待 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-002/F04 | 无法定位提示 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-fig-003"></a>
#### PD-FIG-003 浮窗默认尺寸与窗口移动 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-fig-003)。代码／规则位置：[app/web/src/reader/FigureCatalog.jsx](../app/web/src/reader/FigureCatalog.jsx)、[app/web/src/reader/FigureViewer.jsx](../app/web/src/reader/FigureViewer.jsx)、[app/backend/analysis](../app/backend/analysis)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-FIG-003/F01 | 图窗初始尺寸 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-003/F02 | 窗口拖动 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-003/F03 | 边角调整 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-003/F04 | 最大化还原 | 最大化／还原复用原动作，低频窗操作进统一更多 | 窗口／菜单／键盘实际handler回归通过；共同1052网页不算本叶总数 | IAB更多菜单可达；本轮未实际激活最大化／还原 | Chrome／原生200%／设备未验 | 开发自测，已随ENG011部署8421／待独立QA；[ENG-20261127-003](engineering/2026-11-27-003-reader-content-simplicity.md) |
| PD-FIG-003/F05 | 紧凑窗口 | 紧凑／收起在更多；收起后直接展开，教程按需 | 图窗31项相邻回归含窗口状态／Esc，不另相加 | IAB收起／展开／帮助Esc通过；紧凑动作GUI未验 | Chrome／原生200%／设备未验 | 开发自测，已随ENG011部署8421／待独立QA；[ENG-20261127-003](engineering/2026-11-27-003-reader-content-simplicity.md) |
| PD-FIG-003/F06 | 窗口偏好 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-fig-004"></a>
#### PD-FIG-004 图片缩放与平移 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-fig-004)。代码／规则位置：[app/web/src/reader/FigureCatalog.jsx](../app/web/src/reader/FigureCatalog.jsx)、[app/web/src/reader/FigureViewer.jsx](../app/web/src/reader/FigureViewer.jsx)、[app/backend/analysis](../app/backend/analysis)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-FIG-004/F01 | 图像滚轮缩放 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-004/F02 | 按钮缩放 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-004/F03 | 指针锚点 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-004/F04 | 图内拖动 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-004/F05 | 双击缩放 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-004/F06 | 适应窗口 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-fig-005"></a>
#### PD-FIG-005 图表切换、关闭与固定旁览 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-fig-005)。代码／规则位置：[app/web/src/reader/FigureCatalog.jsx](../app/web/src/reader/FigureCatalog.jsx)、[app/web/src/reader/FigureViewer.jsx](../app/web/src/reader/FigureViewer.jsx)、[app/backend/analysis](../app/backend/analysis)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-19-003-restriction-audit-assessment](engineering/2026-11-19-003-restriction-audit-assessment.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-FIG-005/F01 | 上一张下一张 | 前后图保持原序列，迟到图片事件不覆盖新图 | 真实按钮／旧onLoad与onError回调隔离通过 | IAB下一图→第6页原图→定位关闭窗口通过 | 真实识别质量／设备未验；目录为受控合成 | 开发自测，已随ENG011部署8421／待独立QA；[ENG-20261127-003](engineering/2026-11-27-003-reader-content-simplicity.md) |
| PD-FIG-005/F02 | 关闭图窗 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-005/F03 | 固定旁览 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-005/F04 | 取消固定 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-005/F05 | 定位原文 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-005/F06 | 筛选内切图 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-fig-006"></a>
#### PD-FIG-006 添加、重框与编辑图注 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-fig-006)。代码／规则位置：[app/web/src/reader/FigureCatalog.jsx](../app/web/src/reader/FigureCatalog.jsx)、[app/web/src/reader/FigureViewer.jsx](../app/web/src/reader/FigureViewer.jsx)、[app/backend/analysis](../app/backend/analysis)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-FIG-006/F01 | 添加图表 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-006/F02 | 修改图号图注 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-006/F03 | 图片表格类型 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-006/F04 | 重新框选 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-006/F05 | 同对象保存 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-006/F06 | 人工校正保护 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-fig-007"></a>
#### PD-FIG-007 隐藏、恢复与手工项删除 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-fig-007)。代码／规则位置：[app/web/src/reader/FigureCatalog.jsx](../app/web/src/reader/FigureCatalog.jsx)、[app/web/src/reader/FigureViewer.jsx](../app/web/src/reader/FigureViewer.jsx)、[app/backend/analysis](../app/backend/analysis)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-FIG-007/F01 | 隐藏自动项 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-007/F02 | 已隐藏列表 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-007/F03 | 恢复隐藏项 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-007/F04 | 删除手工项 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-fig-008"></a>
#### PD-FIG-008 表格单元格、复制与 CSV · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-fig-008)。代码／规则位置：[app/web/src/reader/FigureCatalog.jsx](../app/web/src/reader/FigureCatalog.jsx)、[app/web/src/reader/FigureViewer.jsx](../app/web/src/reader/FigureViewer.jsx)、[app/backend/analysis](../app/backend/analysis)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-FIG-008/F01 | 表格单元格查看 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-008/F02 | 复制表格 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-008/F03 | CSV导出 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-008/F04 | 不可解析反馈 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="module-ref"></a>
### 引文、版本与附件（REF）

<!-- feature-mermaid-module-ref:start -->
<details>
<summary>展开完整功能树图（4个主节点，23个子功能／控制点）</summary>

```mermaid
flowchart LR
  M_ref["引文、版本与附件（REF）"]
  M_ref --> PD_REF_001["PD-REF-001 · 正文引文卡片"]
  PD_REF_001 --> PD_REF_001_F01["F01 · 正文引文卡片"]
  PD_REF_001 --> PD_REF_001_F02["F02 · 数字引用"]
  PD_REF_001 --> PD_REF_001_F03["F03 · 作者年份引用"]
  PD_REF_001 --> PD_REF_001_F04["F04 · 滚动跟随"]
  PD_REF_001 --> PD_REF_001_F05["F05 · 定位参考文献"]
  PD_REF_001 --> PD_REF_001_F06["F06 · 歧义候选"]
  M_ref --> PD_REF_002["PD-REF-002 · 文章入口与本地匹配"]
  PD_REF_002 --> PD_REF_002_F01["F01 · 原文外链"]
  PD_REF_002 --> PD_REF_002_F02["F02 · 本地精确匹配"]
  PD_REF_002 --> PD_REF_002_F03["F03 · 近似候选"]
  PD_REF_002 --> PD_REF_002_F04["F04 · 检索入口"]
  PD_REF_002 --> PD_REF_002_F05["F05 · 引用复制"]
  M_ref --> PD_REF_003["PD-REF-003 · 独立论文与既有版本资料"]
  PD_REF_003 --> PD_REF_003_F01["F01 · 独立论文记录"]
  PD_REF_003 --> PD_REF_003_F02["F02 · 替换PDF"]
  PD_REF_003 --> PD_REF_003_F03["F03 · 版本资料保护"]
  PD_REF_003 --> PD_REF_003_F04["F04 · 旧锚点失效"]
  PD_REF_003 --> PD_REF_003_F05["F05 · 原始来源URL"]
  M_ref --> PD_REF_004["PD-REF-004 · 添加和管理附件"]
  PD_REF_004 --> PD_REF_004_F01["F01 · 多附件添加"]
  PD_REF_004 --> PD_REF_004_F02["F02 · 附件拖放"]
  PD_REF_004 --> PD_REF_004_F03["F03 · 附件下载"]
  PD_REF_004 --> PD_REF_004_F04["F04 · 附件重命名"]
  PD_REF_004 --> PD_REF_004_F05["F05 · 附件删除"]
  PD_REF_004 --> PD_REF_004_F06["F06 · 同名并存"]
  PD_REF_004 --> PD_REF_004_F07["F07 · 部分失败重试"]
```

</details>
<!-- feature-mermaid-module-ref:end -->

<a id="pd-ref-001"></a>
#### PD-REF-001 正文引文卡片 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ref-001)。代码／规则位置：[app/web/src/reader/ReferenceCards.jsx](../app/web/src/reader/ReferenceCards.jsx)、[app/web/src/notes/AttachmentManager.jsx](../app/web/src/notes/AttachmentManager.jsx)。
- 实现线索：[2026-11-19-001-pdf-analysis-worker](engineering/2026-11-19-001-pdf-analysis-worker.md)；[2026-11-19-014-d1-analysis-wait](engineering/2026-11-19-014-d1-analysis-wait.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：参考列表密度。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-REF-001/F01 | 正文引文卡片 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-001/F02 | 数字引用 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-001/F03 | 作者年份引用 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-001/F04 | 滚动跟随 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-001/F05 | 定位参考文献 | 卡片仅保留一处页码定位，原条目可展开 | 真实组件handler断言同item仅一次定位；引用21相邻回归不相加 | IAB列表Popup定位45页并关闭；正文Popover GUI未验 | Chrome／原生200%／真实文献识别未验 | 开发自测，已随ENG011部署8421／待独立QA；[ENG-20261127-003](engineering/2026-11-27-003-reader-content-simplicity.md) |
| PD-REF-001/F06 | 歧义候选 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-ref-002"></a>
#### PD-REF-002 文章入口与本地匹配 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ref-002)。代码／规则位置：[app/web/src/reader/ReferenceCards.jsx](../app/web/src/reader/ReferenceCards.jsx)、[app/web/src/notes/AttachmentManager.jsx](../app/web/src/notes/AttachmentManager.jsx)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-REF-002/F01 | 原文外链 | 卡片／列表显示实际href域名，安全协议与新标签保留 | 安全URL／真实hostname／本地优先／来源状态通过 | IAB看见真实域名及_blank/noopener属性；未点击外部链接 | 出版商实际载入／真实剪贴板未验 | 开发自测，已随ENG011部署8421／待独立QA；[ENG-20261127-003](engineering/2026-11-27-003-reader-content-simplicity.md) |
| PD-REF-002/F02 | 本地精确匹配 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-002/F03 | 近似候选 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-002/F04 | 检索入口 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-002/F05 | 引用复制 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-ref-003"></a>
#### PD-REF-003 独立论文与既有版本资料 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ref-003)。代码／规则位置：[app/web/src/reader/ReferenceCards.jsx](../app/web/src/reader/ReferenceCards.jsx)、[app/web/src/notes/AttachmentManager.jsx](../app/web/src/notes/AttachmentManager.jsx)。
- 实现线索：[2026-11-20-018-replace-pdf](engineering/2026-11-20-018-replace-pdf.md)；[2026-11-21-001-seven-product-decisions](engineering/2026-11-21-001-seven-product-decisions.md)；[2026-11-21-003-extension-same-title](engineering/2026-11-21-003-extension-same-title.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：替换主 PDF；替换后的资料；翻译历史与旧来源。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-REF-003/F01 | 独立论文记录 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-003/F02 | 替换PDF | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-003/F03 | 版本资料保护 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-003/F04 | 旧锚点失效 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-003/F05 | 原始来源URL | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-ref-004"></a>
#### PD-REF-004 添加和管理附件 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ref-004)。代码／规则位置：[app/web/src/reader/ReferenceCards.jsx](../app/web/src/reader/ReferenceCards.jsx)、[app/web/src/notes/AttachmentManager.jsx](../app/web/src/notes/AttachmentManager.jsx)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-20-006-attachment-experience](engineering/2026-11-20-006-attachment-experience.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：附件空态。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-REF-004/F01 | 多附件添加 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-004/F02 | 附件拖放 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-004/F03 | 附件下载 | 固定r6独立ID同字节附件可读；不误删其他论文附件 | 实际ASGI/文件哈希及删除后独立oracle | IAB真实A/B PNG下载各5049B，同SHA；删A后B仍可下载 | 自制夹具/固定r6；非Chrome出口或正式版 | [实际rich GUI及产物](qa/2026-11-26-001-whole-product-review-assessment.md#r6-rich-gui-and-retention-results)；不扩大为所有附件入口通过 |
| PD-REF-004/F04 | 附件重命名 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-004/F05 | 附件删除 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-004/F06 | 同名并存 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-004/F07 | 部分失败重试 | r8 A17限定RETEST_PASS，真实上传await后目标删除返回明确404 | 独立fullApp ASGI/真实await及SQLtrace事务内SELECT/ROLLBACK，无INSERT；17支持断言 | 普通重试/8标注邻接及SQL回滚后同ID续写通过，B/文件/spool/FK保全 | 本故障GUI未验；不把17断言说成17用户流程或全REF通过 | [r8 A17实际原红复测](qa/2026-11-26-001-whole-product-review-assessment.md#eng014-r8-independent-retest-results)，原r6红保留；整体候选未放行 |

<a id="module-ai"></a>
### AI阅读与翻译任务（AI）

<!-- feature-mermaid-module-ai:start -->
<details>
<summary>展开完整功能树图（11个主节点，82个子功能／控制点）</summary>

```mermaid
flowchart LR
  M_ai["AI阅读与翻译任务（AI）"]
  M_ai --> PD_AI_001["PD-AI-001 · 选区提问与普通提问"]
  PD_AI_001 --> PD_AI_001_F01["F01 · 输入框提问"]
  PD_AI_001 --> PD_AI_001_F02["F02 · 选区提问"]
  PD_AI_001 --> PD_AI_001_F03["F03 · 建议问题"]
  PD_AI_001 --> PD_AI_001_F04["F04 · 所有入口一次发送"]
  PD_AI_001 --> PD_AI_001_F05["F05 · 问题即时显示"]
  PD_AI_001 --> PD_AI_001_F06["F06 · Enter与输入法"]
  PD_AI_001 --> PD_AI_001_F07["F07 · 默认全文范围"]
  PD_AI_001 --> PD_AI_001_F08["F08 · 页码章节范围"]
  PD_AI_001 --> PD_AI_001_F09["F09 · 模型选择"]
  PD_AI_001 --> PD_AI_001_F10["F10 · 推理强度选择"]
  PD_AI_001 --> PD_AI_001_F11["F11 · 移除Default选项"]
  PD_AI_001 --> PD_AI_001_F12["F12 · 对话历史偏好"]
  PD_AI_001 --> PD_AI_001_F13["F13 · 自动compact"]
  PD_AI_001 --> PD_AI_001_F14["F14 · 压缩快照复用"]
  PD_AI_001 --> PD_AI_001_F15["F15 · 流式文本"]
  PD_AI_001 --> PD_AI_001_F16["F16 · 联网流式"]
  PD_AI_001 --> PD_AI_001_F17["F17 · 联网开关"]
  PD_AI_001 --> PD_AI_001_F18["F18 · 所有支持模型联网"]
  PD_AI_001 --> PD_AI_001_F19["F19 · 网页来源与计数"]
  PD_AI_001 --> PD_AI_001_F20["F20 · 停止生成"]
  PD_AI_001 --> PD_AI_001_F21["F21 · 未完成回答"]
  PD_AI_001 --> PD_AI_001_F22["F22 · 单条回答删除"]
  PD_AI_001 --> PD_AI_001_F23["F23 · AI查词记录分离"]
  PD_AI_001 --> PD_AI_001_F24["F24 · 消息字号一致"]
  M_ai --> PD_AI_002["PD-AI-002 · 证据、页码与答案保存"]
  PD_AI_002 --> PD_AI_002_F01["F01 · 证据页码"]
  PD_AI_002 --> PD_AI_002_F02["F02 · 页码定位"]
  PD_AI_002 --> PD_AI_002_F03["F03 · 非法证据反馈"]
  PD_AI_002 --> PD_AI_002_F04["F04 · 保存回答为笔记"]
  PD_AI_002 --> PD_AI_002_F05["F05 · AI来源标记"]
  M_ai --> PD_AI_003["PD-AI-003 · 图表视觉问答"]
  PD_AI_003 --> PD_AI_003_F01["F01 · 图窗直接提问"]
  PD_AI_003 --> PD_AI_003_F02["F02 · 固定图表提问"]
  PD_AI_003 --> PD_AI_003_F03["F03 · 截图提问"]
  PD_AI_003 --> PD_AI_003_F04["F04 · 附图查看移除"]
  PD_AI_003 --> PD_AI_003_F05["F05 · 图片模型能力校验"]
  PD_AI_003 --> PD_AI_003_F06["F06 · 图片与文字快照"]
  PD_AI_003 --> PD_AI_003_F07["F07 · 视觉结果来源"]
  M_ai --> PD_AI_004["PD-AI-004 · 当前页与远程全文翻译"]
  PD_AI_004 --> PD_AI_004_F01["F01 · 当前页翻译"]
  PD_AI_004 --> PD_AI_004_F02["F02 · 远程全文翻译"]
  PD_AI_004 --> PD_AI_004_F03["F03 · 本次引擎选择"]
  PD_AI_004 --> PD_AI_004_F04["F04 · 完整任务预览"]
  PD_AI_004 --> PD_AI_004_F05["F05 · 逐页结果保存"]
  M_ai --> PD_AI_005["PD-AI-005 · 本机逐页任务的开始与暂停"]
  PD_AI_005 --> PD_AI_005_F01["F01 · 本机逐页任务"]
  PD_AI_005 --> PD_AI_005_F02["F02 · 任务开始"]
  PD_AI_005 --> PD_AI_005_F03["F03 · 暂停继续"]
  PD_AI_005 --> PD_AI_005_F04["F04 · 无文本页跳过"]
  PD_AI_005 --> PD_AI_005_F05["F05 · 任务进度"]
  M_ai --> PD_AI_006["PD-AI-006 · 任务取消、重试与截断"]
  PD_AI_006 --> PD_AI_006_F01["F01 · 取消任务"]
  PD_AI_006 --> PD_AI_006_F02["F02 · 重试失败段"]
  PD_AI_006 --> PD_AI_006_F03["F03 · 整批重新翻译"]
  PD_AI_006 --> PD_AI_006_F04["F04 · 截断状态"]
  PD_AI_006 --> PD_AI_006_F05["F05 · 迟到结果处理"]
  M_ai --> PD_AI_007["PD-AI-007 · 原译文对照与历史"]
  PD_AI_007 --> PD_AI_007_F01["F01 · 历史类型筛选"]
  PD_AI_007 --> PD_AI_007_F02["F02 · 批次选择"]
  PD_AI_007 --> PD_AI_007_F03["F03 · 来源页选择"]
  PD_AI_007 --> PD_AI_007_F04["F04 · 译文优先"]
  PD_AI_007 --> PD_AI_007_F05["F05 · 原文折叠"]
  PD_AI_007 --> PD_AI_007_F06["F06 · 任务详情"]
  PD_AI_007 --> PD_AI_007_F07["F07 · 定位原文"]
  PD_AI_007 --> PD_AI_007_F08["F08 · 历史结果存笔记"]
  PD_AI_007 --> PD_AI_007_F09["F09 · 未知类型处理"]
  PD_AI_007 --> PD_AI_007_F10["F10 · 失败重试"]
  M_ai --> PD_AI_008["PD-AI-008 · 自定义精读问题"]
  PD_AI_008 --> PD_AI_008_F01["F01 · 精读十问选择"]
  PD_AI_008 --> PD_AI_008_F02["F02 · 自定义问题"]
  PD_AI_008 --> PD_AI_008_F03["F03 · 自己作答"]
  PD_AI_008 --> PD_AI_008_F04["F04 · 向AI提问"]
  PD_AI_008 --> PD_AI_008_F05["F05 · 同问题笔记更新"]
  M_ai --> PD_AI_009["PD-AI-009 · 翻译分段与完整性"]
  PD_AI_009 --> PD_AI_009_F01["F01 · 按来源分段"]
  PD_AI_009 --> PD_AI_009_F02["F02 · 句末切分"]
  PD_AI_009 --> PD_AI_009_F03["F03 · 公式边界"]
  PD_AI_009 --> PD_AI_009_F04["F04 · 模型窗口预检"]
  PD_AI_009 --> PD_AI_009_F05["F05 · 分段完整性"]
  M_ai --> PD_AI_010["PD-AI-010 · 统一翻译任务、选区浮窗与面板"]
  PD_AI_010 --> PD_AI_010_F01["F01 · 单一翻译任务"]
  PD_AI_010 --> PD_AI_010_F02["F02 · 近文浮窗"]
  PD_AI_010 --> PD_AI_010_F03["F03 · 主动移入面板"]
  PD_AI_010 --> PD_AI_010_F04["F04 · 范围选择"]
  PD_AI_010 --> PD_AI_010_F05["F05 · 临时引擎"]
  PD_AI_010 --> PD_AI_010_F06["F06 · 搬移保留结果"]
  M_ai --> PD_AI_011["PD-AI-011 · 在线阅读时的原译文定位"]
  PD_AI_011 --> PD_AI_011_F01["F01 · 原译对照"]
  PD_AI_011 --> PD_AI_011_F02["F02 · 跟随当前页"]
  PD_AI_011 --> PD_AI_011_F03["F03 · 译段反向定位"]
  PD_AI_011 --> PD_AI_011_F04["F04 · 退出保持位置"]
  PD_AI_011 --> PD_AI_011_F05["F05 · 回到对照前位置"]
```

</details>
<!-- feature-mermaid-module-ai:end -->

<a id="pd-ai-001"></a>
#### PD-AI-001 选区提问与普通提问 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ai-001)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/backend/translation](../app/backend/translation)。
- 实现线索：[2026-11-23-002-web-answer-streaming](engineering/2026-11-23-002-web-answer-streaming.md)；[2026-11-23-003-web-capable-models-and-effort-menu](engineering/2026-11-23-003-web-capable-models-and-effort-menu.md)；[2026-11-24-007-ai-single-send](engineering/2026-11-24-007-ai-single-send.md)。盘点前总表有5条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：所有 AI 提问统一发送；回答信息；AI 与查词记录分离；界面精简；建议问题布局；联网搜索提示；OpenAI 联网搜索；所有支持联网的模型；对话上下文；键盘；发送反馈；回答流式显示；用户问题气泡；消息字号一致；联网时的流式回答；模型选择；阅读器推理强度菜单；模型菜单；上下文；自动 compact；compact 后继续对话；压缩结果显示；压缩失败与边界；删除单条回答；删除单条用户问题。
- 2026-11-27新增明确差异：用户截图的两条同文问题没有删除入口，PM源码核前端只为assistant显示删除，后端拒绝非assistant。PD已补用户问题按消息ID单独删除；当前未有该项实现／自测／独立QA或用户版交付，不继承回答删除的通过证据。[原计划跟进](product/2026-11-19-005-product-self-review.md#hof-20261126-003-r4)。本轮未执行DELETE或改用户记录。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-AI-001/F01 | 输入框提问 | 已核实现；本批已随ENG-018部署8421；未逐叶上线复验 | ENG007 handlers／HTTP模拟通过 | ENG自测：输入框按钮及Enter通过 | 真实模型／IME未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |
| PD-AI-001/F02 | 选区提问 | 已核来源绑定；已随ENG-018部署8421；未逐叶上线复验 | 选区页码／segments快照模拟通过 | 本批未做原生跨页选文 | 真实模型未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |
| PD-AI-001/F03 | 建议问题 | 已核与草稿附图隔离 | handlers模拟通过 | 精读同路径；三个建议按钮未逐一点击 | 真实模型未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |
| PD-AI-001/F04 | 所有入口一次发送 | 已统一ask执行；已随ENG-018部署8421；未逐叶上线复验 | 文字／附图／重试／独立翻译回归通过 | ENG自测子集无二次确认；全入口矩阵未全验 | 真实模型／设备未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |
| PD-AI-001/F05 | 问题即时显示 | 已核准备／等待；重开在途从原turn恢复实际附件，不带body | handlers与运行状态模拟通过 | 原即时显示子集；本轮IAB合成在途刷新原图可看、零重发 | 真实模型未验 | 本轮新候选已随ENG011部署8421／待独立QA，[ENG-20261127-003](engineering/2026-11-27-003-reader-content-simplicity.md)；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |
| PD-AI-001/F06 | Enter与输入法 | 已有行为 | 未映射 | Q24：一次Enter通过；IME未验 | 真实模型未验 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-AI-001/F07 | 默认全文范围 | 已有行为 | 未映射 | Q24：三页样例3/3通过 | 真实模型未验 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-AI-001/F08 | 页码章节范围 | 已核重试保留原范围 | 失败重试scope模拟通过 | 本批未做范围选择GUI | 真实模型未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |
| PD-AI-001/F09 | 模型选择 | 显式模型失效保不可用，绝不回默认发送 | 失效模型／请求身份及零调用通过 | 本轮该场景GUI未验 | 真实提供方未验 | B0候选自测，已随ENG011部署8421／待独立QA；[ENG-20261127-001](engineering/2026-11-27-001-b0-reliability.md) |
| PD-AI-001/F10 | 推理强度选择 | 已有行为 | 未映射 | Q23：菜单显示通过；模型行为未验 | 真实模型未验 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |
| PD-AI-001/F11 | 移除Default选项 | 已有行为 | 未映射 | Q23：菜单显示通过；模型行为未验 | 真实模型未验 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |
| PD-AI-001/F12 | 对话历史偏好 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-001/F13 | 自动compact | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-001/F14 | 压缩快照复用 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-001/F15 | 流式文本 | 有实现报告 | Q23：各17个模拟用例通过 | Q24：完整流结果通过；中间分片时序未采样 | 真实模型未验 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |
| PD-AI-001/F16 | 联网流式 | 有实现报告 | Q23：各17个模拟用例通过 | Q24：完整流结果通过；中间分片时序未采样 | 真实模型未验 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |
| PD-AI-001/F17 | 联网开关 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-001/F18 | 所有支持模型联网 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-001/F19 | 网页来源与计数 | 来源摘要移除0次搜索常显，有实际搜索／网页读取计数仍保留 | 零次隐藏／非零保留回归通过 | 真实联网本轮未验 | 真实提供方未验 | 已部署8421，自测／待QA；[ENG002](engineering/2026-11-26-002-reader-panel-source-summary.md) |
| PD-AI-001/F20 | 停止生成 | 附图已接同一停止路径 | 停止前后／迟到结果模拟通过 | 按钮已见；本批未点击Stop | 真实模型未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |
| PD-AI-001/F21 | 未完成回答 | 已核附图未完成保存 | 中断／失败模拟通过 | 本批未做中断GUI | 真实模型未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |
| PD-AI-001/F22 | 单条回答删除 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-001/F23 | AI查词记录分离 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-001/F24 | 消息字号一致 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="pd-ai-002"></a>
#### PD-AI-002 证据、页码与答案保存 · P1

- 2026-11-27草稿前置依赖更正：当前AiChatMessage在每条回答显示时load编辑草稿，失败令draftReady不就绪并禁用编辑／直接保存；这是源码确认的流程耦合，独立于实际8421缺接口404。现行需求已改为展示结果不读编辑草稿、直接保存不以恢复草稿为前置，主动编辑才按需恢复并保留已有修改；当前未有该差异修复／QA通过，不以版本对齐后不报404代替验收。沿[原r4](product/2026-11-19-005-product-self-review.md#hof-20261126-003-r4)补具体差异，原其他证据保留。

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ai-002)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/backend/translation](../app/backend/translation)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-22-018-ai-streaming](engineering/2026-11-22-018-ai-streaming.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-AI-002/F01 | 证据页码 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-002/F02 | 页码定位 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-002/F03 | 非法证据反馈 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-002/F04 | 保存回答为笔记 | 直接保存同ID；新候选查看阅读态、编辑自动更新；原问题与来源独立保留 | 可靠关联／重复保存／旧正文投影／导出备份及读取失败回归；共同套件不当本叶覆盖总数 | IAB直接保存、查看→编辑→关闭→重开、已存来源不变通过子集 | 真实模型／Chrome／原生200%未验；下载与复制未通过 | 原QA NTE-A09失败待独立复测，不以自测关闭；已随ENG011部署8421；[ENG-20261127-002](engineering/2026-11-27-002-note-reading-and-source.md) |
| PD-AI-002/F05 | AI来源标记 | 问题只留实际选区／附图，回答统一来源；43/45缺页详情折叠，真实异常直显 | 来源62项相邻及共同961网页通过，不相加 | Chrome原问题／选区／原图查看、返回第5页、保存后同一来源DB核对通过 | 正式旧回答亦核默认收起、1–37范围及定位；新模型调用及原生200%未验 | 原回答来源层级曾部署8421；本轮F16精简与在途来源已随ENG011部署8421、待独立QA，见[ENG-20261127-003](engineering/2026-11-27-003-reader-content-simplicity.md)；本次笔记来源分层已随ENG011部署8421、待独立QA，见[ENG-20261127-002](engineering/2026-11-27-002-note-reading-and-source.md)；[ENG002](engineering/2026-11-26-002-reader-panel-source-summary.md) |

<a id="pd-ai-003"></a>
#### PD-AI-003 图表视觉问答 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ai-003)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/backend/translation](../app/backend/translation)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-AI-003/F01 | 图窗直接提问 | 图窗直接准备草稿；已随ENG-018部署8421；未逐叶上线复验 | 实际图窗handler测试通过 | ENG自测：图窗→草稿零调用→发送一次 | 真实视觉模型未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |
| PD-AI-003/F02 | 固定图表提问 | 固定提问复用准备函数 | 统一ask回归通过 | ENG自测：AI单批候选固定→附图→Enter通过 | 真实视觉模型未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |
| PD-AI-003/F03 | 截图提问 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-003/F04 | 附图查看移除 | 附图可查看／移除 | 来源与新草稿保护模拟通过 | ENG自测：查看与移除零调用 | 真实模型未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |
| PD-AI-003/F05 | 图片模型能力校验 | 保留文本服务拒绝；未知视觉能力仍待核 | DeepSeek文本／图像联网混合拒绝通过 | 本批未做能力错误GUI | 自定义／真实视觉能力未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |
| PD-AI-003/F06 | 图片与文字快照 | 发送快照已有；完成后持续追溯有缺口 | 三服务裁图字节／快照失效模拟通过 | ENG发送自测通过；Q24D/A01完成后具体附图入口缺失，不能用发送通过替代 | 真实模型未验；图表复核有历史开发参与 | 待修复／独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md)、[Q24D](qa/2026-11-24-002-design-meta-feature-audit.md) |
| PD-AI-003/F07 | 视觉结果来源 | 保留发送时真实图像快照，可查看并定位同版本；源不匹配禁止错跳 | 来源／图像／保存回归通过 | Chrome实际查看原图并同源存笔记，隔离库figures与原turn相同；原Q24D FAIL保留历史 | 假视觉来源；真实模型及独立图表QA未验 | 已部署8421，待固定候选独立复测；[ENG002](engineering/2026-11-26-002-reader-panel-source-summary.md) |

<a id="pd-ai-004"></a>
#### PD-AI-004 当前页与远程全文翻译 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ai-004)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/backend/translation](../app/backend/translation)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-19-003-restriction-audit-assessment](engineering/2026-11-19-003-restriction-audit-assessment.md)；[2026-11-19-005-export-and-model-chunks](engineering/2026-11-19-005-export-and-model-chunks.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-AI-004/F01 | 当前页翻译 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-004/F02 | 远程全文翻译 | 远程全文已有任务；部分失败后无补缺入口 | QA-006：受控page2 503后保留1/3 | QA-006/A06：详情无法只重试2、3页，FAIL | 仅模拟服务；重新准备1–3后QA取消，未实际重发 | 待U15固定候选复测；[QA-006](qa/2026-11-24-006-real-workflow-regression.md#full-workflow-results) |
| PD-AI-004/F03 | 本次引擎选择 | 下一次服务与历史结果实际服务分开；模型目标语言保留 | 来源／选择零执行／目标语言相关通过 | IAB模型目标Deutsch自动保存通过；结果换源GUI未验 | 真实翻译未验 | B0候选自测，已随ENG011部署8421／待独立QA；[ENG-20261127-001](engineering/2026-11-27-001-b0-reliability.md) |
| PD-AI-004/F04 | 完整任务预览 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-004/F05 | 逐页结果保存 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="pd-ai-005"></a>
#### PD-AI-005 本机逐页任务的开始与暂停 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ai-005)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/backend/translation](../app/backend/translation)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-AI-005/F01 | 本机逐页任务 | 唯一POST内部准备即运行；原worker／段来源／批次／loopback复用；旧暂停任务不自动跑 | 实际HTTP/线程及67项定向子集 | IAB真实worker＋受控翻译器，从一次点击到同批译文 | 真实Ollama／原生200%未验 | 待独立QA／已随ENG011部署8421；[ENG006](engineering/2026-11-27-006-local-translation-start.md) |
| PD-AI-005/F02 | 任务开始 | 1次点击／POST，0额外resume；校验设置revision及单worker，冲突零多余任务，无旧preview别名 | 双击／配置变化／并发／失败保旧结果／迟到隔离 | IAB本页／全文、设置503原位Retry、关闭更多后失败可见可重试 | 真实服务NOT_RUN | QA015旧A03 FAIL保留历史；QA020在ENG011原错误双向切语言／零新增执行独立通过，原A03 RETEST_PASS；已部署8421，未验范围保留；[ENG011](engineering/2026-11-27-011-translation-error-language.md)；[ENG006](engineering/2026-11-27-006-local-translation-start.md) |
| PD-AI-005/F03 | 暂停继续 | 原结算语义保留；同一job显式暂停／继续，不因重开自动续跑；原旧版曾部署，本候选已随ENG011部署8421 | 线程／重启／恢复回归通过 | IAB等待当前段→1/2暂停→刷新仍1次调用→继续2/2；关闭标签后可读同结果 | 真实Ollama／设备睡眠NOT_RUN | 待独立QA；[ENG006](engineering/2026-11-27-006-local-translation-start.md)、[原ENG012](engineering/2026-11-24-012-translation-job-cancellation.md) |
| PD-AI-005/F04 | 无文本页跳过 | 来源完整保留跳过页；完成含跳过页，未知旧标记不猜无文字 | 空页／全部空拒绝／未知标记用例 | IAB3页2段，明确第3页跳过及完成状态；源PDF未改 | 真实扫描/OCR未验 | 待独立QA；[ENG006](engineering/2026-11-27-006-local-translation-start.md) |
| PD-AI-005/F05 | 任务进度 | 原任务状态保留；F07直接停止、忙态／失败Retry／终态原处可见，不折叠停止结果 | ENG010 1123网页含11 handler；43后台任务回归，均工程自测 | IAB真实受控三段：第一段在途停止503→Retry，后段不发；1/3已成后停止、释放迟到及刷新保来源，英文390 | Chrome／原生200%／真实Ollama未验 | QA020在ENG011的F07停止503 Retry／双击／晚回包／保结果及来源独立限定通过，F06原QA015范围保留；[ENG010](engineering/2026-11-27-010-translation-stop.md)、[ENG006](engineering/2026-11-27-006-local-translation-start.md)；已随ENG011部署8421 |

<a id="pd-ai-006"></a>
#### PD-AI-006 任务取消、重试与截断 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ai-006)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/backend/translation](../app/backend/translation)。
- 实现线索：[2026-11-17-003-pm-requirements-delivery](engineering/2026-11-17-003-pm-requirements-delivery.md)；[2026-11-17-005-architecture-documentation](engineering/2026-11-17-005-architecture-documentation.md)；[2026-11-19-005-export-and-model-chunks](engineering/2026-11-19-005-export-and-model-chunks.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-AI-006/F01 | 取消任务 | 远程全文进行中缺取消入口 | QA-006：受控慢响应三页最终均发送 | QA-006/A07：无停止动作，FAIL | 模拟远程全文；非Microsoft拒绝取消，本机／选区未据此判失败 | 待U16复测；[QA-006](qa/2026-11-24-006-real-workflow-regression.md#full-workflow-results) |
| PD-AI-006/F02 | 重试失败段 | 部分失败任务缺补缺入口 | QA-006：1/3保留、再次准备仍1–3 | QA-006/A06：FAIL；预览取消，未实际重复发送 | 模拟503；真实提供方补缺未验 | 待U15复测；[QA-006](qa/2026-11-24-006-real-workflow-regression.md#full-workflow-results) |
| PD-AI-006/F03 | 整批重新翻译 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-006/F04 | 截断状态 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-006/F05 | 迟到结果处理 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="pd-ai-007"></a>
#### PD-AI-007 原译文对照与历史 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ai-007)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/backend/translation](../app/backend/translation)。
- 实现线索：[2026-11-20-010-translation-sidebar](engineering/2026-11-20-010-translation-sidebar.md)；[2026-11-22-011-service-errors-and-translation-panel](engineering/2026-11-22-011-service-errors-and-translation-panel.md)；[2026-11-22-020-translation-panel-menus](engineering/2026-11-22-020-translation-panel-menus.md)。盘点前总表有2条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：界面；翻译面板布局。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-AI-007/F01 | 历史类型筛选 | 已有行为 | 未映射 | Q24：历史只读／英文390px子集通过 | 不适用 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-AI-007/F02 | 批次选择 | 已有行为 | 未映射 | Q24：历史只读／英文390px子集通过 | 不适用 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-AI-007/F03 | 来源页选择 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-007/F04 | 译文优先 | r7连续正文已部署；r8候选未译栏范围／语言／Translate／短服务名紧凑同行，窄时有序换行 | 选择零请求／范围／相邻回归及共同963网页通过 | Chrome中文／英文同行，CSS636／327px无整页横溢；原r7阅读／保存证据保留 | 模拟资料无新提供方请求；原生200%未验 | r8未部署、待QA；[ENG030](engineering/2026-11-24-030-translation-card-r7.md#translation-r8-plan) |
| PD-AI-007/F05 | 原文折叠 | 已有行为 | 未映射 | Q24：历史只读／英文390px子集通过 | 不适用 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-AI-007/F06 | 任务详情 | 完成／取消任务详情默认收起，进行及异常仍可见 | 结果／任务详情组件测试通过 | 本轮未做任务详情GUI | 真实任务未验 | B0候选自测，已随ENG011部署8421／待独立QA；[ENG-20261127-001](engineering/2026-11-27-001-b0-reliability.md) |
| PD-AI-007/F07 | 定位原文 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-007/F08 | 历史结果存笔记 | 当前结果／译段一次收藏，去旧保存表单／类型选择／草稿依赖；编辑可选 | 实际handler零draft GET／PUT／DELETE、冻结Retry／跨篇迟到／成功写失败刷新通过 | QA025历史保存立即入列表；QA027浮窗／历史／刷新打开同一笔记，个人正文保持，中英390已验 | 真实提供方／设备、浏览器原生200%及未声明组合未验；GUI备份下载工具受阻保留 | 限定范围独立QA024–027通过；已部署ENG012/r3到8421，实际Chrome冒烟通过；[证据](engineering/2026-11-27-012-translation-note-saving.md#deployment-results) |
| PD-AI-007/F09 | 未知类型处理 | 默认普通笔记；保原未知类型和完整性，不按provider猜或追加人工总结正文 | 未知／非法页0与无锚点保留、source_json备份恢复通过 | QA024实际未知类型直接保存summary/page0、原文保留，无额外类别确认或虚构锚点 | 真实提供方／设备、浏览器原生200%及未声明组合未验；GUI备份下载工具受阻保留 | 限定范围独立QA024–027通过；已部署ENG012/r3到8421，实际Chrome冒烟通过；[证据](engineering/2026-11-27-012-translation-note-saving.md#deployment-results) |
| PD-AI-007/F10 | 失败重试 | 直接收藏真实错误原位Retry，保存成功后刷新错误单独通知、不再新建 | 回包503重放同请求／迟到删除不升级重存／同ID及锁隔离通过 | QA025列表503只读刷新；QA027关联503仅PATCH重试、404转主动再存，零自动创建／旧请求复活 | 真实提供方／设备、浏览器原生200%及未声明组合未验；GUI备份下载工具受阻保留 | 限定范围独立QA024–027通过；已部署ENG012/r3到8421，实际Chrome冒烟通过；[证据](engineering/2026-11-27-012-translation-note-saving.md#deployment-results) |

<a id="pd-ai-008"></a>
#### PD-AI-008 自定义精读问题 · P2

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ai-008)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/backend/translation](../app/backend/translation)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)；[2026-11-22-001-ai-send-feedback-footer-panel-widths](engineering/2026-11-22-001-ai-send-feedback-footer-panel-widths.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-AI-008/F01 | 精读十问选择 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-008/F02 | 自定义问题 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-008/F03 | 自己作答 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-008/F04 | 向AI提问 | 沿统一ask执行；已随ENG-018部署8421；未逐叶上线复验 | 无残图及草稿保留模拟通过 | ENG自测：显式精读问题一次发送，无残图 | 真实模型未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |
| PD-AI-008/F05 | 同问题笔记更新 | Q21记录每次新建；当前待复核 | 未映射 | 未验 | 不适用 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |

<a id="pd-ai-009"></a>
#### PD-AI-009 翻译分段与完整性 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ai-009)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/backend/translation](../app/backend/translation)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-AI-009/F01 | 按来源分段 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-009/F02 | 句末切分 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-009/F03 | 公式边界 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-009/F04 | 模型窗口预检 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-009/F05 | 分段完整性 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="pd-ai-010"></a>
#### PD-AI-010 统一翻译任务、选区浮窗与面板 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ai-010)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/backend/translation](../app/backend/translation)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-22-006-translation-sources-all-listed](engineering/2026-11-22-006-translation-sources-all-listed.md)；[2026-11-22-011-service-errors-and-translation-panel](engineering/2026-11-22-011-service-errors-and-translation-panel.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-AI-010/F01 | 单一翻译任务 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-010/F02 | 近文浮窗 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-010/F03 | 主动移入面板 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-010/F04 | 范围选择 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-010/F05 | 临时引擎 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-010/F06 | 搬移保留结果 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="pd-ai-011"></a>
#### PD-AI-011 在线阅读时的原译文定位 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ai-011)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/backend/translation](../app/backend/translation)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-AI-011/F01 | 原译对照 | Q21记录缺口；当前待复核 | 未映射 | 未验 | 不适用 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |
| PD-AI-011/F02 | 跟随当前页 | Q21记录缺口；当前待复核 | 未映射 | 未验 | 不适用 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |
| PD-AI-011/F03 | 译段反向定位 | Q21记录缺口；当前待复核 | 未映射 | 未验 | 不适用 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |
| PD-AI-011/F04 | 退出保持位置 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-011/F05 | 回到对照前位置 | Q21记录缺口；当前待复核 | 未映射 | 未验 | 不适用 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |

<a id="module-net"></a>
### 服务、联网与发现（NET）

<!-- feature-mermaid-module-net:start -->
<details>
<summary>展开完整功能树图（5个主节点，31个子功能／控制点）</summary>

```mermaid
flowchart LR
  M_net["服务、联网与发现（NET）"]
  M_net --> PD_NET_001["PD-NET-001 · 远程预览和一次点击动作的边界"]
  PD_NET_001 --> PD_NET_001_F01["F01 · 一次显式动作边界"]
  PD_NET_001 --> PD_NET_001_F02["F02 · 其他任务预览确认"]
  PD_NET_001 --> PD_NET_001_F03["F03 · 最小发送范围"]
  PD_NET_001 --> PD_NET_001_F04["F04 · 不可变请求快照"]
  PD_NET_001 --> PD_NET_001_F05["F05 · 防重复消费"]
  M_net --> PD_NET_002["PD-NET-002 · 凭据、地址与本机边界"]
  PD_NET_002 --> PD_NET_002_F01["F01 · 凭据本机保存"]
  PD_NET_002 --> PD_NET_002_F02["F02 · 密钥不回显"]
  PD_NET_002 --> PD_NET_002_F03["F03 · 地址凭据隔离"]
  PD_NET_002 --> PD_NET_002_F04["F04 · 远程地址校验"]
  PD_NET_002 --> PD_NET_002_F05["F05 · 备份排除密钥"]
  M_net --> PD_NET_003["PD-NET-003 · 查词、默认翻译来源与模型设置"]
  PD_NET_003 --> PD_NET_003_F01["F01 · 模型服务配置"]
  PD_NET_003 --> PD_NET_003_F02["F02 · 词典默认来源"]
  PD_NET_003 --> PD_NET_003_F03["F03 · 翻译默认来源"]
  PD_NET_003 --> PD_NET_003_F04["F04 · 目标语言"]
  PD_NET_003 --> PD_NET_003_F05["F05 · 按服务默认模型强度"]
  PD_NET_003 --> PD_NET_003_F06["F06 · 自定义模型"]
  PD_NET_003 --> PD_NET_003_F07["F07 · 模型列表刷新"]
  PD_NET_003 --> PD_NET_003_F08["F08 · 设置保存"]
  PD_NET_003 --> PD_NET_003_F09["F09 · 连接错误分类"]
  M_net --> PD_NET_004["PD-NET-004 · 状态检查与高级配置"]
  PD_NET_004 --> PD_NET_004_F01["F01 · 服务状态"]
  PD_NET_004 --> PD_NET_004_F02["F02 · 最近检测时间"]
  PD_NET_004 --> PD_NET_004_F03["F03 · 测试连接"]
  PD_NET_004 --> PD_NET_004_F04["F04 · 高级地址"]
  PD_NET_004 --> PD_NET_004_F05["F05 · 模型窗口配置"]
  PD_NET_004 --> PD_NET_004_F06["F06 · 本地模型帮助"]
  M_net --> PD_NET_005["PD-NET-005 · 发现与加入题录"]
  PD_NET_005 --> PD_NET_005_F01["F01 · 论文关键词搜索"]
  PD_NET_005 --> PD_NET_005_F02["F02 · DOI搜索"]
  PD_NET_005 --> PD_NET_005_F03["F03 · 检索预览"]
  PD_NET_005 --> PD_NET_005_F04["F04 · 结果题录"]
  PD_NET_005 --> PD_NET_005_F05["F05 · 加入库"]
  PD_NET_005 --> PD_NET_005_F06["F06 · 仅题录状态"]
```

</details>
<!-- feature-mermaid-module-net:end -->

<a id="pd-net-001"></a>
#### PD-NET-001 远程预览和一次点击动作的边界 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-net-001)。代码／规则位置：[app/web/src/settings](../app/web/src/settings)、[app/backend/settings](../app/backend/settings)、[app/web/src/library/Discover.jsx](../app/web/src/library/Discover.jsx)。
- 实现线索：[2026-11-17-015-dictionary-interactions](engineering/2026-11-17-015-dictionary-interactions.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)；[2026-11-24-007-ai-single-send](engineering/2026-11-24-007-ai-single-send.md)。盘点前总表有3条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NET-001/F01 | 一次显式动作边界 | AI统一一次动作；其他任务保留规则 | 显式ask／旧approval拒绝模拟通过 | ENG自测：附图／精读／普通子集通过 | 真实外发未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |
| PD-NET-001/F02 | 其他任务预览确认 | 保留模型翻译确认 | model translation Send回归通过 | ENG自测：本页模型翻译预览后执行一次 | 其他任务全矩阵未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |
| PD-NET-001/F03 | 最小发送范围 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-001/F04 | 不可变请求快照 | 已核问题来源快照 | PDF／设置／历史失效及图像字节模拟通过 | GUI子集通过；切换竞态未全验 | 真实服务未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |
| PD-NET-001/F05 | 防重复消费 | 单次消费；不自动重发不明结果 | 重复token／双击／不明结果模拟通过 | ENG自测：各显式动作模型调用数核对 | 真实服务未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |

<a id="pd-net-002"></a>
#### PD-NET-002 凭据、地址与本机边界 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-net-002)。代码／规则位置：[app/web/src/settings](../app/web/src/settings)、[app/backend/settings](../app/backend/settings)、[app/web/src/library/Discover.jsx](../app/web/src/library/Discover.jsx)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-17-003-pm-requirements-delivery](engineering/2026-11-17-003-pm-requirements-delivery.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NET-002/F01 | 凭据本机保存 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-002/F02 | 密钥不回显 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-002/F03 | 地址凭据隔离 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-002/F04 | 远程地址校验 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-002/F05 | 备份排除密钥 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="pd-net-003"></a>
#### PD-NET-003 查词、默认翻译来源与模型设置 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-net-003)。代码／规则位置：[app/web/src/settings](../app/web/src/settings)、[app/backend/settings](../app/backend/settings)、[app/web/src/library/Discover.jsx](../app/web/src/library/Discover.jsx)。
- 实现线索：[2026-11-22-014-model-list-and-reasoning-effort](engineering/2026-11-22-014-model-list-and-reasoning-effort.md)；[2026-11-22-019-bing-dictionary](engineering/2026-11-22-019-bing-dictionary.md)；[2026-11-23-003-web-capable-models-and-effort-menu](engineering/2026-11-23-003-web-capable-models-and-effort-menu.md)。盘点前总表有2条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：Bing Dictionary；DeepSeek 接入与迁移；推理强度与默认；服务与模型选择；模型设置精简；上下文设置与翻译影响；连接失败提示。

- 本轮局部更新：[ENG-20261124-019](engineering/2026-11-24-019-open-source-licenses-and-attribution.md)已补韦氏结果／历史的官方50 px Logo与来源归属，909项网页JS自测及隔离构建通过；280 px明暗组件样例已浏览器核对，无真实词典调用。仅该品牌显示子集，未部署／独立QA未验，不将F02默认来源或其他叶项升级为完整通过。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NET-003/F01 | 模型服务配置 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-003/F02 | 词典默认来源 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-003/F03 | 翻译默认来源 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-003/F04 | 目标语言 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-003/F05 | 按服务默认模型强度 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-003/F06 | 自定义模型 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-003/F07 | 模型列表刷新 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-003/F08 | 设置保存 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-003/F09 | 连接错误分类 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="pd-net-004"></a>
#### PD-NET-004 状态检查与高级配置 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-net-004)。代码／规则位置：[app/web/src/settings](../app/web/src/settings)、[app/backend/settings](../app/backend/settings)、[app/web/src/library/Discover.jsx](../app/web/src/library/Discover.jsx)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NET-004/F01 | 服务状态 | 模型入口已实现缺配置／未测试／本次成功失败；不推断其他服务或持久在线 | 原设置writer＋模型测试 | 受控正常／失败／重试及IAB已自测 | 真实提供方NOT_RUN | 未独立QA／已随ENG011部署8421；[ENG004](engineering/2026-11-27-004-model-connection-test.md) |
| PD-NET-004/F02 | 最近检测时间 | 本次显式模型测试返回UTC时间；会话内显示，重开未测试不伪造历史 | 测试响应／UI | 时间与迟到失效自测 | 真实提供方NOT_RUN | 未独立QA／不含持久检测历史；[ENG004](engineering/2026-11-27-004-model-connection-test.md) |
| PD-NET-004/F03 | 测试连接 | 模型设置一次固定文本，无正文／笔记；同步有效配置并CAS；不自动测试／重发 | 单一POST＋既有模型传输 | 双击／保存失败／身份变化／错误脱敏及IAB | 真实服务NOT_RUN；非模型入口待核 | 待独立QA；[ENG004](engineering/2026-11-27-004-model-connection-test.md) |
| PD-NET-004/F04 | 高级地址 | 原自定义地址保留；缺地址入口直接展开同字段并聚焦 | 原高级组件 | IAB缺项焦点／英文640px自测 | 无外发 | 未独立QA／原生200%NOT_RUN；[ENG004](engineering/2026-11-27-004-model-connection-test.md) |
| PD-NET-004/F05 | 模型窗口配置 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-004/F06 | 本地模型帮助 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="pd-net-005"></a>
#### PD-NET-005 发现与加入题录 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-net-005)。代码／规则位置：[app/web/src/settings](../app/web/src/settings)、[app/backend/settings](../app/backend/settings)、[app/web/src/library/Discover.jsx](../app/web/src/library/Discover.jsx)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-17-003-pm-requirements-delivery](engineering/2026-11-17-003-pm-requirements-delivery.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：发现页空态。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NET-005/F01 | 论文关键词搜索 | 发现搜索失败被显示为无匹配 | 未映射 | QA-003/A02：503后关闭通知仍无匹配，缺持续失败／重试 | 合成503／390px；不代表真实Crossref本次故障 | 待失败与成功空结果分别复测；[QA-003](qa/2026-11-24-003-usability-task-audit.md) |
| PD-NET-005/F02 | DOI搜索 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-005/F03 | 检索预览 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-005/F04 | 结果题录 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-005/F05 | 加入库 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-005/F06 | 仅题录状态 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="module-exp"></a>
### 导出（EXP）

<!-- feature-mermaid-module-exp:start -->
<details>
<summary>展开完整功能树图（4个主节点，20个子功能／控制点）</summary>

```mermaid
flowchart LR
  M_exp["导出（EXP）"]
  M_exp --> PD_EXP_001["PD-EXP-001 · 原文件与带标注 PDF"]
  PD_EXP_001 --> PD_EXP_001_F01["F01 · 原PDF下载"]
  PD_EXP_001 --> PD_EXP_001_F02["F02 · 带标注PDF"]
  PD_EXP_001 --> PD_EXP_001_F03["F03 · 无效锚点报告"]
  PD_EXP_001 --> PD_EXP_001_F04["F04 · 原PDF保护"]
  M_exp --> PD_EXP_002["PD-EXP-002 · Markdown 和离线 HTML 笔记"]
  PD_EXP_002 --> PD_EXP_002_F01["F01 · Markdown导出"]
  PD_EXP_002 --> PD_EXP_002_F02["F02 · 离线HTML导出"]
  PD_EXP_002 --> PD_EXP_002_F03["F03 · 按篇与批量笔记"]
  PD_EXP_002 --> PD_EXP_002_F04["F04 · 图片资源"]
  PD_EXP_002 --> PD_EXP_002_F05["F05 · 缺失内容清单"]
  M_exp --> PD_EXP_003["PD-EXP-003 · BibTeX、RIS 与简式引用"]
  PD_EXP_003 --> PD_EXP_003_F01["F01 · 单篇BibTeX"]
  PD_EXP_003 --> PD_EXP_003_F02["F02 · 批量BibTeX"]
  PD_EXP_003 --> PD_EXP_003_F03["F03 · 单篇RIS"]
  PD_EXP_003 --> PD_EXP_003_F04["F04 · 批量RIS"]
  PD_EXP_003 --> PD_EXP_003_F05["F05 · 简式引用"]
  PD_EXP_003 --> PD_EXP_003_F06["F06 · 引用复制"]
  M_exp --> PD_EXP_004["PD-EXP-004 · 对照 PDF"]
  PD_EXP_004 --> PD_EXP_004_F01["F01 · 双语PDF"]
  PD_EXP_004 --> PD_EXP_004_F02["F02 · 实际批次范围"]
  PD_EXP_004 --> PD_EXP_004_F03["F03 · 缺译与跳过标记"]
  PD_EXP_004 --> PD_EXP_004_F04["F04 · 生词选区TXT"]
  PD_EXP_004 --> PD_EXP_004_F05["F05 · 导出错误重试"]
```

</details>
<!-- feature-mermaid-module-exp:end -->

<a id="pd-exp-001"></a>
#### PD-EXP-001 原文件与带标注 PDF · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-exp-001)。代码／规则位置：[app/backend/library/service.py](../app/backend/library/service.py)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-19-003-restriction-audit-assessment](engineering/2026-11-19-003-restriction-audit-assessment.md)；[2026-11-19-005-export-and-model-chunks](engineering/2026-11-19-005-export-and-model-chunks.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-EXP-001/F01 | 原PDF下载 | 真实下载受阻，应用行为待核 | 未映射 | QA-006/F07：浏览器报告下载取消，未取得文件 | BLOCKED；取消原因不明，不算确定应用缺陷 | 不得记出口PASS；待实际文件／哈希；[QA-006](qa/2026-11-24-006-real-workflow-regression.md) |
| PD-EXP-001/F02 | 带标注PDF | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-EXP-001/F03 | 无效锚点报告 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-EXP-001/F04 | 原PDF保护 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-exp-002"></a>
#### PD-EXP-002 Markdown 和离线 HTML 笔记 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-exp-002)。代码／规则位置：[app/backend/library/service.py](../app/backend/library/service.py)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-18-002-mcp-ai-control](engineering/2026-11-18-002-mcp-ai-control.md)；[2026-11-19-005-export-and-model-chunks](engineering/2026-11-19-005-export-and-model-chunks.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-EXP-002/F01 | Markdown导出 | 候选修复：唯一MD出口为ZIP，notes.md及去重images，无单MD兼容分支 | ENG028实际ZIP／独立资源读取及AI图像来源组合通过；实际浏览器下载尚未验证 | QA-006/A08：实际IAB下载非ZIP，FAIL | 未因文件取得就关闭格式缺陷 | 本轮实现／开发自测，待固定候选独立QA；原QA证据保留历史；[ENG024集成](engineering/2026-11-24-024-qa-r3-integration.md) |
| PD-EXP-002/F02 | 离线HTML导出 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-EXP-002/F03 | 按篇与批量笔记 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-EXP-002/F04 | 图片资源 | MD图片未按相对images资源打包 | 实际产物1个data:image，zip_package=false | QA-006/A08：GUI下载包格式FAIL | HTML嵌图是另一格式，不能替代MD | 待U17；[下载产物](../archive/qa/runs/20261124-full-workflows/import-export/iab-downloaded-artifacts.json) |
| PD-EXP-002/F05 | 缺失内容清单 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-exp-003"></a>
#### PD-EXP-003 BibTeX、RIS 与简式引用 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-exp-003)。代码／规则位置：[app/backend/library/service.py](../app/backend/library/service.py)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-EXP-003/F01 | 单篇BibTeX | r3候选：原生响应留存，旧缓存同路清理标签／空白，成熟转换保留类型／作者／字段，内联紧凑复制 | Citation33定向＋MCP实际产物一致；共同1530后端／963网页／4契约PASS，不相加 | Chrome离线Park样例12px／18px、去重复标题、字段顺序／横滚、503原位反馈；改前改后截图内联 | 本机Pandoc3.8.3；无新公网请求；Chrome中文原生200%引用/翻译子集自测通过并恢复110%，实际粘贴仍BLOCKED | r3未部署，r2仍在8421；待QA，原U07/U18不关闭；[ENG001 r3](engineering/2026-11-26-001-citation-api-inline.md#citation-r3-plan)；ENG004/r2只读HTTP已确认8421仍返回旧等待/格式头资产，Chrome加载与新候选独立QA未验 |
| PD-EXP-003/F02 | 批量BibTeX | r3候选与单篇／MCP共用清理，缺可靠引用明确失败 | 混合批量／缓存／恢复及MCP真实资源字节一致回归通过 | 本轮未做批量GUI落盘 | 目标引用工具重开未验 | r3未部署／待QA；[ENG001](engineering/2026-11-26-001-citation-api-inline.md#citation-r3-plan) |
| PD-EXP-003/F03 | 单篇RIS | r3候选保留原响应，排版转RIS纯文本语义；一次点击下载，忙状态不另占行 | 实体／上下标／MathML及原类型／作者／自定义字段回归通过 | r2正式真实API HTTP200及本机548字节保留历史；r3原生Chrome另存为取得153字节合成CPAPER/3作者文件，独立字段核对通过；不冒称真实Park RIS | 目标工具导入未验 | r3未部署／待QA；[ENG001](engineering/2026-11-26-001-citation-api-inline.md#citation-r3-plan) |
| PD-EXP-003/F04 | 批量RIS | Q21记录未实现；当前待复核 | 未映射 | 未验 | 不适用 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |
| PD-EXP-003/F05 | 简式引用 | 本篇生成已有实际结果 | 隔离端点子集通过 | QA-005：本篇短引用出现且与已存题录一致 | 真实Chrome本篇子集；题录原始来源准确性未核 | 非完整引用质量验收，Copy另验；[QA-005](qa/2026-11-24-005-citation-action-recheck.md) |
| PD-EXP-003/F06 | 引用复制 | r3候选直接复制同一清理结果，成功才提示，失败留文 | 组件核完整文本、失败及取消保留通过 | Chrome显示正确；原生复制未取得可核系统粘贴，工具虚拟粘贴为空，后续连接断开；BLOCKED，应用/工具原因未定 | 不以提示或API解析替代系统粘贴 | r3未部署／待QA；[ENG001](engineering/2026-11-26-001-citation-api-inline.md#citation-r3-plan) |

<a id="pd-exp-004"></a>
#### PD-EXP-004 对照 PDF · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-exp-004)。代码／规则位置：[app/backend/library/service.py](../app/backend/library/service.py)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-EXP-004/F01 | 双语PDF | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-EXP-004/F02 | 实际批次范围 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-EXP-004/F03 | 缺译与跳过标记 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-EXP-004/F04 | 生词选区TXT | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-EXP-004/F05 | 导出错误重试 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="module-dat"></a>
### 备份恢复与迁移（DAT）

<!-- feature-mermaid-module-dat:start -->
<details>
<summary>展开完整功能树图（10个主节点，50个子功能／控制点）</summary>

```mermaid
flowchart LR
  M_dat["备份恢复与迁移（DAT）"]
  M_dat --> PD_DAT_001["PD-DAT-001 · 数据位置与完整备份"]
  PD_DAT_001 --> PD_DAT_001_F01["F01 · 本机数据目录"]
  PD_DAT_001 --> PD_DAT_001_F02["F02 · 完整ZIP备份"]
  PD_DAT_001 --> PD_DAT_001_F03["F03 · 备份清单"]
  PD_DAT_001 --> PD_DAT_001_F04["F04 · 密钥排除"]
  PD_DAT_001 --> PD_DAT_001_F05["F05 · 备份下载"]
  M_dat --> PD_DAT_002["PD-DAT-002 · 恢复先检查再应用"]
  PD_DAT_002 --> PD_DAT_002_F01["F01 · 恢复文件选择"]
  PD_DAT_002 --> PD_DAT_002_F02["F02 · 恢复校验预览"]
  PD_DAT_002 --> PD_DAT_002_F03["F03 · 冲突选择"]
  PD_DAT_002 --> PD_DAT_002_F04["F04 · 应用前恢复点"]
  PD_DAT_002 --> PD_DAT_002_F05["F05 · 取消恢复"]
  M_dat --> PD_DAT_003["PD-DAT-003 · 论文身份和哈希去重"]
  PD_DAT_003 --> PD_DAT_003_F01["F01 · 稳定论文ID"]
  PD_DAT_003 --> PD_DAT_003_F02["F02 · 文件哈希去重"]
  PD_DAT_003 --> PD_DAT_003_F03["F03 · 题录身份匹配"]
  PD_DAT_003 --> PD_DAT_003_F04["F04 · 同标题冲突"]
  M_dat --> PD_DAT_004["PD-DAT-004 · 已有论文的新增笔记合并"]
  PD_DAT_004 --> PD_DAT_004_F01["F01 · 新增笔记合并"]
  PD_DAT_004 --> PD_DAT_004_F02["F02 · 原笔记身份"]
  PD_DAT_004 --> PD_DAT_004_F03["F03 · 笔记冲突副本"]
  PD_DAT_004 --> PD_DAT_004_F05["F05 · 重复恢复幂等"]
  M_dat --> PD_DAT_005["PD-DAT-005 · 其他内容的合并和冲突"]
  PD_DAT_005 --> PD_DAT_005_F01["F01 · 文件夹合并"]
  PD_DAT_005 --> PD_DAT_005_F02["F02 · 图表合并"]
  PD_DAT_005 --> PD_DAT_005_F03["F03 · 附件合并"]
  PD_DAT_005 --> PD_DAT_005_F04["F04 · 翻译合并"]
  PD_DAT_005 --> PD_DAT_005_F05["F05 · 设置冲突"]
  PD_DAT_005 --> PD_DAT_005_F06["F06 · 阅读进度冲突"]
  M_dat --> PD_DAT_006["PD-DAT-006 · 应用失败与恢复报告"]
  PD_DAT_006 --> PD_DAT_006_F01["F01 · 失败回滚"]
  PD_DAT_006 --> PD_DAT_006_F02["F02 · 恢复报告"]
  PD_DAT_006 --> PD_DAT_006_F03["F03 · 部分失败明示"]
  PD_DAT_006 --> PD_DAT_006_F04["F04 · 恢复点还原"]
  PD_DAT_006 --> PD_DAT_006_F05["F05 · 历史栈重置说明"]
  M_dat --> PD_DAT_007["PD-DAT-007 · ReadPaper 本地导出包导入"]
  PD_DAT_007 --> PD_DAT_007_F01["F01 · 界面选择ReadPaper包"]
  PD_DAT_007 --> PD_DAT_007_F02["F02 · 导入预览"]
  PD_DAT_007 --> PD_DAT_007_F03["F03 · 目录PDF笔记迁移"]
  PD_DAT_007 --> PD_DAT_007_F04["F04 · 重复迁移"]
  PD_DAT_007 --> PD_DAT_007_F05["F05 · 迁移报告"]
  M_dat --> PD_DAT_008["PD-DAT-008 · 旧批注转换与待检查项"]
  PD_DAT_008 --> PD_DAT_008_F01["F01 · 文字批注转换"]
  PD_DAT_008 --> PD_DAT_008_F02["F02 · 截图批注转换"]
  PD_DAT_008 --> PD_DAT_008_F03["F03 · 异常载荷保留"]
  PD_DAT_008 --> PD_DAT_008_F04["F04 · 待校对列表"]
  PD_DAT_008 --> PD_DAT_008_F05["F05 · 原始信息对照"]
  M_dat --> PD_DAT_009["PD-DAT-009 · 旧数据迁移与格式升级"]
  PD_DAT_009 --> PD_DAT_009_F01["F01 · 旧格式升级"]
  PD_DAT_009 --> PD_DAT_009_F02["F02 · 未知字段保留"]
  PD_DAT_009 --> PD_DAT_009_F03["F03 · 旧收藏清理"]
  PD_DAT_009 --> PD_DAT_009_F04["F04 · 升级前备份"]
  PD_DAT_009 --> PD_DAT_009_F05["F05 · 升级后数量核对"]
  M_dat --> PD_DAT_010["PD-DAT-010 · 迁入阅读状态、进度与时间"]
  PD_DAT_010 --> PD_DAT_010_F01["F01 · 迁入阅读状态"]
  PD_DAT_010 --> PD_DAT_010_F02["F02 · 真实进度与未知值"]
  PD_DAT_010 --> PD_DAT_010_F03["F03 · 最后阅读时间"]
  PD_DAT_010 --> PD_DAT_010_F04["F04 · 阅读要点"]
  PD_DAT_010 --> PD_DAT_010_F05["F05 · 原始日期保留"]
```

</details>
<!-- feature-mermaid-module-dat:end -->

<a id="pd-dat-001"></a>
#### PD-DAT-001 数据位置与完整备份 · P0

- **2026-11-27三档清理候选及首批独立子检查完成，整批验收／实际发布未完成：** [正式规则](PRODUCT_PROMPT.md#data-retention-policy)19项按8立即／7限期／4长期执行。[ENG013/r3](engineering/2026-11-27-013-data-retention-migration.md#fixed-candidate-r3)固定1062源／358构建，1654后端、1279网页／扩展、32 MCP及标准构建／依赖检查通过；服务器43表／1189文件已实际还原，最终候选隔离迁移核24类用户成果、36张无需转换的表及资源／ID保持。47条历史删除时间未知的最小映射保全，不冒报到期清理。[QA038首批独立结果](qa/2026-11-27-004-retention-migration-acceptance.md#eng013-r3-first-results)为22限定检查点22PASS／0新实现FAIL，含默认60秒空闲／启动清理、期限边界、实际ZIP和官方SDK MCP进程链；19项完整复合流程未全验，真实浏览器／已装扩展／用户MCP宿主与客户端还原、GUI出口／双窗／中断等仍欠，Chrome人工接管未返回；8421和已装客户端保持ENG012，不把源码、自测或保全演练当实际交付。[原统一计划](product/2026-11-19-005-product-self-review.md#hof-20261127-010-r2)。

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-dat-001)。代码／规则位置：[app/backend/settings/restore.py](../app/backend/settings/restore.py)、[app/scripts/maintenance/import_readpaper.py](../app/scripts/maintenance/import_readpaper.py)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-17-004-settings-label](engineering/2026-11-17-004-settings-label.md)；[2026-11-17-005-architecture-documentation](engineering/2026-11-17-005-architecture-documentation.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-DAT-001/F01 | 本机数据目录 | GET首载错误／原处Retry，可靠路径保留与离开隔离 | 6项effect及1112网页PASS，不含真实设备 | IAB单settings503／双对象独立恢复、英文390px／键盘通过 | 独立Chrome限定通过；原生200%／真实磁盘未验 | QA018在ENG009独立复测原A01通过，含单／双503原位恢复及英文390键盘；[ENG009](engineering/2026-11-27-009-data-settings-retry.md)固定候选已随ENG011部署8421 |
| PD-DAT-001/F02 | 完整ZIP备份 | r4候选：新建列／表白名单成果DB及非敏感设置，排历史与永久删除名单 | ENG025隔离设置／源身份／排除／原包回放；新完整候选与GUI待QA | IAB空目标恢复后de→zh、toolbar→translate、AI指令空，FAIL | 独立库；不是生产资料或全面密钥泄漏结论 | 本轮实现／开发自测，待固定候选独立QA；原QA证据保留历史；[ENG024集成](engineering/2026-11-24-024-qa-r3-integration.md) |
| PD-DAT-001/F03 | 备份清单 | 候选实现：format2／schema／稳定源库ID及全成员size+SHA清单 | ENG025坏包零目标写／设置补偿自测；不把CRC子集当完整清单验证 | 实际下载包检查；ZIP CRC正常不满足清单契约 | 源身份／schema语义待明确，非完整校验通过 | 本轮实现／开发自测，待固定候选独立QA；原QA证据保留历史；[ENG024集成](engineering/2026-11-24-024-qa-r3-integration.md) |
| PD-DAT-001/F04 | 密钥排除 | 本夹具伪密钥未入实际备份 | QA-006：fake secret排除的子集证据 | 未证明真实令牌泄漏；未全面核所有凭据类型 | 操作历史A04另列失败，不能合称无泄漏 | 密钥排除子集，不是全面通过；[恢复GUI报告](../archive/qa/runs/20261124-full-workflows/backup-restore/agent-report.md) |
| PD-DAT-001/F05 | 备份下载 | GUI实际ZIP下载已取得 | 实际ZIP／原文件字节及源库零写核对 | Chrome源导出、后续IAB目标恢复各有产物；范围内通过 | 下载可用不代表完整范围／排除项符合要求 | 备份契约仍FAIL；[恢复GUI报告](../archive/qa/runs/20261124-full-workflows/backup-restore/agent-report.md) |

<a id="pd-dat-002"></a>
#### PD-DAT-002 恢复先检查再应用 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-dat-002)。代码／规则位置：[app/backend/settings/restore.py](../app/backend/settings/restore.py)、[app/scripts/maintenance/import_readpaper.py](../app/scripts/maintenance/import_readpaper.py)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-DAT-002/F01 | 恢复文件选择 | 真实IAB选择ZIP并提交已执行 | 原API证据保留原范围 | QA-006：IAB上传→预览→取消／应用→重开取得证据 | 原Chrome工具阻塞保留，不能用IAB替代其兼容验证 | GUI选择子集通过；[恢复GUI报告](../archive/qa/runs/20261124-full-workflows/backup-restore/agent-report.md) |
| PD-DAT-002/F02 | 恢复校验预览 | 候选实现：完整校验后预览，旧包一次转换及明确源库选择 | ENG025隔离坏包／目标设置revision／原始包保全；新GUI完整链待QA | IAB预览／取消／应用／重开已验；A05清单缺项FAIL | 原Q24 Chrome上传阻塞是历史；IAB不同环境 | 本轮实现／开发自测，待固定候选独立QA；原QA证据保留历史；[ENG024集成](engineering/2026-11-24-024-qa-r3-integration.md) |
| PD-DAT-002/F03 | 冲突选择 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-002/F04 | 应用前恢复点 | 有实现报告 | Q24：API子集通过 | Q24：GUI上传受工具阻塞 | 不适用 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-DAT-002/F05 | 取消恢复 | 恢复预览取消已有实际GUI证据 | Q24原API子集通过 | QA-006：IAB取消前后目标零写，范围内PASS | 原Chrome工具阻塞保留；新候选需再验 | 非完整备份验收；[恢复GUI报告](../archive/qa/runs/20261124-full-workflows/backup-restore/agent-report.md) |

<a id="pd-dat-003"></a>
#### PD-DAT-003 论文身份和哈希去重 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-dat-003)。代码／规则位置：[app/backend/settings/restore.py](../app/backend/settings/restore.py)、[app/scripts/maintenance/import_readpaper.py](../app/scripts/maintenance/import_readpaper.py)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-DAT-003/F01 | 稳定论文ID | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-003/F02 | 文件哈希去重 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-003/F03 | 题录身份匹配 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-003/F04 | 同标题冲突 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-dat-004"></a>
#### PD-DAT-004 已有论文的新增笔记合并 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-dat-004)。代码／规则位置：[app/backend/settings/restore.py](../app/backend/settings/restore.py)、[app/scripts/maintenance/import_readpaper.py](../app/scripts/maintenance/import_readpaper.py)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-DAT-004/F01 | 新增笔记合并 | r4候选修复：仅按当前库内容合并，不读历史删除决定或永久名单 | ENG025原QA实包删除B后合C恢复至5条；立即／清栈／65步／重启同语义 | A10旧删除后恢复观察不再按旧规则判缺陷；新语义未复测 | 当前实现可能从note_history暂时跳过B，需清理旧拦截 | 本轮实现／开发自测，待固定候选独立QA；原QA证据保留历史；[ENG024集成](engineering/2026-11-24-024-qa-r3-integration.md) |
| PD-DAT-004/F02 | 原笔记身份 | 有实现报告 | Q24：API保留身份／冲突／幂等通过 | GUI恢复闭环未验 | 不适用 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-DAT-004/F03 | 笔记冲突副本 | 有实现报告 | Q24：API保留身份／冲突／幂等通过 | GUI恢复闭环未验 | 不适用 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-DAT-004/F05 | 重复恢复幂等 | r4候选：缺少B按新增恢复，B存在时重复包去重；当前origin随笔记删除清理 | ENG025当前来源FK清理／恢复重复包与冲突变体自测；原A10是旧判据历史观察 | 删除后主动恢复B按新增处理；B存在时再次恢复不新增 | A10旧观察不等于新预期已通过，仍待复测 | 本轮实现／开发自测，待固定候选独立QA；原QA证据保留历史；[ENG024集成](engineering/2026-11-24-024-qa-r3-integration.md) |

<a id="pd-dat-005"></a>
#### PD-DAT-005 其他内容的合并和冲突 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-dat-005)。代码／规则位置：[app/backend/settings/restore.py](../app/backend/settings/restore.py)、[app/scripts/maintenance/import_readpaper.py](../app/scripts/maintenance/import_readpaper.py)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-DAT-005/F01 | 文件夹合并 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-005/F02 | 图表合并 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-005/F03 | 附件合并 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-005/F04 | 翻译合并 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-005/F05 | 设置冲突 | 完整备份未携带设置 | QA-006/A03实际包及恢复前后值 | IAB空目标非敏感设置还原失败；已有配置冲突矩阵未跑 | de／toolbar／指令原样例；凭据仍排除 | 待U12；[恢复GUI报告](../archive/qa/runs/20261124-full-workflows/backup-restore/agent-report.md) |
| PD-DAT-005/F06 | 阅读进度冲突 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-dat-006"></a>
#### PD-DAT-006 应用失败与恢复报告 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-dat-006)。代码／规则位置：[app/backend/settings/restore.py](../app/backend/settings/restore.py)、[app/scripts/maintenance/import_readpaper.py](../app/scripts/maintenance/import_readpaper.py)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-DAT-006/F01 | 失败回滚 | 事务凭据判定与补偿已实现；已随ENG-018部署8421；未逐叶上线复验 | 故障注入及新旧日志保全子集通过 | 恢复GUI完整闭环未验 | 真实断电／磁盘未验 | 待独立验收；[ENG-011](engineering/2026-11-24-011-restore-transaction-receipt.md) |
| PD-DAT-006/F02 | 恢复报告 | 保原报告幂等；新增读取错误／原位重试且保旧报告 | 报告503组件及原后端回归通过 | IAB503报告读取→原位重试通过；未执行恢复 | 真实磁盘未验 | B0候选自测，已随ENG011部署8421／待独立QA；[ENG-20261127-001](engineering/2026-11-27-001-b0-reliability.md) |
| PD-DAT-006/F03 | 部分失败明示 | 补偿失败保留输入并阻止新库读写 | 失败与重启拒绝服务模拟通过 | 本批未做失败GUI | 真实断电／磁盘未验 | 待独立验收；[ENG-011](engineering/2026-11-24-011-restore-transaction-receipt.md) |
| PD-DAT-006/F04 | 恢复点还原 | 先回退数据库再清本次文件 | 回退失败及回退后中断模拟通过 | 恢复GUI完整闭环未验 | 真实断电／磁盘未验 | 待独立验收；[ENG-011](engineering/2026-11-24-011-restore-transaction-receipt.md) |
| PD-DAT-006/F05 | 历史栈重置说明 | r4候选：恢复不依赖有限操作栈判断删除；内部回退与便携成果分责 | ENG025清栈／65步／重启恢复一致；无新增永久删除表，新独立QA待验 | 重置提示完整性未验；删除判断不再依赖历史 | 用户撤销持续删除设计；有限撤销与回退规则保留 | 本轮实现／开发自测，待固定候选独立QA；原QA证据保留历史；[ENG024集成](engineering/2026-11-24-024-qa-r3-integration.md) |

<a id="pd-dat-007"></a>
#### PD-DAT-007 ReadPaper 本地导出包导入 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-dat-007)。代码／规则位置：[app/backend/settings/restore.py](../app/backend/settings/restore.py)、[app/scripts/maintenance/import_readpaper.py](../app/scripts/maintenance/import_readpaper.py)。
- 实现线索：[2026-11-17-001-migration-and-reading](engineering/2026-11-17-001-migration-and-reading.md)；[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。盘点前总表有2条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-DAT-007/F01 | 界面选择ReadPaper包 | Q21记录无GUI；当前待复核 | 未映射 | 未验 | 不适用 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |
| PD-DAT-007/F02 | 导入预览 | Q21记录无GUI；当前待复核 | 未映射 | 未验 | 不适用 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |
| PD-DAT-007/F03 | 目录PDF笔记迁移 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-007/F04 | 重复迁移 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-007/F05 | 迁移报告 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-dat-008"></a>
#### PD-DAT-008 旧批注转换与待检查项 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-dat-008)。代码／规则位置：[app/backend/settings/restore.py](../app/backend/settings/restore.py)、[app/scripts/maintenance/import_readpaper.py](../app/scripts/maintenance/import_readpaper.py)。
- 实现线索：[2026-11-17-001-migration-and-reading](engineering/2026-11-17-001-migration-and-reading.md)；[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-DAT-008/F01 | 文字批注转换 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-008/F02 | 截图批注转换 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-008/F03 | 异常载荷保留 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-008/F04 | 待校对列表 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-008/F05 | 原始信息对照 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-dat-009"></a>
#### PD-DAT-009 旧数据迁移与格式升级 · P1

- 2026-11-27用户明确迁移优先：本次只读核到旧字符上限仍影响运行分段、旧AI包装正文仍在正常读取投影、新库仍从旧DDL经升级链建成当前表。已更新唯一规范和PD目标，尚未执行这些迁移，不升级任何实现／QA结论；沿原F13及既有迁移工程范围收口。[本次证据及判断](product/2026-11-19-005-product-self-review.md#migration-first-review-20261127)。受支持旧备份边界转换、提供方适配和真实PDF来源身份不因legacy字样改判冗余。

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-dat-009)。代码／规则位置：[app/backend/settings/restore.py](../app/backend/settings/restore.py)、[app/scripts/maintenance/import_readpaper.py](../app/scripts/maintenance/import_readpaper.py)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-19-003-restriction-audit-assessment](engineering/2026-11-19-003-restriction-audit-assessment.md)；[2026-11-19-004-protocol-migration-assessment](engineering/2026-11-19-004-protocol-migration-assessment.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-DAT-009/F01 | 旧格式升级 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-009/F02 | 未知字段保留 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-009/F03 | 旧收藏清理 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-009/F04 | 升级前备份 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-009/F05 | 升级后数量核对 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-dat-010"></a>
#### PD-DAT-010 迁入阅读状态、进度与时间 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-dat-010)。代码／规则位置：[app/backend/settings/restore.py](../app/backend/settings/restore.py)、[app/scripts/maintenance/import_readpaper.py](../app/scripts/maintenance/import_readpaper.py)。
- 实现线索：[2026-11-17-001-migration-and-reading](engineering/2026-11-17-001-migration-and-reading.md)；[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-19-002-reading-position-correction](engineering/2026-11-19-002-reading-position-correction.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-DAT-010/F01 | 迁入阅读状态 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-010/F02 | 真实进度与未知值 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-010/F03 | 最后阅读时间 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-010/F04 | 阅读要点 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-010/F05 | 原始日期保留 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="module-mcp"></a>
### AI客户端连接与控制（MCP）

<!-- feature-mermaid-module-mcp:start -->
<details>
<summary>展开完整功能树图（10个主节点，57个子功能／控制点）</summary>

```mermaid
flowchart LR
  M_mcp["AI客户端连接与控制（MCP）"]
  M_mcp --> PD_MCP_001["PD-MCP-001 · 连接设置、客户端配置与撤销"]
  PD_MCP_001 --> PD_MCP_001_F01["F01 · 启停连接"]
  PD_MCP_001 --> PD_MCP_001_F02["F02 · 新建配对"]
  PD_MCP_001 --> PD_MCP_001_F03["F03 · 权限选择"]
  PD_MCP_001 --> PD_MCP_001_F04["F04 · 配置复制"]
  PD_MCP_001 --> PD_MCP_001_F05["F05 · 撤销连接"]
  PD_MCP_001 --> PD_MCP_001_F06["F06 · 协议测试"]
  PD_MCP_001 --> PD_MCP_001_F07["F07 · 撤销历史"]
  M_mcp --> PD_MCP_002["PD-MCP-002 · 工具契约、结构结果与可靠重试"]
  PD_MCP_002 --> PD_MCP_002_F01["F01 · 结构化工具契约"]
  PD_MCP_002 --> PD_MCP_002_F02["F02 · 幂等requestID"]
  PD_MCP_002 --> PD_MCP_002_F03["F03 · 操作状态"]
  PD_MCP_002 --> PD_MCP_002_F04["F04 · 可靠重试"]
  PD_MCP_002 --> PD_MCP_002_F05["F05 · 错误分类"]
  PD_MCP_002 --> PD_MCP_002_F06["F06 · 版本冲突"]
  M_mcp --> PD_MCP_003["PD-MCP-003 · 文献、页文、笔记与来源读取"]
  PD_MCP_003 --> PD_MCP_003_F01["F01 · 列文献"]
  PD_MCP_003 --> PD_MCP_003_F02["F02 · 读题录"]
  PD_MCP_003 --> PD_MCP_003_F03["F03 · 读页文"]
  PD_MCP_003 --> PD_MCP_003_F04["F04 · 搜正文"]
  PD_MCP_003 --> PD_MCP_003_F05["F05 · 列读笔记"]
  PD_MCP_003 --> PD_MCP_003_F06["F06 · 不可变来源引用"]
  M_mcp --> PD_MCP_004["PD-MCP-004 · 导入与文献、文件夹、默认来源整理"]
  PD_MCP_004 --> PD_MCP_004_F01["F01 · PDF导入"]
  PD_MCP_004 --> PD_MCP_004_F02["F02 · 题录编辑"]
  PD_MCP_004 --> PD_MCP_004_F03["F03 · 文件夹创建编辑"]
  PD_MCP_004 --> PD_MCP_004_F04["F04 · 文件夹归属"]
  PD_MCP_004 --> PD_MCP_004_F05["F05 · 默认来源设置"]
  M_mcp --> PD_MCP_005["PD-MCP-005 · AI创建、编辑、删除笔记与撤销"]
  PD_MCP_005 --> PD_MCP_005_F01["F01 · 新建笔记"]
  PD_MCP_005 --> PD_MCP_005_F02["F02 · 更新原笔记"]
  PD_MCP_005 --> PD_MCP_005_F03["F03 · 删除笔记"]
  PD_MCP_005 --> PD_MCP_005_F04["F04 · 撤销重做"]
  PD_MCP_005 --> PD_MCP_005_F05["F05 · 来源保护"]
  M_mcp --> PD_MCP_006["PD-MCP-006 · 打开论文、读取选区与控制具体阅读器"]
  PD_MCP_006 --> PD_MCP_006_F01["F01 · 打开论文"]
  PD_MCP_006 --> PD_MCP_006_F02["F02 · 列阅读器"]
  PD_MCP_006 --> PD_MCP_006_F03["F03 · 读取选区"]
  PD_MCP_006 --> PD_MCP_006_F04["F04 · 指定阅读器跳页"]
  PD_MCP_006 --> PD_MCP_006_F05["F05 · 调整布局"]
  PD_MCP_006 --> PD_MCP_006_F06["F06 · 草稿等待"]
  PD_MCP_006 --> PD_MCP_006_F07["F07 · 执行回执"]
  M_mcp --> PD_MCP_007["PD-MCP-007 · 图表、引文、附件读取和导出产物"]
  PD_MCP_007 --> PD_MCP_007_F01["F01 · 读图表"]
  PD_MCP_007 --> PD_MCP_007_F02["F02 · 读引文"]
  PD_MCP_007 --> PD_MCP_007_F03["F03 · 读附件"]
  PD_MCP_007 --> PD_MCP_007_F04["F04 · 导出产物"]
  PD_MCP_007 --> PD_MCP_007_F05["F05 · 分块产物读取"]
  M_mcp --> PD_MCP_008["PD-MCP-008 · 已存翻译、长任务、取消与远程执行"]
  PD_MCP_008 --> PD_MCP_008_F01["F01 · 读翻译历史"]
  PD_MCP_008 --> PD_MCP_008_F02["F02 · 明确委托翻译"]
  PD_MCP_008 --> PD_MCP_008_F03["F03 · 长任务进度"]
  PD_MCP_008 --> PD_MCP_008_F04["F04 · 取消"]
  PD_MCP_008 --> PD_MCP_008_F05["F05 · 失败重试"]
  PD_MCP_008 --> PD_MCP_008_F06["F06 · 结果不明对账"]
  M_mcp --> PD_MCP_009["PD-MCP-009 · 删除、恢复和外发的明确批准"]
  PD_MCP_009 --> PD_MCP_009_F01["F01 · 准备影响预览"]
  PD_MCP_009 --> PD_MCP_009_F02["F02 · 本机批准"]
  PD_MCP_009 --> PD_MCP_009_F03["F03 · 提交变更"]
  PD_MCP_009 --> PD_MCP_009_F04["F04 · 批准过期"]
  PD_MCP_009 --> PD_MCP_009_F05["F05 · 删除恢复边界"]
  M_mcp --> PD_MCP_010["PD-MCP-010 · 同业务同步、操作记录及完整验收"]
  PD_MCP_010 --> PD_MCP_010_F01["F01 · 共用业务服务"]
  PD_MCP_010 --> PD_MCP_010_F02["F02 · 网页数据刷新"]
  PD_MCP_010 --> PD_MCP_010_F03["F03 · 最近操作记录"]
  PD_MCP_010 --> PD_MCP_010_F04["F04 · 权限全矩阵"]
  PD_MCP_010 --> PD_MCP_010_F05["F05 · 真实客户端验收"]
```

</details>
<!-- feature-mermaid-module-mcp:end -->

<a id="pd-mcp-001"></a>
#### PD-MCP-001 连接设置、客户端配置与撤销 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-mcp-001)。代码／规则位置：[app/backend/integrations/mcp](../app/backend/integrations/mcp)、[app/mcp](../app/mcp)。
- 实现线索：[2026-11-18-002-mcp-ai-control](engineering/2026-11-18-002-mcp-ai-control.md)；[2026-11-19-015-task-review-batch](engineering/2026-11-19-015-task-review-batch.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：历史连接密度。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-MCP-001/F01 | 启停连接 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-001/F02 | 新建配对 | 新建整理连接一次提交目录／翻译许可；原后端，无先创建后PATCH；失败保草稿并刷新实际列表 | 实际HTTP16项与组件事件19项子集 | IAB受控admin＋真实私有草稿；未生成实际授权 | 真实客户端／协议GUI NOT_RUN | 未独立QA／已随ENG011部署8421，客户端类型仍沿既有通用stdio；[ENG005](engineering/2026-11-27-005-mcp-connection-setup.md) |
| PD-MCP-001/F03 | 权限选择 | 默认read／翻译false；创建与编辑共用适用字段，read不发隐藏许可，改名不顺带应用授权 | 默认／完整创建／校验全不写／同名／关闭撤销回归 | IAB完整创建／重开双草稿／改名保原授权，中英640px | 原生200%／真实客户端NOT_RUN | 待独立QA；[ENG005](engineering/2026-11-27-005-mcp-connection-setup.md) |
| PD-MCP-001/F04 | 配置复制 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-001/F05 | 撤销连接 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-001/F06 | 协议测试 | 保原SDK能力发现／状态工具；本次短结果＋时间，协议工具默认折叠，失败重试清旧成功 | 原探测＋MCP设置 | 组件行为及后端回归自测；MCP GUI NOT_RUN | 真实客户端NOT_RUN | 待独立QA／已随ENG011部署8421；[ENG004](engineering/2026-11-27-004-model-connection-test.md) |
| PD-MCP-001/F07 | 撤销历史 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |

<a id="pd-mcp-002"></a>
#### PD-MCP-002 工具契约、结构结果与可靠重试 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-mcp-002)。代码／规则位置：[app/backend/integrations/mcp](../app/backend/integrations/mcp)、[app/mcp](../app/mcp)。
- 实现线索：[2026-11-18-002-mcp-ai-control](engineering/2026-11-18-002-mcp-ai-control.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-MCP-002/F01 | 结构化工具契约 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-002/F02 | 幂等requestID | r8隔离官方SDK/同包sidecar原ID重放有界通过 | 实际stdio→HTTP、原子提交后退出74丢回包、重启sidecar；14依赖与客户端字节核符 | 同键同operation/note唯一、异载荷CONFLICT、缺对象NOT_FOUND；B/原件保全 | 非实际用户宿主/所有写工具/精确A19并发SDK重演；r9不冒称重跑 | [隔离SDK实证](qa/2026-11-26-001-whole-product-review-assessment.md#pm024-selection-sdk-results)，实际宿主换版在获准切换后核，不设循环依赖 |
| PD-MCP-002/F03 | 操作状态 | r8隔离SDK丢回包后操作查回及原ID唯一重放通过范围内 | 真实进程退出74/APP_UNAVAILABLE、服务与sidecar重启、原ledger持续 | 11SDK/19DB文件支持断言不当30用户流程；两自建连接API撤销，18504释放 | 实际宿主发布后核；不代其他任务状态/TTL总验收或r9新执行 | [实际SDK与结果边界](qa/2026-11-26-001-whole-product-review-assessment.md#pm024-selection-sdk-results)，全产品未放行 |
| PD-MCP-002/F04 | 可靠重试 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-002/F05 | 错误分类 | r8 A19限定RETEST_PASS，已知缺对象/取消准确保留，未知异常安全generic | 独立生产TaskTools/McpAccess实际读完注册前删除，真实SQLite/文件/线程；14支持断言 | NOT_FOUND/retryable:false、持久get_operation与同/新键一致；实际取消及两受控异常邻接通过 | 非HTTP/SDK/GUI/实际宿主；B制品/原件完整，不借领域PASS放行客户端 | [r8 A19原红和邻接](qa/2026-11-26-001-whole-product-review-assessment.md#eng014-r8-independent-retest-results)，原r6红保留；A20另列未放行 |
| PD-MCP-002/F06 | 版本冲突 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |

<a id="pd-mcp-003"></a>
#### PD-MCP-003 文献、页文、笔记与来源读取 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-mcp-003)。代码／规则位置：[app/backend/integrations/mcp](../app/backend/integrations/mcp)、[app/mcp](../app/mcp)。
- 实现线索：[2026-11-18-002-mcp-ai-control](engineering/2026-11-18-002-mcp-ai-control.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-MCP-003/F01 | 列文献 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-003/F02 | 读题录 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-003/F03 | 读页文 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-003/F04 | 搜正文 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-003/F05 | 列读笔记 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-003/F06 | 不可变来源引用 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |

<a id="pd-mcp-004"></a>
#### PD-MCP-004 导入与文献、文件夹、默认来源整理 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-mcp-004)。代码／规则位置：[app/backend/integrations/mcp](../app/backend/integrations/mcp)、[app/mcp](../app/mcp)。
- 实现线索：[2026-11-18-002-mcp-ai-control](engineering/2026-11-18-002-mcp-ai-control.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-MCP-004/F01 | PDF导入 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-004/F02 | 题录编辑 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-004/F03 | 文件夹创建编辑 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-004/F04 | 文件夹归属 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-004/F05 | 默认来源设置 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |

<a id="pd-mcp-005"></a>
#### PD-MCP-005 AI创建、编辑、删除笔记与撤销 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-mcp-005)。代码／规则位置：[app/backend/integrations/mcp](../app/backend/integrations/mcp)、[app/mcp](../app/mcp)。
- 实现线索：[2026-11-18-002-mcp-ai-control](engineering/2026-11-18-002-mcp-ai-control.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-MCP-005/F01 | 新建笔记 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-005/F02 | 更新原笔记 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-005/F03 | 删除笔记 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-005/F04 | 撤销重做 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-005/F05 | 来源保护 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |

<a id="pd-mcp-006"></a>
#### PD-MCP-006 打开论文、读取选区与控制具体阅读器 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-mcp-006)。代码／规则位置：[app/backend/integrations/mcp](../app/backend/integrations/mcp)、[app/mcp](../app/mcp)。
- 实现线索：[2026-11-18-002-mcp-ai-control](engineering/2026-11-18-002-mcp-ai-control.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-MCP-006/F01 | 打开论文 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-006/F02 | 列阅读器 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-006/F03 | 读取选区 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-006/F04 | 指定阅读器跳页 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-006/F05 | 调整布局 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-006/F06 | 草稿等待 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-006/F07 | 执行回执 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |

<a id="pd-mcp-007"></a>
#### PD-MCP-007 图表、引文、附件读取和导出产物 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-mcp-007)。代码／规则位置：[app/backend/integrations/mcp](../app/backend/integrations/mcp)、[app/mcp](../app/mcp)。
- 实现线索：[2026-11-18-002-mcp-ai-control](engineering/2026-11-18-002-mcp-ai-control.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-MCP-007/F01 | 读图表 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-007/F02 | 读引文 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-007/F03 | 读附件 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-007/F04 | 导出产物 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-007/F05 | 分块产物读取 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |

<a id="pd-mcp-008"></a>
#### PD-MCP-008 已存翻译、长任务、取消与远程执行 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-mcp-008)。代码／规则位置：[app/backend/integrations/mcp](../app/backend/integrations/mcp)、[app/mcp](../app/mcp)。
- 实现线索：[2026-11-18-002-mcp-ai-control](engineering/2026-11-18-002-mcp-ai-control.md)。盘点前总表有2条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-MCP-008/F01 | 读翻译历史 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-008/F02 | 明确委托翻译 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-008/F03 | 长任务进度 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-008/F04 | 取消 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-008/F05 | 失败重试 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-008/F06 | 结果不明对账 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |

<a id="pd-mcp-009"></a>
#### PD-MCP-009 删除、恢复和外发的明确批准 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-mcp-009)。代码／规则位置：[app/backend/integrations/mcp](../app/backend/integrations/mcp)、[app/mcp](../app/mcp)。
- 实现线索：未找到直接引用本编号的工程记录；保留待核对。盘点前总表有2条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-MCP-009/F01 | 准备影响预览 | Q21记录缺口；当前待复核 | 未映射 | 未验 | 真实客户端未验 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |
| PD-MCP-009/F02 | 本机批准 | Q21记录缺口；当前待复核 | 未映射 | 未验 | 真实客户端未验 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |
| PD-MCP-009/F03 | 提交变更 | Q21记录缺口；当前待复核 | 未映射 | 未验 | 真实客户端未验 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |
| PD-MCP-009/F04 | 批准过期 | Q21记录缺口；当前待复核 | 未映射 | 未验 | 真实客户端未验 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |
| PD-MCP-009/F05 | 删除恢复边界 | Q21记录缺口；当前待复核 | 未映射 | 未验 | 真实客户端未验 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |

<a id="pd-mcp-010"></a>
#### PD-MCP-010 同业务同步、操作记录及完整验收 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-mcp-010)。代码／规则位置：[app/backend/integrations/mcp](../app/backend/integrations/mcp)、[app/mcp](../app/mcp)。
- 实现线索：[2026-11-18-002-mcp-ai-control](engineering/2026-11-18-002-mcp-ai-control.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-MCP-010/F01 | 共用业务服务 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-010/F02 | 网页数据刷新 | Q21记录缺口；当前待复核 | 未映射 | 未验 | 真实客户端未验 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |
| PD-MCP-010/F03 | 最近操作记录 | Q21记录缺口；当前待复核 | 未映射 | 未验 | 真实客户端未验 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |
| PD-MCP-010/F04 | 权限全矩阵 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-010/F05 | 真实客户端验收 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |

<a id="module-qlt"></a>
### 质量、兼容与数据保护（QLT）

<!-- feature-mermaid-module-qlt:start -->
<details>
<summary>展开完整功能树图（6个主节点，28个子功能／控制点）</summary>

```mermaid
flowchart LR
  M_qlt["质量、兼容与数据保护（QLT）"]
  M_qlt --> PD_QLT_001["PD-QLT-001 · 大库与长文性能目标"]
  PD_QLT_001 --> PD_QLT_001_F01["F01 · 大库查询性能"]
  PD_QLT_001 --> PD_QLT_001_F02["F02 · PDF首屏性能"]
  PD_QLT_001 --> PD_QLT_001_F03["F03 · 长文资源目标"]
  PD_QLT_001 --> PD_QLT_001_F04["F04 · 性能证据"]
  M_qlt --> PD_QLT_002["PD-QLT-002 · 桌面、窄窗和无障碍"]
  PD_QLT_002 --> PD_QLT_002_F01["F01 · 桌面布局"]
  PD_QLT_002 --> PD_QLT_002_F02["F02 · 窄窗抽屉"]
  PD_QLT_002 --> PD_QLT_002_F03["F03 · 200%缩放"]
  PD_QLT_002 --> PD_QLT_002_F04["F04 · 键盘焦点"]
  PD_QLT_002 --> PD_QLT_002_F05["F05 · 屏幕阅读器"]
  PD_QLT_002 --> PD_QLT_002_F06["F06 · 触摸操作"]
  M_qlt --> PD_QLT_003["PD-QLT-003 · 阅读统计与隐私"]
  PD_QLT_003 --> PD_QLT_003_F01["F01 · 本地阅读统计"]
  PD_QLT_003 --> PD_QLT_003_F02["F02 · 统计口径"]
  PD_QLT_003 --> PD_QLT_003_F03["F03 · 隐私与退出"]
  M_qlt --> PD_QLT_004["PD-QLT-004 · 数据安全与内容边界"]
  PD_QLT_004 --> PD_QLT_004_F01["F01 · 原始数据保护"]
  PD_QLT_004 --> PD_QLT_004_F02["F02 · 文件路径安全"]
  PD_QLT_004 --> PD_QLT_004_F03["F03 · 跨站写保护"]
  PD_QLT_004 --> PD_QLT_004_F04["F04 · 内容不执行"]
  PD_QLT_004 --> PD_QLT_004_F05["F05 · 最小外发"]
  M_qlt --> PD_QLT_005["PD-QLT-005 · 需求、功能状态与验收证据分开"]
  PD_QLT_005 --> PD_QLT_005_F01["F01 · 唯一需求来源"]
  PD_QLT_005 --> PD_QLT_005_F02["F02 · 功能状态维护"]
  PD_QLT_005 --> PD_QLT_005_F03["F03 · 固定候选证据"]
  PD_QLT_005 --> PD_QLT_005_F04["F04 · 变更回归"]
  PD_QLT_005 --> PD_QLT_005_F05["F05 · 未测不算通过"]
  PD_QLT_005 --> PD_QLT_005_F06["F06 · 三级功能树浏览与节点导航"]
  M_qlt --> PD_QLT_006["PD-QLT-006 · 迁移核对与可选工作概况"]
  PD_QLT_006 --> PD_QLT_006_F01["F01 · 迁移核对报告"]
  PD_QLT_006 --> PD_QLT_006_F02["F02 · 原始对象查看"]
  PD_QLT_006 --> PD_QLT_006_F03["F03 · 待检查项"]
  PD_QLT_006 --> PD_QLT_006_F04["F04 · 七天笔记概况"]
```

</details>
<!-- feature-mermaid-module-qlt:end -->

<a id="pd-qlt-001"></a>
#### PD-QLT-001 大库与长文性能目标 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-qlt-001)。代码／规则位置：[docs/TEST_PLAN.md](../docs/TEST_PLAN.md)、[docs/qa/README.md](../docs/qa/README.md)。
- 实现线索：[2026-11-18-003-pdf-opening-performance](engineering/2026-11-18-003-pdf-opening-performance.md)；[2026-11-18-004-pdf-opening-implementation](engineering/2026-11-18-004-pdf-opening-implementation.md)；[2026-11-19-001-pdf-analysis-worker](engineering/2026-11-19-001-pdf-analysis-worker.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-QLT-001/F01 | 大库查询性能 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-001/F02 | PDF首屏性能 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-001/F03 | 长文资源目标 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-001/F04 | 性能证据 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |

<a id="pd-qlt-002"></a>
#### PD-QLT-002 桌面、窄窗和无障碍 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-qlt-002)。代码／规则位置：[docs/TEST_PLAN.md](../docs/TEST_PLAN.md)、[docs/qa/README.md](../docs/qa/README.md)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。
- 需一并核对的细则：焦点恢复细化。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-QLT-002/F01 | 桌面布局 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-002/F02 | 窄窗抽屉 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-002/F03 | 200%缩放 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-002/F04 | 键盘焦点 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-002/F05 | 屏幕阅读器 | 选区移除按钮缺可访问名称 | 未映射 | Q24D/A02：AX／DOM失败，未做完整读屏验证 | 真VoiceOver／NVDA及键盘全矩阵未验 | 待修复复测；[Q24D](qa/2026-11-24-002-design-meta-feature-audit.md) |
| PD-QLT-002/F06 | 触摸操作 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |

<a id="pd-qlt-003"></a>
#### PD-QLT-003 阅读统计与隐私 · P2

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-qlt-003)。代码／规则位置：[docs/TEST_PLAN.md](../docs/TEST_PLAN.md)、[docs/qa/README.md](../docs/qa/README.md)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-QLT-003/F01 | 本地阅读统计 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-003/F02 | 统计口径 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-003/F03 | 隐私与退出 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |

<a id="pd-qlt-004"></a>
#### PD-QLT-004 数据安全与内容边界 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-qlt-004)。代码／规则位置：[docs/TEST_PLAN.md](../docs/TEST_PLAN.md)、[docs/qa/README.md](../docs/qa/README.md)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-QLT-004/F01 | 原始数据保护 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-004/F02 | 文件路径安全 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-004/F03 | 跨站写保护 | 部分核对：正常HTML导航误拦截已修；API／写操作及Host／Origin保护保留 | ENG001相关74 PASS，含导航放行与跨站接口／写入／iframe等拒绝 | Chrome原403页刷新后文献库加载；论文PDF实际渲染通过 | 实际Chrome导航请求头已捕获；其他浏览器未验，无外发 | 已重启8421；非独立QA／完整安全验收；[ENG001](engineering/2026-11-25-001-page-navigation-guard.md) |
| PD-QLT-004/F04 | 内容不执行 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-004/F05 | 最小外发 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |

<a id="pd-qlt-005"></a>
#### PD-QLT-005 需求、功能状态与验收证据分开 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-qlt-005)。代码／规则位置：[docs/TEST_PLAN.md](../docs/TEST_PLAN.md)、[docs/qa/README.md](../docs/qa/README.md)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-17-003-pm-requirements-delivery](engineering/2026-11-17-003-pm-requirements-delivery.md)；[2026-11-17-007-collaboration-protocol](engineering/2026-11-17-007-collaboration-protocol.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-QLT-005/F01 | 唯一需求来源 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-005/F02 | 功能状态维护 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-005/F03 | 固定候选证据 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-005/F04 | 变更回归 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-005/F05 | 未测不算通过 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-005/F06 | 三级功能树浏览与节点导航 | 部分：只读连线树图、平移／缩放／全图、设置入口、三级聚焦与地址导航已实现；已部署8421；树图浏览／导航上线检查通过 | ENG-018解析／API／连线与大树缩放／视图及相邻回归自测，见记录 | ENG开发自测：连线贴合／无重叠、平移、全图、节点聚焦与历史、键盘、异常、320px及宽窗；浏览器200%未验（画布200%已验） | 无外发／资料零写入自测；跨浏览器与读屏未验 | 待独立验收；[ENG-018源码与证据](engineering/2026-11-24-018-feature-tree-admin.md#验证与证据)；[需求](PRODUCT_PROMPT.md#pd-qlt-005) |

<a id="pd-qlt-006"></a>
#### PD-QLT-006 迁移核对与可选工作概况 · P2

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-qlt-006)。代码／规则位置：[docs/TEST_PLAN.md](../docs/TEST_PLAN.md)、[docs/qa/README.md](../docs/qa/README.md)。
- 实现线索：[2026-11-17-001-migration-and-reading](engineering/2026-11-17-001-migration-and-reading.md)；[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-17-003-pm-requirements-delivery](engineering/2026-11-17-003-pm-requirements-delivery.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-QLT-006/F01 | 迁移核对报告 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-006/F02 | 原始对象查看 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-006/F03 | 待检查项 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-006/F04 | 七天笔记概况 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |

<a id="module-cmp"></a>
### 产品对标与防退化（CMP）

<!-- feature-mermaid-module-cmp:start -->
<details>
<summary>展开完整功能树图（3个主节点，11个子功能／控制点）</summary>

```mermaid
flowchart LR
  M_cmp["产品对标与防退化（CMP）"]
  M_cmp --> PD_CMP_001["PD-CMP-001 · 有来源的对标基线"]
  PD_CMP_001 --> PD_CMP_001_F01["F01 · ReadPaper来源基线"]
  PD_CMP_001 --> PD_CMP_001_F02["F02 · 能力对照"]
  PD_CMP_001 --> PD_CMP_001_F03["F03 · 核心任务保护"]
  PD_CMP_001 --> PD_CMP_001_F04["F04 · 资料来源记录"]
  M_cmp --> PD_CMP_002["PD-CMP-002 · 相同任务的操作和质量比较"]
  PD_CMP_002 --> PD_CMP_002_F01["F01 · 同任务对比"]
  PD_CMP_002 --> PD_CMP_002_F02["F02 · 操作步数"]
  PD_CMP_002 --> PD_CMP_002_F03["F03 · 正确性与保存"]
  PD_CMP_002 --> PD_CMP_002_F04["F04 · 性能与可读性"]
  M_cmp --> PD_CMP_003["PD-CMP-003 · 超过的判定与退步阻断"]
  PD_CMP_003 --> PD_CMP_003_F01["F01 · 超越门槛"]
  PD_CMP_003 --> PD_CMP_003_F02["F02 · 退步阻断"]
  PD_CMP_003 --> PD_CMP_003_F03["F03 · 证据与剩余差距"]
```

</details>
<!-- feature-mermaid-module-cmp:end -->

<a id="pd-cmp-001"></a>
#### PD-CMP-001 有来源的对标基线 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-cmp-001)。代码／规则位置：[docs/PRODUCT_PROMPT.md](../docs/PRODUCT_PROMPT.md)、[docs/qa/README.md](../docs/qa/README.md)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-CMP-001/F01 | ReadPaper来源基线 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-CMP-001/F02 | 能力对照 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-CMP-001/F03 | 核心任务保护 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-CMP-001/F04 | 资料来源记录 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |

<a id="pd-cmp-002"></a>
#### PD-CMP-002 相同任务的操作和质量比较 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-cmp-002)。代码／规则位置：[docs/PRODUCT_PROMPT.md](../docs/PRODUCT_PROMPT.md)、[docs/qa/README.md](../docs/qa/README.md)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-CMP-002/F01 | 同任务对比 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-CMP-002/F02 | 操作步数 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-CMP-002/F03 | 正确性与保存 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-CMP-002/F04 | 性能与可读性 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |

<a id="pd-cmp-003"></a>
#### PD-CMP-003 超过的判定与退步阻断 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-cmp-003)。代码／规则位置：[docs/PRODUCT_PROMPT.md](../docs/PRODUCT_PROMPT.md)、[docs/qa/README.md](../docs/qa/README.md)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-CMP-003/F01 | 超越门槛 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-CMP-003/F02 | 退步阻断 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-CMP-003/F03 | 证据与剩余差距 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |

## 完整任务检查覆盖

| 用户任务 | 关联功能 | 已有覆盖 | 剩余覆盖 |
|---|---|---|---|
| 导入→整理→打开 | LIB-001/002、FLD、RDR-001 | Q23题录／新建文件夹／打开子集；PM24列表正常态 | GUI真实文件导入、批量、重复／替换、拖放、失败回滚 |
| 阅读→选区→翻译→存笔记 | SEL、STC、NTE | Q23单词与选区主线；Q24同页跨行、载荷和原ID保存 | 跨页、未知／部分失败、真实词典和发音、竞态、IME |
| 问AI→停止／追问→存笔记 | AI-001/002/003/008、NET | Q23/Q24模拟普通AI一次发送和存笔记 | 图表全入口统一发送新候选、真实流时序、停止／重连／压缩组合 |
| 看图→定位→校正／提问 | FIG、AI-003 | PM24列表正常态；Q24示例漏图FAIL | 识别质量独立样本、图窗直接提问、校正保存、筛选身份 |
| 找笔记→编辑→回到原文 | NTE-004/005/010/011/012 | Q24原ID编辑及草稿子集；PM24列表 | 全库筛选／分页／定位、不同笔记类型、窄窗键盘和失败 |
| 导出→备份→恢复 | EXP、DAT | Q23 Markdown；Q24恢复API子集 | GUI上传／预览／应用／回滚完整闭环、批量RIS、完整性与资源 |
| 扩展发现→保存→归档 | EXT、LIB、FLD | 工程隔离自测线索；本轮仅设置页观察 | Chrome实际扩展、真实站点授权和PDF／重复／重试全链 |
| AI客户端读写／控制 | MCP | Q23/Q24 MCP模拟32项、早期工程子集 | 当前真实宿主、批准操作、网页同步与全权限／回执矩阵 |

## 维护规则

1. 新需求或入口先更新唯一PD和本树：主节点沿PD，子节点编号分配后不重用；同一功能多入口列检查场景，不重复计功能。
2. ENG修改实现字段与实现证据，明确源码／构建／运行身份；QA补A/U/E和判定范围，PM核对真实任务与需求变化。没有证据不能写完成；共享文件编辑保留其他角色改动。
3. 用户要求改变某功能后，将受影响叶项G保持待验收，标新修订与候选；历史通过保留在原QA记录，不覆盖新规则。
4. 证据必须可打开并支持该项；相关索引／源码位置只能作线索。未找到证据写未映射，不根据测试总数猜覆盖率。
5. 所有统计按本树逐项计算，功能／公共规则分开。当前没有全量放行，不用“整套测试通过”代替所有功能及全部状态验证。

### 2026-11-28 QA: actual r13 limited verification

ENG activated immutable r13 b324a9d8..., B11/local-6aab9be124923b08. QA independently verified actual PID/HTTP and1090source/358build/44client hashes, four original Chrome pages, one A reload, reading/layout and read-only tabs within their stated scope. This is not the full19-item acceptance. Actual MCP status is new but exposed catalog still has old width/request descriptions: PARTIAL. Importer disk manifest0.1.13 does not prove worker activation. Isolated same-package Chrome Original PDF click produced no observed new file: BLOCKED/root cause unknown; HTTP200, prior IAB file and third-party errors do not establish this exit or its cause. [Actual-version evidence](qa/2026-11-26-001-whole-product-review-assessment.md#r13-actual-runtime-independent), [Chrome exit](qa/2026-11-26-001-whole-product-review-assessment.md#r13-chrome-file-exit-followup).

2026-11-28 later QA actual result: Chrome Original PDF now limited PASS on same r13 isolated sample, after completing native Save and actual Finder Quick Look/reparse; new2655B/3-page file SHA matches source. Earlier event timeout alone did not prove failure. Existing Importer Settings/About actually0.1.0 and Connected8421 versus required0.1.13: runtime activation not accepted. Fresh actual MCP backend new, exposed catalog still old: PARTIAL. Other exports/Source/host full contract remain open. [Exact independent scope](qa/2026-11-26-001-whole-product-review-assessment.md#r13-actual-client-closeout).
