'use strict';

const $ = id => document.getElementById(id);
const EXECUTION_ROLES = new Set(['product', 'engineering', 'qa', 'architecture']);
const CENTERS = {product:[330,250],engineering:[1270,250],qa:[1270,780],architecture:[330,780],shared:[800,950],coordination:[800,440]};
const KINDS = {index:'索引',template:'模板',record:'工作记录',spec:'规范与说明'};
const VIEW_TITLES = {all:'文档之间，如何协作',cross:'跨角色的直接关联',isolated:'完全孤立的文档',unreferenced:'还没有被其他文档引用',indexOnly:'仅被索引收录的文档',broken:'需要检查的本地引用',new:'本次监测新增的文档'};
const state = {data:null,roles:new Set(),view:'all',query:'',mentions:false,selected:null,hovered:null,
  positions:new Map(),paused:false,loading:false,lastNew:0,tab:'detail',camera:{x:0,y:0,scale:.5},size:{w:0,h:0},initialFit:true};
const canvas = $('network');
const ctx = canvas.getContext('2d');
let globalNodes = new Map(), globalEdges = [], visibleNodes = [], visibleEdges = [], drawn = new Map();
let drawFrame = null, toastTimer = null, readingRequest = 0;

function element(tag, text, className) {
  const result = document.createElement(tag);
  if (text !== undefined) result.textContent = text;
  if (className) result.className = className;
  return result;
}
function dateTime(stamp, short=false) {
  if (!stamp) return '未知';
  return new Intl.DateTimeFormat('zh-CN', {timeZone:'America/New_York',
    ...(short ? {hour:'2-digit',minute:'2-digit',second:'2-digit'} : {month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})}).format(new Date(stamp*1000));
}
function shortLabel(node) { return node.code || node.label; }
function color(node) { return state.data.roles[node.role].color; }
function isCross(edge) {
  const from = globalNodes.get(edge.source), to = globalNodes.get(edge.target);
  return EXECUTION_ROLES.has(from.role) && EXECUTION_ROLES.has(to.role) && from.role !== to.role;
}
function toast(message) {
  $('toast').textContent = message; $('toast').hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').hidden = true, 4000);
}

function derive() {
  globalNodes = new Map(state.data.nodes.map(node => [node.id,{...node,inbound:[],outbound:[]}])) ;
  globalEdges = state.data.edges.filter(edge => edge.types.includes('link') || state.mentions);
  for (const edge of globalEdges) {
    globalNodes.get(edge.source).outbound.push(edge);
    globalNodes.get(edge.target).inbound.push(edge);
  }
  for (const node of globalNodes.values()) {
    node.incoming = node.inbound.length; node.outgoing = node.outbound.length;
    node.isolated = !node.incoming && !node.outgoing;
    node.unreferenced = !node.incoming;
    node.indexOnly = !!node.incoming && node.inbound.every(edge => globalNodes.get(edge.source).kind==='index');
    node.broken = state.data.brokenLinks.some(link=>link.source===node.id);
    node.crossRoles = new Set([...node.inbound.map(edge=>globalNodes.get(edge.source).role),
      ...node.outbound.map(edge=>globalNodes.get(edge.target).role)].filter(role=>EXECUTION_ROLES.has(role)&&role!==node.role));
    node.radius = Math.min(18, 5.7+Math.sqrt(node.incoming+node.outgoing)*1.6);
  }
  const crossIds = new Set(globalEdges.filter(isCross).flatMap(edge=>[edge.source,edge.target]));
  const query = state.query.trim().toLocaleLowerCase();
  visibleNodes = [...globalNodes.values()].filter(node => state.roles.has(node.role)
    && (!query || `${node.title} ${node.id} ${node.code}`.toLocaleLowerCase().includes(query))
    && (state.view==='all' || (state.view==='cross'?crossIds.has(node.id):state.view==='new'?node.sessionNew:node[state.view])));
  const ids = new Set(visibleNodes.map(node=>node.id));
  visibleEdges = globalEdges.filter(edge=>ids.has(edge.source)&&ids.has(edge.target)&&(state.view!=='cross'||isCross(edge)));
}

function positionNewNodes() {
  let added=false;
  for (const role of Object.keys(state.data.roles)) {
    const group = [...globalNodes.values()].filter(node=>node.role===role).sort((a,b)=>(b.incoming+b.outgoing)-(a.incoming+a.outgoing)||a.id.localeCompare(b.id));
    group.forEach((node,index)=>{
      if (state.positions.has(node.id)) return;
      added=true;
      const [cx,cy] = CENTERS[role], angle = index*2.399963;
      const radius = index ? 58*Math.sqrt(index) : 0;
      state.positions.set(node.id,{x:cx+Math.cos(angle)*radius,y:cy+Math.sin(angle)*radius*.8});
    });
  }
  for (const id of state.positions.keys()) if (!globalNodes.has(id)) state.positions.delete(id);
  if(added) {
    const nodes=[...globalNodes.values()],scale=Math.max(.22,Math.min((state.size.w||700)/1800,(state.size.h||430)/1250));
    for(let pass=0;pass<100;pass++)for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++){
      const a=state.positions.get(nodes[i].id),b=state.positions.get(nodes[j].id),dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||1;
      const minimum=(nodes[i].radius+nodes[j].radius+10)/scale;
      if(d<minimum){const push=(minimum-d)*.5;a.x-=dx/d*push;a.y-=dy/d*push;b.x+=dx/d*push;b.y+=dy/d*push;}
    }
  }
}

function renderRoleFilters() {
  const container = $('role-filters');
  if (!container.children.length) {
    for (const [role,info] of Object.entries(state.data.roles)) {
      const label=element('label',undefined,'role-filter');label.style.setProperty('--role-color',info.color);
      const input=element('input');input.type='checkbox';input.value=role;input.checked=true;
      input.addEventListener('change',()=>{input.checked?state.roles.add(role):state.roles.delete(role);render(true);});
      input.setAttribute('aria-label',info.label);
      const shortNames={product:'产品',engineering:'开发',qa:'测试',architecture:'架构',shared:'共享',coordination:'协作'};
      const dot=element('i',undefined,'role-dot'),name=element('span',shortNames[role]),count=element('span','0','role-count');
      label.append(input,dot,name,count);container.append(label);
    }
  }
  for (const label of container.children) {
    const input=label.querySelector('input');input.checked=state.roles.has(input.value);
    label.querySelector('.role-count').textContent=state.data.nodes.filter(node=>node.role===input.value).length;
  }
}

function renderList() {
  const container=$('document-list');container.replaceChildren();
  const nodes=[...visibleNodes].sort((a,b)=>b.sessionNew-a.sessionNew||(b.incoming+b.outgoing)-(a.incoming+a.outgoing)||a.title.localeCompare(b.title,'zh-CN'));
  for (const node of nodes) {
    const button=element('button',undefined,'document-item'+(state.selected===node.id?' selected':''));
    button.setAttribute('aria-label',node.title);button.setAttribute('aria-pressed',String(state.selected===node.id));
    const dot=element('i',undefined,'role-dot');dot.style.setProperty('--role-color',color(node));
    const content=element('span'),title=element('strong',(node.code?node.code+' · ':'')+node.label);
    content.append(title,element('small',`${KINDS[node.kind]} · ${node.incoming+node.outgoing} 条关联${node.sessionNew?' · 新增':''}`));
    button.append(dot,content);button.addEventListener('click',()=>selectNode(node.id));container.append(button);
  }
  if (!nodes.length) container.append(element('p','此范围暂无文档','empty-note'));
  $('list-count').textContent=nodes.length;
}

function renderStats() {
  $('stat-documents').textContent=globalNodes.size;
  $('stat-untracked').textContent=state.data.metrics.untracked;
  $('stat-cross').textContent=globalEdges.filter(isCross).length;
  $('stat-isolated').textContent=[...globalNodes.values()].filter(node=>node.isolated).length;
  $('stat-new').textContent=state.data.metrics.sessionNew;
  $('stat-created').textContent=`今日创建 ${state.data.metrics.createdToday} 份¹ · 文件系统时间`;
  $('graph-title').textContent=VIEW_TITLES[state.view];
  $('graph-summary').textContent=`显示 ${visibleNodes.length} / ${globalNodes.size} 份文档 · ${visibleEdges.length} 条当前范围内引用${state.mentions?'（含路径提及）':''}`;
  $('project-name').textContent=state.data.rootName;
  $('head').textContent=state.data.head?'Git '+state.data.head:'无 Git 记录';
  $('scan-time').textContent='扫描于 '+dateTime(state.data.generatedAt,true);
  $('graph-empty').hidden=!!visibleNodes.length;
  if (!visibleNodes.length) {
    $('graph-empty').querySelector('strong').textContent=state.view==='isolated'?'目前没有完全孤立文档':state.view==='new'?'监测期间尚无新增文档':'这个范围里没有文档';
    $('graph-empty').querySelector('p').textContent=state.view==='isolated'?'每份文档都至少与另一份有引用关系。':'试试其他角色、关系或搜索词。';
  }
}

function relationList(containerId, edges, direction) {
  const container=$(containerId);container.replaceChildren();
  for (const edge of [...edges].sort((a,b)=>a[direction].localeCompare(b[direction]))) {
    const node=globalNodes.get(edge[direction]);
    const button=element('button',undefined,'relation-row');
    const dot=element('i',undefined,'role-dot');dot.style.setProperty('--role-color',color(node));
    const body=element('span');body.append(element('strong',(node.code?node.code+' · ':'')+node.label),element('small',state.data.roles[node.role].label+(edge.types.includes('link')?' · 显式引用':' · 路径提及')));
    button.append(dot,body);button.addEventListener('click',()=>selectNode(node.id,true));container.append(button);
  }
  if (!edges.length) container.append(element('p',direction==='source'?'当前没有其他文档引用它。':'没有引用扫描范围内的其他文档。','empty-note'));
}

function renderDetail() {
  const node=globalNodes.get(state.selected);
  $('detail-placeholder').hidden=!!node;$('detail').hidden=!node;
  if (!node) return;
  const role=$('detail-role');role.replaceChildren();role.style.color=color(node);
  const dot=element('i',undefined,'role-dot');dot.style.setProperty('--role-color',color(node));role.append(dot,element('span',state.data.roles[node.role].label+' / '+KINDS[node.kind]));
  $('detail-title').textContent=node.title;$('detail-path').textContent=node.id;
  const badges=$('detail-badges');badges.replaceChildren();
  if (node.isolated) badges.append(element('span','完全孤立','badge alert'));
  else if (node.unreferenced) badges.append(element('span','尚未被引用','badge alert'));
  if (node.indexOnly) badges.append(element('span','仅被索引引用','badge'));
  if (node.sessionNew) badges.append(element('span','本次新增','badge new'));
  if (node.isUntracked) badges.append(element('span','Git 未跟踪','badge alert'));
  else if (node.gitStatus.trim()) badges.append(element('span','有未提交修改','badge'));
  else badges.append(element('span',state.data.head?'Git 已跟踪':'未取得 Git 状态','badge'));
  $('detail-in').textContent=node.incoming;$('detail-out').textContent=node.outgoing;$('detail-cross').textContent=node.crossRoles.size;
  const dates=$('detail-dates');dates.replaceChildren();
  for (const [label,value] of [['最后修改',dateTime(node.modified)],['文件创建',dateTime(node.created)],['首次纳入 Git',dateTime(node.firstCommitted)]]) {
    const row=element('div');row.append(element('span',label),element('span',value));dates.append(row);
  }
  $('incoming-count').textContent=node.incoming;$('outgoing-count').textContent=node.outgoing;
  relationList('incoming-list',node.inbound,'source');relationList('outgoing-list',node.outbound,'target');
  const broken=state.data.brokenLinks.filter(link=>link.source===node.id);
  $('broken-section').hidden=!broken.length;$('broken-list').replaceChildren();
  for (const link of broken) $('broken-list').append(element('p',link.reason+' · '+link.target,'broken-row'));
}

function renderActivity() {
  $('event-count').textContent=state.data.events.length;$('growth-new').textContent=state.data.metrics.sessionNew;$('growth-today').textContent=state.data.metrics.createdToday;
  const counts=Object.keys(state.data.roles).map(role=>[role,state.data.nodes.filter(node=>node.role===role).length]);
  const max=Math.max(1,...counts.map(([,count])=>count));$('role-growth').replaceChildren();
  for (const [role,count] of counts) {
    const info=state.data.roles[role],row=element('div',undefined,'role-growth-row'),track=element('div',undefined,'role-growth-track'),bar=element('div',undefined,'role-growth-bar');
    bar.style.width=(count/max*100)+'%';bar.style.background=info.color;track.append(bar);row.append(element('span',info.label),track,element('strong',count));$('role-growth').append(row);
  }
  const container=$('activity-list');container.replaceChildren();
  const kinds={added:['新增文档','#8ae5c4'],changed:['文档更新','#6cafff'],removed:['文档移除','#f5ac68']};
  for (const event of state.data.events.slice(0,25)) {
    const [label,eventColor]=kinds[event.kind],item=element('div',undefined,'activity-event');item.style.setProperty('--event-color',eventColor);
    const header=element('header');header.append(element('span',label),element('time',dateTime(event.time,true)));
    const button=element('button',event.path);button.disabled=!globalNodes.has(event.path);
    button.addEventListener('click',()=>{setTab('detail');selectNode(event.path,true);});item.append(header,button);container.append(item);
  }
  if (!state.data.events.length) container.append(element('p','监测已开始。此后新增、修改或移除的文档会出现在这里。','empty-note'));
}

function render(fit=false) {
  if (!state.data) return;
  derive();positionNewNodes();renderRoleFilters();renderStats();renderList();renderDetail();renderActivity();
  if (fit||state.initialFit) {fitView();state.initialFit=false;}
  scheduleDraw();
}
function selectNode(id,reveal=false) {
  const node=globalNodes.get(id);if(!node)return;
  setTab('detail');
  state.selected=id;
  if (reveal&&!visibleNodes.some(item=>item.id===id)) {
    state.roles.add(node.role);state.view='all';state.query='';$('view').value='all';$('search').value='';
  }
  render();
}
function fitView() {
  if (!visibleNodes.length||!state.size.w)return;
  const positions=visibleNodes.map(node=>state.positions.get(node.id));
  const left=Math.min(...positions.map(p=>p.x)),right=Math.max(...positions.map(p=>p.x)),top=Math.min(...positions.map(p=>p.y)),bottom=Math.max(...positions.map(p=>p.y));
  const scale=Math.min(1.15,(state.size.w-125)/Math.max(350,right-left+130),(state.size.h-125)/Math.max(300,bottom-top+130));
  state.camera={scale:Math.max(.13,scale),x:state.size.w/2-(left+right)/2*scale,y:state.size.h/2-(top+bottom)/2*scale};
  scheduleDraw();
}
function screen(position) { const {x,y,scale}=state.camera;return {x:position.x*scale+x,y:position.y*scale+y}; }
function scheduleDraw() { if(drawFrame===null)drawFrame=requestAnimationFrame(()=>{drawFrame=null;draw();}); }
function draw() {
  const {w,h}=state.size,dpr=Math.min(window.devicePixelRatio||1,2);
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);drawn.clear();
  if(!state.data)return;
  ctx.fillStyle='#526781';ctx.globalAlpha=.16;
  for(let x=24;x<w;x+=28)for(let y=16;y<h;y+=28)ctx.fillRect(x,y,1,1);
  ctx.globalAlpha=1;
  const relevant=new Set([state.selected,state.hovered]);
  for(const edge of globalEdges)if(edge.source===state.selected||edge.target===state.selected||edge.source===state.hovered||edge.target===state.hovered){relevant.add(edge.source);relevant.add(edge.target);}
  for(const role of state.roles){
    if(!visibleNodes.some(node=>node.role===role))continue;
    const members=visibleNodes.filter(node=>node.role===role).map(node=>state.positions.get(node.id));
    const center=screen({x:members.reduce((sum,p)=>sum+p.x,0)/members.length,y:members.reduce((sum,p)=>sum+p.y,0)/members.length}),info=state.data.roles[role];
    ctx.globalAlpha=.035;ctx.fillStyle=info.color;ctx.beginPath();ctx.ellipse(center.x,center.y,Math.max(58,235*state.camera.scale),Math.max(45,180*state.camera.scale),0,0,Math.PI*2);ctx.fill();
    ctx.globalAlpha=.65;ctx.fillStyle=info.color;ctx.font='500 10px -apple-system, "PingFang SC", sans-serif';ctx.textAlign='center';
    const labelY=Math.min(...members.map(p=>screen(p).y))-25;
    if(labelY>12&&labelY<h-16)ctx.fillText(info.label,center.x,labelY);
  }
  ctx.globalAlpha=1;
  for(const edge of visibleEdges){
    const source=globalNodes.get(edge.source),target=globalNodes.get(edge.target),a=screen(state.positions.get(edge.source)),b=screen(state.positions.get(edge.target));
    const active=edge.source===state.selected||edge.target===state.selected||edge.source===state.hovered||edge.target===state.hovered;
    const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1,curve=Math.min(14,len*.06),cx=(a.x+b.x)/2-dy/len*curve,cy=(a.y+b.y)/2+dx/len*curve;
    ctx.strokeStyle=active?color(target):isCross(edge)?'#7790b1':color(source);
    ctx.globalAlpha=active?.77:state.selected?.10:.25;ctx.lineWidth=active?1.15:.65;
    ctx.setLineDash(edge.types.includes('link')?[]:[3,4]);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.quadraticCurveTo(cx,cy,b.x,b.y);ctx.stroke();ctx.setLineDash([]);
    if(active||(!state.selected&&len>70)){
      const angle=Math.atan2(b.y-cy,b.x-cx),tip={x:b.x-Math.cos(angle)*(target.radius+4),y:b.y-Math.sin(angle)*(target.radius+4)};
      ctx.fillStyle=ctx.strokeStyle;ctx.beginPath();ctx.moveTo(tip.x,tip.y);ctx.lineTo(tip.x-Math.cos(angle-.5)*4,tip.y-Math.sin(angle-.5)*4);ctx.lineTo(tip.x-Math.cos(angle+.5)*4,tip.y-Math.sin(angle+.5)*4);ctx.closePath();ctx.fill();
    }
  }
  ctx.globalAlpha=1;
  for(const node of visibleNodes){
    const position=screen(state.positions.get(node.id)),selected=node.id===state.selected,hovered=node.id===state.hovered;
    drawn.set(node.id,{...position,r:node.radius});
    ctx.globalAlpha=state.selected&&!relevant.has(node.id)?.45:1;
    if(selected||hovered||node.sessionNew){ctx.strokeStyle=node.sessionNew?'#f5ac68':color(node);ctx.lineWidth=selected?1.4:.8;ctx.beginPath();ctx.arc(position.x,position.y,node.radius+7,0,Math.PI*2);ctx.stroke();}
    if(node.isUntracked){ctx.setLineDash([2,3]);ctx.globalAlpha*=.7;ctx.strokeStyle=color(node);ctx.lineWidth=.8;ctx.beginPath();ctx.arc(position.x,position.y,node.radius+3,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);}
    ctx.globalAlpha=state.selected&&!relevant.has(node.id)?.45:1;
    ctx.beginPath();ctx.arc(position.x,position.y,node.radius,0,Math.PI*2);ctx.fillStyle=color(node);ctx.fill();
    ctx.strokeStyle='#101a28';ctx.lineWidth=2;ctx.stroke();
    if(node.kind==='index'){ctx.fillStyle='#101a28';ctx.fillRect(position.x-2,position.y-2,4,4);}
  }
  ctx.globalAlpha=1;
  const occupied=[...drawn.values()].map(p=>({x:p.x-p.r-4,y:p.y-p.r-4,w:p.r*2+8,h:p.r*2+8}));
  const labelNodes=[...visibleNodes].sort((a,b)=>Number(b.id===state.hovered)-Number(a.id===state.hovered)||Number(b.id===state.selected)-Number(a.id===state.selected)||Number(relevant.has(b.id))-Number(relevant.has(a.id))||(b.incoming+b.outgoing)-(a.incoming+a.outgoing));
  for(const node of labelNodes){
    const p=drawn.get(node.id),active=node.id===state.selected||node.id===state.hovered;
    if(state.selected&&!relevant.has(node.id)&&!active)continue;
    let label=shortLabel(node);if(label.length>16)label=label.slice(0,15)+'…';
    ctx.font=(active?'600 ':'400 ')+(active?'12':'10')+'px -apple-system, "PingFang SC", sans-serif';
    const width=ctx.measureText(label).width+8;
    const candidates=[{x:p.x-width/2,y:p.y+p.r+8},{x:p.x-width/2,y:p.y-p.r-23},{x:p.x+p.r+8,y:p.y-7},{x:p.x-p.r-width-8,y:p.y-7}].map(box=>({...box,w:width,h:15}));
    const box=candidates.find(box=>box.x>2&&box.x+box.w<w-2&&box.y>2&&box.y+box.h<h-34&&!occupied.some(b=>box.x<b.x+b.w&&box.x+box.w>b.x&&box.y<b.y+b.h&&box.y+box.h>b.y));
    if(!box)continue;
    occupied.push(box);ctx.fillStyle=active?'#ecf5ff':'#a0b2c9';ctx.textAlign='left';ctx.textBaseline='top';ctx.fillText(label,box.x+4,box.y);
  }
  ctx.textBaseline='alphabetic';ctx.globalAlpha=1;
}

function zoom(factor,x=state.size.w/2,y=state.size.h/2) {
  const old=state.camera,newScale=Math.max(.12,Math.min(3,old.scale*factor));
  state.camera={scale:newScale,x:x-(x-old.x)/old.scale*newScale,y:y-(y-old.y)/old.scale*newScale};scheduleDraw();
}
function hit(x,y){return [...drawn.entries()].reverse().find(([,p])=>Math.hypot(p.x-x,p.y-y)<=p.r+5)?.[0]||null;}
function pointer(event){const bounds=canvas.getBoundingClientRect();return{x:event.clientX-bounds.left,y:event.clientY-bounds.top};}
let drag=null;
canvas.addEventListener('pointerdown',event=>{if(event.button!==0)return;const p=pointer(event);drag={id:hit(p.x,p.y),start:p,last:p,moved:false};canvas.setPointerCapture(event.pointerId);canvas.classList.add('dragging');$('node-tooltip').hidden=true;});
canvas.addEventListener('pointermove',event=>{
  const p=pointer(event);
  if(drag){
    if(Math.hypot(p.x-drag.start.x,p.y-drag.start.y)>3)drag.moved=true;
    if(drag.id){const target=state.positions.get(drag.id);target.x+=(p.x-drag.last.x)/state.camera.scale;target.y+=(p.y-drag.last.y)/state.camera.scale;}
    else {state.camera.x+=p.x-drag.last.x;state.camera.y+=p.y-drag.last.y;}
    drag.last=p;scheduleDraw();return;
  }
  const id=hit(p.x,p.y);if(id!==state.hovered){state.hovered=id;scheduleDraw();}
  const tooltip=$('node-tooltip');tooltip.hidden=!id;
  if(id){const node=globalNodes.get(id);tooltip.replaceChildren(element('div',node.title),element('small',`${state.data.roles[node.role].label} · 被引用 ${node.incoming} · 引用 ${node.outgoing}`));tooltip.style.left=Math.max(8,Math.min(p.x+16,state.size.w-285))+'px';tooltip.style.top=Math.max(8,Math.min(p.y+15,state.size.h-75))+'px';}
});
function endDrag(event){if(!drag)return;if(!drag.moved&&drag.id)selectNode(drag.id);drag=null;canvas.classList.remove('dragging');if(canvas.hasPointerCapture(event.pointerId))canvas.releasePointerCapture(event.pointerId);}
canvas.addEventListener('pointerup',endDrag);canvas.addEventListener('pointercancel',()=>{drag=null;canvas.classList.remove('dragging');});
canvas.addEventListener('pointerleave',()=>{if(!drag){state.hovered=null;$('node-tooltip').hidden=true;scheduleDraw();}});
canvas.addEventListener('wheel',event=>{event.preventDefault();const p=pointer(event);zoom(Math.exp(-event.deltaY*.001),p.x,p.y);},{passive:false});
new ResizeObserver(entries=>{const box=entries[0].contentRect,dpr=Math.min(window.devicePixelRatio||1,2);state.size={w:box.width,h:box.height};canvas.width=Math.round(box.width*dpr);canvas.height=Math.round(box.height*dpr);if(state.data)fitView();else scheduleDraw();}).observe($('graph-wrap'));

function setTab(tab){state.tab=tab;for(const button of document.querySelectorAll('[data-panel]'))button.setAttribute('aria-selected',String(button.dataset.panel===tab));$('detail-panel').hidden=tab!=='detail';$('activity-panel').hidden=tab!=='activity';}
document.querySelectorAll('[data-panel]').forEach(button=>button.addEventListener('click',()=>setTab(button.dataset.panel)));
$('view').addEventListener('change',event=>{state.view=event.target.value;render(true);});
$('search').addEventListener('input',event=>{state.query=event.target.value;render(true);});
$('mentions').addEventListener('change',event=>{state.mentions=event.target.checked;render(true);});
function clearFilters(){state.roles=new Set(Object.keys(state.data.roles));state.view='all';state.query='';$('view').value='all';$('search').value='';render(true);}
$('all-roles').addEventListener('click',clearFilters);$('clear-filters').addEventListener('click',clearFilters);
document.querySelectorAll('[data-view]').forEach(button=>button.addEventListener('click',()=>{state.view=button.dataset.view;$('view').value=state.view;render(true);if(state.view==='new')setTab('activity');}));
$('zoom-in').addEventListener('click',()=>zoom(1.25));$('zoom-out').addEventListener('click',()=>zoom(.8));$('reset').addEventListener('click',fitView);
$('help').addEventListener('click',()=>$('help-dialog').showModal());$('close-help').addEventListener('click',()=>$('help-dialog').close());$('help-done').addEventListener('click',()=>$('help-dialog').close());
$('close-document').addEventListener('click',()=>$('document-dialog').close());
$('read-document').addEventListener('click',async()=>{
  const node=globalNodes.get(state.selected);if(!node)return;const request=++readingRequest;
  $('document-dialog-title').textContent=node.title;$('document-dialog-path').textContent=node.id;$('document-content').textContent='正在读取…';$('document-dialog').showModal();
  try{const response=await fetch('/api/document?path='+encodeURIComponent(node.id),{cache:'no-store'});if(!response.ok)throw Error('文档暂时无法读取');const value=await response.json();if(request===readingRequest)$('document-content').textContent=value.text;}
  catch(error){if(request===readingRequest)$('document-content').textContent=error.message;}
});
$('pause').addEventListener('click',()=>{state.paused=!state.paused;$('pause').textContent=state.paused?'继续':'暂停';$('live-label').lastChild.textContent=state.paused?' 已暂停':'实时监测';$('live-label').classList.toggle('paused',state.paused);if(!state.paused)load();});
$('refresh').addEventListener('click',()=>load(true));
$('export').addEventListener('click',()=>{if(!state.data)return;const blob=new Blob([JSON.stringify(state.data,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),link=element('a');link.href=url;link.download='paperdesk-document-network.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('已导出当前关系快照');});

async function load(manual=false){
  if(state.loading||(!manual&&state.paused))return;state.loading=true;
  try{
    const response=await fetch('/api/graph',{cache:'no-store'});if(!response.ok)throw Error('扫描服务返回 '+response.status);
    const data=await response.json(),first=!state.data,changed=first||data.revision!==state.data.revision;
    state.data=data;if(first)state.roles=new Set(Object.keys(data.roles));
    if(state.selected&&!data.nodes.some(node=>node.id===state.selected))state.selected=null;
    if(changed)render();else{$('scan-time').textContent='扫描于 '+dateTime(data.generatedAt,true);renderActivity();}
    if(data.metrics.sessionNew>state.lastNew)toast(`发现 ${data.metrics.sessionNew-state.lastNew} 份新文档`);
    state.lastNew=data.metrics.sessionNew;$('graph-loading').hidden=true;$('error-banner').hidden=true;
    if(manual)toast('已刷新当前文档关系');
  }catch(error){$('error-banner').textContent='暂时无法刷新：'+error.message+'。已有网络保留，可重试刷新。';$('error-banner').hidden=false;$('graph-loading').hidden=true;}
  finally{state.loading=false;}
}
load();setInterval(()=>load(),4000);
