# ENG-20261119-010：文件夹拖动移入与同级排序

- 日期与时区：2026-11-19，America/New_York。
- 维护人／角色：开发工程师（ENG），Claude 开发子聊天，worktree 分支 `worktree-agent-a1f1b875856836213`。本记录只含开发自测，不是独立 QA。
- 任务来源：[HOF-20261118-007 r17](../product/2026-11-18-004-library-direct-actions.md)（MSG-20261119-PM-017；该交接文件在本 worktree 基线中未提交，按主 checkout 读取）。需求 PD-FLD-003，关联 PD-FLD-005、PD-FLD-007。
- 通信入口：固定 `docs/COMMUNICATION.md`；本人未改 COMMUNICATION、FEATURE_STATUS、PRODUCT_PROMPT、工程索引及使用说明。
- 版本身份：后端 `52c0182`、前端与测试 `e844ba7`、测试修正与本记录提交；QA 运行 ID `20261119-150334-145412-full`（首次 `20261119-150229-202661-full` FAIL，原因见下）。

## 通信回执

- MSG-20261119-ENG-016，ENG → PM，回复 MSG-20261119-PM-017（HOF-20261118-007 / r17）。**未发送，仅共享文件落盘**；尚未登记到角色通信入口，由集成者登记。内容：接收 r17，已实现 FLD-003 的前／后／移入落点、同级顺序持久化、确认与键盘替代；真实指针验收 NOT_RUN，不冒称 QA。

## 实际实施

| 改动与原因 | 文件 | 结果 |
|---|---|---|
| 复用已有 `folder_order(folder_id, sort_order)` 存同级顺序（此前仅 ReadPaper 导入使用）；显示顺序＝有位置者按位置，其余按名称再按 ID。无新表、无升级 | `library_folders.py`、`api/library.py` | 原有数据沿现有顺序；`GET /api/library` 的 `folders` 已按此排序，前端按数组筛同级即得顺序 |
| 单一写入协议 `POST /api/folders/{id}/order`｛parent_id, before_id, expected_parent, expected_order｝：父级与同级位置同一事务；`expected_*` 与当前不符 409 零写入；位置未变返回 `changed:false` 零写入；自身／后代作父级 400；同名 409 | `library_folders.move`、`api/library.py` | 同级重排与跨父级共用同一函数 |
| 菜单“上级文件夹”改父级（`PATCH /api/folders/{id}`）改为调用同一 `move`（落在新父级末尾），不另留一套换父级逻辑 | `reader_features.update_folder` | — |
| 同父级同名（忽略大小写）在新建、改名、换父级、拖动中一律 409（此前后端未校验）；新建文件夹追加在同级末尾（先固化同级现有顺序再追加，不改变既有显示）；删文件夹时子夹升顶层并追加在顶层末尾 | `library_folders.py` | MCP 同名创建会被拒，已改 `test_mcp_writes.py` 里一处依赖同名的测试 |
| 前端落点数学：行高上 25%＝之前、中 50%＝移入作最后子夹、下 25%＝之后；“之后”取同级中紧随 A 的位置（A 及其展开后代整体之后）；自身／后代禁止；位置不变为 no-op；顶层目标＝顶层末尾 | `sidebarOrderModel.js` | 与论文插入共用 `sidebarOrderModel.js`，不另建模块 |
| 视觉：沿用 `--insert-line` 绿线与加号（`.folder-insert-line`，缩进到目标同级，after 线画在整棵展开子树及其论文行之后）；中部“移入 A”描边沿用 `drop-target`；仅有效中部目标 600 ms 悬停展开，离开中部取消；论文行／分区对文件夹拖动不接受落点 | `FolderTree.jsx`、`folder-actions.css` | 悬停／展开不写入，结束拖动按原机制还原临时展开 |
| 提交：同父级重排松手即保存，无确认；父级变化弹确认，显示原／新完整路径与目标位置，确认后一次写入；409 提示并重新加载；取消／失败保持原结构。删除旧 `folderDropState` | `FolderMoveConfirm.jsx`、`folderDragModel.js` | — |
| 键盘替代：文件夹“整理”对话框增加“同级上移／下移”，上级下拉改为完整路径并排除自身后代 | `LibraryTools.jsx` | 同一写入协议 |

## 验证与证据

| 命令／操作 | 结果 |
|---|---|
| `tests/test_folder_order.py`（8 项：新建追加、同级重排与 no-op 零写入、跨父级父级＋顺序同写、自身／后代 400 零写入、同名 409（新建／拖动／改名／菜单）、陈旧同级与父级 409 零写入、菜单换父级与删夹升顶层追加、备份恢复往返）＋既有 `test_sidebar_order.py`／`test_readpaper_folders.py` | PASS |
| `tests/folder-drag-model.test.mjs`（25/50/25 分区、自身／后代禁止、之前／之后／移入目标、同级重排非 no-op 与原位 no-op、绿线、移动摘要） | PASS |
| 全量 `cd app && .venv/bin/python scripts/run_qa.py full` | 首次 FAIL：`test_mcp_writes` 用同名在另一连接再建文件夹，被新同名规则拒绝，已改为不同名；复跑 PASS（`20261119-150334-145412-full`，证据 `archive/qa/runs/`） |
| 真实指针拖动（上／中／下缘、展开 A 之后、首尾与空目录、跨父级、顶层、深层、600 ms 展开、边缘滚动、深色、触控板、窄栏、键盘替代）、拖动中数据变化 | **NOT_RUN**（按要求不跑浏览器） |

## 数据、备份与恢复

未访问 `app/data` 或 8421。**无需升级脚本**：`folder_order` 已存在，旧库中无行的文件夹按名称顺序显示（即现有顺序），用户首次排序／新建时才写行。备份整库含该表，恢复白名单本已含 `folder_order`；往返测试通过。

## 限制与下一步

- “顶层”目标只能放到顶层末尾；顶层其他位置、同级首尾由对应行的上／下缘与键盘上移／下移到达，未另做独立首尾落点区，QA 需判断是否满足“首尾含空目录可达”。
- 空目录可经中部“移入”到达；真实指针、视觉与 600 ms 展开均未浏览器验证。
- 菜单换父级落在新父级末尾，不提供位置选择。
- 同名规则新增后，既有库若本就有同父级同名文件夹，不会被迁移或改名，只在新建／改名／移动时拒绝新的冲突。

## 集成与部署（2026-11-19，集成者 Claude）

- 与扩展多文件夹选择（ENG-006，r5–r7）一起合并；全量回归 `20261119-150513-250834-full` PASS（807 Python／553 JS／MCP）。部署前确认正式库 47 个文件夹无同父同名项，新增的同名拒绝规则不影响现有数据。
- 部署 8421（后端有改动，已重启）：库备份、设置、旧 dist 与前后指纹在 `archive/engineering/ENG-20261119-010/deploy-20261119/`。所有表指纹与设置文件不变，无新表；JS `index-BhCveX8D.js` 与磁盘一致。无数据操作。
- 未做：真实指针拖动、600 ms 展开、边缘滚动、深色/触控/窄栏验证；扩展新弹窗真实浏览器验证；独立 QA。

<a id="receipt-r20"></a>
## MSG-20261119-ENG-023 接收回执与结果：r20 移除文件夹拖动提示条（回复 MSG-20261119-PM-025）

- 接收 HOF-20261118-007 r20。`FolderTree.jsx`：文件夹拖动时，同级前/后（`fslotHint`）以及移入/无效（`hint`，以 `folder:true` 区分文件夹拖动）均不再渲染可见深色 `drop-hint` 条，改为视觉隐藏的 `folder-slot-status`（role=status，读屏仍读“放在 X 前/移入 X/不能放到这里”）。可见反馈只剩绿色插入线、移入的蓝色描边和无效的红色虚线描边；论文拖入文件夹的提示不变（不在本轮范围）。排序/确认规则未改。
- 测试：`tests/folder-drag-model.test.mjs` 新增断言；全量回归 `20261119-180206-767416-full` PASS；拖动实测 NOT_RUN。
- 部署：与 ENG-20261119-013 同批前端上线 8421。
