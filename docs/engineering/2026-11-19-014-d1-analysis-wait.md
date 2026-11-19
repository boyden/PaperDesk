# ENG-20261119-014：分析未完成时图号与引文点击（D1）

- 日期与时区：2026-11-19，America/New_York。
- 维护人／角色：开发工程师（ENG），Claude 开发聊天（子代理实施，本人合入核对），分支 `codex/paperdesk-layout-structure`。只含开发自测，不是独立 QA。
- 任务来源：HOF-20261119-007 r1（MSG-20261119-PM-036），见 [D1 产品决定](../product/2026-11-17-005-pdf-opening-plan.md#d1-product-decision)、PD-FIG-002、PD-REF-001。
- 版本身份：提交 `f24209f`；全量回归 `20261119-182500-101611-full` PASS。

<a id="receipt"></a>
## 通信回执

MSG-20261119-ENG-025（回复 MSG-20261119-PM-036）：接收 HOF-20261119-007 r1 的 ENG 部分并实施；QA 部分仍待 QA。

## 核对与实施

改前点击路径本就不跳页（`ReaderPage.jsx` 的 showReferences / setFigureView 只开非模态窗），差距在等待、失败与过期结果：

| 状态 | 改前 | 改后 |
|---|---|---|
| 已就绪 | 直接开图窗/引文卡，不跳页 | 不变（补测试） |
| 分析中 | 无提示、不可取消，结果晚到后弹出 | 顶部浮条提示“正在准备图表 Fig. N／正在识别参考文献 [n]，可继续阅读”及“取消”；只保留最近一次点击 |
| 图表失败 | 显示“未能匹配该图表”并切到图表标签/侧栏 | “图表分析失败…：原因”，可重试时给“重试”，另有“关闭”；不切面板 |
| 引文失败 | 显示“尚未识别这条参考文献”，像真实结果 | 同上失败提示与重试 |
| 取消／更新点击 | 无取消，旧点击结果仍可能弹出 | 旧结果丢弃 |
| 切篇／卸载 | 可能残留旧“未能匹配”提示 | 立即结束等待，不显示旧结果 |
| 可信 PDF 引文链接、非引文链接 | 开卡／原生跳转 | 不变（补测试） |

- 文件：`reader/analysisLoader.js`（`createAnalysisWait` 取代 `analysisData`）、`reader/ReaderPage.jsx`、`reader/AnalysisStatus.jsx`、`shared/locales/en.json`；测试 `tests/analysis-loader.test.mjs`、`tests/reference-destination.test.mjs`。

## 请 PM 确认

1. 出版商 PDF 中带超链接的引文，在参考文献识别前点击：按 PD-REF-001“不能判定为引文的链接保持原行为”，仍原生跳到参考文献表。如需改为等待，请修订需求。
2. 等待/失败提示放在阅读器顶部浮条（与裁剪/绘图提示同处），滚动时仍可见可取消；若“原位置”指贴近点击标记，需另行调整。

## 验证、部署与限制

- 目标测试 18/18、8/8；全量 `20261119-182500-101611-full` PASS。浏览器实测（冷开大论文点击、取消、连点、失败重试、切篇、深色/英文）NOT_RUN，交 QA。失败时加载器 onError 可能另出一条重复提示（外观问题）。
- 部署：2026-11-19 前端上线 8421（未重启），服务资源 `index-D39tSD39.js` 与构建一致；数据库各表及 settings.json 前后一致；证据与旧 dist 在 `archive/engineering/ENG-20261119-014/deploy-20261119/`。
