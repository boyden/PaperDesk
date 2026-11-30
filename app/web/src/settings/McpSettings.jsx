import React,{useEffect,useRef,useState} from 'react';
import {Copy,LoaderCircle,Check,Pencil,ShieldOff} from 'lucide-react';
import {tr} from '../shared/i18n';
import './mcp-settings.css';
import {createEditDraftStore} from '../shared/editDrafts.js';

export const MCP_READ_TOOLS=['paperdesk_get_status','paperdesk_list_papers','paperdesk_get_paper','paperdesk_list_folders','paperdesk_list_notes','paperdesk_get_note','paperdesk_read_pages','paperdesk_search_text','paperdesk_list_figures','paperdesk_get_figure','paperdesk_list_references','paperdesk_list_attachments','paperdesk_list_translations','paperdesk_get_translation','paperdesk_get_preferences','paperdesk_get_operation'];
export const MCP_READER_TOOLS=['paperdesk_list_readers','paperdesk_get_reader','paperdesk_open_reader','paperdesk_navigate_reader','paperdesk_set_reader_layout'];
export const MCP_WRITE_TOOLS=['paperdesk_update_paper','paperdesk_create_folder','paperdesk_update_folder','paperdesk_set_paper_folders','paperdesk_create_note','paperdesk_update_note','paperdesk_delete_note','paperdesk_replay_note_change','paperdesk_update_preferences'];
export const MCP_TASK_TOOLS=['paperdesk_export','paperdesk_cancel_operation'];
export const MCP_IMPORT_TOOLS=['paperdesk_import_pdf'];
export const MCP_TRANSLATION_TOOLS=['paperdesk_prepare_translation','paperdesk_execute_translation','paperdesk_retry_translation'];
/** Help disclosure groups: [heading, tools]; shown on demand below the main controls. */
export const MCP_TOOL_GROUPS=[['已交付的读取工具',MCP_READ_TOOLS],['阅读器控制工具（两种权限均可用；只控制本机已打开的阅读器标签，界面回执后才算完成）',MCP_READER_TOOLS],['“整理资料”权限另含的写入工具',MCP_WRITE_TOOLS],['任务工具（两种权限均可用；导出文件放在本机导出目录，30天后过期）',MCP_TASK_TOOLS],['导入工具（需“整理资料”权限，且在连接里设置了允许导入的目录）',MCP_IMPORT_TOOLS],['翻译任务工具（需“整理资料”权限，并在连接里勾选允许AI发起翻译任务；本机与远程服务都直接执行，不再在PaperDesk点Send）',MCP_TRANSLATION_TOOLS]];
/** One absolute directory per line; the server resolves, checks and de-duplicates them. */
export const importRootsFromText=text=>String(text||'').split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
/** Settings-only permission choice; tool arguments can never widen it. */
export const MCP_PERMISSIONS=[['read','读取与阅读器控制'],['organize','读取、控制并整理资料']];
/** One short line under the create form's permission select; full capabilities and data flow stay in the disclosure. */
export const MCP_PERMISSION_IMPACT={read:'所选权限只读取资料并控制已打开的阅读器，不修改资料。',organize:'所选权限另可直接修改资料字段、文件夹和笔记。'};
export const mcpPermission=connection=>(connection?.scopes||[]).includes('organize')?'organize':'read';
/** An ordinary name edit never applies the permission/roots/translation draft beside it. */
export function mcpNameSubmission(connection,editing){
  const name=String(editing?.name||'').trim();
  if(!connection||connection.id!==editing?.id||connection.revoked||!name||name.length>80||name===connection.name)return null;
  return {name,permission:mcpPermission(connection),expected_revision:editing.revision};
}
/** A completed name save clears only the exact edit already represented by the returned connection. */
export function mcpEditingMatches(connection,editing){
  return !!connection&&!!editing&&Object.keys(editing).every(key=>['id','name','permission','revision','roots','translation'].includes(key))&&connection.id===editing.id&&!connection.revoked&&String(editing.name||'').trim()===connection.name
    &&editing.permission===mcpPermission(connection)
    &&JSON.stringify(importRootsFromText(editing.roots))===JSON.stringify(connection.import_roots||[])
    &&(editing.translation===true)===(connection.allow_translation===true);
}
/** Same scope fields for first creation and later explicit permission changes. */
export function McpOrganizeFields({value,onChange,disabled}){
  return <>
    <label className="field">{tr('允许导入的目录（每行一个本机绝对路径；留空则不能导入）')}<textarea className="mcp-roots-input" value={value.roots} onChange={event=>onChange({...value,roots:event.target.value})} rows={3} spellCheck={false} autoComplete="off" disabled={disabled} placeholder="/Users/me/Downloads/papers"/></label>
    <label className="mcp-check"><input type="checkbox" checked={value.translation===true} onChange={event=>onChange({...value,translation:event.target.checked})} disabled={disabled}/><span>{tr('允许AI发起翻译任务（按你的明确翻译请求，把所选原文直接发给所选翻译服务；远程服务会收到原文）')}</span></label>
  </>;
}
/** Active connections first (in their saved order); revoked ones go to a collapsed history. Records are not removed. */
export function mcpConnectionGroups(connections){
  const list=connections||[];
  return {active:list.filter(connection=>!connection.revoked),revoked:list.filter(connection=>connection.revoked)};
}
const publicErrorCodes=new Set(['PROTOCOL_TEST_FAILED','CURSOR_EXPIRED','LIMIT_EXCEEDED','NOT_FOUND','PERMISSION_DENIED','VALIDATION_ERROR','CONFLICT','OPERATION_EXPIRED']);
const safeErrors=new Set(['请选择连接权限','客户端名称需为1至80个可读字符','客户端名称已存在','MCP连接已在其他入口修改，请重新载入','此MCP连接已撤销，请新建连接','MCP运行依赖尚未安装','MCP协议测试工具尚未安装','MCP协议连接测试失败，请检查依赖和服务','测试期间MCP连接已撤销或关闭','MCP连接配置损坏，请保留文件并检查','MCP连接未启用或已撤销','请先启用MCP连接','MCP管理会话已失效，请重新打开设置','导入目录需为最多20个本机绝对路径','导入目录必须是本机绝对路径','导入目录不存在或不是文件夹','不能把整个磁盘根目录设为导入目录','允许翻译任务的设置不正确']);

/** Browser admin principal: CSRF exists only in this mounted client closure. */
export function createMcpAdminClient(fetcher=globalThis.fetch){
  let csrf='';
  async function read(response){
    const body=await response.json().catch(()=>({}));
    if(!response.ok){const message=safeErrors.has(body.detail)?body.detail:response.status===403?'MCP管理会话已失效，请重新打开设置':'MCP操作失败，请重试。';throw Error(tr(message));}
    return body;
  }
  return {
    async initialize(signal){const body=await read(await fetcher('/api/mcp/browser-session',{method:'POST',credentials:'same-origin',cache:'no-store',signal}));if(typeof body.csrf!=='string'||!body.csrf)throw Error(tr('MCP管理会话创建失败，请重新打开设置。'));csrf=body.csrf;},
    async request(path,{method='GET',body,signal}={}){
      if(!csrf)throw Error(tr('MCP管理会话创建失败，请重新打开设置。'));
      return read(await fetcher('/api'+path,{method,credentials:'same-origin',cache:'no-store',signal,headers:{'Content-Type':'application/json','X-PaperDesk-CSRF':csrf},...(body===undefined?{}:{body:JSON.stringify(body)})}));
    },
  };
}
export async function copyMcpConfiguration(client,id,writeText){
  const result=await client.request('/mcp/connections/'+encodeURIComponent(id)+'/configuration',{method:'POST',body:{}});
  if(result.client_type!=='generic_stdio'||!result.configuration)throw Error(tr('连接配置不可用，请重试。'));
  const text=JSON.stringify(result.configuration,null,2);
  try{if(!writeText)throw Error();await writeText(text);return {copied:true};}catch{return {copied:false,text};}
}

export default function McpSettings(){
  const [state,setState]=useState(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(''),[error,setError]=useState(''),[message,setMessage]=useState('');
  const [name,setNameState]=useState(''),[permission,setPermissionState]=useState('read'),[editing,setEditingState]=useState(null),[manual,setManual]=useState(null),[testResult,setTestResult]=useState(null),[created,setCreated]=useState('');
  const [reloadNeeded,setReloadNeeded]=useState(false); // QA A24: the list reload exists only as 重试 after a read failed or went stale
  const [organize,setOrganizeState]=useState({roots:'',translation:false});
  const client=useRef(null),lock=useRef(false),alive=useRef(false),observedConnections=useRef([]),adminRead=useRef(0);
  const drafts=useRef(null),draftValue=useRef({name:'',permission:'read',roots:'',translation:false,editing:null}),draftReady=useRef(false),renaming=useRef(false),composing=useRef(false);
  if(!drafts.current)drafts.current=createEditDraftStore('settings-mcp');
  function retain(next){draftValue.current={...draftValue.current,...next};if(draftReady.current)void drafts.current.write(draftValue.current).catch(reason=>{if(alive.current)setError(tr(reason.message));});}
  const setName=value=>{setNameState(value);retain({name:value});};
  const setPermission=value=>{setPermissionState(value);retain({permission:value});};
  const setOrganize=value=>{setOrganizeState(value);retain(value);};
  function observeAdmin(data){if(!alive.current)return;observedConnections.current=data.connections;setState(data);}
  const restoreDraft=(held,data)=>{
    if(!held)return;
    const saved=data.connections.find(row=>row.id===held.editing?.id&&!row.revoked),matched=mcpEditingMatches(saved,held.editing);
    const value=matched?{...held,editing:null}:held;
    draftValue.current=value;setNameState(value.name||'');setPermissionState(value.permission||'read');setOrganizeState({roots:value.roots||'',translation:value.translation===true});setEditingState(value.editing||null);
    // Acknowledgement can arrive after the old component left. Only a fresh confirmed match retires that edit.
    if(matched)void drafts.current.write(value).catch(reason=>{if(alive.current)setError(tr(reason.message));});
  };
  const setEditing=next=>{const value=typeof next==='function'?next(draftValue.current.editing||editing):next;setEditingState(value);retain({editing:value});};

  useEffect(()=>{alive.current=true;const abort=new AbortController(),api=createMcpAdminClient();client.current=api;
    (async()=>{try{await api.initialize(abort.signal);const [data,held]=await Promise.all([api.request('/mcp/admin',{signal:abort.signal}),drafts.current.load()]);if(alive.current&&!abort.signal.aborted){observeAdmin(data);restoreDraft(held,data);draftReady.current=true;}}catch(reason){if(alive.current&&!abort.signal.aborted){setError(tr(reason.message));setReloadNeeded(true);}}finally{if(alive.current&&!abort.signal.aborted)setLoading(false);}})();
    return()=>{alive.current=false;abort.abort();};
  },[]);
  async function refresh(explicit=false){
    const request=++adminRead.current,data=await client.current.request('/mcp/admin');if(!alive.current||request!==adminRead.current)return;
    observeAdmin(data);setManual(value=>value&&data.enabled&&data.connections.some(c=>c.id===value.id&&!c.revoked)?value:null);
    // A revoked/missing connection cannot accept an edit, but its disappearance is not a discard action.
    if(explicit){
      const held=draftValue.current.editing,latest=data.connections.find(c=>c.id===held?.id&&!c.revoked);
      if(latest&&held.revision!==latest.scope_revision){
        retain({editing:{...held,revision:latest.scope_revision}});
        setEditingState(value=>value?.id===held.id?{...value,revision:latest.scope_revision}:value);
      }
    }
  }
  function confirmedEditing(updated,{expected_revision,scope}={}){
    // A response from before a later observed revocation/change cannot restore its old live snapshot.
    if(!alive.current||!patchConnection(updated,expected_revision))return;
    const held=draftValue.current.editing;
    if(held?.id===updated.id){
      let next={...held,revision:updated.scope_revision};
      if(scope&&held.permission===scope.permission&&held.roots===scope.roots&&held.translation===scope.translation){
        // Explicit permission submission also confirms the server's canonical roots/translation;
        // read narrows access even when stored roots remain; any later local scope stays untouched.
        next={...next,roots:(updated.import_roots||[]).join('\n'),translation:updated.allow_translation===true};
      }
      retain({editing:mcpEditingMatches(updated,next)?null:next});
    }
    // Name autosave leaves the current editor usable, but never reopens a closed or different editor.
    setEditingState(value=>value?.id===updated.id?{...(draftValue.current.editing?.id===updated.id?draftValue.current.editing:value),revision:updated.scope_revision}:value);
  }
  async function run(action,task){
    if(lock.current)return;lock.current=true;setBusy(action);setError('');setMessage('');
    try{await task();}catch(reason){if(alive.current){setError(reason.message||tr('MCP操作失败，请重试。'));if(reason.message===tr('MCP连接已在其他入口修改，请重新载入'))setReloadNeeded(true);}}finally{lock.current=false;if(alive.current)setBusy('');}
  }
  async function afterWrite(){try{await refresh();}catch{if(alive.current){setError(tr('操作已完成，但列表刷新失败；请重新载入，勿重复创建。'));setReloadNeeded(true);}}}
  async function testConnection(connection){
    setTestResult({id:connection.id,pending:true});
    try{const result=await client.current.request('/mcp/connections/'+encodeURIComponent(connection.id)+'/test',{method:'POST',body:{}});if(!alive.current)return;if(result.ok!==true)throw Error(tr('MCP协议测试未通过。'));patchConnection({...connection,connected:true,last_error:''});setTestResult({id:connection.id,ok:true,completedAt:Date.now(),protocol:result.protocol_version,version:result.server_version,tools:result.tools});await afterWrite();}
    catch(reason){if(alive.current){patchConnection({...connection,connected:false,last_error:'PROTOCOL_TEST_FAILED'});setTestResult({id:connection.id,ok:false,completedAt:Date.now()});}throw reason;}
  }

  useEffect(()=>{
    if(!editing||!state||!draftReady.current)return;
    const original=state.connections.find(row=>row.id===editing.id&&!row.revoked);
    const body=mcpNameSubmission(original,editing);
    if(!body)return;
    const timer=setTimeout(async()=>{
      if(lock.current||renaming.current||composing.current)return;
      renaming.current=true;
      try{
        const updated=await client.current.request('/mcp/connections/'+encodeURIComponent(editing.id),{method:'PATCH',body});
        confirmedEditing(updated,{expected_revision:body.expected_revision});
        if(alive.current)setError('');
      }catch(reason){if(alive.current){setError(tr(reason.message));setReloadNeeded(true);}}
      finally{renaming.current=false;}
    },500);
    return()=>clearTimeout(timer);
  },[editing,state]);
  const ready=state?.enabled&&state?.available&&state?.node_available;
  const patchConnection=(connection,expectedRevision)=>{
    const observed=observedConnections.current.find(item=>item.id===connection.id);
    if(!observed||observed.revoked&&!connection.revoked||expectedRevision&&observed.scope_revision!==expectedRevision&&observed.scope_revision!==connection.scope_revision)return false;
    ++adminRead.current;
    observedConnections.current=observedConnections.current.map(item=>item.id===connection.id?connection:item);
    setState(value=>({...value,connections:value.connections.map(item=>item.id===connection.id?connection:item)}));
    return true;
  };
  const date=value=>typeof value==='number'&&value>0?new Date(value*1000).toLocaleString():tr('尚无工具调用');
  const groups=mcpConnectionGroups(state?.connections);
  const unavailableEdit=editing&&state&&!state.connections.some(connection=>connection.id===editing.id&&!connection.revoked);
  return <section className="settings-card mcp-settings" aria-label={tr('AI 连接')}>
    <div className="section-heading"><div><h3>{tr('AI 连接')}</h3><p>{tr('让信任的本机AI客户端读取资料、控制已打开的阅读器，或在你允许时整理资料。')}</p></div></div>
    {loading&&<p role="status"><LoaderCircle className="spin" size={14}/>{tr('正在读取MCP设置…')}</p>}
    {error&&<p role="alert" className="mcp-error">{error}{!state&&<button type="button" className="btn small" onClick={()=>run('refresh',async()=>{await client.current.initialize();const [data,held]=await Promise.all([client.current.request('/mcp/admin'),drafts.current.load()]);if(!alive.current)return;observeAdmin(data);restoreDraft(held,data);draftReady.current=true;setReloadNeeded(false);})}>{tr('重试')}</button>}</p>}{message&&<p role="status">{message}</p>}
    {state&&<>
      {/* QA A24: one "允许 AI 连接" switch; off means the heading line and this switch only. */}
      <label className="mcp-master"><input type="checkbox" role="switch" checked={!!state.enabled} disabled={!!busy} onChange={()=>run('enabled',async()=>{const result=await client.current.request('/mcp/admin',{method:'PUT',body:{enabled:!state.enabled}});if(!alive.current)return;setState(value=>({...value,enabled:result.enabled,connections:result.enabled?value.connections:value.connections.map(c=>({...c,connected:false}))}));setManual(null);setTestResult(null);await afterWrite();})}/><strong>{tr('允许 AI 连接')}</strong>{busy==='enabled'&&<LoaderCircle className="spin" size={14}/>}{state.enabled&&<small>{tr('关闭后全部连接停止访问资料')}</small>}</label>
      {reloadNeeded&&<button type="button" className="btn small" disabled={!!busy} onClick={()=>run('refresh',async()=>{await refresh(true);if(alive.current){setReloadNeeded(false);setError('');}})}>{tr('重试')}</button>}
      {state.enabled&&!state.available&&<p className="mcp-error">{tr('MCP组件未安装，暂时不能复制配置或测试。')}</p>}
      {state.enabled&&!state.node_available&&<p className="mcp-error">{tr('未找到Node.js，暂时不能复制配置或测试。')}</p>}
      {(state.enabled||state.connections.length>0)&&<><h4 className="mcp-subtitle">{tr('已有连接')}</h4>
      <div className="mcp-connections">{groups.active.map(connection=><article key={connection.id} className="mcp-connection">
        <header><strong>{connection.name}</strong><span className="mcp-state" role={testResult?.id===connection.id?'status':undefined}>{testResult?.id===connection.id?<>{tr(testResult.pending?'正在测试…':testResult.ok?'测试通过':'测试失败')}{testResult.completedAt&&<> · <time dateTime={new Date(testResult.completedAt).toISOString()}>{new Date(testResult.completedAt).toLocaleString()}</time></>}</>:tr(connection.connected?'协议测试通过':'尚未通过协议测试')}</span></header>
        <p className="fineprint">{tr('权限：')}{tr(MCP_PERMISSIONS.find(([value])=>value===mcpPermission(connection))[1])}</p>{mcpPermission(connection)==='organize'&&<p className="fineprint">{tr('允许导入的目录：')}{(connection.import_roots||[]).length?<span className="mcp-roots">{connection.import_roots.map(root=><code key={root}>{root}</code>)}</span>:tr('未设置（不能导入PDF）')}</p>}{mcpPermission(connection)==='organize'&&<p className="fineprint">{tr('翻译任务：')}{tr(connection.allow_translation===true?'已允许AI发起':'未允许')}</p>}<p className="fineprint">{tr('最近工具调用：')}{date(connection.last_call)}</p>{created===connection.id&&!connection.connected&&<p className="fineprint mcp-next-step">{tr('下一步：点“复制连接配置”，在AI客户端中粘贴并启动，再点“测试连接”。')}</p>}{connection.last_error&&<p className="mcp-error">{tr('最近错误：')}<code>{publicErrorCodes.has(connection.last_error)?connection.last_error:'TOOL_CALL_FAILED'}</code></p>}
        {editing?.id===connection.id?<form onKeyDown={event=>{if(event.key==='Enter'&&!event.isComposing&&event.target.tagName==='INPUT')event.preventDefault();}} onCompositionStart={()=>{composing.current=true;}} onCompositionEnd={()=>{composing.current=false;setEditingState(value=>value?{...value}:value);}} onSubmit={event=>{event.preventDefault();run('edit',async()=>{const submitted={...editing};const updated=await client.current.request('/mcp/connections/'+encodeURIComponent(connection.id),{method:'PATCH',body:{name:editing.name.trim(),permission:editing.permission,expected_revision:editing.revision,...(editing.permission==='organize'?{import_roots:importRootsFromText(editing.roots),allow_translation:editing.translation===true}:{})}});confirmedEditing(updated,{expected_revision:submitted.revision,scope:submitted});if(!alive.current)return;setEditingState(value=>value?.id===updated.id&&!draftValue.current.editing?null:value);await afterWrite();});}}><label className="field">{tr('客户端显示名')}<input value={editing.name} onChange={event=>setEditing(value=>({...value,name:event.target.value}))} required maxLength={80} disabled={!!busy}/></label><label className="field">{tr('连接权限')}<select value={editing.permission} onChange={event=>setEditing(value=>({...value,permission:event.target.value}))} disabled={!!busy}>{MCP_PERMISSIONS.map(([value,label])=><option key={value} value={value}>{tr(label)}</option>)}</select></label>{editing.permission==='organize'&&<McpOrganizeFields value={editing} onChange={setEditing} disabled={!!busy}/>}<div className="mcp-actions">{(editing.permission!==mcpPermission(connection)||editing.roots!==(connection.import_roots||[]).join('\n')||editing.translation!==(connection.allow_translation===true))&&<button className="btn small primary" disabled={!!busy||!editing.name.trim()}>{tr('应用权限')}</button>}<button type="button" className="btn small" disabled={!!busy} onClick={()=>setEditingState(null)}>{tr('关闭')}</button></div></form>:<div className="mcp-actions">
          <button type="button" className="btn small" disabled={!!busy} onClick={()=>{setEditing(draftValue.current.editing?.id===connection.id?draftValue.current.editing:{id:connection.id,name:connection.name,permission:mcpPermission(connection),revision:connection.scope_revision,roots:(connection.import_roots||[]).join('\n'),translation:connection.allow_translation===true});setError('');}}><Pencil size={13}/>{tr('编辑')}</button>
          <button type="button" className="btn small" disabled={!!busy||!ready} onClick={()=>run('copy',async()=>{setManual(null);const result=await copyMcpConfiguration(client.current,connection.id,navigator.clipboard?.writeText?.bind(navigator.clipboard));if(!alive.current)return;if(result.copied)setMessage(tr('连接配置已复制；请只交给信任的本机客户端。'));else{setManual({id:connection.id,text:result.text});setMessage(tr('自动复制失败，请手动选择并复制配置。'));}})}><Copy size={13}/>{tr('复制连接配置')}</button>
          <button type="button" className="btn small" disabled={!!busy||!ready} onClick={()=>run('test',()=>testConnection(connection))}>{busy==='test'?<LoaderCircle className="spin" size={13}/>:<Check size={13}/>} {tr('测试连接')}</button>
          <button type="button" className="btn small" disabled={!!busy} title={tr('撤销后旧配置失效，需要新建连接。')} onClick={()=>run('revoke',async()=>{const updated=await client.current.request('/mcp/connections/'+encodeURIComponent(connection.id)+'/revoke',{method:'POST',body:{expected_revision:connection.scope_revision}});if(!alive.current)return;patchConnection(updated);setManual(null);setTestResult(null);setMessage(tr('连接已撤销，旧配置不能再访问资料。'));await afterWrite();})}><ShieldOff size={13}/>{tr('撤销连接')}</button>
        </div>}
        {testResult?.id===connection.id&&testResult.ok&&<details className="mcp-create-details"><summary>{tr('测试详情')}</summary><p className="fineprint">{tr('协议版本：')}{testResult.protocol} · {tr('服务版本：')}{testResult.version}</p><ul className="mcp-tool-list">{(testResult.tools||[]).map(tool=><li key={tool}><code>{tool}</code></li>)}</ul></details>}
        {manual?.id===connection.id&&<div className="mcp-manual"><label className="field">{tr('连接配置（含密钥，仅临时显示）')}<textarea readOnly value={manual.text} spellCheck={false} onFocus={event=>event.target.select()} rows={9}/></label><button type="button" className="btn small" onClick={()=>setManual(null)}>{tr('隐藏配置')}</button></div>}
      </article>)}</div>
      {!groups.active.length&&<p className="fineprint">{tr(groups.revoked.length?'尚无有效连接。可新建连接；已撤销的旧配置不能再访问资料。':'尚无连接。')}</p>}
      {groups.revoked.length>0&&<details className="mcp-revoked"><summary>{tr`已撤销的连接（${groups.revoked.length}）`}</summary>
        <ul>{groups.revoked.map(connection=><li key={connection.id} className="mcp-revoked-row"><strong title={connection.name}>{connection.name}</strong><span className="mcp-state is-revoked">{tr('连接已撤销')}</span><small>{tr(MCP_PERMISSIONS.find(([value])=>value===mcpPermission(connection))[1])} · {tr('最近工具调用：')}{date(connection.last_call)}</small></li>)}</ul>
      </details>}</>}
      {unavailableEdit&&<section className="mcp-connection mcp-unavailable-edit" data-connection-id={editing.id}>
        <p role="status">{tr('连接已不可用，未保存的编辑已保留，不能应用到此连接。')}</p>
        <label className="field">{tr('客户端显示名')}<input value={editing.name} readOnly/></label>
        <label className="field">{tr('连接权限')}<input value={tr(MCP_PERMISSIONS.find(([value])=>value===editing.permission)?.[1]||editing.permission)} readOnly/></label>
        <label className="field">{tr('允许导入的目录（每行一个本机绝对路径；留空则不能导入）')}<textarea value={editing.roots||''} readOnly rows={3} spellCheck={false}/></label>
        <p>{tr('翻译任务：')}{tr(editing.translation===true?'已允许AI发起':'未允许')}</p>
        <button type="button" className="btn small" onClick={()=>setEditingState(null)}>{tr('关闭')}</button>
      </section>}
      {state.enabled&&<section className="mcp-create-section" aria-labelledby="mcp-create-title"><h4 id="mcp-create-title">{tr('新建连接')}</h4>
        <form className="mcp-create" onSubmit={event=>{event.preventDefault();run('create',async()=>{let connection;try{connection=await client.current.request('/mcp/connections',{method:'POST',body:{name:name.trim(),permission,...(permission==='organize'?{import_roots:importRootsFromText(organize.roots),allow_translation:organize.translation===true}:{})}});}catch(reason){try{await refresh();}catch{if(alive.current)setReloadNeeded(true);}throw reason;}if(!alive.current)return;observedConnections.current=[...observedConnections.current.filter(item=>item.id!==connection.id),connection];setState(value=>({...value,connections:[...value.connections.filter(item=>item.id!==connection.id),connection]}));setCreated(connection.id);setNameState('');setPermissionState('read');setOrganizeState({roots:'',translation:false});retain({name:'',permission:'read',roots:'',translation:false});setMessage(tr('连接已创建，尚未配置客户端。'));await afterWrite();});}}>
          <label className="field">{tr('客户端显示名')}<input value={name} onChange={event=>setName(event.target.value)} disabled={!!busy} maxLength={80} required autoComplete="off" placeholder={tr('例如：本机AI客户端')}/></label>
          <div className="field mcp-permission-field"><label>{tr('连接权限')}<select value={permission} onChange={event=>setPermission(event.target.value)} disabled={!!busy} aria-describedby="mcp-permission-impact">{MCP_PERMISSIONS.map(([value,label])=><option key={value} value={value}>{tr(label)}</option>)}</select></label><p id="mcp-permission-impact" className="fineprint mcp-permission-impact">{tr(MCP_PERMISSION_IMPACT[permission])}{tr('客户端可读取授权资料，其模型可能处理这些内容。')}</p></div>
          {permission==='organize'&&<McpOrganizeFields value={organize} onChange={setOrganize} disabled={!!busy}/>}
          <div className="mcp-create-actions"><button className="btn small primary" disabled={!!busy||!name.trim()}>{tr('新建连接')}</button></div>
        </form>
        <details className="mcp-create-details"><summary>{tr('权限详情、可能外发的内容与配置步骤')}</summary>
          <dl className="mcp-scope">
            <dt>{tr('读取与阅读器控制')}</dt><dd>{tr('可读取文献信息、页文、笔记、图表、引文、附件和已存翻译，控制本机已打开的阅读器，并把导出文件放在本机导出目录（30天后过期）；不修改任何资料。')}</dd>
            <dt>{tr('读取、控制并整理资料')}</dt><dd>{tr('另可直接修改资料字段、文件夹归属和笔记（笔记可在历史中撤销），不逐条确认。只从允许的目录导入PDF；仅在勾选翻译许可后允许发起翻译任务。')}</dd>
          </dl>
          <div className="info-box mcp-egress"><strong>{tr('可能离开本机的内容')}</strong><ul><li>{tr('客户端可读取授权资料，其模型可能处理这些内容。')}</li><li>{tr('允许翻译任务后，AI按你的明确翻译请求把所选原文直接发给所选翻译服务（远程服务会收到原文），不再在PaperDesk点Send。')}</li></ul></div>
          <p className="fineprint">{tr('创建时应用所选权限、导入目录与翻译许可；以后可通过“编辑”修改授权，收窄后立即生效。')}</p>
          <p className="fineprint">{tr('创建后点“复制连接配置”，在AI客户端中粘贴并启动，再回此处点“测试连接”。')}</p>
        </details>
      </section>}
    </>}
    {!loading&&!state&&<button type="button" className="btn small" onClick={()=>{setLoading(true);setError('');run('session',async()=>{const api=createMcpAdminClient();client.current=api;try{await api.initialize();await refresh();}finally{if(alive.current)setLoading(false);}});}}>{tr('重试')}</button>}
    {state?.enabled&&<details className="mcp-help"><summary>{tr('工具清单与客户端配置说明')}</summary>
      <p className="fineprint">{tr('已交付读取、阅读器控制、本地整理（资料、文件夹、笔记、默认来源）、导出与取消任务、从允许目录导入PDF，以及单独允许后由AI发起的翻译任务。')}</p>
      <p className="fineprint">{tr('通用 stdio 提供 command、args、env；请按客户端要求配置，不保证所有客户端可直接粘贴。')}</p>
      {MCP_TOOL_GROUPS.map(([title,tools])=><div key={title} className="mcp-tool-list"><h5>{tr(title)}</h5><ul>{tools.map(tool=><li key={tool}><code>{tool}</code></li>)}</ul></div>)}
    </details>}
  </section>;
}
