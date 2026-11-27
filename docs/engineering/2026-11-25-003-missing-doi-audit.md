# ENG-20261125-003：全库缺失DOI核查与补齐

- 2026-11-26续办：用户Send明确批准冻结186项预览及确认后补空DOI，bbeqks／flyqde仍排除。开始前重核预览SHA、当前186条仍空，已新建一致性启动备份；执行证据固定archive/engineering/ENG-20261125-003/approved-20261126。115个arXiv精确版本页与71个冻结题名分别执行，正式写入前再留备份并由主代理统一MCP CAS／读回；不将查询成功直接当匹配。
- 2026-11-26最终结果：186项已全部查询，161条已确认的arXiv预印本DOI经MCP条件写入并读回，空DOI196→35；25项未确认留空，指定两篇完整行不变。42表和192份PDF保全核验通过；完整结果、证据及备份见文末。本次没有新增确认的正式期刊／会议出版DOI。

- 日期／时区：2026-11-25，America/New_York；架构师兼任开发，自测非独立QA。
- 用户目标：两篇会议稿bbeqks／flyqde DOI继续留空；检查库内其他空DOI，确认后补齐，备份／核对／记录；新联网查询必须先预览。
- 关联：PD-LIB-003；既有全库流程docs/architecture/03-features/03.13-metadata-repair.md，前任务[ENG034](2026-11-24-034-empty-journal-audit.md)、历史题录证据ENG-20261119-016。角色通信入口docs/COMMUNICATION.md已查，不混入其他PM交接。
- 基线：正式1177篇、空DOI196篇；本轮不改已有DOI或其他字段，不新增产品能力。

## 计划

只读盘点全部空DOI，排除指定两篇及示例／说明书等非目标资料。先核本地ReadPaper题录、已存Source及以前已获授权取得的原始题录／API响应；只对作品、版本与DOI归属明确且当前仍空的条目生成补齐集，先一致性备份，再经PaperDesk MCP expected_fields条件更新及读回。现存来源不足的整理成确定服务／完整查询内容的预览，在用户Send前0次新联网。预印本DOI不冒充正式出版DOI；不从前缀或正文参考文献猜值。

## 实际实施及证据

原始档案固定archive/engineering/ENG-20261125-003。此为全库新目标，沿ENG003续办，ENG034保留此前两篇留空与四条预印本DOI结果。以下只读盘点与预览是11-25阶段记录；用户11-26 Send后的执行及最终结果在文末，不把未匹配称为无DOI。

## 只读盘点实际结果

执行`app/.venv/bin/python -B archive/engineering/ENG-20261125-003/audit-local-doi.py`：正式1177篇中196篇DOI为空，其中115篇现Venue为arXiv。逐条检查ReadPaper原始题录中的doi／metaDoi／userEditedDoi及已存Source，无可靠非空DOI值；196份PDF Info／XMP也没有可用DOI候选。复用ENG-20261119-016的Crossref原响应（1174题名历史批次）、arxiv-no-doi-api-audit、arxiv-api-responses、arxiv-extra-api-responses及三份既有核验计划，按当前论文ID或规范化完整题名定位；没有尚可直接补入的确定候选。原始本地题录／元数据只在private/inventory.json、offline-candidates.json，正文不进入可维护记录；本轮没有重发历史查询。

本地原始题录／已获缓存仍不能确认后，执行`app/.venv/bin/python -B archive/engineering/ENG-20261125-003/audit-first-page-identifiers.py`，只读核查192份非指定／非示例说明书PDF首页，寻找本篇刊头标识及可供查询的arXiv编号，不在参考文献中猜DOI。2个印出DOI的文件为补充材料：wyqyba的10.1148/radiol.2021210738与ltgclk的10.1038/nature11412指向母论文，不能作为附件本身DOI，均未写入。共158份具有位于页边／顶部的本篇arXiv编号，无多编号歧义、无读取失败；其中113份现Venue为arXiv，另45份已有会议等Venue。另2份arXiv文件无本篇印章，保留历史API精确题名候选作待核线索，未先认定其DOI。

本轮确认更新集为空，0次MCP写入／直接SQL写入、0次新外部请求；bbeqks与flyqde继续为空。没有为了完成数量而构造10.48550标识符或套用母论文DOI。此前用户明确要求补可确认的预印本DOI，本批同样区分预印本与正式出版DOI，实际登记须由返回的可靠记录确认，不能靠arXiv前缀推算。

## 11-25联网预览与当时授权边界

执行`app/.venv/bin/python -B archive/engineering/ENG-20261125-003/prepare-network-preview.py`，生成[完整可读预览](../../archive/engineering/ENG-20261125-003/network-query-preview.md)及[精确请求JSON](../../archive/engineering/ENG-20261125-003/network-query-preview.json)，状态均为not_sent。JSON SHA256 `4cc7a73b0a194785278496d78e6061562c149f23edda473b9480dbf2ba6d51f2`。固定186项：

- 115次GET arXiv官方abs版本页，精确URL逐条列明；113个编号来自当前PDF本篇印章，2个来自之前已取得的API精确题名候选，取回后仍需核作者和版本。
- 71个完整题名网页搜索，查询词逐条冻结；已有会议Venue的45份带arXiv印章论文也走该组，优先核正式会议／出版记录，避免只得到预印本DOI便当正式出版DOI。
- 仅发送精确URL中的公共arXiv编号或完整题名；本地短ID仅用于预览定位，不发送作者、PDF、正文、笔记、路径或凭据。允许后续只读已定位结果对应的公开出版社／会议／作者及DOI题录页面，不自动构造其他搜索词。每字段确认后停止，写前重新核对并备份实际当前库，再MCP CAS／读回。

排除10项：用户指定留空的2会议；示例omhbpx与试剂盒说明书nxjnxa；4份补充材料euuiat／gmmicg／wyqyba／ltgclk；新闻稿kqrzph与行业报告dxibpy。完整名单及理由写入预览，未丢弃这些用户资料，也不把附件母论文或整本会议录DOI填入。学位论文／书籍章节仍列入搜索，仅在能明确标识本条学术作品时登记，不拿URN／ISBN代DOI。

11-25预览时尚无对186项的Send，因此当时未执行；旧ENG034批次批准未用作新查询批准。11-26用户明确Send后按同一冻结内容执行，未新增搜索词。

## 11-25只读阶段备份与核验

已通过SQLite backup API新建private/library.sqlite3一致性副本，integrity_check=ok，SHA256 `2c9fa8f82edbe01911c098a26770870187ec22413d0b2d57ab4ee964dfc39268`，时间与计数在inventory-summary.json。与前一任务指纹相同是期间库数据未变，本轮为不同档案路径的新副本，没有覆盖前一备份。目录0700／私有文件0600；不将数据库、题录原行或论文正文纳入Git。

执行`app/.venv/bin/python -B archive/engineering/ENG-20261125-003/verify-offline-audit.py`通过，verification.json：备份与当前42张表逐行摘要完全一致，192份PDF重算SHA均不变；论文1177、笔记4026、聊天303、翻译110，空DOI仍196；指定2会议DOI仍空，预览不包含这2条，精确请求仅含允许字段。备份／当前库integrity_check均ok。此为数据只读自核，非独立QA；未运行不相关产品全量测试，未改业务源码、依赖、构建／部署，无需重启。

11-25阶段没有正式写入，一致性备份及原始证据保留；11-26实施前另做新备份，未用旧库覆盖用户工作。功能状态只在docs/FEATURE_STATUS.md维护。

## 11-26授权查询与正式DOI补齐

用户原文：“Send，按这186项预览继续查询，确认作品和版本匹配后补齐DOI，做好备份、核对和工作记录；指定留空的两篇不要改。”本聊天以架构师兼任开发执行资料维护；三个只读子代理分摊71个已冻结题名检索，主代理处理115个精确arXiv版本页并统一正式写入。没有让子代理改正式库、共享源码或Git。此为人工确认资料补齐，不是解析器新功能。

授权批次证据固定在[approved-20261126](../../archive/engineering/ENG-20261125-003/approved-20261126)。115个arXiv页面均实际取得HTTP 200；71个完整题名搜索逐项保存原查询及结果。只沿已定位的公开来源和版本链接追加只读核验，没有新增搜索词，也没有发送PDF、正文、笔记或本地路径。DOI取自官方显式记录，不通过编号前缀构造；不能仅凭相似标题或正式会议Venue判定版本。

第一批159条写入前，已核本地标题／作者、当前PDF自己的arXiv标识及对应官方版本；两份没有标识的PDF另与官方文件作字节一致比较。随后对原27个未确认项逐条复审，16项有既有预印本候选并核公开PDF，其他11项没有可继续绑定的既有候选。只有两项达到追加标准：FixMatch（aijoho）本地21页与官方2001.07685v2字节完全相同；Learning to Balance（gifgfp）与官方1905.12917v2的15页逐页文本完全一致，仅去除本篇arXiv边栏标记、Unicode NFKC及空白。没有采用相似度阈值、删正文／标点、跨页重排或改写来凑匹配；其余25项继续空值。旧版页面元数据可能指向最新版的情况由版本核查拦下，实际旧版核对沿页面明确带v的PDF链接完成。

最终161条全部为arXiv记录级**预印本DOI**，涵盖已核对的本地版本；并非161条正式会议／期刊出版DOI，也不是版本专属DOI。完整已补齐及未确认名单、论文链接、DOI链接、证据指针见[结果索引](../../archive/engineering/ENG-20261125-003/approved-20261126/doi-fill-results.md)。未确认不等于宣称无DOI。原预览排除10项继续不动；其中bbeqks／flyqde全行及空DOI均保持原样。全库空DOI从196减至35，即本批25未确认＋原排除10项。

正式写入逐项采用PaperDesk MCP：先get读取当前空doi，只patch doi，expected_fields精确为读取的空doi；每条固定唯一request_id（ENG-20261125-003-短ID-doi-20261126-01），随后get读回核对。161次均成功、无条件冲突、无覆盖已有DOI。实际读前／写入／读后响应、操作ID及changed_fields保存在private/mcp-短ID.json；写入前started回执也已保留。没有直接SQL改资料。

## 11-26备份、最终核验、恢复与交付限制

本阶段通过SQLite backup API建立启动副本、首批写入前副本和追加两条前副本，均为当时一致性快照，未复制运行中的裸数据库文件。正式文件、时间和SHA见authorization-and-start-backup.json、write-backup-receipt.json、supplement-backup-receipt.json：

- 首次写入前private/library-before-write.sqlite3，SHA256 `a1e1a803e8974e5cedf49cab3e70ebd640dba3812171fcbe79e81842eb9035cd`。
- 追加前private/library-before-supplement.sqlite3，SHA256 `545aa7e1aaee2bb9df21af3c04811528f041f3bf495c637063902ee56c10edbc`。
- 数据库及MCP原始响应放private，目录0700／文件0600；首批159条的请求、结论、核验、结果报告另外保留first-pass证据，现行结果为161条，历史快照不充当调用入口。

最终执行`app/.venv/bin/python -B archive/engineering/ENG-20261125-003/verify-approved-writes.py`：PASS。固定186项覆盖完整；161份MCP响应均读前空值、changed_fields仅doi、读后目标值一致，操作ID唯一。与首批写入前一致性备份比较42张业务表，仅papers及mcp_operations变化：papers恰161行仅doi／updated变化，其他40表逐行摘要相同；论文1177、笔记4026、聊天303、翻译110不变。192份原PDF重算SHA全部不变；指定两篇全行不变；备份及当前库integrity_check均ok。verification.json保留最终机器可读结果和逐项操作证据。

执行`app/.venv/bin/python -B archive/engineering/ENG-20261125-003/make-doi-results-report.py`生成结果索引；冻结请求和执行脚本SHA、Git HEAD参考值见execution-manifest.json。此轮仅资料更新和本记录／索引／功能状态记账，没有业务源码、依赖或构建变更；共享工作区其余差异不是本轮成果。没有部署或重启，8421读取同一正式库即可看到新DOI。

如需撤回，先读取当前值及后续修改，仅对仍等于本批目标DOI的字段用MCP条件恢复原空值；如有冲突保留用户新值并单独核对，不用旧整库覆盖后续工作。本轮未执行撤回，也未在正式库演练整库恢复。此为资料维护自核，非独立QA；没有进行无关功能全量回归或GUI验收。未Git暂存／提交／上传、未发送角色消息；新到PM三项排期催办沿原队列保留，不能以本DOI工作替代其交付。
