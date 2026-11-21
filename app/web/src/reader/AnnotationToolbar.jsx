import {tr} from '../shared/i18n';
import React from 'react';
import {Undo2,Redo2,TextCursor,Type,Square,Circle,Minus,MoveUpRight,PenLine} from 'lucide-react';
import {ActionHint} from '../shared/ActionHint';
import {ColorChoices} from '../notes/ColorChoices';

// PD-NTE-003 tools in one row of icon buttons (QA A13): select text, text note, shapes and free pen. '' is text selection.
export const ANNOTATION_TOOLS=[['', '选择文字',TextCursor],['text','文字标注',Type],['rect','矩形',Square],['ellipse','椭圆',Circle],['line','直线',Minus],['arrow','箭头',MoveUpRight],['pen','自由笔迹',PenLine]];

/** The expanded annotation strip holds only annotation controls: tools, colours, undo/redo. View options live in the top-bar View menu. */
export function AnnotationToolbar({tool,onTool,color,onColor,history={undo:0,redo:0},onReplay}){
  return <div className="reader-detail-tools" role="toolbar" aria-label={tr("标注工具")}>
    <div className="annotation-tool-group" role="group" aria-label={tr("PDF 标注工具")}>{ANNOTATION_TOOLS.map(([key,label,Icon])=><ActionHint key={key||'select'} label={tr(label)}><button type="button" className={'tool-btn'+(tool===key?' pressed':'')} aria-label={tr(label)} aria-pressed={tool===key} onClick={()=>onTool(key)}><Icon size={16} aria-hidden="true"/></button></ActionHint>)}</div>
    <span className="toolbar-divider"/><ColorChoices value={color} onChange={onColor}/>
    <span className="toolbar-divider"/>
    <ActionHint label={tr("撤销")+' · Ctrl/Cmd+Z'}><button type="button" className="tool-btn" aria-label={tr("撤销")} disabled={!history.undo} onClick={()=>onReplay('undo')}><Undo2 size={16} aria-hidden="true"/></button></ActionHint>
    <ActionHint label={tr("重做")+' · Ctrl/Cmd+Shift+Z'}><button type="button" className="tool-btn" aria-label={tr("重做")} disabled={!history.redo} onClick={()=>onReplay('redo')}><Redo2 size={16} aria-hidden="true"/></button></ActionHint>
  </div>;
}
