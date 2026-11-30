# QA-20261127-003：废弃设计兼容与迁移退出审查

- 日期／角色：2026-11-27，America/New_York；本聊天独立QA，兼做源码及数据模型审查，未实施业务修复。
- 用户目标：检查是否仍强行兼容已抛弃的设计，而未将旧资料迁移到唯一当前模型。
- 依据：[PD-DAT-009](../PRODUCT_PROMPT.md)、[当前协议统一§1／3](../architecture/05-protocol-and-git.md)、AGENTS迁移优先规则；按[问题分流](../COMMUNICATION.md#qa-issue-routing)，明确规范未落实的项归ENG，不重新交PM决定是否应迁移。
- 结论：**确认5处兼容／迁移残留，另确认1处高版本库保护缺陷**；按四组修复较合适，不是六个独立产品功能失败。A01／A02／A04与产品此前静态审查去重，A03／A05／A06补充证据或发现。未修复、未全面验收。
- 版本：混合工作区HEAD `c852e6394e5192a934890e549f9e56a937922ca6`，302个后端／前端／扩展／MCP源码文件冻结；manifest SHA256 `aec9cf004d066e71f83822681d066deebb7a76eee40f8b132ed8cbaf820b4589`。收尾302文件与冻结版本一致。仅源码及自制隔离库结论，不代表用户服务的实际发布包和正式库均存在同样记录。
- 原始证据：`archive/qa/runs/20261127-compatibility-audit/`；无第三方请求、正式资料读写、部署、Git暂存／提交或业务／测试代码修改。

## 检查方式与覆盖

先查旧M0–M6评估、当前协议及本日产品迁移审查，再对实际生产源码的调用和写入边界查证。扫描backend、web/src、MCP根适配器、extension；排除供应商依赖、构建产物和历史archive，不按legacy／fallback名字直接报问题。完整冻结清单见source-manifest.json。

实际调用冻结业务模块：AppContext.initialize／get_settings、translation_char_limit、paper_notes、restore._convert_legacy／_source／_check_archive，以及前端纯函数answerFooter。全部使用自制文本、全新临时SQLite和ZIP；不启动HTTP服务，不模拟浏览器验收。probe.py拒绝出站TCP，记录0次尝试。每个探针通过表示“成功证实下述行为”，不表示缺陷已修复。

| 检查 | 实际结果／证据级别 | 原始证据 |
|---|---|---|
| 旧字符限额读取 | 真实get_settings及预算函数；磁盘context_chars未迁移，运行得到legacy_context_chars=5000，未知窗口时返回5000，无旧键则24000 | probe-results.json / legacy_budget |
| 旧AI笔记正文 | 真实paper_notes连续读两次；个人正文是QA原回答，但库存content仍为完整旧包装 | probe-results.json / ai_wrapper_read |
| 旧AI页脚 | Node执行冻结answerFooter；新旧两个格式都被运行解析，旧输入不变 | footer-probe-results.json |
| 新库建表 | 全新库真实initialize的SQL trace，执行35条ALTER TABLE，含两张任务笔记表rename／copy／drop | fresh-start.sql、probe-results.json / fresh_schema |
| 高版本主库 | 自制当前形状库身份及user_version均设999，再真实initialize，启动成功，身份降写2、user_version仍999 | probe-results.json / higher_version_startup |
| v1边界转换 | 自制v1包走真实_convert_legacy，输出format_version=2，_source(current=True)接受，但旧字段／旧作者串／空片段保留 | probe-results.json / v1_boundary_conversion；run-02/conversion/原包及转换包 |
| 高版本备份对照 | format_version=999在清单边界被明确拒绝，未打开占位数据库 | future-backup-probe.json；此保护不能代替主库启动保护 |

## 发现与处理建议

### A01：废弃字符预算改名后仍作为运行回退（P2，ENG）

依据与位置：`app/backend/context.py:158`每次读取将context_chars改名到内存legacy_context_chars，没有一次性设置升级；`app/backend/translation/budget.py:225`在未知窗口分支仍读旧键，否则用旧24000默认。正式调用包括`translation/plans.py:113`的模型页／全文分段、同文件165的选区校验、`translation/jobs.py:235`的本机分段。旧参数不参与AI问答预算，不应扩大为全部AI仍使用旧限制；本机分段另有2200上限，也不能宣称每个旧值都会改变本机分段。

探针同一未知模型／窗口，旧值5000与无旧键24000得到不同限额；磁盘旧键保持，证明不是已完成迁移。后续请求可能因其他窗口校验拒绝，本次没有证明模型已经接收或丢失文本。

建议：将需要保全的旧设置在升级边界明确转换／报告，当前分段只用当前规则；无法等价转换的旧字符数保留原始恢复依据，不能直接冒充token窗口。删除正常请求中的旧键读取及旧默认回退后，核完整文本、分段、配置与失败恢复。

### A02：旧AI笔记正文每次读取拆包装，未一次迁移（P2，ENG）

位置：`app/backend/notes/ai_results.py:73`识别两种系统包装前后缀；`app/backend/notes/service.py:557`在实际笔记列表读路径逐条调用，返回raw content与personal_content。新保存正文已经分层，但旧正文仍靠运行解析；前端编辑和导出依赖投影继续处理两种正文语义。

真实隔离列表读证实投影得到原回答，DB仍原包装。现解析有严格来源后缀约束，本次未证内容损坏，不按用户任意“来源”标题猜拆。

建议：以ai_note_sources可靠关联作一次性迁移，只拆可精确确认的系统包装，保同ID、原正文副本和可靠来源；用户改写／无法确认内容整体保留为当前正文并标未知。正常读取消旧包装识别，核编辑、导出、恢复及并发，不通过删除来源解决。

### A03：前端仍实时解析旧AI回答页脚（P2，ENG）

位置：`app/web/src/shared/aiAnswerFooterModel.js:15`的OLD_FOOTER及86–91分支、压缩说明的两代文本识别；`app/web/src/reader/ReaderPage.jsx`正常AI消息渲染及`reader/AiChatMessage.jsx:31`编辑初始化均调用。旧“回答模型／依据范围”与新“回答依据”同时运行，非仅离线导入器。Node探针实际把旧格式拆成正文与model／scope，输入仍旧格式。

建议：与A02同组，但注意它们分别是chats回答和notes正文。启动／导入边界将可严格识别的系统元信息转为当前字段；前端只消费当前结果，不依赖中文标识猜旧格式。未知或与用户正文无法可靠区分的尾部完整保留、来源标未知，保引用与不可验证标记。该项不能通过将旧页脚替换成另一串新页脚就宣称结构已统一。

### A04：全新库先建旧DDL，再依赖旧升级链变当前结构（P2，ENG）

位置：`app/backend/context.py:88`先建缺后续字段的papers／notes；`app/backend/storage/schema.py:12`逐列补，43起先建无result_id的两表，再72起重建。全新自制库首次启动真实执行35条ALTER，包含translation_task_notes及members两表rename重建。

这是新库与迁移耦合、旧代码不能退出的问题；本次未测启动耗时，不能用35条ALTER推导“打开慢”。旧库升级本身有必要，不能直接删除ALTER导致新库缺列。

建议：唯一当前DDL直接建新库；已知旧库通过有版本身份、恢复点和事务的升级器转换。比较空新库／各受支持旧库迁移后的schema、约束、索引及数据，验证后让当前初始化不再依赖旧DDL与逐列猜结构。与A05同批处理。

### A05：高版本主库未拒绝启动，版本身份被降写（P1，ENG；版本保护缺陷）

位置：`app/backend/storage/library_identity.py:7–11`每次migrate无条件UPDATE schema_version=2；`context.initialize`调用前未按更高版本阻止写入。

复现：在自制、当前形状的完整库中将library_identity.schema_version及PRAGMA user_version设为999，再initialize，成功启动；前者变2、后者仍999，笔记未变。这只证明高版本声明未被拒绝及身份被重写；不冒称已在真实未来schema上破坏数据。备份清单高版本拒绝已单独实测有效，不能套用为主库也受保护。

建议：任何DDL和版本写入前检查现有身份；更高／不支持版本停止写入并给明确升级指引，不能先改身份再检查。迁移成功才提交当前版本，统一主库与便携包版本的职责和验证方式；补高版本拒写、升级中断回滚、重复升级及当前库幂等证据。

### A06：v1包边界转换并未完成规范化，v2仍允许旧结构（P1，ENG）

位置：`app/backend/settings/restore.py:147`的_convert_legacy调用`settings/portable.py:58`；后者委托`storage/portable_database.py:9`复制来源建表SQL及行，而不是创建唯一当前结构。portable.COLUMNS仍允许papers.folder_id；_merge及_field_differences继续以legacy作者解析和旧文件夹分支消费输入。

复现：合成v1包内一篇paper含旧folder_id、作者“QA One; QA Two”、有quote／rects而segments为空的笔记。转换包的manifest为format2，current=True校验通过，但folder_id仍在、作者仍旧字符串、paper_folders仍0、segments仍空。证明边界已标“当前”而未完成领域转换；本次未执行最终apply，不能说最终恢复一定丢归属或丢作者，当前merge正是继续兜底的路径。

建议：保原包与来源绑定，将受支持旧包在一次转换中创建当前DDL并按领域转换作者、归属、来源等；当前包严格校验当前形状，预览／合并仅接收当前模型。已无法可靠转换的内容原样进入当前字段并报告，不猜作者或坐标。然后从通用current merge移除旧列／字符串识别；合法新包与旧包转换结果走相同流程，补原包保全、幂等、冲突及失败零写入。

## 排除项与未确认项

- 文件夹旧双写已退出：当前资料PATCH明确拒绝folder_id，前端正式编辑用folder_ids，当前归属读paper_folders；旧schema_upgrades有恢复点和删列。不能把11月19日未实施评估当今天仍未实施。
- 独立starred旧收藏已经有一次性删除升级和当前接口拒绝／移除路径；未发现应重新保留收藏的依据，不列为新增残留。
- MCP旧翻译任务在启动migrate中转入唯一remote_tasks后DROP旧两表；未看到网页／MCP同时运行两套旧任务队列，迁移器本身不等于强行兼容。MCP官方SDK的协议协商、HTTP错误码归类也不是本产品旧业务协议。
- 旧备份、ReadPaper、供应商协议／浏览器能力适配本身有效；问题在A06转换未归一，不主张停止支持旧资料导入。
- UUID与短号书签、替换PDF后的失效锚点、自由笔记／绘图／跨页片段是现行有效身份与数据语义，不能按旧字样删除。
- note.page／quote／rects与segments在多入口有回退，且当前写入也会生成部分字段；涉及单页索引、绘图、截图及跨页来源。此次仅列模型收敛后续核查，不凭分支断言整个旧字段都可删，不算第七项已确认发现。
- budget中的LEGACY_MODEL用于保既有配置有效值：应随设置迁移核如何物化，不能用新默认覆盖用户旧服务；本次未单列为功能缺陷。
- translation.service.upgrade_copy只发现定义及测试调用，正式接线需结合F13进一步核证；不据关键词单列已确认的新问题。

## 建议安排及验收

1. **版本与初始化（A05＋A04）：** 先补高版本拒写，统一当前DDL和受支持升级。更高版本检查必须先于任何schema身份修改。
2. **旧包转换（A06）：** 真正转为当前结构再做预览／合并，去掉current路径对旧列的依赖；复用真实旧包、合法v2、坏包及恢复样例。
3. **AI资料分层（A02＋A03）：** 同次设计覆盖回答与笔记两表，但分别验证；可靠匹配才拆，无法确认保全，核原文／来源／ID／导出／编辑。
4. **设置与预算（A01）：** 明确旧有效配置到当前分段规则的转换与报告，去掉运行读取和旧默认；不能把旧字符数直接写成token窗口。

六项均有明确迁移原则可依；实现方案交ENG落实，若发现具体条款冲突再按分流交PM。当前仅审查建议，未授权本轮执行正式库迁移、代码修复或发布；未发送跨角色工具消息。新ENG014 F08–F10候选已收到通知，属原独立复测任务，另沿QA002核身份接收，不混作本审查已验。

## 本人修改、命令与边界

本人只新增本记录、QA索引条目，以及被忽略的快照／探针／合成库证据。执行rg调用追踪、冻结后端探针、Node纯函数探针及源码哈希收尾核对；未运行浏览器、整套自动回归或正式资料盘点，不称全产品无其他兼容项。

初次探针误把旧ZIP命名backup.zip，但被调用的内部转换器要求上层预处理后的original.zip，因此在转换前FileNotFound；此为QA夹具错误。保留首次自制目录，修正后用独立run-02及正确original.zip成功取得全部结果，未据初次异常报产品导入失败。脚本与输出均在证据目录；正式资料未接触，无恢复操作需求。


## ENG013/r3相邻复测：A05原声明高版本样例

2026-11-27，独立QA以固定2eb967a8…候选复测原A05的自制声明高版本场景，并加一列未来字段；启动RuntimeError拒绝，library_identity与PRAGMA版本999未降写、额外字段及个人正文保持。[QA004／QA037](2026-11-27-004-retention-migration-acceptance.md#eng013-r3-first-results)、restart-and-recovery-results.json／V01留实际证据。**原A05最短复现在此候选限定复测通过，尚未实际部署**；不代表任意未来数据库或所有升级前写入边界已全验。A01–A04／A06及原其他未测项不因本例通过关闭，原审查快照和初始FAIL事实保留。
