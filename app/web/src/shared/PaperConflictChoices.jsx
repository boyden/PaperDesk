import React from 'react';
import {tr} from './i18n';
import {PAPER_EDIT_LABELS} from './paperEditModel';

const display=value=>Array.isArray(value)?value.join('、'):String(value??'');

export function PaperConflictChoices({conflicts=[],choices={},onChoose,onResolve,onCancel,busy=false}){
  if(!conflicts.length)return null;
  return <section className="paper-edit-conflicts" role="alertdialog" aria-label={tr('资料有并发修改')}>
    <p>{tr('以下字段已被其他入口修改。你的草稿已保留，请逐项选择；其他字段不会被旧值覆盖。')}</p>
    {conflicts.map(item=><fieldset key={item.field} disabled={busy}>
      <legend>{tr(PAPER_EDIT_LABELS[item.field]||item.field)}</legend>
      <dl><dt>{tr('编辑前')}</dt><dd style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{display(item.base)||tr('空')}</dd>
        <dt>{tr('最新值')}</dt><dd style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{display(item.latest)||tr('空')}</dd>
        <dt>{tr('我的草稿')}</dt><dd style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{display(item.draft)||tr('空')}</dd></dl>
      <label className="checkbox"><input type="radio" name={'paper-conflict-'+item.field} checked={choices[item.field]==='draft'} onChange={()=>onChoose(item.field,'draft')}/>{tr('保留我的修改')}</label>
      <label className="checkbox"><input type="radio" name={'paper-conflict-'+item.field} checked={choices[item.field]==='latest'} onChange={()=>onChoose(item.field,'latest')}/>{tr('采用最新值')}</label>
    </fieldset>)}
    <div className="translation-actions"><button className="btn small primary" type="button" disabled={busy||conflicts.some(item=>!['draft','latest'].includes(choices[item.field]))} onClick={onResolve}>{tr('按选择继续保存')}</button>
      <button className="btn small" type="button" disabled={busy} onClick={onCancel}>{tr('返回编辑')}</button></div>
  </section>;
}
