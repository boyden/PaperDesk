# ENG-20261124-004：图像与表格解析统一到架构目录

- 日期与时区：2026-11-24，America/New_York。
- 维护人／角色：架构师；文档与图资源归并、自查，不承担独立 QA。
- 任务来源与目标：用户要求图和表格解析的详细流程统一到 docs/architecture，固定格式，工程记录只引用。
- 本次范围及关联：PD-FIG-001；承接 [机制补充](2026-11-24-001-feature-mechanisms.md)、[固定格式](2026-11-24-002-architecture-format.md)和 [原图表流程整理](2026-11-23-001-figures-structure.md)。
- 通信入口：[角色通信入口](../COMMUNICATION.md)；无需新跨角色交接，未发送消息。
- 工作状态及结论适用范围：文档归并与自查完成；业务实现、正式文献数据、部署未操作。
- 版本身份：混合工作区，未提交；本轮前快照、源码指纹和检查保存在 [本机证据目录](../../archive/architecture/figure-parsing-20261124/)。Git 集成仍由开发主责，本轮未操作暂存区。

## 实际实施

| 本人改动与原因 | 文件或入口 | 数据是否已应用／行为结果 |
|---|---|---|
| 将详细算法与证据入口统一为架构正文，独立机制采用目录规定的六段式 | [09 · PDF 图像与表格解析](../architecture/03-features/03.04-figure-table-parsing.md) | 文档更新；本记录不复制流程 |
| 迁入原六张 SVG 与生成脚本，并补充缺少的分支图 | [图资源与维护方法](../architecture/03-features/03.04-figure-table-parsing.md#图资源维护) | 纯图资源；未改识别规则 |
| 更新架构导览、数据流程和性能页；原工程流程文件删除，原工作记录保留历史行动与现行引用 | [架构导览](../architecture/README.md) | 同一机制只保留一个正文位置；原样本目录未移动 |
| 对照当前源码修正方向平票、人工校正、trace 和基线身份说明 | [统一说明](../architecture/03-features/03.04-figure-table-parsing.md) | 只改说明，不认领旧识别质量结论 |

## 验证与证据

| 日期／命令或操作 | 环境与数据 | 实际结果 | 原始证据 |
|---|---|---|---|
| 2026-11-24；`python3 archive/architecture/figure-parsing-20261124/check_docs.py` | 本地文档、静态源码，无正式数据写入 | PASS：14 个机制六段式、信息头、链接／锚点／图片路径、历史样本名／版本／百分比保留、旧入口删除；120 个业务源文件指纹一致 | [检查结果](../../archive/architecture/figure-parsing-20261124/documentation-checks.json)、[检查脚本](../../archive/architecture/figure-parsing-20261124/check_docs.py) |
| `node /tmp/paperdesk-mermaid-check/figure-parsing.mjs` | 本机 Mermaid + JSDOM，仅解析 | PASS：架构目录 39 个 Mermaid 块，09 页新增 8 个；迁入 6 张 SVG，合计 14 张图 | [语法检查](../../archive/architecture/figure-parsing-20261124/mermaid-checks.json) |
| `python3 docs/architecture/03-features/figure-recognition-diagrams/make.py` | 本地 SVG 生成 | PASS：6 张生成；5 张与原文件字节一致，验证图更正为当前源码基线与交付集成人 | [图资源](../architecture/03-features/figure-recognition-diagrams/) |
| MuPDF 栅格化并查看修改后的验证图 | 本机 SVG，非真实论文 | 已核对文字与框边界；Chrome headless 尝试退出 134，未完成浏览器视觉检查；MuPDF 预览不作为 SVG 箭头 marker 的浏览器呈现证明 | [预览](../../archive/architecture/figure-parsing-20261124/verify-preview.png) |
| `bash -n`；本人涉及文件 `git diff --check` | 仅文档内维护命令语法与空白 | PASS；未执行全库维护命令 | [提取的维护命令](../../archive/architecture/figure-parsing-20261124/maintenance-recipe.sh) |

未运行产品测试、真实论文全库识别、浏览器性能或独立 QA，不新增业务 PASS。

## 数据、备份与恢复

正式数据不涉及。整理前受影响文件备份为证据目录 before/；可按本轮差异恢复文档与图资源。原论文图、测试日志、版本及质量证据仍在原 archive 路径，不因归并而移除。无外发。

## 限制与下一步

历史找到率与已知不足保留原日期；不代表当前工作区已重测。后续更改算法应直接维护架构正文，并在独立工程任务保留本次结果与原始证据引用。

## 协作与交接

轻量文档工作，无新增 HOF/MSG；未请求角色签收，不把本轮自查称为独立验收。现有其他聊天的工程、QA 差异未纳入本人交付。
