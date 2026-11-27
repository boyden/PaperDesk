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

test('Settings: custom instructions stay in the automatically saved model form, with a 2000-character limit',()=>{
  // HOF-20261122-009: no separate card; the field is collapsed under 自定义指令 (open while it holds unsaved text) and is
  // saved by the model form's one PUT with expected_fields, trimmed as the server stores it.
  const settings=read('settings/ModelSettings.jsx');
  assert.match(settings,/export const AI_INSTRUCTIONS_MAX=2000;/);
  assert.match(settings,/export const AI_FORM_FIELDS=\[\.\.\.MODEL_FIELDS,'ai_instructions'\];/);
  assert.match(settings,/maxLength=\{AI_INSTRUCTIONS_MAX\}/);
  assert.match(settings,/<details className="settings-help settings-ai-instructions" open=\{instructionsOpen\|\|instructionsDirty\}/);
  assert.doesNotMatch(settings,/AiInstructionsSettings/);
  const form=settings.slice(settings.indexOf('<form'),settings.indexOf('</form>'));
  assert.ok(form.includes('settings-ai-instructions'));
  assert.doesNotMatch(form,/\{tr\('保存'\)\}/,'ordinary configuration has no manual Save');
  assert.match(settings,/useSettingsAutosave\(\{scope:'settings-model'/);
  for(const key of ['自定义指令','· 已设置','例如：我的方向是计算病理；回答简短，跳过基础概念。','附加在 AI 阅读助手的默认说明之后，用于所有论文；不改变引用页码、资料不当作指令等规则。','保存失败','AI 设置已保存'])assert.ok(en[key],key);
  assert.equal(en['自定义指令已保存'],undefined,'one Save, one notice');
});
