import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(new URL('../package.json',import.meta.url));
async function component(file){const result=await build({entryPoints:[fileURLToPath(new URL('../web/src/'+file,import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});const module={exports:{}};Function('require','module','exports',result.outputFiles[0].text)(require,module,module.exports);return module.exports;}
const [{FolderEditor,FolderDeleteConfirm},{FolderMoveConfirm},{PaperTags,PaperTagsPopup,paperTagsPosition},{FolderTree}]=await Promise.all([component('library/LibraryTools.jsx'),component('library/FolderMoveConfirm.jsx'),component('library/PaperTags.jsx'),component('library/FolderTree.jsx')]);
const render=(C,props)=>renderToStaticMarkup(React.createElement(C,props));
const noop=()=>{},folder={id:'a',name:'A'},folders=[folder,{id:'b',name:'B'}],paper={id:'abcdef',title:'Synthetic paper',folder_ids:['a','b']};

test('folder editor offers deletion without initiating a write or deleting child or paper objects',()=>{
  let calls=0;const html=render(FolderEditor,{folder,folders,papers:[paper],onClose(){calls++;},onDeleted(){calls++;},reload(){calls++;},notify(){calls++;}});
  assert.match(html,/>删除文件夹<\/button>/);assert.match(html,/value="A"/);assert.equal(calls,0);assert.doesNotMatch(html,/确认删除文件夹/);
});
test('delete confirmation states exact direct counts and child promotion while retaining all PDFs and other memberships',()=>{
  const html=render(FolderDeleteConfirm,{folder,summary:{directCount:2,childCount:1,unfiledCount:1},onCancel:noop,onConfirm:noop});
  assert.match(html,/直接归属<\/dt><dd><strong>2/);assert.match(html,/直接子文件夹<\/dt><dd><strong>1/);
  assert.match(html,/保留全部论文和 PDF/);assert.match(html,/子文件夹升为顶层/);assert.match(html,/各自后代及归属不变/);assert.match(html,/本次 1 篇将进入未分类/);
  const unknown=render(FolderDeleteConfirm,{folder,summary:{directCount:null,childCount:1,unfiledCount:null},onCancel:noop,onConfirm:noop});assert.match(unknown,/未读取/);assert.match(unknown,/<button[^>]*disabled=""[^>]*>确认删除文件夹/);
});
test('moving a mixed batch displays its actual count and every replacement before activation',()=>{
  let calls=0;const html=render(FolderMoveConfirm,{plan:{count:3,targetId:'c',targetName:'C',groups:[{count:2,sources:['A','B']},{count:1,sources:[]}]},onConfirm(){calls++;},onCancel(){calls++;}});
  assert.match(html,/将移动 3 篇文献/);assert.match(html,/A、B.*移至.*C.*仅保留.*C/);assert.match(html,/未分类/);assert.match(html,/确认移动/);assert.equal(calls,0);
});
test('folder paper links retain real new-tab paths while folder drag code stays mounted independently of confirmation',()=>{
  const html=render(FolderTree,{folders:[],papers:[{...paper,folder_ids:[]}],view:'library',selected:[],onNavigate:noop,onEdit:noop,reload:noop,notify:noop});
  assert.match(html,/class="folder-tree"/);assert.match(html,/href="\/papers\/abcdef" target="_blank" rel="noopener noreferrer"/);
});
test('extra tags are a native named button, never a hover-only small or an unexpected navigation link',()=>{
  let calls=0;const html=render(PaperTags,{tags:['one','two','three','four'],onTag(){calls++;}});
  assert.match(html,/<button[^>]*class="pt-tags-more"[^>]*aria-label="查看全部 4 个标签"[^>]*aria-haspopup="dialog"[^>]*>\+2<\/button>/);
  assert.equal((html.match(/class="tag"/g)||[]).length,2);assert.doesNotMatch(html,/<a |<small|three|four/);assert.equal(calls,0);
});
test('the expanded tag popover exposes all tags as focusable filtering buttons and one explicit close',()=>{
  let calls=0;const html=render(PaperTagsPopup,{tags:['one','two','three','four'],onTag(){calls++;},onClose(){calls++;},id:'tags',position:{left:8,top:8}});
  assert.match(html,/role="dialog" aria-modal="false" aria-label="全部标签"/);assert.equal((html.match(/class="tag"/g)||[]).length,4);assert.match(html,/关闭标签列表/);assert.doesNotMatch(html,/<a |href=/);assert.equal(calls,0);
});
test('tag popup geometry uses a portal-sized box, flips above and clamps to narrow visual viewports',()=>{
  const p=paperTagsPosition({left:300,top:350,bottom:375},{left:0,top:0,width:320,height:400},{width:280,height:220});assert.deepEqual(p,{left:32,top:124,width:280,maxHeight:384});
  const q=paperTagsPosition({left:150,top:70,bottom:98},{left:100,top:50,width:180,height:140},{width:280,height:220});assert.equal(q.width,164);assert.ok(q.left>=108&&q.left+q.width<=272);assert.ok(q.top>=58&&q.top+Math.min(220,q.maxHeight)<=182);
});
