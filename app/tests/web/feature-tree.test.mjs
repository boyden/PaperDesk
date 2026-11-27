import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {FEATURE_TREE_PATH,featureTreePath,readFeatureNode,featureTreeIndex,featureTreeView,readFeatureTree} from '../../web/src/settings/featureTreeModel.js';

const leafCoverage={implementation:'部分',automatic:'PASS：模拟',interface:'未验',external:'不适用：本机',acceptance:'待独立验收；[记录](engineering/record.md)'};
const node=(id,name,parent_id,children=[],kind='feature',coverage=null)=>({id,name,parent_id,children,kind,coverage,source_line:1,source_notes:[]});
function fixture(){return {root_id:'ROOT',source:'docs/FEATURE_STATUS.md',revision:'r1',nodes:[
  node('ROOT','PaperDesk 功能树',null,['module-gen','module-lib'],'root'),
  node('module-gen','通用模块','ROOT',['PD-GEN-001'],'module'),
  node('module-lib','文献模块','ROOT',['PD-LIB-001'],'module'),
  node('PD-GEN-001','主功能','module-gen',['PD-GEN-001/F01']),
  node('PD-GEN-001/F01','叶功能','PD-GEN-001',[],'leaf',leafCoverage),
  node('PD-LIB-001','其他分支','module-lib',[],'leaf',leafCoverage),
]};}

test('stable addresses preserve leaf slashes and invalid IDs without silently selecting a different node',()=>{
  assert.equal(FEATURE_TREE_PATH,'/feature-tree');
  for(const id of ['ROOT','module-gen','PD-GEN-001/F01','missing','中文编号'])assert.equal(readFeatureNode(new URL(featureTreePath(id),'http://local')),id);
  assert.equal(readFeatureNode({search:''}),'ROOT');
  assert.equal(readFeatureNode({search:'?node='}),'');
  assert.equal(featureTreeView(featureTreeIndex(fixture()),'missing'),null);
});

test('every view includes only current, direct children, grandchildren and its clickable ancestor chain',()=>{
  const index=featureTreeIndex(fixture());
  const root=featureTreeView(index,'ROOT');
  assert.deepEqual(root.ancestors,[]);
  assert.deepEqual(root.branches.map(branch=>[branch.node.id,branch.children.map(n=>n.id)]),[['module-gen',['PD-GEN-001']],['module-lib',['PD-LIB-001']]]);
  assert.ok(!root.branches.flatMap(branch=>branch.children).some(node=>node.id==='PD-GEN-001/F01'),'leaf would be fourth level from root');
  const module=featureTreeView(index,'module-gen');
  assert.deepEqual(module.branches.map(branch=>[branch.node.id,branch.children.map(n=>n.id)]),[['PD-GEN-001',['PD-GEN-001/F01']]]);
  assert.deepEqual(module.ancestors.map(n=>n.id),['ROOT']);
  const leaf=featureTreeView(index,'PD-GEN-001/F01');
  assert.deepEqual(leaf.ancestors.map(n=>n.id),['ROOT','module-gen','PD-GEN-001']);
  assert.deepEqual(leaf.branches,[]);
});

test('grandchildren can be selected directly, up/root are the same stable IDs and no status is derived',()=>{
  const data=fixture(),before=JSON.stringify(data),index=featureTreeIndex(data);
  const root=featureTreeView(index,'ROOT'),grandchild=root.branches[0].children[0];
  const jump=featureTreeView(index,grandchild.id);
  assert.equal(jump.current.id,'PD-GEN-001');
  assert.equal(jump.current.parent_id,'module-gen');
  assert.equal(jump.current.coverage,null);
  assert.equal(featureTreeView(index,'ROOT').current.coverage,null);
  assert.deepEqual(index.get('PD-GEN-001/F01').coverage,leafCoverage);
  assert.equal(JSON.stringify(data),before,'browsing must not mutate inventory data');
});

test('refresh uses a new inventory and removed current IDs become invalid',async()=>{
  const first=fixture(),updated=fixture();updated.nodes=updated.nodes.filter(n=>n.id!=='PD-GEN-001/F01');updated.nodes.find(n=>n.id==='PD-GEN-001').children=[];
  let version=first;
  const request=async()=>({ok:true,json:async()=>version});
  let data=await readFeatureTree({request});assert.ok(featureTreeView(featureTreeIndex(data),'PD-GEN-001/F01'));
  version=updated;data=await readFeatureTree({request});assert.equal(featureTreeView(featureTreeIndex(data),'PD-GEN-001/F01'),null);
});

test('only the fixed local GET is requested, no write or test API is called, and errors propagate honestly',async()=>{
  const requests=[],controller=new AbortController();
  const data=await readFeatureTree({signal:controller.signal,request:async(path,options)=>{requests.push({path,options});return {ok:true,json:async()=>fixture()};}});
  assert.equal(data.root_id,'ROOT');assert.equal(requests.length,1);
  assert.equal(requests[0].path,'/api/feature-tree');
  assert.equal(requests[0].options.method,'GET');assert.equal(requests[0].options.cache,'no-store');assert.equal(requests[0].options.signal,controller.signal);
  await assert.rejects(readFeatureTree({request:async()=>({ok:false,status:503})}),/read failed/);
  await assert.rejects(readFeatureTree({request:async()=>({ok:true,json:async()=>{throw new SyntaxError('bad JSON');}})}),/bad JSON/);
  await assert.rejects(readFeatureTree({request:async()=>{throw new Error('offline');}}),/offline/);
});

test('malformed data and duplicate or cyclic identities cannot be rendered as a successful inventory',()=>{
  assert.throws(()=>featureTreeIndex({nodes:[]}),/invalid/);
  const duplicate=fixture();duplicate.nodes.push({...duplicate.nodes[0]});assert.throws(()=>featureTreeIndex(duplicate),/invalid/);
  const missing=fixture();missing.nodes[1].children=['missing'];assert.throws(()=>featureTreeIndex(missing),/invalid/);
  const cyclic=fixture();cyclic.nodes[1].parent_id='PD-GEN-001';assert.throws(()=>featureTreeIndex(cyclic),/invalid/);
});

const require=createRequire(new URL('../../package.json',import.meta.url));
const built=await build({stdin:{contents:"export {FeatureTreeContent,FeatureTreePage} from './settings/FeatureTreePage.jsx';export {GeneralSettings} from './settings/LanguageSettings.jsx';export {treeEdgePath,branchColor,treeFitZoom} from './settings/FeatureTreeGraph.jsx';export {setLanguage} from './shared/i18n.js';",resolveDir:fileURLToPath(new URL('../../web/src/',import.meta.url)),loader:'js'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty','.jsx':'jsx'},jsx:'transform',logLevel:'silent'});
const mod={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(require,mod,mod.exports);
const {FeatureTreeContent,FeatureTreePage,GeneralSettings,setLanguage,treeEdgePath,branchColor,treeFitZoom}=mod.exports;
const render=(data,id)=>renderToStaticMarkup(React.createElement(FeatureTreeContent,{data,nodeId:id,onNavigate(){}}));

test('root omits useless up/root controls; nodes are native keyboard buttons with stable IDs and no fourth level',()=>{
  const html=render(fixture(),'ROOT');
  assert.ok(!html.includes('返回上一级'));assert.ok(!html.includes('回到根节点'));
  assert.ok(html.includes('data-level="1"'));assert.ok(html.includes('data-level="2"'));assert.ok(html.includes('data-level="3"'));
  assert.ok(!html.includes('data-level="4"'));assert.ok(!html.includes('PD-GEN-001/F01'));
  assert.equal((html.match(/data-node-id=/g)||[]).length,4);
  assert.match(html,/<button type="button" class="feature-tree-node" data-node-id="PD-GEN-001"[^>]*>/);
  assert.match(html,/<h1[^>]*tabindex="-1"/);
});

test('leaf displays only actual levels, honest original evidence and a clear empty state',()=>{
  const html=render(fixture(),'PD-GEN-001/F01');
  assert.ok(html.includes('无下级功能'));assert.ok(!html.includes('data-level="2"'));assert.ok(!html.includes('data-node-id='));
  assert.ok(html.includes('返回上一级'));assert.ok(html.includes('回到根节点'));
  assert.ok(html.includes('PASS：模拟'));assert.ok(html.includes('未验'));assert.ok(html.includes('engineering/record.md'));
  assert.match(html,/<details[^>]*><summary>查看当前节点状态与证据<\/summary>/);
  assert.ok(!html.includes('module-lib'));assert.ok(!html.includes('其他分支'));
});

test('parents have no invented coverage, malicious source text stays inert and long names remain intact',()=>{
  const data=fixture();data.nodes[1].name='超长名称'.repeat(100);data.nodes[1].source_notes=['<script>fetch("https://evil")</script> ![remote](https://evil/image)'];
  const html=render(data,'module-gen');
  assert.ok(html.includes('总表未记录此字段'));assert.ok(html.includes('不从上下级推算完成状态'));
  assert.ok(html.includes('超长名称'.repeat(100)));assert.ok(html.includes('&lt;script&gt;'));assert.ok(!html.includes('<script>'));assert.ok(!html.includes('<img'));
});

test('invalid node has an explicit recoverable state, never silently replaced by root',()=>{
  const html=render(fixture(),'<removed>');
  assert.ok(html.includes('当前功能节点已失效'));assert.ok(html.includes('&lt;removed&gt;'));assert.ok(html.includes('回到根节点'));
  assert.ok(!html.includes('data-node-id='));assert.ok(!html.includes('PD-GEN-001'));
});

test('loading is distinct and settings exposes the canonical independent entry',()=>{
  globalThis.window={location:{search:'?node=ROOT'}};
  const html=renderToStaticMarkup(React.createElement(FeatureTreePage));
  assert.ok(html.includes('正在读取功能树…'));assert.ok(html.includes('aria-busy="true"'));assert.ok(!html.includes('功能树读取失败'));
  const settings=renderToStaticMarkup(React.createElement(GeneralSettings));
  assert.ok(settings.includes('href="/feature-tree?node=ROOT"'));assert.ok(settings.includes('功能树'));
});

test('English UI translates chrome while keeping authoritative document text unchanged',()=>{
  setLanguage('en');
  try{const html=render(fixture(),'PD-GEN-001/F01');assert.ok(html.includes('No child features'));assert.ok(html.includes('Implementation status'));assert.ok(html.includes('待独立验收'));assert.ok(html.includes('叶功能'));}
  finally{setLanguage('zh');}
});


test('the tree uses a connected graph canvas, with pan, zoom, fit and native node actions',()=>{
  const html=render(fixture(),'ROOT');
  assert.ok(html.includes('tree-map-viewport'));
  assert.ok(html.includes('tree-map-edges'));
  assert.ok(html.includes('data-graph-id="ROOT"'));
  assert.ok(html.includes('缩小功能树'));assert.ok(html.includes('放大功能树'));assert.ok(html.includes('适应全图'));
  assert.ok(!html.includes('feature-tree-branches'),'old card list removed');
  assert.equal((html.match(/data-node-id=/g)||[]).length,4);
});

test('connections attach to facing node edges and colors describe stable branches',()=>{
  assert.equal(treeEdgePath({x:20,y:10,width:100,height:40},{x:240,y:90,width:100,height:60}),'M 120 30 C 180 30, 180 120, 240 120');
  assert.equal(branchColor('PD-GEN-001'),branchColor('PD-GEN-001'));
  assert.match(branchColor('PD-GEN-001'),/^#[0-9a-f]{6}$/);
});


test('fit includes the complete large root tree, rather than stopping at five percent',()=>{
  const graph={width:1060,height:12000},frame={width:1214,height:350},scale=treeFitZoom(graph,frame);
  assert.ok(scale<.05);assert.ok(graph.height*scale<=frame.height-32);assert.ok(graph.width*scale<=frame.width-32);
  assert.equal(treeFitZoom({width:300,height:200},{width:1200,height:800}),1);
});
