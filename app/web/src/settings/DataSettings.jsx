// 数据管理 page (PD-GEN-009): data directory, full backup, the two-step merge restore (RestoreBackup.jsx) and the ReadPaper migration
// report (its detail opens here, not in a separate page). Controls are the former right-column card.
// The report itself (library) arrives as the MigrationReport prop from the app shell: settings does not import library (ADR-08 E2).
import React,{useState,useEffect} from 'react';
import {Download} from 'lucide-react';
import {tr} from '../shared/i18n';
import {api} from '../shared/ui';
import {RestoreBackup} from './RestoreBackup';
import {DownloadLink} from '../shared/DownloadLink';

export function DataSettings({notify,reload,onRegisterLeaveGuard,MigrationReport}){
  const [dataDir,setDataDir]=useState('');
  useEffect(()=>{api('/settings').then(value=>setDataDir(value.data_dir)).catch(e=>notify(e.message));},[]);
  return <section className="settings-card settings-data"><div className="section-heading"><div><h3>{tr("数据管理")}</h3></div></div>
    <p className="fineprint">{tr("文献、笔记和 PDF 只保存在本机的数据目录中。")}</p>
    <label className="field">{tr("数据目录")}<code className="data-path">{dataDir}</code></label>
    {/* QA A35: export and restore side by side; the restore preview and its results take the full width below. */}
    <div className="data-actions"><DownloadLink href="/api/backup" file={{filename:'paperdesk-backup.zip',mime:'application/zip'}} className="btn"><Download size={16}/>{tr(" 导出完整备份")}</DownloadLink>
    <RestoreBackup notify={notify} reload={reload}/></div>
    <p className="fineprint">{tr("包含当前文献信息、笔记、对话、译文、PDF、附件和非敏感设置；不包含撤销旧正文、临时批准或服务密钥。内部恢复点独立保留完整回退资料。")}</p>
    <MigrationReport notify={notify} onRegisterLeaveGuard={onRegisterLeaveGuard}/>
  </section>;
}
