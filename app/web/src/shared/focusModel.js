// Focus helpers for menus and dialogs (PD-QLT-002, HOF-20261120-015): where focus goes back to when a menu or dialog
// closes, and how Tab stays inside an open dialog. Pure: callers pass the elements; nothing here reads the document.

// An element focus can return to: focusable (natively, or by an explicit tabindex), still in the page, not disabled,
// not inside an inert or hidden subtree, and laid out. A plain table row is not, so a caller's fallback is used.
export function canTakeFocus(node){
  if(!node||node.isConnected===false||node.disabled||typeof node.focus!=='function')return false;
  if(!(node.tabIndex>=0)&&node.getAttribute?.('tabindex')==null)return false;
  if(node.closest?.('[inert],[hidden],[aria-hidden="true"]'))return false;
  return typeof node.getClientRects!=='function'||node.getClientRects().length>0;
}

// The first candidate that can take focus (e.g. the control that opened a menu, then the paper's title), or null.
export const focusReturnTarget=candidates=>candidates.find(canTakeFocus)||null;

// Tab inside a dialog: the index to move focus to so it wraps within `count` tabbable items, or -1 to let the browser
// move it (a step that stays inside). `current` is the focused item's index, -1 when focus is on none of them.
export function trapTabIndex(count,current,shift){
  if(!count)return -1;
  if(shift)return current<=0?count-1:-1;
  return current<0||current===count-1?0:-1;
}

// Tabbable descendants of a dialog, in document order.
export const TABBABLE='button,a[href],input,textarea,select,[tabindex]';
export const tabbables=root=>root?[...root.querySelectorAll(TABBABLE)].filter(node=>!node.disabled&&node.tabIndex>=0&&canTakeFocus(node)):[];
