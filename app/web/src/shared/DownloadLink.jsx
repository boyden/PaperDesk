import React,{useEffect,useRef,useState} from 'react';
import {tr} from './i18n';
import {apiErrorMessage} from './apiErrorMessage';
import {controlledDownload} from './controlledDownload.js';

export function useControlledDownload(scope){
  const [state,setState]=useState({status:'idle'}),active=useRef(null),last=useRef(null);
  useEffect(()=>{setState({status:'idle'});return()=>{active.current?.abort();active.current=null;};},[scope]);
  async function run(href,options,onSaved){
    if(active.current)return;
    const controller=new AbortController();active.current=controller;last.current={href,options,onSaved};setState({status:'loading'});
    try{const result=await controlledDownload(href,{...options,signal:controller.signal});if(active.current===controller){setState({status:'saved',filename:result.filename});onSaved?.();}}
    catch(error){if(active.current===controller&&error.name!=='AbortError')setState({status:'error',message:apiErrorMessage(error.message||'下载失败，请重试。')});}
    finally{if(active.current===controller)active.current=null;}
  }
  return {state,run,retry:()=>{const prior=last.current;if(prior)run(prior.href,prior.options,prior.onSaved);}};
}

export function DownloadStatus({state,retry}){
  if(state.status==='error')return <span role="alert" className="dictionary-error">{state.message} <button type="button" className="btn small" onClick={retry}>{tr('重试')}</button></span>;
  return null;
}

export function DownloadLink({href,file,onSaved,children,...props}){
  const download=useControlledDownload(href);
  function activate(event){if(event.type==='auxclick'&&event.button!==1)return;event.preventDefault();download.run(href,file,onSaved);}
  return <><a {...props} href={href} aria-busy={download.state.status==='loading'||undefined} onClick={activate} onAuxClick={activate}>{children}{download.state.status==='loading'?'…':''}</a><DownloadStatus {...download}/></>;
}
