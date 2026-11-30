# ENG-20261127-010：本机翻译直接停止与结果保留

- 日期：2026-11-27，America/New_York；Codex兼任开发，所有子代理及本人检查均为工程自测。
- 来源：用户此前明确按原18组直接开发、继续开发；本轮PM008接续原F07／PD-AI-005。原F06一次开始已交独立QA，不再重写任务引擎／撤回已收包。
- 通信入口固定docs/COMMUNICATION.md；本条只落实已明确停止直接执行，不重新向PM征求取舍。
- 状态：已实现、已工程自测，12:18 ET前固定候选就绪（早于14:00目标）；独立QA尚未接收本F07包，未部署。下方保留实施前plan。

## Plan

1. 当前TranslationPanel仍以cancelRequested打开确认对话框，再调用cancel；取消后任务收进details，失败仅notify，已静态定位，不冒称GUI复现。
2. 点原取消／停止动作直接调用既有control('cancel')，删除确认状态／对话框；保原暂停、任务ID、来源、已成译文、PDF及已有草稿。运行、停止忙态、停止失败和可重试动作留原对象，不靠toast；停止结果不能立即藏进details失去反馈。
3. 复用后台jobs.control_job和同锁拒绝迟到结果，不新增取消协议、持久撤销、网络调用或任务平台。检查请求在途、重复停止、失败重试、切篇迟到和刷新重开；取消已成译文不删除。
4. 更新有意义行为测试和原期待确认的旧断言；保留后台真实worker迟到测试并在隔离库以受控本机译文验证“三段第一段在途停止，后两段不发、已成内容保留”。不调用真实Ollama／公网，不改用户资料。
5. 所有构建在本任务candidate内，固定源码／依赖／构建及隔离身份，差异对ENG009（其包含Nature＋原ENG008）。旧QA包不改变、旧结果不自动继承。未测保留NOT_RUN，正式8421、Git及扩展实装均不在本轮范围。

## 数据和回退

改前TranslationPanel已备份到archive/engineering/ENG-20261127-010/before，仅本次路径可回退，不整库reset；无正式资料改写。其他任务的差异只引用，不计本人实现。具体测试和新候选待实际追加。


<a id="f07-fixed-candidate"></a>
## 实际实施、固定候选与自测

受托子代理仅改TranslationPanel.jsx及新增translation-stop.test.mjs，本人补两个英文键、冻结构建及实际GUI。删除cancelRequested和确认对话框，原“停止”直接control(cancel)；同步操作互斥与请求身份保护隔离双击／旧poll／切篇往返／旧finally。控制失败在原任务显示Retry，终态不立即折叠；只有实际曾有在途单元才说明已发段落可能继续执行。重用取消原API及后台worker，无新取消协议。远程停止／暂停POST已返回任务，去掉追加GET，保同任务原页描述，避免停止已提交却因额外读取失败误报控制失败。没有声称真实远程服务已测试。

包：`archive/engineering/ENG-20261127-010/eng010-candidate.tar.gz`，7990420字节，SHA256 **`5e0f2382d2072c386e7487c139a999a9f29a64fe173b2cfdd646a49de7b00cb6`**。源码1044文件清单SHA `0dbc3886f32cc631ce96b22d59bbcfc4b6bc763ee568fc2fb90993c57ab7fe5f`；构建358文件清单SHA `4862be43814db40d25ec21abc1a69d74bb36c9c7a5dff29dc30e1ffc98faca68`；identity SHA `71f644b8574fad591f28e3784bef9f7841eee7d6a52a3c6f197031a56a1f856c`，实际浏览器`/assets/index-4tkl1Ndc.js`吻合。对ENG009仅三路径差异在eng009-base-delta.json及owned-changes.patch。原A02/F06已收包不撤回；后续ENG011 A03不在本快照。

| 实际检查 | 结果和边界 | 本机证据（本任务archive相对路径） |
|---|---|---|
| 11项真实handler停止及邻接 | 定向46 PASS，含直接POST/同步互斥、503原位Retry、终态可见、同任务poll确认未知回包不重发、旧poll／A→B→A／旧finally隔离；初测误把初始poll的reload当动作新增，按动作前基线更正计数，没有删掉迟到保护断言 | translation-stop.test.mjs已固定；全量web日志亦包含 |
| 冻结网页全套 | **1123 PASS，0 FAIL／SKIP** | web-all.log |
| 后台translation_jobs＋local_translation_start | **43 PASS**，实际worker晚成功／失败及取消结算回归保留；全后端未重跑，backend/tests字节与Nature1615 PASS相同 | backend-targeted.log、identity.json／源码清单 |
| 构建 | PASS，原chunk warning保留，全部在candidate内，根app/dist未写 | build.log |
| IAB三段第一段在途→停止503→键盘原位Retry | 同一任务三段仅seq0进入；503时无确认框／原处错误可重试，成功后0/3已停止仍可见；释放受控返回后未增加译文，seq1/2未发送 | gui/01–04*.ax.txt、first-job-calls.json、requests.jsonl |
| IAB另一个三段任务，第一段已成、第二段在途停止 | 状态1/3停止，保页1译文／model／target／original；释放返回后第三段不发，刷新重开仍原结果；没有把停止说成撤回已发送请求 | gui/05–07*.ax.txt、data-verification.json（实际SQLite回读，两任务／一译文、0笔记） |
| 跨标签英文及390×844 | 停止结果英语、受控中文译文不被翻译；最终测得390×844无页面横向溢出。首次viewport覆盖作用于语言页，结果页实际1280，已将08文件更正命名1280，另新页09为真正390证据，不拿错尺寸充通过 | gui/08-stopped-english1280.*、09-stopped-english390.*及narrow-identity.json |
| Chrome／原生200%／真实Ollama／真实远程 | NOT_RUN，工程受控译文不代替真实服务；A03语言错误是另项，不由本批终态英文通过关闭 | ENG011、原QA矩阵 |

夹具复制原ENG006到本任务独立18493／合成库，三页均有自制page_text，译文仅内存controlled函数；未调用实际Ollama。worker实际进入次数第一任务1次、第二任务2次，均无后续单元；两份PDF SHA与初始化记录一致、已成译文source/model不改。请求停止状态依次503、200、200；无出站尝试。自有IAB20／21／22页关闭、viewport恢复，18493已正常停止；无正式资料、8421、Git或真实extension记录操作。

回退仅before中TranslationPanel、en.json并移除新停止测试，不删译文／任务。原A02 QA014八限定场景通过、F06 QA015十通过一A03失败属于各原固定包，不因本包包含旧源码而自动继承或撤销。

<a id="hof-20261127-008-r1"></a>
## HOF-20261127-008 / r1：F07直接停止有限候选

ENG → QA，PM可按原计划读取。请核新候选身份后复用原F06三段任务，加第一段在途停止、停止503/重试、已成段保留、晚返回拒收、刷新重开、双击／切篇和中英窄窗；未测真实模型／远程／设备保留。当前材料就绪、QA新包接收待其证据；不等待重复通知，不改已接收ENG008/006。A03另在ENG011修复，不用本批绕开原错误。

## 接收独立QA结果（2026-11-27本轮）

QA020在包含本项三路径增量的ENG011包独立复测，12限定场景12PASS；停止503 Retry、双击一次、晚回包拒收、保1/3结果及原文来源、刷新重开和英文390通过。真实提供方及其余设备仍未验。

已实际读取[QA018／020原结果](../qa/2026-11-27-002-b0-candidate-retest.md#eng011-runtime-results)；截至接收未见本范围新增FAIL，历史失败保留。本轮用户已授权自动部署，发布进度统一续写ENG011，测试通过不代替发布验证。
