# ENG-20261124-019：AGPL许可、第三方声明与韦氏标志

- 日期与时区：2026-11-24，America/New_York。
- 维护人／角色：本聊天架构师兼任开发；验证记开发自测，不冒称独立QA。
- 来源：用户明确要求按AGPLv3补齐许可与第三方声明、处理韦氏Logo，暂不公开仓库。
- 范围：许可文本与元数据、依赖清单及原许可通知、韦氏结果/历史的官方标志、相关文档和必要自测。关联PD-NET-003、PD-STC-006；无服务请求/数据模型变更。
- 通信入口：固定docs/COMMUNICATION.md；已检查队列，本轮不代接其他任务或外发交接。
- 状态：已实现并完成开发自测；未部署、未提交／推送、未公开，独立QA未做。混合工作区已有其他聊天差异不计为本人改动。
- 基线：archive/engineering/ENG-20261124-019/baseline.json及before/；本轮不操作暂存区、不提交、不推送、不部署或公开仓库。

## 实际实施

| 本人改动 | 入口与行为 |
|---|---|
| 项目许可 | 根LICENSE保留GNU官方AGPLv3全文；README声明原始项目代码／文档采用AGPL-3.0-only；主应用/MCP的package.json及对应锁根元数据一致，private仍true |
| 第三方许可通知 | 根THIRD_PARTY_NOTICES.md为生成的唯一声明；NOTICE_INTRO.txt为生成源；collector核对已装版本，保留129锁条目通知、12项PDF.js嵌入资源通知和校验清单。复用既有直接依赖许可路径，其他73个文本在受控生成目录；MuPDF README及韦氏素材声明单独保存 |
| 韦氏素材 | 官方原始PNG逐字节保留，来源／SHA／注册标记／限定用途记录在MERRIAM-WEBSTER-NOTICE.md；不改色、裁切或仿画，显示50×50 CSS px，本机资源不自动联网 |
| 结果与历史 | DictionaryResult依据provider渲染官方图及正确产品名；SelectionTranslation传不可变resultEngine，历史传source_provider/provider；无音标结果仍显示，非韦氏／空结果不误标，不改查询、音频、保存或数据格式 |
| 需求与状态 | 按用户明确决定补PD-NET-003及STC-006品牌例外；FEATURE_STATUS只补该显示子集证据，不给默认来源或整个模块补全PASS |
| 自测 | 增补实际提供方、无音标、非韦氏、空结果与历史来源传递检查；其余已有测试按原范围执行 |

README、产品正文、功能状态及工程索引原本存在并行差异；本人只认领本记录列出的许可和品牌段落，未认领其他聊天改动。

## 验证与证据

| 命令／动作 | 实际结果 | 证据与限制 |
|---|---|---|
| collect_third_party.py＋清单／SHA／链接／双锁元数据核对 | PASS：129条、12项PDF.js通知，生成确定性通过；AGPL与Logo分别同官方原件；构建内Logo同源 | archive/engineering/ENG-20261124-019/license-verification.json；不等于所有未来二进制组件法律清查 |
| node --test（dictionary-audio、local-pronunciation、reader-history-interactions、dictionary-session、selection-cards） | 39/39 PASS | 工具输出；模拟服务，不发真实词典／音频请求 |
| node --test tests/web/*.test.mjs（109文件） | 909/909 PASS | 同证据目录web-tests.log、web-tests-summary.json；不是完整Python／扩展／MCP runner |
| npm run build -- --outDir 仓库archive/engineering/ENG-20261124-019/build | PASS；有既有大chunk警告；未写正式dist／未重启8421 | 实际产物index-Dx7EN9Et.js、index-B5sUT9Dq.css；现有依赖，隔离输出 |
| Chrome隔离实际DictionaryResult组件 | PASS：280px明暗、无音标、360px其他词典；前两Logo已加载50×50且无溢出，第三无Logo | browser-observation.json；原截图仅本聊天CUA记录，未另存文件。不是正式库／整张浮窗／完整历史页验收；CSP禁止外连 |
| git diff --check | PASS | 本次工具输出；不改变暂存区 |

源码／依赖／通知与构建身份在同证据目录final-manifest.json；浏览器只用合成文本，无模型、词典服务或用户论文。

## 数据、备份与恢复

不涉及正式资料、密钥或账号操作。修改前源码副本在上述before/；恢复按本次差异逐项进行，不能覆盖其他聊天的并行变更。

## 限制与下一步

- 许可与Logo落实不表示竞品合同、专利、商标和在线内容授权全部清查完成。AGPL不把第三方标志、词典内容或用户论文重新授权。
- 当前是源代码许可准备，未制作分发安装包。将来若附Python/MuPDF等原生二进制，须按实际构建保全其子依赖通知、对应源码及构建／安装材料；锁文件／上游首页不代替需要的对应源码。
- 必应HTML测试节选和非官方在线路径的授权问题已在第三方声明明确保留，未擅自删除样例或功能；公开前仍需处理。
- 未部署，不声称用户8421页面已更新；未做真实韦氏API、整张浮窗/历史端到端或独立QA。
- 补根许可与private包标识不改变GitHub可见性；本轮没有任何推送、仓库设置或外部消息动作。

## 协作与交接

用户直接授权的小范围实施；无跨角色发送，不创建空HOF/MSG。

## 2026-11-24：必应样例后续处理

用户另行授权将4个网页节选替换为合成夹具，已完成，见[ENG-20261124-020](2026-11-24-020-synthetic-bing-fixtures.md)。第三方声明已更新当前来源；本记录上文是本次许可工作完成时的状态。旧Git历史和在线服务授权未因此清除或解决。
