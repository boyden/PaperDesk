// Personal library insights (PD-LIB-017). Pure functions over the /library payload: no I/O, no writes.
// The paper IDs a group is counted from are the exact IDs its click shows.
import {paperMatchesLibrary} from './libraryEmptyState.js';
import {folderPath} from './folderDragModel.js';

export const INSIGHT_DIMENSIONS=['year','authors','keywords','affiliations','journal','tags','folders','status'];
// One paper can sit in several groups of these, so group totals may exceed the papers in scope.
export const MULTI_VALUED=new Set(['authors','keywords','affiliations','tags','folders']);
export const TOP_LIMIT=10;
export const MISSING='\u0000missing';
const STATUSES=['unread','reading','done'];
const YEAR=/^\d{4}$/;
const text=value=>String(value??'').trim();
const list=value=>Array.isArray(value)?value:[];

// Scope uses the library's own predicate: folder = direct membership, tag, reading status.
export function insightScope(papers,{folder='',tag='',status='all'}={}){
  return papers.filter(paper=>paperMatchesLibrary(paper,{view:folder?'folder:'+folder:'library',status,tag}));
}

// The group keys of one paper; each key once per paper. [] means the value is missing (未填写).
// Names, keywords and sources are grouped by their exact trimmed text; nothing is merged or inferred.
export function paperKeys(paper,dimension,folderIds=new Set()){
  let keys;
  if(dimension==='year'){const year=text(paper.year);keys=YEAR.test(year)?[year]:[];}
  else if(dimension==='journal')keys=[text(paper.journal)];
  else if(dimension==='status')keys=[STATUSES.includes(paper.status)?paper.status:'unread'];
  else if(dimension==='folders')keys=list(paper.folder_ids).filter(id=>folderIds.has(id));
  else keys=list(paper[dimension]).map(text);
  return [...new Set(keys.filter(Boolean))];
}

export function insightGroups(papers,dimension,folders=[]){
  const folderIds=new Set(folders.map(folder=>folder.id)),byKey=new Map(),missing=[];
  for(const paper of papers){
    const keys=paperKeys(paper,dimension,folderIds);
    if(!keys.length)missing.push(paper.id);
    for(const key of keys){if(!byKey.has(key))byKey.set(key,[]);byKey.get(key).push(paper.id);}
  }
  const groups=[...byKey].map(([key,ids])=>({key,label:dimension==='folders'?folderPath(folders,key):key,ids}));
  // Year is a time distribution (chronological); every other dimension ranks by paper count.
  groups.sort(dimension==='year'?(a,b)=>a.key.localeCompare(b.key):(a,b)=>b.ids.length-a.ids.length||a.label.localeCompare(b.label));
  const assigned=groups.reduce((sum,group)=>sum+group.ids.length,0);
  return {dimension,total:papers.length,groups,missing,assigned,
    max:Math.max(0,missing.length,...groups.map(group=>group.ids.length)),
    exceeds:assigned+missing.length>papers.length};
}

// Long lists show the top ten until expanded; a search shows every match. The year distribution is never cut.
export function visibleGroups(result,{search='',expanded=false}={}){
  const query=search.trim().toLocaleLowerCase();
  const matched=query?result.groups.filter(group=>group.label.toLocaleLowerCase().includes(query)):result.groups;
  const limited=!query&&!expanded&&result.dimension!=='year'&&matched.length>TOP_LIMIT;
  return {items:limited?matched.slice(0,TOP_LIMIT):matched,hidden:limited?matched.length-TOP_LIMIT:0,matched:matched.length};
}

// Papers of one selected group (or MISSING), in library order. null when the group no longer exists.
export function groupPapers(papers,result,key){
  const ids=key===MISSING?result.missing:result.groups.find(group=>group.key===key)?.ids;
  if(!ids||!ids.length)return null;
  const wanted=new Set(ids);
  return papers.filter(paper=>wanted.has(paper.id));
}

// Cross-filtering (dashboard drill-down). A drill is {dimension,key}; key MISSING selects papers with no value.
// Drills in different dimensions combine with AND; a dimension holds at most one drill.
export function paperHasKey(paper,dimension,key,folderIds=new Set()){
  const keys=paperKeys(paper,dimension,folderIds);
  return key===MISSING?!keys.length:keys.includes(key);
}

// Papers matching every drill, optionally ignoring one dimension (a chart is drawn from the other drills,
// so its own selection stays visible next to the alternatives).
export function applyDrills(papers,drills,folders=[],exceptDimension=''){
  const folderIds=new Set(folders.map(folder=>folder.id));
  const active=drills.filter(drill=>drill.dimension!==exceptDimension);
  return active.length?papers.filter(paper=>active.every(drill=>paperHasKey(paper,drill.dimension,drill.key,folderIds))):papers;
}

export function toggleDrill(drills,dimension,key){
  const current=drills.find(drill=>drill.dimension===dimension);
  const rest=drills.filter(drill=>drill.dimension!==dimension);
  return current&&current.key===key?rest:[...rest,{dimension,key}];
}

// Headline numbers for the papers in view. Distinct authors/sources count exact trimmed text.
export function insightSummary(papers){
  const years=papers.map(paper=>text(paper.year)).filter(year=>YEAR.test(year)).map(Number);
  const authors=new Set(),sources=new Set(),status={unread:0,reading:0,done:0};
  for(const paper of papers){
    for(const name of list(paper.authors))if(text(name))authors.add(text(name));
    if(text(paper.journal))sources.add(text(paper.journal));
    status[STATUSES.includes(paper.status)?paper.status:'unread']++;
  }
  return {total:papers.length,firstYear:years.length?Math.min(...years):null,lastYear:years.length?Math.max(...years):null,
    authors:authors.size,sources:sources.size,status};
}

// Year groups as a continuous axis: years without papers become empty columns so gaps stay visible.
export function yearSeries(result){
  if(!result.groups.length)return [];
  const byYear=new Map(result.groups.map(group=>[Number(group.key),group]));
  const first=Math.min(...byYear.keys()),last=Math.max(...byYear.keys());
  return Array.from({length:last-first+1},(_,i)=>{const year=first+i,group=byYear.get(year);return {key:String(year),label:String(year),count:group?group.ids.length:0};});
}

// Ranked cards with at least one named group keep their chart; a dimension with none (e.g. keywords never filled in)
// becomes one short status line with a way to see those papers and fill them in, instead of a large empty card.
export function splitRankCards(dimensions,charts){
  const ranked=[],unfilled=[];
  for(const dimension of dimensions)(charts[dimension]?.groups.length?ranked:unfilled).push(dimension);
  return {ranked,unfilled};
}
