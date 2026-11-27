# ENG-20261124-025：删除后恢复与完整备份恢复

- 日期与时区：2026-11-24，America/New_York。
- 角色：本聊天架构师兼任开发／内部子任务，开发自测不冒称独立QA。
- 来源：用户明确要求“按评估方案开始开发，做好测试和工作记录，完成后交QA复测”；[ENG-023评估](2026-11-24-023-qa-r3-repair-assessment.md)、PM-002/r3、HOF-007/r3；后由用户原话及PM-002/r4更正，实际接收MSG-20261124-ENG-036。
- 本次范围：U11–U14共同数据候选；r4取消永久删除／历史推断拦截，仅保现存对象来源、设置／历史排除／清单／回滚。
- 固定通信入口：`docs/COMMUNICATION.md`（角色通信入口），本记录文件名与编号保持一致。
- 当前状态：r4共同数据实现完成；可克隆普通API组合79 PASS，原QA三包独立回放1 PASS；根整合英文后相关Web 8 PASS，独立QA未执行。r3历史PASS不作为r4结论。
- 授权边界：本机源码、隔离合成测试及工作记录；不操作正式库／真实提供方、不部署或Git推送。完成固定候选后交QA复测，实际消息仍按AGENTS最终正文批准规则。
- 版本身份：混合共享工作区，起点及源码指纹见 `archive/engineering/ENG-20261124-024/before-source.json`；既有ENG-019～022许可证／词典与其他聊天改动保留原归属。

## 实施计划

按PM-002/r4原位更正U11：删除永久决定与旧历史推断拦截，当前缺失内容正常新增、存在内容去重；现存来源映射保留且删除即清理。U12–U14保留原设置、白名单成果、完整清单及事务回退。先落实唯一当前模型，再按当前/合成v1/原QA实包分别复测；不放宽校验、不保兼容wrapper、不操作正式库。

## r4实际修改及当前交付

- 已实际阅读[PM-002/r4](../product/2026-11-24-002-qa-followup-plan.md#deletion-simplification-r4)、PRODUCT的PD-DAT-004与PD-NTE-009；由根MSG-ENG-036明确接收。取消的是永久删除名单和从note_history临时推断阻止恢复两者，不保留“先跳过，清栈后又恢复”的行为。
- 物理删除`notes/deletion_ledger.py`。当前`notes/origins.py`只为仍存在的notes保来源映射；`local_note_id REFERENCES notes(id) ON DELETE CASCADE`，删除即清掉该对象alias，删除论文经notes级联同样清理。启动一次重建旧无FK的origin表，仅搬现存对象映射，DROP旧实验`note_deletion_decisions`、`notes_ledger_upgrades`，不搬到换名表；不删实际笔记或原包。
- 根已将context接到`notes.origins.migrate(c)`并更新PUBLIC／架构归属。本模块当前函数为`migrate/ensure/bind/for_note/local`；不存在decision、transition或永久已删查询。正常source library + source note + conflict variant仍用于现存对象去重与跨库同ID冲突。
- 原最近60步撤销能力保留：当前alias可随同原有before/after快照受同一60步上限约束，以便undo恢复同一对象的来源；不新增表或无界历史，不把该快照用于恢复准入。删除后当前origin表已无该对象；重做同样级联清掉。便携包仍完全排除note_history及其中旧正文／临时来源快照。
- `notes/service.py`合并只看当前内容与正常来源：包中B在目标缺失就新增，有B则按原规则去重／冲突保留。删掉旧history推断、permanent decisions及其merge方法。`restore.py`、便携TABLES/COLUMNS、预览／报告已移除deleted清单、decision冲突及`restore_deleted`协议；原已删恢复勾选UI与统计文案亦移除。`choices`当前只接受明确旧包来源和设置字段，旧`restore_deleted`输入400，不留兼容别名。
- U12–U14保持：非敏感settings白名单／逐字段选择／revision、key与endpoint绑定、全新成果DB、28表及逐列白名单、全部资源的format/schema/source/size/SHA清单、原包保留、同事务receipt、DB/PDF/设置失败补偿均继续。内部恢复点仍含完整有界undo，便携包仍不含运行批准、key与旧undo正文。

### r4复测与身份

- 普通可克隆组合命令仍为本记录四模块pytest，最终**79 PASS，16.10秒**，日志`r4-api-tests.log`。包含真实当前格式立即恢复B、undo/redo来源不变、合C、65步、清栈、重启／再备份／第三库／重包无重复；删除冲突副本后主动恢复该副本一次且保当前原笔记；一次迁移物理删除r3实验表且保笔记；65个新增删除后origin只等于当前对象，undo严格60步。
- 按根MSG-ENG-039，永久app suite不再读取root archive。以合成真v1包保相同B/C恢复链及显式source转换。原三实际GUI包另存当前可复用`archive/engineering/ENG-20261124-025/test_original_qa_replay.py`，固定三输入SHA逐项断言，独立执行**1 PASS**，日志`r4-original-qa-replay.log`。命令：`PYTHONPATH=app:app/tests/backend PYTHONPYCACHEPREFIX=/private/tmp/paperdesk-eng025-pycache app/.venv/bin/python -m pytest archive/engineering/ENG-20261124-025/test_original_qa_replay.py -q`。未skip实包检查来虚报完整覆盖。
- 原QA历史4→5 FAIL不改。当前r4中，已有4条→删B→用户主动合包含B/C的包，正常新增B/C为5条；重复同C包仍5，新增0；A原内容不变。该新预期的独立实包回放已通过，不能称新GUI验收。
- 另保实际当前API导出的`r4-qa-current-result-backup.zip`（9717 bytes），已读验证format2/schema2、2论文/5笔记/5当前origin、0孤立origin、无永久删除表及undo表、全成员SHA正确。固定SHA、源码/锁文件、原包SHA和回放脚本SHA见同目录当前`delivery.json`；`integration.md`已改为r4接线和复测。旧`r3-delivery.json`／`r3-integration.md`仅历史原证据。
- Web根合并两处新英文统计文案后已实际复跑 **8 PASS**，日志`r4-web-tests.log`；未放宽语言断言。所有app源与测试于MSG-ENG-040确认已停改，此后仅更新记录和archive证据，根最终完整冻结／独立QA仍另行判断。无正式库、真实服务、部署或Git动作。

下列r3段落保留当时实施／测试历史。其中永久删除、历史拦截与额外恢复选择均已撤销，不能作为当前协议或验收预期；其余设置／清单／回退工作继续由上述r4交付承接。

## r3历史实施（其中删除留痕方案已撤销）

- `storage/library_identity.py`：随机稳定库ID与schema2、显式旧包artifact→source关联；ZIP摘要只识别文件，不冒充来源库。`storage/portable_database.py`从允许的成果表向全新SQLite页投影，不复制源页或freelist。storage不依赖业务模块。
- `notes/deletion_ledger.py`：`note_origins`可传递来源与冲突variant；`note_deletion_decisions`记录删除／恢复、决定库、revision及时间，不存旧正文。删除、undo、redo与原笔记事务一起写决定；清栈／60步裁剪／合C／重启不清决定。启动仅一次从仍存在的历史提取证据，丢失历史不能重建意图；既有未知历史来源明确标记未知。
- `notes/service.py`：按来源命名空间与variant合并、保本机决定、已删默认跳过、显式恢复更新决定；冲突副本稳定且其删除不影响原笔记；来源相同的别名随再备份携带。导入删除决定不删除目标成果；决定不同在预览和报告列出。恢复返回的note映射交AI成果关联owner，避免来源同裸ID时连错笔记。
- `settings/portable.py`：便携白名单含论文、目录／标签关系、当前笔记／附件、迁移原载荷、源信息、译文／任务、图表、阅读进度、AI结果与持久结果笔记关系，以及删除决定。排除note_history、创建回执、恢复receipt、MCP批准／capability／运行表、派生上下文缓存；现存笔记的AI来源保留，已删笔记的旧来源正文不输出。各AI／任务owner负责投影当前安全状态，运行批准不随导出或恢复携带。
- 29张允许表与每张review过的列清单共同约束成果投影；未知新增列阻断导出／拒绝导入，保原数据等owner明确分类，不默默丢字段或把未来秘密列带走。其他模型profile如含不同地址的本机key，预览明确禁选冲突的profile整体字段，仍可恢复其余参数；保留旧key原地址，不为了覆盖参数而删key或串host。
- `settings/service.py`与`restore.py`：当前format2显式schema2/source ID/完整payload路径、大小、SHA清单；先安全路径／集合／全部摘要，再只读DB完整性／关联／PDF核对，再事务回滚预览。拒绝未来版本、额外／缺失／重复成员、穿越、符号链接及摘要不符。v1仅在上传边界保原包并生成当前成果包，来源先人工确认或关联既有来源；重复同原包复用已确认关联，C包不凭裸note ID猜同源。原件落本机`restore-reports/imports/<original-sha>.zip`并在报告留位置，转换报告列排除表与缺失设置。
- 设置只投影非敏感参数与无key模型profile。空未配置目标默认用源，有设置文件目标默认保留；逐字段预览选择，绑定目标设置文件SHA revision。目标变更先409重预览。模型地址／服务变更不把活动旧key搬到新地址；旧key仅留原地址profile，恢复不调用提供方。
- 复用既有restore journal与同事务receipt，将设置私有暂存／内部恢复点加入文件阶段。配置放置前后中断可续结算，实际替换配置后失败可把DB、原设置字节和已放PDF一起补偿；无receipt不猜已提交。内部SQLite恢复点仍保完整历史，设置另存600权限配套快照。
- `RestoreBackup.jsx`提供旧来源确认、设置两值选择、明确恢复已删笔记；`DataSettings.jsx`使用受控同源Blob下载入口，保留当前页面错误和重试。根负责同批English字典／架构public接口／context接线。

## r3历史接口及表归属

- 新表`library_identity`、`restore_source_bindings`归storage；`note_origins`、`note_deletion_decisions`、`notes_ledger_upgrades`归notes。AI三表和远程任务表仍由对应ENG027／ENG026领域owner维护，未在settings重建业务表。
- 根在`AppContext.initialize()`的`storage_schema.migrate(c)`之后接`notes.deletion_ledger.migrate(c)`；storage schema仅接自己的library identity迁移。根维护PUBLIC_MODULES与架构所有权映射。
- 继续原`POST /api/restore/previews`、`POST /api/restore/previews/{id}/apply`。当前新增选择接口`POST /api/restore/previews/{id}/choices`，JSON只接受`source_library_id: "new"|32hex`、`settings_fields: string[]`、`restore_deleted: source-note-id[]`。每次选择重算同一预览，正式库不变；apply以已核对choices为准，不再开第二套恢复协议。

## r3历史验证与证据

隔离合成库／原QA包只读复用，新输出放本机 `archive/engineering/ENG-20261124-025/`。自测日志`self-tests.log`、Web日志`web-tests.log`；源码与依赖指纹／协议交接见同目录`delivery.json`、`integration.md`（收尾生成）。

已实际核验原GUI三个包：初始`gui-source-backup.zip`不含B，先合原`iab-gui-merge-b-backup.zip`才得到B，再删`99577f072a5b447fb22d98cddce26155`、明确同源合C包中的`6cb8cf03af3047cd9353335200590bf9`、重复同C包。新测试把target local A与原包原始两笔记一起保留，重复后总数保持4，B未复活；不把GUI原4→5失败历史重写成新GUI通过。

同组自测覆盖：当前格式B删除→undo→redo→合C→65步→清栈→重启→再导出／第三库恢复→明确恢复B；来源不同但同ID同正文不折叠；已删冲突variant不复活也不误删当前原笔记；de／toolbar／自定义指令的空库恢复与已有设置默认保留／逐字段选择；地址变更key不串host；设置并发409；设置实际替换后受控失败补偿；设置放置前后中断各一次恢复结算；新SQLite字节不含旧正文唯一标记／临时secret；内部点仍保历史；原11类坏包不改业务表、设置或PDF，后加第12类清单自洽但字段未review的包。

实际命令与结论：

```sh
PYTHONPYCACHEPREFIX=/private/tmp/paperdesk-eng025-pycache app/.venv/bin/python -m pytest app/tests/backend/test_portable_backup_semantics.py app/tests/backend/test_restore_preview_apply.py app/tests/backend/test_reader_details.py app/tests/backend/test_translation_task_notes.py -q
node --test app/tests/web/restore-backup.test.mjs app/tests/web/controlled-download.test.mjs
PYTHONPATH=app PYTHONPYCACHEPREFIX=/private/tmp/paperdesk-eng025-pycache app/.venv/bin/python archive/engineering/ENG-20261124-025/direct_smoke.py
```

- 先前API组合实际 **74 PASS**；此后增加删除决定差异、未知字段及profile地址冲突三个case。中间收集因共享MCP `TranslationTasks` 构造尚缺`context`参数受阻，已通知owner／根，错误原日志另存`intermediate-assembly-collection.log`。
- 根以MSG-20261124-ENG-031确认装配接线完成后，按原命令重跑，最终 **77 PASS，17.67秒**；完整日志`self-tests.log`。6条warning为既有Swig弃用及刻意重复ZIP成员fixture，不含跳过／受阻case。此次未再改业务源码，`delivery.json`记录本人冻结源码核对及实际装配文件身份；与早前74PASS明确区分。
- 最新直接业务层5组 **PASS**，不走尚在改动的MCP装配：当前格式删B合C重启与显式恢复、导入删除决定保目标且报告差异、清单自洽的未知列拒绝、profile key地址冲突可见且原字节保留、原GUI三个包B+C组合链。`direct-smoke.log`、`direct-smoke-results.json`、`qa-direct-repeat-report.json`保身份与结果；实际新format2输出`current-smoke-backup.zip`及`qa-current-result-backup.zip`，SHA见`delivery.json`。临时源／目标库用完清理，报告中的临时恢复点不是正式资料恢复点。
- Web第一次 **7 PASS／1 FAIL**，失败为新文案缺English，由根独占字典统一整合；没有放宽语言覆盖断言。Python compile通过。新GUI、IAB／Chrome及独立QA未验。

### MSG-20261124-ENG-035：扩大全量测试后的旧契约夹具修正

根扩大后端测试发现6处数据旧契约断言仍依赖format1时代行为。本次仅迭代对应测试，未改业务源码或放宽清单／恢复保护：

- `test_core_api.py`：完整备份流程改验`settings.json`确实存在，字段限制在便携白名单；必含目标语言／选词动作／AI指令，顶层凭据、运行revision及profile key不输出。
- `test_mcp_access.py`：仍验配对secret不进任何ZIP成员；另注入4类合成模型／翻译／词典／profile凭据，逐成员字节验不泄漏。改为允许正确的非敏感settings成员，不再以“整排设置文件”冒充密钥安全。
- `test_folder_single_source.py`、`test_new_paper_write.py`、`test_paper_sources.py`、`test_paper_terms.py`：保留原旧DB结构／authors／单目录／short ID／缺列／PDF来源迁移断言；夹具写真实v1 manifest并移除当时不存在的便携settings成员。原`restore_backup`测试helper显式POST choices确认未知source，再走同一个一次性转换入口；不把改过DB但摘要未改的当前格式包当合法包。

六个原失败case精确重跑 **6 PASS，1.91秒**，日志`archive/engineering/ENG-20261124-025/legacy-contract-retest.log`，仍是开发自测。未发现新业务缺陷；未据此宣称根的扩大全量／独立QA已全部通过。相应6测试文件的新SHA追加`delivery.json`。

失败纠正如实保留：初始新helper签名使旧故障注入夹具TypeError，已按新owner接口修夹具；源manifest先校验后PDF报错，更新旧断言；设置model跟随模型时translation_url可空，已纠正合法值校验；新远程表batch非空字段曾遗漏测试夹具，已补；一次测试收集遇并行MCP构造参数未接完，等待owner集成后重跑；非沙盒Python缓存路径写入被拒，所有后续命令显式用`PYTHONPYCACHEPREFIX=/private/tmp/paperdesk-eng025-pycache`。

## 数据、备份与恢复

不操作正式资料；数据升级只在可丢弃副本执行并测试恢复。保留旧包及转换报告，不以丢资料清模型。代码回退按本人片段，不reset共享工作区；Git与个人库备份分开。

## 限制与下一步

独立QA待根冻结完整候选并交接。未做IAB/Chrome新GUI验收、真实提供方／正式库／多GB磁盘耗尽／真实进程kill；Web语言缺键交根统一补，不能称全量验收。旧资料已丢失的历史来源与删除意图无法由代码猜回；旧包来源依用户明确选择。无需外部服务即可完成现有隔离自测，未经授权无真实外发、部署或推送。
