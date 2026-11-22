# ENG-20261122-007：查词新增 Free Dictionary 与韦氏词典

- 日期与时区：2026-11-22，America/New_York。
- 维护人／角色：Claude（本聊天为架构师，本项按用户直接授权兼任开发；自测不代替独立 QA）。
- 任务来源与目标：用户看到“设置 → 词典”只有有道、微软两个选项。用户决定：不把 9 个翻译来源放进查词，改为接入真正的英英词典 Free Dictionary API 和 Merriam-Webster。
- 本次范围及关联 PD／PM／QA 编号：PD-NET-003（查词引擎选项、能力说明、密钥）。用户直接决定，轻量流程，无 HOF。
- 通信入口：固定 `docs/COMMUNICATION.md`；不涉及跨角色交接。
- 工作状态及结论适用范围：已实现、已自测（模拟服务）；已随另一会话的部署上线 8421（见追加记录）；真实服务未实测。
- 版本身份：本记录与代码同一提交入库（`git log -- docs/engineering/2026-11-22-007-english-dictionaries.md`）。共享文件 `en.json`、`PRODUCT_PROMPT.md`、`FEATURE_STATUS.md` 只提交本人新增的行。

## 实际实施

| 本人改动与原因 | 文件或入口 | 数据是否已应用／行为结果 |
|---|---|---|
| 新增词典 `free_dictionary`（`api.dictionaryapi.dev/api/v2/entries/en/<词>`，无密钥）与 `merriam_webster`（`dictionaryapi.com/api/v3/references/collegiate/json/<词>?key=…`，需密钥）；请求增加 `path` 字段放单词（URL 编码） | `app/backend/translation/transports.py` | 两者 `dictionary: True`，不出现在翻译来源列表 |
| 解析：Free Dictionary 按音频文件名标“英/美”音标，各词性最多 5 条释义及例句；韦氏优先精确词头，列音标、shortdef 与词形变化；返回建议词列表时提示“可能想查” | 同上 `free_dictionary_result`、`merriam_webster_result` | 查不到抛 `LookupFailed`，不虚构释义 |
| 执行：路径式词典 404 提示“没有找到这个词的释义”；韦氏密钥错误（返回纯文本）提示去“设置 → 词典”检查 | `app/backend/translation/service.py` `send_unit`、`run_engine_requests` | — |
| 查词使用韦氏时带上按服务保存的密钥；其余词典不带密钥 | `app/backend/translation/plans.py` | 预览只显示“API 密钥（发送时由本机后端填入）”，不含密钥 |
| 设置：新增凭据字段 `dictionary_key` / `clear_dictionary_key`，存入 `translation_keys.merriam_webster`；无可用密钥时不能把韦氏设为默认 | `app/backend/settings/service.py`、`app/web/src/shared/settingsEditModel.js` | 读取设置只返回 `has_key`，不回显密钥 |
| 词典设置页增加两个选项和能力说明；选韦氏时显示密钥输入及“清除已保存的密钥” | `app/web/src/settings/TranslationSettings.jsx`（`DictionarySettings`）、`en.json` 新增 11 条 | — |
| 需求与状态 | `docs/PRODUCT_PROMPT.md` PD-NET-003 响应段；`docs/FEATURE_STATUS.md` 新增“英英词典查词”行 | — |

## 验证与证据

| 日期／命令或操作 | 环境与数据 | 实际结果 | 原始证据 |
|---|---|---|---|
| 2026-11-22 `pytest tests/backend/test_english_dictionaries.py test_dictionary_interactions.py test_dictionary_details.py` | 模拟 httpx，临时设置文件 | PASS（57） | 命令输出 |
| 2026-11-22 `node --test tests/web/settings-pages.test.mjs` | 静态渲染 | PASS（13，含韦氏密钥字段） | 命令输出 |
| 2026-11-22 `run_qa.py full` 第一次 | 临时构建 | STALE：`settings-pages` 写死两个词典选项（本人改动所致，已更新）；运行期间其他会话改动源码 | `archive/qa/runs/20261122-044037-475674-full/` |
| 2026-11-22 `run_qa.py full` 重跑 | 临时构建，含工作区其他会话未提交改动 | PASS | `archive/qa/runs/20261122-044232-696111-full/RESULT.md` |
| 真实 Free Dictionary / 韦氏请求 | — | NOT_RUN：外发需用户批准，韦氏另需用户的密钥 | — |

## 数据、备份与恢复

未改正式数据。设置文件仅在用户保存韦氏密钥时新增 `translation_keys.merriam_webster`；回退代码后该条目被忽略，不影响其他设置。

## 限制与下一步

- 未部署：提交时工作区有另一会话正在编辑（`analysis/figures.py`、`PaperTable.jsx` 等，2 分钟内仍有改动），重启后端与重建前端会一并发布其未完成改动。待该会话完成或用户确认后再部署 8421。
- 真实服务未验证；不播放发音音频；英英词典不提供中文释义。
- 用户另问的“单词收藏助手”扩展接口调查结果见本聊天答复：其查词/翻译接口与现有来源一致，新增可选项仅为发音音频（有道 dictvoice、欧路 speakweb），未实现。

## 追加记录

- 2026-11-22 04:58：按用户“等它改完”在后台等待。另一会话在提交其自身改动前重启了 8421 并重建前端（`dist/index.html` 04:57:52），本人提交 `66b0184` 随之上线；本人未执行部署。只读核对：`/api/settings` 的 `dictionary_engines` 为 microsoft、youdao_dict、free_dictionary（可用）、merriam_webster（不可用：“此服务尚未配置 API 密钥”）；8421 首页引用 `assets/index-DkhM3Bur.js`，与 `dist` 一致，包内含“韦氏词典 API 密钥”。该次部署同时包含另一会话当时未提交的改动，其内容与验证由该会话负责。真实词典服务仍未实测。

## 协作与交接

不涉及跨角色交接；无 HOF、无 MSG。
