# ENG-20261120-007：设置导航顺序

- 用户请求调整设置顺序；架构师兼任开发。按相关设置相邻排列：通用、翻译、词典、AI模型、AI连接、浏览器扩展、数据与备份；关联 PD-GEN-009。
- 修改 `settingsPagesModel.js` 顺序及中英文测试；路由、名称、设置值、草稿和权限不变。产品需求同步原位修改。
- `node --test app/tests/settings-pages.test.mjs` 12项通过；输出至 `/private/tmp/paperdesk-settings-order-build` 的前端构建通过。共享工作区有并行附件修改，本次不部署混合构建；未进行浏览器或独立QA。
- 共享工作区未提交；`settingsPagesModel.js` SHA-256 `e638457c9d4deb99250c36cf89c9fc4f399b797b3595040553fa0f7e69ac6ff3`。未操作正式数据。回退只还原顺序及对应断言与需求，不覆盖并行改动。
