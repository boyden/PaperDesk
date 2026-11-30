import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';

const require=createRequire(new URL('../../package.json',import.meta.url));
const built=await build({entryPoints:[fileURLToPath(new URL('../../web/src/library/MetadataRepair.jsx',import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',logLevel:'silent',plugins:[{
  name:'metadata-http-boundary',setup(builder){builder.onResolve({filter:/shared\/ui$/},()=>({path:'ui',namespace:'test-ui'}));builder.onLoad({filter:/.*/,namespace:'test-ui'},()=>({contents:"export const api=(...args)=>globalThis.__metadataRequest(...args);export const json=body=>({method:'POST',body:JSON.stringify(body)});export const Modal='test-modal';"}));}
}]});
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const papers=count=>Array.from({length:count},(_,i)=>({id:'paper-'+i,title:'Unique title '+i,authors:[],doi:'',year:'',journal:''}));
const candidate=paper=>({id:paper.id,title:paper.title,before:paper,eligible:true,authors_eligible:false,candidate:{title:paper.title,doi:'10.1000/'+paper.id,year:'2026',journal:'Example Journal',similarity:1}});
const response=(rows,token='token-a')=>({token,results:rows.map(candidate),endpoint:'https://api.crossref.org/works',titles:rows.map(p=>p.title),requests:rows.map(p=>({paper_id:p.id,title:p.title,source:'Crossref',query:p.doi||p.title})),unresolved_authors:[],count:rows.length});
const applied=ids=>({updated:ids.length,stale:0,updated_ids:ids,stale_ids:[],processed_ids:ids});
function* nodes(value){if(Array.isArray(value)){for(const item of value)yield* nodes(item);return;}if(value&&typeof value==='object'&&value.props){yield value;yield* nodes(value.props.children);}}
function text(value){if(Array.isArray(value))return value.map(text).join('');if(value&&typeof value==='object')return text(value.props?.children);return value==null||typeof value==='boolean'?'':String(value);}
function harness(initial){
  let index=0,dirty=false,tree,alive=true,afterUnmount=0,closed=0,reloads=0,reloadImpl=async()=>{};
  let props={papers:initial,livePapers:initial,onClose:()=>closed++,reload:()=>{reloads++;return reloadImpl();}};
  const slots=[],effects=[],calls=[],previous=Object.getOwnPropertyDescriptor(globalThis,'__metadataRequest');
  Object.defineProperty(globalThis,'__metadataRequest',{configurable:true,value:(path,options)=>{const next=deferred();calls.push({path,body:JSON.parse(options.body),...next});return next.promise;}});
  const effect=(fn,deps)=>{const at=index++,old=slots[at];if(!old||deps.some((value,i)=>!Object.is(value,old.deps[i]))){slots[at]={deps,cleanup:old?.cleanup};effects.push(()=>{old?.cleanup?.();slots[at].cleanup=fn();});}};
  const hooks={...React,useRef(value){const at=index++;return slots[at]??(slots[at]={current:value});},useState(value){const at=index++;if(!slots[at])slots[at]={value:typeof value==='function'?value():value};return [slots[at].value,value=>{if(!alive)afterUnmount++;const next=typeof value==='function'?value(slots[at].value):value;if(!Object.is(next,slots[at].value)){slots[at].value=next;dirty=true;}}];},useEffect:effect};
  const module={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(id=>id==='react'?hooks:require(id),module,module.exports);
  function render(){for(let step=0;step<8;step++){dirty=false;index=0;effects.length=0;tree=module.exports.MetadataRepair(props);for(const run of effects.splice(0))run();if(!dirty)break;}return tree;}
  const find=predicate=>[...nodes(tree)].find(predicate);
  const button=label=>find(node=>node.type==='button'&&(typeof label==='string'?text(node)===label:label.test(text(node))));
  render();return {calls,render,find,button,get text(){return text(tree);},get closed(){return closed;},get reloads(){return reloads;},get afterUnmount(){return afterUnmount;},
    click(label){const node=button(label);assert.ok(node,'button '+label);assert.equal(!!node.props.disabled,false,'enabled '+label);const pending=node.props.onClick();render();return pending;},
    select(id,checked=true){const article=find(node=>node.type==='article'&&node.key===id);assert.ok(article,'candidate '+id);const input=[...nodes(article)].find(node=>node.type==='input');assert.equal(!!input.props.disabled,false);input.props.onChange({target:{checked}});render();},
    checked(id){const article=find(node=>node.type==='article'&&node.key===id);return article&&[...nodes(article)].find(node=>node.type==='input').props.checked;},
    choose(value){find(node=>node.type==='select').props.onChange({target:{value:String(value)}});render();},
    setProps(value){props={...props,...value};render();},setReload(fn){reloadImpl=fn;},
    destroy(){alive=false;for(const slot of slots)slot?.cleanup?.();if(previous)Object.defineProperty(globalThis,'__metadataRequest',previous);else delete globalThis.__metadataRequest;}
  };
}
async function query(h,rows,label='查询资料',token='token-a'){const pending=h.click(label);assert.equal(h.calls.at(-1).path,'/metadata-repair/query');h.calls.at(-1).resolve(response(rows,token));await pending;h.render();}

test('51-paper scope never shifts after filling the first50; cached batch choices survive review and reload',async()=>{
  const source=papers(51),h=harness(source);try{
    assert.equal(h.calls.length,0);const original=h.button('查询资料');const pending=original.props.onClick();original.props.onClick();h.render();h.choose(1);
    assert.equal(h.calls.length,1);assert.equal(h.find(node=>node.type==='select').props.value,0,'busy batch switching is ignored');assert.deepEqual(h.calls[0].body.ids,source.slice(0,50).map(p=>p.id));
    h.calls[0].resolve(response(source.slice(0,50)));await pending;h.render();h.select(source[0].id);
    h.setReload(async()=>{const filled=source.map((p,i)=>i<50?{...p,authors:['One','Two'],doi:'10.1000/'+i,year:'2026',journal:'Example'}:p);h.setProps({papers:filled,livePapers:filled});});
    const saving=h.click(/^应用已勾选候选/);h.calls.at(-1).resolve(applied([source[0].id]));await saving;h.render();
    assert.equal(h.closed,0);assert.match(h.text,/原范围 51 篇/);assert.equal(h.checked(source[0].id),undefined);h.select(source[1].id);
    await query(h,[source[50]],'查询下一批','token-b');assert.deepEqual(h.calls.at(-1).body.ids,[source[50].id]);
    const before=h.calls.length;h.choose(0);assert.equal(h.checked(source[1].id),true);h.choose(1);assert.equal(h.calls.length,before,'reviewing cached batches never sends a request');
    assert.equal(h.checked(source[50].id),false);assert.ok(h.calls.every(call=>!call.path.endsWith('/preview')&&!call.path.endsWith('/run')&&!('approval' in call.body)));
  }finally{h.destroy();}
});
test('applying a subset keeps unselected candidates and uses the same reviewed token for later picks',async()=>{
  const source=papers(3),h=harness(source);try{
    await query(h,source);h.select(source[0].id);
    const oldButton=h.button(/^应用已勾选候选/),first=oldButton.props.onClick();oldButton.props.onClick();h.render();
    assert.equal(h.calls.filter(call=>call.path.endsWith('/apply')).length,1);assert.deepEqual(h.calls.at(-1).body,{token:'token-a',ids:[source[0].id]});
    h.calls.at(-1).resolve(applied([source[0].id]));await first;h.render();assert.equal(h.checked(source[0].id),undefined);assert.equal(h.checked(source[1].id),false);
    h.select(source[1].id);const second=h.click(/^应用已勾选候选/);assert.deepEqual(h.calls.at(-1).body,{token:'token-a',ids:[source[1].id]});h.calls.at(-1).resolve(applied([source[1].id]));await second;h.render();
    assert.equal(h.closed,0);assert.equal(h.checked(source[2].id),false);assert.equal(h.calls.filter(call=>call.path.endsWith('/query')).length,1);
  }finally{h.destroy();}
});
test('an applied write followed by failed reload offers read-only refresh, never a repeated apply',async()=>{
  const source=papers(2),h=harness(source);try{
    await query(h,source);h.select(source[0].id);h.setReload(async()=>{throw Error('offline read');});
    const saving=h.click(/^应用已勾选候选/);h.calls.at(-1).resolve(applied([source[0].id]));await saving;h.render();
    assert.match(h.text,/资料已应用，列表刷新失败/);assert.equal(h.checked(source[0].id),undefined);assert.equal(h.checked(source[1].id),false);
    assert.equal(h.button(/^应用已勾选候选/).props.disabled,true);
    const before=h.calls.length;h.setReload(async()=>{});await h.click('重试刷新');h.render();assert.equal(h.calls.length,before);assert.equal(h.reloads,2);assert.doesNotMatch(h.text,/列表刷新失败/);
  }finally{h.destroy();}
});
test('failed requery and failed apply preserve existing candidates and selected IDs for explicit retry',async()=>{
  const source=papers(2),h=harness(source);try{
    await query(h,source);h.select(source[0].id);
    const retry=h.click('重新查询本批');h.calls.at(-1).reject(Error('Query503'));await retry;h.render();assert.equal(h.checked(source[0].id),true);assert.match(h.text,/Query503/);
    const saving=h.click(/^应用已勾选候选/);h.calls.at(-1).reject(Error('Save503'));await saving;h.render();assert.equal(h.checked(source[0].id),true);assert.equal(h.checked(source[1].id),false);assert.match(h.text,/Save503/);assert.equal(h.reloads,0);
  }finally{h.destroy();}
});
test('real deletion removes query/display/save targets even if an earlier query returns later',async()=>{
  const source=papers(2),h=harness(source);try{
    const pending=h.click('查询资料');h.setProps({livePapers:[source[1]]});h.calls[0].resolve(response(source));await pending;h.render();
    assert.equal(h.checked(source[0].id),undefined);assert.doesNotMatch(h.text,/Unique title 0/);assert.equal(h.checked(source[1].id),false);
    h.select(source[1].id);const staleSave=h.button(/^应用已勾选候选/).props.onClick;
    h.setProps({livePapers:[]});await staleSave();assert.equal(h.checked(source[1].id),undefined);assert.doesNotMatch(h.text,/Unique title 1/);assert.equal(h.button(/^应用已勾选候选/).props.disabled,true);assert.equal(h.calls.length,1,'a queued click cannot save a deleted ID');
  }finally{h.destroy();}
});
test('same-title papers keep request details by paper ID so deleting one removes only its DOI and URL',async()=>{
  const source=papers(2).map(p=>({...p,title:'Shared paper title',doi:'10.1000/'+p.id})),h=harness(source);try{
    const pending=h.click('查询资料'),data=response(source);
    data.requests=data.requests.flatMap(row=>[row,{...row,query:'https://api.crossref.org/works/'+row.query}]);
    h.calls[0].resolve(data);await pending;h.render();
    assert.match(h.text,/10.1000\/paper-0/);assert.match(h.text,/10.1000\/paper-1/);
    h.setProps({livePapers:[source[1]]});
    assert.doesNotMatch(h.text,/10.1000\/paper-0/);assert.doesNotMatch(h.text,/https:\/\/api.crossref.org\/works\/10.1000\/paper-0/);
    assert.match(h.text,/https:\/\/api.crossref.org\/works\/10.1000\/paper-1/);assert.equal(h.checked(source[1].id),false);
    await query(h,[source[1]],'重新查询本批','remaining-token');assert.deepEqual(h.calls.at(-1).body.ids,[source[1].id]);
    h.select(source[1].id);const saving=h.click(/^应用已勾选候选/);assert.deepEqual(h.calls.at(-1).body,{token:'remaining-token',ids:[source[1].id]});
    h.calls.at(-1).resolve(applied([source[1].id]));await saving;h.render();assert.equal(h.closed,0);assert.equal(h.checked(source[1].id),undefined);
  }finally{h.destroy();}
});
test('a missing-author explanation belongs to its paper ID and cannot remain on a same-title paper',async()=>{
  const source=papers(2).map((p,i)=>({...p,title:'Shared author title',doi:i?'10.1000/remaining':''})),h=harness(source);try{
    const pending=h.click('查询资料'),data=response(source);
    data.unresolved_authors=[{paper_id:source[0].id,title:source[0].title}];
    h.calls[0].resolve(data);await pending;h.render();assert.match(h.text,/没有 DOI 或适用来源线索/);
    h.setProps({livePapers:[source[1]]});assert.doesNotMatch(h.text,/没有 DOI 或适用来源线索/);assert.match(h.text,/Shared author title/);
    assert.equal(h.checked(source[0].id),undefined);assert.equal(h.checked(source[1].id),false);
    h.select(source[1].id);const saving=h.click(/^应用已勾选候选/);assert.deepEqual(h.calls.at(-1).body.ids,[source[1].id]);
    h.calls.at(-1).resolve(applied([source[1].id]));await saving;h.render();assert.equal(h.closed,0);
  }finally{h.destroy();}
});
test('changed filter membership does not erase the frozen range while the papers remain in the library',async()=>{
  const source=papers(2),h=harness(source);try{
    await query(h,source);h.select(source[0].id);h.setProps({papers:[],livePapers:source});assert.equal(h.checked(source[0].id),true);assert.match(h.text,/原范围 2 篇/);assert.equal(h.calls.length,1);
  }finally{h.destroy();}
});
test('candidate differences show only missing metadata and leave existing manual fields out of the proposed change',async()=>{
  const paper={...papers(1)[0],authors:['One','Two'],year:'2025',journal:'Manual venue'},h=harness([paper]);try{
    await query(h,[paper]);const article=h.find(node=>node.type==='article');
    assert.match(text(article),/10.1000\/paper-0/);assert.doesNotMatch(text(article),/2026|Example Journal/);
    assert.equal(paper.journal,'Manual venue');assert.equal(paper.year,'2025');
  }finally{h.destroy();}
});
test('late query or apply completion after unmount cannot update a different modal or trigger reload',async()=>{
  const source=papers(1),h=harness(source);const pending=h.click('查询资料');h.destroy();h.calls[0].resolve(response(source));await pending;assert.equal(h.afterUnmount,0);assert.equal(h.reloads,0);
  const other=harness(source);await query(other,source);other.select(source[0].id);const saving=other.click(/^应用已勾选候选/);other.destroy();other.calls.at(-1).resolve(applied([source[0].id]));await saving;assert.equal(other.afterUnmount,0);assert.equal(other.reloads,0);
});
test('exact50 uses one batch and keeps single-author DOI checks while excluding complete/demo records',async()=>{
  const source=papers(50),h=harness(source);try{assert.equal(h.find(node=>node.type==='select'),undefined);assert.equal(h.button('查询下一批'),undefined);await query(h,source);assert.equal(h.calls[0].body.ids.length,50);}finally{h.destroy();}
  const authorOnly={id:'author',title:'Author check',doi:'10.1000/author',year:'2026',journal:'Example',authors:['One']};
  const other=harness([authorOnly,{...authorOnly,id:'complete',authors:['One','Two']},{...authorOnly,id:'demo',demo:true}]);try{await query(other,[authorOnly]);assert.deepEqual(other.calls[0].body.ids,['author']);}finally{other.destroy();}
});


test('a read-only query can be closed while pending and its late response cannot reopen it',async()=>{
 const source=papers(1),h=harness(source);
 const pending=h.click('查询资料');
 assert.equal(h.closed,0);h.click('关闭');assert.equal(h.closed,1);h.destroy();
 h.calls[0].resolve(response(source));await pending;assert.equal(h.afterUnmount,0);assert.equal(h.reloads,0);
});
