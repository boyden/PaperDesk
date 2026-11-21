// One paper menu for every place that lists papers (PD-FLD-008 r27): the sidebar tree and the main library list
// (table and cards). The caller says which paper was hit, in which folder scope ('' when the list has no explicit
// folder) and how to find that paper's title again for focus. The menu acts on that one paper only; it never reads
// or changes the list's multi-selection. Moves commit at once, 添加到文件夹 only adds, failures and 409s keep data
// (folderMoves.js). The attachment manager (notes) is passed in by the caller: library does not import notes (ADR-08 E2).
import React,{useEffect,useRef,useState} from 'react';
import {tr} from '../shared/i18n';
import {copyPaperLink,paperPath} from '../shared/paperRoutes';
import {PaperContextMenu} from './PaperContextMenu';
import {createFolder} from './LibraryTools';
import {useFolderMove,usePaperAdd} from './folderMoves.js';
import {PaperDeleteDialog} from './PaperDeleteDialog';
import {api,Modal} from '../shared/ui';
import {focusReturnTarget} from '../shared/focusModel.js';
import {choosePdfFile,replacePdf,replacePdfMessage} from './replacePdf.js';

// Shift+F10 or the ContextMenu key on a focused title (or row).
export const isMenuKey=event=>event.key==='ContextMenu'||event.key==='F10'&&!!event.shiftKey;

// Inside a list row, these keep their own right-click (text editing, checkbox, status menu, pencils, popovers).
const CONTROLS='input,textarea,select,button,label,[contenteditable="true"],[contenteditable=""],[role="dialog"],[role="menu"],[role="listbox"],.inline-edit.editing,a[href]';

// Whether a right-click at event.target inside `row` opens the paper menu: the paper's title link
// ([data-paper-menu-title]) always does; other controls and links keep their own menu; plain row space does,
// unless the user has highlighted text in the row (the browser's copy menu stays). Popover content rendered through a
// portal bubbles through React but is not inside the row's DOM, so it never opens the menu.
export function rowOpensPaperMenu(target,row,selection=null){
  if(!target||!row||typeof row.contains!=='function'||!row.contains(target))return false;
  const control=target.closest?.(CONTROLS);
  if(control&&row.contains(control))return !!control.matches?.('[data-paper-menu-title]');
  if(selection&&!selection.isCollapsed&&selection.anchorNode&&row.contains(selection.anchorNode))return false;
  return true;
}

// Keyboard: only the focused title (or the row itself) opens it; a focused pencil, checkbox or status button keeps
// its own key handling.
export function keyOpensPaperMenu(event,row){
  if(!isMenuKey(event))return false;
  const target=event.target;
  return target===row||!!target?.matches?.('[data-paper-menu-title]');
}

// Handlers for one main-list row (table row or card): they open the menu for this paper only.
export function paperMenuRowProps(paperMenu,paper,scope=''){
  if(!paperMenu)return {};
  const selection=()=>{try{return globalThis.getSelection?.()||null;}catch{return null;}};
  return {
    onContextMenu:event=>{if(rowOpensPaperMenu(event.target,event.currentTarget,selection()))paperMenu.fromPointer(event,paper,scope);},
    onKeyDown:event=>{if(keyOpensPaperMenu(event,event.currentTarget))paperMenu.fromKey(event,paper,scope);},
  };
}

// The More (⋯) button on a table row or card opens this same menu just under itself (PD-LIB-005, QA A02).
export function openPaperMenuFromButton(paperMenu,event,paper,scope=''){
  event.preventDefault();event.stopPropagation();
  const box=event.currentTarget.getBoundingClientRect();
  paperMenu.open(paper,scope,{x:box.left,y:box.bottom+2},event.currentTarget);
}

// onEdit(paper) opens the full details form; when given, the menu leads with 编辑信息….
export function usePaperMenu({folders,papers,reload,notify,onOpen,onEdit,findTarget,moving,AttachmentManager}){
  const [menu,setMenu]=useState(null),[renaming,setRenaming]=useState(null),[attachments,setAttachments]=useState(null),[deleting,setDeleting]=useState(null),attachmentGuard=useRef(null);
  const ownMove=useFolderMove({folders,papers,reload,notify}),adding=usePaperAdd({folders,reload,notify}),mover=moving||ownMove;
  const byId=new Map(papers.map(paper=>[paper.id,paper]));
  // Focus goes back to the control that opened the menu (the More button, or the focused title/row), else the title.
  const focus=(scope,id,opener=null)=>requestAnimationFrame(()=>focusReturnTarget([opener,findTarget(scope,id)])?.focus({preventScroll:true}));
  // opener: the element that opened the menu (More button, focused title, or the row/title right-clicked).
  const open=(paper,scope,anchor,opener=null)=>setMenu({id:paper.id,scope:scope||'',anchor,opener});
  // Right-click: at the pointer. Keyboard: just under the focused element.
  function fromPointer(event,paper,scope){event.preventDefault();event.stopPropagation();open(paper,scope,{x:event.clientX,y:event.clientY},event.currentTarget);}
  function fromKey(event,paper,scope){event.preventDefault();event.stopPropagation();const box=event.target.getBoundingClientRect();open(paper,scope,{x:box.left+28,y:box.bottom},event.target);}
  function close(restoreFocus){const current=menu;setMenu(null);if(restoreFocus&&current)focus(current.scope,current.id,current.opener);}
  useEffect(()=>{
    if(!menu)return;
    if(!byId.has(menu.id)||menu.scope&&!folders.some(folder=>folder.id===menu.scope)){setMenu(null);notify(tr('这篇文献或文件夹已变化，菜单已关闭'));}
  },[menu,papers,folders]);
  async function run(action,extra={}){
    const current=menu,paper=current&&byId.get(current.id);
    setMenu(null);
    if(!paper){notify(tr('这篇文献已不存在，列表已刷新'));reload().catch(()=>{});return;}
    const scope=current.scope,opener=current.opener;
    if(action==='edit')onEdit?.(paper);
    else if(action==='open'){const link=document.createElement('a');link.href=paperPath(paper);link.target='_blank';link.rel='noopener noreferrer';document.body.appendChild(link);link.click();link.remove();onOpen?.(paper);focus(scope,paper.id,opener);}
    else if(action==='copy'){copyPaperLink(paper).then(()=>notify(tr('文献链接已复制'))).catch(()=>notify(tr('复制失败，可从新标签页的地址栏复制链接')));focus(scope,paper.id,opener);}
    else if(action==='rename')setRenaming({id:paper.id,scope});
    // 附件…: the same attachment list as the reader's 资料 panel, for this paper (PD-REF-004).
    else if(action==='attachments')setAttachments({id:paper.id,title:paper.title,scope,opener});
    // 替换 PDF (PD-REF-003): the chosen file replaces this paper's PDF at once; cancelling the picker changes nothing.
    else if(action==='replacePdf'){focus(scope,paper.id,opener);choosePdfFile(async file=>{
      notify(tr('正在替换 PDF…'));
      try{notify(tr(replacePdfMessage(await replacePdf(api,paper.id,file))));}catch(error){notify(error.message);}
      reload().catch(()=>{});
    });}
    else if(action==='move'){
      if(extra.targetId&&!folders.some(folder=>folder.id===extra.targetId)){notify(tr('目标文件夹已不存在，请刷新后重试'));return;}
      // The move commits at once (r26); focus stays on the paper.
      focus(scope,paper.id,opener);
      mover.requestMove([paper.id],extra.targetId||'');
    }else if(action==='addTo'){focus(scope,paper.id,opener);adding.add(paper,extra.targetId);}
    // 删除文献: one confirmation; inside a real folder it also offers 从此文件夹移除 (PD-LIB-013).
    else if(action==='delete')setDeleting({id:paper.id,scope,opener});
  }
  // 新建文件夹 inside a target tree: the folder stays even if the move/add is then cancelled; nothing is moved.
  async function createFromMenu(name,parentId){
    const folder=await createFolder(name,parentId);
    try{await reload();}catch(error){notify(error.message);}
    return folder;
  }
  const paper=menu&&byId.get(menu.id),deletePaper=deleting&&byId.get(deleting.id);
  // Closing returns focus to the control that opened the menu, else the paper's title while it is still listed here.
  function closeDelete(){const current=deleting;setDeleting(null);if(current)focus(current.scope,current.id,current.opener);}
  function closeAttachments(){const current=attachments,guard=attachmentGuard.current,done=()=>{setAttachments(null);if(current)focus(current.scope,current.id,current.opener);};if(guard&&!guard.requestLeave(done))return;done();}
  return {
    menu,open,fromPointer,fromKey,
    isOpen:(id,scope='')=>menu?.id===id&&menu.scope===scope,
    // In-place title editing started from 重命名; finishRename returns focus to the title.
    isRenaming:(id,scope='')=>renaming?.id===id&&renaming.scope===scope,
    finishRename(scope,id){setRenaming(null);focus(scope,id);},
    element:<>{paper&&<PaperContextMenu paper={paper} folders={folders} anchor={menu.anchor} canEdit={!!onEdit} onClose={close} onAction={run} onCreateFolder={createFromMenu}/>}
      {attachments&&<Modal title={tr('附件')+' · '+attachments.title} onClose={closeAttachments}><AttachmentManager paperId={attachments.id} notify={notify} leaveGuardRef={attachmentGuard}/><footer><button type="button" className="btn" onClick={closeAttachments}>{tr('完成')}</button></footer></Modal>}
      {deletePaper&&<PaperDeleteDialog paper={deletePaper} scopeId={deleting.scope} folders={folders} reload={reload} notify={notify} onClose={closeDelete}/>}</>,
  };
}
