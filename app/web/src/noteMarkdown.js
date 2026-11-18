const clamp=(value,min,max)=>Math.max(min,Math.min(max,Number.isFinite(value)?Math.trunc(value):min));
export function markdownShortcut(event){
  if(event.defaultPrevented||event.isComposing||event.repeat||event.altKey||event.shiftKey||!(event.ctrlKey||event.metaKey))return null;
  return {b:'bold',i:'italic',k:'link'}[String(event.key).toLowerCase()]||null;
}
/** One Markdown body in, one body and its next textarea selection out. */
export function formatNoteMarkdown(text,start,end,action,link){
  start=clamp(start,0,text.length);end=clamp(end,start,text.length);
  const selected=text.slice(start,end);
  const replace=(from,to,insert,selectionStart,selectionEnd=selectionStart)=>({text:text.slice(0,from)+insert+text.slice(to),start:from+selectionStart,end:from+selectionEnd});
  const wrap=(left,right=left)=>replace(start,end,left+selected+right,left.length,left.length+selected.length);
  if(action==='bold')return wrap('**');
  if(action==='italic')return wrap('*');
  if(action==='inline-code')return wrap('`');
  if(action==='formula')return wrap('$');
  if(action==='block-formula')return replace(start,end,'$$\n'+selected+'\n$$',3,3+selected.length);
  if(action==='link'){
    if(!link)return {text,start,end};
    const label=String(link.label??selected).replace(/([\\\[\]])/g,'\\$1'),url=String(link.url||'').trim();
    if(!url||/[\n\r]/.test(url)||!/^(https?:\/\/|mailto:|#|\/|\.{1,2}\/)/i.test(url))throw Error('请输入 http、https、mailto 或本地相对链接。');
    const address=url.replace(/ /g,'%20').replace(/\(/g,'%28').replace(/\)/g,'%29');
    return replace(start,end,`[${label}](${address})`,1,1+label.length);
  }
  if(action==='table'){
    const value=`| ${selected} |  |\n| --- | --- |\n|  |  |`;
    const prefix=start>0&&text[start-1]!=='\n'?'\n':'';
    const suffix=end<text.length&&text[end]!=='\n'?'\n':'';
    return replace(start,end,prefix+value+suffix,prefix.length+2,prefix.length+2+selected.length);
  }
  if(action==='code'){
    const prefix=start>0&&text[start-1]!=='\n'?'\n':'';
    const suffix=end<text.length&&text[end]!=='\n'?'\n':'';
    const fence='`'.repeat(Math.max(3,...[...selected.matchAll(/`+/g)].map(match=>match[0].length+1)));
    return replace(start,end,prefix+fence+'\n'+selected+'\n'+fence+suffix,prefix.length+fence.length+1,prefix.length+fence.length+1+selected.length);
  }
  if(['heading','list','quote'].includes(action)){
    const from=start===0?0:text.lastIndexOf('\n',start-1)+1;
    const last=end>start&&text[end-1]==='\n'?end-1:end,to=text.indexOf('\n',last);
    const finish=to===-1?text.length:to,prefix={heading:'## ',list:'- ',quote:'> '}[action];
    const body=text.slice(from,finish),lines=body.split('\n');
    const remove=lines.every(line=>line.startsWith(prefix));
    const value=lines.map(line=>remove?line.slice(prefix.length):prefix+line).join('\n');
    if(start===end)return replace(from,finish,value,Math.max(0,Math.min(value.length,start-from+(remove?-prefix.length:prefix.length))));
    return replace(from,finish,value,0,value.length);
  }
  return {text,start,end};
}
