import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

// Real api()/apiErrorMessage()/locale modules; only hook scheduling, child
// surfaces, timers and fetch are controlled. Failure objects are produced by
// actual HTTP response handling, not pretranslated test exceptions.
const require=createRequire(new URL('../../package.json',import.meta.url));
const key='__paperdeskTranslationErrorLocale',previous=globalThis[key];
const oldStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),oldFetch=globalThis.fetch;
const storage=new Map();Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,String(value))}});
globalThis[key]={React};
test.after(()=>{globalThis.fetch=oldFetch;if(oldStorage)Object.defineProperty(globalThis,'localStorage',oldStorage);else delete globalThis.localStorage;if(previous===undefined)delete globalThis[key];else globalThis[key]=previous;});
const built=await build({stdin:{contents:"export {TranslationPanel} from './translation/TranslationPanel';export {api} from './shared/ui';export {apiErrorMessage} from './shared/apiErrorMessage';export {setLanguage,getLanguage} from './shared/i18n';",resolveDir:fileURLToPath(new URL('../../web/src',import.meta.url)),loader:'jsx'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent',plugins:[{name:'locale-panel-boundaries',setup(builder){
  builder.onResolve({filter:/^react$/},()=>({path:'react',namespace:'controlled'}));
  builder.onResolve({filter:/^\.\/(TranslationHistory|CompactMenu)$/},args=>({path:args.path.slice(2),namespace:'controlled'}));
  builder.onLoad({filter:/.*/,namespace:'controlled'},args=>({loader:'js',contents:args.path==='react'?`const R=globalThis.${key}.React;export default R;export const {Children,cloneElement,createElement}=R;export const useState=(...a)=>globalThis.${key}.hooks.state(...a),useRef=(...a)=>globalThis.${key}.hooks.ref(...a),useEffect=(...a)=>globalThis.${key}.hooks.effect(...a),useLayoutEffect=useEffect,useSyncExternalStore=(s,g)=>g();`:`export const ${args.path}=()=>null;`}));
}}]});
const local={exports:{}},intervals=new Map();let intervalId=0;
Function('require','module','exports','setInterval','clearInterval',built.outputFiles[0].text)(require,local,local.exports,fn=>{const id=++intervalId;intervals.set(id,fn);return id;},id=>intervals.delete(id));
const {TranslationPanel,api,apiErrorMessage,setLanguage}=local.exports;
const settings={provider:'ollama',base_url:'http://127.0.0.1:11434/v1',model:'Original custom 模型',settings_revision:'revision-seen',translation_provider:'model',translation_target:'de',model_services:{ollama:{name:'Ollama'}},translation_engines:{model:{name:'AI',available:true}}};
const rows=[{id:'result-a',batch:'original-result',mode:'translate_page',page:3,source_pages:[3],original:'Untouched source 原文',translated:'Untouched result 译文',source_provider:'original-provider',model:'saved-model',target:'de',created:1,completeness_known:1}];
const job=extra=>({id:'local-task',status:'running',completed:1,total:3,source_pages:[{page:3,has_text:true}],characters:100,model:'Original custom 模型',target:'de',endpoint:'http://127.0.0.1:11434/v1',created:1,units:[],...extra});
function response(status,body){return {ok:status<300,status,json:async()=>structuredClone(body)};}
function transport(handler){const calls=[];globalThis.fetch=async(url,options={})=>{assert.match(url,/^\/api\//);const path=url.slice(4);calls.push({path,options:structuredClone(options)});const controlled=await handler?.(path,options,calls);if(controlled)return controlled;if(path==='/settings')return response(200,settings);if(path.endsWith('/translation-jobs')&&!options.body)return response(200,[]);if(path.endsWith('/remote-translations'))return response(200,[]);assert.fail('unhandled route '+path);};return calls;}
function harness({settingsOverride=settings,storedRows=rows}={}){
  const slots=[],effects=[];let cursor=0,queued=[],tree,disposed=false;
  const notices=[],props={pid:'paper-a',page:3,rows:storedRows,settingsOverride,notify:value=>notices.push(value),reload:async()=>{},ask:()=>assert.fail('locale changes must never execute translation')};
  const hooks={state(initial){const i=cursor++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return [slots[i],value=>{assert.equal(disposed,false,'no late state write');slots[i]=typeof value==='function'?value(slots[i]):value;}];},ref(initial){const i=cursor++;return slots[i]??=({current:initial});},effect(setup,deps){const i=cursor++,old=effects[i];if(!old||!deps||deps.some((value,n)=>!Object.is(value,old.deps?.[n])))queued.push(()=>{old?.cleanup?.();effects[i]={deps,cleanup:setup()};});}};
  const childNodes=node=>[...React.Children.toArray(node?.props?.children),...(node?.type?.name==='TranslationHistory'?[node.props.taskControls,node.props.serviceControl]:[])];
  const text=node=>typeof node==='string'||typeof node==='number'?String(node):childNodes(node).map(text).join('');
  const find=predicate=>{const walk=node=>{if(!node||typeof node!=='object')return null;if(predicate(node))return node;for(const child of childNodes(node)){const found=walk(child);if(found)return found;}return null;};return walk(tree);};
  const h={render(){cursor=0;globalThis[key].hooks=hooks;tree=TranslationPanel(props);for(const run of queued.splice(0))run();return tree;},async settle(){for(let n=0;n<30;n++){await Promise.resolve();h.render();}},find,text,allText:()=>text(tree),button:name=>find(node=>node.type==='button'&&text(node)===name),history:()=>find(node=>node.type?.name==='TranslationHistory'),menu:cls=>find(node=>node.type?.name==='CompactMenu'&&node.props.className===cls),notices,unmount(){for(const effect of effects)effect?.cleanup?.();disposed=true;}};
  h.render();return h;
}
const posts=calls=>calls.filter(call=>call.options.method==='POST');
const revisionError='模型设置已变化，请核对当前设置后重新开始翻译';
const revisionEnglish='Model settings changed. Review the current settings and start translation again.';

test('API errors retain canonical raw text while message keeps the original immediate locale behavior',async()=>{
  const calls=transport(()=>response(409,{detail:revisionError}));setLanguage('en');
  const error=await api('/synthetic').then(()=>assert.fail('request must fail'),error=>error);
  assert.equal(error.message,revisionEnglish);assert.equal(error.rawMessage,revisionError);assert.equal(error.status,409);
  setLanguage('zh');assert.equal(apiErrorMessage(error),revisionError);setLanguage('en');assert.equal(apiErrorMessage(error),revisionEnglish);assert.equal(calls.length,1);
  const opaque={message:'用户原文',fields:['标题']};assert.equal(apiErrorMessage(opaque),opaque);
});

for(const initial of ['zh','en'])test(`the same ${initial}-created start409 follows both locale changes without losing scope/model/results or resending`,async t=>{
  setLanguage(initial);const before=structuredClone(rows);
  const calls=transport((path,options)=>options.method==='POST'?response(409,{detail:revisionError}):undefined);
  const h=harness();t.after(()=>h.unmount());await h.settle();h.menu('translate-scope').props.onSelect('full');h.render();
  await h.find(node=>node.type==='button'&&node.props.className==='btn primary').props.onClick();await h.settle();
  assert.match(h.allText(),initial==='zh'?new RegExp(revisionError):new RegExp(revisionEnglish));assert.equal(posts(calls).length,1);
  assert.deepEqual(JSON.parse(posts(calls)[0].options.body),{scope:'full',page:3,expected_revision:'revision-seen'});
  const requestCount=calls.length;
  for(const language of initial==='zh'?['en','zh']:['zh','en']){
    setLanguage(language);h.render();assert.ok(h.allText().includes(language==='zh'?revisionError:revisionEnglish));
    assert.equal(h.menu('translate-scope').props.selected,'full');assert.match(h.allText(),/Original custom 模型/);
    assert.equal(h.history().props.rows,rows);assert.deepEqual(rows,before);assert.equal(calls.length,requestCount,'changing locale creates no GET or POST');
  }
  assert.deepEqual(h.notices,[]);assert.equal(posts(calls).length,1);
});

test('settings read error and numeric polling error are dynamically localized without clearing either object',async t=>{
  setLanguage('zh');const calls=transport(path=>path==='/settings'?response(409,{detail:revisionError}):path.endsWith('/translation-jobs')?response(503,{}):undefined);
  const h=harness({settingsOverride:null});t.after(()=>h.unmount());await h.settle();assert.ok(h.allText().includes(revisionError));assert.ok(h.allText().includes('请求失败 (503)'));
  const count=calls.length;setLanguage('en');h.render();assert.ok(h.allText().includes(revisionEnglish));assert.ok(h.allText().includes('Request failed (503)'));
  setLanguage('zh');h.render();assert.ok(h.allText().includes(revisionError));assert.ok(h.allText().includes('请求失败 (503)'));assert.equal(calls.length,count);assert.equal(posts(calls).length,0);assert.equal(h.history().props.rows,rows);
});

test('a stop failure follows the locale but preserves the same F07 Retry and stopped-task target',async t=>{
  setLanguage('zh');let stopping=0;const running=job();
  const calls=transport((path,options)=>path.endsWith('/translation-jobs')&&!options.body?response(200,[running]):options.method==='POST'?(++stopping===1?response(404,{detail:'翻译任务不存在'}):response(200,{...running,status:'cancelled'})):undefined);
  const h=harness();t.after(()=>h.unmount());await h.settle();await h.button('停止').props.onClick();h.render();assert.ok(h.allText().includes('翻译任务不存在'));
  const count=calls.length;setLanguage('en');h.render();assert.ok(h.allText().includes('The translation task does not exist.'));assert.equal(calls.length,count);assert.equal(posts(calls).length,1);assert.ok(h.button('Retry'));
  await h.button('Retry').props.onClick();h.render();assert.equal(posts(calls).length,2);assert.equal(posts(calls)[0].path,'/translation-jobs/local-task/cancel');assert.equal(posts(calls)[1].path,posts(calls)[0].path);assert.equal(h.find(node=>node.props?.['data-job-status']==='cancelled')?.props['data-job-status'],'cancelled');assert.equal(h.history().props.rows,rows);
});

test('missing, empty or non-JSON HTTP details retain a dynamic numeric fallback',async()=>{
  for(const body of [null,{}, {detail:''},'invalid-json']){
    setLanguage('en');const calls=transport(()=>body==='invalid-json'?{ok:false,status:502,json:async()=>{throw Error('invalid JSON');}}:response(502,body));
    const error=await api('/synthetic-http').then(()=>assert.fail('request must fail'),reason=>reason);
    assert.equal(error.status,502);assert.equal(error.rawMessage,'请求失败 (502)');assert.equal(error.message,'Request failed (502)');
    setLanguage('zh');assert.equal(apiErrorMessage(error),'请求失败 (502)');assert.equal(calls.length,1);
  }
});

test('unknown provider diagnostics and custom names remain verbatim across locale changes',async t=>{
  const diagnostic='Provider quota failed: remaining=0 · 用户内容 不应翻译';setLanguage('en');const calls=transport((path,options)=>options.method==='POST'?response(429,{detail:diagnostic}):undefined);
  const h=harness();t.after(()=>h.unmount());await h.settle();await h.find(node=>node.type==='button'&&node.props.className==='btn primary').props.onClick();await h.settle();const count=calls.length;
  for(const language of ['zh','en']){setLanguage(language);h.render();assert.ok(h.allText().includes(diagnostic));assert.match(h.allText(),/Original custom 模型/);assert.equal(calls.length,count);}
});
