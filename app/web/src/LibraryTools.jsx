import {tr} from './i18n';
import React,{useEffect,useRef,useState} from 'react';
import {api,json,Modal} from './ui';
import {pageSelection,togglePageSelection} from './libraryList';
export function BulkToolbar({selected,setSelected,rows,pageRows=rows,folders,reload,notify,layout='list'}){
  const [tag,setTag]=useState(''),[busy,setBusy]=useState(false);
  const pageState=pageSelection(pageRows,selected),allResultsSelected=pageSelection(rows,selected).all;
  const pageCheckbox=useRef(null);
  useEffect(()=>{if(pageCheckbox.current)pageCheckbox.current.indeterminate=pageState.some;},[pageState.some,layout]);
  async function apply(values){setBusy(true);try{const r=await api('/papers/bulk-update',json({ids:selected,values}));await reload();notify(tr`已更新 ${r.updated} 篇文献`);}catch(e){notify(e.message);}finally{setBusy(false);}}
  if(!selected.length&&(layout==='list'||!pageRows.length))return null;
  return <>
    {layout==='grid'&&<div className="library-page-selection"><label><input ref={pageCheckbox} type="checkbox" aria-label={tr("选择当前页")} checked={pageState.all} disabled={!pageRows.length||busy} onChange={e=>setSelected(current=>togglePageSelection(current,pageRows,e.target.checked))}/>{tr("选择当前页")}</label></div>}
    {selected.length>0&&<div className="bulk-toolbar"><strong>{tr("已选 ")}{selected.length}{tr(" 篇")}</strong>{pageState.all&&rows.length>pageRows.length&&!allResultsSelected&&<button type="button" disabled={busy} onClick={()=>setSelected(rows.map(p=>p.id))}>{tr`选择全部 ${rows.length} 条筛选结果`}</button>}
      <select aria-label={tr("批量移动到文件夹")} value="" disabled={busy} onChange={e=>apply({folder_id:e.target.value==='ungrouped'?'':e.target.value})}><option value="" disabled>{tr("移动到…")}</option><option value="ungrouped">{tr("未分类")}</option>{folders.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select>
      <select aria-label={tr("批量修改阅读状态")} value="" disabled={busy} onChange={e=>apply({status:e.target.value})}><option value="" disabled>{tr("阅读状态…")}</option><option value="unread">{tr("未读")}</option><option value="reading">{tr("阅读中")}</option><option value="done">{tr("已读")}</option></select>
      <input className="bulk-tag" aria-label={tr("批量添加标签")} disabled={busy} value={tag} onChange={e=>setTag(e.target.value)} placeholder={tr("添加标签")}/><button disabled={!tag.trim()||busy} onClick={()=>apply({add_tags:tag.split(/[,，]/).map(t=>t.trim()).filter(Boolean)})}>{tr("添加")}</button>
      <a href={'/api/export/bibtex?ids='+selected.join(',')}>{tr("导出所选引用")}</a><button disabled={busy} onClick={()=>setSelected([])}>{tr("取消选择")}</button>
    </div>}
  </>;

}
export function FolderEditor({folder,folders,onClose,reload,notify}){
  const [name,setName]=useState(folder.name),[parent,setParent]=useState(folder.parent_id||'');
  return <Modal title={tr("整理文件夹")} onClose={onClose}><form onSubmit={async e=>{e.preventDefault();try{await api('/folders/'+folder.id,json({name,parent_id:parent},'PATCH'));await reload();onClose();}catch(e){notify(e.message);}}}><label className="field">{tr("名称")}<input required value={name} onChange={e=>setName(e.target.value)}/></label><label className="field">{tr("上级文件夹")}<select value={parent} onChange={e=>setParent(e.target.value)}><option value="">{tr("顶层")}</option>{folders.filter(f=>f.id!==folder.id).map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label><p className="fineprint">{tr("也可拖动文献到左侧文件夹，或拖动文件夹调整层级。")}</p><footer><button className="btn primary">{tr("保存")}</button></footer></form></Modal>;
}
