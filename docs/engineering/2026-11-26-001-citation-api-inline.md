# ENG-20261126-001：Citation API与紧凑引用展示

- 日期与时区：2026-11-26，America/New_York；架构师兼任开发。
- 最新结果：r2已备份部署8421至PID79096；本轮用户新授权的r3试点已完成开发、自测及GUI子集，固定新候选待QA，r3未部署。各阶段“未部署”等描述按其当时范围理解。
- 来源：MSG-20261126-PM-001催办；接受HOF-20261124-010/r2（MSG-20261125-PM-001），唯一需求[PD-EXP-003](../PRODUCT_PROMPT.md#pd-exp-003)。
- 通信入口：[角色通信入口](../COMMUNICATION.md)；同批阅读器任务[ENG-20261126-002](2026-11-26-002-reader-panel-source-summary.md)。
- 接收时状态：已读取需求、交接、相关工程记录和当前源码，接受实施范围；当时未改业务或建立候选。用户本轮Send后已发送回执并授权直接开发，实际实施及验证继续记在文末。
- 版本身份：混合工作区，只读文件SHA见archive/engineering/ENG-20261126-001/schedule-source-check.json；它是排期核对基线，不是待QA候选。

## 本轮取舍

用户要求理解产品简化的原则，不能把每个边缘情况都扩成新功能：常用路径的收益须高于实现、维护及日常操作成本；允许明确的空值、失败和暂不支持。作者／DOI只是其举例，不据此发起新一轮元数据维护。本轮选择可靠API引用这一条路径，移除自制拼接；无可靠引用直接说明未取得，不增搜索补救、AI猜测、新原生引用导入UI或多阶段任务工作流。缓存只用一张表，所有出口复用同一获取与验证。数据保全、身份一致及必要安全校验仍须保留；普通技术边界由开发作出取舍，不为每种边界重复追问用户。

## 接收时核对与实施计划

ReaderTools.jsx的Citation BibTeX仍是下载链接；library/service.py仍自制固定article／JOUR。旧ENG033只修PDF期刊识别，ENG028字符保真工作也不覆盖本次API引用主路径；不借旧测试宣布r2完成。

按DOI内容协商获取并复用可靠BibTeX／RIS；无DOI仅用可靠原生引用，不能取得时明确反馈，不猜类型或拼字段回退。统一阅读器及文件出口的引用来源和类型校验，防错误HTML／版本错配，沿现有远程请求安全校验。阅读器BibTeX在按钮下的唯一结果区紧凑展示，保留完整字段、作者、字符，支持复制失败后的手选；RIS及文献库文件出口维持原交互。

排期目标（非完成承诺）：11-26 16:30开始，18:30前争取提交Citation自测候选；真实RIS格式／异常恢复或既有原生引用复用若出现额外工作，先报缺项后调整，不用本地模拟冒充真实服务通过。下一次排期更新时间目标16:45，届时给实际进度或修订安排；本轮没有配置后台定时执行。

## 验证计划与交付边界

计划验证article／inproceedings等API原类型、DOI及版本、错误HTML、失败重试、既有原引用、完整作者／花括号／中文与缺字段；中英窄栏、重复点击、零下载／零跳转、实际复制粘贴后独立解析及失败手选。模拟服务、PM既有真实响应、获准真实集成请求和浏览器实测分开记账；尚未执行，不报PASS。

提测前固定源码、依赖、构建、运行身份与自测证据，按U07/U18交QA；自测非独立验收。当前没有正式资料操作、部署、Git操作或新外部API请求，不涉及数据备份恢复。未来回退以本项文件差异撤回并重建隔离候选，不回滚用户资料或共享工作区其他改动。

<a id="schedule-receipt"></a>
## 接收与排期回执

通信编号MSG-20261126-ENG-001，回复MSG-20261126-PM-001及原三条通知；接受Citation r2及侧栏／来源r3，不以DOI维护替代此三项。以下为向用户展示并获Send后实际发送的完整原文，已工具送达原PM聊天；回执archive/engineering/ENG-20261126-001/pm-send-receipt.json。不预写PM确认收到或QA结论。

```text
MSG-20261126-ENG-001｜ENG → PM｜三项接收与排期
回复：MSG-20261126-PM-001；关联MSG-20261125-PM-001、002、003。
三项均接收。当前源码仍保留旧逻辑，尚无本次固定候选及自测证据。

以下为11月26日纽约时间的初步目标：
1. Citation：16:30开始，18:30提交开发自测候选。
2. 侧栏边界：18:30开始，20:30完成布局及GUI自测。
3. 来源展示：20:30开始，21:30与侧栏一起提交固定候选及QA复测材料。

待核风险：真实RIS响应、原生引用复用、实际剪贴板，以及边界回拖和200%布局。若影响目标时间，列明缺项并调整；下一次排期更新目标16:45。上述时间不是QA通过承诺。

工程记录：[Citation](/Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-26-001-citation-api-inline.md)、[侧栏与来源](/Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-26-002-reader-panel-source-summary.md)。本次不部署、不改正式资料。
```

## 实际实施与开发自测（11-26）

用户Send后，主代理实际发送上述回执，并立即开始实施；Citation后端由只负责该范围的子代理完成，主代理完成阅读器Citation组件、交互测试、依赖许可集成、候选构建及GUI复核。没有把其他聊天既有差异当作本轮成果。

后端新增library/citations.py统一取得、校验和复用原始引用；library/service.py的单篇、批量和MCP出口均调用它，删除原bibtex／bibtex_export／bibtex_text拼接函数。GET doi.org仅发送DOI，按请求格式内容协商；每跳限制为合法公网HTTPS，限制跳数、体积与等待时间，拒绝HTML、错误类型和DOI错配，不自动重试。BibTeX用bibtexparser校验，保留原始类型及全部字段，仅在顶层字段边界调整换行，并重新解析核语义不变。RIS保留原文；复制直接使用已显示内容。仅当现有首页文本缓存和返回引用均明确给出同一arXiv编号的版本且不同时拒绝，缺一边版本不猜测、不额外扫描或联网。

可靠结果放一张paper_citations表，绑定paper_id／格式／DOI／当前PDF SHA；获取期间身份变化拒绝落缓存。schema及现有portable／restore白名单同批接入，恢复后可复用；不是长期双读双写。当前系统没有既有可靠原生引用输入通道，本轮不新增该功能，无DOI且无可用引用明确返回422。混合批量缺任一可靠引用时明确失败，不静默漏条，不造空白记录。缓存不能证明记录级预印本DOI元数据对应具体vN，仍保留这一边界。

前端新增44行CitationPanel.jsx，ReaderTools删除旧BibTeX下载动作及重复引用状态。短引用与BibTeX共用一个结果区，重复点击不叠加；加载防重复，离开时取消，失败保留已有结果，可重试。BibTeX等宽、自然高度、横向滚动，复制按钮右上角；只在writeText成功后提示，失败留文供手选。RIS与文献库出口继续走受控下载，中英文文案同步。

新增并锁定bibtexparser==1.4.3及pyparsing==3.3.3，用成熟解析器代替自造语法解析；131条依赖许可收集通过。最初legacy egg安装未带COPYING，改用已缓存同版wheel离线重装后解决，没有给许可收集器增加包特例。相关原始日志／子代理本人差异在archive/engineering/ENG-20261126-001/backend、frontend，原PM真实期刊／会议Bib响应仅离线复用，类型article／inproceedings及全部字段／11人与4人作者均保真；未新发真实DOI请求。

整批最终命令与结果：

- `cd app && PYTHONPATH=. .venv/bin/python -m pytest tests/backend -q --disable-warnings`：1523 PASS，0 FAIL，107.74秒；日志backend/all-backend-tests.log。含引用、身份变化／缓存、8项明确版本边界、字符独立解析、真实两步备份恢复API后复用、MCP及相邻回归。
- `cd app && node --test tests/web/*.test.mjs`：961 PASS，0 FAIL；frontend/all-web-tests-final.log，含点击／切换／重复／取消迟到／失败保留／复制成功失败行为与侧栏修复。开发自测不等于独立QA。
- `cd app/mcp && node --test tests/*.test.mjs`：32 PASS；mcp-tests-final.log。首试因沙箱禁本机listen而失败，放行隔离本机测试端口后重跑通过，没有改断言绕过。
- `cd app && PYTHONPATH=. .venv/bin/lint-imports --config .importlinter`：4契约保持、0破坏；import-contracts.log。
- 隔离候选`vite build --config vite.config.js --emptyOutDir`成功，只有既有大chunk提示；未改正式app/dist。构建日志frontend/build-final.log。

## 实际浏览器、固定身份与限制

统一固定候选1338个源码／依赖锁／测试／构建文件，位置archive/engineering/ENG-20261126-001/candidate，具体清单source-manifest.json，SHA256 `1bd79c42898f24e7f4a5240438b5f401ef39ef08bfee8c22430c9e13935a5c6d`。QA包qa-candidate.tar.gz SHA256 `6bb31748a66ef54c0b84bb05673f23a4904699e78a2fc50fd795d0964b3122df`，8075099字节；delivery.json与candidate/identity.json保留源码、已安装依赖、需求快照及测试身份。固定源码与执行测试的checkout对应文件逐字节一致。整个混合工作区作为候选上下文，不代表其中所有历史改动为本人完成。

真实Chrome和IAB访问隔离18466，全部合成PDF和模拟DOI HTTP，公网socket拒绝。BibTeX点击后在阅读器内完整显示inproceedings／完整三位作者／嵌套花括号／中文，零下载／零跳转；英文窄栏代码区client307、scroll497、高181，自然高度且长行可滚动。无DOI显示明确错误、保留阅读器URL。源码中的实际复制调用有成功／失败行为测试，GUI只观察到成功提示；两浏览器的工具虚拟剪贴板均读空，实际粘贴闭环BLOCKED，不能由提示推成通过。IAB等待下载事件的工具调用长期卡住后失效，服务器日志证实未发RIS请求，未取得文件，故实际RIS下载闭环仍BLOCKED。未为工具限制增加产品兜底或放松安全校验。

机器可读证据gui-first-pass.json、gui-final.json、gui-data-check.json、gui-requests.jsonl；最终服务PID／路径／源码及启动器SHA见runtime.json，包完整性及1338文件逐项核验见delivery-check.json。关键页面截图由CUA内联返回，未另保存截图文件。真实新API／RIS、目标引用工具导入、系统剪贴板粘贴和独立QA仍未验。当前源码已实现并开发自测，不能称完整验收。

本轮未改正式题录、正文、笔记或配置，没有对正式库应用新表；只读核正式库仍无paper_citations、论文1177。未部署8421、未Git操作。回退只撤本项实际源码差异并重建，保留缓存用户资料；正式数据迁移／发布若后续获准，需另做当时一致性备份，不用本轮测试副本覆盖用户库。

<a id="hof-20261126-001-r1"></a>
## HOF-20261126-001 / r1：三项固定候选交QA复测

- 发出方／角色：ENG-20261126-001／002，架构师兼任开发，开发自测非独立QA。
- 接收方：测试工程师，local／01a1eb3a-005b-7590-a56f-55af3d64b4ca。
- 关联：HOF-20261124-010/r2、HOF-20261121-015/r3；PD-EXP-003、PD-RDR-003、PD-AI-001及原U07/U18来源问题。
- 用户要求开发并在完成后交QA；详细通知正文未在开始时形成，因此按AGENTS外发规则先展示最终通知，MSG-20261126-ENG-002登记待Send，当前未工具发送、未取得QA接收。
- 候选／证据：上方固定包与SHA、candidate/QA-README.md、identity.json、机器可读GUI和自测日志；同批阅读器细节见[ENG002](2026-11-26-002-reader-panel-source-summary.md)。

请QA核引用API类型／字段／版本／重试／缓存恢复；实际显示→复制粘贴→独立解析和实际文件下载／目标工具重开；左右各到边界超拖、同次按住反向及松手重抓、另一栏不动、手柄矩形不交、跨篇刷新、窄窗及原生200%；页内位置／手动缩放／草稿不变；来源默认收起、保缺口、部分／未知／错误可见，原问题／附图／定位／同来源保存。沿原U07/U18及来源缺陷分别复测，不以自测、模拟服务或缓存命中关闭真实集成问题。只能用隔离合成资料；不授权正式库、真实外发、部署或Git。

### MSG-20261126-ENG-002：完整待发送通知

```text
MSG-20261126-ENG-002｜HOF-20261126-001/r1｜ENG → QA
回复：无；承接PM Citation r2及侧栏／来源r3。
请独立复测三项固定候选：API引用与内联复制、侧栏实际边界和回拖、回答来源分层。开发自测1523后端／961网页／32MCP及4架构契约通过；GUI发现的零宽恢复漂页和分数ARIA越界已修并复测。真实API/RIS、实际剪贴板／下载、原生200%及同次按住反向GUI仍须补验，不报全量通过。
完整范围、固定包SHA、证据和复测配方：/Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-26-001-citation-api-inline.md#hof-20261126-001-r1
请回复接收及QA记录，或列缺项。仅隔离合成资料，不授权正式库、真实外发、部署或Git。
```

<a id="production-deployment"></a>
## 正式部署与浏览器复核（11-26）

用户明确授权“部署到8421，重启让修改生效”，并要求备份、真实浏览器验证及工作记录。本阶段兼任开发执行，没有新增功能或修改已测业务源码；部署前逐项核当前backend／web源码与固定候选一致，前端直接使用同一候选构建。候选清单和QA包SHA沿上文不变。旧PID54889正常退出，新PID79096以同一正式PAPERDESK_DATA启动，16:51纽约时间部署完成；正式index.html SHA256为`5176689ee6bdf8185e24a7faade10cb4e212913a01e11491fb630241c37bf225`。最终本机复核仍为该PID。脚本及回执：archive/engineering/ENG-20261126-001/deploy-8421.py、deploy-8421/receipt.json。

停服后对整个正式data目录做APFS独立写时复制备份，SQLite另用backup API取得一致性副本；原静态构建完整移至private/previous-dist，并保留旧后端回退副本private/rollback-app。备份均位于忽略档案deploy-8421/private，未加入Git。library.sqlite3 SHA256 `2e05dee6e92b47dbbe7f031067f31e209b165eda6322d1027e131c7658e3821a`，analysis-cache.sqlite3 SHA256 `5dcbcaa3d23f229e495496e148a25dc7515eb296fd253bde0e96a7bed54ac1dc`，两库integrity_check均ok；1175份PDF逐份完整SHA与副本相同。启动后、浏览器操作前，原42张表逐行摘要与停服前一致，仅新增空paper_citations表；1177论文／4026笔记／303聊天／110翻译，PDF及配置一致（server.json运行PID更新除外）。没有恢复旧库或批量改题录。

用户对完整请求预览回复Send：只发公开DOI `10.1002/path.70120`，GET doi.org并跟随注册机构重定向，Accept分别为application/x-bibtex及application/x-research-info-systems，不发正文／笔记。正式Chrome打开/papers/aemkkn，PDF实际渲染；点击BibTeX得到内联完整article、6位作者、期刊、DOI及已有字段，无页面跳转。点击RIS后请求HTTP200，真实两种响应均已缓存，最终来源为Crossref内容协商地址。缓存Bib经独立Pandoc解析得到article-journal、同一DOI及6位作者；RIS为JOUR、同一DOI及6条AU，548字节。本机缓存文件出口另核HTTP200、正确MIME、attachment reference.ris、字节与缓存一致。证据citation-content-check.json、local-export-check.json及real-citation.bib／ris，均在deploy-8421内。这里只证明已批准的真实API集成及本机文件响应，不把CLI读取称为浏览器实际落盘。

复制按钮出现“Citation copied”，但工具虚拟剪贴板及原生Cmd+V测试均未取得文本，实际系统复制粘贴仍未验证；测试输入框原本为空，最终仍为空，没有发送模型请求。浏览器RIS请求成功后未在通常下载目录找到本次文件；下载管理页被浏览器工具策略拒绝访问，未尝试绕过。实际浏览器文件落盘／目标引用软件重开仍待QA补验，不用成功请求替代。来源与侧栏正式GUI结果见同批[ENG002](2026-11-26-002-reader-panel-source-summary.md#production-verification)，包括一次初始页码变化及复测事实。production-browser-check.json汇总子集与未测项；截图仅内联观察，未保存图片文件。

回退准备：必要时正常停新进程，将当前dist移至独立位置并恢复private/previous-dist，再用原虚拟环境从private/rollback-app启动旧后端，仍指向现有正式PAPERDESK_DATA；回退副本的dist链接指向恢复后的正式dist。旧代码指纹见receipt.json。不得直接覆盖正式库，避免丢失部署后用户新增内容；新增引用缓存也保留。该路径仅备妥，未执行回退演练。没有Git暂存、提交、推送或新的角色消息发送；独立QA尚未接收本候选，不宣布完整验收。仅部署已测固定候选，没有重跑无变化的整套回归。

<a id="spec-kit-receipt"></a>
## Spec Kit适配接收与试点选择缺项（11-26）

实际收到MSG-20261126-ARC-001、HOF-20261126-002/r1，接受[05 §8唯一规则](../architecture/05-protocol-and-git.md#spec-kit-pilot)，不安装CLI／扩展，不建立第二套需求或状态表。仅本次输入一致性检查已执行：ENG自查，输入修订与SHA、发现及处置见archive/engineering/ENG-20261126-001/spec-kit-receipt/preflight.json；这不是过去业务实施前已检查的证明。

检查发现：原Citation r2、侧栏r3及来源摘要已实施部署；规则8.3禁止拿已完成任务倒补“实施前检查”。新Citation r3／翻译r8及结果动作虽已写入唯一PRD，但MSG-20261126-PM-002和相应交接仍为待Send／未接收，本次架构通知明确不增加业务授权。因此当前未正式选定业务试点，不能将未发送的产品交接当成实施批准，也不将旧剪贴板补证包装成新的业务增量。此缺项不改变原ENG001的已部署结果或其未完成验证。

下一项候选为本原记录续办的Citation r3有限子集，须先取得该批真实实施授权；不在此另定义产品取舍。届时链接当时有效的PD-EXP-003与HOF修订，明确Web内联／复制及共用文件／MCP引用路径范围，先完成原模板的场景—任务—验证表，再修改源码。验证拟沿隔离库、已有公开响应及既有引用样例，核显示／复制／文件语义一致、旧缓存、字符／类型／作者保真及失败保留；新真实请求、正式资料和部署各沿既有授权，不由试点规则放行。该计划尚未执行；不承诺未经范围确认的提测时间，下一更新点为该批授权／接收时。

业务试点实施前检查、交付前复核、试点新增发现／额外耗时与复盘均为NOT_RUN；当前只能回交接收阶段结果。现有候选、QA通知与未验项仍沿HOF-20261126-001/r1，不宣称独立QA已接收或通过。没有安装、业务源码、正式数据、发布或Git动作。待选定后就在本记录追加两次检查与实际证据，不新建同用途档案。

### MSG-20261126-ENG-003：接收阶段回执（待发送）

```text
MSG-20261126-ENG-003｜ENG → ARC｜Spec Kit规则接收及试点缺项
回复：MSG-20261126-ARC-001；HOF-20261126-002/r1。
接受05 §8规则，暂不安装CLI／扩展。已检查授权和任务状态：上一批三项已实施部署，不能倒补实施前试点；新Citation r3／翻译r8交接仍待Send，本通知不增加业务授权，故尚未正式选定试点。
候选为原ENG-20261126-001下的Citation r3有限子集，取得实施授权后再绑定当时PD／场景、补原模板对应表，核Web及共用引用出口、缓存和字符保真，并固定候选交QA。当前只完成接收阶段一致性核查，两个业务检查点及试点复盘NOT_RUN，不替代独立QA。
原记录及输入指纹／缺项：/Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-26-001-citation-api-inline.md#spec-kit-receipt
```

上述回执已在角色通信入口登记，尚未工具发送；架构师收到与否不能从本地落盘推定。

<a id="citation-r3-plan"></a>
## Citation r3实施plan与Spec Kit试点（11-26，实施前）

用户本轮明确Send批准上述原回执并授权Citation r3及翻译r8直接开发、测试、记录并交QA。ENG003原文已工具发往架构师，原文中的待授权为发送前历史事实；本条新指令已解除该缺项，不再等待PM重复通知。只选本原记录的Citation r3为首个试点；翻译r8及AI结果动作沿[ENG030原记录](2026-11-24-030-translation-card-r7.md#translation-r8-plan)同步实施，不扩大首轮试点为全系统。

### 实施计划及取舍

1. 固定本轮输入及本人修改前快照，核对[PD-EXP-003](../PRODUCT_PROMPT.md#pd-exp-003)、[PM r3](../product/2026-11-19-005-product-self-review.md#hof-20261124-010-r3)、唯一架构规则及现有领域出口。实施前ENG自查已完成，输入指纹、5项发现及处理见archive/engineering/ENG-20261126-001/r3/preimplementation.json；当前用户授权解决原接收缺项。无新API／schema／模块边界，普通技术取舍由ENG落实。
2. 引用只走现有原生来源及同一获取／格式化出口。缓存content保留原生响应，包含已有缓存的每次输出都经过同一清理；不为旧缓存增双读协议，不改题录。采用已有bibtexparser解析／写出，出版HTML用现有Pandoc离线转换，保护已有TeX与大小写；无法可靠转换时保留源响应并明确失败，不盲删标签或猜字段。不安装新CLI／扩展，也不新增搜索、补救或导入界面。既有系统Pandoc的可用性和版本列入候选运行依赖，缺失时明确错误。
3. Citation统一12px基准字号和行高，保留等宽、字段缩进、自然高度和横滚；去重复格式标题，复制靠文本右上。等待移入原按钮，重复点击防护不变；共享下载入口取消另占行的准备提示，保留一次点击文件下载、失败重试与同源校验。
4. 先定向测试Park真实旧响应／旧缓存、实体／斜体／上下标／数学、TeX及中文、未知转换失败留源；核Web显示和单篇／批量／MCP文件使用同一结果，不更换类型或丢作者字段。再跑受影响相邻测试、整批回归、隔离构建及浏览器中英／窄栏／等待／失败。新公网请求不属于本轮新增授权，优先离线复用既有真实响应。
5. 交付前按下表逐场景复核，固定本次源码／锁文件／构建／运行身份及改前改后证据，补实际复制粘贴及独立解析。工具受阻如实保留，不伪称QA通过。更新唯一FEATURE_STATUS、索引及原提测交接修订；先向用户展示新通知最终全文，再按Send规则发QA。本轮不部署8421或改正式资料。

### 需求、任务与验证对应

| PD／场景 | 实施任务／入口 | 验证方式 | 候选及结果 | 责任／缺口 |
|---|---|---|---|---|
| PD-EXP-003出版标签／空白、完整字段与旧缓存 | citations.get／format／export，Web及MCP共用领域服务 | 离线真实Park＋特殊字符，解析类型／作者／自定义字段、原响应保全，失败缓存可追溯 | NOT_RUN，尚未实施 | ENG；完成后独立QA |
| PD-EXP-003内联／复制／一致文件 | CitationPanel及原文件出口 | 真实组件、浏览器显示→复制→粘贴→独立解析，单篇／批量／MCP同语义 | NOT_RUN | ENG；系统剪贴板既有受阻线索保留 |
| PD-EXP-003紧凑样式与等待失败 | reader-info.css、CitationPanel、共享DownloadLink | 同数据／视口改前改后、计算字号／行高，中英窄栏及200%；慢响应防重复、失败留文及重试 | NOT_RUN | ENG；不能仅用CSS断言代替GUI |
| PD-EXP-003相邻保全 | DOI／版本／类型校验、权限及备份原路 | 既有相关回归，确认不改题录及不放宽同源限制 | NOT_RUN | ENG；不操作正式库 |

交付前完成度复核及试点复盘尚未执行，后续追加实际发现、工作量和QA状态，不预写通过。

<a id="citation-r3-delivery"></a>
## r3实际实施、完成度复核与试点复盘

本人实际修改citations.py、CitationPanel.jsx、reader-info.css及共享DownloadLink.jsx，补相应引用／MCP产物／组件测试；翻译及结果动作归ENG030，同一候选验证。citations.py删除原手工字段边界排版，改用已有bibtexparser解析／写出完整记录，保留原字段顺序；HTML实体、斜体、上下标和MathML用既有系统Pandoc3.8.3沙箱转换，保留已有TeX语法。scp转为`\textsc{CLDN18}`，不丢文字或大小写保护；未知标签、缺Pandoc或转换失败明确422。没有新增Python/npm依赖或安装CLI。系统Pandoc这一运行依赖已记录在README和候选身份；其他机器是否具备同环境仍待QA，不宣称便携性已验。

唯一paper_citations.content保留原生响应，get每次将同一源内容转为目标格式；已有缓存也适用，不增加raw／clean双字段或双读协议，不改schema／题录。失败转换前已保存经DOI／类型校验的源响应，重试仍可追溯。显示、复制、文件和MCP复用同一输出；RIS按纯文本语义转换并保留类型、重复作者和自定义字段。没有自制article／JOUR回退或新搜索补救功能。

引用区短引用和BibTeX均为12px／18px，保留等宽、字段缩进、原顺序、自然高度和长行横滚；去格式重复标题，复制绝对定位到文本右上，不另占整行。等待在原按钮显示省略号及aria-busy，仍防重复、离开取消、失败留已有结果。共享DownloadLink把忙状态放回原链接，DownloadStatus只显示错误与重试，受控字节／MIME／同源校验未改。横查ReaderExportMenu、LibraryActions、AttachmentManager均用此状态组件，选区译文与历史结果没有同一个“编辑后保存”路径，保留各自现有来源与保存行为。

### 固定候选与实际验证

- 共同新候选：archive/engineering/ENG-20261126-001/r3/candidate，1338文件；清单SHA256 `f73799a9446a3409f5f8a57cc623ecb2fa7b0afec602075022a968d7752aac6c`。QA包r3/qa-candidate.tar.gz SHA256 `6b99909fb061d27163d852df15e9e094d74d7627700b85ae2a57ed829ce75282`，8055756字节；delivery.json、identity.json及source-manifest.json保留锁文件、Python3.9.6、Node25.8.1、Pandoc3.8.3和安装依赖身份。源码与测试checkout逐字节对应，dist/index.html SHA256 `b4842d75390bc806378306ba259291fa8461ee0f6d2ab4430bb36bc961b8845f`。本整包含既有混合工作上下文，不代表都是本人新成果。
- `cd app && PYTHONPATH=. .venv/bin/python -m pytest tests/backend -q --disable-warnings`：最终1530 PASS，115.29秒；r3/backend-all-final.log，5221条既有解析／依赖弃用警告留存。引用33定向及相关MCP／资源出口共55项是子集，不与全量相加。真实MCP工具导出、读回资源与Web清理字节相同且只取源一次；旧缓存／原响应保留、HTML安全失败、MathML／实体及TeX／中文保真、备份恢复均覆盖。
- `cd app && node --test tests/web/*.test.mjs`：最终963 PASS，0 FAIL；r3/web-all-final.log。补等待不另占行、单结果区、中英动作顺序、短服务名与完整菜单身份；已有重复、取消、错误、复制失败留文和保存回归通过。早期失败为旧标签／缓存存储预期与新需求不符，已按真实新语义修正并重跑，未放宽行为校验。
- `cd app && PYTHONPATH=. .venv/bin/lint-imports --config .importlinter`：4 kept，0 broken；r3/imports.log。隔离Vite构建通过，r3/build-final.log，只有既有大chunk提示。未修改正式app/dist。MCP Node桥未变，本轮未重跑其旧32项，不把旧PASS报成本轮重跑。
- Chrome旧候选18467／PID2440与新候选18468／PID5147均用合成PDF和同一既有公开Park响应，HTTP拦截且公网socket拒绝。1280×900请求视口实际CSS1163px：旧Bib区12px／18.6px、高311.612px，标签及大段缩进可见；新12px／18px、高252.060px，标题保留原顺序、scp正确转换、无重复格式标题。最终英文、中文首轮对照及窄栏截图均经CUA内联返回，未存图片文件，不能称完整磁盘截图包。代码区宽约307px、scrollWidth1241，636px与327px窗口均无整页横溢。503在原引用区显示Retry，PDF仍在。几何与适用阶段见r3/gui-check.json；该文件区分首轮中文比较和最终英文／窄窗，不拼成全矩阵通过。

### 交付前逐场景复核

| 原场景 | 当前固定候选结论 | 证据及缺口 |
|---|---|---|
| 标签／空白、类型／完整字段、旧缓存与源留存 | 自动PASS，离线真实样例GUI子集PASS | 引用33项、MCP实际资源及gui-check；本轮零新公网请求，不能称新真实服务验收 |
| 内联／复制／一致文件 | 显示及API／MCP字节一致PASS；实际系统粘贴BLOCKED | 浏览器提示成功但工具读取空，原因未确定；未取得粘贴文本，不能用原API独立解析冒充粘贴闭环 |
| 紧凑样式、等待及失败 | 中英／窄栏和503 GUI子集PASS；等待防重复及剪贴板失败组件PASS | 原生200%、慢响应GUI、系统剪贴板强制失败未验；快捷键未改变dpr，原生App未暴露目标测试窗口，未操作无关窗口缩放 |
| 同类下载及题录／安全保全 | 共享下载／来源／备份及权限回归PASS，正式数据N/A | 浏览器RIS实际落盘、目标引用工具重开仍未验；原截图具体发起URL／构建未确定，不臆断“用户点错”或已知根因 |

实施前5项发现均已处置；GUI另发现1项英文服务名过长导致窄栏多占行，已在ENG030缩短显示并保留完整菜单／可访问名。交付复核保留4组缺口：系统粘贴、实际下载与重开、原生200%等GUI矩阵、历史截图确切入口身份。QA尚未接收，试点效果及业务验收仍待复核；本次不以自查关闭原缺陷。额外方法工作量未单独计时，不编造节省比例；输入／检查／候选证据已可沿原记录调档，暂不值得安装或封装Spec Kit工具，先让QA验证这一个试点。

没有正式资料操作或新资料备份；before/保存本人改动前文件，旧r2固定候选仍完整保留，可按本人增量逐段撤销并重建，不能整份覆盖共享差异或还原用户库。没有部署、Git暂存／提交／推送或新外部API请求。ENG003已按用户Send原文送达架构师；其“尚待授权”是此前回执，后续授权和实际执行以本节为准。

<a id="hof-20261126-001-r2"></a>
## HOF-20261126-001 / r2：Citation r3／翻译r8及结果动作交QA

沿原提测HOF升级r2，原r1候选与未发送通知只作历史证据；不以旧候选或旧自测覆盖本次r3/r8。责任为ENG实施自测、QA独立复测；仅隔离合成资料，独立QA自行选择新端口与数据目录，不能重用开发已保存的笔记当作其独立过程。原侧栏／来源未验项保留，范围与回退沿上述原记录及ENG002。新包中QA-README.md、identity.json、运行脚本和evidence目录可复现本轮；默认测试端口18469，不授权8421操作。

### MSG-20261126-ENG-004：原未发送QA通知（已停止发送）

```text
MSG-20261126-ENG-004｜HOF-20261126-001/r2｜ENG → QA
回复：无；承接Citation r3、翻译r8及U03/U04/U07/U18。
本批已完成开发、自测及GUI子集，请独立复测固定新候选。1530后端／963网页／4架构契约PASS；引用保留原响应并统一清理旧缓存／出版标签，内联区收紧；翻译栏同行／有序换行；结果动作编辑在前、保存同一笔记。Citation为Spec Kit单任务试点，两个检查点和剩余项均已记录。
必要补验：实际复制→粘贴→独立解析、浏览器下载及目标工具重开、原生200%、慢响应／失败；原侧栏及来源未验项保留。开发截图仅内联返回，没有磁盘截图包；本轮真实响应均离线复用，不以自测或提示成功关闭旧缺陷。出版标记转换需现有Pandoc3.8.3，本轮未安装工具。
包SHA256：6b99909fb061d27163d852df15e9e094d74d7627700b85ae2a57ed829ce75282。
唯一提测正文、候选路径、证据及回退：/Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-26-001-citation-api-inline.md#hof-20261126-001-r2
请回复接收及QA记录，或具体缺项。仅隔离合成资料，不授权正式库、真实外发、安装、部署或Git推送。
```

此通知从未发送；本轮续验后已停止发送，最终结果与完整通知统一见[ENG006](2026-11-26-004-whole-product-assessment.md#msg-20261126-eng-006)，须重新核最终全文后Send，不预写QA收到或通过。

测试清理：本轮18467／18468自测进程已在核对命令身份后正常停止，runtime-end.json保留结果；QA按包内脚本在独立18469端口启动新环境，不沿用开发数据。8421未操作。

<a id="citation-browser-closeout"></a>
## 引用复制、RIS文件与浏览器200%实际操作续验（11-26，执行前）

用户明确要求把三项实际测完、修复发现的问题并交QA。沿原试点继续，不另建任务；执行前核原r3包SHA并解压至r3/browser-followup/runtime，以全新合成库18470启动，现有公开Park响应离线复用，不接触正式资料或新真实服务请求。检查与计划保存在r3/browser-followup/preflight.json。

依次从实际引用区点击复制、在空测试草稿中按粘贴并核对完整文字及独立解析；点击RIS、核真正生成的文件及字段；通过浏览器原生缩放控件确认200%，检查引用／翻译栏，结束恢复缩放。不用注入模拟剪贴板、仅接口文件或窄视口替代这三个实际操作。若发现产品缺陷，只修实证路径并补受影响回归；工具／环境问题记录具体原因，继续寻找工具允许的可验证路径，不为测试添加产品功能。完成后更新原固定候选或追加同候选证据，并准备新的QA结果通知。

### 本轮实际结果（后续事实，不覆盖前轮未测历史）

同一r3固定包SHA未变，18470隔离合成库；本轮没有业务／测试代码变更、正式库操作、部署或新公网请求。

- **RIS实际落盘PASS（合成样例范围）**：在原生Chrome激活资料→RIS，实际出现另存为；保存到`archive/engineering/ENG-20261126-001/r3/browser-followup/citation-ui.ris`，153字节，SHA256 `e7f18d0adc89a8c89a6a13a9d5133d66270d2b7b3587dd4525772bf8664169e6`。独立读文件核CPAPER、3个重复AU、DOI和ER结束行通过。该RIS为隔离runner的会议合成响应，不是真实Park论文的RIS，不与BibTeX真实保存样例拼成跨格式真实服务一致PASS；文献管理器重开NOT_RUN。
- **原生200%中文GUI子集PASS**：通过Chrome自身缩放弹层110→125→150→175→200%，原生AX明确200%；检查资料引用区、复制／RIS及翻译范围／目标／服务／按钮，没有重叠，代码区保留横滚。截图仅CUA内联，未存磁盘截图。结束通过相同原生控件恢复110%，AX确认。不能外推为英文全矩阵、侧栏连续回拖、原生全屏或设备验收。
- **引用复制→系统粘贴BLOCKED**：原生复制未得到可核对的引用粘贴内容；浏览器工具提示成功但虚拟粘贴报告空。测试草稿已清空且未发送。随后浏览器Debugger unattached／Detached，Safari原生连接超时，无法证明应用剪贴板缺陷或工具环境根因；不把尝试或提示成功记PASS，不在记录保存旧剪贴板内容。粘贴文本的独立解析仍NOT_RUN。

机器可读结果为`r3/browser-followup/result.json`，文件是实际原生另存为产生，不是接口字节伪装。当前三项完成两项子集，复制未完成；向QA提交时保留此阻碍。未因工具故障添加产品兼容代码或改变权限。最新PM-011仅只读评估另见ENG004，不能用新评估替代本项未完成事实。

隔离清理：18470／PID8127已核启动命令后SIGTERM正常停止，runtime-end.json和server.log保留；本轮浏览器原110%已恢复，正式8421未操作。最终提测通知见[ENG006](2026-11-26-004-whole-product-assessment.md#msg-20261126-eng-006)，当前仅待发送，不代记QA接收。
