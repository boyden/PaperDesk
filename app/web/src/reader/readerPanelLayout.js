import {canPersistPaper} from '../shared/paperPreferences.js';
export const READER_DOCK_MIN=1024;
export const READER_PANEL_GUTTER=8;
export const READER_SIDE_DEFAULT=360;
// Docked sides share the actual workspace, including their independent 8 px gutters. The user may shrink the PDF
// column to zero; drawers keep the existing viewport - 16 limit (PD-RDR-003, HOF-20261121-015/r3).
export const READER_PANEL_MIN={left:180,right:280};
export function readerPanelDefaultWidth(side,width){return side==='left'?(width>1150?228:204):READER_SIDE_DEFAULT;}
/** The preferred width of a side: the saved preference (never capped) or the default, at least the side's minimum. */
function preferredWidth(side,value,width){return Math.max(READER_PANEL_MIN[side],Number.isFinite(value)?value:readerPanelDefaultWidth(side,width));}
function usableResizeLayout(value,open,width,sizes){
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==2||!Object.hasOwn(value,'left')||!Object.hasOwn(value,'right'))return false;
  const names=['left','right'],modes=['docked','drawer','closed','hidden'];
  if(names.some(name=>!modes.includes(value[name])||(open[name]?value[name]==='closed':value[name]!=='closed')))return false;
  if(names.filter(name=>value[name]==='drawer').length>1||names.some(name=>value[name]==='hidden'&&value[name==='left'?'right':'left']!=='drawer'))return false;
  const docked=names.filter(name=>value[name]==='docked'),used=docked.reduce((total,name)=>total+sizes[name]+READER_PANEL_GUTTER,0);
  return !docked.length||width>=READER_DOCK_MIN&&width>=used;
}
/**
 * Display geometry from the preference. Sides dock in the order they were opened (the last opened one last): each takes
 * its preferred width, or, when a widened side meets a temporarily narrower window, only the room left beside the
 * other side and gutters (not below the side's default); otherwise it becomes a drawer. Narrowing is display only: the saved
 * preference is untouched, so a wider window shows the preferred width again (PD-RDR-003 临时视口限制只夹显示宽度).
 */
export function readerPanelLayout({width,leftOpen=false,rightOpen=false,leftWidth=null,rightWidth=READER_SIDE_DEFAULT,lastOpened='right',resizeLayout=null}){
  const available=Math.max(0,Number(width)||0),preferred={left:preferredWidth('left',leftWidth,available),right:preferredWidth('right',rightWidth,available)};
  const result={left:'closed',right:'closed',main:available,leftWidth:preferred.left,rightWidth:preferred.right};
  const order=lastOpened==='left'?['right','left']:['left','right'];
  const open={left:leftOpen,right:rightOpen};
  // A side widened beyond its default gives the extra width back to a narrower window, down to that default, before
  // it becomes a drawer; a side at or below its default docks only at its own width, as before.
  const needed=name=>Math.min(preferred[name],Math.max(READER_PANEL_MIN[name],readerPanelDefaultWidth(name,available)));
  for(const [index,name] of order.entries()){
    if(!open[name])continue;
    const room=result.main-READER_PANEL_GUTTER,later=order[index+1];
    // The first side leaves the later open side what it needs to dock, when both can.
    const reserve=later&&open[later]&&room-needed(later)-READER_PANEL_GUTTER>=needed(name)?needed(later)+READER_PANEL_GUTTER:0;
    if(available>=READER_DOCK_MIN&&room>=needed(name)){result[name]='docked';result[name+'Width']=Math.min(preferred[name],room-reserve);result.main-=result[name+'Width']+READER_PANEL_GUTTER;}
    else result[name]='drawer';
  }
  if(result.left==='drawer'&&result.right==='drawer')result[lastOpened==='left'?'right':'left']='hidden';
  // A resize snapshot is session geometry only; it never enters the paper preference.
  // In particular, narrowing an overlay must not suddenly compress the PDF.
  if(usableResizeLayout(resizeLayout,open,available,preferred)){
    result.left=resizeLayout.left;result.right=resizeLayout.right;result.leftWidth=preferred.left;result.rightWidth=preferred.right;
    result.main=available-['left','right'].reduce((total,name)=>total+(result[name]==='docked'?preferred[name]+READER_PANEL_GUTTER:0),0);
  }
  for(const name of ['left','right'])if(result[name]==='drawer')result[name+'Width']=Math.min(preferred[name],Math.max(0,available-16));
  return result;
}
/** Bounds for one existing boundary. A drag never changes the other panel's mode or width. `leftWidth`/`rightWidth`
 *  are the displayed widths (readerPanelLayout). */
export function readerPanelResizeBounds({width,side,layout,left,right,leftWidth,rightWidth}){
  const available=Math.max(0,Number(width)||0),minimum=READER_PANEL_MIN[side];
  if(!minimum)throw new Error('Unknown reader panel');
  let maximum=Math.max(0,available-16);
  if(layout==='docked'){
    const other=side==='left'?'right':'left',modes={left,right},sizes={left:leftWidth,right:rightWidth};
    const gutters=READER_PANEL_GUTTER*((left==='docked'?1:0)+(right==='docked'?1:0));
    maximum=Math.max(0,available-gutters-(modes[other]==='docked'?preferredWidth(other,sizes[other],available):0));
  }
  return {min:Math.min(minimum,maximum),max:maximum};
}
// Open/closed state, tabs and pin are per paper; the two panel widths are one browser-wide preference per side
// (PD-RDR-003 r3): every PDF opens with the widths last set by a completed drag or keyboard resize, and resetting one
// side leaves the other. `null` means the default width. Old per-paper widths are ignored.
export const READER_WIDTHS_KEY='paperdesk.reader.widths';
export function readReaderWidths(storage){
  try{
    const value=JSON.parse(storage.getItem(READER_WIDTHS_KEY)||'null')||{};
    // A saved width is restored as saved (only raised to the side's minimum), never cut to an old fixed maximum.
    return {leftWidth:Number.isFinite(value.leftWidth)?preferredWidth('left',value.leftWidth):null,rightWidth:preferredWidth('right',value.rightWidth)};
  }catch{return {leftWidth:null,rightWidth:READER_SIDE_DEFAULT};}
}
/** Records one side's finished resize; the other side keeps what any tab last stored. */
export function saveReaderWidth(storage,side,width){
  try{
    const value=JSON.parse(storage.getItem(READER_WIDTHS_KEY)||'null')||{};
    value[side+'Width']=Number.isFinite(width)?width:null;
    storage.setItem(READER_WIDTHS_KEY,JSON.stringify({leftWidth:value.leftWidth??null,rightWidth:value.rightWidth??null}));
  }catch{}
}
export function readReaderLayout(storage,paperId){
  const fallback={leftOpen:true,rightOpen:true,leftTab:'outline',rightTab:'notes',lastOpened:'right',pinnedFigureId:null};
  const widths=readReaderWidths(storage);
  try{
    const value=JSON.parse(storage.getItem('paperdesk.reader.layout.'+paperId)||'null');if(!value||typeof value!=='object')return {...fallback,...widths};
    return {...fallback,...widths,leftOpen:typeof value.leftOpen==='boolean'?value.leftOpen:fallback.leftOpen,rightOpen:typeof value.rightOpen==='boolean'?value.rightOpen:fallback.rightOpen,leftTab:['outline','pages','search'].includes(value.leftTab)?value.leftTab:'outline',rightTab:['notes','figures','references','ai','translation','info'].includes(value.rightTab)?value.rightTab:'notes',lastOpened:value.lastOpened==='left'?'left':'right',pinnedFigureId:typeof value.pinnedFigureId==='string'&&value.pinnedFigureId.trim()?value.pinnedFigureId:null};
  }catch{return {...fallback,...widths};}
}
/** Per-paper part only; widths live in READER_WIDTHS_KEY. */
export function saveReaderLayout(storage,paperId,{leftWidth,rightWidth,...value}){
  if(!canPersistPaper(paperId))return false;
  try{storage.setItem('paperdesk.reader.layout.'+paperId,JSON.stringify(value));}catch{}
}
export function actionableResume(opening,pages){
  const resume=opening?.resume;
  return ['stale','unknown_time','future_time'].includes(opening?.reason)&&Number.isInteger(resume?.page)&&resume.page>=1&&resume.page<=pages&&Number.isFinite(resume.offset)&&resume.offset>=0&&resume.offset<1&&!(resume.page===1&&resume.offset===0)?resume:null;
}
/**
 * QA A30: a reader opened in a window too narrow to dock a saved-open panel starts with that panel collapsed, so the
 * PDF is visible instead of a drawer covering it. Session-only: the paper's saved open state is untouched, and the
 * first explicit toggle of a side (button, shortcut, AI link) ends the collapse for that side.
 */
export function readerOpeningCollapse(preference,width){
  const layout=readerPanelLayout({...preference,width});
  return {left:['drawer','hidden'].includes(layout.left),right:['drawer','hidden'].includes(layout.right)};
}
