# ENG-20261119-008：侧栏论文拖动插入排序与右键菜单

- 日期与时区：2026-11-19，America/New_York。
- 维护人／角色：开发工程师（ENG），Claude 开发子聊天，worktree 分支 `worktree-agent-ab764b372638106a4`（起点 `7f2b61f`）。本记录只含开发自测，不是独立 QA。
- 任务来源：用户要求实现；[HOF-20261118-007 r14／r15](../product/2026-11-18-004-library-direct-actions.md)（MSG-20261119-PM-009、MSG-20261119-PM-010；该交接文件在本 worktree 基线中尚未提交，按主 checkout 工作区读取）。需求 PD-FLD-007、PD-FLD-008，关联 PD-FLD-005、PD-LIB-013、PD-LIB-004、PD-RDR-001。
- 通信入口：固定 `docs/COMMUNICATION.md`；本人未改 COMMUNICATION、FEATURE_STATUS、PRODUCT_PROMPT、工程索引及使用说明。
- 版本身份：`10c5d6b`（后端）、`9c4deca`（前端与测试）及本记录提交；QA 运行 ID `20261119-145410-185631-full`。

## 实际实施

| 改动与原因 | 文件 | 数据／行为结果 |
|---|---|---|
| 新表 `sidebar_order(scope, paper_id, position)`，`scope` 为文件夹 ID，空串＝未分类独立顺序；只存用户排过的列表。显示顺序＝有位置者按位置，其余成员按原显示顺序（更新时间倒序）追加。因此从未手动放置的列表保持现有顺序，新增／移入论文默认追加 | `app/backend/sidebar_order.py`（新）、`library_folders.py` | 加性建表（`CREATE TABLE IF NOT EXISTS`，随 `library_folders.migrate`），不改任何既有数据，因此**无需一次性升级函数／恢复点／ledger 行** |
| 一次写入：`POST /api/sidebar-order`｛scope, paper_ids, before_id, expected_order, move｝。`expected_order` 是客户端所见该列表顺序，与服务端当前顺序不同即 409“列表已变化”并零写入（CAS，不静默插错）。`move=false` 只重排、不动归属；`move=true` 在同一 `BEGIN IMMEDIATE` 事务内按 FLD-005 替换归属（目标成为唯一归属，未分类＝清空）并写插入顺序。结果与原顺序相同且归属不变时返回 `changed:false`，不写库 | `app/backend/sidebar_order.py`、`app/backend/api/library.py` | 同列表重排保留来源相对顺序；多归属论文在各夹顺序独立 |
| 论文离开某列表时清除其在该列表的位置（`replace`）；删文件夹清该范围；删论文随外键级联 | `library_folders.py`、`api/library.py` | 回到某夹的论文追加在末尾，不复用旧位置 |
| `GET /api/library` 增加 `sidebar_order`（每个非空范围的当前显示顺序） | `api/library.py` | 前端按此显示，也作为 `expected_order` |
| 备份：整库 SQLite 在线备份已含新表；恢复合并白名单加入 `sidebar_order` | `api/settings.py` | 往返测试通过；旧备份无此表则按旧顺序 |
| 前端 FLD-007：左树论文行上半＝之前、下半＝之后；首项前／末项后零高度命中区、空列表落点；唯一绿色细线＋末端小加号（伪元素，不占高度、不整行高亮，`--insert-line` 浅色 #2f9d62／深色 #4bbf80）；无效或原位显示禁止态且无绿线；悬停提示“调整 N 篇的顺序”／“移动 N 篇到 X，插在此处”；文件夹行仍是 FLD-005 移动；跨范围拖入沿用 FLD-005 确认并带插入位置同请求提交；409 时提示并重新加载；拖拽会话冻结来源顺序（`beginPaperDrag` 新增可选 `sourceOrder`）；空文件夹被悬停时也会自动展开以露出空列表落点；Esc／窗口外沿原生 dragend，零写入 | `FolderTree.jsx`、`sidebarOrderModel.js`（新，纯函数）、`folderDragModel.js`、`FolderMoveConfirm.jsx`（`requestMove` 增加 `placement`）、`folder-actions.css`、`library-sidebar.css` | 主表排序不变 |
| 前端 FLD-008：论文行右键、Shift+F10／菜单键、可聚焦“更多”按钮（触屏常显）打开菜单：在新标签页打开／复制论文链接／重命名／移动到…／（有此处归属）从此文件夹移出／分隔／删除文献；显示完整标题；只作用该篇，不改主表勾选。移动到＝可搜索文件夹树（箭头只展开、点名称选择、未分类为目标、同名显示完整路径、当前位置禁用、无文件夹时提示并给创建入口），选择后用既有 FLD-005 确认；重命名＝侧栏原位 `InlineField`（新增 `startEditing`／`onFinish`），走既有 PD-LIB-004 校验／冲突，只改题名；移出＝`PATCH folder_ids`＋`expected_fields` 只去掉本夹归属，最后一个回未分类；删除＝既有 `pendingDelete` 永久删除确认。键盘：上下／Home／End、右开子菜单、左关、Enter 执行、Esc 关闭并回到论文行；边缘翻转并限制在视口内。文件夹行右键仍是文件夹菜单；左键仍新标签打开 | `PaperContextMenu.jsx`（新）、`paperMenuModel.js`（新，纯函数）、`paper-menu.css`（新）、`InlineEdit.jsx`、`FolderTree.jsx` | — |
| AppShell 仅一行接线：给 `FolderTree` 传 `order`、`onSaveFields`、`onDelete`、`onCreateFolder`；未触碰窄图标栏／导航 | `app/web/src/app/AppShell.jsx` | — |
| 英文文案 20 条 | `shared/locales/en.json` | — |

## 验证与证据

| 命令／操作 | 环境 | 结果 | 证据 |
|---|---|---|---|
| `tests/test_sidebar_order.py`（13项：保持原顺序、同列表一次写入且不改归属、原位零写入、陈旧顺序 409 零写入、新增追加、多选保相对顺序、跨夹移动归属＋顺序同事务、陈旧移动两者皆不变、未分类独立顺序与离开遗忘位置、多归属独立顺序、删文件夹／论文清位置、备份恢复往返、非法请求） | 临时库 | PASS | pytest 输出 |
| `tests/sidebar-order-menu.test.mjs`（13项：上下半行、首／末／空列表、原位 no-op、多选相对顺序、跨列表插入、绿线位置、拖拽会话来源顺序、菜单项随未分类／单／多归属、移出语义、目标未变化禁用、文件夹树搜索与同名路径、菜单翻转与约束、方向键） | Node | PASS | node --test |
| `vite build`（输出到临时目录） | 本机 | PASS | 构建成功 |
| 全量 `cd app && .venv/bin/python scripts/run_qa.py full` | 临时库、隔离副本 | PASS（`20261119-145410-185631-full`） | `archive/qa/runs/` |
| 真实指针拖动（1／多篇到首、中、末、空夹、未分类，绿线与加号位置、深色）、右键／键盘菜单、边缘翻转、窄栏、触屏更多按钮、中英文、拖动中途排序变化／目标删除 | 浏览器 | **NOT_RUN**（按用户要求不跑浏览器／headless） | — |

## 数据、备份与恢复

未访问 `app/data` 或 8421。**无需升级脚本**：`sidebar_order` 由 `library_folders.migrate` 在启动时 `CREATE TABLE IF NOT EXISTS` 创建，空表，不改既有论文／归属，因此没有一次性升级函数、恢复点或 ledger 行。集成者部署时只需正常重启（按既有部署备份步骤）。回退：还原本人提交；多出的空表／已排顺序表不影响旧代码，删除该表只会让各列表回到原显示顺序，不影响论文、归属或笔记。

## 限制与下一步

- 真实指针拖动、键盘／右键菜单、触屏与深色模式未经浏览器验证（NOT_RUN），需 QA 在真实浏览器核对绿线／加号视觉、折叠夹悬停展开、边缘滚动及拖动中数据变化。
- 同一论文在多个文件夹内右键菜单以“该行所属列表”为准；“移出”只作用于该列表。
- 前端 `expected_order` 为整列顺序（任何成员变化即提示“列表已变化”），偏严格；若 PM 觉得过敏可改为只比较涉及位置的邻接。
- 来源顺序：树内拖动用该列表顺序；主表／卡片拖入时用库的默认顺序（拖动开始时可见页不可得），跨页未显示者按稳定 ID 追加。
- “复制论文链接”失败提示依赖浏览器剪贴板权限；新标签页由合成链接点击打开，浏览器拦截时无法检测，仍可用“复制论文链接”。
- 其他入口（导入、MCP、扩展）新增或移入论文不写位置，按“追加”规则自然排到末尾。

## 协作与交接

- 本次接收：HOF-20261118-007 r14（FLD-007）与 r15（FLD-008）。
- MSG-20261119-ENG-012（回复 MSG-20261119-PM-009，r14 回执与结果）：未发送，仅共享文件落盘。已实现并开发自测 FLD-007（见上两节）；无结构升级；QA 运行 ID `20261119-145410-185631-full`；NOT_RUN：真实指针拖动、深色与滚动边缘、浏览器内一切验证。待 QA。
- MSG-20261119-ENG-013（回复 MSG-20261119-PM-010，r15 回执与结果）：未发送，仅共享文件落盘。已实现并开发自测 FLD-008 的菜单模型、键盘行为与写入路径（移出／移动／重命名／删除均复用既有端点与确认）；NOT_RUN：右键与键盘在真实浏览器、触屏更多按钮、靠边翻转的视觉验证、同名目录与无 PDF 论文的界面操作。待 QA。
- 交产品经理：无需新取舍；上节“expected_order 偏严格”可确认。
- 交测试工程师：入口为左树论文行及其菜单、`POST /api/sidebar-order`；固定身份为提交 `10c5d6b`、`9c4deca` 及 QA 运行 ID；相邻回归含 FLD-005 拖入确认、文件夹删除、备份恢复。

## QA 运行

运行 ID `20261119-145410-185631-full`（提交 `9c4deca` 源码）：PASS；assets、build、python 796 passed、JS 全部通过、mcp 通过。报告 `archive/qa/runs/20261119-145410-185631-full/RESULT.md`（本机忽略目录）。

## 集成与部署（2026-11-19，集成者 Claude）

- 合并 `73efbf3`、`ea3048c`、`f90586a`，与手势缩放（ENG-007）、扩展弹窗/站点（ENG-006）、r16 发现图标一起集成；全量回归 `20261119-145534-722206-full` PASS（796 Python／543 JS／MCP）。
- 部署 8421（后端有新表，已重启）：部署前备份库与设置、旧 dist、前后指纹在 `archive/engineering/ENG-20261119-008/deploy-20261119/`。原 28+3 表指纹不变，新增空表 `sidebar_order`，设置文件逐字节相同；`/api/library` 响应新增 `sidebar_order` 键（各列表当前显示顺序，未落盘），`/` 因资源哈希变化。JS `index-ByfS8kFj.js` 与磁盘一致。无需一次性升级，无正式库数据操作。
- 未做：真实指针拖动、右键/键盘菜单浏览器验证、独立 QA；手势缩放真机验收；扩展新弹窗真实浏览器验证与逐站验证（见各记录）。

<a id="receipt-r18-r19"></a>
## MSG-20261119-ENG-019 接收回执与结果：r18 精简右键菜单、r19 去掉重排提示条（回复 MSG-20261119-PM-020、MSG-20261119-PM-021）

- 提交 `cdbc442`：r18 删除论文右键菜单顶部的标题行，主菜单固定 220 CSS px（视口窄时 `max-width: 100vw-16px`），菜单仍以论文标题作无障碍名称，确认对话框保留完整标题；r19 论文拖动的“调整 N 篇顺序/移动 N 篇到…”文字条改为只对读屏可见的状态文本，不占位，保留绿色插入线和加号。文件夹行的“移入”提示不变。
- 测试：侧栏相关 37 项 JS 测试通过；未跑浏览器（小视口、200%、移动子菜单与真实拖动 NOT_RUN）。随下一次部署上线。

<a id="receipt-r21-r22"></a>
## MSG-20261119-ENG-027 接收回执与结果：r21 文件夹紧凑菜单与同级排序、r22 移动子菜单悬停（回复 MSG-20261119-PM-034/035）

- 子代理实施、本人合入（`e0a5c16`，en.json 冲突按键并集解决，无重复键）。
- r22：论文右键菜单“移动到…”悬停即展开文件夹子菜单（悬停不夺焦点）；单击、→、Enter 展开并聚焦搜索框；移到其他项 250 ms 后收起，进入子菜单取消收起。
- r21：文件夹右键／Shift+F10／菜单键／行内“更多”打开紧凑菜单（无标题、最小 150 px）：重命名、移动到…、移到顶部、上移、下移、移到底部、分隔、删除文件夹。首项禁用顶部/上移，末项禁用下移/底部，独子四项全禁；排序一次请求带预期同级顺序，复用拖动路径，防重复提交，409 时重载并提示“文件夹已变化，已重新加载，请重试”（拖动路径同用此文案）。重命名在树内就地编辑（Enter/失焦保存、Esc 取消，服务端同名规则不变）；移动到…子菜单含“顶层”及排除自身与后代的树，当前父级标“当前位置”不可选，经既有确认显示新旧路径；删除只走既有删除确认，删当前查看的文件夹则回文献库。复用 `/api/folders/{id}/order` 与 `PATCH /api/folders/{id}`，无后端改动。
- 请 PM 决定：工具栏“整理文件夹”对话框保留，内有自身上下移按钮，同级排序现有两处入口。
- 测试：相关单测 57 通过；全量 `20261119-182500-101611-full` PASS；悬停时序、菜单尺寸与边缘翻转实测 NOT_RUN。部署：2026-11-19 前端上线 8421（未重启），服务资源 `index-D39tSD39.js` 与构建一致；数据库各表及 settings.json 前后一致；证据与旧 dist 在 `archive/engineering/ENG-20261119-014/deploy-20261119/`。

## 2026-11-19 正式库一次性文件夹排序（用户直接要求）

- 用户按截图要求把 44 个顶层文件夹改为指定顺序（Agent、MIRROR、Spatial Omics … Multiplex、Benchmark），一次性、无新功能。
- 操作：先 SQLite 在线备份到 `archive/engineering/folder-reorder-20261119/library-before.sqlite3`；单事务对 44 个顶层文件夹写 `folder_order(folder_id, sort_order 0–43)`（与拖动排序同一表与写法）。核对：名称集合与截图完全一致（44 个，无重名/遗漏），写后读回顺序与截图一致，8421 `/api/library` 返回新顺序。子文件夹、论文归属、其他表未改。
- 恢复：停服务后用上述备份替换 `app/data/library.sqlite3`，或仅将备份中的 `folder_order` 行写回。
