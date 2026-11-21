import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
const require=createRequire(new URL('../../package.json',import.meta.url));
const output=await build({stdin:{contents:"export {apiErrorMessage} from './shared/apiErrorMessage.js';export {setLanguage} from './shared/i18n.js';",resolveDir:fileURLToPath(new URL('../../web/src/',import.meta.url))},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',logLevel:'silent'});
const module={exports:{}};Function('require','module','exports',output.outputFiles[0].text)(require,module,module.exports);
const {apiErrorMessage,setLanguage}=module.exports;
const messages={
  '每篇文献最多 30 个标签，本次保存后为 {0} 个；请减少后再保存，原资料未修改':'A paper can have at most 30 tags; this save would give it {0}. Remove some and save again; nothing was changed.',
  '文件夹不存在或已删除':"The folder doesn't exist or was already deleted",
  '附件名称需为1至200个字符，不能含路径分隔符或控制字符':'The attachment name must contain 1–200 characters and cannot include path separators or control characters.',
  '附件已被其他入口改名，请保留草稿后核对最新名称':'The attachment was renamed elsewhere. Keep your draft and review its latest name.',
  '文献不存在':'The paper does not exist.',
  '笔记不存在':'The note does not exist.',
  '请为实际修改的笔记字段提供编辑基线':'Provide the original values for the note fields being changed.',
  '只能修改笔记正文、标签、颜色或自由笔记页码':"Only note text, tags, color, or a free note's page number can be edited.",
  '之后已有其他笔记操作，不能撤销另一项修改':'A later note operation has occurred. This earlier change cannot be undone.',
  '没有可撤销的操作':'There is no operation to undo.',
  '没有可重做的操作':'There is no operation to redo.',
  '文献信息已变化，请重新核对：{0}':'The paper metadata has changed. Review these fields again: {0}',
  '笔记已被其他入口修改，请保留草稿并重新核对：{0}':'The note was changed elsewhere. Keep your draft and review these fields: {0}',
  '设置已被其他入口修改，请保留草稿并重新核对：{0}':'The settings were changed elsewhere. Keep your draft and review these fields: {0}',
  '历史笔记来源与服务端保存的结果不一致：{0}':'The history note source does not match the saved server result: {0}',
  '模型服务返回 HTTP {0}，请检查模型名称、密钥或服务额度':'The model service returned HTTP {0}. Check the model name, API key, or service quota.',
};
const english=value=>messages[value]??value;

test('the default formatter uses the existing i18n language selection, without another preference store',()=>{
  setLanguage('en');try{assert.equal(apiErrorMessage('取消'),'Cancel');}finally{setLanguage('zh');}
  assert.equal(apiErrorMessage('取消'),'取消');
});
test('exact localized errors take precedence over dynamic matching',()=>{
  const source='文献信息已变化，请重新核对：title';const calls=[];
  assert.equal(apiErrorMessage(source,value=>{calls.push(value);return value===source?'Exact conflict message':value;}),'Exact conflict message');assert.deepEqual(calls,[source]);
});
test('known 400, 404 and 409 paths retain the specific cause rather than a generic network label',async()=>{
  const cases=[
    [400,'每篇文献最多 30 个标签，本次保存后为 31 个；请减少后再保存，原资料未修改','A paper can have at most 30 tags; this save would give it 31. Remove some and save again; nothing was changed.'],
    [404,'文件夹不存在或已删除'],
    [400,'附件名称需为1至200个字符，不能含路径分隔符或控制字符'],
    [404,'文献不存在'],[404,'笔记不存在'],
    [400,'请为实际修改的笔记字段提供编辑基线'],[400,'只能修改笔记正文、标签、颜色或自由笔记页码'],
    [409,'笔记已被其他入口修改，请保留草稿并重新核对：content、tags','The note was changed elsewhere. Keep your draft and review these fields: content、tags'],
    [409,'附件已被其他入口改名，请保留草稿后核对最新名称'],
    [409,'之后已有其他笔记操作，不能撤销另一项修改'],
  ];
  let requests=0;
  for(const [status,detail,expected=messages[detail]] of cases){
    const fetch=async()=>{requests++;return {ok:false,status,json:async()=>({detail})};};
    const response=await fetch('/synthetic-api'),payload=await response.json(),error=new Error(apiErrorMessage(payload.detail,english));
    assert.equal(error.message,expected);assert.doesNotMatch(error.message,/network error/i);
  }
  assert.equal(requests,cases.length);
});
test('dynamic conflicts retain every interpolated field and any personal value verbatim',()=>{
  const value='title、我的原始名称 $& $1 {0}\n“精读笔记”';
  assert.equal(apiErrorMessage('文献信息已变化，请重新核对：'+value,english),'The paper metadata has changed. Review these fields again: '+value);
  assert.equal(apiErrorMessage('笔记已被其他入口修改，请保留草稿并重新核对：'+value,english),'The note was changed elsewhere. Keep your draft and review these fields: '+value);
  assert.equal(apiErrorMessage('设置已被其他入口修改，请保留草稿并重新核对：'+value,english),'The settings were changed elsewhere. Keep your draft and review these fields: '+value);
  assert.equal(apiErrorMessage('历史笔记来源与服务端保存的结果不一致：'+value,english),'The history note source does not match the saved server result: '+value);
});
test('only the emitted model HTTP form is localized and its status code is unchanged',()=>{
  for(const status of ['401','429','503'])assert.equal(apiErrorMessage('模型服务返回 HTTP '+status+'，请检查模型名称、密钥或服务额度',english),'The model service returned HTTP '+status+'. Check the model name, API key, or service quota.');
  const unrecognized='模型服务返回 HTTP unexpected，服务原始原因保留';assert.equal(apiErrorMessage(unrecognized,english),unrecognized);
});
test('Chinese mode and absent template translations preserve the exact known dynamic source text',()=>{
  for(const source of ['文献信息已变化，请重新核对：title、tags','笔记已被其他入口修改，请保留草稿并重新核对：content、tags','设置已被其他入口修改，请保留草稿并重新核对：model','历史笔记来源与服务端保存的结果不一致：quote','模型服务返回 HTTP 429，请检查模型名称、密钥或服务额度'])assert.equal(apiErrorMessage(source,value=>value),source);
});
test('unknown exceptions, provider details, whitespace and structured payloads are retained',()=>{
  for(const source of ['服务器自定义错误：保留我的文件名与内容','Provider quota failed: remaining=0','  未知故障\n第二行  ','','文献信息已变化，请重新核对：'])assert.equal(apiErrorMessage(source,english),source);
  const structured={message:'服务器原始对象',fields:['自定义内容']};assert.equal(apiErrorMessage(structured,english),structured);assert.equal(apiErrorMessage(null,english),null);
});
test('a missing or empty translator return cannot erase an actual error',()=>{
  const source='文献信息已变化，请重新核对：title';assert.equal(apiErrorMessage(source,()=>undefined),source);assert.equal(apiErrorMessage(source,()=>''),source);
});
test('undo and redo errors remain distinct exact messages',()=>{
  assert.equal(apiErrorMessage('没有可撤销的操作',english),'There is no operation to undo.');assert.equal(apiErrorMessage('没有可重做的操作',english),'There is no operation to redo.');
});
