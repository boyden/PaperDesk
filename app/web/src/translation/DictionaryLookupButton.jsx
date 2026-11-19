import React from 'react';
import {BookOpen} from 'lucide-react';
import {tr} from '../shared/i18n';
import {ActionHint} from '../shared/ActionHint';
import {isLongSelection} from '../shared/selectionActions';
import {dictionaryChoices} from './dictionaryMenuModel';

// The toolbar owns one explicit lookup action. Source selection belongs to the
// result card; this button never opens a second menu or changes the provider.
export function DictionaryLookupButton({engines,selected,query='',disabled=false,disabledReason='',onLookup}){
  const current=dictionaryChoices(engines).find(item=>item.id===selected);
  const long=isLongSelection(query),blocked=disabled||long||!query.trim()||!current?.available;
  const reason=disabled?(disabledReason||tr('当前操作暂不可用')):long?tr('查词用于单词或短语'):!query.trim()?tr('请先选择单词或短语'):!current?tr('未选择词典'):!current.available?tr(current.disabled_reason):'';
  const source=current?tr(current.name)+' · '+tr(current.remote?'联网':'本机'):tr('未选择词典');
  const label=tr('查词')+' · '+source;
  return <ActionHint label={label} disabled={blocked} reason={reason}><button type="button" aria-label={label} disabled={blocked} onClick={()=>{if(!blocked)onLookup?.();}}><BookOpen size={16} aria-hidden="true"/></button></ActionHint>;
}
