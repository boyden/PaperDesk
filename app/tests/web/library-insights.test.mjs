import test from 'node:test';
import assert from 'node:assert/strict';
import {MISSING,TOP_LIMIT,insightScope,insightGroups,visibleGroups,groupPapers,paperKeys} from '../../web/src/library/libraryInsightsModel.js';
import {paperEditSnapshot,paperEditForm,paperEditPatch,paperEditSubmission} from '../../web/src/shared/paperEditModel.js';

const folders=[{id:'f1',name:'Same',parent_id:null},{id:'f2',name:'Same',parent_id:'f3'},{id:'f3',name:'Top',parent_id:null}];
const papers=[
  {id:'a',title:'A',authors:['Li Wei','Ann'],keywords:['MRI','MRI ','CT'],affiliations:['Univ X'],year:'2020',journal:'Nature',tags:['t1'],folder_ids:['f1','f2'],status:'done'},
  {id:'b',title:'B',authors:['Li Wei'],keywords:['MRI'],affiliations:[],year:'2021',journal:'CVPR 2021',tags:[],folder_ids:['f1'],status:'reading'},
  {id:'c',title:'C',authors:[],keywords:[],year:'',journal:'',tags:['t1'],folder_ids:[],status:'unread'},
  {id:'d',title:'D',authors:['Li Wei'],keywords:['CT'],year:'2020',journal:'Nature',tags:[],folder_ids:['gone'],status:'done'},
];
const sum=result=>result.groups.reduce((n,g)=>n+g.ids.length,0);

test('one paper counts once per group; missing values form their own group',()=>{
  const authors=insightGroups(papers,'authors',folders);
  assert.deepEqual(authors.groups.map(g=>[g.label,g.ids]),[['Li Wei',['a','b','d']],['Ann',['a']]]);
  assert.deepEqual(authors.missing,['c']);
  const keywords=insightGroups(papers,'keywords',folders);
  assert.deepEqual(keywords.groups.map(g=>[g.key,g.ids]),[['CT',['a','d']],['MRI',['a','b']]],'repeated keyword counts the paper once');
  assert.equal(keywords.exceeds,true,'multi-valued totals may exceed the paper count');
  assert.equal(sum(keywords)+keywords.missing.length,5);
  const affiliations=insightGroups(papers,'affiliations',folders);
  assert.deepEqual(affiliations.missing,['b','c','d'],'empty or absent list is missing, never inferred');
});

test('year is chronological, other dimensions rank by count; status is never missing',()=>{
  const years=insightGroups(papers,'year',folders);
  assert.deepEqual(years.groups.map(g=>g.key),['2020','2021']);
  assert.deepEqual(years.missing,['c']);
  assert.equal(years.exceeds,false);
  const journals=insightGroups(papers,'journal',folders);
  assert.deepEqual(journals.groups.map(g=>[g.key,g.ids.length]),[['Nature',2],['CVPR 2021',1]],'conference source kept as recorded');
  const status=insightGroups(papers,'status',folders);
  assert.deepEqual(status.groups.map(g=>[g.key,g.ids.length]),[['done',2],['reading',1],['unread',1]]);
  assert.deepEqual(status.missing,[]);
});

test('folders group by id with full path, ignore deleted folders and count unfiled as missing',()=>{
  const result=insightGroups(papers,'folders',folders);
  assert.deepEqual(result.groups.map(g=>[g.label,g.ids]),[['Same',['a','b']],['Top / Same',['a']]]);
  assert.deepEqual(result.missing,['c','d']);
  assert.deepEqual(paperKeys(papers[3],'folders',new Set(['f1'])),[]);
});

test('clicking a group shows exactly the IDs it was counted from, also for the missing group',()=>{
  for(const dimension of ['year','authors','keywords','affiliations','journal','tags','folders','status']){
    const result=insightGroups(papers,dimension,folders);
    for(const group of result.groups)assert.deepEqual(groupPapers(papers,result,group.key).map(p=>p.id),group.ids,dimension+':'+group.key);
    if(result.missing.length)assert.deepEqual(groupPapers(papers,result,MISSING).map(p=>p.id),result.missing);
  }
  assert.equal(groupPapers(papers,insightGroups(papers,'year'),'1999'),null);
});

test('filters reuse the library predicate and combine without double counting',()=>{
  assert.deepEqual(insightScope(papers).map(p=>p.id),['a','b','c','d'],'default scope is every paper');
  assert.deepEqual(insightScope(papers,{folder:'f1'}).map(p=>p.id),['a','b']);
  assert.deepEqual(insightScope(papers,{tag:'t1'}).map(p=>p.id),['a','c']);
  assert.deepEqual(insightScope(papers,{status:'done'}).map(p=>p.id),['a','d']);
  assert.deepEqual(insightScope(papers,{folder:'f1',status:'done',tag:'t1'}).map(p=>p.id),['a']);
  assert.deepEqual(insightScope(papers,{folder:'f2',status:'reading'}),[]);
  const scoped=insightGroups(insightScope(papers,{folder:'f1'}),'authors',folders);
  assert.deepEqual(scoped.groups[0].ids,['a','b']);
  assert.equal(insightGroups([],'year').total,0);
});

test('long lists show the top ten until expanded; search shows every match; years are never cut',()=>{
  const many=Array.from({length:14},(_,i)=>({id:'p'+i,authors:['Name '+String(i).padStart(2,'0')],year:String(2000+i)}));
  const authors=insightGroups(many,'authors');
  assert.deepEqual([visibleGroups(authors).items.length,visibleGroups(authors).hidden],[TOP_LIMIT,4]);
  assert.equal(visibleGroups(authors,{expanded:true}).items.length,14);
  assert.deepEqual(visibleGroups(authors,{search:'name 13'}).items.map(g=>g.key),['Name 13']);
  assert.equal(visibleGroups(insightGroups(many,'year')).items.length,14);
});

test('keywords and affiliations edit as one item per line and submit arrays with expected values',()=>{
  const paper={keywords:['MRI'],affiliations:[]};
  const form=paperEditForm(paper);
  assert.equal(form.keywords,'MRI');
  const patch=paperEditPatch(paper,{...form,keywords:'MRI\n CT \n\nMRI',affiliations:'Dept. A, Univ X'});
  assert.deepEqual(patch,{keywords:['MRI','CT'],affiliations:['Dept. A, Univ X']});
  assert.deepEqual(paperEditSubmission(patch,paper).expected_fields,{keywords:['MRI'],affiliations:[]});
  assert.deepEqual(paperEditSnapshot({}).keywords,[]);
});

test('dashboard drills combine across dimensions, toggle per dimension and keep each chart’s own alternatives',async()=>{
  const {applyDrills,toggleDrill,insightSummary,yearSeries}=await import('../../web/src/library/libraryInsightsModel.js');
  let drills=toggleDrill([],'year','2020');
  assert.deepEqual(applyDrills(papers,drills,folders).map(p=>p.id),['a','d']);
  drills=toggleDrill(drills,'authors','Ann');
  assert.deepEqual(applyDrills(papers,drills,folders).map(p=>p.id),['a'],'different dimensions combine with AND');
  assert.deepEqual(applyDrills(papers,drills,folders,'year').map(p=>p.id),['a'],'a chart ignores only its own drill');
  drills=toggleDrill(drills,'year','2021');
  assert.deepEqual(drills,[{dimension:'authors',key:'Ann'},{dimension:'year',key:'2021'}],'one selection per dimension');
  assert.deepEqual(toggleDrill(drills,'year','2021'),[{dimension:'authors',key:'Ann'}],'clicking the selected item clears it');
  assert.deepEqual(applyDrills(papers,[{dimension:'keywords',key:MISSING}],folders).map(p=>p.id),['c'],'missing is selectable');
  assert.deepEqual(applyDrills(papers,[{dimension:'folders',key:MISSING}],folders).map(p=>p.id),['c','d'],'deleted folder counts as unfiled');
  // The papers a chart item lists are exactly its counted IDs within the other selections.
  const others=applyDrills(papers,[{dimension:'status',key:'done'}],folders,'authors');
  const group=insightGroups(others,'authors',folders).groups.find(g=>g.key==='Li Wei');
  assert.deepEqual(applyDrills(papers,[{dimension:'status',key:'done'},{dimension:'authors',key:'Li Wei'}],folders).map(p=>p.id),group.ids);
  const summary=insightSummary(papers);
  assert.deepEqual(summary,{total:4,firstYear:2020,lastYear:2021,authors:2,sources:2,status:{unread:1,reading:1,done:2}});
  assert.deepEqual(yearSeries(insightGroups([{id:'x',year:'2018'},{id:'y',year:'2021'},{id:'z',year:'2021'}],'year')).map(c=>[c.key,c.count]),
    [['2018',1],['2019',0],['2020',0],['2021',2]],'gaps between years stay visible');
});
