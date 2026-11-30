import {noteEditorDraft,parseNoteTags} from './noteEditorModel.js';
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
// Three-way fields: unchanged fields follow the other editor. Conflicting bodies
// retain both verbatim; the user reviews that combined body before its only write.
function combine(base,mine,other){
  const next={...mine};
  for(const key of ['content','tags','color','page','kind']){
    if(same(mine[key],other[key]))continue;
    if(same(mine[key],base[key]))next[key]=other[key];
    else if(!same(other[key],base[key])){
      if(key==='content')next[key]=[other[key],mine[key]].filter(value=>value!=='').join('\n\n');
      if(key==='tags')next[key]=parseNoteTags([...parseNoteTags(other[key]),...parseNoteTags(mine[key])]).join(', ');
    }
  }
  return next;
}
export function mergeNoteConflict(base,mine,current,held,label){
  let result=combine(noteEditorDraft(base,label),mine,noteEditorDraft(current,label));
  if(held?.draft){
    // The durable draft may be a third, not-yet-saved input. Include it once,
    // relative to its own baseline rather than mistaking it for saved content.
    const pending={...held.draft},stored=noteEditorDraft(current,label);
    const baseline=noteEditorDraft(held.record||base,label);
    for(const key of ['content','tags','color','page','kind']){
      if(same(pending[key],mine[key])||same(pending[key],stored[key]))pending[key]=baseline[key];
    }
    result=combine(baseline,result,pending);
  }
  return result;
}

export function sameNoteDraft(left,right){return ['content','tags','color','page','kind'].every(key=>same(left[key],right[key]));}
