# ENG-20261124-005：主要功能机制补齐与分层编号

- 日期与时区：2026-11-24，America/New_York。
- 维护人／角色：架构师；文档、图和引用的整理自查，不代替开发实施或独立 QA。
- 任务来源与目标：用户要求检查其余主要功能的详细流程缺口，按固定格式补到架构目录；工程记录只保留引用，并允许按 3.1 等编号组织目录。
- 本次范围及关联：[前轮图表归并](2026-11-24-004-figure-table-architecture.md)、现有产品需求与对应源码；不变更产品行为。
- 通信入口：[角色通信入口](../COMMUNICATION.md)；本轮无新增交接或外发。
- 工作状态及适用范围：文档归并、机制补齐和自查完成；未运行业务回归或真实外部服务。
- 版本身份：混合工作区、未提交；前快照和源码清单见 [本机证据](../../archive/architecture/feature-coverage-20261124/)。Git 日常集成仍归开发，本轮不操作暂存区。

## 实际实施

| 本人改动与原因 | 唯一说明入口 | 正式数据影响 |
|---|---|---|
| 按主要功能核对机制深度，补判断、数据、失败恢复及图；长期正文全部归架构 | [功能机制导航](../architecture/README.md#按功能看工作机制) | 无 |
| 数据模型保留在父页，功能分到 3.1–3.15 子页；图表和引文回到功能组 | [数据模型与功能导航](../architecture/03-data-and-flows.md) | 无 |
| 同批迁移图资源、更新现行引用；本记录仅保存动作与验证 | [目录组织规则](../architecture/README.md#目录组织与编号) | 无 |

## 验证与证据

| 实际检查 | 范围及结果 | 证据 |
|---|---|---|
| 源码与机制覆盖核对 | 15 个功能页，新增 30 个内部机制／流程图；本记录只引用正文，不复制流程 | [功能导航](../architecture/README.md#按功能看工作机制)、[新增机制清单](../../archive/architecture/feature-coverage-20261124/added-mechanisms.json) |
| 文档结构及迁移检查 | 24 页固定信息头、68 个六段式机制、图片路径与重定位锚点通过 | [检查脚本](../../archive/architecture/feature-coverage-20261124/check_docs.py)、[结果](../../archive/architecture/feature-coverage-20261124/documentation-checks.json) |
| Mermaid 解析 | 递归检查根目录与功能子页，共 69 个块通过；原 39 个块全部保留 | [语法结果](../../archive/architecture/feature-coverage-20261124/mermaid-checks.json) |
| SVG 生成脚本（当时验证，后续已退役） | 在新位置运行 make.py；6 张生成后与本轮前字节一致，XML 通过 | [当前图定义](../architecture/03-features/03.04-figure-table-parsing.md#图资源维护)；历史资源按 ENG-004 追加记录追溯 |
| 历史与固定规则保留 | 架构页原 archive 目标全部保留；用户元数据来源规则除本地链接重定向外保持原文 | 同上文档检查结果、[重定位映射](../../archive/architecture/feature-coverage-20261124/relocations.json) |
| 源码与差异核对 | 309 个业务源码／配置文件指纹未变；只按本人前快照记账；差异空白检查通过 | [前指纹](../../archive/architecture/feature-coverage-20261124/source-before.json)、[后指纹](../../archive/architecture/feature-coverage-20261124/source-after.json)、[本人差异](../../archive/architecture/feature-coverage-20261124/task.diff) |

当时执行命令（SVG 生成链路现已按 ENG-004 追加记录退役）：本机 Python 运行上述 check_docs.py；node /tmp/paperdesk-mermaid-check/feature-coverage.mjs；python3 docs/architecture/03-features/figure-recognition-diagrams/make.py；本人涉及文件的 git diff --check。未运行产品测试、真实模型／API、浏览器呈现或独立 QA；图检查是语法／XML与既有 SVG 一致性，不声称新增 Mermaid 已逐图浏览器验收。

全部扫描发现原有 34 条失效源码／本机证据链接，属于旧档案，本轮没有新增；具体基线见 [原有链接缺口](../../archive/architecture/feature-coverage-20261124/preexisting-link-gaps.json)。架构正文及指向架构的迁移引用无新增失效。不把现有其他聊天的工程／QA 改动算作本人交付。

## 数据、备份与恢复

未写正式库、PDF、设置或运行服务。原历史 archive 证据不移动；本轮 before/ 可恢复文档与图资源，按本轮差异恢复，不覆盖其他聊天后续改动。无提交、推送或外部消息。

## 限制与下一步

文档解释当前源码，质量、部署、性能与独立 QA 结论仍沿原记录。工程记录不复制机制正文；后续规则变化直接更新对应 3.x 页面并留下当次证据。

## 协作与交接

用户直接授权的架构文档工作，按轻量流程执行；无新 HOF/MSG，未声称其他角色接收或验收。
