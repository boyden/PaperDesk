// CSS-pixel geometry shared by pointer and keyboard card gestures.
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
// Smallest manual card (PD-STC-004): 280 wide, and tall enough for the 36 px header plus a line of content; there is
// no fixed 180 px floor, so an unresized card can be as short as its content.
export const MIN_CARD_WIDTH=280,MIN_CARD_HEIGHT=96;
export function windowArea(bounds){
  const left=bounds.left+12,top=bounds.top+12;
  return {left,top,right:Math.max(left,bounds.right-12),bottom:Math.max(top,bounds.bottom-12)};
}
export function fitSelectionWindow(rect,bounds){
  const b=windowArea(bounds),availableWidth=b.right-b.left,availableHeight=b.bottom-b.top;
  const width=clamp(rect.width,Math.min(MIN_CARD_WIDTH,availableWidth),availableWidth),height=clamp(rect.height,Math.min(MIN_CARD_HEIGHT,availableHeight),availableHeight);
  return {left:clamp(rect.left,b.left,b.right-width),top:clamp(rect.top,b.top,b.bottom-height),width,height};
}
export function changeSelectionWindow(rect,edge,dx,dy,bounds){
  const base=fitSelectionWindow(rect,bounds),b=windowArea(bounds);
  if(edge==='move')return fitSelectionWindow({...base,left:base.left+dx,top:base.top+dy},bounds);
  const minWidth=Math.min(MIN_CARD_WIDTH,b.right-b.left),minHeight=Math.min(MIN_CARD_HEIGHT,b.bottom-b.top);
  let {left,top}=base,right=left+base.width,bottom=top+base.height;
  if(edge.includes('w'))left=clamp(left+dx,b.left,right-minWidth);
  if(edge.includes('e'))right=clamp(right+dx,left+minWidth,b.right);
  if(edge.includes('n'))top=clamp(top+dy,b.top,bottom-minHeight);
  if(edge.includes('s'))bottom=clamp(bottom+dy,top+minHeight,b.bottom);
  return {left,top,width:right-left,height:bottom-top};
}
// Width of a card without a saved manual size (PD-STC-004/006): dictionary 320 CSS px, selection translation 360.
export function defaultSelectionWidth(dictionary){return dictionary?320:360;}
const sizeKey='paperdesk.selection.windowSize';
export function readSelectionWindowSize(storage){
  try{const value=JSON.parse((storage||globalThis.localStorage)?.getItem(sizeKey));if(Number.isFinite(value?.width)&&value.width>=MIN_CARD_WIDTH&&Number.isFinite(value?.height)&&value.height>=MIN_CARD_HEIGHT)return {width:value.width,height:value.height};}catch{}
  return null;
}
export function writeSelectionWindowSize(size,storage){
  try{const target=storage||globalThis.localStorage;if(size)target?.setItem(sizeKey,JSON.stringify(size));else target?.removeItem(sizeKey);}catch{}
}
