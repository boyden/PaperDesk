// A16: production delete confirmation + Modal handlers at a small DOM boundary.
// Commit applies React's host autoFocus semantics; this is not browser GUI QA.
import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {writeFileSync} from 'node:fs';

const require=createRequire(new URL('../../package.json',import.meta.url));
const built=await build({stdin:{contents:"export {PaperDeleteConfirm} from './library/PaperDeleteDialog';export {Modal} from './shared/ui';export {setLanguage,tr} from './shared/i18n';",resolveDir:process.env.DELETE_FOCUS_TEST_SOURCE||fileURLToPath(new URL('../../web/src',import.meta.url)),loader:'jsx'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
const text=node=>typeof node==='string'||typeof node==='number'?String(node):React.Children.toArray(node?.props?.children).map(text).join('');

function mount({language='zh',folder=null,openerName='list More'}={}){
  const descriptors=Object.fromEntries(['document','localStorage'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  const layouts=[],listeners=new Map(),autofocus=[],nodes=[];
  let closed=0,removed=0,deleted=0;
  const doc={compatMode:'CSS1Compat',documentElement:{lang:''},activeElement:null,
    addEventListener:(key,fn)=>{if(!listeners.has(key))listeners.set(key,new Set());listeners.get(key).add(fn);},
    removeEventListener:(key,fn)=>listeners.get(key)?.delete(fn),
    querySelectorAll:()=>nodes.filter(node=>node.props.role==='dialog'&&node.props['aria-modal']==='true'),
  };
  function host(type,props={},parent=null){
    const node={type,props,parent,children:[],isConnected:true,disabled:!!props.disabled,
      tabIndex:props.tabIndex??(['button','input','textarea','select'].includes(type)||type==='a'&&props.href?0:-1),
      focus(){if(!this.disabled)doc.activeElement=this;},
      getAttribute:name=>name==='tabindex'&&props.tabIndex!=null?String(props.tabIndex):null,
      getClientRects:()=>[{}],
      contains(target){for(let n=target;n;n=n.parent)if(n===this)return true;return false;},
      closest(selector){if(selector==='select'){for(let n=this;n;n=n.parent)if(n.type==='select')return n;}return null;},
      matches:()=>['input','textarea','select'].includes(type),
      querySelectorAll(){return nodes.filter(n=>n!==this&&this.contains(n)&&(['button','input','textarea','select'].includes(n.type)||n.type==='a'&&n.props.href||n.props.tabIndex!=null));},
    };
    nodes.push(node);parent?.children.push(node);if(props.ref)props.ref.current=node;
    if(props.autoFocus)autofocus.push(node);return node;
  }
  doc.body=host('body');
  const opener=host('button',{'aria-label':openerName},doc.body);opener.focus();
  Object.defineProperty(globalThis,'document',{configurable:true,writable:true,value:doc});
  Object.defineProperty(globalThis,'localStorage',{configurable:true,writable:true,value:{getItem:()=>language,setItem(){}}});
  const react={...React,useRef:value=>({current:value}),useState:value=>[typeof value==='function'?value():value,()=>{}],useEffect:()=>{},useLayoutEffect:callback=>layouts.push(callback)};
  const module={exports:{}};
  Function('require','module','exports',built.outputFiles[0].text)(name=>name==='react'?react:name==='react-dom'?{createPortal:node=>node}:require(name),module,module.exports);
  const api=module.exports,close=()=>{closed++;};
  const confirmation=React.createElement(api.PaperDeleteConfirm,{paper:{id:'focus-paper',title:'Synthetic focus paper',folder_ids:folder?[folder.id]:[]},folder,lists:{notes:[],translations:[],attachments:[],chats:[],replaced:0},busy:'',error:'',onCancel:close,onRemove:()=>{removed++;},onDelete:()=>{deleted++;}});
  const tree=api.Modal({title:api.tr('删除文献？'),onClose:close,children:confirmation});
  function commit(element,parent){
    if(element==null||typeof element!=='object')return;
    if(element.type===React.Fragment){React.Children.forEach(element.props.children,child=>commit(child,parent));return;}
    if(typeof element.type==='function'){commit(element.type(element.props),parent);return;}
    if(typeof element.type!=='string')return;
    const node=host(element.type,element.props,parent);React.Children.forEach(element.props.children,child=>commit(child,node));
  }
  commit(tree,doc.body);for(const node of autofocus)node.focus();
  const cleanups=layouts.map(callback=>callback()).filter(Boolean),dialog=nodes.find(node=>node.props.role==='dialog');
  const buttons=()=>nodes.filter(node=>node.type==='button'&&dialog.contains(node));
  const label=node=>node.props['aria-label']||text({props:node.props});
  function event(key,extra={}){return {key,target:doc.activeElement,defaultPrevented:false,preventDefault(){this.defaultPrevented=true;},stopImmediatePropagation(){},...extra};}
  return {api,doc,dialog,opener,nodes,buttons,label,
    cancel:()=>buttons().find(node=>label(node)===api.tr('取消')),
    state:()=>({closed,removed,deleted}),
    tab(shiftKey=false){const e=event('Tab',{shiftKey});dialog.props.onKeyDown(e);if(!e.defaultPrevented){const items=dialog.querySelectorAll().filter(node=>!node.disabled&&node.tabIndex>=0),index=items.indexOf(doc.activeElement);items[index+(shiftKey?-1:1)]?.focus();}},
    escape(){const e=event('Escape');for(const fn of listeners.get('keydown')||[])fn(e);return e;},
    dispose(){for(const cleanup of cleanups.reverse())cleanup();for(const [key,descriptor] of Object.entries(descriptors)){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}},
  };
}

test('delete confirmation opens on Cancel in both languages and both deletion scopes',()=>{
  const observations=[];
  for(const language of ['zh','en'])for(const folder of [null,{id:'folder-a',name:'Folder A'}]){
    const h=mount({language,folder});
    try{
      observations.push({language,folder:folder?.id??null,initial:h.label(h.doc.activeElement)});
      if(process.env.DELETE_FOCUS_BASELINE)writeFileSync(process.env.DELETE_FOCUS_BASELINE,JSON.stringify(observations,null,2)+'\n');
      assert.equal(h.label(h.doc.activeElement),h.api.tr('取消'),'initial focus must be the safe Cancel action');
      assert.deepEqual(h.state(),{closed:0,removed:0,deleted:0});
    }finally{h.dispose();}
  }
});

test('real Modal Tab handlers keep focus inside deletion confirmation in both directions',()=>{
  const h=mount({folder:{id:'folder-a',name:'Folder A'}});
  try{
    const tabbable=h.dialog.querySelectorAll().filter(node=>!node.disabled&&node.tabIndex>=0),first=tabbable[0],last=tabbable.at(-1);
    last.focus();h.tab();assert.equal(h.doc.activeElement,first);
    first.focus();h.tab(true);assert.equal(h.doc.activeElement,last);
    h.cancel().focus();h.tab();assert.equal(h.label(h.doc.activeElement),h.api.tr('从此文件夹移除'));
    h.tab(true);assert.equal(h.doc.activeElement,h.cancel());
    assert.deepEqual(h.state(),{closed:0,removed:0,deleted:0});
  }finally{h.dispose();}
});

test('Escape and Cancel leave data untouched and return focus to list or sidebar opener',()=>{
  for(const openerName of ['list More','sidebar More'])for(const gesture of ['escape','cancel']){
    const h=mount({openerName});
    try{
      if(gesture==='escape')assert.equal(h.escape().defaultPrevented,true);else h.cancel().props.onClick();
      assert.deepEqual(h.state(),{closed:1,removed:0,deleted:0});
    }finally{h.dispose();}
    assert.equal(h.doc.activeElement,h.opener);
  }
});
