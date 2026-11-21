import test from 'node:test';
import assert from 'node:assert/strict';
import {announceSavedNote,noteMatchesPanel,panelFiltersShowing,savedNotePlacement,NOTE_PANEL_CONDITIONS} from '../../web/src/notes/savedNoteReveal.js';

// Synthetic notes shaped like saveSelectionTranslation results (PD-STC-008).
const excerpt={id:'n-excerpt',kind:'excerpt',paper_id:'paper',page:7,color:'yellow',quote:'Original sentence',content:'Translated sentence',tags:[],segments:[{page:7,quote:'Original sentence',rects:[[.1,.2,.3,.04]]}]};
const vocabulary={id:'n-word',kind:'vocabulary',paper_id:'paper',page:2,color:'blue',quote:'lattice',content:'晶格',tags:['physics'],segments:[{page:2,quote:'lattice',rects:[[.1,.1,.1,.02]]}]};
const older={id:'n-old',kind:'summary',paper_id:'paper',page:1,content:'Earlier thought',quote:'',tags:[]};
const text={view:'查看笔记',retry:'重试刷新',refreshFailed:'刷新失败'};
const filters=(values={})=>({category:'all',...NOTE_PANEL_CONDITIONS,...values});

function harness({rows=[older,excerpt,vocabulary],view,failures=0}={}){
  const calls={reload:0,create:0,reveal:[],show:[],notices:[]};
  return {calls,options:id=>({id,message:'已保存',view:()=>view,text,
    reload:async()=>{calls.reload++;if(calls.reload<=failures)throw Error('offline');return rows;},
    reveal:value=>calls.reveal.push(value),show:value=>calls.show.push(value),
    notify:(message,action)=>calls.notices.push({message,action})})};
}

test('a saved excerpt or vocabulary note in a matching open notes panel is revealed, whatever its source page',async()=>{
  for(const [note,category] of [[excerpt,'all'],[excerpt,'excerpt'],[vocabulary,'all'],[vocabulary,'vocabulary']]){
    const {calls,options}=harness({view:{open:true,tab:'notes',filters:filters({category})}});
    assert.equal(await announceSavedNote(options(note.id)),'visible');
    assert.deepEqual(calls.reveal,[note.id]);
    assert.deepEqual(calls.notices,[{message:'已保存',action:undefined}]);
    assert.equal(calls.reload,1);
  }
});

test('filters or another panel hide the note: the notice offers a view entry and nothing is cleared silently',async()=>{
  const cases=[
    [vocabulary,{open:true,tab:'notes',filters:filters({category:'excerpt'})},'filtered'],
    [excerpt,{open:true,tab:'notes',filters:filters({category:'marks'})},'filtered'],
    [excerpt,{open:true,tab:'notes',filters:filters({tag:'physics'})},'filtered'],
    [vocabulary,{open:true,tab:'notes',filters:filters({source:'without'})},'filtered'],
    [excerpt,{open:true,tab:'notes',filters:filters({color:'pink'})},'filtered'],
    [excerpt,{open:true,tab:'translation',filters:filters()},'elsewhere'],
    [vocabulary,{open:false,tab:'notes',filters:filters()},'elsewhere'],
  ];
  for(const [note,view,expected] of cases){
    const {calls,options}=harness({view});
    assert.equal(await announceSavedNote(options(note.id)),expected);
    assert.deepEqual(calls.reveal,[]);assert.deepEqual(calls.show,[]);
    const [{action}]=calls.notices;assert.equal(action.label,'查看笔记');
    action.run();assert.deepEqual(calls.show,[note]);
    assert.equal(calls.reload,1);
  }
});

test('the view entry relaxes only the filters that hide the note',()=>{
  assert.deepEqual(panelFiltersShowing(vocabulary,filters({category:'excerpt',tag:'physics',color:'blue',source:'with'})),{category:'all',tag:'physics',color:'blue',source:'with'});
  assert.deepEqual(panelFiltersShowing(excerpt,filters({category:'excerpt',tag:'physics',color:'blue',source:'without'})),{category:'excerpt',tag:'',color:'any',source:'any'});
  assert.deepEqual(panelFiltersShowing(vocabulary,filters({category:'vocabulary'})),filters({category:'vocabulary'}));
  for(const note of [excerpt,vocabulary])for(const category of ['all','summary','excerpt','vocabulary','marks','highlight'])
    assert.equal(noteMatchesPanel(note,panelFiltersShowing(note,filters({category,tag:'none',color:'orange',source:'without'}))),true);
  assert.equal(savedNotePlacement(null,{open:true,tab:'notes',filters:filters()}),'missing');
});

test('a list refresh failure offers a retry that re-reads only and never creates the note again',async()=>{
  const view={open:true,tab:'notes',filters:filters()};
  const {calls,options}=harness({view,failures:2});
  assert.equal(await announceSavedNote(options(excerpt.id)),'refresh-failed');
  assert.deepEqual(calls.notices.map(n=>[n.message,n.action.label]),[['刷新失败','重试刷新']]);
  assert.equal(await calls.notices[0].action.run(),'refresh-failed');
  assert.equal(await calls.notices[1].action.run(),'visible');
  assert.equal(calls.reload,3);assert.equal(calls.create,0);
  assert.deepEqual(calls.reveal,[excerpt.id]);
});

test('a missing id or a note absent from the refreshed list only confirms the save',async()=>{
  for(const id of [undefined,'n-deleted']){
    const {calls,options}=harness({view:{open:true,tab:'notes',filters:filters()}});
    assert.equal(await announceSavedNote(options(id)),'missing');
    assert.deepEqual(calls.notices,[{message:'已保存',action:undefined}]);
  }
});
