// The reading assistant's custom instructions in Settings and the interface language sent with each AI question
// (user decision 2026-11-22).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL('../../web/src/'+path,import.meta.url),'utf8');
const en=JSON.parse(read('shared/locales/en.json'));

test('an AI question carries the interface language; translations do not',()=>{
  const page=read('reader/ReaderPage.jsx');
  assert.match(page,/\.\.\.\(task\?\{\}:\{ui_language:getLanguage\(\)\}\)/);
});

test('Settings has a custom instructions card saved with expected_fields and a 2000-character limit',()=>{
  const settings=read('settings/ModelSettings.jsx');
  assert.match(settings,/export const AI_INSTRUCTIONS_MAX=2000;/);
  assert.match(settings,/json\(\{ai_instructions:draft,expected_fields:\{ai_instructions:saved\}\},'PUT'\)/);
  assert.match(settings,/maxLength=\{AI_INSTRUCTIONS_MAX\}/);
  assert.match(settings,/<AiInstructionsSettings notify=\{notify\}\/>/);
  for(const key of ['自定义指令','自定义指令已保存','例如：我的方向是计算病理；回答简短，跳过基础概念。','附加在 AI 阅读助手的默认说明之后，用于所有论文；不改变引用页码、资料不当作指令等规则。','保存失败','读取设置失败'])assert.ok(en[key],key);
});
