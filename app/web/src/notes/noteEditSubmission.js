const fields=['content','tags','color','page'];
export function noteEditSubmission(baseline,values){
  const patch={},expected_fields={};
  for(const key of fields){
    if(!(key in values))continue;
    const before=key==='tags'?[...(baseline.tags||[])]:baseline[key]??(key==='content'?'':'');
    if(JSON.stringify(values[key])===JSON.stringify(before))continue;
    patch[key]=values[key];expected_fields[key]=before;
  }
  return Object.keys(patch).length?{...patch,expected_fields}:{};
}

// A confirmed write may be followed by a failed list refresh. Keep the personal
// projection in step with the written body, while retaining the immutable source.
export function noteRecordAfterWrite(record,values,receipt={}){
  const saved={...record,...values,...receipt};
  if('content' in values&&typeof record.personal_content==='string')saved.personal_content=saved.content;
  return saved;
}
