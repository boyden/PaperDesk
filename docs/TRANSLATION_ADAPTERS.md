# 翻译接口适配记录

按用户提供的六个地址接入；这里仅记录协议及来源，不记录用户提供的凭据。适配器为 `backend/translations.py`，发送与预览流程为 `backend/app.py`。

| 引擎 | 发送格式 | 读取结果 |
|---|---|---|
| 微软 Edge | POST，查询参数 `to`，JSON 字符串数组；自动识别时省略 `from` | `[0].translations[0].text` |
| 有道查词 | GET，`q`、`doctype=json`、`jsonversion=2` | `ec/ce.word[].trs` 的释义、音标；支持新版 `tran` 格式 |
| 有道句子 | GET，`q`、`doctype=json`、`jsonversion=4` | `fanyi.tran`；方向由服务决定 |
| 腾讯 | POST，`header.fn=auto_translation`、`header.client_key`、`type=plain`、`source.text_list`、`target.lang` | `auto_translation` 数组；检查返回状态 |
| Google 网页 | POST，`application/json+protobuf`、`x-goog-api-key`；嵌套文本／语言数组与 `wt_lib` | 返回数组中的第一个文本数组 |
| 彩云 | POST，`x-authorization`、`source` 数组、`trans_type=auto2…`、`detect=true` | `target` 字符串或数组；检查错误码 |

请求构建阶段不放鉴权值。用户确认后，后端按预览时的引擎、地址和内容发送，并注入该地址的凭据。预览期间改设置不会改变已预览的待发内容。远程失败不重定向、不切换目标；没有通过调用备用服务来验证的隐藏流程。

查词只接收用户选择的单词或短语（最多 200 字符、8 个空白分隔词）。有道句子每段最多 500 字符，其余翻译最多 3500 字符；按页保留原文和译文。超过 20 万字符要求分批处理。

协议依据（2026-11-16 查阅）：

- 微软字符串数组格式及省略自动源语言参数：[Translationer 维护者源码](https://github.com/codecodegogogo/Translationer/blob/main/Translationer.txt)。这是网页兼容接口，不是 Azure 官方计费 API。
- Google 网页请求数组及响应解析：[KISS Translator 自定义接口文档](https://github.com/fishjar/kiss-translator/blob/dev/custom-api.md)。PaperDesk 的固定凭据来自用户配置，没有复制文档中的凭据到源码。
- 有道词典字段：[MyTranslator 实现](https://github.com/baotiao/MyTranslator/blob/master/translate.py)；句子 `fanyi.tran` 字段亦见该实现，`jsonapi_s` 地址来自用户给定信息。
- 腾讯字段：[GitHub Internationalization 作者源码](https://greasyfork.org/ckb/scripts/448667-github-internationalization/code)。client_key 由本机配置注入。
- 彩云请求与语言方向：[彩云小译官方 API 文档](https://docs-preview.caiyunapp.com/lingocloud-api/index.html)。

这些来源用于编写兼容适配器，不能替代实时服务验证。当前只完成模拟服务和本机界面验证，未向上述服务发送真实翻译文本，未确认固定凭据的当前额度或有效性。
