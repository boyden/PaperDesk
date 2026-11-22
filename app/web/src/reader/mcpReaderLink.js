// PD-MCP-006 reader side. A mounted reader registers with this PaperDesk origin, reports its viewport, long-polls
// for MCP commands and answers each with a receipt. Applying always needs the server's start approval first, so an
// expired, cancelled or context-changed command is never applied. Nothing here changes reading position or time.

const LAUNCH_PARAMETER='mcp_open';

/** Take the one-time open_reader token from the address and remove it, so a reload cannot claim it again. */
export function takeLaunchToken(location=globalThis.location,history=globalThis.history){
  if(!location||!history)return null;
  const url=new URL(location.href),token=url.searchParams.get(LAUNCH_PARAMETER);
  if(token===null)return null;
  url.searchParams.delete(LAUNCH_PARAMETER);
  try{history.replaceState(history.state,'',url.pathname+url.search+url.hash);}catch{}
  return /^[A-Za-z0-9_-]{16,128}$/.test(token)?token:null;
}

let pendingLaunch=globalThis.window?takeLaunchToken():null;
export function consumeLaunchToken(){const value=pendingLaunch;pendingLaunch=null;return value;}

export function contextMatches(state,expected){
  return !!state&&!!expected&&Object.entries(expected).every(([key,value])=>state[key]===value);
}

/** A layout patch needs the user's draft decision only when it hides or switches the right panel. */
export function layoutNeedsGuard(patch,{rightVisible,rightTab}){
  return (patch?.right_open===false&&rightVisible)||(typeof patch?.right_tab==='string'&&patch.right_tab!==rightTab);
}

export function readerRequest(fetcher=globalThis.fetch){
  return async(path,body,{token,signal,keepalive}={})=>{
    const response=await fetcher('/api/mcp/readers'+path,{method:'POST',credentials:'same-origin',cache:'no-store',signal,keepalive,
      headers:{'Content-Type':'application/json',...(token?{'X-PaperDesk-Reader':token}:{})},body:JSON.stringify(body??{})});
    const value=await response.json().catch(()=>({}));
    if(!response.ok){const error=new Error(typeof value.detail==='string'?value.detail:'Reader request failed');error.status=response.status;throw error;}
    return value;
  };
}

/**
 * host: {state(), selection(), run(command, proceed), apply(command), onWaiting(command|null, controls)}.
 * run() calls proceed now, or later after the user's draft decision, or never if the user keeps editing.
 */
// A background tab must not hold a connection: the browser allows only about six per host across all tabs (HTTP/1.1),
// and enough long-polling reader tabs left the PDF and other requests of a new tab queued forever. Only a visible tab
// long-polls; a hidden one asks with wait=0 every `hiddenInterval` (well inside the server's 35 s online window).
const pageVisible=()=>typeof document==='undefined'||document.visibilityState!=='hidden';
function watchVisibility(listener){
  if(typeof document==='undefined')return()=>{};
  document.addEventListener('visibilitychange',listener);
  return()=>document.removeEventListener('visibilitychange',listener);
}

export function createMcpReaderLink({host,request=readerRequest(),launch=null,schedule=setTimeout,cancelSchedule=clearTimeout,stateDelay=200,idleRetry=30000,errorRetry=5000,
                                     hiddenInterval=10000,visible=pageVisible,onVisibility=watchVisibility}){
  let reader=null,active=true,ready=false,enabled=false,stateTimer=null,pollAbort=null,chain=Promise.resolve(),launchCommand=null,registering=null,wake=null;
  const stopWatching=onVisibility(()=>{
    if(visible()){const resume=wake;wake=null;resume?.();}  // back in view: long-poll again now
    else pollAbort?.abort();                                  // hidden: release the held connection at once
  });
  const pause=ms=>new Promise(resolve=>{const timer=schedule(()=>{wake=null;resolve();},ms);wake=()=>{cancelSchedule(timer);resolve();};if(!active){cancelSchedule(timer);resolve();}});
  const waitTimers=new Set();
  const sleep=ms=>new Promise(resolve=>{const timer=schedule(resolve,ms);if(!active){cancelSchedule(timer);resolve();}});
  const call=(path,body,options={})=>request('/'+reader.reader_id+path,body,{token:reader.token,...options});
  const snapshot=()=>({state:host.state(),selection:host.selection()});

  async function register(){
    const {state,selection}=snapshot();
    if(!state)return null;
    const result=await request('',{state,...(selection?{selection}:{}),...(launch?{launch}:{})});
    launch=null;
    reader=result;enabled=result.enabled;
    if(result.command)launchCommand=result.command;
    return result;
  }
  function ensureRegistered(){
    if(!registering)registering=register().catch(()=>null).finally(()=>{registering=null;});
    return registering;
  }
  async function sendState(){
    stateTimer=null;
    if(!active||!reader||!enabled)return;
    const {state,selection}=snapshot();
    if(!state)return;
    try{await call('/state',{state,selection:selection||null});}
    catch(error){if(error.status===404){reader=null;await ensureRegistered();}}
  }
  function stateChanged(){
    if(!active)return;
    if(stateTimer!==null)cancelSchedule(stateTimer);
    stateTimer=schedule(()=>{sendState();},stateDelay);
  }
  async function act(command,action,body={}){return call('/commands/'+encodeURIComponent(command.operation_id),{action,...body});}
  async function handle(command){
    if(!active)return;
    if(command.kind!=='open'&&!contextMatches(host.state(),command.expected)){
      await act(command,'receipt',{ok:false,code:'CONTEXT_CHANGED'}).catch(()=>{});return;
    }
    let settle;const finished=new Promise(resolve=>{settle=resolve;});
    let started=false,waiting=false,expiry=null;
    const endWait=()=>{if(expiry!==null){cancelSchedule(expiry);waitTimers.delete(expiry);expiry=null;}if(waiting){waiting=false;host.onWaiting(null);}};
    const proceed=async()=>{
      if(started||!active)return;started=true;
      endWait();
      try{
        const approval=await act(command,'start',command.kind==='open'?{}:{state:host.state()});
        if(!approval.approved)return;
        try{await host.apply(command);const {state,selection}=snapshot();await act(command,'receipt',{ok:true,state,...(selection?{selection}:{selection:null})});}
        catch{await act(command,'receipt',{ok:false,code:'UI_FAILED'}).catch(()=>{});}
      }catch{}finally{settle();}
    };
    host.run(command,proceed);
    if(!started){
      waiting=true;
      const give=()=>{started=true;endWait();settle();};
      const controls={continue:()=>host.run(command,proceed),cancel:()=>{if(started)return;give();act(command,'receipt',{ok:false,code:'CANCELLED'}).catch(()=>{});}};
      host.onWaiting(command,controls);
      try{
        const result=await act(command,'waiting');
        if(!started){
          if(result.status!=='waiting_user')give();
          else{expiry=schedule(()=>{if(!started)give();},Math.max(0,(result.wait_until-Date.now()/1000)*1000));waitTimers.add(expiry);}
        }
      }catch{if(!started)give();}
    }
    await finished;
  }
  function enqueue(command){chain=chain.then(()=>handle(command)).catch(()=>{});return chain;}
  async function pollLoop(){
    while(active){
      if(!reader&&!(await ensureRegistered())){await sleep(errorRetry);continue;}
      pollAbort=new AbortController();
      const waiting=visible();
      try{
        const result=await call(waiting?'/poll':'/poll?wait=0',{},{signal:pollAbort.signal});
        const wasEnabled=enabled;enabled=result.enabled;
        if(!enabled){await sleep(idleRetry);continue;}
        if(!wasEnabled)sendState();
        if(result.command)enqueue(result.command);
        if(!waiting&&!result.command)await pause(hiddenInterval);
      }catch(error){
        if(!active)return;
        if(error.name==='AbortError'&&!visible())continue;  // hidden mid-wait: go on with short polls
        if(error.status===404)reader=null;
        await sleep(errorRetry);
      }
    }
  }
  return {
    async start(){await ensureRegistered();},
    /** The PDF is ready: run a pending open_reader command, then listen for commands. */
    ready(){
      if(ready||!active)return;ready=true;
      (async()=>{if(!reader)await ensureRegistered();if(launchCommand){const command=launchCommand;launchCommand=null;enqueue(command);}pollLoop();})();
    },
    stateChanged,
    stop(){
      if(!active)return;
      active=false;stopWatching();if(stateTimer!==null)cancelSchedule(stateTimer);pollAbort?.abort();wake?.();
      for(const timer of waitTimers)cancelSchedule(timer);waitTimers.clear();
      if(reader)call('/close',{},{keepalive:true}).catch(()=>{});
    },
    get readerId(){return reader?.reader_id||null;},
    get idle(){return chain;},
  };
}
