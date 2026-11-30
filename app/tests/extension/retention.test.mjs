import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {move,pruneHistory,HISTORY_MS,upgradeTaskKeys,recover} from '../../extension/lib/tasks.js';
test('history expires exactly 30 days after ending, while pending input remains',()=>{
 const live={id:'request',status:'importing',created:1,updated:2,title:'in flight'},ended=move(live,'imported',{paper:{id:'a'.repeat(32)}},1000);
 assert.equal(ended.completedAt,1000);assert.equal(pruneHistory(recover([ended],100000),1000+HISTORY_MS-1).length,1);
 assert.equal(pruneHistory([ended],1000+HISTORY_MS).length,0);assert.equal(pruneHistory([ended],1000+HISTORY_MS+1).length,0);
 assert.equal(pruneHistory([live],1000+HISTORY_MS*100).length,1);
 assert.equal(move({...ended,status:'failed'},'queued',{},2000).completedAt,undefined);
});
test('client key upgrade matches the server, preserves original time and is idempotent',async()=>{
 const old={id:'old-uuid',status:'failed',created:1,updated:123,title:'pending original'},[converted]=await upgradeTaskKeys([old]);
 assert.equal(converted.id,'r1.0000000000000.'+createHash('sha256').update(old.id).digest('hex').slice(0,32));
 assert.equal(converted.completedAt,123);assert.equal(converted.title,old.title);assert.deepEqual(await upgradeTaskKeys([converted]),[converted]);
 const [nested]=await upgradeTaskKeys([{...old,update:{of:'paper',previous:old}}]);assert.equal(nested.update.previous.id,converted.id);
});
