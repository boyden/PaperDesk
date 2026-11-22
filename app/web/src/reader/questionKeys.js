// PD-AI-001 键盘 (HOF-20261121-013): in the AI input box Enter sends and Shift+Enter breaks the line. An Enter that
// confirms an IME composition (Chinese, Japanese, …; keyCode 229 in browsers that report it that way) only confirms
// the text, and a held key's auto-repeat never sends again. Modified Enter (Alt/Ctrl/Meta) is left to the browser.
/** 'send' when this keydown should send the question, 'newline' for Shift+Enter, '' when it is not ours to handle. */
export function questionKeyAction(event){
  if(event?.key!=='Enter')return '';
  if(event.isComposing||event.nativeEvent?.isComposing||event.keyCode===229)return '';
  if(event.shiftKey)return 'newline';
  if(event.altKey||event.ctrlKey||event.metaKey)return '';
  return event.repeat?'repeat':'send';
}
