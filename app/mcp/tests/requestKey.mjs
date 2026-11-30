import {createHash} from 'node:crypto';
export const requestKey=label=>'r1.'+String(Date.now()-1000).padStart(13,'0')+'.'+createHash('sha256').update(label).digest('hex').slice(0,32);
