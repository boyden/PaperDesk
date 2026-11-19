export function libraryEmptyState({loaded,total,view,scopeCount,filteredCount}){
  if(!loaded)return 'loading';
  if(!total)return 'library';
  if(filteredCount)return null;
  if(view==='recent'&&!scopeCount)return 'recent';
  return 'filtered';
}

// 'imported' is the latest import batch (PD-LIB-001): new papers and the existing records duplicates resolved to.
// One predicate for display and retaining selected IDs after an object update.
export function paperMatchesLibrary(paper,{view='library',status='all',tag='',query='',fullMatches=[],importedIds=[]}={}){
  const folders=paper.folder_ids||[];
  if(view.startsWith('folder:')&&!folders.includes(view.slice(7))||view==='unfiled'&&folders.length||view==='imported'&&!importedIds.includes(paper.id)||view==='recent'&&(!paper.filename||!(Number(paper.last_read_at)>0)))return false;
  if(status!=='all'&&paper.status!==status||tag&&!(paper.tags||[]).includes(tag))return false;
  return !query||[paper.title,...(Array.isArray(paper.authors)?paper.authors:[]),paper.year,paper.doi,paper.remarks,paper.takeaway,paper.short_id,...paper.tags||[]].join(' ').toLowerCase().includes(query.toLowerCase())||fullMatches.includes(paper.id);
}
