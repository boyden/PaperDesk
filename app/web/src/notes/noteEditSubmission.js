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
