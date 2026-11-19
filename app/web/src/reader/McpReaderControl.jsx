import React,{useEffect,useRef} from 'react';
import {tr} from '../shared/i18n';
import {consumeLaunchToken,createMcpReaderLink} from './mcpReaderLink';

// Timers, not animation frames: a reader in a background tab must still finish and answer its command.
export const nextFrames=(count=2)=>new Promise(resolve=>{const step=left=>left?setTimeout(()=>step(left-1),16):resolve();step(count);});

/** One reader link per mounted Reader; hostRef.current is refreshed every render so it always sees current state. */
export function useMcpReaderLink(hostRef,watched){
  const link=useRef(null);
  useEffect(()=>{
    const host={state:()=>hostRef.current.state(),selection:()=>hostRef.current.selection(),run:(...args)=>hostRef.current.run(...args),
      apply:command=>hostRef.current.apply(command),onWaiting:(...args)=>hostRef.current.onWaiting(...args)};
    const instance=createMcpReaderLink({host,launch:consumeLaunchToken()});
    link.current=instance;instance.start().catch(()=>{});
    const changed=()=>instance.stateChanged();
    // Leaving or reloading the page never runs React cleanup; the tab must still say it is gone.
    const leave=()=>instance.stop();
    window.addEventListener('focus',changed);window.addEventListener('blur',changed);document.addEventListener('visibilitychange',changed);window.addEventListener('pagehide',leave);
    return()=>{window.removeEventListener('focus',changed);window.removeEventListener('blur',changed);document.removeEventListener('visibilitychange',changed);window.removeEventListener('pagehide',leave);instance.stop();if(link.current===instance)link.current=null;};
  },[]);
  useEffect(()=>{link.current?.stateChanged();},watched);
  return link;
}

/** Shown while an AI command waits for the user's decision about an unsaved draft (PD-MCP-006 waiting_user). */
export function McpCommandNotice({waiting}){
  if(!waiting)return null;
  return <div className="mcp-command-notice" role="status"><span>{tr('AI连接请求切换或关闭右栏，请先处理未保存的修改。')}</span>
    <button className="btn small" onClick={waiting.controls.continue}>{tr('继续执行')}</button>
    <button className="btn small" onClick={waiting.controls.cancel}>{tr('取消AI请求')}</button></div>;
}
