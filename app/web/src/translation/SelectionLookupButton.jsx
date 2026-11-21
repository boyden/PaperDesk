import React from 'react';
import {Languages} from 'lucide-react';
import {tr} from '../shared/i18n';
import {ActionHint} from '../shared/ActionHint';
import {selectionIntent} from '../shared/selectionActions';
import {dictionaryChoices} from './dictionaryMenuModel';

// The toolbar's single "look up or translate" entry (PD-SEL-006). The task is
// classified locally on render; one click calls only that task's default
// service once. An unavailable default disables the entry with its reason and
// never falls back to the other service.
// The default service for one mode, and why it cannot run (empty when it can).
export function selectionService(mode,{dictionaryEngines={},dictionaryEngine,translationEngines={},translationEngine}){
  if(mode==='dictionary'){
    const current=dictionaryChoices(dictionaryEngines).find(item=>item.id===dictionaryEngine);
    return {name:current?.name||'',reason:!current?tr('未选择词典'):current.available?'':tr(current.disabled_reason)};
  }
  const current=translationEngines[translationEngine];
  return {name:current?.name||'',reason:!current?tr('未选择翻译来源'):current.available===false?tr(current.disabled_reason||'此来源暂不可用'):''};
}

export function selectionLookupTarget({query='',...sources}){
  const intent=selectionIntent(query);
  if(!intent)return {intent:null,reason:tr('请先选择文字')};
  const service=selectionService(intent,sources);
  return {intent,service:service.name,reason:service.reason};
}

export function SelectionLookupButton({disabled=false,disabledReason='',onActivate,...sources}){
  const target=selectionLookupTarget(sources),reason=disabled?(disabledReason||tr('当前操作暂不可用')):target.reason,blocked=!!reason;
  const label=tr('查词与翻译')+(target.intent&&target.service?' · '+tr(target.intent==='dictionary'?'查词':'翻译')+' · '+tr(target.service):'');
  return <ActionHint label={label} disabled={blocked} reason={reason}><button type="button" aria-label={label} disabled={blocked} onClick={()=>{if(!blocked)onActivate?.(target.intent);}}><Languages size={16} aria-hidden="true"/></button></ActionHint>;
}
