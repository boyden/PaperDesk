# ENG-20261123-006：移除阅读器“核对作者”

- 2026-11-23（America/New_York）；开发工程师（Claude 开发聊天）本人实施。开发自测，不是独立 QA。
- 依据：用户 2026-11-23 在本聊天直接决定移除（“Remove it”），之前表示逐篇核对太麻烦、功能不要越来越乱。属用户直接授权的轻量流程，无 PM 交接。
- 移除的是 [ENG-20261122-021](2026-11-22-021-authors-and-safe-source.md) 为 HOF-20261122-023 加入的阅读器入口；该记录中导入读取作者、安全网址等其他部分不变。

## 改动

- 阅读器资料摘要的作者后不再显示“核对作者 / Check authors”：删除 `web/src/reader/ReaderAuthorCheck.jsx`、`readerDetailsModel.authorCheckView`、`reader-info.css` 中 `.reader-author-check*` 样式及 8 条只供它使用的 en.json 文案；`ReaderTools.jsx` 作者一行只显示姓名。
- 后端 `library/metadata_repair.py` 删去只供该入口使用的 `check_authors` 预览参数、`authors_only` 与 `only_authors` 应用参数。**保留**：元数据补全对空作者及“只有一位作者且有 DOI”的论文按 DOI 查 Crossref、按顺序补全、冲突不写、预览后被改则跳过（`rules.author_completion` 未改）。
- 测试：删除 `tests/backend/test_author_check.py`，其中仍适用于批量补全的部分改写为 `tests/backend/test_author_completion.py`（4 项：单作者按序补全且保留原写法、冲突或 DOI／题名不符不写、预览后被改为 stale、只有单作者且有 DOI 才是作者目标）；`tests/web/reader-details-model.test.mjs` 删去两项入口测试。
- 需求：`docs/PRODUCT_PROMPT.md` PD-LIB-016 中“已保存的部分作者也可在用户主动核对后补全”改为由元数据补全对单作者且有 DOI 的论文核对补全，并注明阅读器不另设入口。该句在 PM 未提交的修改中，只改工作区，未随本次提交。

## 验证

- 全量 QA `20261123-143454-769708-full` PASS（基于 HEAD `499abdd`，含 QA 聊天的图表识别提交，非本人改动）。构建并重启 8421，前端包 `index-BHDAtbFn.js`，其中不含 `reader-author-check`；论文 1176、笔记 4026、聊天 279 部署前后不变。
- 未测：浏览器中阅读器资料面板的实际显示；独立 QA。

## 相关正式数据操作（同日，用户授权）

- 用户要求一次性补齐空作者、明确不作为功能。经用户 “Send” 后，以通用 UA 向 Crossref `/works/<DOI>` 发出 19 次请求（只含 DOI）。返回 DOI 一致且题名相似度 ≥ 0.92 的 16 篇，经 `PATCH /api/papers/{pid}`（`expected_fields.authors=[]`）写入作者，逐篇读回一致。
- hfecmj 只写印刷署名 7 项，截至 “TIGER consortium”，不含 Crossref 附列的联盟成员。
- 未写入 3 篇：pwoysu 的 Crossref 列表含整个 TCGA 网络 782 人；vblyhe 预印本 DOI 指向改了题名的新版本；nhpfso 为社论、无作者。
- 未做备份（单字段、空值写入，可在作者列表中手动删除恢复）。请求与写入日志只在本机 scratchpad，未入库。
