import React from 'react';
import {Quote,X} from 'lucide-react';
import {tr} from '../shared/i18n';

// S06: removing draft context never mutates a previously sent source snapshot.
export function AiSelectionChip({text,onRemove}){
  if(!text)return null;
  return <div className="context-chip"><Quote size={12} aria-hidden="true"/><span>{text.slice(0,75)}</span><button type="button" aria-label={tr('移除选区')} title={tr('移除选区')} onClick={onRemove}><X size={12} aria-hidden="true"/></button></div>;
}
