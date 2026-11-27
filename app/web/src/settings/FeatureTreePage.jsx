import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {tr,useLanguage} from '../shared/i18n';
import {featureTreeIndex,featureTreeView,featureTreePath,readFeatureNode,readFeatureTree} from './featureTreeModel';
import {FeatureTreeGraph} from './FeatureTreeGraph';
import './feature-tree.css';

const fields=[['implementation','实现状态'],['automatic','自动检查 A'],['interface','界面检查 U'],['external','外部／设备检查 E'],['acceptance','完整验收 G／证据']];
function NodeDetails({node,source}){
  return <details className="feature-tree-details" key={node.id}><summary>{tr('查看当前节点状态与证据')}</summary>
    <p className="feature-tree-source">{tr('来源')}：<code>{source}:{node.source_line}</code></p>
    <dl>{fields.map(([key,label])=><React.Fragment key={key}><dt>{tr(label)}</dt><dd>{node.coverage?.[key]||tr('总表未记录此字段')}</dd></React.Fragment>)}</dl>
    {!node.coverage&&<p>{tr('此节点没有单独的覆盖记录，不从上下级推算完成状态。')}</p>}
    {node.source_notes?.length>0&&<div className="feature-tree-source-notes"><h3>{tr('原始线索与证据')}</h3>{node.source_notes.map((note,i)=><p key={i}>{note}</p>)}</div>}
    <p className="feature-tree-note">{tr('覆盖与证据保留总表原文；文档路径可复制查阅。')}</p>
  </details>;
}

export function FeatureTreeContent({data,nodeId,onNavigate,headingRef}){
  const view=featureTreeView(featureTreeIndex(data),nodeId);
  if(!view)return <section className="feature-tree-state" role="alert"><h1 ref={headingRef} tabIndex={-1}>{tr('当前功能节点已失效')}</h1><p>{tr('总表中没有这个编号，节点可能已被移除。')}</p><code>{nodeId}</code><button type="button" onClick={()=>onNavigate(data.root_id)}>{tr('回到根节点')}</button></section>;
  const {current,ancestors,branches}=view;
  return <>
    <nav className="feature-tree-breadcrumb" aria-label={tr('功能树祖先路径')}><ol>{ancestors.map(node=><li key={node.id}><button type="button" onClick={()=>onNavigate(node.id)}>{node.name}<code>{node.id}</code></button></li>)}<li aria-current="page"><span>{current.name}<code>{current.id}</code></span></li></ol></nav>
    <section className="feature-tree-current" data-level="1" aria-labelledby="feature-tree-current-heading">
      <h1 id="feature-tree-current-heading" ref={headingRef} tabIndex={-1}>{current.name}</h1><code>{current.id}</code>
      {current.parent_id!==null&&<div className="feature-tree-navigation"><button type="button" onClick={()=>onNavigate(current.parent_id)}>{tr('返回上一级')}</button><button type="button" onClick={()=>onNavigate(data.root_id)}>{tr('回到根节点')}</button></div>}
      <NodeDetails node={current} source={data.source}/>
    </section>
    {branches.length>0?<FeatureTreeGraph key={current.id} current={current} branches={branches} onNavigate={onNavigate}/>:<p className="feature-tree-empty" role="status">{tr('无下级功能')}</p>}
  </>;
}

export function FeatureTreePage(){
  const language=useLanguage(),[nodeId,setNodeId]=useState(()=>readFeatureNode(window.location));
  const [requestId,setRequestId]=useState(0),[state,setState]=useState({phase:'loading',data:null});
  const headingRef=useRef(null);
  useEffect(()=>{
    const pop=()=>setNodeId(readFeatureNode(window.location));window.addEventListener('popstate',pop);
    return()=>window.removeEventListener('popstate',pop);
  },[]);
  useEffect(()=>{
    document.title=tr('功能树 · PaperDesk');
  },[language]);
  useEffect(()=>{
    const controller=new AbortController();let active=true;
    setState({phase:'loading',data:null});
    readFeatureTree({signal:controller.signal}).then(data=>{if(active)setState({phase:'ready',data});}).catch(()=>{if(active)setState({phase:'error',data:null});});
    return()=>{active=false;controller.abort();};
  },[requestId]);
  useLayoutEffect(()=>{if(state.phase==='ready')headingRef.current?.focus();},[nodeId,state]);
  function navigate(id){
    if(id===nodeId)return;
    window.history.pushState(window.history.state,'',featureTreePath(id));setNodeId(id);
  }
  function refresh(){setState({phase:'loading',data:null});setRequestId(value=>value+1);}
  return <main className="feature-tree-page">
    <header className="feature-tree-header"><div><a className="feature-tree-brand" href="/?view=settings">PaperDesk</a><span>{tr('功能树')}</span></div><div className="feature-tree-toolbar"><a href="/?view=settings">{tr('返回设置')}</a><button type="button" onClick={refresh} disabled={state.phase==='loading'}>{tr('刷新功能树')}</button></div></header>
    <p className="feature-tree-intro">{tr('沿着连线浏览功能，单击节点继续展开。')}</p>
    {state.phase==='loading'?<section className="feature-tree-state" role="status" aria-busy="true"><p>{tr('正在读取功能树…')}</p></section>:state.phase==='error'?<section className="feature-tree-state" role="alert"><h1>{tr('功能树读取失败')}</h1><p>{tr('无法读取功能总表，请检查本机文档后重试。')}</p><button type="button" onClick={refresh}>{tr('重试')}</button></section>:<FeatureTreeContent data={state.data} nodeId={nodeId} onNavigate={navigate} headingRef={headingRef}/>}
  </main>;
}
