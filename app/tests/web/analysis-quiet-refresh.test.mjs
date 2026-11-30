import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createAnalysisLoader,pollAnalysis} from '../../web/src/reader/analysisLoader.js';
const source=readFileSync(new URL('../../web/src/reader/ReaderPage.jsx',import.meta.url),'utf8');
const require=createRequire(new URL('../../package.json',import.meta.url));
const output=await build({stdin:{contents:"export {AnalysisStatus,AnalysisWaitHint} from './reader/AnalysisStatus.jsx';export {FigureCatalog} from './reader/FigureCatalog.jsx';export {setLanguage} from './shared/i18n.js';",resolveDir:fileURLToPath(new URL('../../web/src/',import.meta.url))},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
const module={exports:{}};Function('require','module','exports',output.outputFiles[0].text)(require,module,module.exports);
const {AnalysisStatus,AnalysisWaitHint,FigureCatalog,setLanguage}=module.exports;
const render=(component,props)=>renderToStaticMarkup(React.createElement(component,props));
const noop=()=>{},tick=()=>new Promise(resolve=>setImmediate(resolve));
const figure={id:'real-source-figure',kind:'image',page:3,rect:[.1,.2,.4,.3],caption:'Figure 7. Preserved actual crop',source:'vector'};
const base={pid:'synthetic-paper',figures:[figure],onFigure:noop,onLocate:noop,onPin:noop,onCapture:noop,reload:noop,notify:noop};
function handlerHarness(request){
  const start=source.indexOf('  const fetchAnalysis='),end=source.indexOf('  const [analysisWaitState',start);
  assert.ok(start>0&&end>start,'use the actual reader handlers and loader wiring');
  const state={figures:[],figuresLoaded:false,figuresLoading:true,refs:{items:[]},analysisState:{},notices:[],requests:[]};
  const setter=key=>value=>{state[key]=typeof value==='function'?value(state[key]):value;};
  const env={api:async(url,options)=>{state.requests.push({url,options});if(url.endsWith('/prioritize'))return {};return request(url,options);},pollAnalysis:options=>pollAnalysis({...options,sleep:async()=>{}}),p:{id:'test-paper'},analysis:{current:null},figuresGeneration:{current:0},referencesGeneration:{current:0},setAnalysisState:setter('analysisState'),setFiguresLoading:setter('figuresLoading'),setFigures:setter('figures'),setFiguresLoaded:setter('figuresLoaded'),setRefs:setter('refs'),createAnalysisLoader,json:body=>({method:'POST',body}),notify:value=>state.notices.push(value)};
  const handlers=Function(...Object.keys(env),source.slice(start,end)+'\nreturn {loadFigures,loadReferences,retryAnalysis,refreshFigures,loader:analysis.current};')(...Object.values(env));
  return {...handlers,state};
}
const http503=()=>Object.assign(new Error('Localized request failure (503)'),{status:503,rawMessage:'请求失败 (503)'});

test('ordinary figure refresh keeps identical rendered content and layout; first analysis keeps real progress',()=>{
  setLanguage('zh');
  const initial=render(FigureCatalog,base);
  for(const analysis of [null,{status:'loading'},{status:'queued'},{status:'running',done:2,total:10}]){
    assert.equal(render(FigureCatalog,{...base,loading:true,analysis}),initial);
  }
  const first=render(FigureCatalog,{...base,figures:[],loading:true,analysis:{status:'running',done:2,total:10}});
  assert.match(first,/正在识别图表与表格/);assert.match(first,/2\/10/);
  assert.doesNotMatch(first,/尚未识别出图表/);
});

test('reference progress hides only with content; real failure remains one object alert in both languages',()=>{
  for(const language of ['zh','en']){
    setLanguage(language);
    assert.equal(render(AnalysisStatus,{state:{status:'running',done:1,total:3},hasContent:true,running:'working'}),'');
    assert.match(render(AnalysisStatus,{state:{status:'running',done:1,total:3},hasContent:false,running:'working'}),/1\/3/);
    const failed=render(AnalysisStatus,{state:{status:'failed',error:'请求失败 (503)',retryable:true,retrying:true},hasContent:true,running:'working'});
    assert.equal((failed.match(/role="alert"/g)||[]).length,1);assert.match(failed,/503/);assert.match(failed,/disabled=""/);
    assert.match(failed,language==='zh'?/请求失败/:/Request failed/);
  }
  setLanguage('zh');
});

test('a contextual failure replaces its duplicate sidebar notice without changing real error or figures',()=>{
  const failed={status:'failed',error:'请求失败 (503)',retryable:true};
  const html=render(FigureCatalog,{...base,analysis:failed,analysisNoticeHidden:true})+render(AnalysisWaitHint,{state:{...failed,kind:'figures',context:{type:'figure',label:'7'}},onRetry:noop,onCancel:noop});
  assert.equal((html.match(/role="alert"/g)||[]).length,1);assert.match(html,/503/);assert.match(html,/Preserved actual crop/);
  assert.doesNotMatch(html,/尚未识别出图表/);
  const sidebar=render(FigureCatalog,{...base,analysis:failed});assert.match(sidebar,/role="alert"/);
});

for(const kind of ['figures','references'])test(`actual ReaderPage ${kind}: refresh 503 preserves content; Retry performs GET and replaces it`,async()=>{
  let calls=0,release;
  const old={status:'complete',items:kind==='figures'?[figure]:[{id:'r1',raw:'Original reference',title:'Original title'}]};
  const replacement={status:'complete',items:kind==='figures'?[{...figure,caption:'Figure 8. Refreshed'}]:[{id:'r2',raw:'Refreshed reference',title:'Refreshed title'}]};
  const h=handlerHarness(async()=>{calls++;if(calls===1)return old;if(calls===2)throw http503();return new Promise(resolve=>release=resolve);});
  await h.loader.ensure(kind);
  const before=kind==='figures'?h.state.figures:h.state.refs;
  await assert.rejects(h.loader.ensure(kind,{refresh:true}),/503/);
  assert.equal(kind==='figures'?h.state.figures:h.state.refs,before);
  assert.deepEqual(h.state.analysisState[kind],{status:'failed',error:'请求失败 (503)',retryable:true});
  assert.deepEqual(h.state.notices,[],'only the object owns this error');
  const retry=h.retryAnalysis(kind);await tick();
  assert.equal(calls,3,'Retry must bypass the previous successful cache');
  assert.equal(h.state.analysisState[kind].retrying,true);assert.equal(kind==='figures'?h.state.figures:h.state.refs,before);
  const sharing=h.loader.ensure(kind,{refresh:true});await tick();assert.equal(calls,3);
  release(replacement);await retry;await sharing;
  assert.deepEqual(kind==='figures'?h.state.figures:h.state.refs,kind==='figures'?replacement.items:replacement);
  assert.equal(h.state.analysisState[kind],null);assert.deepEqual(h.state.notices,[]);
  assert.equal(h.state.requests.filter(item=>item.url===`/papers/test-paper/${kind}`).length,3);
});

test('actual first analysis records loading and server progress; terminal failure retains server retry rule',async()=>{
  let release,calls=0;const h=handlerHarness(async()=>{calls++;if(calls===1)return new Promise(resolve=>release=resolve);return {status:'failed',error:'原始 PDF 无法解析',retryable:false};});
  const request=h.loader.ensure('references');await tick();
  assert.equal(h.state.analysisState.references.status,'loading');assert.equal(h.loader.isLoaded('references'),false);
  release({status:'running',done:2,total:5});await assert.rejects(request,/原始 PDF 无法解析/);
  assert.deepEqual(h.state.analysisState.references,{status:'failed',error:'原始 PDF 无法解析',retryable:false});assert.equal(calls,2);
  assert.deepEqual(h.state.refs,{items:[]});assert.deepEqual(h.state.notices,[]);
});

test('actual figure post-write refresh preserves confirmed operation success while the catalog owns refresh error',async()=>{
  let calls=0;const h=handlerHarness(async()=>{calls++;if(calls===1)return {status:'complete',items:[figure]};throw http503();});
  await h.loader.ensure('figures');await h.refreshFigures();
  assert.equal(calls,2);assert.equal(h.state.analysisState.figures.status,'failed');assert.deepEqual(h.state.figures,[figure]);
  assert.deepEqual(h.state.notices,[]);
  assert.match(source,/reload=\{refreshFigures\}/);
  assert.match(source,/onSaved=\{async\(\)=>\{await refreshFigures\(\);setFigureEdit\(null\)/);
});

test('leaving during an actual reader request does not replace the old object or publish a late error',async()=>{
  let release;const h=handlerHarness(async()=>new Promise(resolve=>release=resolve));
  const request=h.loader.ensure('figures');await tick();h.loader.destroy();release({status:'complete',items:[figure]});await request;
  assert.deepEqual(h.state.figures,[]);assert.equal(h.state.figuresLoaded,false);assert.equal(h.state.analysisState.figures.status,'loading');assert.deepEqual(h.state.notices,[]);
});

const catalogSource=readFileSync(new URL('../../web/src/reader/FigureCatalog.jsx',import.meta.url),'utf8');
function catalogActions(h,{writeError}={}){
  const start=catalogSource.indexOf('  async function restore(ids)'),end=catalogSource.indexOf('  return <div className="figure-catalog"',start);
  assert.ok(start>0&&end>start);
  const state={busy:false,deleting:{id:figure.id},hidden:[figure],notices:[],writes:[]};
  const env={setBusy:value=>state.busy=value,setDeleting:value=>state.deleting=value,setHidden:fn=>state.hidden=fn(state.hidden),api:async(url,options)=>{state.writes.push({url,options});if(writeError)throw writeError;return {};},pid:'synthetic-paper',json:body=>({method:'POST',body}),reload:h.refreshFigures,notify:value=>state.notices.push(value),tr:value=>value};
  return {...Function(...Object.keys(env),catalogSource.slice(start,end)+'\nreturn {restore,remove};')(...Object.values(env)),state};
}
for(const action of ['restore','remove'])test(`actual catalog ${action}: confirmed write plus failed refresh closes action without a false write error`,async()=>{
  let reads=0;const h=handlerHarness(async()=>{reads++;if(reads===1)return {status:'complete',items:[figure]};throw http503();});
  await h.loader.ensure('figures');
  const a=catalogActions(h);await a[action](action==='restore'?[figure.id]:{...figure,manual:true});
  assert.equal(a.state.writes.length,1);assert.equal(reads,2);assert.equal(a.state.busy,false);
  assert.deepEqual(a.state.notices,[action==='restore'?'已恢复所选图表':'已删除手动图表']);
  assert.equal(h.state.analysisState.figures.status,'failed');assert.deepEqual(h.state.figures,[figure]);
  if(action==='restore')assert.deepEqual(a.state.hidden,[]);else assert.equal(a.state.deleting,null);
});
for(const action of ['restore','remove'])test(`actual catalog ${action}: write failure retains the current operation and does not perform refresh`,async()=>{
  let reads=0;const h=handlerHarness(async()=>{reads++;return {status:'complete',items:[figure]};});
  const a=catalogActions(h,{writeError:new Error('write rejected')});
  await a[action](action==='restore'?[figure.id]:figure);
  assert.equal(reads,0);assert.equal(a.state.busy,false);assert.deepEqual(a.state.notices,['write rejected']);
  assert.deepEqual(a.state.hidden,[figure]);assert.deepEqual(a.state.deleting,{id:figure.id});
});

test('actual catalog editor success callback closes after confirmed write even if analysis refresh fails',async()=>{
  let reads=0;const h=handlerHarness(async()=>{reads++;throw http503();});
  const match=catalogSource.match(/onSaved=\{(async\(\)=>\{await reload\(\);setEdit\(null\);notify\(tr\("图表已保存"\)\);\})\}/);
  assert.ok(match,'execute the actual FigureRegionEditor callback, not a restated handler');
  let edit={id:figure.id};const notices=[];
  const saved=Function('reload','setEdit','notify','tr','return ('+match[1]+');')(h.refreshFigures,value=>edit=value,value=>notices.push(value),value=>value);
  await saved();assert.equal(reads,1);assert.equal(edit,null);assert.deepEqual(notices,['图表已保存']);
  assert.equal(h.state.analysisState.figures.status,'failed');
});

test('actual outer figure editor success callback returns to its catalog while keeping its refresh error',async()=>{
  const h=handlerHarness(async()=>{throw http503();});
  const match=source.match(/onSaved=\{(async\(\)=>\{await refreshFigures\(\);setFigureEdit\(null\);changeTab\('figures'\);setSide\(true\);\})\}/);
  assert.ok(match);let edit={id:figure.id},tab='details',side=false;
  const saved=Function('refreshFigures','setFigureEdit','changeTab','setSide','return ('+match[1]+');')(h.refreshFigures,value=>edit=value,value=>tab=value,value=>side=value);
  await saved();assert.equal(edit,null);assert.equal(tab,'figures');assert.equal(side,true);assert.equal(h.state.analysisState.figures.status,'failed');
});
