import {apiErrorMessage} from './shared/apiErrorMessage';
import {createAnalysisLoader,immediateAnalysisKinds,analysisData,pollAnalysis} from './analysisLoader.js';
import {AnalysisStatus} from './AnalysisStatus';
import {beginPaperDrag} from './folderDragModel.js';
import {saveInlineFields,saveTagChange} from './inlinePaperEdit.js';
import {AuthorFormField} from './AuthorList.jsx';
import {TagFilterButton} from './TagFilterButton.jsx';
import {PaperCard} from './PaperCard.jsx';
import {InlineField,readColumnPreference,writeColumnPreference} from './InlineEdit.jsx';
import {readColumnWidths,writeColumnWidths} from './columnWidthModel.js';
import {GeneralSettings} from './LanguageSettings.jsx';
import {noteEditSubmission} from './noteEditSubmission';
import {routeMetadata} from './routeMetadata';
import {tr,useLanguage} from './shared/i18n';
import {FolderTree,FolderMemberships,folderIds} from './FolderTree';
import {PaperTable,Pagination,FolderBreadcrumb,sortPapers,pageSlice,defaultDirection,PAGE_SIZES} from './PaperTable';
import {LibrarySidebarResizer} from './LibrarySidebarResizer';
import {LibraryNavigation} from './LibraryNavigation';
import {librarySidebarLayout} from './librarySidebarModel';
import {readerPanelLayout,readerPanelResizeBounds,readReaderLayout,actionableResume} from './readerPanelLayout';
import {ReaderPanelResizer} from './ReaderPanelResizer';
import {ReaderExportMenu} from './ReaderExportMenu';
import {McpCommandNotice,nextFrames,useMcpReaderLink} from './McpReaderControl';
import {layoutNeedsGuard} from './mcpReaderLink';
import {settingsEditSubmission} from './shared/settingsEditModel';
import McpSettings from './McpSettings';
import {figureContext as createFigureContext,resolveFigureContext} from './figureContext';
import {libraryEmptyState,paperMatchesLibrary} from './libraryEmptyState';
import {ReadingStatusMenu} from './ReadingStatusMenu.jsx';
import {LibraryActions} from './LibraryActions';
import {ReadPaperMigrationReport} from './ReadPaperMigrationReport';
import {NoteEditor} from './NoteEditor.jsx';
import {MetadataRepair} from './MetadataRepair';
import {NotesReview} from './NotesReview';
import {TakeawayField,TakeawayPreview} from './shared/TakeawayField';
import {paperEditForm,paperEditSnapshot,paperEditPatch,planPaperEdit,resolvePaperEdit,paperEditSubmission} from './shared/paperEditModel';
import {PaperConflictChoices} from './shared/PaperConflictChoices';
import {takeawayValid} from './shared/takeaway';
import React, { useState, useEffect,useLayoutEffect, useRef, useCallback } from 'react';
import { createRoot } from 'react-dom/client';
import { Library, Search, Plus, Upload, Folder, Clock3, NotebookPen, Compass, Settings, ArrowUpRight, ChevronRight, ChevronLeft, ChevronDown, MoreHorizontal, FileText, X, Check, Download, LayoutGrid, List, BookOpen, Sparkles, PanelLeftOpen,PanelLeftClose, PanelRightClose, PanelRightOpen, Highlighter, Quote, Languages, ScanLine, Image, Link, Send, LoaderCircle, Trash2, Pencil, ArrowLeft, SlidersHorizontal, HardDrive, ShieldCheck, CheckCircle2, Copy, ExternalLink, FolderPlus, Menu, Sun, Moon, ZoomIn, ZoomOut, Pin, Database, FileUp, ChevronUp, Maximize2 } from 'lucide-react';
import 'katex/dist/katex.min.css';
import './style.css';
import './reader.css';
import './library-sidebar.css';
import { PdfDocument } from './PdfDocument';
import {createReadingProgressSession} from './readingProgressSession';
import { FigureViewer } from './FigureViewer';
import {ReaderNavigation} from './ReaderNavigation';
import {ReadingControls} from './ReadingControls';
import {SelectionToolbar} from './SelectionToolbar';
import {SelectionTranslation} from './SelectionTranslation.jsx';
import {DictionaryLookupButton} from './DictionaryLookupButton';
import {ActionHint} from './shared/ActionHint';
import {SelectionSettingsMenu} from './SelectionSettingsMenu';
import {isLongSelection,mergeSelection} from './shared/selectionActions';
import {UserRequestPreview} from './UserRequestPreview';
import {runReviewedRequest} from './shared/requestPreviewActions';
import {ReferenceCard,ReferencePopup,ReferencePopover} from './ReferenceCards';
import {parseReferenceLabels} from './shared/referenceLinks';
import {paperPath,resolvePaperRoute,canonicalPaperPath,copyPaperLink} from './shared/paperRoutes';
import {usePaperRoute} from './usePaperRoute';
import './reader-ux.css';
import {FigureCatalog,FigureRegionEditor} from './FigureCatalog';

import {statusNames,kindNames,api,json,Icon,Markdown,Modal,Empty,cropURL} from './shared/ui';
import {BulkToolbar,FolderEditor} from './LibraryTools';
import {DeepReading,NotesPanel,ReaderInfo,TranslationPanel,ColorChoices} from './ReaderTools';
function App() {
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
  const [fullMatches, setFullMatches] = useState([]);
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
  const [toast, setToast] = useState('');
  const [folderModal, setFolderModal] = useState(false);
  const [folderName, setFolderName] = useState('');
  const [folderParent, setFolderParent] = useState('');
  const [busy, setBusy] = useState('');
  const [mobileNav, setMobileNav] = useState(false);
  const [libraryDrawer,setLibraryDrawer]=useState(()=>librarySidebarLayout(window.innerWidth).drawer);
  const folderPane=useRef(null),folderDrawerTrigger=useRef(null);
  const changeDrawerMode=useCallback(value=>{setLibraryDrawer(value);if(!value)setMobileNav(false);},[]);
  const closeFolderDrawer=useCallback((restore=false)=>{setMobileNav(false);if(restore)requestAnimationFrame(()=>folderDrawerTrigger.current?.focus({preventScroll:true}));},[]);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [attach, setAttach] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [selected,setSelected]=useState([]),[tagFilter,setTagFilter]=useState(''),[folderEdit,setFolderEdit]=useState(null);
  const folderInput=useRef();
  const input = useRef();
  const notify = useCallback(message => setToast(apiErrorMessage(message)), []);
  const reload = useCallback(async () => { const data = await api('/library'); setLib(data); setLoaded(true); return data; }, []);
  useEffect(()=>{
    if(!libraryDrawer||!mobileNav||route.kind!=='library')return;
    const outside=e=>{if(document.querySelector('.modal-backdrop,[data-paper-tags-open="true"]'))return;if(folderPane.current?.contains(e.target)||folderDrawerTrigger.current?.contains(e.target)||e.target.closest('.library-navigation,.library-aux-menu'))return;closeFolderDrawer(true);};
    const escape=e=>{if(e.key!=='Escape'||e.isComposing||e.defaultPrevented||document.querySelector('[data-library-aux-menu-open="true"],[data-action-hint-open="true"],[data-paper-tags-open="true"],.modal-backdrop'))return;e.preventDefault();e.stopImmediatePropagation();closeFolderDrawer(true);};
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
    if(request?.then) request.then(finish).catch(e=>{if(active){setRouteError(e.message);setRouteReady(route);notify(e.message);}});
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
  useEffect(() => { if (!toast) return; const id = setTimeout(() => setToast(''), 4500); return () => clearTimeout(id); }, [toast]);
  useEffect(() => { let active = true; const timer = setTimeout(() => { if (query.trim()) api('/search?q=' + encodeURIComponent(query)).then(r => active && setFullMatches(r)).catch(() => {}); else setFullMatches([]); }, 250); return () => { active = false; clearTimeout(timer); }; }, [query]);
  async function update(p, values) { const result = await api('/papers/' + p.id, json(values, 'PATCH')); await reload();if(!paperMatchesLibrary(result,{view,status,tag:tagFilter,query,fullMatches})){setSelected(ids=>ids.filter(id=>id!==result.id));if(route.kind==='library')notify(tr('已保存，已移出当前结果'));}setReader(current=>current?.id===result.id?{...current,...result}:current);return result; }
  async function importFiles(files, forcedAttach = attach, intoFolder = null) {
    const list = Array.from(files).filter(f => f.name.toLowerCase().endsWith('.pdf'));
    if (!list.length) return notify(tr("请选择 PDF 文件"));
    let added = 0, duplicates = 0, errors = [];
    const knownFolders=[...lib.folders];
    async function importFolder(file){
      let parent=view.startsWith('folder:')?view.slice(7):'';
      const parts=(file.webkitRelativePath||'').split('/').slice(0,-1).filter(Boolean);
      for(const name of parts){
        let folder=knownFolders.find(f=>f.name===name&&(f.parent_id||'')===parent);
        if(!folder){folder=await api('/folders',json({name,parent_id:parent||null}));knownFolders.push(folder);}
        parent=folder.id;
      }
      return parent;
    }
    for (let i = 0; i < list.length; i++) {
      setBusy(tr`正在导入 ${i + 1} / ${list.length} · ${list[i].name}`);
      const data = new FormData(); data.append('file', list[i]);
      try { const result = await api('/import?folder=' + encodeURIComponent(forcedAttach?'':intoFolder??await importFolder(list[i])) + '&attach_to=' + encodeURIComponent(forcedAttach), { method: 'POST', body: data }); if (result.duplicate) duplicates++; else added++; }
      catch (e) { errors.push(list[i].name + '：' + e.message); }
      if (forcedAttach) break;
    }
    setBusy(''); setAttach(''); if (input.current) input.current.value = ''; const refreshed=await reload(); if (forcedAttach && reader?.id===forcedAttach) openPaperRoute(refreshed.papers.find(p=>p.id===forcedAttach)||forcedAttach);
    notify(errors.length ? errors.join('；') : tr`已导入 ${added} 篇文献${duplicates ? tr`，跳过 ${duplicates} 个重复文件` : ''}`);
  }
  function navigate(name){const action=()=>navigateWorkspace(name);if(workspaceGuard.current)workspaceGuard.current(action);else action();}
  function navigateWorkspace(name) { window.history.replaceState(window.history.state,'',name==='settings'?'/?view=settings':'/');setView(name); setSort(name==='recent'?'last_read':'updated'); setQuery(''); setStatus('all');setTagFilter(''); closeFolderDrawer(libraryDrawer&&mobileNav); }
  let rows=lib.papers.filter(p=>paperMatchesLibrary(p,{view}));
  const scopeCount=rows.length;
  rows=rows.filter(p=>paperMatchesLibrary(p,{view,status,tag:tagFilter,query,fullMatches}));
  rows = sortPapers(rows, sort, sortDir);
  const libraryTags=[...new Set(lib.papers.flatMap(p=>Array.isArray(p.tags)?p.tags:[]))].sort((a,b)=>a.localeCompare(b));
  const loadPaper=id=>api('/papers/'+id);
  const paged = pageSlice(rows, page, pageSize),emptyKind=libraryEmptyState({loaded,total:lib.papers.length,view,scopeCount,filteredCount:rows.length});
  function clearLibraryFilters(){setQuery('');setStatus('all');setTagFilter('');if(!['recent','library'].includes(view))setView('library');}
  const currentFolder = lib.folders.find(f => view === 'folder:' + f.id);
  const title = currentFolder?.name || ({ unfiled: tr('未分类文献'), library: tr("我的文献库"), recent: tr("继续阅读"), notes: tr("全部笔记"), discover: tr("发现文献"), settings: tr("工作台设置") }[view]);


  return <div className="app-shell" data-library-drawer={libraryDrawer} onDragOver={e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }} onDrop={e => { if (e.dataTransfer.files.length) { e.preventDefault(); importFiles(e.dataTransfer.files, ''); } }}>
    <input className="hidden" ref={folderInput} type="file" webkitdirectory="" directory="" multiple onChange={e=>{importFiles(e.target.files,'');e.target.value='';}}/>
    <input ref={input} className="hidden" type="file" accept="application/pdf,.pdf" multiple={!attach} onChange={e => importFiles(e.target.files)} />
    {libraryDrawer&&mobileNav&&route.kind==='library'&&<button type="button" className="library-folder-backdrop" aria-label={tr('关闭文件夹目录')} onClick={()=>closeFolderDrawer(true)}/>}
    <aside inert={route.kind!=='library'} aria-hidden={route.kind!=='library'} id="library-left-sidebar" className={'library-sidebar'+(mobileNav?' drawer-open':'')}>
      <LibrarySidebarResizer onDrawerMode={changeDrawerMode}/>
      <LibraryNavigation view={view} onNavigate={navigate} active={route.kind==='library'}/>
      <section ref={folderPane} id="library-folders-sidebar" className="library-folder-panel" inert={libraryDrawer&&!mobileNav} aria-hidden={libraryDrawer&&!mobileNav}>
        <div className="library-folder-header"><h2>{tr("文献文件夹")}</h2><button className="icon-btn" aria-label={tr("新建文件夹")} title={tr("新建文件夹")} onClick={()=>{setFolderName('');setFolderParent(currentFolder?.id||'');setFolderModal(true);}}><Plus size={15}/></button></div>
        <FolderTree folders={lib.folders} papers={lib.papers} view={view} selected={selected} onNavigate={navigate} onPaperOpen={()=>closeFolderDrawer(libraryDrawer&&mobileNav)} onEdit={setFolderEdit} reload={reload} notify={notify} onImportFiles={(files,folderId)=>importFiles(files,'',folderId)} emptyAction={!lib.folders.length?<button type="button" className="library-folder-empty" onClick={()=>{setFolderName('');setFolderParent('');setFolderModal(true);}}>{tr("＋ 创建第一个文件夹")}</button>:null}/>
      </section>
    </aside>
    <main inert={route.kind!=='library'} aria-hidden={route.kind!=='library'} className="main-workspace"><div className="topbar"><button ref={folderDrawerTrigger} type="button" className="icon-btn library-folder-toggle" aria-label={tr(mobileNav?'收起文件夹目录':'展开文件夹目录')} aria-controls="library-folders-sidebar" aria-expanded={libraryDrawer&&mobileNav} onClick={()=>setMobileNav(value=>!value)}><Folder size={20}/></button>{currentFolder ? <FolderBreadcrumb folders={lib.folders} current={currentFolder} onNavigate={navigate}/> : <h1 className="workspace-title">{title}</h1>}<div className="topbar-right"><span className="local-badge"><span className="status-dot" />{tr(" 本地运行")}</span></div></div>
      <div className="workspace-body">
      {['library', 'recent', 'unfiled'].includes(view) || view.startsWith('folder:') ? <>
        <div className="library-bar"><div className="filter-tabs">{[['all', tr("全部")], ['unread', tr("未读")], ['reading', tr("阅读中")], ['done', tr("已读")]].map(([id, text]) => <button key={id} className={status === id ? 'selected' : ''} onClick={() => setStatus(id)}>{text}{id === 'all' && <small>{rows.length}</small>}</button>)}</div><div className="bar-actions"><LibraryActions onImport={()=>{setAttach('');input.current.click();}} onImportFolder={()=>folderInput.current.click()} onRepair={()=>setRepair(true)} exportHref={'/api/export/bibtex?ids='+(rows.map(p=>p.id).join(',')||'none')} exportCount={rows.length} onFolderEdit={currentFolder?()=>setFolderEdit(currentFolder):undefined} folderName={currentFolder?.name||''}/><button className={'icon-btn ' + (layout === 'list' ? 'pressed' : '')} title={tr("列表视图")} onClick={() => setLayout('list')}><List size={17} /></button><button className={'icon-btn ' + (layout === 'grid' ? 'pressed' : '')} title={tr("卡片视图")} onClick={() => setLayout('grid')}><LayoutGrid size={16} /></button></div></div>
        <div className="search-row"><label className="search-box"><Search size={17} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder={tr("搜索标题、作者、标签或全文内容…")} />{query && <button className="icon-btn" onClick={() => setQuery('')}><X size={14} /></button>}</label><TagFilterButton tags={libraryTags} value={tagFilter} onChange={setTagFilter}/><select aria-label={tr("排序方式")} value={sort} onChange={e => setSort(e.target.value)}><option value="last_read">{tr("最近阅读")}</option><option value="updated">{tr("最近更新")}</option><option value="year">{tr("发表年份")}</option><option value="title">{tr("标题排序")}</option><option value="authors">{tr("作者排序")}</option><option value="created">{tr("导入时间")}</option><option value="importance">{tr("重要度")}</option><option value="impact">{tr("影响因子")}</option></select></div>
        <BulkToolbar layout={layout} selected={selected} setSelected={setSelected} rows={rows} pageRows={paged.items} folders={lib.folders} reload={reload} notify={notify}/>
        {!loaded ? <div className="loading"><LoaderCircle className="spin" />{tr(" 正在打开文献库")}</div> : rows.length ? <>{layout === 'list' ? <PaperTable notify={notify} onStatus={(p,status)=>update(p,{status})} metricRows={rows} rows={paged.items} selected={selected} setSelected={setSelected} sort={sort} dir={sortDir} onSort={sortByColumn} onEdit={setEdit} onTag={setTagFilter} onImportance={(p, importance) => update(p, { importance }).catch(e => notify(e.message))} onSaveFields={(p,values,{keepMine}={})=>saveInlineFields({paper:p,values,load:loadPaper,save:update,keepMine})} onTagChange={(p,change)=>saveTagChange({paper:p,...change,load:loadPaper,save:update})} onLatest={()=>reload().catch(e=>notify(e.message))} allTags={libraryTags} columnPreference={columnPreference} columnWidths={columnWidths} onColumnWidths={saveColumnWidths} onColumnPreference={value=>{setColumnPreference(value);try{writeColumnPreference(window.localStorage,value);}catch{}}}/> : <div className="paper-cards">{paged.items.map(p => <PaperCard key={p.id} paper={p} selected={selected.includes(p.id)} selection={selected} notify={notify} onSelect={(paper,checked)=>setSelected(current=>checked?[...new Set([...current,paper.id])]:current.filter(id=>id!==paper.id))} onStatus={(paper,status)=>update(paper,{status})} onEdit={setEdit}/>)}</div>}<Pagination total={rows.length} page={paged.page} pages={paged.pages} from={paged.from} to={paged.to} size={pageSize} onPage={n => { setPage(n); window.scrollTo({ top: 0 }); }} onSize={setPageSize}/></> : <div className="library-empty"><Empty title={emptyKind==='library'?tr('从一篇论文，开始你的研究空间'):emptyKind==='recent'?tr('还没有阅读记录'):tr('没有找到匹配的文献')} text={emptyKind==='library'?tr('把 PDF 拖到这里，或批量导入文件。正文、图表和笔记，从此放在一起。'):emptyKind==='recent'?tr('从已有文献中打开一篇，之后可在这里继续阅读。'):[title,query,tagFilter,status!=='all'?statusNames[status]:''].filter(Boolean).join(' · ')}><div className="empty-actions">{emptyKind==='library'?<><button className="btn primary" onClick={()=>{setAttach('');input.current.click();}}><Upload size={16}/>{tr('导入 PDF')}</button><button className="btn" onClick={async()=>{try{setBusy(tr('正在创建示例…'));await api('/demo',json({}));await reload();}catch(e){notify(e.message);}finally{setBusy('');}}}>{tr('体验示例文献')}<ArrowUpRight size={15}/></button></>:emptyKind==='recent'?<button className="btn primary" onClick={()=>navigate('library')}>{tr('查看全部文献')}</button>:<button className="btn primary" onClick={clearLibraryFilters}>{tr('清除筛选')}</button>}</div></Empty></div>}
        <div className="library-footer"><span>{rows.length}{tr(" 篇文献 ")}<i>·</i>{tr(" 数据已保存在本机")}</span><span><ShieldCheck size={13} />{tr(" 私有文献库")}</span></div>
      </> : view === 'notes' ? <AllNotes lib={lib} notify={notify} onNotesChanged={reload} onRegisterLeaveGuard={registerWorkspaceGuard}/> : view === 'discover' ? <Discover reload={reload} notify={notify} /> : <SettingsPanel notify={notify} reload={reload} onRegisterLeaveGuard={registerWorkspaceGuard}/>}
      </div>
    </main>
    {route.kind !== 'library' && routeReady === route && reader?.filename && <Reader key={reader.id} initial={reader} folders={lib.folders} onClose={openLibrary} notify={notify} onUpdate={update} />}
    {route.kind !== 'library' && (routeReady !== route || !reader?.filename) && <div className="paper-route-state"><header><button className="btn" onClick={openLibrary}><ArrowLeft size={16}/>{tr("文献库")}</button></header>{routeReady !== route ? <div className="loading"><LoaderCircle className="spin"/>{tr("正在打开文献")}</div> : routeError ? <Empty title={tr("暂时无法打开文献")} text={routeError}><button className="btn" onClick={()=>route.kind==='paper'?openPaperRoute(route.id,route.page):openLibrary()}>{tr("重试")}</button></Empty> : reader ? <Empty title={reader.title} text={tr("这篇文献尚未添加 PDF。添加后会沿用当前编号和地址。")}><div className="paper-identity"><span>{tr("文献编号")}</span><code>{reader.short_id||reader.id}</code></div><div className="empty-actions"><button className="btn primary" onClick={()=>{setAttach(reader.id);input.current.click();}}>{tr("添加 PDF")}</button><button className="btn" onClick={()=>setEdit(reader)}>{tr("编辑资料")}</button><button className="btn" onClick={()=>copyPaperLink(reader).then(()=>notify(tr("文献链接已复制"))).catch(()=>notify(tr("复制失败，可复制地址栏中的链接")))}>{tr("复制文献链接")}</button></div></Empty> : <Empty title={tr("未找到这篇文献")} text={tr("文献可能已被删除，或不在当前本机文献库中。")}><button className="btn" onClick={openLibrary}>{tr("返回文献库")}</button></Empty>}</div>}
    {repair&&<MetadataRepair papers={selected.length?rows.filter(p=>selected.includes(p.id)):rows} onClose={()=>setRepair(false)} reload={reload} notify={notify}/>}
    {edit && <EditPaper paper={edit} folders={lib.folders} onClose={() => setEdit(null)} onSave={async values => { await update(edit, values); notify(tr("文献信息已保存")); }} onDelete={() => { setPendingDelete(edit); setEdit(null); }} />}
    {pendingDelete && <Modal title={tr("删除这篇文献？")} onClose={() => setPendingDelete(null)}><p className="modal-copy">“{pendingDelete.title}{tr("” 的本地 PDF、笔记和阅读记录将一起删除。建议先在设置中导出备份。")}</p><footer><button className="btn" onClick={() => setPendingDelete(null)}>{tr("取消")}</button><button className="btn danger" onClick={async () => { try { await api('/papers/' + pendingDelete.id, { method: 'DELETE' }); setPendingDelete(null); await reload(); notify(tr("文献已删除")); } catch (e) { notify(e.message); } }}>{tr("删除文献")}</button></footer></Modal>}
    {folderEdit&&<FolderEditor folder={folderEdit} folders={lib.folders} papers={lib.papers} onDeleted={id=>{if(view==='folder:'+id)navigate('library');}} reload={reload} notify={notify} onClose={()=>setFolderEdit(null)}/>}
    {folderModal && <Modal title={tr("新建文件夹")} onClose={() => setFolderModal(false)}><form onSubmit={async e => { e.preventDefault(); try { await api('/folders', json({ name: folderName, parent_id: folderParent })); await reload(); setFolderModal(false); setFolderName(''); } catch (e) { notify(e.message); } }}><label className="field">{tr("文件夹名称")}<input autoFocus value={folderName} onChange={e => setFolderName(e.target.value)} required placeholder={tr("例如：空间蛋白组学")} /></label><label className="field">{tr("放入文件夹")}<select value={folderParent} onChange={e => setFolderParent(e.target.value)}><option value="">{tr("顶层文件夹")}</option>{lib.folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label><footer><button className="btn primary" type="submit">{tr("创建文件夹")}</button></footer></form></Modal>}
    {busy && <div className="busy-pill"><LoaderCircle size={17} className="spin" />{busy}</div>}{toast && <div className="toast" role="status"><CheckCircle2 size={17} />{toast}<button onClick={() => setToast('')} aria-label={tr("关闭通知")}><X size={15} /></button></div>}
  </div>;
}

function EditPaper({ paper, folders, onSave, onClose, onDelete }) {
  const [form, setForm] = useState(()=>paperEditForm(paper));
  const initial = useRef(paperEditSnapshot(paper)),savingRef=useRef(false);
  const [conflict,setConflict]=useState(null),[choices,setChoices]=useState({});
  const [leaving, setLeaving] = useState(''), [saving, setSaving] = useState(false), [error, setError] = useState('');
  const dirty = Object.keys(paperEditPatch(initial.current,form)).length>0;
  useEffect(() => {
    if (!dirty) return;
    const warn = e => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const requestClose = () => {
    if (savingRef.current) return;
    if (leaving) { setLeaving(''); return; }
    if (dirty) setLeaving('close'); else onClose();
  };
  async function save(e,draft=form,baseline=initial.current) {
    e?.preventDefault();
    if (savingRef.current || !takeawayValid(draft.takeaway)) return;
    savingRef.current = true; setSaving(true); setError('');
    try {
      const latest=await api('/papers/'+paper.id),plan=planPaperEdit(baseline,draft,latest);
      if(plan.conflicts.length){setConflict({latest,conflicts:plan.conflicts});setChoices({});return;}
      if(Object.keys(plan.patch).length)await onSave(paperEditSubmission(plan.patch,latest));
      if (leaving === 'delete') onDelete(); else onClose();
    } catch (e) { setError(e.message || tr('保存失败，请重试')); }
    finally { savingRef.current = false; setSaving(false); }
  }
  const field = (key, label, props = {}) => <label className="field">{label}<input value={form[key] || ''} onChange={e => setForm({ ...form, [key]: e.target.value })} {...props} /></label>;
  return <Modal title={tr("文献信息")} onClose={requestClose}><form onSubmit={save}><div inert={saving||!!conflict}>{field('title', tr("标题"), { required: true })}<AuthorFormField value={form.authors} onChange={authors=>setForm(current=>({...current,authors}))}/><div className="form-row">{field('year', tr("年份"))}{field('journal', tr("来源"))}</div>{field('doi', 'DOI')}<div className="form-row">{field('impact_factor',tr('影响因子'))}{field('quartile',tr('分区'))}{field('metric_year',tr('指标年份'))}</div><TakeawayField value={form.takeaway||''} onChange={takeaway=>setForm({...form,takeaway})}/>{field('remarks',tr("备注"))}{field('importance',tr("重要度（0–5）"),{type:'number',min:0,max:5})}{field('tags', tr("标签（用逗号分隔）"))}<div className="form-row"><FolderMemberships folders={folders} value={form} onChange={folder_ids=>setForm({...form,folder_ids})}/><label className="field">{tr("阅读状态")}<select value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}>{Object.entries(statusNames).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label></div></div>{conflict&&<PaperConflictChoices conflicts={conflict.conflicts} choices={choices} onChoose={(key,value)=>setChoices(v=>({...v,[key]:value}))} onResolve={()=>{const resolved=resolvePaperEdit(initial.current,form,conflict.latest,choices);initial.current=resolved.baseline;setForm(resolved.form);setConflict(null);save(null,resolved.form,resolved.baseline);}} onCancel={()=>setConflict(null)} busy={saving}/>}{error && <p role="alert">{error}</p>}{leaving ? <div role="alertdialog" aria-label={tr("未保存的修改")}><p>{tr("有未保存的修改，离开前如何处理？")}</p><footer><button className="btn primary" type="submit" disabled={saving||!!conflict}>{saving?tr("保存中…"):tr("保存并离开")}</button><button className="btn" type="button" disabled={saving} onClick={() => leaving === 'delete' ? onDelete() : onClose()}>{tr("放弃修改")}</button><button className="btn" type="button" disabled={saving} onClick={() => setLeaving('')}>{tr("继续编辑")}</button></footer></div> : <footer><button className="btn text-danger" type="button" disabled={saving} onClick={() => dirty ? setLeaving('delete') : onDelete()}><Trash2 size={16} />{tr(" 删除")}</button><button className="btn primary" type="submit" disabled={saving||!!conflict}>{saving?tr("保存中…"):tr("保存修改")}</button></footer>}</form></Modal>;
}

function AllNotes(props) { return <NotesReview {...props}/>; }

function Discover({ reload, notify }) {
  const [q, setQ] = useState(''), [rows, setRows] = useState([]), [busy, setBusy] = useState(false), [searched, setSearched] = useState(false), [added, setAdded] = useState(new Set()), [searchPreview,setSearchPreview]=useState(null);
  async function search(e) { e.preventDefault(); if (!q.trim()||busy) return; setBusy(true); try { setSearchPreview(await api('/discover/preview',json({query:q}))); } catch (e) { notify(e.message); } finally { setBusy(false); } }
  async function sendSearch(){if(busy||!searchPreview)return;setBusy(true);setSearched(true);const reviewed=searchPreview;setSearchPreview(null);try{setRows(await api('/discover/run',json({token:reviewed.token,approval:'Send'})));}catch(e){notify(e.message);}finally{setBusy(false);}}
  useEffect(()=>setSearchPreview(null),[q]);
  return <><div className="discovery-banner"><Compass size={30} strokeWidth={1.3} /><div><h3>{tr("让好问题，遇到好论文。")}</h3><p>{tr("通过 Crossref 搜索公开文献元数据，再将 PDF 加入你的本地文献库。")}</p></div></div><form className="discover-search" onSubmit={search}><Search size={20} /><input value={q} onChange={e => setQ(e.target.value)} placeholder={tr("输入论文标题、研究主题或 DOI")} /><button className="btn primary" disabled={busy}>{busy ? <LoaderCircle className="spin" size={16} /> : tr("搜索文献")}</button></form><p className="fineprint">{tr("搜索词会发送到 Crossref；不会发送你的文献正文或笔记。全文需从合法来源获取后自行导入。")}</p>{rows.map((p, i) => <article className="discovery-result" key={p.doi || i}><div className="paper-source">{p.journal || 'Research article'} · {p.year}</div><h3>{p.title}</h3><p>{(p.authors||[]).join('; ')}</p><div><a href={'https://doi.org/' + encodeURIComponent(p.doi)} target="_blank" rel="noreferrer">{tr("查看来源 ")}<ExternalLink size={13} /></a><button className="btn" disabled={added.has(p.doi)} onClick={async () => { try { const r = await api('/metadata', json(p)); setAdded(new Set([...added, p.doi])); await reload(); notify(r.duplicate ? tr("该文献已在库中") : tr("已收藏元数据，可在文献库中添加 PDF")); } catch (e) { notify(e.message); } }}>{added.has(p.doi) ? <><Check size={15} />{tr(" 已收藏")}</> : <><Plus size={15} />{tr(" 加入文献库")}</>}</button></div></article>)}{searchPreview&&<Modal title={tr('预览文献搜索')} onClose={()=>setSearchPreview(null)}><p>{tr('以下完整搜索词将发送至 Crossref，不附本地文献内容。')}</p><pre className="metadata-title-preview">{searchPreview.query}</pre><p>Crossref · api.crossref.org</p><footer><button className="btn" onClick={()=>setSearchPreview(null)}>{tr('取消')}</button><button className="btn primary" disabled={busy} onClick={sendSearch}>Send</button></footer></Modal>}{!rows.length && !busy && <Empty icon={Compass} title={searched ? tr("没有找到匹配结果") : tr("下一篇重要的论文，可能就在这里")} text={searched ? tr("试试完整标题、DOI 或英文关键词。") : tr("用一个具体的问题，开启新的阅读。")} />}</>;
}

function SettingsPanel({ notify, reload,onRegisterLeaveGuard }) {
  const [s, setS] = useState(null), [saving, setSaving] = useState(false), [restoring, setRestoring] = useState(false);
  const file = useRef(),settingsBaseline=useRef(null);
  useEffect(() => { api('/settings').then(value=>{settingsBaseline.current=value;setS(value);}).catch(e => notify(e.message)); }, []);
  if (!s) return <div className="settings-layout"><GeneralSettings/><div className="loading"><LoaderCircle className="spin" />{tr(" 加载设置")}</div></div>;
  const set = (k, v) => setS({ ...s, [k]: v });
  return <div className="settings-layout"><GeneralSettings/><section className="settings-card"><div className="section-heading"><Sparkles size={20} /><div><h3>{tr("AI 与翻译")}</h3><p>{tr("阅读、笔记和文献管理无需模型即可使用。")}</p></div></div><form onSubmit={async e => { e.preventDefault(); setSaving(true); try { const actual=await api('/settings',json(settingsEditSubmission(settingsBaseline.current,s,['provider','base_url','model','context_chars']),'PUT'));settingsBaseline.current=actual;setS(actual); notify(tr("模型设置已保存")); } catch (e) { notify(e.message); } finally { setSaving(false); } }}><label className="field">{tr("模型服务")}<select value={s.provider} onChange={e => { const local = e.target.value === 'ollama'; setS({ ...s, provider: e.target.value, base_url: local ? 'http://127.0.0.1:11434/v1' : s.provider === 'ollama' ? '' : s.base_url, model: local ? 'qwen3-vl:4b' : '' }); }}><option value="ollama">{tr("Ollama · 本地模型")}</option><option value="compatible">{tr("OpenAI 兼容服务")}</option></select></label><label className="field">{tr("API 地址")}<input required value={s.base_url} onChange={e => set('base_url', e.target.value)} placeholder={tr("https://你的模型服务/v1")} /></label><div className="form-row"><label className="field">{tr("模型名称")}<input required value={s.model} onChange={e => set('model', e.target.value)} /></label><label className="field">{tr("上下文上限（字符）")}<input type="number" min="4000" max="200000" value={s.context_chars} onChange={e => set('context_chars', Number(e.target.value))} /></label></div><label className="field">{tr("API 密钥")}<input type="password" autoComplete="off" value={s.api_key || ''} onChange={e => set('api_key', e.target.value)} placeholder={s.has_key ? tr("已保存密钥；留空保留现有密钥") : tr("本地 Ollama 通常不需要密钥")} /></label>{s.has_key && <label className="checkbox"><input type="checkbox" checked={s.clear_key || false} onChange={e => set('clear_key', e.target.checked)} />{tr(" 清除已保存的密钥")}</label>}<div className="info-box"><ShieldCheck size={19} /><p>{tr("整页、全文翻译和 AI 提问使用远程服务时，会展示完整请求，由你点击 ")}<strong>Send</strong>{tr(" 确认。密钥仅保存在本机后端配置中。")}</p></div><button className="btn primary" disabled={saving}>{saving ? <LoaderCircle className="spin" size={16} /> : <Check size={16} />}{tr("保存模型设置")}</button></form></section><div><TranslationSettings notify={notify} /><McpSettings notify={notify} /><section className="settings-card"><div className="section-heading"><Database size={20} /><div><h3>{tr("数据与备份")}</h3><p>{tr("开放格式，随时带走。")}</p></div></div><label className="field">{tr("数据目录")}<code className="data-path">{s.data_dir}</code></label><a href="/api/backup" className="btn full-width"><Download size={16} />{tr(" 导出完整备份")}</a><button className="btn full-width" disabled={restoring} onClick={() => file.current.click()}>{restoring ? <LoaderCircle className="spin" size={16} /> : <FileUp size={16} />}{tr(" 从备份合并恢复")}</button><input type="file" accept=".zip" ref={file} className="hidden" onChange={async e => { if (!e.target.files[0]) return; setRestoring(true); const form = new FormData(); form.append('file', e.target.files[0]); try { const r = await api('/restore', { method: 'POST', body: form }); notify(tr`恢复 ${r.imported} 篇，跳过 ${r.skipped} 篇已有文献`); await reload(); } catch (err) { notify(err.message); } finally { setRestoring(false); e.target.value = ''; } }} /><p className="fineprint">{tr("包含原始 PDF、文献信息、笔记和对话。恢复时保留现有文献；模型密钥不包含在备份内。")}</p><ReadPaperMigrationReport notify={notify} onRegisterLeaveGuard={onRegisterLeaveGuard}/></section><section className="settings-card setup-guide"><h3>{tr("第一次使用本地 AI？")}</h3><ol><li>{tr("安装并启动 Ollama。")}</li><li>{tr("在终端运行 ")}<code>ollama pull qwen3-vl:4b</code>{tr("，或选择适合你电脑的模型。")}</li><li>{tr("将模型名称填入左侧设置。")}</li></ol><p className="fineprint">{tr("首次下载模型需要网络和磁盘空间。模型未启动时，网站会明确提示连接失败。")}</p></section></div></div>;
}

function TranslationSettings({ notify }) {
  const translationBaseline=useRef(null);
  const [config, setConfig] = useState(null), [saving, setSaving] = useState(false), [advanced,setAdvanced]=useState(false);
  const fromSettings = s => ({ translation_provider:s.translation_provider, translation_url:s.translation_url, translation_target:s.translation_target,
    dictionary_provider:s.dictionary_provider||'microsoft', selection_action:s.selection_action||'translate',
    translation_profiles:s.translation_profiles, translation_engines:s.translation_engines, has_translation_key:s.has_translation_key, translation_key:'', clear_translation_key:false });
  useEffect(() => { api('/settings').then(s => {translationBaseline.current=s;setConfig(fromSettings(s));}).catch(e => notify(e.message)); }, []);
  if (!config) return null;
  const engine = config.translation_engines[config.translation_provider];
  const change = (key, value) => setConfig({ ...config, [key]: value });
  const selectEngine = provider => {
    const next = config.translation_engines[provider], profile = config.translation_profiles[provider];
    const target = next.languages && !next.languages.includes(config.translation_target) ? next.languages[0] : config.translation_target;
    setConfig({ ...config, translation_provider:provider, translation_url:profile?.url || next.url || config.translation_url,
      translation_target:target, translation_key:'', has_translation_key:profile?.has_key || false, clear_translation_key:false });
  };
  return <section className="settings-card"><div className="section-heading"><Languages size={20} /><div><h3>{tr("独立翻译服务")}</h3><p>{tr("在线翻译与本机 AI 问答分别配置。")}</p></div></div>
    <form onSubmit={async e => { e.preventDefault(); setSaving(true); try {
      const r=await api('/settings',json(settingsEditSubmission(translationBaseline.current,config,['translation_provider','translation_url','dictionary_provider','selection_action','translation_target']),'PUT'));
      translationBaseline.current=r;
      setConfig(fromSettings(r)); notify(tr("翻译设置已保存"));
    } catch (e) { notify(e.message); } finally { setSaving(false); } }}>
      <label className="field">{tr("选中长段文字后")}<select aria-label={tr("选中长段文字后")} value={config.selection_action} disabled={saving} onChange={e=>change('selection_action',e.target.value)}><option value="translate">{tr("打开翻译卡片")}</option><option value="toolbar">{tr("仅显示工具栏")}</option></select></label>
      <p className="fineprint">{tr("选中长段文字后，使用设置中的默认来源打开翻译卡片；只处理选区，译文可编辑并保存为笔记。")}</p>
      <label className="field">{tr("查词引擎")}<select aria-label={tr("查词引擎")} value={config.dictionary_provider} disabled={saving} onChange={e=>change('dictionary_provider',e.target.value)}><option value="youdao_dict">{tr("有道词典 · 音标与释义")}</option><option value="microsoft">{tr("微软翻译 · 仅译文")}</option></select></label>
      <label className="field">{tr("翻译引擎")}<select aria-label={tr("翻译引擎")} value={config.translation_provider} disabled={saving} onChange={e => selectEngine(e.target.value)}>
        {Object.entries(config.translation_engines).filter(([id,entry])=>!entry.dictionary&&(advanced||['microsoft','model','deepl',config.translation_provider].includes(id))).map(([id,entry])=><option value={id} key={id}>{tr(entry.name)}</option>)}
      </select></label>
      <label className="checkbox"><input type="checkbox" checked={advanced} onChange={e=>setAdvanced(e.target.checked)}/>{tr('显示高级翻译引擎')}</label>
      {config.translation_provider !== 'model' && <>
        <label className="field">{tr("翻译接口完整地址")}<input required readOnly={!engine.custom_url} value={config.translation_url} onChange={e => setConfig({...config, translation_url:e.target.value, translation_key:'', has_translation_key:false})} /></label>
        {engine.key_label ? <><label className="field">{tr(engine.key_label)}<input type="password" autoComplete="off" value={config.translation_key} onChange={e => setConfig({...config, translation_key:e.target.value, clear_translation_key:false})} placeholder={config.has_translation_key ? tr("此引擎已保存凭据；留空保留") : engine.required_key ? tr("填写此引擎的凭据") : tr("实例无需密钥时可留空")} /></label>
          {config.has_translation_key && <label className="checkbox"><input type="checkbox" checked={config.clear_translation_key} onChange={e => change('clear_translation_key',e.target.checked)} />{tr("清除此引擎的凭据")}</label>}
          <p className="fineprint">{tr("凭据按引擎保存在本机，切换引擎不会清除已保存的凭据。")}</p>
        </> : <p className="fineprint">{tr("此接口无需填写专用密钥。")}</p>}
        {engine.dictionary || engine.automatic_target ? <p className="fineprint">{engine.dictionary ? tr("用于中英单词与短语释义。阅读时划选文字，点击“查词”即可使用，无需切换默认翻译引擎。") : tr("此接口由有道自动判断翻译方向，不指定目标语言。")}</p> :
          <label className="field">{tr("目标语言")}<select aria-label={tr("翻译目标语言")} value={config.translation_target} onChange={e => change('translation_target',e.target.value)}>
            {[['zh',tr("中文")],['en','English'],['ja',tr("日本語")],['de','Deutsch'],['fr','Français']].filter(([id]) => !engine.languages || engine.languages.includes(id)).map(([id,name]) => <option key={id} value={id}>{name}</option>)}
          </select></label>}
        <p className="fineprint">{tr("开启后选中的长段文字会交给所选引擎翻译；点击查词或选区翻译即可直接处理。整页、全文及 AI 提问仍会先展示发送预览。服务不可用时可切换引擎或本机模型。")}</p>
      </>}
      <button className="btn primary" disabled={saving}>{saving ? <LoaderCircle size={16} className="spin" /> : <Check size={16} />}{tr("保存翻译设置")}</button>
    </form></section>;
}

function Reader({ initial, folders, onClose, notify, onUpdate }) {
  const language=useLanguage();
  const opening=useRef(initial.opening_position).current;
  const [layoutPreference,setLayoutPreference]=useState(()=>readReaderLayout(localStorage,initial.id));
  const [readerWidth,setReaderWidth]=useState(()=>window.innerWidth);
  const navigationOpen=layoutPreference.leftOpen,side=layoutPreference.rightOpen,navigationMode=layoutPreference.leftTab,tab=layoutPreference.rightTab;
  const [resizeLayout,setResizeLayout]=useState(null);
  const setNavigationOpen=value=>{setResizeLayout(null);setLayoutPreference(v=>{const open=typeof value==='function'?value(v.leftOpen):value;return {...v,leftOpen:open,...(open?{lastOpened:'left'}:{})};});if(value===false)requestAnimationFrame(()=>readerRef.current?.querySelector('.navigation-toggle')?.focus({preventScroll:true}));};
  const setSide=value=>{setResizeLayout(null);setLayoutPreference(v=>{const open=typeof value==='function'?value(v.rightOpen):value;return {...v,rightOpen:open,...(open?{lastOpened:'right'}:{})};});if(value===false)requestAnimationFrame(()=>readerRef.current?.querySelector('.reader-side-toggle')?.focus({preventScroll:true}));};
  const setNavigationMode=value=>setLayoutPreference(v=>({...v,leftTab:value}));
  const setTab=value=>setLayoutPreference(v=>({...v,rightTab:value}));
  const [panelPreview,setPanelPreview]=useState(null);
  const panelLayout=readerPanelLayout({width:readerWidth,leftOpen:navigationOpen,rightOpen:side,leftWidth:panelPreview?.left??layoutPreference.leftWidth,rightWidth:panelPreview?.right??layoutPreference.rightWidth,lastOpened:layoutPreference.lastOpened,resizeLayout});
  function keepDrawerLayout(){setResizeLayout(panelLayout.left==='drawer'||panelLayout.right==='drawer'?{left:panelLayout.left,right:panelLayout.right}:null);}
  useEffect(()=>{const reset=()=>{setPanelPreview(null);setResizeLayout(null);};window.addEventListener('resize',reset);return()=>window.removeEventListener('resize',reset);},[]);
  function commitPanelWidth(name,width){keepDrawerLayout();setLayoutPreference(value=>({...value,[name+'Width']:name==='right'&&width===null?360:width}));setPanelPreview(null);}
  const panelHandle=name=>{const bounds=readerPanelResizeBounds({...panelLayout,width:readerWidth,side:name,layout:panelLayout[name]});return <ReaderPanelResizer side={name} layout={panelLayout[name]} width={panelLayout[name+'Width']} min={bounds.min} max={bounds.max} onResizeStart={()=>setResizeLayout({left:panelLayout.left,right:panelLayout.right})} onPreview={width=>setPanelPreview({[name]:width})} onCommit={width=>commitPanelWidth(name,width)} onCancel={()=>{setPanelPreview(null);keepDrawerLayout();}}/>;};
  const navVisible=['docked','drawer'].includes(panelLayout.left),sideVisible=['docked','drawer'].includes(panelLayout.right),drawerOpen=panelLayout.left==='drawer'||panelLayout.right==='drawer';
  const resume=actionableResume(opening,initial.pages);
  const [p,setP]=useState(initial),[page,setPage]=useState(opening.initial_page),[info,setInfo]=useState(null),[resumeDismissed,setResumeDismissed]=useState(false);
  const readingSession=useRef(null),readyStatusChecked=useRef(false),leaveWithoutPosition=useRef(false);
  const [closePositionError,setClosePositionError]=useState('');
  const [notes, setNotes] = useState([]), [zoom, setZoom] = useState(100), [dark, setDark] = useState(localStorage.getItem('paperdesk-dark')==='true');
  const [selectionAction,setSelectionAction]=useState(null),[dismissedTranslation,setDismissedTranslation]=useState('');
  const [readerSettings,setReaderSettings]=useState(null),[lookupEngine,setLookupEngine]=useState(''),[readerSettingsError,setReaderSettingsError]=useState(''),[readerSettingsBusy,setReaderSettingsBusy]=useState(false);
  const settingsGeneration=useRef(0),notesGeneration=useRef(0),figuresGeneration=useRef(0),referencesGeneration=useRef(0),translationsGeneration=useRef(0),analysis=useRef(null);
  const settingsTrigger=useRef(null);
  const [selectionRequest,setSelectionRequest]=useState(null),[selectionSettings,setSelectionSettings]=useState(false);
  const [selection, setSelection] = useState(null), [cropMode, setCropMode] = useState(false), [anonymousPin,setAnonymousPin]=useState(null);
  const [noteModal,setNoteModal]=useState(null);
  const noteGuard=useRef(null),paperInfoGuard=useRef(null);
  const registerPaperInfoGuard=useCallback(value=>{paperInfoGuard.current=value;},[]);
  const [figures, setFigures] = useState([]), [figuresLoaded, setFiguresLoaded] = useState(false), [refs, setRefs] = useState({ items: [] }), [analysisState, setAnalysisState] = useState({}), [search, setSearch] = useState(''), [results, setResults] = useState([]);
  const [searchState,setSearchState]=useState({query:'',current:0,total:0,pending:false});
  const [messages, setMessages] = useState([]), [question, setQuestion] = useState(''), [aiBusy, setAiBusy] = useState(false), [requestPreview, setRequestPreview] = useState(null), [aiSelection, setAiSelection] = useState('');
  const [aiFigure, setAiFigure] = useState(null);
  const [closingReader,setClosingReader]=useState(false);
  const [panMode,setPanMode]=useState(false);
  const [figureCapture,setFigureCapture]=useState(undefined),[figureEdit,setFigureEdit]=useState(null),[figuresLoading,setFiguresLoading]=useState(true);
  const pin=layoutPreference.pinnedFigureId?figures.find(f=>f.id===layoutPreference.pinnedFigureId)||null:anonymousPin;
  const setPin=figure=>{setAnonymousPin(figure&&!figure.id?figure:null);setLayoutPreference(v=>({...v,pinnedFigureId:figure?.id||null}));};
  useEffect(()=>{if(figuresLoading||!figuresLoaded)return;if(layoutPreference.pinnedFigureId&&!figures.some(f=>f.id===layoutPreference.pinnedFigureId)){setPin(null);notify(tr('固定图表已隐藏或删除，已取消固定'));}if(figureContextState?.id&&!figures.some(f=>f.id===figureContextState.id))setFigureContextState(null);},[figures,figuresLoading,figuresLoaded]);
  const [figureContextState,setFigureContextState]=useState(null),[aiSelectionPage,setAiSelectionPage]=useState(page);
  const {figure:figureView,items:figureSequence,index:figureIndex}=resolveFigureContext(figureContextState,figures);
  const setFigureView=(figure,collection=figures)=>setFigureContextState(figure?createFigureContext(figure,figures,collection):null);
  const [drawTool,setDrawTool]=useState(''),[markColor,setMarkColor]=useState('yellow'),[noteFilter,setNoteFilter]=useState('all'),[activeNote,setActiveNote]=useState(null);
  const [history,setHistory]=useState({undo:0,redo:0}),[referenceView,setReferenceView]=useState(null),[referenceCard,setReferenceCard]=useState(null),[flash,setFlash]=useState(null);
  const [translations,setTranslations]=useState([]),[help,setHelp]=useState(false),[folded,setFolded]=useState(true),[tone,setTone]=useState(localStorage.getItem('paperdesk-tone')||'gray');
  const documentRef = useRef(null),readerRef=useRef(null),flashTimer=useRef(null),historyBusy=useRef(false),lastActive=useRef(0),selectionGuard=useRef(null);
  const creationTokens=useRef(new Map());
  function creationToken(key){if(!creationTokens.current.has(key))creationTokens.current.set(key,crypto.randomUUID());return creationTokens.current.get(key);}
  const [translationSlot,setTranslationSlot]=useState(null),[translationError,setTranslationError]=useState(''),[historyOverlay,setHistoryOverlay]=useState(false);
  const bodyRef=useRef(null),sideScroll=useRef(null),tabScrollPositions=useRef({});
  const [visitedTabs,setVisitedTabs]=useState(()=>new Set(['notes','translation']));
  useEffect(()=>{if(sideVisible)setVisitedTabs(v=>v.has(tab)?v:new Set([...v,tab]));},[tab,sideVisible]);
  useLayoutEffect(()=>{const target=panelLayout.right==='drawer'?'.reader-side [role=tab][aria-selected=true]':panelLayout.left==='drawer'?'.reader-navigation [role=tab][aria-selected=true]':null;if(!target)return;const frame=requestAnimationFrame(()=>readerRef.current?.querySelector(target)?.focus({preventScroll:true}));return()=>cancelAnimationFrame(frame);},[panelLayout.left,panelLayout.right]);
  useLayoutEffect(()=>{const body=bodyRef.current,controls=body.querySelector('.reading-controls'),canvas=body.querySelector('.reader-canvas');const measure=()=>{setReaderWidth(body.getBoundingClientRect().width);if(controls)canvas.style.setProperty('--reader-controls-height',controls.getBoundingClientRect().height+'px');};measure();const observer=new ResizeObserver(measure);observer.observe(body);if(controls)observer.observe(controls);return()=>observer.disconnect();},[]);
  useEffect(()=>{try{localStorage.setItem('paperdesk.reader.layout.'+initial.id,JSON.stringify(layoutPreference));}catch{}},[layoutPreference]);
  useLayoutEffect(()=>{if(sideVisible&&sideScroll.current)sideScroll.current.scrollTop=tabScrollPositions.current[tab]||0;},[tab,sideVisible]);
  const guardSelection=action=>selectionGuard.current?selectionGuard.current(action):action();
  const guardEditors=action=>{const next=()=>paperInfoGuard.current?paperInfoGuard.current.requestLeave(action):action();return noteGuard.current?noteGuard.current(next):next();};
  const guardReading=action=>guardEditors(()=>guardSelection(action));
  const changeTab=(key,focus=false)=>{if(key===tab)return;guardEditors(()=>{tabScrollPositions.current[tab]=sideScroll.current?.scrollTop||0;setTab(key);if(focus)requestAnimationFrame(()=>readerRef.current?.querySelector('#reader-tab-'+key)?.focus({preventScroll:true}));});};
  function workspaceTabKey(event){if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();event.stopPropagation();const keys=['notes','figures','references','ai','translation','info'],at=keys.indexOf(tab),next=event.key==='Home'?0:event.key==='End'?keys.length-1:(at+(event.key==='ArrowLeft'?-1:1)+keys.length)%keys.length;changeTab(keys[next],true);}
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
  const loadNotes=async()=>{const id=++notesGeneration.current;const [rows,currentHistory]=await Promise.all([api('/notes?paper_id='+p.id),api(`/papers/${p.id}/history`)]);if(id===notesGeneration.current){setNotes(rows);setHistory(currentHistory);}};
  const loadTranslations=async()=>{const id=++translationsGeneration.current;try{const rows=await api(`/papers/${p.id}/translations`);if(id===translationsGeneration.current){setTranslations(rows);setTranslationError('');}}catch(e){if(id===translationsGeneration.current)setTranslationError(e.message);throw e;}};
  // Architecture 06 D4: 202 progress while the analysis process works, then the complete result; a failure keeps its retry flag.
  const fetchAnalysis=async(kind,generation,id)=>{const mark=value=>{if(id===generation.current)setAnalysisState(v=>({...v,[kind]:value}));};try{const result=await pollAnalysis({request:()=>api(`/papers/${p.id}/${kind}`),signal:analysis.current?.signal,onProgress:mark});mark(null);return result;}catch(e){if(e.analysisFailed)mark({status:'failed',error:e.message,retryable:e.retryable});throw e;}};
  const loadFigures=async()=>{const id=++figuresGeneration.current;setFiguresLoading(true);try{const {items}=await fetchAnalysis('figures',figuresGeneration,id);if(id===figuresGeneration.current){setFigures(items);setFiguresLoaded(true);}return items;}finally{if(id===figuresGeneration.current)setFiguresLoading(false);}};
  const loadReferences=async()=>{const id=++referencesGeneration.current;const result=await fetchAnalysis('references',referencesGeneration,id);if(id===referencesGeneration.current)setRefs(result);return result;};
  // Figures/references are off the opening path (architecture 06 D1): idle after PDF ready, or when actually needed.
  if(!analysis.current)analysis.current=createAnalysisLoader({loaders:{figures:()=>loadFigures(),references:()=>loadReferences()},prioritize:kind=>api(`/papers/${p.id}/analysis/prioritize`,json({kind})),onError:e=>notify(e.message)});
  const retryAnalysis=kind=>analysis.current.ensure(kind,{priority:true}).catch(()=>{});
  useEffect(()=>()=>analysis.current?.destroy(),[]);
  useEffect(()=>{for(const kind of immediateAnalysisKinds({tab,sideOpen:side,pinnedFigureId:layoutPreference.pinnedFigureId}))analysis.current.ensure(kind,{priority:true}).catch(()=>{});},[tab,side,layoutPreference.pinnedFigureId]);
  useEffect(()=>{loadTranslations().catch(e=>notify(e.message));refreshReaderSettings().then(s=>setLookupEngine(value=>value||s.dictionary_provider||'microsoft')).catch(e=>notify(e.message));},[]);
  useEffect(()=>{const refresh=()=>refreshReaderSettings().catch(()=>{});window.addEventListener('focus',refresh);return()=>window.removeEventListener('focus',refresh);},[]);
  useEffect(() => { loadNotes().catch(e => notify(e.message)); api('/papers/' + p.id + '/chats').then(setMessages).catch(e => notify(e.message)); }, []);
  useEffect(()=>{
    const session=createReadingProgressSession({position:()=>documentRef.current?.position(),write:body=>api('/papers/'+initial.id+'/reading-position',json(body)),onSaved:saved=>{setP(v=>({...v,...saved}));setClosePositionError('');},onError:error=>notify(error.message)});readingSession.current=session;
    const leaving=()=>{if(leaveWithoutPosition.current)return;const body=session.pendingSnapshot();if(body)fetch('/api/papers/'+initial.id+'/reading-position',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),keepalive:true}).catch(()=>{});};window.addEventListener('pagehide',leaving);
    const timer=setInterval(()=>{if(!document.hidden&&lastActive.current&&Date.now()-lastActive.current<60000)api('/papers/'+initial.id+'/activity',json({seconds:20})).catch(()=>{});},20000);
    return()=>{session.destroy();if(readingSession.current===session)readingSession.current=null;window.removeEventListener('pagehide',leaving);clearInterval(timer);clearTimeout(flashTimer.current);};
  },[]);
  useEffect(()=>{if(noteModal||requestPreview||referenceView||figureView)setDismissedTranslation(selection?.key||'');},[noteModal,requestPreview,referenceView,figureView]);
  useEffect(()=>{localStorage.setItem('paperdesk-dark',String(dark));localStorage.setItem('paperdesk-tone',tone);},[dark,tone]);
  useEffect(() => {
    const key = e => {
      if(e.isComposing||e.keyCode===229)return;
      if(document.querySelector('.modal-backdrop,[data-reader-export-menu-open="true"],[data-note-popover-open="true"]'))return;
      if(document.querySelector('[data-dictionary-menu-open="true"]')||e.key==='Escape'&&document.querySelector('[data-action-hint-open="true"]'))return;
      if (e.target.closest('.figure-viewer') || figureEdit || noteModal || requestPreview || referenceView || help || e.defaultPrevented || e.target.closest('input,textarea,select,[contenteditable="true"]')) return;
      if(e.key==='Escape'){if(!selectionSettings&&!selectionCardVisible&&!cropMode&&!drawTool&&(panelLayout.left==='drawer'||panelLayout.right==='drawer')){e.preventDefault();panelLayout.right==='drawer'?guardEditors(()=>setSide(false)):setNavigationOpen(false);return;}if(selectionSettings){e.preventDefault();setSelectionSettings(false);settingsTrigger.current?.focus();return;}if(selectionCardVisible)return;setFigureCapture(undefined);setCropMode(false);setDrawTool('');clearSelection();return;}
      const inDocument=!!e.target.closest('.paperdesk-viewer-scroll');
      if(inDocument&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='f'){e.preventDefault();setNavigationMode('search');setNavigationOpen(true);return;}
      if(inDocument&&e.altKey&&['KeyQ','KeyW','Digit0'].includes(e.code)){e.preventDefault();if(e.code==='KeyQ')setNavigationOpen(!navVisible);else if(e.code==='KeyW')guardEditors(()=>setSide(!sideVisible));else setZoom(100);return;}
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
  async function performCloseReader() {
    if(closingReader)return;
    setClosingReader(true);setClosePositionError('');
    try{await readingSession.current?.flush();onClose();}
    catch(e) { setClosePositionError(e.message);setClosingReader(false); }
  }
  const go = (n, fraction = 0,interaction='navigate') => { markReading(interaction);const next = Math.min(p.pages,Math.max(1,n)); documentRef.current?.jumpTo(next,fraction); setPage(next); };
  // PD-MCP-006: AI commands reuse these controllers and guards. Moving the view for MCP is not reading activity.
  const [mcpWaiting,setMcpWaiting]=useState(null),mcpHost=useRef(null);
  mcpHost.current={
    state:()=>p.pages>=1?{paper_id:p.id,page,page_count:p.pages,zoom:Math.round(zoom),left_open:navigationOpen,right_open:side,left_width:Math.round(panelLayout.leftWidth),right_width:Math.round(panelLayout.rightWidth),left_tab:navigationMode,right_tab:tab,left_mode:panelLayout.left,right_mode:panelLayout.right,visible:document.visibilityState==='visible',focused:document.hasFocus()}:null,
    selection:()=>{const segments=(selection?.segments?.length?selection.segments:selection?[{page:selection.page,quote:selection.quote}]:[]).filter(s=>Number.isInteger(s.page)&&s.page>0&&s.quote).map(s=>({page:s.page,quote:s.quote}));return segments.length?{segments}:null;},
    run:(command,proceed)=>{if(command.kind==='layout'&&layoutNeedsGuard(command.patch,{rightVisible:sideVisible,rightTab:tab}))guardEditors(proceed);else proceed();},
    apply:async command=>{
      if(command.kind==='layout'){
        const patch=command.patch;setResizeLayout(null);
        if('zoom' in patch||patch.fit_width)setZoom(patch.fit_width?100:patch.zoom);
        if(patch.right_tab&&patch.right_tab!==tab)tabScrollPositions.current[tab]=sideScroll.current?.scrollTop||0;
        setLayoutPreference(v=>({...v,...('left_open' in patch?{leftOpen:patch.left_open,...(patch.left_open?{lastOpened:'left'}:{})}:{}),...('right_open' in patch?{rightOpen:patch.right_open,...(patch.right_open?{lastOpened:'right'}:{})}:{}),
          ...('left_width' in patch?{leftWidth:patch.left_width}:{}),...('right_width' in patch?{rightWidth:patch.right_width}:{}),...(patch.right_tab?{rightTab:patch.right_tab}:{})}));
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
  const changeZoom=value=>setZoom(Math.min(400,Math.max(40,Number(value)||100)));
  async function saveHighlight() { if (!selection) return; try { await api('/notes', json({ paper_id:p.id,page,kind:'highlight',color:markColor,...selection,creation_token:creationToken('highlight:'+selection.key) })); await loadNotes(); setSelection(null); window.getSelection()?.removeAllRanges(); notify(tr("高亮已保存")); } catch (e) { notify(e.message); } }
  function compose(n=null,k='excerpt'){guardEditors(()=>{setDismissedTranslation(selection?.key||'');setNoteModal({...(!n?{page,...selection}:n),paper_id:n?.paper_id||p.id,kind:n?.kind||k,color:n?.color||markColor,draft_key:crypto.randomUUID()});});}
  async function saveNote(values,record){
    const result=record.id?await api('/notes/'+record.id,json(noteEditSubmission(record,values),'PATCH')):await api('/notes',json({paper_id:p.id,page:record.page??page,quote:record.quote||'',rects:record.rects||[],segments:record.segments||[],geometry:record.geometry||{},...values,creation_token:record.draft_key}));
    try{await loadNotes();}catch{notify(tr('笔记已保存，列表暂未刷新；重新打开笔记即可查看。'));}
    notify(tr('笔记已保存'));return record.id?{id:record.id}:result;
  }
  async function editSavedNote(id){try{const latest=await api('/notes?paper_id='+p.id),original=latest.find(n=>n.id===id);if(!original)throw Error(tr('笔记已删除'));compose(original);}catch(e){notify(e.message);}}
  function captureFigure(figure){setFigureCapture(figure||null);setPanMode(false);setDrawTool('');setCropMode(true);if(figure)go(figure.page,figure.rect[1]);}
  function finishCrop(figure) {
    setCropMode(false);
    if(figureCapture!==undefined){setFigureEdit({...figureCapture,...figure});setFigureCapture(undefined);return;}
    setPin(figure);
    compose({page:figure.page,rects:[figure.rect],quote:'',kind:'screenshot'},'screenshot');
  }
  async function ask(mode = 'chat', q = question, text = aiSelection, anchor=null, engine=null) {
    if(mode==='translate_selection'){openSelectionCard(mode,'panel',engine);return;}
    setDismissedTranslation(selection?.key||'');
    if (!q.trim()||aiBusy) return;
    if(mode==='dictionary'&&(!text?.trim()||text.trim().length>200||text.trim().split(/\s+/).length>8)){notify(tr("选择一个单词或短语"));return;}
    setAiBusy(true);
    const body={...(engine?{translation_provider:engine}:{}),paper_id:p.id,page:text&&selection?.quote===text?selection.page:text&&text===aiSelection?aiSelectionPage:page,question:q,mode,selection:text,segments:selection?.quote===text?selection.segments:[],figure:mode==='dictionary'||mode.startsWith('translate')?null:aiFigure};
    try {
      const preview=await api(mode.startsWith('translate')||mode==='dictionary'?'/translation/preview':'/ai/preview',json(body));
      const prepared={...preview,mode,queryBody:body,anchor,sourceSelection:selection?.quote===text?selection:null};
      if(mode!=='dictionary'){setSide(true);changeTab(mode.startsWith('translate')?'translation':'ai');}
      if(!preview.remote&&mode!=='dictionary')await runPreview(prepared);else setRequestPreview(prepared);
    } catch(e){notify(e.message);}finally{setAiBusy(false);}
  }
  async function runPreview(preview){
    setAiBusy(true);setRequestPreview(null);
    try{const result=await runReviewedRequest(preview,(path,body)=>api(path,json(body)),{approval:preview.remote?'Send':''});if(result?.partial)notify(tr`已完成 ${result.completed} / ${result.total} 段，其余未完成，未标记为成功；详情见翻译历史。`);setMessages(await api('/papers/'+p.id+'/chats'));await loadTranslations();setQuestion('');setAiSelection('');setAiFigure(null);}
    catch(e){notify(e.message);}finally{setAiBusy(false);}
  }
  function dismissSelectionCard(){setDismissedTranslation(selection?.key||'');setSelectionRequest(value=>value?{...value,closed:true}:null);setSelectionSettings(false);}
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
    const result=await api('/notes',json({paper_id:p.id,page:value.page,kind:value.kind||'excerpt',color:markColor,quote:value.quote,content:value.content,rects:value.rects||[],segments:value.segments||[],task_token:value.task_token,task_tokens:value.task_tokens,...(!value.task_token&&!value.task_tokens?.length?{creation_token:creationToken('selection:'+selection?.key)}:{})}));
    try{await loadNotes();notify(tr('原文和译文已加入笔记'));}catch{notify(tr('笔记已保存，列表暂未刷新；重新打开笔记即可查看。'));}return result;
  }
  async function replay(action){if(historyBusy.current||!history[action])return;historyBusy.current=true;try{await api(`/papers/${p.id}/history/${action}`,json({}));await loadNotes();notify(action==='undo'?tr("已撤销"):tr("已重做"));}catch(e){notify(e.message);}finally{historyBusy.current=false;}}
  function locateNote(n){if(!Number.isSafeInteger(n.page)||n.page<1){notify(tr("来源页码未知"));return;}go(n.page,n.rects?.[0]?.[1]||n.geometry?.points?.[0]?.[1]||0);setActiveNote(n.id);setFlash({page:n.page,rects:n.rects?.length?n.rects:[[.03,.03,.94,.94]]});clearTimeout(flashTimer.current);flashTimer.current=setTimeout(()=>setFlash(null),2200);}
  function openNote(n){setActiveNote(n.id);setNoteFilter(['highlight','drawing','text'].includes(n.kind)?'marks':'all');changeTab('notes');setSide(true);}
  async function draw(value){setDrawTool('');if(value.geometry.type==='text'){compose({...value,kind:'text',color:markColor},'text');return;}try{await api('/notes',json({paper_id:p.id,...value,kind:'drawing',color:markColor,creation_token:crypto.randomUUID()}));await loadNotes();notify(tr("图形已保存，可撤销"));}catch(e){notify(e.message);}}
  // In-text clicks anchor a non-modal card at the citation (PD-REF-001); side-panel expands keep the dialog.
  function showReferences(items,anchor){if(anchor){setReferenceView(null);setReferenceCard({items,anchor});}else setReferenceView(items);}
  async function openLink(link){
    if(link.type==='reference'){
      const labels=link.labels||parseReferenceLabels(link.label);
      const current=await analysisData(analysis.current,'references',refs);
      showReferences(labels.map(label=>current.items.find(r=>String(r.label)===String(label))||{label,text:tr("尚未识别这条参考文献。可以跳到文末查看。"),missing:true}),link.anchor);
    }else if(link.type==='author-reference'){
      const current=await analysisData(analysis.current,'references',refs);
      const matched=current.items.filter(r=>link.referenceIds?.includes(r.id));if(matched.length)showReferences(matched,link.anchor);
    }else if(link.type==='reference-items'){
      showReferences(link.items,link.anchor);
    }else{
      const list=await analysisData(analysis.current,'figures',figures);
      const match=list.find(f=>{const m=f.caption?.match(/(?:Fig(?:ure)?\.?|Table|图|表)\s*(\d+)/i);return m&&m[1]===link.label&&(/Table|表/i.test(m[0]))===link.table;});
      if(match)setFigureView(match,list);else{changeTab('figures');setSide(true);notify(tr("未能匹配该图表，请从图表列表查看"));}
    }
  }
  function locateReference(item){
    setReferenceView(null);setReferenceCard(null);
    if(item.page){go(item.page,item.rect?.[1]||0);setFlash({page:item.page,rects:item.rect?[item.rect]:[]});clearTimeout(flashTimer.current);flashTimer.current=setTimeout(()=>setFlash(null),2200);}
    else{setSearch('References');setNavigationMode('search');setNavigationOpen(true);}
  }

  const leftToggle=<ActionHint label={navVisible?tr("收起左侧目录"):tr("展开左侧目录")}><button className={'tool-btn navigation-toggle '+(navVisible?'pressed':'')} aria-label={navVisible?tr("收起左侧目录"):tr("展开左侧目录")} aria-expanded={navVisible} aria-controls="reader-document-navigation" onClick={()=>setNavigationOpen(!navVisible)}>{navVisible?<PanelLeftClose size={16}/>:<PanelLeftOpen size={16}/>}</button></ActionHint>;

  return <div ref={readerRef} style={{'--reader-nav-width':panelLayout.leftWidth+'px','--reader-side-width':panelLayout.rightWidth+'px'}} data-reader-nav-layout={panelLayout.left} data-reader-side-layout={panelLayout.right} className={'reader reader-ux reader-tone-'+tone+' '+(dark?'reader-dark':'')+(!folded?' reader-annotation-open':'')}><header className="reader-header"><button className="btn reader-back" disabled={closingReader} onClick={closeReader}><ArrowLeft size={17} />{tr(" 文献库")}</button><div className="reader-heading reader-title-center"><InlineField readerTitle value={p.title} display={<strong title={p.title}>{p.title}</strong>} editLabel="修改标题" onSave={(title,{keepMine}={})=>saveInlineFields({paper:p,values:{title},load:id=>api('/papers/'+id),save:async(latest,submission)=>{const saved=await onUpdate(latest,submission);setP(v=>({...v,...saved}));return saved;},keepMine})} onLatest={latest=>setP(v=>({...v,...latest}))}/></div><div className="reader-header-actions"><button className="icon-btn copy-paper-link" title={tr("复制文献链接")} aria-label={tr("复制文献链接")} onClick={()=>copyPaperLink(p).then(()=>notify(tr("文献链接已复制"))).catch(()=>notify(tr("复制失败，可复制地址栏中的链接")))}><Link size={17}/></button><button className="icon-btn" title={tr("切换背景")} onClick={() => setDark(!dark)}>{dark ? <Sun size={18} /> : <Moon size={18} />}</button><ReaderExportMenu paperId={p.id}/><button className="icon-btn reader-side-toggle" title={tr("切换侧栏")} aria-label={tr("切换侧栏")} aria-expanded={sideVisible} aria-controls="reader-workspace-side" onClick={() => guardEditors(()=>setSide(!sideVisible))}>{sideVisible ? <PanelRightClose size={19} /> : <PanelRightOpen size={19} />}</button></div></header>
    <div ref={bodyRef} className="reader-body">{(panelLayout.left==='drawer'||panelLayout.right==='drawer')&&<button type="button" className="reader-panel-backdrop" aria-label={tr("关闭侧栏抽屉")} onClick={()=>panelLayout.right==='drawer'?guardEditors(()=>setSide(false)):setNavigationOpen(false)}/>}<ReaderNavigation layout={panelLayout.left} hidden={!navVisible} toggle={leftToggle} pid={p.id} info={info} page={page} pages={p.pages} mode={navigationMode} onMode={setNavigationMode} search={search} onSearch={setSearch} results={results} searchState={searchState} onFindAgain={previous=>{markReading('navigate');documentRef.current?.findAgain(previous);}} onSearchResult={n=>{markReading('navigate');documentRef.current?.goToSearchResult(n);}} onPage={go}/>{panelHandle('left')}<div className="reader-canvas">
    <div className="reader-toolbar primary-reader-toolbar" role="toolbar" aria-label={tr("PDF 页面操作")}>
      {panelLayout.left!=='drawer'&&leftToggle}
      <span className="toolbar-divider"/>
      <ActionHint label={folded?tr("展开标注工具"):tr("收起标注工具")}><button className={'tool-btn '+(!folded?'pressed':'')} aria-label={folded?tr("展开标注工具"):tr("收起标注工具")} aria-expanded={!folded} onClick={()=>setFolded(!folded)}><Pencil size={16}/></button></ActionHint>
      <ActionHint label={tr("截图")}><button aria-label={tr("截图")} className={'tool-btn '+(cropMode?'pressed':'')} onClick={()=>{setFigureCapture(undefined);setPanMode(false);setDrawTool('');setCropMode(!cropMode);}}><ScanLine size={16}/></button></ActionHint>
      <ActionHint label={tr("记笔记")}><button aria-label={tr("记笔记")} className="tool-btn" onClick={()=>compose(null,'summary')}><NotebookPen size={16}/></button></ActionHint>
    </div>
    <div className="reader-pdf-overlays">
    {!folded&&<div className="reader-detail-tools">
      <button className="tool-btn" disabled={!history.undo} onClick={()=>replay('undo')} title="Ctrl/Cmd+Z">{tr("↶ 撤销")}</button><button className="tool-btn" disabled={!history.redo} onClick={()=>replay('redo')} title="Ctrl/Cmd+Shift+Z">{tr("↷ 重做")}</button>
      <span className="toolbar-divider"/><ColorChoices value={markColor} onChange={setMarkColor}/>
      <select aria-label={tr("PDF 标注工具")} value={drawTool} onChange={e=>{setDrawTool(e.target.value);setPanMode(false);setFigureCapture(undefined);setCropMode(false);}}><option value="">{tr("选择文字")}</option><option value="text">{tr("文字标注")}</option><option value="rect">{tr("矩形")}</option><option value="ellipse">{tr("椭圆")}</option><option value="line">{tr("直线")}</option><option value="arrow">{tr("箭头")}</option><option value="pen">{tr("自由笔迹")}</option></select>
      <div className="toolbar-spacer"/>
      <select aria-label={tr("阅读背景")} value={tone} onChange={e=>setTone(e.target.value)}><option value="gray">{tr("灰白背景")}</option><option value="sepia">{tr("米色背景")}</option></select>
      <button className="tool-btn" onClick={()=>{if(document.fullscreenElement)document.exitFullscreen();else readerRef.current.requestFullscreen?.().catch(()=>notify(tr("浏览器未允许全屏")));}}>{tr("全屏")}</button>
      <button className="tool-btn" aria-label={tr("快捷键帮助")} onClick={()=>setHelp(true)}>?</button>
    </div>}
    {!resumeDismissed&&resume&&<div className="reading-resume-prompt" role="status"><span>{tr("已从头打开")}</span><button className="btn small" onClick={()=>{go(resume.page,resume.offset,'resume');setResumeDismissed(true);}}>{tr`继续上次阅读 · 第${resume.page}页`}</button><button className="icon-btn" aria-label={tr("收起续读提示")} onClick={()=>setResumeDismissed(true)}><X size={14}/></button></div>}
    {closePositionError&&<div className="reading-resume-prompt reading-position-error" role="alert"><span>{tr('阅读位置保存失败，仍保留上次已保存的位置。')} {closePositionError}</span><button className="btn small" disabled={closingReader} onClick={performCloseReader}>{tr('重试并离开')}</button><button className="btn small" disabled={closingReader} onClick={()=>{leaveWithoutPosition.current=true;readingSession.current?.destroy();onClose();}}>{tr('仍然离开')}</button><button className="btn small" onClick={()=>setClosePositionError('')}>{tr('继续阅读')}</button></div>}
      {drawTool&&<div className="crop-hint">{drawTool==='text'?tr("点击页面放置文字"):tr("在页面拖动绘制")} <button onClick={()=>setDrawTool('')}>{tr("取消")}</button></div>}
      {cropMode && <div className="crop-hint"><ScanLine size={16} />{figureCapture!==undefined?tr("拖动框选需要保存的图表区域"):tr("在任意页面拖动框选截图")} <button onClick={() => {setCropMode(false);setFigureCapture(undefined);}}>{tr("取消")}</button></div>}
    </div>
      <SelectionToolbar selection={selection} containerRef={readerRef} hidden={drawerOpen||cropMode||!!drawTool||panMode||!!requestPreview||!!noteModal||!!referenceView||!!figureView||selectionCardVisible}>
        <ActionHint label={tr('复制全部累计摘录（Ctrl/Cmd+C 复制当前连续选区）')}><button aria-label={tr('复制')} onClick={()=>navigator.clipboard.writeText(selection.quote).then(()=>notify(tr('已复制全部累计摘录'))).catch(()=>notify(tr('复制失败，请使用浏览器复制')))}><Copy size={16}/></button></ActionHint>
        <ActionHint label={tr('高亮选中文字')}><button aria-label={tr('高亮')} onClick={saveHighlight}><Highlighter size={16}/></button></ActionHint>
        <ActionHint label={tr('摘录')}><button aria-label={tr('摘录')} onClick={()=>compose()}><Quote size={16}/></button></ActionHint>
        <ActionHint label={tr('翻译')+' · '+tr(readerSettings?.translation_engines?.[readerSettings?.translation_provider]?.name||'')} disabled={aiBusy||!readerSettings||readerSettings?.translation_engines?.[readerSettings?.translation_provider]?.available===false} reason={aiBusy?tr('正在处理上次请求'):!readerSettings?(readerSettingsError||tr('正在读取设置…')):tr(readerSettings?.translation_engines?.[readerSettings?.translation_provider]?.disabled_reason||'')}><button disabled={aiBusy||!readerSettings||readerSettings?.translation_engines?.[readerSettings?.translation_provider]?.available===false} aria-label={tr('翻译')} onClick={()=>openSelectionCard('translate_selection')}><Languages size={16}/></button></ActionHint>
        <DictionaryLookupButton engines={readerSettings?.dictionary_engines||{}} selected={lookupEngine} query={selection?.quote||''} disabled={aiBusy||!readerSettings} disabledReason={aiBusy?tr('正在处理上次请求'):!readerSettings?(readerSettingsError||tr('正在读取设置…')):''} onLookup={()=>openSelectionCard('dictionary')}/>
        <ActionHint label={tr('提问')}><button aria-label={tr('提问')} onClick={()=>{setDismissedTranslation(selection.key);setAiSelection(selection.quote);setAiSelectionPage(selection.page);changeTab('ai');setSide(true);}}><Sparkles size={16}/></button></ActionHint>
        <div className="selection-settings"><ActionHint label={tr('翻译设置')}><button ref={settingsTrigger} aria-label={tr('翻译设置')} aria-expanded={selectionSettings} aria-haspopup="menu" onClick={()=>{setSelectionSettings(value=>!value);if(!readerSettings&&!readerSettingsBusy)refreshReaderSettings().catch(()=>{});}}><Settings size={16}/></button></ActionHint>{selectionSettings&&<SelectionSettingsMenu settings={readerSettings} loading={readerSettingsBusy} loadError={readerSettingsError} onReload={()=>refreshReaderSettings().catch(()=>{})} onSettings={updateReaderSettings} onClose={()=>{setSelectionSettings(false);settingsTrigger.current?.focus();}}/>}</div>
        <ActionHint label={tr('取消选区')}><button aria-label={tr('取消文字选区')} onClick={clearSelection}><X size={16}/></button></ActionHint>
      </SelectionToolbar>
      <PdfDocument ref={documentRef} pid={p.id} initialPage={opening.initial_page} initialOffset={opening.initial_offset} onReadingActivity={markReading} onReady={readerReady} zoom={zoom} notes={notes} figures={figures} references={refs.items} search={search} onSearchResults={setResults} onSearchState={setSearchState} cropMode={cropMode}
        drawTool={drawTool} panMode={panMode} onClearSelection={clearSelection} markColor={markColor} selection={selection} flash={flash} onLink={openLink} onBlank={n=>compose(n,'summary')} onDraw={draw} onNote={openNote}
        onPage={observePage} onLayout={setInfo} onSelection={selectSegments} onCrop={finishCrop} onFigure={setFigureView}/>
      <ReadingControls page={page} pages={p.pages} zoom={zoom} onPage={go} onZoom={changeZoom} onPan={dx=>{markReading('scroll');documentRef.current?.panBy(dx);}} onFit={()=>setZoom(100)} onSearch={()=>{setNavigationMode('search');setNavigationOpen(true);}} panMode={panMode} onPanMode={changePanMode}/>
    </div>
      {panelHandle('right')}<aside id="reader-workspace-side" hidden={!sideVisible} inert={!sideVisible} data-layout={panelLayout.right} className={'reader-side'+(panelLayout.right==='drawer'?' is-drawer':'')}><div className="reader-tabs" role="tablist" aria-label={tr("阅读工作区")} onKeyDown={workspaceTabKey}>{[['notes', NotebookPen, tr("笔记")], ['figures', Image, tr("图表")], ['references', Link, tr("引文")], ['ai', Sparkles, 'AI'], ['translation',Languages,tr("翻译")], ['info',FileText,tr("资料")]].map(([key, C, text]) => <ActionHint key={key} label={text}><button role="tab" id={'reader-tab-'+key} tabIndex={tab===key?0:-1} aria-label={text} aria-selected={tab===key} className={tab === key ? 'active' : ''} onClick={()=>changeTab(key)}><C size={16} /></button></ActionHint>)}</div><div className="side-content" ref={sideScroll} onScroll={e=>{if(sideVisible)tabScrollPositions.current[tab]=e.currentTarget.scrollTop;}}>
        {pin && <div className="pinned-figure"><header><span><Pin size={13} />{tr(" 固定图表 · 第 ")}{pin.page}{tr(" 页")}</span><button className="icon-btn" onClick={() => setPin(null)}><X size={14} /></button></header><button className="figure-preview-button" aria-label={tr("放大固定图表")} onClick={() => setFigureView(pin)}><img src={cropURL(p.id, pin.page, pin.rect)} alt={tr("固定图表")} /><span><Maximize2 size={14}/>{tr("点击放大")}</span></button><button className="figure-ask" onClick={() => { setAiFigure(pin); setAiSelection(''); changeTab('ai'); setQuestion(tr("解释这张图表或公式，说明主要信息及其与正文的关系。")); }}><Sparkles size={13} />{tr("询问这张图表")}</button></div>}
        <div hidden={tab!=='notes'} inert={tab!=='notes'}><NotesPanel pid={p.id} notes={notes} page={page} pages={p.pages} compose={compose} onLocate={locateNote} onFigure={setFigureView} notify={notify} reload={loadNotes} activeId={activeNote} filter={noteFilter} setFilter={setNoteFilter}/></div>
        <div style={{display:tab==='translation'?undefined:'none'}}><TranslationPanel active={sideVisible&&tab==='translation'} settingsOverride={readerSettings} onHistoryLocate={(n,f,segment)=>{go(n,f);if(segment?.rects?.length){setFlash({page:n,rects:segment.rects});clearTimeout(flashTimer.current);flashTimer.current=setTimeout(()=>setFlash(null),2200);}}} onHistoryOverlay={setHistoryOverlay} historyError={translationError} onEditNote={compose} onTaskChange={commit=>guardSelection(()=>{dismissSelectionCard();setRequestPreview(null);commit();})} slotRef={setTranslationSlot} selection={selection} pid={p.id} notify={notify} reload={loadTranslations} rows={translations} page={page} onPage={go} compose={compose} ask={ask} busy={aiBusy}/></div>
        <div hidden={tab!=='info'} inert={tab!=='info'}>{(visitedTabs.has('info')||(tab==='info'&&sideVisible))&&<ReaderInfo onRegisterLeaveGuard={registerPaperInfoGuard} paper={p} folders={folders} notify={notify} onUpdate={async values=>{const saved=await onUpdate(p,values);setP(saved);return saved;}}/>}</div>
        <div hidden={tab!=='figures'} inert={tab!=='figures'}><FigureCatalog pid={p.id} figures={figures} loading={figuresLoading} analysis={analysisState.figures} onRetry={()=>retryAnalysis('figures')} onFigure={setFigureView} onLocate={go} onPin={setPin} onCapture={captureFigure} reload={loadFigures} notify={notify}/></div>
        {tab==='references'&&<><div className="side-heading"><h3>{tr("参考文献 ")}<small>{refs.items.length}</small></h3></div><p className="side-description">{tr("点击正文引用或下方条目，查看对应文章和出处。")}</p><AnalysisStatus state={analysisState.references} running={tr("正在识别参考文献…")} onRetry={()=>retryAnalysis('references')}/>{refs.items.map(r=><ReferenceCard key={r.id||r.label} item={r} compact onLocate={locateReference} notify={notify} onExpand={item=>setReferenceView([item])}/>)}{!refs.items.length&&!analysisState.references&&<Empty icon={Link} title={tr("尚未识别出参考文献")} text={tr("可通过全文搜索查找 References，或跳到文末查看。")}/>}</>}

        <div hidden={tab!=='ai'} inert={tab!=='ai'}><DeepReading notes={notes} page={page} compose={compose} ask={ask} busy={aiBusy}/><div className="ai-intro"><span className="ai-orb"><Sparkles size={24} /></span><h3>{tr("一起读懂这篇论文")}</h3><p>{tr("回答依据文献文本，并提供页码线索。")}<br />{tr("模型服务可在设置中更换。")}</p></div><div className="prompt-grid">{[tr("这篇论文的核心问题是什么？"), tr("梳理研究方法与主要结论"), tr("有哪些局限性和未解决的问题？")].map(q => <button key={q} disabled={aiBusy} onClick={() => ask('chat', q, '')}>{q}<ArrowUpRight size={13} /></button>)}</div>{messages.map(m => <div className={'chat-message ' + m.role} key={m.id}><span>{m.role === 'assistant' ? tr("阅读助手") : tr("你")}</span><Markdown text={m.content} />{m.role === 'assistant' && <button className="chat-save" onClick={() => compose({ page, content: m.content, kind: 'summary' }, 'summary')}><NotebookPen size={13} />{tr("存为笔记")}</button>}</div>)}{aiBusy && <div className="ai-working"><LoaderCircle size={17} className="spin" />{tr(" 正在等待模型回应…")}</div>}<div className="question-box">{aiFigure && <div className="context-chip"><Image size={12} /><span>{tr("已附上第 ")}{aiFigure.page}{tr(" 页图表 · 需要视觉模型")}</span><button onClick={() => setAiFigure(null)}><X size={12} /></button></div>}{aiSelection && <div className="context-chip"><Quote size={12} /><span>{aiSelection.slice(0, 75)}</span><button onClick={() => setAiSelection('')}><X size={12} /></button></div>}<textarea value={question} onChange={e => setQuestion(e.target.value)} placeholder={tr("围绕这篇论文提问…")} rows="3" /><footer><small>{tr("基于本文 · 可核对原文")}</small><button disabled={aiBusy || !question.trim()} onClick={() => ask()} title={tr("预览问题")}><Send size={16} /></button></footer></div></div>
      </div><footer className="reader-side-footer"><ShieldCheck size={12} />{tr(" 笔记自动保存在本机")}</footer></aside>
    </div>
    {figureEdit&&<FigureRegionEditor pid={p.id} figures={figures} figure={figureEdit} onClose={()=>setFigureEdit(null)} onSaved={async()=>{try{await loadFigures();}catch{notify(tr('图表已保存，但列表暂未刷新。'));}setFigureEdit(null);changeTab('figures');setSide(true);}}/>}
    {figureView && <FigureViewer figure={figureView} index={figureIndex} total={figureSequence.length} onNavigate={index=>{const item=figureSequence[index];if(item)setFigureContextState(v=>({...v,id:item.id}));}} src={cropURL(p.id,figureView.page,figureView.rect)+'&scale=3'} onClose={closeFigure} onPin={figure => {setPin(figure);setSide(true);}} onLocate={figure => go(figure.page,figure.rect[1])}/>}
    <McpCommandNotice waiting={mcpWaiting}/>
    {noteModal&&<NoteEditor key={noteModal.id||noteModal.draft_key} note={noteModal} pages={p.pages} paperId={p.id} guardRef={noteGuard} onSave={saveNote} onClose={()=>setNoteModal(null)}/>}
    {referenceCard&&<ReferencePopover items={referenceCard.items} anchor={referenceCard.anchor} onClose={()=>setReferenceCard(null)} onLocate={locateReference} notify={notify}/>}{referenceView&&<ReferencePopup items={referenceView} onClose={()=>setReferenceView(null)} onLocate={locateReference} notify={notify}/>}
    {help&&<Modal title={tr("阅读快捷键")} onClose={()=>setHelp(false)}><dl className="shortcut-list"><dt>Page Up / Down、← / →</dt><dd>{tr("上一页 / 下一页")}</dd><dt>Home / End</dt><dd>{tr("文档首尾")}</dd><dt>{tr("Ctrl / Cmd + 追加选区")}</dt><dd>{tr("选择多个片段，可跨页")}</dd><dt>Ctrl / Cmd + Z</dt><dd>{tr("撤销最近的笔记或标注操作")}</dd><dt>Ctrl / Cmd + Shift + Z</dt><dd>{tr("重做；输入框使用文字编辑器原生撤销")}</dd><dt>Ctrl / Cmd + F</dt><dd>{tr('打开文内搜索')}</dd><dt>Alt / Option + Q / W</dt><dd>{tr('切换左 / 右侧栏')}</dd><dt>Alt / Option + 0</dt><dd>{tr('适合宽度')}</dd><dt>Alt / Option + R</dt><dd>{tr("截图框选")}</dd><dt>{tr("双击 PDF 空白 / 笔记空白")}</dt><dd>{tr("在当前页写自由笔记")}</dd><dt>Esc</dt><dd>{tr("关闭浮窗 / 退出绘制")}</dd></dl></Modal>}
    {selectionMode&&<SelectionTranslation key={selection.key+selectionMode+(selectionRequest.engine||'')} engine={selectionRequest.engine} startImmediately={!selectionRequest.automatic} defaultServiceLabel={readerSettings?.translation_engines?.[readerSettings?.translation_provider]?.name} dictionaryEngines={readerSettings?.dictionary_engines||{}} onDictionarySuccess={value=>{setLookupEngine(value);setSelectionRequest(current=>current?.key===selection.key&&current.mode==='dictionary'?{...current,taskEngine:value}:current);}} onEditNote={editSavedNote} presentation={selectionRequest.presentation||'card'} panelTarget={translationSlot} onPanel={moveSelectionToPanel} onReveal={()=>{setCropMode(false);setDrawTool('');setPanMode(false);if(selectionRequest.presentation==='panel'){changeTab('translation');setSide(true);}}} guardRef={selectionGuard} hidden={(drawerOpen&&selectionRequest.presentation!=='panel')||!selectionCardVisible||(selectionRequest.presentation==='panel'&&(tab!=='translation'||!sideVisible))} paperId={p.id} paperTitle={p.title} onLocate={segment=>{if(!Number.isInteger(segment?.page)||segment.page<1||segment.page>p.pages){notify(tr('来源页码未知'));return;}go(segment.page,segment.rects?.[0]?.[1]||0);if(segment.rects?.length){setFlash({page:segment.page,rects:segment.rects});clearTimeout(flashTimer.current);flashTimer.current=setTimeout(()=>setFlash(null),2200);}else notify(tr('仅定位到来源页'));}} selection={selection} mode={selectionMode} delay={0} containerRef={readerRef} onClose={dismissSelectionCard} onSave={saveSelectionTranslation} onComplete={result=>{if(result.logicalEngine)setSelectionRequest(current=>current?.key===selection.key&&current.mode===selectionMode?{...current,taskEngine:result.logicalEngine}:current);return loadTranslations();}}/>}
    {requestPreview&&<UserRequestPreview preview={requestPreview} onSend={()=>runPreview(requestPreview)} onClose={()=>setRequestPreview(null)} busy={aiBusy}/>}

  </div>;
}

createRoot(document.getElementById('root')).render(<App />);
