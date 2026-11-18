# ENG-20261117-004：简化设置导航名称

- 日期与时区：2026-11-17，America/New_York。
- 维护人／角色：本聊天的 Codex。
- 来源：用户指出侧栏 `Settings & backup` 中 `& backup` 多余。
- 范围：侧栏名称和对应使用说明；关联设置/备份入口 `PD-NET-003`、`PD-DAT-001`，用户指示将导航简称“设置”。
- 版本：混合工作区；修改前 HEAD 和文件指纹见 [before-manifest.json](../../archive/engineering/ENG-20261117-004/before-manifest.json)，修改前片段保存在同目录 `before/`。未创建 Git 提交。
- 状态：文案修改、说明更新和生产构建完成。

## 实际实施

| 本人修改 | 文件 | 范围 |
|---|---|---|
| 导航使用“设置” | [main.jsx](../../app/web/src/main.jsx) | 仅替换侧栏文字；页面内数据与备份区域、导出及恢复功能保留 |
| 英文映射改为 `Settings` | [en.json](../../app/web/src/locales/en.json) | 同步替换翻译键和值 |
| 两处导航路径改称“设置” | [USAGE.md](../USAGE.md) | 避免操作说明继续引用旧名称 |
| 登记本次工作 | 本记录与 [工程索引](README.md) | 不认领共享文件中其他修改 |

## 验证与证据

- `npm --prefix app run build`：退出码 0，构建通过，保留构建大小提示；[build.log](../../archive/engineering/ENG-20261117-004/build.log)。已生成本机 `dist/`，重新加载页面使用新文案。
- 检查中文导航、英文 JSON、备份区域和 `/api/backup` 入口仍存在：[verification.json](../../archive/engineering/ENG-20261117-004/verification.json)。同目录保存本轮前后差异及源码指纹。
- 本次是低影响文案修改，未新增测试、未运行全量回归或浏览器目视；限定修改文件的 `git diff --check` 通过。

## 数据、恢复与限制

未访问正式数据库、PDF、设置密钥或远程服务；无需个人数据恢复。回退时只撤回导航文案、语言字典键值及说明中的相应替换，再重建前端；保护其他聊天的并行改动。原始证据位于本机忽略目录，不随 Git 保存。

## 追加记录

- 2026-11-17：按用户反馈完成导航简化，备份继续作为设置页内功能。
