# ENG-20261124-003：删除导致目录检查失败的 Finder 元文件

- 2026-11-24，America/New_York；本聊天按用户明确要求兼任开发。
- 来源：用户要求删除`.DS_Store`；关联QA-20261123-001/A01、QA-20261124-001。
- 已删除`app/web/src/.DS_Store`（8196字节）。删除前后源码清单核对：仅少了该元文件，其他文件哈希不变；`.gitignore`原已忽略它，无需修改忽略规则或架构断言。原验收快照/失败证据保持原样。
- 验证：`node --test app/tests/web/*.test.mjs app/tests/extension/*.test.mjs`，1000/1000通过，包含原先失败的ADR-08 E1。日志及删除指纹见`archive/engineering/ENG-20261124-003/javascript.log`、`removal.json`。
- 此次为工程自测，未重跑Python/MCP及整套runner，原整套FAIL报告不改写；图表漏显、示例说明等问题未关闭。没有修改业务实现、正式资料、部署、暂存或上传。
- 该文件是可重新生成的Finder元数据，不涉及个人资料恢复；没有删除其他元文件或历史归档。固定通信入口仍为`docs/COMMUNICATION.md`，本次无跨角色发送。
