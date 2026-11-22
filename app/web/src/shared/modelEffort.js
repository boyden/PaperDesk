// PD-NET-003 推理强度 (HOF-20261122-018/019): the one name of each reasoning effort level, shared by the model settings
// and the AI input box's model menu. '' is the service default (no parameter sent); "none" turns reasoning off; the
// other levels keep the providers' own English names (the same name does not mean the same cost across providers).
import {tr} from './i18n.js';

export function effortLabel(effort){
  if(!effort)return tr('默认');
  if(effort==='none')return tr('不推理');
  return {minimal:'Minimal',low:'Low',medium:'Medium',high:'High',xhigh:'Extra High',max:'Max'}[effort]||effort;
}
