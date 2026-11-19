export function libraryEmptyState({loaded,total,view,scopeCount,filteredCount}){
  if(!loaded)return 'loading';
  if(!total)return 'library';
  if(filteredCount)return null;
  if(view==='recent'&&!scopeCount)return 'recent';
  return 'filtered';
}

// One predicate for display and retaining selected IDs after an object update.
export function paperMatchesLibrary(paper,{view='library',status='all',tag='',query='',fullMatches=[]}={}){
  const folders=paper.folder_ids||[paper.folder_id].filter(Boolean);
  if(view.startsWith('folder:')&&!folders.includes(view.slice(7))||view==='unfiled'&&folders.length||view==='recent'&&(!paper.filename||!(Number(paper.last_read_at)>0)))return false;
  if(status!=='all'&&paper.status!==status||tag&&!(paper.tags||[]).includes(tag))return false;
  return !query||[paper.title,...(Array.isArray(paper.authors)?paper.authors:[]),paper.year,paper.doi,paper.remarks,paper.takeaway,paper.short_id,...paper.tags||[]].join(' ').toLowerCase().includes(query.toLowerCase())||fullMatches.includes(paper.id);
}
