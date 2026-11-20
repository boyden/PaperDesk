# ENG-20261119-018：个人文献分析（关键词/单位字段与文献分析页）

- 日期与时区：2026-11-19，America/New_York。
- 维护人／角色：开发工程师（ENG），Claude 开发聊天（子代理实施，本人合入核对与部署），分支 `codex/paperdesk-layout-structure`。只含开发自测，不是独立 QA。编号 016/017 已被其他聊天未提交记录占用，故用 018。
- 任务来源：HOF-20261119-009 r1（MSG-20261119-PM-052），[PD-LIB-017](../PRODUCT_PROMPT.md#pd-lib-017)。
- 版本身份：合入 `03f4bc9`；全量回归 `20261119-231436-062554-full` PASS。

<a id="receipt"></a>
## 通信回执

MSG-20261119-ENG-039（回复 MSG-20261119-PM-052）：接收 ENG 部分并实施；QA 部分待 QA。

## 数据与升级

- 新 `backend/library/terms.py` 的 `migrate()` 在缺列时执行 `ALTER TABLE papers ADD COLUMN keywords TEXT`、`ALTER TABLE papers ADD COLUMN affiliations TEXT`：可空、无默认，不改既有行；NULL 读作 `[]`；无转换故不登记 schema_upgrades、无恢复点。
- 存储为字符串 JSON 数组：去首尾空白、丢空项、完全重复保留一次、保序；上限 200 项、每项 500 字。读经 `paper_records.unpack`；写经 `update_paper_transaction` 带 `expected_fields` CAS；MCP 读写（`mcp_reads`/`mcp_writes`/`catalog.mjs`）同步，每篇 MCP 修订哈希因此变一次。导出：BibTeX `keywords`/`affiliation`，RIS `KW`/`AD`。备份为整库复制自然包含；旧备份无此两列恢复为空。编辑：完整资料表单与阅读器资料表单新增“关键词（每行一个）”“单位（每行一个）”。
- 导入来源：ReadPaper 导入、Crossref 补全、PDF 导入均无可靠结构化关键词/单位，保持为空；不从标题、正文或 AI 推断，不联网。

## 文献分析页

- 文献库“更多”→“文献分析 / Library insights”：进入时只 GET `/api/library` 一次，本地计算，不写入、不联网。默认全部文献并标明范围与篇数；可按文件夹（显示完整路径，直接归属）、标签、阅读状态筛选及清除。维度：发表年份（按时间，不截前十）、作者、关键词、单位、期刊/来源、标签、文件夹、阅读状态（按篇数排序横条）。横条为可聚焦按钮，可切换等价“文字列表”；超过 10 项默认前十、可展开与搜索；“未填写／无标签／未分类”单列计数。每维一行口径说明；多值维度在分组总数超过篇数时说明。点击某组显示与计数同一论文 ID 集合，可“编辑资料”“打开论文”，“返回图表”保留范围、维度与焦点。空库、筛选无结果、维度无值（“查看这 N 篇并补充资料”）均有入口。
- 新文件：`library/libraryInsightsModel.js`、`LibraryInsights.jsx`、`library-insights.css`、`shared/TermListFields.jsx`。

## 解释与缺口

作者/关键词/单位/来源按去空白后精确文本分组，区分大小写不合并；未知阅读状态计为未读。文献库搜索不搜关键词/单位，列表无关键词列（LIB-017 未要求）。

## 验证、部署与限制

- 测试：`tests/test_paper_terms.py` 5、`tests/library-insights.test.mjs` 7；全量 `20261119-231436-062554-full` PASS（python 814、javascript 645、mcp）。窄窗、200%、键盘、英文实测 NOT_RUN；未独立 QA。
- 部署：2026-11-19 构建并重启 8421，`index-AjOMmwzG.js` 与构建一致；settings.json 不变；除 papers 外各表指纹不变，papers 新增两列后 1188 篇原 30 列内容哈希前后一致、新列全为空（未留副本）。 MCP 客户端需重新加载适配器才看到新字段。

<a id="r2-dashboard"></a>
## 2026-11-20：交互式仪表盘（用户直接反馈，轻量流程）

- 来源：用户在聊天中指出原页面“不可交互，也太平淡”（逐维单列横条，点击后整页切到论文列表）。ENG 直接改版；需求口径不变，交互形态变化待 PM 回写 PD-LIB-017（原文“在结果中可返回图表”现为同页联动，不再单独切页）。
- 改动：`LibraryInsights.jsx` 改为同页仪表盘：顶部数字（论文、发表年份跨度、作者、来源、已读比例）；发表年份为连续年份柱图（无论文年份留空、未填写单独斜纹柱，悬停/聚焦提示“年份 · 篇数 · 占比”，峰值与选中直接标数）；阅读状态为分段条＋带数量与占比的图例；作者、期刊/来源、标签、文件夹、关键词、单位为排名卡（前 8 项，可展开全部并搜索，未填写斜纹置末）。点击任一项为交叉筛选：不同维度 AND、同维再点取消，“已选”标签可逐个移除；每张图按“其他维度的选择”计算并淡化未选项，下方论文列表即当前选择（每次 30 篇，可加载更多），可编辑资料或打开论文。新文件 `library/InsightCharts.jsx`；模型新增 `applyDrills`、`toggleDrill`、`paperHasKey`、`insightSummary`、`yearSeries`。横条按已命名分组最大值缩放，较大的“未填写”封顶满条并标数。
- 仍保持：只读、本机计算、不联网；所有图形项均为带名称与数量 aria-label 的按钮，数量以文字显示，不只依赖颜色或悬停；`prefers-reduced-motion`、forced-colors 处理。移除“文字列表”切换（排名卡本身即文字列表；年份柱有逐项 aria-label 与提示）。
- 验证：`tests/library-insights.test.mjs` 8 项 PASS（新增交叉筛选、单维切换、未填写可选、图项论文 ID 与计数一致、摘要与年份空档）。全量在只含 HEAD＋本次文件的干净工作树运行 `20261120-013216-502717-full` PASS；共享工作区首轮 `20261120-012953-938027-full` 因其他聊天中途改文件为 STALE，不作证据。内置浏览器只读查看 8421：仪表盘渲染、点选 2021 后各卡联动、提示与论文列表正常（未写资料）。窄窗、200%、键盘、英文 NOT_RUN；未独立 QA。
- 部署：首次构建误含其他聊天未提交的前端改动，随即改从干净工作树构建并替换 `app/dist`，8421 现为 `index-BJn35IKJ.js`；用户要求后已重启服务（后端无改动）。无数据操作。
