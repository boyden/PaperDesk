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

test('translation task errors translate the status and nested segment/host without changing opaque values',()=>{
  const terms={
    '已取消；已完成译文保留。':'Cancelled; completed translations have been kept.',
    '第 {0} 页（请求 {1} / {2}）{3}':'Page {0} (request {1} / {2}): {3}',
    '{0}（请求地址：{1}）':'{0} (request host: {1})',
    '{0}（HTTP {1}）':'{0} (HTTP {1})',
    '词典暂时无法连接，请稍后重试。':'The dictionary cannot be reached right now. Retry later.',
    '无法连接 {0}。请检查网络，并在 设置 → AI 模型 中核对该服务的地址和密钥；请求未送达，可直接重试。':'Could not connect to {0}; check its network and settings. The request was not delivered.',
    '{0} 返回错误（HTTP {1}），本段未计为完成。':'{0} returned HTTP {1}; the segment was not completed.',
    '微软翻译 · 默认':'Microsoft Translator · Default',
  },translate=value=>terms[value]??value;
  assert.equal(apiErrorMessage('已取消；已完成译文保留。',translate),terms['已取消；已完成译文保留。']);
  const host='edge.example.org',source=`第 2 页（请求 3 / 45）微软翻译 · 默认（${host}） 返回错误（HTTP 503），本段未计为完成。`;
  assert.equal(apiErrorMessage(source,translate),'Page 2 (request 3 / 45): Microsoft Translator · Default (edge.example.org) returned HTTP 503; the segment was not completed.');
  const model='第 1 页（请求 1 / 3）无法连接 DeepSeek。请检查网络，并在 设置 → AI 模型 中核对该服务的地址和密钥；请求未送达，可直接重试。（请求地址：api.deepseek.com）';
  assert.equal(apiErrorMessage(model,translate),'Page 1 (request 1 / 3): Could not connect to DeepSeek; check its network and settings. The request was not delivered. (request host: api.deepseek.com)');
  assert.equal(apiErrorMessage('词典暂时无法连接，请稍后重试。（HTTP 302）',translate),'The dictionary cannot be reached right now. Retry later. (HTTP 302)');
  for(const value of [source,model,'词典暂时无法连接，请稍后重试。（HTTP 302）'])assert.equal(apiErrorMessage(value,value=>value),value);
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
  setLanguage('en');
  try{
    assert.equal(apiErrorMessage('模型服务返回 HTTP 429。请求过于频繁（限流），请稍后手动重试；未自动重发。'),'The model service returned HTTP 429. Too many requests (rate limited); retry later yourself. It was not resent automatically.');
    assert.equal(apiErrorMessage('模型服务返回 HTTP 402：Insufficient Balance。服务账户余额或额度不足，请在服务商控制台检查。'),"The model service returned HTTP 402: Insufficient Balance. The service account's balance or quota is used up; check it in the provider console.");
    const unrecognized='模型服务返回 HTTP unexpected，服务原始原因保留';assert.equal(apiErrorMessage(unrecognized),unrecognized);
  }finally{setLanguage('zh');}
});
// HOF-20261122-012 (PD-NET-003): the backend names the service the failed request was sent to; only local Ollama
// is told to check Ollama, and the English text keeps that service's name.
test('a failed model request names its own service in English too, and only local Ollama mentions Ollama',()=>{
  const connect=name=>'无法连接 '+name+'。请检查网络，并在 设置 → AI 模型 中核对该服务的地址和密钥；请求未送达，可直接重试。';
  setLanguage('en');
  try{
    for(const name of ['DeepSeek','OpenAI','Claude']){
      const shown=apiErrorMessage(connect(name));
      assert.equal(shown,'Could not connect to '+name+". Check the network, and check this service's address and key in Settings → AI model. The request was not delivered; you can retry directly.");
      assert.doesNotMatch(shown,/Ollama/);
    }
    assert.match(apiErrorMessage(connect('其他服务（llm.example.org）')),/^Could not connect to Other service \(llm\.example\.org\)\. /);
    assert.equal(apiErrorMessage('无法连接本机 Ollama。请确认 Ollama 正在运行并已下载所选模型；请求未送达，可直接重试。'),'Could not connect to local Ollama. Make sure Ollama is running and the selected model is downloaded. The request was not delivered; you can retry directly.');
    assert.equal(apiErrorMessage('DeepSeek 响应超时（等待 180 秒）；可缩小范围或更换模型，未自动重发。'),'DeepSeek did not respond in time (waited 180 seconds). Narrow the scope or choose another model; it was not resent automatically.');
    assert.equal(apiErrorMessage('本机 Ollama 响应超时；可缩小范围或更换模型，未自动重发。'),'Local Ollama did not respond in time. Narrow the scope or choose another model; it was not resent automatically.');
    assert.equal(apiErrorMessage('Claude 在回答完成前断开了连接；无法确认是否已处理，未自动重发。'),'Claude closed the connection before the answer was complete. Whether it was processed is unknown; it was not resent automatically.');
  }finally{setLanguage('zh');}
  for(const source of [connect('DeepSeek'),connect('其他服务（llm.example.org）'),'DeepSeek 响应超时（等待 180 秒）；可缩小范围或更换模型，未自动重发。'])assert.equal(apiErrorMessage(source),source,'Chinese mode keeps the backend text as is');
});
test('Chinese mode and absent template translations preserve the exact known dynamic source text',()=>{
  for(const source of ['文献信息已变化，请重新核对：title、tags','笔记已被其他入口修改，请保留草稿并重新核对：content、tags','设置已被其他入口修改，请保留草稿并重新核对：model','历史笔记来源与服务端保存的结果不一致：quote','模型服务返回 HTTP 429。请求过于频繁（限流），请稍后手动重试；未自动重发。'])assert.equal(apiErrorMessage(source,value=>value),source);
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

test('deleted-content cleanup errors use the selected language and retain the actual failure type',()=>{
 setLanguage('en');try{
  assert.equal(apiErrorMessage('文献已删除，但部分文件或分析缓存未能清理（PermissionError）；可重试清理'),'The paper was deleted, but some files or analysis cache could not be removed (PermissionError). Retry cleanup.');
  assert.equal(apiErrorMessage('部分文件或分析缓存仍未能清理（OperationalError），请检查文件权限后重试'),'Some files or analysis cache could not be removed (OperationalError). Check file permissions and retry.');
 }finally{setLanguage('zh');}
});
