// Top "Tags" filter (PD-LIB-008): a compact button opens a searchable single-choice list.
// Opening, searching, Esc or an outside click never change the filter; only choosing another tag or × does.
import React,{useEffect,useId,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Tag,X,Check} from 'lucide-react';
import {tr} from '../shared/i18n';
import {useAnchoredPopover,popoverStyle} from './InlineEdit.jsx';

export function tagChoices(tags,search){
  const query=String(search??'').trim().toLocaleLowerCase();
  return [...new Set((tags||[]).filter(Boolean))].sort((a,b)=>a.localeCompare(b)).filter(tag=>!query||tag.toLocaleLowerCase().includes(query));
}

export function TagFilterButton({tags,value,onChange}){
  const [open,setOpen]=useState(false),[search,setSearch]=useState('');
  const trigger=useRef(null),popup=useRef(null),input=useRef(null),id=useId();
  const all=tagChoices(tags,''),shown=tagChoices(tags,search);
  const position=useAnchoredPopover(open,trigger,popup,[shown.length]);
  function close(focus=true){setOpen(false);setSearch('');if(focus)requestAnimationFrame(()=>trigger.current?.focus({preventScroll:true}));}
  function choose(tag){if(tag!==value)onChange(tag);close();}
  const placed=!!position;
  useEffect(()=>{if(open&&placed)input.current?.focus({preventScroll:true});},[open,placed]);
  useEffect(()=>{
    if(!open)return;
    const outside=event=>{if(!trigger.current?.contains(event.target)&&!popup.current?.contains(event.target))close(false);};
    document.addEventListener('pointerdown',outside,true);
    return()=>document.removeEventListener('pointerdown',outside,true);
  },[open]);
  const options=()=>[...(popup.current?.querySelectorAll('[role="option"]')||[])];
  function keys(event){
    if(event.nativeEvent.isComposing||event.keyCode===229)return;
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();return;}
    if(event.key!=='ArrowDown'&&event.key!=='ArrowUp')return;
    event.preventDefault();
    const list=options(),at=list.indexOf(document.activeElement);
    const next=event.key==='ArrowDown'?(at<0?0:Math.min(list.length-1,at+1)):(at<=0?-1:at-1);
    if(next<0)input.current?.focus({preventScroll:true});else list[next]?.focus({preventScroll:true});
  }
  return <span className={'tag-filter'+(value?' active':'')}>
    <button ref={trigger} type="button" className="tag-filter-button" aria-haspopup="listbox" aria-expanded={open} aria-controls={open?id:undefined} aria-label={value?tr`标签筛选：${value}`:tr('标签筛选')} title={value||tr('按标签筛选')} onClick={()=>open?close():setOpen(true)}>
      <Tag size={13}/><span className="tag-filter-label">{value||tr('标签')}</span>
    </button>
    {value&&<button type="button" className="tag-filter-clear" aria-label={tr('清除标签筛选')} title={tr('清除标签筛选')} onClick={()=>onChange('')}><X size={13}/></button>}
    {open&&createPortal(<section id={id} ref={popup} className="tag-filter-popover" role="dialog" aria-label={tr('选择标签')} style={popoverStyle(position)} onKeyDown={keys}>
      <input ref={input} className="tag-filter-search" type="search" value={search} placeholder={tr('查找标签')} aria-label={tr('查找标签')} onChange={event=>setSearch(event.target.value)}/>
      <div className="tag-filter-options" role="listbox" aria-label={tr('标签')}>
        {shown.map(tag=><button type="button" role="option" key={tag} aria-selected={tag===value} className={tag===value?'current':''} title={tag} onClick={()=>choose(tag)}>{tag===value?<Check size={13}/>:<span className="tag-filter-spacer"/>}<span>{tag}</span></button>)}
        {!all.length&&<p className="tag-filter-empty">{tr('暂无标签')}</p>}
        {all.length>0&&!shown.length&&<p className="tag-filter-empty">{tr('没有匹配的标签')}</p>}
      </div>
    </section>,document.body)}
  </span>;
}
