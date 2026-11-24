# 01 · 整体架构

| 字段 | 内容 |
|---|---|
| 文档类型 | 系统总览 |
| 说明范围 | 运行单元、启动部署、信任与诊断边界 |
| 内容状态 | 当前源码说明 |
| 内容依据 | [app.py](../../app/backend/app.py)、[context.py](../../app/backend/context.py)、[run.py](../../app/run.py)；[本轮一致性复核](../engineering/2026-11-24-006-architecture-consistency-review.md) |
| 最后核对 | 源码核对 2026-11-24；格式核对 2026-11-24（America/New_York） |
| 维护角色 | 架构师 |
| 验证边界 | 本轮按当前源码复核并整理文档；业务／性能／独立 QA 结论沿原证据，未重新验收 |

格式遵循[目录编写规范](README.md#编写格式)。

## 1. 系统组成

```mermaid
flowchart TB
    U[用户] --> Web[React 网页 / PDF.js Viewer]
    U --> Ext[浏览器扩展]
    Host[MCP 主机] --> Stdio[Node MCP stdio 适配器]
    Web -->|同源 API| API[本机 FastAPI / Uvicorn]
    Ext -->|绑定扩展 Origin 与令牌| API
    Stdio -->|回环 HTTP 与配对令牌| API
    API --> Domain[领域用例 / 单一写入所有权]
    Domain --> DB[(library.sqlite3)]
    Domain --> Files[PDF / 暂存 / 恢复点 / 设置]
    Domain --> Queue[每实例分析调度]
    Queue --> Worker[单个独立 Python 分析进程]
    Worker -->|只返回哈希、进度和结果| Queue
    Queue -->|API 进程校验后写入| Cache[(可重建分析缓存)]
    Domain -->|按入口契约发起| Services[翻译 / AI 模型 / 元数据服务]
    Services --> Local[可选本机 Ollama]
    API --> Static[dist 静态资源]
```

图中的领域层是逻辑边界，不是额外服务。正常运行为一个 API 进程；重 CPU 的图表/引文分析由子进程执行，结果由调度器持久化到缓存。浏览器 PDF.js Worker 负责前端解析/显示。本机逐页翻译使用 API 进程内的实例级后台线程，MCP 长任务也有自己的任务执行器；两者不等同于分析子进程。

## 2. 技术选型与作用

| 单元 | 当前职责与依据 |
|---|---|
| React + PDF.js | 网页业务、原 PDF 显示、文字层、选区及业务浮层；[package.json](../../app/package.json) |
| FastAPI + Uvicorn | 同源 API、权限入口、领域装配、静态站点；[app.py](../../app/backend/app.py) |
| sqlite3 + 文件系统 | 业务事务、原文件及恢复材料；[context.py](../../app/backend/context.py) |
| PyMuPDF | PDF 校验、文字/坐标/分析/导出；分析重工作独立运行 |
| httpx / 提供方协议模块 | 翻译、AI、元数据请求；不会因调用客户端库而获得外发授权 |
| MCP SDK / 浏览器扩展 API | 两种入口适配；[MCP 说明](../../app/mcp/README.md)、[扩展清单](../../app/extension/manifest.json) |
| pytest / Node test / import-linter | 行为和边界检查；[测试计划](../TEST_PLAN.md) |

具体版本以依赖声明和锁文件为准；不在本页另维护易过时的版本表。Python 安装当前使用 requirements.txt，npm 使用锁文件；二者实际安装步骤见 setup。

## 3. 源码、生成物与个人数据

运行单元放在 app：backend、web、extension、mcp。测试与脚本分组见 [08](08-app-layout.md)；docs 保存规范，tools 保存独立工具，archive 保存本机证据。data、dist、依赖和生成的 PDF.js 资源不进入源码版本管理。

PAPERDESK_DATA 指定数据目录，默认 app/data。create_app(ctx) 装配一个实例，FastAPI lifespan 调用 ctx.initialize() 创建/升级库、恢复中断操作并启动分析服务；退出时关闭分析服务。导入 backend.app 本身不初始化数据库；启动器 run.py 自身会创建数据目录，不能混同。任务的取消及重启行为见 [02 §4](02-module-boundaries.md#4-后台任务和缓存)。

## 4. 安装、构建与启动

[setup.command](../../app/setup.command) 创建虚拟环境并安装 Python 依赖，仅在缺少 dist/index.html 时安装/构建主前端，另安装 MCP 包依赖。源码变化后要明确重新构建。主网页与 API 同源由 8421 服务提供；开发 Vite 通过代理访问 API。

[run.py](../../app/run.py) 提供 start/stop/status/start-model，检查健康响应中的数据目录和进程身份，再管理本机 API；可尝试启动已有 Ollama，不自动下载模型，也不把外部模型服务视为可随意终止的子服务。MCP 适配器由主机启动，仅连接已运行的 API。扩展单独安装/重新加载。

[vite.config.js](../../app/vite.config.js) 当前保留旧哈希资源以供已打开会话读取；这是部署/清理边界，不代表同时维护旧业务协议。运行身份应同时包含源码、依赖、前端构建及实际服务身份；Git HEAD 和构建成功都不能单独证明已部署。

### 启动和关闭时真正发生什么

#### 目的与范围

解释本机 API 启停的资源边界。

#### 输入与输出

启动/停止请求、数据目录 → 可服务实例或实际退出。

#### 处理流程

```mermaid
sequenceDiagram
    participant R as run.py
    participant API as Uvicorn与create_app
    participant C as AppContext
    participant A as 分析服务
    R->>R: 健康探测；核对数据目录
    R->>API: 无可复用实例时启动
    API->>API: 装配中间件、领域路由与静态站点
    API->>C: lifespan调用initialize
    C->>C: 建表/升级；恢复替换、导入与restore
    API->>A: start调度及worker
    API-->>R: 开始处理健康和业务请求
    R->>API: 用户stop
    API->>A: lifespan关闭分析服务
```

#### 规则与状态

装配、初始化、开始处理请求和停止是不同阶段。

#### 异常与恢复

启动失败不等于数据丢失；停止 API 不能撤回已送达远端的请求。

#### 源码与验证

create_app 本身不是一次资料迁移；初始化只在实例启动生命周期发生。分析进程由 API 生命周期管理，Node MCP 由主机管理、扩展由浏览器管理，Ollama 可独立存在。普通 AI 在途请求、逐页任务和 MCP 台账的停止/重启语义分别见 02/03，不能由“stop成功”推断远端请求已取消或所有任务自动恢复。源码入口：[app.py](../../app/backend/app.py)、[context.py](../../app/backend/context.py)、[run.py](../../app/run.py)。

## 5. 本机与外部边界

- 网页：回环绑定，Host/Origin/Sec-Fetch-Site 和 CSP；设置管理另有 BrowserAdmin 的浏览器会话检查。回环不是授权的替代品。
- MCP：主机 → stdio → 回环 HTTP；配对连接的 read/organize、导入根目录及翻译任务许可决定工具可见性与执行权限。后端每次检查，工具参数不能扩大权限；读工具的调用会把相应资料交给该 MCP 主机。凭据不进入工具结果和普通资料备份。
- 扩展：短期配对码换取绑定 chrome-extension Origin 的连接秘密；后续请求同时验证 Origin 和 bearer。发现文件、用户选择保存、上传、服务端判重与确认是不同阶段；撤销连接不删除已导入论文。
- 远程服务：网页翻译/问答、模型联网搜索、元数据修复和 MCP 翻译具有不同的显式执行契约，见 [05](05-protocol-and-git.md)。不能把一种入口的批准字段移用到另一种入口。
- 提供方凭据由后端按当前服务加入请求；PDF/网页/模型返回值都是资料，不作为系统指令。安全来源 URL 与论文内容有独立校验。

当前不提供账号、多租户、云同步或独立检索服务；全文检索使用本机保存的文字。性能瓶颈、错误、取消和数据恢复分别在 03/04/06 维护。

## 6. 运行诊断与验证边界

健康接口提供 API 进程和数据目录身份，不证明外部模型可用、所有后台任务成功或 PDF 性能达标。启动日志、任务进度、恢复报告、固定候选的 QA 输出分别解释不同故障；当前不把它们描述成统一的指标/追踪平台。排查先确认运行候选及数据目录，再查该领域状态与日志，避免仅凭页面还在显示就判断后端已更新。

API 处理领域错误，MCP/扩展按各自协议映射；长任务区分排队、执行、取消、结果未知和已保存结果。跨文件恢复与服务退出的限制见 03，当前缺少的性能/故障证据见 04/06。日志和报告应避免带密钥、完整远程载荷或私人论文正文；需要证据时按授权保存在本机原任务档案。
