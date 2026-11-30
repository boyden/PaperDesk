import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';

const require=createRequire(new URL('../../package.json',import.meta.url));
const bundle=await build({entryPoints:[fileURLToPath(new URL('../../web/src/library/Discover.jsx',import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
const descriptors=new Map(['fetch','localStorage'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
test.after(()=>{for(const [key,value] of descriptors)if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];});
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem(){return 'zh';}}});
function mount(){
  let cursor=0,tree,reloaded=0;const slots=[],effects=[],calls=[],notifications=[];
  const hooks={...React,useState(initial){const i=cursor++;slots[i]??={value:typeof initial==='function'?initial():initial};return [slots[i].value,v=>{slots[i].value=typeof v==='function'?v(slots[i].value):v;}];},useEffect(fn){const i=cursor++;if(!slots[i]){slots[i]={};effects.push(()=>slots[i].cleanup=fn());}}};
  const module={exports:{}};Function('require','module','exports',bundle.outputFiles[0].text)(name=>name==='react'?hooks:require(name),module,module.exports);
  Object.defineProperty(globalThis,'fetch',{configurable:true,value:(url,options)=>new Promise((resolve,reject)=>calls.push({url,options,resolve:body=>resolve({ok:true,json:async()=>body}),fail:message=>resolve({ok:false,status:502,json:async()=>({detail:message})}),reject}))});
  const props={reload:async()=>{reloaded++;},notify:message=>notifications.push(message)};
  function render(){cursor=0;tree=module.exports.Discover(props);while(effects.length)effects.shift()();return tree;}
  function all(type,node=tree){if(node==null||typeof node!=='object')return [];return [...(!type||node.type===type?[node]:[]),...React.Children.toArray(node.props?.children).flatMap(child=>all(type,child))];}
  function label(node){return React.Children.toArray(node?.props?.children).map(c=>typeof c==='object'?label(c):c).join('');}
  function button(text){return all('button').find(node=>label(node)===text);}
  function query(value){all('input')[0].props.onChange({target:{value}});render();}
  function submit(){return all('form')[0].props.onSubmit({preventDefault(){}});}
  function destroy(){for(const slot of slots)slot?.cleanup?.();}
  render();return {render,all,label,button,query,submit,calls,notifications,destroy,get reloaded(){return reloaded;}};
}
const first={title:'First actual result',authors:['Ada'],doi:'10.1000/first',journal:'Source',year:'2026'};

test('entering/editing sends nothing; submit is one direct request with button-local busy state and no Send dialog',async()=>{
  const h=mount();try{
    assert.equal(h.calls.length,0);h.query('  first query  ');assert.equal(h.calls.length,0);
    const pending=h.submit();h.submit();h.render();
    assert.equal(h.calls.length,1);assert.equal(h.calls[0].url,'/api/discover');assert.deepEqual(JSON.parse(h.calls[0].options.body),{query:'first query'});
    assert.equal(h.all('button')[0].props['aria-busy'],true);assert.equal(h.all('button')[0].props.disabled,true);
    assert.equal(h.all().filter(n=>n.props.role==='dialog'||n.props.role==='status').length,0);
    assert.ok(!h.all('button').some(n=>/Send|预览/.test(h.label(n))));
    h.calls[0].resolve([first]);await pending;h.render();assert.equal(h.all('article').length,1);
    assert.equal(h.all('a')[0].props.target,'_blank');assert.equal(h.all('a')[0].props.rel,'noopener noreferrer');
    assert.deepEqual(h.notifications,[]);
  }finally{h.destroy();}
});

test('failed new search keeps prior attributed results and retries the failed words in place without a toast',async()=>{
  const h=mount();try{
    h.query('first');const initial=h.submit();h.calls[0].resolve([first]);await initial;h.render();
    h.query('second');const next=h.submit();h.render();assert.equal(h.all('article')[0].props.children[1].props.children,first.title);
    h.calls[1].fail('Crossref failure');await next;h.render();assert.equal(h.all('article').length,1);
    assert.ok(h.all('p').some(p=>p.props.className==='discover-status'&&h.label(p).includes('first')));
    assert.equal(h.all('section').filter(s=>s.props.role==='alert').length,1);assert.deepEqual(h.notifications,[]);
    const retry=h.button('重试').props.onClick();assert.equal(h.calls.length,3);assert.deepEqual(JSON.parse(h.calls[2].options.body),{query:'second'});
    h.calls[2].resolve([]);await retry;h.render();assert.equal(h.all('article').length,0);
    assert.equal(h.all('section').filter(s=>s.props.role==='alert').length,0);
    assert.ok(h.all().some(n=>n.props.title==='没有找到匹配结果'));
  }finally{h.destroy();}
});

test('adding a returned record changes the same button, refreshes locally and does not add success notices',async()=>{
  const h=mount();try{
    h.query('first');const initial=h.submit();h.calls[0].resolve([first]);await initial;h.render();
    const adding=h.button(' 加入文献库').props.onClick();assert.equal(h.calls[1].url,'/api/metadata');
    h.calls[1].resolve({duplicate:false,paper:{id:'stored'}});await adding;h.render();
    assert.equal(h.button('已加入').props.disabled,true);assert.equal(h.reloaded,1);assert.deepEqual(h.notifications,[]);
    assert.equal(h.calls.filter(c=>c.url==='/api/discover').length,1);
  }finally{h.destroy();}
});
