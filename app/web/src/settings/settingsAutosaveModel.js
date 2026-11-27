// A form owns one serialized settings writer. It keeps the latest input while an older
// request is in flight; the durable draft is local to PaperDesk, never browser storage.
const copy=value=>value==null?value:JSON.parse(JSON.stringify(value));
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function createSettingsAutosave({store,read,write,fromSettings=value=>value,submission,valid=()=>true,delay=500,schedule=setTimeout,cancel=clearTimeout}){
  let baseline=null,value=null,loaded=false,loading=false,loadError='',error='',conflict=null,version=0,persisted=0,timer=null,composing=false;
  let persisting=null,saving=null,loadPromise=null;
  const listeners=new Set();
  const snapshot=()=>({value,baseline,loaded,loading,loadError,error,conflict,saving:!!saving});
  const emit=()=>{const state=snapshot();for(const listener of listeners)listener(state);};
  const dirty=()=>!!value&&Object.keys(submission(baseline,value)).length>0;
  async function draftConflict(reason,operation){
    if(reason.status!==409)return;
    try{
      const saved=await store.load(),actual=saved?.draft||fromSettings(await read());
      const patch=Object.fromEntries(Object.keys(value||{}).filter(key=>!equal(value[key],actual[key])).map(key=>[key,value[key]]));
      conflict={kind:'draft',saved,actual,patch,operation};
    }catch{}
  }
  async function clearDraft(){try{await store.clear();}catch(reason){await draftConflict(reason,'clear');throw reason;}}
  async function persist(){
    if(conflict?.kind==='draft'){const reason=Error(error||'编辑内容已在其他窗口修改，请核对后继续。');reason.status=409;throw reason;}
    if(persisting)return persisting;
    persisting=(async()=>{
      while(persisted<version){
        const at=version,payload={baseline:copy(baseline),draft:copy(value)};
        try{await store.write(payload);}catch(reason){await draftConflict(reason,'write');throw reason;}persisted=at;
      }
    })();
    try{await persisting;}catch(reason){error=reason.message;emit();throw reason;}finally{persisting=null;}
  }
  async function flush(){
    if(timer!==null){cancel(timer);timer=null;}
    if(saving)return saving;
    if(!loaded||!value)return true;
    if(conflict)return false;
    saving=(async()=>{
      try{
        await persist();
        while(!composing&&dirty()&&valid(value)){
          const sent=copy(value),patch=submission(baseline,sent);
          let actual;
          try{actual=await write(patch);}catch(reason){
            if(reason.status===409){
              try{conflict={actual:await read(),patch};}catch{}
            }
            throw reason;
          }
          const next=fromSettings(actual),current=value;
          // Only fields unchanged since this request began may take its reply. Newer input wins.
          for(const key of Object.keys(current))if(!equal(current[key],sent[key]))next[key]=current[key];
          baseline=actual;value=next;version++;error='';emit();await persist();
        }
        if(!dirty())await clearDraft();
        error='';return true;
      }catch(reason){error=reason.message;return false;}
      finally{saving=null;emit();}
    })();
    emit();return saving;
  }
  function later(){if(timer!==null)cancel(timer);timer=schedule(()=>{timer=null;void flush();},delay);}
  return {
    snapshot,listen(fn){listeners.add(fn);return()=>listeners.delete(fn);},
    async load(seed=null){
      // Reopening a clean page re-reads real configuration (another window/MCP may have changed it).
      // Unsynced input and an in-flight write retain their original baseline for conflict detection.
      if(loaded&&(dirty()||saving||persisting||persisted<version))return snapshot();if(loadPromise)return loadPromise;
      loading=true;loadError='';emit();
      loadPromise=(async()=>{
        try{
          const [actual,saved]=await Promise.all([seed?Promise.resolve(seed):read(),store.load()]);
          baseline=actual;value=fromSettings(actual);
          if(saved?.draft&&saved.baseline){
            const held=saved;
            // Keep current service metadata, but compare unsynced edits with the values originally read.
            const patch=submission(held.baseline,held.draft);
            baseline={...actual};
            for(const key of Object.keys(patch))if(!['expected_fields','expected_revision'].includes(key)){
              value[key]=copy(held.draft[key]);
              if(!equal(actual[key],held.draft[key])&&key in held.baseline)baseline[key]=copy(held.baseline[key]);
            }
            if(patch.expected_revision)baseline.settings_revision=held.baseline.settings_revision;
            // Incomplete text must remain editable even when it isn't yet a valid submission.
            for(const key of Object.keys(held.draft))if(key in value&&!equal(held.draft[key],held.baseline[key]))value[key]=copy(held.draft[key]);
            version++;persisted=version;later();
          }
          loaded=true;loadError='';return snapshot();
        }catch(reason){loadError=reason.message;return snapshot();}
        finally{loading=false;loadPromise=null;emit();}
      })();return loadPromise;
    },
    change(next){
      value=typeof next==='function'?next(value):next;version++;error='';emit();
      void persist().catch(()=>{});later();
    },
    setComposing(active){composing=active;if(!active)later();},
    flush,
    async useInput(){
      if(!conflict)return false;
      if(conflict.kind==='draft'){
        const latest=await store.load();
        // The other editor may have changed again since the values were displayed. Review those values first.
        if(!equal(latest,conflict.saved)){conflict={...conflict,saved:latest,actual:latest?.draft||fromSettings(await read())};emit();return false;}
      }else baseline=conflict.actual;
      conflict=null;version++;error='';emit();return flush();
    },
    async useStored(){
      if(!conflict)return false;
      if(conflict.kind==='draft'){
        const latest=await store.load(),actual=await read();baseline=latest?.baseline||actual;value=latest?.draft||fromSettings(actual);conflict=null;version++;persisted=version;error='';emit();return flush();
      }
      baseline=conflict.actual;value=fromSettings(baseline);conflict=null;version++;error='';emit();await persist();await clearDraft();return true;
    },
    retain(){void persist().catch(()=>{});void flush();},
  };
}
