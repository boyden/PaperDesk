import test from 'node:test';
import assert from 'node:assert/strict';
import {migrationSources,migrationNotes} from '../../web/src/library/migrationReportModel.js';
test('unknown payload counts remain inspectable without masquerading as zero confirmed conversions',()=>{
  const sources=[{source_id:'unknown',counts:null},{source_id:'parsed',counts:{anchored:2,pending:1}}];
  assert.equal(migrationSources(sources).length,2);
  assert.deepEqual(migrationSources(sources,'anchored').map(s=>s.source_id),['parsed']);
  assert.equal(sources[0].counts,null);
});
test('detail count filters use annotation identities and distinguish deleted entries from unconverted identities',()=>{
  const entries=[{source_kind:'mark',native_exists:true,anchored:true},{source_kind:'word',native_exists:true,anchored:false},{source_kind:'mark',native_exists:false,native_state:'not_present'},
    {source_kind:'mark',native_exists:false,native_state:'unconfirmed_identity'},{source_kind:'summary',native_exists:true,anchored:false}];
  assert.equal(migrationNotes(entries).length,5);
  assert.deepEqual(migrationNotes(entries,'anchored'),[entries[0]]);
  assert.deepEqual(migrationNotes(entries,'pending'),[entries[1]]);
  assert.deepEqual(migrationNotes(entries,'absent_native'),[entries[2]]);
});
