# ENG-20261124-029：布局本地化与当前页修复

- 日期与时区：2026-11-24，America/New_York。
- 角色：本聊天架构师兼任开发／内部子任务，开发自测不冒称独立QA。
- 来源：用户明确要求“按评估方案开始开发，做好测试和工作记录，完成后交QA复测”；[ENG-023评估](2026-11-24-023-qa-r3-repair-assessment.md)、PM-002/r3、HOF-007/r3。
- 本次范围：U01/U02/U05/U06/U09/U10及S06；密度、错误状态、几何／页码与可达性。
- 固定通信入口：`docs/COMMUNICATION.md`（角色通信入口），本记录文件名与编号保持一致。
- 当前状态：本责任范围源码已实施；首批92项定向开发自测通过。按MSG-ENG-028统一25%缩放下限、MSG-ENG-030真实GUI发现补末端例外及阅读器24px标题热区后，终端／边界相关47项通过；扩大105项合跑为104 PASS／1 FAIL（并行下载组件替换后旧出口源码断言待责任代理更新），0 SKIP。共享文件已由根代理接线，最终构建GUI几何与固定候选独立QA未验；与评估阶段区别记录。
- 授权边界：本机源码、隔离合成测试及工作记录；不操作正式库／真实提供方、不部署或Git推送。完成固定候选后交QA复测，实际消息仍按AGENTS最终正文批准规则。
- 版本身份：混合共享工作区，起点及源码指纹见 `archive/engineering/ENG-20261124-024/before-source.json`；既有ENG-019～022许可证／词典与其他聊天改动保留原归属。

## 实施计划

遵照ENG-023共同模型与复测门槛逐项实施；不降级原P0，不新建兼容入口，不丢用户成果。B1–B3为本轮修复；B4使用既有树图候选交独立QA，B5按评估仍为后续独立能力批，不伪称本轮已完成。

## 实际实施

本责任代理实际修改如下；不把其他代理、既有许可证／词典差异记为本人成果。

| 需求 | 本人实现及边界 |
|---|---|
| U01 | `app/web/src/notes/notes-review.css`把卡片及引用块的紧凑规则限定到`.note-card.review-note-card`。卡片四边12px；引用保留原字号，以组件margin／padding压过后置通用规则，避免只修卡片后仍遗留引用17px下外距和8px上下内距。未删来源／内容、未缩字号或统一硬高。最终computed和短例≤140px／首屏多1条由统一构建实测。 |
| U02 | `library/Discover.jsx`及新`discoverSearchState.js`、`discover.css`区分idle、准备预览、预览、检索中、成功、有意成功空、失败。失败主区保留原提交查询、原因和“重试（先预览）”，不随通知关闭而消失；新查询清除旧结果，已有成功结果不混入新失败。请求代隔离旧预览／旧结果／旧错误及卸载后的返回；每个预览只允许一次Send，重试重新准备预览而不复用token或自动外发。 |
| U05 | `library/inline-edit.css`仅让非编辑态题名组按题名块中心对齐，移除铅笔负3px补偿；输入态原布局保留。24px热区、12px图形、4px间距原值保留，未把要点计入对齐基准。 |
| U06 | `library/paper-card.css`内部网格改为内容`1fr`、操作`auto`，footer贴底；由自然内容决定行高，同排卡片沿外层grid拉伸，无固定高度／删除字段。实际桌面混合内容与换行边界仍须量测，窄窗单列不算桌面验收。 |
| U09 | `viewer/PdfViewerController.js`增加独立`visiblePage()`，用滚动容器内容区与真实页表面交集面积决定显示页；相等面积保持较上页，零面积不伪造页。二分跳过视口上方占位页，仅测交集页。新`visiblePage.js`保存纯几何规则；`onPage`改用显示页，`position()`和`paperdeskposition`原阅读线坐标保持，未滚动视口来修正显示。 |
| U10 | `reader/ReadingControls.jsx`在Enter直接校验而不强制blur，非法输入恢复原页且可继续编辑；Esc还清除错误。错误继续经实际普通`tr`查键；校验模型未撤销／放宽。页脚和缺失字典项交根代理在共享文件落地，见下文。 |
| U09／PD-RDR-008续改 | 根代理登记MSG-20261124-ENG-028并明确最新当前页验收优先，将旧缩放下限统一25%而非保留双范围。本代理把`GestureZoom.GESTURE_MIN_ZOOM`、`ReadingControls`默认下限改25，根代理单独更新`ReaderPage.changeZoom`；本代理只原位改唯一`PRODUCT_PROMPT.md`的PD-RDR-008操作和手势两条40→25，同步当前`docs/manual/reading.md`范围。上下限保持25–400%，未增加别名／兼容分支。 |
| U09／U05真实GUI续改 | MSG-20261124-ENG-030：根代理IAB1280×720、45页25%真实页面滚底后44／45，scrollTop11322／scrollHeight11907／clientHeight585，等面积上页覆盖了末端状态，原证据`archive/engineering/ENG-20261124-024/gui/page45-25pct.json`。本代理在纯面积规则增加显式末端输入：距实际滚底≤1 CSSpx且最后页表面双轴完整可见时优先最后页；普通等面积仍取上页，部分末页／横向裁切不触发。controller只供滚底信息，未改锚点／滚动。根同时测到阅读器标题热区28px，本代理替换唯一旧28px规则为阅读器作用域24×24及min24，保持题名和按钮中心。修后真实GUI由根重建再验。 |
| S06（共享贡献） | 根代理负责`ReaderPage.jsx`及`AiSelectionChip`：本代理提供的要求是清当前草稿选区／segments／待确认范围并聚焦问题框，保留问题、附图与历史，不发送请求。本代理未修改这些共享源码，不将其记作本人编码成果；真实Tab／Enter／Space及焦点由根GUI核对。 |

共享字典及页脚调用建议保存在`archive/engineering/ENG-20261124-029/shared-labels.json`；根代理已合入实际`en.json`后，本代理直接调用实际`tr`的3项回归通过。没有改全局`style.css`、backend、ReaderPage、翻译结果／历史模块、AI回答模块或Git状态。

MSG-20261124-ENG-032续改仅补翻译：接收ENG-025的`archive/engineering/ENG-20261124-025/locale-missing.json`，57个空值全部译为自然英文，按既有语义区分设置、凭据绑定、来源身份、清单／校验及显式删除恢复，未变更功能。输出`archive/engineering/ENG-20261124-029/shared-data-labels.json`为可合并的普通字典对象，仍由根代理合入共享`en.json`；本代理不并改字典。额外扫描当前`settings/portable.py`、`settings/restore.py`及其`storage/portable_database.py`、`storage/library_identity.py`、`notes/deletion_ledger.py`中文常量，补发现的“恢复被中断，启动时已回到恢复前状态”1项，共58项。其余动态片段逐项对应既有`apiErrorMessage`完整模板，不为片段重复加键。

## 验证与证据

原QA003短笔记指标、QA004几何和QA006末45页链只读核对；未操作原库。新测试使用合成请求和PDF.js边界替身，真实执行本次状态机／controller实现，不调用Crossref、模型或其他远程提供方。

开发自测命令（仓库根目录）：

```sh
node --test app/tests/web/discover-search-state.test.mjs app/tests/web/viewer-visible-page.test.mjs app/tests/web/viewer-controller.test.mjs app/tests/web/edit-and-input-models.test.mjs app/tests/web/ui-page-localization.test.mjs app/tests/web/library-settings-simplicity.test.mjs app/tests/web/simplicity-batch4.test.mjs app/tests/web/simplicity-density.test.mjs app/tests/web/library-object-controls.test.mjs app/tests/web/reader-tidy.test.mjs app/tests/web/reader-view-rotation.test.mjs app/tests/web/gesture-zoom.test.mjs
```

首批实际结果：**92 PASS、0 FAIL、0 SKIP**。追加缩放边界后单跑`gesture-zoom.test.mjs`、`viewer-controller.test.mjs`及`reader-tidy.test.mjs`为**41 PASS、0 FAIL、0 SKIP**，日志`archive/engineering/ENG-20261124-029/zoom-boundary-tests.log`。再补真实GUI末端缺陷后，含`viewer-visible-page.test.mjs`的终端组为**47 PASS、0 FAIL、0 SKIP**，日志`terminal-page-tests.log`。上述扩大合跑最新**105项／104 PASS／1 FAIL／0 SKIP**，最新完整日志`archive/engineering/ENG-20261124-029/targeted-tests.log`：失败是`simplicity-batch4`的A35旧源码断言仍要求`<a href="/api/backup">`，并行出口开发已把`DataSettings`改为统一`DownloadLink`；已交根代理／出口责任方保留同行行为意义后更新断言，本代理未擅改出口断言或宣称全绿。开发自测，非独立QA，也未称全产品验收。

- Discover新增5项行为回归：本地预览与Send请求次数／重复点击、连续503及离线错误／通知生命周期分离、已有结果后新失败、查询改动后的预览／结果／错误竞态、卸载与效果重挂隔离。没有以源码正则代替这些行为。
- 几何新增4项回归：末45页胜过上一页薄片、混合页宽与横向裁切按实际面积、相同面积上页／零面积、25–400%和四种旋转表面矩阵。它们核规则，不等同真实浏览器缩放／旋转全链。
- 实际controller追加1项集成回归：45页合成文档末页显示45，阅读线仍为44且fraction不变，`paperdeskposition`仍报告原锚点、scrollTop未被改动；随后跳页仍保留目标恢复锚点。已有加载、替换、缩放、旋转、搜索及意图用例保留通过。
- 实际普通`tr`新增3项回归：空／非整数／0／越界拒绝与错误中英切换、首末页合法；页脚实际键及调用空白保留；模板分支及未知文字原样保留。未全库盲trim或翻译用户资料。
- 缩放续改：实际controller原锚点用例追加25%和35%；手势下限夹取、从25%放大再缩回及反向无残余继续使用原手势用例；实际`ReadingControls`静态输出新增默认25%缩小禁用、35%可缩小、400%放大禁用以及末45页Next禁用。它们不冒充真实鼠标／触摸板或GUI。
- 末端续改新增2项：纯规则区分正常面积相等、末端完整末页、末端部分末页／横向裁切／缺失末页；实际controller合成45页、25%与585px视口，距底5px时上页44，真正到底后连续3次稳定回调45，恢复锚点仍43且fraction／scrollTop完全不变。真实浏览器首次失败已保留，没有修改旧断言把锚点改成45来掩盖它。
- 备份译文续改只作文件和覆盖验证，未加镜像实现的测试：57／57来源键覆盖；58唯一键、58非空英文值；新发现静态1项纳入后0其他静态漏键；动态片段完整模板已存在。原始输入和输出SHA、扫描文件／行／模板证据见`shared-data-labels-audit.json`。实际合并字典及最终浏览器备份／恢复异常英文显示由根代理统一验证，不能把候选标签JSON检查称成页面通过。
- 原Discover旧实现耦合断言从`searched&&!rows.length`改成只有`success-empty`分支可展示无匹配，补失败alert分支存在；相关52项既有用例通过。CSS字符串匹配仍只是保护，不能充当computed样式或几何证据。

本人18个源码／测试／手册文件的当时SHA-256及共享需求正文整文件当时身份见`archive/engineering/ENG-20261124-029/owned-source-sha256.json`，本人差异存`owned-changes.patch`；共享需求只纳入PD-RDR-008本人两条改动，单独保存在`zoom-product-clauses.patch`，不把该文件其他并行差异计本人。共享根集成后以ENG-024最终候选身份为准，本档不冒认当前全工作区为本人产物。原52项单跑及本地化3项日志亦保留；合跑实际结果以上文最新105项为准。

## 数据、备份与恢复

未操作正式资料、数据库、备份包或执行数据升级。本范围无数据模型变更。回退时先核本人SHA及根集成后的变化，再按`owned-changes.patch`逐片反向恢复／移除本人新文件，保留并行修改；不reset共享工作区。回退证据是隔离本人补丁及起点指纹，未实际在共享区反向应用。Git与个人库备份分开。

## 限制与下一步

根代理待在最终统一构建核对：U01四边12px／原43字符短卡≤140／同视口首屏多1完整卡；U05单／双行中英、含要点与列宽／390px的24px按钮中心差≤1；U06桌面同排混合内容footer差≤1并保留动作；U02关闭通知仍主区失败、重试再预览和390px中英；U09原45页输入末页／滚底显示45且Next禁，视口不挪、混页／缩放／旋转／重开；U10真实非法输入焦点和原页脚；S06真实Tab／Enter／Space、不发送并保留问题。

浏览器GUI、真实Chrome、原45页完整矩阵、真实网络／提供方、真实读屏均由本子任务标**NOT_RUN**，不能从合成模型用例继承PASS。无8421、真实外发、部署或推送。根代理完成共同身份后交QA复测，独立结论仍由QA出具。

规格取舍现已落地：先记录U09新25–400%验收与旧PD-RDR-008的40–400%冲突；根代理随后以MSG-ENG-028明确按最新同任务验收统一25%，本代理已同步当前控件／手势／需求与手册，根代理负责ReaderPage接线。真实25% GUI及硬件依然NOT_RUN，不将纯几何／边界自测当作真实设备通过。产品需求仍只维护唯一正文。
