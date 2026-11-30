import {readerPanelLayout} from './readerPanelLayout.js';

/** Resolve MCP changes with the same live geometry as the handles; an unreachable request changes nothing. */
export function readerLayoutCommand(patch,{width,leftOpen,rightOpen,leftWidth,rightWidth,lastOpened,left,right}){
  const changesOpen='left_open' in patch||'right_open' in patch;
  const next=readerPanelLayout({width,leftOpen:patch.left_open??leftOpen,rightOpen:patch.right_open??rightOpen,
    leftWidth:patch.left_width??leftWidth,rightWidth:patch.right_width??rightWidth,
    lastOpened:patch.right_open?'right':patch.left_open?'left':lastOpened,
    resizeLayout:changesOpen?null:{left,right}});
  for(const name of ['left','right'])if(name+'_width' in patch&&next[name+'Width']!==patch[name+'_width']){
    throw new RangeError('The requested panel width exceeds the available reader space.');
  }
  return next;
}
