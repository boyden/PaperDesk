import {folderPath} from '../library/folderDragModel.js';

// Keep IDs out of the interface, even while folder metadata is loading.
export function readerFolderNames(ids, folders, unavailable) {
  const list=Array.isArray(folders)?folders:[];
  return (Array.isArray(ids)?ids:[]).map(id=>folderPath(list,id)||unavailable).join('、');
}

// Missing fields remain editable in the full form, rather than filling the summary with placeholders.
export function presentReaderDetails(fields) {
  return Object.entries(fields).filter(([,value])=>value!==null&&value!==undefined&&String(value).trim()!=='');
}
