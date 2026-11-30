const clone=value=>JSON.parse(JSON.stringify(value));
const sessions=new Map();
export async function editDraftKey(prefix,source){
  const data=new TextEncoder().encode(JSON.stringify(source));
  const digest=await crypto.subtle.digest('SHA-256',data);
  return prefix+Array.from(new Uint8Array(digest),value=>value.toString(16).padStart(2,'0')).join('');
}
// read/merge are note-only conflict recovery. Other editors keep their existing save path.
export function createEditAutosave({record,draft,store,write,values,dirty,read,merge,delay=450,sessionKey=''}){
  if(sessionKey&&sessions.has(sessionKey)){const prior=sessions.get(sessionKey);prior.rebind(write,record,read);return prior;}
  let source=clone(record),latest=clone(draft),version=0,savedVersion=0,durableVersion=0,creation=null,restoring=null,writer=write,reader=read;
  let timer=null,syncing=null,persisting=Promise.resolve(),composing=false,disposed=false,error='',validation='',listeners=new Set();
  let blocked=false,review=null,reviewing=null,resolving=false;
  const state=()=>({record:clone(source),draft:clone(latest),pending:version>savedVersion,error:error||validation,saving:!!syncing||resolving,conflicted:blocked,review:review?clone(review):null});
  const emit=()=>{for(const listener of listeners)listener(state());};
  const canReview=()=>typeof reader==='function'&&!!source.id;
  function fail(reason){if(canReview()&&reason.status===409){blocked=true;review=null;clearTimeout(timer);error='另一窗口也修改了这条笔记，请核对后继续。';}else error=reason.message||'保存失败，草稿已保留。';}
  function stage(){
    const at=version,payload={record:clone(source),draft:clone(latest),creation:creation?clone(creation):null,...(review?{review:clone(review)}:{})};
    persisting=persisting.catch(()=>{}).then(async()=>{
      if(blocked&&!review)return false;
      try{await store.write(payload);}
      catch(reason){
        if(!canReview()||reason.status!==409)throw reason;
        // A different window may merely have finished and cleared its draft. Rebase
        // that empty slot only; never replace another window's pending input.
        const other=await store.load();
        if(other!==null)throw reason;
        await store.write(payload);
      }
      durableVersion=Math.max(durableVersion,at);return true;
    }).catch(reason=>{fail(reason);emit();return false;});
    return persisting;
  }
  async function sync(){
    clearTimeout(timer);timer=null;
    if(syncing)return syncing;
    if(composing||blocked||resolving)return false;
    if(version===savedVersion)return true;
    const run=async()=>{
      while(!composing&&!blocked&&version>savedVersion){
        // Notes must observe any draft collision before attempting the domain write.
        if(canReview()){await persisting;if(blocked)return false;}
        const at=version,snapshot=clone(latest);let body;
        try{body=values(source,snapshot);validation='';}catch(reason){validation=reason.message;emit();return false;}
        if(!dirty(source,snapshot)){
          try{await store.clear();savedVersion=at;durableVersion=at;}
          catch(reason){fail(reason);emit();return false;}
          continue;
        }
        try{
          if(!source.id&&!creation){creation={body:clone(body),record:clone(source),draft:clone(snapshot)};if(!await stage())return false;}
          const sent=creation?clone(creation):{body,record:clone(source),draft:snapshot};
          const result=await writer(sent.body,sent.record);
          source={...source,...sent.body,...(result||{})};creation=null;
          savedVersion=JSON.stringify(snapshot)===JSON.stringify(sent.draft)?at:Math.max(0,at-1);error='';
          await persisting;
          if(version===savedVersion){
            try{await store.clear();durableVersion=at;}
            catch(reason){
              // The note is already committed. Another pending draft belongs to its
              // editor; a stale cleanup must neither delete it nor block this editor.
              if(!canReview()||reason.status!==409)throw reason;
            }
          }else if(!blocked)await stage();
          emit();
        }catch(reason){fail(reason);if(!blocked)await stage();emit();return false;}
      }
      return !blocked;
    };
    syncing=run();emit();
    try{return await syncing;}finally{syncing=null;if(disposed&&sessionKey)sessions.delete(sessionKey);emit();}
  }
  function schedule(){clearTimeout(timer);if(!composing&&!disposed&&!blocked)timer=setTimeout(()=>{sync().catch(()=>{});},delay);}
  const controller={
    rebind(next,current,nextRead){writer=next;reader=nextRead;source.old_file_anchor=current.old_file_anchor;disposed=false;},
    state,
    subscribe(listener){listeners.add(listener);listener(state());return()=>listeners.delete(listener);},
    restore(){if(restoring)return restoring.then(()=>{emit();return state();});restoring=(async()=>{const held=await store.load();if(held?.draft){source={...source,...held.record,old_file_anchor:record.old_file_anchor};latest=clone(held.draft);creation=held.creation?clone(held.creation):null;version++;savedVersion=0;durableVersion=version;if(canReview()&&held.review){blocked=true;review=clone(held.review);review.current.old_file_anchor=record.old_file_anchor;}else schedule();}emit();return state();})();return restoring;},
    update(next){latest=clone(next);version++;if(!blocked){error='';validation='';stage();schedule();}else if(review&&!resolving)stage();emit();},
    composition(value){composing=value;if(!value)schedule();},
    async inspectConflict(){
      if(!canReview()||!blocked)return false;
      if(review){await stage();return !!review;}
      if(reviewing)return reviewing;
      reviewing=(async()=>{
        if(syncing)await syncing;
        await persisting;
        const held=await store.load(),current=await reader(clone(source));
        if(current.id!==source.id)throw Error('笔记读取不一致，请重试。');
        const mine=clone(latest),base=clone(source);
        review={base,current:clone(current),other:held?.draft?clone(held):null,mine};
        latest=merge(base,mine,current,held);source=clone(current);version++;error='';emit();await stage();return !!review;
      })().catch(reason=>{error=reason.message||'笔记读取失败，请重试。';emit();return false;}).finally(()=>{reviewing=null;});
      return reviewing;
    },
    async resolveConflict(){
      if(!review||!blocked||composing||resolving)return false;
      resolving=true;emit();
      try{
        await persisting;if(!review)return false;
        values(review.current,latest); // Invalid merge input stays editable.
        source=clone(review.current);creation=null;validation='';
        // Do not refresh the revision here: this exact review must still match the
        // draft the user saw. A third editor means another review, never force-write.
        const at=version,payload={record:clone(source),draft:clone(latest),creation:null};
        await store.write(payload);durableVersion=at;blocked=false;review=null;error='';if(version>at)await stage();
      }catch(reason){fail(reason);emit();return false;}
      finally{resolving=false;emit();}
      return sync();
    },
    sync,
    async leave(){clearTimeout(timer);timer=null;if(version===savedVersion)return true;await persisting;if(durableVersion>=version){sync().catch(()=>{});return true;}if(blocked)return false;return await sync();},
    dispose(){disposed=true;clearTimeout(timer);timer=null;listeners.clear();if(!syncing&&sessionKey)sessions.delete(sessionKey);},
  };
  if(sessionKey)sessions.set(sessionKey,controller);
  return controller;
}
