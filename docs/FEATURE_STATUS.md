# PaperDesk 完整功能树、实现状态与检查覆盖

更新时间：2026-11-24，America/New_York。唯一当前状态入口；行为定义仍以 [PRODUCT_PROMPT.md](PRODUCT_PROMPT.md) 为准。本次包含PM盘点与ENG受影响叶证据增补，不是全量功能验收。

## 统计口径与当前结论

- **17 个分组、140 个主需求、721 个功能／控制点。** 按用户能力计算为 **14 个业务模块、122 个主功能、644 个子功能**；其余3组为公共交互、质量和对标，共18个主要求、77个控制点。两类分开展示，不把质量规则当成已交付功能凑数。
- 主节点用既有PD编号；叶节点用 `PD-XXX-NNN/F01` 等本次分配的稳定盘点编号。数量代表此版明确列出的功能粒度，不代表按钮数量、全部异常场景数或已实现数量；新增能力须先补树，不因同功能多入口重复计数。
- 全部140条PD已逐项挂接，所有叶节点都有实现与四类覆盖字段；**没有可支持全产品已验收的证据，不发布完成率。** 未映射不等于没有实现／没有测试；工程报告、历史QA与PM抽查不等于当前候选通过。
- 当前明确映射 **94** 个叶项的具体实现／检查／缺口来源，另 **627** 项仍为“待分项核对”。PM初次盘点75项之后，本轮只补AI、恢复、取消、条件更新与加载／保存文案的实际证据（ENG-007／011～014）；自动全量通过不向未核叶继承，以上不是已完成或已验收数量。
- 历史状态表混有多粒度重复项及旧候选描述，本轮改为本树的单一当前口径。原文完整保存在[盘点前快照](../archive/product/20261124-feature-inventory/feature-status-before.md)，[身份及SHA256](../archive/product/20261124-feature-inventory/identity.json)。该目录本机忽略，不充当另一当前状态表；原有工程／QA证据仍在各自记录，不丢失历史声明。

## 状态与覆盖怎么读

| 字段 | 含义 |
|---|---|
| 实现核对 | 已有行为=在所引样例被实际操作；有实现报告=工程或QA记录能证明有实现，但本次未完整验代码；待分项核对=只找到相关记录／源码区域，不能据此判定叶项已交付；历史未做／缺口均注明日期，待当前候选复核 |
| 自动 A | 已执行报告中的具体子集才记通过；“未映射”表示全套结果未精确绑定此叶项；不把全套绿灯灌到每个功能 |
| 界面 U | QA记录中的具体浏览器场景、PM正常态抽查，或明确标注的ENG开发自测；均带来源，未测保留；“受阻”不冒充产品失败 |
| 外部／设备 E | 真实模型／词典／出版商、真实AI客户端、物理触控板／跨浏览器等，与模拟用例分开 |
| 完整验收 G | 本轮全部为待验收；某个子集通过不会自动关闭所有正常／异常／兼容／数据保护要求 |

## 证据基线与明确缺口

- [Q23：2026-11-23回归](qa/2026-11-23-001-latest-version-regression.md)：`aaa71b5`，Python1311通过/1跳过、JS999通过/1失败，MCP复跑32通过；隔离模拟服务。实际浏览器子集见原表。
- [Q24：2026-11-24复核](qa/2026-11-24-001-acceptance-recheck.md)：`ca9e6c7`，资产 `index-BHDAtbFn.js` / `index-BIlt31uL.css`；完整runner仍FAIL，恢复API、跨行选区和英文窄屏等子集通过。后续删除元文件的JS1000/1000是工程自测，不倒改原整套FAIL。
- [PM24：正常态体验抽查](product/2026-11-19-004-simplicity-review.md#hof-20261124-002-r1)：正式8421的上述同名资产，未冻结源码对应关系；查看主要页面、375px AI栏。无真实外部调用、无写入测试，不能代替Q24固定副本。
- 当前未关闭：示例图表漏显（Q23/A02）、示例发送说明冲突（A03）、原状态表滞后（A04，本次替换表结构及口径，仍待QA确认关闭）；AI全入口一次发送由[ENG-007](engineering/2026-11-24-007-ai-single-send.md)实施中。各自变更可能产生新候选，旧测试不得套用。
- 普遍欠账：真实提供方、扩展真机、多浏览器／真实触控板、200%、完整IME／读屏、GUI恢复闭环和全部异常矩阵；下表中“不适用”仅限该叶项本身，不免除模块验收。

## 模块目录

| 分组 | 主节点 | 叶节点 | 类型 |
|---|---:|---:|---|
| [公共操作与设置框架](#module-gen) | 9 | 39 | 公共／质量控制 |
| [文献库与题录](#module-lib) | 17 | 84 | 业务功能 |
| [浏览器扩展](#module-ext) | 4 | 26 | 业务功能 |
| [文件夹与归属](#module-fld) | 8 | 38 | 业务功能 |
| [PDF阅读器](#module-rdr) | 13 | 58 | 业务功能 |
| [正文选字与浮条](#module-sel) | 8 | 31 | 业务功能 |
| [查词与选区翻译](#module-stc) | 8 | 42 | 业务功能 |
| [笔记与标注](#module-nte) | 12 | 59 | 业务功能 |
| [图表与表格](#module-fig) | 8 | 43 | 业务功能 |
| [引文、版本与附件](#module-ref) | 4 | 23 | 业务功能 |
| [AI阅读与翻译任务](#module-ai) | 11 | 82 | 业务功能 |
| [服务、联网与发现](#module-net) | 5 | 31 | 业务功能 |
| [导出](#module-exp) | 4 | 20 | 业务功能 |
| [备份恢复与迁移](#module-dat) | 10 | 50 | 业务功能 |
| [AI客户端连接与控制](#module-mcp) | 10 | 57 | 业务功能 |
| [质量、兼容与数据保护](#module-qlt) | 6 | 27 | 公共／质量控制 |
| [产品对标与防退化](#module-cmp) | 3 | 11 | 公共／质量控制 |

## 功能树与逐项覆盖

以下每组保留来源位置和工程线索；仅引用记录不升级叶项状态。需求正文中的所有专门子条款标题也列于父节点，便于反查细化规则；它们不另计功能数量。

<a id="module-gen"></a>
### 公共操作与设置框架（GEN）

<a id="pd-gen-001"></a>
#### PD-GEN-001 本机启动与停止 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-gen-001)。代码／规则位置：[app/web/src/shared/ui.jsx](../app/web/src/shared/ui.jsx)、[app/web/src/settings/SettingsPanel.jsx](../app/web/src/settings/SettingsPanel.jsx)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-GEN-001/F01 | 启动服务 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-001/F02 | 端口占用反馈 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-001/F03 | 停止服务 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-001/F04 | 停止时任务说明 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |

<a id="pd-gen-002"></a>
#### PD-GEN-002 界面语言与默认值 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-gen-002)。代码／规则位置：[app/web/src/shared/ui.jsx](../app/web/src/shared/ui.jsx)、[app/web/src/settings/SettingsPanel.jsx](../app/web/src/settings/SettingsPanel.jsx)。
- 实现线索：[2026-11-18-007-language-in-settings](engineering/2026-11-18-007-language-in-settings.md)；[2026-11-19-011-settings-pages](engineering/2026-11-19-011-settings-pages.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。盘点前总表有3条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-GEN-002/F01 | 中文初始语言 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-002/F02 | 语言切换 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-002/F03 | 语言偏好保留 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-002/F04 | 跨标签语言同步 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |

<a id="pd-gen-003"></a>
#### PD-GEN-003 单击、双击与键盘的公共含义 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-gen-003)。代码／规则位置：[app/web/src/shared/ui.jsx](../app/web/src/shared/ui.jsx)、[app/web/src/settings/SettingsPanel.jsx](../app/web/src/settings/SettingsPanel.jsx)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。
- 需一并核对的细则：整体易用性检查。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-GEN-003/F01 | 单击与双击含义 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-003/F02 | 键盘激活 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-003/F03 | 快捷键 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-003/F04 | 防重复提交 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-003/F05 | 完整任务易用性检查 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |

<a id="pd-gen-004"></a>
#### PD-GEN-004 保存反馈与未保存草稿 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-gen-004)。代码／规则位置：[app/web/src/shared/ui.jsx](../app/web/src/shared/ui.jsx)、[app/web/src/settings/SettingsPanel.jsx](../app/web/src/settings/SettingsPanel.jsx)。
- 实现线索：[2026-11-17-008-latest-requirements](engineering/2026-11-17-008-latest-requirements.md)；[2026-11-19-003-restriction-audit-assessment](engineering/2026-11-19-003-restriction-audit-assessment.md)；[2026-11-19-011-settings-pages](engineering/2026-11-19-011-settings-pages.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-GEN-004/F01 | 保存进度反馈 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-004/F02 | 未保存离开保护 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-004/F03 | 保存失败保留草稿 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-004/F04 | 行内编辑退出 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-004/F05 | 重复保存去重 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |

<a id="pd-gen-005"></a>
#### PD-GEN-005 空、加载、失败与任务状态 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-gen-005)。代码／规则位置：[app/web/src/shared/ui.jsx](../app/web/src/shared/ui.jsx)、[app/web/src/settings/SettingsPanel.jsx](../app/web/src/settings/SettingsPanel.jsx)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。
- 需一并核对的细则：加载中的数量。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-GEN-005/F01 | 空库与零匹配区分 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-005/F02 | 加载与进度 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-005/F03 | 错误与重试 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-005/F04 | 持久失败报告 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-005/F05 | 加载计数占位 | 文件夹／全库笔记已修；未部署 | 未知count与真实0区分通过 | ENG自测：503重试、未知count及分页隐藏 | 其他入口与中间帧未全验 | 待独立验收；[ENG-014](engineering/2026-11-24-014-simplicity-loading-and-copy.md) |

<a id="pd-gen-006"></a>
#### PD-GEN-006 输入、Esc 和模式的处理顺序 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-gen-006)。代码／规则位置：[app/web/src/shared/ui.jsx](../app/web/src/shared/ui.jsx)、[app/web/src/settings/SettingsPanel.jsx](../app/web/src/settings/SettingsPanel.jsx)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-GEN-006/F01 | Esc逐层关闭 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-006/F02 | 输入法组合处理 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-006/F03 | 编辑快捷键优先 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-006/F04 | 模式退出顺序 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |

<a id="pd-gen-007"></a>
#### PD-GEN-007 页面品牌标识与浏览器标签图标 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-gen-007)。代码／规则位置：[app/web/src/shared/ui.jsx](../app/web/src/shared/ui.jsx)、[app/web/src/settings/SettingsPanel.jsx](../app/web/src/settings/SettingsPanel.jsx)。
- 实现线索：[2026-11-17-014-brand-identity](engineering/2026-11-17-014-brand-identity.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-GEN-007/F01 | 应用标识 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-007/F02 | 浏览器标签图标 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-007/F03 | 标签标题 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |

<a id="pd-gen-008"></a>
#### PD-GEN-008 品牌强调色与交互状态 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-gen-008)。代码／规则位置：[app/web/src/shared/ui.jsx](../app/web/src/shared/ui.jsx)、[app/web/src/settings/SettingsPanel.jsx](../app/web/src/settings/SettingsPanel.jsx)。
- 实现线索：未找到直接引用本编号的工程记录；保留待核对。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-GEN-008/F01 | 强调色 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-008/F02 | 选中与悬停状态 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-008/F03 | 禁用与错误状态 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-008/F04 | 对比度 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |

<a id="pd-gen-009"></a>
#### PD-GEN-009 工作区设置分页面 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-gen-009)。代码／规则位置：[app/web/src/shared/ui.jsx](../app/web/src/shared/ui.jsx)、[app/web/src/settings/SettingsPanel.jsx](../app/web/src/settings/SettingsPanel.jsx)。
- 实现线索：[2026-11-19-015-task-review-batch](engineering/2026-11-19-015-task-review-batch.md)；[2026-11-20-007-settings-order](engineering/2026-11-20-007-settings-order.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。盘点前总表有3条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：文案与信息密度。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-GEN-009/F01 | 设置分类导航 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-009/F02 | 七个设置子页 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-009/F03 | 未保存设置保护 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-009/F04 | 稳定设置链接 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-GEN-009/F05 | 紧凑设置表单 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |

<a id="module-lib"></a>
### 文献库与题录（LIB）

<a id="pd-lib-001"></a>
#### PD-LIB-001 导入多个 PDF · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-001)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-19-015-task-review-batch](engineering/2026-11-19-015-task-review-batch.md)；[2026-11-21-003-extension-same-title](engineering/2026-11-21-003-extension-same-title.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。
- 需一并核对的细则：完成报告简化；按实际标题查重；批量与恢复；来源记录。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-001/F01 | 文件选择导入 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-001/F02 | 拖入PDF | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-001/F03 | 批量导入队列 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-001/F04 | 文件错误逐项处理 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-001/F05 | 导入结果入口 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-001/F06 | 重复文件处理 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-001/F07 | 同标题替换选择 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-lib-002"></a>
#### PD-LIB-002 导入磁盘文件夹 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-002)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-21-003-extension-same-title](engineering/2026-11-21-003-extension-same-title.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-002/F01 | 文件夹导入 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-002/F02 | 子目录层级保留 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-002/F03 | 导入预览 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-002/F04 | 同名目录复用 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-lib-003"></a>
#### PD-LIB-003 自动题录与缺失字段 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-003)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。
- 需一并核对的细则：扩展空值处理；Venue 识别；替换时的 Venue；验收。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-003/F01 | PDF题录提取 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-003/F02 | 题录缺失显示 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-003/F03 | 题录来源核对 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-003/F04 | 作者识别完整性 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-lib-004"></a>
#### PD-LIB-004 编辑资料与期刊指标 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-004)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-20-012-library-row-trim](engineering/2026-11-20-012-library-row-trim.md)；[2026-11-21-001-seven-product-decisions](engineering/2026-11-21-001-seven-product-decisions.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。盘点前总表有3条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：基础能力保护（用户 2026-11-21 明确要求）；标题就地编辑入口；文献标签统一。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-004/F01 | 完整题录编辑 | 已有行为 | 未映射 | Q23：题名／要点保存及脏草稿子集通过 | 不适用 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |
| PD-LIB-004/F02 | 标题就地编辑 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-004/F03 | 年份与载体就地编辑 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-004/F04 | 手动期刊指标 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-004/F05 | 编辑冲突保护 | 唯一条件写入已强制；未部署 | 无原值／漏字段／冲突整次拒绝模拟通过 | ENG自测：列表状态／点星及卡片状态保存 | 完整浏览器冲突矩阵未验 | 待独立验收；[ENG-013](engineering/2026-11-24-013-paper-conditional-update.md) |

<a id="pd-lib-005"></a>
#### PD-LIB-005 紧凑列表与卡片视图 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-005)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-20-002-card-page-count](engineering/2026-11-20-002-card-page-count.md)；[2026-11-21-001-seven-product-decisions](engineering/2026-11-21-001-seven-product-decisions.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。盘点前总表有5条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：发表载体命名；导航提示位置。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-005/F01 | 列表视图 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-005/F02 | 卡片视图 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-005/F03 | 继续阅读首页 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-005/F04 | 工作区导航 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-005/F05 | 长标题查看 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-005/F06 | 空指标列隐藏 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-lib-006"></a>
#### PD-LIB-006 表格列与窄窗口 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-006)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-22-010-settings-and-title-column](engineering/2026-11-22-010-settings-and-title-column.md)。盘点前总表有3条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：日期列紧凑；表格剩余空间；剩余空间验收。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-006/F01 | 列显示选择 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-006/F02 | 列宽拖动 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-006/F03 | 列宽复位 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-006/F04 | 键盘列宽调整 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-006/F05 | 窄窗横向滚动 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-006/F06 | 阅读状态独立列 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-lib-007"></a>
#### PD-LIB-007 排序与缺值 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-007)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-17-003-pm-requirements-delivery](engineering/2026-11-17-003-pm-requirements-delivery.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-007/F01 | 多字段排序 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-007/F02 | 缺值排序 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-007/F03 | 稳定同值排序 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-lib-008"></a>
#### PD-LIB-008 本地搜索与筛选 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-008)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：标签按钮尺寸。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-008/F01 | 标题作者搜索 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-008/F02 | 正文内容搜索 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-008/F03 | 文件夹范围 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-008/F04 | 标签筛选 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-008/F05 | 阅读状态筛选 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-008/F06 | 清除筛选 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-lib-009"></a>
#### PD-LIB-009 分页与数量 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-009)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-009/F01 | 分页切换 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-009/F02 | 每页数量 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-009/F03 | 跳转页码 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-009/F04 | 筛选总数 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-lib-010"></a>
#### PD-LIB-010 选择当前页与全部结果 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-010)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-010/F01 | 当前页全选 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-010/F02 | 全部结果选择 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-010/F03 | 选择范围反馈 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-010/F04 | 筛选变化清选择 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-lib-011"></a>
#### PD-LIB-011 重要度与阅读状态 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-011)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-20-017-reader-and-menu-batch](engineering/2026-11-20-017-reader-and-menu-batch.md)。盘点前总表有2条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-011/F01 | 星级设置与清除 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-011/F02 | 阅读状态切换 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-011/F03 | 阅读进度提示 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-011/F04 | 最近阅读日期 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-lib-012"></a>
#### PD-LIB-012 批量整理 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-012)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-012/F01 | 批量加标签 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-012/F02 | 批量文件夹整理 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-012/F03 | 批量操作范围反馈 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-012/F04 | 部分失败反馈 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-lib-013"></a>
#### PD-LIB-013 删除论文的确认 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-013)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-19-008-sidebar-order-and-menu](engineering/2026-11-19-008-sidebar-order-and-menu.md)；[2026-11-20-017-reader-and-menu-batch](engineering/2026-11-20-017-reader-and-menu-batch.md)；[2026-11-21-001-seven-product-decisions](engineering/2026-11-21-001-seven-product-decisions.md)。
- 需一并核对的细则：两种结果；窄窗与焦点；历史替换备份删除。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-013/F01 | 移出当前文件夹 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-013/F02 | 从库删除 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-013/F03 | 删除影响说明 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-013/F04 | 活动任务删除限制 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-lib-014"></a>
#### PD-LIB-014 按标题批量补全空缺元数据 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-014)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-17-001-migration-and-reading](engineering/2026-11-17-001-migration-and-reading.md)；[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-014/F01 | 缺字段候选 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-014/F02 | 每批50篇查询 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-014/F03 | DOI精确作者查询 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-014/F04 | 题名来源检索 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-014/F05 | 候选核对选择 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-014/F06 | 只补空字段 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-lib-015"></a>
#### PD-LIB-015 一句话结论或阅读理由 · P2

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-015)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-18-005-library-direct-actions](engineering/2026-11-18-005-library-direct-actions.md)；[2026-11-19-003-restriction-audit-assessment](engineering/2026-11-19-003-restriction-audit-assessment.md)；[2026-11-20-012-library-row-trim](engineering/2026-11-20-012-library-row-trim.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-015/F01 | 阅读要点编辑 | 已有行为 | 未映射 | Q23：保存刷新子集通过 | 不适用 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |
| PD-LIB-015/F02 | 列表要点预览 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-015/F03 | 完整要点查看 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-015/F04 | 要点检索与导出 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-lib-016"></a>
#### PD-LIB-016 有序作者列表与逐人编辑 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-016)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-22-021-authors-and-safe-source](engineering/2026-11-22-021-authors-and-safe-source.md)；[2026-11-23-006-remove-reader-author-check](engineering/2026-11-23-006-remove-reader-author-check.md)；[2026-11-23-007-page-authors-and-author-fixes](engineering/2026-11-23-007-page-authors-and-author-fixes.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-016/F01 | 有序作者列表 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-016/F02 | 作者逐人增改删 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-016/F03 | 作者调序 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-016/F04 | 作者列表展开 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-016/F05 | 作者搜索导出映射 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-lib-017"></a>
#### PD-LIB-017 个人文献分析 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-lib-017)。代码／规则位置：[app/web/src/library](../app/web/src/library)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-20-012-library-row-trim](engineering/2026-11-20-012-library-row-trim.md)；[2026-11-21-001-seven-product-decisions](engineering/2026-11-21-001-seven-product-decisions.md)；[2026-11-23-004-doi-keywords](engineering/2026-11-23-004-doi-keywords.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：统计口径；展示精简；资料与保存；按 DOI 查找关键词；发表载体命名。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-LIB-017/F01 | 分析范围选择 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-017/F02 | 年份作者等维度统计 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-017/F03 | 图表交叉筛选 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-017/F04 | 匹配论文入口 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-017/F05 | 结构化关键词编辑 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-017/F06 | 结构化单位编辑 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-LIB-017/F07 | 按DOI查找关键词 | 有实现报告 | Q23：10个模拟用例通过 | Q23：预览／取消／两来源失败通过；成功合并未验 | 真实元数据来源未验 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |
| PD-LIB-017/F08 | 关键词候选确认与合并 | 有实现报告 | Q23：10个模拟用例通过 | Q23：预览／取消／两来源失败通过；成功合并未验 | 真实元数据来源未验 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |

<a id="module-ext"></a>
### 浏览器扩展（EXT）

<a id="pd-ext-001"></a>
#### PD-EXT-001 浏览器发现并保存 PDF · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ext-001)。代码／规则位置：[app/extension/popup.js](../app/extension/popup.js)、[app/extension/background.js](../app/extension/background.js)。
- 实现线索：[2026-11-21-011-popover-scroll-table-fill-reader-tabs](engineering/2026-11-21-011-popover-scroll-table-fill-reader-tabs.md)；[2026-11-22-021-authors-and-safe-source](engineering/2026-11-22-021-authors-and-safe-source.md)；[2026-11-23-007-page-authors-and-author-fixes](engineering/2026-11-23-007-page-authors-and-author-fixes.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：同标题替换界面；多个候选与特殊状态；替换界面验收；同一网址再次检查更新；同网址更新验收；临时 Referer；Referer 验收；已授权 PDF 直接保存；已授权场景验收；验收补充；保存与文件夹选择；同标题冲突；冲突交互；后台及并发；验收；来源记录。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-EXT-001/F01 | 浏览器PDF发现 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-001/F02 | 下载PDF识别 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-001/F03 | 网页检查 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-001/F04 | 用户选择保存 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-001/F05 | 重复与同标题处理 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-001/F06 | 替换PDF | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-001/F07 | 原始来源保留 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-001/F08 | 任务重试与取消 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |

<a id="pd-ext-002"></a>
#### PD-EXT-002 扩展弹窗、设置与任务反馈 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ext-002)。代码／规则位置：[app/extension/popup.js](../app/extension/popup.js)、[app/extension/background.js](../app/extension/background.js)。
- 实现线索：[2026-11-19-006-browser-pdf-import](engineering/2026-11-19-006-browser-pdf-import.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)；[2026-11-22-013-folder-picker-closes-on-add](engineering/2026-11-22-013-folder-picker-closes-on-add.md)。盘点前总表有7条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：文件夹选择框滚动；滚动验收；首页空状态文案；PDF 条目布局细化；条目细化验收；紧凑 PDF 条目（ReadPaper 布局参考）；条目验收；文件夹选择弹出框；文件夹弹出框验收；任务列表去重与紧凑展示；去重验收；弹窗宽度；连接区紧凑布局；连接区验收；连接状态与本机页面（r17）；r17 验收。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-EXT-002/F01 | 首页任务列表 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-002/F02 | 任务状态 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-002/F03 | 单篇文件夹入口 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-002/F04 | 多文件夹选择 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-002/F05 | 添加成功收起 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-002/F06 | 检查此页 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-002/F07 | 打开文献库 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-002/F08 | 连接管理 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-002/F09 | 低频设置收纳 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |

<a id="pd-ext-003"></a>
#### PD-EXT-003 扩展支持边界与发布验收 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ext-003)。代码／规则位置：[app/extension/popup.js](../app/extension/popup.js)、[app/extension/background.js](../app/extension/background.js)。
- 实现线索：[2026-11-19-006-browser-pdf-import](engineering/2026-11-19-006-browser-pdf-import.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：PaperDesk 设置页布局。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-EXT-003/F01 | Chrome安装 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-003/F02 | 扩展与服务版本识别 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-003/F03 | 权限失败提示 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-003/F04 | 站点发布验收 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |

<a id="pd-ext-004"></a>
#### PD-EXT-004 常用学术站点与授权管理 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ext-004)。代码／规则位置：[app/extension/popup.js](../app/extension/popup.js)、[app/extension/background.js](../app/extension/background.js)。
- 实现线索：[2026-11-19-006-browser-pdf-import](engineering/2026-11-19-006-browser-pdf-import.md)；[2026-11-19-015-task-review-batch](engineering/2026-11-19-015-task-review-batch.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。盘点前总表有2条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-EXT-004/F01 | 常用站点列表 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-004/F02 | 站点授权 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-004/F03 | 单站开关 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-004/F04 | 授权撤销 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |
| PD-EXT-004/F05 | 升级保留选择 | 待分项核对 | 未映射 | 未验 | 扩展／站点真机未验 | 待验收；按父节点线索核对 |

<a id="module-fld"></a>
### 文件夹与归属（FLD）

<a id="pd-fld-001"></a>
#### PD-FLD-001 展开、筛选与直接计数 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-fld-001)。代码／规则位置：[app/web/src/library/FolderTree.jsx](../app/web/src/library/FolderTree.jsx)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-19-004-protocol-migration-assessment](engineering/2026-11-19-004-protocol-migration-assessment.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-FLD-001/F01 | 文件夹展开收起 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-001/F02 | 文件夹范围选择 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-001/F03 | 直接论文计数 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-001/F04 | 子目录导航 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-fld-002"></a>
#### PD-FLD-002 未分类区与面包屑 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-fld-002)。代码／规则位置：[app/web/src/library/FolderTree.jsx](../app/web/src/library/FolderTree.jsx)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-FLD-002/F01 | 未分类论文 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-002/F02 | 路径面包屑 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-002/F03 | 父级返回 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-fld-003"></a>
#### PD-FLD-003 创建、改名、换父级与同级排序 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-fld-003)。代码／规则位置：[app/web/src/library/FolderTree.jsx](../app/web/src/library/FolderTree.jsx)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-17-008-latest-requirements](engineering/2026-11-17-008-latest-requirements.md)；[2026-11-18-005-library-direct-actions](engineering/2026-11-18-005-library-direct-actions.md)；[2026-11-19-010-folder-drag-nesting](engineering/2026-11-19-010-folder-drag-nesting.md)。盘点前总表有2条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：菜单排序。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-FLD-003/F01 | 新建文件夹 | 已有行为 | 未映射 | Q23：默认父级／同名拒绝通过；循环未测 | 不适用 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |
| PD-FLD-003/F02 | 文件夹重命名 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-003/F03 | 更换父级 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-003/F04 | 同级排序 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-003/F05 | 拖入嵌套 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-003/F06 | 循环与同名校验 | 已有行为 | 未映射 | Q23：默认父级／同名拒绝通过；循环未测 | 不适用 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |

<a id="pd-fld-004"></a>
#### PD-FLD-004 删除文件夹 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-fld-004)。代码／规则位置：[app/web/src/library/FolderTree.jsx](../app/web/src/library/FolderTree.jsx)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。
- 需一并核对的细则：不存在资源。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-FLD-004/F01 | 文件夹删除 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-004/F02 | 子项后果说明 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-004/F03 | 保留论文资料 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-004/F04 | 取消删除 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-fld-005"></a>
#### PD-FLD-005 增减归属与移动的区别 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-fld-005)。代码／规则位置：[app/web/src/library/FolderTree.jsx](../app/web/src/library/FolderTree.jsx)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-17-003-pm-requirements-delivery](engineering/2026-11-17-003-pm-requirements-delivery.md)；[2026-11-19-008-sidebar-order-and-menu](engineering/2026-11-19-008-sidebar-order-and-menu.md)；[2026-11-19-010-folder-drag-nesting](engineering/2026-11-19-010-folder-drag-nesting.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-FLD-005/F01 | 添加归属 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-005/F02 | 移除归属 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-005/F03 | 移动替换归属 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-005/F04 | 拖入文件夹 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-005/F05 | 跨入口归属同步 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-fld-007"></a>
#### PD-FLD-007 侧栏论文拖动插入位置 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-fld-007)。代码／规则位置：[app/web/src/library/FolderTree.jsx](../app/web/src/library/FolderTree.jsx)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-19-008-sidebar-order-and-menu](engineering/2026-11-19-008-sidebar-order-and-menu.md)；[2026-11-19-010-folder-drag-nesting](engineering/2026-11-19-010-folder-drag-nesting.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。盘点前总表有2条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-FLD-007/F01 | 论文手动排序 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-007/F02 | 拖动插入位置 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-007/F03 | 绿色落点反馈 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-007/F04 | 边缘自动滚动 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-007/F05 | 顺序持久化 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-fld-008"></a>
#### PD-FLD-008 论文右键操作 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-fld-008)。代码／规则位置：[app/web/src/library/FolderTree.jsx](../app/web/src/library/FolderTree.jsx)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-19-008-sidebar-order-and-menu](engineering/2026-11-19-008-sidebar-order-and-menu.md)；[2026-11-20-017-reader-and-menu-batch](engineering/2026-11-20-017-reader-and-menu-batch.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。盘点前总表有2条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：目标选择与键盘。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-FLD-008/F01 | 论文右键菜单 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-008/F02 | 移动子菜单 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-008/F03 | 添加到文件夹子菜单 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-008/F04 | 菜单中新建文件夹 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-008/F05 | 重命名入口 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-008/F06 | 移出入口 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-008/F07 | 删除入口 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-008/F08 | 键盘菜单 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-fld-006"></a>
#### PD-FLD-006 侧栏宽度与独立滚动 · P2

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-fld-006)。代码／规则位置：[app/web/src/library/FolderTree.jsx](../app/web/src/library/FolderTree.jsx)、[app/backend/library](../app/backend/library)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-FLD-006/F01 | 侧栏宽度调整 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-006/F02 | 文件夹独立滚动 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FLD-006/F03 | 窄侧栏名称查看 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="module-rdr"></a>
### PDF阅读器（RDR）

<a id="pd-rdr-001"></a>
#### PD-RDR-001 打开与稳定文献地址 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-rdr-001)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-requirements-delivery](engineering/2026-11-17-003-pm-requirements-delivery.md)；[2026-11-17-010-paper-new-tab](engineering/2026-11-17-010-paper-new-tab.md)；[2026-11-19-008-sidebar-order-and-menu](engineering/2026-11-19-008-sidebar-order-and-menu.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：不存在页面体验。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-RDR-001/F01 | 新标签打开论文 | 已有行为 | 未映射 | Q23／Q24：单篇打开子集通过 | 不适用 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-RDR-001/F02 | 稳定短链接 | 已有行为 | 未映射 | Q23／Q24：单篇打开子集通过 | 不适用 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-RDR-001/F03 | 页码深链接 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-001/F04 | 失效文件反馈 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |

<a id="pd-rdr-002"></a>
#### PD-RDR-002 默认布局与独立侧栏 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-rdr-002)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-20-017-reader-and-menu-batch](engineering/2026-11-20-017-reader-and-menu-batch.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)；[2026-11-22-021-authors-and-safe-source](engineering/2026-11-22-021-authors-and-safe-source.md)。盘点前总表有3条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：顶部导出按钮；右侧标签排序与名称；右侧标签验收；Venue 直接填写；文件夹直接管理；文件夹验收；发表信息与来源；重要度；DOI。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-RDR-002/F01 | 默认左右栏 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-002/F02 | 左栏开关 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-002/F03 | 右栏开关 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-002/F04 | 右栏标签排序 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-002/F05 | 资料字段布局 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-002/F06 | 资料重要度 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-002/F07 | 资料文件夹入口 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |

<a id="pd-rdr-003"></a>
#### PD-RDR-003 阅读布局与左右侧栏宽度 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-rdr-003)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-020-reader-space](engineering/2026-11-17-020-reader-space.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)；[2026-11-22-001-ai-send-feedback-footer-panel-widths](engineering/2026-11-22-001-ai-send-feedback-footer-panel-widths.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-RDR-003/F01 | 阅读布局选择 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-003/F02 | 左右分隔线拖动 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-003/F03 | 宽度偏好恢复 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-003/F04 | 双击复位 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-003/F05 | 键盘调宽 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |

<a id="pd-rdr-004"></a>
#### PD-RDR-004 原 PDF 显示与加载 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-rdr-004)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-18-003-pdf-opening-performance](engineering/2026-11-18-003-pdf-opening-performance.md)；[2026-11-18-004-pdf-opening-implementation](engineering/2026-11-18-004-pdf-opening-implementation.md)；[2026-11-22-016-reader-view-rotation](engineering/2026-11-22-016-reader-view-rotation.md)。
- 需一并核对的细则：阅读旋转；旋转验收。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-RDR-004/F01 | 原PDF加载 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-004/F02 | 首屏显示 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-004/F03 | 失败重试 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-004/F04 | 阅读视图旋转 | 已有行为 | 未映射 | Q23：普通文本四次旋转／哈希通过 | 不适用 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |
| PD-RDR-004/F05 | 原文件字节保留 | 已有行为 | 未映射 | Q23：普通文本四次旋转／哈希通过 | 不适用 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |

<a id="pd-rdr-005"></a>
#### PD-RDR-005 连续滚动与当前页 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-rdr-005)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-19-003-restriction-audit-assessment](engineering/2026-11-19-003-restriction-audit-assessment.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-RDR-005/F01 | 连续滚动 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-005/F02 | 当前页计算 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-005/F03 | 可见页同步 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |

<a id="pd-rdr-006"></a>
#### PD-RDR-006 按钮、键盘与页码输入 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-rdr-006)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-RDR-006/F01 | 上下页按钮 | 已有行为 | 未映射 | Q23／Q24：三页样例通过 | 不适用 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-RDR-006/F02 | PageUpDown | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-006/F03 | 页码输入 | 已有行为 | 未映射 | Q23／Q24：三页样例通过 | 不适用 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-RDR-006/F04 | 边界禁用 | 已有行为 | 未映射 | Q23／Q24：三页样例通过 | 不适用 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |

<a id="pd-rdr-007"></a>
#### PD-RDR-007 恢复阅读位置 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-rdr-007)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-19-002-reading-position-correction](engineering/2026-11-19-002-reading-position-correction.md)；[2026-11-19-012-resume-prompt-toolbar](engineering/2026-11-19-012-resume-prompt-toolbar.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。盘点前总表有2条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-RDR-007/F01 | 30天内位置恢复 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-007/F02 | 超时从头 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-007/F03 | 显式续读 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-007/F04 | 真实阅读活动保存 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-007/F05 | 退出保存失败 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |

<a id="pd-rdr-008"></a>
#### PD-RDR-008 缩放百分比与适宽 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-rdr-008)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-19-007-pdf-gesture-zoom](engineering/2026-11-19-007-pdf-gesture-zoom.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-RDR-008/F01 | 百分比缩放 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-008/F02 | 适宽 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-008/F03 | 触控板捏合 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-008/F04 | Ctrl滚轮 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-008/F05 | 缩放偏好 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |

<a id="pd-rdr-009"></a>
#### PD-RDR-009 平移与手型 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-rdr-009)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-19-003-restriction-audit-assessment](engineering/2026-11-19-003-restriction-audit-assessment.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-RDR-009/F01 | 水平平移 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-009/F02 | 手型拖动 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-009/F03 | 可平移边界 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |

<a id="pd-rdr-010"></a>
#### PD-RDR-010 清晰度、缩放竞态与资源上限 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-rdr-010)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-19-007-pdf-gesture-zoom](engineering/2026-11-19-007-pdf-gesture-zoom.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-RDR-010/F01 | 高分辨率渲染 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-010/F02 | 缩放竞态丢弃 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-010/F03 | 页面资源上限 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-010/F04 | 大PDF资源回收 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |

<a id="pd-rdr-011"></a>
#### PD-RDR-011 目录、缩略图和文内搜索 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-rdr-011)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。
- 需一并核对的细则：顶部查找入口。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-RDR-011/F01 | PDF目录 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-011/F02 | 页面缩略图 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-011/F03 | 文内查找 | 已有行为 | 未映射 | Q23：八命中跳第七处通过 | 不适用 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |
| PD-RDR-011/F04 | 逐命中跳转 | 已有行为 | 未映射 | Q23：八命中跳第七处通过 | 不适用 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |
| PD-RDR-011/F05 | 顶部查找入口 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-011/F06 | 无文字反馈 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |

<a id="pd-rdr-012"></a>
#### PD-RDR-012 外观、工具栏与全屏 · P2

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-rdr-012)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-RDR-012/F01 | 阅读外观 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-012/F02 | 工具栏显示 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-RDR-012/F03 | 全屏 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |

<a id="pd-rdr-013"></a>
#### PD-RDR-013 双文献对照与单窗恢复 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-rdr-013)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-RDR-013/F01 | 第二篇选择 | Q21记录未实现；当前待复核 | 未映射 | 未验 | 不适用 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |
| PD-RDR-013/F02 | 双文献左右阅读 | Q21记录未实现；当前待复核 | 未映射 | 未验 | 不适用 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |
| PD-RDR-013/F03 | 独立阅读位置 | Q21记录未实现；当前待复核 | 未映射 | 未验 | 不适用 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |
| PD-RDR-013/F04 | 退出对照恢复 | Q21记录未实现；当前待复核 | 未映射 | 未验 | 不适用 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |

<a id="module-sel"></a>
### 正文选字与浮条（SEL）

<a id="pd-sel-001"></a>
#### PD-SEL-001 单击正文 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-sel-001)。代码／规则位置：[app/web/src/reader/SelectionToolbar.jsx](../app/web/src/reader/SelectionToolbar.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-19-003-restriction-audit-assessment](engineering/2026-11-19-003-restriction-audit-assessment.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-SEL-001/F01 | 单击正文清选区 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-001/F02 | 链接点击 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-001/F03 | 空白点击 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |

<a id="pd-sel-002"></a>
#### PD-SEL-002 双击选中完整词 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-sel-002)。代码／规则位置：[app/web/src/reader/SelectionToolbar.jsx](../app/web/src/reader/SelectionToolbar.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-SEL-002/F01 | 完整词双击 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-002/F02 | 连字符词边界 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-002/F03 | 音标与特殊符号边界 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |

<a id="pd-sel-003"></a>
#### PD-SEL-003 按字符拖选与反向选择 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-sel-003)。代码／规则位置：[app/web/src/reader/SelectionToolbar.jsx](../app/web/src/reader/SelectionToolbar.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-SEL-003/F01 | 字符拖选 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-003/F02 | 反向拖选 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-003/F03 | 跨行选区 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-003/F04 | 精确原文保留 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |

<a id="pd-sel-004"></a>
#### PD-SEL-004 多段与跨页追加 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-sel-004)。代码／规则位置：[app/web/src/reader/SelectionToolbar.jsx](../app/web/src/reader/SelectionToolbar.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-SEL-004/F01 | 多段追加 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-004/F02 | 跨页追加 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-004/F03 | 片段次序 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-004/F04 | 段数反馈 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |

<a id="pd-sel-005"></a>
#### PD-SEL-005 淡蓝色反馈与复制 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-sel-005)。代码／规则位置：[app/web/src/reader/SelectionToolbar.jsx](../app/web/src/reader/SelectionToolbar.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-SEL-005/F01 | 淡蓝选区反馈 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-005/F02 | 原生复制 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-005/F03 | 浮条复制 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-005/F04 | 多段复制顺序 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |

<a id="pd-sel-006"></a>
#### PD-SEL-006 浮条内容、翻译设置和禁用项 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-sel-006)。代码／规则位置：[app/web/src/reader/SelectionToolbar.jsx](../app/web/src/reader/SelectionToolbar.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)；[2026-11-22-017-popup-density-and-dictionary-audio](engineering/2026-11-22-017-popup-density-and-dictionary-audio.md)。
- 需一并核对的细则：统一查词与翻译；统一入口验收。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-SEL-006/F01 | 七图标浮条 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-006/F02 | 名称提示 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-006/F03 | 禁用原因 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-006/F04 | 默认翻译来源菜单 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-006/F05 | 长选区行为设置 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |

<a id="pd-sel-007"></a>
#### PD-SEL-007 浮条位置与跟随 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-sel-007)。代码／规则位置：[app/web/src/reader/SelectionToolbar.jsx](../app/web/src/reader/SelectionToolbar.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-SEL-007/F01 | 选区附近定位 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-007/F02 | 滚动跟随 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-007/F03 | 窗口边缘避让 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-007/F04 | 离屏收起 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |

<a id="pd-sel-008"></a>
#### PD-SEL-008 清理动作与功能区保留 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-sel-008)。代码／规则位置：[app/web/src/reader/SelectionToolbar.jsx](../app/web/src/reader/SelectionToolbar.jsx)、[app/web/src/viewer](../app/web/src/viewer)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-SEL-008/F01 | 正文清理选区 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-008/F02 | 功能区保留选区 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-008/F03 | 截图手型模式暂停 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |
| PD-SEL-008/F04 | 恢复选区与草稿 | 待分项核对 | 未映射 | 未验 | 真实设备／跨浏览器未验 | 待验收；按父节点线索核对 |

<a id="module-stc"></a>
### 查词与选区翻译（STC）

<a id="pd-stc-001"></a>
#### PD-STC-001 长短边界与自动开卡 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-stc-001)。代码／规则位置：[app/web/src/translation/SelectionTranslation.jsx](../app/web/src/translation/SelectionTranslation.jsx)、[app/web/src/translation/DictionaryResult.jsx](../app/web/src/translation/DictionaryResult.jsx)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-21-007-referer-venue-lookup-list](engineering/2026-11-21-007-referer-venue-lookup-list.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-STC-001/F01 | 短词长段判别 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-001/F02 | 长选区自动开卡 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-001/F03 | 工具栏模式 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-001/F04 | 自动开卡不外发 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="pd-stc-002"></a>
#### PD-STC-002 查词的一次点击查询 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-stc-002)。代码／规则位置：[app/web/src/translation/SelectionTranslation.jsx](../app/web/src/translation/SelectionTranslation.jsx)、[app/web/src/translation/DictionaryResult.jsx](../app/web/src/translation/DictionaryResult.jsx)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-17-015-dictionary-interactions](engineering/2026-11-17-015-dictionary-interactions.md)；[2026-11-22-017-popup-density-and-dictionary-audio](engineering/2026-11-22-017-popup-density-and-dictionary-audio.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-STC-002/F01 | 一次点击查词 | 已有行为 | 未映射 | Q23：合成词一次请求通过 | 真实词典未验 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |
| PD-STC-002/F02 | 来源选择 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-002/F03 | 切来源重新查询 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-002/F04 | 重复来源不重查 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-002/F05 | 原声发音 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-002/F06 | 英美音标 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-002/F07 | 无结果反馈 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="pd-stc-003"></a>
#### PD-STC-003 选区翻译的一次点击与浮窗 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-stc-003)。代码／规则位置：[app/web/src/translation/SelectionTranslation.jsx](../app/web/src/translation/SelectionTranslation.jsx)、[app/web/src/translation/DictionaryResult.jsx](../app/web/src/translation/DictionaryResult.jsx)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-17-003-pm-requirements-delivery](engineering/2026-11-17-003-pm-requirements-delivery.md)；[2026-11-20-003-selection-note-save](engineering/2026-11-20-003-selection-note-save.md)。盘点前总表有2条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-STC-003/F01 | 一次点击选区翻译 | 已有行为 | Q24：载荷核对通过 | Q24：同页跨行子集通过；跨页未验 | 真实提供方未验 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-STC-003/F02 | 附近结果浮窗 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-003/F03 | 排版换行清理 | 已有行为 | Q24：载荷核对通过 | Q24：同页跨行子集通过；跨页未验 | 真实提供方未验 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-STC-003/F04 | 跨页来源 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-003/F05 | 输入无效拒绝 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="pd-stc-004"></a>
#### PD-STC-004 卡片移动、边框缩放、关闭与草稿 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-stc-004)。代码／规则位置：[app/web/src/translation/SelectionTranslation.jsx](../app/web/src/translation/SelectionTranslation.jsx)、[app/web/src/translation/DictionaryResult.jsx](../app/web/src/translation/DictionaryResult.jsx)。
- 实现线索：[2026-11-19-013-compact-dictionary-card](engineering/2026-11-19-013-compact-dictionary-card.md)；[2026-11-22-012-dictionary-sizes-and-audio](engineering/2026-11-22-012-dictionary-sizes-and-audio.md)；[2026-11-22-017-popup-density-and-dictionary-audio](engineering/2026-11-22-017-popup-density-and-dictionary-audio.md)。盘点前总表有2条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-STC-004/F01 | 卡片拖动 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-004/F02 | 八向缩放 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-004/F03 | 自适应内容高度 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-004/F04 | 最大化还原 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-004/F05 | 尺寸偏好 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-004/F06 | 关闭草稿保护 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="pd-stc-005"></a>
#### PD-STC-005 任务与选区身份 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-stc-005)。代码／规则位置：[app/web/src/translation/SelectionTranslation.jsx](../app/web/src/translation/SelectionTranslation.jsx)、[app/web/src/translation/DictionaryResult.jsx](../app/web/src/translation/DictionaryResult.jsx)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。盘点前总表有2条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-STC-005/F01 | 选区快照 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-005/F02 | 任务身份 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-005/F03 | 迟到结果丢弃 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-005/F04 | 切来源隔离 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="pd-stc-006"></a>
#### PD-STC-006 查词结果与译文编辑 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-stc-006)。代码／规则位置：[app/web/src/translation/SelectionTranslation.jsx](../app/web/src/translation/SelectionTranslation.jsx)、[app/web/src/translation/DictionaryResult.jsx](../app/web/src/translation/DictionaryResult.jsx)。
- 实现线索：[2026-11-19-013-compact-dictionary-card](engineering/2026-11-19-013-compact-dictionary-card.md)；[2026-11-22-012-dictionary-sizes-and-audio](engineering/2026-11-22-012-dictionary-sizes-and-audio.md)；[2026-11-22-017-popup-density-and-dictionary-audio](engineering/2026-11-22-017-popup-density-and-dictionary-audio.md)。盘点前总表有2条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：菜单与内容自适应。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-STC-006/F01 | 词典结构化释义 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-006/F02 | 译文编辑 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-006/F03 | 复制结果 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-006/F04 | 出处按需查看 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-006/F05 | 紧凑来源菜单 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="pd-stc-007"></a>
#### PD-STC-007 慢响应、部分失败与重试 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-stc-007)。代码／规则位置：[app/web/src/translation/SelectionTranslation.jsx](../app/web/src/translation/SelectionTranslation.jsx)、[app/web/src/translation/DictionaryResult.jsx](../app/web/src/translation/DictionaryResult.jsx)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-17-003-pm-requirements-delivery](engineering/2026-11-17-003-pm-requirements-delivery.md)。盘点前总表有2条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-STC-007/F01 | 加载状态 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-007/F02 | 超时错误 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-007/F03 | 部分结果 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-007/F04 | 失败段重试 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-007/F05 | 结果不明不重发 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="pd-stc-008"></a>
#### PD-STC-008 结果保存与防重复 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-stc-008)。代码／规则位置：[app/web/src/translation/SelectionTranslation.jsx](../app/web/src/translation/SelectionTranslation.jsx)、[app/web/src/translation/DictionaryResult.jsx](../app/web/src/translation/DictionaryResult.jsx)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。盘点前总表有3条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-STC-008/F01 | 保存生词 | 已有行为 | 未映射 | Q23：保存落盘及无重复通过 | 真实词典未验 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |
| PD-STC-008/F02 | 保存摘录 | 已有行为 | Q24：落盘核对通过 | Q24：同页跨行／原ID编辑通过 | 不适用 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-STC-008/F03 | 原文片段锚点 | 已有行为 | Q24：落盘核对通过 | Q24：同页跨行／原ID编辑通过 | 不适用 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-STC-008/F04 | 同任务幂等保存 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-STC-008/F05 | 已存笔记原ID编辑 | 已有行为 | Q24：落盘核对通过 | Q24：同页跨行／原ID编辑通过 | 不适用 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-STC-008/F06 | 不完整保存限制 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="module-nte"></a>
### 笔记与标注（NTE）

<a id="pd-nte-001"></a>
#### PD-NTE-001 即时高亮 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-nte-001)。代码／规则位置：[app/web/src/notes](../app/web/src/notes)、[app/backend/notes](../app/backend/notes)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NTE-001/F01 | 选区高亮 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-001/F02 | 高亮颜色 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-001/F03 | 高亮即时持久化 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-001/F04 | 高亮来源 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-nte-002"></a>
#### PD-NTE-002 摘录与来源分离 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-nte-002)。代码／规则位置：[app/web/src/notes](../app/web/src/notes)、[app/backend/notes](../app/backend/notes)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NTE-002/F01 | 原文与个人正文分离 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-002/F02 | 摘录编辑 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-002/F03 | 跨页片段来源 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-nte-003"></a>
#### PD-NTE-003 自由笔记与双击空白 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-nte-003)。代码／规则位置：[app/web/src/notes](../app/web/src/notes)、[app/backend/notes](../app/backend/notes)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NTE-003/F01 | 新建自由笔记 | 已有行为 | 未映射 | Q23：第3页自由笔记通过 | 不适用 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |
| PD-NTE-003/F02 | 正文空白双击 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-003/F03 | 归属页 | 已有行为 | 未映射 | Q23：第3页自由笔记通过 | 不适用 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |
| PD-NTE-003/F04 | 空笔记取消 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-nte-004"></a>
#### PD-NTE-004 笔记与标注分组、数量及全库入口 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-nte-004)。代码／规则位置：[app/web/src/notes](../app/web/src/notes)、[app/backend/notes](../app/backend/notes)。
- 实现线索：[2026-11-19-015-task-review-batch](engineering/2026-11-19-015-task-review-batch.md)；[2026-11-20-009-note-page-label](engineering/2026-11-20-009-note-page-label.md)；[2026-11-20-017-reader-and-menu-batch](engineering/2026-11-20-017-reader-and-menu-batch.md)。
- 需一并核对的细则：空状态与密度；空状态；保存文案；笔记和标注密度；页码呈现；笔记接口的不存在资源。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NTE-004/F01 | 笔记标注分类 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-004/F02 | 类别数量 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-004/F03 | 筛选浮层 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-004/F04 | 全库入口 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-004/F05 | 短卡片密度 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-004/F06 | 来源页呈现 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-004/F07 | 空态 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-004/F08 | 保存文案 | 改为“笔记保存在本机”；未部署 | 构建／回归通过 | ENG自测：阅读器页脚可见 | 本地操作不涉及提供方 | 待独立验收；[ENG-014](engineering/2026-11-24-014-simplicity-loading-and-copy.md) |

<a id="pd-nte-005"></a>
#### PD-NTE-005 笔记定位与编辑 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-nte-005)。代码／规则位置：[app/web/src/notes](../app/web/src/notes)、[app/backend/notes](../app/backend/notes)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NTE-005/F01 | 定位原文 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-005/F02 | 未知来源提示 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-005/F03 | 编辑原对象 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-005/F04 | 原页与滚动保留 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-nte-006"></a>
#### PD-NTE-006 Markdown、公式、本地图片与标签 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-nte-006)。代码／规则位置：[app/web/src/notes](../app/web/src/notes)、[app/backend/notes](../app/backend/notes)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-19-003-restriction-audit-assessment](engineering/2026-11-19-003-restriction-audit-assessment.md)；[2026-11-20-011-note-tags-color](engineering/2026-11-20-011-note-tags-color.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：标签与颜色。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NTE-006/F01 | Markdown编辑预览 | 已有行为 | 未映射 | Q23：正文保存／导出通过；全工具未验 | 不适用 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |
| PD-NTE-006/F02 | 公式 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-006/F03 | 本地插图 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-006/F04 | 链接 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-006/F05 | 笔记标签 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-006/F06 | 颜色选择 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-006/F07 | 编辑快捷键 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-nte-007"></a>
#### PD-NTE-007 截图笔记 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-nte-007)。代码／规则位置：[app/web/src/notes](../app/web/src/notes)、[app/backend/notes](../app/backend/notes)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NTE-007/F01 | 区域截图 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-007/F02 | 截图来源坐标 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-007/F03 | 截图保存 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-007/F04 | 截图查看 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-nte-008"></a>
#### PD-NTE-008 绘图和 PDF 自由文字 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-nte-008)。代码／规则位置：[app/web/src/notes](../app/web/src/notes)、[app/backend/notes](../app/backend/notes)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NTE-008/F01 | 自由绘图 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-008/F02 | PDF文字标注 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-008/F03 | 绘图样式 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-008/F04 | 笔画编辑 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-008/F05 | 绘图保存 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-nte-009"></a>
#### PD-NTE-009 排序、删除与撤销重做 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-nte-009)。代码／规则位置：[app/web/src/notes](../app/web/src/notes)、[app/backend/notes](../app/backend/notes)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NTE-009/F01 | 笔记顺序 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-009/F02 | 笔记删除 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-009/F03 | 撤销 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-009/F04 | 重做 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-009/F05 | 共享篇内历史 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-nte-010"></a>
#### PD-NTE-010 全库笔记按时间或标签整理 · P2

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-nte-010)。代码／规则位置：[app/web/src/notes](../app/web/src/notes)、[app/backend/notes](../app/backend/notes)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NTE-010/F01 | 全库日期分组 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-010/F02 | 标签整理 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-010/F03 | 笔记搜索 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-010/F04 | 分页 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-010/F05 | 按论文来源过滤 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-nte-011"></a>
#### PD-NTE-011 带原文语境的生词回顾 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-nte-011)。代码／规则位置：[app/web/src/notes](../app/web/src/notes)、[app/backend/notes](../app/backend/notes)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-17-003-pm-requirements-delivery](engineering/2026-11-17-003-pm-requirements-delivery.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NTE-011/F01 | 生词隐藏释义 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-011/F02 | 逐词揭示 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-011/F03 | 切词复习 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-011/F04 | 原文语境 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-011/F05 | 缺来源反馈 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-nte-012"></a>
#### PD-NTE-012 生词笔记的紧凑显示 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-nte-012)。代码／规则位置：[app/web/src/notes](../app/web/src/notes)、[app/backend/notes](../app/backend/notes)。
- 实现线索：[2026-11-18-006-compact-vocabulary-notes](engineering/2026-11-18-006-compact-vocabulary-notes.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NTE-012/F01 | 紧凑词头 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-012/F02 | 英美音标一行 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-012/F03 | 短释义 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-012/F04 | 按需来源 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-NTE-012/F05 | 长内容展开 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="module-fig"></a>
### 图表与表格（FIG）

<a id="pd-fig-001"></a>
#### PD-FIG-001 按真实图号组织图表 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-fig-001)。代码／规则位置：[app/web/src/reader/FigureCatalog.jsx](../app/web/src/reader/FigureCatalog.jsx)、[app/web/src/reader/FigureViewer.jsx](../app/web/src/reader/FigureViewer.jsx)、[app/backend/analysis](../app/backend/analysis)。
- 实现线索：[2026-11-23-009-figures-names](engineering/2026-11-23-009-figures-names.md)；[2026-11-23-010-text-table-rows](engineering/2026-11-23-010-text-table-rows.md)；[2026-11-24-004-figure-table-architecture](engineering/2026-11-24-004-figure-table-architecture.md)。
- 需一并核对的细则：列表密度。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-FIG-001/F01 | 图表识别 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-001/F02 | 真实图号 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-001/F03 | 图片表格分类 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-001/F04 | 图注匹配 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-001/F05 | 隐藏不可靠候选 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-001/F06 | 手工优先 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-001/F07 | 筛选计数 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-fig-002"></a>
#### PD-FIG-002 从正文与缩略图打开 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-fig-002)。代码／规则位置：[app/web/src/reader/FigureCatalog.jsx](../app/web/src/reader/FigureCatalog.jsx)、[app/web/src/reader/FigureViewer.jsx](../app/web/src/reader/FigureViewer.jsx)、[app/backend/analysis](../app/backend/analysis)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-19-014-d1-analysis-wait](engineering/2026-11-19-014-d1-analysis-wait.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-FIG-002/F01 | 正文图号打开 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-002/F02 | 缩略图打开 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-002/F03 | 匹配等待 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-002/F04 | 无法定位提示 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-fig-003"></a>
#### PD-FIG-003 浮窗默认尺寸与窗口移动 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-fig-003)。代码／规则位置：[app/web/src/reader/FigureCatalog.jsx](../app/web/src/reader/FigureCatalog.jsx)、[app/web/src/reader/FigureViewer.jsx](../app/web/src/reader/FigureViewer.jsx)、[app/backend/analysis](../app/backend/analysis)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-FIG-003/F01 | 图窗初始尺寸 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-003/F02 | 窗口拖动 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-003/F03 | 边角调整 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-003/F04 | 最大化还原 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-003/F05 | 紧凑窗口 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-003/F06 | 窗口偏好 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-fig-004"></a>
#### PD-FIG-004 图片缩放与平移 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-fig-004)。代码／规则位置：[app/web/src/reader/FigureCatalog.jsx](../app/web/src/reader/FigureCatalog.jsx)、[app/web/src/reader/FigureViewer.jsx](../app/web/src/reader/FigureViewer.jsx)、[app/backend/analysis](../app/backend/analysis)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-FIG-004/F01 | 图像滚轮缩放 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-004/F02 | 按钮缩放 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-004/F03 | 指针锚点 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-004/F04 | 图内拖动 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-004/F05 | 双击缩放 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-004/F06 | 适应窗口 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-fig-005"></a>
#### PD-FIG-005 图表切换、关闭与固定旁览 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-fig-005)。代码／规则位置：[app/web/src/reader/FigureCatalog.jsx](../app/web/src/reader/FigureCatalog.jsx)、[app/web/src/reader/FigureViewer.jsx](../app/web/src/reader/FigureViewer.jsx)、[app/backend/analysis](../app/backend/analysis)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-19-003-restriction-audit-assessment](engineering/2026-11-19-003-restriction-audit-assessment.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-FIG-005/F01 | 上一张下一张 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-005/F02 | 关闭图窗 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-005/F03 | 固定旁览 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-005/F04 | 取消固定 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-005/F05 | 定位原文 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-005/F06 | 筛选内切图 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-fig-006"></a>
#### PD-FIG-006 添加、重框与编辑图注 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-fig-006)。代码／规则位置：[app/web/src/reader/FigureCatalog.jsx](../app/web/src/reader/FigureCatalog.jsx)、[app/web/src/reader/FigureViewer.jsx](../app/web/src/reader/FigureViewer.jsx)、[app/backend/analysis](../app/backend/analysis)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-FIG-006/F01 | 添加图表 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-006/F02 | 修改图号图注 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-006/F03 | 图片表格类型 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-006/F04 | 重新框选 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-006/F05 | 同对象保存 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-006/F06 | 人工校正保护 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-fig-007"></a>
#### PD-FIG-007 隐藏、恢复与手工项删除 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-fig-007)。代码／规则位置：[app/web/src/reader/FigureCatalog.jsx](../app/web/src/reader/FigureCatalog.jsx)、[app/web/src/reader/FigureViewer.jsx](../app/web/src/reader/FigureViewer.jsx)、[app/backend/analysis](../app/backend/analysis)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-FIG-007/F01 | 隐藏自动项 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-007/F02 | 已隐藏列表 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-007/F03 | 恢复隐藏项 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-007/F04 | 删除手工项 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-fig-008"></a>
#### PD-FIG-008 表格单元格、复制与 CSV · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-fig-008)。代码／规则位置：[app/web/src/reader/FigureCatalog.jsx](../app/web/src/reader/FigureCatalog.jsx)、[app/web/src/reader/FigureViewer.jsx](../app/web/src/reader/FigureViewer.jsx)、[app/backend/analysis](../app/backend/analysis)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-FIG-008/F01 | 表格单元格查看 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-008/F02 | 复制表格 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-008/F03 | CSV导出 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-FIG-008/F04 | 不可解析反馈 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="module-ref"></a>
### 引文、版本与附件（REF）

<a id="pd-ref-001"></a>
#### PD-REF-001 正文引文卡片 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ref-001)。代码／规则位置：[app/web/src/reader/ReferenceCards.jsx](../app/web/src/reader/ReferenceCards.jsx)、[app/web/src/notes/AttachmentManager.jsx](../app/web/src/notes/AttachmentManager.jsx)。
- 实现线索：[2026-11-19-001-pdf-analysis-worker](engineering/2026-11-19-001-pdf-analysis-worker.md)；[2026-11-19-014-d1-analysis-wait](engineering/2026-11-19-014-d1-analysis-wait.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：参考列表密度。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-REF-001/F01 | 正文引文卡片 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-001/F02 | 数字引用 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-001/F03 | 作者年份引用 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-001/F04 | 滚动跟随 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-001/F05 | 定位参考文献 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-001/F06 | 歧义候选 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-ref-002"></a>
#### PD-REF-002 文章入口与本地匹配 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ref-002)。代码／规则位置：[app/web/src/reader/ReferenceCards.jsx](../app/web/src/reader/ReferenceCards.jsx)、[app/web/src/notes/AttachmentManager.jsx](../app/web/src/notes/AttachmentManager.jsx)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-REF-002/F01 | 原文外链 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-002/F02 | 本地精确匹配 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-002/F03 | 近似候选 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-002/F04 | 检索入口 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-002/F05 | 引用复制 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-ref-003"></a>
#### PD-REF-003 独立论文与既有版本资料 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ref-003)。代码／规则位置：[app/web/src/reader/ReferenceCards.jsx](../app/web/src/reader/ReferenceCards.jsx)、[app/web/src/notes/AttachmentManager.jsx](../app/web/src/notes/AttachmentManager.jsx)。
- 实现线索：[2026-11-20-018-replace-pdf](engineering/2026-11-20-018-replace-pdf.md)；[2026-11-21-001-seven-product-decisions](engineering/2026-11-21-001-seven-product-decisions.md)；[2026-11-21-003-extension-same-title](engineering/2026-11-21-003-extension-same-title.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：替换主 PDF；替换后的资料；翻译历史与旧来源。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-REF-003/F01 | 独立论文记录 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-003/F02 | 替换PDF | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-003/F03 | 版本资料保护 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-003/F04 | 旧锚点失效 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-003/F05 | 原始来源URL | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-ref-004"></a>
#### PD-REF-004 添加和管理附件 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ref-004)。代码／规则位置：[app/web/src/reader/ReferenceCards.jsx](../app/web/src/reader/ReferenceCards.jsx)、[app/web/src/notes/AttachmentManager.jsx](../app/web/src/notes/AttachmentManager.jsx)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-20-006-attachment-experience](engineering/2026-11-20-006-attachment-experience.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：附件空态。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-REF-004/F01 | 多附件添加 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-004/F02 | 附件拖放 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-004/F03 | 附件下载 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-004/F04 | 附件重命名 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-004/F05 | 附件删除 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-004/F06 | 同名并存 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-REF-004/F07 | 部分失败重试 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="module-ai"></a>
### AI阅读与翻译任务（AI）

<a id="pd-ai-001"></a>
#### PD-AI-001 选区提问与普通提问 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ai-001)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/backend/translation](../app/backend/translation)。
- 实现线索：[2026-11-23-002-web-answer-streaming](engineering/2026-11-23-002-web-answer-streaming.md)；[2026-11-23-003-web-capable-models-and-effort-menu](engineering/2026-11-23-003-web-capable-models-and-effort-menu.md)；[2026-11-24-007-ai-single-send](engineering/2026-11-24-007-ai-single-send.md)。盘点前总表有5条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：所有 AI 提问统一发送；回答信息；AI 与查词记录分离；界面精简；建议问题布局；联网搜索提示；OpenAI 联网搜索；所有支持联网的模型；对话上下文；键盘；发送反馈；回答流式显示；用户问题气泡；消息字号一致；联网时的流式回答；模型选择；阅读器推理强度菜单；模型菜单；上下文；自动 compact；compact 后继续对话；压缩结果显示；压缩失败与边界；删除单条回答。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-AI-001/F01 | 输入框提问 | 已核实现；本批未部署 | ENG007 handlers／HTTP模拟通过 | ENG自测：输入框按钮及Enter通过 | 真实模型／IME未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |
| PD-AI-001/F02 | 选区提问 | 已核来源绑定；未部署 | 选区页码／segments快照模拟通过 | 本批未做原生跨页选文 | 真实模型未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |
| PD-AI-001/F03 | 建议问题 | 已核与草稿附图隔离 | handlers模拟通过 | 精读同路径；三个建议按钮未逐一点击 | 真实模型未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |
| PD-AI-001/F04 | 所有入口一次发送 | 已统一ask执行；未部署 | 文字／附图／重试／独立翻译回归通过 | ENG自测子集无二次确认；全入口矩阵未全验 | 真实模型／设备未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |
| PD-AI-001/F05 | 问题即时显示 | 已核准备及等待反馈 | handlers与运行状态模拟通过 | ENG自测：附图及普通问题即时显示 | 真实模型未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |
| PD-AI-001/F06 | Enter与输入法 | 已有行为 | 未映射 | Q24：一次Enter通过；IME未验 | 真实模型未验 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-AI-001/F07 | 默认全文范围 | 已有行为 | 未映射 | Q24：三页样例3/3通过 | 真实模型未验 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-AI-001/F08 | 页码章节范围 | 已核重试保留原范围 | 失败重试scope模拟通过 | 本批未做范围选择GUI | 真实模型未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |
| PD-AI-001/F09 | 模型选择 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-001/F10 | 推理强度选择 | 已有行为 | 未映射 | Q23：菜单显示通过；模型行为未验 | 真实模型未验 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |
| PD-AI-001/F11 | 移除Default选项 | 已有行为 | 未映射 | Q23：菜单显示通过；模型行为未验 | 真实模型未验 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |
| PD-AI-001/F12 | 对话历史偏好 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-001/F13 | 自动compact | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-001/F14 | 压缩快照复用 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-001/F15 | 流式文本 | 有实现报告 | Q23：各17个模拟用例通过 | Q24：完整流结果通过；中间分片时序未采样 | 真实模型未验 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |
| PD-AI-001/F16 | 联网流式 | 有实现报告 | Q23：各17个模拟用例通过 | Q24：完整流结果通过；中间分片时序未采样 | 真实模型未验 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |
| PD-AI-001/F17 | 联网开关 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-001/F18 | 所有支持模型联网 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-001/F19 | 网页来源与计数 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-001/F20 | 停止生成 | 附图已接同一停止路径 | 停止前后／迟到结果模拟通过 | 按钮已见；本批未点击Stop | 真实模型未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |
| PD-AI-001/F21 | 未完成回答 | 已核附图未完成保存 | 中断／失败模拟通过 | 本批未做中断GUI | 真实模型未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |
| PD-AI-001/F22 | 单条回答删除 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-001/F23 | AI查词记录分离 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-001/F24 | 消息字号一致 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="pd-ai-002"></a>
#### PD-AI-002 证据、页码与答案保存 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ai-002)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/backend/translation](../app/backend/translation)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-22-018-ai-streaming](engineering/2026-11-22-018-ai-streaming.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-AI-002/F01 | 证据页码 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-002/F02 | 页码定位 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-002/F03 | 非法证据反馈 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-002/F04 | 保存回答为笔记 | 已有行为 | 未映射 | Q23：回答及模型脚注落盘通过 | 真实模型未验 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |
| PD-AI-002/F05 | AI来源标记 | 已有行为 | 未映射 | Q23：回答及模型脚注落盘通过 | 真实模型未验 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |

<a id="pd-ai-003"></a>
#### PD-AI-003 图表视觉问答 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ai-003)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/backend/translation](../app/backend/translation)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-AI-003/F01 | 图窗直接提问 | 图窗直接准备草稿；未部署 | 实际图窗handler测试通过 | ENG自测：图窗→草稿零调用→发送一次 | 真实视觉模型未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |
| PD-AI-003/F02 | 固定图表提问 | 固定提问复用准备函数 | 统一ask回归通过 | ENG自测：AI单批候选固定→附图→Enter通过 | 真实视觉模型未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |
| PD-AI-003/F03 | 截图提问 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-003/F04 | 附图查看移除 | 附图可查看／移除 | 来源与新草稿保护模拟通过 | ENG自测：查看与移除零调用 | 真实模型未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |
| PD-AI-003/F05 | 图片模型能力校验 | 保留文本服务拒绝；未知视觉能力仍待核 | DeepSeek文本／图像联网混合拒绝通过 | 本批未做能力错误GUI | 自定义／真实视觉能力未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |
| PD-AI-003/F06 | 图片与文字快照 | 绑定原裁图／页与所选模型 | 三服务裁图字节／快照失效模拟通过 | ENG自测：第2页附图发送一次 | 真实模型未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |
| PD-AI-003/F07 | 视觉结果来源 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="pd-ai-004"></a>
#### PD-AI-004 当前页与远程全文翻译 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ai-004)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/backend/translation](../app/backend/translation)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-19-003-restriction-audit-assessment](engineering/2026-11-19-003-restriction-audit-assessment.md)；[2026-11-19-005-export-and-model-chunks](engineering/2026-11-19-005-export-and-model-chunks.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-AI-004/F01 | 当前页翻译 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-004/F02 | 远程全文翻译 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-004/F03 | 本次引擎选择 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-004/F04 | 完整任务预览 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-004/F05 | 逐页结果保存 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="pd-ai-005"></a>
#### PD-AI-005 本机逐页任务的开始与暂停 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ai-005)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/backend/translation](../app/backend/translation)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-AI-005/F01 | 本机逐页任务 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-005/F02 | 任务开始 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-005/F03 | 暂停继续 | 取消／暂停结算已统一；未部署 | Event迟到成功／异常／暂停／删除模拟通过 | 本批未做翻译任务GUI | 真实Ollama未验 | 待独立验收；[ENG-012](engineering/2026-11-24-012-translation-job-cancellation.md) |
| PD-AI-005/F04 | 无文本页跳过 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-005/F05 | 任务进度 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="pd-ai-006"></a>
#### PD-AI-006 任务取消、重试与截断 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ai-006)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/backend/translation](../app/backend/translation)。
- 实现线索：[2026-11-17-003-pm-requirements-delivery](engineering/2026-11-17-003-pm-requirements-delivery.md)；[2026-11-17-005-architecture-documentation](engineering/2026-11-17-005-architecture-documentation.md)；[2026-11-19-005-export-and-model-chunks](engineering/2026-11-19-005-export-and-model-chunks.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-AI-006/F01 | 取消任务 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-006/F02 | 重试失败段 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-006/F03 | 整批重新翻译 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-006/F04 | 截断状态 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-006/F05 | 迟到结果处理 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="pd-ai-007"></a>
#### PD-AI-007 原译文对照与历史 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ai-007)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/backend/translation](../app/backend/translation)。
- 实现线索：[2026-11-20-010-translation-sidebar](engineering/2026-11-20-010-translation-sidebar.md)；[2026-11-22-011-service-errors-and-translation-panel](engineering/2026-11-22-011-service-errors-and-translation-panel.md)；[2026-11-22-020-translation-panel-menus](engineering/2026-11-22-020-translation-panel-menus.md)。盘点前总表有2条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：界面；翻译面板布局。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-AI-007/F01 | 历史类型筛选 | 已有行为 | 未映射 | Q24：历史只读／英文390px子集通过 | 不适用 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-AI-007/F02 | 批次选择 | 已有行为 | 未映射 | Q24：历史只读／英文390px子集通过 | 不适用 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-AI-007/F03 | 来源页选择 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-007/F04 | 译文优先 | 已有行为 | 未映射 | Q24：历史只读／英文390px子集通过 | 不适用 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-AI-007/F05 | 原文折叠 | 已有行为 | 未映射 | Q24：历史只读／英文390px子集通过 | 不适用 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-AI-007/F06 | 任务详情 | 已有行为 | 未映射 | Q24：历史只读／英文390px子集通过 | 不适用 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-AI-007/F07 | 定位原文 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-007/F08 | 历史结果存笔记 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-007/F09 | 未知类型处理 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-007/F10 | 失败重试 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="pd-ai-008"></a>
#### PD-AI-008 自定义精读问题 · P2

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ai-008)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/backend/translation](../app/backend/translation)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)；[2026-11-22-001-ai-send-feedback-footer-panel-widths](engineering/2026-11-22-001-ai-send-feedback-footer-panel-widths.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-AI-008/F01 | 精读十问选择 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-008/F02 | 自定义问题 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-008/F03 | 自己作答 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-008/F04 | 向AI提问 | 沿统一ask执行；未部署 | 无残图及草稿保留模拟通过 | ENG自测：显式精读问题一次发送，无残图 | 真实模型未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |
| PD-AI-008/F05 | 同问题笔记更新 | Q21记录每次新建；当前待复核 | 未映射 | 未验 | 不适用 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |

<a id="pd-ai-009"></a>
#### PD-AI-009 翻译分段与完整性 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ai-009)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/backend/translation](../app/backend/translation)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-AI-009/F01 | 按来源分段 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-009/F02 | 句末切分 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-009/F03 | 公式边界 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-009/F04 | 模型窗口预检 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-009/F05 | 分段完整性 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="pd-ai-010"></a>
#### PD-AI-010 统一翻译任务、选区浮窗与面板 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ai-010)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/backend/translation](../app/backend/translation)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-22-006-translation-sources-all-listed](engineering/2026-11-22-006-translation-sources-all-listed.md)；[2026-11-22-011-service-errors-and-translation-panel](engineering/2026-11-22-011-service-errors-and-translation-panel.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-AI-010/F01 | 单一翻译任务 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-010/F02 | 近文浮窗 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-010/F03 | 主动移入面板 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-010/F04 | 范围选择 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-010/F05 | 临时引擎 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-010/F06 | 搬移保留结果 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="pd-ai-011"></a>
#### PD-AI-011 在线阅读时的原译文定位 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-ai-011)。代码／规则位置：[app/web/src/reader/ReaderPage.jsx](../app/web/src/reader/ReaderPage.jsx)、[app/backend/translation](../app/backend/translation)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-AI-011/F01 | 原译对照 | Q21记录缺口；当前待复核 | 未映射 | 未验 | 不适用 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |
| PD-AI-011/F02 | 跟随当前页 | Q21记录缺口；当前待复核 | 未映射 | 未验 | 不适用 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |
| PD-AI-011/F03 | 译段反向定位 | Q21记录缺口；当前待复核 | 未映射 | 未验 | 不适用 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |
| PD-AI-011/F04 | 退出保持位置 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-AI-011/F05 | 回到对照前位置 | Q21记录缺口；当前待复核 | 未映射 | 未验 | 不适用 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |

<a id="module-net"></a>
### 服务、联网与发现（NET）

<a id="pd-net-001"></a>
#### PD-NET-001 远程预览和一次点击动作的边界 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-net-001)。代码／规则位置：[app/web/src/settings](../app/web/src/settings)、[app/backend/settings](../app/backend/settings)、[app/web/src/library/Discover.jsx](../app/web/src/library/Discover.jsx)。
- 实现线索：[2026-11-17-015-dictionary-interactions](engineering/2026-11-17-015-dictionary-interactions.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)；[2026-11-24-007-ai-single-send](engineering/2026-11-24-007-ai-single-send.md)。盘点前总表有3条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NET-001/F01 | 一次显式动作边界 | AI统一一次动作；其他任务保留规则 | 显式ask／旧approval拒绝模拟通过 | ENG自测：附图／精读／普通子集通过 | 真实外发未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |
| PD-NET-001/F02 | 其他任务预览确认 | 保留模型翻译确认 | model translation Send回归通过 | ENG自测：本页模型翻译预览后执行一次 | 其他任务全矩阵未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |
| PD-NET-001/F03 | 最小发送范围 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-001/F04 | 不可变请求快照 | 已核问题来源快照 | PDF／设置／历史失效及图像字节模拟通过 | GUI子集通过；切换竞态未全验 | 真实服务未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |
| PD-NET-001/F05 | 防重复消费 | 单次消费；不自动重发不明结果 | 重复token／双击／不明结果模拟通过 | ENG自测：各显式动作模型调用数核对 | 真实服务未验 | 待独立验收；[ENG-007](engineering/2026-11-24-007-ai-single-send.md) |

<a id="pd-net-002"></a>
#### PD-NET-002 凭据、地址与本机边界 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-net-002)。代码／规则位置：[app/web/src/settings](../app/web/src/settings)、[app/backend/settings](../app/backend/settings)、[app/web/src/library/Discover.jsx](../app/web/src/library/Discover.jsx)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-17-003-pm-requirements-delivery](engineering/2026-11-17-003-pm-requirements-delivery.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NET-002/F01 | 凭据本机保存 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-002/F02 | 密钥不回显 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-002/F03 | 地址凭据隔离 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-002/F04 | 远程地址校验 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-002/F05 | 备份排除密钥 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="pd-net-003"></a>
#### PD-NET-003 查词、默认翻译来源与模型设置 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-net-003)。代码／规则位置：[app/web/src/settings](../app/web/src/settings)、[app/backend/settings](../app/backend/settings)、[app/web/src/library/Discover.jsx](../app/web/src/library/Discover.jsx)。
- 实现线索：[2026-11-22-014-model-list-and-reasoning-effort](engineering/2026-11-22-014-model-list-and-reasoning-effort.md)；[2026-11-22-019-bing-dictionary](engineering/2026-11-22-019-bing-dictionary.md)；[2026-11-23-003-web-capable-models-and-effort-menu](engineering/2026-11-23-003-web-capable-models-and-effort-menu.md)。盘点前总表有2条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：Bing Dictionary；DeepSeek 接入与迁移；推理强度与默认；服务与模型选择；模型设置精简；上下文设置与翻译影响；连接失败提示。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NET-003/F01 | 模型服务配置 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-003/F02 | 词典默认来源 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-003/F03 | 翻译默认来源 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-003/F04 | 目标语言 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-003/F05 | 按服务默认模型强度 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-003/F06 | 自定义模型 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-003/F07 | 模型列表刷新 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-003/F08 | 设置保存 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-003/F09 | 连接错误分类 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="pd-net-004"></a>
#### PD-NET-004 状态检查与高级配置 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-net-004)。代码／规则位置：[app/web/src/settings](../app/web/src/settings)、[app/backend/settings](../app/backend/settings)、[app/web/src/library/Discover.jsx](../app/web/src/library/Discover.jsx)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NET-004/F01 | 服务状态 | Q21记录缺口；当前待复核 | 未映射 | 未验 | 真实提供方未验 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |
| PD-NET-004/F02 | 最近检测时间 | Q21记录缺口；当前待复核 | 未映射 | 未验 | 真实提供方未验 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |
| PD-NET-004/F03 | 测试连接 | Q21记录缺口；当前待复核 | 未映射 | 未验 | 真实提供方未验 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |
| PD-NET-004/F04 | 高级地址 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-004/F05 | 模型窗口配置 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-004/F06 | 本地模型帮助 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="pd-net-005"></a>
#### PD-NET-005 发现与加入题录 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-net-005)。代码／规则位置：[app/web/src/settings](../app/web/src/settings)、[app/backend/settings](../app/backend/settings)、[app/web/src/library/Discover.jsx](../app/web/src/library/Discover.jsx)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-17-003-pm-requirements-delivery](engineering/2026-11-17-003-pm-requirements-delivery.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：发现页空态。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-NET-005/F01 | 论文关键词搜索 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-005/F02 | DOI搜索 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-005/F03 | 检索预览 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-005/F04 | 结果题录 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-005/F05 | 加入库 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |
| PD-NET-005/F06 | 仅题录状态 | 待分项核对 | 未映射 | 未验 | 真实提供方未验或待评估 | 待验收；按父节点线索核对 |

<a id="module-exp"></a>
### 导出（EXP）

<a id="pd-exp-001"></a>
#### PD-EXP-001 原文件与带标注 PDF · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-exp-001)。代码／规则位置：[app/backend/library/service.py](../app/backend/library/service.py)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-19-003-restriction-audit-assessment](engineering/2026-11-19-003-restriction-audit-assessment.md)；[2026-11-19-005-export-and-model-chunks](engineering/2026-11-19-005-export-and-model-chunks.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-EXP-001/F01 | 原PDF下载 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-EXP-001/F02 | 带标注PDF | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-EXP-001/F03 | 无效锚点报告 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-EXP-001/F04 | 原PDF保护 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-exp-002"></a>
#### PD-EXP-002 Markdown 和离线 HTML 笔记 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-exp-002)。代码／规则位置：[app/backend/library/service.py](../app/backend/library/service.py)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-18-002-mcp-ai-control](engineering/2026-11-18-002-mcp-ai-control.md)；[2026-11-19-005-export-and-model-chunks](engineering/2026-11-19-005-export-and-model-chunks.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-EXP-002/F01 | Markdown导出 | 已有行为 | Q23：导出内容核对通过 | Q23：下载子集通过 | 不适用 | 待验收；[证据](qa/2026-11-23-001-latest-version-regression.md) |
| PD-EXP-002/F02 | 离线HTML导出 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-EXP-002/F03 | 按篇与批量笔记 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-EXP-002/F04 | 图片资源 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-EXP-002/F05 | 缺失内容清单 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-exp-003"></a>
#### PD-EXP-003 BibTeX、RIS 与简式引用 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-exp-003)。代码／规则位置：[app/backend/library/service.py](../app/backend/library/service.py)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-EXP-003/F01 | 单篇BibTeX | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-EXP-003/F02 | 批量BibTeX | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-EXP-003/F03 | 单篇RIS | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-EXP-003/F04 | 批量RIS | Q21记录未实现；当前待复核 | 未映射 | 未验 | 不适用 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |
| PD-EXP-003/F05 | 简式引用 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-EXP-003/F06 | 引用复制 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-exp-004"></a>
#### PD-EXP-004 对照 PDF · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-exp-004)。代码／规则位置：[app/backend/library/service.py](../app/backend/library/service.py)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-EXP-004/F01 | 双语PDF | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-EXP-004/F02 | 实际批次范围 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-EXP-004/F03 | 缺译与跳过标记 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-EXP-004/F04 | 生词选区TXT | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-EXP-004/F05 | 导出错误重试 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="module-dat"></a>
### 备份恢复与迁移（DAT）

<a id="pd-dat-001"></a>
#### PD-DAT-001 数据位置与完整备份 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-dat-001)。代码／规则位置：[app/backend/settings/restore.py](../app/backend/settings/restore.py)、[app/scripts/maintenance/import_readpaper.py](../app/scripts/maintenance/import_readpaper.py)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-17-004-settings-label](engineering/2026-11-17-004-settings-label.md)；[2026-11-17-005-architecture-documentation](engineering/2026-11-17-005-architecture-documentation.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-DAT-001/F01 | 本机数据目录 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-001/F02 | 完整ZIP备份 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-001/F03 | 备份清单 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-001/F04 | 密钥排除 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-001/F05 | 备份下载 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-dat-002"></a>
#### PD-DAT-002 恢复先检查再应用 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-dat-002)。代码／规则位置：[app/backend/settings/restore.py](../app/backend/settings/restore.py)、[app/scripts/maintenance/import_readpaper.py](../app/scripts/maintenance/import_readpaper.py)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-DAT-002/F01 | 恢复文件选择 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-002/F02 | 恢复校验预览 | 有实现报告 | Q24：API子集通过 | Q24：GUI上传受工具阻塞 | 不适用 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-DAT-002/F03 | 冲突选择 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-002/F04 | 应用前恢复点 | 有实现报告 | Q24：API子集通过 | Q24：GUI上传受工具阻塞 | 不适用 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-DAT-002/F05 | 取消恢复 | 有实现报告 | Q24：API子集通过 | Q24：GUI上传受工具阻塞 | 不适用 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |

<a id="pd-dat-003"></a>
#### PD-DAT-003 论文身份和哈希去重 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-dat-003)。代码／规则位置：[app/backend/settings/restore.py](../app/backend/settings/restore.py)、[app/scripts/maintenance/import_readpaper.py](../app/scripts/maintenance/import_readpaper.py)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-DAT-003/F01 | 稳定论文ID | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-003/F02 | 文件哈希去重 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-003/F03 | 题录身份匹配 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-003/F04 | 同标题冲突 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-dat-004"></a>
#### PD-DAT-004 已有论文的新增笔记合并 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-dat-004)。代码／规则位置：[app/backend/settings/restore.py](../app/backend/settings/restore.py)、[app/scripts/maintenance/import_readpaper.py](../app/scripts/maintenance/import_readpaper.py)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-DAT-004/F01 | 新增笔记合并 | 有实现报告 | Q24：API保留身份／冲突／幂等通过 | GUI恢复闭环未验 | 不适用 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-DAT-004/F02 | 原笔记身份 | 有实现报告 | Q24：API保留身份／冲突／幂等通过 | GUI恢复闭环未验 | 不适用 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-DAT-004/F03 | 笔记冲突副本 | 有实现报告 | Q24：API保留身份／冲突／幂等通过 | GUI恢复闭环未验 | 不适用 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |
| PD-DAT-004/F04 | 删除墓碑 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-004/F05 | 重复恢复幂等 | 有实现报告 | Q24：API保留身份／冲突／幂等通过 | GUI恢复闭环未验 | 不适用 | 待验收；[证据](qa/2026-11-24-001-acceptance-recheck.md) |

<a id="pd-dat-005"></a>
#### PD-DAT-005 其他内容的合并和冲突 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-dat-005)。代码／规则位置：[app/backend/settings/restore.py](../app/backend/settings/restore.py)、[app/scripts/maintenance/import_readpaper.py](../app/scripts/maintenance/import_readpaper.py)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-DAT-005/F01 | 文件夹合并 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-005/F02 | 图表合并 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-005/F03 | 附件合并 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-005/F04 | 翻译合并 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-005/F05 | 设置冲突 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-005/F06 | 阅读进度冲突 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-dat-006"></a>
#### PD-DAT-006 应用失败与恢复报告 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-dat-006)。代码／规则位置：[app/backend/settings/restore.py](../app/backend/settings/restore.py)、[app/scripts/maintenance/import_readpaper.py](../app/scripts/maintenance/import_readpaper.py)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-DAT-006/F01 | 失败回滚 | 事务凭据判定与补偿已实现；未部署 | 故障注入及新旧日志保全子集通过 | 恢复GUI完整闭环未验 | 真实断电／磁盘未验 | 待独立验收；[ENG-011](engineering/2026-11-24-011-restore-transaction-receipt.md) |
| PD-DAT-006/F02 | 恢复报告 | 按操作身份幂等报告 | 报告前后中断／重复恢复模拟通过 | 恢复GUI完整闭环未验 | 真实磁盘未验 | 待独立验收；[ENG-011](engineering/2026-11-24-011-restore-transaction-receipt.md) |
| PD-DAT-006/F03 | 部分失败明示 | 补偿失败保留输入并阻止新库读写 | 失败与重启拒绝服务模拟通过 | 本批未做失败GUI | 真实断电／磁盘未验 | 待独立验收；[ENG-011](engineering/2026-11-24-011-restore-transaction-receipt.md) |
| PD-DAT-006/F04 | 恢复点还原 | 先回退数据库再清本次文件 | 回退失败及回退后中断模拟通过 | 恢复GUI完整闭环未验 | 真实断电／磁盘未验 | 待独立验收；[ENG-011](engineering/2026-11-24-011-restore-transaction-receipt.md) |
| PD-DAT-006/F05 | 历史栈重置说明 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-dat-007"></a>
#### PD-DAT-007 ReadPaper 本地导出包导入 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-dat-007)。代码／规则位置：[app/backend/settings/restore.py](../app/backend/settings/restore.py)、[app/scripts/maintenance/import_readpaper.py](../app/scripts/maintenance/import_readpaper.py)。
- 实现线索：[2026-11-17-001-migration-and-reading](engineering/2026-11-17-001-migration-and-reading.md)；[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。盘点前总表有2条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-DAT-007/F01 | 界面选择ReadPaper包 | Q21记录无GUI；当前待复核 | 未映射 | 未验 | 不适用 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |
| PD-DAT-007/F02 | 导入预览 | Q21记录无GUI；当前待复核 | 未映射 | 未验 | 不适用 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |
| PD-DAT-007/F03 | 目录PDF笔记迁移 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-007/F04 | 重复迁移 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-007/F05 | 迁移报告 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-dat-008"></a>
#### PD-DAT-008 旧批注转换与待检查项 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-dat-008)。代码／规则位置：[app/backend/settings/restore.py](../app/backend/settings/restore.py)、[app/scripts/maintenance/import_readpaper.py](../app/scripts/maintenance/import_readpaper.py)。
- 实现线索：[2026-11-17-001-migration-and-reading](engineering/2026-11-17-001-migration-and-reading.md)；[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-DAT-008/F01 | 文字批注转换 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-008/F02 | 截图批注转换 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-008/F03 | 异常载荷保留 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-008/F04 | 待校对列表 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-008/F05 | 原始信息对照 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-dat-009"></a>
#### PD-DAT-009 旧格式兼容与数据升级 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-dat-009)。代码／规则位置：[app/backend/settings/restore.py](../app/backend/settings/restore.py)、[app/scripts/maintenance/import_readpaper.py](../app/scripts/maintenance/import_readpaper.py)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-19-003-restriction-audit-assessment](engineering/2026-11-19-003-restriction-audit-assessment.md)；[2026-11-19-004-protocol-migration-assessment](engineering/2026-11-19-004-protocol-migration-assessment.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-DAT-009/F01 | 旧格式升级 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-009/F02 | 未知字段保留 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-009/F03 | 旧收藏清理 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-009/F04 | 升级前备份 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-009/F05 | 升级后数量核对 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="pd-dat-010"></a>
#### PD-DAT-010 迁入阅读状态、进度与时间 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-dat-010)。代码／规则位置：[app/backend/settings/restore.py](../app/backend/settings/restore.py)、[app/scripts/maintenance/import_readpaper.py](../app/scripts/maintenance/import_readpaper.py)。
- 实现线索：[2026-11-17-001-migration-and-reading](engineering/2026-11-17-001-migration-and-reading.md)；[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-19-002-reading-position-correction](engineering/2026-11-19-002-reading-position-correction.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-DAT-010/F01 | 迁入阅读状态 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-010/F02 | 真实进度与未知值 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-010/F03 | 最后阅读时间 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-010/F04 | 阅读要点 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |
| PD-DAT-010/F05 | 原始日期保留 | 待分项核对 | 未映射 | 未验 | 待评估；本地操作无需提供方 | 待验收；按父节点线索核对 |

<a id="module-mcp"></a>
### AI客户端连接与控制（MCP）

<a id="pd-mcp-001"></a>
#### PD-MCP-001 连接设置、客户端配置与撤销 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-mcp-001)。代码／规则位置：[app/backend/integrations/mcp](../app/backend/integrations/mcp)、[app/mcp](../app/mcp)。
- 实现线索：[2026-11-18-002-mcp-ai-control](engineering/2026-11-18-002-mcp-ai-control.md)；[2026-11-19-015-task-review-batch](engineering/2026-11-19-015-task-review-batch.md)；[2026-11-21-004-qa-simplicity-batches](engineering/2026-11-21-004-qa-simplicity-batches.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。
- 需一并核对的细则：历史连接密度。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-MCP-001/F01 | 启停连接 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-001/F02 | 新建配对 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-001/F03 | 权限选择 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-001/F04 | 配置复制 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-001/F05 | 撤销连接 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-001/F06 | 协议测试 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-001/F07 | 撤销历史 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |

<a id="pd-mcp-002"></a>
#### PD-MCP-002 工具契约、结构结果与可靠重试 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-mcp-002)。代码／规则位置：[app/backend/integrations/mcp](../app/backend/integrations/mcp)、[app/mcp](../app/mcp)。
- 实现线索：[2026-11-18-002-mcp-ai-control](engineering/2026-11-18-002-mcp-ai-control.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-MCP-002/F01 | 结构化工具契约 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-002/F02 | 幂等requestID | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-002/F03 | 操作状态 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-002/F04 | 可靠重试 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-002/F05 | 错误分类 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-002/F06 | 版本冲突 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |

<a id="pd-mcp-003"></a>
#### PD-MCP-003 文献、页文、笔记与来源读取 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-mcp-003)。代码／规则位置：[app/backend/integrations/mcp](../app/backend/integrations/mcp)、[app/mcp](../app/mcp)。
- 实现线索：[2026-11-18-002-mcp-ai-control](engineering/2026-11-18-002-mcp-ai-control.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-MCP-003/F01 | 列文献 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-003/F02 | 读题录 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-003/F03 | 读页文 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-003/F04 | 搜正文 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-003/F05 | 列读笔记 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-003/F06 | 不可变来源引用 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |

<a id="pd-mcp-004"></a>
#### PD-MCP-004 导入与文献、文件夹、默认来源整理 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-mcp-004)。代码／规则位置：[app/backend/integrations/mcp](../app/backend/integrations/mcp)、[app/mcp](../app/mcp)。
- 实现线索：[2026-11-18-002-mcp-ai-control](engineering/2026-11-18-002-mcp-ai-control.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-MCP-004/F01 | PDF导入 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-004/F02 | 题录编辑 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-004/F03 | 文件夹创建编辑 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-004/F04 | 文件夹归属 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-004/F05 | 默认来源设置 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |

<a id="pd-mcp-005"></a>
#### PD-MCP-005 AI创建、编辑、删除笔记与撤销 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-mcp-005)。代码／规则位置：[app/backend/integrations/mcp](../app/backend/integrations/mcp)、[app/mcp](../app/mcp)。
- 实现线索：[2026-11-18-002-mcp-ai-control](engineering/2026-11-18-002-mcp-ai-control.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-MCP-005/F01 | 新建笔记 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-005/F02 | 更新原笔记 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-005/F03 | 删除笔记 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-005/F04 | 撤销重做 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-005/F05 | 来源保护 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |

<a id="pd-mcp-006"></a>
#### PD-MCP-006 打开论文、读取选区与控制具体阅读器 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-mcp-006)。代码／规则位置：[app/backend/integrations/mcp](../app/backend/integrations/mcp)、[app/mcp](../app/mcp)。
- 实现线索：[2026-11-18-002-mcp-ai-control](engineering/2026-11-18-002-mcp-ai-control.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-MCP-006/F01 | 打开论文 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-006/F02 | 列阅读器 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-006/F03 | 读取选区 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-006/F04 | 指定阅读器跳页 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-006/F05 | 调整布局 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-006/F06 | 草稿等待 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-006/F07 | 执行回执 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |

<a id="pd-mcp-007"></a>
#### PD-MCP-007 图表、引文、附件读取和导出产物 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-mcp-007)。代码／规则位置：[app/backend/integrations/mcp](../app/backend/integrations/mcp)、[app/mcp](../app/mcp)。
- 实现线索：[2026-11-18-002-mcp-ai-control](engineering/2026-11-18-002-mcp-ai-control.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-MCP-007/F01 | 读图表 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-007/F02 | 读引文 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-007/F03 | 读附件 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-007/F04 | 导出产物 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-007/F05 | 分块产物读取 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |

<a id="pd-mcp-008"></a>
#### PD-MCP-008 已存翻译、长任务、取消与远程执行 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-mcp-008)。代码／规则位置：[app/backend/integrations/mcp](../app/backend/integrations/mcp)、[app/mcp](../app/mcp)。
- 实现线索：[2026-11-18-002-mcp-ai-control](engineering/2026-11-18-002-mcp-ai-control.md)。盘点前总表有2条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-MCP-008/F01 | 读翻译历史 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-008/F02 | 明确委托翻译 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-008/F03 | 长任务进度 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-008/F04 | 取消 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-008/F05 | 失败重试 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-008/F06 | 结果不明对账 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |

<a id="pd-mcp-009"></a>
#### PD-MCP-009 删除、恢复和外发的明确批准 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-mcp-009)。代码／规则位置：[app/backend/integrations/mcp](../app/backend/integrations/mcp)、[app/mcp](../app/mcp)。
- 实现线索：未找到直接引用本编号的工程记录；保留待核对。盘点前总表有2条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-MCP-009/F01 | 准备影响预览 | Q21记录缺口；当前待复核 | 未映射 | 未验 | 真实客户端未验 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |
| PD-MCP-009/F02 | 本机批准 | Q21记录缺口；当前待复核 | 未映射 | 未验 | 真实客户端未验 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |
| PD-MCP-009/F03 | 提交变更 | Q21记录缺口；当前待复核 | 未映射 | 未验 | 真实客户端未验 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |
| PD-MCP-009/F04 | 批准过期 | Q21记录缺口；当前待复核 | 未映射 | 未验 | 真实客户端未验 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |
| PD-MCP-009/F05 | 删除恢复边界 | Q21记录缺口；当前待复核 | 未映射 | 未验 | 真实客户端未验 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |

<a id="pd-mcp-010"></a>
#### PD-MCP-010 同业务同步、操作记录及完整验收 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-mcp-010)。代码／规则位置：[app/backend/integrations/mcp](../app/backend/integrations/mcp)、[app/mcp](../app/mcp)。
- 实现线索：[2026-11-18-002-mcp-ai-control](engineering/2026-11-18-002-mcp-ai-control.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-MCP-010/F01 | 共用业务服务 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-010/F02 | 网页数据刷新 | Q21记录缺口；当前待复核 | 未映射 | 未验 | 真实客户端未验 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |
| PD-MCP-010/F03 | 最近操作记录 | Q21记录缺口；当前待复核 | 未映射 | 未验 | 真实客户端未验 | 待验收；[证据](qa/2026-11-21-001-simplicity-density-audit.md) |
| PD-MCP-010/F04 | 权限全矩阵 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |
| PD-MCP-010/F05 | 真实客户端验收 | 待分项核对 | 未映射 | 未验 | 真实AI客户端未验 | 待验收；按父节点线索核对 |

<a id="module-qlt"></a>
### 质量、兼容与数据保护（QLT）

<a id="pd-qlt-001"></a>
#### PD-QLT-001 大库与长文性能目标 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-qlt-001)。代码／规则位置：[docs/TEST_PLAN.md](../docs/TEST_PLAN.md)、[docs/qa/README.md](../docs/qa/README.md)。
- 实现线索：[2026-11-18-003-pdf-opening-performance](engineering/2026-11-18-003-pdf-opening-performance.md)；[2026-11-18-004-pdf-opening-implementation](engineering/2026-11-18-004-pdf-opening-implementation.md)；[2026-11-19-001-pdf-analysis-worker](engineering/2026-11-19-001-pdf-analysis-worker.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-QLT-001/F01 | 大库查询性能 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-001/F02 | PDF首屏性能 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-001/F03 | 长文资源目标 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-001/F04 | 性能证据 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |

<a id="pd-qlt-002"></a>
#### PD-QLT-002 桌面、窄窗和无障碍 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-qlt-002)。代码／规则位置：[docs/TEST_PLAN.md](../docs/TEST_PLAN.md)、[docs/qa/README.md](../docs/qa/README.md)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。
- 需一并核对的细则：焦点恢复细化。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-QLT-002/F01 | 桌面布局 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-002/F02 | 窄窗抽屉 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-002/F03 | 200%缩放 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-002/F04 | 键盘焦点 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-002/F05 | 屏幕阅读器 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-002/F06 | 触摸操作 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |

<a id="pd-qlt-003"></a>
#### PD-QLT-003 阅读统计与隐私 · P2

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-qlt-003)。代码／规则位置：[docs/TEST_PLAN.md](../docs/TEST_PLAN.md)、[docs/qa/README.md](../docs/qa/README.md)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-QLT-003/F01 | 本地阅读统计 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-003/F02 | 统计口径 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-003/F03 | 隐私与退出 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |

<a id="pd-qlt-004"></a>
#### PD-QLT-004 数据安全与内容边界 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-qlt-004)。代码／规则位置：[docs/TEST_PLAN.md](../docs/TEST_PLAN.md)、[docs/qa/README.md](../docs/qa/README.md)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-QLT-004/F01 | 原始数据保护 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-004/F02 | 文件路径安全 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-004/F03 | 跨站写保护 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-004/F04 | 内容不执行 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-004/F05 | 最小外发 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |

<a id="pd-qlt-005"></a>
#### PD-QLT-005 需求、功能状态与验收证据分开 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-qlt-005)。代码／规则位置：[docs/TEST_PLAN.md](../docs/TEST_PLAN.md)、[docs/qa/README.md](../docs/qa/README.md)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-17-003-pm-requirements-delivery](engineering/2026-11-17-003-pm-requirements-delivery.md)；[2026-11-17-007-collaboration-protocol](engineering/2026-11-17-007-collaboration-protocol.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-QLT-005/F01 | 唯一需求来源 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-005/F02 | 功能状态维护 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-005/F03 | 固定候选证据 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-005/F04 | 变更回归 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-005/F05 | 未测不算通过 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |

<a id="pd-qlt-006"></a>
#### PD-QLT-006 迁移核对与可选工作概况 · P2

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-qlt-006)。代码／规则位置：[docs/TEST_PLAN.md](../docs/TEST_PLAN.md)、[docs/qa/README.md](../docs/qa/README.md)。
- 实现线索：[2026-11-17-001-migration-and-reading](engineering/2026-11-17-001-migration-and-reading.md)；[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)；[2026-11-17-003-pm-requirements-delivery](engineering/2026-11-17-003-pm-requirements-delivery.md)。盘点前总表有1条关联声明，范围混合，仅作为快照线索。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-QLT-006/F01 | 迁移核对报告 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-006/F02 | 原始对象查看 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-006/F03 | 待检查项 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-QLT-006/F04 | 七天笔记概况 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |

<a id="module-cmp"></a>
### 产品对标与防退化（CMP）

<a id="pd-cmp-001"></a>
#### PD-CMP-001 有来源的对标基线 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-cmp-001)。代码／规则位置：[docs/PRODUCT_PROMPT.md](../docs/PRODUCT_PROMPT.md)、[docs/qa/README.md](../docs/qa/README.md)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-CMP-001/F01 | ReadPaper来源基线 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-CMP-001/F02 | 能力对照 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-CMP-001/F03 | 核心任务保护 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-CMP-001/F04 | 资料来源记录 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |

<a id="pd-cmp-002"></a>
#### PD-CMP-002 相同任务的操作和质量比较 · P1

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-cmp-002)。代码／规则位置：[docs/PRODUCT_PROMPT.md](../docs/PRODUCT_PROMPT.md)、[docs/qa/README.md](../docs/qa/README.md)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-CMP-002/F01 | 同任务对比 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-CMP-002/F02 | 操作步数 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-CMP-002/F03 | 正确性与保存 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-CMP-002/F04 | 性能与可读性 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |

<a id="pd-cmp-003"></a>
#### PD-CMP-003 超过的判定与退步阻断 · P0

- 需求：[唯一正文](PRODUCT_PROMPT.md#pd-cmp-003)。代码／规则位置：[docs/PRODUCT_PROMPT.md](../docs/PRODUCT_PROMPT.md)、[docs/qa/README.md](../docs/qa/README.md)。
- 实现线索：[2026-11-17-003-pm-feasibility-feedback](engineering/2026-11-17-003-pm-feasibility-feedback.md)。

| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-CMP-003/F01 | 超越门槛 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-CMP-003/F02 | 退步阻断 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |
| PD-CMP-003/F03 | 证据与剩余差距 | 待分项核对 | 未映射 | 未验 | 待评估适用性 | 待验收；按父节点线索核对 |

## 完整任务检查覆盖

| 用户任务 | 关联功能 | 已有覆盖 | 剩余覆盖 |
|---|---|---|---|
| 导入→整理→打开 | LIB-001/002、FLD、RDR-001 | Q23题录／新建文件夹／打开子集；PM24列表正常态 | GUI真实文件导入、批量、重复／替换、拖放、失败回滚 |
| 阅读→选区→翻译→存笔记 | SEL、STC、NTE | Q23单词与选区主线；Q24同页跨行、载荷和原ID保存 | 跨页、未知／部分失败、真实词典和发音、竞态、IME |
| 问AI→停止／追问→存笔记 | AI-001/002/003/008、NET | Q23/Q24模拟普通AI一次发送和存笔记 | 图表全入口统一发送新候选、真实流时序、停止／重连／压缩组合 |
| 看图→定位→校正／提问 | FIG、AI-003 | PM24列表正常态；Q24示例漏图FAIL | 识别质量独立样本、图窗直接提问、校正保存、筛选身份 |
| 找笔记→编辑→回到原文 | NTE-004/005/010/011/012 | Q24原ID编辑及草稿子集；PM24列表 | 全库筛选／分页／定位、不同笔记类型、窄窗键盘和失败 |
| 导出→备份→恢复 | EXP、DAT | Q23 Markdown；Q24恢复API子集 | GUI上传／预览／应用／回滚完整闭环、批量RIS、完整性与资源 |
| 扩展发现→保存→归档 | EXT、LIB、FLD | 工程隔离自测线索；本轮仅设置页观察 | Chrome实际扩展、真实站点授权和PDF／重复／重试全链 |
| AI客户端读写／控制 | MCP | Q23/Q24 MCP模拟32项、早期工程子集 | 当前真实宿主、批准操作、网页同步与全权限／回执矩阵 |

## 维护规则

1. 新需求或入口先更新唯一PD和本树：主节点沿PD，子节点编号分配后不重用；同一功能多入口列检查场景，不重复计功能。
2. ENG修改实现字段与实现证据，明确源码／构建／运行身份；QA补A/U/E和判定范围，PM核对真实任务与需求变化。没有证据不能写完成；共享文件编辑保留其他角色改动。
3. 用户要求改变某功能后，将受影响叶项G保持待验收，标新修订与候选；历史通过保留在原QA记录，不覆盖新规则。
4. 证据必须可打开并支持该项；相关索引／源码位置只能作线索。未找到证据写未映射，不根据测试总数猜覆盖率。
5. 所有统计按本树逐项计算，功能／公共规则分开。当前没有全量放行，不用“整套测试通过”代替所有功能及全部状态验证。
