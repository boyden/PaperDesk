import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {doiHref,presentReaderDetails,readerFolderNames,readerSources,readerImportance,saveReaderImportance} from '../../web/src/reader/readerDetailsModel.js';

test('reader summary hides only empty fields while keeping zero and user values',()=>{
  assert.deepEqual(presentReaderDetails({title:'Paper',year:'',doi:null,score:0,notes:'  ',status:'Reading'}),[['title','Paper'],['score',0],['status','Reading']]);
});

test('folder details use paths and never display internal identifiers',()=>{
  const folders=[{id:'parent',name:'研究',parent_id:null},{id:'child',name:'病理',parent_id:'parent'}];
  assert.equal(readerFolderNames(['child','missing'],folders,'暂不可用'),'研究 / 病理、暂不可用');
  assert.equal(readerFolderNames(['child'],[],'暂不可用'),'暂不可用');
  assert.equal(readerFolderNames([],folders,'暂不可用'),'');
});

test('DOI forms normalize to one doi.org address and unrecognized values get no link',()=>{
  const target='https://doi.org/10.1038/s41586-020-2649-2';
  for(const value of ['10.1038/s41586-020-2649-2',' doi:10.1038/s41586-020-2649-2 ','https://doi.org/10.1038/s41586-020-2649-2','http://dx.doi.org/10.1038/s41586-020-2649-2','HTTPS://DOI.ORG/10.1038/s41586-020-2649-2'])
    assert.equal(doiHref(value),target);
  assert.equal(doiHref('10.1002/(SICI)1097-0258(19980815/30)17:15/16<1661::AID-SIM968>3.0.CO;2-2'),'https://doi.org/10.1002/(SICI)1097-0258(19980815/30)17%3A15/16%3C1661%3A%3AAID-SIM968%3E3.0.CO%3B2-2');
  assert.equal(doiHref('https://doi.org/10.1000%2Fabc'),'https://doi.org/10.1000/abc');
  for(const value of ['','  ',null,undefined,'see paper','10.12/x','https://example.org/10.1000/abc','javascript:10.1000/abc','10.1000/a b','https://doi.org/10.1000/%E0'])
    assert.equal(doiHref(value),'',String(value));
});

test('sources list web URLs first, then the local upload, and unknown only when nothing usable is recorded',()=>{
  assert.deepEqual(readerSources([{kind:'local',url:''},{kind:'web',url:'https://a.org/p.pdf'},{kind:'web',url:'http://b.org/q.pdf'}]),
    [{kind:'web',url:'https://a.org/p.pdf'},{kind:'web',url:'http://b.org/q.pdf'},{kind:'local'}]);
  assert.deepEqual(readerSources([{kind:'local',url:''}]),[{kind:'local'}]);
  for(const value of [undefined,null,[],[{kind:'web',url:''}],[{kind:'web',url:'javascript:alert(1)'}],[{kind:'web',url:'file:///x.pdf'}]])
    assert.deepEqual(readerSources(value),[{kind:'unknown'}]);
});

const require=createRequire(new URL('../../package.json',import.meta.url));
const output=await build({stdin:{contents:"export {DoiValue,SourceList,ReaderImportance} from './reader/ReaderTools';export {ImportanceStars} from './library/PaperTable.jsx';export {setLanguage} from './shared/i18n';",resolveDir:fileURLToPath(new URL('../../web/src',import.meta.url)),loader:'jsx'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent',plugins:[{name:'dompurify-browser-boundary',setup(builder){builder.onResolve({filter:/^dompurify$/},()=>({path:'dompurify',namespace:'test-boundary'}));builder.onLoad({filter:/.*/,namespace:'test-boundary'},()=>({contents:'export default {sanitize: value=>value};',loader:'js'}));}}]});
const bundle={exports:{}};Function('require','module','exports',output.outputFiles[0].text)(require,bundle,bundle.exports);
const {DoiValue,SourceList,ReaderImportance,ImportanceStars,setLanguage}=bundle.exports;
const render=(component,props)=>renderToStaticMarkup(React.createElement(component,props));

test('summary DOI and sources open real addresses in a new tab and never show empty links',()=>{
  assert.equal(render(DoiValue,{value:'doi:10.1000/ABC'}),'<a class="reader-info-link" href="https://doi.org/10.1000/ABC" target="_blank" rel="noopener noreferrer">doi:10.1000/ABC</a>');
  assert.equal(render(DoiValue,{value:'legacy value'}),'legacy value');
  for(const [language,local,unknown] of [['zh','本地上传','未知'],['en','Local upload','Unknown']]){
    setLanguage(language);
    const html=render(SourceList,{items:readerSources([{kind:'local',url:''},{kind:'web',url:'https://a.org/p.pdf?x=1&y=2'}])});
    assert.equal(html,`<ul class="reader-info-sources"><li><a class="reader-info-link" href="https://a.org/p.pdf?x=1&amp;y=2" target="_blank" rel="noopener noreferrer">https://a.org/p.pdf?x=1&amp;y=2</a></li><li>${local}</li></ul>`);
    assert.equal(render(SourceList,{items:readerSources([])}),`<ul class="reader-info-sources"><li>${unknown}</li></ul>`);
  }
  setLanguage('zh');
});

test('reader importance normalizes to the shared 0-5 value',()=>{
  for(const [value,expected] of [[3,3],['4',4],[0,0],[null,0],[undefined,0],[6,0],[-1,0],[2.5,0],['x',0]])assert.equal(readerImportance(value),expected,String(value));
});

test('a star click saves only importance with the confirmed value as the expected one',async()=>{
  const shown=[],sent=[];
  const result=await saveReaderImportance({confirmed:0,next:3,show:v=>shown.push(v),save:async body=>{sent.push(body);return {id:'p',importance:3,title:'kept'};}});
  assert.deepEqual(sent,[{importance:3,expected_fields:{importance:0}}]);
  assert.deepEqual(shown,[3,3]);assert.equal(result.ok,true);assert.equal(result.value,3);
  const clear=[];
  assert.equal((await saveReaderImportance({confirmed:3,next:0,show:()=>{},save:async body=>{clear.push(body);return {id:'p',importance:0};}})).value,0);
  assert.deepEqual(clear,[{importance:0,expected_fields:{importance:3}}]);
  let calls=0;
  assert.deepEqual(await saveReaderImportance({confirmed:2,next:2,show:()=>calls++,save:async()=>calls++}),{ok:true,value:2});
  assert.equal(calls,0);
});

test('a failed or conflicting importance save restores the confirmed value',async()=>{
  const shown=[],error=Object.assign(new Error('文献信息已变化，请重新核对：importance'),{status:409});
  const result=await saveReaderImportance({confirmed:4,next:1,show:v=>shown.push(v),save:async()=>{throw error;}});
  assert.deepEqual(shown,[1,4]);
  assert.equal(result.ok,false);assert.equal(result.value,4);assert.equal(result.error,error);
});

const clickStar=(value,star)=>{
  const changes=[];
  const buttons=React.Children.toArray(ImportanceStars({value,onChange:v=>changes.push(v)}).props.children);
  buttons[star-1].props.onClick({stopPropagation(){}});
  return changes[0];
};

test('clicking star n sets n and clicking the current star clears to zero',()=>{
  assert.equal(clickStar(0,3),3);
  assert.equal(clickStar(3,5),5);
  assert.equal(clickStar(3,1),1);
  assert.equal(clickStar(3,3),0);
});

test('unrated summary shows five operable, named stars and announces the current value',()=>{
  for(const [language,group,unrated,rated] of [['zh','重要度','未评级','重要度 2 星'],['en','Importance','Not rated','Importance 2 stars']]){
    setLanguage(language);
    const zero=render(ReaderImportance,{value:0,onSet:()=>{}});
    assert.equal((zero.match(/<button /g)||[]).length,5);
    assert.match(zero,new RegExp(`role="group" aria-label="${group}"`));
    assert.equal((zero.match(/aria-pressed="false"/g)||[]).length,5);
    assert.doesNotMatch(zero,/disabled/);
    assert.match(zero,new RegExp(`aria-live="polite">${unrated}<`));
    const two=render(ReaderImportance,{value:2,saving:true,onSet:()=>{}});
    assert.equal((two.match(/aria-pressed="true"/g)||[]).length,2);
    assert.match(two,/aria-busy="true"/);
    assert.match(two,new RegExp(`aria-live="polite">${rated}<`));
    assert.match(two,language==='zh'?/title="再次点击清除重要度"/:/title="Click again to clear importance"/);
    assert.match(two,language==='zh'?/title="设为 4 星"/:/title="Set to 4 stars"/);
  }
  setLanguage('zh');
});
