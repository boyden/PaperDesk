// Execute the reader's actual send handlers with isolated state and mocked HTTP. This covers the binding between
// draft attachments, failed messages, explicit sends and the public request protocol, without a model or real PDF.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const built=await build({stdin:{contents:`export * from './reader/aiPendingAsk.js';export {runAskedQuestion} from './shared/requestPreviewActions.js';`,resolveDir:fileURLToPath(new URL('../../web/src/',import.meta.url)),loader:'js'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',logLevel:'silent'});
const mod={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(createRequire(import.meta.url),mod,mod.exports);
const {pendingAsk,clearSentDraft,planFailure,askFailure,plannedState,runAskedQuestion}=mod.exports;

const page=readFileSync(new URL('../../web/src/reader/ReaderPage.jsx',import.meta.url),'utf8');
const handlers=page.slice(page.indexOf('  async function ask('),page.indexOf('  // HOF-20261122-024 (PD-AI-001 回答流式'));
const edit=page.slice(page.indexOf('  function editPending('),page.indexOf('  // Enter sends,'));
const image={id:'figure-1',page:2,rect:[.1,.2,.6,.3]};

function reader(extra={}){
  const state={question:'Explain this evidence',aiSelection:'',aiSelectionPage:1,aiSelectionSegments:[],aiFigure:null,
    aiBusy:false,asking:{current:false},pendingAsks:[],messages:[],selection:null,page:1,p:{id:'synthetic-paper'},
    currentAiModel:{available:true},aiModels:[],modelChoice:null,webSearch:false,scopePrompt:null,
    localStorage:{},calls:[],notices:[],preview:null,followAnswer:{current:false},readerRef:{current:null},...extra};
  for(const name of ['Question','AiSelection','AiSelectionPage','AiSelectionSegments','AiFigure','AiBusy','PendingAsks','ScopePrompt']){
    const field=name[0].toLowerCase()+name.slice(1);
    state['set'+name]=value=>{state[field]=typeof value==='function'?value(state[field]):value;};
  }
  Object.assign(state,{
    setDismissedTranslation(){},setSide(){},changeTab(){},scrollAiTo(){},requestAnimationFrame:fn=>fn(),
    readIncludeHistory:()=>true,getLanguage:()=> 'zh',modelChoiceField:()=>({model_choice:{provider:'openai',model:'vision-test',effort:'medium'}}),
    webSearchState:(_model,{figure})=>({available:!figure}),webSearchField:(enabled,cap)=>enabled&&cap.available?{web:true}:{},
    tr:text=>text,notify:text=>state.notices.push(text),pendingAsk,clearSentDraft,planFailure,askFailure,plannedState,runAskedQuestion,
    newRunId:()=> 'run-synthetic-01',followRun:()=>({stop(){},streamed:()=>false}),showChats:async()=>[],
    overCapacityLine:()=> 'Cannot fit the supplied source',openSelectionCard(){},
    runPreview:async value=>{state.preview=value;},setRequestPreview:value=>{state.preview=value;},
    api:async(path,request)=>{
      state.calls.push({path,body:structuredClone(request)});
      if(path==='/ai/preview'){
        if(state.planError)throw state.planError;
        if(state.onPlan)await state.onPlan(state);
        return state.plan||{engine:'ai',direct:true,token:'planned-token',has_image:!!request.figure};
      }
      if(path==='/ai/run'){
        if(state.runError)throw state.runError;
        return {content:'Synthetic answer'};
      }
      return {engine:'translation',remote:true,token:'translation-token'};
    },json:value=>value,
  });
  // The production handlers remain the code under test; the environment only replaces hooks and HTTP adapters.
  const actions=Function('state','with(state){'+handlers+edit+';return {ask,editPending};}')(state);
  return {...actions,state};
}

test('attached crop and original page are sent once, immediately shown and cleared without a review dialog',async()=>{
  const {ask,state}=reader({aiFigure:image});
  await ask();
  assert.deepEqual(state.calls.map(c=>c.path),['/ai/preview','/ai/run']);
  assert.deepEqual(state.calls[0].body.figure,image);
  assert.equal(state.calls[0].body.page,2);
  assert.deepEqual(state.calls[1].body,{token:'planned-token',action:'ask',run_id:'run-synthetic-01'});
  assert.equal(state.preview,null);assert.equal(state.question,'');assert.equal(state.aiFigure,null);
  assert.deepEqual(state.pendingAsks[0].body.figure,image);
});

test('preset and deep-reading questions explicitly exclude a residual image, and use the full-text web preference',async()=>{
  const {ask,state}=reader({aiFigure:image,webSearch:true});
  await ask('chat','What is the research question?','',null,null,null,null,null);
  assert.equal(state.calls[0].body.figure,null);assert.equal(state.calls[0].body.web,true);
  assert.equal(state.aiFigure,image,'unrelated draft attachment remains available for its own question');
  assert.equal(state.question,'Explain this evidence','the separately typed draft is preserved');
  assert.equal(state.preview,null);
});

test('failed retry keeps the original crop, source, and range even after draft changes',async()=>{
  const first=reader({aiFigure:structuredClone(image),runError:Object.assign(new Error('Synthetic timeout'),{status:504})});
  await first.ask();
  const failed=first.state.pendingAsks[0];assert.equal(failed.status,'uncertain');
  const second=reader({aiFigure:{...image,page:3},question:'A newer draft'});
  failed.body.scope={kind:'pages',from:2,to:2};
  await second.ask('chat',failed.question,failed.selection,null,null,failed.body.scope,failed);
  assert.deepEqual(second.state.calls[0].body.figure,image);
  assert.deepEqual(second.state.calls[0].body.scope,failed.body.scope);
  assert.equal(second.state.calls[0].body.page,2);
  assert.equal(second.state.question,'A newer draft');assert.equal(second.state.aiFigure.page,3);
});

test('selection source and geometry survive a later selection; its saved snapshot cannot be mutated by the draft',async()=>{
  const segment={page:2,quote:'Original selected evidence',rects:[[.1,.2,.3,.04]]};
  const {ask,state}=reader({aiSelection:segment.quote,aiSelectionPage:2,aiSelectionSegments:[segment],
    selection:{quote:'A different native selection',page:3,segments:[]},planError:new Error('Synthetic settings failure')});
  await ask();
  assert.equal(state.calls[0].body.page,2);assert.deepEqual(state.calls[0].body.segments,[segment]);
  segment.rects[0][0]=.9;
  assert.equal(state.pendingAsks[0].body.segments[0].rects[0][0],.1);
  assert.equal(state.pendingAsks[0].status,'failed');assert.equal(state.calls.length,1);
});

test('editing a failed image question restores its attachment, but never overwrites a new draft or attachment',()=>{
  const item=pendingAsk({question:'Failed crop question',body:{page:2,figure:image,segments:[]}});
  const empty=reader({question:'',pendingAsks:[item]});empty.editPending(item);
  assert.deepEqual(empty.state.aiFigure,image);assert.equal(empty.state.question,item.question);
  assert.equal(empty.state.pendingAsks.length,0);
  for(const draft of [{question:'New question'},{question:'',aiFigure:{...image,page:3}},{question:'',aiSelection:'New source'}]){
    const busy=reader({...draft,pendingAsks:[item]});busy.editPending(item);
    assert.equal(busy.state.pendingAsks.length,1);assert.equal(busy.state.notices.length,1);
  }
});

test('a crop over capacity stays a crop failure, rather than offering a text-only page range',async()=>{
  const {ask,state}=reader({aiFigure:image,plan:{engine:'ai',direct:true,token:null,has_image:true}});
  await ask();assert.equal(state.scopePrompt,null);assert.equal(state.calls.length,1);
  assert.deepEqual(state.pendingAsks[0].body.figure,image);assert.equal(state.pendingAsks[0].status,'failed');
});

test('planning rejects no-config and concurrent sends; newer drafts and model choice are isolated from the submitted snapshot',async()=>{
  for(const extra of [{question:''},{aiBusy:true},{currentAiModel:{available:false,reason:'Not configured'}}]){
    const r=reader({...extra,aiFigure:image});await r.ask();assert.equal(r.state.calls.length,0);
  }
  let release;const ready=new Promise(resolve=>{release=resolve;});
  const r=reader({aiFigure:image,onPlan:async state=>{state.question='Newer draft';state.aiFigure={...image,page:3};await ready;}});
  const running=r.ask();await r.ask();assert.equal(r.state.calls.length,1,'second click during planning sends nothing');
  release();await running;
  assert.equal(r.state.calls.length,2);assert.equal(r.state.question,'Newer draft');assert.equal(r.state.aiFigure.page,3);
  assert.deepEqual(r.state.calls[0].body.model_choice,{provider:'openai',model:'vision-test',effort:'medium'});
});

test('remote page translation still prepares its reviewed dialog and never executes as ask',async()=>{
  const r=reader();await r.ask('translate_page','Translate this page','');
  assert.deepEqual(r.state.calls.map(c=>c.path),['/translation/preview']);
  assert.equal(r.state.preview.engine,'translation');assert.equal(r.state.preview.remote,true);
});
