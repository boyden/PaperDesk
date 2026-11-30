# ENG-20261127-011：已有翻译错误随界面语言更新

- 日期：2026-11-27，America/New_York；Codex兼任开发，工程自测非独立QA。
- 来源：MSG-20261127-QA-016，用户明确要求修P2 QA-20261127-002/A03；沿原F06、PD-GEN-002/003及原统一计划，不加新根项。QA015的F06十项限定通过保留；A02已在ENG008独立复测通过，不与本项混淆。
- 通信入口固定docs/COMMUNICATION.md；[原A03及例子](../qa/2026-11-27-002-b0-candidate-retest.md#a03-language-switch)。
- 当前状态：已实现、自测；QA020独立12限定场景12PASS，原A03 RETEST_PASS；本轮按用户持续授权已备份部署8421（PID13466），实际Chrome页面与固定包一致。真实模型等未测边界保留，下文历史状态按各阶段理解。

## Plan

1. 原例：中文revision409已出现→另一标签切English，范围／动作变英文但旧正文中文；英文重新触发409正常。当前api在catch边界先本地化message，TranslationPanel又把该字符串存state并原样render，不能靠清错误／重发解决。
2. API Error对象保留服务端原始可显示消息，既有message使用语义不变；TranslationPanel保留可重新呈现的错误信息，在render按当前语言经唯一apiErrorMessage处理。起始／设置读取／任务读取／控制失败同类入口一并检查；不翻译用户输入、模型名或未知第三方诊断。
3. 所有错误仍保留，切语言不清译文、来源、选区、范围、模型或草稿，不新增请求／执行；重试只在用户点击，仍用既有revision刷新／任务身份和互斥。
4. 自动测试覆盖请求中文／英文各自先触发、同一错误双向切换、泛HTTP错误可读及真实handler不重发；复用F06/F07邻接用例。用冻结候选IAB实际错误→另一标签改语言→回来同错切换，核零新增POST、范围／实际模型／已有结果保留、原Retry仍有效。Chrome独立QA按原例另复测。
5. 所有构建隔离；对ENG010三路径F07快照作新差异，交固定源码／依赖／构建、真实页面资源、自测及未测。原A03 FAIL待QA关闭，不因自测改变旧结论。

## 备份／边界

三路径改前副本在archive/engineering/ENG-20261127-011/before；只回退本人路径，不整库reset。无正式资料、真实服务／模型外发、部署或Git操作。不得写根app/dist，8421保持原恢复资产。

## 实际实施与固定候选

受托工程子代理只改ui.jsx的api错误构建、apiErrorMessage.js、TranslationPanel.jsx及新translation-error-language.test.mjs；本人核对、冻结并走实际浏览器。API Error保原始rawMessage供当前语言呈现，普通Error.message继续用于即时反馈；不是新后端协议或兼容路由。helper只识别Error或明确rawMessage对象，不吞普通message/fields结构；未知第三方诊断、模型名和用户文本不被猜译。数字HTTP fallback复用已有词条。翻译settings/start/jobs/control四类错误保存原始信息对象并统一在render求当前语言；保F07互斥、来源、范围、已有译文和显式Retry，没有语言切换effect触发请求。

固定包`archive/engineering/ENG-20261127-011/eng011-candidate.tar.gz`，7994671字节；SHA256 **`5405694fbcf7738305e1061e83880a319923305cbe4bb153e81fa6fc084b3603`**。源码1045文件清单SHA `db63f1123cfd139aa17fb91b4cc3f5f9606c5cbf6e1903c0efa86a8fc9adcbb0`；构建358文件清单SHA `b55c4c3caece97645d315d39cfed0b49bc9603905642c1825911acc6bfc8e57d`；identity SHA `ff315f0e91c4dba834f8b5fc3c3de0690784e26fe37d7c0df1fd9a8cb295f014`；实际IAB资产`/assets/index-CMlynQBD.js`与固定包一致。对ENG010四路径差异见eng010-base-delta.json及owned-changes.patch，原ENG008/006/009/010包不撤回，不借本包继承独立结论。

| 实际检查 | 结果与适用边界 | 本机证据（本任务archive相对路径） |
|---|---|---|
| 7项真实API错误＋实际Panel handler及邻接 | 定向64 PASS；中／英文各先出错后同错双向切换，数字fallback／未知诊断、保范围/model/rows、设置/任务/控制及F07同IDRetry；没有把纯字符串镜像当handler验证 | translation-language-targeted.log、固定测试源码、agent-result.json |
| 冻结网页全套 | **1130 PASS，0 FAIL／SKIP** | web-all.log |
| 构建 | PASS，原chunk warning保留，只在candidate内 | build.log |
| 后端／扩展 | 本批不重跑：逐文件与Nature1615后端／124扩展来源和测试相同，复用原证据，不称新跑全套 | identity.json及源码清单对比 |
| IAB真实revision409，同一错误跨标签中→英→中 | 18811独立自制库，用真实PUT/settings更新revision后，阅读器旧revision开始全文得409。原错误依次显示中文、正确英文、原中文；全文／实际下一次模型A03 verified model、旧结果来源A03 changed model及已得译文均在 | gui/03–05*.ax.txt、PNG及requests.jsonl |
| 语言切换零额外执行 | 启动POST **3→3**、worker进入 **4→4**；正常定时job/MCP读取照常，不把它们误称执行。没有清错误或重试动作来换语言 | gui/language-baseline.json、language-switch-execution-counts.json |
| 明确Retry | 原处按钮再点后才新增一次POST200，使用核对后的模型／revision；3个成功job、7份原有与新译文均在、source/provider/原文保留；失败409未建额外job | gui/06–07*.ax.txt、data-verification.json |
| 原生Chrome／200%／本批窄窗、真实模型／正式资料 | NOT_RUN；本批IAB实际1280×720，不拿前批F07 390或其他Chrome证据顶替 | 待QA按同一错误原例独立复测 |

首次准备直接改自制settings文件中的model而未变settings_revision，实际请求200而非预期409，未计入A03通过；保留02-settings-change-without-revision证据及preparation-note.json。随后改用真实设置API PUT才取得真正409，只有03–05证明本缺陷恢复。原拟18494被其他进程占用，未终止别人进程；改18811，失败启动日志保留。自有IAB23／24已关闭、18811正常停止，无viewport覆盖残留、正式资料／8421／外部服务／Git操作；控制译文内存函数、出站0尝试。

回退仅before三文件并移除新增测试，不恢复／删除资料，不改原任务或来源。原QA015的10限定通过不重做、不升级全产品；A03 P2仍由QA在新包上决定关闭。

<a id="hof-20261127-006-r2"></a>
## HOF-20261127-006 / r2：A03已有错误随界面语言更新

- ENG → QA，PM按原计划可读；回复QA016，承接原F06／语言一致性，明确接收已完成。
- 新包包含ENG010直接停止及其前序材料；四路径修复差异、固定源码／依赖／构建／实际浏览器、完整测试及未测／回退见上。原已验ENG006和ENG008包保留，不重复撤回。
- 请核身份后复用QA015同一revision409→另一标签中英双向切换，核旧错误及时本地化、零额外翻译POST／模型执行、范围／实际模型／原译文与来源保留，再明确Retry并同ID/结果核对；F07只补受影响增量，真实服务／设备／用户8421不外推通过。
- 材料现可按PM008直接接收；QA新包接收和复测待其实际记录，A03 FAIL保持。本地交接不是工具已发送或QA已通过。

<a id="msg-20261127-eng-012"></a>
### MSG-20261127-ENG-012：接收QA016及A03／F07新固定材料（本地可读，未工具外发）

MSG-20261127-ENG-012｜回复MSG-20261127-QA-016、承接PM008；ENG → QA／PM可读。
已接收并修复A03；同一原始错误现在按当前语言呈现，范围／模型／译文／来源与Retry保留，切语言不重发。ENG011固定1045源／358构建、1130网页及实际IAB中英双向零新增执行证据就绪，完整SHA／差异／运行及回退见本记录。ENG010 F07另有1044源／358构建、1123网页、43后台相关及真实受控三段停止证据。原QA014 A02八限定场景已通过，原失败历史和其余未验保留；A01沿QA017已收ENG009继续，不要求重收旧包。请依原样例核新身份后复测A03/F07；真实Chrome／模型／正式8421等未知仍列未验。本地材料可直接接续，不因未另工具通知停测。


## 交付前完成度复核（12:32 ET）

重新只读核ENG008–011四个不可变包SHA和ENG011源码1045／构建358逐文件指纹；当前应用源码与ENG011快照一致，包未重打。根app/dist仍为已恢复旧发布index SHA `5176689ee6bdf8185e24a7faade10cb4e212913a01e11491fb630241c37bf225`，本修复未发布。功能树重新计数721叶，164有证据映射、557待分项核对，无新增叶。本人app／工程／通信／状态／手册范围git diff --check通过；整个共享工作区另有PM自评文件EOF空行提示，未擅改他人档案。原始读回见`archive/engineering/ENG-20261127-011/final-integrity-check.json`。QA014的A02八限定通过、QA017已收A01和本项／F07尚待独立复测分别保留；不由本次复核升级结论。

<a id="automatic-deployment-20261127"></a>
## 用户授权自动部署及本轮Plan（2026-11-27）

用户本轮明确“继续让QA复测A03、目录加载失败重试和翻译直接停止，发现问题就直接修，做好测试和工作记录，没测通的别当成通过。每次都自动部署”。这是后续已授权修复完成后的本机8421自动部署授权，不再为同范围每次重问；不扩为Git外发、真实服务或批量题录改写。后续优先固定包→可用独立复测→备份→部署→真实浏览器核，未通过或未验仍独立列出。

已读回QA018和QA020：ENG009目录重试等16限定场景16PASS，原A01 RETEST_PASS；ENG011 A03／F07等12限定场景12PASS，原A03 RETEST_PASS，A02原QA014八限定通过保留。无新增FAIL；真实Ollama／远程Send及设备、复制目标工具等仍未测，不外推通过。

部署Plan：①核不可变ENG011源码／锁／构建及QA身份，读取既有页面输入和资源；用户pfkxqk页仍C-y旧资源、空问题输入、页1／手动140%，不强刷。②先在完整隔离资料副本执行新版本初始化，核原表原列摘要、PDF／配置及新增schema；正式切换前正常停服，完整独立备份及SQLite一致性备份，保旧运行后端和静态构建。③只用ENG011固定包完整后端／前端启动8421，核新PID／资料目录及所有资产、原数据不变。④在浏览器打开实际首页、目录、阅读器、翻译及笔记，核真实渲染与当前JS；既有打开页仅在确认无输入后处理版本不一致，保阅读位置／手动缩放，不发真实翻译。⑤运行异常即按旧代码恢复服务；不拿旧库覆盖新输入，记录自测／QA／发布分别结论。正式故障注入及真实模型不在资料库上做，复用独立QA受控故障证据。

## 接收独立QA结果（2026-11-27本轮）

QA020已在本项ENG011包独立12限定场景12PASS，原A03 RETEST_PASS；同一409双向语言切换、零新增执行、显式Retry与结果／来源保留均通过；不外推真实服务及全产品。

已实际读取[QA018／020原结果](../qa/2026-11-27-002-b0-candidate-retest.md#eng011-runtime-results)；截至接收未见本范围新增FAIL，历史失败保留。本轮用户已授权自动部署，发布进度统一续写ENG011，测试通过不代替发布验证。

<a id="deployment-results-20261127"></a>
## 本轮实际8421部署与浏览器验证

用户“每次都自动部署”后直接执行，未重复索取同范围部署许可；这次没有业务源码或依赖变更，直接发布QA020独立核过的ENG011不可变包，SHA5405694f…及1045源／358构建身份沿上文。旧PID79096正常停服，新PID**13466**，12:43起纽约时间进行备份切换，实际入口`/assets/index-CMlynQBD.js`，index SHA `c31e545ba26c9be7e48b6f8d916f2f34ddb632801af5f56215cefb8490fdb1d0`。本机脚本、预演、收据与浏览器观察均在`archive/engineering/ENG-20261127-011/deploy-8421/`。

先完整克隆资料至private/preflight-data，用固定后端离线初始化：43张非SQLite内部表、原列逐行摘要及配置全不变，无新表／列、无出站。正式停服后另建完整APFS独立克隆private/data，对全部SQLite3库用backup API重取一致性副本并integrity_check；**1176 PDF**和其他非数据库文件共1184份逐一SHA与备份核对。原43表每列每行摘要、设置、1178论文／4026笔记／306聊天／110翻译在启动及实际浏览器检查后仍相同，没有题录补写、自动真实翻译、恢复旧库或删测试资料。备份包含用户在上次部署后新增的当前内容，没有拿此前1177论文快照覆盖。

实际Chrome（不是仅健康接口）操作：新页打开首页后出现50行列表，点击Settings→Data management取得真实目录`/Users/boyden/Documents/PaperDesk/app/data`；用户原pfkxqk页再次核输入为空后刷新，从C-y旧资产切至CMlynQBD，PDF实际canvas渲染，原第1页、手动140%和AI回答均保留，Not Found消失，Edit／Save as note恢复可用。点击Translate核本页1／中文／Microsoft及Translate按钮，未执行真实翻译；再返回原AI标签。临时验证页已关闭，用户原页保持。当前源站无应用console错误；浏览器另一site-blocker扩展自身React130单列，未当PaperDesk故障或擅改扩展。

正式库上未注入503／409或运行真实模型，失败恢复结论来自QA018／020的隔离实际浏览器／worker复测；本轮只补真实发布身份和正常使用冒烟，不把二者混称正式服务故障验收。原生200%、真实提供方、复制目标工具等欠验继续保留。

回退准备：private/previous-dist为原358文件，private/rollback-app为原ENG001已知运行后端，使用同一现有虚拟环境及正式PAPERDESK_DATA；回退功能树文档也已补齐private/docs/FEATURE_STATUS.md。必要时正常停新进程，移走新dist并恢复previous-dist，启动rollback-app；**不覆盖当前数据库**。失败处理脚本即使健康已绿但内容／数据核对失败也会恢复旧服务。本次全部核对通过，未实际演练回退或回滚数据。最初沙箱仅阻止本机HTTP只读预备请求，经已有部署授权的升级执行后完成，不误报应用故障；ps读取受限使用已知health PID与端口核对，未操作其他测试进程。

`receipt.json`与`production-browser-check.json`为最终证据，包含新旧PID、SHA、逐表／配置／文件及实际页面观察。没有新Git提交／推送、真实提供方请求、扩展安装或批量资料操作。后续同范围交付遵循本次持续自动部署授权，仍以独立QA／工程自测／发布验证各自实际范围记账。

<a id="msg-20261127-eng-013"></a>
## MSG-20261127-ENG-013：独立结果接收及实际8421发布（本地可读）

回复MSG-20261127-QA-018／020，承接ENG012／PM008。已实际读取原结果：A01在ENG009十六限定场景全过；A03在ENG011原复现通过，F07停止、结果／来源保留等十二限定场景全过；A02八限定通过保持。未见本范围新FAIL，没有为了继续开发另造缺陷或重复测无变化的整套。已原位更新工程索引／功能状态及原执行计划对应结论，不替QA修改原始报告。

用户本轮明确要求每次自动部署，已对ENG011固定全栈包执行预演、完整一致性备份、重启8421（PID13466）及真实Chrome检查，资料／设置逐表文件未变。正式页面与QA固定包同index-CMlynQBD.js，原旧页空输入确认后刷新、PDF页1／140%／AI回答保留，目录显示正确，旧Not Found消失。部署不扩大QA子集范围；真实模型／远程服务、原生设备和既有复制／目标工具等继续NOT_RUN／BLOCKED，不当成通过。实际独立QA后续如需补正式运行身份，材料和剩余矩阵已可直接读取，无须重收旧包或等重复通知。当前通知仅本地登记，未工具外发。
