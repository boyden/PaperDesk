// Library table column widths (PD-LIB-006). Status 88 px and actions 40 px leave the width to the title (QA A01). Pure functions; the component owns pointer and storage I/O.
export const RESIZABLE_COLUMNS=['title','tags','authors','year','journal','quartile','impact','importance','status','date'];
export const COLUMN_MIN={title:280,tags:120,authors:160,year:88,journal:160,quartile:88,impact:88,importance:128,status:88,date:128};
// Default widths of the adaptive layout; the title takes what is left (never below its minimum).
export const COLUMN_DEFAULT={tags:120,authors:160,year:88,journal:160,quartile:88,impact:88,importance:128,status:88,date:128};
export const FIXED_COLUMNS={check:34,actions:40};
export const COLUMN_MAX=1600, KEY_STEP=8, KEY_STEP_FAST=32;
export const WIDTH_STORAGE_KEY='paperdesk.library.columnWidths';

export function clampWidth(id,value){
  const number=Math.round(Number(value));
  if(!Number.isFinite(number))return COLUMN_MIN[id];
  return Math.min(COLUMN_MAX,Math.max(COLUMN_MIN[id],number));
}

// Invalid or unknown entries are dropped; a broken preference never blocks the list.
export function readColumnWidths(storage){
  try{
    const value=JSON.parse(storage?.getItem(WIDTH_STORAGE_KEY)||'{}');
    if(!value||typeof value!=='object'||Array.isArray(value))return {};
    return Object.fromEntries(Object.entries(value).filter(([id,width])=>RESIZABLE_COLUMNS.includes(id)&&typeof width==='number'&&Number.isFinite(width)&&width>=COLUMN_MIN[id]&&width<=COLUMN_MAX).map(([id,width])=>[id,Math.round(width)]));
  }catch{return {};}
}

export function writeColumnWidths(storage,widths){
  try{
    if(Object.keys(widths).length)storage.setItem(WIDTH_STORAGE_KEY,JSON.stringify(widths));
    else storage.removeItem(WIDTH_STORAGE_KEY);
    return true;
  }catch{return false;}
}

// Title width in the adaptive layout for the given visible columns and available table width.
export function defaultTitleWidth(available,visible){
  const others=visible.filter(id=>id!=='title').reduce((sum,id)=>sum+(COLUMN_DEFAULT[id]||0),0)+FIXED_COLUMNS.check+FIXED_COLUMNS.actions;
  return Math.max(COLUMN_MIN.title,Math.floor(available-others));
}

export function defaultWidth(id,available,visible){return id==='title'?defaultTitleWidth(available,visible):COLUMN_DEFAULT[id];}

// The first manual change freezes every visible column at its measured width, so only the dragged
// column changes afterwards and no other column is squeezed or redistributed.
export function frozenWidths(saved,measured,visible){
  const result={...saved};
  for(const id of visible)if(!(id in result)&&measured[id]>0)result[id]=clampWidth(id,measured[id]);
  return result;
}

export function resizeColumn(widths,id,width){return {...widths,[id]:clampWidth(id,width)};}

export function resetColumn(widths,id,available,visible){return {...widths,[id]:clampWidth(id,defaultWidth(id,available,visible))};}

export function tableWidth(widths,visible){
  return visible.reduce((sum,id)=>sum+(widths[id]??COLUMN_DEFAULT[id]??COLUMN_MIN[id]),0)+FIXED_COLUMNS.check+FIXED_COLUMNS.actions;
}

export function keyboardWidth(current,key,shift){
  const step=shift?KEY_STEP_FAST:KEY_STEP;
  if(key==='ArrowRight')return current+step;
  if(key==='ArrowLeft')return current-step;
  return null;
}
