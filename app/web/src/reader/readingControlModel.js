export function validatePageInput(value,pages){
  const text=String(value).trim(),page=Number(text);
  return !!text&&Number.isSafeInteger(page)&&page>=1&&page<=pages?{page,error:''}:{page:null,error:'请输入文档范围内的整数页码'};
}
