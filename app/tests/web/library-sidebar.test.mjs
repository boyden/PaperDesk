import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {librarySidebarLayout,readLibraryWidth,writeLibraryWidth,libraryWorkspace,LIBRARY_WIDTH_KEY} from '../../web/src/library/librarySidebarModel.js';

const require=createRequire(new URL('../../package.json',import.meta.url));
async function component(file,react=React){
  const output=await build({entryPoints:[fileURLToPath(new URL('../../web/src/'+file,import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
  const module={exports:{}};
  Function('require','module','exports',output.outputFiles[0].text)(name=>name==='react'?react:require(name),module,module.exports);
  return module.exports;
}
const {LibraryNavigation}=await component('library/LibraryNavigation.jsx');
const render=(C,props)=>renderToStaticMarkup(React.createElement(C,props));

test('the default total includes the rail and leaves the complete folder width',()=>{
  for(const viewport of [1024,1280,1440]){
    const layout=librarySidebarLayout(viewport);
    assert.equal(layout.total,240);assert.equal(layout.folder,196);assert.equal(layout.main,viewport-240);assert.equal(layout.drawer,false);
  }
});
test('an existing 236px total remains 236px without adding another rail',()=>{
  assert.equal(librarySidebarLayout(1280,236).total,236);
  assert.equal(librarySidebarLayout(1280,236).folder,192);
});
test('824px docks at 224 plus 600; 823px switches only the folder pane to a drawer',()=>{
  assert.deepEqual(librarySidebarLayout(824),{drawer:false,total:224,folder:180,main:600,minimum:224,maximum:224});
  assert.deepEqual(librarySidebarLayout(823),{drawer:true,total:240,folder:196,main:779,minimum:224,maximum:520});
});
test('a temporary viewport constraint does not replace the saved preference',()=>{
  const stored=new Map([[LIBRARY_WIDTH_KEY,'520']]),storage={getItem:key=>stored.get(key)??null,setItem:(key,value)=>stored.set(key,value),removeItem:key=>stored.delete(key)};
  const preferred=readLibraryWidth(storage);
  assert.equal(librarySidebarLayout(1000,preferred).total,400);assert.equal(librarySidebarLayout(1000,preferred).main,600);
  assert.equal(stored.get(LIBRARY_WIDTH_KEY),'520');assert.equal(librarySidebarLayout(1280,preferred).total,520);
});
test('narrow viewports leave only the 44px rail in the main width calculation',()=>{
  for(const viewport of [320,412,640,823])assert.equal(librarySidebarLayout(viewport).main,viewport-44);
  assert.equal(librarySidebarLayout(320,520).folder,276);
  assert.equal(librarySidebarLayout(40).main,0);assert.equal(librarySidebarLayout(40).folder,0);
});
test('saved out-of-range totals clamp to current bounds without a second width preference',()=>{
  assert.equal(librarySidebarLayout(1440,1).total,224);assert.equal(librarySidebarLayout(1440,900).total,520);
  assert.equal(librarySidebarLayout(1440,Number.NaN).total,240);
});
test('width persistence uses one key and reset removes it',()=>{
  const calls=[],storage={setItem:(...args)=>calls.push(['set',...args]),removeItem:key=>calls.push(['remove',key])};
  writeLibraryWidth(236,storage);writeLibraryWidth(null,storage);writeLibraryWidth(Number.NaN,storage);
  assert.deepEqual(calls,[['set',LIBRARY_WIDTH_KEY,'236'],['remove',LIBRARY_WIDTH_KEY]]);
});
test('missing, malformed, and blocked storage fall back without preventing layout',()=>{
  for(const value of [null,'',' ','NaN','Infinity','0','-1'])assert.equal(readLibraryWidth({getItem:()=>value}),null);
  assert.equal(readLibraryWidth({getItem:()=>{throw Error('blocked');}}),null);
  assert.doesNotThrow(()=>writeLibraryWidth(240,{setItem(){throw Error('blocked');}}));
  assert.equal(readLibraryWidth({getItem:()=> '236'}),236);
});
test('folder and unfiled workspaces activate the library icon',()=>{
  assert.equal(libraryWorkspace('folder:one'),'library');assert.equal(libraryWorkspace('unfiled'),'library');
  for(const name of ['library','recent','notes','settings','discover'])assert.equal(libraryWorkspace(name),name);
});
test('the rail has three workspace buttons (no favourites), a brand, the language entry, its own discover icon and a settings gear that goes straight to settings',()=>{
  let calls=0;const html=render(LibraryNavigation,{view:'recent',onNavigate(){calls++;}});
  assert.equal((html.match(/<button /g)||[]).length,8);assert.equal((html.match(/class="library-navigation-button/g)||[]).length,7);assert.ok(html.indexOf('aria-label="界面语言"')<html.indexOf('aria-label="文献分析"')&&html.indexOf('aria-label="文献分析"')<html.indexOf('aria-label="发现文献"'),'insights sits between language and discover');assert.ok(html.indexOf('aria-label="界面语言"')<html.indexOf('aria-label="发现文献"'),'discover sits under the language icon');assert.match(html,/aria-label="设置"/);assert.equal((html.match(/aria-label="界面语言"/g)||[]).length,1,'PD-GEN-002 r2 language entry, not a workspace');assert.doesNotMatch(html,/星标|starred/);
  assert.equal((html.match(/aria-current="page"/g)||[]).length,1);assert.match(html,/aria-label="继续阅读"/);
  assert.doesNotMatch(html,/设置与发现|role="menuitem"|library-aux-menu"|library-footer-nav|nav-caption/);
  assert.equal(calls,0);
});
test('each workspace gets its matching accessible current state, including folder scope',()=>{
  for(const [view,label] of [['library','全部文献'],['recent','继续阅读'],['notes','全部笔记'],['folder:one','全部文献']]){
    const html=render(LibraryNavigation,{view,onNavigate(){}});
    assert.match(html,new RegExp('aria-current="page" aria-label="'+label+'"'));
  }
  for(const [view,label] of [['settings','设置'],['discover','发现文献'],['insights','文献分析']]){const html=render(LibraryNavigation,{view,onNavigate(){}});assert.equal((html.match(/aria-current="page"/g)||[]).length,1);assert.match(html,new RegExp('aria-current="page" aria-label="'+label+'"'));}
});

// Exercise retained tree state and native anchor handlers with synthetic data.
// This is a component callback check, not a browser layout/drag-drop acceptance.
let expanded=new Set();
const {FolderTree}=await component('library/FolderTree.jsx',{...React,
  // The retained expansion set is this test's state. The separate move-dialog
  // hook starts closed; its confirmation behavior has its own handler tests.
  useState:initial=>initial instanceof Set?[expanded,change=>{expanded=typeof change==='function'?change(expanded):change;}]:[typeof initial==='function'?initial():initial,()=>{}],
  useRef:initial=>({current:initial}),
  // Drag subscriptions are effects; this direct call checks callbacks only.
  useEffect:()=>{},
});
const walk=node=>!node||typeof node!=='object'?[]:[node,...React.Children.toArray(node.props?.children).flatMap(walk)];
test('switching workspace props preserves expanded nodes and direct multi-membership counts',()=>{
  expanded=new Set();const folders=[{id:'f1',name:'One'},{id:'f2',name:'Two'}],papers=[{id:'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',title:'Shared',folder_ids:['f1','f2']}],props={folders,papers,selected:[],onNavigate(){},onEdit(){},reload(){},notify(){}};
  let tree=FolderTree({...props,view:'recent'}),nodes=walk(tree);
  const counts=nodes.filter(node=>node.type==='small').map(node=>node.props.children);assert.deepEqual(counts,[1,1]);
  nodes.find(node=>node.props?.className==='folder-toggle'&&node.type==='button').props.onClick();
  for(const view of ['library','recent','notes','settings']){
    tree=FolderTree({...props,view});nodes=walk(tree);assert.equal(nodes.filter(node=>node.type==='a').length,1);assert.equal(expanded.has('f1'),true);
  }
});
test('folder activation keeps the guarded navigate callback and paper links stay native new-tab links',()=>{
  expanded=new Set(['f1']);const navigations=[],opened=[],paper={id:'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',title:'Synthetic',folder_ids:['f1']};
  const nodes=walk(FolderTree({folders:[{id:'f1',name:'One'}],papers:[paper],view:'notes',selected:[],onNavigate:value=>navigations.push(value),onPaperOpen:value=>opened.push(value.id),onEdit(){}}));
  nodes.find(node=>node.props?.className==='folder-link').props.onClick();assert.deepEqual(navigations,['folder:f1']);
  const link=nodes.find(node=>node.type==='a');assert.equal(link.props.href,'/papers/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');assert.equal(link.props.target,'_blank');assert.equal(link.props.rel,'noopener noreferrer');
  link.props.onClick({defaultPrevented:false});link.props.onAuxClick({button:1,defaultPrevented:false});link.props.onAuxClick({button:2,defaultPrevented:false});link.props.onClick({defaultPrevented:true});
  assert.deepEqual(opened,['aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa']);assert.deepEqual(navigations,['folder:f1']);
});
