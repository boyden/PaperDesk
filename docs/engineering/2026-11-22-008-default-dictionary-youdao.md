# ENG-20261122-008：默认查词改为有道词典

- 日期与时区：2026-11-22，America/New_York。
- 维护人／角色：Claude（本聊天为架构师，本项按用户直接授权兼任开发；自测不代替独立 QA）。
- 任务来源与目标：用户参考的浏览器扩展“单词收藏助手”3.1.9 查单词固定用有道词典（`dict.youdao.com/jsonapi_s`），查句子默认微软翻译。PaperDesk 原来新安装默认查词是微软。用户决定：“改成有道”。
- 本次范围及关联 PD／PM／QA 编号：PD-NET-003（新安装默认查词来源）。用户直接决定，轻量流程，无 HOF。相关：[ENG-20261122-007](2026-11-22-007-english-dictionaries.md)。
- 通信入口：固定 `docs/COMMUNICATION.md`；不涉及跨角色交接。
- 工作状态及结论适用范围：已实现、已自测、已部署 8421；未经独立 QA。
- 版本身份：本记录与代码同一提交入库（`git log -- docs/engineering/2026-11-22-008-default-dictionary-youdao.md`）。`PRODUCT_PROMPT.md` 只提交本人改的一句。

## 实际实施

| 本人改动与原因 | 文件或入口 | 数据是否已应用／行为结果 |
|---|---|---|
| 设置默认值 `dictionary_provider` 由 `microsoft` 改为 `youdao_dict` | `app/backend/context.py` `get_settings` | 只对没有保存过该字段的设置文件生效 |
| 查词计划与 MCP 查词在缺字段时的回退值同步改为 `youdao_dict` | `app/backend/translation/plans.py`、`app/backend/integrations/mcp/translations.py` | — |
| 前端读取缺字段时的回退值同步改为 `youdao_dict` | `app/web/src/reader/ReaderPage.jsx`、`app/web/src/settings/TranslationSettings.jsx` | — |
| 新设置默认值测试改为期望有道 | `app/tests/backend/test_selection_actions.py` | — |
| 需求：新安装查词默认有道、翻译默认微软；已保存的查词选择不变 | `docs/PRODUCT_PROMPT.md` PD-NET-003 响应段一句 | — |

翻译默认来源（微软）不变。

## 验证与证据

| 日期／命令或操作 | 环境与数据 | 实际结果 | 原始证据 |
|---|---|---|---|
| 2026-11-22 `pytest test_selection_actions.py test_dictionary_interactions.py test_english_dictionaries.py test_mcp_translations.py test_core_api.py` | 临时设置文件、模拟服务 | PASS（133） | 命令输出 |
| 2026-11-22 `node --test tests/web/settings-pages.test.mjs` | 静态渲染 | PASS（13） | 命令输出 |
| 2026-11-22 `run_qa.py full` | 临时构建与临时库 | PASS | `archive/qa/runs/20261122-141242-497795-full/RESULT.md` |
| 2026-11-22 构建并重启 8421 | 本机服务 | 首页引用 `assets/index-CS09pUNZ.js` 与 `dist` 一致；`/api/settings` 查词 `youdao_dict`、翻译 `microsoft`；论文 1174、笔记 4026 不变。首次重启误用系统 Python 未起来，改用 `app/.venv/bin/python` 后正常，中断约 1 分钟 | 命令输出 |
| 2026-11-22 只读核对正式设置 | `app/data/settings.json` | 已显式保存 `dictionary_provider: youdao_dict`，本次改动对现有使用无影响 | 命令输出 |

## 数据、备份与恢复

未改正式数据或设置文件。回退：还原上述文件中的回退值后重建前端、重启后端。

## 限制与下一步

- 编号核对：ENG-20261122-006、007 各有两份记录（本人 `translation-sources-all-listed`、`english-dictionaries` 先入库；另一会话 `a39caf0` 的 `figures-caption-anchored`、`settings-and-title-column` 后入库）。按规则应由后入库方改号并更新其引用；本人未改他人记录，已告知用户。

## 追加记录

（无）

## 协作与交接

不涉及跨角色交接；无 HOF、无 MSG。
