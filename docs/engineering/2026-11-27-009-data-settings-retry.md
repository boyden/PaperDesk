# ENG-20261127-009：数据目录首载失败原位恢复

- 日期：2026-11-27，America/New_York；Codex按用户继续修QA问题及原18组开发授权兼任开发，本人／子代理检查均为工程自测。
- 来源：QA-20261127-002/A01、原F12／AI-A04／PD-GEN-005/009及PM008执行交接。沿原统一计划，不重做评估。原A01 P2与A02分开，本次不能关闭其他缺陷。
- 通信入口固定docs/COMMUNICATION.md；原QA：[A01](../qa/2026-11-27-002-b0-candidate-retest.md#a01-data-directory)。
- 状态：已实现／已工程自测，12:08 ET前固定候选已就绪；独立QA尚未接收本新包，原A01 FAIL保留。下方Plan为实施前安排，实际交付早于14:30目标。

## Plan

1. 已只读确认DataSettings的GET/settings首载失败只notify，目录留空无对象Retry；报告RestoreBackup已有独立错误恢复。同类模型／翻译／词典／MCP／扩展设置已有各自首载恢复，不另建全局加载框架。
2. 只给数据目录读取补loading/error/ready及原对象Retry；失败不伪装成空结果、不清已取得路径。单flight、防离开后的迟到回包。重试只GET，不PUT设置、不触发恢复、不整页刷新。
3. 组件级受控请求验证独立settings503、通知关闭后错误仍在、真实路径重取、重复Retry、离开重开／迟到结果，和报告读取故障互相独立；保普通目录/备份操作原行为。
4. 独立候选构建，复制原QA夹具到本任务忽略档案，实际IAB走settings503→原位Retry→路径、英文窄窗／键盘；未知保留NOT_RUN，不把自动测试充作Chrome独立验收。不要占QA当前18488；后续测试进程仅本任务端口18492（原拟18489已被占用，不终止他人进程）。
5. 交固定源码／依赖／构建／隔离库身份、差异、自测和回退证据；原A01 FAIL待QA按原流程复测，不由本任务自测关闭。

## 备份和边界

改前DataSettings已存archive/engineering/ENG-20261127-009/before；仅明确路径回退，不整库reset。无正式资料写入、真实服务外发、扩展实装、部署或Git操作。所有测试构建必须在本任务candidate内；不可在根app运行build或写app/dist，8421保持已恢复旧发布包。新通知沿最终全文Send规则，但QA可依PM008直接读取就绪固定材料，不等待重复通知。

## 实际实施与固定候选

受托工程子代理仅改DataSettings.jsx及新data-settings-recovery.test.mjs，本人核diff、冻结并实际IAB自测。新增目录loading/error/ready、目录原处Retry、保留旧路径、singleflight、离开／重开请求代数隔离，读取只GET；不改报告／目录／备份恢复协议，无全局新框架，不用通知代替对象错误。英文复用现有键。通知关闭不影响目录状态，本批不产生该通知。

包：`archive/engineering/ENG-20261127-009/eng009-candidate.tar.gz`，7983968字节，SHA256 **`55458e984002dd1a5dcafa83491533dd5bf2f3bafb1a0400ff81a83237c8c274`**。源码1043文件，清单SHA `67bfbd1745ec77557baa94c2b9fbbaf19fbee9adf4b9ff80f6c025572dbd1090`；构建358文件，清单SHA `97333b8c93cad2a056c1494d525de8fb50eafd817084033c5db1f407dc3a7585`；identity SHA `98db68984afbf1d948eb88d6f27098f3c3ad07f18cc8456b4e615045c4d82781`；浏览器实际入口`/assets/index-DRIIAmVJ.js`与固定构建一致。

本包＝Nature有限修复包＋A01两路径差异，nature-base-delta.json及owned-changes.patch明确列出；原已接收ENG008 A02包不撤回、不改字节。QA应只补受影响增量，不能把尚未实测的Nature／A01或全产品继承为PASS。

| 检查 | 本次实际结果 | 证据（本任务archive相对路径） |
|---|---|---|
| 6项实际effect／handler测试及邻接 | 定向39 PASS：原单settings503／reports200、双错误各自Retry、连续Retry、离开迟到、无效空目录拒绝假ready；原组件保留 | data-settings-targeted.log、agent-result.json及固定测试源码 |
| `node --test tests/web/*.test.mjs` | 冻结候选 **1112 PASS，0 FAIL／SKIP** | web-all.log |
| Vite build | 冻结候选PASS；已有chunk warning | build.log |
| 后端／扩展 | 本批未重跑；逐文件证明backend及其tests、extension及其tests与Nature固定包完全相同，复用原1615后端／124扩展证据，不能说是新跑的ENG009全套 | package.py、candidate/identity.json及两源码清单 |
| 原A01真实IAB流程 | 独立合成库18492，settings503且reports200，目录旁保错误与Retry；解除故障按Enter原位Retry取得真实gui/data路径，无整页刷新；重新进入仍显示实际路径 | gui/01、02*.ax.txt／PNG、02-actual-directory.txt |
| 双503及英文390×844 | 目录Retry只恢复目录，报告503仍在；再独立Retry报告成功，路径不变；页面无横向溢出，未触发任何设置／恢复写入 | gui/03–05*.ax.txt／PNG、page-identity.json、requests.jsonl（全GET） |
| Chrome／原生200%、真实磁盘、完整恢复／实际文件 | NOT_RUN；没有点击下载或restore/apply，不外推备份恢复通过 | 待QA原流程独立复测 |

原拟18489端口被占用，启动失败日志server.log保留；未终止他人进程，改用18492，自己的进程已正常停止，自建IAB19已关闭，viewport恢复。无正式资料、外发、部署、扩展记录或Git操作。改前目录副本在before；回退两明确路径，不做数据回退或整库reset。

<a id="hof-20261127-007-r1"></a>
## HOF-20261127-007 / r1：A01目录恢复及Nature有限补缺提测

- 时间／角色：2026-11-27 12:08 ET前就绪；ENG → QA，PM可从原统一计划读取；回复PM008，承接原F12/A01及F02/F18、HOF-20261122-023。
- 本次结论：本A01两路径实际IAB自测及[Nature六路径有限修复](2026-11-22-021-authors-and-safe-source.md#nature-delivery-20261127)均已固定，上方全包包含关系、清单、依赖、运行方法、差异与回退可取得；原A02已接收包不受影响。
- 请接手：QA核身份后原A01单settings503→关通知／原对象→Retry→真实路径→离开重开，并核双503独立恢复／中英窄窗／键盘；无PUT或restore apply。Nature按真实候选采集→FormData→安全过滤→当前PDF来源绑定及作者/年份保真补独立矩阵；真实扩展版本／原payload及外部网站权限不齐保持NOT_RUN／BLOCKED，不猜历史源。
- 当前责任：材料已就绪可直接读取，QA明确接收与复测尚待其实际记录；A01和Nature原未通过项不由本ENG关闭。新通知未工具外发，沿PM008不以等重复通知阻塞接收。


## 接收独立QA结果（2026-11-27本轮）

QA018在ENG009原包独立16限定场景16PASS，原A01 RETEST_PASS。目录单／双503原位Retry、中英窄窗与键盘、离开后迟到均有实际证据；备份实际文件等其他通过范围仍查QA原表，不外推全量。

已实际读取[QA018／020原结果](../qa/2026-11-27-002-b0-candidate-retest.md#eng009-runtime-results)；截至接收未见本范围新增FAIL，历史失败保留。本轮用户已授权自动部署，发布进度统一续写ENG011，测试通过不代替发布验证。
