# PaperDesk

本地优先的论文阅读与笔记网站。默认仅运行于 `http://127.0.0.1:8421`。

## License and third-party notices

Copyright © 2026 PaperDesk contributors. Except where otherwise noted, original
PaperDesk code and documentation are licensed under **GNU AGPL version 3 only**
(`AGPL-3.0-only`); see [LICENSE](LICENSE). The software is provided without
warranty. Recipients may use, modify and redistribute it under that license;
distribution and applicable network use must meet its corresponding-source and
notice requirements.

[Third-party notices](THIRD_PARTY_NOTICES.md) retain dependency licenses,
copyrights, asset provenance and separate online-service terms. Third-party
marks/content and user papers are not relicensed under AGPL. This local license
preparation does not publish the repository or grant rights to redistribute
the excluded ReadPaper reference materials or third-party service content.

## 日常入口

- 双击根目录的 `start-paperdesk.command`、`stop-paperdesk.command` 或 `test-paperdesk.command`。
- 命令行：`cd app` 后执行 `python3 run.py start`、`python3 run.py status` 或 `python3 run.py stop`。
- 新环境安装：进入 `app/` 执行 `./setup.command`（需要 Python、Node.js 和 npm）；依赖与前端资源在本机生成。
- 含出版排版标记的引用转换使用本机 Pandoc（本轮核验3.8.3），以沙箱模式离线运行；未安装或不能可靠转换时明确报错并保留原响应。常规纯文本引用不需要它，setup不会自动安装该系统工具。
- 自动冒烟：在 `app/` 执行 `python3 scripts/qa/run_qa.py smoke`。不会使用正式论文库或发送真实远程请求。
- 文档关系图：双击 `open-doc-network.command`，或运行 `python3 tools/docgraph/server.py start --open`；在本机查看角色关联、孤立文档和实时新增。使用与停止方法见[文档协作网络](tools/docgraph/README.md)。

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

QA报告直接写入仓库的 `archive/qa/runs/`，自动创建目录；源码目录只保留用例、模板和可维护测试工具。旧目录别名已移除，原材料仍在归档中。

## 文档入口

- [角色通信入口](docs/COMMUNICATION.md)：产品、开发与测试的职责、交接队列、回执及验收闭环。

- [功能状态总表](docs/FEATURE_STATUS.md)：唯一的功能完成状态与边界来源。
- [设计原则](docs/product/DESIGN_META.md)：通用理念、PaperDesk项目原则及设计判断。
- [产品需求](docs/PRODUCT_PROMPT.md)：具体功能行为、操作与验收要求。
- [用户手册](docs/USAGE.md)：按功能分子页的操作说明；从第一次导入、阅读、翻译，到笔记、图表和备份。
- [整体架构](docs/architecture/README.md)：系统运行图、模块职责、数据流与优化路线。
- [测试计划](docs/TEST_PLAN.md)：测试执行；历史证据留在本地归档。
- [产品经理工作档案](docs/product/README.md)：按PM工作编号、日期及PD需求编号查设计过程、交付、检查和待办。
- [开发工程师工作档案](docs/engineering/README.md)：按 ENG 工作编号、日期和功能查本人实施、验证、备份与待办。

设计取舍查设计原则，具体操作与验收查产品需求正文，当前完成范围查功能状态总表；不保留失效专项跳转入口。整理前正文保存在本地 Git 提交 `0407923`；后续直接修改原 PD 条目，不追加互相覆盖的版本。`extensions/` 中的 ReadPaper 官方插件只供本机参考，未修改，不跟踪或分发。

## Git 使用

仓库根目录就是本目录，`origin` 指向私有仓库 [boyden/PaperDesk](https://github.com/boyden/PaperDesk)，默认分支为 `main`；当前开发分支为 `codex/paperdesk-layout-structure`。Git 日常集成由开发工程师主责，架构师负责协议和结构审查；产品与测试交付各自内容和证据，同一共享工作区的暂存/提交串行执行。规则见 [角色通信入口](docs/COMMUNICATION.md#git-maintenance)。修改后在根目录执行 `git status`、`git diff`，按明确文件或 hunk 核对后提交本次范围。代码和文档一起更新，避免为每次修改另存源码副本或压缩包。

只跟踪可维护的源文件和必要测试样例；依赖、生成的 PDF.js 资源、原始论文、数据库、密钥、历史报告、截图、下载包和备份均不跟踪。不要使用 `git add -f` 强行加入这些内容。忽略规则集中在根目录 `.gitignore`。

Git 不是个人文献库备份。论文、笔记和设置继续使用应用的数据备份流程；归档文件本次仅移动，没有删除。外部推送或发布仍须先展示内容并取得用户明确批准。
