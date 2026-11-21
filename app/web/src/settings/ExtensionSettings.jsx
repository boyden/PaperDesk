import React,{useEffect,useRef,useState} from 'react';
import {KeyRound,LoaderCircle,ShieldOff,Copy} from 'lucide-react';
import {tr} from '../shared/i18n';
import './extension-settings.css';

/** What each manifest permission is used for (PD-EXT-003: show the extension's actual permissions). */
export const PERMISSION_PURPOSES={
  storage:'保存连接和最近任务（仅在此浏览器）',
  webRequest:'读取已允许网站上页面加载的响应类型，识别浏览器打开的PDF；不拦截、不修改请求',
  downloads:'识别你发起的PDF下载；不改变下载本身',
  scripting:'你点“检查此页”时读取该页写明的PDF地址（citation_pdf_url），列出后由你逐条导入',
  alarms:'PaperDesk暂时未运行时稍后自动重试',
  activeTab:'你点扩展图标后，可对当前标签页执行一次“检查此页”',
  declarativeNetRequestWithHostAccess:'保存你选择的PDF时，仅为那一次请求临时设置来源页（Referer），请求结束即移除，不影响其他网页',
};
const safeErrors=new Set(['浏览器扩展管理会话已失效，请重新打开设置','扩展连接已在其他入口修改，请重新载入','此扩展连接已撤销','扩展连接不存在','浏览器扩展连接配置损坏，请保留文件并检查']);

/** Browser admin principal for extension pairing: CSRF exists only in this mounted client closure. */
export function createExtensionAdminClient(fetcher=globalThis.fetch){
  let csrf='';
  async function read(response){
    const body=await response.json().catch(()=>({}));
    if(!response.ok){const message=safeErrors.has(body.detail)?body.detail:response.status===403?'浏览器扩展管理会话已失效，请重新打开设置':'浏览器扩展操作失败，请重试。';throw Error(tr(message));}
    return body;
  }
  return {
    async initialize(signal){const body=await read(await fetcher('/api/extension/browser-session',{method:'POST',credentials:'same-origin',cache:'no-store',signal}));if(typeof body.csrf!=='string'||!body.csrf)throw Error(tr('浏览器扩展管理会话已失效，请重新打开设置'));csrf=body.csrf;},
    async request(path,{method='GET',body,signal}={}){
      if(!csrf)throw Error(tr('浏览器扩展管理会话已失效，请重新打开设置'));
      return read(await fetcher('/api/extension'+path,{method,credentials:'same-origin',cache:'no-store',signal,headers:{'Content-Type':'application/json','X-PaperDesk-CSRF':csrf},...(body===undefined?{}:{body:JSON.stringify(body)})}));
    },
  };
}

export const extensionId=origin=>String(origin||'').replace(/^chrome-extension:\/\//,'');

export default function ExtensionSettings(){
  const [state,setState]=useState(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(''),[error,setError]=useState(''),[message,setMessage]=useState(''),[code,setCode]=useState(null);
  const [reloadNeeded,setReloadNeeded]=useState(false); // QA A25: reloading the list is only a 重试 after a read failed or went stale
  const client=useRef(null),lock=useRef(false),alive=useRef(false);
  useEffect(()=>{alive.current=true;const abort=new AbortController(),api=createExtensionAdminClient();client.current=api;
    (async()=>{try{await api.initialize(abort.signal);const data=await api.request('/admin',{signal:abort.signal});if(alive.current&&!abort.signal.aborted)setState(data);}catch(reason){if(alive.current&&!abort.signal.aborted)setError(reason.message);}finally{if(alive.current&&!abort.signal.aborted)setLoading(false);}})();
    return()=>{alive.current=false;abort.abort();};
  },[]);
  async function refresh(){const data=await client.current.request('/admin');if(!alive.current)return;setState(data);if(!data.pairing)setCode(null);}
  async function run(action,task){
    if(lock.current)return;lock.current=true;setBusy(action);setError('');setMessage('');
    try{await task();}catch(reason){if(alive.current){setError(reason.message||tr('浏览器扩展操作失败，请重试。'));if(action!=='code')setReloadNeeded(true);}}finally{lock.current=false;if(alive.current)setBusy('');}
  }
  const date=value=>typeof value==='number'&&value>0?new Date(value*1000).toLocaleString():'—';
  const manifest=state?.extension?.manifest;
  return <section className="settings-card extension-settings" aria-label={tr('浏览器扩展')}>
    <div className="section-heading"><div><h3>{tr('浏览器扩展')}</h3><p>{tr('“PaperDesk Importer”列出你在允许的网站上打开或下载的PDF，由你选择保存到文献库。')}</p></div></div>
    {loading&&<p role="status"><LoaderCircle className="spin" size={14}/>{tr('正在读取扩展设置…')}</p>}
    {error&&<p role="alert" className="extension-error">{error}</p>}{message&&<p role="status">{message}</p>}
    {state&&<>
      {/* QA A25: one sentence above, the pairing code as the main action; install steps and permissions on demand;
          each connection is one line "name · status · last import", its other facts one click away. */}
      <div className="extension-pairing">
        {code?<div className="extension-code" role="status"><span>{tr('配对码')}</span><strong>{code.code}</strong><span className="fineprint">{tr('在扩展面板中输入此码。只能使用一次，有效至')} {date(code.expires_at)}</span>
          <button type="button" className="btn small" disabled={!!busy} onClick={()=>run('cancel',async()=>{await client.current.request('/pairing-code/cancel',{method:'POST',body:{}});if(!alive.current)return;setCode(null);await refresh();})}>{tr('作废配对码')}</button></div>
        :<button type="button" className="btn primary" disabled={!!busy} onClick={()=>run('code',async()=>{const result=await client.current.request('/pairing-code',{method:'POST',body:{}});if(!alive.current)return;setCode(result);})}>{busy==='code'?<LoaderCircle className="spin" size={14}/>:<KeyRound size={14}/>}{tr('生成配对码')}</button>}
        {!code&&state.pairing&&<p className="fineprint">{tr('有一个未使用的配对码，生成新码会使旧码失效。')}</p>}
      </div>
      {reloadNeeded&&<button type="button" className="btn small" disabled={!!busy} onClick={()=>run('refresh',async()=>{await refresh();if(alive.current){setReloadNeeded(false);setError('');}})}>{tr('重试')}</button>}
      {state.connections.length>0&&<ul className="extension-connections">{state.connections.map(connection=><li key={connection.id} className="extension-connection">
        <div className="extension-connection-line"><strong title={connection.name}>{connection.name}</strong><span aria-hidden="true">·</span><span className={'extension-state '+(connection.revoked?'is-revoked':'')}>{tr(connection.revoked?'连接已撤销':'已连接')}</span><span aria-hidden="true">·</span><span>{tr('最近导入：')}{date(connection.last_import)}</span>
          {!connection.revoked&&<button type="button" className="btn small" disabled={!!busy} title={tr('撤销后该扩展不能再提交，已导入的论文保留。')} onClick={()=>run('revoke',async()=>{await client.current.request('/connections/'+encodeURIComponent(connection.id)+'/revoke',{method:'POST',body:{expected_revision:connection.revision}});if(!alive.current)return;setMessage(tr('连接已撤销，该扩展不能再提交PDF；已导入的论文保留。'));await refresh();})}><ShieldOff size={13}/>{tr('撤销连接')}</button>}</div>
        {connection.last_error&&<p className="extension-error">{tr('最近失败：')}{tr(connection.last_error)}</p>}
        <details className="extension-connection-more"><summary>{tr('详情')}</summary><p className="fineprint">{tr('扩展ID：')}<code>{extensionId(connection.origin)}</code></p><p className="fineprint">{tr('配对时间：')}{date(connection.created)} · {tr('累计新增论文：')}{connection.imported}</p></details>
      </li>)}</ul>}
      <details className="extension-install">
        <summary>{tr('如何安装')}</summary>
        <p className="fineprint">{tr('确认是PDF后导入“全部文献”，不放入文件夹；已有相同文件时复用原论文。')}</p>
        <ol>
          <li>{tr('在Chrome地址栏打开')} <code>chrome://extensions</code>{tr('，打开右上角“开发者模式”。')}</li>
          <li>{tr('点“加载已解压的扩展程序”，选择此目录：')}<span className="extension-path"><code>{state.extension.path}</code><button type="button" className="btn small" onClick={()=>navigator.clipboard?.writeText(state.extension.path).then(()=>setMessage(tr('目录已复制。')),()=>setMessage(tr('自动复制失败，请手动选择目录文字。')))}><Copy size={13}/>{tr('复制')}</button></span></li>
          <li>{tr('点工具栏中的PaperDesk图标，按面板提示用上方配对码连接。')}</li>
          <li>{tr('连接后，在扩展面板点“允许常用站点”，一次授权默认开启的常用站点；其他网站打开后，在扩展的“站点”中点“添加当前站点”。未授权的网站不会被读取，扩展也不请求访问所有网站。')}</li>
        </ol>
        <p className="fineprint">{tr('扩展目录移动后，Chrome会把它当作新扩展，需要重新配对。只支持Chrome桌面版；不保证所有网站可用，不绕过登录或付费限制。')}</p>
      </details>
      {manifest?<details className="extension-permissions"><summary>{tr('扩展权限')}{manifest.version?' · v'+manifest.version:''}</summary>
        <ul>{(manifest.permissions||[]).map(name=><li key={name}><code>{name}</code> — {tr(PERMISSION_PURPOSES[name]||'—')}</li>)}</ul>
        <p className="fineprint">{tr('安装时即有的网站访问：')}{(manifest.host_permissions||[]).map(p=><code key={p}>{p}</code>)}{tr('（仅用于连接本机PaperDesk及本机网页）')}</p>
        <p className="fineprint">{tr('需你在扩展中授权后才可用的网站访问：')}{(manifest.optional_host_permissions||[]).map(p=><code key={p}>{p}</code>)}</p>
      </details>:<p className="extension-error">{tr('未找到扩展文件，请检查安装目录。')}</p>}
    </>}
    {!loading&&!state&&<button type="button" className="btn small" onClick={()=>{setLoading(true);setError('');run('session',async()=>{const api=createExtensionAdminClient();client.current=api;try{await api.initialize();await refresh();}finally{if(alive.current)setLoading(false);}});}}>{tr('重试')}</button>}
  </section>;
}
