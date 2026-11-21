import test from 'node:test';
import assert from 'node:assert/strict';
import {folderDeleteSummary,folderMovePlan,draggedPaperIds,createFolderMutation} from '../../web/src/library/libraryFolderActions.js';
const folders=[{id:'a',name:'A'},{id:'b',name:'B'},{id:'c',name:'C'},{id:'child',name:'Child',parent_id:'a'},{id:'grandchild',name:'Grandchild',parent_id:'child'}];
const papers=[{id:'one',folder_ids:['a','b']},{id:'two',folder_ids:['a']},{id:'child-paper',folder_ids:['child']},{id:'none',folder_ids:[]}];

test('delete summary counts direct memberships and direct children, without counting descendants or losing other memberships',()=>{
  const before=structuredClone({folders,papers});assert.deepEqual(folderDeleteSummary(folders[0],folders,papers),{directCount:2,childCount:1,unfiledCount:1});
  assert.deepEqual({folders,papers},before);assert.deepEqual(folderDeleteSummary(folders[0],folders,undefined),{directCount:null,childCount:1,unfiledCount:null});
});
test('A+B to C preview preserves original data and explicitly snapshots the replacement and actual affected count',()=>{
  const ids=['one','two','one'],plan=folderMovePlan({folders,papers,ids,targetId:'c'});ids.push('none');
  assert.equal(plan.count,2);assert.equal(plan.targetName,'C');assert.deepEqual(plan.ids,['one','two']);assert.deepEqual(plan.groups,[{sources:['A','B'],count:1},{sources:['A'],count:1}]);
  assert.deepEqual(papers[0].folder_ids,['a','b']);assert.throws(()=>plan.ids.push('none'));assert.throws(()=>plan.groups[0].sources.pop());
});
test('every move including single membership and unclassified has a replacement preview',()=>{
  assert.deepEqual(folderMovePlan({folders,papers,ids:['two'],targetId:'c'}).groups,[{sources:['A'],count:1}]);
  const unclassified=folderMovePlan({folders,papers,ids:['none'],targetId:''});assert.equal(unclassified.targetId,'');assert.equal(unclassified.count,1);assert.deepEqual(unclassified.groups,[{sources:[],count:1}]);
});
test('dragging a selected row uses the complete immutable selection; an unselected row moves only itself',()=>{
  const selected=['one','two'];const batch=draggedPaperIds('one',selected);selected.push('none');assert.deepEqual(batch,['one','two']);assert.deepEqual(draggedPaperIds('none',['one','two']),['none']);
});
test('stale target, missing member and empty selection reject the whole plan before any mutation',()=>{
  for(const input of [{ids:['one'],targetId:'gone'},{ids:['one','gone'],targetId:'c'},{ids:[],targetId:'c'}])assert.throws(()=>folderMovePlan({folders,papers,...input}));
});
test('preview and cancellation make zero writes and cannot be confirmed from a stale cancelled handler',async()=>{
  let calls=0;folderMovePlan({folders,papers,ids:['one'],targetId:'c'});
  const action=createFolderMutation({write:async()=>{calls++;},refresh:async()=>{}});assert.equal(calls,0);assert.equal(action.cancel(),true);await assert.rejects(action.run(),/操作已取消/);assert.equal(calls,0);
});
test('rapid confirmation writes once and deletion callback fires once; a refresh error retries only refresh',async()=>{
  let writes=0,deleted=0,refreshes=0;const action=createFolderMutation({write:async()=>{writes++;return{id:'a'};},onWritten:()=>{deleted++;},refresh:async()=>{refreshes++;if(refreshes===1)throw Error('refresh failed');}});
  const first=action.run();assert.equal(action.run(),first);assert.equal(action.cancel(),false);await assert.rejects(first,/refresh failed/);assert.equal(action.written,true);assert.equal(writes,1);assert.equal(deleted,1);
  await action.run();assert.equal(writes,1);assert.equal(deleted,1);assert.equal(refreshes,2);
});
test('a failed write leaves complete folder-edit draft and A+B memberships unchanged, allowing an explicit retry',async()=>{
  const draft={name:'Edited name',parent_id:'b'},before=structuredClone({draft,papers});let attempts=0;
  const action=createFolderMutation({write:async values=>{attempts++;assert.deepEqual(values,draft);if(attempts===1)throw Error('disk full');return values;},refresh:async()=>{}});
  await assert.rejects(action.run(draft),/disk full/);assert.equal(action.written,false);assert.deepEqual({draft,papers},before);await action.run(draft);assert.equal(attempts,2);
});
