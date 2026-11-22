// Submit only user edits, with the exact values this form originally displayed.
export function settingsEditSubmission(baseline,draft,fields){
  const patch={},expected_fields={};
  for(const key of fields)if(draft[key]!==baseline[key]){patch[key]=draft[key];expected_fields[key]=baseline[key];}
  for(const key of ['api_key','translation_key','dictionary_key'])if(typeof draft[key]==='string'&&draft[key].trim())patch[key]=draft[key];
  for(const key of ['clear_key','clear_translation_key','clear_dictionary_key'])if(draft[key]===true)patch[key]=true;
  if(Object.keys(expected_fields).length)patch.expected_fields=expected_fields;
  if(['api_key','translation_key','dictionary_key','clear_key','clear_translation_key','clear_dictionary_key'].some(key=>key in patch))patch.expected_revision=baseline.settings_revision||'';
  return patch;
}
