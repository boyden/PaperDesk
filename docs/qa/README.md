# 测试审查工作档案

跨角色通信统一从[角色通信入口](../COMMUNICATION.md)查阅，固定路径 `docs/COMMUNICATION.md`；引用既有工作记录时保持名称、编号及路径一致。

开始时检查入口中的 [交接队列](../COMMUNICATION.md#当前交接队列)，提测接收、缺陷反馈与复测使用 [交接模板](../collaboration/HANDOFF_TEMPLATE.md)，核对固定候选和原 PD；开发已修复与 QA 复测通过分开记录。

启动及切换测试版本统一遵守[预留测试端口与版本切换](../TEST_PLAN.md#fixed-qa-port)，先按固定用途登记再开服，不在池外自行选端口。主QA地址固定，候选以源码／依赖／构建及实际运行指纹区分；本索引不另维护第二套端口规则。

问题归属按[角色通信入口的问题分流](../COMMUNICATION.md#qa-issue-routing)执行：未达到明确产品要求，由ENG修复、QA复测；实现符合要求但产品需求／设计本身有问题，交PM决定改进。QA实际消息仅发PM，由PM协调ENG，不向ENG直接发送。每项记录写明符合性、依据、直接责任人及下一步；视觉和操作复杂度也按此判断。QA漏测由QA补验，未知不冒报归属。

维护人：Codex 测试审查助手（本聊天）。这里记录我实际完成的检查、发现与更正、交付物，以及尚未完成的验证。以后继续本项目的测试审查，先读本索引和对应记录，再执行并更新文档。

## PM120文献库搜索接续

[PM004全页面读取呈现当前基线](2026-11-26-001-whole-product-review-assessment.md#pm004-all-page-loading-baseline)：固定r29/Crkos，A30/P2登记普通过程播报/未确认假零及局部快照/语言问题。18非reader＋38reader职责映射不冒56组GUI通过；已留实际Insights/notes/概况/功能树/七设置/迁移/reader前态，继续全入口与候选独立验收。原A29实际搜索交付保持，不重开全产品评估；18500原5资料7notes保护，正式及Chrome/Source停止边界不动。

[2026-11-29测试下载遗留清场](2026-11-26-001-whole-product-review-assessment.md#test-download-cleanup-20261129)：用户指出临时文件堆积后，21个确认测试下载已清出Downloads；依用户纠正，PM002随后删除全部21份额外恢复副本及空目录，不再可恢复。仅保必要原验收日志/截图/哈希/样本，两项归属未明保留，无CUA/正式资料变更。

[r29实际8421搜索交付限定PASS](2026-11-26-001-whole-product-review-assessment.md#pm120-r29-actual-search-delivery)：Crkos实际新IAB页继续阅读824范围，CLDN18=2、metaplasia=16，清空均回原首50；既有PDF真实ready页2/100%。本人新核363静态/6旧源另处还原逐SHA、1096源/361构建、原88588后台及0.1.16客户端文件不变。自有57/54已关闭、viewport reset；原用户页/query/真实设置稿未操作。当前已交付，下面QA076“正式待验”为当时验收阶段，不是当前未发布；原性能/原生IME/实装/Source/MCP边界保留。

[r29搜索受影响独立限定通过](2026-11-26-001-whole-product-review-assessment.md#pm120-r29-search-scoped-pass)：固定5e13e80f…/Crkosj0e，保0.1.16；实际pending/503的65/page2↔page1/键盘/连点、选择与Bready1清选、错误中英分隔/语言GET0/原Retry均通过。原8+5组件、实际ContinueReading交集/切范围/清空迟到、260长词/首次未就绪分层保结果；65自制题录归属清理后原5资料7notes/PDF保全。接既有资源/6源码点、实际还原与同包8421，正式新页待发布后核；不冒大库性能/原生IME/设备/全产品通过。

## PM117扩展403短文案接续

[extension0.1.16文件交付已独立核对](2026-11-26-001-whole-product-review-assessment.md#pm117-extension-error-files-delivered)：包e553efd3…，当前全1096源/44客户端绑定这一基于r27的唯一增量，3生产文件/2测试；当次23原件与另处还原逐SHA通过，网页358构建/实际DMQW仍r27，原后台88588。完整worker受控fetch/持久/重开/同ID Retry和320生产popup＋自制Chrome API中英短提示限定通过；不冒已装Chrome、真实网站403消失或下载成功。实际加载/激活无合法路径仍未验，原Source/Chrome停止边界保持，不再找用户按钮/重复安装或重发网页。

## PM101视觉整改当前接续

[PM101固定r27已交8421并独立核实际页面](2026-11-26-001-whole-product-review-assessment.md#eng014-r27-actual-visual-delivery)：DMQWvvQp/原r27网页358构建、当次361资源与59旧源码另处还原逐SHA通过；后台88588/be74保持。新IAB正式专用页实际核列表状态13px/112列与更新日期分开、正常卡片、320搜索/排序、原PDF2/100/资料/图表及视图菜单；自建页已关，原页/正式设置表单/370B稿未触。已证视觉红按r23–r27原场景复测收口，真实browser200及其余深状态按QA070具体保NOT_RUN/BLOCKED，不冒全产品/全状态通过；Source/Chrome/旧Save停止边界保持。

## PM072四组最新接续

[PM098已接收本轮实际版收口](2026-11-26-001-whole-product-review-assessment.md#pm098-delivery-closeout-receipt)：r21/8421已交，QA058范围保留；后续只在新可核条件/具体缺陷出现时接原场景，不重复提测部署或全量评估。Source/设备/实装/宿主及其他真实出口未验逐叶保留。以下较早条目中的“待发布/仍失败”均为对应历史节点，以本条及r21实际版结论为准。

[r21实际网页交付已独立核验](2026-11-26-001-whole-product-review-assessment.md#eng014-r21-actual-web-independent)：fnts固定指纹、PID88588保持；360旧网页资源/5旧源码另处还原读回通过，实际IAB新页50行库/已有PDF2/100正常且自有页已关。A27/A28/LC01及词典三设置叶按原证据层级收口；正式370B稿未挂载/改动。Source、实装/宿主/设备等具体余项保留，不称全19/全产品通过。

[r21三设置叶固定候选独立限定通过](2026-11-26-001-whole-product-review-assessment.md#eng014-r21-settings-independent-retest)：A28实际IAB原重入/迟到/刷新完整稿/合法保存清稿通过；A27/LC01原5及4邻接/新ctx重开通过；词典14+两迟到子例12支持检查通过。原红不改，不称所有GUI/设备通过。接同包受影响资源点/真实还原/自动交8421，后台和真实370B设置稿不碰，实际新页待核。

[r20实际References/新点独立收口](2026-11-26-001-whole-product-review-assessment.md#eng014-r20-actual-reference-closeout)：PID88588/local-be74/CYNN及两原错分实屏、详情原文/搜索href/Locate限定PASS，全部28 API字段匹配；1191文件/真实非空稿1的新点独立三树读回通过。Source因正常native前台目标跨点击变化未能读取合格任务，未正式写入、不推断任务不存在；A27/A28设置输入P1仍开。

[三条设置叶最新独立结果](2026-11-26-001-whole-product-review-assessment.md#settings-leaf-input-preservation-results)：A27本机连接撤销后Retry丢未存编辑、A28模型旧GET覆盖后清最新持久稿，两项P1；LC01匹配清稿P2；查词14组件/真实ASGI断言限定PASS，原生GUI未验。r20实际激活已由ENG049报告，QA接实际References/新点核验；不把这些Web缺陷当参考后端前置。

[r19实际版与A26最新节点](2026-11-26-001-whole-product-review-assessment.md#eng014-r19-actual-runtime-and-a26)：1191文件/真实非空稿独立还原、新PID/89后端/CYNN/实际Chrome PDF及恢复入口限定PASS；8图表真实窗口、Chrome148B RIS→Zotero导入/字段重开完成。当时ref21/25字段错分A26/P1已在上方r20实际版限定关闭；19逐叶归账和三设置叶最新结果见上。QA056后停止CUA，其他非UI仍续，只向PM反馈。

[r19独立复测最新节点](2026-11-26-001-whole-product-review-assessment.md#eng014-r19-independent-retest-results)：两后端受影响范围限定通过，接ENG新鲜保全/实际还原/激活与实际版本核验，未提前记正式已更新。原14严格11P/3F保留，现行歧义规则由5真实ASGI pending/明确确认链独立支撑；report9有界流通过，非全19。PM唯一桌面，QA仍只PM非UI。

[RT07官方SDK精确竞态补验](2026-11-26-001-whole-product-review-assessment.md#eng014-r18-rt07-official-sdk-race)已实际15限定断言通过（独立sidecar/HTTP，非用户宿主）；18504已释放。QA048/049/050仅PM实际送达，PM081接修A25；当前后端不放行、等唯一受影响修复候选，QA按PM077零CUA。

[r18独立增量最新结果](2026-11-26-001-whole-product-review-assessment.md#eng014-r18-independent-increment-results)：原题名12限定绿、原报告结构7绿；A25/P1四条真实相邻FAIL（未知非空被清/极大时间阻startup/NaN与Infinity读报告500），本批后端不放行。PM079旧错误marker与PM080masthead负例保各自独立层级，等唯一修复增量复测；QA零CUA、只发PM。

[实际粘贴/下载文件、Source与题录独立域证据、报告结构原红及r18接收](2026-11-26-001-whole-product-review-assessment.md#pm072-four-group-independent-results)：Chrome原生Bib粘贴184B、IAB实际RIS/Bib文件解析限定PASS；ChromeRIS仍BLOCKED。数字原PDF41686492及恢复报告结构4种原红已冻结，r18仅受影响两路独立复测进行中。四历史题名已经正式修正，现为事后独立限定PASS，不倒签写前QA。原19/104剩余明确分列；PM077起唯一桌面为PM，QA零CUA只非UI接续，反馈只PM。

## 当前接续入口（PM061／062）

当前已至[固定r17错误语言增量独立复测](2026-11-26-001-whole-product-review-assessment.md#eng014-r17-language-increment-results)：A24真实坏件中英双向/实际producer/零隐式请求通过，恢复同根原6组件及新增5邻接通过，实际坏ZIP双语→有效包恢复/取消零apply通过；PM070原12模块和4严格非布尔对照通过。原r14–r16列表/恢复/报告动作与真实待确认/停止/原生焦点滚动证据按版本保留，不全量重跑。该受影响网页已由ENG部署，QA已[独立核实际8421/CYNN页面、恢复正常入口、50行文献库及原论文页2/100%](2026-11-26-001-whole-product-review-assessment.md#eng014-r17-actual-web-independent)，限定实际网页交付通过，不称全产品通过。

MCP保持独立未完成，不再调查或作为网页开发／QA／交付前置。PM065已明确桌面／浏览器唯一交QA，ENG/PM零CUA，无人工接管等待；自有测试页已关闭，隔离IAB视口/zh已恢复、正式Chrome原English保持，18500固定r17/PID30313。Chrome恢复上传工具受阻与IAB实际通过分列；原英文locator滚动观察保留，另390px zh原生焦点/精确滚动已限定PASS。正式8421已独立核r17/CYNN与原backend PID40294；候选Importer0.1.15不代实际已装0.1.13。原18组／8处／140PD／52记录中的题录、Source和引用等非MCP欠项保持，不因本批收口消失。

## 历史节点摘要

以下按当时证据保留；旧“最新／当前控制”措辞属于相应历史时点，以以上当前接续入口和所链最新工作记录为准。

最新PM043节点：[本次正式服务端恢复点的独立核验限定PASS](2026-11-26-001-whole-product-review-assessment.md#r13-formal-preservation-independent)。实际还原1188文件/8,633,282,060B、两新进程r13初始化、24用户字段/全部43旧表语义/1226映射/1178资源/171分析结果及1408旧代码客户端文件已分层核对。原点0稿为N/A，自有两哨兵另验；内部迁移DB已是schema3，旧版回退须完整schema2全点+匹配旧代码。仅该时点/服务端及文件范围，旧服务恢复后的写入由ENG切换前核定；客户端存储/运行激活和实际用户版仍待验，浏览器仍ENG持有。

2026-11-28较早r12节点（后续r13结论见下）：[r12实际尺度恢复](2026-11-26-001-whole-product-review-assessment.md#eng014-r12-scale-retest-results)A22原条件限定RETEST_PASS：真实100→110刷新/关页、适宽、右栏360→400与滚动后复用原结果/原key75,639字、唯一原来源收藏/fresh同ID全文，提供方1次/恢复额外0。另PM034[无receipt补验](2026-11-26-001-whole-product-review-assessment.md#pm034-unknown-receipt-results)FAIL：后端unknown200/旧键410不重执行，但完整worker仍自动读取上传并把未知转可清failed，QA028已实际只送PM；r12客户端未改，整包仍未放行。旧A20/21/API/模块9仅复用原范围；Source/真实已装客户端/设备及正式新鲜保全迁移/实际版未验继续分列。

后续[r13固定包完整有限收口](2026-11-26-001-whole-product-review-assessment.md#eng014-r13-unknown-receipt-retest)：b324a9d8…，1090源358构建，Importer0.1.13。原unknown自动重传／误清理P1在原实际ASGI＋完整worker受控集成级别限定RETEST_PASS，合法同key Retry、过期保护、取消迟到／重启、旧候选首次新意图及权限失败均有实际子证据；QA032首轮已实际只发PM，最终反馈见原通信记录。额外2个QA setup错误保留，更正边界后两项通过，非产品FAIL。未验已装Chrome或实际8421；本次服务端正式点独立核验见上，切换时一致性和具体客户端/输入/Source等缺项仍保，整包未放行。Web/构建未变，原r12 A22限定通过保留，不改称新GUI执行。

ENG022当前控制状态：[正式r13已激活并明确交回QA](2026-11-26-001-whole-product-review-assessment.md#r13-actual-runtime-independent)。QA已核真实交接文件、无人工接管待归还，现为唯一UI方，ENG暂停CUA。原两reader及两个library页面已实际只读核B11，A刷新及只读页签恢复保持原状态；原qopmnm仍不刷不关。Importer运行版本和宿主目录未全核，不能以正式后端已新推导客户端也已更新。PM047／PM046及人工等待保留原历史。

PM045补充方法已由PM047取得[实际IAB下载／Finder／Quick Look证据](2026-11-26-001-whole-product-review-assessment.md#pm047-file-exit-evidence)。QA独立只读核实际2655B／3页落盘文件及本地渲染，非QA GUI重放；Finder可控属于PM亲测层，Chrome文件出口仍未过。继续[真实下载执行方法](../TEST_PLAN.md#actual-download-native-location)，不再泛问Finder配置。

本目录按项目文档纳入 Git 管理范围；原始日志、截图、运行输出及源码快照继续放在被 Git 忽略的 `archive/qa/runs/`。不把个人论文、数据库或凭据写入工作记录。文档没有替代日志，也不把历史结果当成当前版本通过证明。

## 调档入口

| 记录编号 | 日期（America/New_York） | 工作 | 当次结果 | 后续状态 |
|---|---|---|---|---|
| QA-20261127-004 | 2026-11-27 | [三档数据保留、迁移与旧路径退出验收](2026-11-27-004-retention-migration-acceptance.md#eng013-r3-first-results) | 已核ENG013/r3 1062源358构建；QA037二十二限定22PASS，实际旧库迁移、默认60秒清理、ZIP恢复、7类期限、SDK真实MCP及输出取证 | 原19项整流程未全验；已恢复Chrome，18500同r4；笔记／实际复制粘贴／拖宽3限定PASS；文件访问／已装r4扩展／实际RIS／宿主及复合GUI仍欠，见[当前结果](2026-11-26-001-whole-product-review-assessment.md#eng014-r4-iab-file-results)；新增IAB实际文件及双库恢复／390px5限定PASS，18502已释放；当前Chrome0配对调用及权限工具差异明确，18500／18503保留，不放行部署 |
| QA-20261127-003 | 2026-11-27 | [废弃设计兼容与迁移退出审查](2026-11-27-003-legacy-compatibility-audit.md) | 冻结302源码，实际隔离探针证实5处兼容／迁移残留及1处高版本主库保护缺陷；旧限额、AI正文／页脚、新库DDL、旧包规范化 | 审查完成，未修复／未外发；按4组交ENG建议，旧问题去重及有效适配排除见原记录；非正式库或全产品验收 |
| QA-20261127-002 | 2026-11-27 | [B0及后续固定候选独立复测](2026-11-27-002-b0-candidate-retest.md#fixed-port-final-results) | 原A01-A06对应候选复测结果留原档；ENG012 r3十一限定11PASS并已由ENG部署。固定18500续查新增11限定检查点10PASS／1FAIL | 主QA端口规则已写入TEST_PLAN；B07模型、B09设置、B14/15题录CAS及B21两段跨页子集已实跑，新增A07相同ja/en多层重复决定P2，最终能保存且无已证丢失；QA030完整反馈待Send。原生200%／真实服务／目标工具等保留，18500及自有页已清 |
| QA-20261127-001 | 2026-11-27 | [Citation r3及相邻结果动作真实流程复测](2026-11-27-001-citation-r3-workflow-retest.md) | 独立Chrome新库10场景：8范围内PASS、1既有NTE-A09 FAIL、1复制BLOCKED；RIS实际保存497B并解析，保存重开及中文原生200%子集通过 | 本轮收尾，QA-002本地结果；r9未交付／复制及目标引用工具未关闭，不全量放行 |
| QA-20261126-001 | 2026-11-26 | [全产品审查证据及验收评估](2026-11-26-001-whole-product-review-assessment.md) | 17组140主PD／52记录逐项核证据、去重、复现条件与验收缺口；1338文件r3/r8包核验，r9覆盖差异及根更正保留 | r1／r2及14原则评估完成，实际固定候选子集见QA-20261127-002。QA009已按Send同文送PM／ENG，PM006已合并；旧QA004未发稿停止单发。QA011已Send送两方并合原计划；后续A02／F06实测见QA002；真实服务／设备及全矩阵未全量验收；11/27 PM011新cbrmht下载来源缺口已接，QA033独立补证，QA034已收ENG021，QA035八限定HTTP／状态PASS及单篇补源独立核验；实际已装Chrome链BLOCKED／P1未关闭，排期及缺项见[原F02追加](2026-11-26-001-whole-product-review-assessment.md#nature-cbrmht-qa-receipt-20261127)；ENG014/r2独立首轮新增A10 Source晚绑定P1、A11数学语义P1、A12删除回滚候选P2，A07模型＋实际HTTP六项及消息／ZIP四项PASS限原范围；新r3原三项及相邻41限定检查PASS，真实GUI／客户端及全19仍未验；[三项修复结果](2026-11-26-001-whole-product-review-assessment.md#eng014-r3-retest-results)；另补迁移／恢复中断5限定PASS，r4两文件增量／请求契约5限定PASS见[最新接测结果](2026-11-26-001-whole-product-review-assessment.md#eng014-r4-incremental-results)，原证据保范围；[Chrome人工缺项](2026-11-27-004-retention-migration-acceptance.md#eng014-r3-remaining-flows)，不放行 |
| QA-20261124-006 | 2026-11-24 | [真实操作流程持续抽查](2026-11-24-006-real-workflow-regression.md#full-workflow-results) | 首批Chrome及受阻历史保留；967文件新候选四agent实跑笔记、导入导出、翻译、备份恢复。新增A03–A10八项：备份设置／历史／清单、任务补缺／取消、MD包装、Bib字符、删除后重复恢复复活；实际GUI及文件留证 | 本轮收尾：QA-051获Send已送PM，PM-010接收并原位更新PM-002/r3 U11–U18；已接PM-011，以QA-063完成18项及原来源复测评估，QA-064已收悉ENG-023方案；后续ENG024等已有修复候选／自测，独立复测未完成；A10旧持续删除目标已由用户r4撤销，当前验收见QA-20261126-001，非全量验收；译文Copy工具受阻、目标引用工具导入未做 |
| QA-20261124-005 | 2026-11-24 | [引用按钮实际结果与漏测复核](2026-11-24-005-citation-action-recheck.md) | 实际Chrome短引用可生成；BibTeX点击被Zotero接管，用户后续Bib API页的跨站拒绝已只读确认；隔离3端点×10请求条件30项符合预期，前端／后端两路复核完成 | 确认真实导出失败场景及旧覆盖缺口，未修复；Bib最终下载／导入与RIS真实链仍未完成，不称三个入口全通过或全失败 |
| QA-20261124-004 | 2026-11-24 | [视觉对齐与布局一致性审查](2026-11-24-004-visual-layout-audit.md) | 冻结888文件；桌面／390px实测并由用户指定的4个agent复核：两行标题铅笔偏上8.94px、同排卡片操作行错位13.54px；笔记弹窗／设置无新增确定缺陷 | 本轮审查完成，视觉2项已合入HOF-008/r3／MSG-QA-016，用户Send后PM已接收，PM-002/r2十项统一计划已落盘并经QA核对；未改业务代码，非全产品验收 |
| QA-20261124-003 | 2026-11-24 | [页面简洁性与操作复杂度实测](2026-11-24-003-usability-task-audit.md) | 冻结887文件／index-DF6x0tBR，桌面及390px典型任务；确认紧凑样式被覆盖、搜索失败冒充空结果2项实现问题，另有AI保存步骤与译文重复展示2项建议；相关29项自动检查通过 | 本轮实测完成，未改业务代码；HOF-20261124-008/r3／MSG-20261124-QA-016合并视觉、导出／漏测和真实流程共十项后已准备，用户Send后PM已接收，PM-002/r2十项统一计划已落盘并经QA核对；非全产品易用性验收 |
| QA-20261124-002 | 2026-11-24 | [设计原则与完整功能树审查](2026-11-24-002-design-meta-feature-audit.md) | `e301d84`：原721叶及新增1叶结构审查，1365 Python／1011 JS／32 MCP通过（Python另1跳过）；30叶局部运行观察，确认AI成果来源错误、无名按钮、英文页脚漏译3类问题 | 本轮审查完成，非722叶全量验收；HOF-20261124-005／MSG-20261124-QA-001已按用户send发给PM，待明确接收；真实服务／设备及GUI恢复闭环欠验 |
| QA-20261124-001 | 2026-11-24 | [当前候选验收复核](2026-11-24-001-acceptance-recheck.md) | `ca9e6c7`：1311 Python通过/1跳过、999 JS通过/1失败、32 MCP通过；跨行选区、原笔记编辑、英文390px历史及11项API恢复补核通过 | 整体未通过，原A01–A04仍存；GUI上传工具受阻，其他未测矩阵明确保留；非独立全量放行 |
| QA-20261123-001 | 2026-11-23 | [最新版本功能回归](2026-11-23-001-latest-version-regression.md) | `aaa71b5`：Python 1311 通过/1 跳过；JS 999/1000；MCP 环境复跑 32/32；隔离浏览器主链及 18 项落盘/身份核对完成 | 发现示例图表漏显、示例发送说明冲突和 .DS_Store 自动检查失败；旧默认父级/脏草稿保护复测通过。同日追加五类验收欠账证据核对及 A04 状态口径滞后，非全量验收 |
| QA-20261117-001 | 2026-11-17 | [测试有效性与预期一致性审查](2026-11-17-001-test-effectiveness.md) | 首轮 Python 193 / JS 118 项通过；补充探针归为 5 个问题；后续针对性自动复测见 QA-003 | 原问题相关自动复测通过；复杂浏览器场景待验，本聊天未实施业务修复 |
| QA-20261117-002 | 2026-11-17 | [PDF 打开缓慢诊断](2026-11-17-002-pdf-opening-performance.md) | 全库重载约 0.54–0.70 秒；两份 PDF 的冷缓存图表扫描约 9.41–11.29 秒；恢复非首页存在全篇页面初始化等待 | 用户回复 send 后已转交产品经理；待计划，浏览器首屏与修复待验证 |
| QA-20261117-003 | 2026-11-17 | [功能正确性与核心操作抽查](2026-11-17-003-functional-correctness.md) | 原快照 Python 212 / JS 141 项通过；16 个浏览器抽样场景，14 通过、2 失败 | 两个原缺陷于 2026-11-23 在 `aaa71b5` 浏览器复测通过；详见原记录追加及 QA-20261123-001，全产品验收未完成 |
| QA-20261121-001 | 2026-11-21 | [全产品简洁性、信息密度与未实现功能检查](2026-11-21-001-simplicity-density-audit.md) | `b65bd5b` / `index-CCNmEe9Y.js`：简洁/密度问题 36 条（P1 9 条），功能缺陷 2 个，需求未实现或部分实现 11 项（含恢复备份 P0） | 已交 ENG：HOF-20261121-001 / r1（MSG-20261121-QA-001，已送达开发会话，待接收）；修复后待复测 |
| QA-20261122-001 | 2026-11-22 | [图表自动识别率抽样](2026-11-22-001-figure-table-recognition.md) | `77b947c` / `figures-1`，200 篇只读抽样：图号命中 79.3%、表号命中 50.9%，已命中的图至少 19% 被拆成碎片；确认 5 种错误模式 | HOF-20261122-011 / r1–r2：ENG 已接收并实施 `figures-2`，QA 已测 200 篇（91.3% / 90.8%），回归页正式复测待做；HOF-20261122-025 / r1（三项修补，MSG-20261122-QA-004）待用户确认后发送；另有多项 QA 原型实验（分类型、统一配对器、全局指派、无候选图注分类）记录在同一文件 |

查问题可搜索完整编号，例如 `QA-20261117-001/A01`；查某模块可搜索“选区翻译”“文件夹导入”“套件覆盖”。日期和任务标题用于找到记录，记录中的证据表用于找到原始材料。

2026-11-27续：已回读PM007将QA011/A02 P1合原计划、ENG007已接收登记；用户随后明确要求开发实施A02、交QA按原双窗流程核两边内容不丢。实施授权及固定候选复测范围见[原QA002追加](2026-11-27-002-b0-candidate-retest.md#a02-user-repair-authorization)；QA012经用户最终全文Send后已工具送达开发，待明确接收及修复候选，未复测。其余旧失败／受阻不变。

2026-11-27 12:00纽约续：ENG008固定1041源码／358构建及实际Chrome资产一致，A02原双窗修复已独立复测通过，8限定场景8PASS；双方输入／同ID／取消重开／三写者／单双503／慢写及跨AI入口、英文390键盘留证，见[QA014](2026-11-27-002-b0-candidate-retest.md#a02-independent-retest-results)。不等于8421更新或全矩阵通过；已停自有18488、关页恢复语言视口，F06继续下一批。

2026-11-27 12:08纽约续：[QA015 F06首轮](2026-11-27-002-b0-candidate-retest.md#f06-independent-results)11限定场景10PASS／1FAIL；一次开始及任务保全等实际子集通过，A03仅为已存在错误切语言未即时更新，新英文409正常。不含真实Ollama、全部矩阵或8421交付；18489及自有页已清。

## 维护约定

2026-11-28对象补验续：[默认worker/文件故障/非空图文GUI](2026-11-26-001-whole-product-review-assessment.md#r6-rich-gui-and-retention-results)已补真实结果，RT06/11–16/18–19按原自制对象范围收口。新增[A15活动任务删除P1](2026-11-26-001-whole-product-review-assessment.md#r6-a15-active-task-delete)已QA016直接送PM；A16确认框初始焦点P2及补验结果已QA017送PM。两缺陷未修复，实际客户端/用户版仍未放行，RT11 SQL真实失败后原worker下周期自动重试已通过服务器范围；用户宿主仍另验。

2026-11-28续：[r6首载失败与未保存输入](2026-11-26-001-whole-product-review-assessment.md#r6-first-load-and-unsaved-recovery)两条限定真实链PASS。实际索引503/恢复点503→同编号verified重试→旧包GUI恢复后选择性偏好正确；未保存A刷新、最新B关标签重开及同ID保存重开正确。原19复合项不整项放行；Source生成码1次而实际pair0、宿主旧版本及Chrome出口等缺项保留。QA015已直接送PM，用户明确不再提问；QA不向ENG发送。

1. 每项独立工作建一份记录，命名为 `YYYY-MM-DD-NNN-简短主题.md`，编号为 `QA-YYYYMMDD-NNN`，使用[记录模板](TEMPLATE.md)。同一工作的补充与复测追加到原记录。
2. 必须写清任务来源、范围、版本或快照、实际动作、命令、预期与实际、证据路径、未测项和后续动作。没有执行的工作不能记为已完成。
3. 问题编号固定为“记录编号/A序号”，不因排序改变编号。按[问题分流](../COMMUNICATION.md#qa-issue-routing)区分实现缺陷、产品需求／设计问题、需求冲突或缺失、QA覆盖缺口及待核证；不能仅靠增加断言认定已解决。
4. 发现时记录观察结果；修复后有新的复测证据才记“复测通过”。他处代码有变化但未复测时，记“最新代码待复测”，不推断已经修好或仍然存在。
5. 更正保留原判断、排除依据和更正结论；历史执行结果保持不变，新的结果追加日期、快照和证据。
6. 每次结束或交接前更新对应记录和本索引；写清我改了哪些文件、交付了什么、还欠什么。不将其他聊天的工作记成自己的完成项。
7. 原始证据只存一份，记录引用其路径。`archive/` 不随 Git 保存，调档和本机备份时需一并保留；证据缺失应标明，不能据此补写 PASS。

## 与现有文档的关系

- [产品需求](../PRODUCT_PROMPT.md#authority)：唯一预期行为依据，目标不等于实现状态；选区操作直接查其PD-SEL/PD-STC条目，不经旧专项入口。
- [测试计划](../TEST_PLAN.md)、[用例矩阵](../../app/qa/TEST_CASES.md)：测试范围和判定方法。
- 本目录：我做过什么、依据什么得出结论、如何复查；不另维护一份产品“当前完成清单”。

2026-11-28用户Pair/Save返回后：[r4续验](2026-11-26-001-whole-product-review-assessment.md#eng014-r4-user-return-results)新增3实际IAB功能链、3丰富成果备份非GUI链及1条多进程清理连续链限定通过，A13/P2中文断线错误漏译FAIL；实际Chrome18500仍0pair/0连接，用户所述保存结果未定位，未知原因BLOCKED。未冒报19项、实际客户端/8421通过；结果仅PM，QA010送达状态见角色通信入口。

2026-11-28: r4 preference migration/reconnect/selective-cleanup scoped GUI chain completed; A13 on fixed r5 and A14 on fixed r6 independently retested PASS in original affected scope. [Evidence and version boundaries](2026-11-26-001-whole-product-review-assessment.md#eng014-r5-r6-real-results). Port18502 released;18500 remains r4. Source isolated client, remaining19, actual host and production runtime still incomplete; QA013 PM only, no overall release.

2026-11-28 PM018: [main18500 now fixedr6 after verified r4 preservation](2026-11-26-001-whole-product-review-assessment.md#pm018-r6-client-preparation). Client44 and real page identity verified; exact independent test extension/pair/source pages prepared for tool-required manual handoff. Source pending, Chrome chooser/RIS still BLOCKED; formal8421 unchanged. QA014 PM only.

2026-11-28本轮续验收尾：[三独立草稿/删除中断/迟到写](2026-11-26-001-whole-product-review-assessment.md#r6-shared-drafts-and-late-write-results)已实跑并归档。新增A17附件迟到500/P2、A18有归属0B草稿阻断删除及开库/P1，QA018已只送PM；A15–A18四项未修。原19按原自制对象检查范围现10PASS/4FAIL/5未全验，4FAIL行非4种根缺陷；Source及客户端/正式版未放行。无待归还人工接管、不再向用户提问；18502与自有IAB已清，18500/18503保留，下一节点为PM协调固定修复增量及合法客户端缺项后QA接续。

2026-11-28 latest control: [PM048 actual client takeover requested](2026-11-26-001-whole-product-review-assessment.md#r13-client-activation-takeover). After actual r13 limited page/identity checks and unresolved Chrome file exit, QA actually called requestUserTakeover; now USER_MANUAL_TAKEOVER_PENDING. All roles zero CUA until explicit user return. This supersedes the earlier QA-exclusive control paragraph; actual8421 remains deployed r13. Importer worker/MCP catalog activation is not yet verified.

2026-11-28 latest control/result supersedes pending-wait notes: [PM051 actual client/file continuation](2026-11-26-001-whole-product-review-assessment.md#r13-actual-client-closeout). User explicitly returned; QA sole UI owner. Actual Chrome visible native Save -> new2655B matching3-page PDF -> Finder Quick Look/reparse limited PASS. Existing Importer About actually0.1.0/Connected8421, required0.1.13 not accepted; MCP backend new but exposed catalog old, PARTIAL. No new takeover, re-pairing/global restart or formal fixture; original evidence retained.

2026-11-28 latest control overrides the preceding QA-owner statement: [PM052 handoff attempt automatically rejected](2026-11-26-001-whole-product-review-assessment.md#r13-client-activation-review-block). Tool still treats prior manual takeover as pending despite PM051 relay; new request success not confirmed. UI_RESUME_BLOCKED_BY_AUTO_REVIEW, zero further CUA/no workaround until explicit user return accepted. Actual Chrome file PASS and two client activation gaps remain unchanged.

2026-11-28 PM053 follow-up: [independent original-user authorization read and single rejected retry](2026-11-26-001-whole-product-review-assessment.md#pm053-direct-authorization-review-result). QA verified the exact user return via read_thread, then retried the same8421 surface once. Automatic review still refused, identifying a newer unresolved takeover. No new takeover success confirmed; zero further CUA/no workaround. Prior actual filePASS and runtime gaps unchanged.

2026-11-28 PM055 latest owner: [QA confirmed no in-flight CUA and handed sole control to PM](2026-11-26-001-whole-product-review-assessment.md#pm055-control-handoff-to-pm). QA zero CUA until explicit return; no new successful takeover or authority restoration inferred. Prior actual filePASS, runtime gaps and formal r13/new-write protection retained.

2026-11-28 latest PM056 control: [PM restored normal control, then successfully initiated a new two-client manual handoff in PM chat](2026-11-26-001-whole-product-review-assessment.md#pm056-current-chat-reload-wait). PM_CURRENT_CHAT_MANUAL_RELOAD_PENDING, all roles zero CUA. User completion/return remains in PM chat; PM resumes first, QA only after explicit handback. This supersedes earlier QA-gate recovery wording as current state, preserves its history, and does not prove either client reloaded.

2026-11-28 PM057 latest control/result: PM alone resumes UI after user-confirmed extension reload/continue; QA remains zeroCUA. [Fresh actual-host nonUI read](2026-11-26-001-whole-product-review-assessment.md#pm057-independent-mcp-nonui) gets newbackend/r1/30days/720h but exposed catalog still old, MCP PARTIAL. Importer visible runtime verification belongs PM, not assumed from completion report. No new takeover.

2026-11-28 PM058: [readback of actual Importer0.1.13/Connected8421/six tasks](2026-11-26-001-whole-product-review-assessment.md#pm058-runtime-evidence-readback) closes that runtime gap at PM actual-operation level, not new independent QA GUI or Source acceptance. Actual Chrome specified-filePASS retained. Current exposed MCP catalog still old/PARTIAL, sole remaining of three. QA zeroCUA, PM still sole UI owner until explicit handback.

2026-11-28 [three-item actual closeout](2026-11-26-001-whole-product-review-assessment.md#pm058-three-item-closeout): specified Chrome originalPDF QA limitedPASS; Importer0.1.13/8421/six records PM actual runtimePASS with QA evidence readback; actual MCP host refresh remains incomplete/PARTIAL. QA independently read params:null public schema; lack of reachable supported current-host route is ENG runtime evidence, not a QA restart. No further interface hunting or substitute SDK; QA zeroCUA, only PM feedback.

2026-11-28 PM060 latest stop state: [HOST_RESTART_MANUAL_PENDING](2026-11-26-001-whole-product-review-assessment.md#pm060-host-restart-manual-pending). PM actually initiated its own broader optional manual host-restart handoff; no automatic restart/user completion inferred. All roles zeroCUA; after this record no new QA investigations/checks/writes/tasks. Existing scoped web/file/Importer results retained, actual MCP catalog still incomplete. PM resumes after explicit user return, QA only then receives actual-connection readonly recheck.

2026-11-28 PM061 current work supersedes the prior blanket stop for non-MCP tasks: [parallel nonbrowser QA preparation](2026-11-26-001-whole-product-review-assessment.md#pm061-non-mcp-qa-preparation) for library/status feedback, extension result wording and restore summary/focus continues on immutable baselines. MCP is a separate incomplete subitem, no further investigation and no gate for web delivery. Prior PM manual handoff still not assumed returned; QA zeroCUA. Original18/8/140/52 nonMCP remaining scope retained; runtime three-item closeout was never full-product completion.

2026-11-28 nonMCP independent baseline: [A23 cancelled restore A late choices response replaces new B](2026-11-26-001-whole-product-review-assessment.md#pm061-restore-cancel-late-a23) reproduced in real fixedr13 component callbacks/reducer with controlledAPI, zeroapply/no real DB, suggestedP2 and related originalF12. OriginalPM061 library/error/extension explanation reds also have nonbrowser evidence; actualGUI still pending and no fixed increment accepted. QA only reports PM.
