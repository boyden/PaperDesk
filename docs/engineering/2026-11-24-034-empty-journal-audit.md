# ENG-20261124-034：全库空期刊识别缺陷复查

- 2026-11-25用户要求重启：原8421服务已停止，已启动PID53105；中断后再次确认health.ok=true及127.0.0.1:8421监听正常。执行回执archive/engineering/ENG-20261124-034/restart-20261125-110413/receipt.json为running_verified。此次仅启动既有版本，未发送待批查询。用户指出流程过重，普通重启后续采用直接操作＋健康检查。

- 日期／时区：2026-11-24，America/New_York；本聊天架构师兼任开发，自测非独立QA。
- 用户范围：检查已有journal识别是否有bug，从PDF能确认的补齐；备份／测试／记录，需联网的先预览，不增加新功能。
- 关联PD-LIB-003；前次单例修复与8421部署见ENG033。固定角色通信入口docs/COMMUNICATION.md已查，原记录沿各自编号保留。
- 基线：正式1177篇，空journal11篇，均有PDF。先SQLite backup API一致性备份，integrity_check=ok，private0700／文件0600；SHA及原行在本机archive/engineering/ENG-20261124-034。

## 计划

只读检查11篇实际PDF及SHA，对比现行解析、XMP／Subject／首页真实刊头，区分旧记录未补算和现行规则仍漏；不从出版社、DOI前缀或正文引用猜刊名。发现现有规则缺陷才做最小修复与合成回归，不新建产品入口。可靠的当前空字段经MCP读取、expected_fields条件更新、逐条读回；人工值不覆盖。未确认的只列联网服务／实际待发字段预览，未获Send不发查询。本人改动／测试／源码身份／数据影响／恢复方式完工追加。


## 实际排查结果

11篇空journal均有实际PDF，逐一只读核SHA、XMP、Subject、首页刊头及后续页边出版标记。现行ENG033解析对11篇都返回空：其中kcimzs确为漏识别，其余9篇未找到本篇可靠刊名／发表声明，nxjnxa为试剂盒说明书，不应造一个期刊值。此轮是既有PD-LIB-003缺陷排查，不新增产品能力／入口／PD或功能数量。原始元数据／页边摘录只在private，正文不进可维护档案。

kcimzs的第1张为插画封面；第2张有本篇DOI、Cancer Discov出版题录及“本篇补充资料在Cancer Discovery”说明，页脚印JUNE 2022 CANCER DISCOVERY | 1519；第3张反向页脚1520 | CANCER DISCOVERY JUNE 2022，后续多页一致。以PDF技能完成图像核对，Poppler重绘第2张确认版面／页脚，不把下载水印、引文或出版社当刊名。PDF SHA及最小证据在audit-results.json与private/page-evidence.json；PNG证据在private。原文附件没有修改。

其余9篇常见为作者稿／会议稿／预印本样式，部分已有DOI，但DOI前缀及书签、所引文献不能证明所附PDF的发表载体；全部保留空值。不因为“尚未找到”认定没有发表。说明书nxjnxa也保留空值，不纳入期刊联网查找。OCTCube-M元数据含草稿文件名，联网预览改用PDF印出的实际题名，排除本地显示名的OCTCube-M前缀，不发送作者／单位。

## 既有识别bug修复与自测

根修改backend/library/pdf_import.py与rules.py：保留既有XMP／Subject／首页证据优先级，只有仍无Venue时检查前3张物理页的顶部10%／底部8%紧窄页边。候选必须完整符合“月份 年份 刊名 | 印刷页码”或反向格式，至少2张不同物理页＋2个不同印刷页码给出同一刊名及年份；出现冲突则不猜。正文、单张、重复印刷页、晚于第3张、出版社负例均拒绝。只修封面导致的现有解析缺陷，不扫描整篇引文补刊名，不改变已有手工保护规则。

命令：`cd app && PYTHONPATH=. .venv/bin/python -m pytest tests/backend/test_venue_recognition.py tests/backend/test_pdf_metadata_guess.py tests/backend/test_pdf_import_authors.py -q`，37 PASS，0 FAIL，1.88秒；只既有Swig警告。3项新增合成回归涵盖封面及两个页脚方向、已有结构化信息优先、单条／正文／冲突／重复页／晚页／出版社拒绝与重复导入同ID。未将真实论文正文写进测试。修后只读重跑全部11实际PDF，只有kcimzs新增CANCER DISCOVERY，其他10仍空，不把测试子集称全量／独立QA。

## 正式补齐与保全

用户明确授权从PDF可确认的补齐。初始SQLite backup API一致性副本integrity_check=ok；private0700、文件0600，SHA见backup-receipt.json。写前再核当前PDF SHA和空journal，MCP get_paper读取后用expected_fields journal为空，仅patch journal=Cancer Discovery，request_id ENG-20261124-034-kcimzs-journal-01。操作1a7f09a5f47844029399d0ed989c9ea8成功、changed_fields仅journal，随后MCP读回。PDF全大写刊头与本篇混合大小写声明共同确认Cancer Discovery，不按DOI猜；未改其他字段／PDF／笔记或已有刊名。手工确认来源按原MCP规则为manual，不伪称旧导入已自动正确。

全库仍1177篇，journal空值11→10；另外10条原空值未动，其中9待查、1非期刊说明书。before原行与DB在private，mcp-write-receipt.json及after-audit-checks.json为写入／读回证据。必要撤回应读最新值后只CAS撤回本字段；不得用整库旧备份覆盖用户后续工作。本轮未执行回退。

额外观察：kcimzs已存year为2023，PDF题录是2022；本轮只获journal补齐范围，没有顺带改year／作者／其他题录，也未把该差异算成期刊修复成果。后续若排查年份，需另按其实际版本证据核对。已有DOI不会在本轮自动外发。

## 现有bug修复部署到8421

相对ENG033已部署992文件，仅pdf_import.py／rules.py／对应测试变化；固定清单deploy-8421/source-manifest.json，SHA256 `750bc9a3efbc50fbe69d4833cd192701c005ee5f33f89840d7143389e8da2a29`。没有改前端、schema或其他并行工作。沿现有实际使用版本修正解析后，正常重启16320→20853，先确认退出再以SQLite backup API一致性备份及私有配置副本，旧已部署后端核SHA保存供回退。

执行`app/.venv/bin/python -B archive/engineering/ENG-20261124-034/deploy-8421/restart.py`成功；新health PID20853和同进程runtime-proof一致，分别只读解析原aemkkn为The Journal of Pathology、原kcimzs为CANCER DISCOVERY，合成题录及出版社拒绝也通过；不向正式库导入测试论文，无新增测试接口。静态前端仍ENG030资源且SHA不变。

重启前后所有业务表逐行摘要一致，changed_tables空；papers1177、notes4026、chats301、translations110。PDF路径／大小／mtime和业务配置／连接JSON SHA不变（server.json只更新PID）。原journal补齐后再作部署备份，因此部署自身没有再改题录。证据及两DB备份SHA见deploy-8421/receipt.json；私有before/after和原配置不进工程正文。回退准备为旧源码＋当前保全库，无schema变化，不覆盖用户新资料；没有试做回退。首次py_compile因环境指定系统缓存目录无写权限未完成，改为ast.parse无缓存语法检查通过；37项pytest与实际启动均成功，不把缓存检查失败记成PASS。

## 联网查询预览（本轮未发送）

9篇实际标题查询的最终内容在同编号archive的network-query-preview.md／network-query-preview.json；下方为可调档链接：[完整预览](../../archive/engineering/ENG-20261124-034/network-query-preview.md)。计划仅Crossref Works API GET `/works`，每条query.title为所列完整标题、rows=3；只发送题名，不发作者／DOI／PDF／笔记／批注／路径／来源网址／凭据。没有自动扩展换源；取得候选还需核同作品／版本，不能将正式版信息直接套给未确认版本。

用户要求先预览，当前没有Send，所以0次联网。预览正文将在本轮最终回复完整呈现，待用户明确批准后才能执行；此记录不充当批准。本轮未Git提交／推送、未向其他角色外发。新收到PM-017 Citation交接保留原HOF-010队列，本轮没有切换到该任务或混入其代码／需求，避免偏离用户期刊缺陷排查目标。


## 用户Send批准九个标题后的执行

用户明确说“Send，按这9个标题查询，确认匹配后补齐期刊，做好备份、核对和工作记录。”原预览的Crossref endpoint、query.title及rows=3不变；原“未发送”段落保留为批准前事实。本轮仅查询并补已确认的空journal，不扩大到改作者／DOI／年份、其他服务或后台部署。新一致性备份与实际请求／原始响应分别在approved-crossref/private和approved-crossref；批准时间以该目录authorization-and-backup.json为准。判定须核正式标题、作者及已知DOI／版本关联，搜索排名不算匹配证据；不确定项不写。写入经MCP expected_fields，逐条读回，末尾追加实际结果。

### 已批准查询的实际结果与正式补齐

续办于2026-11-25（America/New_York）。9个完整题名均已发送到原批准Crossref Works API，query.title与rows=3逐字复用预览；没有发送作者、DOI、正文、笔记或路径，没有换源、跟随跳转或扩大查询。首轮3个200、6个429；等待后限速串行重试原6条，均200。共9个唯一查询、15次HTTP尝试，最终没有仍受阻的请求；成功只代表取到候选，不等于匹配。原始响应与逐次请求见approved-crossref/*-request*.json、*-response*.json及results.json／retry-results.json；逐篇判定为match-decisions.json。

| 论文短ID | 核对结论 | 本轮正式操作 |
|---|---|---|
| lhxnki（NuCLS） | 已存DOI与Crossref完全一致，NuCLS特征标题及首尾作者／作者序列支持同作品；正式标题有修订 | 空journal补GigaScience |
| wcrpfc（CellOT） | 已存DOI及规范化标题完全一致；正式记录的has-preprint与返回预印本DOI一致，预印本八作者对应本地，正式记录新增一位作者 | 空journal补Nature Methods |
| pmdfuy | 第2候选DOI、标题及三作者顺序均匹配，但container-title为空；同题另一SSRN DOI不能替代 | journal保留空，不按前缀或publisher猜 |
| bbeqks | HER2候选作者有重叠但题目及作者名单不同，未证实版本关系 | 保留空 |
| flyqde、ganlel、gwnuei、pxjmld、sxtwqe | 原批准的各3条候选均不够确认本作品；相关主题／部分作者重叠不能据此补刊名 | 5篇均保留空 |

两篇补的是本地已经关联的正式DOI记录的刊名，不将附带的旧作者稿／预印本认定为正式出版PDF；没有替换PDF、修改标题、作者或年份。NuCLS和CellOT现存year仍2021，与正式记录的2022／2023差异如实保留，此轮未获改年份范围。其余6篇无可靠匹配与1篇匹配无刊名分别记录，未宣称“没有发表”，也没有新增未经预览的查询。

### 备份、条件写入与写后验证

发送前以SQLite backup API新建一致性副本approved-crossref/private/library.sqlite3，integrity_check=ok，SHA256 `631496c0729f0d07f13d123a2f7eea09f75b05c864256ea637d0558a80e2681c`；冻结预览SHA256 `899f1903c26440cfc4dcc751ad7db0ce298dcee39c69dd9b9697d373f1e45854`。授权范围、执行时间和备份指纹见authorization-and-backup.json，9篇原行、MCP读前／写入／读后响应保存在private（目录0700，文件0600），不将数据库或论文正文纳入Git。

MCP逐篇get_paper确认空值后，仅patch journal，以expected_fields={journal:""}防止覆盖当前值。request_id分别为ENG-20261124-034-lhxnki-crossref-journal-01与ENG-20261124-034-wcrpfc-crossref-journal-01；operation_id分别为b1a81273f6ea427f8a846c0c5d5788f3、9faa7a6a9c794172b736a5284fe9d0a1。两次返回changed_fields仅journal，之后分别MCP读回刊名一致。正式库SQL只读，没有直接SQL写库。

执行`python3 archive/engineering/ENG-20261124-034/verify-approved-journals.py`通过，证据approved-crossref/verification.json：1177篇论文数量不变，空journal从10降至8；全库只这2条paper变化，列为journal、服务自动updated、journal_provenance=manual。其他40张表逐行摘要相同，仅mcp_operations另增加操作留痕；9份原PDF重算SHA与原审计一致。笔记4026、聊天301、翻译110保持不变，当前库integrity_check=ok。此轮没有业务源码／依赖／构建变化，沿上节已部署8421源码身份；无需重启，MCP修改已进入实际8421所用库。自测是数据核验，未冒称独立QA或浏览器视觉验收；没有重跑不相关全量代码测试。

恢复：私有备份与逐篇原字段均保留；如需撤回，先MCP重读最新记录，核对目标刊名及期间是否有用户更新，仅对确认的这2个journal执行条件撤回，不用旧整库覆盖新增资料。本轮未执行回退。没有Git提交／上传或额外角色发送。续办期间收到Citation的PM-001／HOF-010 r2，仍留原队列待单独接收，不混入本次期刊任务。

### 用户继续查看后的剩余七篇复核

2026-11-25用户要求继续查看，沿原ENG034续办。先核角色通信入口、工程索引及本记录；仍处理剩余7篇期刊，不混入Citation开发。只读复核这7篇全部PDF文本、前两页及文中发表标记／DOI链接，核首页渲染图；均未新增足够的本篇刊名证据，文后参考文献的DOI／arXiv标识不套用为本篇来源。原始迁移readpaper_sources逐项核venue／graphVenues／metaVenues／displayVenues、原生DOI及BibTeX等字段，无可恢复的非空题录；本地其他有刊名论文也未找到标题相似度超过0.73的候选，该阈值仅用于发现线索，不作为排除同作品的充分证据。

7份PDF重新核SHA与首轮审计一致、当前journal仍空；没有新增正式写入或网络请求。私有文本／结构化命中／迁移源字段检查／七张首页及联系图为private/remaining-review，receipt.json记录当前值与预览SHA。首次联系图脚本因app环境无PIL未完成，随后用已有PyMuPDF生成并实际查看，未安装依赖或改业务代码。核验为开发只读复核，不是独立QA；数据库未变，无需新增写前备份或部署，前述备份保留。

准备追加7条Crossref查询，最终内容固定在[剩余查询预览](../../archive/engineering/ENG-20261124-034/remaining-query-preview.md)及remaining-query-preview.json，尚未发送：仍只发原7个完整标题，参数从query.title／rows=3改为query.bibliographic／rows=20以扩大候选集合，不换服务、不发作者／DOI／正文／笔记／路径。按AGENTS外部提交规则，参数及最终请求内容修订后须先展示本次预览并收到新的Send；先前9条批准不在这里冒充修订批准。批准后顺序查询、逐一核作品／版本，匹配并返回明确刊名后再做新备份、MCP CAS、读回和全库差异检查；不保证每篇一定有可补刊名。

### 剩余七题Send后扩大候选查询完成

2026-11-25用户明确说“Send，继续查询剩下7篇，确认匹配后补齐期刊，做好备份、核对和工作记录。”按上节最终预览执行，旧“尚未发送”保留为批准前阶段事实。执行脚本query-approved-remaining.py核冻结预览SHA256 `8019a16e39198be35a4a7caa3989ca36fabb58927667e1726b75f2f133c335cb`后，仅发送7条Crossref GET /works，query.bibliographic为完整题名、rows=20；顺序限速，7次均200、无重试，收到140条候选。没有换源、自动缩写标题、发送作者／DOI／PDF／正文／笔记／路径或新增外部请求。

查询前以SQLite backup API新建approved-remaining-crossref/private/library.sqlite3，integrity_check=ok，SHA256 `3a555766a77be2a017c4973453ac3828c4697b923b6804afd9a14e240ff7baa7`。授权、实际时间及备份指纹见同目录authorization-and-backup.json；7篇原记录及最终MCP读回放private（0700目录／0600文件）。没有覆盖旧批次备份或预览。

实际结果：本轮新增journal **0篇**，没有为了补满而套用相关论文／摘要刊名。140候选题名、类型、作者、DOI、刊名及标题比较线索在candidate-audit.json；最终判定见match-decisions.json，各原始响应／请求在*-response-1.json／*-request-1.json与results.json。规范化题名相似度与同姓命中只用于筛选，未作为自动确认条件；对相关候选再对照已取回摘要及本地稿。

| 短ID | 本轮进一步发现 | 写入结论 |
|---|---|---|
| bbeqks | Applied Sciences候选10.3390/app10144728与本地稿共享5位作者、HER2SC／TCGA-BRCA及83.3%／53.8%结果，是强相关研究线索；但本地为另题名的2页5作者稿，候选为7作者期刊论文，没有本篇DOI／发表声明／明确版本关联 | 不把同研究直接等同同题录，保留空 |
| flyqde | 20条结果无可靠的本题名／作者对应 | 保留空 |
| ganlel | 找到同团队Cancer Research与JCO增刊会议摘要，但与本地33页全文题名／作者不一致，未证明对应发表版本 | 不把会议摘要刊名套给全文，保留空 |
| gwnuei | 20条仍为其他OCT书籍／章节等，未确认本foundation model | 保留空 |
| pmdfuy | 首候选DOI、题名及三作者顺序精确匹配；Crossref仍无container-title。第2个同题SSRN DOI不替代已有DOI | 匹配成功但无明确刊名，保留空 |
| pxjmld | 20条其他成像／综述结果未匹配本题名及作者 | 保留空 |
| sxtwqe | 同团队Annals of Oncology会议摘要为不同题名／作者／检测描述，无足够版本关联；其他肿瘤及数据项无关 | 保留空 |

核对：7篇均MCP get_paper读回当前空journal，本轮无update_paper调用。对查询前备份和当前库做所有42张表逐行摘要比较，changed_tables为空；7篇全字段无变化、7份PDF SHA与首轮审计一致。备份／当前库integrity_check均ok；论文1177、笔记4026、聊天301、翻译110，空journal仍8（这7篇＋说明书）。核验结果approved-remaining-crossref/verification.json。源代码、构建、部署、用户字段及PDF均未改，不需要重启；这是资料核对，不冒称独立QA或新增代码测试通过。

恢复：未执行写入，无需撤回；本批新备份及此前补齐前备份继续保留，不覆盖用户后续资料。所有请求已执行，未匹配不等同“未发表”；本批准查询集已用尽，其他来源／请求须另行预览，未擅自扩展。本轮没有Git操作或跨角色外发，原Citation交接不混入该资料任务。

### 六题网页检索Send后：确认来源并补齐六篇Venue

2026-11-25用户明确批准“Send，直接按这6个标题网上检索，确认作品和版本匹配后补齐期刊，做好备份、核对和工作记录。”继续原ENG034。按预览六个完整题名检索网页（OCT用PDF实际题名，不额外发送显示名前缀），随后只读搜索结果中的作者目录、PMLR、arXiv及关联PubMed／出版页面；未上传本地PDF、正文、作者表、笔记或路径，未新增其他题名／作者搜索。前3题搜索的原始输出保留在本聊天工具记录；后3题及后续权威页面／版本核对输出在approved-web-six/*.json，不声称第一组另有落盘原始响应。

PD-LIB-003原有Venue规则明确支持期刊、会议及预印本平台，本轮不增加新功能或变更需求。此前Crossref未确认的六篇，通过专用公开来源确认；实际是2篇会议稿与4篇arXiv预印本，不把会议、预印本或原则接收标成正式期刊。正式操作仅patch原空journal（UI显示Venue），不改作者、年份、DOI、Source或PDF。

| 短ID | 本轮写入Venue | 作品／版本依据及公开来源 |
|---|---|---|
| bbeqks | 26th Portuguese Conference in Pattern Recognition (RECPAD) | [作者目录](https://jtrpinto.github.io/)明确将原题名及5位作者列在2020会议摘要；其直链2页PDF与本地SHA完全一致。不是此前另题名的Applied Sciences论文 |
| flyqde | Proceedings of the MICCAI Workshop on Computational Pathology | [PMLR正式条目](https://proceedings.mlr.press/v156/alghamdia21a.html)题名、4作者及摘要对应，PMLR156:10–19；本地10页为匿名稿，公开10页为排版后的会议版，题名／实验方法及结果对应。两稿不是同一二进制，不把本地匿名稿称为camera-ready |
| ganlel | arXiv | [2001.08570](https://arxiv.org/abs/2001.08570) v1完整题名及13作者对应；公开与本地33页逐页规范化文本完全一致，本地多28个PDF批注，因而文件哈希不同。保留用户批注，不套用同组会议摘要刊名 |
| gwnuei | arXiv | [2408.11227](https://arxiv.org/abs/2408.11227) v2公开PDF与本地SHA完全一致；作者主页写Nature Biomedical Engineering Accept in Principle，不是可据以登记正式期刊的出版记录 |
| pxjmld | arXiv | [2411.00948](https://arxiv.org/abs/2411.00948) v1公开54页PDF与本地SHA完全一致。作者目录另有[40744223](https://pubmed.ncbi.nlm.nih.gov/40744223/)的Laboratory Investigation文章，题名及范围已变化、当前来源未明确绑定版本，本轮保留已实证的预印本Venue，不给原54页稿套另一版本题录 |
| sxtwqe | arXiv | [2402.19296](https://arxiv.org/abs/2402.19296) v1公开29页PDF与本地SHA完全一致，题名和10作者对应；不套用相关Annals of Oncology摘要 |

文件校验：compare-web-six.py下载上述已定位公开PDF到本机私有档案并计算字节／SHA；4份完全相同。ganlel的33页正文比较及flyqde两稿差异见pdf-text-comparisons.json，首页并排渲染private/versions-first-page.png已实际查看。PMLR匿名稿与正式版的署名、引用样式及分页内排版差异明确保留，不靠相似度阈值假称二进制相同。web工具对OCT／胃食管癌大PDF触发内容长度上限后，改为下载公开URL到本机核SHA；未绕过登录／验证码。关联出版PDF403、作者BibTeX缓存未命中、PMC验证码均如实留在页面结果中，没有假称已读取这些受阻内容；已用可访问主来源完成本批确认。

#### 写前备份、MCP操作及数据核对

正式写入前，以SQLite backup API新建approved-web-six/private/library.sqlite3，integrity_check=ok，SHA256 `64d819f48bcbad39f677b13c39cf42310b613b5176c878dee7046e25828ca68e`；没有覆盖前几批备份。authorization-and-backup.json记录本次Send、执行时间和范围。private0700／文件0600，原六篇全行及MCP读前／写入／读后响应、公开PDF对照均只在私有档案；原用户PDF没有替换。

Python从已核对的pdf-comparisons.json及MCP读前结果批量生成update-requests.json，原空值expected_fields精确保护journal；经MCP逐篇执行，6次均changed_fields仅journal并立即读回一致。幂等request_id为ENG-20261124-034-<短ID>-web-venue-01；操作ID顺序为bbeqks `08407300a0504bb1ba07ff37134feaec`、flyqde `75533dc950b442c89d0d0191e2f06365`、ganlel `0f344f9bce1549b2a5e0af03b8c128c7`、gwnuei `bad523f8ae204d089010aba96b0eeb26`、pxjmld `38941ce01b6843859b87e87c84fd5f9e`、sxtwqe `928ff087c1174ef5bdd16318a66b6b47`。未直接SQL写正式库。

执行`app/.venv/bin/python -B archive/engineering/ENG-20261124-034/verify-web-six.py`通过，结果approved-web-six/verification.json：42张表中仅papers与mcp_operations变化；40张表逐行摘要相同，论文表仅这6行的journal／服务更新时间／manual来源标记变化，其他列、其他论文不变；6份原PDF SHA全部不变，备份与当前库integrity_check均ok。论文1177、笔记4026、聊天303、翻译110均与本批新备份一致；此前记录聊天301是旧批次基线，不覆盖后来新增的2条。空Venue 8→2；余pmdfuy仍无刊名、nxjnxa说明书留空，不擅自扩展到本轮六篇以外。ENG034自初始11篇累计补9篇，其中PDF本地确认1、首轮Crossref2、本轮网页6。

本次是资料核对／正式补齐，没有改业务源码、依赖、构建或部署；沿ENG-20261125-001已部署版本，无需重启，8421所用库已生效。MCP读回和数据保全为开发自测，未另做GUI／独立QA，不把来源核对称为解析器已能自动识别。收到PM-002／HOF-20261121-015 r2时仍完成本资料任务，没有混入阅读器布局／AI底部实现或代发回执。

恢复：保留本批原空字段与一致性备份；若需撤回，重读当前值核对是否有用户后续编辑，只对确认的6个目标journal做CAS撤回，不覆盖整库或回滚用户阅读／笔记。未执行回退、Git提交／上传或跨角色发送。其余潜在正式发表版本仍只作线索，不伪称从未发表。

### 用户追加DOI补齐：四条预印本DOI

用户随后明确要求“DOI如果有的话也补全”，范围按刚才6篇继续，不扩展为全库DOI修复。复用上节已获取的arXiv官方abs页，其中明确给出arXiv-issued DOI via DataCite；4份对应作品／版本已在上节核对。两篇会议的作者目录／PMLR正式题录没有提供可确认DOI，保留空，不从相关期刊借用标识符。本轮0次新外部查询或上传。

本次补的是标识预印本的有效DOI，**不是正式期刊出版DOI**，四篇Venue仍arXiv；不据此变更年份、作者、正式发表状态或将接受线索当出版。前几批“只改journal”的限制是当时授权范围，本阶段仅按用户新授权补空doi，不重写旧阶段事实。

| 短ID | 本轮新增DOI | 已有官方来源 |
|---|---|---|
| ganlel | 10.48550/arXiv.2001.08570 | https://arxiv.org/abs/2001.08570 |
| gwnuei | 10.48550/arXiv.2408.11227 | https://arxiv.org/abs/2408.11227 |
| pxjmld | 10.48550/arXiv.2411.00948 | https://arxiv.org/abs/2411.00948 |
| sxtwqe | 10.48550/arXiv.2402.19296 | https://arxiv.org/abs/2402.19296 |

执行prepare-doi-six.py：从已归档官方页提取实际DOI值，按已确认arXiv编号及版本映射，结合6次MCP读取生成4条update-requests.json；不是按模板猜DOI，也没有逐篇手拼更新值。写前新建approved-doi-six/private/library.sqlite3一致性备份，integrity_check=ok，SHA256 `e4104252c31a7d6862e0d60eff02390e7024584ab5708fac32b31239cb2bef7f`。来源文件指纹、用户授权和备份见authorization-and-backup.json；private0700、文件0600，6篇原行／MCP读前及4次写入／读后响应保留。

经MCP逐篇patch doi、expected_fields={doi:""}，request_id为ENG-20261124-034-<短ID>-arxiv-doi-01。4次changed_fields均仅doi、读回与官方值一致；operation_id分别为ganlel `93023e9eb186497db5aa08601f16277d`、gwnuei `a6d1b54a4dac47acb52c9b88f1f2dacd`、pxjmld `9c30caaaa8444805b5bc45577985c4a6`、sxtwqe `a6a1dbc140524527856bf4b204c34a64`。未直接SQL写正式库。

执行`app/.venv/bin/python -B archive/engineering/ENG-20261124-034/verify-doi-six.py`通过：42表中仅papers／mcp_operations变化；论文表只这4条的doi／updated变化，其他字段、另2篇会议doi空值和其他论文均未动。6份原PDF SHA均不变，备份／当前库integrity_check=ok；论文1177、笔记4026、聊天303、翻译110与本批写前一致，详见approved-doi-six/verification.json。应用无需重启，MCP写入已在实际库生效；自测不称独立QA，没有新增业务代码或不相关全量测试。

如需撤回，重读当前DOI，确认无后续用户更正后，仅以当前DOI作CAS撤回这4条至原空值；不整库恢复，不删除用户资料。本轮未执行回退、Git上传、额外查询或角色发送。正式出版DOI仍须对应正式版本，不能由这4条arXiv DOI冒充。

### 剩余两篇会议稿的DOI网页核查完成

用户要求两篇会议稿DOI也直接网上查询，确认后补齐，并备份／核对／记录。沿此前已Send批准六题网页检索中的同两个完整题名执行，不增加作者或正文查询；搜索、正式目录、作者引用及元数据读取结果保存在conference-doi-review。未扩大为其他论文或把相关期刊DOI套用。

- bbeqks：作者目录及链接的原文确认RECPAD2020同作品；原生BibTeX https://jtrpinto.github.io/files/bibtex/spoliveira2020recpad.bib 通过直接读取实际返回200，题名、5作者及会议名吻合，没有doi字段或DOI值。此前web缓存未命中不等于源站不存在；本次原始响应已保存recpad-author-bib-response.txt。
- flyqde：PMLR正式单篇页的BibTeX／EndNote／HTML无DOI；出版方mlresearch/v156仓库对应源元数据（pmlr-source-response.txt，200）也没有DOI字段或值；DBLP已读取的作者目录对应条目只指向PMLR永久URL；OpenReview同作品页面未提供DOI。PMLR FAQ没有DOI说明，不把它当“所有PMLR论文都不发DOI”的证明。
- 受阻项：web读取作者BibTeX／DBLP XML等出现缓存未命中；直接取DBLP XML实际202且为机器人检查HTML，已在receipt标为metadata_verified=false、DOI信息不可得，没有将HTTP非错误或空正则结果误算为“XML确认无DOI”，未绕过机器人检查。脚本fetch-conference-doi-metadata.py已加状态及XML类型校验；原HTML保留。前几批Crossref无确切匹配作为既有证据复用，未假称本轮重查注册服务。

本轮结论为**两篇均未找到可确认的单篇DOI，0次写入，保持原空值**；这是已查来源的结果，不断言全球从未分配DOI。两篇永久原文／发表链接继续可用，不把URL、PMLR文章编号、书目键或会议录标识写成DOI。

按用户要求新建conference-doi-review/private/library.sqlite3一致性备份，integrity_check=ok、SHA256 `2c9fa8f82edbe01911c098a26770870187ec22413d0b2d57ab4ee964dfc39268`，授权及时间在authorization-and-backup.json。两次MCP get_paper读回doi仍空；只读Python核对备份与当前42表逐行摘要完全相同，两份PDF SHA不变，备份及当前库integrity_check均ok，结果verification.json。private目录0700／文件0600。没有update_paper或直接SQL写库，未改业务代码、部署／重启、Git或跨角色发送；无需数据撤回，备份保留。用户追问文章链接时提供原作者PDF及PMLR正式页面。
