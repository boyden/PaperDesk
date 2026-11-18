# PM-20261118-001：功能覆盖检查附件

日期：2026-11-18。归属[本次工作记录](2026-11-18-001-basic-local-interaction-audit.md#r2按用户给出的完整性方法补做交叉盘点)。**这里是覆盖与证据索引，不是另一份需求、当前功能状态或用户手册。** 当前行为只查[唯一PRD](../PRODUCT_PROMPT.md)，实际实现事实只查[功能状态总表](../FEATURE_STATUS.md)。

本附件固定为PM-001/r2时的120条PD盘点快照；随后新增的MCP十条需求及其对象/入口/任务增量见[PM-20261118-002](2026-11-18-002-mcp-ai-control.md)。当前PRD已130条，不能把这里120条引用覆盖当当前全部范围已审查或已验收。

## 盘点交付及仍未完成的核验

| 视角/来源 | 本次范围 | 证据边界 |
|---|---|---|
| 对象×操作 | 20类×12操作＝240格 | 原始177有PD、37待取舍、26不适用附理由；本轮明确附件编辑/排序两格后为179/35/26，未实施 |
| 区域/元素组×手势 | 66组×8手势＝528格；331行事件线索 | 元素类别级清单，不宣称枚举所有条件分支控件；165静态入口、126原生待验、220未找到专用入口、17静态候选格；全部NOT_RUN |
| 端到端×状态 | 45任务×8状态＝360项 | 空/加载/失败/大量/窄窗/离线/多语言/并发逐任务有步骤；全部NOT_RUN，不是360条已执行断言 |
| 文案 | 1163条英文表键 | 967字面候选、68子串候选、128自动未匹配；有PD意图索引，尚未逐句确认真实调用与含义，不可直接算死文案 |
| 接口 | 73方法/路径（含2个HEAD） | 均标用户/内部/排除/需退出核查与PD；含1程序式注册。body/action/style/kind另分，不拿接口数当功能数 |
| 保存与格式 | 21个不同表、22处声明、123项字段声明候选；13种格式/交付形态 | 静态声明含旧升级结构/重复，非正式库schema导出；设置及文件存储只读代码，不读用户凭据/资料 |
| ReadPaper | 14份帮助/日志文本＋本机前轮观察；1282项公开归档资产登记 | 没有私有后端/数据模型、source map为0；资产数不是已理解/已验证功能数，不复制专有实现 |

## 三份独立清单与反查入口

- [对象逐格清单](../../archive/qa/product-research-20261118/completeness/object-matrix.json)、[对象审查说明](../../archive/qa/product-research-20261118/completeness/object-notes.md)、[本轮产品决定覆盖层](../../archive/qa/product-research-20261118/completeness/object-decisions.json)。
- [手势逐格清单](../../archive/qa/product-research-20261118/completeness/gesture-matrix.json)、[手势说明及G01–G10](../../archive/qa/product-research-20261118/completeness/gesture-notes.md)。
- [45任务及360状态检查](../../archive/qa/product-research-20261118/completeness/task-matrix.json)、[任务索引及S01–S04](../../archive/qa/product-research-20261118/completeness/task-notes.md)。
- [文案逐条反查](../../archive/qa/product-research-20261118/completeness/locale-index.json)、[接口逐条职责](../../archive/qa/product-research-20261118/completeness/route-index.json)、[HTTP错误](../../archive/qa/product-research-20261118/completeness/error-index.json)。
- [存储表归属](../../archive/qa/product-research-20261118/completeness/data-index.json)、[字段候选](../../archive/qa/product-research-20261118/completeness/field-declarations.json)、[格式与其他存储](../../archive/qa/product-research-20261118/completeness/formats-and-stores.json)。
- [完整交叉JSON](../../archive/qa/product-research-20261118/completeness/crosswalk.json)、[只见于一个视角的复核项](../../archive/qa/product-research-20261118/completeness/one-view-leads.json)、[源码指纹](../../archive/qa/product-research-20261118/completeness/source-manifest.json)、[相对Git基线变化](../../archive/qa/product-research-20261118/completeness/version-diff.json)。

各矩阵由不同视角独立建立，汇总才用PD交叉。引用某条PD只表示有判断来源；不等于覆盖该条每一个分支。原始候选格、待取舍与不适用都保留，不通过改标签凑100%。

## 对象生命周期全表索引

| 对象ID | 对象边界 | 有PD / 待取舍 / 不适用 |
|---|---|---|
| paper | 论文题录与原PDF | 12 / 0 / 0 |
| pdf_version | PDF版本与关联关系 | 11 / 1 / 0 |
| folder | 文件夹 | 8 / 4 / 0 |
| paper_tag | 论文标签及关联 | 9 / 3 / 0 |
| reading_position | 阅读位置与实际时间 | 8 / 0 / 4 |
| summary_note | 总结/自由笔记 | 10 / 2 / 0 |
| excerpt_note | 文字摘录 | 10 / 2 / 0 |
| vocabulary_note | 生词/短语 | 10 / 2 / 0 |
| screenshot_note | 截图笔记 | 10 / 2 / 0 |
| highlight | 永久高亮 | 10 / 2 / 0 |
| drawing | 绘图标注 | 10 / 1 / 1 |
| pdf_text | PDF自由文字 | 10 / 1 / 1 |
| figure | 图表目录项与表格数据 | 9 / 3 / 0 |
| reference | 原文引用条目 | 6 / 0 / 6 |
| translation_result | 查词/翻译结果历史 | 9 / 3 / 0 |
| translation_task | 本机翻译任务与检查点 | 8 / 3 / 1 |
| attachment | 本机附件 | 6 / 6 / 0 |
| settings | 本机配置与界面偏好 | 8 / 0 / 4 |
| backup | 备份与内部恢复点 | 5 / 0 / 7 |
| migration | 迁移来源与转换台账 | 8 / 2 / 2 |

此表为原始独立审查快照；附件重命名/排序的两格决定见覆盖层和PD-REF-004，未覆盖保存实现或实机验收。

## 逐PD交叉索引（120条）

对象/手势/任务列是关联入口；“跨项”是公共规则随任务核对，“对标标准”适用于盘点方法。未出现在某一视角不会直接判成缺失；以可重现用户动作为准。

| 唯一PD / 功能标题 | 对象操作格 | 区域组 | 任务 |
|---|---|---|---|
| [PD-GEN-001](../PRODUCT_PROMPT.md#pd-gen-001) 本机启动与停止 | 非独立对象操作；查公共规则 | 无专属手势；查任务/内部路径 | T01 |
| [PD-GEN-002](../PRODUCT_PROMPT.md#pd-gen-002) 界面语言与默认值 | settings:create | RD01 | T01、T41 |
| [PD-GEN-003](../PRODUCT_PROMPT.md#pd-gen-003) 单击、双击与键盘的公共含义 | 非独立对象操作；查公共规则 | DC01、LB02、LB10、LB14、RD07、RD14、RD16 | 跨项 |
| [PD-GEN-004](../PRODUCT_PROMPT.md#pd-gen-004) 保存反馈与未保存草稿 | folder:edit、summary_note:create、excerpt_note:create、vocabulary_note:create、screenshot_note:create、highlight:create、drawing:create、pdf_text:create | FW03、LB06、LB17、MD01、MD02、MD04、NE01、PV01 | T09、T18、T24、T30 |
| [PD-GEN-005](../PRODUCT_PROMPT.md#pd-gen-005) 空、加载、失败与任务状态 | 非独立对象操作；查公共规则 | 无专属手势；查任务/内部路径 | 跨项 |
| [PD-GEN-006](../PRODUCT_PROMPT.md#pd-gen-006) 输入、Esc 和模式的处理顺序 | 非独立对象操作；查公共规则 | CD01、FW01、LB02、LB07、MD01、RD02、RD11 | T18、T26 |
| [PD-GEN-007](../PRODUCT_PROMPT.md#pd-gen-007) 页面品牌标识与浏览器标签图标 | 非独立对象操作；查公共规则 | LB01 | T01 |
| [PD-GEN-008](../PRODUCT_PROMPT.md#pd-gen-008) 品牌强调色与交互状态 | 非独立对象操作；查公共规则 | 无专属手势；查任务/内部路径 | T01 |
| [PD-LIB-001](../PRODUCT_PROMPT.md#pd-lib-001) 导入多个 PDF | paper:create、paper:import、pdf_version:create | LB09 | T02 |
| [PD-LIB-002](../PRODUCT_PROMPT.md#pd-lib-002) 导入磁盘文件夹 | paper:import、folder:import | LB09 | T03 |
| [PD-LIB-003](../PRODUCT_PROMPT.md#pd-lib-003) 自动题录与缺失字段 | paper:create | 无专属手势；查任务/内部路径 | T02、T04、T44 |
| [PD-LIB-004](../PRODUCT_PROMPT.md#pd-lib-004) 编辑资料与期刊指标 | paper:edit、pdf_version:edit、paper_tag:create、paper_tag:edit、paper_tag:move_classify、paper_tag:delete | LB16、MD02 | T09 |
| [PD-LIB-005](../PRODUCT_PROMPT.md#pd-lib-005) 紧凑列表与卡片视图 | paper:view | LB12、LB19 | T07 |
| [PD-LIB-006](../PRODUCT_PROMPT.md#pd-lib-006) 表格列与窄窗口 | paper_tag:view、paper_tag:sort | LB14 | T07 |
| [PD-LIB-007](../PRODUCT_PROMPT.md#pd-lib-007) 排序与缺值 | paper:sort、pdf_version:sort、reading_position:sort | LB10、LB11 | T07 |
| [PD-LIB-008](../PRODUCT_PROMPT.md#pd-lib-008) 本地搜索与筛选 | paper:search、pdf_version:search、folder:search、paper_tag:view、paper_tag:search | LB10、LB14 | T07 |
| [PD-LIB-009](../PRODUCT_PROMPT.md#pd-lib-009) 分页与数量 | 非独立对象操作；查公共规则 | LB18 | T07 |
| [PD-LIB-010](../PRODUCT_PROMPT.md#pd-lib-010) 选择当前页与全部结果 | paper:batch | LB13 | T08、T36 |
| [PD-LIB-011](../PRODUCT_PROMPT.md#pd-lib-011) 星标、重要度与阅读状态 | paper:move_classify、reading_position:search、reading_position:sort | LB15、LB16 | T08 |
| [PD-LIB-012](../PRODUCT_PROMPT.md#pd-lib-012) 批量整理 | paper:batch、paper_tag:create、paper_tag:move_classify、paper_tag:copy、paper_tag:batch | LB20 | T06、T08 |
| [PD-LIB-013](../PRODUCT_PROMPT.md#pd-lib-013) 删除论文的确认 | paper:delete、paper:undo_restore、pdf_version:delete | 无专属手势；查任务/内部路径 | T10 |
| [PD-LIB-014](../PRODUCT_PROMPT.md#pd-lib-014) 按标题批量补全空缺元数据 | 非独立对象操作；查公共规则 | LB09、MD04 | T43 |
| [PD-LIB-015](../PRODUCT_PROMPT.md#pd-lib-015) 一句话结论或阅读理由 | paper:edit | LB17 | T09 |
| [PD-FLD-001](../PRODUCT_PROMPT.md#pd-fld-001) 展开、筛选与直接计数 | folder:view、folder:search、folder:sort | LB03、LB04、LB05 | T03、T05 |
| [PD-FLD-002](../PRODUCT_PROMPT.md#pd-fld-002) 未分类区与面包屑 | folder:view | LB08 | T05 |
| [PD-FLD-003](../PRODUCT_PROMPT.md#pd-fld-003) 创建、改名与换父级 | folder:create、folder:edit、folder:move_classify、folder:copy、folder:batch、folder:sort | LB04、LB06 | T03、T05 |
| [PD-FLD-004](../PRODUCT_PROMPT.md#pd-fld-004) 删除文件夹 | folder:delete、folder:undo_restore、folder:batch | LB06 | T05 |
| [PD-FLD-005](../PRODUCT_PROMPT.md#pd-fld-005) 增减归属与移动的区别 | paper:move_classify、folder:move_classify | LB04、LB05、LB12、LB20 | T03、T06 |
| [PD-FLD-006](../PRODUCT_PROMPT.md#pd-fld-006) 侧栏宽度与独立滚动 | 非独立对象操作；查公共规则 | LB01、LB02、LB07、RD03 | T05 |
| [PD-RDR-001](../PRODUCT_PROMPT.md#pd-rdr-001) 打开与稳定文献地址 | paper:view、paper:copy、pdf_version:view、pdf_version:copy、reading_position:copy | LB05、LB12、LB19、RD01 | T11、T34 |
| [PD-RDR-002](../PRODUCT_PROMPT.md#pd-rdr-002) 默认布局与独立侧栏 | 非独立对象操作；查公共规则 | RD01、RD04、RT01 | T13 |
| [PD-RDR-003](../PRODUCT_PROMPT.md#pd-rdr-003) 阅读布局与左右侧栏宽度 | 非独立对象操作；查公共规则 | RD03、RT01 | T13 |
| [PD-RDR-004](../PRODUCT_PROMPT.md#pd-rdr-004) 原 PDF 显示与加载 | 非独立对象操作；查公共规则 | 无专属手势；查任务/内部路径 | T13 |
| [PD-RDR-005](../PRODUCT_PROMPT.md#pd-rdr-005) 连续滚动与当前页 | 非独立对象操作；查公共规则 | 无专属手势；查任务/内部路径 | T12 |
| [PD-RDR-006](../PRODUCT_PROMPT.md#pd-rdr-006) 按钮、键盘与页码输入 | 非独立对象操作；查公共规则 | RD13 | T13 |
| [PD-RDR-007](../PRODUCT_PROMPT.md#pd-rdr-007) 恢复阅读位置 | reading_position:create、reading_position:view、reading_position:edit、reading_position:delete、reading_position:undo_restore、reading_position:batch | 无专属手势；查任务/内部路径 | T12 |
| [PD-RDR-008](../PRODUCT_PROMPT.md#pd-rdr-008) 缩放百分比与适宽 | 非独立对象操作；查公共规则 | RD14 | T13 |
| [PD-RDR-009](../PRODUCT_PROMPT.md#pd-rdr-009) 平移与手型 | 非独立对象操作；查公共规则 | RD10、RD14 | T13 |
| [PD-RDR-010](../PRODUCT_PROMPT.md#pd-rdr-010) 清晰度、缩放竞态与资源上限 | 非独立对象操作；查公共规则 | 无专属手势；查任务/内部路径 | T13 |
| [PD-RDR-011](../PRODUCT_PROMPT.md#pd-rdr-011) 目录、缩略图和文内搜索 | 非独立对象操作；查公共规则 | RD04、RD05、RD06、RD07 | T14 |
| [PD-RDR-012](../PRODUCT_PROMPT.md#pd-rdr-012) 外观、工具栏与全屏 | 非独立对象操作；查公共规则 | RD15、RD16 | T13 |
| [PD-RDR-013](../PRODUCT_PROMPT.md#pd-rdr-013) 双文献对照与单窗恢复 | 非独立对象操作；查公共规则 | 无专属手势；查任务/内部路径 | T13 |
| [PD-SEL-001](../PRODUCT_PROMPT.md#pd-sel-001) 单击正文 | 非独立对象操作；查公共规则 | RD08、RD09 | T15 |
| [PD-SEL-002](../PRODUCT_PROMPT.md#pd-sel-002) 双击选中完整词 | 非独立对象操作；查公共规则 | RD08 | T15 |
| [PD-SEL-003](../PRODUCT_PROMPT.md#pd-sel-003) 按字符拖选与反向选择 | 非独立对象操作；查公共规则 | RD08 | T15 |
| [PD-SEL-004](../PRODUCT_PROMPT.md#pd-sel-004) 多段与跨页追加 | 非独立对象操作；查公共规则 | RD08 | T15 |
| [PD-SEL-005](../PRODUCT_PROMPT.md#pd-sel-005) 淡蓝色反馈与复制 | 非独立对象操作；查公共规则 | RD08 | T15 |
| [PD-SEL-006](../PRODUCT_PROMPT.md#pd-sel-006) 浮条内容、翻译设置和禁用项 | 非独立对象操作；查公共规则 | RD17、RD18 | T15 |
| [PD-SEL-007](../PRODUCT_PROMPT.md#pd-sel-007) 浮条位置与跟随 | 非独立对象操作；查公共规则 | RD17 | T15 |
| [PD-SEL-008](../PRODUCT_PROMPT.md#pd-sel-008) 清理动作与功能区保留 | 非独立对象操作；查公共规则 | 无专属手势；查任务/内部路径 | T15 |
| [PD-STC-001](../PRODUCT_PROMPT.md#pd-stc-001) 长短边界与自动开卡 | 非独立对象操作；查公共规则 | 无专属手势；查任务/内部路径 | T16 |
| [PD-STC-002](../PRODUCT_PROMPT.md#pd-stc-002) 查词的一次点击查询 | 非独立对象操作；查公共规则 | RD17 | T16 |
| [PD-STC-003](../PRODUCT_PROMPT.md#pd-stc-003) 选区翻译的一次点击与浮窗 | translation_result:create | RD17 | T17 |
| [PD-STC-004](../PRODUCT_PROMPT.md#pd-stc-004) 卡片移动、边框缩放、关闭与草稿 | 非独立对象操作；查公共规则 | CD01 | T18 |
| [PD-STC-005](../PRODUCT_PROMPT.md#pd-stc-005) 任务与选区身份 | translation_task:move_classify | CD03 | T17 |
| [PD-STC-006](../PRODUCT_PROMPT.md#pd-stc-006) 查词结果与译文编辑 | translation_result:edit、translation_result:copy | AN03、CD02、CD03 | T16、T17 |
| [PD-STC-007](../PRODUCT_PROMPT.md#pd-stc-007) 慢响应、部分失败与重试 | 非独立对象操作；查公共规则 | CD02 | T17 |
| [PD-STC-008](../PRODUCT_PROMPT.md#pd-stc-008) 结果保存与防重复 | vocabulary_note:create | CD02、CD03 | T16、T17、T19 |
| [PD-NTE-001](../PRODUCT_PROMPT.md#pd-nte-001) 即时高亮 | highlight:create | RD12 | T23 |
| [PD-NTE-002](../PRODUCT_PROMPT.md#pd-nte-002) 摘录与来源分离 | excerpt_note:create | NE01 | T23 |
| [PD-NTE-003](../PRODUCT_PROMPT.md#pd-nte-003) 自由笔记与双击空白 | summary_note:create | NE01、RD09、RD15、RT02 | T24 |
| [PD-NTE-004](../PRODUCT_PROMPT.md#pd-nte-004) 笔记与标注分组、数量及全库入口 | summary_note:view、summary_note:move_classify、summary_note:batch、summary_note:search、excerpt_note:view、excerpt_note:move_classify、excerpt_note:batch、excerpt_note:search、vocabulary_note:view、vocabulary_note:move_classify、vocabulary_note:batch、vocabulary_note:search、screenshot_note:view、screenshot_note:move_classify、screenshot_note:batch、screenshot_note:search、highlight:view、highlight:move_classify、highlight:batch、highlight:search、drawing:view、drawing:move_classify、drawing:batch、drawing:search、pdf_text:view、pdf_text:move_classify、pdf_text:batch、pdf_text:search | AN01、RT02 | T23、T25 |
| [PD-NTE-005](../PRODUCT_PROMPT.md#pd-nte-005) 笔记定位与编辑 | summary_note:view、summary_note:edit、summary_note:copy、excerpt_note:view、excerpt_note:edit、excerpt_note:copy、vocabulary_note:view、vocabulary_note:edit、vocabulary_note:copy、screenshot_note:view、screenshot_note:edit、screenshot_note:copy、highlight:view、highlight:edit、highlight:copy、drawing:view、drawing:edit、pdf_text:view、pdf_text:edit | AN02、RD12、RT03 | T23、T25 |
| [PD-NTE-006](../PRODUCT_PROMPT.md#pd-nte-006) Markdown、公式、本地图片与标签 | summary_note:edit、excerpt_note:edit、vocabulary_note:edit、screenshot_note:edit、highlight:edit、drawing:edit、pdf_text:edit | NE01 | T24 |
| [PD-NTE-007](../PRODUCT_PROMPT.md#pd-nte-007) 截图笔记 | screenshot_note:create | RD11、RD12、RD15 | T28 |
| [PD-NTE-008](../PRODUCT_PROMPT.md#pd-nte-008) 绘图和 PDF 自由文字 | drawing:create、drawing:copy、pdf_text:create、pdf_text:copy | RD11、RD16 | T28 |
| [PD-NTE-009](../PRODUCT_PROMPT.md#pd-nte-009) 排序、删除与撤销重做 | summary_note:move_classify、summary_note:delete、summary_note:undo_restore、summary_note:batch、summary_note:sort、excerpt_note:move_classify、excerpt_note:delete、excerpt_note:undo_restore、excerpt_note:batch、excerpt_note:sort、vocabulary_note:move_classify、vocabulary_note:delete、vocabulary_note:undo_restore、vocabulary_note:batch、vocabulary_note:sort、screenshot_note:move_classify、screenshot_note:delete、screenshot_note:undo_restore、screenshot_note:batch、screenshot_note:sort、highlight:move_classify、highlight:delete、highlight:undo_restore、highlight:batch、highlight:sort、drawing:move_classify、drawing:delete、drawing:undo_restore、drawing:batch、drawing:sort、pdf_text:move_classify、pdf_text:delete、pdf_text:undo_restore、pdf_text:batch、pdf_text:sort | AN02、RD16、RT03 | T26 |
| [PD-NTE-010](../PRODUCT_PROMPT.md#pd-nte-010) 全库笔记按时间或标签整理 | summary_note:search、summary_note:sort、excerpt_note:search、excerpt_note:sort、vocabulary_note:search、vocabulary_note:sort、screenshot_note:search、screenshot_note:sort、highlight:search、highlight:sort、drawing:search、drawing:sort、pdf_text:search、pdf_text:sort | AN01、AN02 | T25、T42 |
| [PD-NTE-011](../PRODUCT_PROMPT.md#pd-nte-011) 带原文语境的生词回顾 | vocabulary_note:view | AN03 | T27 |
| [PD-FIG-001](../PRODUCT_PROMPT.md#pd-fig-001) 按真实图号组织图表 | figure:create、figure:view、figure:search、figure:sort | RT05 | T29 |
| [PD-FIG-002](../PRODUCT_PROMPT.md#pd-fig-002) 从正文与缩略图打开 | figure:view | 无专属手势；查任务/内部路径 | T29 |
| [PD-FIG-003](../PRODUCT_PROMPT.md#pd-fig-003) 浮窗默认尺寸与窗口移动 | figure:view | FW01 | T29 |
| [PD-FIG-004](../PRODUCT_PROMPT.md#pd-fig-004) 图片缩放与平移 | 非独立对象操作；查公共规则 | FW02 | T29 |
| [PD-FIG-005](../PRODUCT_PROMPT.md#pd-fig-005) 图表切换、关闭与固定旁览 | figure:move_classify | FW02、RT05、RT07 | T29 |
| [PD-FIG-006](../PRODUCT_PROMPT.md#pd-fig-006) 添加、重框与编辑图注 | figure:create、figure:edit、figure:move_classify | FW03、RT05 | T30 |
| [PD-FIG-007](../PRODUCT_PROMPT.md#pd-fig-007) 隐藏、恢复与手工项删除 | figure:delete、figure:undo_restore、figure:batch | RT05 | T30 |
| [PD-FIG-008](../PRODUCT_PROMPT.md#pd-fig-008) 表格单元格、复制与 CSV | figure:copy、figure:export | RT06 | T31 |
| [PD-REF-001](../PRODUCT_PROMPT.md#pd-ref-001) 正文引文卡片 | reference:create、reference:view、reference:edit、reference:move_classify、reference:copy、reference:delete、reference:undo_restore、reference:batch、reference:import、reference:export、reference:sort | RF01、RF02 | T32 |
| [PD-REF-002](../PRODUCT_PROMPT.md#pd-ref-002) 文章入口与本地匹配 | reference:view、reference:search | RF01、RF02 | T11、T32 |
| [PD-REF-003](../PRODUCT_PROMPT.md#pd-ref-003) 同论文不同 PDF 版本 | pdf_version:create、pdf_version:view、pdf_version:edit、pdf_version:move_classify、pdf_version:delete、pdf_version:batch、pdf_version:import、reading_position:move_classify | MD03 | T04、T34 |
| [PD-REF-004](../PRODUCT_PROMPT.md#pd-ref-004) 添加和下载附件 | attachment:create、attachment:view、attachment:edit、attachment:move_classify、attachment:copy、attachment:delete、attachment:batch、attachment:import、attachment:export、attachment:search、attachment:sort | MD03 | T33 |
| [PD-AI-001](../PRODUCT_PROMPT.md#pd-ai-001) 选区提问与普通提问 | 非独立对象操作；查公共规则 | AI01 | T22 |
| [PD-AI-002](../PRODUCT_PROMPT.md#pd-ai-002) 证据、页码与答案保存 | 非独立对象操作；查公共规则 | AI01 | T22 |
| [PD-AI-003](../PRODUCT_PROMPT.md#pd-ai-003) 图表视觉问答 | 非独立对象操作；查公共规则 | 无专属手势；查任务/内部路径 | T22 |
| [PD-AI-004](../PRODUCT_PROMPT.md#pd-ai-004) 当前页与远程全文翻译 | translation_result:create | RT04 | T20 |
| [PD-AI-005](../PRODUCT_PROMPT.md#pd-ai-005) 本机逐页任务的开始与暂停 | translation_task:create、translation_task:view、translation_task:edit、translation_task:undo_restore、translation_task:batch、translation_task:search | RT04 | T21 |
| [PD-AI-006](../PRODUCT_PROMPT.md#pd-ai-006) 任务取消、重试与截断 | translation_result:undo_restore、translation_task:view、translation_task:edit、translation_task:copy、translation_task:delete、translation_task:undo_restore | RT04 | T20、T21 |
| [PD-AI-007](../PRODUCT_PROMPT.md#pd-ai-007) 原译文对照与历史 | translation_result:view、translation_result:edit、translation_result:move_classify、translation_result:delete、translation_result:batch、translation_result:export、translation_result:search、translation_result:sort、translation_task:sort | RT04 | T19、T37、T45 |
| [PD-AI-008](../PRODUCT_PROMPT.md#pd-ai-008) 自定义精读问题 | 非独立对象操作；查公共规则 | AI01 | T22 |
| [PD-AI-009](../PRODUCT_PROMPT.md#pd-ai-009) 翻译分段与完整性 | translation_result:create | 无专属手势；查任务/内部路径 | T17、T20、T21 |
| [PD-AI-010](../PRODUCT_PROMPT.md#pd-ai-010) 统一翻译任务、选区浮窗与面板 | 非独立对象操作；查公共规则 | RT04 | T17、T18 |
| [PD-AI-011](../PRODUCT_PROMPT.md#pd-ai-011) 在线阅读时的原译文定位 | translation_result:view | 无专属手势；查任务/内部路径 | T45 |
| [PD-NET-001](../PRODUCT_PROMPT.md#pd-net-001) 远程预览和一次点击动作的边界 | 非独立对象操作；查公共规则 | PV01 | T20、T43、T44 |
| [PD-NET-002](../PRODUCT_PROMPT.md#pd-net-002) 凭据、地址与本机边界 | settings:edit、settings:move_classify、settings:copy、settings:delete、settings:export | ST01 | T20、T41 |
| [PD-NET-003](../PRODUCT_PROMPT.md#pd-net-003) 查词、默认翻译来源与模型设置 | settings:create、settings:view、settings:edit、settings:move_classify、settings:batch、settings:search、settings:sort | RD18、ST01 | T41 |
| [PD-NET-004](../PRODUCT_PROMPT.md#pd-net-004) 状态检查与高级配置 | settings:view | ST01 | T41 |
| [PD-NET-005](../PRODUCT_PROMPT.md#pd-net-005) 发现与收藏元数据 | paper:create、paper:import | DC01 | T44 |
| [PD-EXP-001](../PRODUCT_PROMPT.md#pd-exp-001) 原文件与带标注 PDF | paper:export、pdf_version:copy、pdf_version:export、summary_note:export、excerpt_note:export、vocabulary_note:export、screenshot_note:export、highlight:export、drawing:export、pdf_text:export、reference:export | RD02 | T28、T35 |
| [PD-EXP-002](../PRODUCT_PROMPT.md#pd-exp-002) Markdown 和离线 HTML 笔记 | summary_note:export、excerpt_note:export、vocabulary_note:export、screenshot_note:export、highlight:export、drawing:export、pdf_text:export | RD02 | T35 |
| [PD-EXP-003](../PRODUCT_PROMPT.md#pd-exp-003) BibTeX、RIS 与简式引用 | paper:copy、paper:export | LB09、RD02 | T36 |
| [PD-EXP-004](../PRODUCT_PROMPT.md#pd-exp-004) 对照 PDF | translation_result:copy、translation_result:export、translation_task:export | 无专属手势；查任务/内部路径 | T19、T37 |
| [PD-DAT-001](../PRODUCT_PROMPT.md#pd-dat-001) 数据位置与完整备份 | paper:export、pdf_version:undo_restore、pdf_version:export、folder:export、paper_tag:undo_restore、paper_tag:export、reading_position:export、summary_note:export、excerpt_note:export、vocabulary_note:export、screenshot_note:export、highlight:export、drawing:export、pdf_text:export、figure:import、figure:export、translation_task:import、translation_task:export、attachment:undo_restore、settings:undo_restore、settings:import、settings:export、backup:create、backup:view、backup:edit、backup:move_classify、backup:copy、backup:delete、backup:export、backup:search、backup:sort、migration:export | ST01 | T33、T38 |
| [PD-DAT-002](../PRODUCT_PROMPT.md#pd-dat-002) 恢复先检查再应用 | paper:undo_restore、backup:view、backup:undo_restore、backup:batch、backup:import、migration:undo_restore | ST01 | T39 |
| [PD-DAT-003](../PRODUCT_PROMPT.md#pd-dat-003) 论文身份和哈希去重 | paper:import、pdf_version:import、migration:move_classify | 无专属手势；查任务/内部路径 | T02、T04、T10、T39 |
| [PD-DAT-004](../PRODUCT_PROMPT.md#pd-dat-004) 已有论文的新增笔记合并 | summary_note:import、excerpt_note:import、vocabulary_note:import、screenshot_note:import、highlight:import、drawing:import、pdf_text:import | 无专属手势；查任务/内部路径 | T39 |
| [PD-DAT-005](../PRODUCT_PROMPT.md#pd-dat-005) 其他内容的合并和冲突 | pdf_version:undo_restore、folder:undo_restore、folder:import、paper_tag:undo_restore、paper_tag:import、reading_position:undo_restore、figure:undo_restore、figure:import、translation_result:undo_restore、translation_result:import、translation_task:undo_restore、translation_task:import、attachment:undo_restore、attachment:import、settings:undo_restore、settings:import | 无专属手势；查任务/内部路径 | T39 |
| [PD-DAT-006](../PRODUCT_PROMPT.md#pd-dat-006) 应用失败与恢复报告 | paper:undo_restore、backup:undo_restore、migration:undo_restore | 无专属手势；查任务/内部路径 | T39 |
| [PD-DAT-007](../PRODUCT_PROMPT.md#pd-dat-007) ReadPaper 本地导出包导入 | folder:import、paper_tag:import、migration:create、migration:view、migration:edit、migration:copy、migration:delete、migration:undo_restore、migration:batch、migration:import、migration:export | ST02 | T40 |
| [PD-DAT-008](../PRODUCT_PROMPT.md#pd-dat-008) 旧批注转换与待检查项 | summary_note:import、excerpt_note:import、vocabulary_note:import、screenshot_note:import、highlight:import、drawing:import、pdf_text:import、migration:create、migration:edit、migration:move_classify、migration:copy、migration:delete、migration:batch、migration:export | ST02 | T40 |
| [PD-DAT-009](../PRODUCT_PROMPT.md#pd-dat-009) 旧格式兼容与数据升级 | summary_note:import、excerpt_note:import、vocabulary_note:import、screenshot_note:import、highlight:import、drawing:import、pdf_text:import、translation_result:import、backup:import、migration:import | 无专属手势；查任务/内部路径 | T40 |
| [PD-DAT-010](../PRODUCT_PROMPT.md#pd-dat-010) 迁入阅读状态、进度与时间 | reading_position:import | ST02 | T12、T40 |
| [PD-QLT-001](../PRODUCT_PROMPT.md#pd-qlt-001) 大库与长文性能目标 | 非独立对象操作；查公共规则 | 无专属手势；查任务/内部路径 | 跨项 |
| [PD-QLT-002](../PRODUCT_PROMPT.md#pd-qlt-002) 桌面、窄窗和无障碍 | 非独立对象操作；查公共规则 | MD01 | 跨项 |
| [PD-QLT-003](../PRODUCT_PROMPT.md#pd-qlt-003) 阅读统计与隐私 | 非独立对象操作；查公共规则 | 无专属手势；查任务/内部路径 | T42 |
| [PD-QLT-004](../PRODUCT_PROMPT.md#pd-qlt-004) 数据安全与内容边界 | 非独立对象操作；查公共规则 | 无专属手势；查任务/内部路径 | T10、T38 |
| [PD-QLT-005](../PRODUCT_PROMPT.md#pd-qlt-005) 需求、功能状态与验收证据分开 | 非独立对象操作；查公共规则 | 无专属手势；查任务/内部路径 | 跨项 |
| [PD-QLT-006](../PRODUCT_PROMPT.md#pd-qlt-006) 迁移核对与可选工作概况 | migration:view、migration:search、migration:sort | 无专属手势；查任务/内部路径 | T42 |
| [PD-CMP-001](../PRODUCT_PROMPT.md#pd-cmp-001) 有来源的对标基线 | 对标标准 | 对标标准 | 对标标准 |
| [PD-CMP-002](../PRODUCT_PROMPT.md#pd-cmp-002) 相同任务的操作和质量比较 | 对标标准 | 对标标准 | 对标标准 |
| [PD-CMP-003](../PRODUCT_PROMPT.md#pd-cmp-003) 超过的判定与退步阻断 | 对标标准 | 对标标准 | 对标标准 |

## 只出现在一个视角的14条反查

| PD | 根审结论与下一步 |
|---|---|
| PD-GEN-001 | 进程启动/停止不是文档对象或单一控件手势；保留T01及health内部入口，不补假手势。 |
| PD-GEN-005 | 公共空/加载/错误状态已在各任务八状态展开；手势清单遗漏交叉引用，不表示没有错误处理。 |
| PD-GEN-008 | 颜色/焦点是跨区域视觉状态；需在界面验收附逐区截图，本轮未执行，不能仅因有品牌按钮计覆盖。 |
| PD-RDR-004 | PDF加载/损坏/无PDF是状态入口；任务已列，手势表应补加载状态关联，非缺新增按钮。 |
| PD-RDR-005 | 连续滚动/当前页应与正文滚轮/触控板组互引；此前元素分组未写此PD，属于索引漏项，硬件仍未测。 |
| PD-RDR-010 | 分辨率/资源竞态不是独立对象；任务需多次缩放和长文回归，未执行。 |
| PD-RDR-013 | 已承诺双文献对照的任务仍需核当前正式入口；不能因界面未见而从完整功能清单删除，也不能算已交付。 |
| PD-SEL-008 | 清选区/保留草稿是各功能区点击副作用；应补浮层/正文组引用，不能给所有空白统一清除。 |
| PD-STC-001 | 长短阈值/自动开idle卡为选区后状态；应与拖选/开卡组互引，实际外发零请求仍待测。 |
| PD-AI-003 | 图表视觉问答是图表对象进入问答的任务分支；对象矩阵仅列一般问答，属于跨对象关系漏标而非当然无功能。 |
| PD-QLT-001 | 性能目标在大量数据任务中核对，不要求给性能再造用户对象或按钮。 |
| PD-QLT-003 | 阅读活动统计是已有位置/活动对象聚合，需补对象索引关联；打开页面不等于实际阅读已测。 |
| PD-QLT-004 | 内容/数据安全是所有对象的边界；保留跨项检查，不伪造独立复制/删除对象。 |
| PD-QLT-005 | 证据与发布声明属于工作流程；列入跨项规则，不当产品界面功能。 |

不能用把同一PD机械贴到所有格的方法消除这些差异；上述为交叉解释/补索引事项，尚未替代实际检查。

## 版本维护与验收交接

1. 同一工作更新原记录和此附件；原始候选快照按证据归档，当前规则只原位改PD。新增发现引用本工作B编号，旧8项实测和新增静态候选分开。
2. 静态刷新先运行collect_sources.py，再enrich_sources.py、build_crosswalk.py；三份独立矩阵需要重新审查并更新各自指纹，不能靠重跑汇总伪造审查。
3. compare_git_baseline.py接受Git引用，比较文案增删改、路由、模型/导出文件及PD差异。未逐字段/分支语义比较，没有发布自动阻断，不把空差异当通过。
4. ENG交固定源码/依赖/构建/运行身份和本批手册页；未参与编写的QA只按手册复走，再对照任务/八状态记录卡住与实际。此步骤尚未执行，本轮subagent读源码不算独立QA。
5. 当前还有35个需求取舍格、128个文案源码归因待查和手势/任务运行未测；因此只称“完成覆盖底稿与差距登记”，不称“全部功能已列尽、所有需求已写全或产品已超过ReadPaper”。
