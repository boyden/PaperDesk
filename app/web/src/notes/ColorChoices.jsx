import {tr} from '../shared/i18n';
import React from 'react';
import {markColors} from '../shared/annotationColors.js';
export function ColorChoices({value,onChange}){return <div className="mark-colors" role="group" aria-label={tr("标注颜色")}>{Object.entries(markColors).map(([key,color])=><button key={key} type="button" className={value===key?'active':''} style={{background:color}} aria-label={{yellow:tr("黄色"),blue:tr("蓝色"),pink:tr("粉色"),purple:tr("紫色"),orange:tr("橙色")}[key]} aria-pressed={value===key} onClick={()=>onChange(key)}/>)}</div>;}
