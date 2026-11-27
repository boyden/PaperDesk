import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require=createRequire(new URL('../../package.json',import.meta.url));
const built=await build({stdin:{contents:"export * from './translation/translationServiceModel.js';export {setLanguage} from './shared/i18n';",resolveDir:fileURLToPath(new URL('../../web/src',import.meta.url)),loader:'js'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',logLevel:'silent'});
const m={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(require,m,m.exports);
const {translationEngineItems,translationEngineName,translationServiceName,translationTargetName,setLanguage}=m.exports;
test.after(()=>setLanguage('zh'));
test('service choices distinguish configuration from temporary health and filter actual scope/target support',()=>{
  setLanguage('zh');
  const config={translation_target:'zh',translation_engines:{microsoft:{name:'微软翻译 · 默认',available:true},unconfigured:{available:false,disabled_reason:'尚未配置密钥'},temporary:{name:'Configured failed service',available:true,last_error:'503'},dictionary:{dictionary:true,available:true},selectionOnly:{name:'Selection only',available:true,scopes:['selection']},englishOnly:{name:'English only',available:true,languages:['en']}}};
  const original=JSON.stringify(config);
  assert.deepEqual(translationEngineItems(config).map(x=>[x.id,x.name]),[['microsoft','微软翻译'],['temporary','Configured failed service']]);
  assert.deepEqual(translationEngineItems(config,'selection').map(x=>x.id),['microsoft','temporary','selectionOnly']);
  assert.equal(JSON.stringify(config),original);
  assert.deepEqual(translationEngineItems(null),[]);
});
test('model service names identify the actual connection and model without mixing local and remote',()=>{
  setLanguage('zh');const config={provider:'ollama',model:'custom:4b',model_services:{ollama:{name:'Ollama'}}};
  assert.equal(translationEngineName(config,'model'),'Ollama · custom:4b');
  assert.equal(translationEngineName({...config,provider:'compatible',model:'my-research-model',model_services:{compatible:{name:'Research connection'}}},'model'),'Research connection · my-research-model');
  assert.equal(translationEngineName({translation_engines:{microsoft:{name:'微软翻译 · 默认'}}},'microsoft'),'微软翻译');
  assert.equal(translationTargetName({translation_target:'zh'}),'中文');
  assert.equal(translationTargetName({translation_target:'zh-CN'}),'简体中文');
  assert.equal(translationTargetName({translation_target:'ko'}),'韩语');
  assert.equal(translationTargetName({translation_target:'zh',translation_engines:{youdao:{automatic_target:true}}},'youdao'),'自动判断');
  assert.equal(translationTargetName({translation_target:'custom-language'}),'custom-language');
});
test('toolbar uses a short actual service name while menus retain the full model identity',()=>{
 setLanguage('zh');assert.equal(translationServiceName({},'microsoft'),'微软');
 const config={provider:'ollama',model:'custom:4b',model_services:{ollama:{name:'Ollama'}}};
 assert.equal(translationServiceName(config,'model'),'Ollama');
 assert.equal(translationEngineName(config,'model'),'Ollama · custom:4b');
 setLanguage('en');assert.equal(translationServiceName({},'microsoft'),'Microsoft');setLanguage('zh');
});
