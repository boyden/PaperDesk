# ENG-20261122-021：导入读取完整作者、用户核对作者、来源未知与安全网址

- 2026-11-22（America/New_York）；开发工程师（Claude 开发聊天）。由本聊天派出的子代理实施，本人统一全量 QA、部署与文档。开发自测，不是独立 QA。
- 交接：[HOF-20261122-023 r1](../product/2026-11-19-001-browser-pdf-import.md#hof-20261122-023-r1)（PD-LIB-016、PD-EXT-001、PD-RDR-002）。

## 原因（正式库只读）

- PH2ST 论文已不在库中：`server.log` 显示从扩展保存两次、删除两次（`ba30001a…`、`1e9645cc…`），`extension_imports` 两条为 `imported`，其 `paper_sources` 随删除移除，日志从不记录 `page_url`。以下原因由代码与库内其他论文推断，未能用该篇本身文件核对。
- **作者**：Elsevier PDF 的 Author 字段只有第一作者；`rules.pdf_authors` 只在首页作者行以 and/& 结尾时才用，Elsevier 作者行无 and，且用字母上标与 `∗`（U+2217），旧标记规则不识别，于是回落到一个名字；导入也未读 XMP `dc:creator`（Elsevier 中为完整有序列表）。全库 1173 个 PDF（只计数）：旧方法 ≤1 位作者 896 篇，新方法 494 篇；418 篇变长，1 篇变短（旧结果把机构词当作人名）。
- **来源**：打开 PDF 时其自身地址成为扩展的 `page_url`；ScienceDirect 为带 `X-Amz-*` 参数的签名 S3 链接，扩展与 `library_service.web_url` 都丢弃超过 2048 字符的地址，于是未记录、来源未知；`readerDetailsModel.readerSource` 把未知映射为“已上传 / Uploaded”。短于 2048 的签名链接则会连签名一起保存并显示——此泄露一并修复。无法确定 PH2ST 属哪种情况。
- 导入时没有联网查询，本次也未新增；唯一的 Crossref 请求在下述用户发起的核对中，经现有 Send 步骤。

## 改动

- **导入作者**（`backend/library/rules.py`、`pdf_import.py`）依次取：① XMP `dc:creator`（≥2 项且首项即 Author 字段的名字或该字段为空；去掉学位与 Prof/Dr）；② Author 字段拆分（同前）；③ 以 and 结尾的首页作者行（同前，标记新增字母与 `∗`）；④ 新增 Elsevier 式逗号列表（除末行外每行以逗号结尾，末行无逗号且其后为空行、机构或邮箱）。不确定时（省略号、列表未明确结束、非人名）保留单个名字；单作者结果不再视为必然完整，可由下述核对补全。
- **核对作者**：复用已有元数据修复流程（预览 → Send → 审阅 → 应用）。后端 `metadata_repair.py` 预览新增 `check_authors: true`，只查作者：有 DOI 时按 DOI 查一次 Crossref，无 DOI 时用现有 arXiv／DBLP／预印本线索；候选仍须 DOI、标题（≥0.92）匹配且有作者。`rules.author_completion` 判为：complete（已存名字按序都在，补入缺少的、保留已存拼写，唯一可保存）、same（无可补）、conflict（已存名字缺失或顺序不同，可能为人工编辑，只显示不写入）。应用带 `only_authors: true`，且仅当已存作者自预览后未变才写，否则提示已过期。批量修复也纳入有 DOI 的单作者论文。阅读器 `ReaderAuthorCheck.jsx`：资料中作者名后的“核对作者”，对话框显示将发送的内容 → Send → 有序列表（标出新增）→“保存作者”。
- **来源安全网址**（`rules.safe_source_url`，用于 `service.record_source`、`service.paper_source`、`integrations/extension/access.py`；扩展 `lib/paperdesk.js` 的 `safeSourceUrl` 同规则）：总是去掉片段与用户名密码；含签名参数（`X-Amz-*`、`X-Goog-*`、CloudFront Signature/Key-Pair-Id/Policy、Azure SAS）的链接整体不保存、来源保持未知；其他疑似密钥参数（token、session、key、code、password、hash、md5、sid、tid 等）删除后保留其余地址；在 2048 长度检查前清理，待导入暂存只含安全形式。已有行按安全形式显示、不改写；替换时新链接无安全形式则来源未知、旧行保留为历史。同文件去重与现有来源保护不变。无用户手动更正来源的字段（待 PM）。
- **显示**：只有本机上传显示“已上传 / Uploaded”，未知或不可用显示“来源未知 / Source unknown”；en.json 中“来源未知”的英文由 “Unknown source” 改为 “Source unknown”（该键也用作 `SelectionTranslation.jsx` 中翻译服务的兜底名称，一并变化）。

## 改动文件

- 后端：`library/rules.py`、`pdf_import.py`、`service.py`、`metadata_repair.py`，`integrations/extension/access.py`。扩展：`lib/paperdesk.js`。网页：`reader/readerDetailsModel.js`、`ReaderTools.jsx`（3 处小改）、`reader-info.css`、新增 `ReaderAuthorCheck.jsx`，`library/MetadataRepair.jsx`，en.json。
- 测试：`test_pdf_import_authors.py`（+7）、`test_paper_sources.py`（改 1 项、+4）、新增 `test_author_check.py`（6 项）、`reader-details-model.test.mjs`（+2）、`tests/extension/tasks.test.mjs`（+4）。

## 验证

- 子代理：后端 1238 项通过（1 跳过）、网页与扩展 988/988、`lint-imports` 4 项契约、`git diff --check` 无问题。
- 全量 QA `20261122-193836-363443-full` PASS 后部署 8421 `index-CTnjq84f.js`；论文 1176、笔记 4026、聊天 259 部署前后不变。**扩展需在 Chrome 重新加载**后才使用新的来源清理。
- 正式库只读计数：1176 篇中 1172 篇无当前来源行，部署后显示由“已上传”变为“来源未知”（仅显示变化，未改数据；记录来源之前的本机上传无法与未知区分）；无论文有 `local` 来源行；4 个网页来源已安全、显示不变。12 篇有 DOI 的单作者论文进入批量修复的作者核对；22 篇无作者。
- 未测：浏览器、真实 Chrome、真实 Crossref；独立 QA。没有正式数据写入。
- 另见（未改）：论文 `ffccd686` 所有作者存为一个分号字符串；PDF Author 字段含人名加机构时（如 `476da997`）现有拆分产生错误人名。

## 待用户／PM

1. 1172 篇由“已上传”改显示“来源未知”是否可接受。
2. 签名链接一律记为未知（仅路径无法打开），其他密钥参数删除后保留地址。
3. 是否增加手动更正来源的字段。
4. PH2ST 已删除，重新导入后新代码应能从 XMP 或首页读到完整作者，否则可点“核对作者”补全（用户操作）。

## 追加（2026-11-23）：阅读器“核对作者”已移除

- 用户决定移除阅读器资料中的“核对作者”入口及其专用参数，见 [ENG-20261123-006](2026-11-23-006-remove-reader-author-check.md)。批量元数据补全中对单作者且有 DOI 的论文的作者补全保留。


## 2026-11-27：PM008接续Nature真实样例，实施前plan

维护人：本聊天Codex兼任开发，仅本人增量；原Claude实现保留原归属。沿原F02／F18、PD-EXT-001及HOF-20261122-023，不另起同用途计划。来源为用户此前“直接开发／继续开发”对原18组的授权及本轮PM008执行交接；正式资料修写、网页真实请求／扩展实装／部署仍不由该授权推定。

1. 按yranzr／pfkxqk分别只读现有绑定，不把它们当一条；记录真实缺证，不猜DOI网址为导入来源。
2. 追采集→candidate去重→保存请求→后端安全过滤→新建／重复／替换来源绑定，复现可证代码缺口后最小修复。当前静态已定位先下载、后检查网页时，同PDF候选整条去重导致新pageUrl／作者不补入；正式个案是否走该序列尚未知，分开报告。
3. 先保存五条相关路径改前副本和指纹。对同URL已知文章来源和作者补缺加受控测试，保原任务ID、保存状态、权限与用户已选文件夹；不重排/删除用户已有任务，不自动保存、外发或扩权。扩展测试仅用隔离自制记录，完成后清理自有记录。
4. 作者乱码先核PDF原始元数据与网页传值，不能靠删amp／标点猜名字。已只读看到pfkxqk PDF的XMP直接包含Solamp#x000E8;ne等残缺实体，当前parser输出与已存值一致；这证明该PDF元数据本身已坏，不能仅声称补一次unescape已修真实样例。现库查不到原yranzr ID，不擅自恢复。下一步核同PDF页内可靠作者／日期与版本，缺可靠值继续未知。
5. 自测冻结源码／扩展身份和隔离后端／构建；Chrome真实官网／装载版本、签名下载、实际新导入及备份恢复沿原QA独立复测。未获得真实页／原始入参则不冒报该历史来源已经恢复，正式两条记录不改。

本机证据：archive/engineering/ENG-20261122-021/20261127-nature-chain/。首次只读元数据结果pdf-metadata-readonly.json不含论文正文／数据库副本；原始XMP中仅作者小块。计划后才改业务／测试代码；原A02固定包不再改变，现新任务差异另交候选。


实施前补充（同批）：已只读第一页题录线索，正常印刷作者为Solène Hervé／Jan Böhm，与XMP中损坏串不同；Received 25 May 2025先于Accepted 13 October 2026，Published online仍为xx占位，当前pdf_year正误取Received年份。最小修复仅新导入解析：损坏数字实体仅在解码后姓名确实出现在前两页时采用，否则原样保留；明确Published online日期优先，占位日期不以Received年份冒充发表年份。不得猜2026填正式库，不修改已有作者／年份。将用合成题录测试及当前两份只读证据验证，真实历史正式题录修复另获授权。


<a id="nature-delivery-20261127"></a>
## 2026-11-27：Nature有限修复交付（工程自测，非真实官网／独立QA通过）

六路径增量：extension/background.js及lib/tasks.js只在本次实际检查页面、同PDF URL、尚未发起保存的任务补来源／题录；保原ID、状态、位置、时间戳和文件夹。已发起、在途、需核回包、已导入或用户定向替换项不变。已有文章地址不被PDF页面降级，已有字段不覆盖，只补空项；仍需用户原Save，不自动请求／扩权。受托子代理只改这两文件及对应tasks/worker测试，先复现下载后网页候选被丢弃，修后124扩展测试通过。

本人在library/rules.py只改新导入解析：XMP作者损坏数字实体须解码后整个人名确实见于本PDF前两页，才采用；否则原值保留，作者顺序与数量不变。只读pfkxqk验证27位仍27位，其中8个重音姓名有印刷原名支持；正式已存值未改。明确Published online年优先；xx日期占位不以Received 2025冒充发表年，返回空，不猜2026。新增test_pdf_publisher_metadata.py五场景含真实本机TestClient→extension submit→SQLite当前PDF来源绑定及重放同ID，无Publisher流量。

历史因果边界：当前只读已查不到yranzr原ID；pfkxqk仍零来源行、PDF XMP原串本身损坏。已证现行去重代码可导致下载候选后来取得的来源被丢，不等于已捕获历史导入顺序、原payload或实际已装扩展身份。不猜原网址、不恢复／改写正式记录、不宣称真实官网链通过。read-only-new-parser-check.json、pdf-metadata-readonly.json、pdf-page-metadata-cues.json只含必要题录／小块作者证据，不含正文或正式库副本。

固定包`archive/engineering/ENG-20261122-021/20261127-nature-chain/nature-candidate.tar.gz`，7980235字节；SHA256 **`edfb9ef592bd93c1b6be59d2a2d853c032bf9c8296107b66200a29a8d4a2b1ec`**。1042源码清单SHA `e0ba9f1c14920ad344fbd22047bd520caada200325c4c167243391a6e24121a6`；358构建清单SHA `cb0aa2f882a099876b5125b55f62c802b6b482bdd80fc90508bf1608636aea52`；identity SHA `cd475d7d7a137a758077c4ec1cf44161e09b73532087a610e50b5ef0dc04c37b`，入口`/assets/index-ChCsatuO.js`。依赖锁及扩展manifest指纹／版本在identity.json；版本号不能代替字节身份。

- 冻结候选完整后端 **1615 PASS**，网页 **1106 PASS**，扩展 **124 PASS**，Vite build PASS；原始日志backend-all.log/web-all.log/extension-all.log/build.log。原有chunk体积及第三方deprecation warnings保留，不称零警告。
- 初次backend-all在dist完成前已导入app，11个静态导航测试404／1604通过，原日志保留为backend-before-build.log。未改断言或源码，构建后新进程整套重跑1615全部通过。改正的是测试顺序，不把首次11FAIL隐去或归为应用修复。
- 改前五文件及扩展两份原测试在before；六路径补丁owned-changes.patch、对ENG008差异a02-base-delta.json。原A02包不变，后续ENG009 A01差异不在此快照。没有在根app/dist再构建，没有新8421改动。
- 无真实扩展／Chrome／Nature网页导入、签名URL、备份重开GUI，本批均NOT_RUN；纯模型／fake Chrome worker FormData和真实隔离TestClient不是独立QA。实际extension记录未建立，无自有真实记录需清；未外发、正式资料改写、部署或Git。

提测纳入[ENG009合并材料](2026-11-27-009-data-settings-retry.md#hof-20261127-007-r1)，QA可沿PM008直接读固定包，不等待重复通知；原HOF-20261122-023仍以真实链和原样例复测决定，不由本次自测关闭。

<a id="download-source-repair-20261127"></a>
## 2026-11-27：PM011下载直接保存来源缺失修复plan

本聊天Codex兼任开发，接收MSG-20261127-PM-011，沿原F02／PD-EXT-001继续，原有限修复不记为本次已完成。用户通过PM聊天明确确认cbrmht来自Nature文章页，并批准单篇先保全后补来源；准确对象和PDF摘要见原产品证据。授权仅这一篇来源补录，不猜其他论文，不改作者／年份，不删除重导。

1. 先备份当前一致SQLite并验证，核指定paper_id／当前PDF摘要及现有来源0行；在事务内通过已部署ENG012/r3的现行record_source写唯一用户确认的web来源，前后核所有其他表／目标其他字段与PDF哈希。资料库与扩展链路修复分别记账。
2. 扩展只用浏览器DownloadItem给出的可靠referrer补pageUrl；复用现有安全过滤，空／站点根／自身PDF／不安全或无法确认的上下文保持未知，不用当前任意标签、DOI反推。补同URL未发送候选时要覆盖下载／PDF／页面检查的同类入口，保ID、文件夹及已有更可靠出处；已发送请求不重写。
3. 先固定旧ENG012/r3源码，再单独叠加下载来源改动测试，保持三档清理ENG013候选独立。真实Chrome已装扩展路径是根app/extension，开发仅在隔离副本；部署前不写入该运行目录。单独候选不能混入尚在开发的三档协议。
4. 测纯检测→真实FormData→隔离TestClient→SQLite同ID当前PDF来源，覆盖重复、取消、重试、PDF／网页／下载来源优先级及安全过滤。无外部请求的测试与实际Chrome／Nature／正式8421分开，修复后交QA按原流程独立复测；自有扩展测试记录清理。

负责人本聊天Codex（兼任开发）。纽约时间11/27 19:45前完成单篇补录及核对；20:00前交独立来源修复固定候选、自测及提测材料。QA完成时刻由QA确认，目标20:45前取得限定结果、相关QA通过后21:00前交付实际已装扩展；若未取得通过，20:45在原记录列实际缺项及新日历时间，不跳过QA。ENG013三档清理原12:00／15:00目标不自动顺延。

<a id="msg-eng020-receipt"></a>
### MSG-20261127-ENG-020：接收PM011及分批安排

回复MSG-20261127-PM-011。接受原来源任务P1，负责人本聊天Codex兼任开发；上述19:45单篇／20:00固定候选，独立QA时刻由QA确认，通过后成套交付实际扩展及8421核对；不混入开发中的三档清理协议。仅共享文件落盘，未工具发送，未代签QA接收。证据目录为archive/engineering/ENG-20261122-021/20261127-download-referrer/。

<a id="download-source-candidate-20261127"></a>
## 下载来源增量固定候选与单篇结果（2026-11-27）

**正式单篇补录完成，链路修复待独立QA。** cbrmht的当前PDF来源已补为用户确认的Nature文章页。先对当时一致数据库做在线备份，再实际还原至独立文件、逐表核对；事务只新增目标paper_sources一行，另外42表及所有其他来源行完全一致，目标PDF完整SHA-256未改。未删除／重导，不改作者、年份、ID或其他论文。证据：[单篇结果](../../archive/engineering/ENG-20261122-021/20261127-download-referrer/single-source-result.json)、[浏览器核对](../../archive/engineering/ENG-20261122-021/20261127-download-referrer/single-source-browser.json)。私有恢复依据在同目录private，库及凭据不打入候选。

已在**实际Chrome／8421**新建自有阅读器页核Details→Source，并实际刷新后仍见同一Nature链接、PDF正常渲染；自有页1132833214已关闭，其他用户页未刷新。两次浏览器控制中断后均从实际页状态恢复核实，没有把中断或单次尝试算通过。此验证仅是单篇数据可见／重开，不是下载→保存链路或独立QA通过。

### 固定身份和增量

- 唯一提测包：[source-candidate-r1.tar.gz](../../archive/engineering/ENG-20261122-021/20261127-download-referrer/source-candidate-r1.tar.gz)，8,908,082字节，SHA-256 **`b9ce9a7e0360937941b8c13934f66ca76f58acad36cc6381475b5f88c4e25947`**。
- 1050源／360构建；源码清单SHA `f7d68a9c4a1a6484b292039b4bd22308837c63b7ea9dd68685e07f718a214608`；构建清单SHA `5f722f592e52d8e74d03c9694e08066e31c514565e29642a045265d9a5f33f66`。清单沿原字典格式；后端／网页构建与已部署ENG012/r3逐字节一致，入口仍`index-DW4_sRMj.js`。依赖锁未变，包不含依赖树；复用已安装锁匹配依赖。完整[identity.json](../../archive/engineering/ENG-20261122-021/20261127-download-referrer/identity.json)及[candidate-result.json](../../archive/engineering/ENG-20261122-021/20261127-download-referrer/candidate-result.json)。打包前两份格式调整草包只作本机打包过程证据，不是已交QA候选，不改本包。
- 相对ENG012/r3仅5路径：业务为extension/lib/detect.js、lib/tasks.js；测试为新增download-source.test.mjs、test_download_source_pipeline.py及worker.test.mjs追加真实fake Chrome事件流。**不含ENG013开发中的数据保留／地址／请求协议。** 原已接收ENG012及其他候选不撤回。
- 修复只用当前DownloadItem给出的referrer，复用safeSourceUrl；没有referrer、只有站点根、PDF自身、非HTTP、应用自身或带不可保留签名时保持未知。下载与PDF响应先后到达时，只补未发送同URL候选，保ID、顺序、时点、文件夹；不替换已知文章页，不动已发／不确定／已结束任务。没有扫描其他标签、推导DOI网址或新增点击／权限／网络查询。

### 自测与未测

- 固定源码扩展129 PASS，含真实fake Chrome downloads.onCreated→候选→原Save→FormData及重复事件不再提交；不是已安装Chrome扩展。日志extension-tests-final.log。
- 关联后端57 PASS，含Node实际检测及FormData构造→真实隔离TestClient multipart→SQLite当前PDF来源→同请求重放同ID，以及安全来源、导入和元数据回归。日志backend-tests.log。无Publisher请求／真实模型流量；原生Chrome、Nature下载、实际已装worker身份和端到端保存仍NOT_RUN。
- 网页与后端业务代码完全复用已部署ENG012/r3；本批没有冒称重跑全部网页／后端。GUI仅前述正式单篇来源显示。构建未重做，因为无网页改动且360构建文件逐字节一致。
- 实际Chrome扩展运行目录仍保持当前正式版本，本修复只在隔离候选；相关QA通过后自动更新该目录并重新加载，核真实已装worker及8421。普通删除／重试、权限和来源安全仍以原流程独立复测；其他F02作者／年份及历史缺源不据此关闭。

### 恢复与后续

单篇回退可从私有恢复库取该paper_sources原记录（本次原为0行），仅在确认当前来源仍等于本次绑定且用户未后改时删除本次那一行；不以整库覆盖回退单篇。整体恢复库也已实际还原核查，后续新增用户工作不得被旧库覆盖。候选回退为ENG012/r3四个扩展相关文件的原字节（只需恢复实际改动的两个业务文件），不回退本次已获授权的正式来源补录。

<a id="msg-eng021-source-handoff"></a>
### MSG-20261127-ENG-021：固定来源增量可测

以下为待发准确正文；需要用户Send，当前仅共享文件落盘，未工具发送、未代签接收。

```text
MSG-20261127-ENG-021｜原F02／HOF-20261122-023下载入口增量｜ENG → QA／PM
回复 MSG-20261127-PM-011。

下载直接保存来源修复已形成固定候选：/Users/boyden/Documents/PaperDesk/archive/engineering/ENG-20261122-021/20261127-download-referrer/source-candidate-r1.tar.gz；SHA256 b9ce9a7e0360937941b8c13934f66ca76f58acad36cc6381475b5f88c4e25947。1050源／360构建，基于已部署ENG012/r3，仅detect.js／tasks.js及3个测试文件变化，不含ENG013开发中的三档协议。自测129扩展、57关联后端通过；实际已装扩展下载保存链仍NOT_RUN，不能据此关闭P1。

cbrmht已按用户确认的Nature文章页完成单篇补源：先备份并实际还原，事务仅新增一条当前PDF绑定的paper_sources，其余42表、其他来源及PDF哈希核对未变；实际Chrome阅读器刷新后来源链接可见。此项与整链修复分开验收，不改其他题录或删除重导。

请核固定包、锁和运行身份，按真实已装Chrome扩展→下载直接Save→请求／数据库／当前PDF绑定→实际8421刷新重开复测，覆盖网页／下载／PDF顺序、重复／取消／重试、安全过滤及资料保全。接续QA已回复的11月28日14:00首轮目标；若可提前请直接接测。相关通过后自动交付实际版本；旧未测与失败保留，不代签通过。材料已提前齐备，原三档交期不自动顺延。

工程及恢复证据：/Users/boyden/Documents/PaperDesk/docs/engineering/2026-11-22-021-authors-and-safe-source.md#download-source-candidate-20261127
```

QA现已明确目标11/28 14:00首轮。原今日21:00实际交付目标依赖提前取得QA通过，目前不具备该依赖；相关通过后自动部署，目标首轮通过后1小时内完成实际版本和浏览器核对，不为时刻越过门槛。若QA首轮仍失败则立即修复并给新的具体交期。原ENG013排期不自动顺延。


### MSG-20261127-ENG-021实际送达

2026-11-27T19:40:07.287394-05:00 用户明确Send后，上述准确全文经send_message_to_thread分别送达QA（01a1eb3a-005b-7590-a56f-55af3d64b4ca）及PM（01a1eb30-69c1-7e83-beac-614003e4c5ce）。两次工具返回成功；这不是对方接收或独立QA通过。原固定包未改。
