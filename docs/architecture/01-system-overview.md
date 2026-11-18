# 01 · 整体架构

现状依据：早期系统快照及 2026-11-17 当前请求/阅读协议源码核对，范围与证据见 [目录入口](README.md#版本与证据)。本次未做浏览器验收。

## 1. 系统组成

```mermaid
flowchart TB
    User[个人研究者] --> Browser[浏览器：React 单页应用]
    Browser --> Viewer[PDF.js Viewer 与 Worker]
    Browser -->|同源 /api 请求| Server[Uvicorn / FastAPI：127.0.0.1:8421]
    Viewer -->|原始 PDF| Server
    Server --> Static[dist：HTML / JS / CSS / PDF.js 资源]
    Server --> DB[(SQLite：library.sqlite3)]
    Server --> Files[本机 pdfs 目录]
    Server --> Settings[settings.json：配置与凭据]
    Server --> Parser[PyMuPDF：文本 / 图表 / 裁剪 / 导出]
    Server -->|可选本机请求| Ollama[已有 Ollama 服务]
    Server -->|按对应流程发起| Remote[翻译 / 模型 / Crossref 服务]
```

正常运行时，应用后端由 `run.py` 启动一个 Uvicorn 服务进程；没有配置多 worker。浏览器是独立进程，PDF.js 使用 Web Worker；本机逐页翻译由后端内的后台线程执行。Ollama 是另一个本机服务，模型与 PaperDesk 数据分别管理。

前端生产资源和 API 由同一 FastAPI 应用提供。开发模式下 Vite 默认监听 `127.0.0.1:5173`，通过代理把 `/api` 转发到 `8421`。

## 2. 技术选型与作用

下列版本来自快照中的依赖声明，表示项目配置，不表示已核对当前机器安装版本或上游最新版本。

| 层 | 技术 | 作用 |
|---|---|---|
| 页面 | React 19.1.0、React DOM | 文献库、阅读器、设置及对话框 |
| PDF 阅读 | pdfjs-dist 6.5.438 | 原始 PDF 绘制、文字层、查找与链接 |
| 构建 | Vite 6.4.6 | 开发服务、静态打包和资源哈希 |
| 笔记显示 | marked、DOMPurify、KaTeX | Markdown、清洗 HTML、公式渲染 |
| API | FastAPI 0.128.8、Uvicorn 0.39.0 | 本机 HTTP 服务与参数/响应处理 |
| 文档处理 | PyMuPDF 1.26.5 | PDF 导入、页面分析、缩略图与导出 |
| 持久化 | Python sqlite3、文件系统 | 业务数据、原始 PDF 与本机设置 |
| 服务访问 | httpx | 翻译、兼容模型和元数据接口 |
| 验证 | pytest、Node 内置 test runner | API、纯逻辑和阅读器适配层检查 |

依据：[package.json](../../app/package.json)、[requirements.txt](../../app/requirements.txt)。声明和锁文件分别存在；当前安装脚本使用 `requirements.txt` 和 `npm ci`，Python 锁文件不参与该安装命令。

## 3. 源码、生成物与个人数据

```text
PaperDesk/
├── app/
│   ├── backend/             后端源码
│   ├── web/src/             React 与 PDF.js 适配层源码
│   ├── tests/               自动测试与少量合成样例
│   ├── scripts/             QA、构建资源、旧库迁移入口
│   ├── run.py               本机服务启动、停止与状态检查
│   ├── dist/                前端生产构建，可重建
│   ├── web/public/pdfjs/    生成的 PDF.js 辅助资源
│   └── data/               默认个人数据目录，不进入 Git
├── docs/                   需求、架构、操作、测试和角色记录
└── archive/                本机历史证据、快照和备份材料
```

数据根目录可通过 `PAPERDESK_DATA` 改变，默认是 `app/data/`。后端在导入模块时创建目录并初始化/升级数据库，因此只读检查正式库时，不能随意导入 `backend.app`；本轮探针先指定独立数据目录。

`app/data/` 的主要内容是 `library.sqlite3`、`pdfs/<paper-id>.pdf`、`settings.json`、启动状态及日志。附件和笔记插图的保存方式见 [数据模型](03-data-and-flows.md)。`archive/` 不自动进入应用的 ZIP 备份；Git 也不备份个人文献库。

## 4. 安装、构建与启动

1. `app/setup.command` 创建虚拟环境、安装 Python 依赖；当 `dist/index.html` 不存在时执行 npm 安装和构建。已有构建存在时，该脚本不会自动重建前端。
2. `npm run build` 先复制 PDF.js 资源，再生成 `dist/`。Vite 将 PDF、数学和 React 相关依赖分块。
3. `python3 run.py start` 检查已有本机服务，按配置尝试复用或启动已安装的 Ollama，再启动 Uvicorn，并可打开浏览器。脚本没有自动下载模型。
4. 服务加载 `backend.app`，初始化表结构，安装各业务模块的路由；若 `dist/` 存在则挂载静态站点及论文深链接入口。
5. `status` 查询健康状态；`stop` 停止 PaperDesk 服务。Ollama 的生命周期未被完整纳入同一服务管理器。

依据：[run.py](../../app/run.py)、[setup.command](../../app/setup.command)、[vite.config.js](../../app/vite.config.js)、[app.py](../../app/backend/app.py)。

构建配置 `emptyOutDir: false` 会保留旧哈希资源，目的是让已打开的阅读器仍能取得旧 Worker。它也使历史资源持续积累，后续清理需要兼顾仍打开的会话。

## 5. 本机与外部边界

- 服务默认绑定回环地址，应用中间件检查 Host、Origin 和跨站请求标志，并设置 CSP 等响应头。
- 基础阅读、笔记、检索与导出使用本机数据；翻译、查词、模型和 Crossref 有独立的可选网络路径。
- 模型与翻译凭据由后端读取设置、在执行时加入请求；设置接口向浏览器返回存在状态并隐藏实际密钥。
- 本机逐页任务显式限制回环端点且禁止跟随重定向；普通模型/翻译路径有自己的预览执行逻辑。
- 产品外发规则见 `PD-NET-001/002/005`。查词和选区翻译用服务器任务快照绑定的显式 `lookup` / `translate_selection` 动作，拒绝混带 `approval`；远程页/全文翻译和 AI 问答保留预览与 Send。文献发现现为 `/discover/preview` → `/discover/run`，旧直接 GET 返回 403；元数据补全另有标题预览/执行/应用边界。具体契约见 [第 05 页](05-protocol-and-git.md#21-翻译ai-请求)。

没有用户账号、云同步、独立消息队列或单独检索服务。当前单人本机范围与这些部署边界相符；功能状态仍以 [状态总表](../FEATURE_STATUS.md) 为准。
