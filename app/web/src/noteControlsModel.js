/** A dismiss is presentation only; it never changes a category or filter. */
export function watchNotePopover(document,contains,onClose){
  const pointer=event=>{if(!contains(event.target))onClose(false);};
  const key=event=>{if(event.key==='Escape'&&!event.isComposing){event.preventDefault();event.stopPropagation();onClose(true);}};
  document.addEventListener('pointerdown',pointer,true);
  document.addEventListener('keydown',key,true);
  return()=>{document.removeEventListener('pointerdown',pointer,true);document.removeEventListener('keydown',key,true);};
}
export function noteMenuIndex(key,current,length){
  if(!length)return null;
  if(key==='Home')return 0;
  if(key==='End')return length-1;
  if(current<0||current>=length){if(key==='ArrowDown')return 0;if(key==='ArrowUp')return length-1;}
  if(key==='ArrowDown')return (current+1+length)%length;
  if(key==='ArrowUp')return (current-1+length)%length;
  return null;
}
export function notePopoverBounds(anchor,viewport,{width=anchor.width,bottom=(viewport.offsetTop||0)+viewport.height,height=360}={}){
  const x=viewport.offsetLeft||0,y=viewport.offsetTop||0;
  const insetX=Math.min(8,viewport.width/2),insetY=Math.min(8,viewport.height/2);
  const leftEdge=x+insetX,rightEdge=x+viewport.width-insetX;
  const topEdge=y+insetY,bottomEdge=Math.max(topEdge,Math.min(y+viewport.height-insetY,bottom-8));
  const w=Math.max(0,Math.min(width,rightEdge-leftEdge));
  const below=Math.max(topEdge,Math.min(anchor.bottom,bottomEdge));
  const above=Math.max(topEdge,Math.min(anchor.top??anchor.bottom-36,bottomEdge));
  const belowSpace=bottomEdge-below,aboveSpace=above-topEdge;
  const down=belowSpace>=height||belowSpace>=aboveSpace;
  const maxHeight=Math.max(0,Math.min(height,down?belowSpace:aboveSpace));
  return {left:Math.max(leftEdge,Math.min(anchor.left,rightEdge-w)),top:down?below:above-maxHeight,width:w,maxHeight};
}

/** Reveal only inside this scroll box; never scroll PDF or an outer list. */
export function focusNotePopoverItem(popover,node,{focus=true}={}){
  if(!popover||!node||!popover.contains(node))return;
  if(focus)node.focus({preventScroll:true});
  const bounds=popover.getBoundingClientRect(),item=node.getBoundingClientRect();
  const top=bounds.top+(popover.clientTop||0),bottom=top+popover.clientHeight;
  const delta=item.top<top||item.height>popover.clientHeight?item.top-top:item.bottom>bottom?item.bottom-bottom:0;
  if(delta)popover.scrollTop=Math.max(0,Math.min(popover.scrollHeight-popover.clientHeight,popover.scrollTop+delta));
}

export function watchNotePopoverViewport(view,document,onChange){
  const visual=view.visualViewport;
  view.addEventListener('resize',onChange);document.addEventListener('scroll',onChange,true);
  visual?.addEventListener('resize',onChange);visual?.addEventListener('scroll',onChange);
  return()=>{view.removeEventListener('resize',onChange);document.removeEventListener('scroll',onChange,true);visual?.removeEventListener('resize',onChange);visual?.removeEventListener('scroll',onChange);};
}
