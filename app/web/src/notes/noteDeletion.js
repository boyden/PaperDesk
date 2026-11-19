export function removeDeletedNote(notes,id){return notes.filter(note=>note.id!==id);}
export function restoreDeletedNote(notes,note){return [...notes.filter(item=>item.id!==note.id),note];}
export function deletionReceipt(note,result){
  return {note:JSON.parse(JSON.stringify(note)),seq:result?.note_id===note.id&&result?.paper_id===note.paper_id&&Number.isSafeInteger(result.history_seq)&&result.history_seq>0?result.history_seq:null};
}
/** Only the server can atomically check that this deletion is still the top. */
export async function undoNoteDeletion(receipt,request){
  if(!receipt?.seq||!receipt.note?.paper_id)throw Error('无法核对此次删除，未执行撤销。');
  return request('/papers/'+encodeURIComponent(receipt.note.paper_id)+'/history/undo',{method:'POST',body:JSON.stringify({expected_seq:receipt.seq})});
}
export function createNoteDeleteRunner(){
  let pending=null;
  return {run(action){if(pending)return pending;pending=Promise.resolve().then(action).finally(()=>{pending=null;});return pending;}};
}
