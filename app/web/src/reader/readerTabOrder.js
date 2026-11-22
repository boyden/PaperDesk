// Right-panel tab order (PD-RDR-002): one browser-wide preference shared by every paper. The selected tab stays in
// the per-paper layout; this only decides the left-to-right order of the six tabs.
export const READER_TAB_IDS=Object.freeze(['notes','figures','references','ai','translation','info']);
export const READER_TAB_ORDER_KEY='paperdesk.reader.tabOrder';
/** Pointer travel (CSS px) before a press on a tab becomes a drag; below it the press stays a click. */
export const READER_TAB_DRAG_THRESHOLD=4;
/** Touch presses become a drag only after this long press, so a swipe still scrolls the strip. */
export const READER_TAB_LONG_PRESS_MS=350;

/** Known ids in stored order, without duplicates; unknown ids are dropped and missing (new) tabs appended in default order. */
export function normalizeReaderTabOrder(value,ids=READER_TAB_IDS){
  const seen=new Set(),order=[];
  if(Array.isArray(value))for(const id of value)if(typeof id==='string'&&ids.includes(id)&&!seen.has(id)){seen.add(id);order.push(id);}
  for(const id of ids)if(!seen.has(id))order.push(id);
  return order;
}
export function readReaderTabOrder(storage){
  try{return normalizeReaderTabOrder(JSON.parse(storage.getItem(READER_TAB_ORDER_KEY)||'null'));}catch{return [...READER_TAB_IDS];}
}
/** Stores the order as a JSON array of tab ids; returns false when the browser refuses (the caller keeps the session order). */
export function saveReaderTabOrder(storage,order){
  try{storage.setItem(READER_TAB_ORDER_KEY,JSON.stringify(normalizeReaderTabOrder(order)));return true;}catch{return false;}
}
/** Moves `id` to the gap `gap` (0 = before the first tab, length = after the last), counted in the current order. */
export function moveReaderTab(order,id,gap){
  const from=order.indexOf(id);if(from<0||!Number.isInteger(gap))return order;
  const target=Math.max(0,Math.min(order.length,gap)),to=target>from?target-1:target;
  if(to===from)return order;
  const next=order.filter(key=>key!==id);next.splice(to,0,id);return next;
}
/** Keyboard move: -1 / +1 one place, or 'first' / 'last'. Returns the same array when nothing changes. */
export function stepReaderTab(order,id,step){
  const from=order.indexOf(id);if(from<0)return order;
  const gap=step==='first'?0:step==='last'?order.length:step<0?from-1:from+2;
  return gap<0||gap>order.length?order:moveReaderTab(order,id,gap);
}
/** Insertion gap for pointer x over the tab boxes (left/right in order): before the first tab whose midpoint is right of x. */
export function readerTabDropGap(rects,x){
  for(let i=0;i<rects.length;i++)if(x<rects[i].left+rects[i].width/2)return i;
  return rects.length;
}
/** True when the gap would leave the dragged tab where it is (no indicator, no save). */
export function readerTabGapIsNoop(order,id,gap){const from=order.indexOf(id);return from<0||gap===from||gap===from+1;}
/** scrollLeft that brings [left,right] (content coordinates) fully into a strip of `width` starting at `scrollLeft`. */
export function readerTabRevealScroll(scrollLeft,width,left,right){
  if(left<scrollLeft)return Math.max(0,left);
  if(right>scrollLeft+width)return Math.max(0,right-width);
  return scrollLeft;
}
