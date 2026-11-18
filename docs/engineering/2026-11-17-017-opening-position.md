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
