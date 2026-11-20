// Notes whose page, quote or coordinates belong to a PDF that was replaced (PD-REF-003, server field old_file_anchor).
// Their content, quote and tags stay readable and editable, but they are never drawn on, cropped from or located in
// the current file: there is no trusted mapping from the old pages to the new ones.
export const OLD_FILE_REASON='来自替换前的旧 PDF，不能在当前文件中定位';
export const isOldFileAnchor=note=>Boolean(note?.old_file_anchor);
// Notes that may be drawn on the current PDF.
export const currentFileNotes=notes=>(Array.isArray(notes)?notes:[]).filter(note=>!isOldFileAnchor(note));
