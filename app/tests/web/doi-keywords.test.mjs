// 按 DOI 查找关键词 (PD-LIB-017, HOF-20261123-004): the dialog's pure model (grouping, default picks, merge preview,
// form rebase) and the rendered pieces. The run result below has the shape backend/library/doi_keywords.run returns.
import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {doiKey,doiLookupBlock,termKey,mergeKeywordTerms,keywordLookupView,defaultKeywordPicks,keywordMergePreview,keywordsSavedForm} from '../../web/src/shared/doiKeywordsModel.js';

const require=createRequire(new URL('../../package.json',import.meta.url));
async function load(entry){
  const built=await build({entryPoints:[fileURLToPath(new URL('../../web/src/'+entry,import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},jsx:'transform',logLevel:'silent'});
  const module={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(require,module,module.exports);return module.exports;
}

const term=(source,n,kind,text,state,dflt=false)=>({id:`${source}:${n}:${kind}`,text,state,default:dflt});
const RUN={token:'t',doi:'10.3389/frai.2019.00031',keywords:['Deep Learning','Mine'],results:[
  {source:'pubmed',name:'PubMed（NCBI E-utilities）',status:'found',title:'Analysis of Features',similarity:1,title_match:true,excluded:{mesh:3},
    groups:[{kind:'author_keywords',author_keywords:true,terms:[term('pubmed',0,'author_keywords','deep learning','existing'),
      term('pubmed',1,'author_keywords','depression','new',true),term('pubmed',2,'author_keywords','treatment','new',true)]}]},
  {source:'datacite',name:'DataCite',status:'found',title:'Analysis of Features',similarity:1,title_match:true,excluded:{classifications:2},
    groups:[{kind:'free_subjects',author_keywords:false,terms:[term('datacite',0,'free_subjects','Depression','repeat'),term('datacite',1,'free_subjects','Psychiatry','new')]}]},
]};

test('DOI key and the reasons the lookup cannot start yet', () => {
  assert.equal(doiKey(' https://doi.org/10.3389/FRAI.2019.00031/ '),'10.3389/frai.2019.00031');
  assert.equal(doiKey('doi: 10.1000/X'),'10.1000/x');
  assert.equal(doiLookupBlock('10.1000/x','https://doi.org/10.1000/X'),'');
  assert.match(doiLookupBlock('',''),/还没有 DOI/);
  assert.match(doiLookupBlock('','10.1000/x'),/未保存的修改/);
  assert.match(doiLookupBlock('10.1000/x','10.1000/y'),/未保存的修改/);
});

test('merging keeps stored order and spelling and adds only new keys', () => {
  assert.equal(termKey(' Deep   LEARNING '),'deep learning');
  assert.equal(termKey('ＭＲＩ'),'mri');
  assert.deepEqual(mergeKeywordTerms(['Deep Learning','MRI'],['deep  learning','mri','New one','new ONE','']),{merged:['Deep Learning','MRI','New one'],added:['New one']});
});

test('candidates are grouped by source and kind; only new terms are offered; author keywords are preselected', () => {
  const view=keywordLookupView(RUN);
  assert.deepEqual(view.sources.map(s=>[s.name,s.groups.map(g=>g.label)]),[['PubMed（NCBI E-utilities）',['作者关键词']],['DataCite',['自由主题词（来源未区分关键词与主题，默认不勾选）']]]);
  assert.deepEqual(view.sources[0].groups[0].terms.map(t=>[t.text,t.selectable,t.stateText]),[['deep learning',false,'已有'],['depression',true,''],['treatment',true,'']]);
  assert.deepEqual(view.sources[1].groups[0].terms.map(t=>[t.text,t.selectable,t.stateText]),[['Depression',false,'与上方重复'],['Psychiatry',true,'']]);
  assert.deepEqual(view.sources[0].excluded,[{key:'mesh',count:3}]);
  assert.equal(view.candidates,true);assert.equal(view.retryable,false);
  assert.deepEqual(defaultKeywordPicks(RUN),['pubmed:1:author_keywords','pubmed:2:author_keywords']);
});

test('the merge preview follows the ticks, in listed order, after the previewed keywords', () => {
  assert.deepEqual(keywordMergePreview(RUN,['datacite:1:free_subjects','pubmed:2:author_keywords']),{merged:['Deep Learning','Mine','treatment','Psychiatry'],added:['treatment','Psychiatry']});
  assert.deepEqual(keywordMergePreview(RUN,['pubmed:0:author_keywords','datacite:0:free_subjects']).added,[],'existing and repeated terms are never added');
  assert.deepEqual(keywordMergePreview(RUN,[]).merged,['Deep Learning','Mine']);
});

test('statuses: nothing found, failures and retry', () => {
  const view=keywordLookupView({results:[{source:'pubmed',name:'PubMed',status:'none',groups:[],excluded:{}},
    {source:'datacite',name:'DataCite',status:'rate_limited',groups:[],excluded:{}}]});
  assert.equal(view.candidates,false);assert.equal(view.retryable,true);
  assert.match(view.sources[0].statusText,/没有该 DOI 的记录/);assert.match(view.sources[1].statusText,/限流/);
  assert.match(keywordLookupView({results:[{source:'x',name:'X',status:'mismatch',groups:[]}]}).sources[0].statusText,/DOI 与查询的 DOI 不一致/);
  assert.match(keywordLookupView({results:[{source:'x',name:'X',status:'no_keywords',groups:[]}]}).sources[0].statusText,/没有可用作关键词/);
});

test('an open form takes the saved keywords as its baseline and keeps unsaved keyword edits', () => {
  const clean=keywordsSavedForm({title:'T',keywords:['A']},{title:'T2',keywords:'A'},['A','b'],['b']);
  assert.deepEqual(clean.baseline.keywords,['A','b']);assert.equal(clean.form.keywords,'A\nb');assert.equal(clean.form.title,'T2');
  const edited=keywordsSavedForm({keywords:['A']},{keywords:'A\nMy draft'},['A','b'],['b']);
  assert.equal(edited.form.keywords,'A\nMy draft\nb');assert.deepEqual(edited.baseline.keywords,['A','b']);
  const elsewhere=keywordsSavedForm({keywords:['A']},{keywords:'A'},['A','Z','b'],['b']);
  assert.equal(elsewhere.form.keywords,'A\nZ\nb','an untouched draft shows the stored list');
});

test('rendered: the action sits under keywords only for a stored paper; results show kinds, states and exclusions', async () => {
  const {TermListFields}=await load('shared/TermListFields.jsx');
  const withPaper=renderToStaticMarkup(React.createElement(TermListFields,{value:{keywords:'A',affiliations:'',doi:'10.1/x'},onChange(){},paper:{id:'p',doi:'10.1/x'}}));
  assert.match(withPaper,/按 DOI 查找关键词/);assert.doesNotMatch(withPaper,/Send/,'nothing is previewed or sent when the form opens');
  const noPaper=renderToStaticMarkup(React.createElement(TermListFields,{value:{keywords:'',affiliations:''},onChange(){}}));
  assert.doesNotMatch(noPaper,/按 DOI 查找关键词/);
  const {KeywordSourceResult}=await load('shared/KeywordLookup.jsx');
  const view=keywordLookupView(RUN);
  const html=renderToStaticMarkup(React.createElement(KeywordSourceResult,{source:view.sources[0],picked:['pubmed:1:author_keywords'],onToggle(){}}));
  assert.match(html,/<legend>作者关键词<\/legend>/);assert.match(html,/MeSH 主题词/);
  assert.equal((html.match(/checked=""/g)||[]).length,1);assert.equal((html.match(/disabled=""/g)||[]).length,1);
  const mismatch=renderToStaticMarkup(React.createElement(KeywordSourceResult,{source:{...view.sources[1],titleMatch:false,title:'Other title'},picked:[],onToggle(){}}));
  assert.match(mismatch,/题名与本地标题不同/);assert.match(mismatch,/Other title/);assert.match(mismatch,/学科分类/);
});
