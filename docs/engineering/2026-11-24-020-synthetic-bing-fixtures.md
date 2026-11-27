# ENG-20261124-020：合成必应词典测试样例

- 日期与时区：2026-11-24，America/New_York。
- 维护人／角色：本聊天架构师兼任开发；验证为开发自测。
- 任务来源：用户要求将4个必应网页测试节选替换为自行编写的合成样例，保证测试通过，暂不公开仓库。
- 范围：4个HTML夹具、关联测试的样例引用及期望内容、第三方声明的当前状态。关联PD-NET-003、ENG-20261122-019与ENG-20261124-019。
- 通信入口：固定docs/COMMUNICATION.md；已检查队列，本任务按用户直接授权的轻量流程，无跨角色外发。
- 状态：已实施并完成相关开发自测；混合工作区，其他聊天改动不计入本人工作。未操作暂存区、未提交／推送／公开，未部署或改变仓库可见性。
- 基线与修改前副本：archive/engineering/ENG-20261124-020/baseline.json及before/。

## 实际实施

| 本人改动与原因 | 文件或入口 | 行为结果 |
|---|---|---|
| 用自行编写的虚构词条、释义及音频编号替换4个真实页面节选 | tests/fixtures/bing-dict：two-accents.html、uk-only.html、phrase.html、no-result.html | 保留解析器所需格式标记；双音标、只有英式音标、短语无音标、有音频却无音标、中文无结果；不保留抓取页面的布局或词条内容 |
| 删除3个旧词条文件，更新所有执行引用；明确合成来源并替换断言内容 | test_bing_dictionary.py | 原26项测试及其完整结果、缺失/外域音频、脚本伪链接、错误响应、请求次数与默认提供方等断言保留；另保留嵌套词形容器和空白处理 |
| 更新样例当前来源和历史限制；重生成正式声明 | app/licenses/NOTICE_INTRO.txt、THIRD_PARTY_NOTICES.md、根README许可段 | 不再把当前4个文件称为未授权网页节选；原Git历史仍需另行处理 |
| 关联原许可工作及本次索引 | ENG-019追加与工程索引 | 只记本人的样例修复，不认领共享工作区其他变化 |

未改业务解析器、在线服务接入、需求或当前功能行为；未构建或部署应用。

## 验证与证据

| 命令／动作 | 实际结果 | 证据 |
|---|---|---|
| 修改前 pytest -q tests/backend/test_bing_dictionary.py | 26 PASS | baseline-tests.log |
| 最终 pytest -q tests/backend/test_bing_dictionary.py tests/backend/test_english_dictionaries.py | 57 PASS，5个既有PyMuPDF SWIG弃用警告 | final-tests.log |
| node --test tests/web/dictionary-audio.test.mjs | 16 PASS | web-tests.log |
| 加上test_dictionary_interactions.py的扩大回归 | 96 PASS、3 FAIL；推理强度校验拒绝了AI审批用例的预览 | tests.log |
| 隔离副本恢复替换前4个HTML及原test_bing_dictionary.py，用同一后端与依赖跑同一扩大回归 | 同样96 PASS、相同3 FAIL；确认不是本次样例引入 | baseline-regression.log、baseline-app/、regression-source.json |
| collect_third_party.py | 成功：129锁条目、12项PDF.js资源通知；正式声明与源前言一致 | notices.log |
| 4个合成文件清单／旧词条特色内容与编号移除／旧执行引用检查，git diff --check | PASS；旧文件引用搜索无结果（rg退出1为未匹配） | verification.json及工具输出 |

原始证据均在archive/engineering/ENG-20261124-020/。所有服务模拟，使用临时数据；无真实词典、音频、模型或正式资料请求。无浏览器或独立QA验收，不声称全套回归通过。最终文件指纹见final-manifest.json。

## 数据、备份与恢复

不涉及正式数据；修改前副本为本机忽略证据，不作为发布输入。恢复须限定本次文件，不能覆盖共享文档的他人差异。

## 限制与下一步

不改Git历史；旧版本仍含网页节选，若公开原历史须另行处理。样例替换不等于在线接口授权已解决。

扩大回归的3个既有失败已通过原样例副本复现，不为使本任务“全绿”修改AI业务或弱化断言。相关文件test_dictionary_interactions.py未改；测试身份见regression-source.json。

## 协作与交接

无跨角色发送；自测不声称独立QA。

## 2026-11-24：扩大回归失败的后续修复

用户另行授权排查的3项失败已修复，根因是共享模拟模型夹具继承了不适用的OpenAI Medium。原权限断言保留，完整后端1390 PASS／1 SKIP，见[ENG-20261124-021](2026-11-24-021-dictionary-test-model-config.md)。上文保留本任务当时的失败证据；本次不公开仓库。
