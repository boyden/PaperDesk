// In-place paper edits (PD-LIB-004/006, PD-RDR-002). Same validation, CAS and conflict rules as the full form;
// I/O is injected so the rules are testable without a server.
import {planPaperEdit,paperEditSubmission,paperEditSnapshot,paperTagText,distinctTagCount,PAPER_TAG_LIMIT} from '../shared/paperEditModel.js';

export const TAG_LIMIT=PAPER_TAG_LIMIT;

// values: only the fields of this editor. keepMine re-bases on the reviewed latest version after a conflict.
export async function saveInlineFields({paper,values,load,save,keepMine=null}){
  const latest=await load(paper.id);
  const baseline=keepMine||paper;
  const plan=planPaperEdit(baseline,{...baseline,...values},latest);
  if(plan.conflicts.length)return {status:'conflict',conflicts:plan.conflicts,latest};
  if(!Object.keys(plan.patch).length)return {status:'unchanged',paper:latest};
  return {status:'saved',paper:await save(latest,paperEditSubmission(plan.patch,latest))};
}

// One tag added or removed on top of the latest stored set, so another window's new tags are never overwritten.
export function nextTags(current,{add,remove}){
  let next=current.filter(tag=>tag!==remove);
  if(add!=null){
    const value=paperTagText(add);
    if(!value)throw new Error('请输入标签');
    if(!next.some(tag=>tag.toLocaleLowerCase()===value.toLocaleLowerCase()))next=[...next,value];
  }
  if(distinctTagCount(next)>TAG_LIMIT)throw new Error('文献标签最多 30 个，请减少后再保存');
  return next;
}

export async function saveTagChange({paper,add=null,remove=null,load,save,attempts=2}){
  for(let attempt=1;;attempt++){
    const latest=await load(paper.id),current=paperEditSnapshot(latest).tags,next=nextTags(current,{add,remove});
    if(JSON.stringify(next)===JSON.stringify(current))return {status:'unchanged',paper:latest};
    try{return {status:'saved',paper:await save(latest,paperEditSubmission({tags:next},latest))};}
    catch(error){if(error?.status===409&&attempt<attempts)continue;throw error;}
  }
}
