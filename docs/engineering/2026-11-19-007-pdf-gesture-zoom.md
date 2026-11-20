# ENG-20261119-007：PDF内容区手势缩放

- 日期与时区：2026-11-19，America/New_York。
- 维护人／角色：开发工程师（ENG）。
- 任务来源与目标：HOF-20261119-002 r1（PM→ENG，见 `docs/product/2026-11-19-002-pdf-gesture-zoom.md`）。Chrome 中触摸板捏合/Ctrl+滚轮应只缩放 PDF，不缩放整个浏览器页面。
- 本次范围及关联 PD／PM／QA 编号：PD-RDR-008（缩放）、PD-RDR-010（清晰度与竞态）；PM-20261119-002；MSG-20261119-PM-008。
- 通信入口：固定 `docs/COMMUNICATION.md`；本记录未改共享文档，队列登记留给主工作区集成者。
- 工作状态及结论适用范围：已实现、已自测（单元／控制器级）；**未经独立 QA；触摸板真机与鼠标滚轮真机均 NOT_RUN**。
- 版本身份：提交 `2dd284b`（分支 worktree-agent-ae7d977028b78078a，基于 7f2b61f）；本记录随后单独提交。

## 回执

MSG-20261119-ENG-011 回复 MSG-20261119-PM-008：接受 HOF-20261119-002 r1 并已实施。**未发送，仅共享文件落盘**；未经工具送达，也不代表 PM 已接收。

## 实际实施

| 本人改动与原因 | 文件或入口 | 数据是否已应用／行为结果 |
|---|---|---|
| 纯函数：滚轮事件分类（捏合=连续、滚轮=步进）、delta→倍率（捏合 `exp(-deltaY*0.01)`，滚轮每格 ±10 点，与 ± 按钮同步长）、40–400 夹取、锚点滚动换算 | `app/web/src/viewer/GestureZoom.js`（新） | 无数据影响 |
| 控制器在 PDF 滚动区安装非被动 `wheel` 监听；仅 `ctrlKey` 事件 `preventDefault`（输入框/弹窗/菜单目标除外），同帧多个事件合并为一次缩放（`requestAnimationFrame`），按指针位置保持锚点；沿用既有 `applyZoom` 路径与 PDF.js 渲染队列，不另建坐标路径；缩放不调用 `readingActivity` | `app/web/src/viewer/PdfViewerController.js` | 控制器内部倍率保留两位小数，经 `onZoom` 回写既有 `zoom` 状态 |
| 宿主转发 `onZoom`；`zoom` 属性与控制器倍率相同时不再重复 `setZoom`，避免回声重排 | `app/web/src/viewer/PdfViewerHost.jsx`、`app/web/src/reader/PdfDocument.jsx` | 行为同上 |
| ReaderPage 仅接线 `onZoom={changeZoom}`（与 ± 和百分比输入同一状态与夹取）；底部百分比显示/± 基于四舍五入值，捏合产生的小数不外露 | `app/web/src/reader/ReaderPage.jsx`、`ReadingControls.jsx` | 底部百分比随手势更新 |
| 测试 | `app/tests/gesture-zoom.test.mjs`（新）、`app/tests/viewer-controller.test.mjs`（新增 1 例） | 见下 |

实现说明与核对结论：

- 适宽：代码里适宽即 `zoom===100`（相对适宽倍率，“适宽”按钮 `setZoom(100)`），并无独立模式标志；手势离开 100 即为手动倍率，回到 100 即与点“适宽”结果相同。窗口变化时仍按既有 resize 逻辑重算。
- “按纸张保存倍率”：当前 `ReaderPage` 的 `zoom` 只是页面状态（初始 100，未见按论文持久化代码），手势走同一状态，行为与 ± 一致；**未新增持久化**。如产品期望重开保留倍率，是既有缺口，需另行决定。
- 锚点：`新滚动位置 = (原滚动+指针偏移)×实际缩放比 − 指针偏移`，再夹取到滚动边界；页宽小于视口时水平方向因边界为 0 而居中。页间距/边框为定值，倍率变化时有小于几像素的近似误差。
- 捏合与鼠标滚轮区分是启发式（`deltaMode≠0`，或整数且 |deltaY|≥50 视为滚轮格）；Mac 上小整数的 Ctrl+滚轮增量会按捏合连续处理。真机上的实际增量分布未测。
- 页面未就绪（加载中）时，Ctrl+滚轮仍拦截浏览器页面缩放但不改变倍率。
- 仅监听 PDF 滚动容器；侧栏、工具栏、对话框不在其内，保持浏览器默认。若 PDF 容器内将来出现浮层，需在 `GESTURE_IGNORE` 补充。
- 键盘缩放快捷键、普通滚轮/双指竖滚未改动：`wheelZoomKind` 对无 `ctrlKey` 返回 null，监听直接返回，不 `preventDefault`。

## 验证与证据

| 日期／命令或操作 | 环境与数据 | 实际结果 | 原始证据 |
|---|---|---|---|
| `node --test tests/gesture-zoom.test.mjs tests/viewer-controller.test.mjs tests/reading-activity.test.mjs` | worktree，无浏览器，合成事件对象 | PASS（29 项） | 终端输出 |
| `cd app && .venv/bin/python scripts/run_qa.py full`（一次） | worktree 临时隔离环境；`.venv`/`node_modules` 为指向主工作区依赖的临时符号链接，已移除 | PASS：assets、build、python、javascript、mcp 全部通过 | 运行号 `20261119-144657-912711-full`；`archive/qa/runs/20261119-144657-912711-full/RESULT.md`（本机忽略目录） |
| 触摸板捏合真机（Chrome/macOS） | — | **NOT_RUN** | 合成事件不能证明硬件行为 |
| 真实鼠标 Ctrl+滚轮（含 Windows/Linux 滚轮格大小） | — | **NOT_RUN** | — |
| Chrome 以外浏览器（Safari 的 gesture 事件、Firefox、Edge）、不同 DPR、visualViewport 缩放 | — | **NOT_RUN** | — |
| 浏览器内整页缩放被拦截、侧栏/弹窗边界、锚点视觉、快速连续缩放无闪白、选区/高亮对齐 | — | **NOT_RUN**（未启动浏览器/无头 Chrome，按用户要求精简测试） | 仅有控制器单测：单帧合并一次、纯滚轮不拦截、无阅读活动 |

## 数据、备份与恢复

不涉及。未触碰 8421 端口、主工作区 `app/data` 或用户数据；未推送。

## 限制与下一步

- 需要 QA 或用户用真机验收：触摸板捏合、Ctrl+滚轮、侧栏/工具栏上保持浏览器默认、锚点、快速连续缩放清晰度（PD-RDR-010）、选区/标注对齐，并记录浏览器、系统、设备和固定构建。
- 若真机上捏合步幅过快/过慢，调 `PINCH_SENSITIVITY`；若滚轮格被当作捏合，调 `wheelZoomKind` 启发式。
- 是否需要按论文持久化倍率由 PM 决定（见上）。
- 共享文档（COMMUNICATION.md 队列、FEATURE_STATUS.md、engineering/README.md 索引）本次未改，需集成者登记 ENG-20261119-007 与 MSG-20261119-ENG-011。

## 协作与交接

- 本次接收：HOF-20261119-002 r1，正文见 `docs/product/2026-11-19-002-pdf-gesture-zoom.md`（主工作区文件）。
- 交测试工程师：提测源码提交 `2dd284b`；入口为阅读器 PDF 区；自测与相邻回归见上；无数据与回退边界（还原提交即可）；验证范围见“限制与下一步”。
- 交付状态：已实现、已自测；待 QA；真机验收 NOT_RUN。

<a id="receipt-r2"></a>
## MSG-20261119-ENG-035 接收回执与结果：r2 手势缩放分档（回复 MSG-20261119-PM-046）

- 子代理实施、本人合入（`526d107` 的合入提交）。新纯函数 `gestureZoomStep(current, event, state, now)` 取代 `wheelZoomTarget` 与 `PINCH_SENSITIVITY`：捏合/Ctrl+滚轮的 |deltaY| 累积，每越过 `PINCH_STEP_THRESHOLD = 20`（约 20% 物理捏合）走一档 10 个百分点，大幅快速手势可多档；低于阈值的抖动不变；反向、空闲超过 `GESTURE_IDLE_MS = 250`、到达 40%/400% 或手动改倍率（输入/±/适宽）时清残余。按 RDR-008 不吸附整十：144% → 154%/134%。鼠标滚轮每格仍一档无残余。指针锚点与 rAF 合并不变。两个常量均注明需真机调试。
- 测试：gesture-zoom 与 viewer-controller 28 通过；全量 `20261119-200329-157598-full` PASS。真实触控板手感、对齐 NOT_RUN。
- 部署：2026-11-19 构建并重启 8421（后端有改动），服务资源 `index-DZw2kYCV.js` 与构建一致；各数据表指纹前后一致，settings.json 不变；`extension_imports` 首次启动按一次性升级去掉级联外键并保留全部 4 行（未另留副本）。
