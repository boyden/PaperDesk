import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';

const require=createRequire(new URL('../../package.json',import.meta.url));
const bundle=await build({entryPoints:[fileURLToPath(new URL('../../web/src/reader/CitationPanel.jsx',import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
const descriptors=new Map(['fetch','navigator','localStorage'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
test.after(()=>{for(const [key,value] of descriptors)if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];});
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem(){return 'zh';}}});
function mount(){
  let cursor=0,tree;const slots=[],effects=[],calls=[],notifications=[];
  const hooks={...React,useState(initial){const i=cursor++;slots[i]??={value:typeof initial==='function'?initial():initial};return [slots[i].value,v=>{slots[i].value=typeof v==='function'?v(slots[i].value):v;}];},useRef(initial){const i=cursor++;return slots[i]??=( {current:initial});},useEffect(fn){const i=cursor++;if(!slots[i]){slots[i]={};effects.push(()=>slots[i].cleanup=fn());}}};
  const module={exports:{}};Function('require','module','exports',bundle.outputFiles[0].text)(name=>name==='react'?hooks:require(name),module,module.exports);
  Object.defineProperty(globalThis,'fetch',{configurable:true,value:(url,options)=>new Promise((resolve,reject)=>calls.push({url,options,resolve:body=>resolve({ok:true,json:async()=>body}),fail:message=>resolve({ok:false,status:502,json:async()=>({detail:message})}),reject}))});
  const props={paperId:'paper-a',notify:message=>notifications.push(message)};
  function render(){cursor=0;tree=module.exports.CitationPanel(props);while(effects.length)effects.shift()();return tree;}
  function all(type,node=tree){if(node==null||typeof node!=='object')return [];return [...(node.type===type?[node]:[]),...React.Children.toArray(node.props?.children).flatMap(child=>all(type,child))];}
  function label(node){return React.Children.toArray(node?.props?.children).map(c=>typeof c==='object'?label(c):c).join('');}
  function button(text){return all('button').find(node=>label(node)===text);}
  function destroy(){for(const slot of slots)slot?.cleanup?.();}
  render();return {render,all,label,button,calls,notifications,destroy,get tree(){return tree;}};
}
const bib='@inproceedings{研究,\n  title = {Nested {braces}, 中文 & \\LaTeX{}},\n  author = {One and Two and Three},\n  doi = {10.1000/conference}\n}\n';
test('BibTeX click displays one complete result; repeat/switch/copy neither downloads nor refetches',async()=>{
  const h=mount();try{
    const pending=h.button('BibTeX').props.onClick();h.render();
    assert.equal(h.calls.length,1);assert.equal(h.calls[0].url,'/api/papers/paper-a/citation?style=bib');
    assert.equal(h.button('BibTeX…').props['aria-busy'],true);
    assert.equal(h.all('p').filter(p=>p.props.role==='status').length,0,'waiting stays in the original button');
    h.calls[0].resolve({text:bib,format:'bib'});await pending;h.render();
    assert.equal(h.all('pre').length,1);assert.equal(h.all('code')[0].props.children,bib);
    assert.equal(h.button('BibTeX').props['aria-pressed'],true);
    assert.equal(h.all('div').filter(n=>n.props.className==='reader-citation-heading').length,0,'no repeated format heading row');
    await h.button('BibTeX').props.onClick();h.render();assert.equal(h.calls.length,1);
    const plain=h.button('生成简式引用').props.onClick();h.calls[1].resolve({text:'A short reference.'});await plain;h.render();assert.equal(h.all('pre').length,0);
    await h.button('BibTeX').props.onClick();h.render();assert.equal(h.all('pre').length,1);assert.equal(h.calls.length,2);
    let pasted='';Object.defineProperty(globalThis,'navigator',{configurable:true,value:{clipboard:{writeText:async value=>{pasted=value;}}}});
    await h.button('复制').props.onClick();assert.equal(pasted,bib);assert.deepEqual(h.notifications,['引用已复制']);assert.equal(h.calls.length,2);
    assert.equal(h.all('a').length,0,'BibTeX uses a button, never a navigation/download anchor');
  }finally{h.destroy();}
});
test('failure retains prior result; retry repeats the failed format and clipboard failure keeps selectable text',async()=>{
  const h=mount();try{
    const plain=h.button('生成简式引用').props.onClick();h.calls[0].resolve({text:'Retain this reference'});await plain;h.render();
    const pending=h.button('BibTeX').props.onClick();h.calls[1].fail('未取得可靠引用');await pending;h.render();
    assert.ok(h.all('p').some(p=>h.label(p)==='Retain this reference'));assert.ok(h.all('p').some(p=>p.props.role==='alert'));
    const retry=h.button('重试').props.onClick();assert.match(h.calls[2].url,/style=bib$/);h.calls[2].resolve({text:bib});await retry;h.render();
    Object.defineProperty(globalThis,'navigator',{configurable:true,value:{clipboard:{writeText:async()=>{throw new Error('denied');}}}});
    await h.button('复制').props.onClick();assert.deepEqual(h.notifications,['复制失败，可手动选中引用']);assert.equal(h.all('code')[0].props.children,bib);
  }finally{h.destroy();}
});
test('a rapid repeat starts one request; unmount aborts and discards a late response',async()=>{
  const h=mount();const pending=h.button('BibTeX').props.onClick();await h.button('BibTeX').props.onClick();assert.equal(h.calls.length,1);
  h.destroy();assert.equal(h.calls[0].options.signal.aborted,true);h.calls[0].resolve({text:bib});await pending;h.render();assert.equal(h.all('pre').length,0);
});
