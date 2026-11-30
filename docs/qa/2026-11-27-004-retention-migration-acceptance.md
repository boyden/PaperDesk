# QA-20261127-004：三档数据保留、迁移与旧路径退出验收

- 日期／角色：2026-11-27，America/New_York；本聊天Codex独立QA，未兼任本批开发或正式迁移。
- 接收：MSG-20261127-PM-009，HOF-20261127-010/r1；原统一计划继续，不重做140／52及18组的全量评估。
- 预期唯一来源：[三档规则](../PRODUCT_PROMPT.md#data-retention-policy)、[迁移协议](../architecture/05-protocol-and-git.md#31-三档清理的迁移边界)、[原执行交接](../product/2026-11-19-005-product-self-review.md#hof-20261127-010-r1)。本记录是固定场景、证据和结果档案，不另定义保留期限或产品当前状态。
- 当前修订：已实际收到PM010／HOF010-r2，六位编号占位改删除后30天，当前8立即／7到期／4长期；RT06保留编号并更新断言，r1历史快照和已发QA031不改。
- 工作状态：最新同ENG014/r3新增迁移／恢复中断5限定PASS，见[接续结果与Chrome缺项](#eng014-r3-remaining-flows)；先前ENG013/r3首批22个限定检查点，22PASS／0产品FAIL；**19项完整真实复合流程尚未全部执行，未全量放行**。矩阵按整项未完成与子检查结果分列，最新结论见[QA037](#eng013-r3-first-results)。原接收时19项未运行的历史事实保留于下方。
- 原始证据：[本轮档案](../../archive/qa/runs/20261127-retention-migration/)；`intake-manifest.json`保存需求、协议、端口规则及PM009正文指纹，`retention-policy.md`为当次验收依据快照。
- 服务／正式数据：本轮未开服务；执行时主服务18500，只有双库恢复才用18502，真正并行才登记18503–18509，遵守[唯一端口规则](../TEST_PLAN.md#fixed-qa-port)。未修改正式库、8421、客户端、业务／测试代码或Git。

## 已完成的接收与准备

| 实际动作 | 结果和证据边界 |
|---|---|
| 读取已送达PM009及当前唯一规则、协议、角色队列与QA索引 | 已审文档；PM009正文SHA256为e3b48b90c82f3e69732cc1b68d591a80df660ef42fe9c8d20a72e6ab7b875024，不代签ENG接收 |
| 提取全部19行并建立QA映射 | [coverage.json](../../archive/qa/runs/20261127-retention-migration/coverage.json)：RT01–RT19，9立即／6到期／4保留，逐项NOT_RUN；对应ENG013的I01–I09／T01–T06／K01–K04，顺序相同 |
| 保全本轮可复用的旧自制样例 | SQLite backup复制2个自制数据库，逐表行摘要／schema／integrity一致，2篇2笔记及10个内容文件已保全，源内容文件未变；[验证记录](../../archive/qa/runs/20261127-retention-migration/old-synthetic-baseline-verification.json)。未含浏览器／扩展状态，不是新候选迁移或产品恢复PASS |
| 建立连续30天边界预期向量 | [expiry-oracles.json](../../archive/qa/runs/20261127-retention-migration/expiry-oracles.json)：阈值前1ms／恰好／后1ms；仅QA预期数据，未调用产品函数，不计应用PASS |
| 读取ENG013接收及实施安排 | [ENG013原记录](../engineering/2026-11-27-013-data-retention-migration.md#acceptance-receipt)：拟采用稳定paper_id、有时间边界当前请求、统一后台生命周期；本地读到不称工具回执已送达 |

## 固定场景和证据要求

每项至少写明候选、输入／时间／归属、真实步骤、预期、实际及产物；逐项状态只用PASS／FAIL／BLOCKED／NOT_RUN。同一行的部分场景通过不代表该行全部通过。

1. **立即清理与成果保全（RT01–RT09）。** 在自制A／B两篇库中建立PDF、笔记、来源、译文、草稿、空稿、撤销、替换文件、浏览器偏好、扩展／MCP结果和混合导出。先取内容、稳定ID及文件哈希，再从真实页面确认删除A，同时核DB、文件和客户端；B、文件夹及用户原件不变。共享记录既不能残留A正文，也不能丢B资料。独立备份按自身类别处理，不因删A改包。
2. **草稿确认与竞态（RT05／08／17）。** 成功保存才清匹配旧草稿；保存失败和结果未知保输入。控制旧保存回包晚到，期间输入新正文；双窗冲突与删除A后的迟到草稿写分别验证。在线偏好及时清理，离线自有页重接先清失效偏好，不能复活对象。空草稿与有内容草稿分开核。
3. **6类30天计时（RT10–RT15）。** 每类测阈值前／恰好／超过，核可靠原始锚点。恢复／迁移回退副本以对应操作完成且验证为锚点，不能用文件创建替代。查看／轮询／重启／迁移均不延期；未知归属或时间保全并报告。用隔离夹具或候选明确的测试时钟，不改主机时间，不向正式库注入过期记录。
4. **真实自动清理。** 到期资格与物理完成分开断言：精确边界核可清理判定；物理删除核固定候选声明的最大调度间隔。另放置数秒后到期的自制记录，停止业务点击／写入／清理调用，取后台周期与磁盘证据；关闭服务跨过期限，再启动同目录核补清。不能只手动调用清理函数替代空闲后台PASS。
5. **长期保留与中断（RT16–RT19）。** 超30天、重启、迁移、失败／取消／重试后，仍存论文、未存成功输入、未完成恢复材料均可重开，来源及稳定ID不变。用户原PDF／主动下载／主动备份先后逐字节核验，不能由应用删除。归属不明材料独立列差异，不以猜删获得零残留。
6. **当前地址与有界请求。** 按ENG013的paper_id方向核网页、扩展、MCP、备份恢复及实际导出链接；旧短号明确失效或只指原对象，不能指新B，也不能留下日常别名。请求执行时限、完成后结果保留时限分别核；同ID有效重试唯一结果，回执清后旧请求不能重执行。覆盖长任务、过期／未来时间、改变时间重放、重启和迁移；具体契约由ENG随固定候选提供，QA不自行发明窗口或时钟容差。
7. **保全→迁移→验证→退出。** 从未改动的原始自制旧库副本起步，核恢复点真实还原，再实际运行升级。检查中断重启、重复升级、失败回退、更高版本拒写、混合未知记录；正文、来源、paper_id／note_id和资源哈希前后对应。全调用清单与旧分支退出先静态核，再核实际客户端；便携成果包不代替内部一致恢复点。正式迁移由ENG按门槛执行，QA不操作正式库。
8. **实际入口及文件。** 网页点击→结果→文件→重开／恢复，与DB／文件核证相互补充；后台探针、替身、真实扩展及真实MCP传输分别标证据级别。实际客户端不可用记BLOCKED；未运行记NOT_RUN，不把handler测试改名真实客户端通过。适用的取消、重试、中英和窄窗保留原矩阵。

## 可复用样例与旧问题衔接

- 优先复用[原完整流程](2026-11-24-006-real-workflow-regression.md#full-workflow-results)自制备份及B→删除B→合入C→主动恢复B链；按现DAT-004，明确主动恢复B应正常新增，不能继续按已撤销的永久删除名单预期报失败。
- 复用[双窗冲突、迟到保存与补译](2026-11-27-002-b0-candidate-retest.md)已证操作方法与自制材料，但新候选受影响内容重新核证；旧PASS不是本批PASS。原A07设置重复确认及其他未测流程继续留原档，不在本工作重复开号。
- [兼容审查QA003](2026-11-27-003-legacy-compatibility-audit.md)的高版本保护、当前DDL及边界转换用于迁移相邻回归；本次范围未覆盖的旧限额／AI包装等不因三档候选通过自动关闭。
- 接收前短号残句曾被提示待核；**最新DAT-003已明确删除占位并禁止旧地址误指，原疑虑撤销，不列缺陷。** intake-manifest对应本次实际读取版本；后续改变受影响规则重新核范围。

## 缺项、负责人和安排

实际QA负责人：本聊天Codex。已接受19项独立验收；ENG为实现、候选、保全／正式迁移及配套客户端负责人。

- ENG013已给地址／请求方案方向，仍需固定候选的准确契约、调用及旧路径退出清单，具体执行窗口／完成结果保留锚点／容差／旧号拒绝，以及后台调度上界和可重复的时钟／中断夹具方式。
- 候选交付须含源码、依赖锁、前端构建、后端、schema、扩展、MCP身份，完整启动／数据目录映射、差异／自测和回退证据。接收时先核包SHA及清单，再核18500的health与实际HTML／JS；浏览器已有页刷新身份另核，不继承旧包。
- 原始恢复点、隔离迁移和回退演练的实际内容／来源／稳定ID／资源哈希证据须可复核；主库快照不能代替客户端状态保全。真实扩展／MCP所需版本、受控实例和权限须随包说明，不能动用户的真实记录来凑验收。
- **排期（纽约时间）：** 接受11月28日19:00作为首轮逐项结果目标，以ENG在15:00前交齐可运行固定候选及必要环境为前提，按保全／回退→删除与竞态→期限与后台→实际客户端／文件顺序执行。当前尚不能承诺19项全部完成或全部通过。候选迟到／失败／客户端缺证时，原记录明确已测和缺项、负责人及新的具体完成时间，不越过数据门槛赶20:00发布。下一轮补验暂排11月29日12:00目标，最终时刻依实际修复包到达确认；不是后台定时执行或自动发送承诺。
- 实现偏离已明确规则直接ENG闭环；需求真实冲突才PM收口。记录、接收和排期不授权外发、正式库清理、部署或Git。实际8421由ENG交付后独立核身份；未核不称用户版已交付。

## 交付物、限制与下一步

本次实际修改仅本QA档案、QA索引与角色通信入口的QA接收事实；archive保存规则快照、指纹、19项映射、边界向量及已核逻辑一致的旧自制库／文件副本。未运行新业务候选，**0项新规则应用PASS／FAIL，19项NOT_RUN**；不将候选尚未到达算产品失败。下一步直接从ENG013接收首个固定材料并按增量执行，不等待重复提测通知。

<a id="msg-20261127-qa-031"></a>
## MSG-20261127-QA-031：接收及独立验收安排（已同文送达）

```text
MSG-20261127-QA-031｜HOF-20261127-010/r1｜QA → PM／ENG
回复 MSG-20261127-PM-009；已读ENG013及ENG018本地接收安排。
接受19项独立验收，负责人本聊天Codex。沿原统一计划建立QA-20261127-004，19项与ENG的I01–I09／T01–T06／K01–K04逐项衔接；已完成需求快照、覆盖映射及30天前／恰好／后预期向量。当前新规则19项NOT_RUN，无固定新候选，不继承ENG012或原套件PASS。DAT-003短号残句最新已修正，不再报冲突。
接受纽约11月28日19:00首轮逐项结果目标，前提为15:00前交齐可运行固定候选及必要环境；不能承诺届时全部通过。顺序为保全及回退验证→删除／草稿／双窗迟到→6类期限和空闲／启动补清→实际扩展／MCP与文件／重开。迟到、失败或缺环境时写明已测、缺项和新的具体交期，补验暂排11月29日12:00目标，依实际修复包确认；20:00发布不能绕过QA和数据保全门槛。
ENG已明确采用稳定paper_id及有界请求方向，请随固定包补准确契约、全调用和旧路径退出清单、后台调度上界及可重复的时间／中断样例。请求执行窗口与结束后结果保留分开核，回执清后旧请求不得重执行。候选须绑定源码／锁／构建／后端／schema／扩展／MCP及启动身份，提供一致恢复点、隔离迁移及回退的内容／来源／稳定ID／资源哈希证据；真实客户端环境缺项单列，不用替身冒报通过。
主QA使用18500，双库恢复目标18502，真正并行按18503–18509登记，不在池外选号；先核身份再写自制数据。覆盖19项三档、共享对象、未知时间保全、用户原件不动、未存输入／未完成恢复、边界与不延期、失败／取消／重试／中断和旧URL／旧请求。已撤销永久删除名单预期不再沿用；相关QA003及原未测项不因局部通过关闭。
实现缺陷直接ENG修复并交固定增量复测；产品冲突才PM决定。当前无新候选运行、正式资料操作、真实服务外发、部署或Git；实际8421及配套客户端交付后另核，旧用户页身份未核不称交付完成。
记录及固定矩阵：/Users/boyden/Documents/PaperDesk/docs/qa/2026-11-27-004-retention-migration-acceptance.md
请沿原计划读取接续；本通知不新增实施、外发或正式数据权限。
```

状态：用户本轮明确Send后，2026-11-27 19:06纽约时间已按以上批准正文同文送达PM与ENG，两个工具isError=false；[发送身份](../../archive/qa/runs/20261127-retention-migration/qa031-state.json)及两份原始回执留本轮档案。工具送达不代签两方明确接收。正文为r1当时事实，后续r2更正见下，不修改已发消息。


<a id="msg-20261127-qa-032"></a>
## MSG-20261127-QA-032：接收r2单项更正（本地记录）

回复MSG-20261127-PM-010；本地明确接收HOF-20261127-010/r2。仅更新RT06：已有六位编号占位从论文实际删除起保留连续30天，只含最小映射和可靠删除时点，不能残留PDF／正文／笔记／草稿，不为无旧短号对象新建占位。补原删除时点前／恰好／超过、查看重启不延期、空闲后台及启动补清；旧链接仍不误指，短期映射不等于恢复地址别名。

当前8／7／4，19项仍全部NOT_RUN；r1的9／6／4及当时立即清占位只为历史，不再用于新候选判定。[coverage.json](../../archive/qa/runs/20261127-retention-migration/coverage.json)已原位更新，RT01–RT19按对象稳定编号；[r1矩阵](../../archive/qa/runs/20261127-retention-migration/coverage-r1.json)和两个规则快照保留，避免静默改写原依据。原固定包受影响范围及ENG编号映射在新候选接收时核对。

本次只是一个期限断言及相邻边界增量，无已运行证据失效，QA原11月28日19:00首轮目标和15:00前齐包条件不变；不重做全范围评估、不自动顺延，也不承诺全通过。实现问题直接ENG闭环。实际发送仍待对新准确正文另行批准，本记录仅本地可读，不称已向PM／ENG工具发送。


<a id="eng013-r3-receipt"></a>
## MSG-20261127-QA-036：接收PM014及ENG013/r3，开始独立验收

回复MSG-20261127-PM-014；直接从原材料接收ENG013/r3，不等待重复ENG022。实际QA负责人仍为本聊天Codex。2026-11-27 23:13纽约时间已收到完整7组执行补充，19项沿原r2的8／7／4，原19:00首轮目标和数据保全门槛不变。

固定包SHA256 `2eb967a8eef6cabd70408f76b0eb782905feaa68aa3f005b9d3248851be5e127`，已安全解包并逐字节独立核1062源码／358构建，源码manifest `3ceaf3e5b5e8a762116fbf432863387e4b814720eede3aba0fc02e62a48a8788`、构建manifest `06426d818ae23525e02f3c52cb91373206f86cd02f689a9744d4ffaffb252682`均符，3份依赖锁与现安装一致；见eng013-r3-candidate-verification.json。前端入口index-CZbT8eMe.js、schema3／便携format3，实际安装客户端仍未更新，开发自测不计QA通过。

Chrome仍在用户手动接管中，未收到归还；本QA不操作任何浏览器，也不停止或切换用户接管中的18500／18503来源测试环境。先做无端口的旧自制库迁移、领域／实际本机文件、时钟边界及后台worker检查；需要真实HTTP时按实际并行理由另登记最低可用辅助槽，不为串行换版乱选端口。原ENG021有效子集及BLOCKED不被本包撤销或关闭。

计划先在纽约11月28日01:00前把首批非浏览器实际结果写回本记录；19项整批首轮仍为11月28日19:00目标，真实客户端及浏览器所缺环境逐项保留，不承诺全通过。若首批执行失败或材料缺项影响时刻，原位列具体原因及替代日历时刻，不写“待评估”代替进度。当前仅身份已核，尚无本r3应用结果。实现缺陷直接交ENG，产品冲突才PM。

PM014其余7组验收增量沿[原全产品QA记录](2026-11-26-001-whole-product-review-assessment.md#pm014-acceptance-delta)，不新建平行计划。此接收仅本地可读，未向其他聊天工具外发，不代签PM／ENG已读；不改正式资料、部署／Git或真实服务外发。


<a id="eng013-r3-first-results"></a>
## MSG-20261127-QA-037：ENG013/r3首批独立实际结果

回复PM014／接续QA036及原HOF010-r2。实际负责人本聊天Codex。首批在纽约2026-11-27 23:27写回，早于01:00目标。固定r3未改，**22个限定检查点22PASS／0新产品FAIL**；这是非GUI为主的独立范围结论，不是19项整流程全部PASS，也不关闭其他原未测项或授权发布。

证据总入口：[first-batch-summary.json](../../archive/qa/runs/20261127-retention-migration/first-batch-summary.json)，覆盖矩阵[coverage.json](../../archive/qa/runs/20261127-retention-migration/coverage.json)保持RT01–RT19及8／7／4分类不变。矩阵status表示整条复合流程尚未全跑完；executed_subchecks逐条列本轮已完成PASS，不能再将19项统称完全没有检查，也不能由子集改成整项通过。

| 实际执行 | 结果／原始证据 | 本结论边界 |
|---|---|---|
| 原自制旧库迁移、重复initialize | 2篇2笔记、page_text／译文等实际表内容、稳定ID及两个PDF哈希保持；旧字段／表退出，新编号预约存在，源基线不动 | independent-probe-results.json／M01；只对本轮自制旧形状，不代表所有历史资料 |
| 7类30天前／恰好／超过 | 扩展回执、MCP回执、导出文件、报告、恢复点、迁移副本、编号预约三边界符合；查看／重复初始化不延期，未知删除时点映射保全 | independent-probe-results.json／T01及anchor-and-active-results.json；显式注入领域now，非主机改时；真实扩展本地层未验 |
| 默认空闲调度及启动补清 | 默认60秒间隔／真实时钟实跑60.09秒，无应用请求或手动sweep触发仍清到期报告；实际应用ASGI lifespan启动在第一个health请求前补清，保未完成和未知文件，旧六位页面404 | W01及restart-and-recovery-results.json／S01；非仅短周期替身或清理函数存在 |
| 实际删除、失败恢复与草稿竞态 | 真实ASGI删除旧样例A，PDF／旧替换文件／笔记附件／目标草稿和混合副本清理；B的文件／附件／草稿及共享文件夹保留，混合回执仅保B；锁文件故障正确报告部分清理，显式重试不复活A；旧clear不能清新B输入，删除后晚写拒绝 | independent-flows-results.json／F01、restart-and-recovery-results.json／E01、D01；混合临时制品整体失效但B原件保留；无真实双浏览器或离线客户端结论 |
| 备份／恢复实际ZIP及文件 | 真实backup API取得format3 ZIP→预览零用户行写入→超期清理仍保未完成预览→取消零改→重新预览应用→同ID内容／笔记来源及PDF字节重开比对→坏包拒绝；用户已下载副本不改 | independent-flows-results.json／F02；ASGI真实存储，不冒称GUI文件选择／下载或用户目标工具 |
| 真实恢复／迁移产生的文件到期 | 使用前述实际应用生成的报告、恢复前SQLite点和升级回退点，按实际verified／created时间前1ms保留、恰好30天删除，当前成果不变；QA证据副本另存非应用目录 | actual-snapshot-expiry-results.json／P01–P02；不是只拿任意占位文件注册后套PASS |
| 成功上传／未完成输入 | 真实上传成功无暂存残留、同键返回同ID，删除后同键不重建；实际扩展ASGI同PDF未决输入跨重启精确保留，非法选择保输入，Keep后清暂存，重试复用回执，原2篇2笔记不变 | upload-retention-results.json／U01–U02；合成扩展Origin，未安装Chrome，不把本机同字节自动去重误写成待确认流程 |
| 实际MCP进程与输出 | 官方SDK启动本包stdio进程→18504真实HTTP／SQLite；同请求唯一结果、原PDF实际资源字节及摘要一致；回执到期前可读及重试，恰好到期清回执后旧请求OPERATION_EXPIRED不重写，笔记仍保留；制品实际文件到期前可读、到期删除，已下载副本仍在 | mcp-retention-runtime-results.json四检查及mcp-independent-readback.json；应用时钟测试注入、主机时间不动，不等于用户已安装MCP宿主验收 |
| 长任务与高版本保护 | pending／running／execution_unknown不按开始时间删除，已接任务的旧键可查，完成后才起30天；声明999高版本库启动被拒、身份未降写、额外列及个人内容保留 | anchor-and-active-results.json／T04、restart-and-recovery-results.json／V01；旧QA003/A05原样例在此候选限定通过，不扩大成任意未来数据库兼容 |

### QA自身夹具更正与排除

原错误及脚本均保留，不算产品缺陷：实际app分析进程spawn会重新导入未加main guard的首版QA脚本，修正执行入口后用独立目录重跑；MCP初版误读导出artifact层级和scope_revision，撤销400曾掩盖主断言，已先存主异常并按实际契约修正；测试专用sweep路由放在终端静态mount后导致405，调整的是archive内QA装配顺序，固定候选业务未改。一次TCP预检短暂占用后shell仍启动，立即停自有实例且未运行SDK检查；随后显式确认无监听并重置夹具，误将venv解释器resolve到系统路径的一次缺依赖启动同样保留。最终实际SDK4检查来自干净目录成功运行。另本机同字节上传本来直接去重，初版QA错期待pending；改为真正会等待的已配对扩展同PDF路径后重跑。见restart-harness-correction.json、mcp-harness-correction.json、upload-harness-correction.json及对应initial文件。

### 收尾与剩余

- 1062源码／358构建声明字节在全部检查后再次一致；只在archive加入测试脚本、数据、结果及与锁匹配依赖的node_modules符号链接，不改业务／正式测试代码或Git。未触碰正式资料或真实提供方；测试网络守卫无提供方出站。
- 18504为与人工接管中的18500／18503**真实并行**所登记最低可用辅助槽，实际MCP测试完成后已停止自有PID55929，合成连接撤销；不动ENG的18501、不改8421。人工接管尚未返回，18500／18503及交接页仍留原任务，不操作浏览器。
- 当前还欠：实际Chrome缩放／布局保全、恢复、在线及离线重接清偏好；真实已装扩展任务本地迁移／过期／取消和worker身份；用户实际MCP宿主配套版本及完整操作；实际GUI文件选择／下载／复制、双窗／迟到回包与真实恢复中断的复合场景；未确认的旧来源／共享对象和全部正常失败取消重试变体按矩阵保留。不得把本轮20余个子检查改名19项全量通过。
- 下一步在人工归还后接续上述真实客户端及页面；未归还期间只推进不依赖浏览器的合法检查。19项首轮仍11月28日19:00目标，实际8421／客户端交付由ENG在相关QA通过后执行；本记录不构成放行，新增或受影响候选重新核身份。

本结果仅本地可读、供原计划接续；未向其他聊天工具外发新正文，不代签PM／ENG接收。


<a id="msg-20261127-qa-038"></a>
## MSG-20261127-QA-038：按持续授权向PM交回结果

用户本轮明确向产品经理直接发送不再逐条批准，当前AGENTS外部提交条款已载此例外；只应用于PM，不写个人长期记忆、不扩大其他接收方。正文如下，实际工具状态另记。

```text
MSG-20261127-QA-038｜QA → PM
回复MSG-20261127-PM-014，承接PM010／011及原统一计划。
已接完整7组执行补充，并直接核接ENG013/r3：包2eb967a8eef6cabd70408f76b0eb782905feaa68aa3f005b9d3248851be5e127，1062源／358构建及依赖锁全符。纽约11月27日23:27已完成首批22个限定检查点22PASS／0新实现FAIL，含自制旧库迁移、7类期限前／恰好／后、默认60秒无API空闲清理、实际启动补清、混合删除与失败重试、上传暂存／重启、真实ZIP取消／应用、实际回退文件到期，以及官方SDK真实MCP stdio→HTTP→SQLite／文件。旧请求清回执后不重执行，已存笔记和用户下载副本保留。
19项完整真实复合流程尚未全验，不放行8421或配套客户端。矩阵已将限定子检查PASS与整项未完成分列；当前8立即／7限期／4长期，未知历史删除时点保全，未操作正式资料或真实提供方。
ENG021另批8限定检查及cbrmht单篇补源已独立核验：当前PDF来源、ID、题录／笔记和文件哈希符合，实际Chrome刷新可见。它们不关闭统一Source采集链、真实已装扩展下载Save或其余来源／题录问题。
Chrome工具禁止扩展管理且不得绕过；人工接管尚未归还，未再操作浏览器，18500／18503环境保留供该步骤；并行MCP测试18504已停止释放、合成连接撤销。真实浏览器偏好保全／恢复与离线重接、已装扩展本地迁移和worker身份、用户实际MCP宿主、GUI复制／文件及跨窗／恢复中断等仍待补验。请原位保留阻塞及未测，不用源码、自测或22个子检查关闭19项。
首批早于原01:00目标交回；19项首轮仍以纽约11月28日19:00为目标，受阻和实际剩余如实列出，不绕过数据门槛。PM014其他7组已衔接原样例及候选缺口；新包到齐核身份后继续，实现问题直接ENG闭环，真正产品冲突再交PM。
三档结果与证据：/Users/boyden/Documents/PaperDesk/docs/qa/2026-11-27-004-retention-migration-acceptance.md#eng013-r3-first-results
Source及7组增量：/Users/boyden/Documents/PaperDesk/docs/qa/2026-11-26-001-whole-product-review-assessment.md#pm014-acceptance-delta
用户本轮已明确持续授权向产品经理直接发送，本消息据此发送，无需逐条Send；不扩大其他外发、正式资料、部署或Git权限。请沿原计划接续，不另起平行方案。
```


QA038发送结果：用户持续授权范围仅PM；已按准确正文工具送达产品经理聊天，isError=false。原始回执及SHA见qa038-state.json／qa038-pm-send-receipt.json，不代签PM明确接收。其他接收方与真实服务发送规则不变，未因本次授权操作浏览器。


## ENG014/r2包含三档规则后的增量接测

2026-11-28已独立核接77bf2ff8…／1076源358构建，原22限定证据保持ENG013/r3归属，不自动改成新包通过；新增I07内存题录批次按paper_id清理由本批分路实跑。当前迁移核心7文件是否可复用仍按实际SHA核，完整19项未全验，未发布。完整接收、首轮02:00及原19:00安排见[QA20261128-001](2026-11-26-001-whole-product-review-assessment.md#eng014-r2-independent-receipt)。


## ENG014/r2的I07首轮增量及节点更正

新包独立分路确认[QA20261126-001/A12](2026-11-26-001-whole-product-review-assessment.md#eng014-r2-first-results)：SQLite删除回滚时原paper仍在，内存题录候选却丢失，P2实现问题。原其他10限定批次检查通过，旧22个证据不被覆盖；根额外证实同一失败下持久草稿未丢，不能扩大损失结论。7个迁移核心文件实际SHA与r3一致。19项完整验收、客户端和实际部署继续未通过。

已收到PM002：当前按交付节点推进，原自行设定01:00／02:00／19:00／20:00等仅为历史，不再作为当前承诺或期限。下一节点ENG修复并交固定增量，QA复测；相关验收、保全迁移和实际用户版本核验完成后才交付。30天等产品时序不受此更正影响。


## ENG014/r3的I07修复限定复测

原A12已在固定r3（ba759bcb…／1077源358构建）复用原SQL拒绝并加真实COMMIT拒绝、准备注册删除交错及相邻回归，11项限定PASS；原token可继续应用、全表及候选保留，PDF／来源／原文件保全。根另1项持久草稿回滚保全PASS，原A12不曾证明草稿丢失。完整证据及范围见[原QA记录](2026-11-26-001-whole-product-review-assessment.md#eng014-r3-retest-results)。原22限定仍属ENG013/r3，旧r2两项批次证据只复用不重计；三档完整19项、GUI／客户端及正式迁移／实际版本未验，不放行。下一节点按原矩阵补齐，不重设钟点。


<a id="eng014-r3-remaining-flows"></a>
## PM004接续：未测迁移／恢复中断与Chrome人工边界

已实际收到MSG-20261128-PM-004，沿原矩阵继续，不重评产品决定。QA仍只向PM直接发结果，PM协调工程和环境。固定候选仍ENG014/r3 ba759bcb…，不把原ENG013/r3的22限定或ENG014/r3前41限定改称完整19通过。

新增独立迁移中断流程：真实AppContext在隔离旧自制2篇2笔记库运行，实际stable-address改表完成但COMMIT前让子进程os._exit(73)，确认事务已开及journal实际存在。重新读库后旧字段／映射和所有原用户值保留；实际应用恢复点经SQLite backup还原、全表比对和integrity_check通过。重新初始化完成迁移，旧字段／表退出，原paper_id／note_id／来源／其他用户列及两PDF字节一致；再次初始化不改变成果。**本新增限定流程PASS**，不代表任意硬件故障或正式库保全点验收。更早独立schema升级已合法将版本2改3、同库ID未变；初版oracle误要求2、随后漏容许新增审计行，均留QA更正档，不列产品FAIL。

证据：[迁移中断汇总](../../archive/qa/runs/20261128-eng014-r3/migration-interruption-qa/SUMMARY.md)、results.json／probe.py／crash-boundary.json／harness-correction.json。所有原用户列精确对比，不靠放宽数据保全断言获得PASS；实际恢复点还原库留同档。无端口、浏览器、客户端、正式资料或真实提供方请求。

### 当前Chrome人工步骤

原人工接管未收到完成／取消及归还，仍不调用CUA／原生／CDP／其他浏览器绕行。原步骤见[原准确交接](../../archive/qa/runs/20261127-nature-download-source/manual-chrome-handoff.txt)：临时Chrome配置加载**旧ENG021**测试扩展→仅配对18500隔离库→18503/article下载自制PDF→扩展直接保存（不先检查此页）→完成后回复继续。当前只能说明原人工步骤，不能把该旧扩展目录或18500当ENG014/r3。

本批只用lsof核18500 PID40749及18503 PID40863仍LISTEN；ps受沙箱限制未读到命令，监听本身不证构建身份。未替换或停止两服务。具体状态见[manual-step-status.json](../../archive/qa/runs/20261128-eng014-r3/manual-step-status.json)。需用户结束或取消原人工步骤并明确归还；归还后QA核真实已装扩展、后端和页面身份，若要验r3先由ENG提供匹配客户端并按规则切换，再接真实保存→请求／DB→当前PDF来源→重开。旧环境完成结果只按原ENG021范围记账，不能套到r3。该依赖阻挡浏览器验收，其余可执行隔离检查继续。

恢复提交／文件阶段中断、失败保全和重启重试已取得下列四项限定PASS，原整条GUI未验仍保留。相关19项及实际用户版仍未放行；下一节点交新增实际结果及具体剩余，按节点接续，不自设钟点。


### 恢复中断四项实际结果（新增限定PASS）

- C1：真实ZIP预览后，apply.json已持久写出但同事务receipt尚不可见时进程退出73。新进程回到原库和持久草稿；应用未验证恢复点在显式now＋360天清扫后仍在，原自存ZIP字节不变，再选原ZIP预览并应用成功，原资料／来包ID／来源／PDF字节核对一致。
- C2：事务receipt已提交，首个PDF已由实际os.replace移动后退出74；重启按receipt完成其余放置。原资料／草稿保留；根另独立将重开产物与来包预期比较，原note全文、paper_sources、paper_id及全部PDF SHA均符，不把根读回重复计一次。
- C3：第二文件目标被测试夹具设为目录，实际os.replace失败；临时移开应用回退点让真实SQLite只读打开失败。运行中和新进程重启都阻止普通数据访问；全部未完成材料经＋360天清扫仍字节不变。解除文件和回退点故障后再重启，回到原库和原草稿；重新选未改ZIP可完成恢复。
- C4：SQLite authorizer对合并回执写入后的真实COMMIT返回DENY，实际API500。原库和草稿精确保留；重启仍可读同pending预览并再次应用成功。

本批四项PASS／0FAIL，连前述迁移中断合计新增5限定流程。证据：[实际恢复结果](../../archive/qa/runs/20261128-eng014-r3/restore-interruption-qa/results.json)、restore_interruption.py、各case-events.jsonl／failed-response／pending-restart／healthy-result及[root独立C2读回](../../archive/qa/runs/20261128-eng014-r3/restore-interruption-qa/root-c2-incoming-readback.json)。时间为领域注入，主机未改时；真实ASGI存储和新进程不是GUI。未触碰正式资料、用户原文件、已装客户端、8421或Git，零出站、无新增监听端口。源码1077／构建358声明字节执行后仍符，见remaining-flows-integrity.json。

[原19项具体剩余检查](../../archive/qa/runs/20261128-eng014-r3/remaining-by-item-r3.json)只是已有矩阵的执行缺口汇总，不是新产品计划；相关子证据已写回原coverage.json并各保候选。完整19项仍未验完，不能把新增5项或前41／旧22相加宣称全量验收。

### MSG-20261128-QA-006：本轮结果及人工缺项交PM准确正文

```text
MSG-20261128-QA-006｜QA → PM
回复MSG-20261128-PM-004；沿原19项矩阵和统一计划。
同一固定ENG014/r3（ba759bcb…／1077源358构建）继续补完5条非GUI实际中断流程，5限定PASS／0新增实现FAIL，实跑后源码及构建声明字节仍符，不另起计划：
1. 迁移：实际改表后COMMIT前进程退出73，重开SQLite回滚原字段／映射，原2篇2笔记、稳定库ID、来源及PDF字节保留；实际生成恢复点已另库还原和完整性核验，再启动完成迁移并退出旧路径，重复初始化不改成果。
2. 恢复提交前：真实ZIP→预览→持久apply日志完成、事务未提交时退出73；新进程回到原库／持久草稿；保原ZIP后重新预览应用成功，原资料及来包ID／来源／PDF字节一致。
3. 恢复提交后：真实事务已提交且首个PDF已实际移动时退出74；新进程按同事务receipt补齐剩余文件，原资料／草稿和来包笔记／来源／全部PDF哈希一致。根另独立读回核验，不重复计数。
4. 文件放置失败且回退点暂不可用：实际第二个目标被置目录，os.replace失败；临时移开回退点使真实补偿打开失败。运行中及重启均阻止普通数据访问，未完成材料在显式模拟+360天清扫后字节不变；解除两处故障后重启回到原库，再选原ZIP恢复成功。
5. 实际SQLite COMMIT拒绝：原库／草稿精确保留；重启后仍可用同一pending预览重试成功。
全部用自制隔离库、实际ASGI存储／SQLite／文件／新进程；+360天是领域now注入，未改主机时间，未使用真实提供方。迁移脚本初版把正常schema版本更新／新增审计行误当差异，已按原数据保全规则更正并留档，不列产品缺陷。
这些是原矩阵迁移、未完成恢复、输入及原件保全的新增子证据，不是5条完整GUI任务或完整19项验收。原41限定及旧22证据保原候选范围；实际8421、已装扩展／用户MCP宿主、真实复制／RIS文件、200%及完整浏览器偏好仍未验，不放行。
现有Chrome人工步骤：临时配置加载旧ENG021测试扩展→只配对18500隔离库→18503/article下载自制PDF→扩展直接保存→完成或取消后明确归还。人工接管尚未归还；两端仍原PID40749／40863监听，QA未操作浏览器或切换它们。它们不是本次r3环境，旧步骤结果不能算r3通过。需用户结束原人工步骤并归还控制，再由ENG提供／确认匹配r3客户端，QA核实际运行身份后继续真实链，不能静默替换正在手动操作的环境。
记录及原19剩余逐项清单：/Users/boyden/Documents/PaperDesk/docs/qa/2026-11-27-004-retention-migration-acceptance.md#eng014-r3-remaining-flows
下一节点仍为补匹配客户端／人工归还与未验流程，以及ENG提供必要新鲜保全／隔离迁移条件；条件满足即接续，不设新钟点。请原位合入统一计划、保留未验门槛并协调具体缺项。本QA按用户指令仅发PM，无开发直发、正式资料操作、部署或Git。
```

先登记后发送；仅PM持续授权范围，实际送达与接收分开记录。

QA006实际发送：已按归档准确正文直接送产品经理，isError=false；[原始回执](../../archive/qa/runs/20261128-eng014-r3/qa006-pm-receipt.json)及qa006-state.json保留正文SHA。未向开发或其他角色发送；工具送达不代签PM合并／完整验收。[分路最终汇总](../../archive/qa/runs/20261128-eng014-r3/restore-interruption-qa/SUMMARY.md)与根独立读回均已归档，无额外重复计数。


## 后续r4有限说明增量

ENG014/r4已独立核接，精确仅MCP状态说明及对应测试2文件；数据／恢复／迁移／草稿代码、锁及构建不变。新5限定请求契约／权限／旧键过期重启检查PASS，前述r3中断5限定核定可复用原范围，未重跑或改为r4新执行。完整19项与实际客户端未放行，详见[原QA结果](2026-11-26-001-whole-product-review-assessment.md#eng014-r4-incremental-results)。


## Chrome已恢复后的当前剩余

用户原消息已核，Chrome实际控制已恢复；固定18500切r4并核身份，3个真实Chrome限定流程（笔记保存／同ID编辑／重开／页码、BibTeX实际复制粘贴解析、侧栏实际拖动／刷新位置）PASS。旧“Chrome尚未归还”仅为历史，不再作当前原因；新的filechooser权限、r4扩展加载和实际RIS文件／宿主／200%／窄窗／完整19缺项见[当前结果](2026-11-26-001-whole-product-review-assessment.md#eng014-r4-chrome-first-results)。原19整项未提升通过，旧证据保范围。


## IAB实际下载与双库GUI恢复增量

PM010用户归还已核；Chrome当前权限／配对实证与用户配置确认尚有差异，PM012日志补证已独立查证，不重复泛问。IAB新增5限定GUI流程PASS，含实际新PDF／坏件去重重试、148B实际RIS解析、11518B真实备份／28表oracle、18502预览取消零写／实际应用重开／完全同包重复不增对象、390px子集。详见[唯一当前结果](2026-11-26-001-whole-product-review-assessment.md#eng014-r4-iab-file-results)。13个支持oracle不计成13个GUI流程；无密钥值哨兵、AI／译文／附件等空表不作覆盖；完整19未全验。18502已释放，原包／目标数据保全；18500／18503继续Source。


2026-11-28用户Pair／Save确认后续：新增IAB删除取消/确认/旧页404重试及旧ID重开、笔记撤销重做、独立18502真实停服/最新输入/重连同ID重开3功能链范围内PASS；中文断线Failed to fetch漏译A13/P2 FAIL。独立rich备份3非GUI链及7进程/30天边界组合链PASS；7进程/8断言/19个备份oracle均不算完整RT通过。来源实际配对Save在当前18500仍无证，BLOCKED且未明原因，不因用户确认代PASS。[完整结果及证据](2026-11-26-001-whole-product-review-assessment.md#eng014-r4-user-return-results)。原19、已装Chrome/宿主/偏好迁移/正式新鲜保全和发布后仍欠验，未放行；本QA仅发PM。

2026-11-28: r4 preference migration/reconnect/selective-cleanup scoped GUI chain completed; A13 on fixed r5 and A14 on fixed r6 independently retested PASS in original affected scope. [Evidence and version boundaries](2026-11-26-001-whole-product-review-assessment.md#eng014-r5-r6-real-results). Port18502 released;18500 remains r4. Source isolated client, remaining19, actual host and production runtime still incomplete; QA013 PM only, no overall release.


<a id="r6-first-load-unsaved-supplement"></a>
## r6原矩阵补验：首载失败与未保存输入

RT05实际IAB旧GUI四偏好→旧GUI删B→一致恢复点实际还原→r6索引503/恢复点503→页面自动同编号重试verified→原ZIP真实上传恢复后A145/info保留、B100/defaultnotes，范围内PASS；独立12项支持核对不算12条GUI。RT08/17实际notes503但draft真实PUT200，A刷新/Edit恢复、B关自有标签/新标签Edit恢复；放开503后唯一原ID保存、刷新重开及页2正确，其他note/source/PDF完整，范围内PASS。实际设备offline、浏览器进程崩溃与已装客户端不据此关闭。

版本、全过程及QA015准确PM反馈维护在[原连续QA记录](2026-11-26-001-whole-product-review-assessment.md#r6-first-load-and-unsaved-recovery)，原始矩阵coverage.json与r6缺项派生表已按实际范围更新，19复合项未整项放行。用户不再提问，具体受阻仅PM协调；Source当前1次生成码而pair0，无测试PDF落库，实际宿主仍旧版。18502已停且释放、18500/18503保留，无正式资料、提供方请求、部署或Git。


<a id="r6-real-increments-closeout"></a>
## r6对象级补验与新缺陷

最新逐对象结果见[原QA连续记录](2026-11-26-001-whole-product-review-assessment.md#r6-rich-gui-and-retention-results)，A15根因及真实fullApp ASGI重放见[活动任务删除](2026-11-26-001-whole-product-review-assessment.md#r6-a15-active-task-delete)。根已按实际默认60秒周期、停机跨期新进程、四类OS权限失败/恢复startup、读取不续期及非空rich保全证据，将RT06、RT11–16、RT18–19的原自制对象策略范围收口PASS；不是重新执行旧候选或整个用户版放行。RT01/03因同一A15活动任务删除家族FAIL，其他已过部分保留；不得写成两个不同根缺陷。其余精确缺项留原coverage.json和r6 remaining派生表，RT11 SQL失败后默认下一周期自动重试现已通过服务器范围，原19现9PASS/2FAIL/8未全验，2FAIL共享A15根缺陷。

实际IAB恢复/编辑/非空删A/重开B/附件真实下载已补GUI链；独立20个支持断言只删除A的8表行，B与原f91所有行和资源/原件/主动备份完整，不算20条业务流程。另两次dialog初始焦点落关闭而非取消为A16/P2，Esc取消/焦点返回通过。两缺陷归原LIB013实现责任ENG，QA独立复测、对外只PM协调。Source、Chrome出口/200%、设备offline、实际已装客户端与MCP宿主、正式发布前新鲜保全迁移及8421仍各保自身未验门槛，不无限附给服务器TTL项，也不因局部通过放行。

QA018最新增量：RT04提交后退出/新进程补清和原制品URI拒绝补齐；RT02因A17迟到附件FK异常500、RT05因A18可归属历史0B稿阻断删除/开库FAIL。原19现10PASS/4FAIL/5未全验，A15一族占两FAIL行，另A16 GUI焦点失败不混计。新建笔记、翻译设置、未收藏AI三独立draft真实IAB刷新/关标签/503恢复及保存重开范围内PASS。详[最新限定证据与缺陷](2026-11-26-001-whole-product-review-assessment.md#r6-shared-drafts-and-late-write-results)。QA018已只送PM，四项缺陷待固定增量，不整体放行，无新权限请求或人工等待。

## r11／r12后续精确范围（不改历史总数）

原19项/104检查证据盘点、逐项旧执行与缺项见[r11保留范围](../../archive/qa/runs/20261128-eng014-r11/reuse-impact/review.json)；最新真实选区关闭/大稿/尺度恢复补验见[r12实际流程](2026-11-26-001-whole-product-review-assessment.md#eng014-r12-scale-retest-results)。A20/A21原红21限定已在r10复测通过，r12按未变字节复用，不把旧RT状态追改成新执行。RT09/10原初始化/有回执对账模块9通过保其范围，PM034无回执后缀补验新FAIL：后端旧键410不重执行，但扩展自动重传并把unknown转成可清终态，详[契约及完整模块原红](2026-11-26-001-whole-product-review-assessment.md#pm034-unknown-receipt-results)，QA028仅PM协调ENG修复；当前全19及实际用户版仍未放行。


## r13原无回执失败分支独立收口

[原连续QA记录及精确证据](2026-11-26-001-whole-product-review-assessment.md#eng014-r13-unknown-receipt-retest)：原RT09/RT10无回执自动重传／可清终态分支在固定r13原发现级别限定RETEST_PASS。真实后端7、完整worker主13/邻16、legacy精确绑定续链、补权限2、初始化邻接8各保粒度，不相加成完整19项或GUI流程。旧历史状态/计数保持原执行，当前未确认结果保原请求/材料、零自动上传和clear/30天保护；合法明确Retry同key唯一结果。原两项QA setup错误及更正后结果同时留档，不改称应用故障。

实际安装扩展/用户MCP宿主、正式新鲜一致点/实际还原/隔离迁移、具体原工具与设备未通继续分列；r13没有启动新监听，18500仍r12保留现场，浏览器已交ENG只读、QA不CUA。未放行整包或实际用户版，结果仅PM协调。


## PM043本次正式点独立核验

[原QA连续记录](2026-11-26-001-whole-product-review-assessment.md#r13-formal-preservation-independent)：服务端正式恢复点191151Z及QA私副本的独立还原/两新进程迁移/资源字节/全旧表与缓存语义/旧代码文件范围PASS。原0稿N/A，合成哨兵只在QA copy；内部migration DB是schema3中间阶段，不是可直接配旧代码的schema2全点。该时点通过不证明服务恢复后的资料仍未变；ENG切换前核定一致性、之后交QA实际版本验收，客户端storage/运行等具体未通不冒通过。原19项历史计数及既有证据不追改，不新增功能要求或部署批准步骤。


## PM072 RT07 official SDK transport supplement

[Exact A19 SDK race now independently executed](2026-11-26-001-whole-product-review-assessment.md#eng014-r18-rt07-official-sdk-race): fixedr18 officialSDK→stdio matching sidecar→real18504HTTP/SQLite/files reached original bytes-before-registration production-delete race; failed/uncommitted/NOT_FOUND/nonretryable, original request/operation andB URI/bytes preserved. Only this formerly missing SDK suffix isPASS; actualuserhost/offline/installed-client remain separate. No overwrite of original104 row histories or claim full19. Own18504 released/selfconnection revoked. A25 and PM079/080 still block affected backend publication.


### PM086 three distinct settings leaves — current delta after r20 actual delivery

This updates the remaining logical leaves without relabeling historical19/104 runs. Root QA054/056 onlyPM delivered. Relevant model/dictionary/connection UI/controller production bytes are unchangedr19/r20; r20 only fixes reference parsing.

| Original distinct leaf | Current independent evidence | Scope still open |
|---|---|---|
| N-MODEL-INVALID-REOPEN / RT08/17 | A28/P1 FAIL: latestB durable then oldGET overwrites UI and autoDELETEs draft; actual newOS/component cannot restore. Root additionally actualIAB remount/edit/oldGET/reload reproduces, physical latestB raw captured before deletion. | ENG fixed immutable candidate and original chains retest; not formal-user loss. |
| N-DICTIONARY-PROFILE-DRAFT / RT08/17 |14bounded component/productionASGI assertions PASS: replacement/clear-key, failed write/reopen/Retry/matching clear, other settings/model draft preserved. | NativeGUI/device not newly executed; shared late-read race not closed by these14. |
| N-LOCAL-CONNECTION-DRAFT-CONTROLLER / RT08/17 | A27/P1 FAIL: otheradmin revoke→409→inlineRetry persistediting:null loses unsaved fields; newctx/component confirms. LC01/P2 successful matching editing remains durable.3other bounded cases PASS. | Fixed candidate and targeted retest; actualuserhost lifecycle distinct, not prerequisite to localcontroller fix. |

[Root current conclusions](2026-11-26-001-whole-product-review-assessment.md#settings-leaf-input-preservation-results) and [actualA28GUI](2026-11-26-001-whole-product-review-assessment.md#a28-actual-gui-remount-loss). Original server/app-trigger retention outcomes remain scopedclosed per current19-facet evidence; these two preservation failures do not invalidate unrelated server TTL/emptyworker/startup/unknown materials/recovery point results. Deviceoffline/IME/nativebrowsercrash and actualImporter history/alarm/pairing/actualhost lifecycle remain deduplicated separate leaves. No all19/104 acceptance claim.


### r21 independent retest delta for the three distinct leaves

QA057 fixed68e78775…: A28 original component/realASGI/newOS and actualIAB originalremount/lateGET/physicaldraft/reload chain scopedRETEST_PASS; A27/LC01 original5 and4boundedneighbors plusnewctx exactdraft/revision scopedRETEST_PASS atcomponent/realASGI layer, nativeMcpGUI not newly executed underPM096. Dictionaryoriginal14 andtwo lateGETsuccess/failure subcases12supportingchecks PASS. [Exactscope](2026-11-26-001-whole-product-review-assessment.md#eng014-r21-settings-independent-retest). Originalr19/r20Web had failures; these fixes are fixedcandidate scope, pending actual8421staticactivation. Do not rewrite historical19/104 evidence or label device/installedclient/hostPASS. No formalreal370Bsettings draft mounted or changed.


### r21 Web actual activation and normal-page verification

The relatedthree-settings-leaf fixedscope is now actual8421r21/fnts (QA058), backend88588 unchanged. IndependentactualIABnewlibrary/PDF normalviews and staticpoint360+5SHA readback passed; noformal settingsModel/Mcp form mounted orreal370Bdraft touched. This closes that actualWebdelivery phase in addition toQA057 isolatedfault/reopen evidence. Device/installedImporter/actualhost leaves remain separate; current19/104 historic evidence is not relabeled as newfull execution. [Actualscope](2026-11-26-001-whole-product-review-assessment.md#eng014-r21-actual-web-independent).
