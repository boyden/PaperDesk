import {createAnalysisLoader,createAnalysisWait,immediateAnalysisKinds,pollAnalysis} from './analysisLoader.js';
import {AnalysisStatus,AnalysisWaitHint} from './AnalysisStatus';
import {saveInlineFields} from '../library/inlinePaperEdit.js';
import {InlineField} from '../library/InlineEdit.jsx';
import {noteEditSubmission,noteRecordAfterWrite} from '../notes/noteEditSubmission';
import {readReaderZoom,writeReaderZoom} from './readerZoomPreference.js';
import {AiSelectionChip} from './AiSelectionChip';
import {tr,useLanguage,getLanguage} from '../shared/i18n';
import {readerLayoutCommand} from './readerLayoutCommand.js';
import {readerOpeningCollapse,readerPanelLayout,readerPanelResizeBounds,readReaderLayout,readReaderWidths,saveReaderLayout,saveReaderWidth,READER_WIDTHS_KEY,actionableResume} from './readerPanelLayout';
import {ReaderPanelResizer} from './ReaderPanelResizer';
import {ReaderExportMenu} from './ReaderExportMenu';
import {ReaderTabStrip} from './ReaderTabStrip';
import {readReaderTabOrder,saveReaderTabOrder,READER_TAB_ORDER_KEY} from './readerTabOrder.js';
import {ReaderViewMenu} from './ReaderViewMenu';
import {AnnotationToolbar} from './AnnotationToolbar';
import {readReaderAppearance,saveReaderAppearance,readerAppearanceClasses} from './readerAppearance';
import {McpCommandNotice,nextFrames,useMcpReaderLink} from './McpReaderControl';
import {layoutNeedsGuard} from './mcpReaderLink';
import {figureContext as createFigureContext,resolveFigureContext} from './figureContext';
import {NoteEditor} from '../notes/NoteEditor.jsx';
import {NoteReading} from '../notes/NoteReading.jsx';
import React,{useState,useEffect,useLayoutEffect,useRef,useCallback,useMemo} from 'react';
import {NotebookPen,Settings,FileText,X,Sparkles,PanelLeftOpen,PanelLeftClose,PanelRightClose,PanelRightOpen,Highlighter,Quote,Languages,ScanLine,Image,Link,Send,LoaderCircle,Pencil,ArrowLeft,ShieldCheck,Copy,Pin,Maximize2,Search,Globe} from 'lucide-react';
import {PdfDocument} from './PdfDocument';
import {createReadingProgressSession} from './readingProgressSession';
import {FigureViewer} from './FigureViewer';
import {ReaderNavigation} from './ReaderNavigation';
import {ReadingControls} from './ReadingControls';
import {nextViewRotation} from './readingControlModel';
import {ResumePrompt} from './ResumePrompt';
import {SelectionToolbar} from './SelectionToolbar';
import {SelectionTranslation} from '../translation/SelectionTranslation.jsx';
import {SelectionLookupButton} from '../translation/SelectionLookupButton';
import {ActionHint} from '../shared/ActionHint';
import {SelectionSettingsMenu} from '../translation/SelectionSettingsMenu';
import {isLongSelection,mergeSelection} from '../shared/selectionActions';
import {UserRequestPreview} from '../translation/UserRequestPreview';
import {AiChatMessage,AiPendingQuestion} from './AiChatMessage';
import {answerFooter} from '../shared/aiAnswerFooter.js';
import {ACTIVE,askFailure,clearSentDraft,mergeStream,nearBottom,newRunId,pendingAsk,planFailure,plannedState,pollDelay,progressState,reconcilePending} from './aiPendingAsk.js';
import {readIncludeHistory} from '../shared/aiHistoryPreference.js';
import {AiModelPicker} from './AiModelPicker';
import {currentModel,modelChoiceField,previewModelChanged} from './aiModelChoice.js';
import {readWebSearch,saveWebSearch,webSearchField,webSearchState} from './aiWebSearch.js';
import {AiScopePrompt,overCapacityLine} from './AiScopePrompt';
import {questionKeyAction} from './questionKeys.js';
import {runAskedQuestion,runReviewedRequest} from '../shared/requestPreviewActions';
import {runForegroundTranslation} from '../translation/remoteTranslationClient';
import {ReferencePopup,ReferencePopover,ReferenceRow} from './ReferenceCards';
import {parseReferenceLabels} from '../shared/referenceLinks';
import {copyPaperLink} from '../shared/paperRoutes';
import './reader-ux.css';
import {FigureCatalog,FigureRegionEditor} from './FigureCatalog';
import {catalogFigures} from './figureEditing';
import {api,json,Markdown,Modal,SideEmpty,cropURL} from '../shared/ui';
import {AiSuggestions,ReaderInfo} from './ReaderTools';
import {TranslationPanel} from '../translation/TranslationPanel';
import {NotesPanel} from '../notes/NotesPanel';
import {announceSavedNote,panelFiltersShowing,NOTE_PANEL_CONDITIONS} from '../notes/savedNoteReveal.js';
import {currentFileNotes,isOldFileAnchor,OLD_FILE_REASON} from '../notes/noteAnchorModel.js';
import {choosePdfFile,replacePdf,replacePdfMessage} from '../library/replacePdf.js';

// Follow-up questions keep their context: recent turns go with each question unless the user turns this off
// (remembered per browser; an unreadable or blocked storage falls back to on).
export function ReaderPage({ initial, folders, onClose, notify, onUpdate, onPdfReplaced }) {
  // The PDF this reader opened (PD-REF-003): sent with every position, note and figure write so that a write from a
  // reader of a replaced PDF is refused instead of landing on the new file.
  const pdfSha=initial.sha256||'';
  const language=useLanguage();
  const opening=useRef(initial.opening_position).current;
  const [layoutPreference,setLayoutPreference]=useState(()=>readReaderLayout(localStorage,initial.id));
  const [readerWidth,setReaderWidth]=useState(()=>window.innerWidth);
  // QA A30: a narrow window opens with drawer panels collapsed so the PDF shows; never saved, ended per side by its first toggle.
  const [openingCollapse,setOpeningCollapse]=useState(()=>readerOpeningCollapse(layoutPreference,window.innerWidth));
  const endOpeningCollapse=name=>setOpeningCollapse(v=>v[name]?{...v,[name]:false}:v);
  const navigationOpen=layoutPreference.leftOpen&&!openingCollapse.left,side=layoutPreference.rightOpen&&!openingCollapse.right,navigationMode=layoutPreference.leftTab,tab=layoutPreference.rightTab;
  const [resizeLayout,setResizeLayout]=useState(null);
  const setNavigationOpen=value=>{endOpeningCollapse('left');panelResizeStart.current=null;setResizeLayout(null);setPanelPreview(null);setLayoutPreference(v=>{const open=typeof value==='function'?value(v.leftOpen):value;return {...v,leftOpen:open,...(open?{lastOpened:'left'}:{})};});if(value===false)requestAnimationFrame(()=>readerRef.current?.querySelector('.navigation-toggle')?.focus({preventScroll:true}));};
  const setSide=value=>{endOpeningCollapse('right');panelResizeStart.current=null;setResizeLayout(null);setPanelPreview(null);setLayoutPreference(v=>{const open=typeof value==='function'?value(v.rightOpen):value;return {...v,rightOpen:open,...(open?{lastOpened:'right'}:{})};});if(value===false)requestAnimationFrame(()=>readerRef.current?.querySelector('.reader-side-toggle')?.focus({preventScroll:true}));};
  const setNavigationMode=value=>setLayoutPreference(v=>({...v,leftTab:value}));
  const setTab=value=>setLayoutPreference(v=>({...v,rightTab:value}));
  // Tab order is one browser-wide preference (PD-RDR-002); the selected tab above stays per paper.
  const [tabOrder,setTabOrder]=useState(()=>readReaderTabOrder(localStorage));
  function reorderTabs(next){setTabOrder(next);if(!saveReaderTabOrder(localStorage,next))notify(tr('未能记住标签顺序，本次仍按新顺序显示'));}
  const [panelPreview,setPanelPreview]=useState(null);
  const panelResizeStart=useRef(null);
  const panelLayout=readerPanelLayout({width:readerWidth,leftOpen:navigationOpen,rightOpen:side,leftWidth:panelPreview?.left??layoutPreference.leftWidth,rightWidth:panelPreview?.right??layoutPreference.rightWidth,lastOpened:layoutPreference.lastOpened,resizeLayout});
  function keepDrawerLayout(){setResizeLayout(panelLayout.left==='drawer'||panelLayout.right==='drawer'?{left:panelLayout.left,right:panelLayout.right}:null);}
  useEffect(()=>{const reset=()=>{panelResizeStart.current=null;setPanelPreview(null);setResizeLayout(null);};window.addEventListener('resize',reset);return()=>window.removeEventListener('resize',reset);},[]);
  function commitPanelWidth(name,width){keepDrawerLayout();setLayoutPreference(value=>({...value,[name+'Width']:name==='right'&&width===null?360:width}));saveReaderWidth(localStorage,name,width);setPanelPreview({[name==='left'?'right':'left']:panelLayout[(name==='left'?'right':'left')+'Width']});panelResizeStart.current=null;}
  // During a gesture the other side keeps the width it showed when the gesture began (PD-RDR-003 一次只改所拖侧), even
  // where a temporarily narrow window had cut it below its preference.
  const panelHandle=name=>{const bounds=readerPanelResizeBounds({...panelLayout,width:readerWidth,side:name,layout:panelLayout[name]});return <ReaderPanelResizer side={name} layout={panelLayout[name]} width={panelLayout[name+'Width']} min={bounds.min} max={bounds.max} onResizeStart={()=>{documentRef.current?.preserveResizePosition();panelResizeStart.current={preview:panelPreview,layout:resizeLayout};setResizeLayout({left:panelLayout.left,right:panelLayout.right});setPanelPreview({left:panelLayout.leftWidth,right:panelLayout.rightWidth});}} onPreview={width=>setPanelPreview(value=>({...value,[name]:width}))} onCommit={width=>commitPanelWidth(name,width)} onCancel={()=>{const start=panelResizeStart.current;if(!start)return;setPanelPreview(start.preview);setResizeLayout(start.layout);panelResizeStart.current=null;}}/>;};
  const navVisible=['docked','drawer'].includes(panelLayout.left),sideVisible=['docked','drawer'].includes(panelLayout.right),drawerOpen=panelLayout.left==='drawer'||panelLayout.right==='drawer';
  const resume=actionableResume(opening,initial.pages);
  const [p,setP]=useState(initial),[page,setPage]=useState(opening.initial_page),[info,setInfo]=useState(null),[resumeDismissed,setResumeDismissed]=useState(false);
  const readingSession=useRef(null),readyStatusChecked=useRef(false),leaveWithoutPosition=useRef(false);
  const [notes, setNotes] = useState([]), [zoom, setZoom] = useState(()=>readReaderZoom(localStorage,initial.id).zoom),[zoomMode,setZoomMode]=useState(()=>readReaderZoom(localStorage,initial.id).mode), [appearance,setAppearance]=useState(()=>readReaderAppearance(localStorage)),[fullscreen,setFullscreen]=useState(false);
  // PD-RDR-004: this reader's temporary view rotation; memory only, so a refresh or reopen shows the PDF's own orientation.
  const [rotation,setRotation]=useState(0);
  // Notes anchored to a replaced PDF stay in the list but are never drawn on this file (PD-REF-003).
  const pdfNotes=useMemo(()=>currentFileNotes(notes),[notes]);
  const [replacingPdf,setReplacingPdf]=useState(false);
  const [selectionAction,setSelectionAction]=useState(null),[dismissedTranslation,setDismissedTranslation]=useState('');
  const [readerSettings,setReaderSettings]=useState(null),[lookupEngine,setLookupEngine]=useState(''),[readerSettingsError,setReaderSettingsError]=useState(''),[readerSettingsBusy,setReaderSettingsBusy]=useState(false);
  const settingsGeneration=useRef(0),notesGeneration=useRef(0),figuresGeneration=useRef(0),referencesGeneration=useRef(0),translationsGeneration=useRef(0),analysis=useRef(null);
  const settingsTrigger=useRef(null);
  const [selectionRequest,setSelectionRequest]=useState(null),[selectionSettings,setSelectionSettings]=useState(false);
  const [selection, setSelection] = useState(null), [cropMode, setCropMode] = useState(false), [anonymousPin,setAnonymousPin]=useState(null);
  const [noteModal,setNoteModal]=useState(null),[readingNote,setReadingNote]=useState(null);
  const noteGuard=useRef(null),paperInfoGuard=useRef(null),noteReadGeneration=useRef(0);
  const registerPaperInfoGuard=useCallback(value=>{paperInfoGuard.current=value;},[]);
  const [figures, setFigures] = useState([]), [figuresLoaded, setFiguresLoaded] = useState(false), [refs, setRefs] = useState({ items: [] }), [analysisState, setAnalysisState] = useState({}), [search, setSearch] = useState(''), [results, setResults] = useState([]);
  const [searchState,setSearchState]=useState({query:'',current:0,total:0,pending:false});
  // Each open request (toolbar button, Ctrl/Cmd+F) refocuses the left-panel search input; the query and hits stay (PD-RDR-011).
  const [searchFocus,setSearchFocus]=useState(0);
  const [messages, setMessages] = useState([]), [question, setQuestion] = useState(''), [aiBusy, setAiBusy] = useState(false), [requestPreview, setRequestPreview] = useState(null), [aiSelection, setAiSelection] = useState('');
  // PD-AI-001 模型选择: this reader's model for its next questions; null = the settings default, kept in memory only.
  const [modelChoice,setModelChoice]=useState(null),aiModels=readerSettings?.ai_models||[],currentAiModel=currentModel(aiModels,modelChoice);
  // HOF-20261121-013: one send at a time (a held Enter or a double click never sends twice); the scope choice of a
  // question not even compaction fits. HOF-20261122-003: whether earlier turns go along is read at each send from the
  // per-browser preference set in Settings → AI 模型 (shared/aiHistoryPreference.js); the input box has no control for it.
  const asking=useRef(false),[scopePrompt,setScopePrompt]=useState(null);
  // HOF-20261122-001: the panel follows a new question and its answer only while the reader stays at the bottom.
  const followAnswer=useRef(true),[cancelling,setCancelling]=useState(null);
  // Streamed-answer polls stop when the reader closes (HOF-20261122-024); the run itself goes on and is saved as usual.
  const remoteTranslation=useRef(null);
  useEffect(()=>()=>{remoteTranslation.current?.controller.abort();remoteTranslation.current=null;},[p.id]);
  const mounted=useRef(true);useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  // 联网搜索 (aiWebSearch.js): off by default, remembered per browser, usable only for a model with web tools and no figure.
  const [webSearch,setWebSearch]=useState(()=>readWebSearch(localStorage));
  function toggleWebSearch(){setWebSearch(v=>{const next=!v;saveWebSearch(localStorage,next);return next;});}
  // HOF-20261121-013 r2: questions sent but not yet in the saved chat (sending, failed or uncertain), oldest first.
  const [pendingAsks,setPendingAsks]=useState([]);
  const [aiFigure, setAiFigure] = useState(null);
  const webState=webSearchState(currentAiModel,{figure:!!aiFigure});
  // PD-AI-001 键盘: no send while empty, while a request runs, or while the chosen model is not configured.
  const sendBlocked=aiBusy?tr('正在等待模型回应'):!question.trim()?tr('请输入问题'):currentAiModel&&!currentAiModel.available?tr(currentAiModel.reason):'';
  const [closingReader,setClosingReader]=useState(false);
  const [panMode,setPanMode]=useState(false),[panRange,setPanRange]=useState({left:false,right:false});
  const [figureCapture,setFigureCapture]=useState(undefined),[figureEdit,setFigureEdit]=useState(null),[figuresLoading,setFiguresLoading]=useState(true);
  const pin=layoutPreference.pinnedFigureId?figures.find(f=>f.id===layoutPreference.pinnedFigureId)||null:anonymousPin;
  const setPin=figure=>{setAnonymousPin(figure&&!figure.id?figure:null);setLayoutPreference(v=>({...v,pinnedFigureId:figure?.id||null}));};
  useEffect(()=>{if(figuresLoading||!figuresLoaded)return;if(layoutPreference.pinnedFigureId&&!figures.some(f=>f.id===layoutPreference.pinnedFigureId)){setPin(null);notify(tr('固定图表已隐藏或删除，已取消固定'));}if(figureContextState?.id&&!figures.some(f=>f.id===figureContextState.id))setFigureContextState(null);},[figures,figuresLoading,figuresLoaded]);
  const [figureContextState,setFigureContextState]=useState(null),[aiSelectionPage,setAiSelectionPage]=useState(page),[aiSelectionSegments,setAiSelectionSegments]=useState([]);
  const {figure:figureView,items:figureSequence,index:figureIndex}=resolveFigureContext(figureContextState,figures);
  const catalog=useMemo(()=>catalogFigures(figures),[figures]);
  const setFigureView=(figure,collection=catalog)=>setFigureContextState(figure?createFigureContext(figure,figures,collection):null);
  const [drawTool,setDrawTool]=useState(''),[markColor,setMarkColor]=useState('yellow'),[noteFilter,setNoteFilter]=useState('all'),[noteConditions,setNoteConditions]=useState(NOTE_PANEL_CONDITIONS),[revealNote,setRevealNote]=useState(null),[activeNote,setActiveNote]=useState(null);
  const [history,setHistory]=useState({undo:0,redo:0}),[referenceView,setReferenceView]=useState(null),[referenceCard,setReferenceCard]=useState(null),[flash,setFlash]=useState(null);
  const [translations,setTranslations]=useState([]),[translationsReady,setTranslationsReady]=useState(false),[help,setHelp]=useState(false),[folded,setFolded]=useState(true);
  const documentRef = useRef(null),readerRef=useRef(null),flashTimer=useRef(null),historyBusy=useRef(false),lastActive=useRef(0),selectionGuard=useRef(null);
  const creationTokens=useRef(new Map());
  function creationToken(key){if(!creationTokens.current.has(key))creationTokens.current.set(key,crypto.randomUUID());return creationTokens.current.get(key);}
  const [translationSlot,setTranslationSlot]=useState(null),[translationError,setTranslationError]=useState(''),[historyOverlay,setHistoryOverlay]=useState(false);
  const bodyRef=useRef(null),sideScroll=useRef(null),tabScrollPositions=useRef({});
  const [visitedTabs,setVisitedTabs]=useState(()=>new Set(['notes','translation']));
  useEffect(()=>{if(sideVisible)setVisitedTabs(v=>v.has(tab)?v:new Set([...v,tab]));},[tab,sideVisible]);
  useLayoutEffect(()=>{const target=panelLayout.right==='drawer'?'.reader-side [role=tab][aria-selected=true]':panelLayout.left==='drawer'?'.reader-navigation [role=tab][aria-selected=true]':null;if(!target)return;const frame=requestAnimationFrame(()=>readerRef.current?.querySelector(target)?.focus({preventScroll:true}));return()=>cancelAnimationFrame(frame);},[panelLayout.left,panelLayout.right]);
  useLayoutEffect(()=>{const body=bodyRef.current,controls=body.querySelector('.reading-controls'),canvas=body.querySelector('.reader-canvas');const measure=()=>{setReaderWidth(body.getBoundingClientRect().width);if(controls)canvas.style.setProperty('--reader-controls-height',controls.getBoundingClientRect().height+'px');};measure();const observer=new ResizeObserver(measure);observer.observe(body);if(controls)observer.observe(controls);return()=>observer.disconnect();},[]);
  useEffect(()=>saveReaderLayout(localStorage,initial.id,layoutPreference),[layoutPreference]);
  // Another tab finished a resize: adopt its widths so the latest completed change wins everywhere (PD-RDR-003 r3).
  useEffect(()=>{const sync=event=>{if(event.key===READER_WIDTHS_KEY){panelResizeStart.current=null;setPanelPreview(null);setResizeLayout(null);setLayoutPreference(value=>({...value,...readReaderWidths(localStorage)}));}if(event.key===READER_TAB_ORDER_KEY)setTabOrder(readReaderTabOrder(localStorage));};window.addEventListener('storage',sync);return()=>window.removeEventListener('storage',sync);},[]);
  useLayoutEffect(()=>{if(sideVisible&&sideScroll.current)sideScroll.current.scrollTop=tabScrollPositions.current[tab]||0;},[tab,sideVisible]);
  const guardSelection=action=>selectionGuard.current?selectionGuard.current(action):action();
  const guardEditors=action=>{const next=()=>paperInfoGuard.current?paperInfoGuard.current.requestLeave(action):action();return noteGuard.current?noteGuard.current(next):next();};
  const guardReading=action=>guardEditors(()=>guardSelection(action));
  const noteView=useRef(null);noteView.current={open:sideVisible,tab,filters:{category:noteFilter,...noteConditions}};
  const changeTab=(key,focus=false)=>{if(key===tab)return;guardEditors(()=>{tabScrollPositions.current[tab]=sideScroll.current?.scrollTop||0;setTab(key);if(focus)requestAnimationFrame(()=>readerRef.current?.querySelector('#reader-tab-'+key)?.focus({preventScroll:true}));});};
  const selectionMode=selectionRequest&&selection&&selectionRequest.key===selection.key?selectionRequest.mode:null;
  const selectionCardVisible=!!selectionMode&&!selectionRequest.closed&&!cropMode&&!drawTool&&!panMode&&!requestPreview&&!noteModal&&!referenceView&&!figureView&&!historyOverlay;
  useEffect(()=>{
    if(!selection||selectionAction!=='translate'||!isLongSelection(selection.quote)||dismissedTranslation===selection.key||selectionRequest||cropMode||drawTool||panMode||requestPreview||noteModal||referenceView||figureView)return;
    const timer=setTimeout(()=>setSelectionRequest({key:selection.key,mode:'translate_selection',automatic:true}),400);
    return()=>clearTimeout(timer);
  },[selection,selectionAction,dismissedTranslation,selectionRequest,cropMode,drawTool,panMode,requestPreview,noteModal,referenceView,figureView]);
  const closeFigure=useCallback(()=>setFigureContextState(null),[]);
  const observePage=useCallback(n=>{setPage(n);readingSession.current?.queue();},[]);
  function markReading(event){lastActive.current=Date.now();readingSession.current?.activity(typeof event==='string'?event:event.type);}
  const readerReady=useCallback(async()=>{analysis.current?.afterReady();mcpLink.current?.ready();if(readyStatusChecked.current)return;readyStatusChecked.current=true;if(initial.status!=='unread')return;try{const current=await api('/papers/'+initial.id);if(current.status==='unread'){const saved=await api('/papers/'+initial.id,json({status:'reading',expected_fields:{status:'unread'}},'PATCH'));setP(v=>({...v,...saved}));}}catch(e){try{const latest=await api('/papers/'+initial.id);setP(v=>({...v,...latest}));if(latest.status==='unread')notify(e.message);}catch{notify(e.message);}}},[]);
  const loadNotes=async()=>{const id=++notesGeneration.current;const [rows,currentHistory]=await Promise.all([api('/notes?paper_id='+p.id),api(`/papers/${p.id}/history`)]);if(id===notesGeneration.current){setNotes(rows);setHistory(currentHistory);}return rows;};
  const loadTranslations=async()=>{const id=++translationsGeneration.current;try{const rows=await api(`/papers/${p.id}/translations`);if(id===translationsGeneration.current){setTranslations(rows);setTranslationsReady(true);setTranslationError('');}}catch(e){if(id===translationsGeneration.current)setTranslationError(e.message);throw e;}};
  // Architecture 06 D4: 202 progress while the analysis process works, then the complete result; a failure keeps its retry flag.
  const fetchAnalysis=async(kind,generation,id)=>{
    const mark=value=>{if(id===generation.current&&!analysis.current?.signal.aborted)setAnalysisState(v=>({...v,[kind]:typeof value==='function'?value(v[kind]):value}));};
    mark(value=>value?.status==='failed'?{...value,retrying:true}:{status:'loading'});
    try{
      const result=await pollAnalysis({request:()=>api(`/papers/${p.id}/${kind}`),signal:analysis.current?.signal,onProgress:mark});
      mark(null);return result;
    }catch(e){
      if(e.name!=='AbortError')mark({status:'failed',error:e.rawMessage||e.message,retryable:e.analysisFailed?!!e.retryable:true});
      throw e;
    }
  };
  const loadFigures=async()=>{const id=++figuresGeneration.current;setFiguresLoading(true);try{const {items}=await fetchAnalysis('figures',figuresGeneration,id);if(id===figuresGeneration.current&&!analysis.current?.signal.aborted){setFigures(items);setFiguresLoaded(true);}return items;}finally{if(id===figuresGeneration.current&&!analysis.current?.signal.aborted)setFiguresLoading(false);}};
  const loadReferences=async()=>{const id=++referencesGeneration.current;const result=await fetchAnalysis('references',referencesGeneration,id);if(id===referencesGeneration.current&&!analysis.current?.signal.aborted)setRefs(result);return result;};
  // Figures/references are off the opening path (architecture 06 D1): idle after PDF ready, or when actually needed.
  if(!analysis.current)analysis.current=createAnalysisLoader({loaders:{figures:()=>loadFigures(),references:()=>loadReferences()},prioritize:kind=>api(`/papers/${p.id}/analysis/prioritize`,json({kind}))});
  const retryAnalysis=kind=>analysis.current.ensure(kind,{priority:true,refresh:true}).catch(()=>{});
  // The write is already confirmed; a refresh failure belongs to the catalog, not the editor.
  const refreshFigures=()=>analysis.current.ensure('figures',{refresh:true}).catch(()=>{});
  const [analysisWaitState,setAnalysisWaitState]=useState(null),analysisWait=useRef(null);
  if(!analysisWait.current)analysisWait.current=createAnalysisWait({loader:analysis.current,onChange:setAnalysisWaitState});
  useEffect(()=>()=>analysis.current?.destroy(),[]);
  useEffect(()=>{for(const kind of immediateAnalysisKinds({tab,sideOpen:side,pinnedFigureId:layoutPreference.pinnedFigureId}))analysis.current.ensure(kind,{priority:true}).catch(()=>{});},[tab,side,layoutPreference.pinnedFigureId]);
  useEffect(()=>{loadTranslations().catch(e=>notify(e.message));refreshReaderSettings().then(s=>setLookupEngine(value=>value||s.dictionary_provider||'youdao_dict')).catch(e=>notify(e.message));},[]);
  useEffect(()=>{const refresh=()=>refreshReaderSettings().catch(()=>{});window.addEventListener('focus',refresh);return()=>window.removeEventListener('focus',refresh);},[]);
  useEffect(() => { loadNotes().catch(e => notify(e.message)); api('/papers/' + p.id + '/chats').then(list=>{setMessages(list);resumeRuns(list);}).catch(e => notify(e.message)); }, []);
  useEffect(()=>{
    const session=createReadingProgressSession({position:()=>documentRef.current?.position(),pdfSha,write:body=>api('/papers/'+initial.id+'/reading-position',json(body)),onSaved:saved=>{if(mounted.current)setP(v=>({...v,...saved}));},onError:error=>notify(error.message)});readingSession.current=session;
    const leaving=()=>{if(leaveWithoutPosition.current)return;const body=session.pendingSnapshot();if(body)fetch('/api/papers/'+initial.id+'/reading-position',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),keepalive:true}).catch(()=>{});};window.addEventListener('pagehide',leaving);
    const timer=setInterval(()=>{if(!document.hidden&&lastActive.current&&Date.now()-lastActive.current<60000)api('/papers/'+initial.id+'/activity',json({seconds:20})).catch(()=>{});},20000);
    return()=>{if(readingSession.current===session){session.destroy();readingSession.current=null;}window.removeEventListener('pagehide',leaving);clearInterval(timer);clearTimeout(flashTimer.current);};
  },[]);
  useEffect(()=>{if(noteModal||requestPreview||referenceView||figureView)setDismissedTranslation(selection?.key||'');},[noteModal,requestPreview,referenceView,figureView]);
  useEffect(()=>saveReaderAppearance(localStorage,appearance),[appearance]);
  useEffect(()=>{const sync=()=>setFullscreen(document.fullscreenElement===readerRef.current);document.addEventListener('fullscreenchange',sync);return()=>document.removeEventListener('fullscreenchange',sync);},[]);
  useEffect(() => {
    const key = e => {
      if(e.isComposing||e.keyCode===229)return;
      if(document.querySelector('.modal-backdrop,[data-reader-export-menu-open="true"],[data-reader-view-menu-open="true"],[data-note-popover-open="true"]'))return;
      if(document.querySelector('[data-dictionary-menu-open="true"]')||e.key==='Escape'&&document.querySelector('[data-action-hint-open="true"]'))return;
      if (e.target.closest('.figure-viewer') || figureEdit || noteModal || requestPreview || referenceView || help || e.defaultPrevented || e.target.closest('input,textarea,select,[contenteditable="true"]')) return;
      if(e.key==='Escape'){if(!selectionSettings&&!selectionCardVisible&&!cropMode&&!drawTool&&(panelLayout.left==='drawer'||panelLayout.right==='drawer')){e.preventDefault();panelLayout.right==='drawer'?guardEditors(()=>setSide(false)):setNavigationOpen(false);return;}if(selectionSettings){e.preventDefault();setSelectionSettings(false);settingsTrigger.current?.focus();return;}if(selectionCardVisible)return;setFigureCapture(undefined);setCropMode(false);setDrawTool('');clearSelection();return;}
      const inDocument=!!e.target.closest('.paperdesk-viewer-scroll');
      if(inDocument&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='f'){e.preventDefault();openSearch();return;}
      if(inDocument&&e.altKey&&['KeyQ','KeyW','Digit0'].includes(e.code)){e.preventDefault();if(e.code==='KeyQ')setNavigationOpen(!navVisible);else if(e.code==='KeyW')guardEditors(()=>setSide(!sideVisible));else fitPdf();return;}
      if(inDocument&&e.altKey&&e.code==='KeyR'){e.preventDefault();setFigureCapture(undefined);setPanMode(false);setDrawTool('');setCropMode(v=>!v);return;}
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();replay(e.shiftKey?'redo':'undo');return;}
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();replay('redo');return;}
      if(e.altKey||e.ctrlKey||e.metaKey)return;
      if(!inDocument)return;
      if(e.shiftKey&&/^(Arrow|Home|End|Page)/.test(e.key))return; // Preserve native keyboard text selection.
      if(panMode&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();markReading('scroll');documentRef.current?.panBy(e.key==='ArrowLeft'?-160:160);return;}
      if (['PageDown','PageUp','ArrowLeft','ArrowRight','Home','End'].includes(e.key)) {
        e.preventDefault();
        go(e.key === 'Home' ? 1 : e.key === 'End' ? p.pages : page + (['PageDown','ArrowRight'].includes(e.key) ? 1 : -1));
      }
    };
    document.addEventListener('keydown',key);return () => document.removeEventListener('keydown',key);
  }, [page,figureView,figureEdit,noteModal,requestPreview,referenceView,help,history,panMode,selectionSettings,selectionCardVisible,cropMode,drawTool,panelLayout.left,panelLayout.right]);

  function closeReader(){guardReading(performCloseReader);}
  function performCloseReader() {
    if(closingReader)return;
    setClosingReader(true);
    // Normal navigation does not wait for the position request. Transfer the session to its final
    // background flush so an in-flight write can still drain newer activity after this reader unmounts.
    const session=readingSession.current;readingSession.current=null;
    session?.flush().catch(()=>{}).finally(()=>session.destroy());
    onClose();
  }
  // fraction/x are stored page coordinates (x only for a located point); the viewer maps them through a view rotation.
  const go = (n, fraction = 0,interaction='navigate',x) => { markReading(interaction);const next = Math.min(p.pages,Math.max(1,n)); documentRef.current?.jumpTo(next,fraction,x); setPage(next); };
  // PD-MCP-006: AI commands reuse these controllers and guards. Moving the view for MCP is not reading activity.
  const [mcpWaiting,setMcpWaiting]=useState(null),mcpHost=useRef(null);
  mcpHost.current={
    state:()=>p.pages>=1?{paper_id:p.id,page,page_count:p.pages,zoom:Math.round(zoom),left_open:navigationOpen,right_open:side,left_width:Math.round(panelLayout.leftWidth),right_width:Math.round(panelLayout.rightWidth),left_tab:navigationMode,right_tab:tab,left_mode:panelLayout.left,right_mode:panelLayout.right,visible:document.visibilityState==='visible',focused:document.hasFocus()}:null,
    selection:()=>{const segments=(selection?.segments?.length?selection.segments:selection?[{page:selection.page,quote:selection.quote}]:[]).filter(s=>Number.isInteger(s.page)&&s.page>0&&s.quote).map(s=>({page:s.page,quote:s.quote}));return segments.length?{segments}:null;},
    run:(command,proceed)=>{if(command.kind==='layout'&&layoutNeedsGuard(command.patch,{rightVisible:sideVisible,rightTab:tab}))guardEditors(proceed);else proceed();},
    apply:async command=>{
      if(command.kind==='layout'){
        const patch=command.patch;
        const targetLayout=readerLayoutCommand(patch,{...panelLayout,width:readerWidth,leftOpen:navigationOpen,rightOpen:side,lastOpened:layoutPreference.lastOpened});
        documentRef.current?.preserveResizePosition();panelResizeStart.current=null;
        setPanelPreview({left:targetLayout.leftWidth,right:targetLayout.rightWidth});setResizeLayout({left:targetLayout.left,right:targetLayout.right});
        if(patch.fit_width)fitPdf();else if('zoom' in patch)changeZoom(patch.zoom);
        if(patch.right_tab&&patch.right_tab!==tab)tabScrollPositions.current[tab]=sideScroll.current?.scrollTop||0;
        for(const name of ['left','right'])if(name+'_open' in patch)endOpeningCollapse(name);
        setLayoutPreference(v=>({...v,...('left_open' in patch?{leftOpen:patch.left_open,...(patch.left_open?{lastOpened:'left'}:{})}:{}),...('right_open' in patch?{rightOpen:patch.right_open,...(patch.right_open?{lastOpened:'right'}:{})}:{}),
          ...('left_width' in patch?{leftWidth:patch.left_width}:{}),...('right_width' in patch?{rightWidth:patch.right_width}:{}),...(patch.right_tab?{rightTab:patch.right_tab}:{})}));
        for(const side of ['left','right'])if(side+'_width' in patch)saveReaderWidth(localStorage,side,patch[side+'_width']);
        await nextFrames();notify(tr('AI连接已调整阅读器布局'));return;
      }
      const target=command.target;
      if(target?.page){
        const next=Math.min(p.pages,Math.max(1,target.page));await documentRef.current?.jumpTo(next,target.fraction||0);setPage(next);
        if(target.rects?.length){setFlash({page:next,rects:target.rects});clearTimeout(flashTimer.current);flashTimer.current=setTimeout(()=>setFlash(null),2200);}
        await nextFrames();notify(tr`AI连接已将阅读器移到第 ${next} 页`);
      }
    },
    onWaiting:(command,controls)=>setMcpWaiting(command?{command,controls}:null),
  };
  const mcpLink=useMcpReaderLink(mcpHost,[page,zoom,layoutPreference,panelLayout.left,panelLayout.right,panelLayout.leftWidth,panelLayout.rightWidth,selection]);
  const clearSelection=useCallback(()=>{const clear=()=>{setSelection(null);setSelectionRequest(null);setSelectionSettings(false);setRequestPreview(current=>current?.mode==='dictionary'?null:current);setDismissedTranslation('');window.getSelection()?.removeAllRanges();};if(selectionGuard.current)selectionGuard.current(clear);else clear();},[]);
  function changePanMode(value){setPanMode(value);setDrawTool('');setCropMode(false);}
  const changeZoom=value=>{setZoomMode('manual');setZoom(Math.min(400,Math.max(25,Number(value)||100)));};
  function fitPdf(){setZoomMode('fit');setZoom(100);documentRef.current?.fitWidth();}
  useEffect(()=>{writeReaderZoom(localStorage,p.id,zoomMode,zoom);},[p.id,zoomMode,zoom]);
  async function saveHighlight() { if (!selection) return; try { await api('/notes', json({ paper_id:p.id,pdf_sha256:pdfSha,page,kind:'highlight',color:markColor,...selection,creation_token:creationToken('highlight:'+selection.key) })); await loadNotes(); setSelection(null); window.getSelection()?.removeAllRanges(); notify(tr("高亮已保存")); } catch (e) { notify(e.message); } }
  function compose(n=null,k='excerpt'){guardEditors(()=>{setDismissedTranslation(selection?.key||'');setNoteModal({...(!n?{page,...selection}:n),paper_id:n?.paper_id||p.id,pdf_sha256:pdfSha,kind:n?.kind||k,color:n?.color||markColor,draft_key:crypto.randomUUID()});});}
  async function saveNote(values,record){
    const result=record.id?await api('/notes/'+record.id,json(noteEditSubmission(record,values),'PATCH')):await api('/notes',json({paper_id:p.id,pdf_sha256:record.pdf_sha256||pdfSha,page:record.page??page,quote:record.quote||'',rects:record.rects||[],segments:record.segments||[],geometry:record.geometry||{},...values,creation_token:record.draft_key}));
    let saved=noteRecordAfterWrite(record,values,result);
    try{const rows=await loadNotes();saved=rows.find(note=>note.id===(result.id||record.id))||saved;}catch{notify(tr('笔记已保存，列表暂未刷新；重新打开笔记即可查看。'));}
    return saved;
  }
  async function viewSavedNote(id){
    const generation=++noteReadGeneration.current;
    try{const latest=await loadNotes();if(!mounted.current||generation!==noteReadGeneration.current)return;const original=latest.find(n=>n.id===id);if(!original)throw Error(tr('笔记已删除'));guardEditors(()=>setReadingNote(original));}
    catch(e){if(mounted.current&&generation===noteReadGeneration.current)notify(e.message);}
  }
  function locateAiNoteSource(part,source){
    if(!source.pdf_sha256||source.pdf_sha256!==p.sha256){notify(tr('来源与当前PDF不匹配'));return;}
    if(!Number.isSafeInteger(part.page)||part.page<1||part.page>p.pages){notify(tr('来源页码未知'));return;}
    locateNote({page:part.page,rects:part.rects||[],anchor_sha:source.pdf_sha256});return true;
  }
  function locateReadingNote(part,source){
    if(source){if(locateAiNoteSource(part,source))setReadingNote(null);return;}
    if(!readingNote||isOldFileAnchor(readingNote)||!Number.isSafeInteger(part.page)||part.page<1||part.page>p.pages)return;
    locateNote({...readingNote,...part});setReadingNote(null);
  }
  // Opening an image question prepares a draft only; pinning remains an independent reading action.
  function prepareFigureQuestion(figure){
    setAiFigure(figure);setAiSelection('');setAiSelectionSegments([]);setScopePrompt(null);setSide(true);changeTab('ai');
    setQuestion(current=>current.trim()?current:tr("解释这张图表或公式，说明主要信息及其与正文的关系。"));
    requestAnimationFrame(()=>readerRef.current?.querySelector('.question-box textarea')?.focus({preventScroll:true}));
  }
  function captureFigure(figure){setFigureCapture(figure||null);setPanMode(false);setDrawTool('');setCropMode(true);if(figure)go(figure.page,figure.rect[1],'navigate',figure.rect[0]);}
  function finishCrop(figure) {
    setCropMode(false);
    if(figureCapture!==undefined){setFigureEdit({...figureCapture,...figure});setFigureCapture(undefined);return;}
    setPin(figure);
    compose({page:figure.page,rects:[figure.rect],quote:'',kind:'screenshot'},'screenshot');
  }
  // HOF-20261124-001 r2: every question (including a figure) uses the same explicit send and run feedback.
  // Translation tasks retain their own confirmations. A retry takes its figure and source from the saved body;
  // suggestions pass a null figure so an unrelated attachment in the draft can never hitchhike on a preset question.
  async function ask(mode = 'chat', q = question, text = aiSelection, anchor=null, engine=null, scope=null, retry=null, attachedFigure=aiFigure) {
    if(mode==='translate_selection'){openSelectionCard(mode,'panel',engine);return;}
    setDismissedTranslation(selection?.key||'');
    if (!q.trim()||aiBusy||asking.current) return;
    if(mode==='dictionary'&&(!text?.trim()||text.trim().length>200||text.trim().split(/\s+/).length>8)){notify(tr("选择一个单词或短语"));return;}
    const task=mode.startsWith('translate')||mode==='dictionary',figure=task?null:retry?retry.body.figure:attachedFigure;
    if(!task&&currentAiModel&&!currentAiModel.available){notify(tr(currentAiModel.reason));return;}
    asking.current=true;setAiBusy(true);
    const source=retry?{page:retry.body.page,segments:retry.body.segments}:figure?{page:figure.page,segments:[]}:text&&text===aiSelection?{page:aiSelectionPage,segments:aiSelectionSegments}:{page:text&&selection?.quote===text?selection.page:page,segments:selection?.quote===text?selection.segments:[]};
    // HOF-20261122-003: the per-browser preference of Settings → AI 模型, read at each send (on unless turned off).
    const includeHistory=readIncludeHistory(localStorage);
    const body={...(engine?{translation_provider:engine}:{}),...(task?{}:{ui_language:getLanguage()}),...(task?{}:modelChoiceField(aiModels,modelChoice)),...(!task?{history_ids:includeHistory?undefined:[],...(scope?{scope}:{}),...(retry?(retry.body.web?{web:true}:{}):webSearchField(webSearch,webSearchState(currentAiModel,{figure:!!figure})))}:{}),paper_id:p.id,page:source.page,question:q,mode,selection:text,segments:source.segments,figure:task?null:figure};
    if(!task){try{await askQuestion(q,text,body,retry);}finally{asking.current=false;setAiBusy(false);}return;}
    try {
      const preview=await api('/translation/preview',json(body));
      const prepared={...preview,mode,queryBody:body,anchor,sourceSelection:selection?.quote===text?selection:null,retry};
      if(mode!=='dictionary'){setSide(true);changeTab(mode.startsWith('translate')?'translation':'ai');}
      if(!preview.remote&&mode!=='dictionary'&&preview.token)await runPreview(prepared);else setRequestPreview(prepared);
    } catch(e){notify(e.message);}finally{asking.current=false;setAiBusy(false);}
  }
  // HOF-20261122-001 / HOF-20261124-001 r2 (PD-AI-001 发送反馈): every question enters the conversation at once, before its plan, and
  // the input clears only while it still holds the sent text. Then the real state: preparing → compacting k/n (when the
  // plan needs it, HOF-20261122-003) → waiting for the model → the saved copy replaces it. A failed plan, or a scope not
  // even compaction fits, keeps the question and its selection for edit, retry or a chapter/page choice; the model call
  // runs once and is never repeated by itself (aiPendingAsk.js).
  async function askQuestion(q,text,body,retry){
    const sent=pendingAsk({question:q,selection:text,body,knownIds:messages.map(m=>m.id)});
    const update=(patch,onlyActive=false)=>setPendingAsks(list=>list.map(item=>item.key===sent.key&&(!onlyActive||ACTIVE.has(item.status))?{...item,...patch}:item));
    setPendingAsks(list=>[...list.filter(item=>item.key!==retry?.key),sent]);
    if(!retry){setQuestion(current=>clearSentDraft(current,q));setAiSelection(current=>current===text?'':current);setAiFigure(current=>current===body.figure?null:current);}
    setScopePrompt(null);setSide(true);changeTab('ai');
    followAnswer.current=true;scrollAiTo('end');
    let preview;
    try{preview=await api('/ai/preview',json(body));}
    catch(e){update(planFailure(e));return;}
    const prepared={...preview,mode:'chat',queryBody:body,anchor:null,sourceSelection:null,retry:sent};
    // PD-AI-001 压缩失败与边界: not even compaction fits; the question stays and the chapter/page choice resends it.
    if(!preview.token||!preview.direct){update({status:'failed',error:overCapacityLine(preview)});if(!body.figure)setScopePrompt(prepared);return;}
    const runId=newRunId();
    update({...plannedState(preview),runId});
    const follower=followRun(sent.key,runId,plannedState(preview));
    let result;
    try{result=await runAskedQuestion(prepared,(path,request)=>api(path,json(request)),{runId});}
    catch(e){
      follower.stop();
      const failure=askFailure(e);
      update(failure);
      // A compaction that did not finish keeps the chapter/page choice at hand (PD-AI-001 压缩失败与边界).
      if(!body.figure&&preview.compaction&&failure.status==='failed')setScopePrompt({...prepared,compaction_error:tr('自动压缩未完成，可选择章节或页码范围后重新发送。')});
      // The chat is read again in case the answer was saved after all; a saved copy replaces the failed message.
      await showChats().catch(()=>{});
      return;
    }
    follower.stop();
    try{await showChats();}
    catch{update({status:'answered',answer:result?.content||''});}
    // The answer is brought into view only when the reader did not scroll away while it was generated; a streamed answer
    // was already followed at the bottom, so the view stays there.
    if(followAnswer.current)requestAnimationFrame(()=>scrollAiTo(follower.streamed()?'end':'answer'));
  }
  // HOF-20261122-024 (PD-AI-001 回答流式显示): the phase and the streamed text of a run, by short polls chained one after
  // another (never two at once), each asking only for the text after what it already has (mergeStream). The panel
  // follows the growing answer only while the reader stays at the bottom. The run's own /ai/run request (or, for a run
  // found after reopening, the run's end: 404 once seen) decides the result; nothing here ever resends.
  function followRun(key,runId,state,onEnd=null){
    let stream={text:'',length:0},stopped=false,seen=false,timer=0;
    const tick=async()=>{
      if(stopped||!mounted.current)return;
      let delay=pollDelay(state);
      try{
        const view=await api('/ai/runs/'+encodeURIComponent(runId)+'?from='+stream.length);
        seen=true;
        if(stopped)return;
        const before=stream.length;
        stream=mergeStream(stream,view);state=progressState(view)||state;delay=pollDelay(state);
        setPendingAsks(list=>list.map(item=>item.key===key&&ACTIVE.has(item.status)?{...item,...state,text:stream.text}:item));
        if(stream.length>before&&followAnswer.current)scrollAiTo('end');
      }catch(e){if(e?.status===404&&seen&&onEnd){stopped=true;onEnd();return;}}
      if(!stopped)timer=setTimeout(tick,delay);
    };
    timer=setTimeout(tick,pollDelay(state));
    return {stop(){stopped=true;clearTimeout(timer);},streamed:()=>stream.length>0};
  }
  // A question of this paper still being answered when the reader opened (a refresh or a paper switch mid-run): shown
  // and followed like one just sent; when it ends, the saved chat replaces it. If nothing was saved (stopped before any
  // text, or failed), it says so; it has no request body to resend.
  async function resumeRuns(list){
    let runs=[];
    try{runs=await api('/papers/'+p.id+'/ai-runs');}catch{return;}
    for(const run of Array.isArray(runs)?runs:[]){
      const item={...pendingAsk({question:run.question,body:null,knownIds:list.map(m=>m.id)}),provenance:run.provenance,runId:run.run_id,...progressState(run),text:''};
      setPendingAsks(items=>items.some(x=>x.runId===run.run_id)?items:[...items,item]);
      followRun(item.key,run.run_id,progressState(run),async()=>{
        await showChats().catch(()=>{});
        setPendingAsks(items=>items.map(x=>x.key===item.key&&ACTIVE.has(x.status)?{...x,status:'failed',error:tr('这个问题已结束，但没有保存回答（已停止或失败）；未自动重发。')}:x));
      });
    }
  }
  async function cancelAsk(item){
    if(!item.runId||cancelling)return;
    setCancelling(item.key);
    // 404: the run just ended; its own result arrives and is shown.
    try{await api('/ai/runs/'+item.runId+'/cancel',json({}));}catch(e){if(e.status!==404)notify(e.message);}finally{setCancelling(null);}
  }
  // 'end': the bottom of the AI panel (the new question and the input); 'answer': the newest answer's start.
  function scrollAiTo(where){
    requestAnimationFrame(()=>{
      const box=sideScroll.current;if(!box)return;
      const answers=box.querySelectorAll('.chat-message.assistant');
      if(where==='answer'&&answers.length)answers[answers.length-1].scrollIntoView({block:'start'});else box.scrollTop=box.scrollHeight;
    });
  }
  // The saved chat replaces any temporary question it now contains, in the same update (no double message).
  async function showChats(){const list=await api('/papers/'+p.id+'/chats');setMessages(list);setPendingAsks(items=>reconcilePending(items,list));return list;}
  function editPending(item){
    if(question.trim()||aiSelection||aiFigure){notify(tr('输入框中已有内容，未覆盖；请先发送或清空后再编辑'));return;}
    setQuestion(item.question);setAiFigure(item.body?.figure||null);setAiSelection(item.selection||'');setAiSelectionPage(item.body?.page||page);setAiSelectionSegments(item.body?.segments||[]);setScopePrompt(null);
    setPendingAsks(list=>list.filter(x=>x.key!==item.key));
    requestAnimationFrame(()=>readerRef.current?.querySelector('.question-box textarea')?.focus({preventScroll:true}));
  }
  // Enter sends, Shift+Enter breaks the line; Enter that confirms an IME composition or a held key's repeat never sends.
  function questionKeyDown(event){
    const action=questionKeyAction(event);
    if(action==='send'||action==='repeat')event.preventDefault();
    if(action==='send')ask();
  }
  async function runPreview(preview){
    remoteTranslation.current?.controller.abort();
    const current={controller:new AbortController()};remoteTranslation.current=current;
    const signal=current.controller.signal;
    setAiBusy(true);setRequestPreview(null);
    try{
      const send=(path,body,nextSignal)=>api(path,{...json(body),signal:nextSignal});
      const initial=await runReviewedRequest(preview,send,{approval:preview.remote?'Send':'',signal});
      const result=await runForegroundTranslation(initial,send,{signal,isCurrent:()=>remoteTranslation.current===current&&mounted.current,onProgress:()=>{loadTranslations().catch(()=>{});}});
      if(result?.partial)notify(tr`已完成 ${result.completed} / ${result.total} 段，其余未完成，未标记为成功；详情见翻译历史。`);
      if(mounted.current){await showChats();await loadTranslations();}
    }catch(e){if(e.name!=='AbortError'&&mounted.current)notify(e.message);}
    finally{if(remoteTranslation.current===current){remoteTranslation.current=null;if(mounted.current)setAiBusy(false);}}
  }
  // HOF-20261121-011: switching keeps the draft, sends nothing and drops a question preview made for the old model.
  function chooseModel(choice){setModelChoice(choice);setRequestPreview(current=>current?.model_choice?null:current);setScopePrompt(null);}
  useEffect(()=>{if(previewModelChanged(requestPreview,aiModels,modelChoice))setRequestPreview(null);},[readerSettings]);
  // HOF-20261121-010: delete one answer; a prepared preview whose history ticked it is no longer valid.
  async function deleteAnswer(id){
    const userMessage=messages.find(message=>message.id===id)?.role==='user';
    await api('/papers/'+p.id+'/chats/'+encodeURIComponent(id),{method:'DELETE'});
    const stale=requestPreview?.history?.some(h=>h.id===id&&h.selected);
    if(stale)setRequestPreview(null);
    try{await showChats();}catch{setMessages(list=>list.filter(m=>m.id!==id));}
    notify(userMessage?(stale?tr('已删除这个问题；包含它的预览已失效，请重新发送'):tr('已删除这个问题')):(stale?tr('已删除这条回答；包含它的预览已失效，请重新发送'):tr('已删除这条回答')));
  }
  function dismissSelectionCard(){setDismissedTranslation(selection?.key||'');setSelectionRequest(value=>value?{...value,closed:true}:null);setSelectionSettings(false);}
  // The result card's explicit 查词 ⇄ 翻译 correction: one new task with the other mode's default service, same selection; a moved card keeps its spot.
  function moveSelectionToPanel(){guardEditors(()=>{setSelectionRequest(current=>current?{...current,presentation:'panel',closed:false}:current);setTab('translation');setSide(true);});}
  function openSelectionCard(mode,presentation='card',engine){
    if(!selection)return;engine=engine||(mode==='dictionary'?lookupEngine:readerSettings?.translation_provider);
    if(selectionRequest?.key===selection.key&&selectionRequest.mode===mode&&(!engine||engine===(selectionRequest.taskEngine||selectionRequest.engine))){if(presentation==='panel')moveSelectionToPanel();else setSelectionRequest(value=>({...value,closed:false,presentation:'card'}));return;}
    guardSelection(()=>{setSelectionSettings(false);setDismissedTranslation(selection.key);setSelectionRequest({key:selection.key,mode,presentation,engine});if(presentation==='panel'){changeTab('translation');setSide(true);}});
  }
  function selectSegments(segments,append){guardSelection(()=>{setSelectionRequest(null);setSelectionSettings(false);setDismissedTranslation('');setRequestPreview(current=>current?.mode==='dictionary'?null:current);setSelection(previous=>mergeSelection(previous,segments,append));});}
  function updateReaderSettings(value){settingsGeneration.current++;setReaderSettings(value);setSelectionAction(value.selection_action||'translate');setReaderSettingsError('');setReaderSettingsBusy(false);}
  async function refreshReaderSettings(){const id=++settingsGeneration.current;setReaderSettingsBusy(true);setReaderSettingsError('');try{const value=await api('/settings');if(id===settingsGeneration.current){setReaderSettings(value);setSelectionAction(value.selection_action||'translate');}return value;}catch(error){if(id===settingsGeneration.current)setReaderSettingsError(error.message);throw error;}finally{if(id===settingsGeneration.current)setReaderSettingsBusy(false);}}
  async function saveSelectionTranslation(value){
    const result=await api('/notes',json({paper_id:p.id,pdf_sha256:pdfSha,page:value.page,kind:value.kind||'excerpt',color:markColor,quote:value.quote,content:value.content,rects:value.rects||[],segments:value.segments||[],task_token:value.task_token,task_tokens:value.task_tokens,...(value.recreate?{recreate:true,deleted_note_id:value.deleted_note_id}:{}),...(!value.task_token&&!value.task_tokens?.length?{creation_token:creationToken('selection:'+selection?.key)}:{})}));
    await announceSavedNote({id:result?.id,message:value.kind==='vocabulary'?tr('已加入生词笔记'):tr('原文和译文已加入笔记'),reload:loadNotes,view:()=>noteView.current,reveal:id=>setRevealNote({id}),show:showSavedNote,notify,text:{view:tr('查看笔记'),retry:tr('重试刷新'),refreshFailed:tr('笔记已保存，列表暂未刷新，可重试读取。')}});
    return result;
  }
  // Opened only from the save notice: switch to notes and relax just the filters hiding this note (PD-STC-008).
  function showSavedNote(note){guardEditors(()=>{const view=noteView.current,next=panelFiltersShowing(note,view.filters);if(view.tab!=='notes'){tabScrollPositions.current[view.tab]=sideScroll.current?.scrollTop||0;setTab('notes');}setNoteFilter(next.category);setNoteConditions({tag:next.tag,color:next.color,source:next.source});setSide(true);setRevealNote({id:note.id});});}
  async function replay(action){if(historyBusy.current||!history[action])return;historyBusy.current=true;try{await api(`/papers/${p.id}/history/${action}`,json({}));await loadNotes();notify(action==='undo'?tr("已撤销"):tr("已重做"));}catch(e){notify(e.message);}finally{historyBusy.current=false;}}
  // 替换 PDF (PD-REF-003): pick a file and replace at once; on success the reader reopens on the new PDF from page 1.
  function startPdfReplacement(){
    if(replacingPdf)return;
    guardEditors(()=>choosePdfFile(async file=>{
      setReplacingPdf(true);
      try{
        await readingSession.current?.flush().catch(()=>{});
        const result=await replacePdf(api,p.id,file);
        notify(tr(replacePdfMessage(result)));
        if(result?.replaced){leaveWithoutPosition.current=true;readingSession.current?.destroy();onPdfReplaced?.(result.paper);}
      }catch(e){notify(e.message);}
      finally{setReplacingPdf(false);}
    }));
  }
  function locateNote(n){if(isOldFileAnchor(n)){notify(tr(OLD_FILE_REASON));return;}if(!Number.isSafeInteger(n.page)||n.page<1){notify(tr("来源页码未知"));return;}const point=n.rects?.[0]||n.geometry?.points?.[0];go(n.page,point?.[1]||0,'navigate',point?.[0]);setActiveNote(n.id);setFlash({page:n.page,rects:n.rects?.length?n.rects:[[.03,.03,.94,.94]]});clearTimeout(flashTimer.current);flashTimer.current=setTimeout(()=>setFlash(null),2200);}
  function openNote(n){setActiveNote(n.id);setNoteFilter(['highlight','drawing','text'].includes(n.kind)?'marks':'all');changeTab('notes');setSide(true);}
  async function draw(value){setDrawTool('');if(value.geometry.type==='text'){compose({...value,kind:'text',color:markColor},'text');return;}try{await api('/notes',json({paper_id:p.id,pdf_sha256:pdfSha,...value,kind:'drawing',color:markColor,creation_token:crypto.randomUUID()}));await loadNotes();notify(tr("图形已保存，可撤销"));}catch(e){notify(e.message);}}
  // In-text clicks anchor a non-modal card at the citation (PD-REF-001); side-panel expands keep the dialog.
  function showReferences(items,anchor){if(anchor){setReferenceView(null);setReferenceCard({items,anchor});}else setReferenceView(items);}
  // D1: clicks made before analysis finishes wait at the reading position; see createAnalysisWait.
  async function openLink(link){
    if(link.type==='reference-items'){analysisWait.current.cancel();showReferences(link.items,link.anchor);return;}
    const kind=link.type==='figure'?'figures':'references';
    const outcome=await analysisWait.current.run({kind,context:link,current:kind==='figures'?figures:refs});
    if(outcome.status!=='ready')return;
    if(link.type==='reference'){
      const labels=link.labels||parseReferenceLabels(link.label);
      showReferences(labels.map(label=>outcome.data.items.find(r=>String(r.label)===String(label))||{label,text:tr("尚未识别这条参考文献。可以跳到文末查看。"),missing:true}),link.anchor);
    }else if(link.type==='author-reference'){
      const matched=outcome.data.items.filter(r=>link.referenceIds?.includes(r.id));if(matched.length)showReferences(matched,link.anchor);
    }else{
      const list=outcome.data;
      const match=list.find(f=>{const m=f.caption?.match(/(?:Fig(?:ure)?\.?|Table|图|表)\s*(\d+)/i);return m&&m[1]===link.label&&(/Table|表/i.test(m[0]))===link.table;});
      if(match)setFigureView(match,list);else{changeTab('figures');setSide(true);notify(tr("未能匹配该图表，请从图表列表查看"));}
    }
  }
  function locateReference(item){
    setReferenceView(null);setReferenceCard(null);
    if(item.page){go(item.page,item.rect?.[1]||0,'navigate',item.rect?.[0]);setFlash({page:item.page,rects:item.rect?[item.rect]:[]});clearTimeout(flashTimer.current);flashTimer.current=setTimeout(()=>setFlash(null),2200);}
    else{setSearch('References');setNavigationMode('search');setNavigationOpen(true);}
  }
  function openSearch(){setNavigationMode('search');setNavigationOpen(true);setSearchFocus(n=>n+1);}
  function toggleFullscreen(){if(document.fullscreenElement)document.exitFullscreen?.().catch(()=>{});else if(readerRef.current?.requestFullscreen)readerRef.current.requestFullscreen().catch(()=>notify(tr("浏览器未允许全屏")));else notify(tr("浏览器未允许全屏"));}
  function chooseTool(value){setDrawTool(value);setPanMode(false);setFigureCapture(undefined);setCropMode(false);}

  const leftToggle=<ActionHint label={navVisible?tr("收起左侧目录"):tr("展开左侧目录")}><button className={'tool-btn navigation-toggle '+(navVisible?'pressed':'')} aria-label={navVisible?tr("收起左侧目录"):tr("展开左侧目录")} aria-expanded={navVisible} aria-controls="reader-document-navigation" onClick={()=>setNavigationOpen(!navVisible)}>{navVisible?<PanelLeftClose size={16}/>:<PanelLeftOpen size={16}/>}</button></ActionHint>;

  // "图表" alone is the singular "Figure" elsewhere; the tab uses its own key "图表{0}" (empty parameter) for "Figures".
  const readerTabs=[{key:'notes',Icon:NotebookPen,label:tr("笔记")},{key:'figures',Icon:Image,label:tr`图表${''}`},{key:'references',Icon:Quote,label:tr("引文")},{key:'ai',Icon:Sparkles,label:'AI'},{key:'translation',Icon:Languages,label:tr("翻译")},{key:'info',Icon:FileText,label:tr("资料")}];
  return <div ref={readerRef} style={{'--reader-nav-width':panelLayout.leftWidth+'px','--reader-side-width':panelLayout.rightWidth+'px'}} data-reader-nav-layout={panelLayout.left} data-reader-side-layout={panelLayout.right} className={'reader reader-ux '+readerAppearanceClasses(appearance)+(!folded?' reader-annotation-open':'')}><header className="reader-header"><button className="btn reader-back" disabled={closingReader} onClick={closeReader}><ArrowLeft size={17} />{tr(" 文献库")}</button><div className="reader-heading reader-title-center"><InlineField readerTitle value={p.title} display={<strong title={p.title}>{p.title}</strong>} editLabel="修改标题" onSave={(title,{keepMine}={})=>saveInlineFields({paper:p,values:{title},load:id=>api('/papers/'+id),save:async(latest,submission)=>{const saved=await onUpdate(latest,submission);setP(v=>({...v,...saved}));return saved;},keepMine})} onLatest={latest=>setP(v=>({...v,...latest}))}/></div><div className="reader-header-actions"><button className="icon-btn copy-paper-link" title={tr("复制文献链接")} aria-label={tr("复制文献链接")} onClick={()=>copyPaperLink(p).then(()=>notify(tr("文献链接已复制"))).catch(()=>notify(tr("复制失败，可复制地址栏中的链接")))}><Link size={17}/></button><ReaderViewMenu appearance={appearance} onAppearance={setAppearance} fullscreen={fullscreen} onFullscreen={toggleFullscreen} onShortcuts={()=>setHelp(true)}/><ReaderExportMenu paperId={p.id}/><button className="icon-btn reader-side-toggle" title={tr("切换侧栏")} aria-label={tr("切换侧栏")} aria-expanded={sideVisible} aria-controls="reader-workspace-side" onClick={() => guardEditors(()=>setSide(!sideVisible))}>{sideVisible ? <PanelRightClose size={19} /> : <PanelRightOpen size={19} />}</button></div></header>
    <div ref={bodyRef} className="reader-body">{(panelLayout.left==='drawer'||panelLayout.right==='drawer')&&<button type="button" className="reader-panel-backdrop" aria-label={tr("关闭侧栏抽屉")} onClick={()=>panelLayout.right==='drawer'?guardEditors(()=>setSide(false)):setNavigationOpen(false)}/>}<ReaderNavigation pdfVersion={pdfSha} layout={panelLayout.left} hidden={!navVisible} toggle={leftToggle} pid={p.id} info={info} onRetryLayout={()=>documentRef.current?.retryLayout()} page={page} pages={p.pages} mode={navigationMode} onMode={setNavigationMode} search={search} onSearch={setSearch} focusRequest={searchFocus} results={results} searchState={searchState} onFindAgain={previous=>{markReading('navigate');documentRef.current?.findAgain(previous);}} onSearchResult={n=>{markReading('navigate');documentRef.current?.goToSearchResult(n);}} onPage={go}/>{panelHandle('left')}<div className="reader-canvas">
    <div className="reader-toolbar primary-reader-toolbar" role="toolbar" aria-label={tr("PDF 页面操作")}>
      {panelLayout.left!=='drawer'&&leftToggle}
      <span className="toolbar-divider"/>
      <ActionHint label={folded?tr("展开标注工具"):tr("收起标注工具")}><button className={'tool-btn '+(!folded?'pressed':'')} aria-label={folded?tr("展开标注工具"):tr("收起标注工具")} aria-expanded={!folded} onClick={()=>setFolded(!folded)}><Pencil size={16}/></button></ActionHint>
      <ActionHint label={tr("截图")}><button aria-label={tr("截图")} className={'tool-btn '+(cropMode?'pressed':'')} onClick={()=>{setFigureCapture(undefined);setPanMode(false);setDrawTool('');setCropMode(!cropMode);}}><ScanLine size={16}/></button></ActionHint>
      <ActionHint label={tr("记笔记")}><button aria-label={tr("记笔记")} className="tool-btn" onClick={()=>compose(null,'summary')}><NotebookPen size={16}/></button></ActionHint>
      <ActionHint label={tr("查找本文")+' · Ctrl/Cmd+F'}><button aria-label={tr("查找本文")} aria-controls="reader-document-navigation" className={'tool-btn reader-find-button '+(navVisible&&navigationMode==='search'?'pressed':'')} onClick={openSearch}><Search size={16}/></button></ActionHint>
      {!resumeDismissed&&<ResumePrompt resume={resume} onResume={()=>{go(resume.page,resume.offset,'resume');setResumeDismissed(true);}} onDismiss={()=>setResumeDismissed(true)}/>}
    </div>
    <div className="reader-pdf-overlays">
    {!folded&&<AnnotationToolbar tool={drawTool} onTool={chooseTool} color={markColor} onColor={setMarkColor} history={history} onReplay={replay}/>}
      {drawTool&&<div className="crop-hint">{drawTool==='text'?tr("点击页面放置文字"):tr("在页面拖动绘制")} <button onClick={()=>setDrawTool('')}>{tr("取消")}</button></div>}
      {analysisWaitState&&<AnalysisWaitHint state={analysisWaitState} onCancel={()=>analysisWait.current.cancel()} onRetry={()=>openLink(analysisWaitState.context)}/>}
      {cropMode && <div className="crop-hint"><ScanLine size={16} />{figureCapture!==undefined?tr("拖动框选需要保存的图表区域"):tr("在任意页面拖动框选截图")} <button onClick={() => {setCropMode(false);setFigureCapture(undefined);}}>{tr("取消")}</button></div>}
    </div>
      <SelectionToolbar selection={selection} containerRef={readerRef} hidden={drawerOpen||cropMode||!!drawTool||panMode||!!requestPreview||!!noteModal||!!referenceView||!!figureView||selectionCardVisible}>
        <ActionHint label={tr('复制全部累计摘录（Ctrl/Cmd+C 复制当前连续选区）')}><button aria-label={tr('复制')} onClick={()=>navigator.clipboard.writeText(selection.quote).then(()=>notify(tr('已复制全部累计摘录'))).catch(()=>notify(tr('复制失败，请使用浏览器复制')))}><Copy size={16}/></button></ActionHint>
        <ActionHint label={tr('高亮选中文字')}><button aria-label={tr('高亮')} onClick={saveHighlight}><Highlighter size={16}/></button></ActionHint>
        <ActionHint label={tr('摘录')}><button aria-label={tr('摘录')} onClick={()=>compose()}><Quote size={16}/></button></ActionHint>
        <SelectionLookupButton query={selection?.quote||''} dictionaryEngines={readerSettings?.dictionary_engines||{}} dictionaryEngine={lookupEngine} translationEngines={readerSettings?.translation_engines||{}} translationEngine={readerSettings?.translation_provider} disabled={aiBusy||!readerSettings} disabledReason={aiBusy?tr('正在处理上次请求'):!readerSettings?(readerSettingsError||tr('正在读取设置…')):''} onActivate={intent=>openSelectionCard(intent==='dictionary'?'dictionary':'translate_selection')}/>
        <ActionHint label={tr('提问')}><button aria-label={tr('提问')} onClick={()=>{setDismissedTranslation(selection.key);setAiFigure(null);setAiSelection(selection.quote);setAiSelectionPage(selection.page);setAiSelectionSegments(selection.segments||[]);changeTab('ai');setSide(true);}}><Sparkles size={16}/></button></ActionHint>
        <div className="selection-settings"><ActionHint label={tr('翻译设置')}><button ref={settingsTrigger} aria-label={tr('翻译设置')} aria-expanded={selectionSettings} aria-haspopup="menu" onClick={()=>{setSelectionSettings(value=>!value);if(!readerSettings&&!readerSettingsBusy)refreshReaderSettings().catch(()=>{});}}><Settings size={16}/></button></ActionHint>{selectionSettings&&<SelectionSettingsMenu settings={readerSettings} loading={readerSettingsBusy} loadError={readerSettingsError} onReload={()=>refreshReaderSettings().catch(()=>{})} onSettings={updateReaderSettings} onClose={()=>{setSelectionSettings(false);settingsTrigger.current?.focus();}}/>}</div>
        <ActionHint label={tr('取消选区')}><button aria-label={tr('取消文字选区')} onClick={clearSelection}><X size={16}/></button></ActionHint>
      </SelectionToolbar>
      <PdfDocument ref={documentRef} pid={p.id} initialPage={opening.initial_page} initialOffset={opening.initial_offset} onReadingActivity={markReading} onReady={readerReady} zoom={zoom} zoomMode={zoomMode} rotation={rotation} onZoom={changeZoom} notes={pdfNotes} figures={catalog} references={refs.items} search={search} onSearchResults={setResults} onSearchState={setSearchState} cropMode={cropMode}
        drawTool={drawTool} panMode={panMode} onClearSelection={clearSelection} markColor={markColor} selection={selection} flash={flash} onLink={openLink} onBlank={n=>compose(n,'summary')} onDraw={draw} onNote={openNote}
        onPage={observePage} onPanRange={setPanRange} onLayout={setInfo} onSelection={selectSegments} onCrop={finishCrop} onFigure={setFigureView}/>
      <ReadingControls page={page} pages={p.pages} zoom={zoom} onPage={go} onZoom={changeZoom} onPan={direction=>{markReading('scroll');documentRef.current?.panStep(direction);}} onFit={fitPdf} rotation={rotation} onRotate={()=>setRotation(nextViewRotation)} panMode={panMode} onPanMode={changePanMode} panRange={panRange}/>
    </div>
      {panelHandle('right')}<aside id="reader-workspace-side" hidden={!sideVisible} inert={!sideVisible} data-layout={panelLayout.right} className={'reader-side'+(panelLayout.right==='drawer'?' is-drawer':'')}><ReaderTabStrip tabs={readerTabs} order={tabOrder} active={tab} label={tr("阅读工作区")} onSelect={changeTab} onReorder={reorderTabs}/><div className="side-content" ref={sideScroll} onScroll={e=>{if(sideVisible)tabScrollPositions.current[tab]=e.currentTarget.scrollTop;if(tab==='ai')followAnswer.current=nearBottom(e.currentTarget);}}>
        {pin && <div className="pinned-figure"><header><span><Pin size={13} />{tr(" 固定图表 · 第 ")}{pin.page}{tr(" 页")}</span><button className="icon-btn" onClick={() => setPin(null)}><X size={14} /></button></header><button className="figure-preview-button" aria-label={tr("放大固定图表")} onClick={() => setFigureView(pin)}><img src={cropURL(p.id, pin.page, pin.rect)} alt={tr("固定图表")} /><span><Maximize2 size={14}/>{tr("点击放大")}</span></button><button className="figure-ask" onClick={() => prepareFigureQuestion(pin)}><Sparkles size={13} />{tr("询问这张图表")}</button></div>}
        <div hidden={tab!=='notes'} inert={tab!=='notes'}><NotesPanel pid={p.id} notes={notes} page={page} pages={p.pages} compose={compose} onLocate={locateNote} onFigure={setFigureView} notify={notify} reload={loadNotes} activeId={activeNote} currentPdfSha={p.sha256} onLocateSource={locateAiNoteSource} filter={noteFilter} setFilter={setNoteFilter} conditions={noteConditions} setConditions={setNoteConditions} reveal={revealNote}/></div>
        <div style={{display:tab==='translation'?undefined:'none'}}><TranslationPanel active={sideVisible&&tab==='translation'} currentResultActive={Boolean(selectionMode&&selectionCardVisible)} onHistorySelect={commit=>guardSelection(()=>{dismissSelectionCard();commit();})} onRemotePreview={preview=>setRequestPreview(preview)} settingsOverride={readerSettings} onHistoryLocate={(n,f,segment)=>{go(n,f,'navigate',segment?.rects?.[0]?.[0]);if(segment?.rects?.length){setFlash({page:n,rects:segment.rects});clearTimeout(flashTimer.current);flashTimer.current=setTimeout(()=>setFlash(null),2200);}}} onHistoryOverlay={setHistoryOverlay} historyError={translationError} onViewNote={viewSavedNote} onTaskChange={commit=>guardSelection(()=>{dismissSelectionCard();setRequestPreview(null);commit();})} slotRef={setTranslationSlot} selection={selection} pid={p.id} notify={notify} reload={loadTranslations} onNoteSaved={loadNotes} rows={translations} page={page} onPage={go} compose={compose} ask={ask} busy={aiBusy}/></div>
        <div hidden={tab!=='info'} inert={tab!=='info'}>{(visitedTabs.has('info')||(tab==='info'&&sideVisible))&&<ReaderInfo onRegisterLeaveGuard={registerPaperInfoGuard} onReplacePdf={startPdfReplacement} replacingPdf={replacingPdf} paper={p} folders={folders} notify={notify} onUpdate={async values=>{const update=await onUpdate(p,values);const saved=update&&!('source' in update)?{...update,source:p.source}:update;setP(saved);return saved;}}/>}</div>
        <div hidden={tab!=='figures'} inert={tab!=='figures'}><FigureCatalog pid={p.id} pdfSha={pdfSha} figures={catalog} loading={figuresLoading} analysis={analysisState.figures} analysisNoticeHidden={analysisWaitState?.kind==='figures'} onRetry={()=>retryAnalysis('figures')} onFigure={setFigureView} onLocate={go} onPin={setPin} onCapture={captureFigure} reload={refreshFigures} notify={notify}/></div>
        {tab==='references'&&<><div className="side-heading"><h3>{tr("参考文献 ")}<small>{refs.items.length}</small></h3></div><AnalysisStatus state={analysisState.references} hasContent={refs.items.length>0} hidden={analysisWaitState?.kind==='references'} running={tr("正在识别参考文献…")} onRetry={()=>retryAnalysis('references')}/><div className="reference-rows">{refs.items.map(r=><ReferenceRow key={r.id||r.label} item={r} onLocate={locateReference} notify={notify} onDetails={item=>setReferenceView([item])}/>)}</div>{!refs.items.length&&!analysisState.references&&<SideEmpty text={tr("尚未识别出参考文献")}><button className="btn small" disabled={!p.pages} onClick={()=>go(p.pages)}>{tr("跳到文末")}</button><button className="btn small" onClick={()=>{setSearch('References');openSearch();}}><Search size={14}/>{tr("搜索 References")}</button></SideEmpty>}</>}

        <div hidden={tab!=='ai'} inert={tab!=='ai'}><AiSuggestions chatting={messages.length>0} notes={notes} page={page} compose={compose} ask={(mode,q,text)=>ask(mode,q,text,null,null,null,null,null)} busy={aiBusy}/>{messages.map(m => {const shown=m.role==='assistant'?answerFooter(m.content,aiModels):{body:m.content,meta:''};return <AiChatMessage key={m.id} message={m} currentPdfSha={p.sha256} onLocateSource={(part,source)=>{if(!source.pdf_sha256||source.pdf_sha256!==p.sha256){notify(tr('来源与当前PDF不匹配'));return;}if(!Number.isSafeInteger(part.page)||part.page<1||part.page>p.pages){notify(tr('来源页码未知'));return;}go(part.page,part.rects?.[0]?.[1]||0,'navigate',part.rects?.[0]?.[0]);}} unfinished={m.kind==='ai_unfinished'} meta={shown.meta} details={shown.details} onSave={async body=>{const result=await api('/ai/answers/'+(m.answer_id||m.id)+'/note',json(body));await loadNotes().catch(()=>notify(tr('笔记已保存，列表暂未刷新；重新打开笔记即可查看。')));return result;}} onViewNote={viewSavedNote} onDelete={deleteAnswer}><Markdown text={shown.body} /></AiChatMessage>;})}{pendingAsks.map(item=><React.Fragment key={item.key}><AiPendingQuestion item={item} busy={aiBusy} cancelling={cancelling===item.key} onCancel={cancelAsk} onViewFigure={setFigureView} renderText={text=><Markdown text={text}/>} onRetry={failed=>ask('chat',failed.question,failed.selection,null,null,failed.body.scope||null,failed)} onEdit={editPending} onDismiss={failed=>setPendingAsks(list=>list.filter(x=>x.key!==failed.key))}/>{item.status==='answered'&&<div className="chat-message assistant"><Markdown text={answerFooter(item.answer,aiModels).body}/></div>}</React.Fragment>)}{aiBusy&&!pendingAsks.some(item=>ACTIVE.has(item.status)) && <div className="ai-working"><LoaderCircle size={17} className="spin" />{tr(" 正在等待模型回应…")}</div>}<div className="question-box">{aiFigure && <div className="context-chip"><Image size={12} /><button type="button" onClick={()=>setFigureView(aiFigure)} aria-label={tr("查看附图")}><span>{tr("已附上第 ")}{aiFigure.page}{tr(" 页图表 · 附该页文字")}</span></button><button type="button" aria-label={tr("移除附图")} onClick={() => setAiFigure(null)}><X size={12} /></button></div>}<AiSelectionChip text={aiSelection} onRemove={()=>{setAiSelection('');setAiSelectionSegments([]);setScopePrompt(null);requestAnimationFrame(()=>readerRef.current?.querySelector('.question-box textarea')?.focus({preventScroll:true}));}}/>{scopePrompt&&<AiScopePrompt key={scopePrompt.token||JSON.stringify([scopePrompt.scope,scopePrompt.budget?.available])} preview={scopePrompt} busy={aiBusy} onCancel={()=>setScopePrompt(null)} onSend={scope=>ask('chat',scopePrompt.queryBody.question,scopePrompt.queryBody.selection,null,null,scope,scopePrompt.retry)}/>}<textarea value={question} onChange={e => setQuestion(e.target.value)} onKeyDown={questionKeyDown} aria-keyshortcuts="Enter" placeholder={aiSelection?tr("就所选内容提问；Enter 发送，Shift+Enter 换行"):tr("就全文提问；Enter 发送，Shift+Enter 换行")} rows="3" /><footer><AiModelPicker entries={aiModels} choice={modelChoice} onChoose={chooseModel} loading={readerSettingsBusy} loadError={readerSettingsError} onReload={()=>refreshReaderSettings().catch(()=>{})}/><span className="ai-input-toggles"><ActionHint label={!webState.available?tr("联网搜索"):webSearch?tr("联网搜索：开"):tr("联网搜索：关")} reason={webState.available?undefined:tr(webState.reason)} disabled={!webState.available}><button type="button" className={'ai-web-toggle'+(webSearch&&webState.available?' active':'')} aria-pressed={webSearch&&webState.available} aria-label={tr("联网搜索")} onClick={toggleWebSearch}><Globe size={14}/></button></ActionHint></span><ActionHint label={tr("发送（Enter）")} reason={sendBlocked} disabled={!!sendBlocked}><button className="ai-send" onClick={() => ask()} aria-label={tr("发送")}><Send size={16} /></button></ActionHint></footer></div></div>
      </div>{tab==='notes'&&<footer className="reader-side-footer"><ShieldCheck size={12} />{tr("笔记保存在本机")}</footer>}</aside>
    </div>
    {figureEdit&&<FigureRegionEditor pid={p.id} pdfSha={pdfSha} figures={figures} figure={figureEdit} onClose={()=>setFigureEdit(null)} onSaved={async()=>{await refreshFigures();setFigureEdit(null);changeTab('figures');setSide(true);}}/>}
    {figureView && <FigureViewer figure={figureView} index={figureIndex} total={figureSequence.length} onNavigate={index=>{const item=figureSequence[index];if(item)setFigureContextState(v=>({...v,id:item.id}));}} src={cropURL(p.id,figureView.page,figureView.rect)+'&scale=3'} onClose={closeFigure} onAsk={prepareFigureQuestion} onPin={figure => {setPin(figure);setSide(true);}} onLocate={figure => go(figure.page,figure.rect[1],'navigate',figure.rect[0])}/>}
    <McpCommandNotice waiting={mcpWaiting}/>
    {readingNote&&<NoteReading note={readingNote} currentPdfSha={p.sha256} onLocateSource={locateReadingNote} onEdit={()=>{setReadingNote(null);compose(readingNote);}} onClose={()=>setReadingNote(null)}/>}
    {noteModal&&<NoteEditor key={noteModal.id||noteModal.draft_key} note={noteModal} pages={p.pages} paperId={p.id} guardRef={noteGuard} onSave={saveNote} onClose={()=>setNoteModal(null)}/>}
    {referenceCard&&<ReferencePopover items={referenceCard.items} anchor={referenceCard.anchor} onClose={()=>setReferenceCard(null)} onLocate={locateReference} notify={notify}/>}{referenceView&&<ReferencePopup items={referenceView} onClose={()=>setReferenceView(null)} onLocate={locateReference} notify={notify}/>}
    {help&&<Modal title={tr("阅读快捷键")} onClose={()=>setHelp(false)}><dl className="shortcut-list"><dt>Page Up / Down、← / →</dt><dd>{tr("上一页 / 下一页")}</dd><dt>Home / End</dt><dd>{tr("文档首尾")}</dd><dt>{tr("Ctrl / Cmd + 追加选区")}</dt><dd>{tr("选择多个片段，可跨页")}</dd><dt>Ctrl / Cmd + Z</dt><dd>{tr("撤销最近的笔记或标注操作")}</dd><dt>Ctrl / Cmd + Shift + Z</dt><dd>{tr("重做；输入框使用文字编辑器原生撤销")}</dd><dt>Ctrl / Cmd + F</dt><dd>{tr('打开文内搜索')}</dd><dt>Alt / Option + Q / W</dt><dd>{tr('切换左 / 右侧栏')}</dd><dt>Alt / Option + 0</dt><dd>{tr('适合宽度')}</dd><dt>Alt / Option + R</dt><dd>{tr("截图框选")}</dd><dt>{tr("双击 PDF 空白 / 笔记空白")}</dt><dd>{tr("在当前页写自由笔记")}</dd><dt>Esc</dt><dd>{tr("关闭浮窗 / 退出绘制")}</dd></dl></Modal>}
    {selectionMode&&<SelectionTranslation closed={!!selectionRequest.closed} translationRows={translationsReady?translations:null} historyError={translationError} onHistoryRetry={()=>loadTranslations().catch(()=>{})} key={selection.key+selectionMode+(selectionRequest.engine||'')} engine={selectionRequest.engine} startImmediately={!selectionRequest.automatic} defaultServiceLabel={readerSettings?.translation_engines?.[readerSettings?.translation_provider]?.name} dictionaryEngines={readerSettings?.dictionary_engines||{}} onDictionarySuccess={value=>{setLookupEngine(value);setSelectionRequest(current=>current?.key===selection.key&&current.mode==='dictionary'?{...current,taskEngine:value}:current);}} pdfSha={pdfSha} noteRows={notes} onViewNote={viewSavedNote} presentation={selectionRequest.presentation||'card'} panelTarget={translationSlot} onPanel={moveSelectionToPanel} onReveal={()=>{setCropMode(false);setDrawTool('');setPanMode(false);if(selectionRequest.presentation==='panel'){changeTab('translation');setSide(true);}}} guardRef={selectionGuard} hidden={(drawerOpen&&selectionRequest.presentation!=='panel')||!selectionCardVisible||(selectionRequest.presentation==='panel'&&(tab!=='translation'||!sideVisible))} paperId={p.id} paperTitle={p.title} onLocate={segment=>{if(!Number.isInteger(segment?.page)||segment.page<1||segment.page>p.pages){notify(tr('来源页码未知'));return;}go(segment.page,segment.rects?.[0]?.[1]||0,'navigate',segment.rects?.[0]?.[0]);if(segment.rects?.length){setFlash({page:segment.page,rects:segment.rects});clearTimeout(flashTimer.current);flashTimer.current=setTimeout(()=>setFlash(null),2200);}else notify(tr('仅定位到来源页'));}} selection={selection} mode={selectionMode} delay={0} containerRef={readerRef} onClose={dismissSelectionCard} onSave={saveSelectionTranslation} onComplete={result=>{if(result.logicalEngine)setSelectionRequest(current=>current?.key===selection.key&&current.mode===selectionMode?{...current,taskEngine:result.logicalEngine}:current);return loadTranslations();}}/>}
    {requestPreview&&<UserRequestPreview preview={requestPreview} onSend={()=>runPreview(requestPreview)} onClose={()=>setRequestPreview(null)} busy={aiBusy}/>}

  </div>;
}
