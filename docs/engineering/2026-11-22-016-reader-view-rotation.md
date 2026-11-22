# ENG-20261122-016：阅读器视图顺时针旋转

- 日期与时区：2026-11-22，America/New_York。
- 维护人／角色：Claude（开发聊天子任务，兼任开发；以下均为开发自测，不是独立 QA）。
- 任务来源与目标：[HOF-20261122-021 r1](../product/2026-11-19-005-product-self-review.md#hof-20261122-021-r1)；底部阅读工具栏加一个顺时针旋转 90° 图标，作用于当前阅读器整体视图，不写回 PDF、不跨刷新保存。
- 本次范围及关联编号：[PD-RDR-004](../PRODUCT_PROMPT.md#pd-rdr-004)；文字选择、高亮／标注叠加、截图／图表框选、图表热区、定位跳转、搜索高亮的坐标核对。
- 通信入口：固定 `docs/COMMUNICATION.md`；回执 MSG-20261122-ENG-012（本聊天登记）。
- 工作状态：已实现、已自测、已部署 8421（见“部署”）；待 QA。
- 版本身份：未提交；基线 `3b8267b`，混合工作区（其他聊天同时在改 ReaderPage.jsx、translation/* 与 en.json）。

## 实际实施

| 本人改动与原因 | 文件或入口 | 结果 |
|---|---|---|
| 旋转状态：`nextViewRotation` 0→90→180→270→0；ReaderPage 内 `useState(0)`，只在内存，按阅读器（`key=reader.id`）各自独立 | `app/web/src/reader/readingControlModel.js`、`ReaderPage.jsx` | 刷新／重开回原方向 |
| 工具栏按钮：`RotateCw` 图标，名称与提示“顺时针旋转 90°”，旋转中为“顺时针旋转 90°（当前 N°）”并显示选中底色；原生按钮可 Tab／Enter／Space 操作 | `ReadingControls.jsx`、`shared/locales/en.json`（2 个键） | 未加快捷键：Alt+R 已是截图，现有快捷键无单字母先例 |
| 控制器 `setRotation`：经 PDF.js `pagesRotation` 叠加在每页自身 /Rotate 上；适宽按旋转后页面重新适配，缩放百分比不变；以当前页视口中心的存储坐标为锚点居中，且页顶不越过阅读线（页码不变）；未再滚动时复用锚点，四次旋转回到原位置；未就绪时在加载后应用；滚动容器标 `data-view-rotation` | `viewer/PdfViewerController.js`、`PdfViewerHost.jsx`、`reader/PdfDocument.jsx` | 不是阅读活动，不写进度 |
| 位置语义：旋转时 `position()` 以存储坐标报告 `fraction`（及 `x`），`scrollToPosition/jumpTo` 接受存储坐标 `(fraction, x)` 并按旋转换算；无 x 的页级跳转落在屏幕页顶（180° 时镜像已知偏移）；0° 行为不变 | `PdfViewerController.js`、`viewer/CoordinateAdapter.js`（`viewFractionForJump`） | 保存的阅读偏移始终是 PDF 原方向 |
| 坐标修复：选区矩形原按屏幕归一化保存，旋转后会存错；改为去掉视图旋转后的存储坐标。纯旋转工具函数与 PDF.js viewport 结果一致 | `viewer/SelectionAdapter.js`、`CoordinateAdapter.js` | 高亮／摘录／翻译来源坐标不受视图旋转影响 |
| 定位：笔记、引文、图表目录、截图框选、翻译历史和选区卡片“定位原文”把存储 x 一并传入跳转 | `ReaderPage.jsx`（`go` 第 4 参数 x） | 90°／270° 时目标点到阅读线 |
| 选区浮条锚点按旋转换算 | `reader/SelectionToolbar.jsx`（`storedRectToPageClient`） | — |

叠加层（高亮、笔记点、绘图、截图框、图表热区、定位闪烁、待定选区）原已经 `CoordinateAdapter.forPageView` 用含旋转的 PDF.js viewport 换算，无需修改；搜索高亮在 PDF.js 文本层内随之旋转。

## 验证与证据

| 命令或操作 | 环境 | 结果 | 证据 |
|---|---|---|---|
| `cd app && node --test tests/web/*.test.mjs` | 本机 | 850 项 849 通过；1 项失败为 `selection-window.test.mjs`（SelectionTranslation 卡片宽度，其他聊天进行中的改动，非本次文件） | 终端输出 |
| 本次相关 8 个测试文件 | 本机 | 73/73 PASS | 新增 `tests/web/reader-view-rotation.test.mjs`；`coordinate-adapter.test.mjs` 加 4 项（每页 /Rotate × 视图旋转与 PDF.js 一致）；`viewer-controller.test.mjs` 加 2 项 |
| `cd app && .venv/bin/lint-imports` | 本机 | 4 kept, 0 broken | 终端输出 |
| 浏览器自测：临时后端 8471（`PAPERDESK_DATA` 指向 scratch）+ Vite 5191，PyMuPDF 合成 4 页 PDF（竖版、横版表格、/Rotate 90、竖版）及 3 条高亮 | 临时库，已停服务 | 0/90/180/270/0 各页：文本层“Page”与高亮框偏差 ≤2px；高亮框下画布墨迹比例 0.205–0.213（与 0° 相同）；选区存储坐标与 PyMuPDF 词框最大差 0.008／0.011，各角度相同；/Rotate 90 页文本层 `data-main-rotation` 为 90+视图角 | 未保留截图 |
| 同上：位置与缩放 | 临时库 | 第 4 页中部适宽及 150%：四次旋转页码保持 4、缩放保持、scrollTop/Left 完全回到原值；第 1 页同样回原值 | — |
| 同上：定位、截图、搜索、键盘、刷新 | 临时库 | 90° 时笔记“定位来源 · 第 3 页”使高亮落在阅读线；90° 框选竖排标题，截图弹窗图片为原方向的正确标题；搜索“rotate90”命中框下墨迹 0.16–0.18；聚焦按钮按 Enter 旋转；刷新后 0°，localStorage 无旋转；PDF sha256 不变 | — |

## 数据、备份与恢复

不涉及正式数据（未触碰 8421 与 `app/data`）。临时数据在本次 scratch 目录，可直接删除。

## 限制与下一步

- 截图／图表框选得到的是 PDF 原方向图片（后端按存储坐标裁切），不随视图旋转。
- 适宽沿用既有规则：按当前页适配，混合尺寸文档在当前页变化时四次旋转后比例可能不同。
- 已解决：`translation/SelectionTranslation.jsx` 的卡片锚点改用 `storedRectToPageClient(rect,element)`，由同批另一子代理完成并加测试（0°、180°，卡片贴在旋转后选区上方），见 [ENG-20261122-017](2026-11-22-017-popup-density-and-dictionary-audio.md)。
- 临时实例从 5191 发出的写请求（阅读位置、活动等）被后端同源检查拒绝，浏览器中未实测旋转时的进度保存；由单元测试覆盖。
- 未测：图表热区和绘图工具在旋转时的实际交互（与高亮同一换算路径）、扫描 PDF、窄窗、多标签。

## 协作与交接

- 本次接收：HOF-20261122-021 r1，全部范围接受。
- 交测试工程师：入口为阅读器底部工具栏旋转按钮；请按 HOF 所列样本与 PD-RDR-004 旋转验收测试，特别是选区卡片位置（见上）。
- 通知、接收与结果：回执 MSG-20261122-ENG-012，未发送，仅共享文件落盘。

## 部署

- 与 ENG-20261122-017 一起：全量 QA `20261122-185121-429032-full` PASS 后构建并重启 8421 `index-KhAlQZPD.js`（包含“顺时针旋转 90°”）；论文 1177、笔记 4026、聊天 255 部署前后不变。
