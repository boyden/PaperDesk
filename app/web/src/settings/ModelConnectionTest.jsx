import React,{useEffect,useRef,useState} from 'react';
import {tr} from '../shared/i18n';
import {api,json} from '../shared/ui';

// One explicit action: finish the existing settings writer, then test that exact saved configuration.
// Request/response content and credentials are deliberately not displayed or persisted here.
export function ModelConnectionTest({form,editVersion,submission}){
  const [result,setResult]=useState(null),[running,setRunning]=useState(null);
  const pending=useRef(false),alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  const value=form.value,requiredKey=value.model_services?.[value.provider]?.required_key;
  const missing=!value.base_url?.trim()||!value.model?.trim()||(requiredKey&&(!value.has_key||value.clear_key)&&!value.api_key?.trim());
  const unchanged=revision=>revision===form.baselineRef.current?.settings_revision&&!Object.keys(submission(form.baselineRef.current,form.value)).length;
  const shown=result?.version===editVersion.current&&(!result.revision||unchanged(result.revision))?result:null;
  const busy=running!==null,testing=busy&&running===editVersion.current;
  async function test(){
    if(pending.current)return;
    const version=editVersion.current;
    let revision=null;
    pending.current=true;setRunning(version);setResult(null);
    const current=()=>alive.current&&version===editVersion.current;
    try{
      if(!await form.retrySave())throw Error(tr('配置尚未保存，请先处理上方的保存问题。'));
      if(!current())return;
      const state=form.getSnapshot();
      if(Object.keys(submission(state.baseline,state.value)).length)throw Error(tr('请先填写有效的模型设置。'));
      const saved=state.baseline;
      revision=saved.settings_revision;
      const expected_fields=Object.fromEntries(['provider','base_url','model','reasoning_effort'].map(key=>[key,saved[key]??'']));
      const data=await api('/ai/connection-test',json({expected_revision:saved.settings_revision,expected_fields}));
      if(data.ok!==true)throw Error(tr('模型连接测试未通过。'));
      const latest=form.getSnapshot();
      if(current()&&latest.baseline.settings_revision===saved.settings_revision&&!Object.keys(submission(latest.baseline,latest.value)).length)setResult({ok:true,time:data.tested_at,version,revision:saved.settings_revision});
    }catch(error){if(current()&&(!revision||form.getSnapshot().baseline.settings_revision===revision))setResult({ok:false,text:error.message,time:new Date().toISOString(),version,revision});}
    finally{pending.current=false;if(alive.current)setRunning(null);}
  }
  const time=shown?.time?new Date(shown.time).toLocaleString():'';
  return <div className="settings-connection-test">
    <button type="button" className="btn small" disabled={busy||missing} onClick={test}>{tr(busy?(testing?'测试中…':'等待上次测试结束…'):'测试连接')}</button>
    <p className="fineprint">{tr(value.provider==='ollama'?'只向所选 Ollama 发送固定测试短句。':'只向所选服务发送固定测试短句，可能产生少量费用。')}</p>
    {!testing&&<p className={'fineprint'+(shown?.ok===false?' text-danger':'')} role={shown?.ok===false?'alert':'status'}>{shown?<>{tr(shown.ok?'最近测试成功':'最近测试失败')} · <time dateTime={shown.time}>{time}</time>{shown.text&&<> · {shown.text}</>}</>:tr(missing?'缺少连接配置':'未测试')}</p>}
    <details className="settings-help"><summary>{tr('测试详情')}</summary><p className="fineprint">{tr('固定消息：You are testing a model connection. / Reply with OK. 仅检查文本回复，不发送论文、笔记、对话或自定义指令；不验证图片、搜索或全文处理。')}</p></details>
  </div>;
}
