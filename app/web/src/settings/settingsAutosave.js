import {useEffect,useRef,useState} from 'react';
import {api,json} from '../shared/ui';
import {createEditDraftStore} from '../shared/editDrafts.js';
import {createSettingsAutosave} from './settingsAutosaveModel.js';

const sessions=new Map();
export function useSettingsAutosave({scope,initial=null,fromSettings,submission,valid}){
  const session=useRef(null);
  if(!session.current){
    const create=()=>createSettingsAutosave({store:createEditDraftStore(scope),read:()=>api('/settings'),write:body=>api('/settings',json(body,'PUT')),fromSettings,submission,valid});
    // Seeded renders are isolated tests; normal routed pages retain the same in-flight writer across unmounts.
    if(initial)session.current=create();else{if(!sessions.has(scope))sessions.set(scope,create());session.current=sessions.get(scope);}
  }
  const controller=session.current;
  const [state,setState]=useState(()=>initial?{...controller.snapshot(),value:fromSettings(initial),baseline:initial}:controller.snapshot());
  const [waiting,setWaiting]=useState(false);
  useEffect(()=>{if(!state.saving){setWaiting(false);return;}const timer=setTimeout(()=>setWaiting(true),1500);return()=>clearTimeout(timer);},[state.saving]);
  useEffect(()=>{const off=controller.listen(setState);void controller.load(initial);const retain=()=>controller.retain(),refresh=()=>{void controller.load(initial);};window.addEventListener('pagehide',retain);window.addEventListener('focus',refresh);return()=>{off();window.removeEventListener('pagehide',retain);window.removeEventListener('focus',refresh);controller.retain();};},[controller]);
  return {...state,waiting,getSnapshot:()=>controller.snapshot(),baselineRef:{current:state.baseline},setValue:next=>controller.change(next),retry:()=>controller.load(initial),retrySave:()=>controller.flush(),useInput:()=>controller.useInput(),useStored:()=>controller.useStored(),composition:{onCompositionStart:()=>controller.setComposing(true),onCompositionEnd:()=>controller.setComposing(false)}};
}

export const validSettingsUrl=value=>{try{const u=new URL(String(value));return ['http:','https:'].includes(u.protocol)&&!!u.hostname;}catch{return false;}};
