# ENG-20261124-033：PDF Subject期刊题录漏识别

- 日期／时区：2026-11-24，America/New_York；架构师兼任开发，自测非独立QA。
- 来源：用户提供实际8421 `/papers/aemkkn`询问journal为何为空。读角色通信入口、工程索引及PD-LIB-003现行规则；记录与代码诊断沿本编号。
- 基线：ENG030实际部署；本次只修本地PDF识别格式，不增加外部查询／新产品规则／后端协议或schema。

## 诊断与计划

PaperDesk MCP只读核当前记录：DOI已存、journal与候选为空，来源为Wiley PDF页，无ReadPaper来源记录。对同一SHA的本地PDF只读复现read_pdf仍返回venue空。其Subject明确有期刊名和年份.卷:页码，首页有刊名与缩写题录；XMP只有DOI，没有publicationName。现有SUBJECT_CITATION必须先匹配逗号，不识别此类完整紧凑引用，首页行规则也不匹配独立刊名／带月名题录，因此确认为解析规则缺口，不是界面漏显示。未查询Crossref／出版商或外发标题／正文。

先补严格的Subject紧凑引用格式（不放宽为任意页内“Journal”字样），用合成PDF和空／出版社／标题样例回归，再只读对原PDF验证。单条正式字段若需补齐，先一致性备份，用MCP expected_fields保护，不直接SQL写正式库；部署与记录按实际动作补。

## 实施与验证

已完成本地识别规则修复、34项相关开发自测、本篇正式journal单字段补齐，并按后续用户明确授权重启8421使解析规则生效。原始证据在archive/engineering/ENG-20261124-033；不将论文正文写入工程档案或测试夹具。


## 实际改动与验证

只修改library/rules.py，增加Subject专用、完整匹配的“刊名 年份.卷:页码”引用格式（支持常见分隔及页码横线），不把规则用于正文／独立刊名，不从DOI前缀猜期刊。保留XMP优先及原逗号格式，与手动字段保护共用原有路径。3项新合成回归覆盖完整格式／无逗号PDF读取及实际本地上传落库、正文引用／出版社／不完整信息拒绝；没有把原论文正文复制进fixture。

命令：`cd app && PYTHONPATH=. .venv/bin/python -m pytest tests/backend/test_venue_recognition.py tests/backend/test_pdf_metadata_guess.py tests/backend/test_pdf_import_authors.py -q`，34 PASS／0 FAIL，1.67秒，只有既有Swig警告。最初从仓库根未设PYTHONPATH收集报backend模块缺失，改正确运行目录后通过；不是功能FAIL。diff --check通过。原PDF只读重跑read_pdf：原SHA不变，venue由空变为The Journal of Pathology；最小复现及源码SHA分别在reproduction.json、source-identity.json。

## 正式记录与恢复边界

本篇journal仍空且PDF SHA与诊断相同后，在线SQLite backup API保存一致性副本，integrity_check=ok；private目录0700／备份0600，备份SHA见backup-receipt.json，原行私有保存。不直接SQL写正式库。

通过PaperDesk MCP update_paper，仅patch journal=The Journal of Pathology，expected_fields journal为空，request_id ENG-20261124-033-aemkkn-journal-01；成功操作c092e21a94494c858c8ccc0870e9471f，changed_fields仅journal，随后get_paper读回同值。该手工确认写入按既有规则记录manual来源，不伪造为导入时已自动识别；其余题录／PDF／笔记未由本操作改动。MCP证据mcp-write-receipt.json。必要回退应先重读并仅CAS撤回本字段，不能整库覆盖用户后续成果；本轮未实际回退。

## 诊断时的运行与限制（部署前事实）

正式这篇记录的期刊补齐已立即生效，已开的资料面板可能需重新打开才重新读取。源码修复未重启8421后端，故后续新导入需在下一次正常后端发布／重启后使用新规则；不能把此次单条数据修正称为识别修复已部署。前一轮用户授权的两组新布局保持原运行身份，不因本诊断再无条件中断当前阅读／任务。未外部查询、真实提供方请求、Git提交／推送或跨角色外发；未做全库重解析、独立QA或正式导入测试，34项使用隔离合成资料。


## 用户授权部署8421：执行计划

用户本轮明确要求部署修复并重启后端，沿本工作追加，不另起编号。先核与ENG030已部署清单仅library/rules.py及对应测试变化，重跑34项相关测试；保存固定源码与现有前端身份。正常结束旧8421进程，确认进程退出，再保存数据库一致性备份、私有配置与旧后端源码。用实际app／app/data启动新后端，核新PID、前端不变、业务表／PDF／配置保全及本篇期刊；验证运行进程确实使用新解析函数，而不拿独立Python重跑或单条元数据值充当新后端解析证据。正式库不导入合成论文。仅初始未就绪允许补偿；服务可用后不覆盖用户新写入。部署结果和测试证据完成后原位追加。


## 8421后端重启：实际结果

用户明确授权后的本轮实际命令：先在app目录重跑原34项pytest（1.65秒，34 PASS，0 FAIL），保存deploy-8421/targeted-tests.log；核相对ENG030固定992源文件只有backend/library/rules.py和tests/backend/test_venue_recognition.py变化，前端构建完全不变。源码SHA与前次诊断一致；没有为了发布再改业务代码／协议／schema，也没有把共享工作区其他任务差异追加为本次改动。

部署命令：`app/.venv/bin/python -B archive/engineering/ENG-20261124-033/deploy-8421/restart.py`。正常SIGTERM原PID27041，确认退出后，SQLite backup API保存library及analysis-cache，integrity_check均ok，复制本机配置至私有目录（0700、DB／配置0600）。已从ENG030固定交付包提取并核对旧后端作为回退副本，静态资源仍指同一已测dist。旧进程等待现有连接结束后退出，没有强杀；随后启动正式app/backend、正式app/data。

新PID16320，实际Python3.9.6，健康／文献库入口／功能树／papers/aemkkn均HTTP200；静态入口与引用资源SHA未变，仍为index-ntZCrzvk.js／index-B-tW6N1G.css。

**运行代码证据：**一次性运维bootstrap在将要提供服务的同一进程中导入正式backend.app及pdf_import，执行无落库合成PDF解析、出版社负例及原PDF只读解析，写出runtime-proof后再启动原ASGI app。runtime-proof的PID与实际health都为16320，rules.py SHA为`27e9e0801b706467b5388d2bf518929625912c024630998c1f726c03b85824a7`；合成Subject正确识别、Wiley Online Library未被认作期刊、原PDF同SHA解析为The Journal of Pathology。无新增测试HTTP接口、不向正式库导入合成论文、无真实提供方调用；它是本机archive运维证据，不新增业务入口／兼容层，之后常规uvicorn启动同样加载当前rules.py。

**资料保全：**停服备份与新服务就绪后所有已有库表的逐行摘要一致，changed_tables为空；其中papers1177、notes4026、chats301、translations110。PDF路径／大小／mtime清单及业务配置／MCP／扩展连接JSON的SHA一致（server.json仅更新新PID，不纳入业务配置不变声明）；未更改上一轮已补journal。独立MCP重新认证get_status成功，get_paper再次读回The Journal of Pathology及原DOI。重启后的读操作／后续用户写入不属于上述停服基线。

证据都在本编号deploy-8421：receipt.json、runtime-proof.json、source-manifest.json、mcp-readback.json；一致性数据库、原配置及before／after逐表摘要只在private忽略目录，未复制到工程正文。旧源码在rollback-root，备份SHA见receipt。没有实际执行回退；若新服务就绪前失败，脚本只启动旧后端并保留当前数据库，因本次无schema变化无需回滚资料；就绪后验证异常不自动覆盖用户新写入。手动回退也应先正常停止当前进程，以旧后端和当前保全资料启动，不能直接用旧库覆盖新成果。

## 完成范围与剩余限制

本轮解析修复已在8421正式后端生效，前述“待重启”仅保留为诊断时历史，不再是当前状态。没有重跑不受影响的1065前端或整套后端；34项针对解析／导入／作者及同进程运行复验是本次开发验证，不是独立QA。没有Git提交／推送、角色外发、外部题录查询或真实AI／翻译调用。

后端重启会使此前内存中的reader会话失效；日志可见旧reader poll的404，现有页面刷新后重新注册。MCP认证和本篇题录读取已验证成功，没有把“旧reader全部自动重连”写成通过；本任务不扩展MCP网页同步能力。没有通过浏览器替用户刷新可能含草稿的页面；已开资料页请先保留草稿再刷新，以重新读取期刊值和会话。
