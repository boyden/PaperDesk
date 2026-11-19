# ENG-20261119-013：查词卡片紧凑排版

- 日期与时区：2026-11-19，America/New_York。
- 维护人／角色：开发工程师（ENG），Claude 开发聊天，分支 `codex/paperdesk-layout-structure`。本记录只含开发自测，不是独立 QA。
- 任务来源：HOF-20261119-005 r1（MSG-20261119-PM-024）；需求见 `docs/PRODUCT_PROMPT.md` PD-STC-006（查词结果紧凑排版）及 PD-STC-004，交接见 [2026-11-17-014-dictionary-interactions.md](../product/2026-11-17-014-dictionary-interactions.md#hof-20261119-005)。
- 版本身份：本记录所在提交；QA 运行 ID `20261119-180206-767416-full`（PASS）。

<a id="receipt"></a>
## 通信回执

MSG-20261119-ENG-021（回复 MSG-20261119-PM-024）：接收 HOF-20261119-005 r1 并实施，结果如下。

## 实际实施

- `SelectionTranslation.jsx`：查词卡片加 `dictionary-card` 类，只用于区分样式，行为不变。
- `dictionary-result.css`：查词正文内边距左右 12 px、上下 10 px；查询词 18 px/24 px、字重 600，下距 4 px；释义及词形变化 14 px/20 px，段落间距 8 px，末段无下边距；英/美标记 12 px、音标 14 px/20 px；英美音标去掉灰色底块和内边距，自然并排（行间 4 px、列间 12 px），放不下换行；朗读图标 16 px，点击区仍 28×28 px。深色与强制配色模式同步去掉底块。
- 未改：默认宽 320 px、最小 280×180、手动尺寸保存/恢复默认、拖动、朗读、复制、保存、换词典、草稿规则；选区译文卡片排版不变。

## 验证与证据

- `tests/local-pronunciation.test.mjs` 新增样式断言；全量回归 `20261119-180206-767416-full` PASS。
- 按精简测试约定未做浏览器实测：短词/无音标/长词/长释义的实际高度、浅深主题、200% 均 NOT_RUN；未独立 QA。

## 数据、备份与恢复

仅前端构建上线 8421（2026-11-19，未重启），服务资源 `index-D86wnXNT.js` 与构建一致；数据库各表及 settings.json 前后一致。证据与旧 dist 在 `archive/engineering/ENG-20261119-013/deploy-20261119/`，同批含 HOF-20261118-007 r20；其后设置七页拆分另行上线（见 ENG-20261119-011）。回滚：将 `dist-before` 拷回 `app/dist`。

## 限制与下一步

- 卡片最小高 180 px（PD-STC-004）仍保留，极短结果下卡片底部可能仍有少量空白；如需更紧需 PM 调整最小高。
- 待 PM/QA 真实浏览器复核尺寸。
