// PD-RDR-012: one reader appearance choice (gray / sepia / dark) kept as a browser preference.
// The former separate dark toggle and reading-background keys are converted once and removed.
export const READER_APPEARANCES=['gray','sepia','dark'];
export const READER_APPEARANCE_KEY='paperdesk.reader.appearance';
const OLD_DARK_KEY='paperdesk-dark',OLD_TONE_KEY='paperdesk-tone';
export function readReaderAppearance(storage){
  try{
    const saved=storage.getItem(READER_APPEARANCE_KEY);
    if(READER_APPEARANCES.includes(saved))return saved;
    const dark=storage.getItem(OLD_DARK_KEY),tone=storage.getItem(OLD_TONE_KEY);
    const value=dark==='true'?'dark':tone==='sepia'?'sepia':'gray';
    if(dark!==null||tone!==null){storage.setItem(READER_APPEARANCE_KEY,value);storage.removeItem(OLD_DARK_KEY);storage.removeItem(OLD_TONE_KEY);}
    return value;
  }catch{return 'gray';}
}
export function saveReaderAppearance(storage,value){
  try{if(READER_APPEARANCES.includes(value))storage.setItem(READER_APPEARANCE_KEY,value);}catch{}
}
/** CSS classes on the reader root; dark keeps the gray page tone underneath. */
export function readerAppearanceClasses(value){
  return value==='dark'?'reader-tone-gray reader-dark':'reader-tone-'+(value==='sepia'?'sepia':'gray');
}
