import {tr} from './i18n';
import {answerFooter as parseAnswerFooter,markUnverifiable as markPages} from './aiAnswerFooterModel';

// The same pure parser is shared by answer bubbles and persisted-note projection.
export const answerFooter=(content='',entries=[])=>parseAnswerFooter(content,entries,tr('不可验证'));
export const markUnverifiable=(body,pages)=>markPages(body,pages,tr('不可验证'));
