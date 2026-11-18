# ENG-20261118-001：基础本地操作补全

- 日期：2026-11-18，America/New_York；本聊天按用户“根据需求继续做”兼任开发，工程自测不代替独立QA。
- 输入：[PM-20261118-001/r2](../product/2026-11-18-001-basic-local-interaction-audit.md#hof-20261118-001-r2)、[覆盖附件](../product/2026-11-18-001-coverage-matrices.md)、唯一PRD与角色通信入口。
- 同时接收PM-018/r2，沿用[ENG-020](2026-11-17-020-reader-space.md)记录开关/拖宽，不另建重复工作。
- 基线：6ffca7d。开始时业务源码无未提交差异；现有产品/QA文档差异归原作者，先保全，不覆盖或认领。

## 先行实施计划

1. 阅读器W1–W3：同一状态式开关、两条8px可拖分隔线、唯一宽度模型、600px正文/取消/按篇偏好；原30天/选区/草稿能力保留。
2. B01/B02/B08：全库逐条删除与针对该操作的撤销、文件夹删除明确语义、文献标签超过30拒绝且不部分写入。B23/B24/B26先用隔离样例复现保存回包丢失、设置并发和自身备份恢复，再按证据修复。
3. B04–B07及B09–B12：逐命中搜索、图窗过滤集合/固定身份/单项恢复、自由笔记跨页、历史多片段/已删状态及隐藏时停朗读。源码线索先验证，不直接称实机FAIL。
4. B03与r2其他基础入口：沿现有Markdown加紧凑格式操作；核对快捷键/焦点/页码/标签展开/移动确认/弹窗/图窗手势/导出菜单/文案/版本解除及附件重命名。35个待取舍格只评估，不当隐含开发任务。
5. 每个候选冻结后做适用自动回归、独立合成库浏览器动作和失败路径；记录手势/八状态实际结果与未测范围，再更新手册/状态。按行为阶段提交本地Git，不与S3/S4文件搬迁并发。

## 验证与保全安排

原始证据、基线差异、源码与报告放本机archive/engineering/ENG-20261118-001/；正式资料/设置不用于删除或故障测试，不调用真实提供方。外部提交继续等待用户明确Send。固定通信入口仍为docs/COMMUNICATION.md；只写共享回执，不自动发消息。

恢复按每阶段Git与源码快照进行，不reset/clean/stash共享工作；数据模型变更只做有保全的一次升级，不丢弃用户资料或加双协议兼容。实施与测试结果后续追加，当前不是完成声明。

## 2026-11-18 实施与开发自测

本聊天兼任开发并集成五个子任务，未作独立QA。根工程师实际负责main/ReaderTools/共享Modal与API错误接入、设置及笔记字段CAS前端/服务端集成、页码/键盘/图表上下文与固定身份/单项恢复、入口调用统一及语言键合并；子任务负责导航分隔条/导出/附件，库文件夹标签及错误映射，笔记工具/图窗/r8，搜索历史朗读及旧测试契约迁移，基础事务后端及备份边界。PM和QA原有文档修改归原作者，不计成本人成果。

实施沿当前唯一协议：普通新笔记creation_token及持久回执（同载荷重试原ID、删后墓碑拒重建）；字段更新只传实际修改和expected_fields，凭据另校设置revision；笔记PATCH严格拒非法类型、不改来源；全库删除以该次history_seq撤销，拒撤销后来操作。旧测试显式迁移到当前参数，不增加旧无条件写路径。附件按ID改名/条件名称，版本解除条件组ID，跨页自由笔记及排序同事务。自身大备份恢复上限修正不等于完整恢复预览或双向合并交付。

| 实际检查 | 环境／结果 | 原始证据 |
|---|---|---|
| `app/.venv/bin/python app/scripts/run_qa.py full` | 隔离库、外部socket阻断；assets/build、537 Python、411 JS PASS；source_unchanged/snapshot_consistent=true | `archive/qa/runs/20261118-164844-080034-full/`，后续HOF004小修及MCP新文件另需重跑 |
| 服务端定向及失效复现 | token重试、设置并发、过长标签、条件撤销、附件/版本/排序；558620672字节合成SQLite自身恢复/hash通过 | `archive/engineering/ENG-20261118-001/backend/`；初次B24非法引擎探针不作为并发证据，corrected版本有效 |
| 笔记条件更新57例及受影响136例 | 193 PASS；修正None/数组正文被字符串化、数组颜色500：改为400且零写入 | `note-cas-test-migration/`、`backend/note-color-before.json` |
| 真实浏览器，合成库54080 | 1280下228/360/676三栏，两条8px，首行32px，唯一左开关；键盘+8、真实pointer拖宽、刷新256/368持久、双击各恢复默认；1000/320抽屉及唯一按钮 | `browser/measurements.json` |
| 浏览器操作子集 | 同页3处/全篇5命中，点第3→ShiftEnter第2；Cmd+B、链接取消、原笔记保存；丢响应502保留草稿→重试只1条；全库删除/撤销回到1条；文件夹删除预览1论文/1子夹/0未分类，子夹升顶及B归属保留；+N全4标签/Esc；附件同ID改名；表格过滤1/2→Table3及125%；1.5页拒绝；r8译文无摘要、更多看出处 | `browser/results.json`、requests/provider-calls、3张PNG。控制台error为空；隔离替身服务，无正式数据/真实提供方 |

上述是工程子集自测，不把B01–B28、240对象格、528手势格、45任务全部称PASS。未完成：200%浏览器缩放、真实发音硬件、所有手势取消/八状态矩阵、所有下载客户端回执及独立QA；服务端/handler测试不能替代这些真实界面结论。35个待产品取舍格未作为隐含任务实现。

## 候选、资料与恢复

本次浏览器构建`index-CGw0ZsfD.js` / `index-Drh9EeV-.css`在`/private/tmp/paperdesk-basic-dist`；隔离库、临时服务及模拟故障在本机archive脚本可追溯。源码实际快照`basic-source.zip`及`basic-source-manifest.json`保留；它包含其后HOF004模块小修，但浏览器截图对应修前基础候选，不能反称HOF004浏览器已验。后续共同候选/正式更新另追加，不混用身份。

当前尚未重启正式8421或修改其资料，原正式运行仍是6ffca7d。本批不向外发送；恢复用固定Git/源码快照，正式升级前另外保全SQLite和设置，不靠Git代替个人数据备份。

## 2026-11-18 最终共同候选与本机更新

先前“尚未更新8421”是当时进度，现已完成。最终固定自动运行`archive/qa/runs/20261118-172046-332426-full/`为assets/build、**626 Python/420前端JS/17 MCP PASS**，snapshot_consistent/source_unchanged均true。MCP新增范围及未交付项只查ENG-20261118-002；HOF004自动补修包含在此源码，浏览器仍未专门执行其30天矩阵。新增MCP步骤汇总误报FAIL及英文撤销词修正有分次报告，未覆盖旧证据。

正式更新使用`app/run.py stop`→`start --no-browser`，PID16720/127.0.0.1:8421；生产构建JS `index-Nqap7ud1.js`、CSS `index-BfT6N3NX.css`及拆分依赖均用HTTP字节哈希核对磁盘。没有自动刷新用户已有标签页、自动发起提供方或配置真实AI客户端。前端产物构建在重启前完成，既有旧标签如需刷新请先保留草稿。

更新前使用SQLite backup API保全`archive/engineering/ENG-20261118-001/formal-upgrade/library-before.sqlite3`，设置副本`settings-before.json`权限0600；before/after.json记录原21表全部字段指纹、PDF尺寸/mtime清单与设置SHA。更新后全部不变，仍1184论文/4026笔记；新增空`note_creation_receipts`表，未纠正旧位置或批量重写笔记。正式MCP配对文件不存在，默认关闭；无凭据401只读探针确认新路由生效。原PDF未被本批操作修改，已保留清单而未额外复制全部原件。

恢复：先停止服务，在独立检出用固定源码和锁文件重建对应产物，不reset/clean共享区。需恢复个人数据时先对当前库再做SQLite backup及设置/PDF保全，核对更新后是否新增人工资料；不能直接用旧库覆盖后来写入。确认可回到本次更新前状态时，用SQLite backup API将library-before.sqlite3恢复至正式library.sqlite3，并恢复对应settings-before.json，按before指纹及原PDF清单核对后再启动。恢复仅为方案，本次没有执行回退或删除正式资料。

调档：最终`candidate-source.zip`、`candidate-dist.zip`、`candidate-source-manifest.json`和本地Git bundle归本编号archive；Git提交身份另随candidate.json固定。`browser/server.json`由复用fixture后续启动覆盖，表示最新临时端口；旧基础截图实际54080身份见当时results/requests及本记录，不拿最新server.json冒充原始启动回执。工程自测/HTTP核对不等于PM关闭或独立QA放行，HOF001/r2、018/r2、014/r8交待复核，S3/S4结构分组和实例隔离尚未完成。


交付前维护检查：本轮248处本地文档链接/锚点0错误，git diff --check通过；变更入口/源码哈希清单见changed-source-inventory.json。只有源码/锁定依赖与可维护文档进入Git，原始日志/截图/库备份留archive。
