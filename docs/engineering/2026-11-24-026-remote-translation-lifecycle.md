# ENG-20261124-026：远程翻译取消与补缺

- 日期与时区：2026-11-24，America/New_York。
- 角色：本聊天架构师兼任开发／内部子任务，开发自测不冒称独立QA。
- 来源：用户明确要求“按评估方案开始开发，做好测试和工作记录，完成后交QA复测”；[ENG-023评估](2026-11-24-023-qa-r3-repair-assessment.md)、PM-002/r3、HOF-007/r3。
- 本次范围：U15/U16及U04统一结果UI；持久段身份、前台生命周期与取消提交边界。
- 固定通信入口：`docs/COMMUNICATION.md`（角色通信入口），本记录文件名与编号保持一致。
- 当前状态：源码与根接线已完成，十组最终开发自测199 PASS；待整批固定候选独立QA，与评估阶段及早先中间候选区别记录。
- 授权边界：本机源码、隔离合成测试及工作记录；不操作正式库／真实提供方、不部署或Git推送。完成固定候选后交QA复测，实际消息仍按AGENTS最终正文批准规则。
- 版本身份：混合共享工作区，起点及源码指纹见 `archive/engineering/ENG-20261124-024/before-source.json`；既有ENG-019～022许可证／词典与其他聊天改动保留原归属。

## 实施计划

1. 固定页／段、提供方配置、PDF SHA 与设置指纹；先完成取消和前台失联提交门槛。
2. 远程每段只消费一次当前前台能力；只补未发送／明确失败段，unknown 不自动重发；本机 Ollama 仍后台继续。
3. MCP 保留连接权限、request_id 账本与 operation 绑定，业务队列迁入同一 translation 领域；旧表一次转换后删除，不留双读双写。
4. 当前浮窗／面板与历史共用一个完整结果展示，历史负责导航；保存沿同 result_id／note_id，保留草稿与来源。
5. 隔离模拟 503／慢响应／取消晚回、重启、备份及迁移；固定候选交独立 QA。

## 实际实施

| 本人改动与原因 | 文件或入口 | 数据是否已应用／行为结果 |
|---|---|---|
| 新建唯一远程任务与 unit 队列，冻结原文／请求／来源／配置／PDF；generation 与一次性 dispatch token 保护派发和提交 | `app/backend/translation/remote_tasks.py` | 仅在合成临时库升级；无正式库操作。每次 next 最多一段；GET、刷新、重启及恢复无执行能力 |
| 共用 provider unit 发送、提交门槛与错误分类 | `app/backend/translation/execution.py`；`service.py` | Web 与 MCP 复用领域执行。取消、失联、异常、截断、空译文分开；unknown 不盲重发 |
| 审核快照带 PDF SHA；设置／PDF 变化拒发；空页不产生翻译请求；remote API 路由及 local migrate 接入 | `plans.py`、`routes.py`、`jobs.py` | 原本机 worker/loopback 校验保持；远程 page/full 的已批准 run 仅建任务，next 才逐段发送 |
| MCP 只维护绑定和委托权限，旧任务与 unit 单次转换为领域模型后 DROP 原两表 | `app/backend/integrations/mcp/translations.py` | 保存旧 result_id、batch、成果与 unknown；旧批准不导入，保 request_id 幂等与权限复核，不新增 web Send |
| 任务面板区分本机后台与远程前台、补缺打开原审核弹窗；历史不同时重复完整正文，保筛选选择与来源定位 | `TranslationPanel.jsx`、`TranslationHistory.jsx`、`remoteTranslationClient.js` | ReaderPage 由根代理按 `archive/engineering/ENG-20261124-026/reader-integration.md` 接线；浮窗／草稿组件未重建 |
| 历史下载复用受控同源、精确 MIME 与服务器文件名出口 | `TranslationHistory.jsx` | 使用 ENG028 的 shared/controlledDownload；未修改其公共 helper |
| 按根协调删除旧 chats writer/API，转唯一 chat_records；AI answer_id/turn_id 与备份 owner hook | `service.py`、`routes.py` | AI 来源模型由 ENG027 负责，本记录仅认领被要求的接线 hunk |
| 可携带数据库只投影暂停任务及非秘密配置；remote running→unknown、无 dispatch；local running→pending | `service.portable_backup_rows/merge_backup_rows` | 源库不修改；settings portable 表范围和 restore 总线由 ENG025 接入 |
| 删除文献前取消 provider 请求并等待结算；超时拒绝删除 | `remote_tasks.Requests/cancel_paper` | 根代理接 AppContext registry、MCP context 与 DELETE hook；锁外等待，晚结果不能落成功 |

共享工作区既有 AGPL、词典、字典音标、其他角色的 AI／备份／UI 差异保持原归属。未把整份共享差异记为本人新成果。

### 当前协议与数据身份

- 新领域表：`remote_translation_tasks`、`remote_translation_units`，所属域为 translation。任务 `id` 是执行身份，`batch` 保历史逻辑批次；单位 UUID 同成功 `result_id`，按 seq 排序。attempts_json 保每代开始／结束及 outcome。
- MCP 唯一绑定表：`mcp_translation_bindings`，归 integrations；只含 operation、connection、paper、task、retry 链及 reused 身份。原 `mcp_translation_tasks/units` 只出现在一次性转换段，转换后移除。
- `jobs.migrate` 调 translation 域 migrate；启动清除 dispatch_hash、递增 generation、运行段置 unknown，已完成结果不改。
- 前台 POST `/api/remote-translations/{tid}/next` 消费一次性能力；GET 与历史从不返回该能力。丢失当前调用栈不能隐式续发。
- `/retry-preview` 只列 pending/error 的实际完整请求；新 Send 绑定 generation 与 unit IDs。completed 不发送／不覆盖，unknown 原位保留。
- MCP execute/retry 仍用已授权委托，不增加 web Send；领域 drive 每段复核连接权限与取消。

## 验证与证据

只用 pytest 临时库、合成 PDF、httpx MockTransport 或注入协程；没有真实提供方请求。所有检查是开发自测，不是独立 QA。

| 命令或操作 | 实际结果与适用范围 | 原始证据 |
|---|---|---|
| `PYTEST_DISABLE_PLUGIN_AUTOLOAD=1 PYTHONPATH=app app/.venv/bin/python -m pytest app/tests/backend/test_remote_translation_lifecycle.py app/tests/backend/test_mcp_translations.py app/tests/backend/test_model_translation_chunks.py -q --disable-warnings` | 中间候选 36 PASS；后加 registry 删除等待用例须完成根接线后重跑 | `archive/engineering/ENG-20261124-026/backend-lifecycle.log` |
| 六组翻译／本机任务 focused suite | 中间候选 99 PASS / 1 FAIL：原本机任务不在 portable 表范围，已向 ENG025 定位并补投影；修复后待再跑 | `archive/engineering/ENG-20261124-026/backend-focused.log` |
| `node --test app/tests/web/remote-translation-client.test.mjs app/tests/web/translation-panel-layout.test.mjs app/tests/web/translation-panel-menus.test.mjs app/tests/web/translation-history.test.mjs app/tests/web/request-preview-actions.test.mjs` | 34 PASS；逐能力、不重发、刷新无续发、关闭后不发第二段、当前／历史正文唯一及保存 identity；随后选择记忆小改须复跑 | `archive/engineering/ENG-20261124-026/web-focused.log` |
| 定向 `git diff --check` | PASS（共享后续更改需根冻结后复核） | 本机工具输出；最终 manifest 将补记 |

新增生命周期断言包括：Send 建档但零外发；GET 无能力且零外发；已用 token 409；取消后晚成功／晚异常不入成果；断联暂停；503 后仅 page2/3 补缺且 page1 行逐字段未变；同页多段的精确缺口；unknown 排除；旧补缺预览失效；重启撤销批准；备份投影不改源；设置／PDF 变化拒发；旧 MCP 表单次转换、成果原 ID／batch 不变。删除等待与不合作 provider 的超时拒删测试已写，待根完成三处接线后执行。

测试辅助函数为显式 `translation_contract_helpers.run_reviewed_translation`，仅当前测试主动调用 next；没有拦截 TestClient、包装整个 client 或保旧运行协议。旧取消断言改为 unknown 与不落成功，未把旧行为继续当 PASS。DOMPurify SSR stub 仅在固定合成文本的渲染测试中临时启用，不改生产消毒逻辑。

## 数据、备份与恢复

未操作正式资料、真实 API、8421、部署、Git 暂存／提交／推送。一次升级只在临时库和可丢弃合成旧表验证；原始论文及正式数据库均未写入工程记录。

恢复只还原来源与成果，不还原派发能力。remote task 的非终态变 paused、dispatch_hash 清空且 generation 递增，running units 为 unknown；本机任务保后台继续语义，但恢复时暂停待用户继续。旧 MCP 转换保成果 id／batch，无旧业务双写路径。

代码回退仅按本任务 source manifest／个人 hunk；不得 reset 共享工作区。若未来正式库执行一次旧队列升级，须先做可验证的个人数据库备份；旧表删除不能单独回退而保新双队列，需成套恢复升级前副本和源码。

## 限制与下一步

- 根代理完成三处 AppContext／MCP 构造／DELETE 接线后，重新跑全部六组与 registry 用例，追加最后结论及源指纹。
- QA 尚未独立复测。IAB／Chrome、实际刷新关闭、实际下载、真实 503／慢响应提供方与真实 Ollama 都 NOT_RUN；模拟 PASS 不替代这些结论。
- 原 QA 固定三页包需按“先 page1 成功，再 page2 503／未知，再 Send 仅补缺”复测，核 provider 请求日志、result_id、note_id、完整导出文件与取消代身份。
- 当前结果浮窗／历史单一正文的浏览器焦点、编辑草稿守卫及移动链，需固定构建后由 QA 实测；本轮仅组件与客户端模型测试。
- 文档根索引、FEATURE_STATUS、COMMUNICATION 及正式对外提测由根代理维护。子任务内部协作不冒称 PM／QA 已接收；本记录不充当外发批准。

## 协作与交接

本次接收：根代理已登记 MSG-20261124-ENG-018，按用户授权兼任开发实施 ENG023 的 U15/U16/U04。角色通信入口固定 `docs/COMMUNICATION.md`。

交 QA 的候选需根冻结源码、依赖、构建、运行与数据身份；本记录和 archive 给出本人贡献、自测及未测项。Reader 接线与英文词条分别位于 `reader-integration.md`、`labels.en.json`。实际发给 PM／QA 的最终正文仍由根展示并等用户 Send；本子任务不自动外发。

## 追加记录：根接线待落盘的交付边界

最后一轮 domain `Requests/cancel_paper` 及 required MCP `context` 参数已完成。为遵守根代理的共享文件独占约定，没有自行改 AppContext、mcp/access.py、library/routes.py；三处准确 hunk 在 `archive/engineering/ENG-20261124-026/registry-integration.patch`。在根应用该 patch 前，App 装配会因缺 context 参数不能收集完整后端测试；这不是已通过的候选，不得拿此前中间 PASS 冒称当前全量可运行。

独立于 App 装配，`registry-isolated.py` 对真实 AppContext 的临时合成库执行了两个实际领域路径：合作 provider 客户端退出后才结束等待；不合作 provider 超时409且文献保留，释放后晚成功仍不落成果。两项断言 PASS，日志 `registry-isolated.log`。该脚本测试初始化显式创建 registry，不是生产兼容路径或旧构造回退。

后续补入：旧 reader 的 pause/abort 带 expected generation，不能暂停新批准的 attempt；registry 按 `(task_id, provider_task_id)` 保留所有在途请求，避免新 attempt 遮盖旧在途请求；新结果 `anchor_sha` 固定为批准时 PDF SHA，PDF 更换后的晚成功保留在旧文件来源下、后续段拒发。未知旧 MCP PDF 身份只从旧 snapshot 或已存 anchor_sha 取证，不拿当前 PDF 猜测；缺证旧任务仍暂停且禁止补造来源。

新增上述边界的 pytest 用例，根接线后须一并执行。中间候选原日志另存 `backend-before-integration.log`（99 PASS/1 FAIL）及 `backend-before-registry.log`（36 PASS），避免覆盖后混称最终结果。最新网页五组 34 PASS（`web-focused.log`）；语法编译和本人定向 whitespace 检查 PASS。本人文件当前 SHA-256 与大小见 `source-manifest.json`；根后续接线及所有共享变更完成后必须重新固定整批源码身份。

## 追加记录：根接线后最终开发自测

根代理通过 MSG-20261124-ENG-031 通知已完成接线：AppContext 持有每库 registry、MCP 构造传 `context=ctx`，删除 hook 放在 library.records.delete_paper 自身用例中、在等待期间不持数据库锁。该放置替代 archive patch 的路由插入建议，保持路由不跨域调用。ReaderPage 的前台能力链与历史 draft guard 也由根负责集成。上述旧“接线未落盘”记录是此前当时状态，本条已解除其阻塞。

最终实际命令：

```sh
PYTEST_DISABLE_PLUGIN_AUTOLOAD=1 PYTHONPATH=app app/.venv/bin/python -m pytest app/tests/backend/test_remote_translation_lifecycle.py app/tests/backend/test_mcp_translations.py app/tests/backend/test_model_translation_chunks.py app/tests/backend/test_translation_history.py app/tests/backend/test_translation_task_notes.py app/tests/backend/test_translation_jobs.py -q --disable-warnings --maxfail=5
```

结果 **105 PASS，5 warnings，14.65秒**，原日志 `archive/engineering/ENG-20261124-026/backend-final-focused.log`。新增的删除等待、超时拒删、旧 reader 取消不干扰新代、PDF 替换后晚回保原 anchor、空页范围、旧 MCP 转换及本机任务完整备份到新临时库的恢复都已在此组中执行，不再只是已写测试。网页五组最近 **34 PASS**，日志 `web-focused.log`；本人定向 `git diff --check` 与六个 Python 模块语法编译 PASS。

最终本人文件及根接线文件 SHA-256 分别记在 `source-manifest.json` 的 `files` 与 `integration_owned_by_root`；后者仅作为本次自测依赖身份，不认领为本人修改。源码仍在混合共享工作区、未提交，根应在所有角色停止修改后重新冻结全批身份。

独立 QA、Chrome/IAB 实际刷新关闭／下载、真实远程服务与真实 Ollama 仍 **NOT_RUN**。本轮没有操作正式库、真实外发、8421、部署或 Git；开发自测不替代 QA，也没有自动向 PM／QA 发送消息。根完成统一候选后可按 HOF-007/r3 的原三页包、受控503／慢响应和组合恢复链复测。

## 追加记录：ENG033–038 冻结前相邻回归修复

根全后端收集发现测试仍导入旧 adapter `classify`；已直接改为唯一领域 `execution.failure` 的 `(code, message, unknown)`，未恢复别名。原通用连接错误丢失实际 host 的回归已修复：model 取该快照 base_url，engine 取 translation_url；只有真实 loopback Ollama 获得启动提示，remote Ollama 和词典／翻译引擎不借用本机指导。模型错误继续沿原 `service.request_failure` 保鉴权、quota、rate limit、read timeout 与原始 provider 详情的实义。page/full 保页码／请求序号前缀，并显式使用现行 next 协议测试失败状态，不把逻辑失败改为成功。

词典共享执行时曾覆盖原 `LookupFailed` 和 HTTP 具体信息；已增加当前唯一 `service.engine_failure` 消息投影，并由领域分类器按实际 dictionary mode 使用。查无此词、无法识别 Bing 网页、HTTP 302／503、Merriam-Webster 密钥订阅／设置指引和稍后重试信息保持原断言。失败仍消费 token，必须新 token 才显式重试；未另建发送循环。`test_request_review` 两处手写 compatible 假模型明确 `reasoning_effort=''`，避免继承默认 Medium 导致模型准备失败；原内容、零请求与重试断言不放宽。

根受控 GUI 发现 engine 补缺预览显示无关 AI model／`zh` 和错误的模型上下文文案；按 ENG034 修复为：只有 AI 带 model，语言显示既有标签；普通引擎按段发送次数；默认正文保全部缺译文字，去掉 HTTP JSON。AI 仍保全部冻结 system/user 文字。新增 Microsoft 长页缺段完整性与无无关 model 断言，compatible／Claude 保冻结指令及全文字断言，组件验证完整来源行与 Send 可见。

任务错误使用唯一 `apiErrorMessage` 做当前语言投影；补静态词条及页／段、request host、HTTP 的递归 envelope，host、页码和计数原样保留。新增测试覆盖 English 取消、503、模型连接失败和 dictionary HTTP302，以及中文／缺译表时原文不变。新词条交根合入 `labels.en.json`，没有直接修改根独占 en.json。

按 ENG038，只将 `translate_page/full` 投影到文档任务面板；dictionary/selection 仍统一执行，全部成果继续出现在历史。两个真实临时 fixture 经实际 GET 列表和历史查询验证此边界，避免出现只能 Send 而实际需要 lookup/selection 显式动作的错误入口。

最终汇总命令（仅合成临时库与模拟传输）：

```sh
PYTEST_DISABLE_PLUGIN_AUTOLOAD=1 PYTHONPATH=app app/.venv/bin/python -m pytest app/tests/backend/test_remote_translation_lifecycle.py app/tests/backend/test_mcp_translations.py app/tests/backend/test_model_translation_chunks.py app/tests/backend/test_translation_history.py app/tests/backend/test_translation_task_notes.py app/tests/backend/test_translation_jobs.py app/tests/backend/test_bing_dictionary.py app/tests/backend/test_english_dictionaries.py app/tests/backend/test_request_review.py app/tests/backend/test_model_request_failures.py -q --disable-warnings --maxfail=5
node --test app/tests/web/api-error-message.test.mjs app/tests/web/translation-panel-layout.test.mjs app/tests/web/translation-panel-menus.test.mjs app/tests/web/translation-history.test.mjs app/tests/web/request-preview-chunks.test.mjs app/tests/web/request-preview-actions.test.mjs app/tests/web/remote-translation-client.test.mjs
```

结果：**后端199 PASS，5 warnings，13.57秒；网页47 PASS**。原日志 `backend-final-regression.log`、`web-final-regression.log`；均在 ENG026 archive。此前 notes/origins 重命名收集暂阻由数据角色完成后解除；本人未恢复删除名单、旧模块或 stub。根 GUI 模拟结果保根证据归属，不在此冒充本人浏览器测试。

已刷新 `source-manifest.json`，含本人行为相关文件和根接线依赖身份。源码停止修改，交根全批冻结。上述开发自测不等于整项目全量或独立 QA；真实服务、实际 Ollama、正式资料、部署和 Git 均未执行。
