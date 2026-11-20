# ENG-20261120-008：精简资料操作并退役 PDF 版本关联

- 用户要求编辑资料入口更紧凑，且不需要PDF版本关联功能；架构师兼任开发，关联 PD-RDR-002、PD-REF-003。
- 前端将编辑资料改为资料摘要右上28px铅笔按钮，有名称、悬停与焦点；去掉版本区、关联/解除操作及加载请求。后端移除版本关联三个接口，保留历史 `version_group` 字段与备份、所有论文、附件和笔记；不自动合并或删除文件。同步唯一需求、状态，手册标明当前运行版本与待发布差异。
- 验证：隔离 Python `pytest app/tests/test_attachment_version_reorder_api.py app/tests/test_reader_details.py app/tests/test_translation_task_notes.py -q` 46通过；包括旧关系字段、PDF字节及笔记保留和退役接口不可操作；前端临时目录构建通过。未实测浏览器、窄窗、独立 QA。
- 共享工作区未提交，`ReaderTools.jsx` SHA-256 `5797d6e76cf89b9a5ba2199b78afcbe1ef327f3cc12b4771c222d593400b9c43`，`reader_features.py` `880c9967b7243ca083acfc61c5da4e6caf0cb688408c1c9f17230216d42cc47c`，`reader-info.css` `826f1ce3dc8f60b8857faee3940a0b464422f56a4a306573c42ecbe68e82087e`。本次不发布混合前端、不重启后端，避免干扰并行开发及当前阅读；用户原始数据未操作、无需备份。撤回应还原对应代码与产品要求，保留其他人共享工作区修改。
