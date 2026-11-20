import React,{useEffect,useRef,useState} from 'react';
import {Folder,FileText,ChevronRight,ChevronDown,MoreHorizontal,Ban,CornerLeftUp,Inbox} from 'lucide-react';
import {tr} from '../shared/i18n';
import {api,json} from '../shared/ui';
import {copyPaperLink,paperPath} from '../shared/paperRoutes';
import {InlineField} from './InlineEdit';
import {FolderContextMenu,PaperContextMenu} from './PaperContextMenu';
import {FolderDeleteDialog,createFolder,renameFolder} from './LibraryTools';
import {foldersAfterRemoval} from './paperMenuModel.js';
import {dropHalf,dropZone,folderInsertionLine,folderInsertionPlan,folderSiblingPlan,insertionLine,insertionPlan,orderedMovedIds} from './sidebarOrderModel.js';
import {folderIds} from './libraryFolderActions';
import {useFolderMove,useFolderReparent,usePaperCopy} from './folderMoves.js';
import {HOVER_EXPAND_MS,EDGE_DELAY_MS,beginFolderDrag,beginPaperDrag,currentDrag,dragKind,edgeScrollStep,endDrag,folderPath,subscribeDrag} from './folderDragModel.js';
export {folderIds} from './libraryFolderActions';

export const paperDragLabel=count=>tr`移动 ${count} 篇`;
const folderDragLabel=name=>tr('移动文件夹 ')+name;

export function FolderTree({folders,papers,order={},view,selected,onNavigate,onPaperOpen,onFolderDeleted,reload,notify,emptyAction,onImportFiles,onSaveFields,onDelete}){
  const [expanded,setExpanded]=useState(new Set());
  const [drag,setDrag]=useState(null),[hover,setHover]=useState(null),[slot,setSlot]=useState(null),[fslot,setFslot]=useState(null),[menu,setMenu]=useState(null),[renaming,setRenaming]=useState(null),[folderMenu,setFolderMenu]=useState(null),[folderRenaming,setFolderRenaming]=useState(null),[folderDeleting,setFolderDeleting]=useState(null);
  const arranging=useRef(false);
  const moving=useFolderMove({folders,papers,reload,notify}),copying=usePaperCopy({folders,reload,notify});
  const reparent=useFolderReparent({folders,reload,notify,onMoved:plan=>{for(let id=plan.parentId;id;id=folders.find(f=>f.id===id)?.parent_id)keepOpen(id);}});
  const tree=useRef(null),autoOpened=useRef(new Set()),hoverTimer=useRef(null),hoverTarget=useRef(null),edge=useRef({step:0,timer:null,frame:null});
  const byFolder=new Map(),unfiled=[],byId=new Map(papers.map(paper=>[paper.id,paper]));
  for(const paper of papers){
    const ids=folderIds(paper);
    if(!ids.length)unfiled.push(paper);
    for(const id of ids){if(!byFolder.has(id))byFolder.set(id,[]);byFolder.get(id).push(paper);}
  }
  // Each list shows its saved manual order (PD-FLD-007); a list without one keeps the library order.
  const scopeIds=scope=>(Array.isArray(order[scope])?order[scope].filter(id=>byId.has(id)):(scope===''?unfiled:byFolder.get(scope)||[]).map(paper=>paper.id));
  const membersOf=scope=>scopeIds(scope).map(id=>byId.get(id));

  function keepOpen(id){autoOpened.current.delete(id);setExpanded(prev=>new Set(prev).add(id));}
  function stopEdge(){clearTimeout(edge.current.timer);cancelAnimationFrame(edge.current.frame);edge.current={step:0,timer:null,frame:null};}
  // Folders opened only by hovering close again when the drag ends; a drop target and its
  // ancestors were already removed from this set, so they stay open and visible.
  function finishDrag(){
    clearTimeout(hoverTimer.current);hoverTarget.current=null;stopEdge();
    if(autoOpened.current.size){const opened=new Set(autoOpened.current);setExpanded(prev=>new Set([...prev].filter(id=>!opened.has(id))));}
    autoOpened.current=new Set();setHover(null);setSlot(null);setFslot(null);setDrag(null);
  }
  useEffect(()=>subscribeDrag(value=>{if(value)setDrag(value);else finishDrag();}),[]);
  useEffect(()=>{const end=()=>endDrag();document.addEventListener('dragend',end);document.addEventListener('drop',end);return()=>{document.removeEventListener('dragend',end);document.removeEventListener('drop',end);};},[]);
  useEffect(()=>()=>{clearTimeout(hoverTimer.current);stopEdge();},[]);

  function sessionFor(event){
    const kind=dragKind(event.dataTransfer.types),active=currentDrag();
    if(kind==='files')return {kind:'files',count:event.dataTransfer.items?.length||0};
    if(active&&active.kind===kind)return active;
    return kind?{kind}:null;
  }
  function stateFor(target,active){
    if(!active)return {valid:false};
    if(active.kind==='folder'){
      if(target!=='root')return {valid:false,reason:'not-folder-target'};
      const plan=folderInsertionPlan({folders,dragId:active.folderId,where:{root:true}});
      return {valid:plan.valid&&!plan.noop,reason:plan.noop?'unchanged':plan.reason,label:tr('移到顶层末尾'),plan};
    }
    if(target==='root')return {valid:false};
    if(active.kind==='files'){if(target==='unfiled')return {valid:false};return {valid:true,to:folderPath(folders,target.id),label:tr`导入到 ${target.name}，${active.count||''} 个文件`};}
    return {valid:true,to:target==='unfiled'?tr('未分类'):folderPath(folders,target.id),label:target==='unfiled'?tr`移动 ${active.count} 篇到未分类`:tr`移动 ${active.count} 篇到 ${folderPath(folders,target.id)}`};
  }
  function over(event,target){
    const active=sessionFor(event);
    if(!active)return;
    const state=stateFor(target,active),key=target==='root'||target==='unfiled'?target:target.id;
    // Valid targets accept the drop; invalid ones keep the browser's no-drop cursor.
    if(state.valid){event.preventDefault();event.dataTransfer.dropEffect=active.kind==='files'?'copy':'move';}
    else event.dataTransfer.dropEffect='none';
    event.stopPropagation();
    setHover(current=>current?.key===key&&current.valid===state.valid?current:{key,valid:state.valid,label:state.valid?(state.label||tr('移至 ')+state.to):state.reason==='unchanged'?tr('已在该位置'):tr('不能放到这里')});
    if(hoverTarget.current!==key){
      hoverTarget.current=key;clearTimeout(hoverTimer.current);
      if(typeof target==='object'&&!expanded.has(target.id)&&(folders.some(f=>f.parent_id===target.id)||byFolder.has(target.id)||active.kind==='papers'))
        hoverTimer.current=setTimeout(()=>{autoOpened.current.add(target.id);setExpanded(prev=>new Set(prev).add(target.id));},HOVER_EXPAND_MS);
    }
  }
  function leave(event){if(!event.currentTarget.contains(event.relatedTarget)){clearTimeout(hoverTimer.current);hoverTarget.current=null;setHover(null);}}
  function treeOver(event){
    if(!dragKind(event.dataTransfer.types)||!tree.current)return;
    const step=edgeScrollStep(event.clientY,tree.current.getBoundingClientRect());
    if(!step){stopEdge();return;}
    edge.current.step=step;
    if(edge.current.timer||edge.current.frame)return;
    edge.current.timer=setTimeout(()=>{edge.current.timer=null;const tick=()=>{if(!edge.current.step||!tree.current)return;tree.current.scrollTop+=edge.current.step;edge.current.frame=requestAnimationFrame(tick);};tick();},EDGE_DELAY_MS);
  }
  function drop(event,target){
    const active=sessionFor(event),state=active&&stateFor(target,active);
    if(!state?.valid)return;
    event.preventDefault();event.stopPropagation();
    const targetId=target==='root'||target==='unfiled'?null:target.id;
    if(targetId){keepOpen(targetId);for(let parent=folders.find(f=>f.id===targetId)?.parent_id;parent;parent=folders.find(f=>f.id===parent)?.parent_id)keepOpen(parent);}
    if(active.kind==='files'){onImportFiles?.(event.dataTransfer.files,targetId);}
    else if(active.kind==='folder'){reparent.request(state.plan);}
    else if(active.ids?.length){moving.requestMove([...active.ids],targetId||'');}
    else{const pid=event.dataTransfer.getData('application/paperdesk-paper');if(pid)moving.requestMove([pid],targetId||'');}
    endDrag();
  }
  const dropProps=target=>({onDragOver:event=>over(event,target),onDragEnter:event=>over(event,target),onDragLeave:leave,onDrop:event=>drop(event,target)});

  // ---- PD-FLD-003: a folder dragged over a folder row: top 25% before, middle 50% inside, bottom 25% after ----
  function folderPlanAt(event,folder){
    const active=sessionFor(event);
    if(!active||active.kind!=='folder'||!active.folderId)return null;
    const zone=dropZone(event.currentTarget.getBoundingClientRect(),event.clientY);
    return {zone,plan:folderInsertionPlan({folders,dragId:active.folderId,where:{rowId:folder.id,zone}})};
  }
  function folderOver(event,folder){
    const found=folderPlanAt(event,folder);
    if(!found)return;
    const {plan,zone}=found,valid=plan.valid&&!plan.noop,inside=zone==='inside';
    if(valid){event.preventDefault();event.dataTransfer.dropEffect='move';}else event.dataTransfer.dropEffect='none';
    event.stopPropagation();
    const label=!valid?(plan.noop?tr('已在该位置'):tr('不能放到这里')):inside?tr('移入 ')+folder.name:zone==='before'?tr('放在 ')+folder.name+tr(' 前'):tr('放在 ')+folder.name+tr(' 后');
    if(inside||!valid)setHover(current=>current?.key===folder.id&&current.valid===valid&&current.label===label?current:{key:folder.id,valid,label,folder:true});else setHover(null);
    setFslot(valid&&!inside?(current=>current?.key===folder.id&&current.line.side===zone&&current.label===label?current:{key:folder.id,line:folderInsertionLine(plan),label}):null);
    // Only the middle zone of a valid target auto-expands, after a steady 600 ms.
    const expandKey=valid&&inside?folder.id:null;
    if(hoverTarget.current!==expandKey){
      hoverTarget.current=expandKey;clearTimeout(hoverTimer.current);
      if(expandKey&&!expanded.has(folder.id)&&(folders.some(f=>f.parent_id===folder.id)||byFolder.has(folder.id)))
        hoverTimer.current=setTimeout(()=>{autoOpened.current.add(folder.id);setExpanded(prev=>new Set(prev).add(folder.id));},HOVER_EXPAND_MS);
    }
  }
  function folderDrop(event,folder){
    const found=folderPlanAt(event,folder);
    if(!found)return;
    event.preventDefault();event.stopPropagation();
    const {plan}=found;
    if(plan.valid&&!plan.noop)for(let id=plan.parentId;id;id=folders.find(f=>f.id===id)?.parent_id)keepOpen(id);
    endDrag();
    if(plan.valid&&!plan.noop)reparent.request(plan);
  }
  const folderRowProps=folder=>{
    const folderDrag=event=>dragKind(event.dataTransfer.types)==='folder';
    return {onDragOver:event=>folderDrag(event)?folderOver(event,folder):over(event,folder),onDragEnter:event=>folderDrag(event)?folderOver(event,folder):over(event,folder),
      onDragLeave:event=>{leave(event);if(!event.currentTarget.contains(event.relatedTarget))setFslot(current=>current?.key===folder.id?null:current);},
      onDrop:event=>folderDrag(event)?folderDrop(event,folder):drop(event,folder)};
  };
  const insertLine=(folder,side,depth)=>fslot?.key===folder.id&&fslot.line?.side===side&&<div className="folder-insert-line" style={{'--indent':(8+depth*12)+'px'}} aria-hidden="true"/>;
  // Folder drags show only the green line / target outline; the words stay for screen readers (PD-FLD-003 r20).
  const fslotHint=folder=>fslot?.key===folder.id&&<span className="folder-slot-status" role="status">{fslot.label}</span>;
  const hoverClass=key=>hover?.key===key?(hover.valid?' drop-target':' drop-invalid'):'';
  const hint=key=>hover?.key===key&&(hover.folder?<span className="folder-slot-status" role="status">{hover.label}</span>:<span className={'drop-hint'+(hover.valid?'':' invalid')} role="status">{!hover.valid&&<Ban size={12}/>}{hover.label}</span>);

  // ---- PD-FLD-007: insertion between papers of one list ----
  function planFor(event,scope,where){
    const active=sessionFor(event);
    if(!active||active.kind!=='papers'||!active.ids?.length)return null;
    const ids=scopeIds(scope),moved=orderedMovedIds(active.ids,active.sourceOrder?.length?active.sourceOrder:papers.map(paper=>paper.id));
    const gone=scope!==''&&!folders.some(folder=>folder.id===scope);
    return {ids,moved,plan:gone?{valid:false,reason:'missing'}:insertionPlan({order:ids,moved,where})};
  }
  function slotLabel(scope,found){
    const name=scope?folderPath(folders,scope):tr('未分类'),count=found.moved.length;
    return found.plan.reorder?tr`调整 ${count} 篇的顺序`:tr`移动 ${count} 篇到 ${name}，插在此处`;
  }
  function slotOver(event,scope,where,key){
    const found=planFor(event,scope,where);
    if(!found)return;
    const {plan}=found,valid=plan.valid&&!plan.noop,line=valid?insertionLine(found.ids,plan):null;
    if(valid){event.preventDefault();event.dataTransfer.dropEffect='move';}else event.dataTransfer.dropEffect='none';
    const label=valid?slotLabel(scope,found):plan.noop?tr('已在该位置'):tr('不能放到这里');
    setHover(null);
    setSlot(current=>current&&current.key===key&&current.valid===valid&&current.scope===scope&&current.line?.rowId===line?.rowId&&current.line?.side===line?.side&&current.label===label?current:{key,scope,valid,line,label});
  }
  function slotDrop(event,scope,where){
    const found=planFor(event,scope,where);
    if(!found)return;
    event.preventDefault();
    const {plan}=found;
    endDrag();
    if(!plan.valid||plan.noop)return;
    for(let id=scope;id;id=folders.find(f=>f.id===id)?.parent_id)keepOpen(id);
    if(plan.reorder)arrange(scope,found.moved,plan.beforeId,found.ids);
    else moving.requestMove(found.moved,scope,{beforeId:plan.beforeId,expected:found.ids});
  }
  // One write; a changed list is reloaded rather than mis-inserted into.
  async function arrange(scope,ids,beforeId,expected){
    if(arranging.current)return;
    arranging.current=true;
    try{await api('/sidebar-order',json({scope,paper_ids:ids,before_id:beforeId,expected_order:expected}));await reload();}
    catch(error){
      if(error?.status===409){notify(tr('列表已变化，已重新加载'));try{await reload();}catch{}}
      else notify(error.message);
    }
    finally{arranging.current=false;}
  }
  // where may depend on the pointer (upper/lower half of a row), so it can be a function of the event.
  const slotProps=(scope,where,key)=>{
    const at=event=>typeof where==='function'?where(event):where,over=event=>slotOver(event,scope,at(event),key);
    return {onDragOver:over,onDragEnter:over,onDragLeave:event=>{if(!event.currentTarget.contains(event.relatedTarget))setSlot(current=>current?.key===key?null:current);},onDrop:event=>slotDrop(event,scope,at(event))};
  };
  // r19: paper-reorder feedback is the green line and plus only; the text stays for screen readers and takes no space.
  const slotHint=key=>slot?.key===key&&<span className="folder-slot-status" role="status">{slot.label}</span>;

  // ---- PD-FLD-008: menu for one paper ----
  const rowKey=(scope,id)=>scope+'|'+id;
  const rowLink=(scope,id)=>tree.current?.querySelector('[data-paper-row="'+rowKey(scope,id)+'"] .folder-paper-link');
  function focusRow(scope,id){requestAnimationFrame(()=>rowLink(scope,id)?.focus({preventScroll:true}));}
  function openMenu(paper,scope,anchor){setMenu({id:paper.id,scope,anchor});}
  function closeMenu(restoreFocus){const current=menu;setMenu(null);if(restoreFocus&&current)focusRow(current.scope,current.id);}
  useEffect(()=>{
    if(!menu)return;
    if(!byId.has(menu.id)||menu.scope&&!folders.some(folder=>folder.id===menu.scope)){setMenu(null);notify(tr('这篇文献或文件夹已变化，菜单已关闭'));}
  },[menu,papers,folders]);
  async function runAction(action,extra={}){
    const current=menu,paper=current&&byId.get(current.id);
    setMenu(null);
    if(!paper){notify(tr('这篇文献已不存在，列表已刷新'));reload().catch(()=>{});return;}
    const scope=current.scope;
    if(action==='open'){const link=document.createElement('a');link.href=paperPath(paper);link.target='_blank';link.rel='noopener noreferrer';document.body.appendChild(link);link.click();link.remove();onPaperOpen?.(paper);focusRow(scope,paper.id);}
    else if(action==='copy'){copyPaperLink(paper).then(()=>notify(tr('文献链接已复制'))).catch(()=>notify(tr('复制失败，可从新标签页的地址栏复制链接')));focusRow(scope,paper.id);}
    else if(action==='rename')setRenaming({id:paper.id,scope});
    else if(action==='move'){
      if(extra.targetId&&!folders.some(folder=>folder.id===extra.targetId)){notify(tr('目标文件夹已不存在，请刷新后重试'));return;}
      // The move commits at once (r26); focus stays on the row.
      rowLink(scope,paper.id)?.focus({preventScroll:true});
      moving.requestMove([paper.id],extra.targetId||'');
    }else if(action==='remove'){
      const held=folderIds(paper);
      if(!held.includes(scope)){notify(tr('文献归属已变化，已刷新'));reload().catch(()=>{});return;}
      try{
        await api('/papers/'+paper.id,json({folder_ids:foldersAfterRemoval(paper,scope),expected_fields:{folder_ids:held}},'PATCH'));
        await reload();
        const name=folders.find(folder=>folder.id===scope)?.name||'';
        notify(held.length>1?tr`已从“${name}”移出，其他文件夹保留`:tr('已移出，文献现在在未分类'));
      }catch(error){
        notify(error?.status===409?tr('文献归属已变化，已刷新，请重试'):error.message);
        if(error?.status===409)reload().catch(()=>{});
      }
    }else if(action==='copyTo'){focusRow(scope,paper.id);copying.copy(paper,extra.targetId);}
    else if(action==='delete')onDelete?.(paper);
  }
  // 新建文件夹 inside a target tree: the folder stays even if the move/copy is then cancelled; nothing is moved.
  async function createFromMenu(name,parentId){
    const folder=await createFolder(name,parentId);
    try{await reload();}catch(error){notify(error.message);}
    return folder;
  }
  const menuPaper=menu&&byId.get(menu.id);

  // ---- PD-FLD-003: compact menu for one folder ----
  const folderLink=id=>tree.current?.querySelector('[data-folder-row="'+id+'"] .folder-link');
  function focusFolder(id){requestAnimationFrame(()=>folderLink(id)?.focus({preventScroll:true}));}
  function closeFolderMenu(restoreFocus){const current=folderMenu;setFolderMenu(null);if(restoreFocus&&current)focusFolder(current.id);}
  useEffect(()=>{
    if(folderMenu&&!folders.some(folder=>folder.id===folderMenu.id)){setFolderMenu(null);notify(tr('这篇文献或文件夹已变化，菜单已关闭'));}
  },[folderMenu,folders]);
  function runFolderAction(action,extra={}){
    const current=folderMenu,folder=current&&folders.find(item=>item.id===current.id);
    setFolderMenu(null);
    if(!folder){notify(tr('文件夹已变化，已重新加载，请重试'));reload().catch(()=>{});return;}
    if(action==='rename'){setFolderRenaming(folder.id);return;}
    // Focus returns to the folder; delete confirms first, moves commit at once (r26).
    folderLink(folder.id)?.focus({preventScroll:true});
    if(action==='delete'){setFolderDeleting(folder);return;}
    if(action==='move'){
      if(extra.targetId&&!folders.some(item=>item.id===extra.targetId)){notify(tr('目标文件夹已不存在，请刷新后重试'));return;}
      reparent.request(folderInsertionPlan({folders,dragId:folder.id,where:extra.targetId?{rowId:extra.targetId,zone:'inside'}:{root:true}}));
      return;
    }
    // top/up/down/bottom: one write within the current parent, saved at once; a disabled step never gets here.
    const plan=folderSiblingPlan({folders,folderId:folder.id,action});
    if(plan)reparent.request(plan);
  }

  function paperRow(paper,scope,depth){
    const key=rowKey(scope,paper.id),line=slot?.valid&&slot.scope===scope&&slot.line?.rowId===paper.id?' insert-'+slot.line.side:'',bad=slot&&!slot.valid&&slot.key===key?' insert-invalid':'';
    if(renaming?.id===paper.id&&renaming.scope===scope&&onSaveFields)return <div key={key} className="folder-paper-row editing" data-paper-row={key} style={{paddingLeft:25+depth*12}}><FileText size={15}/><InlineField startEditing value={paper.title} display={null} editLabel="重命名" onSave={(title,{keepMine}={})=>onSaveFields(paper,{title},{keepMine})} onLatest={()=>reload().catch(error=>notify(error.message))} onFinish={()=>{setRenaming(null);focusRow(scope,paper.id);}}/></div>;
    const show=(event,anchor)=>{event.preventDefault();event.stopPropagation();openMenu(paper,scope,anchor);};
    return <div key={key} className={'folder-paper-row'+line+bad} data-paper-row={key} {...slotProps(scope,event=>({rowId:paper.id,half:dropHalf(event.currentTarget.getBoundingClientRect(),event.clientY)}),key)}>
      <a className="folder-paper-link" style={{paddingLeft:25+depth*12}} href={paperPath(paper)} target="_blank" rel="noopener noreferrer" title={paper.title} draggable aria-haspopup="menu" onDragStart={event=>beginPaperDrag(event,paper.id,selected,paperDragLabel,scopeIds(scope))} onClick={e=>{if(!e.defaultPrevented)onPaperOpen?.(paper);}} onAuxClick={e=>{if(e.button===1&&!e.defaultPrevented)onPaperOpen?.(paper);}}
        onContextMenu={event=>show(event,{x:event.clientX,y:event.clientY})}
        onKeyDown={event=>{if(event.key==='ContextMenu'||event.key==='F10'&&event.shiftKey){const box=event.currentTarget.getBoundingClientRect();show(event,{x:box.left+28,y:box.bottom});}}}><FileText size={15}/><span>{paper.title}</span></a>
      <button type="button" className="folder-paper-more sidebar-more icon-btn" aria-haspopup="menu" aria-expanded={menu?.id===paper.id&&menu.scope===scope} aria-label={tr('更多')+' '+paper.title} title={tr('更多')} onClick={event=>{const box=event.currentTarget.getBoundingClientRect();show(event,{x:box.left,y:box.bottom});}}><MoreHorizontal size={14}/></button>
      {slotHint(key)}
    </div>;
  }
  function paperRows(scope,depth){
    const members=membersOf(scope),dragging=drag?.kind==='papers';
    const zone=(where,name)=>{const key=rowKey(scope,name),active=slot?.key===key;return <div key={key} className={'folder-paper-zone '+name+(active&&slot.valid?' insert-here':'')+(active&&!slot.valid?' insert-invalid':'')} {...slotProps(scope,where,key)}>{name==='empty'&&<span className="folder-paper-empty">{tr('拖到此处，放为第一篇')}</span>}<span className="zone-hit"/>{slotHint(key)}</div>;};
    return <>{dragging&&members.length>0&&zone({edge:'start'},'start')}{members.map(paper=>paperRow(paper,scope,depth))}{dragging&&(members.length?zone({edge:'end'},'end'):zone({edge:'empty'},'empty'))}</>;
  }
  function children(parent=null,ancestors=[]){
    return folders.filter(f=>(f.parent_id||null)===parent&&!ancestors.includes(f.id)).map(folder=>{
      const members=byFolder.get(folder.id)||[];
      const hasChildren=folders.some(f=>f.parent_id===folder.id)||members.length>0,open=expanded.has(folder.id);
      return <React.Fragment key={folder.id}>{insertLine(folder,'before',ancestors.length)}<div data-folder-row={folder.id} className={'folder-tree-row '+(view==='folder:'+folder.id?'active':'')+hoverClass(folder.id)} style={{paddingLeft:8+ancestors.length*12}} {...folderRowProps(folder)}>
        {hasChildren?<button className="folder-toggle" aria-label={tr(open?'收起文件夹':'展开文件夹')+' '+folder.name} aria-expanded={open} onClick={()=>setExpanded(prev=>{const next=new Set(prev);open?next.delete(folder.id):next.add(folder.id);autoOpened.current.delete(folder.id);return next;})}>{open?<ChevronDown size={13}/>:<ChevronRight size={13}/>}</button>:<span className="folder-toggle"/>}
        {folderRenaming===folder.id?<span className="folder-link editing"><Folder size={16}/><InlineField startEditing value={folder.name} display={null} editLabel="重命名" onSave={async name=>{await renameFolder(folder,name);await reload();}} onFinish={()=>{setFolderRenaming(null);focusFolder(folder.id);}}/></span>
        :<button className="folder-link" draggable aria-haspopup="menu" onDragStart={event=>beginFolderDrag(event,folder,folderDragLabel)} onContextMenu={event=>{event.preventDefault();event.stopPropagation();setFolderMenu({id:folder.id,anchor:{x:event.clientX,y:event.clientY}});}}
          onKeyDown={event=>{if(event.key==='ContextMenu'||event.key==='F10'&&event.shiftKey){event.preventDefault();const box=event.currentTarget.getBoundingClientRect();setFolderMenu({id:folder.id,anchor:{x:box.left+28,y:box.bottom}});}}}
          onClick={()=>onNavigate('folder:'+folder.id)} title={folder.name}><Folder size={16}/><span>{folder.name}</span><small>{members.length}</small></button>}
        <button type="button" className="folder-edit sidebar-more icon-btn" aria-haspopup="menu" aria-expanded={folderMenu?.id===folder.id} aria-label={tr('更多')+' '+folder.name} title={tr('更多')} onClick={event=>{const box=event.currentTarget.getBoundingClientRect();setFolderMenu({id:folder.id,anchor:{x:box.left,y:box.bottom}});}}><MoreHorizontal size={14}/></button>
        {hint(folder.id)}{fslotHint(folder)}
      </div>{open&&<>{children(folder.id,[...ancestors,folder.id])}{paperRows(folder.id,ancestors.length+1)}</>}{insertLine(folder,'after',ancestors.length)}</React.Fragment>;
    });
  }
  // Root and unfiled targets exist only while a matching drag is in progress; they add no permanent rows.
  return <><nav ref={tree} className={'folder-tree'+(drag?' dragging':'')} aria-label={tr('文献文件夹')} onDragOver={treeOver} onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget))stopEdge();}}>
    {drag?.kind==='folder'&&<div className={'folder-drop-zone root'+hoverClass('root')} {...dropProps('root')}><CornerLeftUp size={14}/>{tr('移到顶层')}{hint('root')}</div>}
    {children()}{emptyAction}
    {unfiled.length>0&&<><div className="unfiled-caption">{tr('未分类文献')}<small>{unfiled.length}</small></div>{paperRows('',0)}</>}
    {drag?.kind==='papers'&&<div className={'folder-drop-zone unfiled'+hoverClass('unfiled')} {...dropProps('unfiled')}><Inbox size={14}/>{tr('未分类（清除全部文件夹归属）')}{hint('unfiled')}</div>}
  </nav>{menuPaper&&<PaperContextMenu paper={menuPaper} scopeId={menu.scope} folders={folders} anchor={menu.anchor} onClose={closeMenu} onAction={runAction} onCreateFolder={createFromMenu}/>}{folderMenu&&folders.some(folder=>folder.id===folderMenu.id)&&<FolderContextMenu folder={folders.find(folder=>folder.id===folderMenu.id)} folders={folders} anchor={folderMenu.anchor} onClose={closeFolderMenu} onAction={runFolderAction}/>}
    {folderDeleting&&<FolderDeleteDialog folder={folderDeleting} folders={folders} papers={papers} reload={reload} notify={notify} onDeleted={id=>onFolderDeleted?.(id)} onClose={()=>setFolderDeleting(null)}/>}</>;
}

export function FolderMemberships({folders,value,onChange}){
  const ids=folderIds(value);
  function name(folder,visited=new Set()){
    if(!folder||visited.has(folder.id))return '';
    visited.add(folder.id);const parent=folders.find(f=>f.id===folder.parent_id);
    return (parent?name(parent,visited)+' / ':'')+folder.name;
  }
  return <fieldset className="folder-memberships"><legend>{tr('文件夹')}</legend><small>{tr('可选择多个文件夹')}</small><div>{folders.map(folder=><label key={folder.id}><input type="checkbox" checked={ids.includes(folder.id)} onChange={e=>onChange(e.target.checked?[...ids,folder.id]:ids.filter(id=>id!==folder.id))}/><span>{name(folder)}</span></label>)}</div>{!folders.length&&<p>{tr('未分类')}</p>}</fieldset>;
}
