// The preview request is local. Only send() consumes its reviewed token and may contact Crossref.
// Query edits invalidate outstanding UI responses; they never repeat a previously approved submission.
export const initialDiscoverSearchState=()=>({status:'idle',query:'',rows:[],preview:null,error:''});

export function createDiscoverSearch({request,onChange,onError=()=>{}}){
  let state=initialDiscoverSearchState(),generation=0,disposed=false;
  const publish=next=>{state=next;if(!disposed)onChange(state);};
  const current=id=>!disposed&&id===generation;
  async function prepare(query){
    const submitted=String(query??'').trim();
    if(!submitted||disposed)return;
    const id=++generation;
    publish({status:'loading-preview',query:submitted,rows:[],preview:null,error:''});
    try{
      const preview=await request('/discover/preview',{query:submitted});
      if(current(id))publish({...state,status:'preview',preview});
    }catch(error){
      if(current(id)){publish({...state,status:'error',error:error.message||String(error)});onError(error);}
    }
  }
  async function send(){
    if(disposed||state.status!=='preview'||!state.preview)return;
    const reviewed=state.preview,id=++generation;
    publish({...state,status:'loading-results',preview:null,error:''});
    try{
      const rows=await request('/discover/run',{token:reviewed.token,approval:'Send'});
      if(current(id))publish({...state,status:rows.length?'success':'success-empty',rows});
    }catch(error){
      if(current(id)){publish({...state,status:'error',error:error.message||String(error)});onError(error);}
    }
  }
  return {
    prepare,send,
    invalidate(){++generation;publish(initialDiscoverSearchState());},
    cancelPreview(){if(state.status==='preview'){++generation;publish(initialDiscoverSearchState());}},
    activate(){disposed=false;},
    dispose(){disposed=true;++generation;},
  };
}
