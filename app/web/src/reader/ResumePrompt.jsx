import React from 'react';
import {RotateCcw,X} from 'lucide-react';
import {tr} from '../shared/i18n';
import {ActionHint} from '../shared/ActionHint';

// Resume-reading prompt that lives in the free middle area of the primary PDF toolbar.
// Narrowing is pure CSS (container query on this wrapper, in em so zoom is respected):
// drop the note, then shorten the button to "续读", then show only the icon.
// The full page text stays as the accessible name and hover/focus hint at every width.
export function ResumePrompt({resume,onResume,onDismiss}){
  if(!resume)return null;
  const full=tr`继续上次阅读 · 第${resume.page}页`;
  return <div className="toolbar-resume" role="status">
    <span className="toolbar-resume-note">{tr("已从头打开")}</span>
    <ActionHint label={full}><button type="button" className="toolbar-resume-action" aria-label={full} onClick={onResume}><RotateCcw size={14} aria-hidden="true"/><span className="toolbar-resume-full" aria-hidden="true">{full}</span><span className="toolbar-resume-short" aria-hidden="true">{tr("续读")}</span></button></ActionHint>
    <button type="button" className="toolbar-resume-close" aria-label={tr("收起续读提示")} title={tr("收起续读提示")} onClick={onDismiss}><X size={14} aria-hidden="true"/></button>
  </div>;
}
