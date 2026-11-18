export function migrationSources(sources,category='all'){
  return sources.filter(source=>category==='all'||Number(source.counts?.[category])>0);
}
export function migrationNotes(notes,category='all'){
  return notes.filter(note=>category==='all'||note.source_kind!=='summary'&&(
    category==='anchored'&&note.anchored||category==='pending'&&note.native_exists&&!note.anchored||category==='absent_native'&&note.native_state==='not_present'));
}
