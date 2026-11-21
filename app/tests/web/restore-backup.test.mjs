import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const require=createRequire(new URL('../../package.json',import.meta.url));
const output=await build({stdin:{contents:"export * from './settings/restoreModel.js';export {apiErrorMessage} from './shared/apiErrorMessage.js';",resolveDir:fileURLToPath(new URL('../../web/src/',import.meta.url))},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',logLevel:'silent'});
const module={exports:{}};Function('require','module','exports',output.outputFiles[0].text)(require,module,module.exports);
const {RESTORE_IDLE,restoreReducer,restoreBusy,restoreSummaryLines,restoreWarnings,restoreItems,paperReason,formatBytes,reportHeadline,apiErrorMessage}=module.exports;

const en=JSON.parse(readFileSync(new URL('../../web/src/shared/locales/en.json',import.meta.url),'utf8'));
const summary={papers:{new:1,existing:2,conflicts:1,unresolved:1},notes:{new:3,existing:4,conflicts:1,deleted:1},
  attachments:{new:0,existing:0,conflicts:0},translations:{new:2,existing:0},chats:{new:0,existing:0},folders:{new:1,existing:0},
  figures:{new:0,existing:0},reading:{new:0,existing:0},pdfs:{new:1,bytes:3*1024*1024},replaced_files:0,history_reset:2};
const preview={id:'a'.repeat(32),name:'b.zip',summary,space:{needed:10,free:100,enough:true},items:[
  {backup_id:'p1',title:'New one',status:'new',reason:'new',fields:[],notes:{new:2,existing:0,conflicts:0,deleted:0}},
  {backup_id:'p2',title:'Same',status:'existing',reason:'pdf',fields:[],notes:{new:0,existing:3,conflicts:0,deleted:0}},
  {backup_id:'p3',title:'Merged',status:'existing',reason:'pdf',fields:['title'],notes:{new:1,existing:1,conflicts:1,deleted:1}},
  {backup_id:'p4',title:'Taken',status:'unresolved',reason:'id_taken',fields:[],notes:{new:0,existing:0,conflicts:0,deleted:0,skipped:2}}]};

test('restore goes choose → checking → preview → applying → done; cancel and failures return to idle',()=>{
  let s=restoreReducer(RESTORE_IDLE,{type:'choose',name:'b.zip'});
  assert.equal(s.phase,'checking');assert.ok(restoreBusy(s));
  s=restoreReducer(s,{type:'previewed',preview});assert.equal(s.phase,'preview');assert.ok(!restoreBusy(s));
  assert.equal(restoreReducer(s,{type:'cancel'}),RESTORE_IDLE);
  const applying=restoreReducer(s,{type:'apply'});assert.equal(applying.phase,'applying');assert.ok(restoreBusy(applying));
  const changed=restoreReducer(applying,{type:'changed',preview:{...preview,name:'new'},message:'changed'});
  assert.equal(changed.phase,'preview');assert.equal(changed.preview.name,'new');assert.equal(changed.error,'changed');
  const done=restoreReducer(applying,{type:'applied',report:{status:'completed'}});
  assert.equal(done.phase,'done');assert.equal(done.preview,null);
  const failed=restoreReducer(applying,{type:'failed',message:'恢复失败，文献库未修改（OSError）'});
  assert.equal(failed.phase,'idle');assert.equal(failed.preview,null);assert.match(failed.error,/OSError/);
  const full={...s,preview:{...preview,space:{needed:100,free:10,enough:false}}};
  assert.equal(restoreReducer(full,{type:'apply'}),full,'not enough space: apply does nothing');
  assert.equal(restoreReducer(RESTORE_IDLE,{type:'apply'}),RESTORE_IDLE,'no preview: apply does nothing');
});

test('preview lines give every count from the server, the history and space consequences, and per-paper reasons',()=>{
  const lines=restoreSummaryLines(summary);
  assert.equal(lines[0],'文献：新增 1，已有 2，信息不同（保留本机）1，无法合并 1');
  assert.equal(lines[1],'笔记：新增 3，已有 4，冲突（另存副本）1，本机已删除（不恢复）1');
  assert.ok(!lines.some(l=>l.startsWith('附件')),'empty kinds are left out');
  assert.ok(lines.includes('译文新增 2，对话新增 0，文件夹新增 1')&&lines.includes('PDF 新增 1 个，约 3.0 MB'));
  assert.deepEqual(restoreWarnings(preview),['2 篇已有文献的笔记会变化，这些文献的撤销/重做记录将清空']);
  assert.match(restoreWarnings({...preview,space:{needed:2*1024**3,free:1024**2,enough:false}})[1],/^磁盘空间不足：需要约 2.00 GB，可用 1.0 MB$/);
  const items=restoreItems(preview);
  assert.deepEqual(items.map(i=>i.id),['p1','p3','p4'],'unchanged existing papers are left out');
  assert.equal(items[1].detail,'已有（PDF 相同） · 笔记新增 1，冲突 1，已删除不恢复 1 · 信息不同，保留本机：标题');
  assert.equal(items[2].detail,'无法合并：本机已有同一编号但 PDF 不同的文献 · 2 条笔记未合并');
  assert.equal(paperReason('unknown_code'),'unknown_code');
  assert.equal(formatBytes(1),'1 KB');
  assert.match(reportHeadline({status:'failed',created:0}),/^上次恢复失败：/);
});

test('every restore string has English, and parameterized server errors translate',()=>{
  const src=readFileSync(new URL('../../web/src/settings/restoreModel.js',import.meta.url),'utf8')+readFileSync(new URL('../../web/src/settings/RestoreBackup.jsx',import.meta.url),'utf8')+readFileSync(new URL('../../web/src/settings/DataSettings.jsx',import.meta.url),'utf8');
  const keys=new Set();
  for(const m of src.matchAll(/tr\("([^"]+)"\)/g))keys.add(m[1].trim());
  for(const m of src.matchAll(/tr`([^`]+)`/g))keys.add(m[1].replace(/\$\{[^}]+\}/g,(()=>{let i=0;return()=>`{${i++}}`;})()));
  for(const m of src.matchAll(/:'([^']*[一-鿿][^']*)'/g))keys.add(m[1]);
  const missing=[...keys].filter(k=>/[一-鿿]/.test(k)&&en[k]===undefined);
  assert.deepEqual(missing,[]);
  const server=readFileSync(new URL('../../backend/settings/restore.py',import.meta.url),'utf8');
  const messages=[...server.matchAll(/(?:_bad|InvalidInput|NotFound|Conflict|OperationFailed)\('([^']+)'\)/g)].map(m=>m[1]);
  assert.ok(messages.length>=15);
  for(const message of messages)assert.ok(en[message],message);
  const english=key=>en[key]??key;
  assert.equal(apiErrorMessage('恢复的文件未能写入，已回到恢复前的文献库（OSError）',english),'The restored files could not be written; the library was returned to its state before the restore (OSError)');
  assert.equal(apiErrorMessage('备份中的数据无法合并（IntegrityError），未做任何修改',english),'The data in the backup cannot be merged (IntegrityError). Nothing was changed.');
  for(const old of ['恢复 {0} 篇，跳过 {1} 篇已有文献','备份包无效或已损坏，请使用 PaperDesk 导出的完整备份'])assert.equal(en[old],undefined);
});

test('the data page previews before applying and never posts the old one-step restore',()=>{
  const src=readFileSync(new URL('../../web/src/settings/RestoreBackup.jsx',import.meta.url),'utf8');
  assert.match(src,/api\('\/restore\/previews',\{method:'POST',body:form\}\)/);
  assert.match(src,/\/restore\/previews\/\$\{id\}\/apply/);
  assert.match(src,/method:'DELETE'/);
  assert.match(src,/role="status" aria-live="polite"/);
  for(const file of ['settings/RestoreBackup.jsx','settings/DataSettings.jsx'])assert.doesNotMatch(readFileSync(new URL('../../web/src/'+file,import.meta.url),'utf8'),/api\('\/restore',/);
});
