import test from 'node:test';
import assert from 'node:assert/strict';
import {dictionaryChoices,dictionaryChoice,dictionaryFocus,dictionaryMenuPosition} from '../../web/src/translation/dictionaryMenuModel.js';

const choices=dictionaryChoices({youdao:{name:'有道词典',remote:true,available:true},ollama:{name:'本机模型',remote:false,available:false,disabled_reason:'模型尚未配置'},microsoft:{name:'微软译文',remote:true,available:true}});

test('dictionary choices retain readable source names, locality and unavailable reasons',()=>{
  assert.equal(choices[0].name,'有道词典');
  assert.equal(choices[1].remote,false);
  assert.equal(choices[1].available,false);
  assert.equal(choices[1].disabled_reason,'模型尚未配置');
  assert.equal(dictionaryChoices({missing:{name:'尚未就绪'}})[0].available,false);
});

test('choosing current or unavailable source produces no selection action',()=>{
  assert.equal(dictionaryChoice(choices,'youdao','youdao'),null);
  assert.equal(dictionaryChoice(choices,'youdao','ollama'),null);
  assert.equal(dictionaryChoice(choices,'youdao','unknown'),null);
  assert.equal(dictionaryChoice(choices,'youdao','microsoft'),'microsoft');
});

test('menu arrow focus wraps and Home/End reach boundaries including disabled reasons',()=>{
  assert.equal(dictionaryFocus(choices,'youdao','ArrowDown'),'ollama');
  assert.equal(dictionaryFocus(choices,'youdao','ArrowUp'),'microsoft');
  assert.equal(dictionaryFocus(choices,'microsoft','ArrowDown'),'youdao');
  assert.equal(dictionaryFocus(choices,'ollama','Home'),'youdao');
  assert.equal(dictionaryFocus(choices,'ollama','End'),'microsoft');
  assert.equal(dictionaryFocus([],null,'ArrowDown'),null);
});

test('menu placement flips above a bottom trigger and stays inside a narrow viewport',()=>{
  const bounds={left:0,top:0,width:320,height:400};
  const top=dictionaryMenuPosition({right:315,top:350,bottom:378},bounds,{width:280,height:220});
  assert.equal(top.top,124);
  assert.ok(top.left>=12&&top.left+top.width<=308);
  const small=dictionaryMenuPosition({right:140,top:12,bottom:40},{left:0,top:0,width:200,height:160},{width:280,height:250});
  assert.equal(small.width,176);
  assert.equal(small.maxHeight,136);
  assert.equal(small.top,12);
});
