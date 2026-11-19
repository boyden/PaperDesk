import {tr} from './i18n';

// Match only message forms emitted by the current backend and edit validators. Captured values are
// opaque: field identifiers, filenames and user content must never be translated.
const templates=[
  [/^页码应为1–([0-9]+)之间的整数。$/u,'页码应为1–{0}之间的整数。'],
  [/^文献信息已变化，请重新核对：([\s\S]+)$/u,'文献信息已变化，请重新核对：{0}'],
  [/^笔记已被其他入口修改，请保留草稿并重新核对：([\s\S]+)$/u,'笔记已被其他入口修改，请保留草稿并重新核对：{0}'],
  [/^设置已被其他入口修改，请保留草稿并重新核对：([\s\S]+)$/u,'设置已被其他入口修改，请保留草稿并重新核对：{0}'],
  [/^历史笔记来源与服务端保存的结果不一致：([\s\S]+)$/u,'历史笔记来源与服务端保存的结果不一致：{0}'],
  [/^模型服务返回 HTTP ([0-9]{3})，请检查模型名称、密钥或服务额度$/u,'模型服务返回 HTTP {0}，请检查模型名称、密钥或服务额度'],
];

export function apiErrorMessage(detail,translate=tr){
  if(typeof detail!=='string')return detail;
  const exact=translate(detail);
  if(typeof exact==='string'&&exact.trim()&&exact!==detail)return exact;
  for(const [pattern,template] of templates){
    const match=detail.match(pattern);if(!match)continue;
    const translated=translate(template),message=typeof translated==='string'&&translated.trim()?translated:template;
    return message.replace(/\{([0-9]+)\}/g,(placeholder,index)=>match[Number(index)+1]??placeholder);
  }
  return detail;
}
