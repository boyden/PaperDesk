// Presentation-only rules of the compact menu (CompactMenu.jsx): opening, moving or choosing never sends a request.
// Focus order and placement are the dictionary source menu's own rules (dictionaryMenuModel.js), so both menus behave alike.
import {dictionaryFocus,dictionaryMenuPosition} from './dictionaryMenuModel.js';

// A key pressed inside the open menu: arrows/Home/End move focus (unavailable rows stay reachable so their reason can be
// read), Esc and Tab close and hand focus back to the trigger.
export function compactMenuKey(items,focused,key){
  if(['ArrowDown','ArrowUp','Home','End'].includes(key))return {focus:dictionaryFocus(items,focused,key)};
  if(key==='Escape'||key==='Tab')return {close:true,restore:true};
  return null;
}

// Choosing an unavailable row does nothing (its reason stays visible); choosing the current row only closes.
export function compactMenuChoice(items,selected,id){
  const item=items.find(entry=>entry.id===id);
  if(!item||item.available===false)return {close:false,select:null};
  return {close:true,restore:true,select:id===selected?null:id};
}

// The menu opens under the trigger, starting at its left edge; it shifts left at the window's right edge and flips above
// when there is no room below.
export function compactMenuPosition(anchor,bounds,size={}){
  // DOMRect fields are prototype getters, so they are copied by name (a spread would drop them).
  return dictionaryMenuPosition({left:anchor.left,top:anchor.top,bottom:anchor.bottom,right:anchor.left+(size.width||280)},bounds,size);
}

// An outside press closes the menu; focus returns to the trigger only when nothing else took it.
export function compactMenuFocusAfterOutside(active,body){
  return !active||active===body;
}
