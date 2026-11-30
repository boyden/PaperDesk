import test from 'node:test';
import assert from 'node:assert/strict';
import {translationPanelHarness,translationJob,deferred} from '../helpers/translation-panel-harness.mjs';

const mutations=h=>h.calls.filter(call=>call.options?.body);
const stored=[{id:'result-a',batch:'local-task',mode:'translate_page',page:3,source_pages:[3],original:'Original source',translated:'Already finished translation',source_provider:'original-provider',model:'original-model',target:'zh',created:1,completeness_known:1}];
const running=extra=>translationJob({completed:1,total:3,units:[{id:'unit-a',status:'completed'},{id:'unit-b',status:'running'},{id:'unit-c',status:'pending'}],...extra});
const directPanel=h=>h.find(node=>node.type==='section'&&node.props.className==='local-translation-jobs');

test('one stop click posts immediately, without a confirmation, and keeps completed results visible on the same task',async()=>{
  const job=running(),rows=structuredClone(stored),before=structuredClone(rows),h=translationPanelHarness({jobs:{'paper-a':[job]},props:{rows},request:async()=>({...job,status:'cancelled',units:job.units.map(unit=>({...unit,status:unit.status==='running'?'pending':unit.status}))})});
  await h.settle();const stop=h.button('停止');assert.ok(stop);assert.equal(h.find(node=>node.props?.role==='alertdialog'),null);
  await stop.props.onClick();h.render();assert.deepEqual(mutations(h),[{path:'/translation-jobs/local-task/cancel',options:{method:'POST',body:'{}'}}]);
  assert.equal(h.find(node=>node.props?.role==='alertdialog'),null);assert.equal(h.button('确认取消'),null);assert.equal(h.button('继续任务'),null);
  assert.ok(directPanel(h));assert.equal(h.find(node=>node.type==='details'&&node.props.className==='translation-task-details'),null);
  assert.equal(h.find(node=>node.props?.['data-job-status']==='cancelled')?.props['data-job-status'],'cancelled');
  assert.match(h.text(directPanel(h)),/已停止/);assert.match(h.text(directPanel(h)),/1 \/ 3/);assert.match(h.allText(),/已发送的段落可能继续执行。/);
  assert.ok(h.button('查看已完成译文'));assert.equal(h.history().props.rows,rows);assert.deepEqual(rows,before);assert.deepEqual(h.asked,[]);assert.deepEqual(h.notices,[]);h.unmount();
});

test('pending stop is an inline busy action; rapid stop, pause and translate cannot issue another mutation',async()=>{
  const reply=deferred(),job=running(),h=translationPanelHarness({jobs:{'paper-a':[job]},request:()=>reply.promise});await h.settle();
  const stop=h.button('停止').props.onClick,pause=h.button('暂停任务').props.onClick,translate=h.primary().props.onClick;
  const first=stop(),second=stop(),paused=pause(),started=translate();h.render();
  assert.equal(mutations(h).length,1);assert.equal(h.button('正在停止…').props.disabled,true);assert.equal(h.button('暂停任务').props.disabled,true);assert.equal(h.primary().props.disabled,true);
  assert.match(h.text(directPanel(h)),/正在停止…/);assert.doesNotMatch(h.text(directPanel(h)),/页；完成的段落会自动出现在下方/);
  reply.resolve({...job,status:'cancelled'});await Promise.all([first,second,paused,started]);h.render();assert.equal(mutations(h).length,1);assert.match(h.allText(),/已停止/);h.unmount();
});

test('stop503 stays on its object through successful polling; only explicit Retry sends the same cancel again',async()=>{
  let attempts=0;const job=running(),rows=structuredClone(stored),jobs={'paper-a':[job]},h=translationPanelHarness({jobs,props:{rows},request:async()=>{if(++attempts===1)throw Error('Synthetic stop503; keep results');jobs['paper-a']=[{...job,status:'cancelled'}];return jobs['paper-a'][0];}});await h.settle();
  await h.button('停止').props.onClick();h.render();assert.match(h.allText(),/Synthetic stop503/);assert.ok(h.button('重试'));assert.deepEqual(h.notices,[]);assert.equal(h.history().props.rows,rows);
  await h.poll();assert.match(h.allText(),/Synthetic stop503/);assert.equal(mutations(h).length,1);assert.equal(h.history().props.rows,rows);
  await h.button('重试').props.onClick();h.render();assert.equal(mutations(h).length,2);assert.deepEqual(mutations(h)[0],mutations(h)[1]);assert.doesNotMatch(h.allText(),/Synthetic stop503/);
  assert.match(h.text(directPanel(h)),/已停止/);assert.equal(h.history().props.rows,rows);assert.equal(h.asked.length,0);h.unmount();
});

test('a lost stop acknowledgement is reconciled only when the same task is read as terminal, with no resend',async()=>{
  const job=running(),jobs={'paper-a':[job]},h=translationPanelHarness({jobs,request:async()=>{jobs['paper-a']=[{...job,status:'cancelled'}];throw Error('Lost stop acknowledgement');}});await h.settle();
  await h.button('停止').props.onClick();h.render();assert.match(h.allText(),/Lost stop acknowledgement/);assert.ok(h.button('重试'));
  await h.poll();assert.match(h.text(directPanel(h)),/已停止/);assert.doesNotMatch(h.allText(),/Lost stop acknowledgement/);assert.equal(h.button('重试'),null);assert.equal(mutations(h).length,1);h.unmount();
});

test('a poll begun before stop cannot revive the stopped task with its stale running response',async()=>{
  const stale=deferred(),job=running();let reads=0;
  const h=translationPanelHarness({jobs:{'paper-a':[job]},read:async path=>path==='/papers/paper-a/translation-jobs'&&++reads===2?stale.promise:undefined,request:async()=>({...job,status:'cancelled'})});await h.settle();
  const polling=h.poll();await Promise.resolve();await h.button('停止').props.onClick();h.render();assert.match(h.text(directPanel(h)),/已停止/);
  stale.resolve([job]);await polling;assert.match(h.text(directPanel(h)),/已停止/);assert.equal(h.button('停止'),null);assert.equal(mutations(h).length,1);h.unmount();
});

test('restored stopped jobs remain directly visible, with no in-flight tutorial invented on reopen',async()=>{
  const job=running({status:'cancelled',units:[{id:'a',status:'completed'},{id:'b',status:'pending'}]}),h=translationPanelHarness({jobs:{'paper-a':[job]},props:{rows:stored}});await h.settle();
  assert.ok(directPanel(h));assert.equal(h.find(node=>node.props.className==='translation-task-details'),null);assert.match(h.text(directPanel(h)),/已停止/);
  assert.doesNotMatch(h.allText(),/已发送的段落可能继续执行/);assert.equal(h.button('停止'),null);assert.ok(h.button('查看已完成译文'));assert.equal(mutations(h).length,0);h.unmount();
});

test('stopping a waiting task does not claim there was an in-flight call, and pause remains its separate action',async()=>{
  const job=running({status:'ready',units:[{status:'pending'}]}),h=translationPanelHarness({jobs:{'paper-a':[job]},request:async()=>({...job,status:'cancelled'})});await h.settle();await h.button('停止').props.onClick();h.render();assert.doesNotMatch(h.allText(),/已发送的段落可能继续执行/);h.unmount();
  const active=running(),p=translationPanelHarness({jobs:{'paper-a':[active]},request:async()=>({...active,status:'pausing'})});await p.settle();await p.button('暂停任务').props.onClick();p.render();assert.deepEqual(mutations(p),[{path:'/translation-jobs/local-task/pause',options:{method:'POST',body:'{}'}}]);assert.match(p.allText(),/本段完成后暂停/);assert.ok(p.button('停止'));p.unmount();
});

test('an old stop reply or finally cannot update another paper or unlock its pending stop',async()=>{
  for(const oldFails of [false,true]){
    const a=running({id:'task-a'}),b=running({id:'task-b'}),old=deferred(),current=deferred();
    const h=translationPanelHarness({jobs:{'paper-a':[a],'paper-b':[b]},request:path=>path.includes('task-a')?old.promise:current.promise});await h.settle();
    const oldWork=h.button('停止').props.onClick();h.render({pid:'paper-b',rows:[]});await h.settle();
    assert.ok(h.button('停止'));const reloads=h.reloads.length,newWork=h.button('停止').props.onClick();h.render();assert.equal(h.button('正在停止…').props.disabled,true);
    oldFails?old.reject(Error('Old paper failure')):old.resolve({...a,status:'cancelled'});await oldWork;h.render();
    assert.equal(h.button('正在停止…').props.disabled,true);assert.doesNotMatch(h.allText(),/Old paper failure/);assert.equal(h.history().props.pid,'paper-b');assert.deepEqual(h.notices,[]);assert.equal(h.reloads.length,reloads);
    current.resolve({...b,status:'cancelled'});await newWork;h.render();assert.equal(mutations(h).length,2);assert.match(h.allText(),/已停止/);assert.equal(h.reloads.length,reloads+1);h.unmount();
  }
});

test('returning to the same paper does not accept the prior mount generation stop reply',async()=>{
  const reply=deferred(),a=running({id:'old-task'}),h=translationPanelHarness({jobs:{'paper-a':[a]},request:()=>reply.promise});await h.settle();
  const oldWork=h.button('停止').props.onClick();h.render({pid:'paper-b'});await h.settle();h.render({pid:'paper-a'});await h.settle();
  const reloads=h.reloads.length;reply.resolve({...a,status:'cancelled'});await oldWork;h.render();assert.ok(h.button('停止'));assert.equal(h.find(node=>node.props?.['data-job-status']==='cancelled'),null);assert.equal(h.reloads.length,reloads);h.unmount();
});

test('an unmounted pending stop success or failure performs no state write, refresh or notification',async()=>{
  for(const fails of [false,true]){
    const reply=deferred(),job=running(),h=translationPanelHarness({jobs:{'paper-a':[job]},request:()=>reply.promise});await h.settle();const work=h.button('停止').props.onClick();h.unmount();const writes=h.writes.length,reloads=h.reloads.length;
    fails?reply.reject(Error('Unmounted stop failure')):reply.resolve({...job,status:'cancelled'});await work;
    assert.equal(h.writes.length,writes);assert.equal(h.reloads.length,reloads);assert.deepEqual(h.notices,[]);
  }
});

test('remote stop uses the same direct action and retains source descriptors from the original task',async()=>{
  const remote=running({id:'remote-task',execution:'remote'}),h=translationPanelHarness({remoteJobs:{'paper-a':[remote]},request:async()=>({...remote,status:'cancelled',source_pages:[3],unknown_units:[2]})});await h.settle();
  await h.button('停止').props.onClick();h.render();assert.deepEqual(mutations(h),[{path:'/remote-translations/remote-task/cancel',options:{method:'POST',body:'{}'}}]);
  assert.equal(h.calls.some(call=>call.path==='/remote-translations/remote-task'),false);assert.match(h.text(directPanel(h)),/已停止/);assert.match(h.allText(),/存在结果未知的在途段落/);assert.equal(h.asked.length,0);h.unmount();
});
