// Folder selection for one imported paper (PD-EXT-002): which rows are confirmed in PaperDesk, which are only
// pending, and what a failed save leaves behind; and the folder choice before a PDF is saved (`choicePicker`, r18).
// Pure functions; popup.js draws the result.
//
// A picker belongs to exactly one task and one paper_id. `confirmed` only ever comes from a fresh PaperDesk read
// (membership read or the answer of a successful add); `pending` is the user's unsaved new ticks. The extension
// has no removal: confirmed rows cannot be unticked.

/** Folder tree in display order: parents before their children; each row has its full path and depth. */
export function treeRows(folders) {
  const known = new Set(folders.map(folder => folder.id));
  const children = new Map();
  for (const folder of folders) {
    const parent = known.has(folder.parent_id) ? folder.parent_id : '';
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(folder);
  }
  const rows = [];
  const walk = (parent, path, depth, seen) => {
    for (const folder of children.get(parent) || []) {
      if (seen.has(folder.id)) continue;
      const full = [...path, folder.name];
      rows.push({id: folder.id, name: folder.name, path: full.join(' / '), depth, hasChildren: children.has(folder.id), parent: parent || null});
      walk(folder.id, full, depth + 1, new Set([...seen, folder.id]));
    }
  };
  walk('', [], 0, new Set());
  return rows;
}

/** Rows to draw. Searching matches names and shows every hit flat with its full path; otherwise collapsed folders hide their descendants. */
export function visibleRows(folders, {query = '', expanded = new Set()} = {}) {
  const rows = treeRows(folders);
  const needle = query.trim().toLowerCase();
  if (needle) return rows.filter(row => row.name.toLowerCase().includes(needle)).map(row => ({...row, depth: 0}));
  const byId = new Map(rows.map(row => [row.id, row]));
  const shown = row => {
    for (let parent = row.parent; parent; parent = byId.get(parent)?.parent) if (!expanded.has(parent)) return false;
    return true;
  };
  return rows.filter(shown);
}

/** A picker opened from a fresh PaperDesk read ({paper, folders, folder_ids}). */
export function openPicker(taskId, read) {
  return {taskId, paperId: read.paper.id, folders: read.folders, confirmed: [...read.folder_ids], pending: [], status: 'idle', error: ''};
}

/**
 * A choice for a PDF not saved yet (PD-EXT-001 r18), opened from a fresh folder-tree read: only the user's ticks
 * (`pending`), nothing confirmed and nothing written until "保存到文献库". Earlier ticks of folders no longer in
 * PaperDesk are dropped and counted (`dropped`) so the popup can say so.
 */
export function choicePicker(taskId, folders, selected = []) {
  const known = new Set(folders.map(folder => folder.id));
  return {taskId, paperId: null, mode: 'choose', folders, confirmed: [], pending: selected.filter(id => known.has(id)),
          status: 'idle', error: '', dropped: selected.filter(id => !known.has(id)).length};
}

export const rowState = (picker, folderId) => picker.confirmed.includes(folderId) ? 'confirmed' : picker.pending.includes(folderId) ? 'pending' : 'none';

/** Ticks or unticks a new folder. Confirmed rows are read-only; nothing changes while saving. */
export function toggle(picker, folderId) {
  if (picker.status === 'saving' || picker.confirmed.includes(folderId) || !picker.folders.some(folder => folder.id === folderId)) return picker;
  const pending = picker.pending.includes(folderId) ? picker.pending.filter(id => id !== folderId) : [...picker.pending, folderId];
  return {...picker, pending, status: picker.status === 'failed' ? 'idle' : picker.status, error: ''};
}

export const canSubmit = picker => picker.status !== 'saving' && picker.pending.length > 0;
export const startSave = picker => ({...picker, status: 'saving', error: ''});

/** The save failed: no row becomes confirmed, the ticks stay for a retry. */
export const failSave = (picker, error) => ({...picker, status: 'failed', error: error || ''});

/**
 * Applies a PaperDesk answer ({paper, folders, folder_ids}). An answer about another paper is ignored, so two
 * open tasks never receive each other's memberships. After a successful add everything PaperDesk now holds is confirmed.
 */
export function applyRead(picker, read) {
  if (!read?.paper || read.paper.id !== picker.paperId) return picker;
  const ids = new Set(read.folder_ids), known = new Set(read.folders.map(folder => folder.id));
  return {...picker, folders: read.folders, confirmed: [...read.folder_ids], pending: picker.pending.filter(id => !ids.has(id) && known.has(id)), status: 'idle', error: ''};
}

/**
 * True when PaperDesk's answer to a save leaves nothing to retry: every folder that save asked for is now confirmed or
 * no longer exists (deleted meanwhile). The pop-over then closes (HOF-20261122-016).
 */
export function allAdded(sent, read) {
  if (!read?.ok || read.paper?.id !== sent.paperId || !Array.isArray(read.folder_ids) || !Array.isArray(read.folders)) return false;
  const ids = new Set(read.folder_ids), known = new Set(read.folders.map(folder => folder.id));
  return sent.pending.every(id => ids.has(id) || !known.has(id));
}

/** Confirmed folders with their full paths, for the "已在 N 个文件夹" line. */
export function confirmedFolders(picker) {
  const rows = new Map(treeRows(picker.folders).map(row => [row.id, row]));
  return picker.confirmed.map(id => rows.get(id)).filter(Boolean);
}
