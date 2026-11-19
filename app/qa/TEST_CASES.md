# 当前需求的验收索引

行为及预期只维护在 [唯一需求正文](../../docs/PRODUCT_PROMPT.md#authority)，执行方法见 [测试计划](../../docs/TEST_PLAN.md)。本表是导航和执行覆盖索引，不是测试结果；本次不修改测试代码、不运行应用验收。

每个编号至少逐项展开其正文“异常与验收”，并按适用情况覆盖正常、取消/关闭、持久化、失败/边界。场景 ID 格式为 `PD-编号 / 场景名`。旧自动测试仍可使用，但需人工登记与当前需求的覆盖关系，不能仅按旧 R/N/T 编号推定覆盖。

| 需求入口 | 优先级 | 操作主题 |
|---|---|---|
| [PD-GEN-001](../../docs/PRODUCT_PROMPT.md#pd-gen-001) | P0 | 本机启动与停止 |
| [PD-GEN-002](../../docs/PRODUCT_PROMPT.md#pd-gen-002) | P1 | 界面语言与默认值 |
| [PD-GEN-003](../../docs/PRODUCT_PROMPT.md#pd-gen-003) | P1 | 单击、双击与键盘的公共含义 |
| [PD-GEN-004](../../docs/PRODUCT_PROMPT.md#pd-gen-004) | P0 | 保存反馈与未保存草稿 |
| [PD-GEN-005](../../docs/PRODUCT_PROMPT.md#pd-gen-005) | P1 | 空、加载、失败与任务状态 |
| [PD-GEN-006](../../docs/PRODUCT_PROMPT.md#pd-gen-006) | P1 | 输入、Esc 和模式的处理顺序 |
| [PD-GEN-007](../../docs/PRODUCT_PROMPT.md#pd-gen-007) | P1 | 页面品牌标识与浏览器标签图标 |
| [PD-GEN-008](../../docs/PRODUCT_PROMPT.md#pd-gen-008) | P1 | 品牌强调色与交互状态 |
| [PD-EXT-001](../../docs/PRODUCT_PROMPT.md#pd-ext-001) | P1 | 浏览器发现PDF并自动导入 |
| [PD-EXT-002](../../docs/PRODUCT_PROMPT.md#pd-ext-002) | P1 | 扩展弹窗、设置与任务反馈 |
| [PD-EXT-003](../../docs/PRODUCT_PROMPT.md#pd-ext-003) | P1 | 扩展支持边界与发布验收 |
| [PD-EXT-004](../../docs/PRODUCT_PROMPT.md#pd-ext-004) | P1 | 常用学术站点与授权管理 |
| [PD-GEN-009](../../docs/PRODUCT_PROMPT.md#pd-gen-009) | P1 | 工作区设置分页面 |
| [PD-LIB-001](../../docs/PRODUCT_PROMPT.md#pd-lib-001) | P0 | 导入多个 PDF |
| [PD-LIB-002](../../docs/PRODUCT_PROMPT.md#pd-lib-002) | P1 | 导入磁盘文件夹 |
| [PD-LIB-003](../../docs/PRODUCT_PROMPT.md#pd-lib-003) | P1 | 自动题录与缺失字段 |
| [PD-LIB-004](../../docs/PRODUCT_PROMPT.md#pd-lib-004) | P1 | 编辑资料与期刊指标 |
| [PD-LIB-005](../../docs/PRODUCT_PROMPT.md#pd-lib-005) | P1 | 紧凑列表与卡片视图 |
| [PD-LIB-006](../../docs/PRODUCT_PROMPT.md#pd-lib-006) | P1 | 表格列与窄窗口 |
| [PD-LIB-007](../../docs/PRODUCT_PROMPT.md#pd-lib-007) | P1 | 排序与缺值 |
| [PD-LIB-008](../../docs/PRODUCT_PROMPT.md#pd-lib-008) | P1 | 本地搜索与筛选 |
| [PD-LIB-009](../../docs/PRODUCT_PROMPT.md#pd-lib-009) | P1 | 分页与数量 |
| [PD-LIB-010](../../docs/PRODUCT_PROMPT.md#pd-lib-010) | P1 | 选择当前页与全部结果 |
| [PD-LIB-011](../../docs/PRODUCT_PROMPT.md#pd-lib-011) | P1 | 重要度与阅读状态 |
| [PD-LIB-012](../../docs/PRODUCT_PROMPT.md#pd-lib-012) | P1 | 批量整理 |
| [PD-LIB-013](../../docs/PRODUCT_PROMPT.md#pd-lib-013) | P0 | 删除论文的确认 |
| [PD-LIB-014](../../docs/PRODUCT_PROMPT.md#pd-lib-014) | P0 | 按标题批量补全空缺元数据 |
| [PD-LIB-015](../../docs/PRODUCT_PROMPT.md#pd-lib-015) | P2 | 一句话结论或阅读理由 |
| [PD-LIB-016](../../docs/PRODUCT_PROMPT.md#pd-lib-016) | P1 | 有序作者列表与逐人编辑 |
| [PD-FLD-001](../../docs/PRODUCT_PROMPT.md#pd-fld-001) | P1 | 展开、筛选与直接计数 |
| [PD-FLD-002](../../docs/PRODUCT_PROMPT.md#pd-fld-002) | P1 | 未分类区与面包屑 |
| [PD-FLD-003](../../docs/PRODUCT_PROMPT.md#pd-fld-003) | P1 | 创建、改名、换父级与同级排序 |
| [PD-FLD-004](../../docs/PRODUCT_PROMPT.md#pd-fld-004) | P1 | 删除文件夹 |
| [PD-FLD-005](../../docs/PRODUCT_PROMPT.md#pd-fld-005) | P0 | 增减归属与移动的区别 |
| [PD-FLD-007](../../docs/PRODUCT_PROMPT.md#pd-fld-007) | P1 | 侧栏论文拖动插入位置 |
| [PD-FLD-008](../../docs/PRODUCT_PROMPT.md#pd-fld-008) | P1 | 侧栏论文右键操作 |
| [PD-FLD-006](../../docs/PRODUCT_PROMPT.md#pd-fld-006) | P2 | 侧栏宽度与独立滚动 |
| [PD-RDR-001](../../docs/PRODUCT_PROMPT.md#pd-rdr-001) | P0 | 打开与稳定文献地址 |
| [PD-RDR-002](../../docs/PRODUCT_PROMPT.md#pd-rdr-002) | P1 | 默认布局与独立侧栏 |
| [PD-RDR-003](../../docs/PRODUCT_PROMPT.md#pd-rdr-003) | P1 | 阅读布局与左右侧栏宽度 |
| [PD-RDR-004](../../docs/PRODUCT_PROMPT.md#pd-rdr-004) | P0 | 原 PDF 显示与加载 |
| [PD-RDR-005](../../docs/PRODUCT_PROMPT.md#pd-rdr-005) | P0 | 连续滚动与当前页 |
| [PD-RDR-006](../../docs/PRODUCT_PROMPT.md#pd-rdr-006) | P1 | 按钮、键盘与页码输入 |
| [PD-RDR-007](../../docs/PRODUCT_PROMPT.md#pd-rdr-007) | P0 | 恢复阅读位置 |
| [PD-RDR-008](../../docs/PRODUCT_PROMPT.md#pd-rdr-008) | P1 | 缩放百分比与适宽 |
| [PD-RDR-009](../../docs/PRODUCT_PROMPT.md#pd-rdr-009) | P1 | 平移与手型 |
| [PD-RDR-010](../../docs/PRODUCT_PROMPT.md#pd-rdr-010) | P0 | 清晰度、缩放竞态与资源上限 |
| [PD-RDR-011](../../docs/PRODUCT_PROMPT.md#pd-rdr-011) | P1 | 目录、缩略图和文内搜索 |
| [PD-RDR-012](../../docs/PRODUCT_PROMPT.md#pd-rdr-012) | P2 | 外观、工具栏与全屏 |
| [PD-RDR-013](../../docs/PRODUCT_PROMPT.md#pd-rdr-013) | P1 | 双文献对照与单窗恢复 |
| [PD-SEL-001](../../docs/PRODUCT_PROMPT.md#pd-sel-001) | P0 | 单击正文 |
| [PD-SEL-002](../../docs/PRODUCT_PROMPT.md#pd-sel-002) | P0 | 双击选中完整词 |
| [PD-SEL-003](../../docs/PRODUCT_PROMPT.md#pd-sel-003) | P0 | 按字符拖选与反向选择 |
| [PD-SEL-004](../../docs/PRODUCT_PROMPT.md#pd-sel-004) | P1 | 多段与跨页追加 |
| [PD-SEL-005](../../docs/PRODUCT_PROMPT.md#pd-sel-005) | P1 | 淡蓝色反馈与复制 |
| [PD-SEL-006](../../docs/PRODUCT_PROMPT.md#pd-sel-006) | P1 | 浮条内容、翻译设置和禁用项 |
| [PD-SEL-007](../../docs/PRODUCT_PROMPT.md#pd-sel-007) | P1 | 浮条位置与跟随 |
| [PD-SEL-008](../../docs/PRODUCT_PROMPT.md#pd-sel-008) | P1 | 清理动作与功能区保留 |
| [PD-STC-001](../../docs/PRODUCT_PROMPT.md#pd-stc-001) | P1 | 长短边界与自动开卡 |
| [PD-STC-002](../../docs/PRODUCT_PROMPT.md#pd-stc-002) | P1 | 查词的一次点击查询 |
| [PD-STC-003](../../docs/PRODUCT_PROMPT.md#pd-stc-003) | P0 | 选区翻译的一次点击与浮窗 |
| [PD-STC-004](../../docs/PRODUCT_PROMPT.md#pd-stc-004) | P1 | 卡片移动、边框缩放、关闭与草稿 |
| [PD-STC-005](../../docs/PRODUCT_PROMPT.md#pd-stc-005) | P0 | 任务与选区身份 |
| [PD-STC-006](../../docs/PRODUCT_PROMPT.md#pd-stc-006) | P1 | 查词结果与译文编辑 |
| [PD-STC-007](../../docs/PRODUCT_PROMPT.md#pd-stc-007) | P1 | 慢响应、部分失败与重试 |
| [PD-STC-008](../../docs/PRODUCT_PROMPT.md#pd-stc-008) | P0 | 结果保存与防重复 |
| [PD-NTE-001](../../docs/PRODUCT_PROMPT.md#pd-nte-001) | P0 | 即时高亮 |
| [PD-NTE-002](../../docs/PRODUCT_PROMPT.md#pd-nte-002) | P0 | 摘录与来源分离 |
| [PD-NTE-003](../../docs/PRODUCT_PROMPT.md#pd-nte-003) | P1 | 自由笔记与双击空白 |
| [PD-NTE-004](../../docs/PRODUCT_PROMPT.md#pd-nte-004) | P1 | 笔记与标注分组、数量及全库入口 |
| [PD-NTE-005](../../docs/PRODUCT_PROMPT.md#pd-nte-005) | P1 | 笔记定位与编辑 |
| [PD-NTE-006](../../docs/PRODUCT_PROMPT.md#pd-nte-006) | P1 | Markdown、公式、本地图片与标签 |
| [PD-NTE-007](../../docs/PRODUCT_PROMPT.md#pd-nte-007) | P1 | 截图笔记 |
| [PD-NTE-008](../../docs/PRODUCT_PROMPT.md#pd-nte-008) | P1 | 绘图和 PDF 自由文字 |
| [PD-NTE-009](../../docs/PRODUCT_PROMPT.md#pd-nte-009) | P1 | 排序、删除与撤销重做 |
| [PD-NTE-010](../../docs/PRODUCT_PROMPT.md#pd-nte-010) | P2 | 全库笔记按时间或标签整理 |
| [PD-NTE-011](../../docs/PRODUCT_PROMPT.md#pd-nte-011) | P1 | 带原文语境的生词回顾 |
| [PD-NTE-012](../../docs/PRODUCT_PROMPT.md#pd-nte-012) | P1 | 生词笔记的紧凑显示 |
| [PD-FIG-001](../../docs/PRODUCT_PROMPT.md#pd-fig-001) | P1 | 按真实图号组织图表 |
| [PD-FIG-002](../../docs/PRODUCT_PROMPT.md#pd-fig-002) | P1 | 从正文与缩略图打开 |
| [PD-FIG-003](../../docs/PRODUCT_PROMPT.md#pd-fig-003) | P1 | 浮窗默认尺寸与窗口移动 |
| [PD-FIG-004](../../docs/PRODUCT_PROMPT.md#pd-fig-004) | P1 | 图片缩放与平移 |
| [PD-FIG-005](../../docs/PRODUCT_PROMPT.md#pd-fig-005) | P1 | 图表切换、关闭与固定旁览 |
| [PD-FIG-006](../../docs/PRODUCT_PROMPT.md#pd-fig-006) | P1 | 添加、重框与编辑图注 |
| [PD-FIG-007](../../docs/PRODUCT_PROMPT.md#pd-fig-007) | P1 | 隐藏、恢复与手工项删除 |
| [PD-FIG-008](../../docs/PRODUCT_PROMPT.md#pd-fig-008) | P1 | 表格单元格、复制与 CSV |
| [PD-REF-001](../../docs/PRODUCT_PROMPT.md#pd-ref-001) | P1 | 正文引文卡片 |
| [PD-REF-002](../../docs/PRODUCT_PROMPT.md#pd-ref-002) | P1 | 文章入口与本地匹配 |
| [PD-REF-003](../../docs/PRODUCT_PROMPT.md#pd-ref-003) | P0 | 同论文不同 PDF 版本 |
| [PD-REF-004](../../docs/PRODUCT_PROMPT.md#pd-ref-004) | P1 | 添加和下载附件 |
| [PD-AI-001](../../docs/PRODUCT_PROMPT.md#pd-ai-001) | P1 | 选区提问与普通提问 |
| [PD-AI-002](../../docs/PRODUCT_PROMPT.md#pd-ai-002) | P1 | 证据、页码与答案保存 |
| [PD-AI-003](../../docs/PRODUCT_PROMPT.md#pd-ai-003) | P1 | 图表视觉问答 |
| [PD-AI-004](../../docs/PRODUCT_PROMPT.md#pd-ai-004) | P1 | 当前页与远程全文翻译 |
| [PD-AI-005](../../docs/PRODUCT_PROMPT.md#pd-ai-005) | P1 | 本机逐页任务的开始与暂停 |
| [PD-AI-006](../../docs/PRODUCT_PROMPT.md#pd-ai-006) | P0 | 任务取消、重试与截断 |
| [PD-AI-007](../../docs/PRODUCT_PROMPT.md#pd-ai-007) | P1 | 原译文对照与历史 |
| [PD-AI-008](../../docs/PRODUCT_PROMPT.md#pd-ai-008) | P2 | 自定义精读问题 |
| [PD-AI-009](../../docs/PRODUCT_PROMPT.md#pd-ai-009) | P1 | 翻译分段与完整性 |
| [PD-AI-010](../../docs/PRODUCT_PROMPT.md#pd-ai-010) | P1 | 统一翻译任务、选区浮窗与面板 |
| [PD-AI-011](../../docs/PRODUCT_PROMPT.md#pd-ai-011) | P1 | 在线阅读时的原译文定位 |
| [PD-NET-001](../../docs/PRODUCT_PROMPT.md#pd-net-001) | P0 | 远程预览和一次点击动作的边界 |
| [PD-NET-002](../../docs/PRODUCT_PROMPT.md#pd-net-002) | P0 | 凭据、地址与本机边界 |
| [PD-NET-003](../../docs/PRODUCT_PROMPT.md#pd-net-003) | P1 | 查词、默认翻译来源与模型设置 |
| [PD-NET-004](../../docs/PRODUCT_PROMPT.md#pd-net-004) | P1 | 状态检查与高级配置 |
| [PD-NET-005](../../docs/PRODUCT_PROMPT.md#pd-net-005) | P1 | 发现与加入题录 |
| [PD-EXP-001](../../docs/PRODUCT_PROMPT.md#pd-exp-001) | P0 | 原文件与带标注 PDF |
| [PD-EXP-002](../../docs/PRODUCT_PROMPT.md#pd-exp-002) | P1 | Markdown 和离线 HTML 笔记 |
| [PD-EXP-003](../../docs/PRODUCT_PROMPT.md#pd-exp-003) | P1 | BibTeX、RIS 与简式引用 |
| [PD-EXP-004](../../docs/PRODUCT_PROMPT.md#pd-exp-004) | P1 | 对照 PDF |
| [PD-DAT-001](../../docs/PRODUCT_PROMPT.md#pd-dat-001) | P0 | 数据位置与完整备份 |
| [PD-DAT-002](../../docs/PRODUCT_PROMPT.md#pd-dat-002) | P0 | 恢复先检查再应用 |
| [PD-DAT-003](../../docs/PRODUCT_PROMPT.md#pd-dat-003) | P0 | 论文身份和哈希去重 |
| [PD-DAT-004](../../docs/PRODUCT_PROMPT.md#pd-dat-004) | P0 | 已有论文的新增笔记合并 |
| [PD-DAT-005](../../docs/PRODUCT_PROMPT.md#pd-dat-005) | P0 | 其他内容的合并和冲突 |
| [PD-DAT-006](../../docs/PRODUCT_PROMPT.md#pd-dat-006) | P0 | 应用失败与恢复报告 |
| [PD-DAT-007](../../docs/PRODUCT_PROMPT.md#pd-dat-007) | P0 | ReadPaper 本地导出包导入 |
| [PD-DAT-008](../../docs/PRODUCT_PROMPT.md#pd-dat-008) | P0 | 旧批注转换与待检查项 |
| [PD-DAT-009](../../docs/PRODUCT_PROMPT.md#pd-dat-009) | P1 | 旧格式兼容与数据升级 |
| [PD-DAT-010](../../docs/PRODUCT_PROMPT.md#pd-dat-010) | P0 | 迁入阅读状态、进度与时间 |
| [PD-MCP-001](../../docs/PRODUCT_PROMPT.md#pd-mcp-001) | P1 | 连接设置、客户端配置与撤销 |
| [PD-MCP-002](../../docs/PRODUCT_PROMPT.md#pd-mcp-002) | P0 | 工具契约、结构结果与可靠重试 |
| [PD-MCP-003](../../docs/PRODUCT_PROMPT.md#pd-mcp-003) | P1 | 文献、页文、笔记与来源读取 |
| [PD-MCP-004](../../docs/PRODUCT_PROMPT.md#pd-mcp-004) | P1 | 导入与文献、文件夹、默认来源整理 |
| [PD-MCP-005](../../docs/PRODUCT_PROMPT.md#pd-mcp-005) | P0 | AI创建、编辑、删除笔记与撤销 |
| [PD-MCP-006](../../docs/PRODUCT_PROMPT.md#pd-mcp-006) | P1 | 打开论文、读取选区与控制具体阅读器 |
| [PD-MCP-007](../../docs/PRODUCT_PROMPT.md#pd-mcp-007) | P1 | 图表、引文、附件读取和导出产物 |
| [PD-MCP-008](../../docs/PRODUCT_PROMPT.md#pd-mcp-008) | P1 | 已存翻译、长任务、取消与远程执行 |
| [PD-MCP-009](../../docs/PRODUCT_PROMPT.md#pd-mcp-009) | P0 | 删除、恢复和外发的明确批准 |
| [PD-MCP-010](../../docs/PRODUCT_PROMPT.md#pd-mcp-010) | P0 | 同业务同步、操作记录及完整验收 |
| [PD-QLT-001](../../docs/PRODUCT_PROMPT.md#pd-qlt-001) | P1 | 大库与长文性能目标 |
| [PD-QLT-002](../../docs/PRODUCT_PROMPT.md#pd-qlt-002) | P1 | 桌面、窄窗和无障碍 |
| [PD-QLT-003](../../docs/PRODUCT_PROMPT.md#pd-qlt-003) | P2 | 阅读统计与隐私 |
| [PD-QLT-004](../../docs/PRODUCT_PROMPT.md#pd-qlt-004) | P0 | 数据安全与内容边界 |
| [PD-QLT-005](../../docs/PRODUCT_PROMPT.md#pd-qlt-005) | P0 | 需求、功能状态与验收证据分开 |
| [PD-QLT-006](../../docs/PRODUCT_PROMPT.md#pd-qlt-006) | P2 | 迁移核对与可选工作概况 |
| [PD-CMP-001](../../docs/PRODUCT_PROMPT.md#pd-cmp-001) | P1 | 有来源的对标基线 |
| [PD-CMP-002](../../docs/PRODUCT_PROMPT.md#pd-cmp-002) | P1 | 相同任务的操作和质量比较 |
| [PD-CMP-003](../../docs/PRODUCT_PROMPT.md#pd-cmp-003) | P0 | 超过的判定与退步阻断 |
