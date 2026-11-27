# ENG-20261127-004：模型连接测试与诊断分层

- 日期／时区：2026-11-27，America/New_York。
- 角色：兼任开发；包括协作代理的检查均属工程自测，不是独立QA。
- 授权：用户“继续开发”，接续原统一计划，不重复已完成B0、F16、F17。
- 需求：[PD-NET-004、PD-MCP-001](../PRODUCT_PROMPT.md)、[原统一计划](../product/2026-11-19-005-product-self-review.md#current-requirements-to-eng-20261127)，原工程F05/F14/F15评估见ENG-20261126-004。
- 通信入口：[角色通信入口](../COMMUNICATION.md)。编号已核未占用；共享混合工作区，本工作只认领下面行为差异，未提交。
- 状态：已实现／工程自测完成，固定候选待独立QA；未部署8421。

## Plan（实施前）

1. 为模型设置补唯一固定载荷连接测试：显式点击先同步有效配置，再复用现有模型传输发送最小文本。不得携论文、笔记、对话、自定义指令；不下载模型、不列模型冒充生成成功。配置缺项就近可达。
2. 结果就近显示未测试／缺配置／测试中／最近成功或失败及时间，详细范围按需展开；防重复点击与迟到结果串到新配置。保存、切换和进入设置不自动测试。服务失败保留原配置，不切换备用服务。
3. MCP测试反馈只简短报告本次结果与时间，协议／工具清单按需查看；保留原协议探测、权限、复制及真实错误。新建整理连接的权限表单差异本批不扩张实施。
4. 用受控传输测试固定请求范围、失败／重试／配置变化和脱敏；组件实际事件测试保存失败不发、重复点击、切换和卸载迟到结果。运行后端、网页回归与构建，隔离IAB验证实际入口。正式库、外部真实服务及8421不操作。
5. 固定源码／依赖／构建／运行证据，更新本记录、索引及功能总表，准备QA复测交接；未验证保持NOT_RUN，不以本次自测关闭旧独立QA项。

## 数据、备份与恢复

正式资料不涉及。改前文件镜像留在`archive/engineering/ENG-20261127-004/before/`；只恢复本工作文件差异，不能重置整个共享工作区。无schema升级；本批候选为隔离副本。

## 实际实施／验证

本人实际增量为相对ENG003固定候选的12路径，before镜像逐SHA核对原候选一致；不是把整个共享工作区认领为本人成果。两名内部开发agent分别负责后台和MCP／组件行为测试，均属开发自测。

| 改动及原因 | 入口／文件 | 行为边界 |
|---|---|---|
| 补模型一次连接测试 | `translation/connection_test.py`、`routes.py` | POST严格只接受已存revision和四个身份字段；不匹配409零发送。复用model_request/send_answer，30秒、1024输出预算、一次非流式请求；固定system/user，无论文／笔记／历史／自定义指令／搜索。不要求全文窗口，不写聊天／任务／资料。空或不完整输出不算成功，错误沿现有脱敏 |
| 原设置页就近测试和状态 | `ModelConnectionTest.jsx`、`ModelSettings.jsx`、`settingsAutosave.js` | click先复用原writer flush，再从controller即时snapshot取实际保存身份，dirty／冲突／保存失败不测试旧值。同步锁防双击，编辑版本与revision隔离迟到成功／失败，卸载不写UI。缺地址／窗口按钮直接展开原字段并聚焦，不复制配置；已配置Ollama不常驻安装下一步 |
| MCP诊断分层 | `McpSettings.jsx` | 一次短状态和本次完成时间，协议／工具默认折叠；保原后台协议探测、权限／授权／复制／实际最近调用时间。失败重试清旧成功详情 |
| 同类行为与双语 | 三项既有网页测试、新组件行为测试、新后台测试、en.json | 覆盖实际点击、saved identity、单次发送、保存失败、切换／迟到、卸载与原字段保全。时间仅本次挂载会话，重开如实未测试，不伪造持久历史 |

| 验证 | 环境与结果 | 证据 |
|---|---|---|
| `node --test tests/web/*.test.mjs` | 固定候选，**1063 PASS，0 FAIL／SKIP** | `web-all.log` |
| `.venv/bin/python -B -m pytest tests/backend -q --disable-warnings` | 固定候选，**1576 PASS**；5221条既有依赖warning | `backend-all.log` |
| Vite build | PASS；原大chunk提醒保留 | `build.log` |
| 后台专项／现有传输回归 | 75 PASS（包含在全量，不相加）；五服务HTTPX受控、401/403/429/503、配置CAS零发、密钥脱敏、非完整响应失败 | `model-connection-backend.log` |
| 模型组件真实处理函数／MCP呈现 | 10／12 PASS（全量子集）；点击、双击、flush失败、dirty、迟到成功失败、卸载、详情默认折叠 | `model-connection-test.log`、`mcp-settings.log` |
| 隔离IAB实际操作 | 18483真实settings/drafts/测试路由、提供方受控；初次未测试→成功→502失败→重试成功；等待中改模型旧结果不串；保存503时不发模型请求，恢复后当前模型成功；空模型禁用；缺地址按钮聚焦原URL字段；英文640px可读、scrollWidth625≤640、测试按钮75..173.89 | `gui/*.ax.txt`、截图、`requests.jsonl`／`model-requests.jsonl`、`english640.json`、`missing-address-focus.json` |
| 重开／资料／清理 | 有效自定义配置保留，重开未测试且零自动模型请求；7次明确测试发送，全部固定短句；papers/notes/chats/translations全0。own tab10关闭、viewport reset、18483已停止；未加载扩展无候选记录需清理 | `gui/reopen.ax.txt`、`data-verification.json`、`server.log` |

全量初轮1061通过／2失败：一项旧断言要求常驻Ollama安装说明，另一项清除密钥后不该再提示填写不可编辑字段；改正该提示分支并更新前者预期后重冻构建，最终1063通过。`web-initial.log`保留；没有删除失败用例。组件测试早期disabled布尔断言校正按DOM语义，非产品失败；后端没有失败重跑。

## 固定身份与回退

- HEAD `e301d84b0df01e40fd74f2269e7f26be8ba5c7f7`；混合工作区未提交。相对ENG003，12路径源码增量（详`candidate/previous-source-delta.json`、`owned-changes.patch`）。
- 固定包：`archive/engineering/ENG-20261127-004/qa-candidate.tar.gz`，**8469148 bytes**，SHA256 **`672cfded7a7e3f456ff910e41f1f2da7615183844188982b2e41250769a29092`**。
- 1034源码manifest SHA `8be483545bd3522b31328fd696e5df1fa3da63a86318b5894c7a36783c51e5d4`；359构建manifest SHA `fd6375986f6f0855c9434f52ad3d6ff3ea796b4a60001870ce9a580e00125c08`；identity SHA `119fd4b66725d467f506ecd5ce36467b1f056ab8a6cc8ee555588f23b453d423`。
- 浏览器实际资源 `/assets/index-Cj01QHmx.js`，与本候选构建匹配。依赖锁及Python3.9.6／已安装包清单在identity和python-installed.json；没有安装新依赖。
- 回退使用before及owned-changes.patch反向只还原这12路径；正式库／schema无变化，无需数据恢复。原B0／ENG002／ENG003固定包不改，既有失败、BLOCKED不关闭。不得用当前候选通过推断8421已发布。


## 限制与交接

真实模型、真实客户端、MCP GUI、原生200%、实际剪贴板／下载均NOT_RUN。模型／MCP测试时间只在当前挂载会话，不持久化历史。F15新建整理权限一次配齐roots／翻译许可、F05其他服务入口不在本批，不能关闭整组。Nature原来源缺项、旧Citation实际部署版本、NTE-A09独立复测及B0独立24 NOT_RUN仍保留。

本轮读取角色聊天：PM最新是原则移入DESIGN_META（六条／八项与PD规则仍有效），QA仍仅B0身份接收，未新增功能实测失败；没有把待QA改作通过。

<a id="hof-20261127-004-r1"></a>
## HOF-20261127-004/r1：最新合并候选交QA独立复测

沿原统一计划F05/F14及F15/E06，包含已实现的原B0/F16/F17源码，旧包只作历史证据。请求QA按固定包和原样例独立测试：模型设置正常／缺项／保存失败／409配置变化／快速双击／切换与迟到／重开、固定载荷与无资料写入；MCP成功／失败／重试／详情／权限未变；中英文／窄窗／实际200%分列。真实服务需要另沿既有外发规则批准，不能用mock冒充。原复制／下载BLOCKED、独立失败及未运行继续保留；仅固定身份和自测不关缺陷。不部署或改正式资料。

<a id="msg-20261127-eng-006"></a>
### MSG-20261127-ENG-006（完整本地通知，NOT_SENT）


MSG-20261127-ENG-006｜HOF-20261127-004/r1｜ENG → PM／QA
回复 MSG-20261127-PM-004、MSG-20261127-QA-007；承接原统一计划，合并原未发送ENG-005材料。
用户“继续开发”后已完成F05/F14模型固定连接测试及F15/E06测试反馈最小批。单击先同步有效配置，以revision/fields测试同一已存模型；只固定短句，无论文/笔记/历史/自定义指令，不自动测试/重发/切换服务；缺项原地可达，失败保配置，迟到结果不串新配置。MCP本次短结果+时间，协议工具按需，原权限和探测不变。测试时间仅当前会话，不伪造持久历史；F15新建完整授权流程及其他F05入口仍待做。
工程记录：/Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-27-004-model-connection-test.md#hof-20261127-004-r1
固定包：/Users/boyden/Documents/PaperDesk/archive/engineering/ENG-20261127-004/qa-candidate.tar.gz；8469148bytes；SHA256 672cfded7a7e3f456ff910e41f1f2da7615183844188982b2e41250769a29092；1034源码/359构建，12路径增量、依赖锁/环境/回退证据见包内identity及QA-README。原B0/ENG002/ENG003包不改。
自测1576后端/1063网页及构建PASS；隔离IAB真实settings/drafts/测试路由+受控提供方，走通失败重试、保存失败零发、等待改模型、缺项焦点、重开及英文640px。7次固定测试，合成空库资料计数全0；18483与自有标签已清理，未用扩展。不是独立QA/真实提供方通过。
请沿原统一计划复测固定候选及相关原样例；MCP GUI、真实服务/客户端、原生200%、实际复制/下载未验。B0独立24 NOT_RUN、原NTE-A09独立失败及复制/下载BLOCKED保持，不能用新自测关闭。最新本地候选包含原F16/F17，停止旧ENG-005单发避免重复，旧证据留档。
未部署8421，未改正式资料、真实外发或Git。请回明确接收、执行身份和逐项PASS/FAIL/BLOCKED/NOT_RUN；本通知本地备好未发送，不能预写QA接收。

交付复核：`delivery-check.json`逐项核1393个源码／构建文件与压缩包一致、当前源码匹配候选、三份旧包SHA不变、文档链接有效、通信编号唯一。功能树721叶项保持不变，155项有具体映射、566待核；这是证据覆盖统计，不是完成率。测试服务已停止，自有测试标签已关闭；通知NOT_SENT、独立QA NOT_RUN、8421未部署。

后续2026-11-27：原MSG-20261127-ENG-006未工具发送，停止单发；原672cfded…固定包与正文不改。最新合并提测转[ENG-20261127-005](2026-11-27-005-mcp-connection-setup.md#hof-20261127-005-r1)，不预写QA接收或关闭原未验。
