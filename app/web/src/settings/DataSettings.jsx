// 数据管理 page (PD-GEN-009): data directory, full backup, merge restore and the ReadPaper migration
// report (its detail opens here, not in a separate page). Controls are the former right-column card.
// The report itself (library) arrives as the MigrationReport prop from the app shell: settings does not import library (ADR-08 E2).
import React,{useState,useEffect,useRef} from 'react';
import {Download,LoaderCircle,Database,FileUp} from 'lucide-react';
import {tr} from '../shared/i18n';
import {api} from '../shared/ui';

export function DataSettings({notify,reload,onRegisterLeaveGuard,MigrationReport}){
  const [dataDir,setDataDir]=useState(''),[restoring,setRestoring]=useState(false),file=useRef();
  useEffect(()=>{api('/settings').then(value=>setDataDir(value.data_dir)).catch(e=>notify(e.message));},[]);
  return <section className="settings-card"><div className="section-heading"><Database size={20}/><div><h3>{tr("数据管理")}</h3><p>{tr("开放格式，随时带走。")}</p></div></div>
    <label className="field">{tr("数据目录")}<code className="data-path">{dataDir}</code></label>
    <a href="/api/backup" className="btn full-width"><Download size={16}/>{tr(" 导出完整备份")}</a>
    <button className="btn full-width" disabled={restoring} onClick={()=>file.current.click()}>{restoring?<LoaderCircle className="spin" size={16}/>:<FileUp size={16}/>}{tr(" 从备份合并恢复")}</button>
    <input type="file" accept=".zip" ref={file} className="hidden" onChange={async e=>{if(!e.target.files[0])return;setRestoring(true);const form=new FormData();form.append('file',e.target.files[0]);try{const r=await api('/restore',{method:'POST',body:form});notify(tr`恢复 ${r.imported} 篇，跳过 ${r.skipped} 篇已有文献`);await reload();}catch(err){notify(err.message);}finally{setRestoring(false);e.target.value='';}}}/>
    <p className="fineprint">{tr("包含原始 PDF、文献信息、笔记和对话。恢复时保留现有文献；模型密钥不包含在备份内。")}</p>
    <MigrationReport notify={notify} onRegisterLeaveGuard={onRegisterLeaveGuard}/>
  </section>;
}
