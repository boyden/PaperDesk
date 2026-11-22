# ENG-20261122-013：扩展“加入文件夹”全部确认后收起选择框

- 2026-11-22（America/New_York）；开发工程师（Claude 开发聊天）本人实施。开发自测，不是独立 QA。
- 交接：[HOF-20261122-016 r1](../product/2026-11-19-001-browser-pdf-import.md#hof-20261122-016-r1)（PD-EXT-002，取代 HOF-20261119-001 r22/r27 中“成功后在仍打开的浮层内反馈”）。
- 前序：[ENG-20261122-012](2026-11-22-012-dictionary-sizes-and-audio.md)。

## 改动

- `extension/lib/folder-picker.js`：新增 `allAdded(sent, read)`——PaperDesk 回答成功、针对同一论文，且本次所提交的每个文件夹都在返回的 `folder_ids` 中时为真。
- `extension/popup.js` `savePop`：
  - 全部确认：记录实际归属（`rememberRead`）、重绘列表，再 `closePop(true)` 收起选择框并把焦点还给该条目的文件夹按钮；再次打开时照旧向 PaperDesk 读取最新归属。
  - 回答成功但未确认全部（如其间某文件夹被删除）：选择框保留，以实际归属更新后显示“部分文件夹未能加入，其余已加入。”。
  - 失败：不变——保留选择框、勾选与列表滚动位置，显示原因并可重试。提交中按钮禁用防重复、原子提交、多选及原有归属均不变；保存前的候选选择（`choose`）不受影响。
- `extension/lib/i18n.js`：新增英文“Some folders could not be added; the others were added.”。
- 测试：`tests/extension/folder-picker.test.mjs` 新增 `allAdded` 1 项（全部确认、缺一项、另一篇论文、失败、无回答）；`folder-popover.test.mjs` 新增 1 项（成功时先重绘再收起并还焦点、失败保留、部分确认提示）。

## 验证

- 扩展测试 115/115；全量 QA `20261122-163912-773543-full` PASS（6 步）。
- 未改后端与网页，8421 无需重建或重启；**扩展需在 Chrome 扩展页重新加载后生效**（版本号未改，0.1.0）。
- 未测：真实 Chrome 中的收起、焦点返回与重开回显（未加载扩展操作）、键盘与长列表；独立 QA。
- 没有正式数据操作。
