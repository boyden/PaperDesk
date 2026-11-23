import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {doiHref,presentReaderDetails,readerFolderRow,folderTreeOrder,folderMembershipPatch,saveReaderFolders,readerSource,authorCheckView,readerImportance,saveReaderImportance,venuePatch,venueCandidate,adoptVenueCandidatePatch,dismissVenueCandidatePatch,saveReaderVenue} from '../../web/src/reader/readerDetailsModel.js';

test('reader summary hides only empty fields while keeping zero and user values',()=>{
  assert.deepEqual(presentReaderDetails({title:'Paper',year:'',doi:null,score:0,notes:'  ',status:'Reading'}),[['title','Paper'],['score',0],['status','Reading']]);
});

test('the folder row is always present, also with no memberships',()=>{
  assert.deepEqual(presentReaderDetails({title:'Paper',tags:'',folder_ids:[]}),[['title','Paper'],['folder_ids',[]]]);
  assert.deepEqual(presentReaderDetails({folder_ids:undefined}),[['folder_ids',undefined]]);
  assert.deepEqual(presentReaderDetails({folder_ids:['a']}),[['folder_ids',['a']]]);
});

const FOLDERS=[{id:'child',name:'病理',parent_id:'parent'},{id:'parent',name:'研究',parent_id:null},{id:'other',name:'病理',parent_id:null},{id:'orphan',name:'孤立',parent_id:'gone'}];

test('folder row shows names with full paths for hover and never internal identifiers',()=>{
  assert.deepEqual(readerFolderRow(['child','other','missing','child'],FOLDERS,'暂不可用'),[
    {id:'child',name:'病理',path:'研究 / 病理'},{id:'other',name:'病理',path:'病理'},{id:'missing',name:'暂不可用',path:'暂不可用'}]);
  assert.deepEqual(readerFolderRow(['child'],[],'暂不可用'),[{id:'child',name:'暂不可用',path:'暂不可用'}]);
  assert.deepEqual(readerFolderRow([],FOLDERS,'暂不可用'),[]);
  assert.deepEqual(readerFolderRow(undefined,FOLDERS,'暂不可用'),[]);
});

test('the picker lists every folder in tree order, parents first, orphans kept',()=>{
  assert.deepEqual(folderTreeOrder(FOLDERS).map(folder=>folder.id),['parent','child','other','orphan']);
  assert.deepEqual(folderTreeOrder(undefined),[]);
});

test('完成 writes the whole chosen set with the memberships it read; unchanged writes nothing',()=>{
  assert.equal(folderMembershipPatch(['a','b'],['b','a']),null);
  assert.equal(folderMembershipPatch([],[]),null);
  assert.deepEqual(folderMembershipPatch([],['a']),{folder_ids:['a'],expected_fields:{folder_ids:[]}});
  assert.deepEqual(folderMembershipPatch(['a','b'],['b','c']),{folder_ids:['b','c'],expected_fields:{folder_ids:['a','b']}});
  // Removing the last folder leaves the paper unfiled.
  assert.deepEqual(folderMembershipPatch(['a'],[]),{folder_ids:[],expected_fields:{folder_ids:['a']}});
});

test('saving the picker: success, no-op, conflict re-read and failure keeping the choice',async()=>{
  const sent=[];
  const ok=await saveReaderFolders({held:['a'],chosen:[],save:async body=>{sent.push(body);return {id:'p',folder_ids:[]};},load:async()=>{throw new Error('not called');}});
  assert.deepEqual(sent,[{folder_ids:[],expected_fields:{folder_ids:['a']}}]);
  assert.deepEqual(ok,{ok:true,saved:{id:'p',folder_ids:[]}});
  let writes=0;
  assert.deepEqual(await saveReaderFolders({held:['a'],chosen:['a'],save:async()=>writes++,load:async()=>writes++}),{ok:true,unchanged:true});
  assert.equal(writes,0);
  const conflict=Object.assign(new Error('文献信息已变化，请重新核对：folder_ids'),{status:409});
  const stale=await saveReaderFolders({held:['a'],chosen:['b'],save:async()=>{throw conflict;},load:async()=>({id:'p',folder_ids:['a','c']})});
  assert.deepEqual(stale,{ok:false,conflict:true,latest:{id:'p',folder_ids:['a','c']},error:conflict});
  const unreadable=await saveReaderFolders({held:['a'],chosen:['b'],save:async()=>{throw conflict;},load:async()=>{throw new Error('offline');}});
  assert.equal(unreadable.conflict,true);assert.equal(unreadable.latest,null);
  const down=new Error('请求失败 (500)');let reads=0;
  assert.deepEqual(await saveReaderFolders({held:['a'],chosen:['b'],save:async()=>{throw down;},load:async()=>reads++}),{ok:false,error:down});
  assert.equal(reads,0);
});

test('DOI forms normalize to one doi.org address and unrecognized values get no link',()=>{
  const target='https://doi.org/10.1038/s41586-020-2649-2';
  for(const value of ['10.1038/s41586-020-2649-2',' doi:10.1038/s41586-020-2649-2 ','https://doi.org/10.1038/s41586-020-2649-2','http://dx.doi.org/10.1038/s41586-020-2649-2','HTTPS://DOI.ORG/10.1038/s41586-020-2649-2'])
    assert.equal(doiHref(value),target);
  assert.equal(doiHref('10.1002/(SICI)1097-0258(19980815/30)17:15/16<1661::AID-SIM968>3.0.CO;2-2'),'https://doi.org/10.1002/(SICI)1097-0258(19980815/30)17%3A15/16%3C1661%3A%3AAID-SIM968%3E3.0.CO%3B2-2');
  assert.equal(doiHref('https://doi.org/10.1000%2Fabc'),'https://doi.org/10.1000/abc');
  for(const value of ['','  ',null,undefined,'see paper','10.12/x','https://example.org/10.1000/abc','javascript:10.1000/abc','10.1000/a b','https://doi.org/10.1000/%E0'])
    assert.equal(doiHref(value),'',String(value));
});

test('one source: a usable web address, uploaded only for a local upload, otherwise unknown (HOF-20261122-023)',()=>{
  assert.deepEqual(readerSource({kind:'web',url:'https://a.org/article'}),{kind:'web',url:'https://a.org/article'});
  assert.deepEqual(readerSource({kind:'web',url:'http://b.org/q'}),{kind:'web',url:'http://b.org/q'});
  for(const value of [{kind:'local'},{kind:'local',url:'https://a.org'}])
    assert.deepEqual(readerSource(value),{kind:'uploaded'},JSON.stringify(value));
  for(const value of [null,undefined,{},{kind:'web',url:''},{kind:'web',url:'javascript:alert(1)'},{kind:'web',url:'file:///x.pdf'},{kind:'web'},{kind:'upload'}])
    assert.deepEqual(readerSource(value),{kind:'unknown'},JSON.stringify(value));
});

test('author check view: only a complete result with added names can be saved; others show the reason',()=>{
  const complete={authors_eligible:true,author_source:'Crossref（DOI）',author_reason:'',author_candidate:{status:'complete',proposed:['Y. Niu','Jia Liu','Zeyu Gao'],added:[1,2],source:'Crossref（DOI）'}};
  assert.deepEqual(authorCheckView(complete),{status:'complete',rows:[{name:'Y. Niu',added:false},{name:'Jia Liu',added:true},{name:'Zeyu Gao',added:true}],added:2,canSave:true,source:'Crossref（DOI）',reason:''});
  const conflict={authors_eligible:false,author_reason:'现有作者与可靠题录不一致（可能经过人工修改），不会自动替换；可在作者列表中手动核对',author_candidate:{status:'conflict',proposed:['Yi Niu','Jia Liu'],added:[]}};
  const view=authorCheckView(conflict);
  assert.equal(view.canSave,false);assert.equal(view.status,'conflict');assert.equal(view.rows.length,2);assert.match(view.reason,/不会自动替换/);
  assert.equal(authorCheckView({authors_eligible:false,author_candidate:{status:'same',proposed:['A'],added:[]}}).canSave,false);
  // A result the server did not mark eligible is never saveable, whatever the candidate says.
  assert.equal(authorCheckView({...complete,authors_eligible:false}).canSave,false);
  for(const value of [null,undefined,{},{author_candidate:null,author_reason:'查询失败'}])
    assert.deepEqual({...authorCheckView(value),reason:''},{status:'unconfirmed',rows:[],added:0,canSave:false,source:'',reason:''});
});

const require=createRequire(new URL('../../package.json',import.meta.url));
const output=await build({stdin:{contents:"export {DoiValue,SourceValue,ReaderImportance} from './reader/ReaderTools';export {AuthorCheckResult,ReaderAuthorCheck} from './reader/ReaderAuthorCheck';export {FolderRowValue} from './reader/ReaderFolderRow';export {VenueRowValue,VenueCandidate} from './reader/ReaderVenueRow';export {ImportanceStars} from './library/PaperTable.jsx';export {setLanguage} from './shared/i18n';",resolveDir:fileURLToPath(new URL('../../web/src',import.meta.url)),loader:'jsx'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent',plugins:[{name:'dompurify-browser-boundary',setup(builder){builder.onResolve({filter:/^dompurify$/},()=>({path:'dompurify',namespace:'test-boundary'}));builder.onLoad({filter:/.*/,namespace:'test-boundary'},()=>({contents:'export default {sanitize: value=>value};',loader:'js'}));}}]});
const bundle={exports:{}};Function('require','module','exports',output.outputFiles[0].text)(require,bundle,bundle.exports);
const {DoiValue,SourceValue,AuthorCheckResult,ReaderAuthorCheck,FolderRowValue,VenueRowValue,VenueCandidate,ReaderImportance,ImportanceStars,setLanguage}=bundle.exports;
const render=(component,props)=>renderToStaticMarkup(React.createElement(component,props));

test('summary DOI and sources open real addresses in a new tab and never show empty links',()=>{
  assert.equal(render(DoiValue,{value:'doi:10.1000/ABC'}),'<a class="reader-info-link" href="https://doi.org/10.1000/ABC" target="_blank" rel="noopener noreferrer">doi:10.1000/ABC</a>');
  assert.equal(render(DoiValue,{value:'legacy value'}),'legacy value');
  for(const [language,uploaded,unknown] of [['zh','已上传','来源未知'],['en','Uploaded','Source unknown']]){
    setLanguage(language);
    assert.equal(render(SourceValue,{source:readerSource({kind:'web',url:'https://a.org/p?x=1&y=2'})}),'<a class="reader-info-link" href="https://a.org/p?x=1&amp;y=2" target="_blank" rel="noopener noreferrer">https://a.org/p?x=1&amp;y=2</a>');
    assert.equal(render(SourceValue,{source:readerSource({kind:'local'})}),uploaded);
    for(const source of [null,{kind:'web',url:'javascript:alert(1)'}])
      assert.equal(render(SourceValue,{source:readerSource(source)}),unknown);
  }
  setLanguage('zh');
});

test('folder row: empty shows an Add button, memberships show clickable names with paths on hover',()=>{
  for(const [language,add,label,change] of [['zh','添加','添加到文件夹…','修改文件夹'],['en','Add','Add to folder…','Change folders']]){
    setLanguage(language);
    const empty=render(FolderRowValue,{items:[],onOpen:()=>{}});
    assert.match(empty,/^<button type="button" aria-haspopup="dialog" aria-expanded="false" class="reader-folder-add"/);
    assert.match(empty,new RegExp(`aria-label="${label}"`));
    assert.match(empty,new RegExp(`</svg>${add}</button>$`));
    const names=render(FolderRowValue,{items:readerFolderRow(['child','other'],FOLDERS,'x'),expanded:true,controls:'picker',onOpen:()=>{}});
    assert.match(names,/aria-expanded="true" aria-controls="picker" class="reader-folder-names"/);
    assert.match(names,new RegExp(`aria-label="${change}：研究 / 病理、病理"`));
    assert.match(names,/<span title="研究 \/ 病理">病理<\/span><span title="病理">、病理<\/span>/);
    assert.doesNotMatch(names,/child|other/);
  }
  setLanguage('zh');
});

test('reader importance normalizes to the shared 0-5 value',()=>{
  for(const [value,expected] of [[3,3],['4',4],[0,0],[null,0],[undefined,0],[6,0],[-1,0],[2.5,0],['x',0]])assert.equal(readerImportance(value),expected,String(value));
});

test('a star click saves only importance with the confirmed value as the expected one',async()=>{
  const shown=[],sent=[];
  const result=await saveReaderImportance({confirmed:0,next:3,show:v=>shown.push(v),save:async body=>{sent.push(body);return {id:'p',importance:3,title:'kept'};}});
  assert.deepEqual(sent,[{importance:3,expected_fields:{importance:0}}]);
  assert.deepEqual(shown,[3,3]);assert.equal(result.ok,true);assert.equal(result.value,3);
  const clear=[];
  assert.equal((await saveReaderImportance({confirmed:3,next:0,show:()=>{},save:async body=>{clear.push(body);return {id:'p',importance:0};}})).value,0);
  assert.deepEqual(clear,[{importance:0,expected_fields:{importance:3}}]);
  let calls=0;
  assert.deepEqual(await saveReaderImportance({confirmed:2,next:2,show:()=>calls++,save:async()=>calls++}),{ok:true,value:2});
  assert.equal(calls,0);
});

test('a failed or conflicting importance save restores the confirmed value',async()=>{
  const shown=[],error=Object.assign(new Error('文献信息已变化，请重新核对：importance'),{status:409});
  const result=await saveReaderImportance({confirmed:4,next:1,show:v=>shown.push(v),save:async()=>{throw error;}});
  assert.deepEqual(shown,[1,4]);
  assert.equal(result.ok,false);assert.equal(result.value,4);assert.equal(result.error,error);
});

const clickStar=(value,star)=>{
  const changes=[];
  const buttons=React.Children.toArray(ImportanceStars({value,onChange:v=>changes.push(v)}).props.children);
  buttons[star-1].props.onClick({stopPropagation(){}});
  return changes[0];
};

test('clicking star n sets n and clicking the current star clears to zero',()=>{
  assert.equal(clickStar(0,3),3);
  assert.equal(clickStar(3,5),5);
  assert.equal(clickStar(3,1),1);
  assert.equal(clickStar(3,3),0);
});

test('unrated summary shows five operable, named stars and announces the current value',()=>{
  for(const [language,group,unrated,rated] of [['zh','重要度','未评级','重要度 2 星'],['en','Importance','Not rated','Importance 2 stars']]){
    setLanguage(language);
    const zero=render(ReaderImportance,{value:0,onSet:()=>{}});
    assert.equal((zero.match(/<button /g)||[]).length,5);
    assert.match(zero,new RegExp(`role="group" aria-label="${group}"`));
    assert.equal((zero.match(/aria-pressed="false"/g)||[]).length,5);
    assert.doesNotMatch(zero,/disabled/);
    assert.match(zero,new RegExp(`aria-live="polite">${unrated}<`));
    const two=render(ReaderImportance,{value:2,saving:true,onSet:()=>{}});
    assert.equal((two.match(/aria-pressed="true"/g)||[]).length,2);
    assert.match(two,/aria-busy="true"/);
    assert.match(two,new RegExp(`aria-live="polite">${rated}<`));
    assert.match(two,language==='zh'?/title="再次点击清除重要度"/:/title="Click again to clear importance"/);
    assert.match(two,language==='zh'?/title="设为 4 星"/:/title="Set to 4 stars"/);
  }
  setLanguage('zh');
});

test('folder picker: cancel and Esc never write, completion is the only save, focus returns to the row',async()=>{
  const {readFileSync}=await import('node:fs');
  const row=readFileSync(new URL('../../web/src/reader/ReaderFolderRow.jsx',import.meta.url),'utf8');
  const close=row.match(/function close\(\)\{([^\n]*)\}/)?.[1]||'';
  assert.ok(close,'close() exists');
  assert.doesNotMatch(close,/onUpdate|api\(|save/,'closing writes nothing');
  assert.match(close,/trigger\.current\?\.focus/,'focus returns to the folder row');
  assert.match(row,/event\.key==='Escape'\)\{event\.preventDefault\(\);event\.stopPropagation\(\);if\(phase!=='saving'\)close\(\)/);
  assert.equal((row.match(/onUpdate/g)||[]).length,2,'onUpdate is only received and used by 完成');
  assert.match(row,/saveReaderFolders\(\{held,chosen,save:onUpdate/);
  // The picker reads the latest memberships when it opens; a failed read offers 重试 rather than an empty list.
  assert.match(row,/Promise\.all\(\[api\(`\/papers\/\$\{paper\.id\}`\),api\('\/library'\)\]\)/);
  assert.match(row,/phase==='loadError'\s*\?<button[^>]*onClick=\{load\}>\{tr\('重试'\)\}/);
  const tools=readFileSync(new URL('../../web/src/reader/ReaderTools.jsx',import.meta.url),'utf8');
  assert.match(tools,/key==='folder_ids'\?<ReaderFolderRow /);
  assert.doesNotMatch(tools,/reader-info-sources|sources:/);
});

// HOF-20261121-003 r1 / PD-RDR-002 发表载体: always shown, added or edited in place, candidate offered after a replacement.
test('the venue row is always present, also when empty',()=>{
  assert.deepEqual(presentReaderDetails({title:'Paper',journal:''}),[['title','Paper'],['journal','']]);
  assert.deepEqual(presentReaderDetails({journal:'Cell'}),[['journal','Cell']]);
});

test('venue edits write only journal with the value they started from; unchanged writes nothing',()=>{
  assert.deepEqual(venuePatch('','  Nature   Medicine '),{journal:'Nature Medicine',expected_fields:{journal:''}});
  assert.deepEqual(venuePatch('Cell','Cell Reports'),{journal:'Cell Reports',expected_fields:{journal:'Cell'}});
  assert.deepEqual(venuePatch('Cell',''),{journal:'',expected_fields:{journal:'Cell'}});
  assert.equal(venuePatch('Cell',' Cell '),null);
  assert.equal(venuePatch('',''),null);
  assert.equal(venuePatch(undefined,'  '),null);
});

test('a recognised candidate is offered only while it differs; use writes it, dismiss clears only the offer',()=>{
  assert.equal(venueCandidate({journal:'My Venue',journal_candidate:'Cell'}),'Cell');
  assert.equal(venueCandidate({journal:'cell',journal_candidate:' Cell '}),'');
  assert.equal(venueCandidate({journal:'Cell',journal_candidate:''}),'');
  assert.equal(venueCandidate({journal:'Cell'}),'');
  assert.deepEqual(adoptVenueCandidatePatch({journal:'My Venue',journal_candidate:'Cell'}),{journal:'Cell',expected_fields:{journal:'My Venue'}});
  assert.deepEqual(dismissVenueCandidatePatch({journal:'My Venue',journal_candidate:'Cell'}),{journal_candidate:'',expected_fields:{journal_candidate:'Cell'}});
});

test('venue save: unchanged, saved, conflict re-reads the paper, other failures keep the draft',async()=>{
  assert.deepEqual(await saveReaderVenue({patch:null,save:async()=>{throw new Error('no');},load:async()=>null}),{ok:true,unchanged:true});
  const sent=[];
  const saved=await saveReaderVenue({patch:{journal:'Cell',expected_fields:{journal:''}},save:async body=>{sent.push(body);return {id:'p',journal:'Cell'};},load:async()=>null});
  assert.deepEqual(sent,[{journal:'Cell',expected_fields:{journal:''}}]);
  assert.deepEqual(saved,{ok:true,saved:{id:'p',journal:'Cell'}});
  const conflict=Object.assign(new Error('文献信息已变化，请重新核对：journal'),{status:409});
  const raced=await saveReaderVenue({patch:{journal:'A',expected_fields:{journal:''}},save:async()=>{throw conflict;},load:async()=>({id:'p',journal:'B'})});
  assert.equal(raced.ok,false);assert.equal(raced.conflict,true);assert.deepEqual(raced.latest,{id:'p',journal:'B'});
  const failure=new Error('offline');
  assert.deepEqual(await saveReaderVenue({patch:{journal:'A',expected_fields:{journal:''}},save:async()=>{throw failure;},load:async()=>null}),{ok:false,error:failure});
});

test('venue row: empty shows Add, a value is an edit button, a candidate offers Use and Dismiss',()=>{
  for(const [language,add,addLabel,edit,detected,use,dismiss] of [['zh','添加','添加发表载体','修改发表载体','识别到：Cell','使用','忽略'],['en','Add','Add venue','Edit venue','Detected: Cell','Use','Dismiss']]){
    setLanguage(language);
    const empty=render(VenueRowValue,{value:'',onEdit:()=>{}});
    assert.match(empty,/^<button type="button" class="reader-venue-add"/);
    assert.match(empty,new RegExp(`aria-label="${addLabel}"`));
    assert.match(empty,new RegExp(`</svg>${add}</button>$`));
    const value=render(VenueRowValue,{value:'Nature Medicine',onEdit:()=>{}});
    assert.match(value,/class="reader-venue-value"/);
    assert.match(value,new RegExp(`aria-label="${edit}：Nature Medicine"`));
    assert.match(value,/<span>Nature Medicine<\/span>/);
    assert.match(value,/reader-venue-pencil/);
    assert.equal(render(VenueCandidate,{candidate:'',onUse:()=>{},onDismiss:()=>{}}),'');
    const offer=render(VenueCandidate,{candidate:'Cell',onUse:()=>{},onDismiss:()=>{}});
    assert.match(offer,new RegExp(`<span>${detected}</span>`));
    assert.match(offer,new RegExp(`>${use}</button>`));
    assert.match(offer,new RegExp(`>${dismiss}</button>`));
  }
  setLanguage('zh');
});

test('venue editor: Enter saves, Esc and cancel write nothing, the summary wires the row',async()=>{
  const {readFileSync}=await import('node:fs');
  const row=readFileSync(new URL('../../web/src/reader/ReaderVenueRow.jsx',import.meta.url),'utf8');
  assert.match(row,/event\.key==='Enter'\)\{event\.preventDefault\(\);save\(\);\}/);
  assert.match(row,/event\.key==='Escape'\)\{event\.preventDefault\(\);event\.stopPropagation\(\);if\(!busyRef\.current\)close\(\);\}/);
  const close=row.match(/function close\(\)\{([^\n]*)\}/)?.[1]||'';
  assert.doesNotMatch(close,/onUpdate|api\(|save|write/,'closing writes nothing');
  assert.match(close,/trigger\.current\?\.focus/,'focus returns to the venue row');
  assert.match(row,/saveReaderVenue\(\{patch,save:onUpdate/);
  const tools=readFileSync(new URL('../../web/src/reader/ReaderTools.jsx',import.meta.url),'utf8');
  assert.match(tools,/key==='journal'\?<ReaderVenueRow paper=\{viewPaper\} onUpdate=\{onUpdate\}/);
});

test('author check: a compact 核对作者 action and an ordered result with the added names marked',()=>{
  for(const [language,label,added,note] of [['zh','核对作者','新增','将补全 1 位作者'],['en','Check authors','Added','1 authors will be added']]){
    setLanguage(language);
    const button=render(ReaderAuthorCheck,{paper:{id:'p1',authors:['Ann Lee']}});
    assert.match(button,new RegExp('<button type="button" class="reader-author-check"[^>]*>'+label+'</button>'));
    const html=render(AuthorCheckResult,{view:authorCheckView({authors_eligible:true,author_source:'Crossref（DOI）',author_candidate:{status:'complete',proposed:['Ann Lee','Bo Chen'],added:[1]}})});
    assert.match(html,/<ol class="reader-author-check-list"><li>Ann Lee<\/li><li class="added">Bo Chen<span class="reader-author-check-added"> · /);
    assert.ok(html.includes(added)&&html.includes(note),html);
  }
  setLanguage('en');
  const conflict=render(AuthorCheckResult,{view:authorCheckView({authors_eligible:false,author_reason:'现有作者与可靠题录不一致（可能经过人工修改），不会自动替换；可在作者列表中手动核对',author_candidate:{status:'conflict',proposed:['Yi Niu'],added:[]}})});
  assert.match(conflict,/will not be replaced/);
  setLanguage('zh');
});
