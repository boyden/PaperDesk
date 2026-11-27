import React,{useCallback,useLayoutEffect,useRef,useState} from 'react';
import {Minus,Plus,Scan,Move,GitBranch} from 'lucide-react';
import {tr} from '../shared/i18n';

const colors=['#6366f1','#0891b2','#a855f7','#059669','#d97706','#db2777'];
const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));
export function treeFitZoom(graph,frame){
  return clamp(Math.min((frame.width-32)/graph.width,(frame.height-32)/graph.height,1),.01,1);
}
export function branchColor(id){
  let hash=0;for(const char of id)hash=(hash*31+char.charCodeAt(0))>>>0;
  return colors[hash%colors.length];
}
export function treeEdgePath(from,to){
  const start=from.x+from.width,end=to.x,middle=(start+end)/2;
  const y1=from.y+from.height/2,y2=to.y+to.height/2;
  return `M ${start} ${y1} C ${middle} ${y1}, ${middle} ${y2}, ${end} ${y2}`;
}

function Node({node,color,onNavigate}){
  return <button type="button" className="feature-tree-node" data-node-id={node.id} data-graph-id={node.id} style={{'--branch-color':color}} onClick={()=>onNavigate(node.id)}><span>{node.name}</span><code>{node.id}</code><span className="tree-map-node-arrow" aria-hidden="true">↗</span></button>;
}

/** HTML owns layout and keyboard navigation; SVG only draws measured relationships. */
export function FeatureTreeGraph({current,branches,onNavigate}){
  const viewport=useRef(null),map=useRef(null),drag=useRef(null),pendingCenter=useRef(null),initial=useRef(true);
  const [zoom,setZoom]=useState(1),[geometry,setGeometry]=useState({width:1040,height:400,nodes:{},edges:[]});
  const [windowBox,setWindowBox]=useState({x:0,y:0,width:0,height:0}),[panning,setPanning]=useState(false);
  const [frameSize,setFrameSize]=useState({width:0,height:0});
  const offsetX=Math.max(0,(frameSize.width-geometry.width*zoom)/2),offsetY=Math.max(0,(frameSize.height-geometry.height*zoom)/2);
  const track=useCallback(()=>{
    const frame=viewport.current;if(!frame)return;
    const x=Math.max(0,(frame.clientWidth-geometry.width*zoom)/2),y=Math.max(0,(frame.clientHeight-geometry.height*zoom)/2);
    setWindowBox({x:(frame.scrollLeft-x)/zoom,y:(frame.scrollTop-y)/zoom,width:frame.clientWidth/zoom,height:frame.clientHeight/zoom});
  },[zoom,geometry.width,geometry.height]);
  useLayoutEffect(()=>{
    const element=map.current;if(!element)return;
    function measure(){
      const origin=element.getBoundingClientRect(),nodes={};
      for(const item of element.querySelectorAll('[data-graph-id]')){
        const box=item.getBoundingClientRect();nodes[item.dataset.graphId]={x:(box.left-origin.left)/zoom,y:(box.top-origin.top)/zoom,width:box.width/zoom,height:box.height/zoom};
      }
      const edges=[];
      for(const branch of branches){
        const color=branchColor(branch.node.id);
        if(nodes[current.id]&&nodes[branch.node.id])edges.push({key:branch.node.id,color,path:treeEdgePath(nodes[current.id],nodes[branch.node.id])});
        for(const child of branch.children)if(nodes[branch.node.id]&&nodes[child.id])edges.push({key:child.id,color,path:treeEdgePath(nodes[branch.node.id],nodes[child.id])});
      }
      setGeometry({width:element.offsetWidth,height:element.offsetHeight,nodes,edges});
    }
    measure();const observer=new ResizeObserver(measure);observer.observe(element);
    return()=>observer.disconnect();
  },[current,branches,zoom]);
  useLayoutEffect(()=>{
    const frame=viewport.current,root=geometry.nodes[current.id];if(!frame||!root)return;
    if(initial.current){
      frame.scrollLeft=0;frame.scrollTop=(root.y+root.height/2)*zoom-frame.clientHeight/2;initial.current=false;
    }else if(pendingCenter.current){
      const center=pendingCenter.current;frame.scrollLeft=center.x*zoom+offsetX-frame.clientWidth/2;frame.scrollTop=center.y*zoom+offsetY-frame.clientHeight/2;pendingCenter.current=null;
    }
    track();
  },[geometry,zoom,current.id,track]);
  useLayoutEffect(()=>{
    const frame=viewport.current;
    const observer=new ResizeObserver(()=>{setFrameSize({width:frame.clientWidth,height:frame.clientHeight});track();});
    observer.observe(frame);return()=>observer.disconnect();
  },[track]);
  function changeZoom(value,center){
    const frame=viewport.current;
    pendingCenter.current=center||{x:(frame.scrollLeft+frame.clientWidth/2-offsetX)/zoom,y:(frame.scrollTop+frame.clientHeight/2-offsetY)/zoom};
    setZoom(clamp(value,.01,2));
  }
  function fit(){
    const frame=viewport.current;
    changeZoom(treeFitZoom(geometry,{width:frame.clientWidth,height:frame.clientHeight}),{x:geometry.width/2,y:geometry.height/2});
  }
  function begin(event){
    if(event.button!==0||event.pointerType!=='mouse'||event.target.closest('button,[data-graph-id]'))return;
    const frame=viewport.current;drag.current={x:event.clientX,y:event.clientY,left:frame.scrollLeft,top:frame.scrollTop};
    frame.setPointerCapture(event.pointerId);setPanning(true);event.preventDefault();
  }
  function pan(event){
    if(!drag.current)return;const start=drag.current,frame=viewport.current;
    frame.scrollLeft=start.left+start.x-event.clientX;frame.scrollTop=start.top+start.y-event.clientY;
  }
  function end(){drag.current=null;setPanning(false);}
  function locate(event){
    const frame=viewport.current,root=geometry.nodes[current.id],rect=event.currentTarget.getBoundingClientRect();
    const point=event.detail===0?{x:root.x+root.width/2,y:root.y+root.height/2}:{x:(event.clientX-rect.left)/rect.width*geometry.width,y:(event.clientY-rect.top)/rect.height*geometry.height};
    frame.scrollLeft=point.x*zoom+offsetX-frame.clientWidth/2;frame.scrollTop=point.y*zoom+offsetY-frame.clientHeight/2;
  }
  return <section className="tree-map-panel" aria-label={tr('下级功能')}>
    <div className="tree-map-toolbar"><span><GitBranch size={15}/>{tr('关系图')}</span><div className="tree-map-zoom"><button type="button" aria-label={tr('缩小功能树')} disabled={zoom<=.01} onClick={()=>changeZoom(zoom/1.25)}><Minus size={15}/></button><button type="button" className="tree-map-scale" aria-label={tr('恢复原始大小')} onClick={()=>changeZoom(1)}>{Math.round(zoom*100)}%</button><button type="button" aria-label={tr('放大功能树')} disabled={zoom>=2} onClick={()=>changeZoom(zoom*1.25)}><Plus size={15}/></button><span className="tree-map-divider"/><button type="button" onClick={fit}><Scan size={15}/>{tr('适应全图')}</button></div></div>
    <div className={'tree-map-viewport'+(panning?' is-panning':'')} ref={viewport} onScroll={track} onPointerDown={begin} onPointerMove={pan} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
      <div className="tree-map-space" style={{width:geometry.width*zoom,height:geometry.height*zoom}}>
        <div className="tree-map" ref={map} style={{transform:`scale(${zoom})`,left:offsetX,top:offsetY}}>
          <svg className="tree-map-edges" width="100%" height="100%" aria-hidden="true">{geometry.edges.map(edge=><path key={edge.key} d={edge.path} stroke={edge.color}/>)}</svg>
          <div className="tree-map-root" data-graph-id={current.id}><div className="tree-map-root-label"><GitBranch size={15}/>{tr('当前节点')}</div><strong>{current.name}</strong><code>{current.id}</code></div>
          <div className="tree-map-branches">{branches.map(({node,children})=><div className="tree-map-branch" data-level="2" key={node.id}><Node node={node} color={branchColor(node.id)} onNavigate={onNavigate}/>{children.length>0&&<div className="tree-map-children">{children.map(child=><div key={child.id} data-level="3"><Node node={child} color={branchColor(node.id)} onNavigate={onNavigate}/></div>)}</div>}</div>)}</div>
        </div>
      </div>
    </div>
    <div className="tree-map-bottom"><span><Move size={13}/>{tr('拖动空白处平移 · 单击节点继续查看')}</span><span>{tr('分支颜色仅表示关系')}</span></div>
    {geometry.edges.length>0&&<button type="button" className="tree-map-overview" onClick={locate} aria-label={tr('功能树概览，键盘激活定位当前节点')} title={tr('单击概览定位')}><svg viewBox={`0 0 ${geometry.width} ${geometry.height}`} preserveAspectRatio="none" aria-hidden="true">{geometry.edges.map(edge=><path key={edge.key} d={edge.path} stroke={edge.color}/>)}{Object.entries(geometry.nodes).map(([id,box])=><rect key={id} {...box} fill={id===current.id?'#2563eb':'#cbd5e1'}/>)}<rect className="tree-map-window" x={windowBox.x} y={windowBox.y} width={windowBox.width} height={windowBox.height}/></svg></button>}
  </section>;
}
