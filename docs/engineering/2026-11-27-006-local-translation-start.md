# ENG-20261127-006：本机翻译一次开始

- 日期／时区：2026-11-27，America/New_York；角色：兼任开发；内部agent属ENG自测，不是独立QA。
- 授权：用户Send已展示回执，并要求继续F06、先plan、测试及工作记录，没测通不算通过。
- 需求：原统一计划F06，[PD-AI-005](../PRODUCT_PROMPT.md#pd-ai-005)，兼PD-AI-006既有状态保全；原则沿[DESIGN_META](../product/DESIGN_META.md)。不重做140／52、18／8评估。
- 固定[角色通信入口](../COMMUNICATION.md)；编号核未占用。共享混合工作区，未提交，仅认领本批增量；未部署8421，不操作正式资料或真实服务。

## Plan（实施前）

1. 替换本机正式preview路由为一次POST创建并启动，只允许loopback Ollama。核settings_revision及当前单worker，再用同一模型／目标／页面快照内部准备、写批次段来源并启动；删除旧正式调用／路由，不保别名。既有ready／paused任务仍需用户继续，不删除资料。
2. 前台本页／全文“翻译”直达开始，按钮原位等待，实际模型／目标可见；同步锁防双击，后台冲突不留下额外ready任务。按paper_id／挂载隔离迟到结果；失败保已有译文和设置，原位可重试，不换服务。
3. 复用暂停／继续、逐段持久化、空页跳过、截断失败及重启／恢复暂停。选区一次动作和远程本页／全文真实预览不改。F07停止确认是独立剩余，不冒称本批一起修。
4. 真实后台线程＋受控翻译器核一次POST出译文、配置变更零创建／调用、并发单worker、失败保结果／恢复；迁移旧测试正式入口，不为测试留旧API。组件事件核1POST／0resume、双击、失败重试、换篇卸载、分流及旧任务继续。
5. 全量后端／网页／构建及隔离IAB，从点击到结果／暂停／继续／重开；用合成PDF和模拟本机翻译器，不访问真实服务。中英窄屏和未测的原生200%分别记录，不冒报真实模型通过。
6. 固定源码／依赖／构建／运行、本人差异与回退，自测记录后合原计划并准备独立QA；旧失败和BLOCKED不因自测关闭。

## 通信及新QA

MSG-20261127-ENG-008按本轮Send原文同送PM／QA，回执在原ENG-20261126-004/r3。QA009新报旧B013场景11范围内PASS／1FAIL／1BLOCKED，非24复合或全产品放行。A01数据管理首载503缺原位Retry在原B0登记待修，F06不替代该修复。原NTE-A09／复制下载／原生欠验保留。

## 实施／验证

已实现并完成工程自测。本人相对ENG005固定候选为**11路径**增量：后端jobs/routes、3份既有后端用例＋1份新增、TranslationPanel／翻译CSS／词条、新网页事件测试及其helper；改前现有文件逐SHA核对原候选，未把整个混合工作区算本人贡献。后端与网页测试各由内部开发agent完成，主代理接线、流程修复、全量回归、GUI及冻结；均不是独立QA。

| 实施 | 行为及边界 |
|---|---|
| 唯一创建即开始路径 | POST `/api/papers/{pid}/translation-jobs`接受scope/page/expected_revision，旧preview路由与正式调用删除，无别名。settings同一快照核loopback／当前worker；并发冲突零额外ready。内部_prepare_job不再成为用户动作，原批次／单位／来源持久化复用 |
| worker调度与恢复 | 原单worker、暂停当前段结束后停、显式继续、服务迁移暂停及逐段结果保留；线程启动失败不留幽灵running，模型失败同ID重试；既有ready资料仍可显式继续，是同一现行任务状态而非旧协议双路径，不丢用户任务 |
| 网页一次动作 | 1POST／0额外resume，同步锁防双击，settings revision不匹配零发；409内部刷新可见配置但不自动再POST，用户核新值后明确重试。当前实际模型自然换行，目标／范围可见，本机不带远程Send提示 |
| 失败与异步隔离 | 设置首载失败原位Retry；startError与列表poll分离，较早poll不覆盖新任务；卸载／换篇不串迟到结果。已有译文的更多菜单会关，故错误移到Panel根级，直接显示范围／语言／实际模型及重试，旧译文不丢 |
| 跳过页与完成 | 有has_text===false才称跳过；unknown/null不猜无文字。完成状态及折叠摘要显示含跳过页，不把空页计作译文；原source_pages／skipped_pages保全 |
| 同类入口边界 | 选区仍原一次ask，远程本页／全文仍原实际预览，旧任务继续仍原job_id；F07停止确认未改，单独保留。取消不是本批GUI通过项 |

## 验证与实际证据

| 命令／操作 | 环境和结果 | 原始证据（本工作archive目录） |
|---|---|---|
| 候选`node --test tests/web/*.test.mjs` | **1085 PASS，0 FAIL／SKIP** | `web-all.log` |
| 候选`.venv/bin/python -B -m pytest tests/backend -q --disable-warnings` | **1610 PASS**，5221条既有依赖warning | `backend-all.log` |
| Vite build | PASS；保留原大chunk提示 | `build.log` |
| 后端定向 | **67 PASS**（18新增＋49原回归，是全量子集），实际HTTP／线程／受控翻译器；并发、revision、地址、失败、暂停／重启和来源快照 | `backend-local.log`及新`test_local_translation_start.py` |
| 网页定向 | **35 PASS**（15新增＋20原菜单／布局，是全量子集）；单次开始、双击、设置503 Retry／409刷新后显式开始、poll及换篇卸载、未知页不猜、错误根级可见 | `web-local.log` |
| 隔离IAB中文 | 实际本机任务API／worker／SQLite／PDF，只有translate_unit受控。全文一次点击0/2→暂停当前段后1/2；刷新仍1次模型调用，继续同ID2/2；第2页原译文可切，空第3页明确跳过；模型失败原job重试；已有结果菜单关闭后start503仍可见并能重试 | `gui/one-click-running.ax.txt`、`pausing.ax.txt`、`paused*.ax.txt`、`second-page-result.ax.txt`、`completed-skipped.ax.txt`、`start-failure-visible.json`、worker与requests日志 |
| 隔离IAB英文640px | 实际drawer布局，错误／范围／目标／模型和直接Retry可读，闭更多不藏失败；真实点击英文Retry后关闭tab12，后台完成；新tab13重开同一结果和完成摘要，未自动POST | `gui/english640-failure.ax.txt/png/json`、`english-retry-running.ax.txt`、`closed-tab-reopened.ax.txt/png` |
| 源文件／数据／清理 | 2份合成PDF SHA不变，4job/4batch全部完成，5结果行、6次受控worker；创建POST状态200/503/200/200/503/200，显式pause1/resume2；暂停刷新不增调用；0笔记、0外部TCP；自有12/13标签关闭，viewport reset，18486停止 | `gui/data-verification.json`、`schema.json`、`requests.jsonl`、`worker.jsonl`、`server.log` |

### 测试发现及修正，不混作通过

- 新用例真失败：旧任务unknown/null的has_text在详情被误说“无文字”；改为严格false，同标题与详情一起复测，原失败保留`web-local-unknown-text-failure.log`。
- 静态整任务检查发现ResultMore子按钮会自动关闭：旧错误放taskControls会消失；移到根级后，GUI实际验证菜单关闭、错误仍可见且旧译文存在，补根级事件测试。
- 测试边界问题：helper早期没递归History的taskControls导致读不到错误文本，修helper保原断言；旧路由因SPA GET兜底返回405而非404，测试保“无旧POST别名”语义，允许404/405；不放松启动／权限断言。
- GUI夹具问题均留证：18485已被其他进程占用，改用18486、未动对方；首次用了无效preferred短地址，改读实际分配短ID，QA新种子已用有效字母码；非原子改flags造成一次JSON读取异常／library500，栈在fixture中而非产品，改用原子set-flags.py并重试成功。没有把该夹具500冒报产品故障，也没丢掉日志。后续离开／实际关闭标签和重开均另留证。

## 固定候选与版本身份

- HEAD `e301d84b0df01e40fd74f2269e7f26be8ba5c7f7`，混合工作区未提交；本人11路径差异见`candidate/previous-source-delta.json`和`owned-changes.patch`。
- `archive/engineering/ENG-20261127-006/qa-candidate.tar.gz`：**8948997 bytes**，SHA256 **`26764a4b1578e0f88ad81b28986bd81b9ed091e9f4fbae609a2fe325d3f188f2`**。
- 1039源码manifest SHA `cc166daf659fbeac060a893a5c44aa5b9515ffa701c5f2d8b53245f1be30d853`；360构建manifest SHA `c6647df7769fefcd70a7cec12e98033289e281bdce619d72745566e7658b1a8d`；identity SHA `a7272759cf8ecb9d5b825ddd0f07ee78d06946ddfb030825c3dec9287743660d`。
- 实际最终浏览器资源`/assets/index-B8CxfnGa.js`与本构建一致；原依赖锁／Python3.9.6和安装清单随包，未安装依赖；合成运行schema与核对随qa证据。
- 原B0及ENG002–005包不改，包不含数据／凭据／node_modules／venv；回退只反向本11路径，不删存量任务和来源，schema无新升级。新建路由回退时前后端同批恢复，不能留双正式API。


## 数据、备份与回退

正式库不涉及。本人改前文件在`archive/engineering/ENG-20261127-006/before/`。隔离空库／合成PDF，无schema新增；回退只还原本次差异，不重置工作区或删用户任务／草稿。旧任务保留，不自动续跑。

## 限制与交接

真实Ollama／独立QA／正式8421／原生设备均未验；新提测消息需独立确认最终正文，本轮Send只授权已展示的ENG008回执。


<a id="hof-20261127-006-r1"></a>
## HOF-20261127-006/r1：F06固定候选独立复测

请QA沿原统一计划F06/PD-AI-005，以本记录固定包独立核身份后走本页／全文一次点击、同步防双击／并发零多余任务、设置revision冲突、设置首载与开始／模型失败恢复、暂停当前段结束／刷新不续跑／同ID继续、关闭阅读器任务继续／重开读结果、完整来源和跳过页；对照原远程页全文预览和选区一次路径不变。中英窄屏／键盘／原生200%、真实Ollama及设备睡眠另列，未知NOT_RUN；真实外发／正式资料／发布须另沿已有授权。

F07停止确认、A01数据管理失败恢复、原NTE-A09独立失败与复制／下载BLOCKED仍开着；QA009旧B0子集11PASS/1FAIL/1BLOCKED不扩为24复合或最新候选放行。当前未部署8421，不能用源码／开发套件或模拟翻译器关闭独立验收。

## 交付复核

交付复核：`delivery-check.json`逐项核1399个源码／构建成员与包内SHA、当前源码一致；5份旧包不变，文档链接有效、通信编号唯一。721叶项保持，161已映射／560待核是证据覆盖而非完成率。ENG008已原文送达；新ENG009仅本地NOT_SENT，独立QA／真实模型NOT_RUN；测试标签12/13和18486已清理，不触碰他人18485／正式8421。

<a id="msg-20261127-eng-009"></a>
### MSG-20261127-ENG-009（完整本地提测通知，NOT_SENT）

MSG-20261127-ENG-009｜HOF-20261127-006/r1｜ENG → PM／QA
回复 MSG-20261127-PM-005、MSG-20261127-QA-009；承接原F06，合未发ENG007候选材料。
按用户明确授权已先plan后实现本机翻译一次开始：单一POST内部准备并调度原worker，旧preview路由/调用删除无别名；校验设置revision和单worker，冲突零额外任务。模型/目标/范围可见，双击锁、迟到隔离、原位失败重试、已有译文及来源保全；暂停/继续/关闭阅读器后台运行/重开沿原job，不自动继续旧暂停任务。远程页全文预览、选区一次路径保持；跳过页严格按false，不猜未知，完成摘要准确。
工程与固定身份：/Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-27-006-local-translation-start.md#hof-20261127-006-r1
固定包：/Users/boyden/Documents/PaperDesk/archive/engineering/ENG-20261127-006/qa-candidate.tar.gz，8948997bytes，SHA256 26764a4b1578e0f88ad81b28986bd81b9ed091e9f4fbae609a2fe325d3f188f2；1039源码/360构建、11路径本人差异，锁/环境/回退/QA-README在包内，旧包不改。
自测1610后端/1085网页/构建PASS，含67后端/35网页子集；IAB真实API/worker/存储/PDF加受控翻译器，走通一次全文、暂停刷新仍1次调用、同job继续、模型失败重试、菜单关闭失败仍可见、英文640px重试及关闭tab后完成/重开。4job/5译文/6次受控调用、2PDF SHA不变；零外部TCP，自有18486/标签已清，未加载扩展。夹具端口/短址/非原子flags问题与产品结果已分列，不冒报真实模型通过。
请独立接收新固定包并按原任务复测，原生200%/真实Ollama/设备睡眠/实际出口未验。F07停止确认与QA009 A01数据管理首载恢复仍待修；NTE-A09独立失败及复制下载BLOCKED不关。QA009旧B0子集13场景11范围内PASS/1FAIL/1BLOCKED，不扩成24复合或本候选放行。
MSG-20261127-ENG-008已按用户Send原文送达两方；本新提测通知本地NOT_SENT。未部署8421、未正式资料/真实外发/Git，不预写QA接收或通过。
