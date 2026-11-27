# QA-20261124-005：引用按钮实际结果与漏测复核

- 日期及时区：2026-11-24，America/New_York；角色QA，用户指出功能失败，要求解释前次为何未发现。
- 状态：本轮漏测原因／错误响应复核完成；实际短引用生成通过，用户BibTeX页面出现拒绝响应，BibTeX最终导入／RIS真实点击仍未完成。两路子agent结果已核对；不是引用功能整体验收通过。已读角色通信入口及QA索引，005未占用。
- 来源：用户截图圈出资料页Generate short citation／BibTeX／RIS。本图只能定位所指入口，不能单凭静态画面确认三个按钮全部失败或其根因。
- 前次覆盖责任：QA-003的“导出”只打开菜单，未下载、重开核对；QA-004四路仅复核视觉和已有证据，没有运行引用三按钮。前述检查不能作为此链路通过证明，本轮补实际点击与产物核对，不用增加agent数量冒充覆盖。
- 范围：三按钮前端→路由／响应→页面内容或下载文件→内容／失败反馈；先按计划检查隔离源，用户要求三个都查后另在其指定Chrome页面执行引用读取／本机导出。没有保存题录／笔记或改业务代码；阅读器自身的正常活跃阅读统计没有单独屏蔽，不宣称正式数据库全程零变化。不外发新内容。
- 证据：`archive/qa/runs/20261124-citation-action-recheck/`；版本、复现和根因在实际执行后追加。

<a id="parallel-citation"></a>
## 并行复核

用户先前明确要求多个agent检查，继续用于本次实际功能复核：root操作用户指定的Chrome页面读取引用／本机导出；后端子agent在独立合成库测三端点及Fetch Metadata请求头矩阵（MSG-QA-012→014）；前端子agent只读核对点击绑定及旧自动用例遗漏（MSG-QA-013→015）。子agent不操作正式服务／Chrome，不放宽或关闭安全校验，不改共享文档／业务代码／Git，只写同一archive中的英文证据文件；根agent核对合并。

## 为什么前面漏了

前次QA-003记录的实际动作是打开阅读器导出菜单、查看选项，明确未执行下载／重开；QA-004四个agent只复核视觉截图、矩形与源码。它们没有运行资料页的短引用／BibTeX／RIS三个入口，也没有观察真实Chrome默认动作、文件下载或扩展导入。增加agent数量没有补上这条实际覆盖。

现有后端用例直接TestClient GET，检查返回文字／字段；前端菜单用例检查href、点击事件和菜单关闭，停止在浏览器默认行为之前。将这些子集与真实出口链断开，是本次漏测原因。没有证据就只能记NOT_RUN／BLOCKED，不能把“有入口”“接口200”“允许默认下载动作”叫作用户已经取得可用文件。用户指出的场景应在日常任务检查里实际执行，本轮对此补证据和纠正范围，而非以原记录有未测声明代替应做的验证。

## 实际浏览器证据

| 项目 | 实际动作与结果 | 判定和证据 |
|---|---|---|
| 运行身份 | 用户正在使用的Chrome，127.0.0.1:8421/papers/fnfane；原先显示Translate，切Details后检查三入口。页面资产index-Cu2_AhN1.js／index-KjzdF5xP.css，与QA-004冻结前端同名 | 只核实际前端资产，不由同名推断后端内存源码身份；actual-runtime-and-result.json |
| 短引用 | 点击Generate short citation后出现引用段落和Copy按钮，保留资料页的作者、2024、题名、期刊和DOI | 本篇本次生成PASS；actual-short-citation-after.txt、actual-short-citation.jpg。没有测试Copy／剪贴板和其他论文 |
| BibTeX点击 | 点击实际BibTeX链接，等待download事件10秒未收到；原tab变为Zotero - Confirm Import，URL为Chrome扩展确认页，包含同一导出地址 | 确认接管发生，但不能算下载或导入成功。没有批准Zotero导入、没有修改扩展设置 |
| 工具边界 | 读取扩展页被URL策略禁止，返回论文页也被Chrome报告该页扩展UI阻止自动化；遵守限制，没有通过其他浏览器／隐藏协议读取或操作确认页 | 工具受阻与应用失败分开记。已请求用户关闭／取消扩展页；原确认tab仍存在，未擅自关闭用户tab |
| 用户后续错误页 | 用户提供另一篇BibTeX API页面截图；root随后只读核实该普通HTTP页面，正文为{"detail":"不允许跨站请求"}。该页与root点击的论文ID不同 | 用户实际BibTeX路径出现拒绝响应；actual-cross-site-error.json／.jpg、user-cross-site-error.png。不把两篇请求合并成一条已抓全的请求链 |
| RIS | UI链接及接口存在；由于原引用页被扩展UI接管，未在该真实Chrome链完成点击／下载／重开 | NOT_RUN／BLOCKED；不得推定与BibTeX完全相同，更不能填已通过 |

短引用结果与已保存题录一致不等同题录来源准确；资料页题名包含Check for updates尾缀，本轮未核原出版商记录，不给完整学术引用质量合格结论。正文复制只写入本机忽略的原始证据，不把论文正文写进本工作记录。

## A01：用户实际BibTeX导出路径收到跨站拒绝，引用出口没有闭环

- 类型／优先级：实际场景功能失败／兼容性与错误反馈问题，P1，关联PD-EXP-003；尚未修复／复测。
- 已确认的事实：用户本机BibTeX页面直接展示拒绝JSON；另一次root点击BibTeX时观察到Zotero接管。ReaderTools.jsx:107的短引用走同源fetch，而BibTeX／RIS为普通a链接，没有应用内下载结果或错误处理。真实失败不能只用接口子测试通过排除。
- 拒绝位置：冻结backend/app.py:40–48对不匹配Origin或Sec-Fetch-Site=cross-site返回403及相同正文；专用extension API例外不覆盖普通引用导出。这是预期安全控制，不能以导出修复为由关闭、全局放行或给任意扩展访问论文API。
- 根因边界：截图正文不能区分是哪条校验分支，也没有实际失败请求头／发起者证据。Zotero接管已观察，但不能断定它是唯一来源；不是所有导航都被拒，也不是三个入口全部失败。
- 工程评估候选：同源fetch导出、检查状态后生成Blob并以明确文件名下载，或提供应用内导出结果／错误反馈，避免失败导航直接替换阅读器。仅为候选方案；其Zotero／当前Chrome效果尚未验证，不是已完成修复，不授权绕过安全控制。
- 修复验收：真实Chrome从资料页分别生成简式引用、下载BibTeX／RIS；检查文件实际存在、可解析、条目和字段正确、阅读器可继续；普通下载和已授权的引用管理器接管分别给结论。验证取消／重复点击／失败重试／缺字段／中英特殊字符，以及跨站不匹配来源仍被拒。目标工具导入也未执行，不用文件名或HTTP200替代。

## A02：关键出口只有菜单／接口子集证据，缺真实用户任务验证

- 类型：测试覆盖缺口，不是新的业务实现缺陷。已在本记录说明责任和具体漏项，旧原始结果不倒改。
- 直接证据：reader-export-menu.test.mjs:101–103只触发合成onClick，确认defaultPrevented=false、菜单关闭、网络仍空；没有执行默认导航／下载。:15–16还主动禁止window.open／fetch。后端test_paper_authors.py:56–63、test_paper_terms.py:65–68、test_doi_keywords.py:117–118只直接GET后断言字段，没有真实浏览器头。
- 安全用例test_core_api.py:117验证其他库接口拒跨站，与导出成功用例没有串联。它们各自通过不能证明产品引用出口可用。前端／后端具体核对见[前端子agent原记录](../../archive/qa/runs/20261124-citation-action-recheck/agent-frontend-review.md)。
- 后续通过标准：每个导出入口分别保留实际点击、请求／失败响应、生成文字或下载产物、重开解析／目标工具导入证据，以及运行版本。安全限制或工具不支持时明确BLOCKED；没有执行一律NOT_RUN。截图美观、源码存在、自动套件总数均不替代该链路。

## 隔离后端请求矩阵

后端子agent使用QA-004的888文件冻结源、独立合成AppContext和FastAPI TestClient，所有socket连接关闭。执行app/.venv/bin/python archive/qa/runs/20261124-citation-action-recheck/agent-backend-matrix.py，30/30与预期一致；未请求正式8421、浏览器或任何外网，也没有改安全配置。

| 请求条件 | 短引用／BibTeX／RIS | 说明 |
|---|---|---|
| 无Origin／Fetch Metadata；same-origin fetch／导航；same-site或none导航且无异源Origin | 均200，15份响应 | 字段和BibTeX／RIS的reference.bib／reference.ris文件名通过；这是合成直接HTTP内容验证 |
| cross-site导航／fetch；chrome-extension Origin；不匹配的其他本机端口Origin | 均403，15份响应 | 全部返回同样“不允许跨站请求”；不能据此确定用户Chrome实际头是哪一种 |

证据：[矩阵报告](../../archive/qa/runs/20261124-citation-action-recheck/agent-backend-report.md)、[完整响应与断言](../../archive/qa/runs/20261124-citation-action-recheck/agent-backend-results.json)、[可重复脚本](../../archive/qa/runs/20261124-citation-action-recheck/agent-backend-matrix.py)、agent-backend-run.log。合成矩阵PASS不关闭A01，也不替实际文件下载／Zotero导入。

## 并行结果、交付与限制

- 后端任务/root/citation_backend_recheck以MSG-20261124-QA-014回复QA-012；前端任务/root/citation_frontend_review以MSG-20261124-QA-015回复QA-013。根agent已读取两份结果，核对矩阵、源码和实际页面证据；没有把静态推断变成已抓取的请求事实。
- 本人新增本记录／索引、更新内部通信状态，原始证据与用户附件副本放同一archive。未改业务代码、通用安全控制或用户题录／笔记，未批准外部导入、部署、Git提交／推送或发新消息给PM。
- 用户此前待确认的六项合并反馈MSG-20261124-QA-011保持原样，本次新增问题没有沿用旧授权外发。完整产品功能验收及实际RIS下载／导入仍未完成；原确认页需用户处理后才可继续该浏览器分支。


### 2026-11-24：统一计划交接修订

用户要求将视觉、简洁性、操作复杂度、导出失败和漏测统一反馈，并继续真实操作。现行交接为[HOF-20261124-008/r3／MSG-20261124-QA-016](2026-11-24-003-usability-task-audit.md#hof-20261124-008-r3)，加入[QA-006首批真实流程结果](2026-11-24-006-real-workflow-regression.md)。原QA-011从未发送，现仅本地替代；新完整十项稿待展示及用户Send，未通知PM、未关闭缺陷。上述历史测试结果保留。
