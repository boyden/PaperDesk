import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {translationPanelHarness,localSettings,translationJob,deferred} from '../helpers/translation-panel-harness.mjs';
const mutations=h=>h.calls.filter(call=>call.options?.body);
const created=h=>mutations(h).filter(call=>/^\/papers\/[^/]+\/translation-jobs$/.test(call.path));
const readRows=[{id:'saved-result',batch:'saved-task',mode:'translate_page',page:2,source_pages:[2],original:'Original saved text',translated:'Original saved translation',model:'Original source model',target:'en',created:1,completeness_known:1}];

test('local page translation starts with one POST and the current saved revision, without preview or resume',async()=>{
 const h=translationPanelHarness();await h.settle();assert.equal(mutations(h).length,0);assert.equal(h.asked.length,0);assert.equal(h.primary().props.title,undefined,'local action never advertises remote Send');
 assert.match(h.allText(),/synthetic-model/,'the actual model is visible before starting');assert.match(h.allText(),/中文/);
 await h.primary().props.onClick();h.render();assert.deepEqual(created(h),[{path:'/papers/paper-a/translation-jobs',options:{method:'POST',body:JSON.stringify({scope:'page',page:3,expected_revision:'settings-seen'})}}]);assert.equal(mutations(h).length,1);assert.equal(h.asked.length,0);assert.equal(h.button('开始本机翻译'),null);assert.ok(h.find(node=>node.props?.['data-job-status']==='running'));h.unmount();
});

test('local full-text translation uses the selected scope and updated settings revision in the same one-click request',async()=>{
 const h=translationPanelHarness();await h.settle();h.render({settingsOverride:{...localSettings,settings_revision:'latest-revision'}});await h.settle();h.scope().props.onSelect('full');h.render();assert.equal(mutations(h).length,0);await h.primary().props.onClick();h.render();assert.equal(created(h).length,1);assert.deepEqual(JSON.parse(created(h)[0].options.body),{scope:'full',page:3,expected_revision:'latest-revision'});assert.equal(mutations(h).length,1);h.unmount();
});

test('rapid local translate clicks cannot create two jobs while the first start is pending',async()=>{
 const reply=deferred(),h=translationPanelHarness({request:()=>reply.promise});await h.settle();const click=h.primary().props.onClick,work=click(),second=click();h.render();assert.equal(created(h).length,1);assert.equal(h.primary().props.disabled,true);reply.resolve(translationJob());await Promise.all([work,second]);h.render();assert.equal(created(h).length,1);assert.equal(mutations(h).length,1);assert.equal(h.primary().props.disabled,false);h.unmount();
});

test('failed local start retains saved translations and configuration, keeps an inline error through polling, and retries only on click',async()=>{
 let attempts=0;const settings=structuredClone(localSettings),before=structuredClone(settings),rows=structuredClone(readRows);
 const h=translationPanelHarness({settings,props:{rows},request:async()=>{if(++attempts===1)throw Error('合成本机服务503，请重试');return translationJob();}});await h.settle();await h.primary().props.onClick();h.render();assert.equal(created(h).length,1);assert.match(h.allText(),/合成本机服务503，请重试/);assert.equal(h.history().props.rows,rows);assert.deepEqual(rows,readRows);assert.deepEqual(settings,before);assert.equal(h.asked.length,0);
 await h.poll();assert.match(h.allText(),/合成本机服务503，请重试/,'a successful read poll is not a successful start');assert.equal(created(h).length,1);
 const retry=h.button('重试翻译')||h.primary();await retry.props.onClick();h.render();assert.equal(created(h).length,2);assert.deepEqual(created(h)[0],created(h)[1]);assert.equal(h.history().props.rows,rows);assert.doesNotMatch(h.allText(),/合成本机服务503，请重试/);assert.deepEqual(settings,before);assert.equal(mutations(h).length,2);h.unmount();
});

test('a delayed local start cannot put the previous paper task into a newly selected paper',async()=>{
 const reply=deferred(),h=translationPanelHarness({request:()=>reply.promise});await h.settle();const work=h.primary().props.onClick();h.render({pid:'paper-b'});await h.settle();reply.resolve(translationJob({id:'old-paper-task',model:'Old paper model'}));await work;h.render();assert.equal(created(h).length,1);assert.equal(created(h)[0].path,'/papers/paper-a/translation-jobs');assert.equal(h.find(node=>node.props?.['data-job-status']),null);assert.doesNotMatch(h.allText(),/Old paper model/);assert.equal(h.history().props.pid,'paper-b');assert.equal(h.reloads.length,0);h.unmount();
});

test('unmount suppresses delayed start success and failure without changing component state or showing another notification',async()=>{
 for(const outcome of ['success','failure']){
  const reply=deferred(),h=translationPanelHarness({request:()=>reply.promise});await h.settle();const work=h.primary().props.onClick();h.unmount();if(outcome==='success')reply.resolve(translationJob());else reply.reject(Error('合成迟到失败'));await work;assert.equal(h.writes.filter(write=>!write.mounted).length,0);assert.deepEqual(h.notices,[]);assert.equal(h.reloads.length,0);assert.equal(created(h).length,1);
 }
});

test('selection translation keeps its existing single ask path for local and remote providers',async()=>{
 for(const provider of ['ollama','deepseek']){
  const h=translationPanelHarness({settings:{...localSettings,provider},props:{selection:{quote:'Selected scientific text',key:'selection-1'}}});await h.settle();await h.primary().props.onClick();assert.deepEqual(h.asked,[['translate_selection','请翻译所选范围。','Selected scientific text',null,'model']]);assert.equal(mutations(h).length,0);h.unmount();
 }
});

test('remote page and full-text requests stay on the existing ask/preview path and retain the remote Send hint',async()=>{
 for(const scope of ['page','full']){
  const h=translationPanelHarness({settings:{...localSettings,provider:'deepseek',base_url:'https://synthetic.example/v1'}});await h.settle();if(scope==='full'){h.scope().props.onSelect('full');h.render();}assert.match(h.primary().props.title,/远程本页和全文先预览，再点 Send/);await h.primary().props.onClick();assert.deepEqual(h.asked,[[scope==='full'?'translate_full':'translate_page','请翻译所选范围。','',null,'model']]);assert.equal(mutations(h).length,0);h.unmount();
 }
});

test('previous ready, paused and failed tasks resume their same ID without creating a replacement job',async()=>{
 for(const status of ['ready','paused','error']){
  const job=translationJob({id:'existing-'+status,status,completed:1}),h=translationPanelHarness({jobs:{'paper-a':[job]},request:async()=>({...job,status:'running'})});await h.settle();const label=status==='ready'?'开始本机翻译':status==='paused'?'继续翻译':'重试未完成段';assert.ok(h.button(label));await h.button(label).props.onClick();h.render();assert.deepEqual(mutations(h),[{path:'/translation-jobs/'+job.id+'/resume',options:{method:'POST',body:'{}'}}]);assert.equal(created(h).length,0);assert.equal(h.history().props.preferredBatch,job.id);h.unmount();
 }
});


test('a failed initial settings read stays inline and retry reads settings without starting a translation',async()=>{
 let settingsReads=0;const h=translationPanelHarness({props:{settingsOverride:null},read:async path=>{if(path==='/settings'&&++settingsReads===1)throw Error('合成设置读取失败');}});
 await h.settle();assert.match(h.allText(),/合成设置读取失败/);assert.equal(h.primary().props.disabled,true);assert.equal(created(h).length,0);assert.ok(h.button('重试'));await h.button('重试').props.onClick();h.render();assert.equal(settingsReads,2);assert.doesNotMatch(h.allText(),/合成设置读取失败/);assert.equal(h.primary().props.disabled,false);assert.equal(mutations(h).length,0);assert.equal(h.asked.length,0);assert.deepEqual(h.notices,[]);h.unmount();
});

test('a poll begun before local start cannot erase the newly running job when its old list arrives late',async()=>{
 const oldPoll=deferred();let lists=0;const h=translationPanelHarness({read:async path=>{if(path==='/papers/paper-a/translation-jobs'&&++lists===2)return oldPoll.promise;}});await h.settle();const polling=h.poll();await Promise.resolve();await h.primary().props.onClick();h.render();assert.ok(h.find(node=>node.props?.['data-job-status']==='running'));oldPoll.resolve([]);await polling;h.render();assert.ok(h.find(node=>node.props?.['data-job-status']==='running'));assert.equal(created(h).length,1);assert.equal(h.history().props.preferredBatch,'local-task');h.unmount();
});

test('completed jobs distinguish explicitly skipped pages and never infer skipped pages from unknown text status',async()=>{
 for(const hasText of [true,false,undefined,null]){
  const source={page:3,...(hasText===undefined?{}:{has_text:hasText})},job=translationJob({status:'completed',completed:2,source_pages:[source]});
  const h=translationPanelHarness({jobs:{'paper-a':[job]}});await h.settle();const status=h.find(node=>node.props?.className==='job-status'),label=h.text(status);
  if(hasText===false){assert.match(label,/已完成（含跳过页）/);assert.match(h.allText(),/页没有可提取文字，不计为已翻译/);}
  else{assert.match(label,/已完成/);assert.doesNotMatch(label,/含跳过页/);assert.doesNotMatch(h.allText(),/页没有可提取文字，不计为已翻译/,'unknown text availability is not proof that a page was skipped');}
  assert.equal(mutations(h).length,0);h.unmount();
 }
});

test('a stale settings revision refreshes visible model settings after 409 but only a new click starts with the new revision',async()=>{
 let settingsReads=0,attempts=0;const fresh={...localSettings,model:'fresh-visible-model',settings_revision:'fresh-revision'},rows=structuredClone(readRows);
 const h=translationPanelHarness({props:{rows},read:async path=>{if(path==='/settings')return ++settingsReads===1?localSettings:fresh;},request:async()=>{if(++attempts===1){const error=Error('合成设置已变化，请检查后重试');error.status=409;throw error;}return translationJob({model:fresh.model});}});
 await h.settle();await h.primary().props.onClick();await h.settle();assert.equal(created(h).length,1);assert.equal(settingsReads,2);assert.match(h.allText(),/合成设置已变化，请检查后重试/);assert.match(h.allText(),/fresh-visible-model/);assert.equal(h.history().props.rows,rows);assert.deepEqual(h.asked,[]);assert.equal(mutations(h).length,1);
 await h.primary().props.onClick();h.render();assert.equal(created(h).length,2);assert.deepEqual(JSON.parse(created(h)[0].options.body),{scope:'page',page:3,expected_revision:'settings-seen'});assert.deepEqual(JSON.parse(created(h)[1].options.body),{scope:'page',page:3,expected_revision:'fresh-revision'});assert.doesNotMatch(h.allText(),/合成设置已变化，请检查后重试/);assert.equal(h.history().props.rows,rows);assert.deepEqual(h.asked,[]);h.unmount();
});


test('with saved rows, pending and failed starts remain direct panel feedback after the result menu closes; outside retry retains the exact task',async()=>{
 const first=deferred();let attempts=0;const rows=structuredClone(readRows),h=translationPanelHarness({props:{rows},request:()=>++attempts===1?first.promise:Promise.resolve(translationJob())});await h.settle();h.scope().props.onSelect('full');h.render();const work=h.primary().props.onClick();
 const pendingChildren=React.Children.toArray(h.render().props.children);assert.ok(pendingChildren.some(node=>node.type==='p'&&node.props.role==='status'&&h.text(node)==='正在开始…'),'waiting is direct panel feedback outside the history menu');
 first.reject(Error('合成关闭菜单后的本机错误'));await work;const children=React.Children.toArray(h.render().props.children),alert=children.find(node=>node.type==='p'&&node.props.role==='alert');assert.ok(alert);assert.match(h.text(alert),/合成关闭菜单后的本机错误/);assert.match(h.text(alert),/全文 · 中文 · Ollama · synthetic-model/);assert.doesNotMatch(h.text(h.history().props.taskControls),/合成关闭菜单后的本机错误/,'the error is not inside the closed menu controls');
 const retry=h.button('重试翻译');assert.ok(retry);assert.match(h.text(alert),/重试翻译/);await retry.props.onClick();h.render();assert.equal(created(h).length,2);assert.deepEqual(created(h)[0],created(h)[1]);assert.deepEqual(JSON.parse(created(h)[1].options.body),{scope:'full',page:3,expected_revision:'settings-seen'});assert.equal(h.asked.length,0);assert.equal(h.history().props.rows,rows);assert.doesNotMatch(h.allText(),/合成关闭菜单后的本机错误/);h.unmount();
});

test('with saved rows, initial settings failure and its retry live directly in the panel rather than inside the closed result menu',async()=>{
 let reads=0;const rows=structuredClone(readRows),h=translationPanelHarness({props:{rows,settingsOverride:null},read:async path=>{if(path==='/settings'&&++reads===1)throw Error('合成历史译文旁设置失败');}});await h.settle();const children=React.Children.toArray(h.render().props.children),alert=children.find(node=>node.type==='p'&&node.props.role==='alert');assert.ok(alert);assert.match(h.text(alert),/合成历史译文旁设置失败/);assert.match(h.text(alert),/重试/);assert.doesNotMatch(h.text(h.history().props.taskControls),/合成历史译文旁设置失败/);assert.equal(h.history().props.rows,rows);
 await h.button('重试').props.onClick();h.render();assert.equal(reads,2);assert.equal(mutations(h).length,0);assert.equal(h.asked.length,0);assert.doesNotMatch(h.allText(),/合成历史译文旁设置失败/);assert.equal(h.history().props.rows,rows);assert.equal(h.primary().props.disabled,false);h.unmount();
});
