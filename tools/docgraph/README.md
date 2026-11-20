# PaperDesk 文档协作网络

本机实时文档关系网站。角色分组、显式引用、路径提及、孤立/未被引用/仅索引引用和 Git 状态分别展示；可搜索、点击节点、查看来源/去向及文档原文，按 4 秒间隔刷新。

## 启动与停止

在项目根目录运行：

```sh
python3 tools/docgraph/server.py start --open
python3 tools/docgraph/server.py status
python3 tools/docgraph/server.py stop
```

默认地址 `http://127.0.0.1:8425`。无需 npm 或第三方依赖。也可双击根目录“open-doc-network.command”。端口被其他服务占用时可加 `--port 8426`；停止时指定相同端口。不要终止未知服务。

`start` 启动独立本机服务，关闭浏览器不会停止它；服务日志在忽略目录 `archive/docgraph/`。它不导入论文应用、不读取论文数据库，不上传文档、不改 Git 或项目文档。页面自动刷新只读取文档；每次扫描不会生成记录或报告。

## 关系和增长的定义

- 实线：当前文档中的显式本地 Markdown/HTML 引用；来源指向被引用文档。重复链接按一条有向关系计数。
- 虚线：可选的本地路径提及，与显式引用分开；不是人员之间已发送/接收的通信证据。
- 完全孤立：在全部扫描文档中无传入、传出引用。筛选隐藏连线不会把节点误判为孤立。
- 未被引用：没有传入引用，但仍可能引用别人；仅被索引引用也不代表无用。
- 本次新增：服务开始监测之后出现的文件；服务重启重置。动态记录只在内存中保存。
- 今日创建：文件系统创建时间，仅在该平台提供时统计；复制/移动可能影响它。首次纳入 Git 时间单列，不当作原始创建日期。未跟踪不等于新增。
- 角色：按目录职责与明确的维护人声明归类，不推断真实作者或消息是否送达。

范围：项目根目录 Markdown、`docs/`、`app/README.md`、`app/qa/` 顶层说明和本工具 README。排除归档、数据、依赖、构建、许可证和符号链接；图中“孤立”仅针对当前扫描范围。超过 2 MB 或不可读取的 Markdown 不纳入。

相关入口：[角色通信入口](../../docs/COMMUNICATION.md)、[整体架构](../../docs/architecture/README.md)、[开发记录](../../docs/engineering/2026-11-17-011-document-network.md)。

## 验证

```sh
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tools/docgraph -p 'test_*.py' -v
node --check tools/docgraph/app.js
```

扫描器可使用 `DocumentGraph(独立测试目录)` 验证链接/事件，不读取正式论文资料。浏览器与实时刷新行为的本轮证据见开发记录；不把文档关系图当成产品功能验收表。
