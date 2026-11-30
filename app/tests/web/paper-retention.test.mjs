import test from 'node:test';
import assert from 'node:assert/strict';
import {syncPaperPreferences,canPersistPaper} from '../../web/src/shared/paperPreferences.js';
import {writeReaderZoom} from '../../web/src/reader/readerZoomPreference.js';
import {saveReaderLayout} from '../../web/src/reader/readerPanelLayout.js';
function storage(values){const data=new Map(Object.entries(values));return {get length(){return data.size;},key:index=>[...data.keys()][index],getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)};}
test('missing papers lose only their preferences; old pages cannot recreate them',()=>{
 const gone='a'.repeat(32),kept='b'.repeat(32),data=storage({['paperdesk.reader.zoom.'+gone]:'old',['paperdesk.reader.layout.'+gone]:'old',['paperdesk.reader.zoom.'+kept]:'kept','paperdesk.reader.widths':'global width','paperdesk.language':'en'});
 assert.equal(syncPaperPreferences(data,[kept]),2);assert.equal(canPersistPaper(gone),false);
 assert.equal(writeReaderZoom(data,gone,'manual',140),false);assert.equal(saveReaderLayout(data,gone,{leftOpen:true}),false);
 assert.equal(data.getItem('paperdesk.reader.zoom.'+gone),null);assert.equal(data.getItem('paperdesk.reader.zoom.'+kept),'kept');
 assert.equal(data.getItem('paperdesk.reader.widths'),'global width');assert.equal(data.getItem('paperdesk.language'),'en');
 assert.equal(writeReaderZoom(data,kept,'manual',125),true);
});

test('preference cleanup waits for a verified recovery copy and preserves originals on failure',async()=>{
 const {migratePaperPreferences}=await import('../../web/src/shared/paperPreferences.js');
 const {createHash}=await import('node:crypto');
 const gone='c'.repeat(32),key='paperdesk.reader.zoom.'+gone,data=storage({[key]:'{"mode":"manual","scale":150}'}),calls=[];
 await assert.rejects(migratePaperPreferences(data,[],async()=>{throw new Error('disk unavailable');}));
 assert.notEqual(data.getItem(key),null);assert.equal(data.getItem('paperdesk.reader.preferences.version'),null);
 const save=async(id,body)=>{calls.push(body);assert.notEqual(data.getItem(key),null);
  return {id,sha256:createHash('sha256').update(JSON.stringify(body.preferences??calls[0].preferences)).digest('hex')};};
 assert.equal(await migratePaperPreferences(data,[],save),true);assert.equal(calls.length,2);
 assert.equal(data.getItem(key),null);assert.equal(data.getItem('paperdesk.reader.preferences.version'),'3');
 assert.equal(data.getItem('paperdesk.reader.preferences.checkpoint'),null);
});

test('a stale library response cannot delete preferences after a newer refresh starts',async()=>{
 const {migratePaperPreferences,beginPaperPreferencesSync}=await import('../../web/src/shared/paperPreferences.js');
 const kept='d'.repeat(32),key='paperdesk.reader.zoom.'+kept,data=storage({[key]:'kept','paperdesk.reader.preferences.version':'3'});
 const old=beginPaperPreferencesSync(),newer=beginPaperPreferencesSync();
 assert.equal(await migratePaperPreferences(data,[],async()=>assert.fail('already upgraded'),old),false);
 assert.equal(await migratePaperPreferences(data,[kept],async()=>assert.fail('already upgraded'),newer),true);
 assert.equal(data.getItem(key),'kept');
});

test('a corrupt recovery acknowledgement leaves preferences untouched',async()=>{
 const {migratePaperPreferences}=await import('../../web/src/shared/paperPreferences.js');
 const kept='e'.repeat(32),key='paperdesk.reader.layout.'+kept,data=storage({[key]:'original'});
 await assert.rejects(migratePaperPreferences(data,[],async(id)=>({id,sha256:'mismatch'})),/verification failed/);
 assert.equal(data.getItem(key),'original');assert.equal(data.getItem('paperdesk.reader.preferences.version'),null);
});
