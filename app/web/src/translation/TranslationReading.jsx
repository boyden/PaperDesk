import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {MoreHorizontal} from 'lucide-react';
import {Markdown} from '../shared/ui';
import {tr} from '../shared/i18n';
import {CompactMenu} from './CompactMenu';

const StableMarkdown=React.memo(Markdown);

// Keep the complete Markdown render (tables, references, formulae and lists). Only
// top-level readable blocks gain an absolute, keyboard/touch reachable action.
// A translated paragraph never manufactures a matching original paragraph.
export function TranslationReading({text,targets,onLocate,onNote,oldFile=false,noteDisabled=false}){
  const root=useRef(null),[blocks,setBlocks]=useState([]);
  useEffect(()=>{
    const markdown=root.current?.querySelector('.markdown');if(!markdown)return;
    const anchors=Array.from(markdown.querySelectorAll('p,li,pre,h1,h2,h3,h4,h5,h6')).filter(node=>!node.matches('li')||!node.querySelector('p,li')).map((node,index)=>{
      const clone=node.cloneNode(true);
      for(const formula of clone.querySelectorAll('.katex')){const math=formula.querySelector('math'),tail=math?.lastChild;formula.replaceWith(document.createTextNode('$'+(tail?.nodeType===3?tail.textContent:math?.textContent||formula.textContent)+'$'));}
      const content=clone.textContent||'',mount=document.createElement('span');
      mount.className='translation-paragraph-mount';node.classList.add('translation-paragraph');node.appendChild(mount);
      return {mount,node,index,content};
    });
    setBlocks(anchors);
    return()=>{for(const {mount,node} of anchors){mount.remove();node.classList.remove('translation-paragraph');}};
  },[text]);
  function selectParagraph(event){
    if(event.target.closest('a,button,input,summary')||window.getSelection()?.toString())return;
    const block=event.target.closest('.translation-paragraph');
    block?.querySelector('.translation-paragraph-trigger')?.click();
  }
  return <div className="translation-reading" ref={root} onClick={selectParagraph}>
    <StableMarkdown text={text}/>
    {blocks.map(({mount,index,content})=>createPortal(<CompactMenu
      className="translation-paragraph-trigger" label={tr`第 ${index+1} 段操作`} menuLabel={tr`第 ${index+1} 段操作`}
      items={[...targets.map(target=>({id:target.id,name:tr('定位原文')+' · '+tr('来源第 ')+target.page+tr(' 页')+(targets.length>1?' · '+tr('片段')+' '+(target.index+1):''),type:'command',available:!oldFile})),{id:'note',name:tr('记一笔'),type:'command',available:!noteDisabled}]}
      onSelect={id=>id==='note'?onNote(content):onLocate(targets.find(target=>target.id===id))}>
      <MoreHorizontal size={15} aria-hidden="true"/>
    </CompactMenu>,mount))}
  </div>;
}

export function ResultMore({children,label}){
  const ref=useRef(null),[open,setOpen]=useState(false);
  useEffect(()=>{
    if(!open)return;
    const close=event=>{if(!ref.current?.contains(event.target))ref.current?.removeAttribute('open');};
    document.addEventListener('pointerdown',close,true);return()=>document.removeEventListener('pointerdown',close,true);
  },[open]);
  return <details ref={ref} className="history-more" onToggle={event=>setOpen(event.currentTarget.open)} onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();ref.current?.removeAttribute('open');ref.current?.querySelector('summary')?.focus();}}}>
    <summary>{label||tr('更多操作')}</summary><div className="history-more-menu" onClick={event=>{if(event.target.closest('button:not(:disabled):not([aria-haspopup])')){ref.current?.removeAttribute('open');ref.current?.querySelector('summary')?.focus();}}}>{children}</div>
  </details>;
}
