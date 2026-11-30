import {beginPaperPreferencesSync,migratePaperPreferences} from '../shared/paperPreferences.js';
import {createLibrarySearch,EMPTY_LIBRARY_SEARCH} from '../library/librarySearch.js';
import {apiErrorMessage} from '../shared/apiErrorMessage';
import {paperEditSubmission} from '../shared/paperEditModel.js';
import {saveInlineFields,saveTagChange} from '../library/inlinePaperEdit.js';
import {TagFilterButton} from '../library/TagFilterButton.jsx';
import {PaperCard} from '../library/PaperCard.jsx';
import {readColumnPreference,writeColumnPreference} from '../library/InlineEdit.jsx';
import {readColumnWidths,writeColumnWidths} from '../library/columnWidthModel.js';
import {routeMetadata} from './routeMetadata';
import {tr,useLanguage} from '../shared/i18n';
import {AttachmentManager} from '../notes/AttachmentManager';
import {FolderTree} from '../library/FolderTree';
import {usePaperMenu} from '../library/usePaperMenu.jsx';
import {PaperTable,Pagination,FolderBreadcrumb,sortPapers,pageSlice,defaultDirection,PAGE_SIZES} from '../library/PaperTable';
import {LibrarySidebarResizer} from '../library/LibrarySidebarResizer';
import {LibraryNavigation} from '../library/LibraryNavigation';
import {librarySidebarLayout} from '../library/librarySidebarModel';
import {libraryEmptyState,paperMatchesLibrary} from '../library/libraryEmptyState';
import {LibraryActions} from '../library/LibraryActions';
import {ImportReport} from '../library/ImportReport';
import {applyDecision,createImportReport,hasPdf,importCounts,importedPaperIds,prepareRetry,runImport} from '../library/importBatch.js';
import {PendingImports} from '../library/PendingImports';
import {afterDecision} from '../library/pendingImportsModel.js';
import {NoteEditor} from '../notes/NoteEditor.jsx';
import {ReadPaperMigrationReport} from '../library/ReadPaperMigrationReport';
import {SettingsPanel} from '../settings/SettingsPanel';
import {FeatureTreePage} from '../settings/FeatureTreePage';
import {FEATURE_TREE_PATH} from '../settings/featureTreeModel';

import {MetadataRepair} from '../library/MetadataRepair';
import {NotesReview} from '../notes/NotesReview';
import {EditPaper} from '../library/EditPaper';
import {Discover} from '../library/Discover';
import {LibraryInsights} from '../library/LibraryInsights';
import React,{useState,useEffect,useLayoutEffect,useRef,useCallback} from 'react';
import {Search,Plus,Upload,Folder,ArrowUpRight,X,LayoutGrid,List,LoaderCircle,ArrowLeft,CheckCircle2} from 'lucide-react';
import 'katex/dist/katex.min.css';
import './style.css';
import '../reader/reader.css';
import '../library/library-sidebar.css';
import {ReaderPage} from '../reader/ReaderPage';
import {canonicalPaperPath,copyPaperLink} from '../shared/paperRoutes';
import {PaperNotFound,paperMissing} from './PaperNotFound.jsx';
import {usePaperRoute} from './usePaperRoute';
import {readSettingsLocation} from '../settings/settingsPagesModel';
import {statusNames,api,json,Modal,Empty} from '../shared/ui';
import {BulkToolbar,FolderEditor} from '../library/LibraryTools';
// The composition layer chooses the independent admin before mounting library
// hooks. The DOM entrypoint only imports app/ (ADR-08 E2).
export function App(){
  return window.location.pathname===FEATURE_TREE_PATH?<FeatureTreePage/>:<AppShell/>;
}
// ADR-08 E2: library, notes and settings do not import each other, so the shell composes them: the paper menu gets
// the attachment manager (notes), and the data settings page gets the ReadPaper migration report (library) with
// the note editor (notes).
function MigrationReport(props){return <ReadPaperMigrationReport {...props} NoteEditor={NoteEditor}/>;}
export function AppShell() {
  const language=useLanguage();
  const {route,openPaper:openPaperRoute,openLibrary} = usePaperRoute();
  const [routeReady,setRouteReady] = useState(null),[routeError,setRouteError] = useState('');
  const [lib, setLib] = useState({ papers: [], folders: [], note_count: 0 });
  const [columnPreference, setColumnPreference] = useState(()=>{try{return readColumnPreference(window.localStorage);}catch{return {};}});
  const [columnWidths, setColumnWidths] = useState(()=>{try{return readColumnWidths(window.localStorage);}catch{return {};}});
  const saveColumnWidths=value=>{setColumnWidths(value);let stored=false;try{stored=writeColumnWidths(window.localStorage,value);}catch{}if(!stored)notify(tr('列宽本次有效，下次打开可能不保留'));};
  const workspaceGuard=useRef(null);
  const registerWorkspaceGuard=useCallback(value=>{workspaceGuard.current=value;},[]);
  const [view, setView] = useState(()=>new URLSearchParams(window.location.search).get('view')==='settings'?'settings':'recent');
  const [repair,setRepair]=useState(false);
  const [query, setQuery] = useState('');
  const [fullSearch,setFullSearch]=useState(EMPTY_LIBRARY_SEARCH);
  const [confirmedSearch,setConfirmedSearch]=useState(null);
  const [slowSearch,setSlowSearch]=useState('');
  const searchRunner=useRef(null),searchQuery=useRef(query),searchComposing=useRef(false);searchQuery.current=query;
  const fullMatches=fullSearch.query===query.trim()?fullSearch.matches:[];
  const searchPending=!!query.trim()&&(fullSearch.query!==query.trim()||fullSearch.status==='loading'),searchFailed=!!query.trim()&&fullSearch.query===query.trim()&&fullSearch.status==='error';
  const [layout, setLayout] = useState('list');
  const [status, setStatus] = useState('all');
  const [sort, setSortKey] = useState('last_read');
  const [sortDir, setSortDir] = useState(defaultDirection('last_read'));
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(()=>{try{const n=Number(localStorage.getItem('paperdesk.library.pageSize'));return PAGE_SIZES.includes(n)?n:50;}catch{return 50;}});
  const setSort = key => { setSortKey(key); setSortDir(defaultDirection(key)); };
  const sortByColumn = key => { if (key === sort) setSortDir(d => d === 'asc' ? 'desc' : 'asc'); else setSort(key); };
  const [reader, setReader] = useState(null);
  const [edit, setEdit] = useState(null);
  const [toast, setToast] = useState(null);
  const [folderModal, setFolderModal] = useState(false);
  const [folderName, setFolderName] = useState('');
  const [folderParent, setFolderParent] = useState('');
  const [busy, setBusy] = useState('');
  const [mobileNav, setMobileNav] = useState(false);
  const [libraryDrawer,setLibraryDrawer]=useState(()=>librarySidebarLayout(window.innerWidth).drawer);
  const folderPane=useRef(null),folderDrawerTrigger=useRef(null);
  const changeDrawerMode=useCallback(value=>{setLibraryDrawer(value);if(!value)setMobileNav(false);},[]);
  const closeFolderDrawer=useCallback((restore=false)=>{setMobileNav(false);if(restore)requestAnimationFrame(()=>folderDrawerTrigger.current?.focus({preventScroll:true}));},[]);
  const [attach, setAttach] = useState('');
  const [loaded, setLoaded] = useState(false),[libraryError,setLibraryError]=useState(null),[libraryReading,setLibraryReading]=useState(false);
  const [selected,setSelected]=useState([]),[tagFilter,setTagFilter]=useState(''),[folderEdit,setFolderEdit]=useState(null);
  const folderInput=useRef();
  const [importReport,setImportReport]=useState(null),[reportOpen,setReportOpen]=useState(false),[importProgress,setImportProgress]=useState(null);
  const [waitingImports,setWaitingImports]=useState([]),[waitingOpen,setWaitingOpen]=useState(false);
  const importing=useRef(false),importCancel=useRef(false),libRef=useRef(lib),libraryRead=useRef(0);libRef.current=lib;
  const importedIds=importReport?importedPaperIds(importReport):[];
  const input = useRef();
  // An optional action ({label,run}) adds one follow-up button, e.g. view a saved note or retry a list read.
  const notify = useCallback((message,action=null) => setToast({message:apiErrorMessage(message),action:action?.label&&typeof action.run==='function'?action:null}), []);
  // This shared read owns its error and retry. Callers that have already saved
  // must not turn a later list-read failure into a failed write or another toast.
  const reload = useCallback(async () => {
    const request=++libraryRead.current;
    setLibraryReading(true);
    try{
      const token=beginPaperPreferencesSync(),data=await api('/library');
      // A later read (including the post-PATCH refresh) owns this workspace.
      // Superseded success, error and cleanup must not replace its state.
      if(request!==libraryRead.current)return libRef.current;
      migratePaperPreferences(localStorage,data.papers.map(paper=>paper.id),(id,body)=>api('/client-migrations/'+id,json(body)),token).catch(()=>{if(request===libraryRead.current)notify(tr('阅读偏好暂未更新，原偏好已保留，将自动重试。'));});
      libRef.current=data;setLib(data);setLoaded(true);setLibraryError(null);return data;
    }catch(error){if(request===libraryRead.current)setLibraryError(error);return libRef.current;}
    finally{if(request===libraryRead.current)setLibraryReading(false);}
  }, []);
  useEffect(()=>{
    let active=true;
    const sync=async()=>{try{const token=beginPaperPreferencesSync();const result=await api('/library/identities');if(active)await migratePaperPreferences(localStorage,result.paper_ids,(id,body)=>api('/client-migrations/'+id,json(body)),token);}catch{/* Offline never means deleted. */}};
    const focus=()=>{sync();};
    window.addEventListener('focus',focus);window.addEventListener('online',focus);
    const timer=setInterval(()=>{if(document.visibilityState==='visible')sync();},5000);
    sync();
    return()=>{active=false;clearInterval(timer);window.removeEventListener('focus',focus);window.removeEventListener('online',focus);};
  },[]);
  // Uploads waiting for a decision are kept by the server (PD-LIB-001 批量与恢复), so a reload shows them again.
  const loadWaiting = useCallback(async () => { try { setWaitingImports((await api('/imports/pending')).items); } catch {} }, []);
  useEffect(() => { if (route.kind === 'library') loadWaiting(); }, [route.kind, loadWaiting]);
  useEffect(()=>{
    if(!libraryDrawer||!mobileNav||route.kind!=='library')return;
    // A paper or folder menu opened from the drawer is drawn on <body> (.paper-menu-layer), like dialogs: using it, or
    // Esc inside it, belongs to that menu and keeps the drawer open, so its follow-up dialog and focus return stay visible.
    const outside=e=>{if(document.querySelector('.modal-backdrop,[data-paper-tags-open="true"]'))return;if(folderPane.current?.contains(e.target)||folderDrawerTrigger.current?.contains(e.target)||e.target.closest('.library-navigation,.library-aux-menu,.paper-menu-layer'))return;closeFolderDrawer(true);};
    const escape=e=>{if(e.key!=='Escape'||e.isComposing||e.defaultPrevented||document.querySelector('[data-library-aux-menu-open="true"],[data-action-hint-open="true"],[data-paper-tags-open="true"],.modal-backdrop,.paper-menu-layer'))return;e.preventDefault();e.stopImmediatePropagation();closeFolderDrawer(true);};
    document.addEventListener('pointerdown',outside,true);window.addEventListener('keydown',escape,true);
    const frame=requestAnimationFrame(()=>{const target=folderPane.current?.querySelector('.folder-tree-row.active .folder-link')||folderPane.current?.querySelector('button,a');target?.focus({preventScroll:true});});
    return()=>{cancelAnimationFrame(frame);document.removeEventListener('pointerdown',outside,true);window.removeEventListener('keydown',escape,true);};
  },[libraryDrawer,mobileNav,route.kind,closeFolderDrawer]);
  useEffect(() => {
    let active = true;
    setReader(null); setRouteError('');
    const finish = paper => {
      if (!active) return;
      if(paper) window.history.replaceState(window.history.state,'',canonicalPaperPath(paper,route,window.location.hash));
      if(paper?.filename&&(!paper.opening_position||!Number.isInteger(paper.opening_position.initial_page)))throw Error(tr('打开位置暂不可用，请重试。'));
      setReader(paper||null);
      setRouteReady(route);
    };
    const request = route.kind==='library' ? reload().then(()=>null) : routeMetadata(route,api);
    // A paper that does not exist (HTTP 404) shows the not-found page; any other failure keeps its reason and a retry.
    if(request?.then) request.then(finish).catch(e=>{if(!active)return;if(paperMissing(e)){setRouteReady(route);return;}setRouteError(e.message);setRouteReady(route);});
    else finish(request);
    return () => { active = false; };
  }, [route,reload,notify]);
  useEffect(() => {
    document.title = routeReady === route && reader ? `${reader.title} · PaperDesk` : tr("PaperDesk · 本地文献库");
  }, [reader,route,routeReady,language]);
  useEffect(() => { setPage(1); }, [view, status, tagFilter, query, sort, sortDir, pageSize]);
  const selectionScope=JSON.stringify([route.kind,view,status,tagFilter,query,sort,sortDir]),previousSelectionScope=useRef(selectionScope);
  useEffect(()=>{if(previousSelectionScope.current===selectionScope)return;previousSelectionScope.current=selectionScope;if(selected.length){setSelected([]);notify(route.kind==='library'?tr('列表范围或排序已变化，已清除选择'):tr('已退出文献库，已清除选择'));}},[selectionScope,selected.length,notify,route.kind]);
  useEffect(() => { try { localStorage.setItem('paperdesk.library.pageSize', String(pageSize)); } catch {} }, [pageSize]);
  useEffect(() => { if (!toast) return; const id = setTimeout(() => setToast(null), toast.action?8000:4500); return () => clearTimeout(id); }, [toast]);
  useEffect(()=>{const runner=createLibrarySearch({search:(value,signal)=>api('/search?q='+encodeURIComponent(value),{signal}),onChange:setFullSearch});searchRunner.current=runner;runner.setQuery(searchQuery.current);return()=>{runner.dispose();if(searchRunner.current===runner)searchRunner.current=null;};},[]);
  useEffect(()=>{if(!searchComposing.current)searchRunner.current?.setQuery(query);},[query]);
  useEffect(()=>{searchComposing.current=false;},[route.kind,view]);
  useEffect(()=>{
    setSlowSearch('');
    if(!searchPending||searchComposing.current)return;
    const current=query.trim(),timer=setTimeout(()=>setSlowSearch(current),600);
    return()=>clearTimeout(timer);
  },[query,searchPending,fullSearch.query,fullSearch.status]);
  async function update(p, values) {
    const result=await api('/papers/'+p.id,json(values,'PATCH'));
    // PATCH is the confirmation. Keep it even if refreshing the shared list
    // fails; retrying that read must never repeat this mutation.
    const confirmed={...libRef.current,papers:libRef.current.papers.map(item=>item.id===result.id?{...item,...result}:item)};
    libRef.current=confirmed;setLib(confirmed);
    setReader(current=>current?.id===result.id?{...current,...result}:current);
    await reload();
    if(!paperMatchesLibrary(result,{view,status,tag:tagFilter,query:shownQuery,fullMatches:shownMatches,importedIds})){setSelected(ids=>ids.filter(id=>id!==result.id));if(route.kind==='library')notify(tr('已保存，已移出当前结果'));}
    return result;
  }
  async function importFiles(files, forcedAttach = attach, intoFolder = null) {
    if (importing.current) return notify(tr('已有导入正在进行，请等待完成或先取消'));
    if (forcedAttach) return attachPdf(files, forcedAttach);
    const report = createImportReport(files, {folderPick: Array.from(files).some(f => f.webkitRelativePath)});
    if (input.current) input.current.value = '';
    if (!hasPdf(report)) return notify(tr("请选择 PDF 文件"));
    report.intoFolder = intoFolder; report.baseParent = view.startsWith('folder:') ? view.slice(7) : '';
    await executeImport(report);
  }
  // One batch at a time; the summary opens when it ends and the library scope stays where the user left it (PD-LIB-001).
  async function executeImport(report) {
    importing.current = true; importCancel.current = false; setReportOpen(false);
    const knownFolders = [...libRef.current.folders];
    async function importFolder(file) {
      let parent = report.baseParent;
      const parts = (file.webkitRelativePath || '').split('/').slice(0, -1).filter(Boolean);
      for (const name of parts) {
        let folder = knownFolders.find(f => f.name === name && (f.parent_id || '') === parent);
        if (!folder) { folder = await api('/folders', json({name, parent_id: parent || null})); knownFolders.push(folder); }
        parent = folder.id;
      }
      return parent;
    }
    try {
      await runImport(report, {
        isCancelled: () => importCancel.current,
        onProgress: ({index, total, item}) => setImportProgress({index, total, name: item.name, counts: importCounts(report), cancelling: importCancel.current}),
        send: async item => {
          if (item.folder === undefined) item.folder = report.intoFolder ?? await importFolder(item.file);
          const data = new FormData(); data.append('file', item.file); data.append('request_id', item.requestId);
          return api('/import?folder=' + encodeURIComponent(item.folder) + '&attach_to=', {method: 'POST', body: data});
        },
      });
    } finally { importing.current = false; setImportProgress(null); }
    await reload();
    await loadWaiting();
    setImportReport({...report, items: [...report.items]}); setReportOpen(true);
  }
  // One choice for a waiting upload; the server re-checks the library before it writes. The batch report and the
  // waiting list both follow the server's answer.
  async function resolveWaiting(id, body) {
    const result = await api('/imports/pending/' + encodeURIComponent(id), json(body));
    setWaitingImports(items => afterDecision(items, id, result));
    setImportReport(report => report && report.items.some(item => item.requestId === id) ? {...applyDecision(report, id, result), items: [...report.items]} : report);
    if (result.status !== 'pending') await reload();
    if (result.status === 'unknown') { notify(tr('待确认的文件已不在，请重新选择原文件')); loadWaiting(); }
    return result;
  }
  function retryImport() { if (!importReport || importing.current) return; executeImport(prepareRetry(importReport)); }
  async function attachPdf(files, paperId) {
    const file = Array.from(files).find(f => f.name.toLowerCase().endsWith('.pdf'));
    if (!file) return notify(tr("请选择 PDF 文件"));
    importing.current = true; let message = '';
    setBusy(tr`正在导入 ${1} / ${1} · ${file.name}`);
    try { const data = new FormData(); data.append('file', file); const result = await api('/import?folder=&attach_to=' + encodeURIComponent(paperId), {method: 'POST', body: data}); const duplicate = result.status === 'existing'; message = tr`已导入 ${duplicate ? 0 : 1} 篇文献${duplicate ? tr`，跳过 ${1} 个重复文件` : ''}`; }
    catch (e) { message = file.name + '：' + e.message; }
    finally { importing.current = false; setBusy(''); setAttach(''); if (input.current) input.current.value = ''; }
    const refreshed = await reload(); if (reader?.id === paperId) openPaperRoute(refreshed.papers.find(p => p.id === paperId) || paperId);
    notify(message);
  }
  function navigate(name){if(name==='settings'&&view==='settings')return;const action=()=>navigateWorkspace(name);if(workspaceGuard.current)workspaceGuard.current(action);else action();}
  const navigateWorkspaceRef=useRef(null);
  function navigateWorkspace(name) { searchComposing.current=false; window.history.replaceState(window.history.state,'',name==='settings'?'/?view=settings':'/');setView(name); setSort(name==='recent'?'last_read':name==='imported'?'created':'updated'); setQuery(''); setStatus('all');setTagFilter(''); closeFolderDrawer(libraryDrawer&&mobileNav); }
  // History Back/Forward across settings (PD-GEN-009). Moves between sub-pages are handled inside SettingsPanel;
  // here only entering settings, and leaving it for the library address, which honours the same draft guard.
  const viewRef=useRef(view);viewRef.current=view;
  useEffect(()=>{
    const onPop=()=>{
      const settings=readSettingsLocation(window.location);
      if(settings){if(viewRef.current!=='settings')setView('settings');return;}
      if(viewRef.current!=='settings'||window.location.pathname!=='/')return;
      const guard=workspaceGuard.current;let ran=false;
      const leave=()=>{ran=true;navigateWorkspaceRef.current('recent');};
      if(guard)guard(leave);else leave();
      if(!ran&&guard.address)window.history.pushState(window.history.state,'',guard.address());
    };
    window.addEventListener('popstate',onPop);
    return()=>window.removeEventListener('popstate',onPop);
  },[]);
  const resultScope=JSON.stringify([route.kind,view,status,tagFilter,sort,sortDir,pageSize,importedIds]);
  // Keep one confirmed query/page only inside the same non-query scope. The
  // current input stays editable; partial metadata matches are not a new result.
  const heldSearch=(searchPending||searchFailed)&&confirmedSearch?.scope===resultScope?confirmedSearch:null;
  const searchUnready=(searchPending||searchFailed)&&!heldSearch;
  const shownQuery=heldSearch?heldSearch.query:query.trim(),shownMatches=heldSearch?heldSearch.matches:fullMatches;
  const committingQuery=!searchPending&&!searchFailed&&confirmedSearch?.query!==query.trim();
  const resultConditionsChanged=previousSelectionScope.current!==selectionScope;
  let rows=lib.papers.filter(p=>paperMatchesLibrary(p,{view,importedIds}));
  const scopeCount=rows.length;
  rows=searchUnready?[]:rows.filter(p=>paperMatchesLibrary(p,{view,status,tag:tagFilter,query:shownQuery,fullMatches:shownMatches,importedIds}));
  rows = sortPapers(rows, sort, sortDir);
  const libraryTags=[...new Set(lib.papers.flatMap(p=>Array.isArray(p.tags)?p.tags:[]))].sort((a,b)=>a.localeCompare(b));
  const loadPaper=id=>api('/papers/'+id);
  const paged = pageSlice(rows, heldSearch?heldSearch.page:committingQuery||resultConditionsChanged?1:page, pageSize),emptyKind=libraryEmptyState({loaded,total:lib.papers.length,view,scopeCount,filteredCount:rows.length});
  useLayoutEffect(()=>{
    if(!loaded||searchPending||searchFailed)return;
    if(committingQuery){setPage(1);if(selected.length)setSelected([]);}
    setConfirmedSearch(current=>current?.scope===resultScope&&current.query===query.trim()&&current.matches===fullMatches&&current.page===paged.page?current:{scope:resultScope,query:query.trim(),matches:fullMatches,page:paged.page});
  },[loaded,searchPending,searchFailed,resultScope,query,fullMatches,paged.page,committingQuery]);
  const shownSelected=previousSelectionScope.current!==selectionScope||committingQuery?[]:selected;
  function changeResultPage(next){if(heldSearch)setConfirmedSearch(current=>current?.scope===heldSearch.scope&&current.query===heldSearch.query?{...current,page:next}:current);setPage(next);window.scrollTo({top:0});}
  // Continue reading with no reading record at all: one line and the way out, no filters, search or bulk bar (QA A05).
  const scopeEmpty=emptyKind==='recent';
  function clearLibraryFilters(){setQuery('');setStatus('all');setTagFilter('');if(!['recent','library'].includes(view))setView('library');}
  const currentFolder = lib.folders.find(f => view === 'folder:' + f.id);
  // Main-list paper menu (PD-FLD-008 r27): same menu as the sidebar; 从此文件夹移出 only inside an explicit folder.
  const listMenuScope=currentFolder?.id||'';
  const listPaperMenu=usePaperMenu({folders:lib.folders,papers:lib.papers,reload,notify,AttachmentManager,onEdit:setEdit,
    findTarget:(scope,id)=>document.querySelector('.main-workspace [data-paper-menu-title="'+id+'"]')});
  const saveFields=(p,values,{keepMine}={})=>saveInlineFields({paper:p,values,load:loadPaper,save:update,keepMine});
  const title = currentFolder?.name || ({ unfiled: tr('未分类文献'), library: tr("全部文献"), recent: tr("继续阅读"), imported: tr('本次导入结果'), insights: tr('文献分析'), notes: tr("全部笔记"), discover: tr("发现文献"), settings: tr("工作台设置") }[view]);


  return <div className="app-shell" data-library-drawer={libraryDrawer} onDragOver={e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }} onDrop={e => { if (e.dataTransfer.files.length) { e.preventDefault(); importFiles(e.dataTransfer.files, ''); } }}>
    <input className="hidden" ref={folderInput} type="file" webkitdirectory="" directory="" multiple onChange={e=>{importFiles(e.target.files,'');e.target.value='';}}/>
    <input ref={input} className="hidden" type="file" accept="application/pdf,.pdf" multiple={!attach} onChange={e => importFiles(e.target.files)} />
    {libraryDrawer&&mobileNav&&route.kind==='library'&&<button type="button" className="library-folder-backdrop" aria-label={tr('关闭文件夹目录')} onClick={()=>closeFolderDrawer(true)}/>}
    <aside inert={route.kind!=='library'} aria-hidden={route.kind!=='library'} id="library-left-sidebar" className={'library-sidebar'+(mobileNav?' drawer-open':'')}>
      <LibrarySidebarResizer onDrawerMode={changeDrawerMode}/>
      <LibraryNavigation view={view} onNavigate={navigate} active={route.kind==='library'}/>
      <section ref={folderPane} id="library-folders-sidebar" className="library-folder-panel" inert={libraryDrawer&&!mobileNav} aria-hidden={libraryDrawer&&!mobileNav}>
        <div className="library-folder-header"><h2>{tr("文献文件夹")}</h2><button className="icon-btn" aria-label={tr("新建文件夹")} title={tr("新建文件夹")} onClick={()=>{setFolderName('');setFolderParent(currentFolder?.id||'');setFolderModal(true);}}><Plus size={15}/></button></div>
        {!loaded?<div className="library-initial-folders" aria-hidden="true"/>:<FolderTree folders={lib.folders} papers={lib.papers} AttachmentManager={AttachmentManager} onEditPaper={setEdit} order={lib.sidebar_order} onSaveFields={(p,values,{keepMine}={})=>saveInlineFields({paper:p,values,load:loadPaper,save:update,keepMine})} view={view} selected={selected} onNavigate={navigate} onPaperOpen={()=>closeFolderDrawer(libraryDrawer&&mobileNav)} onFolderDeleted={id=>{if(view==='folder:'+id)navigate('library');}} reload={reload} notify={notify} onImportFiles={(files,folderId)=>importFiles(files,'',folderId)} emptyAction={!lib.folders.length?<button type="button" className="library-folder-empty" onClick={()=>{setFolderName('');setFolderParent('');setFolderModal(true);}}>{tr("＋ 创建第一个文件夹")}</button>:null}/>}
      </section>
    </aside>
    <main inert={route.kind!=='library'} aria-hidden={route.kind!=='library'} className="main-workspace"><div className="topbar"><button ref={folderDrawerTrigger} type="button" className="icon-btn library-folder-toggle" aria-label={tr(mobileNav?'收起文件夹目录':'展开文件夹目录')} aria-controls="library-folders-sidebar" aria-expanded={libraryDrawer&&mobileNav} onClick={()=>setMobileNav(value=>!value)}><Folder size={20}/></button>{currentFolder ? <FolderBreadcrumb folders={lib.folders} current={currentFolder} onNavigate={navigate}/> : <h1 className="workspace-title">{title}</h1>}</div>
      <div className="workspace-body">
      {libraryError&&<div className="library-read-error" role="alert"><span>{loaded?tr("文献库暂时无法更新"):tr("暂时无法读取文献库")}</span><button type="button" className="btn small" disabled={libraryReading} aria-busy={libraryReading} onClick={reload}>{tr("重试")}</button></div>}
      {['library', 'recent', 'unfiled', 'imported'].includes(view) || view.startsWith('folder:') ? <>
        <div className="library-bar">{!scopeEmpty&&<div className="filter-tabs">{[['all', tr("全部")], ['unread', tr("未读")], ['reading', tr("阅读中")], ['done', tr("已读")]].map(([id, text]) => <button key={id} className={status === id ? 'selected' : ''} onClick={() => setStatus(id)}>{text}</button>)}</div>}<div className="bar-actions">{waitingImports.length>0&&!importProgress&&<button type="button" className="btn small import-pending-open" onClick={()=>setWaitingOpen(true)}>{tr`待确认导入（${waitingImports.length}）`}</button>}{importReport&&!reportOpen&&!importProgress&&<button type="button" className="btn small import-report-reopen" onClick={()=>setReportOpen(true)}>{tr('导入报告')}</button>}<LibraryActions onImport={()=>{setAttach('');input.current.click();}} onImportFolder={()=>folderInput.current.click()} onRepair={()=>setRepair(true)} exportHref={'/api/export/bibtex?ids='+(rows.map(p=>p.id).join(',')||'none')} exportCount={rows.length} onFolderEdit={currentFolder?()=>setFolderEdit(currentFolder):undefined} folderName={currentFolder?.name||''}/>{!scopeEmpty&&<><button className={'icon-btn ' + (layout === 'list' ? 'pressed' : '')} title={tr("列表视图")} onClick={() => setLayout('list')}><List size={17} /></button><button className={'icon-btn ' + (layout === 'grid' ? 'pressed' : '')} title={tr("卡片视图")} onClick={() => setLayout('grid')}><LayoutGrid size={16} /></button></>}</div></div>
        {!scopeEmpty&&<div className="search-row"><label className="search-box" aria-busy={searchPending}>{searchPending&&slowSearch===query.trim()?<LoaderCircle size={17} className="spin" aria-label={tr('正在搜索')}/>:<Search size={17} aria-hidden="true"/>}<input aria-label={tr("搜索标题、作者、标签或全文内容…")} aria-describedby={searchFailed?'library-search-error':undefined} value={query} onChange={e => setQuery(e.target.value)} onCompositionStart={()=>{searchComposing.current=true;searchRunner.current?.setQuery('');}} onCompositionEnd={e=>{searchComposing.current=false;setQuery(e.currentTarget.value);searchRunner.current?.setQuery(e.currentTarget.value);}} onKeyDown={e=>{if(e.key==='Enter'&&!searchComposing.current&&!e.isComposing&&!e.nativeEvent?.isComposing&&e.keyCode!==229){e.preventDefault();searchRunner.current?.submit(query);}}} placeholder={tr("搜索标题、作者、标签或全文内容…")} />{query && <button type="button" className="icon-btn" aria-label={tr('清除搜索')} onClick={() => setQuery('')}><X size={14} /></button>}</label><TagFilterButton tags={libraryTags} value={tagFilter} onChange={setTagFilter}/><select aria-label={tr("排序方式")} value={sort} onChange={e => setSort(e.target.value)}><option value="last_read">{tr("最近阅读")}</option><option value="updated">{tr("最近更新")}</option><option value="year">{tr("发表年份")}</option><option value="title">{tr("标题排序")}</option><option value="authors">{tr("作者排序")}</option><option value="created">{tr("导入时间")}</option><option value="importance">{tr("重要度")}</option><option value="impact">{tr("影响因子")}</option></select></div>}
        {searchFailed&&<p id="library-search-error" className="library-search-error" role="alert"><span>{tr('搜索失败：')}{apiErrorMessage(fullSearch.error)}</span><button type="button" className="btn small" onClick={()=>searchRunner.current?.retry()}>{tr('重试')}</button></p>}
        <section className="library-results" aria-label={shownQuery?tr('搜索结果：')+' '+shownQuery:tr('文献列表')} aria-busy={searchPending}>
        {!scopeEmpty&&<BulkToolbar layout={layout} selected={shownSelected} setSelected={setSelected} rows={rows} pageRows={paged.items} folders={lib.folders} reload={reload} notify={notify}/>}
        {!loaded ? <div className="library-initial-list" aria-hidden="true"/> : rows.length ? <>{layout === 'list' ? <PaperTable notify={notify} onStatus={(p,status)=>update(p,paperEditSubmission({status},p))} metricRows={rows} rows={paged.items} selected={shownSelected} setSelected={setSelected} sort={sort} dir={sortDir} onSort={sortByColumn} onEdit={setEdit} onTag={setTagFilter} onImportance={(p, importance) => update(p, paperEditSubmission({importance},p)).catch(e => notify(e.message))} onSaveFields={saveFields} onTagChange={(p,change)=>saveTagChange({paper:p,...change,load:loadPaper,save:update})} onLatest={reload} paperMenu={listPaperMenu} menuScope={listMenuScope} allTags={libraryTags} columnPreference={columnPreference} columnWidths={columnWidths} onColumnWidths={saveColumnWidths} onColumnPreference={value=>{setColumnPreference(value);try{writeColumnPreference(window.localStorage,value);}catch{}}}/> : <div className="paper-cards">{paged.items.map(p => <PaperCard key={p.id} paper={p} selected={shownSelected.includes(p.id)} selection={shownSelected} notify={notify} onSelect={(paper,checked)=>setSelected(current=>checked?[...new Set([...current,paper.id])]:current.filter(id=>id!==paper.id))} onStatus={(paper,status)=>update(paper,paperEditSubmission({status},paper))} onEdit={setEdit} paperMenu={listPaperMenu} menuScope={listMenuScope} onSaveFields={saveFields} onLatest={reload}/>)}</div>}{listPaperMenu.element}<Pagination total={rows.length} page={paged.page} pages={paged.pages} from={paged.from} to={paged.to} size={pageSize} onPage={changeResultPage} onSize={setPageSize}/></> : (searchPending||searchFailed) ? null : scopeEmpty ? <p className="library-scope-empty">{tr('还没有阅读记录')}<span aria-hidden="true">·</span><button type="button" onClick={()=>navigate('library')}>{tr('查看全部文献')}</button>{importedIds.length>0&&<><span aria-hidden="true">·</span><button type="button" onClick={()=>navigate('imported')}>{tr('查看导入结果')}</button></>}</p> : <div className="library-empty"><Empty title={emptyKind==='library'?tr('从一篇论文，开始你的研究空间'):tr('没有找到匹配的文献')} text={emptyKind==='library'?tr('把 PDF 拖到这里，或批量导入文件。正文、图表和笔记，从此放在一起。'):[title,query,tagFilter,status!=='all'?statusNames[status]:''].filter(Boolean).join(' · ')}><div className="empty-actions">{emptyKind==='library'?<><button className="btn primary" onClick={()=>{setAttach('');input.current.click();}}><Upload size={16}/>{tr('导入 PDF')}</button><button className="btn" onClick={async()=>{try{setBusy(tr('正在创建示例…'));await api('/demo',json({}));await reload();}catch(e){notify(e.message);}finally{setBusy('');}}}>{tr('体验示例文献')}<ArrowUpRight size={15}/></button></>:<button className="btn primary" onClick={clearLibraryFilters}>{tr('清除筛选')}</button>}</div></Empty></div>}
        </section>
      </> : view === 'insights' ? <LibraryInsights lib={lib} reload={reload} onOpenPaper={p=>openPaperRoute(p)} onEdit={setEdit} onBack={()=>navigate('library')}/> : view === 'notes' ? <NotesReview lib={lib} notify={notify} onNotesChanged={reload} onRegisterLeaveGuard={registerWorkspaceGuard}/> : view === 'discover' ? <Discover reload={reload} notify={notify} /> : <SettingsPanel notify={notify} reload={reload} onRegisterLeaveGuard={registerWorkspaceGuard} MigrationReport={MigrationReport}/>}
      </div>
    </main>
    {route.kind !== 'library' && routeReady === route && reader?.filename && <ReaderPage key={reader.id} initial={reader} folders={lib.folders} onClose={openLibrary} notify={notify} onUpdate={update} onPdfReplaced={async paper=>{const refreshed=await reload().catch(()=>null);openPaperRoute(refreshed?.papers.find(item=>item.id===paper.id)||paper.id);}} />}
    {route.kind !== 'library' && (routeReady !== route || !reader?.filename) && <div className="paper-route-state"><header><button className="btn" onClick={openLibrary}><ArrowLeft size={16}/>{tr("文献库")}</button></header>{routeReady !== route ? <div className="loading"><LoaderCircle className="spin"/>{tr("正在打开文献")}</div> : routeError ? <Empty title={tr("暂时无法打开文献")} text={routeError}><button className="btn" onClick={()=>route.kind==='paper'?openPaperRoute(route.id,route.page):openLibrary()}>{tr("重试")}</button></Empty> : reader ? <Empty title={reader.title} text={tr("这篇文献尚未添加 PDF。添加后会沿用当前编号和地址。")}><div className="paper-identity"><span>{tr("文献编号")}</span><code>{reader.id}</code></div><div className="empty-actions"><button className="btn primary" onClick={()=>{setAttach(reader.id);input.current.click();}}>{tr("添加 PDF")}</button><button className="btn" onClick={()=>setEdit(reader)}>{tr("编辑信息")}</button><button className="btn" onClick={()=>copyPaperLink(reader).then(()=>notify(tr("文献链接已复制"))).catch(()=>notify(tr("复制失败，可复制地址栏中的链接")))}>{tr("复制文献链接")}</button></div></Empty> : <PaperNotFound onBack={openLibrary}/>}</div>}
    {repair&&<MetadataRepair livePapers={lib.papers} papers={selected.length?rows.filter(p=>selected.includes(p.id)):rows} onClose={()=>setRepair(false)} reload={reload} notify={notify}/>}
    {edit && <EditPaper paper={edit} folders={lib.folders} onPaperChanged={() => reload()} onClose={() => setEdit(null)} onSave={values => update(edit, values)} />}
    {folderEdit&&<FolderEditor folder={folderEdit} folders={lib.folders} papers={lib.papers} onDeleted={id=>{if(view==='folder:'+id)navigate('library');}} reload={reload} notify={notify} onClose={()=>setFolderEdit(null)}/>}
    {folderModal && <Modal title={tr("新建文件夹")} onClose={() => setFolderModal(false)}><form onSubmit={async e => { e.preventDefault(); try { await api('/folders', json({ name: folderName, parent_id: folderParent })); await reload(); setFolderModal(false); setFolderName(''); } catch (e) { notify(e.message); } }}><label className="field">{tr("文件夹名称")}<input autoFocus value={folderName} onChange={e => setFolderName(e.target.value)} required placeholder={tr("例如：空间蛋白组学")} /></label><label className="field">{tr("放入文件夹")}<select value={folderParent} onChange={e => setFolderParent(e.target.value)}><option value="">{tr("顶层文件夹")}</option>{lib.folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label><footer><button className="btn primary" type="submit">{tr("创建文件夹")}</button></footer></form></Modal>}
    {importProgress && <div className="busy-pill" role="status"><LoaderCircle size={17} className="spin" /><span className="busy-progress"><span>{tr`正在导入 ${importProgress.index + 1} / ${importProgress.total} · ${importProgress.name}`}</span><small>{importProgress.cancelling ? tr('当前文件处理完后停止，已完成的文献保留') : tr`新增 ${importProgress.counts.added} · 已在库中 ${importProgress.counts.duplicate} · 待确认 ${importProgress.counts.pending} · 失败 ${importProgress.counts.failed}`}</small></span><button type="button" className="btn small" disabled={importProgress.cancelling} onClick={() => { importCancel.current = true; setImportProgress(p => p && {...p, cancelling: true}); }}>{tr('取消剩余文件')}</button></div>}
    {importReport && reportOpen && !importProgress && route.kind === 'library' && <ImportReport report={importReport} onView={() => { setReportOpen(false); navigate('imported'); }} onRetry={retryImport} onPending={() => { loadWaiting(); setWaitingOpen(true); }} onClose={() => setReportOpen(false)} />}
    {waitingOpen && route.kind === 'library' && <PendingImports items={waitingImports} onResolve={resolveWaiting} onOpen={paper => { setWaitingOpen(false); openPaperRoute(paper); }} onClose={() => setWaitingOpen(false)} />}
    {busy && <div className="busy-pill"><LoaderCircle size={17} className="spin" />{busy}</div>}{toast && <div className="toast" role="status"><CheckCircle2 size={17} />{toast.message}{toast.action&&<button type="button" className="toast-action" onClick={()=>{const {run}=toast.action;setToast(null);run();}}>{toast.action.label}</button>}<button onClick={() => setToast(null)} aria-label={tr("关闭通知")}><X size={15} /></button></div>}
  </div>;
}
