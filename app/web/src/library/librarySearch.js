// The result belongs to one query; cancellation and a generation also cover transports that ignore AbortSignal.
export const EMPTY_LIBRARY_SEARCH = {query:'', status:'idle', matches:[], error:''};
export function createLibrarySearch({search, onChange, delay=250, setTimer=setTimeout, clearTimer=clearTimeout}) {
  let state=EMPTY_LIBRARY_SEARCH, generation=0, timer=null, active=null, disposed=false;
  function publish(next) { state=next; if (!disposed) onChange(next); }
  function cancel() { if(timer!==null) clearTimer(timer); timer=null; active?.controller.abort(); active=null; }
  function run(query, token) {
    if(disposed||generation!==token)return Promise.resolve();
    timer=null;
    const controller=new AbortController();
    const promise=Promise.resolve().then(()=>{
      if(disposed||generation!==token)return;
      return search(query, controller.signal);
    }).then(matches=>{
      if(disposed||generation!==token)return;
      publish({query,status:'ready',matches:Array.isArray(matches)?matches:[],error:''});
    }).catch(error=>{
      if(disposed||generation!==token||error?.name==='AbortError')return;
      // Keep canonical rawMessage/status so the UI can change language without another search.
      publish({query,status:'error',matches:[],error:error||new Error('全文搜索失败，请重试')});
    }).finally(()=>{if(active?.token===token)active=null;});
    active={controller,promise,token};return promise;
  }
  function query(value, immediate=false) {
    if(disposed)return Promise.resolve();
    const next=String(value||'').trim();
    if(next===state.query){
      if(active)return active.promise;
      if(!immediate||state.status==='ready'||!next)return Promise.resolve();
      if(timer!==null){clearTimer(timer);timer=null;return run(next,generation);}
    }
    cancel();const token=++generation;
    if(!next){publish({...EMPTY_LIBRARY_SEARCH});return Promise.resolve();}
    publish({query:next,status:'loading',matches:[],error:''});
    if(immediate)return run(next,token);
    timer=setTimer(()=>run(next,token),delay);return Promise.resolve();
  }
  return {setQuery:value=>query(value),submit:value=>query(value,true),retry:()=>query(state.query,true),dispose:()=>{disposed=true;++generation;cancel();}};
}
