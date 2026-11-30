import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {referenceTarget,referenceLinkState,referenceRowActions} from '../../web/src/shared/referenceLinks.js';
const require=createRequire(new URL('../../package.json',import.meta.url));
const built=await build({stdin:{contents:"export {ReferenceCard,ReferenceRow,ReferencePopup,ReferenceSourceInfo} from './reader/ReferenceCards';export {setLanguage} from './shared/i18n';",resolveDir:fileURLToPath(new URL('../../web/src',import.meta.url)),loader:'jsx'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
const module={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(require,module,module.exports);
const {ReferenceCard,ReferenceRow,ReferencePopup,ReferenceSourceInfo,setLanguage}=module.exports;
const item={id:'ref-4',number:4,label:'4',title:'Actual source title',authors:'Ada Researcher',year:'2026',text:'Original citation with full authors and identifier.',page:9,rect:[.1,.3,.7,.1],links:[{url:'https://www.nature.com/articles/source-4',source:'DOI',label:'Pretend publisher'}],search_url:'https://scholar.google.com/scholar?q=source',local_matches:[]};
const render=(component,props)=>renderToStaticMarkup(React.createElement(component,props));
function nodes(tree,predicate){const result=[];function visit(value){if(!value||typeof value!=='object')return;if(predicate(value))result.push(value);React.Children.forEach(value.props?.children,visit);}visit(tree);return result;}
const text=node=>typeof node==='string'||typeof node==='number'?String(node):React.Children.toArray(node?.props?.children).map(text).join('');

test('one actual card locator invokes the original entry once and copy remains an independent action',()=>{
 setLanguage('zh');const located=[],tree=ReferenceCard({item,onLocate:entry=>located.push(entry)});
 const locators=nodes(tree,node=>node.type==='button'&&node.props.onClick&&String(node.props['aria-label']).startsWith('定位参考文献'));
 assert.equal(locators.length,1);locators[0].props.onClick();assert.deepEqual(located,[item]);assert.equal(located[0],item);
 assert.match(locators[0].props['aria-label'],/9/);assert.equal(nodes(tree,node=>node.type==='button'&&text(node).includes('复制引文')).length,1);
 const original=nodes(tree,node=>node.type==='details'&&node.props.className==='reference-original')[0];assert.ok(original);assert.match(text(original),/Original citation with full authors and identifier/);
});

test('safe target hostname is derived from the actual navigation URL, not a supplied provider label',()=>{
 assert.deepEqual(referenceTarget(item.links[0].url),{url:item.links[0].url,hostname:'nature.com'});
 for(const bad of ['javascript:alert(1)','data:text/html,anything','//example.org/path','/relative','https://user:pass@example.org/paper','https://example.org/ bad','https://example.org/\npath'])assert.equal(referenceTarget(bad),null,bad);
 const html=render(ReferenceCard,{item});assert.match(html,/href="https:\/\/www\.nature\.com\/articles\/source-4"/);assert.match(html,/reference-link-domain">nature\.com/);assert.match(html,/target="_blank" rel="noopener noreferrer"/);assert.doesNotMatch(html,/Pretend publisher/);
 const long='papers.'+'verylong'.repeat(8)+'.example.org',longHtml=render(ReferenceCard,{item:{...item,links:[{url:'https://'+long+'/paper'}]}});assert.ok(longHtml.includes(long),'full hostname remains available and wraps in CSS');
});

test('unsafe stored links do not become primary actions or fake linked status; legitimate search fallback is explicit',()=>{
 const unsafe={...item,links:[{url:'javascript:alert(1)'}]};
 assert.equal(referenceLinkState(unsafe),'unlinked');assert.equal(referenceRowActions(unsafe).primary.kind,'search');
 assert.equal(referenceRowActions({...unsafe,search_url:'javascript:alert(2)'}).primary,null);
 const html=render(ReferenceCard,{item:unsafe});assert.doesNotMatch(html,/javascript:/);assert.match(html,/原文无链接/);assert.match(html,/检索文章/);assert.doesNotMatch(html,/打开文章/);
});

test('unlinked and missing remain distinct, while the shared verification explanation is closed on demand',()=>{
 const missing=render(ReferenceCard,{item:{...item,missing:true}});assert.match(missing,/尚未识别到此条参考文献/);assert.doesNotMatch(missing,/检索文章|打开文章|reference-state/);
 const unknown={...item,links:[]};const card=render(ReferenceCard,{item:unknown});assert.match(card,/原文无链接/);assert.doesNotMatch(card,/尚未在线核验/);
 const source=ReferenceSourceInfo({items:[item,unknown]});assert.equal(source.type,'details');assert.notEqual(source.props.open,true);assert.match(text(source),/尚未在线核验/);assert.match(text(source),/原文未提供可确定的文章链接/);
 const popup=render(ReferencePopup,{items:[item,unknown],onClose(){}});assert.equal((popup.match(/尚未在线核验/g)||[]).length,1);assert.match(popup,/<details class="reference-source-info"><summary>来源<\/summary>/);assert.doesNotMatch(popup,/<p class="fineprint">/);
});

test('compact row keeps one primary open action with its real domain and original details callback',()=>{
 let selected;const tree=ReferenceRow({item,onDetails:value=>{selected=value;},onLocate(){}});
 const title=nodes(tree,node=>node.type==='button'&&node.props.className==='reference-row-title')[0];title.props.onClick();assert.equal(selected,item);
 const primary=nodes(tree,node=>node.type==='a')[0];assert.equal(primary.props.href,item.links[0].url);assert.equal(primary.props.target,'_blank');assert.equal(primary.props.rel,'noopener noreferrer');assert.match(text(primary),/nature\.com/);
 const local=render(ReferenceRow,{item:{...item,local_matches:[{id:'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'}]},onDetails(){},onLocate(){}});assert.match(local,/href="\/papers\/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"/);assert.doesNotMatch(local,/reference-row-domain/,'local priority and single primary action are preserved');
});

test('English keeps source honesty and exact locator semantics without standing generic warnings',()=>{
 setLanguage('en');try{
  const html=render(ReferenceCard,{item:{...item,links:[]}});assert.match(html,/Locate reference/);assert.match(html,/No link in source/);assert.match(html,/Search for article/);assert.doesNotMatch(html,/have not been verified online/);
  const info=render(ReferenceSourceInfo,{items:[item]});assert.match(info,/<summary>Source<\/summary>/);assert.match(info,/have not been verified online/);assert.doesNotMatch(info,/<details[^>]* open/);
 }finally{setLanguage('zh');}
});
