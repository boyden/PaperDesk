// One browser preference measures the entire left region, including its rail.
export const LIBRARY_RAIL_WIDTH=44;
export const LIBRARY_DEFAULT_WIDTH=240;
export const LIBRARY_MIN_WIDTH=224;
export const LIBRARY_MAX_WIDTH=520;
export const LIBRARY_MAIN_MIN_WIDTH=600;
export const LIBRARY_DRAWER_BREAKPOINT=LIBRARY_MIN_WIDTH+LIBRARY_MAIN_MIN_WIDTH;
export const LIBRARY_WIDTH_KEY='paperdesk.library.sidebar.width';
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));

export function librarySidebarLayout(viewportWidth,preference=null){
  const viewport=Math.max(LIBRARY_RAIL_WIDTH,Number.isFinite(viewportWidth)?viewportWidth:1024);
  const wanted=Number.isFinite(preference)&&preference>0?preference:LIBRARY_DEFAULT_WIDTH;
  const drawer=viewport<LIBRARY_DRAWER_BREAKPOINT;
  const maximum=drawer?Math.min(LIBRARY_MAX_WIDTH,viewport):Math.min(LIBRARY_MAX_WIDTH,viewport-LIBRARY_MAIN_MIN_WIDTH);
  const minimum=Math.min(LIBRARY_MIN_WIDTH,maximum),total=clamp(wanted,minimum,maximum);
  return {drawer,total,folder:Math.max(0,total-LIBRARY_RAIL_WIDTH),main:Math.max(0,viewport-(drawer?LIBRARY_RAIL_WIDTH:total)),minimum,maximum};
}
export function readLibraryWidth(storage){
  try{const raw=(storage||globalThis.localStorage).getItem(LIBRARY_WIDTH_KEY);if(raw===null||!String(raw).trim())return null;const width=Number(raw);return Number.isFinite(width)&&width>0?width:null;}catch{return null;}
}
export function writeLibraryWidth(width,storage){
  try{const target=storage||globalThis.localStorage;if(width===null)target.removeItem(LIBRARY_WIDTH_KEY);else if(Number.isFinite(width)&&width>0)target.setItem(LIBRARY_WIDTH_KEY,String(width));}catch{}
}
export function libraryWorkspace(view){
  return view==='unfiled'||view==='imported'||view==='insights'||String(view).startsWith('folder:')?'library':view;
}
