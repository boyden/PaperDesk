import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

// Exercise the actual page and report handlers/effect cleanup. Only React hook
// scheduling and the same-origin request boundary are controlled, not save logic.
const require=createRequire(new URL('../../package.json',import.meta.url));
const key='__paperdeskDataSettingsRecovery',previous=globalThis[key];
globalThis[key]={React,api:()=>assert.fail('unexpected request')};
test.after(()=>{if(previous===undefined)delete globalThis[key];else globalThis[key]=previous;});
const built=await build({stdin:{contents:"export {DataSettings} from './settings/DataSettings';export {RestoreBackup} from './settings/RestoreBackup';export {DownloadLink} from './shared/DownloadLink';",resolveDir:fileURLToPath(new URL('../../web/src',import.meta.url)),loader:'jsx'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent',plugins:[{name:'controlled-lifecycle',setup(builder){
  builder.onResolve({filter:/^react$/},()=>({path:'react',namespace:'controlled'}));
  builder.onResolve({filter:/^(?:\.\.?\/)+shared\/ui$/},()=>({path:'ui',namespace:'controlled'}));
  builder.onLoad({filter:/.*/,namespace:'controlled'},args=>({loader:'js',contents:args.path==='react'?`const R=globalThis.${key}.React;export default R;export const {Children,cloneElement,createElement}=R;export const useState=(...a)=>globalThis.${key}.hooks.state(...a),useRef=(...a)=>globalThis.${key}.hooks.ref(...a),useEffect=(...a)=>globalThis.${key}.hooks.effect(...a),useReducer=(...a)=>globalThis.${key}.hooks.reducer(...a),useSyncExternalStore=(s,g)=>g();`:`export const api=(...a)=>globalThis.${key}.api(...a);`}));
}}]});
const module={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(require,module,module.exports);
const {DataSettings,RestoreBackup,DownloadLink}=module.exports;
function lifecycle(Component,props={}){
  const slots=[],effects=[];let cursor=0,queued=[],destroyed=false,lateWrites=0;
  const hooks={
    state(initial){const i=cursor++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return [slots[i],value=>{if(destroyed)lateWrites++;slots[i]=typeof value==='function'?value(slots[i]):value;}];},
    ref(initial){const i=cursor++;return slots[i]??=({current:initial});},
    effect(setup,deps){const i=cursor++,old=effects[i];if(!old||!deps||deps.some((value,n)=>!Object.is(value,old.deps?.[n])))queued.push(()=>{old?.cleanup?.();effects[i]={deps,cleanup:setup()};});},
    reducer(reducer,initial){const [value,setValue]=hooks.state(initial);return [value,action=>setValue(old=>reducer(old,action))];},
  };
  return {render(){cursor=0;globalThis[key].hooks=hooks;const tree=Component(props);for(const run of queued.splice(0))run();return tree;},destroy(){if(destroyed)return;destroyed=true;for(const effect of effects)effect?.cleanup?.();},lateWrites:()=>lateWrites};
}
function nodes(tree,predicate){if(!tree||typeof tree!=='object')return [];if(Array.isArray(tree))return tree.flatMap(node=>nodes(node,predicate));return [...(predicate(tree)?[tree]:[]),...nodes(tree.props?.children,predicate)];}
function text(tree){if(tree===null||tree===undefined||typeof tree==='boolean')return '';if(Array.isArray(tree))return tree.map(text).join('');return typeof tree==='object'?text(tree.props?.children):String(tree);}
const button=(tree,name)=>{const found=nodes(tree,node=>node.type==='button'&&text(node)===name);assert.equal(found.length,1,`one ${name} button`);return found[0];};
const path=tree=>nodes(tree,node=>node.type==='code'&&node.props.className==='data-path').map(text);
const alerts=tree=>nodes(tree,node=>node.props?.role==='alert').map(text);
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const settle=async()=>{for(let n=0;n<16;n++)await Promise.resolve();};
const props={notify(){assert.fail('directory read errors must stay on the directory object');},reload(){assert.fail('read retry cannot reload the library');},MigrationReport:()=>null};
function transport(handler){const calls=[];globalThis[key].api=(route,options={})=>{assert.equal(options.method??'GET','GET','directory/report recovery must not mutate settings or apply a restore');calls.push(route);return handler(route,calls);};return calls;}

test('directory503 stays actionable after notification dismissal; Retry gets the real path with no page reload',async t=>{
  let fail=true;const calls=transport(route=>{assert.equal(route,'/settings');return fail?Promise.reject(Error('Synthetic settings503')):Promise.resolve({data_dir:'/isolated/actual-data'});});
  const h=lifecycle(DataSettings,props);t.after(()=>h.destroy());
  let tree=h.render();assert.deepEqual(path(tree),[]);assert.ok(nodes(tree,node=>node.props?.role==='status').length);
  await settle();tree=h.render();assert.deepEqual(alerts(tree),['Synthetic settings503 重试']);assert.deepEqual(path(tree),[]);
  tree=h.render();assert.deepEqual(alerts(tree),['Synthetic settings503 重试'],'a later render/closed notification cannot remove the object failure');
  fail=false;await button(tree,'重试').props.onClick();await settle();tree=h.render();
  assert.deepEqual(path(tree),['/isolated/actual-data']);assert.deepEqual(alerts(tree),[]);assert.deepEqual(calls,['/settings','/settings']);
  assert.equal(nodes(tree,node=>node.type===DownloadLink&&node.props.href==='/api/backup').length,1,'backup action stays available');
  assert.equal(nodes(tree,node=>node.type===RestoreBackup).length,1,'restore retains its existing component');
});

test('rapid repeated Retry is singleflight while its real request is pending',async t=>{
  const pending=deferred();let count=0;const calls=transport(()=>++count===1?Promise.reject(Error('offline')):pending.promise);
  const h=lifecycle(DataSettings,props);t.after(()=>h.destroy());h.render();await settle();const retry=button(h.render(),'重试');
  const first=retry.props.onClick();const second=retry.props.onClick();assert.equal(calls.length,2,'one initial read plus one retry');
  let tree=h.render();assert.equal(nodes(tree,node=>node.type==='button'&&text(node)==='重试').length,0);assert.ok(nodes(tree,node=>node.props?.role==='status').length);
  pending.resolve({data_dir:'/isolated/latest'});await Promise.all([first,second]);await settle();assert.deepEqual(path(h.render()),['/isolated/latest']);
});

test('leaving isolates late success and rejection; reopening loads the current directory independently',async t=>{
  const first=deferred(),second=deferred();let count=0;transport(()=>++count===1?first.promise:second.promise);
  const old=lifecycle(DataSettings,props),next=lifecycle(DataSettings,props);t.after(()=>{old.destroy();next.destroy();});old.render();old.destroy();next.render();
  second.resolve({data_dir:'/current/data'});await settle();assert.deepEqual(path(next.render()),['/current/data']);
  first.resolve({data_dir:'/stale/data'});await settle();assert.equal(old.lateWrites(),0);assert.deepEqual(path(next.render()),['/current/data']);
  const late=deferred();transport(()=>late.promise);const abandoned=lifecycle(DataSettings,props);abandoned.render();abandoned.destroy();late.reject(Error('late failure'));await settle();assert.equal(abandoned.lateWrites(),0);
});

test('empty or malformed directory responses are failures rather than a ready blank field',async t=>{
  for(const result of [null,{}, {data_dir:''}, {data_dir:'   '}, {data_dir:null}]){
    transport(()=>Promise.resolve(result));const h=lifecycle(DataSettings,props);t.after(()=>h.destroy());h.render();await settle();
    const tree=h.render();assert.deepEqual(path(tree),[]);assert.ok(alerts(tree).some(message=>message.includes('读取失败，请重试')));button(tree,'重试');h.destroy();
  }
});

test('directory and restore-report503 recover independently; one Retry does not apply or reload the other object',async t=>{
  let directoryFailure=true,reportFailure=true;
  const calls=transport(route=>{
    if(route==='/settings')return directoryFailure?Promise.reject(Error('settings503')):Promise.resolve({data_dir:'/isolated/recovered'});
    assert.equal(route,'/restore/reports');return reportFailure?Promise.reject(Error('reports503')):Promise.resolve({reports:[],folder:'/isolated/reports'});
  });
  const directory=lifecycle(DataSettings,props),report=lifecycle(RestoreBackup,props);t.after(()=>{directory.destroy();report.destroy();});
  directory.render();report.render();await settle();let dt=directory.render(),rt=report.render();assert.ok(alerts(dt).some(message=>message.includes('settings503')));assert.ok(alerts(rt).some(message=>message.includes('reports503')));
  directoryFailure=false;await button(dt,'重试').props.onClick();await settle();dt=directory.render();rt=report.render();assert.deepEqual(path(dt),['/isolated/recovered']);assert.ok(alerts(rt).some(message=>message.includes('reports503')));assert.equal(calls.filter(route=>route==='/restore/reports').length,1);
  reportFailure=false;await button(rt,'重试').props.onClick();await settle();rt=report.render();assert.deepEqual(alerts(rt),[]);assert.deepEqual(path(directory.render()),['/isolated/recovered']);assert.deepEqual(calls,['/settings','/restore/reports','/settings','/restore/reports']);
});


test('original A01 single fault: healthy reports do not hide or recover a directory503',async t=>{
  let failure=true;
  const calls=transport(route=>{
    if(route==='/settings')return failure?Promise.reject(Error('directory only503')):Promise.resolve({data_dir:'/isolated/single-fault-recovered'});
    assert.equal(route,'/restore/reports');return Promise.resolve({reports:[],folder:'/isolated/reports'});
  });
  const directory=lifecycle(DataSettings,props),report=lifecycle(RestoreBackup,props);t.after(()=>{directory.destroy();report.destroy();});
  directory.render();report.render();await settle();let dt=directory.render(),rt=report.render();
  assert.ok(alerts(dt).some(message=>message.includes('directory only503')));assert.deepEqual(alerts(rt),[]);assert.deepEqual(path(dt),[]);
  failure=false;await button(dt,'重试').props.onClick();await settle();dt=directory.render();
  assert.deepEqual(path(dt),['/isolated/single-fault-recovered']);assert.deepEqual(calls,['/settings','/restore/reports','/settings']);
});
