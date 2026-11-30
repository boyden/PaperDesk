// Library table column widths (PD-LIB-006). Status includes text, arrow and cell padding; stored widths remain user preferences. Pure functions; the component owns pointer and storage I/O.
export const RESIZABLE_COLUMNS=['title','authors','year','journal','status','date','tags','quartile','impact','importance'];
export const COLUMN_MIN={title:280,tags:120,authors:160,year:88,journal:160,quartile:88,impact:88,importance:128,status:88,date:88};
// Default widths of the adaptive layout; the title takes what is left (never below its minimum).
export const COLUMN_DEFAULT={tags:120,authors:160,year:88,journal:160,quartile:88,impact:88,importance:128,status:112,date:104};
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

// Resetting the title drops its stored width: the display then gives it whatever the container leaves again.
export function resetColumn(widths,id,available,visible){
  if(id==='title'){const {title,...rest}=widths;return rest;}
  return {...widths,[id]:clampWidth(id,defaultWidth(id,available,visible))};
}

// Stored (preference) total of the laid-out columns; an unstored title counts at its minimum.
export function tableWidth(widths,visible){
  return visible.reduce((sum,id)=>sum+(widths[id]??COLUMN_DEFAULT[id]??COLUMN_MIN[id]),0)+FIXED_COLUMNS.check+FIXED_COLUMNS.actions;
}

// Display widths (PD-LIB-006, HOF-20261122-008 supersedes the unconditional r33 fill). While the title has no
// stored width (the user never changed it) the leftover container width goes to the title, so the table fills
// adaptively. Once the user has set the title, every data column shows exactly its stored width and the leftover
// becomes empty space inside the actions column, whose button stays on the right edge; a narrowed title is never
// pushed back. Wider totals scroll as stored. The fill is display-only and is never written back as a preference.
// The CSS twin is `width:max(100%, tableWidth)` on the table with exactly one auto <col> (see fillColumn).
export function fillColumn(widths){return 'title' in widths?'actions':'title';}

export function displayWidths(widths,visible,available){
  const result=Object.fromEntries(visible.map(id=>[id,widths[id]??COLUMN_DEFAULT[id]??COLUMN_MIN[id]]));
  const extra=Math.max(0,Math.floor(available)-tableWidth(widths,visible));
  result.actions=FIXED_COLUMNS.actions;
  if(fillColumn(widths)==='title'&&'title' in result)result.title+=extra;else result.actions+=extra;
  return result;
}

// Starting widths for a manual change. Unstored visible columns freeze at their measured width, except the
// title, which keeps no stored width unless it is the column being changed (the adaptive fill is not a preference).
// A first title change starts from its displayed (filled) width, so the edge never jumps; from then on the title
// is stored and displayed at exactly that width, so the edge follows the pointer down to the minimum.
export function dragStartWidths(saved,measured,visible,column,available){
  const frozen=frozenWidths(saved,measured,visible.filter(id=>id!=='title'));
  if(column==='title')frozen.title=clampWidth('title',displayWidths(frozen,visible,available).title);
  return frozen;
}

export function keyboardWidth(current,key,shift){
  const step=shift?KEY_STEP_FAST:KEY_STEP;
  if(key==='ArrowRight')return current+step;
  if(key==='ArrowLeft')return current-step;
  return null;
}
