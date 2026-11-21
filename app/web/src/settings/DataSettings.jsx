// 数据管理 page (PD-GEN-009): data directory, full backup, the two-step merge restore (RestoreBackup.jsx) and the ReadPaper migration
// report (its detail opens here, not in a separate page). Controls are the former right-column card.
// The report itself (library) arrives as the MigrationReport prop from the app shell: settings does not import library (ADR-08 E2).
import React,{useState,useEffect} from 'react';
import {Download,Database} from 'lucide-react';
import {tr} from '../shared/i18n';
import {api} from '../shared/ui';
import {RestoreBackup} from './RestoreBackup';

export function DataSettings({notify,reload,onRegisterLeaveGuard,MigrationReport}){
  const [dataDir,setDataDir]=useState('');
  useEffect(()=>{api('/settings').then(value=>setDataDir(value.data_dir)).catch(e=>notify(e.message));},[]);
  return <section className="settings-card"><div className="section-heading"><Database size={20}/><div><h3>{tr("数据管理")}</h3><p>{tr("开放格式，随时带走。")}</p></div></div>
    <p className="fineprint">{tr("文献、笔记和 PDF 只保存在本机的数据目录中。")}</p>
    <label className="field">{tr("数据目录")}<code className="data-path">{dataDir}</code></label>
    <a href="/api/backup" className="btn full-width"><Download size={16}/>{tr(" 导出完整备份")}</a>
    <RestoreBackup notify={notify} reload={reload}/>
    <p className="fineprint">{tr("包含原始 PDF、文献信息、笔记和对话；模型密钥不包含在备份内。恢复先预览，应用前自动生成恢复点，不覆盖现有内容。")}</p>
    <MigrationReport notify={notify} onRegisterLeaveGuard={onRegisterLeaveGuard}/>
  </section>;
}
