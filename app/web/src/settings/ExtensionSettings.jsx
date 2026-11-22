import React,{useEffect,useRef,useState} from 'react';
import {KeyRound,LoaderCircle,ShieldOff,Copy,ChevronDown,Plus} from 'lucide-react';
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
/** Row label: the browser part of the name the extension sends ("Chrome · PaperDesk Importer 0.4" → "Chrome"); the
 * full name stays in the row's title and details (HOF-20261122-010: rows do not repeat the extension name or version). */
export const browserLabel=name=>String(name||'').replace(/\s*·\s*PaperDesk Importer\b.*$/,'').trim()||String(name||'');
/** Active connections that share a label get a short extension ID hint so each row stays distinguishable. */
export function connectionHints(connections){
  const counts={};for(const c of connections){const label=browserLabel(c.name);counts[label]=(counts[label]||0)+1;}
  return Object.fromEntries(connections.map(c=>[c.id,counts[browserLabel(c.name)]>1?extensionId(c.origin).slice(0,6):'']));
}

function Permissions({manifest}){
  if(!manifest)return null;
  return <details className="extension-permissions"><summary>{tr('扩展权限')}</summary>
    <ul>{(manifest.permissions||[]).map(name=><li key={name}><code>{name}</code> — {tr(PERMISSION_PURPOSES[name]||'—')}</li>)}</ul>
    <p className="fineprint">{tr('安装时即有的网站访问：')}{(manifest.host_permissions||[]).map(p=><code key={p}>{p}</code>)}{tr('（仅用于连接本机PaperDesk及本机网页）')}</p>
    <p className="fineprint">{tr('需你在扩展中授权后才可用的网站访问：')}{(manifest.optional_host_permissions||[]).map(p=><code key={p}>{p}</code>)}</p>
  </details>;
}

export default function ExtensionSettings(){
  const [state,setState]=useState(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(''),[error,setError]=useState(''),[message,setMessage]=useState(''),[code,setCode]=useState(null);
  const [reloadNeeded,setReloadNeeded]=useState(false); // QA A25: reloading the list is only a 重试 after a read failed or went stale
  const [open,setOpen]=useState(''),[confirming,setConfirming]=useState(''),[codeExpired,setCodeExpired]=useState(false);
  const client=useRef(null),lock=useRef(false),alive=useRef(false);
  useEffect(()=>{alive.current=true;const abort=new AbortController(),api=createExtensionAdminClient();client.current=api;
    (async()=>{try{await api.initialize(abort.signal);const data=await api.request('/admin',{signal:abort.signal});if(alive.current&&!abort.signal.aborted)setState(data);}catch(reason){if(alive.current&&!abort.signal.aborted)setError(reason.message);}finally{if(alive.current&&!abort.signal.aborted)setLoading(false);}})();
    return()=>{alive.current=false;abort.abort();};
  },[]);
  // A shown code says when it lapsed instead of staying on screen as if still usable.
  useEffect(()=>{setCodeExpired(false);if(!code)return;const timer=setTimeout(()=>setCodeExpired(true),Math.max(0,code.expires_at*1000-Date.now()));return()=>clearTimeout(timer);},[code]);
  async function refresh(){const data=await client.current.request('/admin');if(!alive.current)return;setState(data);if(!data.pairing)setCode(null);}
  async function run(action,task){
    if(lock.current)return;lock.current=true;setBusy(action);setError('');setMessage('');
    try{await task();}catch(reason){if(alive.current){setError(reason.message||tr('浏览器扩展操作失败，请重试。'));if(action!=='code')setReloadNeeded(true);}}finally{lock.current=false;if(alive.current)setBusy('');}
  }
  const date=value=>typeof value==='number'&&value>0?new Date(value*1000).toLocaleString():'—';
  const manifest=state?.extension?.manifest;
  const active=state?state.connections.filter(c=>!c.revoked):[],revoked=state?state.connections.filter(c=>c.revoked):[];
  const hints=connectionHints(active);
  const generate=(primary,label)=><button type="button" className={'btn extension-generate '+(primary?'primary':'small')} disabled={!!busy} onClick={()=>run('code',async()=>{const result=await client.current.request('/pairing-code',{method:'POST',body:{}});if(!alive.current)return;setCode(result);})}>{busy==='code'?<LoaderCircle className="spin" size={14}/>:primary?<KeyRound size={14}/>:<Plus size={13}/>}{tr(label)}</button>;
  // Keyboard focus lands on the next pairing action when the focused control disappears (code discarded, row revoked).
  const focusGenerate=()=>requestAnimationFrame(()=>document.querySelector('.extension-settings .extension-generate')?.focus());
  const closeConfirm=id=>{setConfirming('');requestAnimationFrame(()=>document.getElementById('extension-revoke-'+id)?.focus());};
  return <section className="settings-card extension-settings" aria-label={tr('浏览器扩展')}>
    <div className="section-heading"><div><h3>{tr('浏览器扩展')}</h3><p>{tr('“PaperDesk Importer”列出你在允许的网站上打开或下载的PDF，由你选择保存到文献库。')}</p></div></div>
    {loading&&<p role="status"><LoaderCircle className="spin" size={14}/>{tr('正在读取扩展设置…')}</p>}
    {error&&<p role="alert" className="extension-error">{error}</p>}{message&&<p role="status">{message}</p>}
    {state&&<>
      {/* HOF-20261122-010: one compact row per browser (name · status · 管理); version, last import, permissions and
          revoke open from that row. With nothing connected, the pairing code is the main action. */}
      {active.length>0?<ul className="extension-connections" aria-label={tr('已连接的浏览器')}>{active.map(connection=>{
        const id=connection.id,expanded=open===id,hint=hints[id],label=browserLabel(connection.name)+(hint?' · '+hint:'');
        return <li key={id} className="extension-connection">
          <div className="extension-connection-line"><strong title={connection.name}>{browserLabel(connection.name)}</strong>{hint&&<code className="extension-id-hint" title={extensionId(connection.origin)}>{hint}</code>}<span className="extension-state is-connected">{tr('已连接')}</span>
            <button type="button" className="btn small extension-manage" aria-expanded={expanded} aria-controls={'extension-detail-'+id} aria-label={tr`管理 ${label}`} onClick={()=>{setOpen(expanded?'':id);setConfirming('');}}>{tr('管理')}<ChevronDown size={13} className={expanded?'is-open':''}/></button></div>
          {connection.last_error&&<p className="extension-error">{tr('最近失败：')}{tr(connection.last_error)}</p>}
          {expanded&&<div id={'extension-detail-'+id} className="extension-connection-detail">
            <dl>
              <dt>{tr('扩展版本')}</dt><dd>{manifest?.version?'v'+manifest.version:'—'}</dd>
              <dt>{tr('最近导入')}</dt><dd>{date(connection.last_import)}</dd>
              <dt>{tr('累计新增论文')}</dt><dd>{connection.imported}</dd>
              <dt>{tr('配对时间')}</dt><dd>{date(connection.created)}</dd>
              <dt>{tr('名称')}</dt><dd>{connection.name}</dd>
              <dt>{tr('扩展ID')}</dt><dd><code>{extensionId(connection.origin)}</code></dd>
            </dl>
            <Permissions manifest={manifest}/>
            {confirming===id?<div className="extension-confirm" role="group" aria-label={tr('确认撤销连接')} onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();closeConfirm(id);}}}>
              <p>{tr`撤销“${label}”的连接？该扩展不能再提交PDF；已导入的论文保留。`}</p>
              <button type="button" className="btn small danger" disabled={!!busy} onClick={()=>run('revoke',async()=>{await client.current.request('/connections/'+encodeURIComponent(id)+'/revoke',{method:'POST',body:{expected_revision:connection.revision}});if(!alive.current)return;setConfirming('');setOpen('');setMessage(tr('连接已撤销，该扩展不能再提交PDF；已导入的论文保留。'));await refresh();focusGenerate();})}>{busy==='revoke'?<LoaderCircle className="spin" size={13}/>:<ShieldOff size={13}/>}{tr('撤销连接')}</button>
              <button type="button" className="btn small" autoFocus disabled={busy==='revoke'} onClick={()=>closeConfirm(id)}>{tr('取消')}</button>
            </div>:<button type="button" id={'extension-revoke-'+id} className="btn small extension-revoke" disabled={!!busy} onClick={()=>setConfirming(id)}><ShieldOff size={13}/>{tr('撤销连接…')}</button>}
          </div>}
        </li>;})}</ul>
      :!code&&<div className="extension-empty"><span className="extension-state">{tr('未连接')}</span><p>{tr('安装扩展后生成配对码，在扩展面板中输入即可连接。')}</p>{generate(true,'生成配对码')}</div>}
      {code&&<div className="extension-code" role="status">{codeExpired?<><span>{tr('配对码已过期，请重新生成。')}</span>{generate(true,'生成配对码')}</>:<>
        <span>{tr('配对码')}</span><strong>{code.code}</strong><span className="fineprint">{tr('在扩展面板中输入此码。只能使用一次，有效至')} {date(code.expires_at)}</span>
        <button type="button" className="btn small" disabled={!!busy} onClick={()=>run('cancel',async()=>{await client.current.request('/pairing-code/cancel',{method:'POST',body:{}});if(!alive.current)return;setCode(null);setMessage(tr('配对码已作废。'));await refresh();focusGenerate();})}>{tr('作废配对码')}</button></>}</div>}
      {!code&&state.pairing&&<p className="fineprint">{tr('有一个未使用的配对码，生成新码会使旧码失效。')}</p>}
      {reloadNeeded&&<button type="button" className="btn small" disabled={!!busy} onClick={()=>run('refresh',async()=>{await refresh();if(alive.current){setReloadNeeded(false);setError('');}})}>{tr('重试')}</button>}
      {active.length>0&&!code&&<div className="extension-more">{generate(false,'连接另一浏览器')}</div>}
      {revoked.length>0&&<details className="extension-revoked"><summary>{tr`已撤销的连接（${revoked.length}）`}</summary>
        <ul>{revoked.map(connection=><li key={connection.id}><strong title={connection.name}>{browserLabel(connection.name)}</strong> · <span className="extension-state is-revoked">{tr('连接已撤销')}</span> · <code>{extensionId(connection.origin).slice(0,6)}</code></li>)}</ul></details>}
      <details className="extension-install">
        <summary>{tr('安装指南')}</summary>
        <p className="fineprint">{tr('确认是PDF后导入“全部文献”，不放入文件夹；已有相同文件时复用原论文。')}</p>
        <ol>
          <li>{tr('在Chrome地址栏打开')} <code>chrome://extensions</code>{tr('，打开右上角“开发者模式”。')}</li>
          <li>{tr('点“加载已解压的扩展程序”，选择此目录：')}<span className="extension-path"><code>{state.extension.path}</code><button type="button" className="btn small" onClick={()=>navigator.clipboard?.writeText(state.extension.path).then(()=>setMessage(tr('目录已复制。')),()=>setMessage(tr('自动复制失败，请手动选择目录文字。')))}><Copy size={13}/>{tr('复制')}</button></span></li>
          <li>{tr('点工具栏中的PaperDesk图标，按面板提示用上方配对码连接。')}</li>
          <li>{tr('连接后，在扩展面板点“允许常用站点”，一次授权默认开启的常用站点；其他网站打开后，在扩展的“站点”中点“添加当前站点”。未授权的网站不会被读取，扩展也不请求访问所有网站。')}</li>
        </ol>
        <p className="fineprint">{tr('扩展目录移动后，Chrome会把它当作新扩展，需要重新配对。只支持Chrome桌面版；不保证所有网站可用，不绕过登录或付费限制。')}</p>
        {!active.length&&<Permissions manifest={manifest}/>}
      </details>
      {!manifest&&<p className="extension-error">{tr('未找到扩展文件，请检查安装目录。')}</p>}
    </>}
    {!loading&&!state&&<button type="button" className="btn small" onClick={()=>{setLoading(true);setError('');run('session',async()=>{const api=createExtensionAdminClient();client.current=api;try{await api.initialize();await refresh();}finally{if(alive.current)setLoading(false);}});}}>{tr('重试')}</button>}
  </section>;
}
