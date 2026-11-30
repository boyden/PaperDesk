// 数据管理 page (PD-GEN-009): data directory, full backup, the two-step merge restore (RestoreBackup.jsx) and the ReadPaper migration
// report (its detail opens here, not in a separate page). Controls are the former right-column card.
// The report itself (library) arrives as the MigrationReport prop from the app shell: settings does not import library (ADR-08 E2).
import React,{useState,useEffect,useRef} from 'react';
import {Download} from 'lucide-react';
import {tr} from '../shared/i18n';
import {api} from '../shared/ui';
import {apiErrorMessage} from '../shared/apiErrorMessage';
import {RestoreBackup} from './RestoreBackup';
import {DownloadLink} from '../shared/DownloadLink';

export function DataSettings({notify,reload,onRegisterLeaveGuard,MigrationReport}){
  const [dataDir,setDataDir]=useState(''),[directoryStatus,setDirectoryStatus]=useState('loading'),[directoryError,setDirectoryError]=useState('');
  const directoryAlive=useRef(false),directoryRequest=useRef(0),directoryLoading=useRef(false);
  async function loadDirectory(){
    if(!directoryAlive.current||directoryLoading.current)return;
    directoryLoading.current=true;const request=++directoryRequest.current;
    setDirectoryStatus('loading');setDirectoryError('');
    try{
      const value=await api('/settings');
      if(!directoryAlive.current||request!==directoryRequest.current)return;
      if(typeof value?.data_dir!=='string'||!value.data_dir.trim())throw Error(tr('读取失败，请重试'));
      setDataDir(value.data_dir);setDirectoryStatus('ready');
    }catch(error){if(directoryAlive.current&&request===directoryRequest.current){setDirectoryError(error.message);setDirectoryStatus('error');}}
    finally{if(request===directoryRequest.current)directoryLoading.current=false;}
  }
  useEffect(()=>{directoryAlive.current=true;loadDirectory();return()=>{directoryAlive.current=false;++directoryRequest.current;directoryLoading.current=false;};},[]);
  return <section className="settings-card settings-data"><div className="section-heading"><div><h3>{tr("数据管理")}</h3></div></div>
    <p className="fineprint">{tr("文献、笔记和 PDF 只保存在本机的数据目录中。")}</p>
    <label className="field">{tr("数据目录")}{dataDir&&<code className="data-path">{dataDir}</code>}</label>
    {directoryStatus==='loading'&&<p role="status">{tr('正在读取设置…')}</p>}
    {directoryStatus==='error'&&<p role="alert" className="restore-error">{apiErrorMessage(directoryError)} <button type="button" className="btn small" onClick={loadDirectory}>{tr('重试')}</button></p>}
    {/* QA A35: export and restore side by side; the restore preview and its results take the full width below. */}
    <div className="data-actions"><DownloadLink href="/api/backup" file={{filename:'paperdesk-backup.zip',mime:'application/zip'}} className="btn"><Download size={16}/>{tr(" 导出完整备份")}</DownloadLink>
    <RestoreBackup notify={notify} reload={reload}/></div>
    <p className="fineprint">{tr("包含当前文献信息、笔记、对话、译文、PDF、附件和非敏感设置；不包含撤销旧正文、临时批准或服务密钥。内部恢复点独立保留完整回退资料。")}</p>
    <MigrationReport notify={notify} onRegisterLeaveGuard={onRegisterLeaveGuard}/>
  </section>;
}
