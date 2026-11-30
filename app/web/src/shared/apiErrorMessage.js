import {tr} from './i18n';

// Match only message forms emitted by the current backend and edit validators. Captured values are
// opaque: field identifiers, filenames and user content must never be translated.
const templates=[
  [/^请求失败 \(([0-9]{3})\)$/u,'请求失败 ({0})'],
  [/^无法连接 (.+)。请检查网络和此翻译服务的地址；请求未送达，可直接重试。$/u,'无法连接 {0}。请检查网络和此翻译服务的地址；请求未送达，可直接重试。',[0]],
  [/^(.+) 账户余额或额度不足（HTTP ([0-9]{3})）。$/u,'{0} 账户余额或额度不足（HTTP {1}）。',[0]],
  [/^(.+) 拒绝了凭据（HTTP ([0-9]{3})），请检查此服务的密钥。$/u,'{0} 拒绝了凭据（HTTP {1}），请检查此服务的密钥。',[0]],
  [/^(.+) 限流（HTTP 429），稍后重新预览缺译段再重试。$/u,'{0} 限流（HTTP 429），稍后重新预览缺译段再重试。',[0]],
  [/^(.+) 返回错误（HTTP ([0-9]{3})），本段未计为完成。$/u,'{0} 返回错误（HTTP {1}），本段未计为完成。',[0]],
  [/^(.+) 响应超时，当前段是否已处理未知；不会自动重发。$/u,'{0} 响应超时，当前段是否已处理未知；不会自动重发。',[0]],
  [/^(.+) 连接中断，当前段是否已处理未知；不会自动重发。$/u,'{0} 连接中断，当前段是否已处理未知；不会自动重发。',[0]],
  [/^恢复提交结果待启动时核对，暂存和恢复点已保留（(.+)）$/u,'恢复提交结果待启动时核对，暂存和恢复点已保留（{0}）'],
  [/^恢复的文件未能写入，回到恢复前状态也失败；暂存、已放置文件和恢复点已保留，启动时重试（(.+)）$/u,'恢复的文件未能写入，回到恢复前状态也失败；暂存、已放置文件和恢复点已保留，启动时重试（{0}）'],
  [/^旧恢复日志缺少可靠事务凭据或结构无效，提交结果未判定；原备份、暂存及恢复点已保留：(.+)$/u,'旧恢复日志缺少可靠事务凭据或结构无效，提交结果未判定；原备份、暂存及恢复点已保留：{0}'],
  [/^页码应为1–([0-9]+)之间的整数。$/u,'页码应为1–{0}之间的整数。'],
  [/^文献信息已变化，请重新核对：([\s\S]+)$/u,'文献信息已变化，请重新核对：{0}'],
  [/^笔记已被其他入口修改，请保留草稿并重新核对：([\s\S]+)$/u,'笔记已被其他入口修改，请保留草稿并重新核对：{0}'],
  [/^设置已被其他入口修改，请保留草稿并重新核对：([\s\S]+)$/u,'设置已被其他入口修改，请保留草稿并重新核对：{0}'],
  [/^历史笔记来源与服务端保存的结果不一致：([\s\S]+)$/u,'历史笔记来源与服务端保存的结果不一致：{0}'],
  [/^文献已删除，但部分文件或分析缓存未能清理（([A-Za-z]+)）；可重试清理$/u,'文献已删除，但部分文件或分析缓存未能清理（{0}）；可重试清理'],
  [/^部分文件或分析缓存仍未能清理（([A-Za-z]+)），请检查文件权限后重试$/u,'部分文件或分析缓存仍未能清理（{0}），请检查文件权限后重试'],
  [/^旧 PDF 备份仍未能删除（([A-Za-z]+)），请检查文件权限后重试$/u,'旧 PDF 备份仍未能删除（{0}），请检查文件权限后重试'],
  [/^每篇文献最多 30 个标签，本次保存后为 ([0-9]+) 个；请减少后再保存，原资料未修改$/u,'每篇文献最多 30 个标签，本次保存后为 {0} 个；请减少后再保存，原资料未修改'],
  [/^这篇文献已有仅大小写不同的旧标签（([\s\S]+)），保存会将它们合并；请先删除不需要的写法后再保存，原资料未修改$/u,'这篇文献已有仅大小写不同的旧标签（{0}），保存会将它们合并；请先删除不需要的写法后再保存，原资料未修改'],
  [/^批量加标签未应用：([0-9]+) 篇文献加入后将超过每篇 30 个标签；请减少后再试，所有文献均未修改$/u,'批量加标签未应用：{0} 篇文献加入后将超过每篇 30 个标签；请减少后再试，所有文献均未修改'],
  [/^PDF 未能写入，替换已取消；原 PDF 暂未复原，重启 PaperDesk 后会自动恢复，笔记和阅读位置未改动（([A-Za-z]+)）$/u,'PDF 未能写入，替换已取消；原 PDF 暂未复原，重启 PaperDesk 后会自动恢复，笔记和阅读位置未改动（{0}）'],
  [/^PDF 未能写入，替换已取消；原 PDF、笔记和阅读位置未改动（([A-Za-z]+)）$/u,'PDF 未能写入，替换已取消；原 PDF、笔记和阅读位置未改动（{0}）'],
  [/^备份中的数据无法合并（([A-Za-z]+)），未做任何修改$/u,'备份中的数据无法合并（{0}），未做任何修改'],
  [/^恢复失败，文献库未修改（([A-Za-z]+)）$/u,'恢复失败，文献库未修改（{0}）'],
  [/^恢复点未能生成，恢复没有开始，文献库未修改（([A-Za-z]+)）$/u,'恢复点未能生成，恢复没有开始，文献库未修改（{0}）'],
  [/^恢复的文件未能写入，已回到恢复前的文献库（([A-Za-z]+)）$/u,'恢复的文件未能写入，已回到恢复前的文献库（{0}）'],
  [/^恢复的文件未能写入，回到恢复前状态也失败；请用恢复点手动恢复（([A-Za-z]+)）$/u,'恢复的文件未能写入，回到恢复前状态也失败；请用恢复点手动恢复（{0}）'],
  // HOF-20261121-012 r3: Claude declined (category is Anthropic's identifier, kept as is); an unreadable answer names the protocol.
  [/^Claude 拒绝了这个请求（类别：([\s\S]+)）；未自动重试，可换个问法或换用其他模型$/u,'Claude 拒绝了这个请求（类别：{0}）；未自动重试，可换个问法或换用其他模型'],
  [/^模型返回为空或格式不符合所选服务的接口（([A-Za-z ]+)）$/u,'模型返回为空或格式不符合所选服务的接口（{0}）'],
  // HOF-20261122-012 (PD-NET-003): a failed model request names the service it was sent to (backend
  // service.request_failure); {0} is that service's name, and only "其他服务（host）" / "本机 Ollama" are translated.
  [/^无法连接 (.+)。请检查网络，并在 设置 → AI 模型 中核对该服务的地址和密钥；请求未送达，可直接重试。$/u,'无法连接 {0}。请检查网络，并在 设置 → AI 模型 中核对该服务的地址和密钥；请求未送达，可直接重试。',[0]],
  [/^(.+) 响应超时（等待 ([0-9]+) 秒）；可缩小范围或更换模型，未自动重发。$/u,'{0} 响应超时（等待 {1} 秒）；可缩小范围或更换模型，未自动重发。',[0]],
  [/^(.+) 响应超时；可缩小范围或更换模型，未自动重发。$/u,'{0} 响应超时；可缩小范围或更换模型，未自动重发。',[0]],
  [/^(.+) 在回答完成前断开了连接；无法确认是否已处理，未自动重发。$/u,'{0} 在回答完成前断开了连接；无法确认是否已处理，未自动重发。',[0]],
];

// A service name inside a message: "其他服务（host）" keeps its host; the others are names or exact entries.
function serviceName(value,translate){
  const other=value.match(/^其他服务（(.+)）$/u);
  if(!other){
    const located=value.match(/^(.+)（([^（）]+)）$/u);
    const name=located?translate(located[1]):null;
    return located&&name!==located[1]?name+' ('+located[2]+')':translate(value);
  }
  const template=translate('其他服务（{0}）');
  return (typeof template==='string'&&template.trim()?template:'其他服务（{0}）').replace('{0}',other[1]);
}

// A failed AI question (HOF-20261121-009): the provider's own text ({1}) is shown as is, only the hint is translated.
const ASSISTANT_HINTS=['内容超过模型实际窗口；未自动重发，请缩小页码范围或章节后再发送。','指定模型不可用；请在 设置 → AI 模型 中选择可用的模型，不会自动改用其他模型。',
  '请在 设置 → AI 模型 中检查 API 密钥。','服务账户余额或额度不足，请在服务商控制台检查。','请求过于频繁（限流），请稍后手动重试；未自动重发。','请检查模型名称、密钥或服务额度。',
  '此密钥没有使用该模型或接口的权限，请在服务商控制台检查。','服务暂时不可用或过载，请稍后手动重试；未自动重发。'];
const escaped=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
for(const hint of ASSISTANT_HINTS){
  templates.push([new RegExp('^模型服务返回 HTTP ([0-9]{3})：([\\s\\S]+)。'+escaped(hint)+'$','u'),'模型服务返回 HTTP {0}：{1}。'+hint]);
  templates.push([new RegExp('^模型服务返回 HTTP ([0-9]{3})。'+escaped(hint)+'$','u'),'模型服务返回 HTTP {0}。'+hint]);
}

export function apiErrorMessage(detail,translate=tr){
  // Fetch failures have browser-specific text; do not relabel cancellation or HTTP responses.
  const networkFailure=!(detail&&typeof detail==='object'&&(detail.name==='AbortError'||detail.status!=null));
  // Keep canonical API text for locale changes. Ordinary structured objects are
  // not error envelopes and keep their existing pass-through behavior.
  if(detail instanceof Error||detail&&typeof detail==='object'&&typeof detail.rawMessage==='string')
    detail=typeof detail.rawMessage==='string'?detail.rawMessage:detail.message;
  if(typeof detail!=='string')return detail;
  if(networkFailure&&['Failed to fetch','Load failed','NetworkError when attempting to fetch resource.'].includes(detail))
    detail='网络连接失败，请重试。';
  const exact=translate(detail);
  if(typeof exact==='string'&&exact.trim()&&exact!==detail)return exact;
  // Task envelopes contain opaque page/count/host data. Project the inner
  // canonical error through this same translator instead of displaying raw Chinese.
  const unit=detail.match(/^第 ([0-9]+) 页（请求 ([0-9]+) \/ ([0-9]+)）([\s\S]+)$/u);
  const addressed=detail.match(/^([\s\S]+)（请求地址：([^（）]+)）$/u);
  const http=detail.match(/^([\s\S]+)（HTTP ([0-9]{3})）$/u);
  const envelope=unit?['第 {0} 页（请求 {1} / {2}）{3}',[unit[1],unit[2],unit[3],apiErrorMessage(unit[4],translate)]]:
    addressed?['{0}（请求地址：{1}）',[apiErrorMessage(addressed[1],translate),addressed[2]]]:
    http?['{0}（HTTP {1}）',[apiErrorMessage(http[1],translate),http[2]]]:null;
  if(envelope){
    const translated=translate(envelope[0]),format=typeof translated==='string'&&translated.trim()?translated:envelope[0];
    return format.replace(/\{([0-9]+)\}/g,(_,index)=>envelope[1][Number(index)]);
  }
  for(const [pattern,template,services=[]] of templates){
    const match=detail.match(pattern);if(!match)continue;
    const translated=translate(template),message=typeof translated==='string'&&translated.trim()?translated:template;
    return message.replace(/\{([0-9]+)\}/g,(placeholder,index)=>{
      const value=match[Number(index)+1];
      return value===undefined?placeholder:services.includes(Number(index))?serviceName(value,translate):value;
    });
  }
  return detail;
}
