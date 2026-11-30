// One explicit action binds one query. Edits/unmount invalidate late responses;
// existing results keep their own query when another search fails or is pending.
export const initialDiscoverSearchState=()=>({status:'idle',query:'',rows:[],resultsQuery:'',error:''});

export function createDiscoverSearch({request,onChange}){
  let state=initialDiscoverSearchState(),generation=0,disposed=false;
  const publish=next=>{state=next;if(!disposed)onChange(state);};
  const current=id=>!disposed&&id===generation;
  async function search(query){
    const submitted=String(query??'').trim();
    if(!submitted||disposed||state.status==='loading'&&state.query===submitted)return;
    const id=++generation;
    publish({...state,status:'loading',query:submitted,error:''});
    try{
      const rows=await request('/discover',{query:submitted});
      if(!Array.isArray(rows))throw new Error('搜索结果无法读取，请重试');
      if(current(id))publish({status:rows.length?'success':'success-empty',query:submitted,rows,resultsQuery:submitted,error:''});
    }catch(error){
      if(current(id))publish({...state,status:'error',error:error.message||String(error)});
    }
  }
  return {
    search,
    invalidate(){++generation;publish({...state,status:state.rows.length?'success':'idle',query:state.resultsQuery,error:''});},
    activate(){disposed=false;if(state.status==='loading')publish({...state,status:state.rows.length?'success':'idle',query:state.resultsQuery,error:''});},
    dispose(){disposed=true;++generation;},
  };
}
