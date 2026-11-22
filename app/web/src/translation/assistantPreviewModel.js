// PD-AI-001 / PD-NET-001 (HOF-20261121-009): what the AI question preview shows before Send. The backend decides
// the scope, the token budget and whether a token exists; these helpers only describe it and plan a narrower scope.
import {tr} from '../shared/i18n.js';

/** True for an assistant question preview (not a translation or dictionary task). */
export const isQuestionPreview=preview=>preview?.engine==='ai'&&!!preview?.coverage;

/** One line naming the sent scope: full text only when every page in the paper is sent with text. */
export function coverageLabel(coverage){
  if(!coverage)return '';
  const sent=coverage.text_pages?.length||0,total=coverage.total_pages||0;
  if(coverage.kind==='selection')return tr`仅发送选区（第 ${(coverage.pages||[]).join('、')} 页）`;
  if(coverage.kind==='figure')return tr`图表及第 ${(coverage.pages||[]).join('、')} 页文字`;
  if(coverage.full)return tr`全文 ${sent}/${total} 页`;
  const missing=coverage.missing_pages?.length?tr`；第 ${coverage.missing_pages.join('、')} 页无可提取文字，不计为已发送`:'';
  return tr`覆盖 ${sent}/${total} 页`+missing;
}

const number=value=>Number(value||0).toLocaleString('en-US');

/** The token estimate line: input estimate against the usable budget of the model window. */
export function budgetLabel(budget){
  if(!budget)return '';
  return tr`估算输入约 ${number(budget.input_tokens)} token；模型窗口 ${number(budget.window)} token，预留回答 ${number(budget.output_reserve)} token，正文可用 ${number(Math.max(0,budget.available))} token`;
}

/** Over the budget: the numbers the user needs to narrow the scope. */
export function overBudgetLabel(preview){
  const b=preview?.budget;
  if(!b||b.fits)return '';
  return tr`内容放不下：共 ${preview.total_pages} 页，正文约 ${number(b.context_tokens)} token，可用 ${number(Math.max(0,b.available))} token，超出 ${number(b.excess)} token。请选择页码范围或章节后重新预览；不会自动删减或发送。`;
}

/** Pages of a narrowing choice: {kind:'pages',from,to} or {kind:'chapters',chapters:[index]}. */
export function scopePages(scope,chapters=[],total=0){
  if(scope?.kind==='pages'){const from=Number(scope.from),to=Number(scope.to);return Number.isInteger(from)&&Number.isInteger(to)&&from>=1&&to>=from&&to<=total?Array.from({length:to-from+1},(_,i)=>from+i):[];}
  if(scope?.kind==='chapters'){const pages=new Set();for(const index of scope.chapters||[]){const c=chapters[index];if(c)for(let n=c.start;n<=c.end;n++)pages.add(n);}return [...pages].sort((a,b)=>a-b);}
  return Array.from({length:total},(_,i)=>i+1);
}

/** Estimated page-text tokens of a narrowing choice and whether it fits the current available budget; a guide only,
 *  the backend checks again when the user re-previews. */
export function scopeEstimate(preview,scope){
  const pages=scopePages(scope,preview?.chapters||[],preview?.total_pages||0),tokens=new Map((preview?.page_tokens||[]).map(p=>[p.page,p.tokens]));
  const total=pages.reduce((sum,page)=>sum+(tokens.get(page)||0),0);
  return {pages,tokens:total,fits:pages.length>0&&total<=(preview?.budget?.available||0)};
}

/** Ticked history ids after toggling one turn. */
export function toggledHistory(history=[],id){
  return history.filter(h=>h.id===id?!h.selected:h.selected).map(h=>h.id);
}
