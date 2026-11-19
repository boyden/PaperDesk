import {startSelectionTranslation} from './selectionTranslation.js';

// A card can outlive many queries. Request generations own results; window
// geometry and saved notes belong to the card and never reset on source change.
export function createDictionarySession({paperId,selection,request,onState,onComplete,onSourceSuccess,start=startSelectionTranslation}){
  let active=true,generation=0,job=null,current='',lastAttempt='',success=null,busy=false;
  function select(engine,{retry=false}={}){
    if(!active||!engine||!retry&&engine===current)return false;
    const switched=Boolean(lastAttempt);job?.cancel();const id=++generation;current=engine;lastAttempt=engine;busy=true;
    job=start({paperId,selection,mode:'dictionary',engine,delay:0,request,
      onState(value){
        if(!active||generation!==id)return;
        if(['success','partial'].includes(value.status)){
          busy=false;success={engine,state:value};current=engine;
          onState({...value,lookupEngine:engine,resultEngine:engine});if(switched)onSourceSuccess?.(engine);return;
        }
        if(value.status==='error'){
          busy=false;
          if(success){current=success.engine;onState({...success.state,lookupEngine:success.engine,resultEngine:success.engine,switchError:{...value,engine}});}
          else onState({...value,lookupEngine:engine});
          return;
        }
        onState({...value,...(success?{content:success.state.content,provider:success.state.provider,resultEngine:success.engine}:{}),lookupEngine:engine});
      },
      onComplete(result){if(active&&generation===id)onComplete?.(result);}
    });
    return true;
  }
  return {select,retry(){return select(lastAttempt,{retry:true});},read(){return job?.read();},
    cancel(){active=false;++generation;job?.cancel();},get busy(){return busy;}};
}
