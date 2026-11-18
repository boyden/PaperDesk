export const READER_MAIN_MIN=600;
export const READER_DOCK_MIN=1024;
export const READER_SIDE_DEFAULT=360;
export function readerPanelLayout({width,leftOpen=false,rightOpen=false,leftWidth=228,rightWidth=READER_SIDE_DEFAULT,lastOpened='right'}){
  const available=Math.max(0,Number(width)||0),result={left:'closed',right:'closed',main:available};
  const order=lastOpened==='left'?['right','left']:['left','right'];
  const open={left:leftOpen,right:rightOpen},sizes={left:leftWidth,right:rightWidth};
  for(const name of order){
    if(!open[name])continue;
    if(available>=READER_DOCK_MIN&&result.main-sizes[name]>=READER_MAIN_MIN){result[name]='docked';result.main-=sizes[name];}
    else result[name]='drawer';
  }
  if(result.left==='drawer'&&result.right==='drawer')result[lastOpened==='left'?'right':'left']='hidden';
  return result;
}
export function readReaderLayout(storage,paperId){
  const fallback={leftOpen:false,rightOpen:false,leftTab:'outline',rightTab:'notes',lastOpened:'right',rightWidth:READER_SIDE_DEFAULT};
  try{
    const value=JSON.parse(storage.getItem('paperdesk.reader.layout.'+paperId)||'null');if(!value||typeof value!=='object')return fallback;
    return {...fallback,leftOpen:value.leftOpen===true,rightOpen:value.rightOpen===true,leftTab:['outline','pages','search'].includes(value.leftTab)?value.leftTab:'outline',rightTab:['notes','figures','references','ai','translation','info'].includes(value.rightTab)?value.rightTab:'notes',lastOpened:value.lastOpened==='left'?'left':'right',rightWidth:Number.isFinite(value.rightWidth)?Math.max(280,Math.min(480,value.rightWidth)):READER_SIDE_DEFAULT};
  }catch{return fallback;}
}
export function actionableResume(opening,pages){
  const resume=opening?.resume;
  return ['stale','unknown_time','future_time'].includes(opening?.reason)&&Number.isInteger(resume?.page)&&resume.page>=1&&resume.page<=pages&&Number.isFinite(resume.offset)&&resume.offset>=0&&resume.offset<1?resume:null;
}
