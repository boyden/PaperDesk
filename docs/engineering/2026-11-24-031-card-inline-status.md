# ENG-20261124-031：卡片状态与页数同行

- 日期／时区：2026-11-24，America/New_York。
- 角色：ENG030内部开发子任务；开发自测，不是独立QA。
- 来源：用户授权两组新需求实施、测试、记录后部署；根计划[ENG030](2026-11-24-030-translation-card-r7.md)。
- 需求：PD-LIB-005／PM-002 U06；[PM卡片位置更正](../product/2026-11-18-004-library-direct-actions.md#card-status-next-to-pages)。
- 固定通信入口：docs/COMMUNICATION.md。本子任务不发送外部角色消息，不维护共享暂存区／索引／部署。
- 状态：实现和相关组件回归完成，交根集成GUI与8421部署；浏览器几何／独立QA尚未由本子任务执行。
- 源码身份：共享混合工作区；本任务仅下面三处代码／测试，SHA在archive/engineering/ENG-20261124-031/source-identity.json。根修改前快照与本人精确patch分别在ENG030/before及本编号card-source.patch。

## 实施计划及实际实施

先读取需求与原组件，确认状态、笔记数在独立跨卡footer而页数在右侧信息区。按根预写计划直接迭代同一组件：

| 实际改动与目的 | 文件 | 行为 |
|---|---|---|
| 增加右侧meta行，真实页数、原ReadingStatusMenu及笔记数同行；无PDF不输出页数节点 | app/web/src/library/PaperCard.jsx | 页数左、状态右、笔记数紧跟；原状态进度按需查看和保存回调完整保留 |
| 删除跨卡旧footer，More与重要度／仅元数据标识放到右侧文本区末尾 | 同上 | 不改变封面、标题新标签、复选框、右键／更多菜单独立操作；原阅读要点保留 |
| 单行卡grid、文本区伸展与末尾操作自然底部对齐，取消旧footer行和row-gap | app/web/src/library/paper-card.css | 无全局固定卡高；页数可收缩省略且title可看全，状态控件不压缩；More保持右下 |
| 更新旧“状态和More必须同footer”的过期断言，保留原作者／封面／链接检查，补无PDF无假页数且状态仍在信息行 | app/tests/web/author-list-and-density.test.mjs | 新断言对应用户明确更正，不删除原相邻功能测试 |

## 验证与证据

命令：`node --test app/tests/web/author-list-and-density.test.mjs app/tests/web/library-paper-menu.test.mjs app/tests/web/simplicity-batch4.test.mjs`。

实际41 PASS、0 FAIL、0 SKIP；原始输出archive/engineering/ENG-20261124-031/component-tests.log。范围包含真实组件静态渲染、页数／状态／笔记数归属、无PDF、加载封面小图标、完整作者与题名、新标签链接、更多与右键菜单及其他相邻简洁性回归。初次测试因本人替换脚本未替换旧footer断言失败，随后只更正该过期断言并修正新增断言将HTML class误写className的笔误；最终完整41项通过，未把初次失败冒称通过。

静态组件输出不证明真实布局几何。根须在冻结最终候选实际浏览器验证同排More中心差≤1px、中英文、320／1024／1440、长题名／作者／要点、无PDF／封面失败、0／1／多笔记及状态操作不误开论文。子任务未执行浏览器200%／真实触屏／读屏或独立QA。

## 数据、备份与恢复

本任务只改前端布局及断言，没有后端协议、数据迁移、正式库、配置、真实提供方请求、部署或Git操作。原资料及计数未修改。必要回退应使用本任务修改前快照及精确patch，同时回退组件／CSS和对应新预期测试，不能覆盖其他聊天差异。最终8421发布／回退及GUI证据统一由ENG030记录，不在此伪写部署成功。

## 协作与下一步

已向根说明实施边界、41项自测及待测几何；根继续统一构建／GUI／部署。未新建跨角色HOF或消息，不把内部子任务交付称为QA接收。当前产品功能状态仍只维护FEATURE_STATUS，由根更新对应叶项。
