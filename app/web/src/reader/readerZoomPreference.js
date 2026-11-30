import {canPersistPaper} from '../shared/paperPreferences.js';
const key = id => 'paperdesk.reader.zoom.' + id;
export function readReaderZoom(storage, id) {
  try {
    const value=JSON.parse(storage.getItem(key(id))||'null');
    if(value&&['fit','manual'].includes(value.mode)&&Number.isInteger(value.zoom)&&value.zoom>=25&&value.zoom<=400)
      return {mode:value.mode,zoom:value.mode==='fit'?100:value.zoom};
  } catch {}
  return {mode:'fit',zoom:100};
}
export function writeReaderZoom(storage,id,mode,zoom) {
  if(!canPersistPaper(id))return false;
  try { storage.setItem(key(id),JSON.stringify({mode,zoom:mode==='fit'?100:zoom}));return true; } catch { return false; }
}
