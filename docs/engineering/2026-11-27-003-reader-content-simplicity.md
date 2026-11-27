# ENG-20261127-003：阅读器内容与来源呈现简化

- 日期：2026-11-27，America/New_York；角色：兼任开发，内部开发agent的测试均属自测。
- 授权：用户本轮“直接开发”，继续原统一计划已明确的最小实现；不再停在评估／发回执。没有新增部署、正式资料、真实服务或外发／Git授权。
- 唯一需求：docs/PRODUCT_PROMPT.md；关联原统一计划F16／E02／E03、PD-AI-001/002/003、图窗与引文相关PD；详细差异沿ENG-20261126-004的F16原评估，不另定义需求。
- 角色通信入口：docs/COMMUNICATION.md。旧B0与ENG-20261127-002固定包保持不变；当前QA尚未运行旧B0的24功能场景，原失败／受阻不冒报通过。
- 状态：已实现／开发自测完成，新固定候选待独立QA；未部署；混合工作区，未提交。修改前web源码／测试快照和SHA在archive/engineering/ENG-20261127-003/before及before-manifest.json。

## Plan及实施前检查

1. **AI问题及来源**：用户气泡只呈原问题和实际选区／图片附件；沿同一provenance读快照、原图查看及定位，不删数据。回答保留唯一模型／实际覆盖摘要；缺字页详情收进查看来源，完整覆盖摘要已足够时不增加橙警告。全无正文、失败／部分／未知、PDF失配仍准确可见。
2. **图窗**：图和完整图注优先；低频窗口动作收入一个更多，帮助按需可聚焦，不常驻拖动教程；缩放／前后图／固定／定位等原能力保留。图像加载失败原窗重试，不要求关闭重开，也不偷偷重新分析整篇或换PDF来源。
3. **引文**：卡片只保一处明确定位，同一信息只表达一次；通用未在线核验说明按需，真实未识别／缺链仍有短状态。可靠链接显示目标短域名，安全协议和新标签保留，不联网查询／猜链接。
4. 对改前／改后入口实际操作与自动回归，覆盖正常／失败／重试／关闭／重复、来源保全、中英窄栏／键盘。浏览器未完成的如实NOT_RUN，复制／下载旧BLOCKED不继承PASS。
5. 新冻结源码／依赖／构建和差异、自测证据，更新本记录、原统一计划登记和功能状态。QA需独立复测，原候选不覆盖。

普通查看／定位／帮助零确认；更多菜单是可选入口，不承担授权。窗口操作和来源展示只使用现有动作／字段，避免新框架、双协议或持久模型。先核共享工作区和原评估，保留已有NTE-A09来源分层成果不重复实现。

## 实施与验证

实现中。核进行中问题刷新时发现原resumeRuns只恢复问题、不带来源，纸面上的“保留附件”尚不能覆盖该入口。现复用既有ai_turns身份从持久source读取给当前ai-runs的provenance，前台只用于附件阅读，body仍null、不增加重发能力；没有新持久模型、第三方请求或正式资料变更。单独补在途→刷新→完成的来源保全回归。

已完成统一冻结、整批回归及隔离GUI子集；自测不代独立QA。本人差异仅相对上一固定候选的19路径，源码前快照逐SHA与ENG002原包一致；不是把整个混合工作区记作成果。

| 本人实施及原因 | 入口／文件 | 结果及边界 |
|---|---|---|
| 问题与回答分层，实际附件按需看 | `shared/AiAnswerSource.jsx`、`reader/AiChatMessage.jsx`、来源CSS | 普通问题不再整套来源／覆盖／缺字页；实际选区完整可展开，附图只开已存PNG，不从当前PDF重裁。待发送／失败选区也可看全文，原问题未删 |
| 正常缺字页不额外橙警告 | `AiAnswerSource` | 43/45覆盖摘要保留，42–43收进查看来源；实际全无正文、失败／部分／未知、PDF失配保留直显。图像输入不因没有附页文字误报正文错误 |
| 图窗内容优先与原窗重试 | `FigureViewer.jsx`、`figure-window.css` | 更多收低频窗口动作、帮助按需；缩放／前后／提问／固定／定位保留，原图注字号未缩。Retry重挂同源图片，按source＋attempt隔离迟到事件；不触发重新分析 |
| 引文一次定位、说明按需、真实域名 | `ReferenceCards.jsx`、`reference-cards.css`、`shared/referenceLinks.js` | 卡片一处页码定位；Source详情默认关闭；缺链与未识别短状态不混淆。不猜外链，显示实际HTTP(S)目标hostname、保留新标签与安全检查，本地优先和复制／原文入口保留 |
| 在途刷新保实际附件 | `asking.py`、`chat_records.py`、`ReaderPage.resumeRuns` | Run仅持已有turn_id，按paper_id读取原持久来源，同已存聊天provenance；无可靠来源明确unknown，不带请求body／密钥，不跨篇，不新建来源表。前台恢复body仍null、不增加重发能力 |

三名内部开发agent分别负责图窗、引文和在途来源后端，主代理完成AI呈现／恢复接线、共用词条、全量回归、隔离GUI、候选及记录。全部是ENG开发自测。

## 验证与证据

原始证据统一在 `archive/engineering/ENG-20261127-003/`。

| 检查／命令 | 实际环境与结果 | 原始证据 |
|---|---|---|
| 候选 `node --test tests/web/*.test.mjs` | **1052 PASS，0 FAIL／SKIP**；含架构E2、菜单／键盘／指针／旧图片回调、引用来源与附件／笔记回归 | `web-all.log`；图窗31／引文21等定向是同套件子集，不另相加 |
| 候选 `.venv/bin/python -B -m pytest tests/backend -q --disable-warnings` | 最终 **1543 PASS**，5221条既有依赖warnings | `backend-all-final.log`；在途来源定向57 PASS是子集 |
| 首次后端失败与恢复 | 初次1542 PASS／1 FAIL在MCP探测的依赖预检：候选没有映射已安装的mcp/node_modules，尚未运行探测。保留原断言，补既有SDK映射后定向1 PASS，再完整1543 PASS；不是修改断言或跳过 | `backend-all.log`、`backend-probe-recheck.log`、`backend-all-final.log` |
| Vite构建 | PASS；只有原有大chunk提示，未写本机服务app/dist | `build.log` |
| IAB问题／来源 | 普通问题无附件／来源框；选区两段全文可看、原图PNG可开；43/45无橙警告，详情精确42–43；保存后阅读态及来源原图仍在 | `gui/ai-initial.ax.txt`、`coverage.json`、`question-selection.ax.txt`、`question-figure.png`、`saved-note-source.ax.txt` |
| IAB图窗 | 受控crop503→原窗同URL Retry实际200加载；更多／帮助／Esc仅收帮助、收起／展开、放大、下一图及定位第6页实际通过。图注完整、原11px未缩；源事件竞态以自动测试补验 | `figure-failure.ax.txt`、`figure-recovered.json`／`.png`、`figure-help.ax.txt`、`figure-located.json`、请求日志 |
| IAB引文 | 控制目录样例：一处定位、来源默认关闭可展开、无链仍准确、真实href域名／安全target属性；实际定位到45页并关卡 | `reference-popup.json`、`reference-source-details.ax.txt`、`reference-unlinked.ax.txt`、`reference-located.json` |
| IAB在途刷新 | 合成Waiting Run＋真实持久source读取；刷新后原问题／原图仍可看，未恢复body或重发；不是实际模型生成／完成或取消验收 | `running-before.ax.txt`、`running-after-refresh.ax.txt`、`running-image.ax.txt`／`.json` |
| 英文640px | 图窗边界8..632、全部按钮／手柄未越屏，菜单和完整图注可用；英文引文状态／来源／定位可见 | `english-figure-640.png`／`.json`、`english-figure-controls.json`、`english-reference-640.png` |
| 只读资料核对 | 两PDF实际SHA＝初始存储SHA；一笔新存AI笔记与原turn的问题、图像字节及文件身份一致；零AI／翻译执行请求；目录为合成响应，PDF／crop及source读取为本地真实实现 | `gui/data-verification.json`、`schema.json` |

自动、IAB、真实服务分列。两次定位器错误（summary角色匹配、SVG也算img）经新AX限定正确目标继续，不记应用失败；没有失败后反复盲点。当前轮没有安装／加载扩展，零extension测试记录；IAB9已关、viewport已reset、18482已SIGINT停止，见 `cleanup.json`。

## 未测与不外推

- 独立QA、本机正式Chrome、原生200%／全屏、触控／设备、真实AI／出版商／词典／翻译均 **NOT_RUN**。
- 正文锚定 `ReferencePopover` 的实际GUI未跑；本轮实测是列表打开的 `ReferencePopup`，共用组件自动覆盖不能外推实际正文点击通过。实际新标签载入、引文复制与文件落盘未跑；原复制／下载BLOCKED不改成PASS。
- 真实AI发送→流式完成／停止／失败→刷新整链未做本轮真实服务GUI；后端受控测试与合成在途展示分列。
- 图表／参考文献识别质量不由合成目录证明。300／440窄栏及浏览器200%未穷举；本轮GUI为中文普通窗和英文640px。
- B0原24独立场景仍NOT_RUN；NTE-A09及其他旧QA失败等独立QA新候选复测，不由本次套件或计划关闭。其他F02–F18不因F16局部交付关闭。

## 实施前／交付前复核

plan先于业务修改；核原F16、E02/E03与唯一PD，没有新增产品取舍／确认。交付核来源／动作可达、19路径本人差异、源码／锁／构建／schema和实际浏览器入口；依赖锁未变，无新schema／框架／兼容别名。旧B0及ENG002固定包SHA核原样不变，原包各自历史结论不继承成新独立验收。


## 数据、备份与回退

不涉及正式资料操作。源码前快照可逐文件对照撤销本人改动，不覆盖共享工作区他人修改。测试仅合成／隔离资料；不改旧固定包，不写8421的app/dist，不加载正式扩展。

## 限制与交接

已实现与自测；新候选及本地提测材料见下，外发未执行。本轮按用户“直接开发”推进，未把等待外发当成开发前置。未部署，自测非独立QA。


<a id="hof-20261127-003-r1"></a>
## HOF-20261127-003 / r1：最新阅读器合并候选独立复测

- 日期／角色：2026-11-27 10:21 America/New_York；ENG兼任开发。接收QA（01a1eb3a-005b-7590-a56f-55af3d64b4ca），PM知悉（01a1eb30-69c1-7e83-beac-614003e4c5ce）。
- 类型：提测；关联原统一计划F16／E02／E03、PD-FIG-003/004/005、REF-001/002、AI-001/002/003；包含此前ENG002笔记实现。其NTE-A09／F17/E05提测内容合此最新候选，避免重复要求QA跑旧源码。
- 授权：当前用户“直接开发”涵盖本轮实现／自测；正式库、真实外发、部署及Git未授权。原ENG004未发草稿停止单发，待发通知统一MSG-20261127-ENG-005；没有实际发出或QA接收。

请QA沿原样例独立复测：真实问题／选区／图片→pending／刷新→已存问题／回答来源→保存／查看／编辑同ID；43/45、缺页42–43、全无正文／未知／失败／旧PDF；图窗初次及重复打开、控制503原窗Retry、迟到图片、窗口更多／帮助／键盘／拖动、切图／固定／定位；引文Popup及正文Popover的一次定位、原始条目／域名／缺链／未识别与真实文件。中英、窄栏／原生200%、实际粘贴、下载文件及真实服务独立列状态。原B0包及其24场景按原身份另保留，不以本合并包替其旧运行结论。

- 固定包：`archive/engineering/ENG-20261127-003/qa-candidate.tar.gz`，7972377 bytes；SHA256 `dc16461fda28baac4845587ba394ea5b0fb5a42487ad4b5ee14b115efaf37e17`。
- 源码1030文件清单SHA `cb7a8a1772db31b73a10f02243efb7c6bc880a0f1677c58e08e1db19bece30af`；构建358文件清单SHA `270307f96e62f6084d28e8170caec7eebf362c4fb6aa09dac2e83e0e71c0c0ab`；identity SHA `d7d62e124553ac8d160036a57781fdf806ce3086c1f3c5681352fce633a9aee5`。
- 包内源码／差异、锁／Python已安装版本、schema与运行说明、受控样例；不含正式资料、密钥、DB、node_modules或虚拟环境。临时18482，阻断出站TCP、无真实服务。GUI实际入口 `/assets/index-BYmu_Qx7.js` 与包内字节一致。
- 验证见上；回退只对照本次19路径before及补丁撤本人增量，重新构建隔离候选，不触原固定包／正式资料或覆他人共享改动。无schema／资料迁移需回滚。
- 期望：请接受并给独立复测记录，或具体缺项；接收、执行、结论及缺陷关闭留待真实发生再登记，不预写QA编号／PASS。

<a id="msg-20261127-eng-005"></a>
## MSG-20261127-ENG-005本地待发正文

```text
MSG-20261127-ENG-005｜HOF-20261127-003/r1｜ENG → PM／QA
回复：MSG-20261127-PM-004、MSG-20261127-QA-002及MSG-20261127-QA-007；原ENG-004未发稿合此新候选，不重复单发。
按用户“直接开发”，原F16／E02／E03已实施：问题只留实际附件、回答集中覆盖及来源；缺字页按需查看；图窗低频动作／帮助收拢、原窗重试；引文一次定位、真实域名、来源说明按需。并修在途刷新丢附件，复用持久turn来源，不恢复请求body或重发。含ENG002笔记修复，原数据与固定包不改。
开发自测1543后端、1052网页及构建通过；IAB受控目录／在途服务、实际PDF/crop/source及中文／英文640px子集已测。正文Popover GUI、Chrome／原生200%／真实服务／实际粘贴下载未验，原BLOCKED及旧QA失败／B0独立24 NOT_RUN保留。
请PM沿原计划登记、QA按原样例独立复测并回复接受或缺项。固定源码／依赖／构建／运行身份、自测／未测项和回退：
/Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-27-003-reader-content-simplicity.md#hof-20261127-003-r1
未部署8421、未动正式资料／真实服务、未推送Git；不扩大授权。
```


2026-11-27后续：原MSG-20261127-ENG-005未工具发送，停止单发；原正文与dc16461f…包均不改。最新合并候选及待发通知转由[ENG-20261127-004](2026-11-27-004-model-connection-test.md#hof-20261127-004-r1)承接，未据此预写QA接收或关闭原未验／失败。
