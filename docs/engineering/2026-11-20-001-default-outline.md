# ENG-20261120-001：阅读器默认展开目录

- 用户明确选择首次打开PDF时默认展开左侧目录；架构师兼任开发，关联 PD-RDR-002。
- `readerPanelLayout.js` 首次及无有效偏好时默认展开目录，已有每篇已保存的开关和标签不变；同步需求与使用手册。未更改论文及笔记资料。
- 验证：`node --test app/tests/reader-panel-layout.test.mjs` 23 项通过，包含首次展开、已有收起选择及不完整偏好；`npm --prefix app run build` 通过并更新本机 `app/dist`。旧标签需刷新后生效；未实测浏览器或独立 QA。
- 身份：共享工作区未提交，源码 SHA-256 `3532f2872acb6f21edfba6985665f9c38ce964839832357cd051d8fbe64d6f57`，构建 index `a126ff1376091ae156e2e826d6f7940aa5702b2d45aa82d452557fdb2c599d3c`。未操作正式资料或备份；回退需保留其他共享工作区修改并重新构建。

## 2026-11-20 补充：左右栏均默认展开

- 用户明确要求首次打开时左右侧栏都展开；默认左侧目录、右侧笔记，保留各篇已保存的开关与标签。过窄窗口仍按现有抽屉规则，同一时刻不一定两侧同时可见。同步PD-RDR-002和阅读手册。
- `node --test app/tests/reader-panel-layout.test.mjs` 23项通过，覆盖首次展开、保存的收起状态、不完整设置及布局边界；隔离输出 `npm --prefix app run build -- --outDir /private/tmp/paperdesk-both-sidebars-build` 成功。当前共享工作区有并行附件功能修改，本次没有将混合前端构建部署到正式服务；浏览器交互与独立QA未执行。
- 工作区混合未提交，`readerPanelLayout.js` SHA-256 `5235681ce3b2fe473890cdbe581d70a3f515ea4486e956ec8dffc9fb3af03ad0`，测试文件 `c23d0b41277ddc2def7a3e4bfc3c862276d4eaf22e5d515949203b2d468c321f`；未操作正式资料。回退时只撤销本次默认值及对应说明，不覆盖其他未提交改动。
