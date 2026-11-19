# ENG-20261119-012：续读提示移至 PDF 工具栏

- 日期与时区：2026-11-19，America/New_York。
- 维护人／角色：开发工程师（ENG），Claude 开发子聊天，worktree 分支 `worktree-agent-a72afa534afa2b8e4`。本记录只含开发自测，不是独立 QA。
- 任务来源：HOF-20261119-004 r1（MSG-20261119-PM-022）；需求见 `docs/PRODUCT_PROMPT.md` PD-RDR-007，交接见 [2026-11-17-016-opening-position.md](../product/2026-11-17-016-opening-position.md)“2026-11-19：续读提示移至PDF工具栏”。
- 通信入口：固定 `docs/COMMUNICATION.md`；本人未改 COMMUNICATION、FEATURE_STATUS、PRODUCT_PROMPT、工程索引及使用说明。
- 版本身份：本记录所在提交序列；QA 运行 ID `20261119-150853-435054-full`（PASS）。

## 通信回执

- MSG-20261119-ENG-018，ENG → PM，回复 MSG-20261119-PM-022（HOF-20261119-004 r1）。**未发送，仅共享文件落盘**；尚未登记到角色通信入口，由集成者登记。内容：续读提示已移入现有 32 px PDF 工具栏中部空闲区，可见性规则与后端、打开位置逻辑不变；浏览器/窄宽/200% 缩放未实测（NOT_RUN），待 QA。

## 实际实施

| 改动与原因 | 文件 | 结果 |
|---|---|---|
| 新增 `ResumePrompt`：“已从头打开”＋可点“继续上次阅读 · 第N页”＋关闭 ×，沿用原状态 `resume`／`resumeDismissed` 与原处理（`go(page,offset,'resume')` 后收起；× 仅收起），未改后端与 `actionableResume` | `app/web/src/reader/ResumePrompt.jsx` | — |
| 从 `.reader-pdf-overlays` 删除旧提示，放入 `.primary-reader-toolbar` 末尾（左侧工具按钮之后）。保存失败的 `reading-position-error` 提示不属本任务，仍在原处 | `app/web/src/reader/ReaderPage.jsx` | — |
| 提示容器 `flex:1 1 0;min-width:0` 占工具栏剩余宽度，不换行、不增高；以该容器的容器查询（em 单位，随字号/缩放变化，无 px 断点）依次：≤26em 隐藏“已从头打开”→≤15em 按钮改“续读”→≤8em 仅图标＋关闭。完整页码文字始终为 `aria-label`，并经 `ActionHint` 在悬停／键盘聚焦显示 | `app/web/src/reader/reader-ux.css` | 样式未实测 |
| 新增英文文案“续读” | `app/web/src/shared/locales/en.json` | — |

## 验证与证据

| 命令／操作 | 结果 |
|---|---|
| `app/tests/reader-resume-prompt.test.mjs`（有效旧位置且不在起点／未知时间有有效位置→显示；无位置、等于起点（第1页 offset 0）→不显示；无冲突/迁移提示；第1页不写成第0页；放置在工具栏而非 PDF 浮层；容器查询顺序与 em 单位）＋既有 `reader-panel-layout.test.mjs` | PASS |
| 全量 `cd app && .venv/bin/python scripts/run_qa.py full` | PASS，运行 ID `20261119-150853-435054-full` |

## 数据、备份与恢复

未访问 `app/data` 或 8421；无数据操作，无需升级或备份。

## 限制与下一步（NOT_RUN）

- NOT_RUN：浏览器／无头实测：长文本与短文本、窄宽三级折叠、200% 缩放、不遮挡 PDF 与其他工具、悬停／键盘聚焦提示、side panels 不受影响、深色。折叠阈值（26em/15em/8em）为按字数估算值，需 QA 实测后微调。
- 30 天规则、打开位置判定未改动（沿用既有测试）。

## 集成与部署（2026-11-19，集成者 Claude）

- 与 r18/r19、续读提示移位、设置分页一起合并；全量回归 `20261119-151426-861516-full` PASS（807 Python／565 JS／MCP）。仅前端改动：构建 `app/dist` 后 8421 JS `index-CvQY_yJ6.js` 与磁盘一致，无需重启；部署前后所有表指纹与设置文件不变，旧 dist 与指纹在 `archive/engineering/ENG-20261119-011/deploy-20261119/`。无数据操作。
- 未做：浏览器实测（设置子页直开/刷新/前进后退/草稿提示/窄屏/200