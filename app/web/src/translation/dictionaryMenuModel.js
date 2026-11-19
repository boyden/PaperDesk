// Presentation-only helpers. Opening or choosing a menu never executes a query.
export function dictionaryChoices(engines={}){
  return Object.entries(engines).map(([id,entry])=>({id,name:entry.name||id,
    remote:entry.remote!==false,available:entry.available===true,
    disabled_reason:entry.available===true?'':entry.disabled_reason||'此词典暂不可用'}));
}

export function dictionaryChoice(choices,current,id){
  return choices.some(item=>item.id===id&&item.available)&&id!==current?id:null;
}

// Disabled choices remain discoverable by arrows so their reason can be read.
// Activation is separately guarded by dictionaryChoice.
export function dictionaryFocus(choices,current,key){
  if(!choices.length)return null;
  if(key==='Home')return choices[0].id;
  if(key==='End')return choices[choices.length-1].id;
  const at=choices.findIndex(item=>item.id===current),delta=key==='ArrowUp'?-1:1;
  return choices[(at<0?(delta<0?choices.length-1:0):(at+delta+choices.length)%choices.length)].id;
}

export function dictionaryMenuPosition(anchor,bounds,size={}){
  const width=Math.min(size.width||280,Math.max(0,bounds.width-24));
  const maxHeight=Math.max(0,Math.min(320,bounds.height-24)),height=Math.min(size.height||320,maxHeight);
  const left=Math.max(bounds.left+12,Math.min(anchor.right-width,bounds.left+bounds.width-width-12));
  const below=anchor.bottom+6,above=anchor.top-height-6;
  const candidate=below+height<=bounds.top+bounds.height-12?below:above;
  const top=Math.max(bounds.top+12,Math.min(candidate,bounds.top+bounds.height-height-12));
  return {left,top,width,maxHeight};
}
