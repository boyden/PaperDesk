import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import postcss from 'postcss';
const files=['reader/reader-navigation-controls.css','app/style.css','reader/reader.css'];
const styles=Object.fromEntries(await Promise.all(files.map(async file=>[file,postcss.parse(await readFile(new URL('../../web/src/'+file,import.meta.url),'utf8'))])));
const rules=[];styles['reader/reader-navigation-controls.css'].walkRules(rule=>rules.push(rule));
const declarations=rule=>Object.fromEntries(rule.nodes.filter(n=>n.type==='decl').map(n=>[n.prop,n.value]));
const find=selector=>rules.find(rule=>rule.selectors.includes(selector));
const toolbar=declarations(find('.selection-toolbar.selection-context-toolbar'));
const direct='.selection-context-toolbar>.action-hint-anchor>button';
const settings='.selection-context-toolbar>.selection-settings>.action-hint-anchor>button';

test('toolbar has actual 32px single-row geometry with 28px controls and 2px gaps, without scaling',()=>{
  assert.equal(toolbar['box-sizing'],'border-box');assert.equal(toolbar.border,'0');assert.equal(toolbar['min-height'],'32px');
  assert.equal(toolbar.padding,'2px 4px');assert.equal(toolbar.gap,'2px');assert.equal(toolbar.transform,'none');assert.equal(toolbar.width,'max-content');
  const button=declarations(find(direct));assert.equal(button.width,'28px');assert.equal(button.height,'28px');assert.equal(button.padding,'0');assert.equal(button.border,'0');
  const [vertical,horizontal]=toolbar.padding.split(' ').map(value=>parseFloat(value));
  assert.equal(parseFloat(button.height)+vertical*2,parseFloat(toolbar['min-height']));
  assert.equal(7*parseFloat(button.width)+6*parseFloat(toolbar.gap)+horizontal*2,216);
});
test('direct and settings-trigger buttons have the same fixed hit target and do not shrink on wrapping',()=>{
  for(const selector of [direct,settings]){
    const button=declarations(find(selector));assert.equal(button.flex,'0 0 28px');
    for(const prop of ['width','min-width','max-width','height','min-height','max-height'])assert.equal(button[prop],'28px');
    const wrapper=declarations(find(selector.slice(0,-'>button'.length)));assert.equal(wrapper.flex,'0 0 28px');assert.equal(wrapper.height,'28px');
    const icon=declarations(find(selector+'>svg'));assert.equal(icon.width,'16px');assert.equal(icon.height,'16px');assert.equal(icon['stroke-width'],'2');
  }
  assert.equal(toolbar['flex-wrap'],'wrap');assert.equal(toolbar.height,'auto');assert.equal(toolbar['min-width'],'0');
});
test('geometry sizing selectors target only the seven toolbar controls, excluding nested settings menu options',()=>{
  for(const rule of rules){
    if(!rule.selector.includes('.selection-context-toolbar')||!rule.nodes.some(node=>node.type==='decl'&&['width','height','min-width','min-height','max-width','max-height'].includes(node.prop)))continue;
    for(const selector of rule.selectors.filter(selector=>selector.includes('button'))){
      assert.ok(selector===direct||selector===settings||selector===direct+'>svg'||selector===settings+'>svg',selector);
      assert.ok(!selector.includes('[role="menu"]'));assert.ok(!selector.includes(' .action-hint-anchor'));
    }
  }
  assert.equal(declarations(find('.selection-context-toolbar>.selection-settings')).display,'contents');
});
test('old stylesheet and breakpoint overrides cannot restore 265px minimum, large padding or translated positioning',()=>{
  for(const file of ['app/style.css','reader/reader.css'])styles[file].walkRules(rule=>assert.doesNotMatch(rule.selector,/\.selection-toolbar\b/,file+': '+rule.selector));
  for(const rule of rules.filter(rule=>rule.selector.includes('.selection-context-toolbar'))){
    const css=declarations(rule);assert.notEqual(css['min-width'],'265px');assert.doesNotMatch(css.transform||'',/scale|translate/);
  }
});
