import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {validatePageInput} from '../../web/src/reader/readingControlModel.js';

const require=createRequire(new URL('../../package.json',import.meta.url));
const built=await build({entryPoints:[fileURLToPath(new URL('../../web/src/shared/i18n.js',import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',logLevel:'silent'});
const module={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(require,module,module.exports);
const {setLanguage,tr}=module.exports;

test('actual page validation rejects empty/fractional/out-of-range values and its error translates through ordinary tr',()=>{
  for(const value of ['', ' ', '1.5', '0', '46', '-2', 'not a page']){
    const result=validatePageInput(value,45);
    assert.equal(result.page,null);setLanguage('en');assert.equal(tr(result.error),'Enter a whole-number page within this document.');
    setLanguage('zh');assert.equal(tr(result.error),'请输入文档范围内的整数页码');
  }
  for(const page of [1,45])assert.deepEqual(validatePageInput(String(page),45),{page,error:''});
});

test('footer lookup uses its actual trimmed key while plain tr still preserves caller whitespace',()=>{
  setLanguage('en');assert.equal(tr('笔记保存在本机'),'Notes are stored on this computer');
  assert.equal(tr(' 笔记保存在本机 '),' Notes are stored on this computer ');
  setLanguage('zh');assert.equal(tr('笔记保存在本机'),'笔记保存在本机');
});

test('template translation and unknown text retain their existing distinct semantics',()=>{
  setLanguage('en');assert.equal(tr`请求失败 (${503})`,'Request failed (503)');
  assert.equal(tr('  Synthetic paper title and user note  '),'  Synthetic paper title and user note  ');
  setLanguage('zh');assert.equal(tr`请求失败 (${503})`,'请求失败 (503)');
});
