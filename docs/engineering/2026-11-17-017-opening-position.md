# ENG-20261117-017：30天打开位置与真实阅读保存

- 来源：用户要求持续落实最新产品需求；新[PM-016 / HOF-20261117-010/r3](../product/2026-11-17-016-opening-position.md#hof-20261117-010-r3)到达，已阅读全文并明确接收打开策略、迁移派生纠正、保存入口审查与固定候选。
- 当前实现只迭代唯一最新协议。服务端统一时钟判定30×24小时、显式来源优先、超时从头并保留续读；初始化/等待/关提示/元数据不造新阅读时间。
- 分工：纯服务器策略及边界测试；后端读取/保存协议与迁移源值/dryrun；PDF真实阅读事件；根前端集成与共同候选。本机原始证据放 `archive/engineering/ENG-20261117-017/`，工程记录本文件持续更新。
- 正式旧库的纠正不在本次交接自动授权内：先做只读影响清单/独立样例，后续真实本地阅读和无法判定项都保留；不自动改正式库、运行迁移或外发。
- 建档时实施中；本批与ENG-016共同冻结/回归/本机更新，不将前批PASS套作新候选验收。

## 实施结果

- opening_position.py只用调用方提供的一次服务端now判定30×24小时。显式页/可靠来源优先；恰好30天恢复，超过从1/0打开并保留旧位续读；无位置从头，有位置无时间或未来时间可解释回退。一打开只判一次，不在会话中到期跳页。
- GET单篇论文每次取得opening_position快照，即便库缓存热；不把打开计划回写为已存page。PdfDocument只用该快照初始化，续读目标固定。关闭提示、布局、缩放、ready、等候及心跳不造位置或阅读时间。
- 唯一写入POST /api/papers/{id}/reading-position校验实际PDF位置及scroll/navigate/selection/annotation/resume；服务端记录时间、真实几何进度、known/evidence，保留已读状态，不改题录updated。普通PATCH拒绝阅读位置/时钟字段，状态改已读不再推100%；旧路径删除，没有兼容双写。
- PDF原生活动与页面渲染分开：可信滚动/单指移动/平移、导航、选文/标注才建立dirty；保存时读实际视口，不能使用触发前旧坐标或补造第1页。串行写，待保存退出等待，失败保留待存位置并提供重试/仍然离开/继续阅读；pagehide仅待存时尽力提交。调度按停稳500ms、连续最长5秒核对。打开时unread→reading是状态CAS，与阅读时钟/位置明确分离。
- ReadPaper源进度缺失、显式0、实际百分比独立；已读不能补造100%。仅真实百分比按页累计高度估位并标近似，无证据不更新本地已有位置；重复迁移不覆盖后续本地记录。恢复原有完整行的回归曾发现无意义UPDATE，现已修复并保留失败证据。

## 只读影响清单与给产品经理的纠正方案

正式库1184篇只读审查：9篇位置须核对（7篇legacy_derived_needs_review、2篇legacy_source_needs_review），603篇无已记录位置；SQLite integrity_check=ok、connection_changes=0、applied=false。完整逐项清单仅存本机archive/engineering/ENG-20261117-017/live-reading-review-final.json，不在普通文档复制论文内容。

本批不自动纠正这9篇：旧心跳时间不能证明后续真正阅读，也不能简单认定源0永远胜过本地。建议PM确认后走单独修复：保全快照→逐项比较源进度/本地实际evidence→仅明确旧派生项修正known标志或按可靠源重新估位→不动后续pdf:*位置→无法区分项继续标待核对→事务应用与前后指纹/回退验证。无证据的603篇不能当作603个错误批量清零。当前打开策略已保守识别有疑问的旧派生项，不回写原位置。

## 已应用的本机升级与数据保全

本批较早固定候选20261117-192332-341053-full：424 Python/210 JS、assets/build全部通过，snapshot_consistent/source_unchanged_during_run=true。升级前正常停服务，使用SQLite backup保存archive/engineering/ENG-20261117-017/final-delivery/before-runtime-update.sqlite3；原论文1184、笔记4026、原来源1184、转换台账1184各表旧字段全量指纹前后相同；只加read_position_known/read_position_evidence两列，没有执行旧位置纠正。完整备份、指纹及实际HTTP核对在同目录；后续用户真实阅读可合法改变指纹，不把升级时结论延伸成永不变化。

如需回退正式库，先停服务、另备当前数据库及WAL，再用SQLite backup恢复该快照，检查完整性后用匹配的候选源码/依赖启动；不要直接覆盖运行中的数据库。快照之后的用户写入会被回退，实际恢复不在本批执行。旧协议已移除，不能只切旧前端而保留新后端。

## 验证限制

62个纯策略边界样例及API/迁移/事件/串行保存回归覆盖独立时钟、跨时区、30天边界、显式目标、未知/未来时间、源0/缺失/100、后续真实位置和只读GET。旧QA191835运行的动态时钟比较/子进程路径/恢复全行失败均保留于本机；只比较稳定持久字段、以sys.executable执行样例并修正无意义更新后再全量验证，不删失败记录。浏览器CUA超时，冷热开页/续读按钮真实操作、设备滚动/标签切换矩阵NOT_RUN。正式数据无试写、无真实翻译/远程请求。最后候选身份见下方共同交付，不将此前424/210套到新布局。

## 最终共同候选与本机运行（PM-014/r6、PM-015/r2、PM-016/r3）

固定运行 `20261117-194811-158241-full`：**437 Python、244 JavaScript、assets和build全部PASS**，snapshot_consistent/source_unchanged_during_run均true。478个源码/依赖/资源文件的SHA256清单、真实source.zip及run.py额外指纹，连同逐项日志/XML，保存于本机archive/engineering/ENG-20261117-015/r6-delivery/；本批三个工程号共用这一候选，不复制另造版本。此前311/153、424/210仅代表各自历史候选。

本机8421正常停启后PID72545，主JS `index-DjgyyIQT.js`，CSS `index-yG0ksa9T.css`。实际HTTP首页/设置HTML与dist逐字节相同，五个脚本/CSS资源哈希一致，源码仍匹配QA清单；GET设置、1184来源只读报告、仅7天指标及单篇打开策略/显式第3页检查通过。live-verification.json记录实际运行身份，不把构建成功当作页面已经加载新版本。已有标签未强刷，先保留草稿再刷新。

本次正常停服务后再次SQLite backup保存同目录before-runtime-update.sqlite3及before-data-fingerprints.json。启动并执行只读核验后，papers1184、notes4026、readpaper_sources1184、readpaper_migrations1184、translations47、translation_batches47、两张task-note表0，各表全部现有字段指纹前后完全相同；integrity_check=ok、foreign_key_check=0。没有正式库试写/旧位置批量纠正/真实服务请求。备份恢复方法同ENG-017，恢复会回退备份之后的用户写入。

手册10源页106链接/10生成页310链接、源/产物身份检查通过；架构6页90处链接/锚点检查通过。工程记录、当前状态与角色通信队列同步；需求本身仍只在PRODUCT_PROMPT维护。本次是开发自测及本机候选更新，浏览器CUA10秒超时，鼠标/键盘/剪贴板/窄窗/200%/完整保存主线、真实硬件及真实服务均NOT_RUN；独立QA、PM复核和可执行发布门槛未据此完成，不能宣称正式验收。HOF交结果待复核，未外发消息、提交或推送，也未擅自处理共享暂存区。

## 2026-11-18：接收HOF-20261118-004/r1及实施计划

按根工程任务授权兼任开发，已阅读角色通信入口、工程索引、PM-016第4节及新交接全文、最新PD-RDR-007，明确接收本次呈现修正。此前PM静态发现与本次开发合成复现分别记录，不称浏览器已失败或独立QA验收。

先用固定打开DTO复现：stale/unknown_time/future_time且续读目标为第1页顶部时，当前actionableResume仍返回可操作目标。随后仅在现有readerPanelLayout.js的续读可见性判断排除此无效目标，保留第1页中部及其他有效旧位置、近期恢复和显式页/可靠来源优先规则；不新增协议或修改main.jsx共享区。

定向验证覆盖第1页顶部与中部、不同旧页、三种回退原因及近期/显式来源反例，并复跑既有服务器纯策略边界测试。原始合成复现、源码指纹和日志放本机archive/engineering/ENG-20261117-017/HOF-20261118-004/。后端opening_position、阅读保存协议、正式8421及旧位纠正均不操作；本段为先行计划，结果与未测项随后追加。

### 本次实施与定向自测结果

唯一业务改动在readerPanelLayout.js的actionableResume：已有有效性及回退原因判断之后，续读目标为page=1、offset=0时返回null。main.jsx原有提示条件直接消费此结果，无需修改共享组件；服务器仍保留原resume快照及reason，呈现过滤不回写或清除旧位。第1页任意非零有效偏移（含Number.EPSILON）、第8页中部仍返回原目标对象，近期恢复及显式页/可靠来源不增加提示。

- `node --test app/tests/reader-panel-layout.test.mjs`：22/22通过，新增3项续读可见性回归；保留该文件既有布局/边界断言。
- `app/.venv/bin/python -m pytest app/tests/test_opening_position.py -q`：既有62项纯策略全部通过，未修改服务器策略或其测试。
- 用实际opening_position纯函数生成10页样例DTO，再交给当前JavaScript判断：源0/首页顶部31天、未知/未来时间无提示，首页中部/第8页中部保留，29天/恰好30天/30天加1秒、显式第3页/可靠来源等12例全部通过，输入及原快照未变。

证据在[HOF-20261118-004目录](../../archive/engineering/ENG-20261117-017/HOF-20261118-004/)：before.json为修前实际函数输出，server-policy-fixtures.json及policy-to-prompt.json为跨模块合成轨迹，reader-panel-layout.log/opening-position.log为命令原始日志，verification.json保存4个模块/测试文件SHA256与范围。这里只绑定本次模块指纹；共同全量候选、依赖/构建/运行身份由根工程任务统一记录，未复用旧437/244结论。

本次无main.jsx、后端、正式8421/资料库、迁移、Git或服务操作，没有需要恢复的正式数据；代码回退须恢复与本次指纹对应的模块/测试候选，由根工程任务集成。本次浏览器呈现、按钮实际操作、冷热/多标签/200%及独立QA均未执行，不据此标记验收通过。HOF结果已交根工程任务，待其固定共同候选并同步角色通信队列；正式旧位9项纠正仍维持前述授权边界。


2026-11-18共同交付补记：本轮补修已纳入`20261118-172046-332426-full`（626 Python/420 JS/17 MCP及构建PASS、源码稳定）并更新8421，正式原21表/PDF/设置指纹不变。运行/备份/源码身份统一见[ENG-20261118-001](2026-11-18-001-basic-local-interactions.md)末尾。原未测矩阵与独立QA限制不因本机更新而关闭。
