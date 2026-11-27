import React from 'react';
import {tr} from '../shared/i18n';

const LABELS={provider:'模型服务',base_url:'API 地址',model:'模型',context_window:'模型窗口（token）',reasoning_effort:'推理强度',ai_instructions:'自定义指令',translation_provider:'翻译引擎',translation_url:'翻译接口完整地址',translation_target:'目标语言',selection_action:'选中长段文字后',dictionary_provider:'查词引擎'};
const privateField=key=>/key/.test(key);
export function SettingsSaveState({form}){
  if(!form.error&&!form.loadError)return form.waiting?<p role="status">{tr('保存中…')}</p>:null;
  const fields=form.conflict?Object.keys(form.conflict.patch).filter(key=>key in LABELS||privateField(key)):[];
  return <div className="settings-save-result text-danger" role="alert"><p>{tr(form.error||form.loadError)}</p>
    {form.conflict?<><details><summary>{tr('核对修改')}</summary>{fields.map(key=><div key={key}><strong>{tr(LABELS[key]||'凭据')}</strong><p>{tr(form.conflict.kind==='draft'?'已保留输入':'已保存')}：{privateField(key)?'••••':String(form.conflict.actual[key]??'')}</p><p>{tr('本次输入')}：{privateField(key)?'••••':String(form.value[key]??'')}</p></div>)}</details>
      <button type="button" className="btn small" onClick={form.useInput}>{tr('使用本次输入')}</button><button type="button" className="btn small" onClick={form.useStored}>{tr(form.conflict.kind==='draft'?'采用已保留输入':'采用已存配置')}</button></>
      :<button type="button" className="btn small" onClick={form.loadError?form.retry:form.retrySave}>{tr('重试')}</button>}
  </div>;
}
