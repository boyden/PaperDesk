# ENG-20261122-006：翻译来源默认全部列出

- 日期与时区：2026-11-22，America/New_York。
- 维护人／角色：Claude（本聊天为架构师，本项按用户直接授权兼任开发；自测不代替独立 QA）。
- 任务来源与目标：用户发现翻译来源“变少了”。核对后确认后端 9 个翻译来源和 2 个查词来源自首个提交 `b0d52fd` 起未变，只是 2026-11-17 起界面默认只列微软、当前 AI 服务、DeepL，其余收进“高级/更多”。用户决定：“全部默认显示”。
- 本次范围及关联 PD／PM／QA 编号：PD-NET-003（默认翻译来源菜单）；同规则适用于 PD-AI-010 面板“本次引擎”。用户直接决定，轻量流程，无 HOF。
- 通信入口：固定 `docs/COMMUNICATION.md`；本工作不涉及跨角色交接。
- 工作状态及结论适用范围：已实现、已自测、已部署到 8421；未经独立 QA。查词来源（有道/微软）不在本次范围。
- 版本身份：本记录与代码同一提交入库（`git log -- docs/engineering/2026-11-22-006-translation-sources-all-listed.md`）；共享工作区内 `PRODUCT_PROMPT.md`、`FEATURE_STATUS.md` 另有其他角色未提交改动，本人只提交自己的行。

## 实际实施

| 本人改动与原因 | 文件或入口 | 数据是否已应用／行为结果 |
|---|---|---|
| 设置页翻译引擎下拉去掉“只列三个”的过滤，删除“显示高级翻译引擎”复选框 | `app/web/src/settings/TranslationSettings.jsx` | 下拉直接列出全部 9 个翻译来源；“高级”中保留接口地址等其他内容 |
| 阅读器翻译面板“本次引擎”去掉过滤与复选框 | `app/web/src/translation/TranslationPanel.jsx` | 全部来源直接可选，仍只作用于本次任务 |
| 浮条齿轮“默认翻译来源”菜单去掉过滤与“更多翻译来源/收起”按钮 | `app/web/src/translation/SelectionSettingsMenu.jsx` | 菜单直接列出全部来源，各项仍显示可用状态与缺配置原因 |
| 删除三条不再使用的英文文案 | `app/web/src/shared/locales/en.json` | — |
| 需求改为全部直接列出 | `docs/PRODUCT_PROMPT.md` PD-NET-003 响应段一句 | — |
| 状态行“翻译引擎收敛”改为“翻译来源全部列出” | `docs/FEATURE_STATUS.md` | — |

后端 `ENGINES`、可用性判断和已保存配置均未改动。

## 验证与证据

| 日期／命令或操作 | 环境与数据 | 实际结果 | 原始证据 |
|---|---|---|---|
| 2026-11-22 `app/.venv/bin/python app/scripts/qa/run_qa.py full` | 临时构建与临时库 | PASS（build、python、javascript、mcp、imports） | `archive/qa/runs/20261122-040656-798007-full/RESULT.md` |
| 2026-11-22 `npm run build` 后对比 `dist/index.html` 与 8421 首页引用的入口包 | 本机 8421 服务（仅前端重建，未重启后端） | 两者均为 `assets/index-6OAvHUH1.js`；该包不含“显示高级翻译引擎/更多翻译来源” | 命令输出，未另存截图 |

按精简测试约定未做浏览器走查。

## 数据、备份与恢复

不涉及正式数据和设置文件；已保存的默认翻译来源、密钥与地址不变。回退：还原上述三个前端文件后重新 `npm run build`。

## 限制与下一步

- 已打开的阅读器标签页仍在用旧前端包，刷新后生效。
- 查词仍只有有道、微软两个来源；扩充查词来源是新功能，需另行决定。

## 追加记录

（无）

## 协作与交接

不涉及跨角色交接；无 HOF、无 MSG。
