# ENG-20261125-001：页面导航跨站误拦截

- 日期：2026-11-25，America/New_York；架构师兼任开发，自测非独立QA。
- 来源：用户在8421首页看到`不允许跨站请求`截图；前次重启仅health成功不足以证明浏览器导航正常。
- 范围：修复已有本机入口访问；角色通信入口docs/COMMUNICATION.md及工程索引已查，无本轮跨角色外发。
- 关联：PD-QLT-004/F03；只修已有页面导航误拦截，不增加产品功能。
- 工作区：共享混合差异；app.py已有功能树入口为前序工作，不算本人新增。

## 计划

先用cross-site／navigate／document请求复现；仅允许GET／HEAD导航到已存在的HTML页面入口，跨站API、写操作、子资源、iframe、外部Origin及非本机Host继续拒绝。补正反例回归，执行相关后端测试，正常重启8421并用相同请求头检查实际服务。只改守卫和测试，不改资料、前端构建或查询待批内容。

## 实施、验证与交付

已修复并重启8421，实际Chrome首页／PDF阅读器通过开发自测，非独立QA。原始证据保存在archive/engineering/ENG-20261125-001。

## 实际原因及证据边界

接管截图对应的Chrome既有标签页1132831890，页面确为403 JSON。用Chrome DevTools Network刷新同一页后，选中GET http://127.0.0.1:8421/，实际观察到HTTP403，Host为127.0.0.1:8421，Sec-Fetch-Site=cross-site、Mode=navigate、Dest=document、User=?1，没有Origin头。证据摘录chrome-before.json，CUA工具输出保留完整观察。不是仅用手写请求头推断Chrome行为；同一页刷新后仍保留该跨站标记并重现403。

旧local_only守卫将所有cross-site请求直接拒绝，既没区分正常顶层HTML导航，也没区分API或子资源。原已部署app.py与本轮修改前副本可比对，先前就有这一条件，不是重启动作新增；之前能用和这次失败与请求标记是否触发有关。最初进入该标签页的来源未捕获，不把具体扩展／外链入口认定为根因。前次仅health为200就称浏览器已恢复，是验证覆盖不足。

## 本人修改与自测

- app/backend/app.py：只给GET／HEAD、navigate、document、已存在的根页面／功能树／有效论文页入口放行cross-site导航；Origin、Host校验及其他跨站拒绝保持。接口、POST、iframe、fetch和子资源仍拒绝。app.py原功能树路由为前序差异，非本轮成果。
- app/tests/backend/test_core_api.py：增加7种已支持页面导航及12种禁止场景，覆盖长短论文ID、HEAD、跨站数据／设置／PDF接口、写方法、iframe／fetch、恶意Origin／Host及非法页面。
- 命令：`cd app && PYTHONPATH=. .venv/bin/python -m pytest tests/backend/test_core_api.py tests/backend/test_browser_extension.py tests/backend/test_app_assembly.py -q`。最终74 PASS，5个既有Swig警告，6.78秒，targeted-tests-final.log。首轮75项中1项失败是测试误以为既有feature-tree支持HEAD，实际原路由只GET；按已有支持方法修正测试，未扩大该入口协议。原失败日志保留。上一轮工具被中断，但最终日志实际已完成，本轮核对后不重复跑。

## 部署及真实浏览器确认

用户明确授权修复后重启。共享工作区相对ENG034已部署992文件候选，仅backend/app.py和tests/backend/test_core_api.py变化，source-manifest.json记录完整身份；app.py SHA256 `2308288ce7b28e32bc6330070d4f50bf3e9c9ffbcb20c0f35c401c4bb9193ddf`。未修改前端／依赖／配置／schema。

普通SIGTERM退出实际旧PID54732后，以app/.venv/bin/python -B -m uvicorn backend.app:app --host 127.0.0.1 --port 8421 --timeout-graceful-shutdown 20启动PID54889，正式数据目录仍app/data。用捕获到的cross-site／navigate／document头请求根页面、论文页及功能树均200 HTML；同头GET /api/library仍403。实际启动及响应证据restart-receipt.json，原手动头403证据before-response.json。

随后在原Chrome报错标签页reload，等Opening library消失，实际文献列表、目录和继续阅读页面加载；查看渲染截图确认不是仅返回壳页。再新建临时Chrome页打开/papers/rclsts，实际查看InclusionMed PDF首页、目录、31页控件和填充的Details；临时页已关闭，修好的原首页留给用户。browser-after.json记录操作与结果，截图在CUA工具输出中已实际查看，未另存本机PNG。未称全浏览器矩阵或独立QA通过。

## 数据、恢复及限制

本轮无正式元数据改写、导入、删除、外部查询／提交、Git提交／上传；重启只执行既有启动流程，没有新增整库恢复或数据迁移。浏览器打开已有论文可能正常更新阅读时间／状态，不把这种正常使用声称为数据库逐行未变。原用户资料备份沿ENG034保留，本轮不额外把简单重启包装成全库验收。

代码恢复点为archive/engineering/ENG-20261125-001/app-before.py（本轮前app.py）；如需撤回，应先确认没有后续同文件修改，再撤回本人守卫差异并正常重启，不覆盖其他人的功能树路由或正式库。本轮未做回退。独立QA、其他浏览器、最初导航发起者未验；原七条扩展期刊查询仍待Send，与本轮无关。不涉及新的角色交接或外发。
