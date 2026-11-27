import React,{useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {ChevronDown,Download,Folder,MoreHorizontal,Plus,Wrench} from 'lucide-react';
import {tr} from '../shared/i18n';
import {DownloadStatus,useControlledDownload} from '../shared/DownloadLink';
import {exportFiles} from '../shared/controlledDownload.js';
import './library-actions.css';

export function LibraryActions({onImport,onImportFolder,onRepair,exportHref,exportCount=0,onFolderEdit,folderName='',disabled=false}){
  const download=useControlledDownload(exportHref);
  const [open,setOpen]=useState(null),[position,setPosition]=useState(null);
  const root=useRef(null),popup=useRef(null),importTrigger=useRef(null),moreTrigger=useRef(null),firstFocus=useRef(null);
  const id=useId(),trigger=()=>open==='import'?importTrigger.current:moreTrigger.current;
  function close(restore=false){const button=trigger();setOpen(null);setPosition(null);if(restore)button?.focus({preventScroll:true});}
  function toggle(menu){if(open===menu)close(true);else{firstFocus.current='first';setPosition(null);setOpen(menu);}}
  function act(callback){if(disabled||!callback)return;close();callback();}
  useLayoutEffect(()=>{
    if(!open)return;
    const update=()=>{
      const button=trigger();if(!button||!popup.current)return;
      const rect=button.getBoundingClientRect(),v=window.visualViewport,left=v?.offsetLeft||0,top=v?.offsetTop||0,width=v?.width||window.innerWidth,height=v?.height||window.innerHeight;
      const size=popup.current.getBoundingClientRect(),menuWidth=Math.min(270,Math.max(0,width-24)),menuHeight=Math.min(size.height,Math.max(0,height-24));
      setPosition({left:Math.max(left+12,Math.min(rect.right-menuWidth,left+width-menuWidth-12)),top:Math.max(top+12,Math.min(rect.bottom+6+menuHeight<=top+height-12?rect.bottom+6:rect.top-menuHeight-6,top+height-menuHeight-12)),width:menuWidth,maxHeight:Math.max(0,height-24)});
      if(firstFocus.current){const items=[...popup.current.querySelectorAll('[role="menuitem"]:not(:disabled)')],item=firstFocus.current==='last'?items.at(-1):items[0];firstFocus.current=null;item?.focus({preventScroll:true});}
    };
    update();window.addEventListener('resize',update);window.addEventListener('scroll',update,true);window.visualViewport?.addEventListener('resize',update);window.visualViewport?.addEventListener('scroll',update);
    return()=>{window.removeEventListener('resize',update);window.removeEventListener('scroll',update,true);window.visualViewport?.removeEventListener('resize',update);window.visualViewport?.removeEventListener('scroll',update);};
  },[open]);
  useEffect(()=>{
    if(!open)return;
    const outside=e=>{if(!root.current?.contains(e.target)&&!popup.current?.contains(e.target))close();};
    const escape=e=>{if(e.key==='Escape'&&!e.isComposing){e.preventDefault();e.stopPropagation();close(true);}};
    document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',escape);
    return()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escape);};
  },[open]);
  useEffect(()=>{if(disabled&&open)close();},[disabled,open]);
  function menuKeys(e){
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true);return;}
    if(e.key==='Tab'){close(true);return;}
    if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
    e.preventDefault();e.stopPropagation();const items=[...popup.current.querySelectorAll('[role="menuitem"]:not(:disabled)')];if(!items.length)return;
    const at=items.indexOf(document.activeElement),next=e.key==='Home'?0:e.key==='End'?items.length-1:at<0?(e.key==='ArrowDown'?0:items.length-1):(at+(e.key==='ArrowDown'?1:-1)+items.length)%items.length;items[next].focus();
  }
  function triggerKeys(e,menu){if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();firstFocus.current=e.key==='ArrowUp'?'last':'first';setPosition(null);setOpen(menu);}}
  const canExport=!disabled&&exportCount>0&&Boolean(exportHref);
  const menu=open&&createPortal(<div ref={popup} id={id} className="library-actions-menu" role="menu" aria-label={tr(open==='import'?'导入选项':'更多文献操作')} onKeyDown={menuKeys} style={position?{...position,visibility:'visible'}:{left:0,top:0,width:270,visibility:'hidden'}}>
    {open==='import'?<button role="menuitem" type="button" disabled={disabled||!onImportFolder} onClick={()=>act(onImportFolder)}><Folder size={15}/><span>{tr('导入文件夹')}<small>{folderName?tr('导入到当前文件夹')+' · '+folderName:tr('导入到顶层')}</small></span></button>:<>
      <button role="menuitem" type="button" disabled={disabled||!onRepair} onClick={()=>act(onRepair)}><Wrench size={15}/>{tr('补全元数据')}</button>
      {canExport?<a role="menuitem" href={exportHref} onClick={event=>{event.preventDefault();close(true);download.run(exportHref,{...exportFiles.bib,filename:'references.bib'});}} onAuxClick={event=>{if(event.button===1){event.preventDefault();close(true);download.run(exportHref,{...exportFiles.bib,filename:'references.bib'});}}}><Download size={15}/><span>{tr('导出当前筛选引用')}<small>{tr`当前筛选 ${exportCount} 篇`}</small></span></a>:<button role="menuitem" type="button" disabled title={tr('当前范围没有可导出的文献')}><Download size={15}/><span>{tr('导出当前筛选引用')}<small>{tr('当前范围没有可导出的文献')}</small></span></button>}
      {onFolderEdit&&<button role="menuitem" type="button" disabled={disabled} onClick={()=>act(onFolderEdit)}><Folder size={15}/><span>{tr('整理文件夹')}{folderName&&<small>{folderName}</small>}</span></button>}
    </>}
  </div>,document.body);
  return <div ref={root} className="library-actions">
    <div className="library-import-split"><button type="button" className="btn primary library-import" disabled={disabled||!onImport} onClick={()=>act(onImport)}><Plus size={15}/>{tr('导入文献')}</button><button ref={importTrigger} type="button" className="btn primary library-import-arrow" disabled={disabled} aria-label={tr('导入选项')} aria-haspopup="menu" aria-expanded={open==='import'} aria-controls={open==='import'?id:undefined} onClick={()=>toggle('import')} onKeyDown={e=>triggerKeys(e,'import')}><ChevronDown size={14}/></button></div>
    <button ref={moreTrigger} type="button" className="btn library-more" disabled={disabled} aria-label={tr('更多文献操作')} aria-haspopup="menu" aria-expanded={open==='more'} aria-controls={open==='more'?id:undefined} onClick={()=>toggle('more')} onKeyDown={e=>triggerKeys(e,'more')}><MoreHorizontal size={17}/>{tr('更多')}</button>{menu}<DownloadStatus {...download}/>
  </div>;
}
