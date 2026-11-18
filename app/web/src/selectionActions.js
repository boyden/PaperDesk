export function isLongSelection(text=''){
  const value=String(text).trim();
  if(!value)return false;
  return value.split(/\s+/u).length>8||Array.from(value).length>200||(value.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu)||[]).length>=24;
}

export function mergeSelection(previous,segments,append=false){
  const all=append&&previous?[...previous.segments,...segments]:segments;
  const unique=all.filter((value,index,array)=>array.findIndex(item=>JSON.stringify(item)===JSON.stringify(value))===index);
  if(!unique.length)return null;
  const key=JSON.stringify(unique);
  if(previous?.key===key)return previous;
  return {...unique[0],segments:unique,quote:unique.map(value=>value.quote).join('\n\n'),key};
}
