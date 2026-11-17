# PaperDesk

本地优先的论文阅读与笔记网站。默认仅运行于 `http://127.0.0.1:8421`。

## 日常入口

- 双击根目录的 `启动PaperDesk.command`、`停止PaperDesk.command` 或 `测试PaperDesk.command`。
- 命令行：`cd app` 后执行 `python3 run.py start`、`python3 run.py status` 或 `python3 run.py stop`。
- 新环境安装：进入 `app/` 执行 `./setup.command`（需要 Python、Node.js 和 npm）；依赖与前端资源在本机生成。
- 自动冒烟：在 `app/` 执行 `python3 scripts/run_qa.py smoke`。不会使用正式论文库或发送真实远程请求。

## 目录

| 位置 | 内容 | Git |
|---|---|---|
| `app/backend/`、`app/web/src/` | 后端和阅读器源码 | 跟踪 |
| `app/tests/`、`app/scripts/`、`app/qa/*.md` | 测试、构建/检查脚本、用例与报告模板 | 跟踪 |
| `app/package*.json`、`app/requirements*.txt`、`app/licenses/` | 依赖声明、锁文件、许可证 | 跟踪 |
| `docs/` | 产品需求、行为设计和使用/测试说明 | 跟踪 |
| `app/data/` | 个人 PDF、数据库、设置及密钥 | 忽略；单独备份 |
| `app/.venv/`、`app/node_modules/`、`app/dist/` | 本机依赖与构建 | 忽略，可重建 |
| `archive/` | 历史工作文件、截图、测试报告、回退备份和参考资料 | 忽略，仅本机保留 |

`outputs/` 和 `work` 是旧路径兼容入口，不再作为新文件存放位置。旧入口不代表另一份源码。运行检查仍从 `app/qa/runs/` 写报告，该位置链接到本地归档目录。

## 文档入口

- [产品需求](docs/PRODUCT_PROMPT.md)：范围和功能要求。
- [操作行为规格](docs/READPAPER_BEHAVIOR_SPEC.md)：各功能操作及验收要求。
- [划词与翻译设计](docs/SELECTION_TRANSLATION_DESIGN.md)：正在讨论的完整交互；第 10.1 节记录 Adobe 差异，暂不据此改代码。
- [图表设计](docs/FIGURE_TABLE_BEHAVIOR.md)、[翻译接口](docs/TRANSLATION_ADAPTERS.md)：专项规则。
- [使用说明](docs/USAGE.md)、[实现与历史验证对照](docs/READPAPER_IMPLEMENTATION.md)、[测试计划](docs/TEST_PLAN.md)。

设计目标不等于当前实现。旧实现记录可能描述此前版本，最新代码与本次测试结果决定实际完成状态。历史重构/验收报告归入 `archive/history/`，不另维护多份“当前状态”。

## Git 使用

仓库根目录就是本目录，初始分支 `main`；仅做本地版本管理，未设置远程。修改后在根目录执行 `git status`、`git diff`，检查后按功能提交。代码和文档一起更新，避免为每次修改另存源码副本或压缩包。

只跟踪可维护的源文件和必要测试样例；依赖、生成的 PDF.js 资源、原始论文、数据库、密钥、历史报告、截图、下载包和备份均不跟踪。不要使用 `git add -f` 强行加入这些内容。忽略规则集中在根目录 `.gitignore`。

Git 不是个人文献库备份。论文、笔记和设置继续使用应用的数据备份流程；归档文件本次仅移动，没有删除。外部推送或发布仍须先展示内容并取得用户明确批准。
