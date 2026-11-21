// Local uploads waiting for the user's decision (PD-LIB-001 按实际标题查重/批量与恢复). The server judges every file with
// the same rule as the browser extension and keeps a waiting file staged, so this list is read from
// GET /api/imports/pending and survives closing the dialog or reloading. Nothing is written before the user decides,
// and the server re-checks the library right before it writes.

// The choices one waiting upload offers, given the candidate the user picked (`chosen`, a paper id):
// 'title': check the edited title, or do not import. 'same_title': one candidate is the target already; with several
// nothing is chosen until the user picks one (never automatic). Replace for a target with a PDF, add PDF for one
// without; keep is always there; import as a new paper only when no same-title paper is left.
export function pendingChoices(item,chosen=''){
  const p=item?.pending||item;
  if(!p||!p.kind)return {target:null,actions:[]};
  if(p.kind==='title')return {target:null,actions:['check','keep']};
  const papers=p.papers||[];
  if(!papers.length)return {target:null,actions:['import','keep']};
  const target=papers.length===1?papers[0]:papers.find(paper=>paper.id===chosen)||null;
  return {target,actions:[target?(target.has_pdf?'replace':'attach'):'choose','keep']};
}

// Heading and explanation of one waiting upload (Chinese source strings; the caller passes them through tr).
export function pendingText(item){
  const p=item?.pending||item||{};
  if(p.kind==='title')return {
    heading:'确认论文标题',
    detail:p.reason==='mismatch'?'识别到的标题不一致，请确认论文实际标题后检查；确认前不会导入。':'未能可靠识别论文标题（文件名不作标题），请填写论文实际标题后检查；确认前不会导入。',
    changed:'',
  };
  const papers=p.papers||[];
  return {
    heading:papers.length?'已存在同标题文献':'同标题文献已不在文献库',
    detail:!papers.length?'可作为新文献导入，或不导入。'
      :papers.length>1?'有多篇同标题文献，请选择要替换 PDF 的一篇。'
      :papers[0].has_pdf?'替换后旧 PDF 不保留，旧笔记位置可能无法定位。':'这篇文献还没有 PDF，可把此 PDF 添加给它。',
    changed:p.changed?'文献库中的同标题文献已变化，请重新确认。':'',
  };
}

// The request body for one choice; replace/attach carry the chosen paper and the revision the user saw.
export function resolveBody(action,{target=null,title=''}={}){
  if(action==='check')return {action,title};
  if(action==='replace'||action==='attach')return {action,paper_id:target?.id||'',revision:target?.revision||''};
  return {action};
}

// Candidate titles offered as one-click fills for the title field.
export function titleOptions(item){
  const p=item?.pending||item||{};
  return [...new Set([p.suggestion,...(p.alternatives||[])].filter(Boolean))];
}

// A candidate's byline: up to three authors (with "等" when more) and the year.
export function candidateByline(paper,more='等'){
  const authors=(paper.authors||[]).join(', ')+(paper.more_authors?' '+more:'');
  return [authors,paper.year].filter(Boolean).join(' · ');
}

// The server's list merged with the result of one choice: written, kept or vanished items leave the list; a still
// pending one is replaced by its fresh state (new candidates, `changed`).
export function afterDecision(items,id,result){
  if(result?.status==='pending')return items.map(item=>item.id===id?{...item,...result.pending,id}:item);
  return items.filter(item=>item.id!==id);
}
