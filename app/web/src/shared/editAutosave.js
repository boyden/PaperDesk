// Serial autosave of a personal note. Durable drafts use the same-origin local draft store, never browser storage.
const clone=value=>JSON.parse(JSON.stringify(value));
const sessions=new Map();
export async function editDraftKey(prefix,source){
  const bytes=new TextEncoder().encode(JSON.stringify(source));
  const digest=await globalThis.crypto.subtle.digest('SHA-256',bytes);
  return prefix+Array.from(new Uint8Array(digest),value=>value.toString(16).padStart(2,'0')).join('');
}

export function createEditAutosave({record,draft,store,write,values,dirty,delay=450,sessionKey=''}){
  if(sessionKey&&sessions.has(sessionKey)){const prior=sessions.get(sessionKey);prior.rebind(write,record);return prior;}
  let source=clone(record),latest=clone(draft),version=0,savedVersion=0,durableVersion=0,creation=null,restoring=null,writer=write;
  let timer=null,syncing=null,persisting=Promise.resolve(),composing=false,disposed=false,error='',validation='',listeners=new Set();
  const state=()=>({record:clone(source),draft:clone(latest),pending:version>savedVersion,error:error||validation,saving:!!syncing});
  const emit=()=>{for(const listener of listeners)listener(state());};
  function stage(){
    const at=version,payload={record:clone(source),draft:clone(latest),creation:creation?clone(creation):null};
    // A rejected write must not break the queue; CAS conflicts are retained as real failures by the store.
    persisting=persisting.catch(()=>{}).then(()=>store.write(payload)).then(()=>{durableVersion=Math.max(durableVersion,at);return true;},reason=>{error=reason.message||'保存失败，草稿已保留。';emit();return false;});
    return persisting;
  }
  async function sync(){
    clearTimeout(timer);timer=null;
    if(syncing)return syncing;
    if(composing||version===savedVersion)return true;
    const run=async()=>{
      while(!composing&&version>savedVersion){
        const at=version,snapshot=clone(latest);let body;
        try{body=values(source,snapshot);validation='';}catch(reason){validation=reason.message;emit();return false;}
        if(!dirty(source,snapshot)){try{await store.clear();savedVersion=at;durableVersion=at;}catch(reason){error=reason.message||'保存失败，草稿已保留。';emit();return false;}continue;}
        try{
          // Freeze the first create request durably before sending it. An unknown reply is replayed verbatim
          // to recover its original ID, even when the user continued editing after a network failure.
          if(!source.id&&!creation){creation={body:clone(body),record:clone(source),draft:clone(snapshot)};if(!await stage())return false;}
          const sent=creation?clone(creation):{body,record:clone(source),draft:snapshot};
          const result=await writer(sent.body,sent.record);
          source={...source,...sent.body,...(result||{})};creation=null;
          savedVersion=JSON.stringify(snapshot)===JSON.stringify(sent.draft)?at:Math.max(0,at-1);error='';
          // The persisted new-note receipt includes its ID before another write can create anything.
          await persisting;
          if(version===savedVersion){await store.clear();durableVersion=at;}else await stage();
          emit();
        }catch(reason){error=reason.message||'保存失败，草稿已保留。';await stage();emit();return false;}
      }
      return true;
    };
    syncing=run();emit();
    try{return await syncing;}finally{syncing=null;if(disposed&&sessionKey)sessions.delete(sessionKey);emit();}
  }
  function schedule(){clearTimeout(timer);if(!composing&&!disposed)timer=setTimeout(()=>{sync().catch(()=>{});},delay);}
  const controller={
    rebind(next,current){writer=next;source.old_file_anchor=current.old_file_anchor;disposed=false;},
    state,subscribe(listener){listeners.add(listener);listener(state());return()=>listeners.delete(listener);},
    restore(){if(restoring)return restoring.then(()=>{emit();return state();});restoring=(async()=>{const held=await store.load();if(held?.draft){source={...source,...held.record,old_file_anchor:record.old_file_anchor};latest=clone(held.draft);creation=held.creation?clone(held.creation):null;version++;savedVersion=0;durableVersion=version;schedule();}emit();return state();})();return restoring;},
    update(next){latest=clone(next);version++;error='';validation='';stage();schedule();emit();},
    composition(value){composing=value;if(!value)schedule();},
    sync,
    async leave(){
      clearTimeout(timer);timer=null;
      if(version===savedVersion)return true;
      await persisting;
      if(durableVersion>=version){sync().catch(()=>{});return true;}
      return await sync();
    },
    dispose(){disposed=true;clearTimeout(timer);timer=null;listeners.clear();if(!syncing&&sessionKey)sessions.delete(sessionKey);},
  };
  if(sessionKey)sessions.set(sessionKey,controller);
  return controller;
}
