# ENG-20261127-014：统一计划剩余批次交付

- 日期／时区：2026-11-27，America/New_York；收到PM015后23:48开始记录。
- 维护人：本聊天Codex，架构师兼任开发、集成人；子代理并行实现，自测不代独立QA。
- 来源／授权：MSG-20261127-PM-015，接续PM014及用户持续“继续开发／发现问题直接修／相关QA后自动部署8421”；[原统一计划](../product/2026-11-19-005-product-self-review.md#msg-20261127-pm-014)。本记录只记执行安排和证据，不重做18组／8处／140主PD／52记录评估，不另定产品规则。
- 需求入口：[设计原则](../product/DESIGN_META.md)、[唯一规格](../PRODUCT_PROMPT.md)；对应EXP003、RDR003、GEN003／004、EXT001、LIB006／014、NTE004、REF004及原18组各PD。
- 固定通信：[角色通信入口](../COMMUNICATION.md)。发给PM的协作消息沿用户最新持续授权直接发送，仍登记编号；其他实际外发沿既有授权规则。
- 基线：共享混合工作区，开始前本人差异、各文件改前副本及子任务差异保存archive/engineering/ENG-20261127-014/，不把整树差异归本人。ENG013/r3和ENG021已收固定包保持不变，后续包列明确包含关系。

## 先写plan：范围、负责人和交付节点

按[角色通信入口的节点规则](../COMMUNICATION.md#delivery-milestones)及MSG-20261128-PM-002接续原计划。此前自行设定的候选／首轮／发布钟点已退出当前排期；原始计划保存在本机plan-before-milestones.md，既有发送正文及发生时间不改。产品30天保留期、60秒后台周期与请求超时均不变。

| 节点 | 负责人 | 具体交付物 | 完成条件与依赖 |
|---|---|---|---|
| 已交固定候选 | ENG | ENG014/r2，1076源／358构建，原7组有限增量及保全／回退证据 | 已完成；QA已独立核SHA、78差异及锁，正在复测，旧包不修改 |
| QA首轮实际结果 | 独立QA | 原记录中的逐项结果、最短复现、实际文件及未测边界 | 已交首轮：QA-20261126-001/A10／A11／A12三项受控失败与限定PASS；下一节点为ENG修复、QA按原样例复测，不等钟点或重做评估 |
| 三项实现修复及增量提测 | ENG主代理整合；source_origin_chain、citation_backend_api、normal_actions_a07分别负责下述三模块 | 新固定包、相对r2精确差异、针对原QA样例的自测及未测项 | 三项修复有源码与有效证据，保原r2不可变；普通／失败／取消／重试及同类入口核完即交，发现新的明确实现缺陷直接补修 |
| 修复独立复测及相关范围验收 | QA | 复用原失败样例的新候选结果、受影响回归和三档19项剩余覆盖 | 核新身份后复测；既有有效子集不重计、不全量作废；真实Chrome人工接管未归还的项目仍BLOCKED／NOT_RUN |
| 保全、迁移及实际版本更新 | ENG | 当时一致且可恢复的本机恢复点、适用隔离迁移／回退证据、同一通过候选的8421与配套客户端身份 | 相关QA通过、必要环境和保全／迁移验证完成即自动推进；保新输入／阅读状态，全部调用切换并退出旧运行路径，不等预设钟点 |
| 实际版本与用户问题核验 | QA／PM，ENG处理实现差异 | QA实际运行版结果，PM原用户问题及剩余差异 | 实际页面／客户端资源身份相符，再核真实任务；不以源码、自测或HTTP200替代。未完原18／8／140／52继续按原矩阵可测即交 |

### 三项修复plan（已授权范围，先记后改）

- **来源晚到**：依据source-qa/REPORT.md的late sourceLaunch／late opener两变体，修下载任务未带安全关联、bindCapturedSources跳过的当前路径；保首次可靠来源、原任务ID／文件夹及Save后冻结，不用当前标签或猜测网址补源。改ENG014/work/extension及有限扩展回归，禁止改已装app/extension或QA冻结包。
- **混合HTML／TeX引用**：依据citation-qa/report.json与minimal-repro，保成熟转换路径中的原生数学／转义／注释语义，不能修完HTML却把公式变字面字符串；无法可靠处理则明确失败、保原API响应，不加自制引用拼接或新依赖。仅citations.py与对应后端引用回归。
- **删除事务回滚丢候选**：依据batches-qa/rollback-result.json，失败删除必须连同原review候选保留；成功提交仍按ID清理、不让晚回包复活。核当前清理调用与事务边界，用最小提交后处理或等效事务安全安排，不建通用补偿框架；覆盖SQLite拒绝删除、混合批次、成功删除／迟到回包、既有草稿保全。

以上证据均在archive/qa/runs/20261128-eng014-r2/；这些是独立受控复现，不是实际Chrome频次或正式资料损坏结论。原稿、源码、已收固定包及QA档案均不由开发改写。

## 并行边界与整合办法

1. 子代理先只读定位具体差异；本plan落盘后再按独占文件实施。主代理独占共享角色文档、locales/en.json、候选构建／打包／运行／发布；子代理留各自改前副本、精确差异、命令和结果。
2. Chrome已装扩展路径app/extension及MCP实际入口不能直接作为开发实验目录。扩展／MCP从既有开发副本另建本批work副本；原ENG013固定包和实际安装目录不动。共享根app/dist不构建，所有构建／运行在隔离固定候选。
3. 已有实现不重写；只因需求或复测差异修改最小当前路径，不加永久兼容层、额外确认或假设异常框架。来源、输入、CAS、稳定ID、真实失败及取消恢复保留。
4. 每个子任务交实际源码和最小有意义测试，主代理做相关邻接及固定整合套件。当前固定包包含ENG013迁移，须等其相关QA，不维护旧协议并行发布分支，也不把新包自动替换QA已接收包。
5. 独立QA仍沿原记录／样例；真实提供方、浏览器复制／文件及200%不拿模拟或API200代替。当前Chrome人工接管未返回，禁止另开浏览器抢控制；可继续代码和隔离无浏览器验证。

## 验证与证据

- 计划前已核DESIGN_META、现行PD、原计划及工程索引，当前只读定位不称修复。
- 本批有限实现／固定候选及完整自测已完成，结果见下方fixed-candidate-r2；GUI／独立QA／实际部署仍未验。
- 原三档首轮QA已有22个限定检查点通过，完整19项未放行；不再表述完全未测，也不视为全PASS。
- 正式资料、真实服务外发、部署、Git：本批尚未执行；发布沿用户已授权范围和相关QA门槛。

## 数据保全与回退

开发／测试仅隔离目录。已有私有保全点和固定包不覆盖；正式部署前再取当时一致恢复点并实际校验。子代理不得操作正式库、试验站点、配对或用户扩展记录。本人产生的扩展测试记录逐条清理，不清用户记录。

## 追加记录

后续每批在此链接原任务实际改动、固定候选、依赖、验证和未测项；原产品／QA记录保持各自归属。具体产品冲突回PM，实现缺陷直接修复复测，不重复全量评估。


<a id="msg-eng023-execution"></a>
## MSG-20261127-ENG-023：PM015执行安排

```text
MSG-20261127-ENG-023｜原HOF-20261126-003/r4接续｜ENG → PM
回复 MSG-20261127-PM-015。

已完整接收原七组、18／8及140／52剩余范围；已在原工程评估记录追加一次执行安排，并建立ENG014实施记录，不再重评或等重复通知。五个子代理已完成首轮只读定位并按独占文件开工：Citation字段保真、MCP真实空间／hover帮助、Source采集链、普通动作／A07、题录参考文献／真实图号；主代理处理列表／Details／连续任务及整合。

固定候选提测目标保持纽约绝对时间：2026-11-28 14:00引用／帮助等、18:00导入／检索／扩展；2026-11-29 14:00编辑／来源／笔记／恢复余项、18:00连续补题录。实际8421分别以当日16:00／20:00为目标，必须相关独立QA通过；若目标前仍受实际Chrome人工接管或具体缺陷阻挡，将在目标前原位写具体原因、影响和下一绝对时刻，不把源码或自测当已发布。已授权源码和隔离验证继续进行。

ENG013/r3与ENG021已收包不修改／不撤回；已读QA038首批22限定PASS，19项完整流程及真实客户端仍未放行。三档原2026-11-28 20:00相关QA及保全后交付目标保持。新的单独增量不夹带未验迁移；包含三档的包须等相关QA并列清复用证据。

负责人／依赖／候选和实际版本安排：/Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-27-014-product-followup-delivery.md
原评估内接续入口：/Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-26-004-whole-product-assessment.md

发送依据：用户已持续授权发给产品经理的协作消息直接发送；本通知不扩大真实服务、正式资料改写或Git权限。
```

状态：先登记后工具发送，实际送达与PM接收另记，不代QA。


MSG023实际送达：2026-11-27T23:52:24.729156-05:00，按用户PM直接发送授权经send_message_to_thread送达PM，工具isError=false，回执见本机eng023-delivery.json；不代签接收或QA。


<a id="implementation-integration"></a>
## 已实施的有限增量与整合核对

五个子代理的实施结果由本聊天整合，以下是开发证据而非独立QA。每个目录有本人精确patch、改前副本和指纹；不能把共享Git整树差异归本工作。

- **Source**：在ENG014/work/extension隔离开发副本固定真实发起页，经请求／重定向／文档／下载传到page_url；同一候选保首次可靠来源，未知不猜。仅对已有授权站点注册被动PDF手势采集，不自动扫描或导入；临时在途关联保Chrome session，终态与撤销清理，未匹配手势30秒退出。实际安装app/extension及原ENG013包均未改。证据source/；最终数量随冻结追加。
- **题录／参考文献／图号**：原aemkkn真实PDF离线比对，参考文献13条混接修为28条，保坐标／原条目并自动失效旧分析缓存；图表文字、辅助名称用真实图号。自动题名仅去已证出版方尾缀，人工题名不动；4篇已存污染题名仅作私有CAS修复预览及隔离验证，未改正式库。原PDF数字Title问题未实施，保留有限缺口。证据references/，37后端与29网页相关通过，另27题名邻接通过，互相不按全量相加。
- **Citation**：已有内联单结果区、同一12px基准／行高、BibTeX等宽及受控RIS下载复用；修正后端盲压空白对不透明字段／TeX字面内容的损坏。旧缓存同路径处理，原API响应保留；现有解析器无法保真的多行字面块明确失败，不造新拼接回退。72相关后端通过（含39引用专项），真实剪贴板／文件／目标工具未验。证据citation/。
- **正常动作及A07**：查看、查词／翻译查询、直接收藏零草稿预读，主动Edit才恢复；未打开旧稿不因直接收藏清除。双层设置CAS遇同一冲突值只选择一次，真实新变化仍核对；问题／回答统一按消息ID删除，保其他消息、已存笔记和来源。主代理接入通知／样式，283相关网页与47后端通过；证据normal-actions/。这些是受控处理器／真实SQLite自测，不是双窗GUI验收。
- **界面与刷新**：主代理同步表头／单元格／列宽ID的阅读信息优先顺序；空值添加保持hover／focus／触屏可达；零笔记仅一个新增按钮，Citation在附件前，空附件一行。图表／参考文献普通刷新保旧内容布局、失败原位Retry实际GET；已提交写入之后读失败不再误报写入失败。quiet-refresh/的85相关用例通过，ui/integration-targeted.log的56整合用例通过。其余笔记／译文／设置正常刷新不外推为本次全量通过。
- **空间及帮助**：GUI／MCP参数／后端取消360／480旧上限，实际可用空间校验，不能执行的命令整体拒绝而非假成功；只hover出帮助且键盘功能保留。18后端／130网页／10MCP有限通过，证据sidebar-help/；原生200%及实际拖动仍交QA。
- **一次执行和连续题录**：唯一POST discover与metadata-repair/query，旧preview／run执行路径移除；发现失败保原查询结果并原位重试。题录按冻结ID范围分50篇，部分应用后保未选候选、前批选择和同token已提交结果，列表读失败只重读，不重复写；真实删除按paper_id清理在途结果及请求说明，同名论文不串挂。查询可关闭，晚回包不重开；写入中保原提交。后端65相关、网页23及题录组件／根整合另见日志，不相加冒充整套。证据discovery/、metadata-batches/、ui/。

### 候选包含关系与实际版本依赖更正

本次选择冻结一份当前实现，包含ENG013/r3三档保留模型及本批增量，不维护旧协议并行发布分支。新增按ID清理metadata-repair内存批次属于I07增量，原ENG013/r3不可变；原22个独立限定PASS保留，但此增量及其余未测必须交QA。

当前实际版本按顶部节点执行：相关QA、必要环境及保全／隔离迁移完成即推进，不再保留自行设定的提测或发布钟点。原剩余范围保持；具体缺项写负责人和仍可继续事项，不能以取消钟点代替交付责任。

本次未重启8421、未做正式迁移／题名修复或新真实服务调用、未操作Git。固定全包、最终runner及实际SHA在下方另记；未出现的结果不预记PASS。


<a id="fixed-candidate-r2"></a>
## 固定候选r2、完成度复核及实际自测

- 固定源码：archive/engineering/ENG-20261127-014/candidate-r2/app；源码在整套runner及独立构建后逐字节未变。
- 提测包：archive/engineering/ENG-20261127-014/handoff-r2/eng014-r2-candidate.tar.gz。
- SHA256：`77bf2ff8ac77e50fc4cfc08eaad1a0ab208c4d85f5ebc8208c22d732b38fa72e`。
- 身份：1076源文件／358构建文件，HTML引用`/assets/index-ySPIiwSr.js`；Python3.9.6，schema／portable format3。源清单SHA `6121e817a0f478b66baf756ff28082f05d5964a6175563ad677351a867fa8196`；构建清单SHA `1be102b03697ef9fef8fd14cf675a56b833ade7c35207ea672170397630967e9`。三份依赖锁与ENG013/r3一致，身份、锁、schema、逐文件差异／补丁均在handoff-r2/；包内每个成员及字节已实际读回核验，无数据库、用户PDF、凭据、依赖目录或缓存。
- 相对ENG013/r3：64文件修改、14新增，共78条精确源码／测试差异；同一包明确包含三档模型及ENG014增量。旧ENG013／ENG021固定包不改、不撤回，既有独立证据只复核受影响部分；I07 metadata批次删除清理是需增量复测的差异。

### 命令与结果

1. 固定r2内`PAPERDESK_TEST_PORT=18501 .venv/bin/python scripts/qa/run_qa.py full`：assets、build、Python、JavaScript、MCP、imports六步PASS；**1700后端／1356网页扩展／33 MCP**，零失败／跳过。报告：candidate-r2/archive/qa/runs/20261128-001410-009219-full/RESULT.md；summary记录snapshot一致及源未变。Python带QA网络守卫，MCP串行本机自制fixture，不是真实模型或服务。
2. 新包独立`node node_modules/vite/bin/vite.js build`通过，release-build.log；根app/dist未构建。模块块体积及既有解析器弃用警告保留日志，未作为失败或屏蔽。
3. 固定r2使用新空runtime-r2-data在18501实际启动PID89462；实际HTTP读HTML及其引用JS与固定dist字节／SHA一致，entry为index-ySPIiwSr.js；不把启动／HTTP校验称浏览器功能验收。runtime-r2-identity.json记录目录／PID／资源，随后Ctrl-C正常结束并核端口释放，runtime-r2-shutdown.json。QA18500／18503人工接管环境未动。
4. 正式8421只读入口核仍index-DW4_sRMj.js，见formal-unchanged-http.json；没有正式资料写入、新外部服务请求、安装客户端、重启、部署或Git操作。扩展测试全在假Chrome／隔离副本，未往真实用户扩展新增记录。
5. 首轮candidate-r1整套保留FAIL：1700后端和33 MCP通过，网页2项断言仍要求旧列序／常驻拖入教程；未改业务消错。按最新LIB006／REF004修两断言并补真实SSR表头／数据格对齐后，23相关通过；r2只比r1改变这2个测试文件，随后上述完整runner重跑通过。旧日志未覆盖。
6. 未发送的早期打包稿76差异数字未计这2测试更正，已留packaging-draft-r2并修为最终78条，源码／构建未变；最终唯一提测SHA以上为准。先前进度少报1项MCP，最终日志为33，已更正，不能把口头32当完整统计。

### 完成度复核与剩余项

这是按试点规则对原plan的交付前核对，自查不代QA，未另起现行规格或功能状态表。

- 七组有限实现、源码及受控自测已落地；真实Source的Chrome页面／Download／直接PDF链、实际page/document事件顺序及已装客户端升级仍NOT_RUN／原工具边界BLOCKED。完整原样例yranzr／pfkxqk／cbrmht逐项接续，不能以旧referrer单补关闭。
- 已存4篇题名仅私有CAS预览和隔离验证；数字PDF Title及历史作者／年份／当前PDF绑定的原样例仍按原任务继续，未批量猜改正式字段，不以本次双栏／题名修复关闭整组。
- 引用显示／实际剪贴板粘贴／RIS落盘与解析／获准目标工具、中英窄栏及原生200%、实际MCP主机／拖宽都未由本批浏览器实测；不把原按钮成功提示或接口200当PASS。此前QA原Chrome人工接管未返回，本聊天没有调用浏览器抢控制或绕过策略。
- 普通动作／A07、问题按ID删除、连续题录的关闭／前后批／失败后重试与同名删除、图表写后读失败，交QA复用原样例实际操作；受控处理器通过不算GUI通过。其他正常刷新、原F12恢复、F13升级、F17回顾及原18／8其余覆盖沿原矩阵保留，不由本包有限实现自动关闭。
- ENG013/r3的22个限定独立PASS保留；19项完整保全／双窗／时间边界／实际浏览器偏好／扩展／MCP及恢复中断仍按原QA004，本文不是放行。7个列明迁移相关源文件与r3字节相同可复用原隔离演练证据，见migration-proof-reuse.json；这不是本批新正式迁移，部署前仍须新鲜一致恢复点及隔离验证。

### 回退与发布

未改正式资料和已安装客户端，故本次无正式库回退动作。源码按各自改前副本／本人patch作精准回退，不回滚共享整树；旧固定包与实际8421继续保留。发布时以通过QA的**同一候选**更新隔离运行目录及配套客户端，先保全、隔离迁移及校验，再切所有正式调用并删除旧运行路径；不覆盖部署前新产生的输入和阅读位置。没有QA实际通过就不自动强发。当前完整包及其他已授权批次按顶部交付节点推进，相关验收和必要保全／迁移完成即更新实际版本，不再设自行钟点。


<a id="msg-eng024-fixed-result"></a>
## MSG-20261127-ENG-024：固定结果及版本依赖更正

```text
MSG-20261127-ENG-024｜原HOF-20261126-003/r4执行结果｜ENG → PM
回复 MSG-20261127-PM-015；接续ENG023。

五路并行实施及主代理整合已完成本批有限增量，固定ENG014/r2就绪：1076源文件、358构建，实际隔离服务引用index-ySPIiwSr.js。包含真实发起页采集／冻结及当前PDF绑定、双栏参考文献与真图号、引用字段保真、普通动作不预读草稿、A07相同冲突一次选择、问题按ID删除、阅读优先列序／空块减法、图表刷新失败原位重试、GUI／MCP实际空间与hover帮助、发现一次查询及连续50篇题录批次。具体每项实现和未完成范围已写原工程记录，不将七组或原18／8全量宣布通过。

固定包：/Users/boyden/Documents/PaperDesk/archive/engineering/ENG-20261127-014/handoff-r2/eng014-r2-candidate.tar.gz
SHA256：77bf2ff8ac77e50fc4cfc08eaad1a0ab208c4d85f5ebc8208c22d732b38fa72e
工程及原样例／证据／回退：/Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-27-014-product-followup-delivery.md#fixed-candidate-r2
同目录有源码／构建／锁／schema身份、相对ENG013/r3的78条精确差异及patch、自测和实际包成员读回。包内无正式库、用户PDF、凭据或依赖目录。旧ENG013/r3与ENG021包不修改或撤回。

固定r2完整runner六步通过：1700后端、1356网页扩展、33MCP；构建和依赖边界通过。实际18501启动、HTML／引用JS与包内dist逐字节一致，已正常停止释放端口，QA18500／18503环境未动。首轮FAIL原样留存：两项测试还要求旧列序／常驻教程；按现行PD更正并补表头／单元格对齐后整包重跑。业务源码未因这两项更正改动，MCP最终日志为33，早先进度口头32已更正。

新包继承ENG013/r3三档模型，并有I07内存题录批次按ID删除增量，须等相关三档及本批独立QA；原22限定独立PASS保留、受影响增量重验。为只维护一个当前实现，不另做旧协议发布分支，实际8421首批目标由原11/28 16:00更正为纽约2026-11-28 20:00，前提是相关QA通过及新鲜一致恢复点／隔离迁移核验；原11/28 14:00／18:00、11/29 14:00／18:00提测目标与剩余批次保持，已完成有限增量提前交。若真实客户端或缺陷届时阻塞，不强行发布，目标前给具体缺项与下一绝对时刻。

真实Chrome采集→Save→来源落库／刷新重开、实际复制粘贴／RIS文件解析、原生200%／实际拖宽、浏览器偏好／已装扩展及MCP主机仍未由此批独立实测；QA原人工Chrome接管尚未返回，本聊天未抢控制或绕过策略。已存4篇题名只做私有CAS预览／隔离验证，历史来源不猜补，数字PDF Title及作者／年份原样例仍按原任务保留。正式8421只读入口仍index-DW4_sRMj.js，本轮未正式改资料、真实外发、更新客户端、部署、重启或Git。

固定材料已登记原角色通信入口和工程索引，可沿原统一计划接续独立复测；本通知只向PM发送，不代签QA接收或通过。实现缺陷继续直接修复再交固定增量，原18／8／140／52未完项保持打开。
```

状态：先登记后按用户PM持续授权实际发送，工具送达／接收另记。

实际送达：2026-11-28T00:20:02.387581-05:00已按用户PM持续授权，准确eng024-final.txt经send_message_to_thread送达PM，isError=false；工具回执及正文SHA见archive/engineering/ENG-20261127-014/eng024-delivery.json。未替QA签收，不称实际版本已交付。

接收补证：PM实际回复“开发已交出固定候选包”，开始核身份、范围、QA接测状态及20:00条件，compact wait游标与原话见eng024-pm-receipt.json；仅确认接收，不升级QA或发布。


<a id="msg-eng20261128-001-direct-qa"></a>
## MSG-20261128-ENG-001：持续授权扩大及直接提测

用户本轮明确“你发给测试和产品都不需要我来批准”，已更新唯一规则与记忆。本次仅通信及原固定包交接，源码／构建未改，无需重复运行原包测试。

```text
MSG-20261128-ENG-001｜原HOF-20261126-003/r4及HOF-20261127-010/r2｜ENG → QA／PM
回复 ENG024固定结果，接续PM015及原统一计划。

用户现已明确持续授权：发给产品经理和测试／QA的项目消息均直接发送，不再逐条请求批准。AGENTS.md、角色通信入口和唯一个人记忆已同步；本次将已就绪的ENG014/r2直接交QA接测，同一固定包不再等另一份Send或重复提测通知。

请QA核身份后接续原样例独立复测：
固定包 /Users/boyden/Documents/PaperDesk/archive/engineering/ENG-20261127-014/handoff-r2/eng014-r2-candidate.tar.gz
SHA256 77bf2ff8ac77e50fc4cfc08eaad1a0ab208c4d85f5ebc8208c22d732b38fa72e
身份：1076源／358构建，index-ySPIiwSr.js，schema及portable format3；锁与ENG013/r3一致。handoff-r2内含源码／构建清单、锁、schema、78条增量和patch、自测及回退说明。
工程记录 /Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-27-014-product-followup-delivery.md#fixed-candidate-r2

范围包括Source真实发起页整链、双栏参考文献／真图号、Citation字段保真、普通动作不预读草稿、A07相同冲突一次决定、用户问题按消息ID删除、列表／零笔记／附件减法、图表写后刷新失败恢复、实际空间／hover帮助、发现一次查询和连续题录批次。固定开发自测1700后端／1356网页扩展／33MCP及整套runner、构建、实际18501 HTML／JS身份通过；18501已停并释放。首次两项旧断言失败、修正后全量结果及未发送打包稿的元数据更正均留档，不作独立QA通过。

此包包含ENG013/r3三档规则及I07题录批次按ID删除增量；原ENG013／ENG021包不撤回，原22限定独立PASS保留，受影响增量与其余19项按原矩阵验。请特别核来源Save／Download／直接PDF及重开、A07双方输入和新变化、直接收藏及Edit草稿、同名删除／慢回包／批次连续应用、失败Retry实际重读、实际复制粘贴／RIS文件与解析、原生200%及MCP空间。已存4篇题名仅隔离预览，历史来源不猜补，原18／8／140／52其余欠项保持。

QA原Chrome人工接管未返回的边界继续遵守，不抢控制或绕过策略；可执行的非浏览器检查继续，真实客户端／服务／浏览器未验分别NOT_RUN或BLOCKED，未测通不标PASS。发现明确实现缺陷直接回ENG修复再复测，产品冲突才交PM。测试只清理自有扩展记录，保用户真实记录。

实际8421仍原index-DW4_sRMj.js，未正式迁移／部署或更新已装客户端。本包实际版本仍以纽约11/28 20:00相关独立QA通过及新鲜一致恢复点／隔离迁移为条件目标；原计划其他批次不变。通信授权扩大不等于新增真实服务、正式资料改写或Git权限。请QA沿原记录确认接收与具体首轮安排；工具送达不代签收或放行。
```

状态：先登记，再直接发送QA和PM；送达与明确接收分别追加。

MSG-20261128-ENG-001已实际工具送达QA与PM，两方isError=false；准确正文SHA及回执见archive/engineering/ENG-20261127-014/eng20261128-001-delivery.json。无需用户再批准本类项目通信；接收／独立QA／实际版本仍分开记录。


### PM002接续与QA首轮缺陷绑定

已实际收到MSG-20261128-PM-002并原位改为节点；不另发空确认或重新评估排期。已读独立QA首轮#eng014-r2-first-results：A10晚到源、A11数学语义、A12回滚候选，三子代理沿顶部plan直接实施。原A07真实HTTP六项、问题删除／同ID及备份四项等限定PASS保留，真实双浏览器点击与全19项不升级；QA原始证据和包字节不改。


<a id="a10-a12-fixed-candidate-r3"></a>
## A10／A11／A12修复固定r3及节点交付

实际承担角色：架构师兼任开发及整合，三子代理实现；以下均开发自测／开发重放，不代独立QA关闭缺陷。

- **A10**：下载任务只沿用现有有界表中唯一匹配的浏览器请求ID，复用原晚到sourceLaunch／opener绑定；已知可靠来源不暗挂另一请求，保存后仍冻结。同ID、文件夹、重定向、歧义和Save对照保留。3扩展业务文件＋2测试，qa-fixes/source/有精确patch及改前副本；原QA13例11P/2F→开发重放13P/0F，完整扩展151P。原r2扩展21文件不改，实际Chrome不由此通过。
- **A11**：既有Pandoc HTML reader启用原生tex_math_dollars及tex_math_single_backslash；其他原TeX和整行注释保留，opaque／URL字段原样通过；既有多行字面块拒绝仍位于opaque返回之前。2文件，无依赖／缓存／自制生成器增量。53引用专项／含专项86邻接通过；7个QA原样例开发重放通过，原公式AST及fresh／cache／出口一致，raw响应与来源／题录不变。qa-fixes/citation/留精确patch、最终SHA及旧阶段日志。
- **A12**：SQL队列仍在原事务内；内存题录批次与previews仅在commit成功后、原ctx.lock内清理。同步批次准备／注册与删除共用同锁，网络await仍在锁外，避免删后注册旧对象；未新增补偿框架、永久墓碑或字段。拒绝DELETE／提交时FK失败均保原候选及全表，原token无需新查询可继续；成功删除混合候选与晚回包按ID清理。4文件，新增test_delete_request_rollback.py；原红2FAIL及注册交错3P/2F保留，最终专项5P／邻接85P。qa-fixes/deletion/有before、本人patch和命令。原草稿保全独立PASS不更正为曾丢草稿。

### 固定身份与完整检查

- 实际包：archive/engineering/ENG-20261127-014/handoff-r3/eng014-r3-candidate.tar.gz。
- SHA256：`ba759bcbf73bbcc91c7fa2d0609fd1d3df8dd9cc9b36ce24609113e8bfb0be15`。
- 1077源／358构建，入口`/assets/index-ySPIiwSr.js`，schema／portable3，依赖锁不变。源码／构建字典清单、锁、schema及增量patch在同目录，源码清单SHA `852878fcc5e9197a8476a4b7f0d8890bfb70cef9684b22a2dba17b4c7778a43f`；构建清单SHA `1be102b03697ef9fef8fd14cf675a56b833ade7c35207ea672170397630967e9`。
- 相对已收ENG014/r2仅11条文件增量（changes-vs-eng014-r2.json／patch），同时保对ENG013/r3的累计清单；r2及其旧独立结果原样保留，不自动撤回或改成新包通过。
- 固定r3实际完整命令：`PAPERDESK_TEST_PORT=18501 .venv/bin/python scripts/qa/run_qa.py full`，六步全部PASS，1719后端／1361网页扩展／33 MCP；source snapshot一致，执行及构建后源字节未变。报告：archive/engineering/ENG-20261127-014/candidate-r3/archive/qa/runs/20261128-004528-718340-full/RESULT.md。
- 新包独立Vite构建通过；实际包每个成员、类型与SHA已读回，无数据／用户PDF／凭据／依赖／缓存。前端构建与r2的比较以build-manifest为准，不借此代浏览器实测。根app/dist和已装扩展／MCP均未动。
- 主代理在新固定r3另复制原QA脚本，只调整输入／输出路径及报告身份，未改原QA文件；source13P、原生Math AST保持、fresh／cache／export一致、失败删除后全表及原token可用，均通过。精确适配与原脚本SHA见qa-fixes/replays/candidate-r3/provenance.json和result.json；此为开发重放，不是第二次独立QA。

### 当前节点、保全及回退

ENG已完成三项修复与固定自测，下一节点是QA核新身份后按A10／A11／A12原失败及受影响邻接复测。原A07实际HTTP、同ID保存／问题删除、批次及其他限定独立PASS保留原范围；真实Chrome、实际粘贴／RIS GUI、原生200%、已装客户端和完整三档19项仍按原未验／受阻，不因本次通过升级。Chrome人工接管未归还，未调用CUA或其他浏览器绕行。

未正式改库、题名、PDF或草稿，未真实提供方请求、安装、部署、重启或Git。本轮代码及证据仅在开发树／隔离候选；按本人patch精准回退，原已收包不可变，不回滚共享整树。实际版本仍须相关范围QA、必要保全／隔离迁移／回退验证完成后更新同一候选及配套客户端，再由QA核实际版本、PM核原问题；不设新的钟点或30分钟回复期限。30天产品保留期与后台周期／超时不变。


<a id="msg-eng20261128-002-r3"></a>
## MSG-20261128-ENG-002：修复增量交QA／PM

```text
MSG-20261128-ENG-002｜原HOF-20261126-003/r4及HOF-20261127-010/r2｜ENG → QA／PM
接续 MSG-20261128-QA-002、MSG-20261128-PM-002；原A10／A11／A12实现缺陷。

三项已沿原记录、原样例完成并行修复、自测并冻结ENG014/r3，不重评全计划：
A10：仅复用现有唯一浏览器请求关联，晚到可靠来源能补进未发送下载任务；保原ID／文件夹、首个可靠源、歧义不猜和保存后冻结。
A11：现有Pandoc原生数学扩展保公式节点，原转义／注释保留；不透明字段原样，既有多行字面块失败保护保留，无新解析器或依赖。
A12：内存批次／preview仅在SQL成功提交后、原锁内清理；同步准备／注册与删除串行，provider await仍在锁外。DELETE或commit失败保原候选、全表及输入，原token无需再查询可用；成功删除／迟到返回仍按ID清理。原QA草稿保全PASS不改成曾丢草稿。

固定包：/Users/boyden/Documents/PaperDesk/archive/engineering/ENG-20261127-014/handoff-r3/eng014-r3-candidate.tar.gz
SHA256：ba759bcbf73bbcc91c7fa2d0609fd1d3df8dd9cc9b36ce24609113e8bfb0be15
1077源／358构建，schema／portable3、依赖锁不变。相对已收r2仅11文件增量，精确清单及patch为handoff-r3/changes-vs-eng014-r2.json及.patch；保对ENG013/r3累计清单。358前端构建文件与r2全部字节相同（index-ySPIiwSr.js），不据此新增GUI通过。
工程记录：/Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-27-014-product-followup-delivery.md#a10-a12-fixed-candidate-r3

固定r3完整runner六步PASS：1719后端／1361网页扩展／33MCP，snapshot一致且执行／构建后源未变，实际包每个成员已读回。主代理复制QA原失败脚本到本人证据目录，只适配输入输出路径／报告身份：来源13P，原生Math AST保持且fresh／cache／export一致，删除失败DB／候选保留且原token可应用；原QA文件未改。原红证据和阶段记录保留，这些是开发重放，不代独立QA。

当前节点：ENG修复固定包已交→请QA核新身份后复用A10／A11／A12原失败及受影响邻接复测，给实际结果与具体剩余。原r2及ENG013／ENG021不撤回，A07真实HTTP、问题删除及其他有效限定结果保原范围，只重核受影响部分。QA003拟开发简版无需等待另发，我已从原共享证据直接实施；无需为本修复重复取得用户批准。

相关范围验收与必要保全／迁移完成后，ENG按已有授权更新实际8421和配套客户端，QA核实际版，PM核原用户问题。按节点满足即推进，不再设候选／首轮／发布钟点或收到后30分钟；30天保留期、后台周期与请求超时不变。

实际8421与已装客户端未更新、未正式改库或真实提供方请求、未Git。自有18501 fixture已退出释放，QA18500／18503及人工Chrome接管边界未动。真实Chrome／粘贴／RIS GUI／原生200%／已装客户端及三档19项欠验仍保留，未测通不写通过，三项缺陷由QA据新证据决定关闭。实现问题直接交ENG修复复测，产品冲突才回PM。
```

状态：先登记后直接发送，工具送达与QA明确接收分别记录。

MSG-20261128-ENG-002已实际工具送达QA及PM，两方isError=false；正文SHA／实际时间及回执见archive/engineering/ENG-20261127-014/eng20261128-002-delivery.json。当前节点为QA核新身份并独立复测，不代签收、不关闭A10／A11／A12、不称已部署。

接收补证：QA已实际确认“已收到ENG014/r3”，正在核包及11处差异并行复测原失败样例；compact游标与原话见eng20261128-002-qa-receipt.json。仅确认接收／在测，未升级为独立通过或发布。


<a id="pm004-release-readiness-plan"></a>
## PM004接续：同候选客户端、环境与迁移就绪plan

已读QA005／#eng014-r3-retest-results：A10／A11／A12在固定r3的41限定检查通过，原受控缺陷范围已复测；真实用户流程、三档19项及实际版未放行。本节点只准备同一ba759bcb…候选，不改源码／依赖／构建、正式资料或已装客户端，不另开排期评估。

1. **客户端材料（mcp_setup_backend_tests）**：从同一r3清单核extension／MCP全部源字节、manifest／锁／运行依赖和实际入口，交可直接用于QA／后续切换的精确路径与身份及最小启动指引；不额外复制一套运行别名、不新装扩展／MCP或编辑浏览器配置，不把SDK自测当实际宿主通过。
2. **同候选隔离迁移／回退（a01_recovery_review）**：复用ENG013已实际还原核验的服务器保全点，在新的ENG014私有隔离副本用当前r3执行迁移、启动清理及内容／来源／稳定ID／PDF等哈希核对，再从原点独立还原核全表／全文件。旧保全点和候选保持不可变。此为本候选演练，不是假称当下正式库快照；真正切换前仍需那时的新鲜一致恢复点。
3. **主代理整合**：核上述输出与1077源／358构建／schema／锁，更新原工程与唯一状态事实；整理当前环境归属及缺项。18500／18503仍为QA旧ENG021人工接管环境，不重配或替换；Chrome控制未归还，不调用CUA、原生、CDP或改配置绕行。
4. **下一节点**：向PM交实际就绪材料、可复用证据、确切环境缺项与补齐责任；QA结果仍只发PM，由PM协调。QA在合法环境继续原矩阵，相关验收及必要新鲜保全／隔离迁移完成后，ENG更新同一候选实际8421及配套客户端，再核实际版本。没有新的钟点期限或回复期限。

正式库／用户浏览器／客户端本地逻辑还原、真实提供方、当前运行版及发布不由本次准备升级为通过。已实际核验的41和原22等限定结果保留各自归属，不再重复跑无变化整套测试。


### 准备中发现的当前协议说明缺口

只读核实r3中backend/integrations/mcp/reads.py的get_status仍宣称request_id为“8-128 characters”，但同包catalog及实际校验已是r1.<13位Unix毫秒>.<32位小写hex>的30天有界请求。这是原三档全部正式接口说明必须一致的有限遗漏，不是扩展业务范围。实施前补plan：仅修该能力说明并加实际get_status契约回归，保校验／字段／时限和其他行为不变；独占交mcp_setup_backend_tests，已收r3不改，另交固定增量，旧41限定结果保原范围。同候选客户端及最终隔离演练绑定这个最终固定增量，不把旧宿主当前能连通当新包已切换。


<a id="pm004-release-readiness-results"></a>
## PM004结果：同候选客户端、运行链与隔离迁移材料

已完整核读独立QA005：r3 A10／A11／A12原失败及相邻41限定检查PASS，非整版／19项／GUI放行。旧41、原ENG013的22及其他有效结果保留各自候选与范围。根继续当前准备节点，没有新日历期限或空确认。

### 发现并修正的有限说明遗漏及固定r4

准备时发现get_status仍给“8-128”旧请求键说明；仅backend/integrations/mcp/reads.py的该说明修正，tests/backend/test_mcp_reads.py补read／organize两项契约回归（46相关PASS），不改字段、请求校验、30天期限或业务行为。旧r3不修改／撤回。r3→r4全1077文件逐字节对比，**仅上述2文件**变化，源差异和patch见handoff-r4/changes-vs-eng014-r3.*。

- 固定包：archive/engineering/ENG-20261127-014/handoff-r4/eng014-r4-candidate.tar.gz。
- SHA256：`f36e6bcd532144492c56a29cf3625162967c7d8b49557eb8dc12add37517da2f`；1077源／358构建，仍index-ySPIiwSr.js，schema／portable3和依赖锁不变。
- 标准完整runner六步PASS：1721后端／1361网页扩展／33 MCP，实际源snapshot一致且执行／构建后未变；候选r4/archive/qa/runs/20261128-010834-403793-full/RESULT.md（实际路径前缀archive/engineering/ENG-20261127-014/candidate-r4）。独立Vite构建通过，包每个声明成员／类型／SHA已读回。
- canonical源码清单SHA `ad54818a0afcd88012fdeaa1d7726ba8acb2eef8ce906f548efe35adf48b04c8`；内部带size的候选清单SHA f584cdce32b91e24401fc65efbe7cfa1a9fcc91fcb4f7f6ca2f0aa9cecbd16d1，全部路径／源字节一一对应。release-readiness/final-binding.json把最终包、两清单、客户端44文件、数据演练及运行探针绑定；不是新schema或第二条运行路径。

### 客户端材料与实际隔离运行

mcp_setup_backend_tests核21扩展＋23MCP共44文件、48本机引用／14锁定依赖及Node／ESM入口，root又从最终r4 tar逐个读回这44文件；与r3全部同字节。当前唯一交付目录为candidate-r4/app/extension及candidate-r4/app/mcp/server.mjs，使用同一包。release-readiness/clients/的manifest／result／README给实际路径和占位密钥配置；before-r4、before-root-runtime仅当时证据，不是运行别名。根未更新Chrome已装路径app/extension或当前MCP配置／app/mcp客户端。

根实际在18501用同r4启动新空隔离库，PID27821；真实HTML／JS与固定dist匹配。官方SDK通过同包server.mjs stdio连接真实Python后端，initialize→tools/list→get_status成功，build stamp=local-f8abef1ca1bf7219与冻结后端逐字节摘要一致，报告正确r1请求说明、720小时制品保留及无旧360／480侧栏上限（JSON schema保正常安全整数界限）。实际协议2026-07-28、32个可用工具；这32是工具数，33是自动MCP测试数，二者不混计。证据release-readiness/mcp-runtime-result.json、runtime-r4-expected.json和日志。此为开发隔离运行链，不是用户实际宿主验收。

探针首两次失败均为本人夹具读取错误：先读错嵌套patch.properties，再错误期待整数schema无原生MAX_SAFE_INTEGER上界；已保first／second脚本、日志和correction.json，修夹具后同包通过，不列产品FAIL。三次自制连接均在finally撤销，最终后台／边车退出、18501核释放，零真实扩展测试记录；runtime-data-r4全部700／600，未把临时配对写用户宿主。

### 同r4旧保全点隔离迁移及独立还原

a01_recovery_review只用ENG013已验证旧preserved点，在release-readiness/data-rehearsal私有副本实际加载冻结r4：initialize及sweep前后24用户表哈希、1179资源／配置哈希、1225对稳定编号ID映射、47条未知删除时点全部保持；清理0／0／0。另从原点独立还原43表／1189文件／8,641,663,351字节并逐项校验，旧ENG012/r3在另Python进程实际初始化后43表仍一致，避免模块缓存冒充旧版。0出站尝试，无服务／浏览器／正式数据操作。最终attempt-2/result.json SHA 6b03c524e350ac5f6089c375829cfc5649fcaddf88b62e49f683f0572b85b9f3，脚本／命令／README及摘要同目录。

首轮演练把sqlite3.Row与tuple集合直接比较导致夹具FAIL，原日志／结果留存；规范化诊断确认1225映射无缺失／新增，第二轮重新从原点克隆通过，未改应用消错。此是**旧保全点的当前候选演练**，不代表此时正式库的新鲜快照，也不是实际服务回退或客户端逻辑还原通过。真正切换前仍需按届时正式资料创建并验证一致恢复点，绝不拿旧点覆盖新输入。

### 当前环境缺项、责任与下一节点

- 现有QA18500/PID40749只读实查仍原ENG021 HTML／旧隔离数据，18503发布商夹具可读，见existing-qa-environment-readback.json；未替换二者，不把旧人工步骤算r4。**QA负责在现有人工步骤完成、用户归还Chrome后协调切换测试环境及加载同包客户端，PM向用户说明当前步骤。** 未归还期间无CUA／原生／CDP／改配置绕行；合法非浏览器矩阵继续。
- 当前宿主仅做get_status只读诊断；本机配置明确指向app/mcp/server.mjs、origin8421，未编辑配置。宿主可见目录仍有360／480旧上限，状态返回旧8-128／24h及local-5c5ec6a93be93022，说明尚未更新为候选协议；此是旧环境身份，不报作r4新故障。原诊断及过滤掉密钥的配置证据在current-host-status.json／current-host-config-redacted.json。**新候选实际宿主加载／浏览器prefs逻辑恢复仍由QA实测，不以隔离SDK通过代替。**
- QA下一节点：核r4两文件增量及说明契约，复用未变字节对应的r3 41限定证据，继续原完整矩阵；新包不自动继承通过。复制粘贴／RIS真实落盘及目标工具、原生200%／拖宽、Chrome端到端、完整19项仍BLOCKED／NOT_RUN。
- ENG下一节点：相关QA及环境条件满足后，取当时新鲜一致点并按适用证据验证迁移／回退，使用通过的同一候选更新实际8421和配套客户端，保输入／阅读状态再核页面身份。QA核实际版、PM核原用户问题。此轮未部署、未正式资料写入、未Git或真实提供方请求。结果仅更新原记录；QA结果仍只送PM，由PM协调，不新起全量评估。


<a id="msg-eng20261128-003-readiness"></a>
## MSG-20261128-ENG-003：实际就绪结果与剩余环境

```text
MSG-20261128-ENG-003｜原HOF-20261126-003/r4、HOF-20261127-010/r2｜ENG → PM／QA
回复 MSG-20261128-PM-004，接续QA005／ENG002，按交付节点推进。

已接收r3三项原缺陷在41限定检查中的独立通过，原scope保留；没有把完整流程、19项或用户实际版写成放行。本节点已交以下实际材料：

1. 同候选客户端21扩展＋23MCP文件和14锁定依赖、Node／ESM入口核完；44个客户端文件与r3完全同字节，并已从最终包逐个读回。实际入口和最小配置样例：release-readiness/clients/{README.md,result.json,manifest.json}，无真实密钥。
2. 准备中查到get_status仍写8-128旧请求说明，与既有r1校验冲突。仅修这条说明及补2契约回归，另交r4；相对r3恰2文件（reads.py、test_mcp_reads.py），请求实现／字段／期限、前端及客户端字节均未改。原已收r3不撤回、原41不作废，也不自动重标成r4新通过。
3. 同r4在18501实际启动空隔离库，HTML／JS字节匹配；官方SDK→同包MCP边车→真实后端完成initialize／tools/list／get_status，build local-f8abef1ca1bf7219与冻结源码摘要一致，正确r1说明、720小时及无旧360／480上限。自制配对3个均撤销、18501已停释放，未改用户宿主／浏览器。证据release-readiness/mcp-runtime-result.json和cleanup.json；这不是实际宿主验收。
4. 同r4用已验证旧保全点的私有副本实际initialize＋sweep：24用户表、1179资源配置、1225稳定ID映射、47未知删除时点保留。独立另副本还原43表／1189文件／8,641,663,351字节逐项核对；旧ENG012/r3另进程初始化后43表仍符。证据release-readiness/data-rehearsal/attempt-2/result.json（SHA6b03c524e350ac5f6089c375829cfc5649fcaddf88b62e49f683f0572b85b9f3）。旧点演练不冒充当前正式库新鲜快照；切换前仍由ENG取当时一致恢复点并验证。首轮Row／tuple夹具失败和探针schema读取错误均保留更正，不列产品FAIL。

最终固定包：/Users/boyden/Documents/PaperDesk/archive/engineering/ENG-20261127-014/handoff-r4/eng014-r4-candidate.tar.gz
SHA256：f36e6bcd532144492c56a29cf3625162967c7d8b49557eb8dc12add37517da2f
1077源／358构建，index-ySPIiwSr.js，schema／portable3及锁不变。完整runner六步PASS：1721后端／1361网页扩展／33MCP；源执行／构建后未变，每个包成员已实际读回。r3→r4精确2文件清单／patch在handoff-r4/changes-vs-eng014-r3.*；完整绑定release-readiness/final-binding.json。
工程结果与原证据入口：/Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-27-014-product-followup-delivery.md#pm004-release-readiness-results

当前环境缺项已具体核明：QA18500/PID40749及18503仍是原ENG021人工环境，HTTP身份仍符，未替换为r4；当前宿主配置仍指app/mcp/server.mjs、8421，目录仍旧360／480，状态旧8-128／24h；未做客户端切换。QA请按PM004说明现有Chrome人工步骤，在用户归还控制后再安全切换同包环境／加载客户端并继续原矩阵；未归还期间其他合法检查继续，不能拿旧环境当r4或绕行浏览器限制。

下一节点：QA核r4两文件有限增量、复用已验证未变字节的r3证据，继续真实Source保存落库、复制粘贴／RIS实际文件／目标工具、200%／拖宽、prefs逻辑恢复、实际MCP宿主及完整19项；缺项不标PASS。相关验收及必要新鲜保全／迁移完成后，ENG按已有授权更新同一包的实际8421和配套客户端，QA核实际版、PM核原问题。不新设钟点，不改30天规则／后台周期／请求超时。

本通知是ENG交付就绪材料；QA复测结果仍按用户最新要求只送PM，由PM协调。此次未正式资料改写、未真实提供方请求、未部署／重启8421或Git；没有更新当前Chrome／MCP宿主。
```

先登记后按持续授权直接发送，送达／明确接收分别记账，不代放行。

MSG-20261128-ENG-003已按持续授权实际工具送PM和QA，两方isError=false；准确正文SHA及实际回执见archive/engineering/ENG-20261127-014/eng20261128-003-delivery.json。此为ENG材料交付，不改QA结果仅送PM的路由；未代QA核新包或放行。

接收补证：PM与QA已各自实际确认收到r4；QA正在独立核两文件增量及说明与实际校验，结果只送PM。游标、原话及边界见eng20261128-003-receipts.json，不代核包完成或发布。


<a id="chrome-resumed-r4"></a>
## 用户归还Chrome：实际验收与自动交付接续plan

用户本轮直接明确现在可以用Chrome，覆盖此前人工等待；不修改原历史事实。QA独占Chrome继续真实操作，ENG并行准备切换且直接修实际缺陷，相关验收后自动部署同包并做实际浏览器验证。未通过不发布、不冒报。正式恢复点在切换前按当时状态建立；先核旧服务／数据目录／文件与未保存输入，备份并实际还原校验，再隔离迁移核身份／内容／资源，最后统一后端／前端／客户端；Git及真实提供方不由此扩大。独立QA与开发验证分记，源码／构建变更须新候选。

```text
MSG-20261128-ENG-004｜ENG → QA／PM｜r4真实操作恢复
接续QA007、ENG003及原HOF003-r4／HOF010-r2。

用户刚在本ENG聊天明确：“现在可以用Chrome了，继续让QA把r4剩下的真实操作测完，发现问题直接修，做好测试和工作记录；相关验收通过后自动部署到8421，确认浏览器能正常使用，没测通的别当成通过。”

这是用户本轮直接归还Chrome控制并要求QA继续，不再等待原PM008的Send。请QA在自己的浏览器活动中结束原人工等待，先核实际当前状态，安全切换并核r4同包后端／前端／扩展身份，再继续真实操作；Chrome由QA独占，本ENG不并行操作浏览器。

固定r4包SHA f36e6bcd532144492c56a29cf3625162967c7d8b49557eb8dc12add37517da2f；原材料：/Users/boyden/Documents/PaperDesk/archive/engineering/ENG-20261127-014/handoff-r4/。同包客户端目录candidate-r4/app/extension和candidate-r4/app/mcp，实际步骤／身份见release-readiness/clients/。18500／18503原ENG021旧环境先保证据再按既定QA流程切换，不能把旧页面当r4。

接续原未验矩阵，重点真实Chrome来源Save／Download→请求／库／当前PDF绑定→重开，引用区复制后实际粘贴核内容、RIS取得文件并解析、200%／侧栏拖宽与拖回、草稿／保存重开／来源、偏好在线离线迁移及恢复、实际客户端／MCP宿主、三档19项相关剩余。r4原5限定、r3原41／5及ENG013原22证据保适用范围，不重复计算，不以模拟或接口成功代真实操作。仅使用自制隔离数据；外部提供方请求仍沿原授权，未获授权的不真实外发，不因此阻塞其他检查。

实际失败立即写原QA记录并按最新路由只发PM；本ENG同时读取共享原证据直接修复，不等空回执或重评需求。修复交新固定增量、QA复测，未测通保持FAIL／BLOCKED／NOT_RUN。每轮清理自有扩展测试记录，保用户真实记录和输入。

相关验收通过后，本ENG按用户既有及本轮明确授权，取得当时新鲜一致恢复点、验证保全／迁移，自动更新同一通过候选到8421及配套客户端，再由QA核实际浏览器版本、PM核原问题；不再询问同范围部署批准，不自行规定钟点。请先确认实际已恢复Chrome并开始当前身份核验；结果仍只发PM。
```

先登记后按本轮明确授权送QA／PM，送达及实际恢复分开记。

ENG004已实际工具送QA与PM，两方isError=false；准确回执：archive/engineering/ENG-20261127-014/eng20261128-004-delivery.json。通知成功不代替实际恢复或验收。Chrome由QA独占；ENG已并行委派两位子代理只读核新鲜保全／切换与客户端步骤，未操作正式运行目录。

实际接续：QA已核本轮用户原话并恢复Chrome控制，原人工页已关闭；当前正保全旧自制库并将18500串行切r4（记录gui-runtime-process.json为PID36505），实际前端身份和操作仍由QA继续核，不提前标通过。r4前5项有限独立PASS的范围按QA原记录保留，41项旧证据不重计。ENG只读核正式8421仍PID69029／app/data，首页摘要a6b082f70393…，未重启或更换；新鲜保全／迁移及客户端切换准备与QA并行。

发布差异预检：1077声明源码逐一与根app比较，除20项扩展／MCP文件缺失或字节不同外，后端／网页源码等均同r4；这些客户端原未在开发期覆盖正式安装路径。原始清单release-readiness/root-source-vs-r4-before-release.json。后续只按明确文件更新客户端并重启匹配后端、替换冻结dist，仍在切换前重核全部源码，发现额外并行差异就停该切换，不能无差别覆盖共享工作区。根目录只读核到的额外3项是.DS_Store，不是运行回退路径。

切换准备已实际执行staging工具，仅在archive预置358构建／44客户端；重核1077固定源码和1033项根非客户端源码相同，正式目录／服务／浏览器均未动。结果current-cutover-preflight/staged-release/result.json。首轮工具误从candidate根读取build-manifest而非handoff路径，加载前即失败，修正路径后重跑成功；属工程工具错误，不算应用FAIL，不生成QA放行。客户端预检已明确同正式目录逐文件原子替换、依赖不动、同扩展ID重载及宿主目录重发现；宿主重连机制尚未执行，不用本机SDK冒充实际宿主。

回退边界更正：只在旧保全点另副本验证旧ENG012正常，不表示可在r4升级库启动旧版。数据子代理从旧代码确认其会重新创建short_id／旧映射并重新分号，禁止旧代码直接服务新模型。若切换失败，停写且确认无新业务写时，只能恢复本次新鲜一致点配套旧代码／静态／客户端；如已产生新写，先完整保全新状态并停止自动覆盖恢复。真实未存输入、客户端state及恢复仍必须各自核验。此次追加档案首轮Python stdin编码失败、未写文件，改apply_patch完成，不列应用问题。

本聊天以架构师兼任开发完成该发布准备；两位子代理并行成果已核读，非独立QA。新鲜恢复工具实际在旧点的私有夹具副本跑完capture→全文件独立还原→旧版独立进程→r4独立进程初始化／清扫：43表、24成果表、1192文件动态核对，3个自制草稿中2非空value在revision升级后完全保留、1空稿按现行规则移除。真实源码／SQLite／文件执行，只有停写OS检查由夹具替代；没有触及正式点／8421。证据current-cutover-preflight/review-result.json（SHA585f5a158be75f08eb19ec9085d80f75714febc9900f220d510f0e7e0e3fdd5d），工具prepare_fresh_recovery.py（SHAb5727b1a0310d142306d413e4f642b61baeef961f6bad7db8b618d7764c3c7d5）、fixture-rehearsal/及精确调用cutover-preflight.md。工具没有应用级全库维护锁；实际切换需保持客户端暂停，正式初始化前再次核源数据／资源／配置／草稿哈希一致，不能用夹具的PASS代真实停写、新鲜恢复点或部署完成。

已直接读取独立QA008结果和chrome-first-results.json：本轮3限定真实Chrome流程PASS（普通笔记保存／同ID修改／刷新重开，缓存自制BibTeX复制→真实粘贴→独立解析／公式保真，右栏360→620并刷新／拖回且第2页保留），没有新增确定实现FAIL，不为了“有修复”修改已通过代码。5项非GUI和旧41／5仍保原范围，不能加总成完整19项通过。QA008已实际送PM；根通过共享原证据接续，未要求QA违反只发PM的路由。

新缺项已具体化：GUI上传缺ChatGPT扩展文件URL权限；RIS同源200但未取得真实文件，原因未定；原生200%／窄窗、实际扩展／Source全链、用户MCP宿主及偏好恢复等未验。QA现准备Chrome新人工配置步骤，不能继续写“旧控制尚未归还”。准确步骤及候选路径以archive/qa/runs/20261128-eng014-r4/manual-r4-client-step.txt为准；测试只配18500，正式8421扩展保持。相关验收尚未通过，当前没有自动部署或实际正式恢复；已准备材料保留待节点满足即执行，不重新询问同范围部署授权。

QA本轮已完成并在最终答复明确交还Chrome，等待用户手动开启文件URL权限、在临时配置加载同包测试扩展并只配18500后回复继续。原QA阅读页和设置页按其交接保留；根未操作Chrome、剪贴板、用户宿主／正式安装目录，未产生扩展测试记录或新监听端口。工程档案／索引／唯一状态表已同步3限定PASS及剩余受阻，diff检查通过；没有把下载200、无效200%／窄窗操作、staging或夹具演练改记通过。下一节点负责人为用户补本次Chrome设置→QA原矩阵续验→ENG修实际缺陷并交增量→相关QA及新鲜保全迁移满足后自动部署8421并核实际浏览器。未获得相关放行前保留正式旧版，不重复要求部署批准。

<a id="pm011-resume"></a>
## PM011接续：配置完成后的真实验收及自动发布plan

已实际接收PM011，并从PM聊天最新用户Send核原通知获批准；PM原记录保用户“文件权限和r4测试扩展都配置好了”的原话。配置完成声明与实际客户端身份分开，QA已在新一轮接续，不沿用历史人工等待。根继续兼任开发，读取QA共享证据直接处理实现问题；原r4及有限PASS不撤回，源码若变另交固定增量。QA独占浏览器，根不并行操纵；旧scope实际Chrome与当前IAB证据分别记录。

节点仍为QA补原剩余真实流程→ENG修真实缺陷／固定增量→QA复测→新鲜一致恢复点及隔离迁移→自动更新8421及配套客户端→核用户实际浏览器。已备358构建／44客户端staging和带非空草稿的恢复工具夹具验证，未把这些当新鲜正式点。正式库／客户端／8421在相关放行前不切换，不重复询问同范围部署许可。

```text
MSG-20261128-ENG-005｜ENG → PM
回复MSG-20261128-PM-011，接续原ENG014/r4及HOF003-r4／HOF010-r2。
已恢复工程接手；已核QA新轮正在运行，直接读其原共享证据修实现问题，不让QA停测等回执，不重复整轮评估。Chrome与IAB、配置声明与实际加载、旧PASS与本轮新结果仍分列。
发布准备已具体可执行：358构建及44客户端在archive预置，1077源码／锁及1033根非客户端源码核同r4；新鲜保全工具在私有副本实际捕获、独立还原并分进程验证旧版／r4，2个非空草稿值保留。材料在原ENG014的release-readiness/current-cutover-preflight/；这是工程夹具，不是正式新鲜点或独立QA。
已纠正旧部署回退假设：旧ENG012不能在r4新模型上启动，会反建短号。实际切换要保持客户端暂停，新鲜全点实际验证后再迁移；失败时只有确认无新业务写才恢复该次完整点及匹配旧代码／客户端，有新写先保全且不自动覆盖。
下一节点按原计划：QA剩余真实操作及受影响复测→本ENG取当时新鲜恢复点并验证迁移→自动部署同一通过包到8421及配套客户端→QA实际浏览器／PM原问题核验。具体受阻如实保留，不设钟点、不重复要部署批准。当前未部署、未正式资料改写、未真实提供方请求或Git；原工程记录已接续：docs/engineering/2026-11-27-014-product-followup-delivery.md#pm011-resume。
```

ENG005已按持续授权实际工具送PM，isError=false，正文SHA和送达观测见eng20261128-005-delivery.json。当前再次只读核根源码／固定包身份不变、正式dist仍匹配ENG012/r3，旧1048源／360构建及三锁逐一核验完成（current-cutover-preflight/old-release-code-readback.json）；不是正式恢复或回退已执行。

```text
MSG-20261128-ENG-006｜ENG → QA
接续PM010／PM011及原ENG014/r4。工程已恢复接手，IAB的实际文件和恢复证据已读，保其范围；原固定包不撤回，也不等工程空回执停测。
用户本轮已确认配置完成。请继续核实际受控Chrome配置里的r4加载及18500连接；若与确认不符，记录具体配置／客户端身份或能力差异，不重复泛问同一“是否配置好了”。剩余Source可沿原18503/article自制样例实际Save／Download→请求→当前PDF来源→重开；若确实只能用户点击，按既有takeover交接这几步实际操作即可，保配置、其他资料和测试证据，不绕内部管理页策略。人工配置完成本身不记Source通过。
本ENG从原共享记录直接修真实实现缺陷；QA结果仍只送PM。相关独立范围及必要新鲜保全／迁移满足后，自动8421及实际用户版验证，未通不当通过。
```

ENG006已实际工具送QA，isError=false，原回执eng20261128-006-delivery.json；这仅提供原自制场景的合法接续，不变更QA独立结论或绕浏览器限制。已读本轮新增IAB实际文件证据：actual-iab-ris-parse.json记录148字节RIS、两作者／DOI／特殊字符独立解析正确，保自制缓存／IAB范围。iab-backup-oracle与iab-final-checkpoint已实际核源→下载ZIP→18502目标恢复→重开／重复应用：28便携表、两篇两笔记、两来源和两引用缓存及两PDF哈希一致，13个oracle检查仅支撑该GUI链，不另算13条完整任务。空附件／AI／翻译表不冒称有内容的恢复场景已覆盖；Chrome、真实提供方、目标引用工具、偏好及19项仍按QA剩余记录。当前没有新增确定实现缺陷，不额外改源码或重跑全套制造新包。

QA009已原位交PM并实送，新增IAB五限定PASS／零新增确定实现FAIL；已核qa/r4原报告及文件证据，不以13个支持oracle当13条GUI任务。QA后续实际生成测试码并调用requestUserTakeover("other")（call_1afab74ce60c422db002b58a9b7e4f67完成），只交接同窗已加载Importer Pair18500→18503/article自制下载Save，未要求用户重复泛改配置。根已在本聊天提供同一具体步骤的完成回报入口，可直接收到用户确认并通知QA接续，减少经PM再次Send唤起工程的回合。人工状态不冒记Source通过；根等待用户完成或取消，不操作任何浏览器，也不部署／正式迁移。

<a id="a13-network-error-plan"></a>
## A13真实断线漏译：有限修复plan

已接收PM014，按原授权兼任开发直接修复QA-20261126-001/A13（PD-GEN-002）。原QA真实停服已证明保存／继续输入／关闭失败保输入／重连同ID功能保全，只改网络错误呈现及同错中英切换，不改变CAS、写入、草稿、Retry或退出策略。r4原包与已有独立证据保持。

1. 核共享apiErrorMessage与NoteEditor：只识别当前浏览器网络错误的明确文本，显示简短中英提示；保原始错误作为状态、渲染时按当前语言转换，避免先存译文后切语言卡住。未知错误／服务返回字段／用户正文不批量替换，不新增错误框架。
2. 两位子代理并行：一位负责共享错误格式化及编辑器最小实现／单个本地化条目，一位独立写实际组件／控制器回归并先留r4红证据。测试覆盖同一错误中英双向／跨标签更新、零语言切换执行请求、继续输入B／失败关闭／Retry／同ID保存重开；Abort与HTTP／冲突错误不被网络提示吞掉。根负责整合、档案、固定r5及对QA的交付。
3. 仅在隔离冻结目录构建，根dist／实际客户端／8421不动；执行受影响测试、网页相关回归与构建，后端／schema／锁不变逐字节核对后复用原范围，不把复用写成新执行。交r5精确差异、源码／锁／构建身份、自测与回退给QA，复用原真实18502停服链；未实测保持未验。
4. Source与A13分开：沿PM及QA已取证的实际Importer地址／保存结果实例定位，不再要求泛重配。当前没有可验证测试连接或自制PDF入库，不猜归因或改正式资料；相关验收及新鲜保全迁移满足后仍自动8421，实际用户版另核。

<a id="a13-fixed-r5"></a>
## A13实施、自测及固定r5

两代理已分别完成并停改，根核精确差异并冻结／测试／构建／读包；属于开发自测，不代独立QA。实现仅3文件：apiErrorMessage精确识别3个浏览器fetch错误原文，统一“网络连接失败，请重试。”及一条英文；保Abort／带HTTP状态对象／未知诊断的原规则。NoteEditor保原始error至渲染再投射当前语言，错误状态内现有两条图片校验也留canonical字符串，冲突重复提示按当前语言比较。autosave／CAS／Retry／退出／数据及来源均未改。新增实际组件测试note-network-error.test.mjs，未另造控制器或持久化。

- 红证据：固定r4实际formatter中英2FAIL保留（a13/tests/r4-network-baseline.json）。专项5PASS；含专项的笔记邻接57PASS，不能写成62；实现代理另57邻接保其日志，不累计新任务数。
- 根在candidate-r5/app实际执行`node --test --test-reporter=spec tests/web/*.test.mjs tests/extension/*.test.mjs`：1366PASS／0FAIL；随后同目录`npm run build`成功，只有原大chunk提示。logs为candidate-r5/web-all.log、release-build.log。未运行浏览器，不借此关闭A13。
- 定向组件覆盖同一真实Error／原始字符串、两种初始语言双向切换、既有storage listener触发父语言订阅、切换零额外请求、初载Error保留、离线最新B／失败关闭／Retry一次PATCH同ID／重新挂载编辑器重开；实际停服仍等QA。原controller／draft store真实实现参与、网络为隔离替身，层级不混。
- 固定包：archive/engineering/ENG-20261127-014/handoff-r5/eng014-r5-candidate.tar.gz，SHA256 `67a1ba8fe0ab248c98cf45317d05cc25302d34b1b8e4479e31c64ad38c918606`；1078源／358构建，入口`/assets/index-Cjq6Em-F.js`。与r4精确4路径（3实现＋1测试），源执行／构建后未变，tar全部成员／类型／字节读回，无数据／凭据／依赖。
- 后端／schema／全部44客户端／3锁与r4逐字节一致；旧1721后端及33MCP仅复用对应工程执行，未重跑，独立QA旧范围由QA决定。schema及portable3，后端stamp仍local-f8abef1ca1bf7219。清单／增量patch／锁／复用依据／自测在handoff-r5，before与组件证据在a13/。
- 回退为这3文件改前副本及原r4固定源码；不重置共享整树。未正式数据／真实提供方／根dist／已装客户端／服务／Git操作。原r4包和Source现场保留；真实Importer地址已由PM收口询问，不重复泛配对。r5同样继承相关QA及新鲜一致保全迁移后自动实际8421的门槛。

```text
MSG-20261128-ENG-007｜ENG → QA／PM｜A13固定r5提测
回复PM014，接QA010及原ENG014任务。
A13已修：明确浏览器fetch失败显示当前中英，NoteEditor保原始error、渲染时译，同一错误随语言切换；未改autosave／CAS／Retry／退出、笔记ID、来源或资料。精确3个实现文件＋1个组件测试，未加新框架。
固定包 /Users/boyden/Documents/PaperDesk/archive/engineering/ENG-20261127-014/handoff-r5/eng014-r5-candidate.tar.gz
SHA256 67a1ba8fe0ab248c98cf45317d05cc25302d34b1b8e4479e31c64ad38c918606；1078源／358构建，/assets/index-Cjq6Em-F.js。与已收r4精确4路径，后端／schema3／portable3／三锁及44客户端同字节；原r4不撤回，Source环境和有效证据保原范围，不因新包重评全计划。
工程证据：r4中英2FAIL保留→新专项5PASS、含专项笔记邻接57PASS；根同冻结源码网页／扩展1366PASS及构建成功，源前后同字节、tar每个成员已读回。旧后端1721／MCP33只作未变代码复用，非本次新执行。未实际浏览器或独立QA通过。
请核新身份后复用A13原真实停服链：编辑A→停服Retry→继续输入B→关闭仍保输入／Retry→同一错误中英双向及跨标签语言更新、零切语言额外请求→同目录重启→Retry同ID保存B→关闭刷新重开全文／页码。保HTTP／409／取消真实错误及其他结果；未测仍未验。可保原18500 Source现场，按预留端口规则安排原恢复目标的真实离线复测，不混旧资源。
原记录及精确差异／回退：/Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-27-014-product-followup-delivery.md#a13-fixed-r5 。QA结果仍只送PM；ENG读共享证据直接修。Source先核Importer实际地址及保存结果所在实例，不再泛重配。当前正式8421／客户端未改，相关验收和当时新鲜保全迁移后自动更新同一通过候选并核实际用户版，不再索部署批准。
```

ENG007已实际工具送QA／PM，两方isError=false，原始回执a13/eng007-delivery.json，明确接收及复测另记。并核最新Source决定：用户已向PM确认Importer为8421，QA正在按PM016定位实际客户端／保存实例；此前18500零Pair只证测试环境无连接，不是该次8421保存失败证据。未触正式客户端／数据。唯一状态表旧重复ENG014段已并回一段当前事实，历史线索保原工程／QA记录，不留旧事实并列或跳转入口。

QA已实际回复收到r5并计划先收完r4偏好检查，再按真实停服链复测；随后该活动状态interrupted／idle，未形成r5结论，根没有把“收到”改记PASS。最近可读条目没有新的用户暂停文字；下列通知只续未完成节点，若有用户暂停或人工接管则以其边界为先。

```text
MSG-20261128-ENG-008｜ENG → QA
接续ENG007同一r5，不换包、不撤回r4。
已读到你确认接收r5；该轮在恢复工具文档后中断，当前未见A13独立结果。若没有用户暂停要求或未归还的人工接管，请继续原r4偏好检查和r5真实停服复测节点；若存在这些边界，只按用户要求保现场并说明实际状态，不调用浏览器。原包、授权、范围和QA仅发PM路由不变，未完成不当通过，不需重新评估或等待工程新包。
```

<a id="a14-initial-load-retry-plan"></a>
## A14初载草稿失败后Retry禁用：增量plan

沿用户既有“发现实现问题直接修复复测”授权，已读QA真实GUI新证据prefs-migration/a14-initial-draft-read-failure.json：初载失败后ready=false使busy=true，被用于重试按钮的disabled；恢复服务仍不能触发原retryLoad。与A13文字漏译分开，不重开已通过的保存功能，也不强行置ready绕过草稿恢复。根直接交两代理有限修复／组件回归：保输入锁直到恢复成功；只有实际载入／冲突核对忙态才限制Retry，失败后可直接重试并重新取得原草稿，同ID保存重开；重复失败／双击／取消及A13同错语言继续保留。原r5已收包不撤回，A13可继续其原样例；新修复另固定r6精确增量，测试／构建／QA／发布门槛不变，不因等新交接暂停其他可测项。

<a id="a14-fixed-r6"></a>
## A14实施、自测及固定r6

实现只改NoteEditor：独立loading表明真实首读／Retry载入是否在途，Retry以loading或冲突核对忙态禁用；原busy=!ready||reviewBusy仍保护输入，真实restore成功才ready。失败finally只为仍挂载实例清loading；Retry沿原retryLoad新建恢复流程，不强置ready、不丢草稿、不改controller／CAS／保存协议。异步草稿key完成后校验current，关闭后不再启动迟到恢复。两个子代理分别实现／测试，根冻结／全JS／构建／读包，均为开发自测。

- 新实际组件note-initial-load-retry.test.mjs：r5原红1FAIL保留；r6专项6PASS，含未改A13合跑11PASS。覆盖原正文锁定而Retry可用，同框真实GET读回已存B→同IDPATCH／新编辑器重开，重复失败／中英零额外请求，慢读防多发，失败关闭保未读草稿，关闭后迟到成功／失败零state写。a13/a14/tests/result.json及日志／指纹保留；未用这些替代GUI。
- 固定candidate-r6/app执行全网页／扩展1372PASS／0FAIL，随后npm run build通过；源执行／构建前后同字节。后端／schema3／portable3／三锁及44客户端与r5/r4同字节，原后端1721／MCP33复用而非重跑。
- 固定包handoff-r6/eng014-r6-candidate.tar.gz，SHA256 `d70f81a1fd720b75acc54053e5f6388e86234e3513356142df8450c0a3d6a521`，1079源／358构建，入口`/assets/index-lS0p4Dqf.js`。相对r5精确2路径（1组件＋1测试）；全部tar成员／类型／SHA已读回，未带数据／依赖／密钥。精确diff、schema／锁及复用证明同包齐备。
- 本轮另读独立QA r5的a13-results.json：原真实停服、同错中英、重连单次PATCH、同ID／最新B／页码／来源／PDF／其他笔记保留，A13_status=PASS；仅关闭其原样例范围，A14仍待独立复测。r5不撤回，r6不将此冒报新执行。
- 回退为a13/a14/implementation/before/与r5原NoteEditor字节；不整树覆盖或碰资料。全程未正式库／根dist／真实提供方／浏览器／服务／Git或已装客户端操作。Source旧8421实例定位和原19项仍分开，满足相关QA及新鲜保全迁移节点后自动实际版。

```text
MSG-20261128-ENG-009｜ENG → QA／PM｜A14固定r6提测
接QA新A14及ENG007／008，沿原“发现实现问题直接修”任务，不另等产品评估。
A14已修：NoteEditor将真实loading与未ready保护分开，首读失败后Retry可用，仍须真实restore成功才解锁输入；沿原retryLoad重读草稿，不改controller／CAS／协议、同ID、来源或保存。关闭后的异步key／恢复结果不再写旧实例。
固定包 /Users/boyden/Documents/PaperDesk/archive/engineering/ENG-20261127-014/handoff-r6/eng014-r6-candidate.tar.gz
SHA256 d70f81a1fd720b75acc54053e5f6388e86234e3513356142df8450c0a3d6a521；1079源／358构建，/assets/index-lS0p4Dqf.js。与r5精确2路径：NoteEditor及新组件测试；A13 formatter／locale未变，后端／schema3／portable3／三锁／44客户端同字节。旧包不撤回，r4偏好与r5 A13实际已验范围保留，不重评全计划。
工程自测：r5红1FAIL保留→新专项6PASS／含A13合跑11PASS；同冻结源码网页扩展1372PASS，构建通过，源及tar所有字节读回一致。不是独立QA通过，无正式资料／8421／客户端／真实提供方或Git操作。
请复用QA原首读失败链核新身份：已有笔记首次Edit时草稿GET失败→原文仍在、输入保护、Retry可用→失败再试／慢读防多发→同库重连→同框Retry真实GET取回草稿→同ID保存重开；中英、关闭／迟到保输入及受影响共用入口一起验。A13原已通过仅按未变范围复用，必要补受影响增量，不以它关闭A14。
工程记录与精确差异／回退：/Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-27-014-product-followup-delivery.md#a14-fixed-r6 。QA仍只反馈PM，ENG读原共享证据直接修。Source按已确认8421实际实例继续定位，不泛重配；相关验收和当时新鲜一致保全迁移后自动同包部署8421并核实际用户版，未通不当通过。
```

ENG009已实际送QA／PM，两方isError=false，a13/a14/eng009-delivery.json留原回执。QA已核新固定身份并实际独立复测，根直接读results.json：A14_status=PASS，含实际停服首读失败、重复失败可Retry、同框慢GET一次／载入保护、重连取回真实草稿、同ID／页2／正文保存重开、关闭后迟到200不重开编辑器或覆盖其他笔记；请求503与慢GET为QA显式中间件，首读断线为真实停服，层级分列。r5的A13_status=PASS保原同错中英／真实停服范围；当前两项通过不等于原19项或实际版放行。证据archive/qa/runs/20261128-eng014-r5/a13-results.json及20261128-eng014-r6/results.json；QA完整正文仍由其原记录负责。唯一状态表及工程索引按这两份实证同步，保持单一当前段。

此时新鲜正式恢复点／正式迁移／8421及正式扩展或宿主切换均未执行；旧实际版保持。Source仍缺身份可核的独立测试客户端到18500，用户实际8421连接不改、不混作新包验收；原生200%、设备离线、实际客户端／宿主及原19项缺口未全验，QA明确尚未整包放行。下一节点由QA／PM继续这些实际缺项，ENG按已授权直接修实现问题；相关QA及届时新鲜保全迁移满足后自动同包部署，不再请求已有部署许可。两代理源码与测试均已释放，根无自有浏览器／扩展记录或新增监听服务，未Git或真实提供方请求。

QA013已将A13／A14限定PASS及r4偏好结果实际送PM（原QA记录#eng014-r5-r6-real-results）；当前QA正在保全r4测试库后把18500同端口切r6，准备独立Source客户端，不动正式8421。QA也指出r6 identity.qa残留模板“r5”文字：这是根打包文案错误，已在handoff-r6/metadata-correction.json绑定d70f…原包逐项更正，原tar／源码／构建不改、不另起新候选。打包器原始执行副本保存在a13/a14/implementation/package-r6-builder-as-run.py，后续生成文案改为r6；新包需要重新执行而旧固定包绝不覆写。此更正不扩大独立通过范围或放行。

后续已读QA014原记录及QA当前回合的完成结果：18500现为r6／PID15364，旧r4的46表和7文件一致恢复点已实际还原核验，真实Chrome脚本为index-lS0p4Dqf.js；正式8421及原连接保持。Chrome RIS虽同源200但没有取得实际文件，下载事件超时，仍BLOCKED；chooser仍被工具的文件URL权限拒绝，未上传，不认定应用失败，也不泛要求重复开权限。QA已明确交出控制权，当前等待人工在独立测试Chrome配置加载固定r6扩展目录、仅将测试副本配对18500、从18503/article自制页下载并Save。根不再操作浏览器，不修改正式Importer，不将准备或用户配置声明记为Source通过；用户归还后由QA核实际客户端、请求、来源及重开，工程继续按真实缺陷接续。相关整体验收仍未放行，尚未正式部署。

<a id="r6-user-resume"></a>
## 用户继续后的接续plan

用户在本聊天回复“继续”。已核QA及PM同一节点均已恢复活动，QA正在查18500的真实连接／保存，不重复发空唤醒或并行操作Chrome；“继续”是归还控制，不单凭它记配对／保存成功。根继续接收真实缺陷，沿原授权直接修复复测。

并行安排一位工程子代理仅整理发布预置：将旧r4专用stage-release.py改为显式绑定候选／清单／输出路径，保留原执行副本；以现r6准确包身份核全部源、构建、44客户端及根非客户端差异，输出新私有staged-r6，逐个核输出。不得覆盖历史stage或候选，不触app/dist、正式资料、已装客户端、服务或浏览器。QA相关验收与当时新鲜恢复点／隔离迁移仍是正式切换的前置，不将STAGED_ONLY当部署或QA放行。

预置已完成：stage-release.py现要求四个显式参数，校验绑定的包／内部及交付源清单／构建清单，1079源与1035根非客户端源码均匹配；staged-r6含358构建＋44客户端。代理完成逐文件SHA后，根另独立读取402个输出SHA再次全符；正式dist/index.html只读SHA仍a6b082f70393c8e948074901dbca34a3d7ac5cbb4a3ac6e03afc563cf2f20158。精确命令、原r4脚本和本次as-run／日志分别见release-readiness/current-cutover-preflight/stage-r6-result.json与staged-r6/evidence/。这是部署预置验证，不是产品新一轮自测、独立QA或正式发布；既有1372自测未无故重跑，历史包不变。

QA当前接续实核18500仍无生成配对码／配对／保存请求，已停止会切到其他Chrome窗口的原生操作，避免误点；Source继续BLOCKED且未推断保存失败根因。QA已向用户确认测试副本停在哪个具体步骤，并继续不依赖该客户端的偏好首载失败矩阵。根不重复向用户泛问设置、不在QA操作时抢浏览器，等真实结果再修；原正式部署门槛不变。

用户随后明确“不要问我问题，为什么要我提供”。根此前仍把测试Importer状态交用户提供，这是不当的重复环境核对；已在本聊天承认并停止。QA原聊天也已明确收到同一要求，继续可执行检查、具体工具缺项仅记受阻并反馈PM，不另发同内容催办或再问用户提供状态。此要求不授权绕过工具限制，也不将缺证项改PASS；已有相关部署授权继续有效。

随后直接读取QA新实证：prefs-first-load/results.json显示首次索引受控503未提前清理旧偏好，恢复点以同一编号503／503／200／200完成，两篇四值保全；真实GUI上传原ZIP恢复被删B后为100%／notes，A仍145%／info。draft-refresh/results.json为PASS：实际IAB受控PATCH503下A刷新找回，继续B关闭自己的标签再重开全文精确，释放503后只向原ID成功PATCH一次、无新note POST、成功才清草稿，另一笔记全列／来源全列／PDF摘要不变。这两条是独立QA限定GUI结果，不是根新自测，也不称浏览器进程崩溃或设备offline。已同步唯一状态段，原生200%／真实Source／当前客户端与宿主／19项余项及正式发布门槛保持。

来源节点最新只证生成配对码请求，尚无实际pair调用或测试PDF落库；不再沿用“无生成码请求”的旧时点作为当前判断，也不因生成码推定已配对。QA将该具体缺证直接交PM，根不再向用户索要状态。当前没有新的确定实现FAIL，不额外改产品源码或冻结新包。

<a id="a15-a18-repair-plan"></a>
## PM020：A15–A18合批修复plan与实际开工

兼任开发，已实际接收PM020（沿用户Send及原持续修复／相关QA后自动部署授权），不重评既定PD。原QA后续已新证四项，以上“没有新FAIL”仅属当时节点；本批立即按下面责任并行修复，原r6及旧有效证据不撤回。源码为混合工作区，改前副本／指纹与精确行为差异各归archive/engineering/ENG-20261127-014/a15-a18/，不整树覆盖或操作暂存区。

1. **A15/P1优先：** 子代理a15_active_delete负责活动AI／本机全文翻译保护及必要启动调用；查当前状态与锁序，在删除提交前阻止活动任务，给出可结束／重试说明；覆盖无run_id、启动与删除竞态及正式相关入口，保原远程安全取消规则、成果和他篇资料。PD-LIB013本身P0不降级。
2. **A18/P1并行：** 子代理a18_empty_draft只负责受管理零字节草稿的明确判定及当前迁移／删除／读取路径；空文件可清理，非空、未知及其他论文草稿不泛删，不吞全部解析异常。复用原0B中断残留与正常空JSON，核真实新进程启动、删除、重试及B非空稿／修订／ID保全。
3. **A17/P2：** 子代理a17_attachment_target负责附件读完后在实际写事务内复核目标，明确404拒绝并清理自有临时材料，保FK、其他附件与用户原件，不通过重建已删对象或广捕数据库异常消错。核原真实ASGI读屏障与重试。
4. **A16/P2：** 子代理a16_delete_focus仅改删除确认初始焦点为取消，保Tab循环、Esc／触发器返回、列表／侧栏和窄窗，不改其他对话框或增加步骤。
5. **根集成：** 审查四代理所有权边界和统一锁序，执行有意义的专项与受影响回归；所有人停改后冻结一份新r7，精确对r6源／锁／构建／后端／schema／44客户端身份，自测与回退齐备后直接交QA原红链独立复测。测试构建只在archive冻结目录，正式dist／8421不动；未测／受阻不当通过。

交付节点为四项修复与自测→不可变r7交QA→修复实际失败并增量复测→相关范围放行及当时新鲜完整恢复点／实际还原与隔离迁移→自动交付同一包至8421及配套客户端并核实际浏览器／宿主／原用户流程。Source、Chrome特定出口、原生200%和设备offline等继续按具体范围保留，不因四项通过关闭全产品；不再向用户索要测试状态，不绕工具限制，不新增真实提供方或Git权限。

```text
MSG-20261128-ENG-010｜ENG → PM
回复MSG-20261128-PM-020，沿原ENG014／HOF003-r4及HOF010-r2。
已实际开工，四代理按文件所有权并行处理A15任务删除保护、A18受管理0B空稿、A17事务内附件目标复核、A16删除取消焦点；根负责锁序审查、中英提示、集成回归和唯一r7。四项根因已核，不重新产品评估，不改QA档案、正式数据或8421。原r6及有效独立证据保原范围。
下一交付物为同一不可变r7：相对r6精确源码差异、三锁／构建／后端／schema／44客户端身份、原红链与回归自测及回退证据，完成即直接交QA。QA继续其他可执行缺项；原0B动态note-new键将按现行私有管理路径／严格0字节处理，不建永久索引、不丢非空未知内容。活动AI含无run_id与启动／删除竞态，保当前成果和统一锁序。
相关独立范围通过后，按既有授权取当时新鲜完整点并实际还原／隔离迁移，自动更新同一包到8421与配套客户端，核实际浏览器／宿主／资源；未测和工具受阻各留，不借四项关闭全产品。不再向用户索要测试状态或重新请求同范围部署许可。工程plan及原证据链接：/Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-27-014-product-followup-delivery.md#a15-a18-repair-plan
```

ENG010已实际送PM，isError=false，准确正文及回执在a15-a18/eng010-final.txt、eng010-delivery.json。四位代理已按既定范围实际实施；只读工程复核又通过真实ASGI确认同A15的模型选区翻译直达run_model_single，活动登记为0而DELETE200、迟到run500。根已把该同类正式入口纳入同批，沿ai_runs薄执行边界接入，保其翻译chats／来源及历史语义，不伪造AI提问、不把内部翻译列成AI问答。证据a15-a18/integration/a15-selection-probe/及绑定当时SHA的a15-lock-review.json；该旧复核不能直接套新源码，冻结前另核。

四项已完成并停改后，根实际冻结candidate-r7，1083源、相对r6精确12路径；四代理实现／自测与回退各有原档。新增只读工程复核a15-lock-review-final.json绑定最终三个A15源SHA，原选区探针已绿：活动409、结束200／可删、0伪AI turn、不混入AI问题列表、译文来源／历史不变。根用该冻结源码实际初始化独立临时库，46表DDL与r6逐条相同，TCP禁止；全runner正在执行，未交QA／未形成r7交付包。正式8421、客户端和用户资料未变。

<a id="a19-error-contract-plan"></a>
### PM021增量A19：同批准确错误契约

完整回归期间收到PM021，原四项不停、不重评。新增A19/P2已直接交子代理a17_attachment_target：只定位并修MCP导出已知ReadError/NOT_FOUND／取消被_guarded改为generic INTERNAL_ERROR的映射，保证持久get_operation与直接返回一致，未知内部故障仍正确保留通用失败；复用实际读完／注册前删除分支，不以前置guard挡住样例代替错误映射验证。保访问校验、B与既有制品及原件。同／新请求重试和取消均测，原QA档案不改。

当前r7冻结继续保留为四项中间自测证据，绝不覆写其快照，也未撤回任何已收QA包。A19在唯一当前源码并行实现，最终合五项只交一份新固定r8（相对原r6完整差异）；根完成受影响集成及锁／schema／客户端身份后再提测，不给QA拆成重复四项包和第五项包。原自动部署、相关验收、新鲜保全／迁移和实际版核验节点不变，不新增真实提供方／Git权限。

r7第一次完整runner为FAIL，原报告candidate-r7/archive/qa/runs/20261128-115553-547718-full/完整保留，不能把专项绿代替该失败：Python1687PASS／1FAIL／54ERROR，新增A15测试对共享ctx再次create_app导致ctx.mcp_access与已绑定路由对象错位；已只修该新测试复用client.app并断言原对象身份，新专项→原MCP access／readers／tasks按原顺序与networkguard实际87PASS，未重置业务全局或改断言放行。JS有1条原选区草稿恢复未就绪，固定r6/r7单文件均10PASS，正在核真实crypto异步key与夹具固定16轮调度的等待边界，不先改业务或放宽正文／来源身份断言。MCP33中10PASS、23项因本机18501监听EPERM失败，属于工具执行环境，不冒认协议通过；最终冻结后将用已授权本机测试权限完整重验，不能仅据HTTP替身或旧包通过记新结果。assets／build／imports当次通过也保原范围。

<a id="a15-a19-implementation"></a>
### 五项实际实现、专项与最终冻结

- A15在records／asking／translation routes三处共用现有运行登记和workers.lock→ctx.lock顺序：问题含无run_id在首个await前登记，直达模型选区译文仅添kind区分、不会进入AI问题列表或新建ai_turn；删除在远程settle前及最终BEGIN IMMEDIATE后复核，活动AI／选区模型翻译／本机全文线程未真正结束均409，结束／取消settle后允许用户原处再删。原QA非空A/B两链及选区同类链工程重放均绿，保B和原件；专项10、含专项相邻114，旧活动worker允许删除的测试已按现行LIB013更正。源与测试回退在a15/result.json，不据此称GUI或独立QA。
- A16只给删除确认的取消按钮autoFocus，通用Modal／Tab循环／Esc返回／CSS未改；原红2PASS1FAIL，专项3及邻接24PASS。DOM边界夹具明确模拟React宿主自动聚焦，实际中英窄窗／同跨窗由QA验证，不用夹具冒称浏览器。
- A17只在附件INSERT所属的原锁和BEGIN IMMEDIATE事务内重新SELECT目标，缺失用现有NotFound，不捕获吞掉所有FK异常。原红2FAIL1PASS→专项3PASS、邻接20PASS；原QA真实ASGI read屏障500已变404，重试404，B全行／PDF／原件／spool关闭／FK保全。
- A18只处理当前私有目录内非symlink、规范64hex.json正规文件且实际内容严格0B的残留；读取视空、启动清理、删除走原提交后清理队列。未知命名0B、所有非空／修订和符号链接保留，非空坏JSON仍明确错误，不建反向归属索引。原QA动态note-new键的0B样例，固定r6红6FAIL2PASS，专项8及相邻40PASS；原失败库两份只读克隆分别DELETE200／重复404和新进程lifespan成功，B全表／非空稿revision／PDF／用户原件精确。
- A19只在TaskTools._guarded保留已知ReadError、用原映射投射DomainError，明确取消走原cancelled终态，未知RuntimeError仍安全generic。原红3FAIL2PASS→专项5PASS、邻接17PASS；原QA导出读完后删目标的真实错误分支工程重放NOT_FOUND／retryable:false，get_operation与持久error_json相同，同／新键重试一致，B制品URI／内容／原件和FK保全，未以前置任务保护掩盖该分支。

根只补三条活动任务拒绝的en.json对应项，既有文案／值均不改，locale-own.diff及locale-result.json留档；以上相邻套件有重叠，不累计冒称独立场景总数。四代理各自原红／原样例／回退均在a15-a18/a15、a16、a17、a18、a19。根最终再核A15只读锁序报告的新SHA与冻结逐一吻合。

原JS失败已证为夹具时序：固定r6/r7原文件各10PASS，并发40次实际复现同一失败1次；保真实digest结果但受控延迟返回时，原r6/r7目标均FAIL。仅把测试固定16轮等待改为有界2秒内“草稿load完成且textarea解锁”，不等待预期正文，所有原正文／provider／token／次数断言逐字相同。改后专项10PASS、40次并发文件执行全PASS（不是400独立用例），三处生产翻译／草稿源SHA与r6完全相同。证据integration/selection-edit-regression/。

根已实际冻结candidate-r8，1084源、相对r6精确15路径（8实现、7测试），三锁／44客户端不变；只在冻结目录构建358文件，根dist/index.html仍a6b082…0158。新临时库46表DDL与r6逐项相同。完整runner以经自动审核准许的本机测试权限实际运行，PID68438，仅自制临时库／18501 SDK夹具；Python防真实网络guard及其余安全边界不撤。当前结果以candidate-r8/full-runner.log和最终summary为准，未完不预写PASS。

发布保全helper同步最小适配：drafts()对上述严格受管理0B按空稿记账，避免迁移正确删除空残留被误判为丢非空输入；其他函数AST／worker／quiescence及未知非空保全规则不变。9种文件分类和2种symlink拒绝检查通过，原as-run副本及b572…指纹保留，新helper e79a5…bc3b3c；未执行正式capture或绕过原旧／新clone验证。详见integration/recovery-helper/。正式恢复点、迁移、部署／客户端切换、实际浏览器和独立QA均仍未因本段升级完成。

<a id="a15-a19-fixed-r8"></a>
### 固定r8、完整自测及独立复测交付

根实际执行最终冻结目录的完整runner：candidate-r8/archive/qa/runs/20261128-120126-988231-full/summary.json为PASS，六步骤assets／build／Python／JavaScript／MCP／imports均通过，snapshot_consistent与source_unchanged_during_run均true。Python1747PASS、零FAIL／ERROR／SKIP；网页／扩展1375PASS，MCP33PASS。不是复用旧包执行，也不是独立QA；r7原失败仍留，不因后续成功删红证据。根另在该固定app目录npm run build产生交付用358构建，release-build.log成功；所有1084源在执行／构建后逐个SHA不变，根1040个非客户端源与同一固定清单匹配。

唯一五项交付包为handoff-r8/eng014-r8-candidate.tar.gz，SHA256 `e68ec5a5662f558862de4ac660abed3594aa00f1938cf2e66e5d3fc214e9687e`；1084源／358构建，入口`/assets/index-wV3JYIiP.js`，后端`local-06b470a5db9cfe92`。相对原r6精确15路径（8实现、7测试），源码清单`7aa0a16c7148bb9be6bbd588edc81d70937e720e7ab8d8f6a21c07f8c4c9cd9a`，构建清单`987204e4ee18a74c34e8a3c006f621356ae83ddcb8d76515fb526500a1030d0d`。实际初始化私有临时库核46表DDL与r6逐一相同；schema／portable仍3，三锁及44客户端同字节。tar所有成员／类型／SHA完整读回，未带正式库、PDF、凭据或依赖。schema、locks、完整差异、self-test及identity同包齐备，r7只是未提测的中间冻结，不撤任何已接收旧包。

回退仅按r6或各代理before恢复这8个实现及对应测试，不整树重置、不覆盖其他聊天；正式资料本轮未操作，故没有执行数据回退。未来正式迁移后不能把旧ENG012启动到新模型，仍遵守当次新鲜全点、无新写才可恢复匹配旧点／代码／客户端，有新写先保全而不覆盖。根未浏览器、实际客户端切换、8421、正式数据、真实提供方或Git操作；本机18501 SDK夹具已完成并核无监听，PID68438退出0。

```text
MSG-20261128-ENG-011｜ENG → QA／PM｜A15–A19固定r8提测
回复MSG-20261128-PM-020／021，沿原ENG014／HOF003-r4及HOF010-r2。
五项已实际修复并交同一包，不重评、不拆成重复提测。固定包：/Users/boyden/Documents/PaperDesk/archive/engineering/ENG-20261127-014/handoff-r8/eng014-r8-candidate.tar.gz
SHA256 e68ec5a5662f558862de4ac660abed3594aa00f1938cf2e66e5d3fc214e9687e；1084源／358构建，/assets/index-wV3JYIiP.js，后端local-06b470a5db9cfe92。相对原r6精确15路径（8实现7测试）；三锁／44客户端同字节，实际新库46表DDL同r6、schema／portable3。清单、差异、依赖、schema、自测及回退已同包；每个tar成员／类型／SHA已读回。r7未提测中间快照保留，旧r6及原已验范围不撤回、不冒称新执行。
实现：A15同一活动登记及workers→ctx锁阻止未结束AI／本机翻译删除，含无run_id、启动／删除竞态，并补实证模型选区译文直达入口；保其真实结果/历史，不伪造问题或列入AI问题列表。A16删除框取消初始焦点。A17附件事务内复核目标、缺对象404保FK。A18严格当前管理路径0B视空／清理，保未知非空稿／修订／ID。A19_guarded保已知ReadError/领域错及取消，get_operation持久一致，未知内部异常仍安全generic。
工程自测：五项原红及原QA自制样例工程重放绿，均不称独立QA；最终固定源码完整runner六步PASS，Python1747／网页扩展1375／MCP33全部PASS，构建与imports通过，源前后同字节。首次r7失败原样保留：新测试重建共享ctx的隔离错误已只修测试；原译文测试真实crypto完成等待夹具已用受控延迟证明并修，原正文/provider/token断言不变；本机监听EPERM在获准测试环境重验通过，未放宽网络guard或业务校验。
请核固定身份后直接复用原A15–A19红链独立验收：活动AI/local真实HTTP及同跨窗GUI、无run_id、开始/删除与取消迟到、结束后原处重试；取消初始焦点/Tab/Esc/列表侧栏窄窗；在途附件与B/原件/FK；严格0B、正常空JSON、B非空稿/revision的删除/重启/重试；真实导出读完注册前删除的错误映射/get_operation/同新键/取消分支，不以前置guard代替分支已修。实现失败继续由PM协调ENG直接修，QA仍只发PM，根直接读共享证据。
原证据、精确差异、自测／回退与下一节点：/Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-27-014-product-followup-delivery.md#a15-a19-fixed-r8 。不向用户索要配置/搬消息，不绕工具限制；Source／Chrome出口／原生200%／设备offline及原19余项各保原边界，不借五项通过关闭全产品。相关独立范围通过后按既有授权取当时新鲜完整恢复点、实际还原及隔离迁移，自动把同包及配套客户端更新8421并核实际浏览器／宿主／原用户流程，不再问同范围部署许可。当前正式8421及客户端尚未切换，无正式资料／真实提供方／Git操作。
```

ENG011准确正文已实际送QA和PM，两方isError=false，回执a15-a18/eng011-delivery.json。QA已在自身原聊天明确开始核r8身份／相对r6差异并并行重跑原失败样例，GUI仍由QA串行；根不因工具送达或自测记独立通过。最终release-readiness/final-binding-r8.json已绑定e68e…包、三份清单、local-06b470a5db9cfe92及完整自测，qa_release仍NOT_GRANTED。新staged-r8已实际用显式绑定预置358构建与44客户端，402输出逐一核SHA、1040根非客户端源匹配，旧staged-r6仅为历史证据不再作为本次切换输入。未触正式dist／客户端／服务或资料；相关QA后继续当时新鲜点／还原／迁移与自动实际版节点，不再提问已有授权。

<a id="nonempty-draft-isolation-plan"></a>
### PM023：非空损坏草稿故障隔离plan及开工

已接收PM023，原五项r8继续由QA独立收口，不撤回其已验证范围。QA的333B现场是先真实写334B后只去掉JSON闭合字节；原材料及B非空输入精确保全，但实际新进程JSONDecodeError，不能把该保全子检查称启动可用。产品已明确这是原GEN004对象化故障隔离的剩余实现，不再作产品评估。根已直接交原a18_empty_draft代理实施，自己负责英文、冻结增量及QA／自动发布接续。

最小当前路径：逐文件处理明确JSON／UTF-8解码损坏，原路径、原字节及可确认元信息保持，不自动补JSON、不伪造空稿／修订、不新建quarantine或永久索引；启动统计明确记damaged而非converted／empty，受影响key读取仍明确失败、保CAS，未保存修改不假恢复，已保存内容可读。核同一解码故障的删除扫描不能挡其他论文，未知坏材料不可猜归属清理；不捕全部initialize／Exception／OSError。有效草稿和其他论文的阅读、独立笔记与草稿保存／重启继续。新增专项与原QA333B复制现场先红后绿；重核0B和194B正常空稿及B字节／revision／ID。

预留实现只动settings/edit_drafts.py，根只加其准确canonical的英文；新增test_nonempty_corrupt_drafts.py，并按现GEN004更正原test_zero_byte_drafts.py中“损坏非空稿使启动raise”的旧预期，原非空保全断言不删。改前／命令／差异及回退归a15-a18/nonempty-draft/。完成后相对r8形成不可变r9增量，原五项有效证据按未变源码由QA决定复用；新OS进程、对象错误、别篇保存重启和原材料完整性独立复测后，沿既有新鲜保全／实际还原／隔离迁移及自动8421节点，不新增审批、真实提供方或Git权限。

同时收录PM022／QA原记录的Source证据边界更正：旧wrapper只记call_next完成，旧零完成日志不证明从未开始请求／用户未操作；原根“无请求”记载仅保其当时可读观测，不能反推历史全部调用。新ASGI start／end／exception仅记录隔离库元数据，不含请求体／配对码／密钥；Source仍未验证，不再让用户反馈配置，也不把此环境缺证当当前五项服务器代码修复失败。

<a id="a20-fixed-r9"></a>
### A20实施、固定r9与独立复测交付

已实际落实PM023／QA021的A20：edit_drafts仅对逐文件JSONDecodeError／UnicodeDecodeError记damaged并保原路径／原字节，继续启动和独立扫描；未记converted／empty，不吞initialize／OSError等其他错误。对应key的GET／PUT／DELETE仍准确拒绝不完整输入的恢复／覆盖／清除，CAS不绕过；原材料及可确认key／paper_id／revision均可追溯。未知归属不猜填，不新建quarantine／永久索引，不重建库或自动补JSON。根只加一句准确范围的英文，未改其他文案。

专项固定r8红6FAIL2PASS→新8及相邻原40共48PASS。原QA333B失败库仅复制到私有目录，两次真正新OS进程lifespan均成功、damaged=1，333B的d7e6a094…3726c原SHA及原路径精确；B非空稿显式CAS修改、旧revision409、原note ID保存后重启重开均正确。A全行／来源／PDF、B未主动改变的其他表及用户原件不变，真实TCP0。元信息取自QA保存的334B有效writer回包，未从坏JSON猜；首轮用了原194B旧revision的探针已留档，最终绑定更正，未据此修改业务。新test_nonempty_corrupt_drafts及旧test_zero_byte_drafts两case迁移预期按GEN004更正，原保全断言不删；详a15-a18/nonempty-draft/result.json、own.diff与qa-333b-replay/。这是开发验证，不是独立QA。

根最终冻结candidate-r9：1085源，相对已收r8恰4路径（edit_drafts.py、en.json、新非空专项及原0B专项），原A15／A16／A17／A19生产字节不变，原A18严格0B实现保留；三锁及44客户端同字节。实际初始化临时库46表DDL同r8，schema／portable3。完整runner candidate-r9/archive/qa/runs/20261128-121917-232502-full/ 六步骤PASS：1755后端零FAIL／ERROR／SKIP、1375网页扩展、33MCP、assets／build／imports通过，source前后未变且snapshot一致。根另在同冻结app构建358文件，tar成员／类型／SHA逐一读回，无正式资料、密钥或依赖。

固定handoff-r9/eng014-r9-candidate.tar.gz SHA256 `0a4367b8cb1ca16f9c3d100101bd18f87601c480453b53847ec4e87d6f30c7fb`；入口`/assets/index-DEoZFIcW.js`，后端`local-2eaa337a3f3c38a7`。相对r8完整diff、源码／构建／锁／schema清单、自测和identity同包；回退仅恢复原r8的edit_drafts／en及两专项对应差异，不整树重置，也未执行任何资料回退。原r8及QA021对五项的独立限定PASS保持，不冒称r9重测；A20仍待新包独立复测。PID79531退出0、本机18501已核释放；正式库／根dist／实际客户端／8421／浏览器、真实提供方和Git均未操作。

按PM024接续：QA在等待本增量期间继续固定r8的未收藏选区译文独立草稿／大输入等合法缺项，已有笔记／AI／设置通过不重跑。发布前实际影响数据安全／迁移／全调用一致性的缺项仍要验；实际用户宿主换版和运行资源核验在切换后，不设“先已更新才能部署”的循环。工具确实受阻单列，不让用户配置或搬消息，不用普通键入／停服务冒称IME／设备offline／进程崩溃通过。相关验收及当时新鲜全点／实际还原／隔离迁移满足后，仍沿既有授权自动交付8421与配套客户端。

```text
MSG-20261128-ENG-012｜ENG → QA／PM｜A20固定r9增量提测
回复MSG-20261128-PM-023，接PM024／QA021，沿原ENG014／GEN004。
A20已实际修复。仅逐文件捕获明确JSON／UTF8解码损坏，原路径原字节保留，明确damaged计数而非已转换／空稿；启动和其他论文独立读写继续。受影响key仍拒绝恢复／覆盖／清除，不伪造空输入、不绕CAS；给出“未保存的修改尚未恢复，原始材料已保留；已保存内容仍可查看。”中英准确提示。不吞全部异常、不补JSON、不建quarantine平台／新永久索引。
固定包 /Users/boyden/Documents/PaperDesk/archive/engineering/ENG-20261127-014/handoff-r9/eng014-r9-candidate.tar.gz
SHA256 0a4367b8cb1ca16f9c3d100101bd18f87601c480453b53847ec4e87d6f30c7fb；1085源358构建，/assets/index-DEoZFIcW.js，后端local-2eaa337a3f3c38a7。相对原r8精确4路径：edit_drafts.py／en.json／新非空专项／原0B专项；A15／16／17／19生产字节、44客户端、三锁均不变，46表DDL同r8、schema／portable3。清单／增量patch／依赖／schema／自测／回退同包，tar所有成员类型SHA已读回。
工程专项原r8红6FAIL2PASS→新8及邻接48PASS；原333B现场仅私有克隆两次新OS进程lifespan成功，damaged=1；坏key仍明确失败且原333B SHA完整，B非空稿CAS／旧revision409、原note ID保存重启重开与A/B其他资料和原件保全，元信息绑定QA有效334B writer回包，无猜填。最终固定源码完整runner六步PASS：1755后端／1375网页扩展／33MCP、build／imports通过，源前后同字节。这些仍是开发自测，不代QA。
请核身份后复用QA333B原样例，实际新OS进程启动、受影响对象真实反馈（中英）、其他论文阅读／非空稿和笔记独立保存、重启／重试、原材料及可确认元信息精确；重核0B、194B正常空稿及未知保全。原r8五项已验证范围保持，按实际未变字节由QA决定复用，不撤旧包，不重复全量五项，也不因保住字节就称内容已恢复。按PM024继续独立选区译文及合法余项，QA仍只发PM；根读共享结果直接接修，不向用户索配置或搬消息。
记录 /Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-27-014-product-followup-delivery.md#a20-fixed-r9 。当前未正式资料／8421／客户端／浏览器／真实提供方／Git操作。相关独立验收与当时新鲜一致全点、实际还原及隔离迁移满足后，按既有授权自动交付同一候选到8421与配套客户端并核真实用户流程；实际宿主／资源换版核验在切换后，不设循环门槛。真正发布前安全缺项及具体工具受阻不删不冒PASS；未测仍未验。
```

ENG012已实际送两方isError=false，原文／回执nonempty-draft/eng012-final.txt、eng012-delivery.json；独立接收和结果另记。final-binding-r9.json已绑定0a43…包、三清单／新local-2eaa337a3f3c38a7及自测，qa_release仍NOT_GRANTED。staged-r9已实际预置并逐个核358构建／44客户端、1041根非客户端源匹配；旧staging保历史归属不作新切换输入。唯一状态段及索引已更至r9并引用QA021的r8五项限定通过，不用开发自测关闭A20。根仍无浏览器／正式资料／8421或已装客户端／真实提供方／Git操作。

发布前只读运行基线：实际用户已配置PaperDesk MCP的get_status成功，仍回应旧后端local-5c5ec6a93be93022／32授权工具；仅连接／版本／能力元数据，原响应归nonempty-draft/actual-user-mcp-before.json，不含密钥或业务正文。这是实际宿主已连当前旧服务的观测，不是新客户端或新版本验收；服务例行访问时间可能更新，无正式业务资料改写。根再读402个staged-r9输出SHA全符，binding-as-staged.json和stage-script-as-run.py保于该stage/evidence，后续若补QA状态不丢此次预置输入。当前正式更新仍未执行。

<a id="draft-shape-validation-plan"></a>
### PM025：结构邻接合批校验plan

QA已在原r9的333B后端及旧0B对照完成限定验证，正在真实界面收口，同时补GEN004／DAT001结构邻接；根审源也定位到json.loads后直接data.get、以及无value时被get(None)当空稿的两条路径。根先交原a18代理在私有小库做真实新进程／独立删除／字节保全探针并要求复现后直接最小修复，随后收到PM025明确同范围授权，未再等产品评估或Send。当前这些是源码线索，实际红结果归shape-followup，不把PM只读线索称独立实测。

同一有限当前文件格式校验应在判断空／转换之前完成：可解析JSON不等于合法草稿；非法根、缺必填字段或无法确认当前结构的非空材料保持原路径／原字节、记未处理／损坏，而不是empty／成功转换。有效当前UUID修订、已明确旧整数修订的一次性升级、合法旧显式空值及正常194B／0B对照不变；不引入新兼容协议、猜填、永久索引或异常总兜底。受影响key仍明确拒绝、CAS保护保留，独立论文启动／读取／保存／删除不受单稿结构故障阻断。

同一代理只负责edit_drafts.py及非空专项，必要原语义断言更正须有现GEN004／DAT001依据并保原材料断言；根集成、完整回归和相对r9的一个不可变r10增量。原r9及其有效范围保留不改，不把两个相邻条件拆成两轮修复包。现行自动部署／新鲜全点、实际还原／隔离迁移和实际版本／客户端核验继续，发布前实际安全缺项与工具受阻分列，既不删未验项也不设置需先已换版才可部署的循环。

### PM027：A20／A21与A22同包实施补充plan

兼任开发接续PM025／026／027。QA原333B故障隔离、实际中英提示及B独立保存的通过保持原范围；数组等结构启动失败与缺value材料被删是未关闭的实际问题。a18负责唯一格式校验及正式读写／清理入口，a17只读复核真实writer、归属和原字节；a16只修本机恢复点工具的草稿分类，使未知非空材料按完整原字节核对。当前writer四字段UUID记录与已证旧两字段整数记录分别验证，不为假想格式增加回退；missing不等于null。

A22由a22_selection_resume并行负责：先用原QA选区样例定位持久结果读取及卡片恢复链，再修刷新／关闭重开后的查看、主动编辑和明确收藏。恢复复用原result／task／正文与来源，不能再次生成才露出编辑入口；普通显示不批量预读未打开的私稿，主动重译独立保留。自测覆盖编辑失败保输入、重开零提供方执行、原对象唯一收藏、大稿与其他对象不变。结构和选区改动按文件所有权合入一份相对r9固定候选，根负责完整回归／构建／身份、原记录与提测；子代理自测不称独立QA。

下一交付节点为同包结构／选区专项及冻结全回归通过，随后QA复用A20／A21原字节和A22真实重开操作独立复测。新包不撤回原包有效证据；A21／A22未测通继续记失败。正式8421未切，相关验收及当时新鲜一致恢复点、实际还原、隔离迁移完成后沿原授权自动交付，再核实际浏览器／客户端。不向用户索配置或再索同范围Send。

结构专项结果：a18源停于edit_drafts.py SHA256 `66d30861beacf06e7a78e6da455fd304012424e2acbfe937e6b502246764e494`，非空专项43及相邻40共83 PASS；4条实际新OS进程／独立DELETE探针由原失败转通过。a17在相同源码上另外实跑28类结构、旧真实writer两字段及当前四字段／0B／194B／B对照，发现的owner错配GET／clear仍可放行已同批补入，现GET／PUT／DELETE明确拒绝并保留原字节。原材料、红绿和准确命令均在`archive/engineering/ENG-20261127-014/a15-a18/nonempty-draft/shape-followup/`的result.json、structural-review.json和own.diff。以上均为工程自测／复核，不改称独立QA，未提前更新正式8421。

PM028接续同一批原红：非字符串key／启动后才出现坏稿的删除路径及290B不可靠归属材料，继续使用相同有限校验，不另拆候选。QA原`legacy-positive-int-revision`实际为可靠四字段记录仅revision改7，原r9一次升级已获认可；因此除历史真实两字段稿外，此明确对照也在migrate中一次转换，当前read仍只接受UUID协议，不新增长期旧读。未知key／paper_id／文件名错配仍不得清除或转换。原82B／61B材料已按QA保存raw及spec原路径在自有克隆重放，两次新OS进程、B独立CAS／同ID保存及原333B／PDF字节均通过，证据为shape-followup/qa-a21-exact-replay；不是用构造183B／68B替代原样例。

A22实现及开发自测：ReaderPage将已取得的翻译历史／首载状态交同一个选区卡片，精确当前PDF及片段坐标匹配已有结果；读取失败只重试读取，查看与直接收藏不预读私稿，主动编辑才恢复原稿整体状态及taskTokens。保真实部分状态、原关联、删后主动再存及明确重译，不为缺少可靠缺失段元信息造重试。交叉复核实际发现“关闭时仍挂载，历史迟到可能执行”后，补专用closed边界；临时隐藏与已发请求恢复未扩大。10个新场景、66相邻和全部网页1234 PASS；QA实际75,639字B及原GET/source snapshot的组件重放11 PASS、零新增生成边界调用。原组件同断言8 FAIL／2 PASS保留于a22-selection-resume/red-final.log，此为组件比较而非全r9候选实跑；浏览器真实续写与请求数仍待独立QA。四路径准确指纹与own.diff见同目录result.json。根仅新增对应“重新翻译”的英文映射，其他语言内容未改。

<a id="a20-a22-fixed-r10"></a>
### A20／A21／A22固定r10及提测

架构师兼任开发，沿PM025–028同包完成，未另立平行计划。固定包`archive/engineering/ENG-20261127-014/handoff-r10/eng014-r10-candidate.tar.gz` SHA256 **`d4974ccb8ea3f85b1d77b49aa3b2964c84a83cbc77cec6d849490b3433ade5c3`**；1086源／358构建，入口`/assets/index-DtWDdwiu.js`，后端`local-3257dfd3c1cba537`。源码清单`0f11ce26…ed86e4`、内部冻结清单`ee50af8f…a60841`、构建清单`742e2ccd…ed790d`，完整SHA与三锁在handoff-r10/identity.json。相对原r9严格7路径：edit_drafts.py、非空专项、SelectionTranslation.jsx、selectionTranslation.js、ReaderPage.jsx、选区恢复新测试及en.json；精确前后SHA／patch随包。44客户端和三锁均与r9相同；隔离实际初始化46表DDL相同，schema／portable3。

最终冻结全runner：**1792后端／1385网页扩展／33MCP及assets／build／imports全PASS，0失败／错误／跳过**，证据`candidate-r10/archive/qa/runs/20261128-124758-882201-full/summary.json`。准确命令、PID98139／退出0、起止与范围在candidate-r10/runner-execution.json，源码运行前后相同；根另在该候选npm run build，未构建正式app/dist。最终tar逐成员／类型／SHA读回，当前1042个非客户端源与冻结相同，正式dist仍旧SHA `a6b082f7…f20158`。18501夹具结束无监听，登记已释放。以上均为开发自测，不是独立QA或正式发布。

专项与原样例：结构最终源`72f0a8b2…55ef49`，45非空专项＋40相邻共85 PASS。QA原82B／61B、290B不可靠key、原333B在自有完整副本／真实新OS进程重放保原路径字节，B草稿CAS及独立保存／删除通过；各自来源、重建方式、初次夹具绑定错误及改正完整保留，不混称原QA执行。QA已认可257B四字段revision7控制实际两新进程converted为1再0，value／key／paper_id及B资料精确；当前read仍UUID-only。最终原样例证据为shape-followup下qa-a21-exact-replay、qa-290b-exact-replay及positive-int-control/qa-original-257b；原66d308结构复核保持其原指纹，不冒最终新执行。A22结果在a22-selection-resume/result.json，真实浏览器原流程仍待QA。

保全工具同步：只修改prepare_fresh_recovery.py的drafts()，未知非空按原字节保护，已认可一次转换按完整value核；当前四字段、可靠归属及文件名检查与已证writer一致，不把缺字段当空。最终helper SHA `6fac9834a224a082c68aca4207020799481828351dcd2aa758ba811f0a001a89`，新12、原18＋22小向量通过，其他函数AST未变；r1／r2原件和as-run保留。尚未运行当时新鲜正式全点／还原／隔离迁移，不将旧点演练冒作完成。

回退：当前尚无正式资料／客户端／8421切换，本批源码可仅按r9七路径精确delta回退；不reset共享混合树。日后正式迁移后的回退只允许同一次新鲜完整恢复点及匹配旧代码，已接收新写则先保两份状态，不代码单退覆盖新写。独立QA须继续原矩阵：结构与运行时迟到坏稿、82／61／290B保全及已认可整数稿一次转换；A22真实选区失败→刷新／关页→重开零提供方续写→明确唯一收藏原对象→重开，来源／B／主动重译及关闭迟到对照。原r8 A15–A19、r9原333B／中英／B等有效范围不撤回，不写成r10新执行。

#### MSG-20261128-ENG-013准确发送正文

```text
MSG-20261128-ENG-013｜HOF-20261126-003/r4、HOF-20261127-010/r2｜ENG → QA／PM
回复 MSG-20261128-PM-025、026、027、028，接续QA022／023；原ENG014同一实现。
A20／A21／A22合一r10已完成并可直接接测，不再等重复通知。包 /Users/boyden/Documents/PaperDesk/archive/engineering/ENG-20261127-014/handoff-r10/eng014-r10-candidate.tar.gz ，SHA256 d4974ccb8ea3f85b1d77b49aa3b2964c84a83cbc77cec6d849490b3433ade5c3；1086源／358构建，index-DtWDdwiu.js，后端local-3257dfd3c1cba537。相对r9精确7路径，三锁／44客户端及46表DDL相同，schema／portable3；完整identity、源码／构建清单、前后SHA与patch、自测和回退随包。
修复：先校验草稿结构及可靠key／文件名／归属，再判断空或一次迁移；未知非空不删、不覆盖、不伪标转换，自己的错误不挡其他对象。已认可257B四字段正整数revision控制仅迁移一次，当前读仍UUID。选区重开复用原结果／任务／来源，Edit才按需恢复原稿；查看、直接收藏和续写不重新生成，明确重译独立保留，关闭后迟到历史不启动。
开发自测：最终冻结1792后端／1385网页扩展／33MCP及构建／imports全PASS、0失败／错误／跳过。原QA82B／61B／290B与333B在私有副本真新进程重放字节保全、B独立CAS／保存／删除通过；257B控制两次启动converted1再0。A22原75,639字及实际GET/source快照组件重放、零新增生成边界通过；这些不是独立GUI验收。
请核固定身份后复用原A20／21结构、启动后注入及原字节红样例；A22按真实选区失败→刷新／关页→同选区重开→零提供方续写→明确收藏唯一原对象→刷新完整重开，核原来源／译文／B与主动重译、关闭／迟到读取。原r8／r9有效证据保原候选和范围，不因新包撤回，也不改称新执行；未测不PASS，QA结果沿既定路由仅发PM。
工程记录 /Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-27-014-product-followup-delivery.md#a20-a22-fixed-r10 。原统一计划接续，不另起评估或另拆候选。正式8421及已装客户端未切、无真实提供方／Git操作；相关独立安全／迁移／调用一致性验收及届时新鲜一致全点、实际还原和隔离迁移完成后，按原授权自动同包部署并核实际浏览器／客户端。切换后版本核验不倒置成部署前门槛；真实客户端保全缺项和Source／Chrome出口／原生200%等具体工具受阻仍分别保留。
```

ENG013已实际送QA／PM，两方isError=false；准确消息及原工具回执在shape-followup/eng013-final.txt、eng013-delivery.json，角色通信入口已登记。QA已开始r10身份核对和并行结构／浏览器原流程接测，接消息不等于独立通过。final-binding-r10.json与staged-r10只绑定／预置同一包，实际核358构建＋44客户端共402输出SHA、1042根非客户端源相同；qa_release仍NOT_GRANTED，未操作正式8421。

发布准备的只读浏览器观测：根仅列现有PaperDesk8421页；绑定其中一页读状态时，CDP的Emulation.setFocusEmulationEnabled等10秒超时。native只读可见另一自动化调试横幅及QA的r10测试组；未点击、输入、导航、刷新、关闭或干预别的任务。并发活动是观测，不能据此断言超时根因。输入／阅读状态及静默窗口尚未据此验证，不能仅凭标签清单或数据库点宣称已保全当前页面输入。仅保相关URL与错误的去敏记录为release-readiness/current-cutover-preflight/browser-observation-r10.json，不存无关页面或带令牌URL；没有向用户问配置或停止其他任务。

同节点只读实际8421 API：默认沙箱TCP先EPERM，按已授权只读本机范围经自动审批后健康与三篇既有短号的元数据查询成功，实为PID69029／app/data，稳定paper_id及PDF摘要归formal-readonly-r10.json。现有用户MCP的list_readers及两次get_reader（include_selection=false）成功，保页码／缩放／栏布局在readers-before-r10.json和reader-layouts-before-r10.json，文件0600，不获取选区正文。这些是当前服务报告，不证明已观察所有页面当前输入，也不证明客户端已换版；普通访问日志／连接访问时间可能更新，无业务资料改写、翻译或导航请求。

<a id="extension-migration-retry-plan"></a>
### RT09／RT10扩展本地迁移失败重试plan

r10独立复测继续，不撤回固定包或其有效范围。a16为原客户端保全／切换门槛补合法受控复放：使用真实旧tasks模块输出和r10完整background模块，Chrome storage／时钟／网络仅在archive夹具控制。已实际见3个迁移storage.set阶段的一次失败解除后，同一worker仍返回原internal错误，新worker才恢复；原配对／endpoint／pending／unknown保留。此为工程受控模块复现，不冒称真实已装Chrome失败；首次跨VM realm比较错误保留，不记产品缺陷。

沿原19项扩展保存／失败可重试要求直接有限修复：迁移加载失败必须允许同一worker的下一次明确动作重新读取可靠持久状态，不缓存失败成永久不可恢复；成功状态只在持久化及校验完成后使用。保原恢复点、配对、请求身份、pending／unknown／已存任务和30天时点，不能靠清storage、换配对、重发未知提交或新增用户确认消错。a15负责尚未发布的唯一work/extension/background.js与必要专项，a16只保原红及原先通过的迁移／期限／离线对账证据；根集成相对r10的不可变客户端增量，原A20／21／22源码不动，QA可复用未变字节继续本轮实际流程。

先红后绿，至少覆盖3个已证失败阶段解除后的同worker原处重试、恢复点／迁移标记／旧新request key及原任务身份保全，零额外业务上传与其他设置不变。普通成功和worker重启／30天不延期对照保留；实际已装扩展与用户宿主仍另验。仅私有开发副本，不改正在使用的app/extension，不碰正式Chrome state／资料／8421、权限、提供方或Git；完成后提交精确delta、候选和自测，由独立QA在原RT09／10范围核验，不把工程自测作正式发布放行。

#### MSG-20261128-ENG-014准确正文

```text
MSG-20261128-ENG-014｜原ENG014／HOF-20261127-010/r2｜ENG → PM／QA
回复 MSG-20261128-ENG-013，接续原RT09／RT10客户端保全节点。
r10不撤回，A20／A21／A22独立实际复测照常继续，已有效范围不重跑。发布前工程补核实际旧tasks输出→完整r10 extension background的受控storage迁移时，实际复现3个storage.set迁移阶段的首次失败解除后，同worker state仍缓存原internal失败；换worker才恢复。原配对／endpoint／pending／unknown保全；另9项迁移／30天／离线未知提交只查回执子集通过。证据 /Users/boyden/Documents/PaperDesk/archive/engineering/ENG-20261127-014/release-readiness/client-safety-preflight/run-2/result.json 。这是工程真实模块＋受控Chrome storage边界复现，不是真实已装Chrome验收或新增QA缺陷编号。
已沿原19项失败重试授权直接开修，原记录先写plan并交a15实现、a16保原红。只修尚未发布的work/extension/background.js和必要专项：失败后下一次明确动作可重新读取持久状态，校验／持久成功后才使用成功状态；保恢复点、任务／请求身份、配对及期限，不清storage、不重配、不重传unknown。A20／21／22代码保持r10字节，修后交相对r10精确客户端增量及固定包，原GUI／结构有效范围由QA按字节复用，不反复撤回已收材料。
工程原记录 /Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-27-014-product-followup-delivery.md#extension-migration-retry-plan 。无实际客户端／8421／正式资料／真实提供方／Git操作。自动发布授权继续，需完成这条既有客户端安全失败恢复及原新鲜全点／还原／迁移节点；实际浏览器／用户宿主换版核验仍在切换后，不形成循环。无需用户配置或重复Send，QA结果仍只PM。
```

ENG014已实际送PM／QA，两方isError=false，准确正文和回执在extension-load-retry/eng014-final.txt、eng014-delivery.json；r10原接测不撤回。PM029要求本轮Chrome／IAB由QA独占，根已结束浏览器activity并暂停所有绑定／native／CUA动作，改做扩展增量及获准服务器／MCP只读与文件预置。之前绑定即使只读也建立会话，不应与QA并行；原观察保留，不归咎用户配置、不停止其他自动化。切换前输入／阅读状态由QA结束后单一接手方观察，不用后端元数据冒充全页面已保全。

### PM030：A22数值稳定同来源匹配plan

QA024已在r10完成原真实大稿链限定PASS：两次503、刷新／关页恢复75,639字、唯一原task／result笔记和重开，提供方始终1次，旧笔记／B保全。另在收藏后的fresh页面正常重选同两行时，实际top只差约4.9e-9却因完整rect JSON严格比较漏认而又生成；此仍是A22剩余FAIL，不解释为主动重译。原精确比较的工程测试不足以覆盖真实浮点误差，保原证据并修实现，不抹除原链PASS。

a22继续唯一选区匹配实现，先读取实际两份batch和当前定位／坐标规则，再用有界数值稳定匹配保同paper／PDF／page／quote／矩形位置，不只按文本合并，不改用户存下的来源或新建平行身份协议。核原4.9e-9实际样例、同文异位／不同页／替换PDF及明确重译，检查按需私稿恢复身份不退化。与a15客户端重试按文件所有权并行，r11尚未冻结，可安全合为一份相对r10增量；原r10不撤。根调整包校验／必要网页增量测试及构建，原未变后端／MCP证据只按字节复用，真实浏览器由QA独占。

同来源私稿核对的有限实施边界：先用实际浮点差异证明旧editDraftKey随完整snapshot变化，若能复现原稿漏恢复，允许在主动Edit时按已匹配的真实task/result查询其当前、可靠归属selection稿的原key，再沿现store／CAS读取，不增加普通结果预读。只在现有草稿helper／routes追加有限查询；task/result必须属当前paper／PDF，候选经原统一结构／hash／owner验证，未知非空不动，多份可靠匹配明确报告不能猜覆盖。无新草稿格式／索引／双key运行回退，不扩恢复平台。若因此改后端，根重新跑完整冻结回归而不借r10后端PASS；r11合一候选仍未冻结，原r10有效结果按实际字节／范围保留。

PM031转QA025独立节点：r10 A20／A21共19材料／对照＋2运行后删除路径21限定PASS、0FAIL；42次健康新进程是支持证据，不另算42用户流程。原字节、B CAS／同ID真重启、257B一次升级、0B等保持原样例／范围，不扩任意历史格式。A22原75,639字两次503→刷新／关页→零额外生成恢复→唯一原task/result收藏及fresh重开PASS，历史503／关闭迟到／主动重译保个人正文亦为限定PASS；坐标浮点邻接仍FAIL，r10整体未放行。实际汇总root-scope-results.json归QA原r10档案，根只引用不改QA结论。下一候选为同一r11增量，不全量重跑已验GUI，helper原验证函数保持不变并保精确差异供QA复用判定。

开发专项收尾：扩展最终background SHA `3cf503c9854aa4e47f81ab1bc534edbb939f6e193e499bd8f9852d3552515bf1`，新增7专项／全扩展158 PASS。除3个迁移写失败缓存外，真实受控模块另证最后persist失败提前成功、及session.get被hold时并发state／Save提前发出请求；现按一个loading屏障等待完整初始化，失败仍抛原错且下次持久重读，不清storage／改身份。a16以最终同SHA复放原9检查＋4写阶段均通过，run-6保来源及模拟层限定，不冒实际Chrome通过。r10原红与fa4中间绿保持原指纹。

A22最终后端原key查询SHA `053a9962b68d393dec12b4a8561372de92dbf5b3b466f18e62de0e9d1d5fa8e8`，只新增selection_key与一条只读路由，核result／batch／paper／已知当前PDF／原稿key-hash／任务链；原10函数和旧15路由函数逐一AST及函数字节不变。实际4.9e-9还使原私稿key从ce443eec…变847ba02b…的最小红已保，现仅主动Edit查回原key再走原store/CAS；未知几何不匹配、不改原source rects，多份／未知PDF明确拒绝且原材料不动。9新后端＋57草稿相邻66 PASS，16前端＋66相邻82 PASS、全web1240 PASS，QA实际B75,639字与漂移快照的组件回放17 PASS、生成边界0。首次全web仅旧dictionary-audio静态regex仍断言snapshot而失败1项，已精确改该一条表达式并保原FAIL，重跑全绿；不把它写成发音功能修复。root只加4条对应英文，其他内容不改。完整指纹／原始命令／限制见numeric-followup/result.json、own.diff。

r11已冻结1088源、相对r10精确10路径（含扩展1、两新增测试及必要草稿查询／选区／翻译和静态测试），整清单／最终源和测试已读回，无新测试配旧源码。鉴于新增后端只读定位，根已重新执行完整runner，schema隔离实际46表DDL不变，正式dist、已装客户端及8421均未切。包和根回归最终结果下一节点再记，不预写PASS。

<a id="stable-selection-client-fixed-r11"></a>
### r11固定增量及独立提测

唯一后续固定包`archive/engineering/ENG-20261127-014/handoff-r11/eng014-r11-candidate.tar.gz`，SHA256 **`7ed2e16e970749439e77fc07e493a8b1ebb76eda555683c471f3bf03dfd10fa1`**。1088源／358构建，入口`/assets/index-C3D_FxWn.js`，后端`local-3d50f62f3e464732`；源码清单`974a8088…aa923`、内部冻结清单`655bc111…c0ee5`、构建清单`75b3bf71…a21b5`，完整SHA／三锁在handoff-r11/identity.json。相对r10严格10路径，精确前后SHA和patch随包；44客户端仅background.js变化、其余43及三锁相同，46表DDL／schema3／portable3相同。原r10不撤回，不用r11覆盖其已有材料。

根最终冻结全回归 **1801后端／1398网页扩展／33MCP、assets／build／imports全部PASS，0失败／错误／跳过**。证据`candidate-r11/archive/qa/runs/20261128-130856-922031-full/summary.json`；准确命令、PID12455／退出0、起止及范围在candidate-r11/runner-execution.json，全部源运行前后相同。根在同一候选另跑npm run build，日志release-build.log，正式app/dist不动；完整tar逐成员／类型／SHA读回。18501结束无监听并释放登记。上述新执行属于开发自测，不称独立验收或实际用户版通过。

包含关系与复用：r11完整包含r10，增量为数值稳定同来源、主动Edit原稿key查找、扩展同worker加载重试及其必要测试／中英错误；无新资料格式／索引／双key兼容，普通查看／直接收藏不预读私稿、不发生成。root-fixed-function-readback.json逐一核r10原10个edit_drafts函数和15个settings内层路由的AST／函数字节相同；只新增selection_key／selection_edit_draft。a17对最终053a…增加任务链的3行另跑5个实际API对照，旧d5指纹as-run保留。故原A20／21的21限定PASS与A15–19按未变行为供QA决定复用，不冒称新GUI执行。A22新增API及来源保存／按需恢复是本次受影响范围，须新包独立增量实测。

根使用openai-docs指引先核本机工具和`codex mcp --help`：当前CLI只列list/get/add/remove/login/logout/help，没有已证restart／reload命令；帮助中的PATH alias创建被沙箱拒绝，未改连接配置。此仅CLI能力观测，不推断GUI一定无单连接重载；等QA明确归还浏览器后再由单一接手方核支持动作，不杀所有宿主或绕浏览器限制。当前正式版本、输入／静默窗口、新鲜全点／还原／隔离迁移及真实客户端换版均仍未执行。

回退仍按原阶段：当前无正式迁移／写入，本次可按r10精确10路径及已保work-client原件回退开发代码；不reset共享树。正式从ENG012切换模型后禁止仅回退代码读取新库，须同一次新鲜完整点与匹配旧发布；已接受新写先保两份状态，不覆盖后来成果。相关验收及真实保全门槛满足即自动同包8421与匹配客户端，切换后核实际资源／宿主／原用户流程，不以health200或磁盘预置代交付。

#### MSG-20261128-ENG-015准确正文

```text
MSG-20261128-ENG-015｜原ENG014／HOF003-r4、HOF010-r2｜ENG → QA／PM
回复 MSG-20261128-PM-030、031，接续ENG014；唯一固定增量r11已完成可直接接测，r10不撤回。
包 /Users/boyden/Documents/PaperDesk/archive/engineering/ENG-20261127-014/handoff-r11/eng014-r11-candidate.tar.gz ，SHA256 7ed2e16e970749439e77fc07e493a8b1ebb76eda555683c471f3bf03dfd10fa1；1088源／358构建，index-C3D_FxWn.js，后端local-3d50f62f3e464732，schema／portable3及46表DDL不变。相对r10精确10路径，44客户端仅extension/background.js改变，其余43及三锁同字节；完整identity、清单、前后SHA／patch、自测和回退随包。
A22：按现有来源坐标1e-6尺度稳定识别实际4.9e-9噪声，仍核同paper／已知PDF／page／quote／矩形位置，不猜空几何，不按文本合并；显示／保存保原source。实际原QA私稿key漂移红已重现，仅主动Edit用真实result/task查可靠原key，再用原store／CAS，不改格式／索引、不双key回退；未知PDF／多份／异篇明确拒绝且原字节保留。原10个草稿函数及15旧路由函数字节／AST未变，新增只读查询受影响范围明确。
客户端：迁移写入／校验失败不缓存永久拒绝，解除后同worker可持久重读；最后persist失败不得提前成功，session恢复未完的并发state／Save共等同一loading。保配对／endpoint／请求ID／pending／unknown／30天与原来源过滤，不清storage／重配／重传unknown。真实模块工程原红／最终绿与旧producer复放见原release-readiness/client-safety-preflight及extension-load-retry；模拟Chrome API边界不冒真实已装层。
最终固定开发全runner1801后端／1398网页扩展／33MCP及assets／build／imports全PASS、0失败／错误／跳过；实际QA漂移坐标及75,639字组件回放亦有界通过。均不替独立QA。请保留r10 A20／21的21限定PASS、A22原大稿／关闭迟到／历史503等及A15–19未变有效范围；按最终差异决定复用，不全量重跑已验GUI。新包复测聚焦真实原生同源重选零再生成、不同位置／页／PDF、主动Edit原key续写／同ID及原来源收藏；扩展3迁移写阶段＋尾persist／校验和session屏障的同worker重试，核任务／请求／配对／期限保全。
记录 /Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-27-014-product-followup-delivery.md#stable-selection-client-fixed-r11 。Chrome／IAB继续QA独占，结束后明确单一接手方核切换前输入／阅读状态与实际版，根不并行绑定或CUA。新鲜一致全点、实际还原、隔离迁移及相关独立门槛满足后沿原授权自动同包8421与匹配客户端；实际宿主／资源核验在切换后，不能倒置或冒通过。当前无正式资料／实际客户端／8421／真实提供方／Git操作；未验及具体工具受阻继续分别保留。QA仍只向PM反馈，不索用户配置或重复Send。
```

ENG015已实际送QA／PM，两方isError=false，准确消息及回执在extension-load-retry/eng015-final.txt、eng015-delivery.json。QA已启动r11独立增量接收；记录发送／接收不等于通过。final-binding-r11.json明确qa_release=NOT_GRANTED；staged-r11仅预置并读回358构建＋44客户端共402输出、1044根非客户端源精确匹配，binding-as-staged与脚本as-run留evidence，未改正式dist或客户端。唯一功能状态段和工程索引已指r11，原QA历史段保原范围。

等待QA期间仅作获准正式只读元信息预检：对app/data的RO SQLite仅聚合状态，不读／打印正文或凭据，当前ai_turns为1 complete、本机／远程翻译任务均空、MCP操作2475 succeeded、扩展服务端回执均terminal；formal-work-metadata-r11.json保时点。最终helper仅调用只读drafts()观察为value／empty／unreadable均0，未执行migrate、cleanup或删除，原输出0600。此刻未见持久任务不等于浏览器无未保存输入，更不等于已建立停写窗口；UI保全及正式捕获须后续单一接手、重新核当时状态，不用这些观测越过发布门槛。

### A22正常PDF缩放重选剩余plan

r11独立接测已证4.9e-9原数值样例通过；实际PDF100%改110%后同页同两行重选仍只见翻译、没有Edit，原75,639字稿完整，QA没有再次生成绕过。QA的alternate-zoom-recovery-gap.json明确110值当前仅为真实DOM行边界，不冒生产adapter最终快照。此为A22普通阅读变化下的剩余实现问题，继续原任务，原r11及有效范围不撤、不覆写；后续固定包单独编号。

a22先核现有SelectionAdapter的坐标变换与来源定位、真实110选区的生产快照获取路径及已给原geometry，定位缩放变动为何漏认。优先复用当前可靠来源及几何判定，不盲目把全rect固定epsilon放大、不只按quote合并、不新建平行索引／格式。保不同位置／页／PDF、原task／result／私稿key与来源，主动Edit查原key及普通结果不预读边界不变。新样例与100/110／适宽相邻按实际可执行核，浏览器由QA独占；根／代理不并行绑定或改QA资料、未获新真实外发。若已有只读reader上下文可取得精确adapter选区，合法读取并区分DOM观察与生产快照，不新增诊断后门或为取样触发提供方。修复后新不可变增量交QA只测受影响来源匹配，扩展等已过范围按未变代码复用。

<a id="zoom-source-snapshot-request"></a>
#### MSG-20261128-ENG-016准确正文

```text
MSG-20261128-ENG-016｜原ENG014／A22｜ENG → PM／QA
回复MSG-20261128-PM-032，接ENG015及r11的110%现场，不撤r11或有效范围。
工程继续开工，未并行CUA、未重新生成或向用户要配置。源码已证当前get_reader(include_selection=true)不会提供geometry：ReaderPage host.selection先投影为page/quote，后端page_selection及_selection同样不回rects。不能取它后冒称Adapter精确矩形，也不为取样新增诊断协议或后门。
供QA原现场合法取样：如果reader/prepare当前没有精确源，可在自制隔离库对同一原生110选区使用现有高亮动作，读取实际新增highlight note的segments/rects及受控请求元数据，与原100% source并存；只产生明确自制测试笔记，不调用提供方，不改原批次或私稿，按原测试清理自有记录。请标明这是笔记保存链路输出，核正常坐标校验是否保持原值，不把DOM行bounds冒生产快照。工具不具备就保具体边界，工程继续查当前坐标变换，用户无需提供配置。
已按PM032把100/110往返、适宽、侧栏宽度与滚动列同一有界修复验证，仍保同文异位／页／旧PDF负对照、原task/result／key／唯一收藏和来源；不盲放大epsilon、不按zoom加分支、不另造索引或粗并文字。客户端独立复测仍可继续，QA只回PM，浏览器仍QA独占。
原记录 /Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-27-014-product-followup-delivery.md ，A22正常PDF缩放重选剩余plan。下一不可变增量尚未冻结；原新鲜一致保全／实际还原／隔离迁移及相关验收后自动8421和实际版核验节点不变，未验不PASS。
```

ENG016已实际送两方isError=false，准确原文及回执在zoom-followup/eng016-final.txt、eng016-delivery.json。PM033／QA已提供正常高亮保存链的actual100-110-product-source-comparison.json：真实110宽度差约0.85%，不再是DOM猜测，原自制高亮已由QA清理、原结果／B稿精确保留，phase2 provider0。工程按同一个SelectionAdapter／同一selected segments流及后端不改坐标的保存校验核对，固定四数值比较在真实product pair返回不匹配，是恢复卡片缺入口的充分失败路径；不冒称已确定浏览器字体变化唯一物理根因，也未去改全局坐标模型。

<a id="unknown-receipt-repair-plan"></a>
### PM035／RT09–RT10未确认回执保全修复plan

架构师兼任开发接续原客户端任务，r12及其A22独立复测不撤。QA已用真实后端契约确认lookup 200 unknown、旧submit 410且后端没有重执行；完整worker却自动fetch／upload，继而转failed、设置completedAt，Retry再次上传并可被clearFinished／30天误清。这是未确认结果被错误降为终态，不冒称正式PDF正文丢失。

本批仅修当前未发布work/extension及必要专项：a15负责状态转换、原处Retry／restart与清理保护；a16只读核后端契约及原真实producer／完整worker重放，保原红绿与请求／配对／其他任务。根集成核同类入口、精确差异、固定身份及提测。unknown或缺失／过期回执保持原任务／请求与可恢复材料，未获确定结果不自动重传、不换请求或重配；已确认完成和明确取消仍按原规则清理，不统一无限保留所有failed，不新增墓碑／双协议。先覆盖首次提交与不确定重试的区别，再核pending丢回执和有托管文件的邻接。

验收为原实际contract与worker红样例、公开Retry、restart、clearFinished、30天边界及配对／B对照；源变化后执行相关扩展及网页回归，后端与构建仅在精确未变字节下复用并明确标注。交一份相对r12不可变增量，旧包不覆写。工程自测不代独立QA，Chrome继续QA独占。正式资料／8421／客户端尚不切；相关验收及新鲜一致全点、实际还原、隔离迁移满足后沿原授权自动部署，不索用户配置或Send。

PM036补充最小运行身份：同批将Importer manifest.version由通用0.1.0提升为本不可变候选专用0.1.13，复用现有About显示和worker state读取版本；配对名称不是运行证明，不要求重配。a15在其独占background的state答复加入native getManifest().version，根仅改manifest并在包中绑定版本／源码清单，实际读取交合法单一接手方。无新增常驻诊断、权限、管理入口或远控协议；修改客户端后不再复用旧0.1.0标签冒称已加载。MCP本批不改实现，既有实际catalog／初始化及源码身份按原运行核验条件保留，不用后端版本冒sidecar已重载。

PM037正常恢复对照补充：当前lookup对“合法窗口确未提交”和“过期回执已清”都只回unknown，客户端仅凭这个词或本机时钟不能作可靠区分。根兼任开发最小补现有unknown响应的服务端can_submit布尔，复用同一个require_executable；不增加端点、表、令牌或旧协议回退，submit原回执重放／最终过期守卫不变。只有用户本次明确Retry且服务端can_submit严格为true，才允许沿同key完成一次提交；自动重连／轮询始终只查，字段缺失／false仍保护，不换ID。a15负责该明确意图与worker衔接，根负责backend及真实ASGI新专项，a16复放新正反契约。故本批不再复用后端旧PASS，冻结后重新执行完整runner；r12源码／有效QA范围不撤。若新证据发现该最小保证不足，则保未知并记录具体缺口，不能用无条件重传恢复表面可用。

旧discovered首次Start的同包有限修复plan：a16已实证旧producer→epoch0转换→第一次Start出现410，并以当前writer/FSM证明严格discovered、attempts===0、reconcile===false、无pending／update从未发送；任何提交都先持久进入queued／fetching／importing，状态机无回discovered路径。因此只在用户第一次明确Start、该严格可信未提交候选的键已过期／lookup-only时，生成当前新操作键并原行保留全部来源／题名等元数据及本次文件夹选择，双击旧ID不再匹配。未知缺字段、queued／failed／cancelled／pending／update和一切reconcile任务均不沿此规则换键。不加新字段、表、别名或普通确认；这是尚未开始的新操作而非未知旧操作重试。a15在已停源基础补该有界分支与正反专项后再次停源，a16复放原红及未知不换键；冻结r13前合并，不改任何已发不可变包。

#### MSG-20261128-ENG-018准确正文

```text
MSG-20261128-ENG-018｜原ENG014／RT09–RT10｜ENG → PM／QA
回复MSG-20261128-PM-035、036、037；工程已实际修复并补正常恢复，不撤r12缩放复测。
原未知回执专项6红已转6绿，保持原请求／任务／配对及元数据，自动重连不再fetch/upload；pending失回执同类路径、原处Retry、clearFinished及30天保护一起处理，已确认完成和明确取消沿原规则。此为工程自测，非独立QA。
PM037的具体契约缺口：现有lookup把合法窗口未提交与过期回执都回200 unknown，不能只凭此或客户端时钟决定重传。已在同一lookup补服务端can_submit布尔，直接复用require_executable，不加端点／表／token；submit仍先查同键结果再做最终过期校验。只有本次明确Retry且服务端严格true，才允许沿同原key提交一次；自动查询、false或字段缺失保持不确定且零上传。新真实HTTP专项9例原8FAIL／1PASS；修改后连同原扩展后端邻接58PASS。后端已变化，r13冻结后会重跑完整runner，不沿用旧后端PASS。
PM036已将尚未发布Importer manifest设0.1.13，并在原worker state回native版本；既有About复用，不新增普通诊断／权限／重配。当前两代理分别实现与按真实契约复放；8421、已装客户端和浏览器均未动，Chrome仍QA独占。
另一个真实邻接缺口明确单列：旧producer的discovered记录经一次转换成为lookup-only的r1.0000键，用户第一次Start也会fetch/upload后410；这是尚未首次提交的新意图，不混作本次unknown重传缺陷或冒称已修。证据release-readiness/extension-unknown-review/r12-neighbors-clean/old-discovered-first-Start.json。将按现有“明确新意图可创建新请求、未确认旧提交不换键”的边界核最小修复；不通过重配、丢旧材料或给未知操作换键来消错。
计划／实际记录：/Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-27-014-product-followup-delivery.md#unknown-receipt-repair-plan 。下一产物为相对r12精确不可变增量、完整固定身份及新自测，再交QA原正反链复测；原自动实际版节点与新鲜保全／还原／迁移条件不变，未测不PASS，不索用户配置或Send。
```

### PM038／039实际只读浏览器接手

根先读QA原记录的明确移交及browser-handoff-to-eng-readonly.json，才接手；QA暂停CUA而继续非浏览器补验。只读检查了正式8421两篇当前阅读器和两库页：wcrpfc页1／100%、aemkkn页2／100%，两者Outline／AI，左右约282.55／559.52，可见问题输入均空且无对话框；两库页搜索与页码输入也空。DOM当前脚本分别为DJQToV7w、DW4_sRMj、ntZCrzvk、DW4_sRMj，说明已打开旧页并不全与磁盘当前发布同一资源，后续须保状态并核实际换版，不能只核服务返回的新HTML。

qopmnm原页的CDP绑定与定向只读DOM命令超时，未刷新／关闭／导航来绕过；该页当前输入仍未检查。原生只读切到两个PaperDesk页后，前台窗口另有变化，根停止原生交互，后续仅用已指明本地页的只读DOM，不留无关页面内容或凭据。现有Importer正常页面未在本次相关页清单中，实际worker版本未读，不猜已加载。证据为current-cutover-preflight/browser-readonly-after-qa-r12.json（私有0600，仅状态／输入长度及资源，不存正文）。此节点**不成立所有输入已保全**、不成立停写窗口或当时新鲜恢复点；尚未正式迁移／部署，根未生成、输入或主动编辑正式资料。CUA activity已结束，所有原用户页保持，浏览器角色接手仍ENG，后续需要再明确交回QA。

<a id="unknown-receipt-fixed-r13"></a>
### r13无回执保全／正常Retry固定候选

唯一有效固定包`archive/engineering/ENG-20261127-014/handoff-r13/eng014-r13-candidate.tar.gz` SHA256 **`b324a9d8ede0f308d15626c5e807ec07965f67f1eada586ee06b28060bd023c5`**。1090源／358构建，入口仍`/assets/index-B11Y8I3g.js`，后端`local-6aab9be124923b08`，Importer **0.1.13**；三锁、schema3／portable3和实际46表DDL不变。相对r12精确10路径：backend的lookup及两个后端测试文件（一个新增）、四个extension现有文件、三个extension测试文件（一个新增）。准确路径／前后SHA／patch及identity随包；44客户端仅background、tasks、popup-model、manifest四个变化，其余40和全部MCP不变。所有Web源码和358构建清单与r12相同，原r12包及A22限定独立通过不撤、不冒新执行。

根在最终冻结源**新执行1810后端／1429网页扩展／33MCP及assets／build／imports全PASS，0失败／错误／取消／跳过**，源码快照一致且运行前后未变。完整结果`candidate-r13/archive/qa/runs/20261128-134642-873949-full/summary.json`；runner PID36423退出0，准确命令及起止在candidate-r13/runner-execution.json。根另跑同候选全新Vite构建release-build.log，正式dist未动；隔离schema-r13.json实建46表同DDL。18501结束无监听且登记已释放。源码清单SHA`39479664…b50b61`、内部清单`38be6d16…c3d9a`、构建清单`630622af…e616`，完整SHA均在identity。tar逐成员／类型／SHA已读回。

实现与实际工程证据：自动unknown／410只查原回执，不读取／上传PDF，不将未知结果转可清终态；pending失回执保原pending材料；已有Retry就地可用且不改变已提交payload的文件夹。只有本次明确Retry＋status unknown＋服务端can_submit严格true，才按同原key读取／提交一次；本次内存意图在失败、取消或重启后不继承。服务端lookup仅复用原require_executable提供许可，submit仍先重放同键回执再最终检查窗口，不新增端点／表／令牌。确定完成／discarded、明确取消及确定未上传的PDF失败仍依原清理规则，只有真实未确认子集受保护；其他独立保存不被未知老任务堵住。首次Start只对严格可信、从未发送且键已过期的discovered新意图换当前键，原来源／题录／文件夹保全，双击旧ID无操作；其余状态或缺字段不换键。

a15的主6项原红转绿、首次Start另2项原红转绿，最终30专项／188扩展全通过；不是30个原失败都重现。e197阶段与最终53a10dc7…原件、SHA、own.diff保留在extension-unknown-receipt；manifest由根修改不冒代理成果。a16只读工程复放最终完整worker的8条限定流程／51支持布尔检查通过，另27次当前真实ASGI契约与12次原托管pending相邻调用／清理通过。完整worker消费实际ASGI响应class并有明确key echo适配，**不冒单一真实wire、已装Chrome或独立QA**；源PDF／B／配对／请求／元数据及托管pending保全范围详见extension-unknown-review/REPORT.md。新后端9例原8FAIL／1PASS，连原扩展后端邻接58PASS；首次从错误cwd导致的收集失败与旧unknown精确断言的1FAIL都留原日志，修正调用／新增metadata断言后全套通过，不当产品故障。

打包自核发现一次元数据错误：准备脚本虽然算出四个客户端差异，却沿用旧“仅background、其余43不变”的硬编码identity。根在登记或送出该包前发现并将**原字节及as-run脚本**完整隔离至package-attempts/r13-client-metadata-invalid（旧SHA d3ab5a4a…7fc0a、INVALID_NEVER_SUBMITTED）；修正打包元数据后用同一未变冻结源重新生成并逐项核对当前b324a9d8…包。失败产物从未交QA或部署，不能使用旧SHA；不覆写其原证据、不重跑无源码变化的业务测试冒新结果。

回退：目前无正式资料、实际客户端或8421更新；可由r12精确10路径原件恢复本次开发代码，不能reset混合工作区。正式切换后仍禁止仅回旧代码读新库，须匹配当次新鲜一致全点；已接受新写先保两套状态再处理，不覆盖新成果。当前独立QA／新鲜保全与实际迁移门槛仍未放行，QA按原unknown正反链复测，原A22等按未变范围保留。

实际能力补记：合法单一接手后的qopmnm只读截图也因同一CDP focus超时失败，未刷新／关闭。根据正式连接的非敏感origin和原manifest普通popup路径，根尝试用浏览器工具打开已装Importer正常面板；工具明确拒绝chrome-extension协议（仅允许http／https），未创建成功、未读改配对／权限、未绕其他表面或内部管理接口。实际worker身份／当前客户端保全仍未验，不将0.1.0连接名称当运行证明；此具体工具限制不是产品FAIL，不要求用户反复配置。其余代码／QA工作继续，相关QA及届时新鲜一致保全／实际还原／隔离迁移后仍按已有授权自动切换同包，再核实际浏览器／宿主；未通不冒通过。

#### MSG-20261128-ENG-019准确正文

```text
MSG-20261128-ENG-019｜原ENG014／RT09–RT10｜ENG → QA／PM
回复MSG-20261128-PM-035、036、037、038、039及ENG018；r13唯一有效固定候选已齐，可直接独立接测，r12及A22有效范围不撤。
包 /Users/boyden/Documents/PaperDesk/archive/engineering/ENG-20261127-014/handoff-r13/eng014-r13-candidate.tar.gz ，SHA256 b324a9d8ede0f308d15626c5e807ec07965f67f1eada586ee06b28060bd023c5。1090源码／358构建，index-B11Y8I3g.js，后端local-6aab9be124923b08，Importer0.1.13；schema3／portable3／46表DDL和三锁不变。相对r12精确10路径；44客户端仅background/tasks/popup-model/manifest四个变化，其余40及全部MCP／Web同字节，构建清单与r12相同。identity、精确delta／patch、依赖、自测及回退均随包。
自动unknown／410仅查原回执，不取PDF／上传，不把未知改成可清终态；pending原材料、任务／请求、配对、来源与原payload保持。仅本次明确Retry且lookup.status=unknown、服务端can_submit严格true，才沿原key提交一次；缺失／false／失败／取消／重启不继承许可。lookup以原require_executable判窗口，submit继续先重放同键结果再最终校验，无新端点／表／token或永久墓碑。明确完成／discarded、取消及确定未上传失败沿原清理，不把所有failed永久保留。
旧discovered第一次Start的实际邻接也已修：只对严格discovered、attempts===0、reconcile===false、无pending/update且合法r1已到期的从未发送候选，用户首次明确Start建立当前新意图键，原行保全部来源／题录／本次folders，双击旧ID不再操作；未知缺字段或任何曾执行状态不换键。不是为未知提交换键或重配。Importer复用原state返回native manifest.version和既有About，0.1.13与本包唯一绑定，无额外诊断／权限。
最终冻结新完整1810后端／1429网页扩展／33MCP及assets／build／imports全PASS、0失败／错误／跳过，源码运行前后同一；全新构建、隔离46表及tar逐成员SHA读回完成。原6主红和首次Start2红均转绿，开发30专项／188扩展；工程代理另8条完整worker流程与27次实际ASGI许可／12次托管pending邻接通过，层级及响应class适配已明示，不代真实wire、已装Chrome或独立QA。原红／中间绿保留。打包自核抓到一次客户端计数硬编码错误，原无效包及脚本已隔离INVALID_NEVER_SUBMITTED；从未交QA，唯一本条b324…有效，不用旧d3ab…SHA。
请复用QA028过期／逻辑到期／物理清回执、原真实producer、公开Retry/restart/clearFinished/30天／配对与B；同时用QA031合法键实际契约验自动重连仍零上传、明确Retry同key一次完成、丢回包后只查同结果。核pending、首次Start严格正反、明确取消／已确认可清、版本state；按精确差异复用QA029 A22及其他未变范围，不无差别重跑原GUI。QA继续只向PM反馈，浏览器不自动夺回。
原记录 /Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-27-014-product-followup-delivery.md#unknown-receipt-fixed-r13 。根已先读QA030移交才只读预检：四个原8421页可读，可见输入空但已加载资源混有旧版；qopmnm原页绑定／DOM／截图均CDP超时，未刷新关闭，当前输入未核。已装Importer正常popup被工具URL策略明确拒绝chrome-extension协议，未绕行／改配对／权限，实际worker身份未核。详细边界在browser-readonly-after-qa-r12.json，不归咎用户配置、不冒输入已保全。
私有staged-r13已核402输出及1046根非客户端源，正式dist／已装客户端／8421仍未切。相关独立安全与当时新鲜一致全点、实际还原／隔离迁移条件满足后仍按原授权自动同包部署及匹配客户端，再明确交回QA核实际资源／用户宿主；提前预检不代该节点。当前P1未获QA放行，具体工具未通继续保留，不索用户配置或重复Send。
```

ENG019已实际送QA／PM，两方isError=false，准确原文及回执在extension-unknown-receipt/eng019-final.txt、eng019-delivery.json；QA已独立接收b324…并继续原正反链，不把送达当PASS。final-binding-r13.json为qa_release NOT_GRANTED；staged-r13仅私有预置并读回358构建＋44客户端共402输出、1046根非客户端源同冻结源，binding与stage脚本as-run已另存，不改正式服务／客户端。

进一步有限只读观察：仅对原http qopmnm页，按正常原生Window菜单选已观察到的PaperDesk窗口和原中文标签，AX确认地址与空HTML容器，仅有Grammarly integration，没有渲染的PaperDesk输入／编辑器或控件。未重载／关闭／导航；CDP及脚本状态仍无法读。返回原库页的尝试被工具以“用户已改变Chrome”拒绝，根立即停原生动作，不追焦、不重试。此不同于被策略阻止的extension内部页，根没有经原生表面检查Importer或绕其限制。记录追加至同一browser-readonly-after-qa-r12.json，不将“无可见输入”扩大成任意隐藏内存状态保证；当时新鲜停写／恢复点及实际换版仍未执行。

### PM041实际保全准备节点

已读QA原记录r13最终限定RETEST_PASS：后端7、主worker13、邻接16、初始化8及旧候选精确键后端绑定／重启续接分别保粒度，不加成GUI或实际已装通过；两额外夹具PROBE_ERROR已有修夹具后2PASS，原错误不覆盖。根按PM041继续正式准备，不再等待Send。

当下正式身份实际读回PID69029／app/data，配套get_status仍local-5c5ec6a93be93022／32工具，与ENG012/r3冻结后端逐字节计算一致；旧服务cwd仍canonical app。正式任务计数仅terminal、现有管理私稿全纳入即将捕获的数据目录，记录formal-metadata-r13.json只是只读观测，不冒全客户端暂停。当前44目标客户端中21路径待装，实际旧受管源40个、另一个.DS_Store；无旧受管废弃路径。原浏览器四页最后可见编辑输入空，qopmnm正常原生AX为空容器、保留不重载，不能靠此宣称任意隐藏内存已读取。

实际执行准备preserve-formal-r13.py：先保存匹配旧后端源码／当前正式dist／当前canonical客户端及逐文件SHA，重新核实际PID／数据目录／cwd、非终态任务；只优雅停该旧后端，核进程退出、8421无监听和SQLite/WAL/SHM无其他持有者。此停写只指该数据源的业务写入暂停，不杀Chrome／宿主、也不读profile；原页面全保持。对完整app/data用既有capture helper建立新鲜私有0700点，纳入全部管理私稿／配置／数据库／资源，实际另处还原、旧代码核验及r13隔离迁移／清扫；按完整内容／来源／ID／文件／私稿校验，不改正式模型。已知输入由完整管理材料及未改原页面保护，不用空控件替代全目录。

客户端重载存在工具真实限制，故该准备脚本成功／失败均以匹配**旧代码＋尚未迁移的正式库**恢复网站可用，避免让网站停着等人工界面步骤；这不是新库的代码回退。验证后才准备canonical客户端，最后若确需人工只交已有Importer同路径重载，不卸载／重配，实际新模型切换另取当时一致点／确认源未变。脚本绝不自动用旧代码打开新模型。宿主应用com.openai.codex的正常原生UI也已被工具明确拒绝，未改用进程信号或隐藏接口；现有MCP单连接重载仍不可代做。官方文档的现有设置位置为Settings→MCP servers、Restart（https://learn.chatgpt.com/docs/extend/mcp?surface=cli），只作最小操作依据，不冒实际该连接控件已验证或全宿主可安全重启。其他已验服务器能力不被这项展示／界面限制重开。

正式准备首次实跑已留现场formal-preservation-r13-20261128T191028Z：核PID69029后优雅停服，SQLite持有者检查断言失败，**尚未调用capture helper、未迁移正式模型／安装新包**；脚本finally已用匹配旧代码恢复8421，实际旧服务PID51020、cwd为该点old-release/app，app/data不变。原包装脚本as-run及FAIL记录保留。根发现Python的`with sqlite3.connect(...)`只管理事务、不会关闭连接，导致这份检查脚本把自己的只读连接也留在“其他持有者”检查中；原通用断言未归档持有者stdout，不伪造其PID。随后同scope只读复现确认自有句柄在with后仍存在、显式close后消失（own-handle-reproduction.json），修为contextlib.closing；再增加异常持有者PID记录，改为显式传当前已核PID/cwd而非旧PID常量。不是产品迁移失败、不删除用户稿或数据库来过检查。下一次核实际新PID51020／匹配旧版本后重做新鲜点，旧失败目录不覆写。

<a id="formal-preservation-r13-result"></a>
### 正式新鲜恢复点、实际还原与隔离迁移已完成

第二次实跑formal-preservation-r13-20261128T191151Z成功，原件不覆写。真实定向停旧PID51020后，已核8421无监听、SQLite／WAL／SHM无持有者，正式app/data完整复制并用SQLite backup重建一致库；独立另处还原全部**1188文件／8,633,282,060字节、43表**，旧代码单独进程核验通过。再在第三份隔离副本实际执行r13 initialize及retention.sweep，**24用户表／稳定ID／来源、1178受保护资源与配置及编号映射**校验通过；恢复点与正式源再次比较一致。正式现场管理私稿为0，不往正式库造非空稿来凑覆盖；整个目录和未知材料均纳入完整点，非空／未知稿沿原隔离证据保其范围。真实新鲜点`recovery/result.json`明确formal_source_capture=true，formal_migration_performed=false，client_logical_restore=NOT_RUN。原始清单／内容只在0700私有点，正文／密钥不写档案。

已保匹配旧后端／正式dist／canonical客户端原件及逐文件SHA在该点old-release/app、old-code-and-clients.json；实际还原后旧、现两独立解释器／准确命令／输出均在recovery/commands.json、old-result.json、current-result.json。包装脚本与安装脚本as-run另存。为不让网站停着等受工具限制的界面步骤，脚本已恢复**旧代码＋尚未迁移正式库**，实际PID52385，cwd为该点old-release/app，数据仍canonical app/data；不是把旧代码连到新库，也未从恢复点覆盖任何新写。该恢复点是这次正式现场的真实保全，不是旧点或自制副本的冒充。旧版恢复服务后可能再接受正常写入，后续实际模型切换必须核当时源／重取一致点，不能把此刻点无限宣称新鲜。

随后在该点原件保护下，以r13有效包准备了canonical app：逐文件原子更新明确21个客户端路径，另外23个相同路径不动；44客户端及全1090源码逐个SHA相符，358构建也原子准备，权限清单与旧manifest相同，.DS_Store按原用户指令移除。**未移动node_modules、未改profile／连接／密钥或加载目录，未实际重载客户端、未将正式库迁为新模型、未激活新8421。** 结果为canonical-files-preparation/result.json的CANONICAL_FILES_PREPARED_NOT_RUNTIME_ACTIVATED；当前网站继续从匹配旧点提供旧版，不能拿canonical新文件当用户已看到新版。

从此app/extension及app/mcp是唯一当前源码；archive/work只是本批原始工程证据，不再供后续冻结覆盖canonical源。freeze-r13-as-run.py保留原动作，当前freeze.py已移除旧work overlay，后续直接冻结canonical app；固定r13包和清单不改。下一次保全脚本也按实际旧服务cwd取匹配旧dist，避免把已准备的新canonical dist错当旧运行包。

剩余最小不可代办动作：在Chrome对现有ID bjfghgfdlbmghepadjakehiggioahhoo的PaperDesk Importer重载同一目录`/Users/boyden/Documents/PaperDesk/app/extension`，新版本0.1.13，不卸载、不新增测试副本或重新配对；原请求／资料依本包既有升级前保全及校验。现有MCP配置仍指canonical app/mcp/server.mjs，宿主实际单连接Restart也受UI工具限制，不能广杀进程或改配置绕过；若界面有单项Restart只操作paperdesk，若只有整个应用重启则不代做。根将遵守工具要求实际请求人工接管，调用前这里只记待接管，不冒已经发生。完成后沿已有自动授权继续当时一致点／正式迁移和激活，再串行交回QA验实际资源、客户端／宿主；当前原qopmnm页保持不刷新不关闭，实际已装／用户宿主未核仍不PASS。

#### MSG-20261128-ENG-020准确正文

```text
MSG-20261128-ENG-020｜原ENG014／正式保全与客户端准备｜ENG → PM／QA
回复MSG-20261128-PM-041、042、043及QA033。已实际完成正式准备，不是旧点／模拟。
有效r13仍b324a9d8ede0f308d15626c5e807ec07965f67f1eada586ee06b28060bd023c5。正式新鲜点 /Users/boyden/Documents/PaperDesk/archive/engineering/ENG-20261127-014/release-readiness/formal-preservation-r13-20261128T191151Z ：43表、1188文件、8,633,282,060字节实际捕获／另处完整还原；旧代码和r13两独立进程分别核验，24用户表／内容来源／稳定ID、1178保护资源及配置、编号映射通过。全部管理私稿纳入；正式现场0稿，不造非空测试稿冒覆盖。recovery/result.json、old-result/current-result、manifest-private及命令在原点，0700保护，不外显正文／凭据。PM043的独立QA继续，工程PASS不代签。
首次准备因脚本自己未关闭RO SQLite连接触发占用检查，已中止且未迁移／安装；旧服务已恢复。原FAIL和as-run保留，真实只读复现后改contextlib.closing，本次新点成功；不把脚本问题算产品失败。第二次结束为避免停站等人工界面，已恢复匹配旧代码＋仍旧模型，当前8421 PID52385／app/data，cwd为该点old-release/app。不是旧代码打开新库，也未覆盖新写；服务恢复后点不能无限算新鲜，实际切换前再核／重取。
在该点原件保护下，canonical已原子准备21个明确差异客户端路径，其他23个相同路径不动；全1090源码／358构建／44客户端与固定r13逐项SHA相符，Importer manifest0.1.13，权限／配对／secret／加载目录不变，未移node_modules。结果canonical-files-preparation/result.json明确FILES_PREPARED_NOT_RUNTIME_ACTIVATED。旧实际服务仍从匹配旧点服务，正式数据模型／用户页面未激活r13。archive/work现只作证据，当前客户端源码唯一是app/extension及app/mcp，freeze已去掉旧work覆盖，as-run留原点。
剩余不可代做动作已收窄：Chrome重载现有ID bjfghgfdlbmghepadjakehiggioahhoo、目录/Users/boyden/Documents/PaperDesk/app/extension的PaperDesk Importer至0.1.13；不卸载、新装或重配。宿主应用UI亦被工具明确拒绝，现有paperdesk单连接Restart若有单项控制可由人工执行；没有则不点全局应用重启、不猜信号或隐藏接口。已查本机CLI与官方现有Settings→MCP servers／Restart说明，不编造支持工具。实际加载／私有客户端升级和宿主目录仍待核，不拿磁盘文件当运行成功。
原qopmnm页只读CDP不可用，正常原生AX已限一次看到空HTML容器／无编辑器；原页未刷新／关闭，工具报用户改变Chrome即停动作。其他四页最后可见编辑输入空，不能拿它代所有保全；完整管理材料已由真实点保留。无浏览器profile读取或绕内部页策略。
下一步按工具要求调用人工接管，仅交上述已有安装重载／单连接动作，不问配置、不让用户搬消息或再要Send。本消息发送时接管尚未调用，不冒已发生；实际工具回执及返回后续写原记录。旧版保持可用，相关恢复点独立结果与当时一致性满足后继续沿原授权自动正式迁移／激活同一r13，再明确交回QA核实际8421／Importer／用户宿主；所有未通边界保留。原记录 /Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-27-014-product-followup-delivery.md#formal-preservation-r13-result 。
```

<a id="scale-source-fixed-r12"></a>
### r12普通缩放同源固定增量

包`archive/engineering/ENG-20261127-014/handoff-r12/eng014-r12-candidate.tar.gz` SHA256 **`d4cec359ea4b4243b6577ca4d6dfbdc3be362461d0760ee9706bf6218559421b`**。1088源／358构建，入口`/assets/index-B11Y8I3g.js`，后端仍`local-3d50f62f3e464732`。相对r11只改selectionTranslation.js与其selection-result-resume.test.mjs；所有backend／44客户端／依赖锁、schema3／portable3及API／CAS／原key路径完全相同。三清单SHA与准确前后delta随包，不覆盖r11或旧证据。

改动语义：仍先核已知同PDF／paper／page／quote及有效逐行坐标；微差快路径外要求同行起点相近且文本范围强重叠（IoU≥95%），不把宽高每个浮点值当永久身份。不按zoom加分支、不只按文字合并、不重写原source、不新建索引／格式。实际100／110 product pair在原r11函数失败、当前函数命中原task／source；原4.9e-9仍通过，原B75,639字恢复／原key／原source明确收藏组件回放18 PASS。全web1241 PASS；a17在冻结df9bed87…上21个工程几何对照通过，强重叠但另一glyph起点仍不匹配，跨页／旧PDF／未知／空／非法坐标拒绝，所有输入与存储来源原样；不代独立GUI。

根本次**新执行1399网页／扩展测试及全新Vite构建PASS、0失败／取消／跳过**，准确命令、PID、起止、源码前后校验在candidate-r12/javascript-run.json，日志javascript-all.log与release-build.log。仅此两路径变化，后端1801／MCP33／imports／46表DDL按r11未改字节复用，未重跑、不写成新执行。self-test.json／result.json显式标REUSED_EXACT_R11，包逐成员／类型／SHA读回。没有新测试监听端口，没有改正式dist、已装客户端、8421、提供方或Git。

本次回退仅r11两路径精确源码delta与对应构建，尚无正式资料操作；实际全产品模型从ENG012切换后的回退仍须同次新鲜全点及匹配旧代码，不覆盖新写。QA下一节点只接r12受影响来源范围，复用已过A20／21及客户端等未变行为，由其按实际结果决定；100／110往返、适宽／侧栏宽度变化／滚动后同源查看／Edit原稿／唯一收藏及同文异位／页／PDF负对照须真操作，未验不PASS。原新鲜全点、实际还原、隔离迁移与获准自动8421／匹配客户端／实际用户版核验顺序不变。

#### MSG-20261128-ENG-017准确正文

```text
MSG-20261128-ENG-017｜HOF-20261126-003/r4、HOF-20261127-010/r2｜ENG → QA／PM
回复MSG-20261128-PM-032、033及ENG016；r12来源缩放固定增量可直接接测，r11及有效范围不撤回。
包 /Users/boyden/Documents/PaperDesk/archive/engineering/ENG-20261127-014/handoff-r12/eng014-r12-candidate.tar.gz ，SHA256 d4cec359ea4b4243b6577ca4d6dfbdc3be362461d0760ee9706bf6218559421b；1088源／358构建，index-B11Y8I3g.js，后端仍local-3d50f62f3e464732。相对r11仅selectionTranslation.js及其单测两路径；backend、原key/API/CAS、44客户端、三锁、schema／portable3和46表DDL全部未变，精确清单／diff／身份／证据随包。
已核正常翻译和高亮共用的选区保存流；真实100/110 product pair可使r11严格四坐标比较失败。现不将字体绘制的宽高当永久身份：同已知PDF/paper/page/quote，逐行同起点且范围强重叠才复用；不是放大全轴EPS，不按zoom分支或文字粗并，原source和原result/task/key不变。真实pair原样红转绿、原4.9e-9通过；强重叠但不同起点、异页/PDF及无效坐标负对照保持，原B75,639字组件恢复与原key/来源收藏18PASS。工程复核不是独立浏览器验收。
新执行冻结全网页／扩展1399测试及fresh build PASS、0失败／取消／跳过。后端1801／MCP33／imports及schema按精确未改r11复用，self-test与result明确标REUSED，未冒称本次重跑。请按PM032对实际100/110往返、适宽、侧栏宽度及滚动后的同原文查看→零重生成→Edit原key续写→唯一原对象收藏/重开和来源核一条完整链，保同文异位/页/旧PDF对照；未变的A20/21和扩展已验范围可由QA按字节复用，不反复全量GUI。
原记录 /Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-27-014-product-followup-delivery.md#scale-source-fixed-r12 。Chrome／IAB仍QA独占，结束后明确单一接手方；根只做文件／服务元数据准备，不并行CUA。相关独立验收、新鲜一致全点／实际还原／隔离迁移完成即沿原授权自动同包8421及匹配客户端，再核实际资源／用户宿主／原输入阅读状态。当前未正式资料、客户端、8421、真实提供方或Git操作；未知／工具受阻不改PASS，不向用户问配置或重复Send，QA仍只回PM。
```


<a id="r13-activation-preparation"></a>
### QA034恢复点收口与PM046串行控制／正式激活准备

已实读[QA034独立数据保全结果](../qa/2026-11-26-001-whole-product-review-assessment.md#r13-formal-preservation-independent)：1188文件／8,633,282,060字节、1178保护资源、旧43表语义与24用户表／稳定ID／来源、两新OS进程迁移及二次稳定均限范围通过。真实点0稿，合成有效／未知哨兵仅QA副本；不将其冒真实用户稿。内部before-stable单DB为schema3中间阶段，不能配旧代码当schema2全点；若回退须同次完整preserved/restored＋旧匹配代码文件，先另保可能的新写。当前仍未正式迁移或r13运行激活。

本根已实际成功调用core tab.requestUserTakeover，随后人工等待期间未再操作CUA；前一次错误为包装绑定变量不存在，未改变用户页面。用户归还后PM046明确桌面／浏览器唯一操作方为PM，ENG和QA保持零CUA；归还控制不等于Importer重载或MCP重启已完成，不据此自动提前激活。前次回复所给ChatGPT菜单不是已观察到的Codex路径，已向用户明确更正：仅实际可见paperdesk单连接Restart，否则跳过，不全局重启、改配置或绕工具限制。

兼任开发在等待PM的自有文件链期间，只准备原发布脚本，不改冻结r13或正式资料。沿原preserve-formal-r13.py加入显式--activate：默认仍只保全并恢复旧服务；显式激活在stop前逐一核canonical全部源和构建的固定SHA，在同一次已停写窗口取新点、实际还原和隔离迁移后，复用既有current worker初始化并验证正式资料，再以canonical代码启动8421、核实际HTML/JS。任何formal initialize开始后，异常路径都不再自动启动旧码或从备份覆盖当前库；仅定向停止自己启动的新进程并保留当前资料／完整旧点及失败证据。界面／客户端和用户宿主实际核验仍另列NOT_RUN，不拿health或资源一致当实际GUI通过。

为保全材料身份准确，同次旧runtime的源／dist／旧客户端原件保留同一old-release；已经准备为r13的canonical客户端另存canonical-clients-before-cutover，不能把当前新文件误标旧客户端。quiescence说明同步改为“此前页面观察仅历史证据”，不在下一次执行中复制“fresh四页空输入”的过时断言。初次patch上下文校验失败，无部分写入；修正后语法与--help已通过。改前脚本、静态结果归release-readiness/current-cutover-preflight/activation-preparation/；工程只读代理审查进行中，不代独立QA。实际--activate尚未执行、正式服务未因本准备停止、新包和既有证据不变。

发布脚本邻接复核已修两处实际准备缺口：保全时不再把已准备的新canonical客户端覆盖进old-release原件；捕获验证后、正式initialize前再次绑定完整源／构建／helper，并核全部非DB文件（含私稿）的集合与SHA和DB集合，防止长验证期间混合工作区变化被当同一候选。停写句柄检查覆盖目录内所有SQLite／WAL／SHM。最终脚本SHA `150461627c9127c793ba42619a78954c2c311b4a232fd3313770c214cc340a34`，语法／--help及固定1090源358构建只读检查通过；尚无真实激活执行或GUI结论。脚本中的停写true标记只记录已验证HTTP服务停止，不替代PM046结束后的真实界面／客户端交接事实。

#### MSG-20261128-ENG-021准确正文

```text
MSG-20261128-ENG-021｜原ENG014／r13实际切换脚本就绪｜ENG → PM
回复MSG-20261128-PM-044、046；采用QA034真实恢复点限定PASS及其回退边界，未再重跑冻结业务测试。
PM046期间本人及工程代理零CUA、零正式资料／服务改动；用户归还不被当作Importer重载或MCP重启证据。已准备同一preserve-formal-r13.py的显式--activate节点：先逐项核1090源／358构建及helper、取当时新鲜完整点并实际还原／隔离迁移；同一停写窗口内再次核候选和全部非DB文件／私稿后才正式初始化及启动。默认仍只保全并恢复旧服务，不会因准备脚本更新提前切版。
两名工程角色复核补齐旧client原件不能被canonical新client覆盖、长验证后需重核私稿／包身份两处关口；最终脚本SHA150461627c9127c793ba42619a78954c2c311b4a232fd3313770c214cc340a34。语法／--help与1090/358逐项SHA只读检查PASS，有限静态复核无剩余必须修项；不冒真实激活执行或独立QA。formal初始化一开始即禁止自动起旧码／覆盖当前数据；故障仅定向停自己新进程，保当前材料和完整旧点。回旧版只认完整schema2全点和匹配旧文件，内部schema3 before-stable单DB不能代替；可能的新写先另保。
固定r13仍b324a9d8…不变，实际模型／8421尚未启用r13。请完成当前自有文件出口测试后明确串行交回ENG；届时按事实核现有Importer／输入状态，再沿已有授权推进新鲜点及同包激活，不再要Send或重复配置。仅实际可读取的客户端／宿主身份才记通过，未验保持原范围。
原记录 /Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-27-014-product-followup-delivery.md#r13-activation-preparation ，ops材料在release-readiness/current-cutover-preflight/activation-preparation/。本通知非新包提测或要求重跑旧GUI，QA仍只向PM反馈。
```

ENG021已按持续项目通信授权准确全文工具送达PM，isError=false，正文SHA da79cbe0bc193a057ed3832e52f4b594a1b5ed4ccafe54888a81f9fdfb8bde8b，原回执activation-preparation/eng021-delivery.json。无新候选／业务源码改动，无正式操作或CUA。

工程代理最终有限只读审查已收口，绑定preserver1504616，报告release-readiness/ops-review-r13.json（SHA163285d120ff264467fc11bfb45e3464eb0f232ae6a95c3a1639bb5b4f8c94eb）及ops-review-r13.md。初始三处静态准备缺口均已在同脚本修正后读回，无剩余必须修项；只剩PM046结束／真实输入与客户端交接的运行前事实条件，不代运行验收。代理首次报告写入因系统python编码解析失败未产文件，随后固定解释器成功，仅自有报告，未改正式资料／服务。


<a id="r13-actual-activation"></a>
### PM047归还后正式激活执行节点

PM047已明确结束活动并串行交回ENG；仅PM原Chrome自制18500标签1132834275已定向关闭，原正式页面未刷新／关闭。浏览器session重置后ID重新分配，旧3现为MCP Apps，已据实际inventory改选Chrome1，不把旧id强当Chrome。四个原正式页面本轮DOM只读检查均可读，两library文本搜索空、两reader composer空；aemkkn page2/100、wcrpfc page1/100及实际separator位置已记录。qopmnm保持原样且不重复已知失败探测，不冒其不可见内存已经保全。

本轮本机元数据首次被sandbox EPERM阻断，尚未进行任何服务／资料操作；随后按既有授权使用沙箱升级执行固定解释器只读复核成功：当前PID52385、cwd191151Z旧点old-release/app、data仍canonical，AI1 complete、MCP2475 succeeded、其余翻译任务0，管理稿0。实际MCP旧status仍32能力／local-5c5ec6a93be93022。现有Importer内部页及宿主UI实际身份受工具边界仍未读，不将用户归还当已重载；本节点只将已验证固定源码／构建与正式模型、服务切换实际执行，配套客户端磁盘已匹配，实际客户端／宿主激活另待切换后读取，不能称整套交付通过。

沿PM041／042／047及用户持续自动部署授权，运行原preserver显式--activate，绑定已核PID52385和准确旧cwd，script-as-run已另保；同一次停止窗口内新全点→实际还原→隔离迁移→重核全部源／构建／私稿→正式initialize及verify→canonical8421。不会用此前恢复后已允许写入的191151Z点代替本轮新点；任何formal初始化后失败禁止旧码自动恢复／覆盖。原用户页不自动全刷，后续用canonical stable ID安全核验实际页面并明确串行交QA。执行结果尚待，不预写PASS。

#### 实际执行结果：8421同一r13已激活，实际客户端独立验收待接续

本次脚本exit0。新正式恢复／切换点为release-readiness/formal-preservation-r13-20261128T220326Z：捕获PID39477，43表／1188文件／8,633,282,061字节，实际还原／隔离迁移及24用户表／1178资源／稳定ID／编号映射校验PASS，现场稿0。这是本次新点，未复用恢复旧服务后已有可能新写的191151Z点。正式worker在同一停写窗口执行和复核PASS后才启动canonical app，新PID40294；actual MCP get_status读local-6aab9be124923b08、r1请求规则／720h制品。execution／quiescence／命令／捕获及正式worker结果在新点；原脚本未走旧服务恢复分支，formal初始化后禁止自动旧码或覆盖数据。

实际Chrome原reader aem与wcr输入再次核空后改用原稳定paper_id新地址，不新增短号跳转。均核B11实际资源和PDF canvas；保原页码2／1、100%、separator x282.5426／1177.9332及AI页签。两原library文本输入空后reload，均核B11、50行、无alert。aem Details→BibTeX实际点击显示一个内联代码块，中间562字后稳定564字，无Fetching；该公开DOI10.1002/path.70120原明确Send授权仍有效，未发送正文／笔记。随后Translate一行显示当前页2／Chinese／Translate／Microsoft，截图布局正常，无提供方执行；最后恢复原AI页签。原历史未知来源提示保留，未新生成回答。未测实际复制粘贴／RIS／真实模型，不冒PASS。wcr导航一次Detached后按文档重取同一已导航标签读回成功，未重复生成或清输入。qopmnm原页保持不刷不关。

正式库integrity ok／FK0，1177论文／4026笔记／78译文／5来源。首次自查误将全新空库夹具DDL字串当历史库升级逐字基准，raw比对失败保留ddl-raw-difference.json：六表为SQLite格式、列序及历史authors默认值差异。以同次真实源的隔离迁移库为正确基准，46表全部DDL逐字一致，见ddl-same-point-check.json；未修改业务源码或删约束，不误列新产品FAIL。GUI阅读／偏好／客户端checkpoint／引用缓存可能启站后真实写入，不声称所有表未变；回退前先保后续写入。

客户端边界：canonical44文件同包，但Importer内部页工具策略阻止，worker运行版本仍未取得。实际宿主get_status能到新backend不等于sidecar已更新；当前暴露set_reader_layout仍旧180–360／280–480及8–128键，actual-host-metadata.json明确PARTIAL。不猜重启信号、不全局杀宿主或读profile绕行、不重复问用户配置。PM自有Chrome18500标签1132834275已定向关闭，IAB当前清单无5，不冒本人关闭成功；用户可见下载／QuickLook按PM要求保留。

ENG所有CUA活动已结束，无人工接管待归还。browser-handoff-to-qa.json明确下一唯一浏览器方QA，ENG暂停直至明确交回。actual-web-result.json仅开发有限实页核验，不代独立QA或完整19项；新点与实际版本独立收口由QA按原节点接续，结果仍只向PM反馈，未通范围不改PASS。档案更新首次stdin脚本因编码解析失败、任何语句未执行；改用ASCII执行脚本读取UTF8记录后落盘，未改正式数据或候选。

#### MSG-20261128-ENG-022准确正文

```text
MSG-20261128-ENG-022｜原ENG014／r13正式8421已激活、实际版交QA｜ENG → QA／PM
回复MSG-20261128-PM-047，承接ENG021、QA034；不是另一份候选或提前伪签全量通过。
同一固定r13仍b324a9d8ede0f308d15626c5e807ec07965f67f1eada586ee06b28060bd023c5。已实际自动迁移／部署8421，canonical app进程PID40294，实际后端local-6aab9be124923b08，实际HTML/JS index-B11Y8I3g.js。1090源／358构建／44客户端文件绑定同包；已完成的原范围QA证据不撤、不重跑未变代码。
本次切换新点 /Users/boyden/Documents/PaperDesk/archive/engineering/ENG-20261127-014/release-readiness/formal-preservation-r13-20261128T220326Z ：停写后43表／1188文件／8,633,282,061字节实际捕获、完整另处还原及隔离迁移PASS，同一停止窗口内重核源／构建／全部非DB私稿材料后，正式worker再核24用户表／来源／稳定ID／1178资源PASS才开服务。管理稿0。新实际46表DDL与同源隔离升级逐字一致，integrity ok／FK0；1177论文／4026笔记／78译文／5来源。execution、quiescence、recovery、formal-migration-result、actual-web-result及actual-host-metadata均在新点。QA034此前真实点独立范围保留，本次新点工程执行不代独立QA。
Chrome四个原用户页实际核新B11：aem稳定ID f7d86c9a49ae47069f19a683ea8f64fc 页2/100%，wcr稳定ID 4f0602a524975bc18046a7872d974fce 页1/100%，PDF可见，原空composer／侧栏几何／AI页签保持；两library各50行、无alert。Details真实BibTeX内联与Translate一行入口／截图正常，均仅有限工程实际版核验。公开DOI10.1002/path.70120按原Send使用，不新增正文／笔记外发或生成。复制粘贴／RIS、Chrome真实文件、设备及完整19项仍原未验，不因本次可用冒PASS。
客户端实情：Importer canonical0.1.13文件已就位，受内部页工具限制尚未读到真实worker版本，不能称已重载；用户实际MCP get_status已到新backend/r1/720h，但宿主暴露目录仍180–360／280–480及8–128旧契约，故宿主重载仍PARTIAL。不要用backend响应代实际sidecar目录，不绕工具限制或向用户泛问配置。请QA只在合法可执行范围核实际运行版／客户端／宿主，真实缺项分列；需人工单连接重载等具体动作由PM协调，不反复Send。
浏览器现在明确串行交回QA：新点browser-handoff-to-qa.json已落盘，ENG全部CUA活动已结束，无人工接管待归还，ENG暂停CUA直至明确交回。当前Chrome连接ID1（session重置后先inventory），reader原tab1132832294／1132832664、library1132831890／1132833063；原qopmnm tab1132834010未核且保持原样，不刷新／关闭。PM自有Chrome1132834275已关闭，IAB当前无5；PM下载／QuickLook按要求保留。不得在正式库补测试数据或新调提供方，QA反馈仍只PM。
首次rawDDL探针误拿新建空库DDL字符串作历史升级基准而失败，ddl-raw-difference.json保留；修正为同次实际源隔离迁移基准后46表逐字相同，无业务改动或约束弱化，不列产品FAIL。新服务／实际阅读／偏好及缓存可能已接新写，回退先另保新成果；只认同次完整旧schema2点＋匹配旧文件，内部schema3单DB及旧码直接开新库均禁止。
原工程记录 /Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-27-014-product-followup-delivery.md#r13-actual-activation 。请直接接实际版限定核验与原剩余可执行项，已测／失败／受阻／未验分列，不等重复提测；实现失败沿原授权修复复测。
```


ENG022已准确全文实际工具送达QA和PM，两方isError=false；正文SHA ae17d5cf328a1ef3bfcd5bee07cf234a9890dbc99deb2fb835227276901eda07，回执在220326Z新点eng022-delivery.json。浏览器已明确交QA，ENG暂停CUA；不替QA签收或伪称实际版独立验收已过。


<a id="remaining-client-runtime-plan"></a>
### PM050／051：实际Importer／MCP／Chrome文件三项收口plan

沿原ENG014直接接续，不另起平行实现或全量复盘。正式r13仍已上线，原用户新写和已验网页／迁移不回退。PM049的人工接管等待期间全部零CUA；PM051随后明确用户归还，唯一下一桌面方为QA，ENG及代理仍零CUA。此次用户“继续”不证明Importer重载或MCP Restart已完成，保持现行证据边界。

分工与节点：根负责Importer既有运行版本入口核对、整合证据及必要最小修复；原a16代理仅用精确项目PID元数据／canonical源码和公开协议材料查MCP目录，不读凭据／全局argv／profile、不向宿主stdio注入请求或控制进程；原a15代理只用当前导出实现、同次原请求响应及原下载证据查Chrome文件链，先证实际实现错误才建议修，不以IAB或HTTP200替代Chrome、也不重复点击超时。各自只在release-readiness/client-runtime-followup/写独立调查材料，冻结r13和正式资料不动。

Importer已有最小运行标识：background state在原消息通道读取chrome.runtime.getManifest().version；About同样显示原生运行manifest。此处静态核对不等于已装0.1.13，仍由QA在合法可见入口实际核worker/配对/endpoint8421/原任务，不能用磁盘或连接旧名字冒运行证据。MCP按实际PID启动时刻与文件切换、模块目录构建时机分别判旧进程／宿主缓存已知和未知；可观察不到通道PID绑定就明确保留，不造诊断平台或热加载兼容支路。Chrome只收原同次文件证据；如保存对话框／Finder可执行，QA直接用普通原生路径核实际文件及内容，不遍历无关资料、不绕被禁止的内部页。

交付条件：给PM一份实际根因／最小下一动作及已知未知证据，确定业务错误则原授权下做最小固定增量、受影响自测及QA复测再按保全规则更新8421；无确定产品错误不盲改冻结下载／MCP代码。实际版本／文件结果由QA独立核，PASS／FAIL／BLOCKED／NOT_RUN不混写，不重问Send、配置或控制归还。


#### 非UI调查结果及MSG-20261128-ENG-023准确正文

两位工程代理分工只读，根已复核MCP报告及实际PID证据：精确canonical node进程54253从11月25日11:07:48运行，catalog在11月28日19:14:48Z替换；模块级CATALOG一次构建且tools/list不热读。确有未重启sidecar，不能把新backend响应当新目录，也不将尚无法公开绑定通道PID的部分冒唯一宿主根因。mcp-review.json SHA0f239d6cfe79b56a43609b392ab4c43c874b04c26ac7c0603344eb5140ce0b32及pid-probe保原probe失败／获准精确只读重试；没有读argv/env/凭据/profile、操作stdio或信号。动态工具清单也未发现支持单连接重启的连接器。具体运行读取仍交QA，所有源码／正式资料／8421不改，不为重载问题另堆热加载或兼容实现。

Chrome原同次请求只到200，源码无浏览器类型分支，不凭时序猜测改1秒回收；等待代理限定报告。同时实际只读QA chat进度已见原生Save对话框，最终文件还在QA独立流程，不从进度伪签PASS。

```text
MSG-20261128-ENG-023｜原ENG014／剩余客户端非UI根因核查｜ENG → PM
回复MSG-20261128-PM-050、051；ENG与两位工程代理全程零CUA，QA继续唯一桌面方。正式r13及用户新写未动，没有新候选或重新评估。
MCP取得实际进程证据：精确canonical app/mcp/server.mjs匹配唯一PID54253，cwd app/mcp，11月25日11:07:48启动；当前catalog文件11月28日19:14:48Z准备，明显晚于该进程。源码静态import，CATALOG在模块求值时只构建一次；tools/list仅按新后台权限过滤同一已载Map，listChanged:false，没有热读目录路径。因此确有文件替换前的旧sidecar仍在运行，不应只归为后台缓存；get_status到新后台不足以证明它已重载。仍无法由公开协议直接绑定当前通道PID或排除宿主另加缓存，不冒唯一根因或内存字节已读。材料 release-readiness/client-runtime-followup/mcp-review.json／md、pid-probe.json和exposed-metadata.json，结果PARTIAL。
下一最小动作仍是合法现有paperdesk单连接Restart／重载后核新PID/start/cwd及实际目录：保180／280最小值、无旧360／480最大值，request_id为r1时间戳格式，并另核backend仍local-6aab9be124923b08。若进程已新但目录仍旧，再收口宿主目录刷新边界；无需新增业务协议、诊断平台或改权限／配对，不能用另起SDK进程假冒实际宿主完成。未发现可调用的受支持单连接重启工具，未向占用stdio写入、读凭据/profile、发信号或全局重启。
Importer现有state及About均读chrome.runtime.getManifest().version，canonical实现足够提供0.1.13运行标识；实际worker及原endpoint／任务仍须QA可见读取，不用磁盘manifest或旧连接名代替。
Chrome原非UI证据只记录同次GET200，缺实际响应headers/body与浏览器blob/anchor后续事件；共享controlledDownload无Chrome/IAB分支，1秒objectURL释放与第三方console都不足以归因，暂没有确定业务代码缺陷可据此改冻结包。刚读到QA实际进度：已亲见Chrome原生保存对话框，正在完成Save及真实文件核验；这比重复超时更具体，最终PASS仍等QA文件／打开证据。代理仅留原链路与缺口，不扩猜测修复或用API另造文件替代。
原plan／结果续 /Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-27-014-product-followup-delivery.md#remaining-client-runtime-plan 。QA继续原合法真实操作，原页面／迁移通过及Chrome历史BLOCKED各保范围；具体实现FAIL沿原授权接修，消息仍QA只PM，不向用户泛问配置／归还或另索Send。
```


#### 三项收口的工程侧调查完成（等待QA实际客户端结果）

MCP只读结果已由根逐项核过，原旧进程与文件时刻及模块加载逻辑见mcp-review、pid-probe和exposed-metadata；没有操作进程或宿主。Chrome限定报告chrome-review.json／md已收：五个相关源文件与固定r13／r12一致，纯内存响应adapter及合成DOM时序各保工程探针范围（未网络／未创建下载PDF），没有足以改当前下载源码的实证。原请求没有捕获的响应头和OS Save状态不伪造补齐，也不将本次Save对话框倒推成每次历史失败的唯一原因。

根已通过实际QA chat紧凑快照读取本轮进度（cursor1043／turn01a22473-d024-7460-b30a-de866aba242d）：QA实际完成Chrome原生Save→Finder定位新文件→Quick Look三页；Importer About实际显示0.1.0且连接8421。这里仅工程接续QA进度，最终文件身份／独立通过与缺项仍以QA正式记录和PM转交为准。当前MCP实际进程仍旧、Importer运行仍旧的两处属于未重载的具体证据，不能把canonical新文件当实际已更新，也不要求重装／重配或改权限。

ENG023已按持续项目通信授权准确全文工具送PM，isError=false，正文SHA67a951b96e5512bdb01ff6f5e42422c23aba68b0ab5f52b71e000143140c84b4，回执client-runtime-followup/eng023-delivery.json。没有新业务源码／新候选或部署，既有r13／正式新写不动。下一节点QA维持唯一桌面，在合法现有客户端重载后核运行版本／原endpoint配对任务及实际MCP契约，并收本次真正文件链；需要具体人工动作仍由当前操作方按工具规则接管，根不抢桌面、不再泛问配置。


#### PM054转QA037–039最终结果：Chrome限定关闭，两项激活仍未完成

已实际读原QA记录#r13-actual-client-closeout、#pm053-direct-authorization-review-result及chrome-download-result.json。Chrome限定结果现为独立PASS：固定r13隔离18500点击导出原始PDF→原生Save→Downloads/paperdesk-qa-r13-chrome-20261128.pdf→Finder选中→Space Quick Look三页；2655字节，SHA256 75591f5ad263288009a2148dd085eb511693bbdfa4084eb4117f31a3ba3095b6，三页title和source marker与原件相符。该文件是同次Chrome点击保存，并非PM旧文件或API另造；只关闭此固定样例原PDF／原生保存／Finder重开链，历史超时记录保留，不外推RIS／Source／复制或任意下载。无需修改冻结r13下载源码、回收时序或部署新候选。

Importer实际普通About为0.1.0，Connected8421，六条任务仍可见；只清楚自有18500 original.pdf测试候选，未清空用户历史／改endpoint／配对。About运行manifest版本不符0.1.13，内部worker字节未取，不用磁盘新文件冒更新成功。MCP目录仍PARTIAL，工程旧sidecar54253证据与QA新backend／旧目录各保其层级。

QA038尝试同一8421 claim→markHandoff→requestUserTakeover被自动审批拒绝；QA039独立read_thread核原始用户归还消息后仅同控制面再试一次，仍被拒，理由是审批当前认存在更新人工接管且未归还。pm053-single-retry-result.json明确新requestUserTakeover成功NOT_CONFIRMED，不把拒绝当用户拒绝／产品FAIL或已成功交接。PM054现要求所有角色零CUA，根照办，不换origin／native／浏览器／会话绕行、不循环重试或向用户泛问配置。PM负责一次说明具体两个客户端动作及在QA聊天直接归还，之后仍QA单方验运行版、原任务配对和实际MCP契约；本聊天没有额外控制请求或外发通知。

本次仅维护原工程记录、索引及唯一FEATURE_STATUS，引用独立结果不代签或重复执行QA；实际r13已上线及用户新写保持，不退回待部署、不覆盖旧点。三项中的原PDF文件链完成，扩展与宿主实际激活未完成，其他原边界继续保留。

FEATURE_STATUS已由并行角色原位写入QA037/039同一事实，首轮保护断言在任何文档写入前中止；读回确认已准确后不覆盖该共享文件，仅更新本工程记录／索引。

#### PM055控制状态确认／MSG-20261128-ENG-024

```text
MSG-20261128-ENG-024｜原ENG014／无在途CUA确认｜ENG → PM
回复MSG-20261128-PM-055。
确认：本人当前没有在途CUA、浏览器/native/inventory调用或待完成工具会话；没有新增requestUserTakeover。最后一次本人浏览器活动已以“Verified deployed PaperDesk pages”结束并在ENG022明确交QA，此后只做非UI源码／精确PID元数据调查、记录维护和项目通信。两位本批工程代理已完成并停改，均未使用CUA或控制进程。
本人当前不持有桌面，按本轮PM055由PM作为唯一操作方；本回执没有claim／markHandoff／takeover／会话重置或任何控制恢复尝试，不另索Send。
现场按最近已核证据保留，不冒本轮新读：正式r13在8421已部署（最后核PID40294／local-6aab9be124923b08／B11），原页／任务／已下载文件未由ENG后续改动；QA037 Chrome指定原PDF文件限定PASS，Importer实际About0.1.0连接8421，MCP新backend但旧目录／旧进程证据仍PARTIAL，两项激活未完成。未覆盖正式新写、改配对／endpoint／权限、停止服务或动Git。
PM可沿用户最新直接归还后的受支持正常控制入口接续；本聊天继续零CUA，待以后明确单一交回才操作。原记录 /Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-27-014-product-followup-delivery.md#remaining-client-runtime-plan 。
```

#### PM057公开重载能力核查／MSG-20261128-ENG-025

```text
MSG-20261128-ENG-025｜原ENG014／MCP公开重载方式已核清｜ENG → PM
回复MSG-20261128-PM-057、058。按先本机CLI／公开协议、再官方OpenAI当前资料完成，非“未见按钮”的重复回执；全程零CUA、未改正式资料／配置／配对／scope。
关键更正：PATH的/opt/homebrew/bin/codex为0.147.0；精确PaperDesk sidecar54253的父1399程序路径实际位于ChatGPT.app内。执行该路径当前已安装binary为0.171.0-alpha.13.2（这是磁盘版本，不冒1399内存握手）。两版mcp --help均无reload；现已分别真实生成两版stable和experimental公开schema，不以PATH旧协议代当前安装宿主。
确实存在公开方法config/mcpServer/reload，两版／两模式都只有params:null，不能传paperdesk、serverName或threadId；返回空object，不是单连接完成回执。0.171的mcpServerStatus/list确有serverName/threadId等，可复用该thread当前连接读取，但只是状态查询，不能借它给reload加不存在的选择器。官方app-server文档说明reload重读磁盘并排队刷新已加载threads；官方README还明确错误前其他thread也可能已应用。因此不可把空参全局refresh伪称只重载PaperDesk。
正常公开入口也已实际核：PATH和当前宿主程序路径的codex app-server daemon version均exit1，默认/Users/boyden/.codex/app-server-control/app-server-control.sock不存在（ENOENT）。不是认证／权限拒绝，也没有证明连接到当前桌面宿主。proxy --help虽公开支持已运行控制socket，但当前没有已证属于现有宿主的受支持可连接endpoint；未猜其它socket／注入私有IPC、启动新daemon或SDK假完成，也未全局restart或给旧进程发信号。当前可用工具未暴露定向重载能力。
补PM058影响范围：OpenAI公开main的mcp_refresh处理器遍历已加载thread并调用各自refresh_mcp_config，证实其作用范围超过当前PaperDesk；仅靠公开API/schema不能承诺其他MCP不被重建。本次未对实际宿主执行，其他MCP确切重建集合与时机NOT_RUN／未知，不能写成“已保证只重建paperdesk”或“一定立即重启所有进程”。该main源码未与1399内存版本建立commit绑定，只作官方实现范围佐证。
结论：公开刷新API存在，但现有工具下尚无“可连接当前桌面宿主且仅作用paperdesk”的受支持执行路径，MCP实际激活仍未完成。具体不可代做边界是当前宿主的连接刷新控制，不是用户配置错误；不再要求用户泛找按钮。PM可据此集中说明剩余宿主动作，若以后取得受支持的实际原连接重载回执，QA再核新PID／真正目录的r1与无旧最大值及原8421／scope。PM058已实际核Importer About0.1.13／Connected8421／View all(6)，这三项运行事实按PM亲测层级收口，Source整链不代签；当前唯一未完成是MCP宿主目录刷新。
证据原目录 /Users/boyden/Documents/PaperDesk/archive/engineering/ENG-20261127-014/release-readiness/client-runtime-followup/mcp-supported-reload/ ：PATH原schema、bundled-schema、current-host-parent、root-official-and-current-host-result及命令日志；原ENG014#remaining-client-runtime-plan持续更新，不新建实现方案／候选。
官方依据 https://learn.chatgpt.com/docs/app-server#api-overview 、https://github.com/openai/codex/blob/main/codex-rs/app-server/README.md#mcp-configuration-reload 、https://learn.chatgpt.com/docs/cli/reference 。没有实际重载请求被发送，不将schema生成或新后台get_status记成宿主重载成功；8421与Chrome指定文件PASS保持，新写不回退。
```

#### PM059最后公开transport核查／MSG-20261128-ENG-026

```text
MSG-20261128-ENG-026｜原ENG014／当前宿主公开transport有限核查完成｜ENG → PM
回复MSG-20261128-PM-059。只做本条规定的精确PID白名单元数据检查；没有重做帮助页、发协议或操作界面。
实际链仍是paperdesk54253→父app-server1399→父1351。1399公开子命令app-server为true，daemon/proxy为false；没有--listen参数或--stdio显式参数，按其公开CLI默认transport为stdio。FD0/1均为已打开的Unix stream类型，仅核类型未读内容／名字；这不等于对外公开的Unix listener。1399 TCP LISTEN检查为空，公开CLI默认管理socket此前两版均ENOENT；本次未发现已配置的公开control listener，未建立可连接当前桌面宿主的受支持endpoint。
父1351是Codex (Aperitif) GUI helper，虽见两个loopback监听但也没有--listen声明；没有证据将它们绑定为公开App Server协议，故未连接、探测或当刷新目标。未输出完整argv/env，不读凭据/profile，不枚举私有GUI IPC路径、不注入占用stdio，也未启动新daemon/SDK、猜socket／信号或重启宿主。
具体边界现已收敛：公开config/mcpServer/reload确实存在，但当前运行宿主使用已被桌面持有的stdio、没有可确认的公开控制listener，现有工具无法向它投递受支持的刷新请求。并且该API无单paperdesk/单thread参数；不能把另起实例或GUI helper端口当实际原连接重载。不再扩展调查或让用户找未证存在的按钮。
两项证据 current-host-transport.json及current-host-stdio-detail.json和白名单as-run脚本在原mcp-supported-reload/目录；父进程程序路径／两版schema和官方依据沿ENG025。未执行重载，其他MCP是否重建没有发生或被冒验。
实际8421／Chrome指定文件限定PASS不变；PM058已实核Importer0.1.13连接8421及六条任务保留，按PM实际层级收口；唯一剩余为MCP当前宿主连接/目录刷新。其最小不可代做边界是由当前宿主自身执行受支持连接刷新，或在保全当前工作后正常重启宿主；后者超出本轮“不全局重启”的操作边界，本人未做，留PM集中说明，不再向用户跨聊天提操作。刷新真正发生后QA只需核新运行身份／实际目录r1与无旧宽度上限及原scope，不需重跑已过全量。
原记录 /Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-27-014-product-followup-delivery.md#remaining-client-runtime-plan 。ENG仍零CUA，正式新写不覆盖，未预写MCP完成。
```

ENG026实际发送：PM线程工具返回isError=false；准确正文SHA256 `0640d3d3a71d0bf944efcf983d511dc6528dcae0a540b291a31bbf465ed84309`，回执保存在原`mcp-supported-reload/eng026-delivery.json`。本节点无业务源码／正式资料变更，无刷新请求，无CUA或Git操作；不新增候选，不重复已通过功能测试。原FEATURE_STATUS当前结论已由并行角色更新，与本次读回一致，未覆盖其历史分层证据。

<a id="pm061-non-mcp-plan"></a>
### PM061确定漏改：非MCP增量实施计划

范围更正：此前“唯一未完成”只适用于三项运行激活核查，不适用于原统一计划。原题录／参考文献／图号、Source整链、引用真实出口及其余未交付项持续开放；不以宿主MCP重载阻挡网页实现、非UI测试、固定候选或相关范围8421发布。

本轮兼任开发，沿PD-GEN-005、EXT-002、DAT-002及原F02／F12／F18直接修复三组已证漏改，实施前已核设计原则及对应PD，无新增产品决定／协议／数据迁移。先冻结当前涉及源码和摘要以区分共享工作区其他差异，再并行分工：

1. 页面组：AppShell与ReadingStatusMenu首载稳定区域、刷新保旧内容和状态／筛选／输入；共享读取失败只在一处就近显示简短本地化反馈与真实Retry，不同时原始异常、重复区域和toast。阅读状态失败保持最后确认值，明确原处重试。
2. 扩展组：只改正常保存／已保留／相同文件与重定向说明的呈现及关联中英文测试，保需要用户决定的替换风险和unknown等真实问题。请求、配对、冻结来源、30天与未确认任务保护不改。客户端变动绑定新manifest运行版本，不能再用0.1.13冒本增量。
3. 恢复组：默认摘要和实际变化，可读设置差异按需查看，原完整对比仍可达；选择项变化不重聚焦标题、不重置滚动，首次进入或整体失效才按任务转焦。保本机默认、逐字段选择／预览／取消零应用／校验及失败重试。

MSG-20261128-ENG-027为内部三组并行实施分派：页面组、扩展组、恢复组各独占相应组件、样式和独立测试；各组新增翻译先交独立JSON片段，由根合入共享locale以免并写覆盖。根负责整合、版本身份、隔离构建、完整网页／扩展测试和固定包／精确diff；子代理测试属于开发自测，不冒独立QA。全程零CUA；PM当前人工交接不擅自归还，源码和非UI工作持续。

验证与交付节点：先留改前快照及针对性失败／恢复探针→三组实现与受影响回归→独立outDir构建（禁止覆盖运行app/dist）→固定r14源码／依赖锁／后端schema／构建／扩展MCP身份和相对r13精确差异→交QA原样例独立复测。GUI、窄窗／200%、实际扩展加载及正式恢复流程未执行即保NOT_RUN；不新增真实外发或正式测试资料。相关验收通过后按已有授权、实际受影响范围做新鲜保全并更新8421和匹配客户端，MCP单独未完不捆绑；尚未通过先不发布。本批不改schema／后端协议，旧部署完整包保留用于受控回退；若其间有新写先另保，不能回旧库盖新写。

```text
MSG-20261128-ENG-028｜原ENG014／PM061三组漏改已实际开工｜ENG → PM
回复MSG-20261128-PM-061。已在原ENG014#pm061-non-mcp-plan先写实施plan并保存改前源码摘要，三位子代理已工具接手页面反馈、扩展正常结果、恢复预览／焦点三组互斥组件；根负责共享locale、隔离构建、自测整合和固定r14。当前零CUA、未改正式资料或运行dist，不等待宿主重启。
范围已更正：原“唯一未完成”只对应三项运行核查，不能关闭题录／图号、Source、引用真实出口及原统一计划其他剩余。MCP不再调查、不作非MCP提测／部署门槛。
下一交付物为相对固定r13的唯一r14精确diff、源码／锁／构建／客户端身份及开发失败恢复自测；QA原样例独立复测，未测仍保留。扩展变动将绑定0.1.14，网页不等扩展重载或MCP目录刷新；相关独立结果通过后按已有自动部署授权和受影响保全更新8421，不重索Send。消息只报已实际开工，不冒候选已交／QA通过／新版本已上线。
```

PM062更正已执行：完整复核DAT005的空库例外后，撤回根刚尝试的portable.settings_preview全keep及对应测试调整；两文件已恢复到本轮改前精确字节，无后端协议／schema增量。该误读及开发初跑2FAIL／48PASS原日志留pm061-r14/initial-restore-backend.*，两失败属于旧空库期望被错误改动影响，不冒报新产品缺陷或删除记录。撤回材料单独保存在withdrawn-all-keep，不参与候选。既有空库来源值精确还原／有用户配置保本机继续由原测试覆盖；界面消费原后端choices，不自行覆盖默认。阅读PATCH成功／随后共享GET失败按不同实际结果分流仍实施。

<a id="r14-fixed-candidate"></a>
### r14固定候选：PM061三组漏改、A23及PM064并发读取

本批根兼任开发，三个子代理分别交页面／扩展／恢复增量，根实际核diff、合入两组缺失英文键（已有译法保留）、将Importer版本绑定0.1.14并组装固定包；未将整个混合工作区差异归为本批成果。相对r13恰18个源码／测试文件，其中后端、MCP、依赖锁与schema全部不变；单一当前实现不增加协议、缓存、兼容分支或新索引。提交前需求一致性复查已纠正DAT005空库例外；原全产品剩余不因本批关闭。

- 页面：首次库读取不播施工文字、不显示假空库；共享读取失败单一负责区域以当前语言提示并可原处Retry，保现有列表、筛选、输入与勾选。PATCH已确认即更新确认值，后续GET失败不冒保存失败、重试不重复PATCH。阅读状态失败保确认值和待重试目标，不再叠toast。PM064六条真实时序在改前均复现FAIL；最小请求序号让旧成功／失败／finally不能覆盖最新内容、错误或忙态，后续偏好迁移错误通知亦核请求归属。
- 扩展：正常kept／updateNote／same-file结果不再追加普通保全保证段；错误不附redirect／Referer内部机制说明。短状态、真实来源入口、替换风险、unknown核对、权限与Retry保留；worker、请求、配对、30天及冻结来源全链字节未改。0.1.14只表示本候选版本，尚未重载实际0.1.13客户端。
- 恢复：资料摘要优先，设置差异及完整可读对比按需查看，保原值、字段选择及后端默认（有配置保本机／全新空库还原非敏感设置例外）。相同preview的choices响应不反复抢焦点，pending不禁用整个fieldset导致失焦；取消使旧请求失去归属，A迟到成功／失败均不能复活A或盖B、改B的选择和busy。A23复用QA RF04及邻接15条开发受控重放PASS，相关取消／迟到路径0apply；409对照只保用户显式1次apply、零自动重发。不是实际浏览器焦点／滚动或正式数据恢复通过。

唯一交付包：`archive/engineering/ENG-20261127-014/handoff-r14/eng014-r14-candidate.tar.gz`，SHA256 **301cfba6c45626b9af3953c59d7dd96ad48a683b2494fc2407fcb0e0388cde38**；1093源／358构建／44配套客户端，入口`/assets/index-BQnV6Uym.js`，后端`local-6aab9be124923b08`，schema3／portable3／46表，与r13相同。唯一当前候选源码`candidate-r14-ready/app`；candidate-r14／candidate-r14-final仅保本批原始自测及补测冻结证据，从未交QA／部署，不是运行兼容路径。包内source/build/dependencies/identity/schema清单、18文件精确patch／SHA及self-test、verification-composition、a23-replay元数据齐备；tar每个成员类型／集合／字节均读回核验。

实际开发验证：最终ready执行`npm run build`、全部网页／扩展Node测试**1451 PASS／0 FAIL**；首个本轮固定r14的完整后端**1810 PASS／0 FAIL**、imports／assets通过，最终与该固定输入的backend及tests/backend逐文件SHA完全相同，明确复用而非声称PM064后重跑。新schema实建46表／integrity ok及DDL与r13逐字一致，TCP禁止。隔离SDK **33 PASS／0 FAIL**来自candidate-r14-final，本地18501经工具自动审核允许后新执行；最终ready的backend/MCP及锁完全同字节，复用范围明确，**不代真实用户宿主刷新**。

原完整runner整体FAIL不涂改：1条旧网页静态测试仍要求重复toast，与GEN005相反，已更新其断言并保路由404／原因／Retry测试；另23个MCP夹具因沙箱listen EPERM未跑通，属环境阻塞，允许同一受控端口后33项新执行通过。原错误／日志／JUnit及后续测试组合与逐文件复用证明见`handoff-r14/verification-composition.json`。PM064只新增Web序号及其测试，因此未无意义重跑已通过且字节未变的1810后端。各组针对性54／190／17及A23开发15各保自身范围，不能相加成独立用户流程数量。

正式资料操作、真实提供方、浏览器、Git和部署：**本批均无**。正式app/dist的358文件集合／SHA与本批开始完全一致；18501自有测试结束后无监听，未动QA18500或正式8421。当前实际8421仍r13／B11，不把BQnV6Uym候选冒上线。GUI焦点／滚动、中英窄窗／200%、实际扩展运行／保存链和真实恢复文件流程均NOT_RUN，交QA沿原样例独立验；桌面仍PM协调，ENG不抢CUA、不再查MCP或让用户找按钮。

回退依据：r13固定包b324a9d8…及本轮before源码／SHA完整保留，本批无数据/schema迁移、未改正式库，无需回退数据。正式更新只在相关独立结果通过后按既有授权、受影响范围取当时新鲜保全、保留r13资源／客户端及当前阅读输入，再自动交8421；若后续需撤回本批静态资源/客户端，先保新写，禁止回旧库覆盖。真实MCP宿主及原Source／题录／图号／引用出口等未完成项另行继续，不绑网页交付。

下一负责人QA：先核唯一包及18文件／锁／构建身份，复用原非UI红样例（含A23和PM064）独立复测；真实浏览器由PM恢复单一控制后续验，未测与受阻分列。实现问题经PM协调ENG直接修；相关条件满足即按已授权自动交实际版，不再等Send。通信正文及实际回执随后附同节。

```text
MSG-20261128-ENG-029｜HOF-20261126-003/r4｜ENG → QA／PM
回复MSG-20261128-PM-061、062、063、064。原ENG014三组确定漏改已实现；A23及旧GET迟到覆盖一并修复，现交唯一固定r14，不等待MCP或宿主重启。
固定包 /Users/boyden/Documents/PaperDesk/archive/engineering/ENG-20261127-014/handoff-r14/eng014-r14-candidate.tar.gz ，SHA256 301cfba6c45626b9af3953c59d7dd96ad48a683b2494fc2407fcb0e0388cde38。1093源／358构建／44客户端；index-BQnV6Uym.js，backend local-6aab9be124923b08、schema3/portable3/46表，Importer0.1.14。包内source/build/locks/schema/identity、相对r13恰18文件精确diff、自测与复用说明及A23重放齐；唯一对应源码candidate-r14-ready/app。r13原包和有效范围不撤回，其他两个未送冻结仅留开发原始执行，不是并行运行版本。
结果：页面首载无施工文字，刷新保内容/筛选/勾选，负责区域单错误与Retry；PATCH200后GET503不冒保存失败或重发PATCH，状态失败保最后确认值。PM064六时序改前复现红，改后旧成功/旧失败/旧finally均不能盖当前结果/error/busy。扩展去正常保证段/redirect机制句，保短状态、来源、替换风险/unknown/权限/重试，worker/身份/配对/30天不改。恢复摘要优先、设置差异与完整可读对比按需，改选不夺焦；A23取消A→B→A迟到成功/失败不复活A或改B，0隐式apply。DAT005空库例外及有配置保本机原契约完全保留，无后端修改。
开发验证：最终ready构建及全部网页/扩展1451PASS；本轮原固定输入后端1810PASS/imports已过，最终backend/tests/backend完全同SHA，明确复用未重跑。允许受控18501后的隔离SDK新执行33PASS，与ready backend/MCP/锁同字节，非真实宿主。原full runner整体FAIL原样保留：旧测试要求重复toast的1FAIL已按GEN005修正并全JS重跑；23个listen EPERM属夹具环境阻塞，后续33PASS有工具实际回执。组合/复用说明verification-composition.json，不冒一次全新全量PASS。A23原RF04及邻接开发15PASS保独立层级。
请QA核固定身份后直接复用本轮原红：普通/慢/失败/Retry/中英/保上下文、PATCH成功读失败只GET、乱序成功/失败/忙态；EXT三例中英及风险/unknown/403/权限对照；Restore改选/取消A无重入与重入B/旧成功旧失败/B在途/503Retry/409变更重核、空库精确还原与已配置保本机。真实焦点/滚动、窄窗200%、实际客户端保存和实际文件仍NOT_RUN，桌面由PM统一恢复后才操作，不因MCP停非UI复测；QA结果仍只反馈PM，失败由ENG直接修。
原记录 /Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-27-014-product-followup-delivery.md#r14-fixed-candidate 。本批零CUA/正式资料/真实外发/Git/部署；正式358个dist文件SHA未变，18501已释放，8421仍r13/B11。相关独立验收通过后按既有授权及受影响新鲜保全自动更新8421和匹配客户端，不再索Send，不拿本批代全产品或Source/题录/引用出口通过。
```

ENG029已实际工具送QA和PM，两个isError=false；正文及实际回执在原pm061-r14/eng029-*。QA紧凑快照已实际表明接包核身份／并行原红，独立结果尚待交。18501 SDK自有夹具结束后lsof无监听，活跃登记已移除；原受控命令、沙箱EPERM及允许后33项结果保档。

<a id="pm066-report-wait-plan"></a>
### PM065／066接续：网页发布准备与历史报告等待漏改

PM065已单方交QA桌面，ENG继续零CUA。网页发布与MCP／扩展单独激活解耦；本批所有backend/schema/协议与当前r13完全同字节，无数据库迁移。相关独立范围通过后，网页切换按受影响范围：当时358项实际资源一致快照→在另处真实还原逐文件SHA→先补缺失的不可变资源→最后原子切index，并保全部旧资产供未刷新阅读器使用。不重启后台、不刷新或关闭任何用户页面、不读改论文/草稿/设置/配对/DB；此静态资源点只称网页保全，不冒完整用户资料恢复点。失败只可恢复原index并保所有资源，绝不回旧数据库盖新写。执行脚本仅本机archive准备，尚未激活；切换后HTTP核新入口/引用资源仍不代QA实际页面验收。

PM066指出RestoreBackup末尾后台历史报告loading段属GEN005漏改，成立。r14及其已收/已验范围不撤回，不改写固定包；新r15仅删除普通报告读取等待呈现，并补受控deferred报告/真实失败Retry支路，保已有报告、选包校验/实际恢复必要进度及所有选择/取消/来源/ID行为。恢复子代理实际接续，内部MSG030补登记；根复核精确增量，新增唯一r15源码/构建/身份，沿r14已有结论按未变字节/行为限定复用，不重跑三组全量或1810未变后端。QA继续r14原矩阵，不因等r15停测；r15只追加本支路和身份及必要实际GUI增量。未测均保留。

<a id="r15-fixed-candidate"></a>
### r15固定增量与实际网页保全准备

本轮恢复代理已实际删除该普通后台报告等待段且保持读取/错误Retry/现有报告和choose/apply能力；相对r14只有1行JSX移除和既有报告测试增强，两个固定文件SHA/精确diff见包。r14原候选和QA已有独立证据保留。根冻结r15，重跑全部1451网页扩展和构建并逐成员读回；backend/schema/所有44客户端字节完全同r14，明确复用原检查。新增GUI/独立QA尚未执行，不冒通过。

发布脚本原pm061-r14/publish-web.py现只绑定r15固定SHA。默认预检已实际运行且activate_requested=false：358静态资源新鲜一致复制、另处实际还原读回，PID40294仍原后台且正式资源完全未改。执行文件/manifest/result在release-readiness/web-r15-20261129T001723897285Z；这是网页资源受影响范围保全，不是当前全用户库还原点。真正切换会再取当时静态点，保未刷原阅读器旧资产，不重启/不改任何数据库或私稿；若回退只恢复index，保新旧资源，不盖新写。

```text
MSG-20261128-ENG-031｜HOF-20261126-003/r4｜ENG → QA／PM
回复MSG-20261128-PM-066，接ENG029/PM065。报告读取普通等待漏改已修，r14原包及有效结果不撤回；现交唯一后续固定r15，只相对r14恰2文件：RestoreBackup.jsx删除1行“正在读取恢复报告…”及restore-report-retry.test.mjs补慢读/503/Retry。没有用转圈或骨架替代，保原读取、已有报告、真实失败单Retry、选包/实际恢复必要进度；没有后台/协议/客户端/默认设置改动。
固定包 /Users/boyden/Documents/PaperDesk/archive/engineering/ENG-20261127-014/handoff-r15/eng014-r15-candidate.tar.gz ，SHA256 82738801c1c03d5c286f55494bd69e90b1c53772f2999bff4179db1d4ec3e114；1093源/358构建，入口index-BVmaPGkq.js，backend local-6aab9be124923b08，schema3/portable3/46表。44客户端与r14全同字节，Importer仍候选0.1.14，未冒实际已加载。源码candidate-r15/app；包内2文件精确diff、source/build/locks/schema/identity、自测及复用说明，所有tar成员逐项读回。
新执行相关组件17PASS，全部网页/扩展1451PASS及隔离构建通过；复用r14未变backend/tests/backend的本轮1810及同字节MCP33 SDK，原runner FAIL/更正/环境受阻层级保留，不冒新全量执行。QA继续r14已收三组与A23/PM064，不重跑无关已过内容；r15只核2文件身份及后台reports慢读不额外播进度/不制造空态、选择备份仍可用、已有报告保留、503原处Retry真实恢复。实际焦点/滚动/窄窗/文件等沿原矩阵，未验保留。
网页受影响保全准备已真实执行：release-readiness/web-r15-20261129T001723897285Z，本次358个正式静态资源完整复制到preserved-dist并在另处restored-dist逐SHA一致；健康只读核PID40294/原app/data，正式网页未改。此点只称网页资源恢复点，不冒新完整用户数据库点；backend/schema未变，无资料迁移/读写，不重启后台或刷新页面，MCP/已装扩展未触碰。实际激活将重新取当时资源点、先补不可变文件后原子index、保全部旧资产；相关QA通过即按既有授权自动交8421，实际仍r13/B11，不能先写上线。桌面继续QA独占，ENG零CUA，不再索Send。
原记录 /Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-27-014-product-followup-delivery.md#r15-fixed-candidate 。新包只收PM066支路和身份，不代其他Source/题录/引用出口或全产品通过。
```

ENG031准确正文已工具送QA及PM，均isError=false；回执与正文SHA在原pm061-r14/eng031-delivery.json。当前QA继续唯一桌面；ENG无在途CUA，预检无activate，不把网页资源还原冒用户数据库还原或上线。

<a id="pm067-import-report-plan"></a>
### PM067原E08导入报告漏改：同批最小增量plan

根已实际读取本轮QA生成的r14 library-status、extension-labels、restore-focus及report-loading分支7份结果，记录文件SHA与失败项至pm061-r14/independent-r14-readback.json；这是读取独立材料，不冒本人新独立执行。已生成非UI结果中剩余实际FAIL是ImportReport中英文两项，以及报告普通loading（已在r15修复待验）；其余本次读取对象未见FAIL，不外推真实GUI或尚未生成的分支。原报告生命周期说明确属原E08/F02/EXT同批范围，不能用labels两项成功关闭整组。

现由原扩展/反馈子代理沿MSG032最小修改ImportReport及相关测试：删除正常暂存/关闭/刷新机制保证段，检查同报告“继续阅读”解释是否只是重复现有结果入口；保真实新增/失败/待确认/停止数量、错误原因、Retry、处理待确认和查看结果/关闭的真实动作及恢复能力。不改worker/请求/存储/来源/unknown等协议。根整合必要废弃翻译，生成包含r15的唯一后续r16，固定精确差异/依赖/构建身份，新相关组件及网页测试；backend/MCP/客户端未变按原字节复用，不重跑已过全量。r14/r15及其独立范围不撤回，QA继续当前GUI，只补受影响输出/按钮和身份。

<a id="r16-fixed-candidate"></a>
### r16固定增量：原E08报告反馈补齐

原扩展/反馈代理实施ImportReport与测试，根核对既有7份QA生成输出后整合去无用prop/CSS/两条翻译key；精确相对r15五文件、相对r14包含PM066修复。新冻结candidate-r16/app、1453网页扩展和独立构建已过；1093源码/358构建，完整成员SHA读回通过，所有backend/schema/44客户端/锁完全同r15。组件两例改前红、改后11项PASS，相关15PASS，GUI及QA增量待验。

第一次打包脚本在H16创建前因沿用不存在candidate-r15-ready路径中止，修为真实candidate-r15后重做校验成功，未覆写固定包或改产品源码；不记产品失败，不因此重复运行未变后台。source/diff/identity/schema/dependencies/self-test及r16唯一包见原handoff-r16，r14/r15及原始自测快照只留证据不作运行兼容。当前网页发布脚本将绑定r16新SHA及BFIom19y，不激活r14/r15试验包；相关独立QA过后再取得当时资源点、实际还原并切换index。

```text
MSG-20261128-ENG-033｜HOF-20261126-003/r4｜ENG → QA／PM
回复MSG-20261128-PM-067；接ENG031/PM066。已核本轮已生成的7份r14独立结果并留SHA读回，已知非UI剩余FAIL为ImportReport中英两项和报告loading（r15已修）。现补原E08漏项，交r16，包含r14所有实现及r15报告等待修复；原已收包/有效结果保留，不重跑三组已过全量。
唯一固定后续包 /Users/boyden/Documents/PaperDesk/archive/engineering/ENG-20261127-014/handoff-r16/eng014-r16-candidate.tar.gz ，SHA256 763901bde1cf6d4e72d8b5b0cb45ce6596a095a2eeb58c6378334ead0121f771；1093源/358构建，index-BFIom19y.js，backend local-6aab9be124923b08，schema3/portable3/46表。44客户端与r15全同SHA，Importer候选仍0.1.14，实际已装0.1.13不冒更新。
相对r15恰5文件：ImportReport删除普通暂存/关闭刷新保证段与重复继续阅读说明；对应组件中英测试；父AppShell仅删未使用inRecent参数；删无调用CSS和两条废弃英文key。报告新增/失败/待确认/停止数及原错误、Pending/View/Retry/两处Close真实handlers都保留，批次/待确认恢复/请求/来源/unknown/存储未变。固定源码candidate-r16/app，包内精确diff、清单/锁/构建/身份/分层自测齐，tar逐成员已读回。
开发改前同组件2FAIL，改后11PASS/相关15PASS；新全部网页扩展1453PASS和独立构建通过。backend/tests/backend/MCP/客户端/锁同字节，复用本轮1810后端与33隔离SDK而非新执行；原runnerFAIL、修正与环境边界不涂改。r16的RestoreBackup及其状态/请求/effects与r15逐字相同，QA继续已收r14/r15和当前GUI，只补此原中英static/真实按钮入口及新包/实际资源身份，不撤已有效结果。
请QA按原report-pending-and-recent复测本增量，并保计数/真实失败/Retry/停止后待办/关闭重开及待确认处理能力；恢复报告慢读/A23/焦点/滚动沿已接范围，不必全量重跑。Chrome实际上传若工具受限，保持具体回执/合法原生文件选择路径，不让用户反复配置。ENG零CUA，不抢桌面。相关范围通过即按已备网页资源保全/另处还原/原子index方案取切换时新点并自动更新8421，保全部旧资产/输入，不重启后端、不改数据库或用户文件；MCP/扩展重载不作网页前置。实际现在仍r13/B11，r16未部署/独立未验不提前PASS。
原工程记录 /Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-27-014-product-followup-delivery.md#r16-fixed-candidate ；本次只有上述最小后续修复，不关闭原Source/题录/图号/引用真实出口等剩余。
```

ENG033已准确全文工具送QA/PM，两方isError=false，回执及sent正文SHA在原pm061-r14/eng033-delivery.json。QA真实GUI进度仅按实际已发范围引用（状态保存/随后GET503/原处读重试组合链），不将开发或局部PASS代全部QA。r16网页publisher只准备未activate，后台/正式资源/用户资料未改，桌面仍QA独占。

<a id="import-report-error-locale-plan"></a>
### 真实GUI导入坏件原因漏译：最小接修plan

根通过QA紧凑快照1155实际读到：已跑通重复PDF＋坏件→仅重试坏件→关闭重开→查看结果，英文报告的坏件原因仍中文。未将其余链路进度当整批验收；直接沿“发现问题修复”授权接修，不等一轮新产品评估。源码原因是ImportReport.errorText仅翻译两个前端码，其余直接返回原错误；当前后台固定坏件文案“无法读取 PDF 文件”在现有英文表已有对应键，另有通用apiErrorMessage路径可复用。

MSG034由原导入反馈子代理最小接修该组件和测试：错误在显示时按当前语言转换，保原报告canonical错误、文件状态／ID／失败原因、Retry和所有动作；仅切语言/重开不发新请求，真实Retry仍只重试失败项。不加新错误协议、词典分类器或自动重新执行，不改后端/来源/存储。根再给r17相对r16精确小增量，旧包和QA已有效范围保留；其余未变字节按原范围复用，不因一条漏译重跑三组或后端全套。

PM068准确条件补正：实际原红是先中文产报告再切English；先英文Retry可显示英文，不能扩大为“英文导入必中文”。根进一步完整读shared/ui.jsx:14，确认API Error.message是当时译文而rawMessage是可靠原文；importBatch.runImport只保存message，也必须同批最小改为保存可靠rawMessage，否则先英文生成的报告无法反向显示中文。不得反向翻译已有英文或猜用户正文。

PM069指出本批另一消费者RestoreBackup四处catch同样仅存message。MSG035给原恢复代理在当前r17同包复现并修：保原Error/rawMessage，渲染时复用已有apiErrorMessage；选择/预览/应用/报告读取的失败均核双向切语言，语言动作0业务请求，真实Retry可继续，A23归属/零隐式apply与已有报告/选择不变。局限本批已改消费者，不扫全项目、不动已存原Error的Library或固定tr提示ReadingStatus、不新造全局状态/错误协议。两个互斥代理各管自身组件和测试，根组唯一r17后只交受影响错误支路/身份；当前r14–r16已收范围不撤，后端/MCP不重跑。

PM070产品明确相同PDF的短状态：对可靠current identical=true且status=replaced，显示现有“文件相同”，协议仍replaced；unknown仍优先“无法确认”，真实不同PDF仍“已替换PDF”，不宣称未验的Source已写。本轮r17尚未冻结，MSG036同包给扩展代理最小显示分支/中英正反对照（含真实settle产物），不动worker/请求/任务/Source协议；根将客户端唯一版本0.1.14→0.1.15绑定本次新client字节，实际已装0.1.13仍独立待验。该客户端显示支路不作为网页本地化/恢复验收后自动8421的前置，不要求用户先装未发布0.1.14过渡。

<a id="r17-fixed-candidate"></a>
### r17固定增量：A24/PM069错误当前语言与PM070客户端短状态

两位原代理分别交producer/consumer当前语言及RestoreBackup四catch；根复查完整数据流，确认不能只补render而放任importBatch继续存message快照，已同包修可靠rawMessage捕获。根整合新client版本0.1.15/精确9路径，冻结candidate-r17/app，新1472网页扩展及独立构建通过；源码1093/构建358，全部tar成员类型/集合/字节读回PASS。代码无新错误框架/字段/存储兼容；AppShell/ReadingStatus/共享helper与wrapper、后端/schema/MCP全未变。

导入原真坏件中→英及英文先生成的反向报告分别重放红，相关18PASS；恢复四入口en→zh开发4FAIL后31PASS，中→英与unknown透传控制保留。PM070严格布尔identical与replaced短状态保unknown优先，真实producer/settle任务身份/来源不改，扩展192PASS。均开发层；真实GUI独立A24/四入口当前语言/实装扩展0.1.15仍待验，既有正常/A23/字节/焦点结果不撤。原始before/red/green/result/精确patch分别在pm061-r14/import-report/locale/raw-message、restore/locale、extension/pm070。

backend/tests/backend/MCP及锁逐文件同r16，复用原1810/33和schema，未重复执行；这不称新完整runner或实际用户宿主通过。r17仅候选，正式358旧资源尚未切换；网页发布与客户端显示增量分别按相关QA，默认只网页激活，不触用户资料/后台/扩展/MCP运行。publisher接下来绑定本包新SHA及CYNN0Z-t，真正切换将另取当时静态资源一致点/实际还原，不复用旧点冒新鲜。

```text
MSG-20261128-ENG-037｜HOF-20261126-003/r4｜ENG → QA／PM
回复MSG-20261128-PM-068、069、070；接ENG033。同一r17已完成A24导入报告当前语言、RestoreBackup四入口错误快照，以及PM070相同PDF短状态；相对r16恰9文件，旧r14/r15/r16包及其有效范围不撤回。
唯一固定包 /Users/boyden/Documents/PaperDesk/archive/engineering/ENG-20261127-014/handoff-r17/eng014-r17-candidate.tar.gz ，SHA256 a24e4585304a6c13d85c63597f563eec4d052048ce619e20775b92ed4260905e；1093源/358构建，index-CYNN0Z-t.js，backend local-6aab9be124923b08、schema3/portable3/46表不变。candidate-r17/app为唯一对应源码，包内9文件精确diff、source/build/locks/schema/identity、自测/复用齐，逐tar成员已读回。44客户端仅labels.js/manifest改变，新唯一Importer0.1.15绑定；PM058最后实读仍0.1.13，未冒当前已激活，不需先装0.1.14过渡。
实现：ImportReport显示复用现有apiErrorMessage；importBatch在生产报告时保可靠rawMessage，避免API.message的当时语言快照，未增加字段/反译/重传。保原同report对象/ID/失败项Retry，文件名/题名/服务原文不盲译。RestoreBackup loadReports/choose/apply(含409)/choices保原Error/rawMessage，显示时按当前语言，A23请求归属和零隐式apply、选择/source/ID/既有报告/Retry不变。Library/ReadingStatus/helper/wrapper均未改。客户端只在unknown/active判断后，对严格identical===true且status=replaced显示现有“文件相同”，真实替换/kept/更新检查及协议/请求/来源不变，不猜Source已写。
开发证据：准确A24中文先产生→英文，以及实际runImport在英文先产生→中文→英文均核；后者原render-only补法实证仍1FAIL后才补producer。恢复英文先失败→中文四支开发4FAIL已复现，修后相关31PASS；导入相关18PASS，opaque/不可靠raw fallback/零语言业务请求/仅失败项原ID Retry已验。PM070用真实create/save/move/settle/resolved产物，unknown/不同字节/非bool正反和中英通过，扩展192PASS。新全部网页扩展1472PASS与构建通过；backend/tests/backend/MCP/锁完全未变，复用原本轮1810和33隔离SDK，不冒新执行或实际宿主通过。原红/探针修正/原runnerFAIL分层保留。
请QA核r17身份后只补A24当前坏件报告切语言和反向producer、Restore四入口双向/零额外请求及真实Retry/晚到错误不盖B；PM070客户端模块显示按真实settle原例中英正反，实际激活/Source整链另记。保已过Chrome列表、IAB恢复/字节/焦点/报告动作各自包和层级，不重跑未变后端/整套GUI；新语言或客户端条件未验不PASS。桌面仍QA独占，ENG零CUA。
原记录 /Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-27-014-product-followup-delivery.md#r17-fixed-candidate 。正式网页仍r13/B11，本包尚未部署；相关独立网页条件通过后按既有授权自动取得当时网页资源点、另处真实还原再原子index切换，保旧资产和现有输入，不重启后台/改数据库。MCP、实装扩展重载不作网页前置，不索新Send；Root publisher将只绑定r17哈希，不激活试验包。原Source/题录/图号/引用等剩余不关闭。
```

ENG037已实际送QA/PM，两个isError=false，正文及回执见原pm061-r14/eng037-*。所有本批代理现停改app；publisher已仅绑定r17/a24e4585…和CYNN0Z-t，未激活。ENG仍零CUA，不用源代码/开发自测代独立A24和其他实际用户版通过。

<a id="r17-web-actual-deployment"></a>
### r17网页实际交付8421：QA046范围通过后自动执行

根实际完整读QA046原记录并保存qa046-release-gate-readback.json（准确候选SHA/原记录SHA/限定发布范围），按持续授权立即执行publish-web.py --activate。工具自动审核允许，仅网页静态资源；不是新业务外发或浏览器操作。

当时新点release-readiness/web-r17-20261129T004113099749Z：358项实际网页资源完整保全、另处真实还原集合/逐SHA一致；没有DB或用户资料读写，backend/schema/协议全同原版，无数据迁移。新增CYNN0Z-t.js与EmeWYkWK.css，最后原子替换index，保全部旧资源不破坏未刷阅读器。HTTP首页及所有引用脚本/样式精确匹配同一通过包a24e4585…，旧非index文件全SHA不变，后端健康PID40294未重启；result为R17_WEB_ACTIVE_HTTP_VERIFIED_GUI_PENDING。

恢复材料preserved-dist/restored-dist/preserved-manifest、accepted-build、实际as-run脚本/result齐备。若本批静态回退只恢复同点index并保新旧资源，不恢复旧数据库/覆盖新写。所有业务/客户端源与runtime状态分别记录，实装扩展/MCP未重载，用户输入/原页面未触碰。当前实际网页已新，不再写r17未部署；真实浏览器/原问题仍交QA独立核，不能健康/HTTP代签。

```text
MSG-20261128-ENG-038｜HOF-20261126-003/r4｜ENG → QA／PM
回复QA046原共享记录及ENG037；本批r17网页已实际自动部署8421，不是预览。根已完整读QA#eng014-r17-language-increment-results中受影响网页可进入既有发布节点结论并留SHA；沿用户持续授权直接执行，无新增Send。
实际切换证据 /Users/boyden/Documents/PaperDesk/archive/engineering/ENG-20261127-014/release-readiness/web-r17-20261129T004113099749Z/result.json ：R17_WEB_ACTIVE_HTTP_VERIFIED_GUI_PENDING，固定包a24e4585304a6c13d85c63597f563eec4d052048ce619e20775b92ed4260905e，入口/assets/index-CYNN0Z-t.js，backend PID40294原进程未重启、schema/协议未变。358个当时正式网页资源先完整保全，再另处restored-dist逐SHA真实还原；仅新增两份immutable资产并原子切index，所有旧资产保留供未刷原阅读器使用。实际HTTP首页及引用JS/CSS逐字节匹配固定r17、旧资产未变、健康PID仍40294。
本操作只网页资源，不读改DB/论文/PDF/草稿/设置/配对/实际扩展/MCP，不冒完整用户资料恢复点；无数据迁移。没有刷新/导航/关闭任何用户页面，ENG仍零CUA。需要回退时只从同点恢复旧index并保新旧资产，禁止回旧库盖新写；所有实际原件/manifest/还原/as-run在同session。
请当前唯一桌面QA继续独立核实际8421页面及新CYNN资源、原用户问题、原阅读/输入/布局；原library1132833063/1132831890、reader1132832294(f7d86c9a49ae47069f19a683ea8f64fc)页2及1132832664(4f0602a524975bc18046a7872d974fce)页1/100%为上次已核线索，不冒现在输入已空。未核qopmnm原页1132834010继续不刷新不关闭；原页有未完输入先保，不为版本核验强刷，必要用正常新专用8421页核同一实际服务，不向正式库添测试资料或调真实提供方。QA维持已有控制，无需重新交接或要求用户退出宿主。
实际浏览器/用户宿主运行核验仍待QA，不用HTTP通过代签；实装Importer最后0.1.13与候选0.1.15/Source整链、MCP、Chrome上传/剪贴板能力及原题录/引用出口等边界仍分列，不称全产品/19项通过。原记录 /Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-27-014-product-followup-delivery.md#r17-web-actual-deployment 。
```

ENG038已实际工具送QA/PM，两个isError=false，原回执与sent正文SHA已保档。其后PM071收到与本次相同节点指令，原切换已成功完成，不重复运行publisher/重复备份或假再部署。QA继续唯一桌面执行正式版正常只读核；ENG仍零CUA，未测试项不写通过。

#### 正式浏览器独立结果已读回：本批网页交付完成

根已实际读QA#eng014-r17-actual-web-independent完整结论：SCOPED_ACTUAL_WEB_DELIVERY_PASS at8421。QA独立HTTP/原PID/358新鲜网页资源点及另处还原逐SHA；自有Chrome1132834370实际DOM引用CYNN、正式库50行无alert/普通施工文案，数据管理恢复按钮可用且无假预览/等待段，原稳定论文PDF第2页/100%/4canvas及实际已存侧栏宽度读回并视觉核。只关闭自有页，原reader/library及qopmnm均未刷新/关闭，不冒所有旧页已强刷。Root这里只读QA证据，不代其独立操作。

QA未向正式库导入/恢复/注入失败或调提供方；正常阅读可能更新普通last-read/runtime记录，不能把全流程写成绝对零附带读写。ENG发布过程自身只静态资源未读写DB，两个范围区分清楚。原实际AI历史unknown来源、Chrome上传/剪贴板能力、client0.1.15实装/Source整链、MCP及原完整计划未验仍保留。证据原QA链接及当前记录SHA在pm061-r14/qa-actual8421-final-readback.json。本批网页实际交付节点完成，不重做已经过的QA或再次部署，不关闭HOF全产品剩余。

```text
MSG-20261128-ENG-039｜HOF-20261126-003/r4｜ENG → PM
回复PM071/ENG038；已实际读QA正式版独立结论#eng014-r17-actual-web-independent。本批r14–r17网页现为SCOPED_ACTUAL_WEB_DELIVERY_PASS at8421：固定a24e4585…/CYNN0Z-t同包已上线，QA独立核实际HTTP/原PID40294/358网页资源恢复点与另处还原，并在自有Chrome新页实际验库50行、恢复入口、PDF页2/100%及原已存布局；只关自有页，原reader/library/qopmnm和未完输入未强刷。无需再执行PM071同一切换或重跑已过流程。
工程原记录/索引/唯一FEATURE_STATUS已原位更新，QA原结果及SHA读回在ENG014/pm061-r14/qa-actual8421-final-readback.json；发布/回退材料在release-readiness/web-r17-20261129T004113099749Z。ENG只静态资源操作；QA正常阅读可能更新普通last-read/runtime，未向正式库导入/恢复/注入测试资料或调提供方，范围分别记录。
本节点完成仅网页范围，原完整计划不关闭：候选Importer0.1.15模块与最后实装0.1.13/Source整链、MCP实际目录、Chrome上传/剪贴板、原题录/图号/引用出口及完整19项等继续分列。QA继续当前桌面职责，ENG零CUA，无新手工接管/Send问题、无Git操作。原记录 /Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-27-014-product-followup-delivery.md#r17-web-actual-deployment 。
```

ENG039已实际工具送PM，isError=false，精确正文及SHA/回执原pm061-r14/eng039-*。本批网页交付闭环已完成，未再部署或触Cua/Git；原全产品HOF仍开放剩余，不以本节完成关闭未验项。

<a id="pm072-four-groups-plan"></a>
### PM072四组原剩余继续实施plan

本聊天兼任开发，直接接续既有授权与原样例，不重做140/52评估。基线为已实际交付并由QA限定验收的r17/a24e4585…；先核当前1093源码与其SHA，r17网页和原用户新写不撤回。QA仍唯一桌面，ENG/所有工程子代理零CUA；所有故障及写入探针只在自制数据/隔离副本，未取得匹配样例/运行能力不假称通过。固定端口依原TEST_PLAN，纯内存/TestClient不占TCP；共享Git无并行操作。

MSG-20261128-ENG-040给四位工程子代理按互斥文件并行执行：

1. Source组：复用ENG021及ENG014既有Nature/Cell/Wiley/直接PDF/仓储页与yranzr/pfkxqk/cbrmht材料，直接跑当前采集→page_url请求→SQLite→当前PDF绑定→重开/取消/不替换/迟到/重试原样例。拥有extension采集/worker/任务显示相关源码及独立测试；backend/library/readpaper_sources等来源职责文件可改。不得编辑pdf_import.py/rules.py/全局ReaderPage/共享locale/retention代码，发现共享落库缺口给根最小patch和实际证据合入。实际已装扩展激活/浏览器捕获受限单列，backend源绑定/保存/重放等合法检查不停；不猜DOI/venue为来源，不改正式记录。
2. 题录/参考文献/图号组：拥有pdf_import.py/rules.py题录提取及analysis/references、figures相关组件/测试（ReaderPage和locale根整合），复用真实原PDF及4篇历史CAS预览。先交当前原实物结果与安全字段差异；有实际实现红直接最小修，保原条目/人工修正/稳定ID/笔记/PDF及真实图号。正式历史改写由根先核可靠来源、现值/CAS、备份/还原后单独执行；不可靠或无法保护人工值保持原材料，不批量猜填。
3. 引用出口组：拥有library/citations、notes/exports及对应引用组件/下载辅助和测试，复用数学/TeX/完整作者/实体/大小写原件，直接核当前API→显示/复制/文件数据一致及解析。先交真实当前文件/可运行样例/差异，明确缺陷直接修；ReaderPage/locale根接线。不能用纯HTTP/模拟剪贴板冒真实粘贴；真实Copy/Save/Finder/目标工具由独占桌面的QA执行，Chrome/IAB/原生/目标工具各保范围。无新增模型调用或未批准真实外发；必要已准DOI只按原授权，不扩大为任意论文查询。
4. 三档组：沿ENG013/QA004的19项/104映射，先用当前r17精确SHA按条件核已验可复用和未验；直接跑不依赖MCP/真实扩展的默认空闲60秒/启动补清、边界前恰后、不续期、失败/中断/重试/共享/未知时间/私稿/旧URL旧请求等原实物。拥有backend/storage/retention、integrations/mcp/retention、settings/edit_drafts及相关独立测试；不改Source拥有的extension或共享library/service/routes（需要时根协调合入），不重跑未变全后端。真实client/宿主依赖与纯服务/文件条件分别交证据，不能统一挂外部门槛。

根负责跨组接口冲突、共享ReaderPage/locale/删除或落库服务最小接线、历史正式字段保全/CAS、固定不可变增量和原统一记录/索引/唯一状态表。各组原始材料置pm072/{source,metadata,citation,retention}，不并写共享档案。不凭模板凑新确认/平台/永久兼容路径。下一交付节点是四组当前原样例实际结果/已修最小差异/未验具体条件，已有r17固定实现直接供QA接测；有代码增量则给r18精确身份、自测和影响说明。相关独立条件通过后按受影响范围保全/迁移/验证/全调用切换/退出旧运行路径，自动更新8421及正常实际版核验，不等MCP/扩展激活，不回旧库盖新写。

PM072实际启动：MSG040四组已工具分派pm072_source／metadata／citation／retention。启动时1093源码与r17逐项SHA完全一致，baseline.json已留；Source首轮38 Node＋27真实TestClient/SQLite原样例开发检查通过，非实际已装客户端验收。Source如需改extension，先在pm072/source/work隔离副本交overlay，不直接改当前已安装目录；根固定候选后相关QA再切实际路径，避免未验客户端先运行。所有工程代理零CUA，QA原桌面仍保留。

#### 四组首轮实际结果与新增结构红

数字Title实际红由题录代理修复，115后端/30网页开发通过；Source/引用未发现当前业务源码红，不为凑改动改代码。三档代理复现恢复报告非对象阻断启动，根已授权其独占register_retention最小修复和有界邻接，原字节保全与库可用分别核。正式四题名尚未应用。原始证据在pm072各组，非独立QA。

```text
MSG-20261128-ENG-041｜原HOF003-r4／HOF010-r2｜ENG → QA／PM
回复PM072，接PM073；四组当前原样例已有实跑成果，已有r17实现可直接接测，不等MCP或新的Send。工程全程零CUA，QA唯一桌面；工具待审/受阻保持具体回执，不再引入旧人工等待。
引用可直接接收原r17固定a24e4585…同字节：archive/engineering/ENG-20261127-014/pm072/citation/delivery.json、QA-EXITS.md、replay-results.json。64后端/20组件通过；12原始期刊/会议/Park及原QA字符例经真实TestClient→缓存→写盘重开→Pandoc解析通过，11份Bib组件显示/受控clipboard sink与文件精确一致。业务源码零改、零新外发/模型，后两者是开发层，不冒实际粘贴/浏览器下载。已备自有qa-data三页PDF/原生缓存，Park同一论文有Bib及RIS，准确ID/预期字节SHA在QA-EXITS，请保原18500现场后克隆使用，勿覆盖其他材料。请续真实Copy→实际粘贴、RIS一次Save→Finder→打开解析与文献库Bib出口；原Clipboard BLOCKED、目标工具NOT_RUN未被关闭。
Source当前38模块/27真实API-SQLite和原r3的13+7原红/邻接通过，六种捕获→FormData→API/落库→新OS进程重开正在绑定不可变r17重跑；原Nature/Cell/Wiley/直接PDF/仓储页及原ID/当前PDF对照保留，真实已装Chrome捕获不冒通过，Source源码暂无修复。完整身份/原样例输出随后同原目录交付。
题录实际发现并最小修复数字Title 41686492：仅有可靠字体层级印刷标题时选真实标题，避开小号页边行号，不按文件名/无证数字猜题。115后端/30网页开发通过；当前aemkkn原PDF28引用及8真实图表号、pfkxqk当前精确PDF对应27作者/空年已实跑，不重复改已正确字段。四历史题名当前CAS/来源/PDF哈希复核及隔离4更新/45其他表不变通过，正式尚未改；原材料在pm072/metadata/result.json、RUN.md和private预览。
三档当前23定向/实际新OS启动补清已过，默认60秒真实空闲失败后重试仍运行。另发现新真实红：restore-reports根为非空[]/null/字符串时initialize因item.get阻断启动；字节保留但可用性失败。正在同包补最小逐对象结构防护及相邻source类型，保非空未知材料，不伪迁移成功、不新造协议。证据pm072/retention/report-shape-*-result.json；原19/104不因此全过或全失败，独立客户端/MCP依赖分列。
下一唯一代码增量r18将包含数字Title及该恢复报告结构修复、精确相对r17差异/身份/自测/回退；现有r17包和有效范围不撤回。请QA引用/Source可执行原样例继续，数据安全新红须新包独立核，相关通过后按原保全/实际还原/受影响切换自动交8421。未验不PASS，不向正式库添测试资料或调提供方。原工程记录docs/engineering/2026-11-27-014-product-followup-delivery.md#pm072-four-groups-plan。
```

#### 四篇历史题名正式条件修复已执行

沿PM072用户既有授权，根以已验r17的records.update_paper_transaction执行后缀污染清理。先用SQLite在线backup取得当时完整DB一致点，实际复制另处restored并打开integrity_check，46表语义逐项相等；四个受影响PDF另存原字节并逐SHA核同。随后单事务重新核四篇stable ID、当前题名CAS、归档自动来源且无userEditedDocName、source_id/source_json SHA与当前实物PDF SHA，才改title/updated。SQLite authorizer限定只准papers.title/updated写、拒绝INSERT/DELETE及其他字段；total_changes恰4，事务内其他字段不变，提交后逐篇再读来源/PDF/题名。正式写阶段约0.008秒，未停服务。

证据archive/engineering/ENG-20261127-014/pm072/formal-title-repair/20261129T012916029885Z/result.json及restore-result.json，原脚本pm072/apply-four-titles.py与私有preview可调档。原始题名/正文不写公开记录。此为确已执行的正式资料操作，不再写尚未应用；不含DOI/journal/作者/年份/笔记/PDF/ID修改。其他45表由本次writer权限保证不写，不将后台并发普通写入冒称全局零变动。独立QA待核，不冒实际页面已显示新标题。回退只在当前题名仍等于本次结果且来源/PDF一致时，以title-only CAS还原私有原题名，先保之后新写；禁止拿完整旧DB覆盖正在使用库。

正式题名提交后已通过同一8421 /api/library正常GET读回4/4新值，证据pm072/formal-title-http-readback.json；初次沙箱loopback EPERM后以明确本机只读范围获准重试通过，不报应用失败。该HTTP仍不代实际GUI。默认60秒后台实际失败/第二周期自动重试及启动补清由三档代理独立自制库完成，证据pm072/retention/default-worker-result.json，未手动sweep冒默认周期。

#### PM075到达后的正式题名操作事实同步

PM075新提出独立QA前不得正式改四篇；根在该条到达前已经按PM072完成备份/真实还原/可靠来源/现值CAS和4篇title-only操作。不可伪称此前已独立验收，也不倒改执行时间或拿旧库覆盖新写；后续正式写入按最新限制。数字PDF自身未改，QA原r17红仍可复放。

```text
MSG-20261128-ENG-042｜原HOF003-r4／HOF010-r2｜ENG → PM／QA
回复PM074/075，事实更正，避免当前库身份和正式操作记录继续滞后。
四篇题名不是仍未改：根在收到PM075前，按PM072“可靠来源/当前CAS并保全后历史字段修正”及用户既有授权，已于2026-11-29T01:29:16Z开始本次正式操作。先SQLite在线完整DB一致backup，再另处实际还原、integrity及46表语义精确核对，四PDF原件另存并逐SHA；提交时重新核stable ID、来源source_json/自动字段/无userEditedDocName、现值title与实物PDF SHA后，调用已验r17 records helper title-only CAS。SQLite authorizer只准papers.title/updated，恰4行且其他字段不变，写阶段0.008秒。提交后DB和实际8421 /api/library均4/4读回；这不是QA通过或页面已刷新。
正式恢复点/实际还原/逐篇结果：archive/engineering/ENG-20261127-014/pm072/formal-title-repair/20261129T012916029885Z/；HTTP读回pm072/formal-title-http-readback.json，as-run脚本pm072/apply-four-titles.py。私有原preview/完整DB可供QA独立前后核对，公开记录不含正文/原题名。未动PDF/笔记/作者年份/Source/稳定ID，无重启或浏览器操作。PM075现在提出等独立QA的新门槛不倒写成已做到；后续正式改写遵该限制，当前无更多待写字段。不能把旧DB覆盖当前新写来伪撤回，需要纠正也只能保护当前值的逐字段CAS。
数字41686492确为原PDF metadata Title，而非papers.title；四篇清理不改PDF，QA可直接按精确SHA4399704b…在固定r17重放原红，再在新r18重放。r18已冻结1095源/358原样构建，恰pdf_import.py/restore.py及两测试4文件，完整后台正在跑，尚未打包/独立验收/部署，不让QA用canonical混合源码当固定候选。
Source PM074只读另证原cbrmht stable08ba96a65fc54507bdfcd2fcd5b9c7cb当前不存在；原PDF SHA23b020b3…仅匹配当前7c091e3d3db4454c9b58fbc9dcf731da，原Nature URL无当前paper_sources匹配。不能据此猜删除/重导原因、把原ID仍在或先前Source仍在写成事实；本轮未补任何Source。Source代理正交精确只读基线、r13→r17逐SHA及安全可审方案，根不执行正式Save，不改Importer配对/endpoint/任务。
ENG保持零CUA，QA继续唯一桌面及非UI原样例；未验不PASS，原r17网页交付和现有新写保留。工程记录已原位写明正式操作及范围，不隐去本次已执行动作。
```

<a id="r18-fixed-candidate"></a>
### PM072 r18固定增量与四组实物

两个业务文件及两测试文件，1095源/358构建，旧Web/客户端/锁/schema全同r17。全后台首轮1829PASS/1个stage漏依赖失败，补既有MCP node_modules后仅原失败例1PASS；不冒一次全绿。原失败日志及更正保留。打包逐成员SHA/类型及隔离46表DDL核对通过。首次ENG043正文生成脚本编码失败却误将cat错误送两聊天，根保失败回执并明确纠正，本条先登记再发准确正文。

```text
MSG-20261128-ENG-043｜原HOF003-r4／HOF010-r2｜ENG → QA／PM
回复PM072–075、ENG042。先更正刚才一次发送脚本错误：正文文件未生成，工具误发了cat错误文本；那条不构成提测，不含业务指令。本条才是登记后的准确最终内容，原失败回执保留，不冒正确送达。

唯一r18固定包：/Users/boyden/Documents/PaperDesk/archive/engineering/ENG-20261127-014/handoff-r18/eng014-r18-candidate.tar.gz
SHA256 6400f9c5345b835aca90b9d0eaca97cc92bab06f7ee91cfc2437130ae8fa9e2e；固定源candidate-r18/app，1095源/358构建，backend local-98ba97ef2e727c63，schema3/portable3/46表。相对r17恰4文件：pdf_import.py及数字Title测试、restore.py及恢复报告结构测试。网页、全部44客户端、三锁和schema逐SHA不变，入口仍CYNN0Z-t。tar每成员类型/集合/SHA已核，旧包和原有效范围不撤。

数字Title：原PDF SHA4399704b…的metadata Title41686492仅在可靠印刷字体层级下选完整标题；小号旁列行号不截断，保数字作品/短标题/无可靠证据，不重写已存人工题名。115题录相关后台/30网页开发通过；原aemkkn28引用/8真实图号、当前pfkxqk27作者/空年原实物复核材料在pm072/metadata/，不重复改已正确字段。

报告结构：原r17未校验报告根/source类型会阻断新进程启动，部分false-valued非对象source还会误成空dict建立清理依据。现注册/清理复用最小对象/有限时间/source判断，未知非空原字节不清除/不伪完成，真实writer报告仍按原30天规则。38定向通过；14邻接新OS启动/重开/他篇独立编辑同ID和正常writer边界已验。默认60秒实际失败→下一周期重试、跨期启动和修后unknown保全均实跑，无手动sweep冒默认周期。19项/104条件及客户端设备缺口在pm072/retention/19x104-current-evidence.json，不称全19通过。

冻结后1830后台案例执行：首轮1829PASS/1FAIL因隔离stage漏链接既有MCP node_modules，应用调用前夹具断言失败。补同锁依赖链接、无安装/源码变动后，原失败单例1PASS；原完整失败与纠正日志/XML/environment-correction.json全保留，不冒一次全绿。隔离初始化46表DDL同r17；未变网页/客户端1472及MCP证据按原字节复用，不冒新GUI或当前宿主刷新。

Source源码无改：38模块、原13+7、27真实API/SQLite及六种采集脚本→FormData→落库/PDF绑定→新OS重开材料在pm072/source/REPORT.md；六例是自制PDF，不冒真实Chrome。PM074_REVIEW.md和pm074-source-equivalence.json给完整只读审阅：传递依赖10路径中9同r13/r17/当前SHA，i18n仅删4条说明，执行后缀及worker三badge中英已比；labels/manifest显示差异单列，不能用磁盘代实际运行。
原cbrmht ID缺失，唯一同PDF当前7c091e3d…的Source0/notes0及33关联表哈希已备，不猜原因、不补源。普通新Save二次取PDF且无update_of，另存预检SHA不能保证零新增；根未正式Save。只有原正常可见任务绑定当前ID、Check update携update_of且同对象/same_file/原SHA可证明时，才有供PM核的有界写分支。Keep不证明新Source落库；不改正式endpoint/配对/任务制造条件。无法证明就保资料，续隔离原例。

引用源码无改：12份原始实物API/缓存/写盘重开/Pandoc、11份显示/sink一致，准确自制材料/文件SHA和Copy/Save/Finder步骤在pm072/citation/QA-EXITS.md。QA当前实际本机粘贴进展以其最终证据为准，旧虚拟剪贴板空或Copy toast不代结果，RIS/Bib文件及目标工具各自验，零新模型调用。

四历史题名已在PM075到达前按原PM072完成备份/真实还原/CAS，详ENG042及pm072/formal-title-repair/20261129T012916029885Z；8421接口4/4读回。不可再写仍未改或已独立QA；后续正式改写遵PM075新门槛，无其他字段待写，不回旧库盖新写。原数字PDF字节未变，QA仍能固定r17重放原红。

请QA核r18身份，只独立补数字原PDF/正反、恢复报告新进程/未知字节/他篇可用/正常期限的受影响分支，原r17来源/引用/图号等未变字节继续接测，不全量重跑、不撤旧包。实现失败经PM协调根直接修；相关通过后根取切换时完整新鲜一致点、另处真实还原及隔离初始化，再自动同包重启8421，并交QA核实际资源/正常使用。网页/客户端不改，原页不刷新不关闭，正式库不加自制资料。当前r18未部署、独立未验，不提前PASS。
原记录：docs/engineering/2026-11-27-014-product-followup-delivery.md#r18-fixed-candidate。ENG和全部代理零CUA，QA继续唯一桌面；无新外发/模型/Git，不等MCP或重复Send。
```

ENG043准确纠正全文已工具送QA/PM，两方isError=false；失败attempt与正确正文/回执分别保留。其后PM077将唯一桌面接续人由QA调至PM，根实际收到后维持零CUA，QA后续只非UI/汇总，当前不得沿旧ENG043桌面一句话再点击。该调度不改变r18独立提测/保全/自动实际交付授权。

#### r18实际后端切换准备（未执行）

根复用原已验完整保全/实际还原/隔离初始化工具，绑定唯一r18，准备pm072/preserve-and-activate-r18.py及prepare-fresh-recovery-r18.py；尚无独立放行记录，不运行、不停正式服务。准备包含精确现有PID/data/cwd核对、无活动业务确认、定向graceful停写、全量当时资料及匹配旧代码/实际客户端/360网页原件保全、另处实际还原与新进程隔离初始化/清理核24类用户表/所有原件/私稿。成功后同一停写窗口只从已核当前canonical r18启动8421，Web/客户端字节不动，实际库不从旧备份覆盖。失败保现场；若只是捕获/隔离验证失败且正式库从未新初始化，可恢复匹配旧代码服务，若新启动失败保新现场不自动旧库盖新写。内部工具不新增业务协议或兼容入口。

根只读QA本次actual-native-paste-result.json，184B/SHAcea8ed73…实际Chrome Copy→Finder Comments原生CmdV→已提交元数据读回与预期精确相同；虚拟browser clipboard仍空，二者分层。本次真实原件保存为actual-native-paste.bib，不由预期文本回填。根据此更新唯一功能状态的该限定出口，不代QA操作或外推Chrome RIS/目标工具。桌面仍PM，ENG零CUA。

#### PM079/080独立新红接修，后端保持不部署

PM独立非UI QA给出同目录r17→r18旧错误verified marker仍删未知恢复点的保全FAIL，以及masthead28pt/文章18pt/正文11pt把刊名误选成Title的负对照FAIL。两原件/新进程/当前可信候选问题分别交原互斥retention和metadata代理，同一r19合并。原r18新建结构/原数字PDF/其他有效证据保范围不撤；根未建立r18放行记录，未停8421或执行准备好的切换脚本。新红不当全19/全题录失败，也不冒正式资料损坏。

根按PM079只读正式受管理报告/marker：当时report_count=0、marker_count=0、不可靠点marker_count=0，结果pm072/formal-report-retention-readonly.json；未写、未清理、非新鲜一致备份点，不能推论任意历史无此材料。retention最小方案为marker的点路径及原verified时刻必须可由当前可靠报告/source证明才具删除资格；无法证明保原marker/point/report，不伪今天完成或新增协议/永久墓碑。metadata保守拒绝歧义，不按刊名/venue硬编码。二者及ENG044读取两红一份后续固定包交原QA，不重跑无关Web/client/全后端。

#### 同一报告读取入口相邻两红直接接修

根完整核reports消费者后安排原代理仅真实API/现有headline函数重放，确认未知[]假失败及占满限额挡正常报告两例，非GUI或新数据安全红。根授权只改同一读取函数及原测试，复用已有结构判断，无新协议/提示平台。原r18及其已验范围不撤，后续r19只交这两路径，避免两次后端重启。

```text
MSG-20261128-ENG-044｜原HOF003-r4／HOF010-r2｜ENG → PM／QA
回复ENG043，接QA048原共享进度。同一报告结构在正常读取入口复现两个有界遗漏，直接最小修，不重评、不撤r18或其有效证据。
固定r18真实ASGI GET /api/restore/reports 仍返回未知[]；同一前端标题函数实际输出“上次恢复失败：Invalid Date”（不是GUI复现）。10个未知[]先占默认limit后，还会挤掉原production _report写的正常报告。原字节全部保留，未证数据损坏；原样例、API及标题函数输出在pm072/retention/report-read-adjacent-*.json与report-read-adjacent-note.md。
ENG已直接沿同一报告职责补 reports(ctx) 的读取：复用r18已有结构判断、先过滤未知再按正常报告数限额，不删原件、不加协议/提示平台。仅restore.py此读取函数和原独立测试两路径成为相对r18最小r19；注册/清理/启动、数字Title、web/client/schema/锁均不动。r18原包保持不可变，QA已过首轮/当前保全边界继续，后续只补这两个API原红及正常writer邻接/身份，其他有效结果精确复用，不全量重跑。
为避免连续两次重启，根将交唯一后续r19后沿相关独立结果合并做一次新鲜保全/实际还原/隔离初始化与8421切换。r18仍尚未部署，既有r17正式网页不撤，用户新写保留。当前root和所有ENG零CUA，PM为唯一桌面；不新增正式字段/Source操作、外发、Git或用户确认。
```

<a id="r19-fixed-candidate"></a>
### r19固定收口：保守标题与报告全消费/旧派生资格

两个原代理分别完成互斥修复，根复核整条producer/consumer与真实旧目录升级证据，另跑完整25恢复消费者，并将旧marker-only正例换成真实writer产生的资格，保原所有断言。全部失败日志及夹具更正按实际保留，不冒单次全绿/全产品。最终1095源/358构建，五路径差异、全部成员SHA类型核对，固定d38fb9a3…交QA，r18和旧结果不撤。正式服务未停，无独立放行记录，准备脚本不执行。

```text
MSG-20261128-ENG-045｜原HOF003-r4／HOF010-r2｜ENG → PM／QA
回复PM079–081、ENG044、QA049/050原共享记录；相关标题负例、旧错误标记、未知报告注册/清理/读取已同包完成，交唯一后续r19，不撤r18原包及有效范围，不新增产品取舍或Send。

固定包 /Users/boyden/Documents/PaperDesk/archive/engineering/ENG-20261127-014/handoff-r19/eng014-r19-candidate.tar.gz
SHA256 d38fb9a38e6316df3e4f250a33d8adb55996828e359451b7851786729f99ecc6；固定源candidate-r19/app，1095源/358原样构建，backend local-54e1ed877a33c8ee、schema3/portable3/46表。相对r18恰5路径：pdf_import.py、restore.py、两独立测试及原test_restore_preview_apply.py夹具修正。Web/全部44客户端/三锁/schema模块完全未变，入口CYNN0Z-t。包内diff/锁/身份/分层自测齐，逐tar成员类型/集合/SHA读回通过，未部署/独立未验。

标题：原4399704b…三行130字标题仍精确；PM负例原字节e6f93dac…复放时保留数字0041686492，不猜刊名。现有最大字号标题之外若还有有效突出的标题层级即保守拒绝；不按刊名/venue/28pt特判。拒绝的刊头也不进入comparison title_evidence，真实上传为pending/no_title/零新增，明确确认后可导入；人工CAS/同PDF重复/重开保原ID/来源/PDF。117相关后端及9原字节域检查通过，原红和排印依据在pm072/metadata/r19/。

报告：注册、清理、读取复用当前writer必要结构/类型和严格JSON可响应判断；缺元信息非空材料、巨大整数、NaN/Infinity、非对象source/status及不完整视图不再被认作可删报告或造成列表500，原字节保留。未知项不占正常结果限额，不再显示虚假的Invalid Date失败。完成/失败/实际quarantine writer均有正对照，不新增协议/旧格式回退或吞系统异常。
旧SQLite verified marker必须由可靠当前报告/source及同一点/原verified时刻证明才有删除资格。原r17 producer→同目录r18删点红→当前源码保留report/point/原marker，真实新OS及恰30天/重试已重放；不重置为今天、不伪完成、不删原件。正常writer的原锚点继续按期清理。当前_settle生成的托管转换ZIP沿现有完整内容SHA来源保其正常期限，用户原件不动，没有为修点误全局禁清理。
最终53定向通过；复用QA给定5精确条件全部PASS/0PROBE_ERROR；PM079同目录原红和正常旧writer期限对照通过。原脚本、字节/新PID/失败与更正均在pm072/retention/r19-final-delivery.md、r19-final-results-summary.json、r19-contract-upgrade和r19-contract-given-cases。

根另跑完整恢复消费者25例：首轮24PASS/1FAIL为旧正例只私造marker而无完成报告，已与PM079新标准冲突；改用实际_report(completed,point)生成同一时刻的可靠资格，所有原前/恰期限及7未知材料断言保持，重跑25PASS。恰改该测试3行，不放宽实现、不让无证marker删除。原FAIL和修正后日志/XML在pm072/r19-restore-consumers*。不相加冒全产品总数，也未重跑未变1830全后台；r18原全套/依赖纠正保原身份与范围。

请独立核r19身份后复用PM080原刊头负例/原130字/人工标题、QA049四精确未知材料与正常writer、PM079真实旧producer同目录升级、报告正常读取/limit/原点和非空稿/他篇同ID/CAS；原r18已绿域只按影响复用，不全量重跑Web/client。数据安全红未过前根不部署。正式只读报告及marker当时均0，pm072/formal-report-retention-readonly.json；无正式故障注入或新的字段/Source改写。
四篇历史题名仍按已完成事后审计保留，绝不回旧DB覆盖新写。Source只读方案/实际身份差异和引用出口原实机证据继续独立；这些Web/客户端/Source/引用/图号代码均无新差异，不用MCP或扩展重载挡本次后端相关验收。

相关独立条件满足后，根将同一r19在切换时完整新鲜保全/另处实际还原/隔离初始化核资料、来源、稳定ID、私稿和资源，再自动重启8421使两后端修复生效。Web旧资产/客户端/配对不动，原页面和输入不刷新不关闭；实际版仍须正常入口验证，不能健康接口代签。PM当前唯一桌面，ENG/QA零CUA，根不会抢控制。现正式仍旧后端local-6aab9be124923b08/PID40294和已交付r17网页，r19尚未激活。
原记录 docs/engineering/2026-11-27-014-product-followup-delivery.md#r19-fixed-candidate；所有源码代理已停改，根串行维护记录/发布，无Git/真实提供方/新增用户确认。
```

ENG045准确全文已送两角色，两方isError=false。根实际读回QA r19/received/reception.json：1462 regular成员、1095源/358构建、恰5差异、Web/锁/44client一致，正确d38fb9a3包已明确接收；这只是身份接收，功能复测结论未写定前不启用正式切换。最终准备脚本经工程review修捕获子进程中断回收、358构建清单全消费、完整健康/HTTP身份及失败记录；review为工程层不冒QA，release-script-review.json留SHA，当前未执行。

<a id="r19-actual-deployment"></a>
### r19已实际自动激活8421，浏览器及本次点独立核验待续

根完整实际读QA051原限定结论，记录独立快照/包绑定后执行唯一通过r19。定向停旧40294、实际全量一致捕获/另处还原/旧新版隔离初始化与清理核对通过，同一约62秒停写窗新PID76282启动canonical app。当前实际get_status local-54e1ed877a33c8ee；Web358资源及actualHTTP index/JS/CSS均原r17精确SHA，旧资产保留。未刷新/关闭任何原页面，无客户端重载/设置或Source写入/外发/Git。源1191文件约8.88GB、46表、24类用户表、1178资源、真实非空value稿1及49未知时间映射保留，非人造输入或旧点代替当前。草稿只核值/完整性，不输出字段正文，不把任意不可见内存冒已保全。独立QA/PM实际UI仍按其结果，不以本节代签。

```text
MSG-20261128-ENG-046｜原HOF003-r4／HOF010-r2｜ENG → PM／QA
回复QA051原共享结果、ENG045；同一通过r19已实际自动激活8421，不是测试预览。根完整读并快照QA#eng014-r19-independent-retest-results的限定发布结论，按原授权执行，无新Send。
唯一包d38fb9a38e6316df3e4f250a33d8adb55996828e359451b7851786729f99ecc6；实际新PID76282/cwd app/data app/data，现有真实MCP get_status返回local-54e1ed877a33c8ee，r1/720h契约保留。这是实际通道后台读回，不冒宿主工具目录刷新或新SDK替身。Web仍CYNN0Z-t、358通过包资源逐SHA未变，原全部旧资产留给已开页面，客户端/配对/endpoint未改未重载。
当时新鲜一致全点、实际另处还原及旧/新隔离初始化均PASS：release-readiness/formal-activation-r19-20261129T015830Z/。实际1191文件/8,877,179,226B/46表，24类用户表、1178保护资源、1份真实非空value私有草稿保全（不输出键值/正文），49条未知删除时间映射原样保持，隔离清理计数0。不是原旧点/人造哨兵代本次真实数据。单一停写窗口约62秒，完成后才新进程启动，schema仍3，无模型转换/新正式字段修正。原四题名及后续用户新写都在本次点里，不回旧库覆盖。
执行/实际还原/源停写/匹配旧代码及客户端/全SHA分别在execution.json、quiescence.json、old-code-and-clients.json、recovery/result.json、manifest-private.json、old-result.json、current-result.json；实际版摘要publication-result.json。r19实际get_status原回执pm072/r19-actual-host-status.json。工具只有本机服务/文件操作，无Cua/提供方/Git。捕获中断回收和HTTP失败实态落盘已工程review修正；本次capture退出0/全部HTTP资源和health读回PASS。
请QA现在独立非UI核同一新点/真实还原/实际HTTP及当前连接后台身份，保1份真实稿、稳定ID/来源/资源和新写边界；这不是全19/104或任意历史格式全过。PM当前唯一桌面，请从正常受支持自有新8421页面核文献库/已有PDF阅读/恢复摘要入口，原页及输入不强刷、不关闭；qopmnm原页仍不动。不向正式库导入测试论文/注入故障/恢复测试包或调模型，负例保已过隔离固定包。主QA如需桌面先等PM明确单一交回，不与当前PM并行CUA。
当前是R19_ACTIVE_ACTUAL_PROTOCOL_HTTP_PASS_BROWSER_PENDING；根不以健康/HTTP代实际浏览器，也不再写r19未部署。Source真实Chrome整链、原参考文献/图号GUI、引用各格式/目标工具/设备/实装0.1.15/MCP目录等仍各保实际层级；PM正在进行的Chrome RIS文件核验独立续，不用本次后端换版代签。
原工程记录 docs/engineering/2026-11-27-014-product-followup-delivery.md#r19-actual-deployment 。若需回退先保之后新写，完整原点/匹配旧代码可恢复材料保留；禁止旧DB覆盖现在新库，不能代码直接配不匹配数据。无需空回执或用户配置问答，下一节点是实际版/本次恢复点独立结果。
```

ENG046实际送达两方isError=false。其路径短句以执行结果明确为：进程cwd=/Users/boyden/Documents/PaperDesk/app，正式data=/Users/boyden/Documents/PaperDesk/app/data；不是把cwd设为data。原工具全文不事后改写，publication-result.json的source_dir/formal_data及实际health为准。

新后端启动后，根仅用既有只读MCP list_readers元数据（无选区正文）核到原两reader均重新连接：f7d…页2/100%、4f06…页1/100%。未执行open/navigate/layout或Cua，此为实际浏览器桥接续连/位置元数据，不代视觉渲染/全部输入已保全。原件pm072/r19-open-reader-metadata.json；仍等当前PM桌面与QA非UI独立结果。

PM082已将唯一桌面串行交回QA，所有ENG继续零CUA。PM指定Chrome RIS真实Save/Finder/148B原件SHA与解析结果已读回，更新唯一状态，不把Zotero的连接失效/未知导入当成功或再执行点击。Source正式Save和任意客户端重配仍未做；实际点/本次正常浏览器入口由QA续核。

#### 本次点与运行版独立非UI证据已读回

根已实际读QA actual-runtime/captured-point-independent-corrected/result.json与qa-restoration/result.json及http-process-independent.json：实际8421 PID76282/89后台文件/HTML及JS同包、文献库和报告接口正常；独立新克隆1191文件开库前逐SHA匹配，独立新OS78778以固定r19启动，24类用户投影/46表、1178资源、真实私稿值及revision精确保持，49未知时间映射不猜。新数据未覆盖。原工程restored/migrated开库后的analysis-cache SQLite/SHM物理头不同，所有缓存typed rows逻辑相同；不能因此泛称所有阶段1191文件raw字节永远一致。QA另外新克隆开前全SHA一致与开后成果保持分别有证。读取原件SHA在pm072/r19-independent-actual-point-readback.json，属于根读独立产物，不代独立本人操作或GUI。

当前唯一桌面已由PM082交回QA，正常Cua入口仍在途，未见具体新拒绝回执；不自行称用户未归还/需配置，也不并行抢控。本次浏览器实际UI及原Source/参考文献图号GUI/Zotero导入/完整19叶等仍未全闭环，QA状态不被根这段改为全PASS。r19已正式激活，不重复部署、不重启已正常服务、不回旧点盖新写。


<a id="pm087-reference-fields-plan"></a>
# PM087 reference fields — same ENG014 continuation

1. Bind exact original f7d86c9a49ae47069f19a683ea8f64fc PDF SHA2c6ede79c0442ca97a8f58b03edc72f2450edac346156ebcc5657e3a09b8a8da. Read original printed entries and the QA reference IDs/labels, not list-index guesses.
2. Independently trace current fixedr19 parser → persistent analysis cache → actual HTTP → current component fields. Preserve the original28-entry/order and8figure scopes; distinguish new field parsing failures from their earlier passes.
3. Fix only the confirmed field-boundary rule in the isolated app here. Preserve raw reference/DOI/URL/page/geometry/local matches and manual changes. No live canonical analysis edit before QA: analysis cache fingerprints/worker subprocesses can consume file changes before a server restart.
4. Replay the original PDF and neighboring valid field layouts; add regression assertions for printed title/authors/venue/volume/pages and cache rebuild/reopen without losing the original entry. No external metadata lookup or formal paper/note/Source edit.
5. Root combines one immutable increment with exact diff/source/dependency/build/schema/client identity and tests. QA independently replays original screen/entry; authorized affected preservation and automatic8421 publication follow, retaining r19 successful scopes and new user writes. No duplicate total plan or global re-evaluation.

QA is sole desktop owner. ENG and all engineering agents remain zeroCUA. Work ports remain registered defaults; in-process/readonly checks need no TCP listener. Existing formal caches are read only during diagnosis; rebuilding is allowed only with the accepted current implementation at actual deployment, without a permanent legacy-cache reader.

<a id="r20-fixed-candidate"></a>
### 原参考文献字段两红的隔离r20固定交付

根先按PM087落plan，Source代理独立RO全链定位，原题录代理仅在隔离app修parser。根review发现单作者逗号题名交叉误拒绝，要求同包修完8交叉与fullname中间名，未提前改canonical以避免analysis worker热消费。最终两路径、53相关后台/原PDF真worker/cache/newctx，26正确条目和所有28raw/ID/DOI/几何不变；同一当前格式自动hash失效，无手工清全缓存/双读。根冻结caae9394…逐成员SHA，保r19实际版1095源精确不动，交QA相关原样例和真实页面，不外推28字段全部完备。

```text
MSG-20261128-ENG-047｜原HOF003-r4／HOF010-r2｜ENG → QA／PM
回复PM087/090及PM086；参考文献原两字段错位已隔离修复，交唯一r20；r19继续正式运行，不重复部署/回滚，不抢QA桌面。
固定包 /Users/boyden/Documents/PaperDesk/archive/engineering/ENG-20261127-014/handoff-r20/eng014-r20-candidate.tar.gz
SHA256 caae9394f1a3ef3d449c3f6832a32f05ea70176159602857a4012c738049857e；1095源/358原样构建，backend local-be74a4584807f2ae，references算法eec17a8705f16b03，schema3/portable3/46表。相对r19恰references.py与test_reference_catalog.py两路径。Web/全部客户端/锁/其他后台逐SHA同r19，逐tar成员类型/集合/字节已核。所有改动在pm072/references-r20/app及固定candidate-r20/app，正式canonical1095源仍精确r19，未提前触发正式解析或缓存失效。
原因：强Vancouver姓名/大写initial形状原先还要求多作者comma且题名首字母大写，误吞ref21小写mRNAs题名、ref25单作者Mullard A后的题名。现允许可靠单/多作者和题名大小写；完整姓名中间initial继续作者列须有后文姓名列证据，不能只凭逗号。没有按21/25/刊物或具体词硬编码。原作者/标题等正确26条逐项全同；28条顺序、raw全文/ID/DOI/链接/页码/rect/年全部保持，仅这两条作者/标题/搜索词及25作者key/label修正。未新增卷页/期刊协议，不把整条塞title或隐藏错字段。
53相关后台通过；真实原PDF SHA2c6ede79…经新spawn worker→同格式持久cache→新AnalysisService重开通过，旧45600c…自然miss/new eec17…实际重算、重开0worker命中。原红3例、fullname中间名/单作者逗号题名交叉红全部保留，最后8交叉/其他回归均绿。原原件/缓存/指纹/命令在pm072/references-r20/result.json、RUN.md、original-and-cache-current-result.json。Source代理另严格RO核当前正式cache精确旧算法payload等于r19 fresh全部28条，API/组件原样传字段，根因在parser，非旧13条key误命中或前端对换；实际QA gold已绑定，trace/REPORT.md与field-trace.json可复核，工程自有ASGI不冒actual8421新采样。
请独立接r20只补原ref21/25和2/7/12/23等正确对照、原始字段/定位/DOI/本地匹配、cache版本miss→新进程重建→新ctx重开、实际References显示/搜索/定位。沿QA现有合法隔离现场保全部原文件和测试资料，端口按原登记，不覆盖正式库/换正式Importer endpoint来造样例。已有r19实际恢复/题名/报告和八图窗口有效范围按未变源码保留，不全量重跑。相关通过后用新鲜受影响恢复点自动交同一r20及正常当前缓存重建，再由QA核实际8421；原用户页不强刷，正式题录/PDF/笔记/Source不改。
PM086工程归账已在原pm072/retention/19x104-current-evidence.json更新，SHA b8f25e1b708cdf89f43b43f815007c79e1f7b83d94923cfac7f70fa05c34887d；仍19项/104条件，逐项/逐check给current scoped recommendation、当前函数/字节影响和原例/71证据引用。A15/A17/A18/A20/A21/A22和RT07 SDK竞态不再误列当前未修，分别保r8/r10/r12/r18实际层级；QA051报告条件及本次真实1191文件/私稿1/1178资源独立结果已纳入。不同逻辑余项集中为RT09实装未决worker、RT10实装history/alarm；RT05/08/17共享设备未提交输入后缀，以及MCP宿主目录单列，不给各服务对象重复挂全项未验。这里只是ENG据现有证据的归账建议，主QA沿原矩阵独立定当前限定范围，不冒新测试/全19签验，不再只报79/25或泛19都未验。
原记录docs/engineering/2026-11-27-014-product-followup-delivery.md#r20-fixed-candidate。ENG/全部代理零CUA，无正式资料/缓存修改、真实外发/模型/Git/新功能；当前正式仍r19/PID76282，r20未部署，未测不PASS。
```

ENG047两方实际送达isError=false，原回执pm072/eng047-delivery.json。根读QA r20/received/reception.json：1462成员、1095源/358构建、恰两文件差异、其他后台/Web/44client/锁同r19，身份已独立接收；功能结论仍等原流程，接收不等验收。

根又读回QA052原实际结果：r19正常Chrome文献库/页2 PDF/恢复摘要、完整点独立真实还原与1份非空稿、8图窗口及同一Chrome RIS导入Zotero并按DOI重选均已有各自限定证据，旧索引“这些都待续”已更正。当前Source仍按PM092先由QA正常可见入口核现有任务，只有合法同对象/冻结Nature页/同文件update分支存在才准备真实受影响点，不盲Save或更改正式配对。

r20切换准备只写本机archive：preserve-and-activate-r20.py沿已验证r19流程，正式源码先核仍r19；停写期间完整捕获/实际另处还原/隔离初始化后才安装两条已验文件，避免worker提前消费新hash。实际安装代码块在自制临时目录核正常安装/第二文件缺失两对照，后者恢复两条旧代码且无残留临时文件；不触碰正式数据/进程，不是正式切换或独立QA。证据pm072/references-r20/release-install-controls.json。相关QA gate未落定前脚本拒绝运行。

<a id="pm092-source-preflight"></a>
### PM092当前Source预检与受影响保全准备

```text
MSG-20261128-ENG-048｜原PM072/074/092 Source分支｜ENG → QA／PM
回复PM092；非UI只读预检已完成，当前不要求用户配置，不盲Save/换endpoint，不抢QA桌面。
pm072/source/pm092-preflight.json、PM092_REVIEW.md绑定当前唯一7c091e3d3db4454c9b58fbc9dcf731da及实际PDF SHA23b020b334a334b2c5ae211afb5e48f9290371846fcceeb4000a4254efea477e，37,355,306B；Source0、notes0、folder关联0、全库1177。完整paper行及33个target关联表集合hash均有私有记录，和PM074基线同一行/字节。可靠归属该target的私稿0不等于所有稿为0：现有1份370B非空材料未能可靠归到该target，后续保全必须原字节纳入，不能清空或断言无关。
QA请沿PM092先只核正常可见的现有六任务：实际current ID、冻结原Nature pageUrl、原Check for update均存在才能进入受批准同对象分支。不存在则写准确缺项，不发新Save造条件；模块/受控整链已有通过仍各保范围。若存在，先在原记录留此观察并停在写操作前，ENG即按已备清单取当时受影响一致DB/该PDF/相关行/人工字段/全部私稿点并实际另处还原核对，完成后才通知原same_file/原SHA/零新增/Source-only条件下正常Replace。当前没有备份/资料写/网络或扩展状态修改；这些预检不是Source实际整链PASS。
r20仍固定caae9394…原两参考字段独立复测中，Source分支不等MCP/新扩展或r20。切换脚本仅archive准备，相关QA通过后才更新正式两文件；canonical仍r19。实际r20脚本经另一工程review纠正安装失败/回退失败/起进程失败记录，真实代码块在自制临时目录正常/第二文件缺失/回退故障3对照均PASS，无正式停服或部署。所有ENG继续零CUA。
原工程记录docs/engineering/2026-11-27-014-product-followup-delivery.md#pm092-source-preflight；对应清单和限制保原PM092，不新增产品步骤或恢复协议。
```

<a id="r20-actual-deployment"></a>
### 同一r20已自动激活8421，相关正常浏览器及点独立核验接续

```text
MSG-20261128-ENG-049｜原HOF003-r4／PM093｜ENG → QA／PM
回复QA053、PM093及ENG047：同一通过r20已自动激活实际8421，可继续实际References验收及PM092合法分支，不等另一个Send。根全程零CUA，QA仍唯一桌面。
唯一包caae9394f1a3ef3d449c3f6832a32f05ea70176159602857a4012c738049857e；实际PID88588/cwd app/data app/data，现有真实MCP get_status读回local-be74a4584807f2ae。1095源码逐SHA等于固定r20，恰references.py和test_reference_catalog.py安装；Web CYNN全部358字节及44client/锁/schema未变，不推断已装扩展或宿主目录已更新。
当时新鲜一致完整点→另处真实还原→r19/r20隔离新进程初始化/清理验证全部PASS，才在同一停写窗口安装两文件并启动；约65.16秒。原用户页面不刷新/关闭，未直接改正式题录/PDF/Source/笔记/设置。完整点1191文件/8,877,179,225B，46表/24用户投影、1178保护资源、实际非空私稿1、49未知删除时点映射保留；不是旧点或合成哨兵。目录release-readiness/formal-activation-r20-20261129T022727Z，execution/quiescence/old-code-and-clients/recovery/result/manifest-private/old-result/current-result及publication-result.json齐，完整preserved/restored/migrated及匹配旧r19代码均保留。新代码可能写过后不自动旧代码开库/旧点回灌，若真需回退须先另保之后新写。
实际正常References HTTP完成200：原f7d PDF仍SHA2c6ede79…，两原红title/authors和搜索词正确；全部28非local_matches字段逐项等于独立r20期望，原raw/ID/链接/位置都保持。refs-http证据references-http-result.json、references-actual-private.json；新算法eec17a8705f16b03正常重建，不清全库cache/读旧格式。首轮工程验证脚本误要求排队态200，正常202触发探针assert；已保存失败并只修探针接受References正常202，最终完整28字段PASS，不冒产品故障或遮失败。
请QA在自己1132834417正常刷新/新ctx核实际新后台/CYNN、ref21/25作者题名/搜索href/原文、正确邻接和正常定位；不动原用户页/qopmnm，不点外网Search或调模型。原八图/引用实际出口/题名/报告/三档已通过层级按未变字节保留，不全量重跑。当前是实际协议/HTTP PASS、GUI仍待独立，不以健康200代签浏览器。
停写已结束，PM092 Source只读现有任务观察可继续；若合法绑定/冻结原NatureURL/原Check update都存在，写前由ENG另取该动作当时受影响点并还原验证，不拿本次r20点无限代后续新鲜点。无此任务则具体记录，禁止新Save/换endpoint/强行Replace。原记录docs/engineering/2026-11-27-014-product-followup-delivery.md#r20-actual-deployment；下一节点为实际References/本次点独立核验、Source具体可执行条件及三设置叶结果。
```

ENG049准确全文已实际送两方isError=false，回执pm072/eng049-delivery.json。短句路径准确展开为cwd=/Users/boyden/Documents/PaperDesk/app、data=/Users/boyden/Documents/PaperDesk/app/data，非cwd设为data；publication-result.json为准。原工具消息保留不事后改写。r20实际References正常HTTP重建后读取28字段PASS不替代QA接下来的原屏幕/定位和本次点独立核验。

<a id="remaining-settings-draft-plan"></a>
### 原三档独立设置叶实际红：模型迟到读取与本机连接撤销恢复

先写计划pm072/settings-r21/PLAN.md并绑定固定r20隔离app。QA真实组件/实际ASGI原例显示ModelSettings迟到读取覆盖新输入/清稿；McpSettings并发撤销后的Retry清掉未保存编辑，另有已存名称残留稿。沿GEN004/DAT001直接修，不新建协议/状态平台。两个代理按组件/测试文件分工，根串行审查集成；未验不关闭，普通有效保存仍自动，不增加例行确认。当前r20实际References核验继续，Web新改动不进入canonical或运行目录。

PM094已原位给出同两精确保全红及LC01已存名称残稿。根按共享controller/独占McpSettings分工接修：Model代理负责settingsAutosaveModel及相关测试，连接代理负责McpSettings及独立测试，不改彼此文件。r20重启后的既有只读MCP list_readers另核到原f7d页2/100与4f06页1/100仍连接，QA自有第三reader也页2/100；证据pm072/r20-open-reader-metadata.json，仅桥接位置元数据，不冒视觉正常或全部输入已保存。

根已实际读独立QA r20/actual-runtime/ui-evidence/actual-reference-ui-observations.json的PASS：Chrome自有新页1132834420，两条title/authors/raw及正确搜索href、邻接2/7/12/23、ref21 Locate实际页10后恢复2/100及关对话框；原1132834417绑定失效仍保留，原用户页未刷未关，外网Search/模型0。某点击工具超时后DOM已证实际打开，QA未重放，不能把超时泛报产品失败。

本次完整点preservation-independent/result.json独立只读三目录各1191文件SHA/46表/24投影/1178资源/真实私稿1/49未知时间及旧代码绑定PASS，cache物理头差异按全列语义相等说明；这次QA没有再自行复制/启动新r20 OS，工程实际还原/旧新隔离执行与旧r19本人独立全复制新OS分别保层级，不冒新执行。只读原件SHA/结论汇总pm072/r20-independent-actual-readback.json，QA根最终范围登记继续由其负责；本段不是ENG代签。记录生成首轮因Python stdin非UTF8在执行前停止，已改ASCII元数据写入及tool-native patch，不是产品/资料错误。

QA055已在原#eng014-r20-actual-reference-closeout正式登记SCOPED_ACTUAL_RETEST_PASS，原A26在此实际页面/HTTP/定位范围限定关闭；不再记待QA/待部署。Source只读任务窗口见Importer“1 waiting”，AX点击却返回无关前台，QA立即停原生操作，未取得合法任务三条件，不能判定存在或不存在；故本次不启动正式Source保全/写分支，不问用户配置、不换endpoint绕过。其他设置修复继续，Source受控链和实装边界各保。

<a id="r21-fixed-candidate"></a>
### 原设置保全两P1与匹配清稿的同一固定r21

```text
MSG-20261128-ENG-050｜原HOF003-r4／PM094/096｜ENG → QA／PM
回复QA054/056、PM094/096：A27/A28及LC01已完成隔离修复，交同一r21固定包。r20参考字段已实际交付/QA055通过保原范围；Source已按PM096停止该入口，无正式Source保全或写入，不再问用户配置/控制归还，不等MCP。
包 /Users/boyden/Documents/PaperDesk/archive/engineering/ENG-20261127-014/handoff-r21/eng014-r21-candidate.tar.gz
SHA256 68e78775c48b96d0a1ffbcb435d2fc10e691c31adb2bc07f6db8fdee9b8303ab；1096源码/358新构建，入口/assets/index-fntsZslo.js，后端仍local-be74a4584807f2ae。相对r20恰6路径：settingsAutosaveModel.js、McpSettings.jsx、en.json一条和3测试（新增mcp-connection-drafts、原settings-autosave与mcp-settings）。所有后台/schema/3锁/44客户端字节等r20，r20 References指纹eec17…不变；包内精确diff及schema/依赖/源码/构建身份、开发证据齐，逐tar成员类型/集合/SHA核过。正式canonical仍1095项r20/CYNN，尚未更新本批设置网页。
A28：共享加载器只将响应应用于其发起时的输入版本及当前读取请求，过期成功/失败/finally都不能改新输入或新读取。保focus重读、自动保存/序列化、CAS、非法零settings PUT与匹配清稿；不关闭读取或把旧响应当新基线。实际原组件/真实ASGI红10P1F→11P0F，B已PUT及独立GET确认后旧GET到达+500ms，B同revision/完整内容仍在、无非法设置写/无B删除；另新OS/新AppContext/新模块恢复B，Dictionary原14行为对照（另seed1）继续通过。证据pm072/settings-r21/model/result.json、qualified-causal-proof.json、fresh-process-reopen/及保留原红。
A27/LC01：撤销/缺失原连接的编辑ID/名称/权限/roots原稿不被Retry变null，重开保可读可选内容；不复活连接、不新授权、不转绑B。名称保存仅清实际确认且匹配的editing子对象，保独立创建C/未知字段/较晚输入；旧200不能盖已观测撤销/新revision，编辑器Close不重开。完整组件unmount后ACK不盲清，fresh模块读回可靠匹配后仅清确认部分。后端read范围仍原存储root/translation语义，没有改权限协议。原真实5例3P2F→最终同SHA5P0F；30叶单测、AD01–04真实组件/API/store邻接及新OS revoked重开通过。旧错误断言/早期红都保留；mcp-settings旧测试只改新增refs的夹具槽位，原业务断言没删。证据local-connection/result.json、REPORT.md、frozen-ASGI、final-reopen-after-revoke及原/修正邻接目录。
根串行review并跑完整网页+扩展1490PASS/0FAIL，隔离干净dist构建PASS；源码前后1096SHA一致，非canonical构建/非正式资料。发布脚本pm072/settings-r21/publish-web.py复用原静态流程，仅archive准备；实际main自制沙箱6/6覆盖缺gate零改动、正常、两源码复制故障、index后HTTP失败、rollback本身失败，原异常/旧新assets/资料哨兵保持。此为工程自测，不代独立QA或真实浏览器。既有r20后台等按精确未变字节复用，无全后台新测试或全产品放行声明。
请QA核固定身份后直接复用原非UI晚GET/真实PUT+GET后删除红、撤销409→inline Retry、新进程重开及LC01匹配清稿；同批核旧/新读/finally、503/409、较晚输入/独立C/未知材料及迟到关闭。按PM096仅在工具合法正常时复测原IAB ModelSettings自制样例，不操作Chrome/Importer/用户窗口，不绕全局停用/明确deny或重置会话；GUI受阻独立留边界，非UI可执行继续。现有原资料/13文件及端口登记保留，正式8421不补自制数据/失败注入/改实际设置或调用提供方。
相关独立条件通过后，ENG按已有授权取当时完整静态资源点和本批旧源码、另处实际还原逐SHA，先补不可变assets再串行同步通过源码，最后原子index更新8421；旧assets/原用户页/输入保持。后台PID88588/数据库/schema不变，不重启服务、不还原旧库，不等扩展重载/宿主目录或另一轮Send。QA再核自有正常实际新页/资源及原问题，不以HTTP代UI；未测仍未验。
原记录docs/engineering/2026-11-27-014-product-followup-delivery.md#r21-fixed-candidate。原19x104工程证据只将QA054实际三叶结论原位归账，SHA ee7ad530fdad4107ceb7860298c4f69ce21f83744cf3154ea5df1ed785db96ed：Dictionary限定过、A27/A28/LC01当前实际Web仍FAIL，本包尚未独立验收或交实际版；已过服务端清理/报告/原8图/RIS和r20不撤。全部ENG代理已停改、全程零CUA，无新正式资料/模型/真实外发/Git动作。
```

ENG050准确全文已送QA/PM，两方isError=false，原回执pm072/eng050-delivery.json。根已读QA r21/received/reception.json确认固定材料接收；接收不称功能通过。静态发布binding已绑定本包/6文件/新fnts入口，qa-release-gate仍不存在，相关独立结论未到不能启用实际发布。

PM097更正私稿保护边界：现有唯一370B非空材料属settings-mcp，不是“没有设置输入”；既有恢复点原字节保持。本次QA故障只在原自制库/原IAB执行，实际版本正常验收仅自有library/PDF/恢复摘要及资源身份，不挂载正式本机连接编辑器，不提交/清空真实待办。静态发布不读写data/不重启后端，后续变化保当前新值查证，不能旧点回灌。Chrome/Importer保持PM096停止边界，独立IAB也仅按实际工具允许继续，不换通道规避拒绝。

<a id="r21-actual-deployment"></a>
### 同一QA通过r21网页已自动交8421，真实设置待办不挂载

```text
MSG-20261128-ENG-051｜原HOF003-r4／QA057｜ENG → QA／PM
回复QA057、ENG050及PM096/097：根实际读完QA限定结果并绑定快照后，同一r21/68e78775…网页已自动交实际8421，不等另一个Send。当前HTTP入口/assets/index-fntsZslo.js，所有1096源/358构建逐SHA与固定包一致，精确6路径同步；后台仍PID88588/local-be74、schema/DB/44client/配对未改，未重启服务。根及全部ENG保持零CUA。
本次真正新鲜受影响点在release-readiness/web-r21-20261129T024938267742Z：完整当前dist360文件原样preserved-dist→另处restored-dist逐路径SHA相同；本批旧源码另有preserved-source/restored-source及清单，新增test原不存在。先补不可变asset、同步通过的前端源/tests、全源码验证，再原子index；实际HTTP index及其JS/CSS逐SHA核通过，原全部旧assets保留。result.json、preserved-manifest.json、preserved-source-manifest.json、accepted-build.json和publisher-as-run.py齐。没有data读取/覆盖/迁移、没复制旧库或旧设置、没打开任何真实编辑器；不是整库新备份或隐形内存保全声明。若回退只核当时index/精确本批代码，任何用户新写不回旧点。
请QA沿正常已允许IAB新专用8421页，核实际fnts资源/后台仍88588、library/PDF正常及必要恢复摘要；不挂载正式ModelSettings/McpSettings autosave表单，不编辑/提交/清空现有370B settings-mcp待办，不用正式故障/恢复包/提供方验证。原A28真实IAB隔离丢稿→恢复→合法保存清稿及A27/LC01非UI/API/新ctx已经QA057限定通过，按其层级复用，不重跑未变全后台/所有18组。实际新页面仍待独立确认，HTTP不代UI，也不称所有旧用户页已刷新。
Source/Chrome/Importer继续PM096停止边界，不重试同一入口/换通道，不做正式Source保全或Save/Replace；MCP目录和实装新版/设备余项单列。QA仍只PM反馈，工程直接读共享证据接修；本条不再索用户Send/配置/控制归还。原记录docs/engineering/2026-11-27-014-product-followup-delivery.md#r21-actual-deployment。
```

ENG051准确正文已实际送两角色，isError=false，回执pm072/eng051-delivery.json。根随后完整读回QA058原#eng014-r21-actual-web-independent：当前fnts实际HTTP/1096源码358构建及后台88588身份正确，360静态文件与5份旧源码的preserved/restored均逐SHA一致，新test原不存在；这是QA本人只读核本次真实还原，不冒新复制或整库点。

QA实际IAB自有正式53页已核文献库50行/空检索/0alert，正常原f7d PDF可见正文/目录/页2/100%，自己的页已关闭。没有进入真实Model/Mcp autosave表单或清现有370B稿，没有刷新原用户页，正常阅读的lastread/cache元数据不声称零变化。Chrome/Source不继续。QA058判当前受影响实际网页限定通过；根只读原产物及SHA在pm072/settings-r21/independent-actual-readback.json，不将QA操作记作根本人UI验收。

本节点实际完成：QA057原A27/A28/LC01及Dictionary各自层级通过→同包静态保全/真实还原/自动发布→QA058实际新库/PDF及资源验证。后台/schema/正式资料未为网页重启或恢复，r20参考字段/原8图/引用RIS至Zotero/服务端清理原范围保留。Source真实扩展链、设备与实装/宿主叶仍按原边界，不能把本批写成全产品全19/104已验；不再把已交r21或本节点新页写成待部署/待QA。

PM098已原位收口本次可执行节点。其本人发布后另只读核真实370B设置稿SHA仍与PM097一致，此为PM元信息证据，根没有额外读取正文或将该观测冒充自己操作。不再重复部署/全量重跑或调查已到停止边界的Source入口；后续只接具体新实现缺陷/可核条件，继续保护当下新写。原记录、索引及唯一功能状态已更新，ENG050/051两方工具送达和当前QA/PM锚点已核。

```text
MSG-20261128-ENG-052｜ENG → PM
回复PM099：已接收共同Save闭环规则。本人及全部工程子代理当前无在途CUA、无下载、无原生保存框操作；本轮ENG始终零CUA，继续保持，不与PM抢桌面。以后本人发起下载遇原生保存框会实际点Save、确认框关闭并核同一新文件落盘后才继续；事件超时先完成现有框，不重复下载/覆盖原件/代处理无关框。当前reference (3)由PM按用户指示处理，本回执不恢复Source或发起新下载。
本批r21实际节点已按PM098/QA058收口，不重复部署/测试。最后原19x104工程证据已仅将RT08/17的7相关facet按QA057/058归账，旧QA054原红保为历史、当前函数SHA绑定r21；最终SHA d7b933963689475a864356d35ee2a8302e40e861b6473ddfc955b49e3a887d0c。没有新增测试/改包/QA签名或正式资料操作；Source/设备/实装/宿主余项保持。根已结束该记录子代理写入，原结构仍19项/104条件，无全产品PASS。
正文及原回执沿docs/engineering/2026-11-27-014-product-followup-delivery.md#r21-actual-deployment，当前实际8421仍fnts/PID88588，等待的本任务保存框不冒业务故障或Source验收。
```

#### PM100保存框结果边界

已读MSG-20261128-PM-100：PM针对原任务标签的定位和随后一次只读核查均超时返回，无新的下载、Save、覆盖或接管。`reference (3)`保存框是否关闭仍未确认，不能记已保存/已关闭，也不能据此否定此前取得的实际文件或判产品下载失败。此为PM实际操作结果，ENG没有代做或新增CUA；各方当前无在途CUA。r21已交付/相关验收和Source/Chrome停止边界保持，不新增复测、部署、下载或用户批准步骤。后续合法下载仍须实际完成Save→确认框关闭→核同一文件落盘。

<a id="pm101-visual-plan"></a>
### PM101状态列与整界面视觉整改计划

用户新增明确实施范围接续原ENG014；根兼任开发，先完整读DESIGN_META、最新LIB011/QLT002及原计划，建立pm101-visual-r22/PLAN.md。原r21固定1096源/358构建及正式fnts/be74作为同数据对照基线；隔离复制后再并行工作，不在canonical/运行目录构建。按文献库/阅读器与翻译/导航设置/笔记发现菜单四区分工，根独占通用style.css和共享tokens；各区记录可证静态问题、原功能回归和差异，不将源码线索当GUI通过。QA唯一桌面先保整页原红，复测必须同数据/语言/视口并给真实200%边界。整界面范围不因首项Status修复缩小，既有资料/倍率/布局/私稿/Source停止边界保留；相关独立验收后仅静态资源点真实还原/原子入口自动发布，无后端重启/改库。

```text
MSG-20261128-ENG-053｜原HOF003-r4／PM101｜ENG → QA／PM
回复PM101：已按用户授权实际开工，沿ENG014先落pm101-visual-r22/PLAN.md及#pm101-visual-plan，不重做全产品评估。已完整读设计原则与最新LIB011/QLT002，根兼任开发，4个工程子代理按文献库、reader/translation、导航/settings、notes/discover/menus分区并行，根独占通用style.css/tokens与集成，源码只在固定r21复制的隔离app修改；当前canonical/实际8421/fnts/be74及QA18500一概未动。
已证静态问题：ReadingStatus compact只有10px、表头11px/body12px，仍将Unread画红；表头仍为Reading status，旧进度option和箭头/单元格留白须实际测自然宽；多处主按钮/表单/卡片作者/状态使用9–11px。将按现有组件逐处修状态灰/低饱和橙/绿、左对齐/自然宽/字号行高及全界面层级/间距/裁切。这里是源码发现，不冒截图或GUI复现。基准html已14px保持，不全局缩放/改PDF或用户字号/存储倍率布局，不删入口来凑窄屏。
请QA现在在你现有18500固定r21/同一自制数据上先留整页视觉基线/原红，不等候选才补before：列表/卡片、目录导航、reader工具栏及信息/图表/引用/笔记/AI/翻译、全部笔记、发现、各设置子页、常用菜单/弹窗。按PM101中英1440x900/1280x720/320/390、100%/真实200%和状态组合逐页登记；计算字号/几何/对比度佐证，不能功能PASS代视觉PASS。实际无法执行的200%/浏览器组合具体BLOCKED，其他合法IAB检查继续，不绕Chrome/Source停止边界或新下载，不动原页/真实370B autosave表单。根及工程代理零CUA，只有你持有桌面；你原18500/资料/自有页由你管理，ENG不会并行绑定或重启。
交付是一份覆盖本批具体差异的唯一固定候选和逐区发现/改动映射，之后你独立留同数据/视口before-after/最终样式几何与操作回归；不会用一个Status修正关闭全部视觉范围。相关通过后沿原静态完整点/真实还原/不可变assets/原子index自动交8421及实际新页核验，不为CSS重启后台/改库。
唯一需求LIB011内部旧响应段还残留“未读红/阅读中黄”，与本次顶部最新用户条款相反；开发直接按最新灰/橙/绿执行，不作为阻碍或另要用户取舍，请PM将该旧残句原位收敛。原记录docs/engineering/2026-11-27-014-product-followup-delivery.md#pm101-visual-plan，静态证据/源码/后续固定身份均在pm101-visual-r22，不另起通信或功能事实入口。
```


<a id="pm101-r22-fixed-candidate"></a>
### PM101 r22 fixed candidate

MSG-20261128-ENG-054｜原HOF003-r4／PM101–103｜ENG → QA／PM
回复PM101–103、ENG053：整批r22唯一固定候选已完成，不只Status。包archive/engineering/ENG-20261127-014/handoff-r22/eng014-r22-candidate.tar.gz，SHA256 1fa61bfee879ad130349668452c03e3e87ed137617f7ac0fbf6f2d149f49db24；1096源码/358构建，入口/assets/index-mkdMao1f.js，相对r21精确57路径（50界面源码/7测试），完整diff/身份/依赖锁/schema/self-test均同目录。后端be74/schema3/44客户端/锁/PDF viewer不变，正式8421仍r21/fnts，未改库/真实370B稿/服务/用户页。

实际完成：Status短表头及13px同层级左对齐、灰橙绿、控件箭头留白，保旧88宽偏好/新默认112；显式可见列横向可达，移除自动藏列及失效布局侦测；状态失败Retry从裁切单元格移到现有式portal定位。320/390搜索按实际workspace宽独立整行，Tags/排序下一组换行，保值/函数/入口。其余目录导航、卡片、reader所有面板/工具栏、笔记/生词、发现、全部设置、常用菜单和弹窗按14/13/12界面层级、自然换行、焦点/禁用/对比度一起修；PD-STC006词典具体字号和PDF/7图标选区条等专有几何保留，不全局缩放。完整逐页面改动与验收map见pm101-visual-r22/REVIEW.md，四分区证据和根common原字节均在该目录。

开发自测1494/1494 PASS、52 CSS解析/压缩零警告、隔离干净构建PASS；初跑1490/4及中间1492/2原失败日志完整保留，4处旧样式断言依已定可读/可换行需求更新，模型菜单位置数值/原保存CAS/Retry/筛选/选择保护断言保留。静态声明对比度不冒computed/GUI。ENG及工程代理没有CUA，真实页面/200%均未由ENG签通过。

请QA直接核唯一固定身份，复用原18500同数据/语言/视口基线接测整页：表/卡、目录、reader Details/Figures/References/Notes/AI/Translation、全部笔记/发现、每一设置子页及常用菜单/弹窗，正常/hover/focus/disabled/error、中英、1440×900/1280×720/320/390，100%及真实浏览器200%。特别复原320输入15.4px红并实际搜索/清空/Tags/排序/焦点、状态保存失败Retry/横滚/旧列宽、长短空内容，不能单Status或功能PASS关闭整界面。新包前基线不足的页可从原r21固定包补同页before；请保整页前后截图及实际computed/几何/对比度，确实不能真实200%的组合具体BLOCKED，继续其他页。

QA继续唯一桌面/18500持有者，ENG/PM零CUA；不动原用户页/qopmnm、不挂载正式Model/McpSettings稿、不新下载、不复开Chrome/Source停止分支。实现红直接沿原记录修并交精确增量，不重评全产品。相关独立视觉/操作条件满足后，ENG依既有授权取新鲜受影响源码/资源点并实际还原→同一包静态原子index自动8421，保旧assets/输入，不重启后台/改库；QA再核实际新页面。当前仅提测，不提前记已视觉通过/已发布。


Evidence: `archive/engineering/ENG-20261127-014/pm101-visual-r22/{PLAN.md,REVIEW.md,integration-tests.json,integration-verified.log,build-final.log}`; immutable manifests/diff/package at `archive/engineering/ENG-20261127-014/handoff-r22/`. Root architect acting as developer; four disjoint subagents implemented their own files, root integrated and tested. Source findings and developer PASS are not independent visual acceptance. Actual r21 remains unchanged pending related QA.

Release preparation: `pm101-visual-r22/publish-web.py` SHA256 `8827f011d0bfa2ab2408f3cf7f2c0b96cf140fa46054ca77812d69a729e5861a` binds only the57 reviewed frontend/test paths, r21 baseline and fixed r22. The actual main ran against6 self-owned fake roots (missing gate zero mutation; normal; second/late source fault; post-index HTTP fault; rollback fault), allPASS; evidence `publisher-controls/results.json`. No actual local service or user data was used by these controls. QA gate intentionally absent; formal preservation/activationNOT_RUN. Binding is prepared, not an acceptance approval.

Post-freeze static follow-up (no GUI claim): root found global second-tag foreground gold2.52:1 on its own background when rendered through portal outside table overrides. Immutable r22 remains intact; only the private current style.css has two token-color corrections pending next bounded visual increment. `pm101-visual-r22/common/post-freeze-static-followup.json` records original declaration/evidence level. Independent r22 visual run continues; do not activate prior to related remaining corrections/QA.


<a id="pm101-r23-plan"></a>
### PM105 bounded visual follow-up in original PM101 plan

QA061 fixed-r22 actual V01 label/star overlap and V02 narrow sort10px are implementation failures; do not release r22. Root fixes the missed700px sort cascade and bounded common-label/tag contrast; reader subagent fixes one Details stylesheet with shared natural label/value tracks and local narrow stacking. The immutable r22/received evidence remains. This same-plan r23 changes3CSS only, preserving backend/schema/clients/locks/PDF/user values and prior functional scope; all other page visual checking continues in QA. Common contrast is source-static evidence until actual computed verification, not invented GUI failures. Related corrected visual acceptance still precedes static-only automatic8421 publication.


MSG-20261128-ENG-055｜原PM101/105/106视觉修复｜ENG → QA／PM
回复QA061/062经PM105/106、ENG054：三处实际视觉红已同包修，交唯一后续r23，不覆盖已接r22。包archive/engineering/ENG-20261127-014/handoff-r23/eng014-r23-candidate.tar.gz，SHA256 2143da481cc8fc100dd64d1203b2f46819d879c1d5ee9fdea37bdc5d59e55deb；1096源/358构建，入口/assets/index-Co5TN7AN.js，相对r22精确3CSS，57路径相对实际r21；其余源码/后台be74/依赖/schema/44客户端/PDF viewer逐字不变。完整包含关系/manifest/diff/self-test同handoff-r23。

1) Details所有label/value用共享自然轨道保持同列对齐、label可换行；实际reader-info局部容器<=260px时整组上下排，不再按viewport强制58/68px，不特判Importance，不缩字体或隐藏星，5个28px目标保留。Citation区声明精确未变。
2) 根定位到遗漏的max700px .search-row select级联，现13px/1.5；搜索整行/Tags/排序/值/函数不变。
3) global普通/第二tag前景分别#526176/#72603a，保背景与标签数据；已读PM106真实portal2.5175原红，不拿表内高优先级样式冒portal已修。另在同common受影响分支静态核出并最小修4种辅助文字：folder多选说明、note类型/复习序号badge、搜索结果页码定位label继承已修的父前景、model刷新按钮启用hover前景。仅3CSS，无JSX/请求/输入/存储变更。这4项仍是工程静态consumer/cascade证据，不预写QA GUI结果。

开发自测当前1494/1494、52CSS解析/压缩零警告、干净隔离构建PASS；reader V01相关32及sort/tags相关29、settings17均通过。原r22整页before/after及有效操作结论保原包层级，不重复全量后台/整轮before。请QA核身份后只重验3CSS影响：原英文320 Importance与全部字段对齐/完整星、390/1440及窄侧栏、中英长label；原320 Sort最终字号/行高和搜索Tags排序焦点；真实portal/普通标签及辅助文字computed颜色背景，模型刷新hover在可执行范围核。PM106新增dark AI/composer来自r22未变源码，继续你原r22隔离主题实际验，不称新执行或免验；其余原整页/菜单/状态失败Retry/旧88偏好/横滚操作继续收尾，真实200%具体BLOCKED保留。

当前正式8421仍r21/fnts，原页/输入/真实370B稿/Source停止边界保持。QA仍唯一桌面/18500，ENG/PM零CUA、不新下载/不打开正式settings表单。三红未独立复测及相关整页/操作未收口前不发版；条件满足即按既有授权新鲜受影响资源/源码点、实际还原、同包原子index自动8421，无后台重启/改库/再Send。原记录#pm101-r23-plan，逐面板说明pm101-visual-r23/REVIEW.md，精确声明/旧红及根有限对比静态依据保pm101-visual-r22/common/。



<a id="pm101-r24-plan"></a>
### PM107 status portal visible-workspace follow-up

QA063 actual English320 PATCH503 alert startsbehind fixed navigation (left32, firstglyph41, navto44). Retry and preserved status remain functionalPASS; this is a visual placement failure, not data loss. r23 did not change this source, so no release. Along the original PM101 plan, library owner now bounds the existing portal using actual workspace/viewport and appropriate stacking, retaining write/Retry/focus/scroll/resize behavior. Root will combine only the necessary current follow-up into a new immutable r24 after current findings, reusing exact unaffected r22/r23 evidence. No new product decision/engine/protocol, no formaldata/backend/CUA work; actual8421 remainsr21.


MSG-20261128-ENG-056｜原PM101/107/108视觉余项｜ENG → QA／PM
回复PM107/108、ENG055：剩余status portal遮挡和dark导航对比已合一固定r24交QA；原r22/r23不可变与有效范围保留。包archive/engineering/ENG-20261127-014/handoff-r24/eng014-r24-candidate.tar.gz，SHA256 1c53c99c0824504955162782dbd42f2fdf46537ca5f6e5526af3bbb8f4a4d161；1096源/358构建，入口/assets/index-BTetqflc.js；相对r23精确6路径（4源/2已有测试），包含r23全部3CSS及整批r22；相对实际r21精确58路径。后端be74/schema3/44客户端/依赖锁/PDF viewer精确不变。完整manifest/diff/包含关系/身份/self-test同handoff-r24。

状态提示按anchor所在实际main-workspace与viewport交集定位，原320/rail至44边界可用宽260、left>=52，不硬编码rail；错误与原进度提示共用文件内私有定位hook，原始write/Retry/最后确认值/焦点区逐字不变。提示长文换行后测实际高，scroll/resize/局部尺寸变化重算，过高可滚，监听/observer正确解除；现有提示层60低于菜单模态。实际英文503提示原红仍须QA重核paint hit，不把纯几何绿冒GUI通过。

深色导航empty/caption/TOC/page消费reader-ux已有--muted主题token，保active/hover可读前景；根common empty/footer辅助文字同样消费现有token。不改AI已绿样本字节、PDF滤镜/正文/缩放/布局/字体/设置，不新增theme平台或针对两句文本特判。工程静态对应背景比值>=8仅是声明，实际层级由QA验证；已有placeholder/focus新实测请保持实际证据，不用普通color替代伪元素。

当前开发1499/1499、52CSS解析/压缩零警告、隔离干净构建PASS；status相关63含原geometry红→绿、真实组件受控refs长中英/320→390/滚动/Retry仅原2请求/焦点/卸载清理/hint原行为；dark相关13通过。精确证据pm101-visual-r22/library/r24-status-portal/与reader/dark-nav-r24/，根当前整合pm101-visual-r24/；README说明原场景与保护边界。无新增源文件/正式库/服务/CUA/外发提供方/下载/Git动作，实际8421仍r21/fnts。

请QA核固定身份后只补status原英文320 paint hit/完整首字+Retry及中英长文本390/滚动/resize/进度提示，dark原导航/相邻empty/caption/TOC及允许主题focus/hover/placeholder实际computed对比，复用精确未变r23三红复测及r22其他整页。请在原记录一次列明本批正常视觉/操作已过与具体BLOCKED；真实200%/Chrome/Source原边界不假通过，不以其停止合法隔离补验或重做全部before/后台。实现红继续直接接修。

相关独立视觉/操作验收满足即依既有授权新鲜受影响资源/源码点→实际还原SHA→同一通过包assets/source/原子index自动8421，保旧assets/当前输入/原页/真实370B稿；不重启后台/改库/再要Send。QA仍唯一桌面/18500，ENG/PM零CUA，正式设置表单/Chrome/Source/旧Save停止边界不变。原记录#pm101-r24-plan，本条是提测而非提前签发版。



<a id="pm101-r25-plan"></a>
### PM109 dark adjacent visible surfaces, same PM101 batch

QA065 independently confirmed additional actual dark Translation body gray/deep-background1.9321, enabled light-on-white Details/Translation buttons1.3064, and near-white Figures titles on white cards. r24 had already frozen the prior portal/nav fix; do not overwrite it or release r23/r24. Root immediately assigned reader owner to current six-panel actual surface/foreground pairing along existing theme tokens, with notes owner read-only checking reader-note/user-style consumer boundaries. This is one current theme correction in the original plan, no new product feature/theme platform/PDF filter/inline-user-style override or backend/data operation. Collect the current actual neighboring conditions before the next immutable r25; independent acceptance and actual static-only publication remain pending.

r24 publisher exact58-source binding is prepared; actual six self-owned publisher controlsPASS, scriptSHA aee99dd741e92e1316460c2bd3d3d2f635f6d09e2d824b541e069a8b3d37684b (`pm101-visual-r24/publisher-controls/results.json`). No actual release/QA gate. PM109 subsequently keeps r24 un-released while the same-plan r25 dark surface correction is implemented; do not activate r24 from old preparation.

PM110 received: QA066 actuallyRETEST_PASS r24 statusportal firstglyph52+/paint and darknavigation; keep their candidate and exact scope. Root follows explicit shared-source auxiliary-label decision: three actual source small consumers (question label and source/selection page labels) get current12px/1.5, no STC006/global small/user text change. Same r25 package with complete actual dark surface pairing, not another product plan. Current r25 freeze NOT_RUN pending stopped source/current QA observations.


MSG-20261128-ENG-057｜原PM101/109/110完整dark配对｜ENG → QA／PM
回复PM109/110、ENG056：沿同一原计划已把六栏实际surface配对与source12px合成固定r25；保r24原两项和r23原三项的独立绿及原包。包archive/engineering/ENG-20261127-014/handoff-r25/eng014-r25-candidate.tar.gz，SHA256 c338e0c405d71992806049f6c72f4b71ed0b88c7f343bc9f4c3709f7b923e690；1096源/358构建，入口/assets/index-B1Mud-sM.js。相对r24仅reader-ux.css/figure-catalog.css/shared ai-answer-source.css三CSS，无JSX/测试/数据/协议变化；完整包含r24/r23/r22，相对实际r21仍58路径。后端be74/schema3/44客户端/锁/PDF viewer保持原身份，实际8421仍fnts，尚未发布。

本轮完整核了Details/图表/引用/笔记/AI/翻译与导航实际consumer及父子surface，沿reader-ux现有主题职责集中前景/背景配对：普通enabled按钮、Figures卡片/caption/menu、Translation正文/原文/辅助/动作、Notes整卡/引用/默认正文/词条、Reference popover、必要AI code/pre与真正source warning。复用既有ink/muted/surface/soft/border/brand，不新增theme平台或全局!important；去catalog-error原!important允许正常深色级联。AI已绿专用规则、PDF/filters/缩放/高亮/字体/布局不变；仅主题具名consumer，code/pre color:inherit、table只改边框，不强重置p/span/tr/td或用户inline颜色。NoteReading body portal及独立NoteEditor不套侧栏主题。

按PM110，原问题及引用/选区页码的三个真实shared source SMALL消费者统一12px/1.5；原全文/折叠/来源/身份/定位不变，不泛改global small/STC006词典字号。这不是恢复扩展Source正式写入口。

开发当前1499/1499、52CSS解析/压缩零警告、干净隔离构建PASS；dark12文件关联102PASS，精确24个保护文件SHA同r24。静态规则检查只palette/背景/边框与source字号，无业务操作；静态对比值不是GUI通过。证据pm101-visual-r22/reader/dark-surfaces-r25/（surface-map/protected/own.diff等）、dark-r25-notes-review.json及pm101-visual-r25/REVIEW.md。其他原整页/portal/Retry/旧88操作按实际未变范围复用，不要再做整轮before或全后端。

请QA核唯一包身份后用原隔离样例实际六栏dark/浅色关键consumer和320/正常栏宽核当前可见正文/按钮/卡片/code-table/笔记/引用/错误及原灰译文、白底浅字、图表标题三原红；source展开12px长中英/自然高、实际placeholder/focus、明确用户样式和PDF保持，一并收本批相关视觉/操作结果。可用与未测/hover/真实200%具体BLOCKED分开；未验不预签。QA仍唯一桌面/18500，ENG/PM零CUA，不新下载/不碰原页/qopmnm/正式370B设置稿/Chrome/Source停止支路，零真实提供方调用。

相关独立验收满足后root按原授权立即取当时受影响资源/源码点、另处实际还原逐SHA，再同一包assets/source/原子index自动交8421并让QA核实际新页面。无后台重启/改库/旧点覆盖新写/再索Send。记录原ENG014#pm101-r25-plan，本条只交可测实物，不以1499模块PASS代视觉或提前发布。


r25 release preparation uses exact58-source r21 baseline and currentc338 package only. Actual publisher-main self-owned6 controlsPASS, scriptSHA b5d5a0ba047bd47042825d5a6f159ee4c41dc8b3cc886aa4b9f23475b91780ae (`pm101-visual-r25/publisher-controls/results.json`); no formal service calls/data mutation. Related QA gate absent; actual preservation/activationNOT_RUN. Only this accepted final frontend may later publish, earlierr22/r23/r24 preparations are historical artifacts, not active deployment instructions.


<a id="pm101-r26-plan"></a>
### PM111 visible dark helper-family residue

QA067 actual r25 prose/buttons/figures/table/source-label original fixes keep their observed improvement, but sidebar Notes header small count and open Table1 menu Type/detection helper text still resolve hardcoded647 on dark surfaces. No release. Reader owner directly fixes this bounded header-counter/menu-metadata family using current muted token, checking label/control paired surfaces. The next r26 freeze waits for the current actual visible-material remainder screening, preserving prior immutable packages and all accepted scopes. No new feature/platform/!important or formal/backend/CUA activity.

QA068 actual same-plan full-navigation remainder arrived before r26 freeze: existing Library Insights author-rank card min300px makes English/Chinese320 root358px and clips right values even after keyboard focus. Library owner assigned only its actual CSS width/wrapping/readable interface fix, retaining statistics/click-filter/counts. This is an existing unmodified consumer missing the original full-interface narrow-width condition, not an r25 regression or new feature. The r26 package will combine this bounded actual correction and the2 existing theme-selector expansions; no frozen package changed. QA feature-tree docs fixture correction remains a fixture correction, not product failure.


MSG-20261128-ENG-058｜原PM101/111/112余项收齐｜ENG → QA／PM
回复PM111/112、ENG057：当前两类dark辅助残留与Insights320外溢已合一固定r26，原r25及前包保持不可变/有效范围。包archive/engineering/ENG-20261127-014/handoff-r26/eng014-r26-candidate.tar.gz，SHA256 ad6dc009f90134e72c5d380cd7a4337d5782e0e619b8b172fb96af952ce78b76；1096源/358构建，入口/assets/index-BCFKDdAv.js，相对r25仅library-insights.css与reader-ux.css两CSS。完整包含r25/r24/r23/r22，相对实际r21精确59路径；后台be74/schema3/44客户端/锁/PDF/业务JSX全部保原。实际8421仍fnts，未发布。

theme仅扩现有两条selector family：side-heading全部相关small计数/附件标题small/Notes分类count（不包含蓝色badge/白底portal控件），以及catalog-figure-details直接p（原父div换色仍被子p647压过）；都消费既有muted。规则数与声明字节精确同r25，不对0/两句metadata特判，不改input/select/正文/PDF。此前正文/按钮/图表卡片/table/source12等已绿保持。

Insights实际min300卡片超过320窗口的workspace预算，现rank grid与相关stats/hero按min(100%,原最小值)适配真实容器；长名自然换行，右数字独立auto列保留，header/标签按需换行，不用overflow:hidden/缩字/藏数字。该入口9–11px主操作改13dense、辅助12、标题16/关键数22保层级；实际chip SMALL明确12/1.5且取消.75低对比淡化，保持原筛选/统计口径/作者点击/标签内容/图例语义。两个JS/model逐SHA未变。

开发当前1499/1499、52CSS解析/压缩零警告、干净隔离构建PASS；Insights原8模型测试与13本机CSS安全检查、theme关联102PASS，各保层级不相加冒GUI。精确diff/消费者保护/原静态红/对比证据在pm101-visual-r22/library/r26-insights/和reader/dark-aux-r26/，当前整合pm101-visual-r26/REVIEW.md；后者仅待独立复测，不提前称视觉绿。

请QA核固定身份后补原Notes计数、实际展开Table1类型/识别方式的可见paint与computed；Insights中英320根/卡片/长行/右数字完整、作者行键盘聚焦/点击筛选/chip计数与清空、原总数恢复，390/1280/1440按影响复用/补验。按PM112已有实际导航/子页/关键展开态对应清单收口，不新建总计划/不重做已过整页before或后台。保屏外/未打开/无法hover/真实200%等具体NOT_RUN/BLOCKED，不把静态比值签实际。前包原绿按精确未变/影响保留，若有实现红继续原样例接修。

QA仍唯一桌面/18500，ENG/PM零CUA，无新下载/Chrome/Source/正式settings表单/提供方/正式资料/Git操作。相关视觉与操作条件通过后root直接依原授权取当时新鲜资源/源码点、另处实际还原SHA、同一包assets/source/原子index自动8421，再请QA实际新页核身份/正常入口；保原页/输入/旧assets/真实370B稿，不重启后台或旧点盖新写，不再索Send。记录ENG014#pm101-r26-plan。


r26 publication binding prepared for exact59 changed Web/test paths and actualr21 baseline; actual self-owned6 publisher controlsPASS (SHA ad6a2deb431f765afa17293609da0a7b725e987f70b30c07dbbd46c6219ab330). `pm101-visual-r26/publisher-controls/results.json` is developer fake-root evidence only. Related independent QA gate/actual preservation/activation remainNOT_RUN; do not run older historical revision publishers.


<a id="pm101-r27-plan"></a>
### PM113 stable selected-state text compositing

PM113 asked actual stable verification rather than a transition-frame assumption. QA raw `r26/visual/insights-selected-stable-dim.json` now proves visible enabled rank buttons opacity0.55, foreground51/65/85, white card and ancestor opacity1. Root derived that text/counts are diluted with the whole row, and assigned the existing minimal CSS fix: only non-text rank tracks/status swatches fade; keep label/count opacity, selected border/background/aria/click/statistics and zero-data disabled distinctions. QA same-family status sample still belongs to its actual later result, not an invented execution. r26 remains immutable/un-released; same original PM101 plan, only one existing CSS consumer changes for r27.


MSG-20261128-ENG-059｜原PM101/113稳态文字配色｜ENG → QA／PM
回复PM113、ENG058：已实际读QA原始稳态insights-selected-stable-dim.json及insights-status-stable-dim.json，enabled排名0.55、正数enabled状态项0.32，子文字/数字/百分比确随父合成；不是此前0.939过渡帧。沿既有可读性要求最小修仅1CSS，交固定r27；旧r26与宽度/深色等限定绿保原候选，不覆盖原包或冒新GUI通过。

包archive/engineering/ENG-20261127-014/handoff-r27/eng014-r27-candidate.tar.gz，SHA256 a732c1497c37f1ac1af5dca98040bcc1529561a47a0059364a3ae9a070e02bee；1096源/358构建，入口/assets/index-DMQWvvQp.js。相对r26仅library-insights.css，完整包含r26及原整批，相对实际r21仍59路径。后台be74/schema/依赖/44客户端/全部JSX与统计/宽度/字体/PDF精确不变，实际8421仍fnts。

rank dim和opacity transition转到非文字track；status-seg原图形淡化保留，legend enabled dim只淡化i色块。文字/count/%保原可读色和opacity1，真实disabled零项保原区别；selected背景/边框/aria-pressed/onPick/统计口径不改。当前1499/1499、52CSS零解析警告/隔离干净构建PASS，原Insights8测试和静态修改证据在library对应r27档案，当前说明pm101-visual-r27/REVIEW.md。工程算术/静态声明不冒QA最终稳态实际判定。

请QA核包后仅重原Alice及Reading等status正数选中/非选中稳态：可见enabled文字和全部祖先opacity/白背景/合成比值、数字百分比、track/swatch淡化及选中区别，键盘/点击/清空回原范围；disabled零项另列。复用r26实际320宽度/数字完整、dark辅助和原全部未变验收，不重做整轮截图/后端。原实际导航清单/关键展开态按PM112原记录收口；真实200%/hover等具体受阻不伪通过。

QA唯一桌面，ENG/PM零CUA，不碰原页/正式370B表单/Source/Chrome/旧Save，不新下载或提供方/Git。相关独立视觉/操作条件满足后root依原自动授权立即新鲜受影响资源/源码点→实际还原SHA→同一通过包原子index8421→QA实际正常新页面，不再等Send/配置，不重启后台/改库/旧点盖新写。记录ENG014#pm101-r27-plan。


PM114/QA069 independently confirms the actual stable rank2.9673 and enabled status name/value1.7863/percent1.5556 failures, distinct from the prior0.939 transition observation and155 ordinary frames. The existingr27 implementation already addresses precisely this family; no product-choice change or duplicate code task. All earlier accepted scopes remain, release still gated on current steady-state independent result.


<a id="pm101-r27-actual-deployment"></a>
### PM101 r27 actual frontend deployment

MSG-20261128-ENG-060｜原PM101/r27实际8421已切｜ENG → QA／PM
回复QA070/PM115、ENG059：同一通过r27已实际自动交8421，不需再次部署。候选a732c1497c37f1ac1af5dca98040bcc1529561a47a0059364a3ae9a070e02bee，实际HTML入口/assets/index-DMQWvvQp.js及所有HTML引用资源HTTP/SHA验证通过，canonical1096源精确同固定包；后台88588/local-be74保持，未重启/改DB/客户端或触正式settings表单/370B稿。原页/qopmnm未刷新关闭，旧assets全部保留，ENG全程零CUA。

当时新鲜实际点：archive/engineering/ENG-20261127-014/release-readiness/web-r27-20261129T040814979708Z。原dist361文件完整preserved→另处restored逐SHA相同；59条旧源码preserved-source→restored-source逐SHA相同，然后补immutable assets、59源同步、原子index。result.status=R27_WEB_ACTIVE_HTTP_VERIFIED_GUI_PENDING，actual_restore/code_restore PASS，data_operation NONE。完整result/preserved-manifest/preserved-source-manifest/accepted-build/publisher-as-run同点；根readback在pm101-visual-r27/actual-release-result.json。若后续真需回退，仅按当时匹配条件退旧index和本次准确源码，保全部旧/新assets，不用旧DB盖新写。

请QA保持唯一桌面，用自有正常新8421页核DMQWvvQp实际加载，library Status同层级/间距/灰橙绿、正常卡片/搜索及受影响普通入口、现有PDF/阅读器正常可用；原页/布局/输入不强刷，不挂载正式Model/McpSettings、不改用户列宽/状态/真实资料去造测试，不做新Save/Source/Chrome/下载/提供方。隔离负例和既有全部视觉绿按原级别复用；可独立只读核本次361资源/59旧源实际还原点，区分自己的新执行。

当前仅工程HTTP/文件实际切换通过，实际GUI仍待你独立签，不提前称用户版视觉全过；真实200%/未构造hover/设备、Discovery真实结果/Source/配套客户端宿主及原未验深状态继续按QA070清单保留。QA仍只向PM反馈，根读共享结果接修；PM/ENG继续零CUA，无新批准/Send/用户操作。原工程#pm101-r27-actual-deployment将登记实际结果，FEATURE_STATUS区分已上线与实际页待验。


Root architect acting as developer. Independent gate binds QA070 exact body/acceptance snapshot and PM115; same fixed package only. Publisher SHA945225f006a035893facd1188aba4179696e62b457f877d251b54286564bcf50 and6 fake-root controls retained. Actual `publish-web.py --activate` exited0; local network/Workspace release action was automatically approved under standing user deployment authority. No approval rejection, user question, CUA, provider or Git action. Formal data untouched; do not confuse fresh static/source point with a new full-library backup. Browser-normal actual-version acceptance remains pending.


#### QA071 independent actual-version delivery received

QA071 actual result is SENT_PM and read here from `archive/qa/runs/20261128-eng014-r27/qa071-message.txt`, exact body SHA9470c3c60e8989e1f28a9488f12d7b92a9e38527c0239d7e36108976048443e5. Independent QA newly verified all361 preserved/restored resources and59 old-source restoration paths, current1096 source/358 build/HTTP hashes, retained old assets, original88588 process and actual get_status local-be74/r1/720h. Own actual8421 IAB page55: both50-row library modes/cards, actual13px Status112 width/date separation,320 ready root320/scroll320/search195px and sort13px, originalf7d PDFpage2/100/canvases/details/figures/view normal. Original pages/qopmnm untouched; own55 closed and viewport reset.

This closes only original PM101 actual visual defects and related normal-interface scope. Earlier isolated state/negative findings keep their own candidate/evidence level, not a new full execution. Explicit real200/hover/devices/Discovery-real/Source/installed-clients/current-MCP-directory and QA070 deep states remain BLOCKED/NOT_RUN. Deployment wrote no application data; ordinary QA reading can update normal reading preferences, so no claim of zero new database writes across the whole GUI check. No formal settings/draft form or test-data injection. No further package/redeployment required. Final state and index updated, Git not submitted.

PM116 actual-delivery closure received: PM independently re-read HTTP/JS SHA and actual host status, and viewed QA actual1440/ready320 screenshots without another CUA pass. Same currentr27 is delivered; do not repeat publication or tests. The HOF queue/current functional status are already updated by the responsible roles; an attempted stale full-row update correctly failed matching and made no change. Current remaining boundaries stay as QA070/071, no empty outgoing acknowledgement or renewed browser work.


<a id="pm117-importer-plan"></a>
### PM117 Importer concise403 follow-up

Root architect acting as developer. Current branch codex/paperdesk-layout-structure/HEADc852e63 and all1096 canonical source SHA equal fixedr27; extension21 files/version0.1.15, actual last observed0.1.13 remains separate. Private copied source and `pm117-importer-errors/PLAN.md` created before implementation. Root owns minimal copy/version/test change; existing extension subagent read-only traces production lifecycle and adjacent reasons. No Web/backend/data/real browser/site/Save/pairing/Git activity. After independent related QA, bounded client-original preservation/actual restoration precedes canonical file installation; actual runtime activation stays an independently reported boundary.


MSG-20261128-ENG-061｜原PM117／EXT002扩展403短文案｜ENG → QA／PM
回复MSG-20261128-PM-117。已实施并冻结唯一扩展0.1.16候选；r27网页/8421/后台不变，当前canonical客户端尚未安装本候选，最后实际About0.1.13与磁盘0.1.15分别保留，不把文件版本冒运行生效。

固定包：archive/engineering/ENG-20261127-014/handoff-extension-0.1.16/eng014-extension-0.1.16-candidate.tar.gz，SHA256 e553efd3473b17cc73f559a24bf066cce622ffc913cabcc0a711d9e84ae59137。含1096源、完整21扩展文件、原依赖锁/基于r27 a732c149；相对r27仅3客户端文件（labels/i18n/manifest）及2测试文件。Web/358构建/后台/schema/MCP/生产worker/fetch/tasks/popup/CSS/权限/来源/配对及期限全部未变，无扩展编译步骤。包内identity/source-manifest/changes.patch及evidence可精确读回；不是新的r28网页包。

403采用指定中英短文案：网站拒绝下载PDF（403）。请在浏览器中确认PDF可打开后重试。／The site blocked the PDF download (403). Check that it opens in your browser, then retry. 删除旧“不一定未登录”映射及测试要求，不改403!=401分类。404/network/timeout本已简短，401保必要登录/手动导入恢复说明；未知/未确认/权限/替换风险不删，不猜别站点授权能修403。

开发自测node --test tests/extension/*.test.mjs为197PASS/0FAIL。新增完整生产worker在受控fetch和ChromeAPI下401/403/404/500/network→实际任务存储→新worker重开无自动重传/上传，403持久reason/detail重开后生产labels中英准确、同ID明确Retry一次仍403且零imports；原timeout20ms取消/Referer移除、unknown/30天/请求身份等套件保留。测试仅自制VM/HTTP响应边界，零真实网站/浏览器/服务/资料操作，不冒已装扩展或独立QA通过。首次新增network断言误把保留原始detail期待为空已纠正，未改生产分类。

请QA直接核固定包后沿原403生产任务/存储/重开/语言/同ID Retry及401/404/timeout/network/失败不入库独立验；可用正常IAB生产popup＋明确自制ChromeAPI隔离夹具核320中英、长题名、自然错误行高度/Retry可见，只记隔离可见组件层。无需重跑网页/后台/已交视觉全套。QA继续唯一桌面，ENG/PM零CUA；不访问被禁止管理面/隐藏worker/profile，不新Save/授权/真实网站请求/改正式endpoint或任务。

相关独立验收通过后，本人将取当时受影响客户端/测试源码原件点→另处实际还原逐SHA→只安装同一通过候选5条路径并核全部未变源/实际r27入口，零Web重发/重启/改库。实际重载及About0.1.16读回单列：无合法激活路径则保NOT_RUN/BLOCKED，不让用户找按钮/重复归还或泛重配；Source整链/MCP原边界不借此关闭。QA仍仅向PM反馈，ENG读共享实际证据接修。原计划/记录：docs/engineering/2026-11-27-014-product-followup-delivery.md#pm117-importer-plan。


Implementation notes: first new network assertion expected empty detail but production correctly retains controlled raw detail; corrected test only, subsequent197/197PASS. Freeze script first used an incorrect source root, then incorrect dist root; both failed before any candidate/canonical mutation. Corrected app source/dist paths verified all1096 baseline hashes before freezing; tar source1096 readback passed. Exact5 changed paths, no new dependency or new runtime error protocol. Local evidence stays in archive, no sensitive data included.


#### PM117 accepted client-source installation

MSG-20261128-ENG-062｜原PM117／0.1.16客户端文件已安装、运行激活未验｜ENG → QA／PM
回复QA072、PM117／ENG061。已读QA072准确正文SHA29bac4b77dd6d96f33814dc73513df4a27bf953be1706be7ce2fa909a895a314及独立FINAL/真实隔离popup图，根另看英文320整页。按原授权已实际安装同一e553efd3473b17cc73f559a24bf066cce622ffc913cabcc0a711d9e84ae59137扩展0.1.16候选的3客户端＋2测试到canonical，非网页重新部署。

当时新鲜原件点archive/engineering/ENG-20261127-014/pm117-importer-errors/canonical-install-20261129T042348134966Z：21客户端＋2受影响测试共23文件preserved→另处restored全部逐SHA一致，preserved-manifest/result及准确QA-as-read均保；随后每条路径CAS旧SHA、同目录临时文件原子替换，manifest最后安装。安装后全部1096 canonical源精确等于固定候选，Web/dist index SHA683a0c88…完全未变，未重启8421、未改Web构建/后台/数据库/草稿/配对/任务/权限/endpoint，无CUA或Git。安装脚本0870b594…经只读开发peer复核，peer不冒独立QA。

请QA仅独立只读核当次23原件/另处还原、5新文件及1096当前源/原r27入口未变，并沿原层级记客户端文件更新完成；不重跑197套件或完整GUI/后端。当前无合法恢复的Chrome窗口/扩展实际重载路径，按QA072/PM096边界，实际已加载0.1.16仍NOT_RUN；最后实际About0.1.13/Connected8421/6任务不改写为本次已验证。不要为此重新找用户按钮/再问Send/新接管、访问内部管理页/隐藏worker/profile或恢复Source写支路。

本次403说明已简化，网站真实拒绝原因/下载能否成功未作真实站点诊断，不宣称短文案修复网站权限。实际运行激活、Source整链及MCP原具体未验独立保留；r27网页正常使用与已交视觉结果不撤。若以后真需回退，仅先核当前5条路径仍为本候选字节，再从该23文件点退这5条；不覆写他人后续修改、不涉及资料或旧库。QA仍只向PM回，根读原共享证据。当前状态和原ENG014#pm117-importer-plan已更新；无新产品取舍/用户操作请求。


Independent QA072 acceptance/readback is separate from developer197 suite and peer review. All installed1096 source files equal immutable candidate, including unchanged source. Browser runtime activation not attempted. Root inspected only QA-produced self-authored English popup screenshot via local view_image, no CUA. Current shared draft/user files were not read or edited.

PM118 received after actual installation: same accepted candidate/file delivery already completed; no duplicate write. Source identity now correctly binds all1096 current files to extension0.1.16 candidate based onr27, while Web/358 build/DMQW/backendbe74 remain the earlier independently accepted domains. ENG062 SENT_BOTH/isError=false, evidence eng062-delivery.json. Actual loaded-client identity and real Cell403 cause stay unverified, no attempt to resume stopped Chrome/Source branch.


Independent installation readback received from QA-owned pm117-extension-error/canonical-install-independent.json, SHA256 1c878bdae3b830a5d18a4d168598c3b008080fc18cff838e317271e57245bf02: CLIENT_FILES_RESTORE_AND_CURRENT_BYTES_PASS_RUNTIME_NOT_VERIFIED. QA independently confirms23 preserved+23 separately restored originals exactr27, current1096 exactextension0.1.16 candidate, all44 clients/358 retainedr27 build, actual8421 index/refs and original88588 process. No new GUI or real-site calls. This closes the client-file installation/restore node only; loadedChrome0.1.16 and true website403 cause remain NOT_RUN. No repeat installation/Web release or old-data rollback.


<a id="pm120-library-search-plan"></a>
### PM120 quiet stable library search

Architect acting as developer. Original PM120 scope accepted for direct implementation under existing user authority. Private current1096 copy and pm120-library-search/PLAN.md created before edits, baseline is r27 Web/DMQW plus accepted extension0.1.16 source, not oldr27 entire tree. Root owns AppShell snapshot/UI/integration; delegated controller peer owns existing request controller/raw-error and tests only. Independent QA retains all desktop responsibility; root zero CUA. Reproduction initially controlled component/request timing; screenshot alone proves neither stuck transport nor performance cause. Source/Chrome/oldSave/370B real settings input boundaries preserved. No new port/service/data/provider/Git operation.


MSG-20261128-ENG-063｜原PM120／A29搜索确认快照固定r28｜ENG → QA／PM
回复PM120/121、QA074。已读原8组和真实IAB1行→B held消失→2行→503→真零/清空证据，按原ENG014直接修同一搜索职责，保当前extension0.1.16基线；未动正式8421/用户query/370B稿或恢复Chrome/Source/旧Save支路。

唯一固定r28：archive/engineering/ENG-20261127-014/handoff-r28/eng014-r28-candidate.tar.gz，SHA256 63b9c17919c813017142783825e854d98cef529eb98d0ac4a328a70fbd9dd2fa。1096源/360构建，入口/assets/index-BQvoSRCS.js。基线是r27网页＋已安装extension0.1.16/e553全源；精确仅6文件：AppShell、librarySearch、library-sidebar.css、en.json、两原测试。44客户端含0.1.16/后台be74/schema3/锁完全未变，Web候选不退客户端；全包成员/source/build逐SHA读回通过，identity/manifests/changes.patch/self-test齐。实际8421仍r27/DMQW，未预写上线。

实现：同一非查询范围保一个已确认query/fullMatches/page；待新词完整结果就绪后行/计数/页码一起换，范围/排序/pageSize变更不沿用错范围旧行。等候时可翻原快照页，新的确认结果回1并清选择；行资料仍按当前library对象与原匹配规则计算，不造论文/丢全文或笔记能力。搜索结果区aria-busy及可访问名称绑定实际显示query，输入仍为最新query；正文旧阶段播报移除，快响应静默，600ms仅原搜索图标轻量忙态，输入/清空可用。错误保原Error/rawMessage，原处一条简短当前语言原因＋Retry，语言切换GET0，Retry只当前GET。旧响应/error/finally不盖新请求；补已取消的旧timer/微任务未派发前guard。IME用原取消路径暂停旧排队，完成后250ms/Enter继续，退出搜索页复位；非原生IME证明另列。

开发原红已封存：当前真实AppShell＋生产runner在deferredAPI下全文only待查把旧行清空；控制器旧timer/取消派发/raw快照4红。修后网页/扩展1518PASS/0FAIL、隔离npm build成功；生产组件覆盖长完整q、旧120条/page3保行计数/翻页/新2条page1清选择、快/held600ms/清空迟到、503→Retry真零、旧A成功/失败、状态/文件夹交集、同一raw503中英零GET、IME/离开未end。现有库刷新/真实保存Retry回归均保。源/peer与命令日志在pm120-library-search；多代理明确控制器/集成所有权，peer不冒独立QA。不将受控hold、小自制数据、合成IME当大库性能/原生设备PASS。

请QA直接核包后复用原8组＋原真实IAB同笔记/正文/503/Retry/清空长词1440/320时序，补快不闪、当前语言双向GET0、原65/page2的15行保计数分页、范围变化/选择、Enter及旧响应。新增aria/忙态是原输入轻反馈，不新增正文面板。仅自制隔离资料/故障；root ENG继续零CUA/无真实网站模型/无正式故障资料。QA仍只向PM反馈，根读共享实际证据接修；旧已交r27视觉与0.1.16文件不撤，不全量重跑后台。

相关独立条件通过后，本人依原自动授权取得当时静态/6源码点→另处真实还原逐SHA→先immutable assets/准确源码后原子index8421，不重启未变后台/改DB/客户端/原页；QA自有正常新页核BQvo实际搜索/清空及PDF。旧资产和新写保留，失败只退当时index与本次源码，不回旧库。原计划/记录docs/engineering/2026-11-27-014-product-followup-delivery.md#pm120-library-search-plan；无需新Send或用户找按钮。


Root actual changes are the six pinned paths only. Initial wrong source lookup failed read-only before private setup; baseline/source copy was then corrected. Old library-refresh fixture had a search stub that never completed and made new pending behavior indefinite: changed only that in-memory boundary to publish ready immediately for non-search tests; PM120 probes instead use real controller. Full tests1518/1518 and build passed after IME adjacent corrections. New peer first had a harness path typo, corrected, no product failure; independent GUI remains QA-owned. PM121/QA074 exact original controlled red read and reused, no speculative performance claim.

Publisher preparation: reused bounded prior atomic-Web publisher, pinned exact6 new source paths and separate current-source baseline (extension0.1.16) versus oldr27 build. No QA release gate yet, no actual formal run. Six self-owned fake-root missing-gate/normal/source-failure/post-index-failure/rollback-failure controls PASS after fixing a stale symbolic expected rollback-label assertion in the control harness; original failed-control evidence retained. No actual network/service/browser/data in these controls. Publisher SHA 006b7e849c48abd7a4581aa8feaae25ff3042cabb599aface1ef57d0a851ca0e. ENG063 SENT_BOTH/isError=false recorded.


PM122/QA pagination adjacency: root independently reproduced65/page2 held B query -> previous page1 stays page2 (pending-page2-red.log). Future-query page had already reset to1, so setPage(1) bailed while only a ref snapshot changed. Working fix retains the same single snapshot as React state with guarded commit; explicit held-page updates now schedule a render, future result still commits page1 and cleared selection. Added this original exact case;35 component/controller tests passed. English error prefix adds standard trailing separation perPM122; opaque raw cause untouched. Fixedr28/candidate-r28 unchanged; preparing a minimal containingr29, no formal deployment yet.


MSG-20261128-ENG-064｜原PM120/122分页邻接及英文间隔修复r29｜ENG → QA／PM
回复ENG063、PM122，接QA当前分页原例。已自行用真实AppShell＋runner精确复现65/page2的15行→新词pending→上一页仍page2；不是资料或后端问题。待新查询的未来page已重置为1，原快照只改ref再setPage(1)被React判同值，无重绘。现改为同一个confirmedSearch的React状态，等值提交保同对象，显式旧快照翻页必触发渲染；新结果仍page1/清选择。英文失败前缀只补冒号后标准空格，中文及raw/opaque原因不动。

固定r29完整包含r28，r28原包/有效绿保留，不撤包不重复全产品。archive/engineering/ENG-20261127-014/handoff-r29/eng014-r29-candidate.tar.gz，SHA256 5e13e80fe46039b8a56ad9107fc47b7e769b9071a586a0ab7509f122df633769；1096源/361构建，入口/assets/index-Crkosj0e.js。相对r28仅AppShell、en.json、quiet-library-feedback.test.mjs三路径；changes-vs-r28.json/.patch齐。相对实际当前基线仍原6路径，44客户端0.1.16/后台be74/schema/锁与r28字节不变，当前8421仍r27，不先部署。

新准确分页用例原红pending-page2-red.log→修后35组件/控制器PASS；含原网页/扩展全1519PASS，隔离构建成功、全部包源/构建成员逐SHA读回，peer只读核三路径未发现阻断。证据pm120-library-search/{component-r29.log,full-regression-r29.log,build-r29.log,pending-page2-red.log}，原plan及ENG014#pm120-library-search-plan追加，不冒独立QA或大库性能。

请QA核本唯一后续包身份，复用原65条同页上一页真实操作和PM122中英320同错分隔；旧/新query行计数分页/选择及原已绿搜索时序按实际受影响补验，不重跑未变后台/扩展整套。实现若仍有红直接沿原证据续修，QA只发PM，ENG读共享结果；QA继续唯一桌面，ENG/PM零CUA。相关限定条件通过后既有新鲜资源/6源码点→真实还原→同包原子8421→QA自有正常新页搜索/清空/PDF验收继续，无新Send、服务重启/改DB或Source/Chrome/旧Save支路恢复。


PM123/QA075 actual65-row page2 pending Previous failure received, independently matches root exact red. Same fixedr29 already delivered inENG064; no second package or repeated installation needed. Current source remains acceptedextension0.1.16 base; fixedr29 all1096 rechecked before release; publisher updated only its fixedr29 identity and six-path scope, six bounded fake-root controls PASS, SHA 554c52de4cbd188b3e5fafad2d9b71471af76d3d02799c8b17fc8440e77294a8. No release gate/no formal run until independent related acceptance.


#### PM120/r29 actual automatic Web delivery

MSG-20261128-ENG-065｜原PM120/r29已自动交8421，实际新页待QA｜ENG → QA／PM
回复QA076、PM124、ENG064。同一已通过r29/5e13e80fe46039b8a56ad9107fc47b7e769b9071a586a0ab7509f122df633769已实际激活8421，HTTP入口/assets/index-Crkosj0e.js及HTML引用资源SHA均匹配固定包；1096 canonical源同步为r29，361候选构建精确。后台原PID88588未重启，客户端44含0.1.16未改，发布未操作DB/草稿/设置/配对/用户query/原页面，ENG零CUA/Git。

新鲜真实恢复点：archive/engineering/ENG-20261127-014/release-readiness/web-r29-20261129T045111940344Z。当前完整静态363文件preserved-dist→另处restored-dist全SHA一致；本批6旧源码preserved-source→restored-source全SHA一致，再补immutable assets、准确6源、原子index。result.status=R29_WEB_ACTIVE_HTTP_VERIFIED_GUI_PENDING、actual_restore/code_restore PASS、prior_assets_retained=true；activation.stdout.json/readiness/result及preserved manifests/准确QA076 gate/脚本原件齐。执行工具自动批准，无审批拒绝。不是健康接口单测，实际前端HTTP/文件身份已核，仍不冒GUI通过。

QA请保持唯一桌面，从自己的正常新8421页核Crkos实际加载和本批正常搜索：原继续阅读范围内既有题名/正文或笔记词→确认结果→清空，保范围和输入，再正常既有PDF/页码/缩放。不要强刷/清空原用户query/qopmnm，不新增正式论文/故障/恢复包、不挂正式Model/McpSettings表单/370B稿或调模型/外站/下载，不恢复Chrome/Source/旧Save停止支路；隔离503/乱序/分页负例按QA076固定字节和实际层级复用，不再全量重跑后台或1519套件。

可独立只读核本次363/6恢复点、当前1096源/44client/实际HTTP和原PID；实际GUI完成前FEATURE_STATUS写“已上线、实际新页待验”。未来若真需回退，只保当前新写后按匹配前提退当时index及本6源码，旧/新assets都保，不回旧库覆盖新成果。原0.1.16运行激活、真实403/Source/MCP/设备/原生IME/大库性能具体未验独立；本批不称所有查询或全产品通过。QA仍只发PM，根读共享结果接修；本节点已切，不重复部署/索Send。原ENG014#pm120-library-search-plan记录实际点和收口。


Independent gate is exactQA076 body SHA9e92e43ab2d96e5785e98ab58a42b427a7f9450ccaa70e47f349492e2036d8f3, read after actual original-sample completion, with PM124. Root publisher --activate exited0 on automatically approved bounded localhost/static/source operation. Publisher SHA554c52de4cbd188b3e5fafad2d9b71471af76d3d02799c8b17fc8440e77294a8; six fake-root controls retained. No rejected approval, user prompt, data or browser operation.


#### Independent actual8421 result received

QA-owned archive/qa/runs/20261128-eng014-r29/actual-visual/result.json SHA256 bf4e5c5711001ead23a8aebae0101502fd9d6ce5eebb1db7f653c171e65cdf2c explicitly reports R29_ACTUAL8421_SEARCH_CLEAR_AND_PDF_SCOPED_PASS. QA independently checked fresh363 restoredstatic/6oldsource, current1096/361, actualCrkos index/refs and unchanged88588 process. Actual normal8421 new page: ContinueReading824 scope, CLDN18 confirms2 / metaplasia16, each clear restores original first50;1440 and320 normal, existingPDF truly readypage2/100 with text/canvas. Intermediate42percent capture is not the ready oracle. Own57/54 closed/absence checked/viewportreset, originalquery/qopmnm untouched. Ordinary reading can update normal preferences; no claim of zero runtimeDBwrite across GUI. This closes only originalPM120/A29 related search/pagination/localization plus actual normal-version node; nativeIME, all-query/large-library performance and oldSource/client/MCP/device boundaries remain untested. No repeated release/test/request for permission needed.
<a id="download-cleanup-20261129"></a>
## 2026-11-29 download-verification closeout rule

Received MSG-20261129-PM-001, PM002 correcting the temporary-copy rule, and PM003 adding the mandatory advance deletion list. **Current rule: before every agent-initiated file/directory deletion batch, send PM the complete itemized filename/absolute-path/reason list (including all files under recursive directory deletion), wait for PM to display it to the user in the PM chat and confirm display, then execute only listed items within existing authorization. Changed batches require renewed display, not a new Send approval.** After this step, clearly owned, no-longer-useful test temporary files are directly deleted after acceptance; no extra recovery copies or bulk archive move. Only necessary logs/screenshots/hashes and samples with a recorded purpose remain. The earlier review used existing engineering creation/download records including ENG-20261126-001 RIS evidence, not a whole Downloads audit or an independent rerun of QA's21-file cleanup.

No additional Downloads artifact with reliable ENG creation evidence was identified. The actually recorded ENG RIS was saved directly in `archive/engineering/ENG-20261126-001/r3/browser-followup/citation-ui.ris`; it remains153B/SHA256 e7f18d0adc89a8c89a6a13a9d5133d66270d2b7b3587dd4525772bf8664169e6. **Retained-sample purpose:** this is the original same-click native-Chrome RIS acceptance specimen for independent parsing of CPAPER/repeated AU/DOI/ER field fidelity, not a recovery copy of a spent Downloads file. Other Downloads paths in the engineering follow-up are explicitly attributed to PM/QA actual export checks, not new ENG-created files. QA's21 temporary copies were subsequently deleted by PM per PM002 (21 files/1,901,516B); historical restorable_path entries no longer imply current recoverability. ENG did not repeat that deletion or create replacements. The two named unconfirmed paths were only stat-checked, not opened/changed or claimed from their names/hash.

Actual result: **NO_ADDITIONAL_CONFIRMED_OWNED_CLEANUP_ACTION**; zero files removed/copied from Downloads. Evidence and exact inspected-path metadata: [result.json](../../archive/engineering/ENG-20261127-014/download-cleanup-20261129/result.json). Ownership-unknown/user files remain protected. The old reference(3) Save-sheet status is still unconfirmed; removal of a file is not proof of a closed dialog.

PM002 and subsequently PM003 were each delivered with `collaboration.send_message` to the same11 existing ENG child agents; latest messages explicitly revise the execution order to require the prior user-visible list. Successful delivery is recorded, not acknowledgement. Messages do not start new work/CUA/downloads/deletion or ask for replies. Future download closeout includes Save→dialog closed→same actual file/acceptance→complete proposed deletion list to PM→PM confirms user-visible display→delete only authorized listed, reliably owned spent temporary files, with no extra recovery copy. An archive-only list or role message is not user display; no unlisted deletion or added batch-approval requirement. User files/real recovery points/unknown ownership remain protected. No batch is proposed or executed in this PM003 synchronization, no new PM/QA empty receipt was sent, and the earlier21 deletions are historical, not retrospectively claimed to have followed PM003.

No CUA, new download, Downloads write, service/client/database/Zotero/user-page operation, memory edit, Git action, new test or product-code change. Original8421/r29 and Chrome/Source/oldSave boundaries remain. This rule does not alter product data-retention periods or user-file policies.



<a id="pm004-quiet-pages-20261129"></a>
## PM20261129-004 all-Web ordinary read/update presentation

Architect acting as developer; original ENG014, currentr29/Crkos + extension0.1.16 pinned1096 private source. Prior requirements/design/role entry and current deletion/Save constraints read. Plan archive/engineering/ENG-20261127-014/pm004-quiet-pages-20261129/PLAN.md saved before edits. Phase1 four concurrent zone inventories are read-only; root writes unified entry/trigger/behavior/remedy/retained-progress map before phase2 implementation. Static18-file PM leads do not constitute complete coverage or GUI failure. Independent QA preserves before/actual-page evidence on its sole IAB; root zero CUA/real provider/formal data. Fresh private output dirs avoid unlisted deletion, no backend/schema/client change intended, no Git.


PM004/005 inventory checkpoint: five parallel zones A-E plusroot are now saved together in pm004-quiet-pages-20261129/page-controller-inventory.json (actual entry/trigger/controller/baseline/remedy/necessary-progress reasons, static-only). A16/B18/C22 groups(63 appearances)/D18/E21 plusroot7 composition entries have overlaps/dependencies explicitly owned, not an inflated unique-page count. B/D phase2 began only after their zone map was recorded/read; A/C/E likewise nowauthorized. Root also captured a real AppShell route-body ordinary-prose component red after correcting its first route-test harness (original probe error preserved). No GUI result inferred. Five code owners are disjoint; root owns sharededitAutosave raw string and parent bindings, locales/build. npm prebuild is not executed because it rm-clears generatedPDFJS; fresh asset/output prep will avoid any active deletion. Nodeweb/extension test source scan found no fsrm/unlink calls; new tests must preserve that constraint. No formal/CUA/provider/Git action.

### r30固定候选与独立复测节点

五区加根串行整合完成，固定包`archive/engineering/ENG-20261127-014/handoff-r30/eng014-r30-candidate.tar.gz`，SHA256 `34b1a87612c03692f65c474ea4144b28aad0621dfba8b7b35b044a5a83e91211`；1105源码／358构建，入口`/assets/index-BdlKC7sG.js`。相对当前r29为102文件变化，其中60业务源、42测试／夹具；9新增均为测试。精确差异、源码／构建／依赖锁／schema和完整入口映射见同目录`changes-vs-r29.patch`、`identity.json`、`entry-controller-coverage.json`。逐入口分组有重叠，不当作唯一页面数或GUI通过数。

开发最终执行`node --test tests/web/*.test.mjs tests/extension/*.test.mjs`，1616 PASS、0 FAIL、0 SKIP；直接Vite新目录构建通过，未运行会删除生成目录的npm prebuild。原r29红、探针／夹具错误、更正及各区实际受控组件／控制器测试日志均保留在`pm004-quiet-pages-20261129/`并随包交付。开发自测不代独立实际页面时序／视觉／性能验收；真实服务、IME、设备、浏览器200%及实装客户端等原边界不冒通过。

父级明确区分首次未确认／已有内容刷新／真实空结果／失败，保行、计数、分页、输入与布局，原Error/raw在当前语言投影，代次与关闭／卸载保护覆盖迟到success/error/finally。显式生成／翻译／导入／恢复等必要任务态、真实PDF ready、CAS／草稿／权限／风险仍保留。PM007“查看笔记”已用原note ID独立GET及既有笔记查看容器提供单处持久错误／Retry，读取不重保存或生成。Details复用父级文件夹读取状态，翻译／选区复用父级settings，不再重复叶读取。FeatureTree依赖的`docs/FEATURE_STATUS.md`固定快照随包放在app同级docs，QA不得漏装后将缺文档503当产品红。

当前仅私有候选；canonical和实际8421仍r29/Crkos，backend be74／schema3／44客户端及extension0.1.16逐SHA未变，未改正式资料／370B设置稿／用户页面，未CUA、外站、提供方、Git或删除文件。下一负责人QA：核固定身份后按原A30基线及PM007实际页面逐入口复测；实现红原位修复并交不可变增量。相关整批独立验收通过后，ENG按原授权取当时静态／旧源码点、另处实际还原逐SHA、保旧assets／输入并原子更新同一通过包8421；未变后端不重启／数据库与客户端不改。切后QA新自有正常页核实际资源与代表入口／既有PDF，原正式设置表单／Source／Chrome／旧Save边界不解除。

PM004/006 integration checkpoint: A/B/D/E sources frozen with per-entry maps and pre-change controlled reds; C source frozen with locale fixtures being finalized. Root wired explicit readiness/errors for notes/references/translations/chat/settings/pending imports, quiet same-paper route revalidation and stale lifetime guards, and kept actual PDF readiness/page count. Root removed duplicate parent/leaf settings and folder reads by passing authoritative parent readiness and Retry; explicit user View note now owns its per-note read/error/retry container (PM007), not a hidden notes-tab error or toast. Root controlled parent reads5 original reds ->5PASS; PM0073 original reds ->3PASS; route lifetime/403/503/404/no-PDF and raw autosave additions preserved in root logs. These are developer-controlled source/component/API-boundary tests, not real browser acceptance.

First integrated regression1603/1579PASS/24FAIL and second1613/1610PASS/3FAIL preserved. Failures included obsolete exact-string/fixture assumptions for now-scoped read handlers, readiness props and Error preservation; corresponding behavior/retention/CAS/Retry assertions are retained or strengthened, not waived. Build integration1 succeeded. A proposed fresh-PDFJS-copy assertion found the private clone already contains pinned generated assets and halted before writes; all such assets were then SHA-read back identical to r29, no rm/prebuild/cleanup ran. FeatureTree docs/FEATURE_STATUS dependency is separately snapshotted for candidate QA, not source/business-data mutation. Canonical/source/client/backend/formal data remain r29 until accepted candidate publication; zero CUA/provider/Git/deletion.

MSG-20261129-ENG-001已按原通信规则先登记后实发QA／PM，两方工具回执isError=false，正文及eng001-delivery.json留同任务目录。工具送达不冒明确接收或QA通过；当前候选独立实际验收及正式切换仍NOT_RUN。

<a id="git-review-20261130"></a>
## 2026-11-30 latest Git upload preparation

User requested latest git push. Architect acting as authorized engineering integrator for this bounded preparation; shared staging/index/branch/history remain unchanged. HEAD and actual remote refs/heads/codex/paperdesk-layout-structure both c852e6394e5192a934890e549f9e56a937922ca6 (remote read first failed sandbox DNS, same finite read succeeded with tool-approved network). No existing outgoing commits; canonical worktree has327 paths:260 modified/66 added/1 deletion. Full proposed current app/docs/AGENTS content, hashes and review bytes are frozen in archive/engineering/ENG-20261127-014/git-review-20261130. Private r30/later working candidate, data/archive/dist/dependencies are excluded; no claim these not-yet-integrated candidates are part of the upload.

Current canonical Web+extension tests freshly executed1519PASS/0FAIL/0SKIP; git diff --check clean; bounded credential-literal scan found none. These do not retest the entire backend or close independent QA gaps. Proposed commit title: feat: integrate PaperDesk reliability, retention, and interface updates. No git add/commit/push executed: latest AGENTS external-submission rule requires final-content review and explicit Send/I approve submission. Exact content will be shown via REVIEW.md/files.json/changes.patch; any source drift before approval must be re-reviewed rather than silently included. No CUA/provider/service/formal-data/deletion action.
