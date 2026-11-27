# ENG-20261124-032：翻译服务选择与任务工具区

- 日期／时区：2026-11-24，America/New_York。
- 角色：ENG030内部开发子任务，开发自测不称独立QA。
- 来源：用户授权按两组新需求实施／测试／留档后部署8421；根计划[ENG030](2026-11-24-030-translation-card-r7.md)。对应PD-AI-007、U04、HOF-20261122-013/r7及其r5服务选择规则。
- 固定通信入口：docs/COMMUNICATION.md；本次未发跨角色消息，仅向根报告内部实施。
- 版本：共享混合工作区，无提交／暂存／推送；本子项源码指纹在archive/engineering/ENG-20261124-032/source-identity.json，最终联合候选身份以ENG030为准。

## 实际实施

- TranslationPanel删除默认占位服务项。translationServiceModel仅读取本机配置与范围／语言，不测试提供方；微软去默认后缀，模型显示实际连接名称和model。后端service_availability已核，当前只反映配置／支持能力，不包含最近探测状态；已配未测试或请求临时失败仍可选，不因无最近测试移除。模型／词典范围仍服从既有校验。
- 菜单只列已配且支持的翻译项，加一个“管理翻译服务…”命令；未配项及长密钥说明留设置。无可用项仅配置入口与准确原因；默认不在可用列表时保留默认身份、禁开始并说明，不偷选别的。切换只修改本次组件状态，不写全局设置或历史来源。
- 恢复设置中的服务只在手动覆盖后出现的“翻译选项”更多菜单，正常服务列表不重复放默认项。管理入口经现有onTaskChange草稿守卫后导航稳定translation设置子页，未另建兼容地址。
- translationTargetName按设置及模型后端实际支持标签映射，含简繁中文和韩语等；有道自动方向显示“自动判断”，未知自定义标签原样保留，不显示猜测语言。taskControls含范围／目标语言／明确“翻译选区／本页／全文”，serviceControl含单一服务入口；无历史／当前选区结果时直接显示，有历史时交TranslationHistory放到唯一结果工具区。保留选区失效提示、slotRef、busy及后台本机／远程任务暂停取消逻辑。History与整体CSS由根实施，本人未改其文件。
- CompactMenu新增type:'command'项，使用menuitem而非radio，配置命令无勾选；复用方向键／Esc／外点／焦点恢复。命令与服务之间分隔，短菜单按内容自然高度，名称单行超长可由title／aria读全。词典菜单原文件调用不变。

## 验证与证据

命令：`node --test app/tests/web/translation-panel-menus.test.mjs app/tests/web/translation-service-model.test.mjs app/tests/web/dictionary-menu.test.mjs`。17 PASS、0 FAIL、0 SKIP，log在archive/engineering/ENG-20261124-032/menu-tests.log。包括实际组件受控hook生命周期：选服务／范围零请求且设置不变、管理导航等待草稿守卫、恢复默认零调用、缺失默认不偷换、无服务配置入口、command一次执行及焦点恢复、已有键盘／外点／布局模型。纯模型另验configured临时故障／未配／scope／target排除、实际模型名、配置输入不变。

旧translation-panel-layout中的服务列表断言按新PD更新；该文件其余布局／History旧断言由根按联合实现更新，不将其当前尚未重跑视为已过。差异格式检查通过。Node打印既有localStorage参数warning，无失败。

## 数据、备份与恢复

无后端／schema／正式资料变更，无真实服务请求、部署或Git操作。根已留修改前源码快照；回退需将本子项及根History消费新prop的布局一并核对，不发布半套调用。原配置与历史字段不迁移，不新增双读双写层。

## 限制与下一步

本子项未单独启动GUI／浏览器、未验证触屏／真读屏／200%／真实服务及配置返回，整体布局、i18n、历史来源／保存和最终固定候选回归及8421部署由ENG030统合。自测不关闭独立QA缺口；索引预留及最终状态由根维护。


根集成更正：菜单只消费现行设置接口的available（仅本地配置校验，不是健康探测），不保留假设未来的configured双字段；临时503测试保留available=true及故障信息，当前未配置项available=false仍过滤。根统一更新History接入及locale，详见ENG030。
