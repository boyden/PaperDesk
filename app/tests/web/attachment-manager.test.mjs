import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {attachmentName,attachmentFileError,sortAttachments,upsertAttachment,attachmentDraftDirty,createAttachmentRenameSaver,ATTACHMENT_MAX_BYTES} from '../../web/src/notes/attachmentModel.js';

const require=createRequire(new URL('../../package.json',import.meta.url)),savedGlobals=new Map(['localStorage','window','document','__attachmentTestApi'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
const listeners=new Map(),documentStub={documentElement:{},body:{},activeElement:null,addEventListener(){},removeEventListener(){}};
const windowStub={innerWidth:320,innerHeight:560,addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn);},removeEventListener(type,fn){listeners.get(type)?.delete(fn);}};
for(const [key,value] of Object.entries({localStorage:{getItem(){return null;}},window:windowStub,document:documentStub}))Object.defineProperty(globalThis,key,{configurable:true,value});
test.after(()=>{for(const [key,descriptor] of savedGlobals)if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];});
const output=await build({entryPoints:[fileURLToPath(new URL('../../web/src/notes/AttachmentManager.jsx',import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent',plugins:[{name:'controlled-api-and-shared-modal-boundary',setup(builder){builder.onResolve({filter:/^(?:\.\.?\/)+shared\/ui$/},()=>({path:'ui',namespace:'attachment-test'}));builder.onLoad({filter:/.*/,namespace:'attachment-test'},()=>({loader:'jsx',contents:"export const api=(...args)=>globalThis.__attachmentTestApi(...args);export const json=(body,method='POST')=>({method,body:JSON.stringify(body)});export function Modal(){return null;}"}));}}]});
function load(react=React){const module={exports:{}};Function('require','module','exports',output.outputFiles[0].text)(name=>name==='react'?react:name==='react-dom'?{createPortal:value=>value}:require(name),module,module.exports);return module.exports.AttachmentManager;}
const AttachmentManager=load();
const base=Object.freeze({id:'aa',paper_id:'paper',name:'old.txt',size:4,created:100});

test('attachment names trim and validate Unicode code points, separators, controls and length',()=>{
  assert.equal(attachmentName('  result.csv  ').name,'result.csv');assert.equal(attachmentName('😀'.repeat(200)).error,'');
  for(const value of ['', '  ','a/b','a\\b','a\u0000b','a\u0085b','a\nb','😀'.repeat(201)])assert.ok(attachmentName(value).error);
  assert.equal(attachmentFileError({size:ATTACHMENT_MAX_BYTES}), '');for(const size of [0,-1,ATTACHMENT_MAX_BYTES+1,NaN])assert.ok(attachmentFileError({size}));
});
test('stable created-desc/id-asc order and confirmed same-ID replacement preserve independent duplicates',()=>{
  const rows=Object.freeze([Object.freeze({...base,id:'bb'}),Object.freeze({...base,id:'cc',created:101})]);
  const saved={...base,name:'new.txt'};assert.deepEqual(upsertAttachment(rows,saved).map(item=>item.id),['cc','aa','bb']);
  assert.equal(sortAttachments(rows)[1].name,'old.txt');assert.equal(rows.length,2);assert.equal(saved.created,100);
});
test('the rename saver submits the trimmed name and original CAS once for concurrent saves',async()=>{
  const saver=createAttachmentRenameSaver(),edit={item:base,draft:'  new.txt  '},calls=[];let finish;
  const first=saver.save({edit,paperId:'paper',patch:(id,body)=>{calls.push({id,body});return new Promise(resolve=>{finish=resolve;});}}),second=saver.save({edit,paperId:'paper',patch(){assert.fail('duplicate PATCH');}});
  assert.equal(first,second);await Promise.resolve();assert.deepEqual(calls,[{id:'aa',body:{name:'new.txt',expected_name:'old.txt'}}]);finish({...base,name:'new.txt'});assert.equal((await first).name,'new.txt');assert.equal(saver.busy,false);assert.equal(base.name,'old.txt');
});
test('unchanged/cancelled drafts write nothing; failed or unconfirmed rename retains its original baseline',async()=>{
  const saver=createAttachmentRenameSaver(),unchanged={item:base,draft:' old.txt '};assert.equal(attachmentDraftDirty(unchanged),false);
  assert.equal(await saver.save({edit:unchanged,paperId:'paper',patch(){assert.fail('unchanged PATCH');}}),base);
  assert.equal(attachmentDraftDirty({item:{...base,name:' old.txt '},draft:' old.txt '}),false);
  const edit=Object.freeze({item:base,draft:'new.txt'});await assert.rejects(saver.save({edit,paperId:'paper',patch:()=>Promise.reject(Error('conflict'))}),/conflict/);
  await assert.rejects(saver.save({edit,paperId:'paper',patch:()=>({...base,id:'other',name:'new.txt'})}),/结果尚未确认/);assert.equal(edit.item.name,'old.txt');assert.equal(edit.draft,'new.txt');assert.equal(saver.busy,false);
});
test('initial SSR exposes a keyboard-accessible file input and makes no writes',()=>{
  const html=renderToStaticMarkup(React.createElement(AttachmentManager,{paperId:'paper'}));assert.match(html,/type="file" multiple="" aria-label="添加附件"/);assert.doesNotMatch(html,/tabindex="-1"|iframe|<script/);
});

function textOf(node){return typeof node==='string'||typeof node==='number'?String(node):!node?'':React.Children.toArray(node.props?.children).map(textOf).join('');}
const walk=node=>!node||typeof node!=='object'?[]:[node,...React.Children.toArray(node.props?.children).flatMap(walk)];
function harness(initial=[{...base}],custom){
  let rows=initial.map(item=>({...item})),cursor=0,dirty=false,node,outstanding=0;const slots=[],pending=[],requests=[],notifications=[],guard={current:null},fakeNodes=new Map();
  const controls={failRead:false,failPatch:false,patchWait:null};
  async function request(path,options={}){
    const method=options.method||'GET';requests.push({path,method,body:options.body});outstanding++;
    try{
      if(custom)return await custom(path,options,{rows,controls});
      if(method==='GET'){if(controls.failRead)throw Error('synthetic GET failed');return rows.map(item=>({...item}));}
      if(method==='PATCH'){
        if(controls.patchWait)await controls.patchWait;
        if(controls.failPatch)throw Error('synthetic PATCH failed');const item=rows.find(item=>item.id===path.split('/').at(-1)),body=JSON.parse(options.body);
        if(!item)throw Error('附件已不存在，请保留草稿后刷新列表');if(item.name!==body.expected_name)throw Error('附件已被其他入口改名，请保留草稿后核对最新名称');
        item.name=body.name;return {...item,duplicate_name:rows.some(other=>other.id!==item.id&&other.name===item.name)};
      }
      if(method==='POST'){const file=options.body.get('file'),item={...base,id:'new',name:file.name,size:file.size,created:101};rows.push(item);return {id:item.id};}
      if(method==='DELETE'){rows=rows.filter(item=>item.id!==path.split('/').at(-1));return {ok:true};}
      assert.fail('unexpected request');
    }finally{outstanding--;}
  }
  Object.defineProperty(globalThis,'__attachmentTestApi',{configurable:true,value:request});
  function state(value){const i=cursor++;if(!slots[i])slots[i]={value:typeof value==='function'?value():value};return [slots[i].value,value=>{const next=typeof value==='function'?value(slots[i].value):value;if(!Object.is(next,slots[i].value)){slots[i].value=next;dirty=true;}}];}
  function effect(fn,deps){const i=cursor++,prior=slots[i];if(!prior||deps.some((value,at)=>!Object.is(value,prior.deps[at]))){const next={deps,cleanup:prior?.cleanup};slots[i]=next;pending.push(()=>{next.cleanup?.();next.cleanup=fn();});}}
  const Component=load({...React,useState:state,useRef(value){const i=cursor++;return slots[i]??(slots[i]={current:value});},useId(){cursor++;return 'attachment-test';},useSyncExternalStore(subscribe,get){cursor++;return get();},useEffect:effect,useLayoutEffect:effect});
  const props={paperId:'paper',notify:value=>notifications.push(value),leaveGuardRef:guard};
  function render(){
    let count=0;do{assert.ok(count++<12,'effect host did not settle');dirty=false;cursor=0;pending.length=0;node=Component(props);
      const nodes=walk(node),menuItems=nodes.filter(value=>value.props?.role==='menuitem').map(value=>{const key=textOf(value);if(!fakeNodes.has(key))fakeNodes.set(key,{menuLabel:key,focus(){documentStub.activeElement=this;}});return fakeNodes.get(key);});
      for(const value of nodes)if(value.props?.ref){const key=value.props['aria-label']||value.props.role||String(value.key);if(!fakeNodes.has(key))fakeNodes.set(key,{focus(){documentStub.activeElement=this;},contains:target=>target===fakeNodes.get(key),getBoundingClientRect:()=>({right:300,top:100,bottom:128,height:76}),querySelectorAll:()=>menuItems});const target=fakeNodes.get(key);target.querySelectorAll=()=>menuItems;if(typeof value.props.ref==='function')value.props.ref(target);else value.props.ref.current=target;}
      for(const fn of pending.splice(0))fn();
    }while(dirty);return node;
  }
  async function flush(){for(let i=0;i<25;i++){render();await new Promise(resolve=>setImmediate(resolve));if(!outstanding&&!dirty){render();return;}}assert.fail('async host did not settle');}
  function find(predicate){return walk(node).find(predicate);}
  function button(label){return find(value=>value.type==='button'&&textOf(value)===label);}
  function call(target,handler='onClick',values={}){assert.ok(target,'missing control');const event={target:{value:''},currentTarget:{},key:'',isComposing:false,defaultPrevented:false,preventDefault(){this.defaultPrevented=true;},stopPropagation(){},...values};const result=target.props[handler](event);render();return result;}
  function openRename(){call(find(value=>value.type==='button'&&value.props['aria-haspopup']==='menu'));call(button('重命名'));}
  function changeName(value){call(find(value=>value.type==='input'&&value.props.id==='attachment-test-name'),'onChange',{target:{value}});}
  function save(){return call(find(value=>value.type==='form'),'onSubmit');}
  function destroy(){for(const slot of slots)slot?.cleanup?.();}
  render();return {render,flush,find,button,call,openRename,changeName,save,destroy,guard,requests,notifications,controls,props,get rows(){return rows;},get node(){return node;}};
}
const writes=h=>h.requests.filter(request=>request.method!=='GET');
test('loaded items show stable names, size/time and native download links without rendering HTML',async t=>{
  const h=harness([{...base,id:'bb'},{...base,id:'aa',name:'<script>.html'}]);t.after(h.destroy);await h.flush();
  const links=walk(h.node).filter(value=>value.type==='a');assert.deepEqual(links.map(link=>link.props.href),['/api/attachments/aa','/api/attachments/bb']);assert.equal(links[0].props.title,'<script>.html');
  assert.equal(walk(h.node).filter(value=>value.type==='time').length,0,'no per-row timestamp');assert.ok(textOf(h.node).includes('4 B'));assert.equal(links[0].props.download,'<script>.html');
  h.call(h.find(value=>value.type==='button'&&value.props['aria-haspopup']==='menu'));assert.equal(walk(h.node).filter(value=>value.type==='time').length,1,'added time in the item menu');
  assert.deepEqual(walk(h.node).filter(value=>value.props?.role==='menuitem').map(textOf),['重命名','下载','删除附件']);assert.equal(writes(h).length,0);
});
test('rename cancellation and Escape write nothing and clear only the attachment draft',async t=>{
  const h=harness();t.after(h.destroy);await h.flush();h.openRename();h.changeName('mine.txt');assert.equal(h.guard.current.dirty,true);
  h.call(h.button('取消'));assert.equal(h.guard.current.dirty,false);assert.equal(writes(h).length,0);
  h.openRename();h.changeName('again.txt');h.call(h.node,'onKeyDown',{key:'Escape'});assert.equal(h.guard.current.dirty,false);assert.equal(writes(h).length,0);assert.equal(h.rows[0].name,'old.txt');
});
test('attachment menu keyboard navigation and IME Escape do not write or open a rename by themselves',async t=>{
  const h=harness();t.after(h.destroy);await h.flush();h.call(h.find(value=>value.type==='button'&&value.props['aria-haspopup']==='menu'),'onKeyDown',{key:'ArrowUp'});assert.equal(documentStub.activeElement.menuLabel,'删除附件');
  let menu=h.find(value=>value.props?.role==='menu');h.call(menu,'onKeyDown',{key:'ArrowDown'});assert.equal(documentStub.activeElement.menuLabel,'重命名');h.call(menu,'onKeyDown',{key:'End'});assert.equal(documentStub.activeElement.menuLabel,'删除附件');
  const event={key:'Escape',isComposing:true,defaultPrevented:false,preventDefault(){this.defaultPrevented=true;},stopImmediatePropagation(){}};for(const fn of [...listeners.get('keydown')])fn(event);h.render();assert.ok(h.find(value=>value.props?.role==='menu'));assert.equal(event.defaultPrevented,false);
  event.isComposing=false;for(const fn of [...listeners.get('keydown')])fn(event);h.render();assert.equal(h.find(value=>value.props?.role==='menu'),undefined);assert.equal(writes(h).length,0);
});
test('Escape from the leave prompt continues editing, and beforeunload guards only an actual draft',async t=>{
  const h=harness();t.after(h.destroy);await h.flush();h.openRename();assert.equal(listeners.get('beforeunload')?.size||0,0);h.changeName('mine.txt');let left=0;h.guard.current.requestLeave(()=>left++);h.render();
  assert.ok(h.find(value=>value.props?.role==='alertdialog'));h.call(h.node,'onKeyDown',{key:'Escape'});assert.equal(h.find(value=>value.props?.role==='alertdialog'),undefined);assert.equal(h.guard.current.dirty,true);assert.equal(left,0);
  const event={returnValue:null,prevented:false,preventDefault(){this.prevented=true;}};for(const fn of [...listeners.get('beforeunload')])fn(event);assert.equal(event.prevented,true);assert.equal(event.returnValue,'');assert.equal(writes(h).length,0);
});
test('invalid rename reports under the input and retains the draft without PATCH',async t=>{
  const h=harness();t.after(h.destroy);await h.flush();h.openRename();h.changeName('bad/name');assert.equal(await h.save(),false);await h.flush();
  assert.ok(textOf(h.node).includes('不能含路径分隔符或控制字符'));assert.equal(h.find(value=>value.type==='input'&&value.props.id).props.value,'bad/name');assert.equal(writes(h).length,0);
});
test('confirmed rename updates the same local item before failed refresh; retry is GET only',async t=>{
  const h=harness();t.after(h.destroy);await h.flush();h.openRename();h.changeName('  new.txt  ');h.controls.failRead=true;
  assert.equal(await h.save(),true);await h.flush();assert.equal(h.guard.current.dirty,false);assert.equal(h.guard.current.busy,false);
  const link=h.find(value=>value.type==='a');assert.equal(link.props.title,'new.txt');assert.equal(link.props.href,'/api/attachments/aa');assert.ok(textOf(h.node).includes('改名已保存，列表刷新失败。'));
  assert.deepEqual(JSON.parse(writes(h)[0].body),{name:'new.txt',expected_name:'old.txt'});assert.equal(writes(h).length,1);
  h.controls.failRead=false;h.call(h.button('重试刷新列表'));await h.flush();assert.equal(writes(h).length,1);assert.equal(h.rows[0].size,4);assert.equal(h.rows[0].created,100);
});
test('concurrent rename preserves the draft and requires explicit adoption of the latest CAS baseline',async t=>{
  const h=harness();t.after(h.destroy);await h.flush();h.openRename();h.changeName('mine.txt');h.rows[0].name='other.txt';assert.equal(await h.save(),false);await h.flush();
  assert.equal(h.find(value=>value.type==='input'&&value.props.id).props.value,'mine.txt');assert.ok(textOf(h.node).includes('other.txt'));assert.equal(h.button('保存').props.disabled,true);assert.equal(writes(h).length,1);
  h.call(h.button('以最新名称继续编辑'));assert.equal(await h.save(),true);await h.flush();assert.deepEqual(JSON.parse(writes(h)[1].body),{name:'mine.txt',expected_name:'other.txt'});assert.equal(h.rows[0].name,'mine.txt');
});
test('external deletion retains a copyable name draft and disables stale saves',async t=>{
  const h=harness();t.after(h.destroy);await h.flush();h.openRename();h.changeName('mine.txt');h.rows.splice(0);assert.equal(await h.save(),false);await h.flush();
  assert.equal(h.find(value=>value.type==='input'&&value.props.id).props.value,'mine.txt');assert.equal(h.button('保存').props.disabled,true);assert.ok(textOf(h.node).includes('附件已不存在'));assert.equal(h.guard.current.dirty,true);
});
test('leave guard continue/discard/save actions protect the draft and only explicit save writes',async t=>{
  const h=harness();t.after(h.destroy);await h.flush();h.openRename();h.changeName('mine.txt');let left=0;
  assert.equal(h.guard.current.requestLeave(()=>left++),false);h.render();assert.equal(left,0);h.call(h.button('继续编辑'));assert.equal(h.guard.current.dirty,true);assert.equal(left,0);
  h.guard.current.requestLeave(()=>left++);h.render();h.call(h.button('放弃修改'));assert.equal(left,1);assert.equal(writes(h).length,0);
  h.openRename();h.changeName('saved.txt');h.guard.current.requestLeave(()=>left++);h.render();await h.call(h.button('保存并离开'));await h.flush();assert.equal(left,2);assert.equal(writes(h).length,1);assert.equal(h.rows[0].name,'saved.txt');
});
test('a failed save-and-leave stays on the draft and does not execute the pending navigation',async t=>{
  const h=harness();t.after(h.destroy);await h.flush();h.openRename();h.changeName('mine.txt');let left=0;h.guard.current.requestLeave(()=>left++);h.render();h.controls.failPatch=true;
  await h.call(h.button('保存并离开'));await h.flush();assert.equal(left,0);assert.equal(h.guard.current.dirty,true);assert.equal(h.find(value=>value.type==='input'&&value.props.id).props.value,'mine.txt');assert.ok(h.button('继续编辑'));
});
test('pending rename blocks duplicate save and guarded navigation; the original CAS commits once',async t=>{
  const h=harness();t.after(h.destroy);await h.flush();h.openRename();h.changeName('mine.txt');let finish,left=0;h.controls.patchWait=new Promise(resolve=>{finish=resolve;});
  const pending=h.save();await Promise.resolve();h.render();assert.equal(h.guard.current.busy,true);assert.equal(await h.save(),false);assert.equal(h.guard.current.requestLeave(()=>left++),false);
  assert.equal(writes(h).length,1);assert.equal(left,0);finish();assert.equal(await pending,true);await h.flush();assert.equal(writes(h).length,1);
});
test('same-name rename preserves separate attachments and gives an explicit no-overwrite notice',async t=>{
  const h=harness([{...base},{...base,id:'bb',name:'same.txt'}]);t.after(h.destroy);await h.flush();h.openRename();h.changeName('same.txt');await h.save();await h.flush();assert.equal(h.rows.length,2);assert.ok(h.notifications.some(value=>value.includes('同名附件均保留')));assert.equal(h.rows[0].id,'aa');
});
test('upload rejects invalid sizes before POST, then uses multipart and retries only list GET after confirmation',async t=>{
  const h=harness();t.after(h.destroy);await h.flush();const input=()=>h.find(value=>value.type==='input'&&value.props.type==='file');
  for(const size of [0,ATTACHMENT_MAX_BYTES+1]){await h.call(input(),'onChange',{currentTarget:{files:[{size}],value:'file'}});await h.flush();assert.equal(writes(h).length,0);}
  h.controls.failRead=true;const element={files:[new File(['data'],'new.txt')],value:'file'};await h.call(input(),'onChange',{currentTarget:element});await h.flush();assert.equal(element.value,'');assert.equal(writes(h).length,1);assert.ok(writes(h)[0].body instanceof FormData);assert.ok(textOf(h.node).includes('附件已添加，列表刷新失败。'));
  h.controls.failRead=false;h.call(h.button('重试刷新列表'));await h.flush();assert.equal(writes(h).length,1);assert.equal(h.rows.length,2);
});
test('delete requires confirmation and cancellation writes nothing; failed refresh cannot repeat DELETE',async t=>{
  const h=harness();t.after(h.destroy);await h.flush();h.call(h.find(value=>value.type==='button'&&value.props['aria-haspopup']==='menu'));h.call(h.button('删除附件'));h.call(h.button('取消'));assert.equal(writes(h).length,0);
  h.call(h.find(value=>value.type==='button'&&value.props['aria-haspopup']==='menu'));h.call(h.button('删除附件'));h.controls.failRead=true;await h.call(h.button('确认删除'));await h.flush();assert.equal(writes(h).length,1);assert.equal(writes(h)[0].method,'DELETE');assert.equal(h.find(value=>value.type==='a'),undefined);assert.ok(textOf(h.node).includes('附件已删除，列表刷新失败。'));
  h.controls.failRead=false;h.call(h.button('重试刷新列表'));await h.flush();assert.equal(writes(h).length,1);
});

test('several files upload one by one; a failed one stays with its reason and retries without repeating saved ones',async t=>{
  let fail=new Set(['b.txt']);
  const h=harness([],async(path,options,{rows})=>{
    const method=options.method||'GET';if(method==='GET')return rows.map(item=>({...item}));
    const file=options.body.get('file');if(fail.has(file.name))throw Error('synthetic disk full');
    const item={...base,id:'id-'+file.name,name:file.name,size:file.size,created:100+rows.length};rows.push(item);return {id:item.id};
  });t.after(h.destroy);await h.flush();
  const input=h.find(value=>value.type==='input'&&value.props.type==='file');assert.equal(input.props.multiple,true);
  const element={files:[new File(['a'],'a.txt'),new File(['b'],'b.txt'),new File(['c'],'c.txt'),{name:'huge.bin',size:ATTACHMENT_MAX_BYTES+1}],value:'x'};
  await h.call(input,'onChange',{currentTarget:element});await h.flush();
  assert.deepEqual(writes(h).map(w=>w.body.get('file').name),['a.txt','b.txt','c.txt'],'oversize never sent; order kept');
  assert.deepEqual(h.rows.map(r=>r.name).sort(),['a.txt','c.txt']);
  let text=textOf(h.node);assert.ok(text.includes('synthetic disk full'));assert.ok(text.includes('附件需为 1 字节至 30 MB'));
  assert.equal(walk(h.node).filter(value=>value.type==='button'&&textOf(value)==='重试').length,1,'only the retryable failure offers retry');
  fail=new Set();await h.call(h.button('重试'));await h.flush();
  assert.deepEqual(writes(h).map(w=>w.body.get('file').name),['a.txt','b.txt','c.txt','b.txt']);assert.deepEqual(h.rows.map(r=>r.name).sort(),['a.txt','b.txt','c.txt']);
  assert.ok(!textOf(h.node).includes('synthetic disk full'));
  h.call(h.find(value=>value.type==='button'&&String(value.props['aria-label']).startsWith('移除这条记录')));assert.ok(!textOf(h.node).includes('30 MB'));assert.equal(writes(h).length,4);
});
test('dropping files adds them; a dropped folder is reported and nothing else is written',async t=>{
  const h=harness([]);t.after(h.destroy);await h.flush();
  const section=h.find(value=>value.type==='section');const file=new File(['x'],'drop.txt');
  const transfer=(items)=>({types:['Files'],items,files:[]});
  h.call(section,'onDragEnter',{dataTransfer:transfer([])});assert.ok(h.find(value=>value.type==='section').props.className.includes('is-dropping'));
  await h.call(h.find(value=>value.type==='section'),'onDrop',{dataTransfer:transfer([{kind:'file',webkitGetAsEntry:()=>({isDirectory:true,name:'dir'}),getAsFile:()=>null},{kind:'file',webkitGetAsEntry:()=>({isDirectory:false}),getAsFile:()=>file}])});await h.flush();
  assert.ok(!h.find(value=>value.type==='section').props.className.includes('is-dropping'));
  assert.deepEqual(writes(h).map(w=>w.body.get('file').name),['drop.txt']);assert.ok(h.notifications.some(n=>n.includes('文件夹不能作为附件')));
  await h.call(h.find(value=>value.type==='section'),'onDrop',{dataTransfer:{types:['text/plain'],items:[],files:[]}});await h.flush();assert.equal(writes(h).length,1,'non-file drags are ignored');
});
