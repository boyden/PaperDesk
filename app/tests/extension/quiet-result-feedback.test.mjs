// PD-EXT-002 / PM061: normal results use their existing state row; problems and choices remain actionable.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';

const labelsUrl = new URL('../../extension/lib/labels.js', import.meta.url).href;
const modelUrl = new URL('../../extension/lib/popup-model.js', import.meta.url).href;
const tasksUrl = new URL('../../extension/lib/tasks.js', import.meta.url).href;

for (const language of ['zh-CN', 'en-US']) {
  test(`${language}: a confirmed identical-PDF result says Same file without changing its task/source protocol`, () => {
    const result = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', `
      globalThis.chrome = {i18n: {getUILanguage: () => ${JSON.stringify(language)}}};
      const {statusText,reasonText} = await import(${JSON.stringify(labelsUrl)});
      const {rowView} = await import(${JSON.stringify(modelUrl)});
      const T = await import(${JSON.stringify(tasksUrl)});
      const paper={id:'a'.repeat(32),title:'A',revision:'r1',has_pdf:true};
      let task=T.createTask({url:'https://journal.example/a.pdf',pageUrl:'https://journal.example/article/a',source:'page',filename:'a.pdf'}, {id:'original-request',now:1});
      task=T.move(T.move(T.save(task,['folder-a'],2),'fetching',{},3),'importing',{},4);
      const waiting=T.settle(task,{status:'pending',pending:{kind:'same_title',same_file:true,papers:[paper]}},5);
      const confirmed=T.resolved(waiting,{status:'replaced',paper},'replace',6);
      const ordinary=T.resolved(T.settle(task,{status:'pending',pending:{kind:'same_title',papers:[paper]}},5),{status:'replaced',paper},'replace',6);
      const kept=T.resolved(waiting,{status:'discarded'},'keep',6);
      const before=JSON.stringify(confirmed);
      const output={label:statusText(confirmed),reason:reasonText(confirmed),opens:rowView(confirmed).opens,
        unknown:statusText({...confirmed,presence:'unknown'}),different:statusText(ordinary),
        untrusted:['true',1,false,null].map(identical=>statusText({...ordinary,identical})),
        active:statusText({...confirmed,status:'fetching',update:{of:paper.id}}),
        checked:statusText({...confirmed,status:'existing',update:{of:paper.id}}),kept:statusText(kept),
        protocol:{status:confirmed.status,identical:confirmed.identical,id:confirmed.id,paperId:confirmed.paper.id,pageUrl:confirmed.pageUrl,url:confirmed.url,folders:confirmed.folders},
        unchanged:before===JSON.stringify(confirmed)};
      console.log(JSON.stringify(output));
    `], {encoding:'utf8'}));
    const en=language.startsWith('en');
    assert.equal(result.label,en?'Same file':'文件相同');
    assert.equal(result.reason,'');assert.equal(result.opens,true);
    assert.equal(result.unknown,en?'Can’t confirm':'无法确认','unknown remains more important than a past identical result');
    assert.equal(result.different,en?'PDF replaced':'已替换 PDF');
    assert.deepEqual(result.untrusted,Array(4).fill(result.different),'only the reliable literal true result is projected as identical');
    assert.equal(result.active,en?'Checking for update':'正在检查更新');
    assert.equal(result.checked,result.label,'the existing update-check same-file meaning is unchanged');
    assert.equal(result.kept,en?'Not imported':'未导入');
    assert.deepEqual(result.protocol,{status:'replaced',identical:true,id:'original-request',paperId:'a'.repeat(32),pageUrl:'https://journal.example/article/a',url:'https://journal.example/a.pdf',folders:['folder-a']});
    assert.equal(result.unchanged,true);
  });
  test(`${language}: normal results stay quiet; uncertainty, errors and replacement decisions stay usable`, () => {
    const result = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', `
      globalThis.chrome = {i18n: {getUILanguage: () => ${JSON.stringify(language)}}};
      const {reasonText, statusText, pendingText} = await import(${JSON.stringify(labelsUrl)});
      const {rowView} = await import(${JSON.stringify(modelUrl)});
      const base = {id:'unchanged-request', url:'https://journal.example/a.pdf', pageUrl:'https://journal.example/a',
        status:'existing', paper:{id:'a'.repeat(32), title:'A'}, folders:['folder-a'], completedAt:123};
      const results = [
        {...base, status:'kept'},
        {...base, updateNote:'kept'},
        {...base, status:'replaced', identical:true},
        {...base, status:'imported'},
        {...base, status:'attached'},
      ];
      const before = JSON.stringify(results);
      const rows = results.map(task => ({state:statusText(task), reason:reasonText(task), view:rowView(task)}));
      const unknown = {...base, updateNote:'kept', presence:'unknown'};
      const failed = {...base, status:'failed', reason:'forbidden', detail:'403', redirectHost:'cdn.example'};
      const pending = {...base, status:'pending', pending:{kind:'same_title', papers:[{id:'a'.repeat(32),title:'A',has_pdf:true}]}};
      const output = {rows, unchanged:before===JSON.stringify(results),
        unknown:{state:statusText(unknown), reason:reasonText(unknown), actions:rowView(unknown).actions},
        failed:{reason:reasonText(failed), plain:reasonText({...failed,redirectHost:''}), actions:rowView(failed).actions},
        decision:pendingText(pending), deleted:reasonText({...base,status:'deleted'})};
      console.log(JSON.stringify(output));
    `], {encoding:'utf8'}));
    assert.equal(result.unchanged, true, 'presenting the result must not change task, source, paper ID or retention metadata');
    assert.ok(result.rows.every(row => row.state && !row.reason), 'normal settled results have one existing state, no guarantee paragraph');
    assert.ok(result.rows.slice(1).every(row => row.view.opens), 'completed results still open the same library paper');
    assert.deepEqual(result.unknown.actions, ['verify'], 'uncertain presence remains a result-check action');
    assert.ok(result.unknown.reason);
    assert.match(result.failed.reason, /403/);
    assert.equal(result.failed.reason, result.failed.plain, 'redirect implementation details are not appended to the real error');
    assert.deepEqual(result.failed.actions, ['retry']);
    assert.ok(result.decision.heading && result.decision.detail, 'actual replacement consequence stays visible before the choice');
    assert.ok(result.deleted, 're-importing a deleted paper still explains the real content boundary');
    if (language.startsWith('en')) {
      assert.doesNotMatch(result.unknown.reason + result.failed.reason + result.decision.detail, /[\u4e00-\u9fff]/);
    } else {
      assert.match(result.unknown.reason, /确认/);
      assert.match(result.decision.detail, /笔记位置/);
    }
  });
}
