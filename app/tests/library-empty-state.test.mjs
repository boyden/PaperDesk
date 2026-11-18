import test from 'node:test';
import assert from 'node:assert/strict';
import {libraryEmptyState} from '../web/src/libraryEmptyState.js';
test('unloaded data never masquerades as an empty library',()=>assert.equal(libraryEmptyState({loaded:false,total:0}),'loading'));
test('only a truly empty library prompts importing or trying a demo',()=>{
  assert.equal(libraryEmptyState({loaded:true,total:0,view:'recent',scopeCount:0,filteredCount:0}),'library');
  assert.equal(libraryEmptyState({loaded:true,total:5,view:'recent',scopeCount:0,filteredCount:0}),'recent');
  for(const view of ['library','starred','folder:a'])assert.equal(libraryEmptyState({loaded:true,total:5,view,scopeCount:0,filteredCount:0}),'filtered');
});
test('filters on existing reading records offer clearing filters instead of inventing an empty library',()=>{
  assert.equal(libraryEmptyState({loaded:true,total:5,view:'recent',scopeCount:3,filteredCount:0}),'filtered');
  assert.equal(libraryEmptyState({loaded:true,total:5,view:'recent',scopeCount:3,filteredCount:2}),null);
});

test('selection membership follows changed paper values without dropping other matches',async()=>{
  const {paperMatchesLibrary}=await import('../web/src/libraryEmptyState.js');
  const old={id:'A',filename:'a.pdf',last_read_at:1,starred:1,status:'reading',tags:['topic'],folder_ids:['f'],title:'Paper'};
  assert.equal(paperMatchesLibrary(old,{view:'recent',status:'reading',tag:'topic'}),true);
  assert.equal(paperMatchesLibrary({...old,status:'done'},{view:'recent',status:'reading'}),false);
  assert.equal(paperMatchesLibrary({...old,starred:0},{view:'starred'}),false);
  assert.equal(paperMatchesLibrary({...old,tags:[]},{view:'folder:f',tag:'topic'}),false);
  assert.equal(paperMatchesLibrary({...old,last_read_at:0},{view:'recent'}),false);
  assert.equal(paperMatchesLibrary(old,{query:'full text term',fullMatches:['A']}),true);
});
