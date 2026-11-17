import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createRoot } from 'react-dom/client';
import { Library, Search, Plus, Upload, Folder, Star, Clock3, NotebookPen, Compass, Settings, ArrowUpRight, ChevronRight, ChevronLeft, ChevronDown, MoreHorizontal, FileText, X, Check, Download, LayoutGrid, List, BookOpen, Sparkles, PanelLeftOpen, PanelRightClose, PanelRightOpen, Highlighter, Quote, Languages, ScanLine, Image, Link, Send, LoaderCircle, Trash2, Pencil, ArrowLeft, SlidersHorizontal, HardDrive, ShieldCheck, CheckCircle2, Copy, ExternalLink, FolderPlus, Menu, Sun, Moon, ZoomIn, ZoomOut, Pin, Database, FileUp, ChevronUp, Maximize2 } from 'lucide-react';
import 'katex/dist/katex.min.css';
import './style.css';
import './reader.css';
import { PdfDocument } from './PdfDocument';
import {progressPatch} from './viewer/ReaderBridge';
import { FigureViewer } from './FigureViewer';
import {ReaderNavigation} from './ReaderNavigation';
import {ReadingControls} from './ReadingControls';
import {SelectionToolbar} from './SelectionToolbar';
import {DictionaryPopover} from './DictionaryPopover';
import {SelectionTranslation} from './SelectionTranslation.jsx';
import {isLongSelection,mergeSelection} from './selectionActions';
import {UserRequestPreview} from './UserRequestPreview';
import {ReferenceCard,ReferencePopup} from './ReferenceCards';
import {parseReferenceLabels} from './referenceLinks';
import {paperPath,resolvePaperRoute,canonicalPaperPath,isPlainLinkClick,copyPaperLink} from './paperRoutes';
import {usePaperRoute} from './usePaperRoute';
import './reader-ux.css';
import {FigureCatalog,FigureRegionEditor} from './FigureCatalog';

import {statusNames,kindNames,api,json,Icon,Markdown,Modal,Empty,cropURL} from './ui';
import {BulkToolbar,FolderEditor} from './LibraryTools';
import {DeepReading,NotesPanel,ReaderInfo,TranslationPanel,FloatingEditor,ReadingStats,ColorChoices} from './ReaderTools';
function App() {
  const {route,openPaper:openPaperRoute,openLibrary} = usePaperRoute();
  const [routeReady,setRouteReady] = useState(null),[routeError,setRouteError] = useState('');
  const [lib, setLib] = useState({ papers: [], folders: [], note_count: 0 });
  const [view, setView] = useState('library');
  const [query, setQuery] = useState('');
  const [fullMatches, setFullMatches] = useState([]);
  const [layout, setLayout] = useState('list');
  const [status, setStatus] = useState('all');
  const [sort, setSort] = useState('updated');
  const [reader, setReader] = useState(null);
  const [edit, setEdit] = useState(null);
  const [toast, setToast] = useState('');
  const [folderModal, setFolderModal] = useState(false);
  const [folderName, setFolderName] = useState('');
  const [folderParent, setFolderParent] = useState('');
  const [busy, setBusy] = useState('');
  const [mobileNav, setMobileNav] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [attach, setAttach] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [selected,setSelected]=useState([]),[tagFilter,setTagFilter]=useState(''),[folderEdit,setFolderEdit]=useState(null);
  const folderInput=useRef();
  const input = useRef();
  const notify = useCallback(message => setToast(message), []);
  const reload = useCallback(async () => { const data = await api('/library'); setLib(data); setLoaded(true); return data; }, []);
  useEffect(() => {
    let active = true;
    setReader(null); setRouteError('');
    reload().then(data => {
      if (!active) return;
      const paper = resolvePaperRoute(data.papers,route);
      if(paper) window.history.replaceState(window.history.state,'',canonicalPaperPath(paper,route,window.location.hash));
      setReader(paper && route.page ? {...paper,page:Math.min(route.page,paper.pages||1),read_offset:0} : paper || null);
      setRouteReady(route);
    }).catch(e => { if (active) { setRouteError(e.message); setRouteReady(route); notify(e.message); } });
    return () => { active = false; };
  }, [route,reload,notify]);
  useEffect(() => {
    document.title = routeReady === route && reader ? `${reader.title} · PaperDesk` : 'PaperDesk · 本地文献库';
  }, [reader,route,routeReady]);
  useEffect(() => { if (!toast) return; const id = setTimeout(() => setToast(''), 4500); return () => clearTimeout(id); }, [toast]);
  useEffect(() => { let active = true; const timer = setTimeout(() => { if (query.trim()) api('/search?q=' + encodeURIComponent(query)).then(r => active && setFullMatches(r)).catch(() => {}); else setFullMatches([]); }, 250); return () => { active = false; clearTimeout(timer); }; }, [query]);
  async function update(p, values) { const result = await api('/papers/' + p.id, json(values, 'PATCH')); await reload(); setReader(current=>current?.id===result.id?{...current,...result}:current); return result; }
  async function importFiles(files, forcedAttach = attach) {
    const list = Array.from(files).filter(f => f.name.toLowerCase().endsWith('.pdf'));
    if (!list.length) return notify('请选择 PDF 文件');
    let added = 0, duplicates = 0, errors = [];
    for (let i = 0; i < list.length; i++) {
      setBusy(`正在导入 ${i + 1} / ${list.length} · ${list[i].name}`);
      const data = new FormData(); data.append('file', list[i]);
      try { const result = await api('/import?folder=' + encodeURIComponent(view.startsWith('folder:') ? view.slice(7) : '') + '&attach_to=' + encodeURIComponent(forcedAttach), { method: 'POST', body: data }); if (result.duplicate) duplicates++; else added++; }
      catch (e) { errors.push(list[i].name + '：' + e.message); }
      if (forcedAttach) break;
    }
    setBusy(''); setAttach(''); if (input.current) input.current.value = ''; const refreshed=await reload(); if (forcedAttach && reader?.id===forcedAttach) openPaperRoute(refreshed.papers.find(p=>p.id===forcedAttach)||forcedAttach);
    notify(errors.length ? errors.join('；') : `已导入 ${added} 篇文献${duplicates ? `，跳过 ${duplicates} 个重复文件` : ''}`);
  }
  const openPaper = (p,event) => {
    if (event) { if (!isPlainLinkClick(event)) return; event.preventDefault(); }
    openPaperRoute(p);
  };
  function navigate(name) { setView(name); setQuery(''); setStatus('all');setSelected([]);setTagFilter(''); setMobileNav(false); }
  let rows = lib.papers.filter(p => view === 'starred' ? p.starred : view.startsWith('folder:') ? p.folder_id === view.slice(7) : view === 'recent' ? p.status === 'reading' : true);
  if (status !== 'all') rows = rows.filter(p => p.status === status);
  if(tagFilter)rows=rows.filter(p=>p.tags.includes(tagFilter));
  if (query) rows = rows.filter(p => [p.title, p.authors, p.year, p.doi, p.remarks, p.short_id, ...p.tags].join(' ').toLowerCase().includes(query.toLowerCase()) || fullMatches.includes(p.id));
  rows = [...rows].sort((a, b) => sort === 'title' ? a.title.localeCompare(b.title) : sort === 'year' ? Number(b.year) - Number(a.year) : sort==='authors'?a.authors.localeCompare(b.authors):sort==='created'?b.created-a.created:sort==='importance'?(b.importance||0)-(a.importance||0):b.updated-a.updated);
  const currentFolder = lib.folders.find(f => view === 'folder:' + f.id);
  const title = currentFolder?.name || ({ library: '我的文献库', starred: '星标文献', recent: '继续阅读', notes: '全部笔记', discover: '发现文献', settings: '工作台设置' }[view]);
  const subtitle = { library: '让每一次阅读，都成为下一次发现的起点。', starred: '值得反复阅读的论文，留在这里。', recent: '回到上次停下的地方。', notes: '把划过的重点，变成自己的知识。', discover: '从一个问题，找到下一篇值得读的论文。', settings: '你的文献、模型与数据，由你掌握。' }[view] || '为同一个研究问题，整理线索。';
  const folderTree = (parent = null, depth = 0) => lib.folders.filter(f => (f.parent_id || null) === parent).map(f => <React.Fragment key={f.id}><button draggable onDragStart={e=>e.dataTransfer.setData('application/paperdesk-folder',f.id)} onDragOver={e=>{if(e.dataTransfer.types.some(t=>t.startsWith('application/paperdesk')))e.preventDefault();}} onDrop={async e=>{const fid=e.dataTransfer.getData('application/paperdesk-folder'),pid=e.dataTransfer.getData('application/paperdesk-paper');if(!fid&&!pid)return;e.preventDefault();e.stopPropagation();try{if(fid)await api('/folders/'+fid,json({parent_id:f.id},'PATCH'));else await api('/papers/bulk-update',json({ids:selected.includes(pid)?selected:[pid],values:{folder_id:f.id}}));await reload();notify('已移动到 '+f.name);}catch(e){notify(e.message);}}} onContextMenu={e=>{e.preventDefault();setFolderEdit(f);}} className={'nav-item ' + (view === 'folder:' + f.id ? 'active' : '')} style={{ paddingLeft: 16 + depth * 14 }} onClick={() => navigate('folder:' + f.id)}><Folder size={17} /><span>{f.name}</span><small>{lib.papers.filter(p => p.folder_id === f.id).length}</small></button>{depth < 8 && folderTree(f.id, depth + 1)}</React.Fragment>);
  return <div className="app-shell" onDragOver={e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }} onDrop={e => { if (e.dataTransfer.files.length) { e.preventDefault(); importFiles(e.dataTransfer.files, ''); } }}>
    <input className="hidden" ref={folderInput} type="file" webkitdirectory="" directory="" multiple onChange={e=>{importFiles(e.target.files,'');e.target.value='';}}/>
    <input ref={input} className="hidden" type="file" accept="application/pdf,.pdf" multiple={!attach} onChange={e => importFiles(e.target.files)} />
    <aside className={'sidebar ' + (mobileNav ? 'mobile-open' : '')}>
      <a className="brand" href="#" onClick={e => { e.preventDefault(); navigate('library'); }}><span className="brand-mark"><BookOpen size={21} /></span><span>PaperDesk<span className="brand-dot">.</span></span></a>
      <div className="workspace-label"><span className="avatar">研</span><div><strong>个人研究空间</strong><small><span className="status-dot" /> 本地工作台</small></div><ChevronDown size={14} /></div>
      <div className="nav-caption">工作空间</div>
      {[['library', Library, '全部文献', lib.papers.length], ['recent', Clock3, '继续阅读'], ['starred', Star, '星标文献'], ['notes', NotebookPen, '全部笔记', lib.note_count]].map(([key, C, label, count]) => <button key={key} className={'nav-item ' + (view === key ? 'active' : '')} onClick={() => navigate(key)}><C size={18} /><span>{label}</span>{count !== undefined && <small>{count}</small>}</button>)}
      <div className="nav-caption folder-caption">文献文件夹<button className="icon-btn" title="新建文件夹" onClick={() => { setFolderName(''); setFolderParent(''); setFolderModal(true); }}><Plus size={15} /></button></div>
      {folderTree()}
      {!lib.folders.length && <button className="folder-empty" onClick={() => setFolderModal(true)}>＋ 创建第一个文件夹</button>}
      <div className="nav-divider" /><button className={'nav-item ' + (view === 'discover' ? 'active' : '')} onClick={() => navigate('discover')}><Compass size={18} /><span>发现文献</span><ArrowUpRight size={14} /></button>
      <div className="sidebar-bottom"><div className="local-note"><ShieldCheck size={19} /><div><strong>安心留在本地</strong><p>文献和笔记保存在这台电脑。</p></div></div><button className={'nav-item ' + (view === 'settings' ? 'active' : '')} onClick={() => navigate('settings')}><Settings size={18} /><span>设置与备份</span></button><div className="version">PAPERDESK <span>LOCAL · 0.1</span></div></div>
    </aside>
    <main className="main-workspace"><div className="topbar"><button className="icon-btn mobile-menu" aria-label="展开导航" onClick={() => setMobileNav(!mobileNav)}><Menu size={20} /></button><span>工作空间</span><ChevronRight size={13} /><strong>{title}</strong><div className="topbar-right"><span className="local-badge"><span className="status-dot" /> 本地运行</span><span className="user-avatar">研</span></div></div>
      <div className="workspace-body"><header className="page-heading"><div className="eyebrow">YOUR RESEARCH, CONNECTED</div><div className="heading-row"><div><h1>{title}</h1><p>{subtitle}</p></div>{!['settings', 'notes', 'discover'].includes(view) && <button className="btn primary" onClick={() => { setAttach(''); input.current.click(); }}><Plus size={17} /> 导入文献</button>}</div></header>
      {['library', 'starred', 'recent'].includes(view) || view.startsWith('folder:') ? <>
        {view === 'library' && <ReadingStats/>}{view === 'library' && <div className="overview"><div><span className="stat-icon"><Library size={20} /></span><div><strong>{lib.papers.length}<small>篇</small></strong><span>收藏文献</span></div></div><div><span className="stat-icon gold"><BookOpen size={20} /></span><div><strong>{lib.papers.filter(p => p.status === 'reading').length}<small>篇</small></strong><span>正在阅读</span></div></div><div><span className="stat-icon purple"><NotebookPen size={20} /></span><div><strong>{lib.note_count}<small>条</small></strong><span>阅读笔记</span></div></div><div className="overview-message"><span className="tiny-rule" /><p>读有所思，<br />思有所存。</p></div></div>}
        <div className="library-bar"><div className="filter-tabs">{[['all', '全部'], ['unread', '未读'], ['reading', '阅读中'], ['done', '已读']].map(([id, text]) => <button key={id} className={status === id ? 'selected' : ''} onClick={() => setStatus(id)}>{text}{id === 'all' && <small>{rows.length}</small>}</button>)}</div><div className="bar-actions">{currentFolder&&<button className="tool-btn" onClick={()=>setFolderEdit(currentFolder)}>整理文件夹</button>}<button className="tool-btn" onClick={()=>folderInput.current.click()}>导入文件夹</button><a className="icon-btn" href={'/api/export/bibtex?ids=' + (rows.map(p => p.id).join(',') || 'none')} title="导出当前列表引用"><Download size={17} /></a><button className={'icon-btn ' + (layout === 'list' ? 'pressed' : '')} title="列表视图" onClick={() => setLayout('list')}><List size={17} /></button><button className={'icon-btn ' + (layout === 'grid' ? 'pressed' : '')} title="卡片视图" onClick={() => setLayout('grid')}><LayoutGrid size={16} /></button></div></div>
        <div className="search-row"><label className="search-box"><Search size={17} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="搜索标题、作者、标签或全文内容…" />{query && <button className="icon-btn" onClick={() => setQuery('')}><X size={14} /></button>}</label><select aria-label="文献标签筛选" value={tagFilter} onChange={e=>setTagFilter(e.target.value)}><option value="">全部标签</option>{[...new Set(lib.papers.flatMap(p=>p.tags))].sort().map(t=><option key={t}>{t}</option>)}</select><select aria-label="排序方式" value={sort} onChange={e => setSort(e.target.value)}><option value="updated">最近更新</option><option value="year">发表年份</option><option value="title">标题排序</option><option value="authors">作者排序</option><option value="created">导入时间</option><option value="importance">重要度</option></select></div>
        <BulkToolbar selected={selected} setSelected={setSelected} rows={rows} folders={lib.folders} reload={reload} notify={notify}/>
        {!loaded ? <div className="loading"><LoaderCircle className="spin" /> 正在打开文献库</div> : rows.length ? <div className={'paper-list ' + layout}>{layout === 'list' && <div className="table-head"><span>文献信息</span><span>标签与状态</span><span>添加 / 更新</span><span /></div>}{rows.map(p => <article className="paper-row" key={p.id} draggable onDragStart={e=>e.dataTransfer.setData('application/paperdesk-paper',p.id)}><input className="paper-select" type="checkbox" aria-label={'选择文献：'+p.title} checked={selected.includes(p.id)} onChange={e=>setSelected(e.target.checked?[...selected,p.id]:selected.filter(id=>id!==p.id))}/><a className="paper-thumb" href={paperPath(p)} onClick={e => openPaper(p,e)} title="打开论文">{p.filename ? <img loading="lazy" src={`/api/papers/${p.id}/page/1/image?scale=.3`} alt="论文首页" /> : <FileText size={30} />}<span>{p.pages ? `${p.pages} 页` : '待添加 PDF'}</span></a><div className="paper-info"><div className="paper-source">{p.demo ? '示例文献' : p.journal || '个人文献'}{p.year && <><i />{p.year}</>}</div><a className="paper-title" href={paperPath(p)} onClick={e => openPaper(p,e)}>{p.title}</a><p className="paper-authors">{p.authors || '作者待补充'}</p><div className="paper-bottom"><span><FileText size={12} /> {p.filename ? 'PDF' : '元数据'}</span>{p.note_count > 0 && <span><NotebookPen size={12} /> {p.note_count} 条笔记</span>}</div></div><div className="paper-labels"><div className="tag-list">{p.importance>0&&<span className="importance-stars">{'★'.repeat(p.importance)}</span>}{p.tags.slice(0, 2).map(t => <button key={t} className="tag" onClick={() => setTagFilter(t)}>{t}</button>)}</div><span className={'status-pill ' + p.status}><span />{statusNames[p.status]}</span></div><div className="paper-date">{new Date(p.updated * 1000).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })}{p.status === 'reading' && <div className="progress"><i style={{ width: (p.page / Math.max(1, p.pages) * 100) + '%' }} /></div>}</div><div className="paper-actions"><button aria-label={p.starred ? '取消星标' : '添加星标'} className={'icon-btn ' + (p.starred ? 'starred' : '')} onClick={() => update(p, { starred: p.starred ? 0 : 1 }).catch(e => notify(e.message))}><Star size={17} fill={p.starred ? 'currentColor' : 'none'} /></button><button className="icon-btn" title="编辑文献信息" onClick={() => setEdit(p)}><MoreHorizontal size={19} /></button></div></article>)}</div> : <div className="library-empty"><Empty title={query || status !== 'all' ? '没有找到匹配的文献' : '从一篇论文，开始你的研究空间'} text={query || status !== 'all' ? '试试其他关键词，或调整阅读状态筛选。' : '把 PDF 拖到这里，或批量导入文件。正文、图表和笔记，从此放在一起。'}>{!query && status === 'all' && <div className="empty-actions"><button className="btn primary" onClick={() => { setAttach(''); input.current.click(); }}><Upload size={16} /> 导入 PDF</button><button className="btn" onClick={async () => { try { setBusy('正在创建示例…'); await api('/demo', json({})); await reload(); } catch (e) { notify(e.message); } finally { setBusy(''); } }}>体验示例文献 <ArrowUpRight size={15} /></button></div>}</Empty><div className="empty-features"><span><Highlighter size={17} /> 精读与标注</span><span><Image size={17} /> 图表同屏</span><span><NotebookPen size={17} /> 关联笔记</span><span><HardDrive size={17} /> 本地保存</span></div></div>}
        <div className="library-footer"><span>{rows.length} 篇文献 <i>·</i> 数据已保存在本机</span><span><ShieldCheck size={13} /> 私有文献库</span></div>
      </> : view === 'notes' ? <AllNotes lib={lib} onOpen={(id,page)=>openPaperRoute(lib.papers.find(p=>p.id===id)||id,page)} notify={notify} /> : view === 'discover' ? <Discover reload={reload} notify={notify} /> : <SettingsPanel notify={notify} reload={reload} />}
      </div>
    </main>
    {route.kind !== 'library' && routeReady === route && reader?.filename && <Reader key={reader.id} initial={reader} onSwitch={p=>openPaper(p)} folders={lib.folders} onClose={openLibrary} notify={notify} onUpdate={update} />}
    {route.kind !== 'library' && (routeReady !== route || !reader?.filename) && <div className="paper-route-state"><header><button className="btn" onClick={openLibrary}><ArrowLeft size={16}/>文献库</button></header>{routeReady !== route ? <div className="loading"><LoaderCircle className="spin"/>正在打开文献</div> : routeError ? <Empty title="暂时无法打开文献" text={routeError}><button className="btn" onClick={()=>route.kind==='paper'?openPaperRoute(route.id,route.page):openLibrary()}>重试</button></Empty> : reader ? <Empty title={reader.title} text="这篇文献尚未添加 PDF。添加后会沿用当前编号和地址。"><div className="paper-identity"><span>文献编号</span><code>{reader.short_id||reader.id}</code></div><div className="empty-actions"><button className="btn primary" onClick={()=>{setAttach(reader.id);input.current.click();}}>添加 PDF</button><button className="btn" onClick={()=>setEdit(reader)}>编辑资料</button><button className="btn" onClick={()=>copyPaperLink(reader).then(()=>notify('文献链接已复制')).catch(()=>notify('复制失败，可复制地址栏中的链接'))}>复制文献链接</button></div></Empty> : <Empty title="未找到这篇文献" text="文献可能已被删除，或不在当前本机文献库中。"><button className="btn" onClick={openLibrary}>返回文献库</button></Empty>}</div>}
    {edit && <EditPaper paper={edit} folders={lib.folders} onClose={() => setEdit(null)} onSave={async values => { try { await update(edit, values); setEdit(null); notify('文献信息已保存'); } catch (e) { notify(e.message); } }} onDelete={() => { setPendingDelete(edit); setEdit(null); }} />}
    {pendingDelete && <Modal title="删除这篇文献？" onClose={() => setPendingDelete(null)}><p className="modal-copy">“{pendingDelete.title}” 的本地 PDF、笔记和阅读记录将一起删除。建议先在设置中导出备份。</p><footer><button className="btn" onClick={() => setPendingDelete(null)}>取消</button><button className="btn danger" onClick={async () => { try { await api('/papers/' + pendingDelete.id, { method: 'DELETE' }); setPendingDelete(null); await reload(); notify('文献已删除'); } catch (e) { notify(e.message); } }}>删除文献</button></footer></Modal>}
    {folderEdit&&<FolderEditor folder={folderEdit} folders={lib.folders} reload={reload} notify={notify} onClose={()=>setFolderEdit(null)}/>}
    {folderModal && <Modal title="新建文件夹" onClose={() => setFolderModal(false)}><form onSubmit={async e => { e.preventDefault(); try { await api('/folders', json({ name: folderName, parent_id: folderParent })); await reload(); setFolderModal(false); setFolderName(''); } catch (e) { notify(e.message); } }}><label className="field">文件夹名称<input autoFocus value={folderName} onChange={e => setFolderName(e.target.value)} required placeholder="例如：空间蛋白组学" /></label><label className="field">放入文件夹<select value={folderParent} onChange={e => setFolderParent(e.target.value)}><option value="">顶层文件夹</option>{lib.folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label><footer><button className="btn primary" type="submit">创建文件夹</button></footer></form></Modal>}
    {busy && <div className="busy-pill"><LoaderCircle size={17} className="spin" />{busy}</div>}{toast && <div className="toast" role="status"><CheckCircle2 size={17} />{toast}<button onClick={() => setToast('')} aria-label="关闭通知"><X size={15} /></button></div>}
  </div>;
}

function EditPaper({ paper, folders, onSave, onClose, onDelete }) {
  const [form, setForm] = useState({ ...paper, tags: paper.tags.join(', ') });
  const field = (key, label, props = {}) => <label className="field">{label}<input value={form[key] || ''} onChange={e => setForm({ ...form, [key]: e.target.value })} {...props} /></label>;
  return <Modal title="文献信息" onClose={onClose}><form onSubmit={e => { e.preventDefault(); onSave({ ...form, tags: form.tags.split(/[,，]/).map(t => t.trim()).filter(Boolean) }); }}>{field('title', '标题', { required: true })}{field('authors', '作者（多位作者用分号分隔）')}<div className="form-row">{field('year', '年份')}{field('journal', '期刊 / 来源')}</div>{field('doi', 'DOI')}{field('remarks','备注')}{field('importance','重要度（0–5）',{type:'number',min:0,max:5})}{field('tags', '标签（用逗号分隔）')}<div className="form-row"><label className="field">文件夹<select value={form.folder_id} onChange={e => setForm({ ...form, folder_id: e.target.value })}><option value="">未分类</option>{folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label><label className="field">阅读状态<select value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}>{Object.entries(statusNames).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label></div><footer><button className="btn text-danger" type="button" onClick={onDelete}><Trash2 size={16} /> 删除</button><button className="btn primary" type="submit">保存修改</button></footer></form></Modal>;
}

function AllNotes({ lib, onOpen, notify }) {
  const [notes, setNotes] = useState([]), [q, setQ] = useState(''), [kind, setKind] = useState('all');
  useEffect(() => { api('/notes').then(setNotes).catch(e => notify(e.message)); }, []);
  const filtered = notes.filter(n => (kind === 'all' ? !['highlight','drawing','text'].includes(n.kind) : n.kind === kind) && [n.content, n.quote, n.paper_title, ...n.tags].join(' ').toLowerCase().includes(q.toLowerCase()));
  return <><div className="search-row"><label className="search-box"><Search size={17} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="搜索笔记、摘录或文献标题…" /></label><select value={kind} onChange={e => setKind(e.target.value)}><option value="all">全部类型</option>{Object.entries(kindNames).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>{filtered.length ? <div className="notes-grid">{filtered.map(n => <article className="note-card" key={n.id}><div className="note-heading"><span>{kindNames[n.kind]}</span><button onClick={() => onOpen(n.paper_id, n.page)}>第 {n.page} 页 <ArrowUpRight size={13} /></button></div>{n.quote && <blockquote>{n.quote}</blockquote>}{n.kind === 'screenshot' && n.rects[0] && <img className="note-crop" src={cropURL(n.paper_id, n.page, n.rects[0])} alt="截图笔记" />}<Markdown text={n.content} /><button className="note-paper" onClick={() => onOpen(n.paper_id, n.page)}><FileText size={14} />{n.paper_title}</button></article>)}</div> : <Empty icon={NotebookPen} title="让想法有处可存" text="在阅读器中划选原文、记下总结，所有笔记会汇集到这里。" />}</>;
}

function Discover({ reload, notify }) {
  const [q, setQ] = useState(''), [rows, setRows] = useState([]), [busy, setBusy] = useState(false), [searched, setSearched] = useState(false), [added, setAdded] = useState(new Set());
  async function search(e) { e.preventDefault(); if (!q.trim()) return; setBusy(true); setSearched(true); try { setRows(await api('/discover?q=' + encodeURIComponent(q))); } catch (e) { notify(e.message); } finally { setBusy(false); } }
  return <><div className="discovery-banner"><Compass size={30} strokeWidth={1.3} /><div><h3>让好问题，遇到好论文。</h3><p>通过 Crossref 搜索公开文献元数据，再将 PDF 加入你的本地文献库。</p></div></div><form className="discover-search" onSubmit={search}><Search size={20} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="输入论文标题、研究主题或 DOI" /><button className="btn primary" disabled={busy}>{busy ? <LoaderCircle className="spin" size={16} /> : '搜索文献'}</button></form><p className="fineprint">搜索词会发送到 Crossref；不会发送你的文献正文或笔记。全文需从合法来源获取后自行导入。</p>{rows.map((p, i) => <article className="discovery-result" key={p.doi || i}><div className="paper-source">{p.journal || 'Research article'} · {p.year}</div><h3>{p.title}</h3><p>{p.authors}</p><div><a href={'https://doi.org/' + encodeURIComponent(p.doi)} target="_blank" rel="noreferrer">查看来源 <ExternalLink size={13} /></a><button className="btn" disabled={added.has(p.doi)} onClick={async () => { try { const r = await api('/metadata', json(p)); setAdded(new Set([...added, p.doi])); await reload(); notify(r.duplicate ? '该文献已在库中' : '已收藏元数据，可在文献库中添加 PDF'); } catch (e) { notify(e.message); } }}>{added.has(p.doi) ? <><Check size={15} /> 已收藏</> : <><Plus size={15} /> 加入文献库</>}</button></div></article>)}{!rows.length && !busy && <Empty icon={Compass} title={searched ? '没有找到匹配结果' : '下一篇重要的论文，可能就在这里'} text={searched ? '试试完整标题、DOI 或英文关键词。' : '用一个具体的问题，开启新的阅读。'} />}</>;
}

function SettingsPanel({ notify, reload }) {
  const [s, setS] = useState(null), [saving, setSaving] = useState(false), [restoring, setRestoring] = useState(false);
  const file = useRef();
  useEffect(() => { api('/settings').then(setS).catch(e => notify(e.message)); }, []);
  if (!s) return <div className="loading"><LoaderCircle className="spin" /> 加载设置</div>;
  const set = (k, v) => setS({ ...s, [k]: v });
  return <div className="settings-layout"><section className="settings-card"><div className="section-heading"><Sparkles size={20} /><div><h3>AI 与翻译</h3><p>阅读、笔记和文献管理无需模型即可使用。</p></div></div><form onSubmit={async e => { e.preventDefault(); setSaving(true); try { setS(await api('/settings', json({provider:s.provider,base_url:s.base_url,model:s.model,context_chars:s.context_chars,api_key:s.api_key,clear_key:s.clear_key}, 'PUT'))); notify('模型设置已保存'); } catch (e) { notify(e.message); } finally { setSaving(false); } }}><label className="field">模型服务<select value={s.provider} onChange={e => { const local = e.target.value === 'ollama'; setS({ ...s, provider: e.target.value, base_url: local ? 'http://127.0.0.1:11434/v1' : s.provider === 'ollama' ? '' : s.base_url, model: local ? 'qwen3-vl:4b' : '' }); }}><option value="ollama">Ollama · 本地模型</option><option value="compatible">OpenAI 兼容服务</option></select></label><label className="field">API 地址<input required value={s.base_url} onChange={e => set('base_url', e.target.value)} placeholder="https://你的模型服务/v1" /></label><div className="form-row"><label className="field">模型名称<input required value={s.model} onChange={e => set('model', e.target.value)} /></label><label className="field">上下文上限（字符）<input type="number" min="4000" max="200000" value={s.context_chars} onChange={e => set('context_chars', Number(e.target.value))} /></label></div><label className="field">API 密钥<input type="password" autoComplete="off" value={s.api_key || ''} onChange={e => set('api_key', e.target.value)} placeholder={s.has_key ? '已保存密钥；留空保留现有密钥' : '本地 Ollama 通常不需要密钥'} /></label>{s.has_key && <label className="checkbox"><input type="checkbox" checked={s.clear_key || false} onChange={e => set('clear_key', e.target.checked)} /> 清除已保存的密钥</label>}<div className="info-box"><ShieldCheck size={19} /><p>整页、全文翻译和 AI 提问使用远程服务时，会展示完整请求，由你点击 <strong>Send</strong> 确认。密钥仅保存在本机后端配置中。</p></div><button className="btn primary" disabled={saving}>{saving ? <LoaderCircle className="spin" size={16} /> : <Check size={16} />}保存模型设置</button></form></section><div><TranslationSettings notify={notify} /><section className="settings-card"><div className="section-heading"><Database size={20} /><div><h3>数据与备份</h3><p>开放格式，随时带走。</p></div></div><label className="field">数据目录<code className="data-path">{s.data_dir}</code></label><a href="/api/backup" className="btn full-width"><Download size={16} /> 导出完整备份</a><button className="btn full-width" disabled={restoring} onClick={() => file.current.click()}>{restoring ? <LoaderCircle className="spin" size={16} /> : <FileUp size={16} />} 从备份合并恢复</button><input type="file" accept=".zip" ref={file} className="hidden" onChange={async e => { if (!e.target.files[0]) return; setRestoring(true); const form = new FormData(); form.append('file', e.target.files[0]); try { const r = await api('/restore', { method: 'POST', body: form }); notify(`恢复 ${r.imported} 篇，跳过 ${r.skipped} 篇已有文献`); await reload(); } catch (err) { notify(err.message); } finally { setRestoring(false); e.target.value = ''; } }} /><p className="fineprint">包含原始 PDF、文献信息、笔记和对话。恢复时保留现有文献；模型密钥不包含在备份内。</p></section><section className="settings-card setup-guide"><h3>第一次使用本地 AI？</h3><ol><li>安装并启动 Ollama。</li><li>在终端运行 <code>ollama pull qwen3-vl:4b</code>，或选择适合你电脑的模型。</li><li>将模型名称填入左侧设置。</li></ol><p className="fineprint">首次下载模型需要网络和磁盘空间。模型未启动时，网站会明确提示连接失败。</p></section></div></div>;
}

function TranslationSettings({ notify }) {
  const [config, setConfig] = useState(null), [saving, setSaving] = useState(false);
  const fromSettings = s => ({ translation_provider:s.translation_provider, translation_url:s.translation_url, translation_target:s.translation_target,
    dictionary_provider:s.dictionary_provider||'microsoft', selection_action:s.selection_action||'translate',
    translation_profiles:s.translation_profiles, translation_engines:s.translation_engines, has_translation_key:s.has_translation_key, translation_key:'', clear_translation_key:false });
  useEffect(() => { api('/settings').then(s => setConfig(fromSettings(s))).catch(e => notify(e.message)); }, []);
  if (!config) return null;
  const engine = config.translation_engines[config.translation_provider];
  const change = (key, value) => setConfig({ ...config, [key]: value });
  const selectEngine = provider => {
    const next = config.translation_engines[provider], profile = config.translation_profiles[provider];
    const target = next.languages && !next.languages.includes(config.translation_target) ? next.languages[0] : config.translation_target;
    setConfig({ ...config, translation_provider:provider, translation_url:profile?.url || next.url || config.translation_url,
      translation_target:target, translation_key:'', has_translation_key:profile?.has_key || false, clear_translation_key:false });
  };
  return <section className="settings-card"><div className="section-heading"><Languages size={20} /><div><h3>独立翻译服务</h3><p>在线翻译与本机 AI 问答分别配置。</p></div></div>
    <form onSubmit={async e => { e.preventDefault(); setSaving(true); try {
      const r = await api('/settings', json({translation_provider:config.translation_provider, translation_url:config.translation_url,
        dictionary_provider:config.dictionary_provider, selection_action:config.selection_action,
        translation_target:config.translation_target, translation_key:config.translation_key, clear_translation_key:config.clear_translation_key}, 'PUT'));
      setConfig(fromSettings(r)); notify('翻译设置已保存');
    } catch (e) { notify(e.message); } finally { setSaving(false); } }}>
      <label className="field">选中长段文字后<select aria-label="选中长段文字后" value={config.selection_action} disabled={saving} onChange={e=>change('selection_action',e.target.value)}><option value="translate">自动翻译</option><option value="toolbar">仅显示工具栏</option></select></label>
      <p className="fineprint">自动翻译只处理选中的文字；译文可编辑并一键加入笔记。</p>
      <label className="field">查词引擎<select aria-label="查词引擎" value={config.dictionary_provider} disabled={saving} onChange={e=>change('dictionary_provider',e.target.value)}><option value="youdao_dict">有道词典 · 音标与释义</option><option value="microsoft">微软翻译 · 仅译文</option></select></label>
      <label className="field">翻译引擎<select aria-label="翻译引擎" value={config.translation_provider} disabled={saving} onChange={e => selectEngine(e.target.value)}>
        {Object.entries(config.translation_engines).map(([id, entry]) => <option value={id} key={id}>{entry.name}</option>)}
      </select></label>
      {config.translation_provider !== 'model' && <>
        <label className="field">翻译接口完整地址<input required readOnly={!engine.custom_url} value={config.translation_url} onChange={e => setConfig({...config, translation_url:e.target.value, translation_key:'', has_translation_key:false})} /></label>
        {engine.key_label ? <><label className="field">{engine.key_label}<input type="password" autoComplete="off" value={config.translation_key} onChange={e => setConfig({...config, translation_key:e.target.value, clear_translation_key:false})} placeholder={config.has_translation_key ? '此引擎已保存凭据；留空保留' : engine.required_key ? '填写此引擎的凭据' : '实例无需密钥时可留空'} /></label>
          {config.has_translation_key && <label className="checkbox"><input type="checkbox" checked={config.clear_translation_key} onChange={e => change('clear_translation_key',e.target.checked)} />清除此引擎的凭据</label>}
          <p className="fineprint">凭据按引擎保存在本机，切换引擎不会清除已保存的凭据。</p>
        </> : <p className="fineprint">此接口无需填写专用密钥。</p>}
        {engine.dictionary || engine.automatic_target ? <p className="fineprint">{engine.dictionary ? '用于中英单词与短语释义。阅读时划选文字，点击“查词”即可使用，无需切换默认翻译引擎。' : '此接口由有道自动判断翻译方向，不指定目标语言。'}</p> :
          <label className="field">目标语言<select aria-label="翻译目标语言" value={config.translation_target} onChange={e => change('translation_target',e.target.value)}>
            {[['zh','中文'],['en','English'],['ja','日本語'],['de','Deutsch'],['fr','Français']].filter(([id]) => !engine.languages || engine.languages.includes(id)).map(([id,name]) => <option key={id} value={id}>{name}</option>)}
          </select></label>}
        <p className="fineprint">开启后选中的长段文字会交给所选引擎翻译；点击查词或选区翻译即可直接处理。整页、全文及 AI 提问仍会先展示发送预览。服务不可用时可切换引擎或本机模型。</p>
      </>}
      <button className="btn primary" disabled={saving}>{saving ? <LoaderCircle size={16} className="spin" /> : <Check size={16} />}保存翻译设置</button>
    </form></section>;
}

function Reader({ initial, folders, onSwitch, onClose, notify, onUpdate }) {
  const [p, setP] = useState(initial), [page, setPage] = useState(initial.page || 1), [info, setInfo] = useState(null);
  const [notes, setNotes] = useState([]), [tab, setTab] = useState('notes'), [side, setSide] = useState(true), [zoom, setZoom] = useState(100), [dark, setDark] = useState(localStorage.getItem('paperdesk-dark')==='true');
  const [selectionAction,setSelectionAction]=useState(null),[dismissedTranslation,setDismissedTranslation]=useState('');
  const [selection, setSelection] = useState(null), [cropMode, setCropMode] = useState(false), [pin, setPin] = useState(null);
  const [noteModal, setNoteModal] = useState(null), [content, setContent] = useState(''), [kind, setKind] = useState('excerpt'), [previewNote, setPreviewNote] = useState(false);
  const [figures, setFigures] = useState([]), [refs, setRefs] = useState({ items: [] }), [search, setSearch] = useState(''), [results, setResults] = useState([]);
  const [messages, setMessages] = useState([]), [question, setQuestion] = useState(''), [aiBusy, setAiBusy] = useState(false), [requestPreview, setRequestPreview] = useState(null), [aiSelection, setAiSelection] = useState('');
  const [aiFigure, setAiFigure] = useState(null), [noteTags, setNoteTags] = useState('');
  const [exportMenu, setExportMenu] = useState(false), [savingNote, setSavingNote] = useState(false), [closingReader,setClosingReader] = useState(false);
  const [navigationOpen,setNavigationOpen]=useState(true),[navigationMode,setNavigationMode]=useState('outline'),[panMode,setPanMode]=useState(false);
  const [figureCapture,setFigureCapture]=useState(undefined),[figureEdit,setFigureEdit]=useState(null),[figuresLoading,setFiguresLoading]=useState(true);
  const [figureView, setFigureView] = useState(null), [aiSelectionPage, setAiSelectionPage] = useState(page);
  const [drawTool,setDrawTool]=useState(''),[markColor,setMarkColor]=useState('yellow'),[noteFilter,setNoteFilter]=useState('all'),[activeNote,setActiveNote]=useState(null);
  const [history,setHistory]=useState({undo:0,redo:0}),[referenceView,setReferenceView]=useState(null),[flash,setFlash]=useState(null);
  const [translations,setTranslations]=useState([]),[help,setHelp]=useState(false),[folded,setFolded]=useState(true),[tone,setTone]=useState(localStorage.getItem('paperdesk-tone')||'gray');
  const documentRef = useRef(null),readerRef=useRef(null),flashTimer=useRef(null),historyBusy=useRef(false),lastActive=useRef(Date.now());
  const closeFigure = useCallback(() => setFigureView(null), []);
  const observePage = useCallback(n => setPage(n), []);
  const loadNotes = () => Promise.all([api('/notes?paper_id='+p.id).then(setNotes),api(`/papers/${p.id}/history`).then(setHistory)]);
  const loadTranslations=()=>api(`/papers/${p.id}/translations`).then(setTranslations);
  const loadFigures=async()=>{setFiguresLoading(true);try{setFigures(await api(`/papers/${p.id}/figures`));}finally{setFiguresLoading(false);}};
  useEffect(()=>{loadTranslations().catch(e=>notify(e.message));api('/settings').then(s=>setSelectionAction(s.selection_action||'translate')).catch(e=>notify(e.message));},[]);
  useEffect(() => { loadNotes().catch(e => notify(e.message)); loadFigures().catch(e=>notify(e.message)); api('/papers/' + p.id + '/references').then(setRefs).catch(e => notify(e.message)); api('/papers/' + p.id + '/chats').then(setMessages).catch(e => notify(e.message)); }, []);
  useEffect(()=>{
    const activity=()=>{lastActive.current=Date.now();};
    window.addEventListener('pointerdown',activity);window.addEventListener('keydown',activity);window.addEventListener('wheel',activity,{passive:true});
    const timer=setInterval(()=>{const current=documentRef.current?.position();if(current)api('/papers/'+p.id,json({page:current.page,read_offset:current.fraction},'PATCH')).catch(e=>notify(e.message));if(!document.hidden&&Date.now()-lastActive.current<60000)api(`/papers/${p.id}/activity`,json({seconds:20})).catch(()=>{});},20000);
    return()=>{clearInterval(timer);clearTimeout(flashTimer.current);window.removeEventListener('pointerdown',activity);window.removeEventListener('keydown',activity);window.removeEventListener('wheel',activity);};
  },[]);
  useEffect(()=>{if(noteModal||requestPreview||referenceView||figureView)setDismissedTranslation(selection?.key||'');},[noteModal,requestPreview,referenceView,figureView]);
  useEffect(()=>{localStorage.setItem('paperdesk-dark',String(dark));localStorage.setItem('paperdesk-tone',tone);},[dark,tone]);
  useEffect(() => {
    const timer = setTimeout(() => { const current=documentRef.current?.position(); if(current) api('/papers/' + p.id, json({...progressPatch(current),status:p.status === 'unread' ? 'reading' : p.status}, 'PATCH')).catch(e => notify(e.message)); }, 250);
    return () => clearTimeout(timer);
  }, [page]);
  useEffect(() => {
    const key = e => {
      if (e.target.closest('.figure-viewer') || figureEdit || noteModal || requestPreview || referenceView || help || e.defaultPrevented || e.target.closest('input,textarea,select,[contenteditable="true"]')) return;
      if(e.key==='Escape'){setFigureCapture(undefined);setCropMode(false);setDrawTool('');setSelection(null);window.getSelection()?.removeAllRanges();return;}
      if(e.altKey&&e.code==='KeyR'){e.preventDefault();setFigureCapture(undefined);setPanMode(false);setDrawTool('');setCropMode(v=>!v);return;}
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();replay(e.shiftKey?'redo':'undo');return;}
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();replay('redo');return;}
      if(e.altKey||e.ctrlKey||e.metaKey)return;
      if(e.shiftKey&&/^(Arrow|Home|End|Page)/.test(e.key))return; // Preserve native keyboard text selection.
      if(panMode&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();documentRef.current?.panBy(e.key==='ArrowLeft'?-160:160);return;}
      if (['PageDown','PageUp','ArrowLeft','ArrowRight','Home','End'].includes(e.key)) {
        e.preventDefault();
        go(e.key === 'Home' ? 1 : e.key === 'End' ? p.pages : page + (['PageDown','ArrowRight'].includes(e.key) ? 1 : -1));
      }
    };
    document.addEventListener('keydown',key);return () => document.removeEventListener('keydown',key);
  }, [page,figureView,figureEdit,noteModal,requestPreview,referenceView,help,history,panMode]);

  async function closeReader() {
    setClosingReader(true);
    try { await onUpdate(p,{...progressPatch(documentRef.current?.position()),status:p.status === 'unread' ? 'reading' : p.status}); onClose(); }
    catch(e) { notify(e.message); setClosingReader(false); }
  }
  const go = (n, fraction = 0) => { const next = Math.min(p.pages,Math.max(1,n)); documentRef.current?.jumpTo(next,fraction); setPage(next); };
  const clearSelection=useCallback(()=>{setSelection(null);setDismissedTranslation('');window.getSelection()?.removeAllRanges();},[]);
  function changePanMode(value){setPanMode(value);setDrawTool('');setCropMode(false);clearSelection();}
  const changeZoom=value=>setZoom(Math.min(400,Math.max(40,Number(value)||100)));
  async function saveHighlight() { if (!selection) return; try { await api('/notes', json({ paper_id: p.id, page, kind: 'highlight', color:markColor, ...selection })); await loadNotes(); setSelection(null); window.getSelection()?.removeAllRanges(); notify('高亮已保存'); } catch (e) { notify(e.message); } }
  function compose(n = null, k = 'excerpt') { setDismissedTranslation(selection?.key||'');setNoteModal(n || { page, ...selection }); setContent(n?.content || ''); setKind(n?.kind || k); setPreviewNote(false); setNoteTags((n?.tags || []).join(', ')); }
  async function saveNote() { setSavingNote(true); try { if (noteModal.id) await api('/notes/' + noteModal.id, json({ content, color:noteModal.color||markColor, ...(!noteModal.quote&&!noteModal.rects?.length&&!noteModal.segments?.length&&!noteModal.geometry?.type?{page:Number(noteModal.page)}:{}), tags: noteTags.split(/[,，]/).map(t => t.trim()).filter(Boolean) }, 'PATCH')); else await api('/notes', json({ paper_id: p.id, page: noteModal.page || page, kind, content, quote: noteModal.quote || '', rects: noteModal.rects || [], segments:noteModal.segments||[], geometry:noteModal.geometry||{}, color:noteModal.color||markColor, tags: noteTags.split(/[,，]/).map(t => t.trim()).filter(Boolean) })); await loadNotes(); setNoteModal(null); setSelection(null); setTab('notes'); setNoteFilter(['highlight','drawing','text'].includes(kind)?'marks':kind==='screenshot'?'excerpt':kind); notify('笔记已保存'); } catch (e) { notify(e.message); } finally { setSavingNote(false); } }
  function captureFigure(figure){setFigureCapture(figure||null);setPanMode(false);setDrawTool('');setCropMode(true);setSelection(null);if(figure)go(figure.page,figure.rect[1]);}
  function finishCrop(figure) {
    setCropMode(false);
    if(figureCapture!==undefined){setFigureEdit({...figureCapture,...figure});setFigureCapture(undefined);return;}
    setPin(figure);
    compose({page:figure.page,rects:[figure.rect],quote:'',kind:'screenshot'},'screenshot');
  }
  async function ask(mode = 'chat', q = question, text = aiSelection, anchor=null) {
    setDismissedTranslation(selection?.key||'');
    if (!q.trim()||aiBusy) return;
    if(mode==='dictionary'&&(!text?.trim()||text.trim().length>200||text.trim().split(/\s+/).length>8)){notify('选择一个单词或短语');return;}
    setAiBusy(true);
    const body={paper_id:p.id,page:text&&selection?.quote===text?selection.page:text&&text===aiSelection?aiSelectionPage:page,question:q,mode,selection:text,segments:selection?.quote===text?selection.segments:[],figure:mode==='dictionary'||mode.startsWith('translate')?null:aiFigure};
    try {
      const preview=await api(mode.startsWith('translate')||mode==='dictionary'?'/translation/preview':'/ai/preview',json(body));
      const prepared={...preview,mode,queryBody:body,anchor,sourceSelection:selection?.quote===text?selection:null};
      if(mode!=='dictionary'){setSide(true);setTab(mode.startsWith('translate')?'translation':'ai');}
      if(preview.direct_selection)await runPreview(prepared,true);else if(!preview.remote&&mode!=='dictionary')await runPreview(prepared);else setRequestPreview(prepared);
    } catch(e){notify(e.message);}finally{setAiBusy(false);}
  }
  async function runPreview(preview,directSelection=false){
    setAiBusy(true);setRequestPreview(null);
    try{await api(preview.engine==='translation'?'/translation/run':'/ai/run',json({token:preview.token,...(directSelection?{action:'translate_selected'}:{approval:preview.remote?'Send':''})}));setMessages(await api('/papers/'+p.id+'/chats'));await loadTranslations();setQuestion('');setAiSelection('');setAiFigure(null);}
    catch(e){notify(e.message);}finally{setAiBusy(false);}
  }
  async function saveVocabulary(value){
    const source=requestPreview?.sourceSelection;
    await api('/notes',json({paper_id:p.id,page:value.page||source?.page||page,kind:'vocabulary',color:markColor,quote:value.quote,content:value.content,rects:source?.rects||[],segments:source?.segments||[]}));
    await loadNotes();notify('已加入生词笔记');
  }
  function selectSegments(segments,append){setDismissedTranslation('');setRequestPreview(current=>current?.mode==='dictionary'?null:current);setSelection(previous=>mergeSelection(previous,segments,append));}
  async function changeSelectionAction(value){
    const saved=await api('/settings',json({selection_action:value},'PUT'));
    setSelectionAction(saved.selection_action);setDismissedTranslation('');
    notify(value==='translate'?'选中长段文字后自动翻译':'已改为仅显示工具栏');
  }
  async function saveSelectionTranslation(value){
    await api('/notes',json({paper_id:p.id,page:value.page,kind:'excerpt',color:markColor,quote:value.quote,content:value.content,rects:value.rects||[],segments:value.segments||[]}));
    try{await loadNotes();notify('原文和译文已加入笔记');}catch{notify('笔记已保存，列表暂未刷新；重新打开笔记即可查看。');}
  }
  async function replay(action){if(historyBusy.current||!history[action])return;historyBusy.current=true;try{await api(`/papers/${p.id}/history/${action}`,json({}));await loadNotes();notify(action==='undo'?'已撤销':'已重做');}catch(e){notify(e.message);}finally{historyBusy.current=false;}}
  function locateNote(n){go(n.page,n.rects?.[0]?.[1]||n.geometry?.points?.[0]?.[1]||0);setActiveNote(n.id);setFlash({page:n.page,rects:n.rects?.length?n.rects:[[.03,.03,.94,.94]]});clearTimeout(flashTimer.current);flashTimer.current=setTimeout(()=>setFlash(null),2200);}
  function openNote(n){setActiveNote(n.id);setNoteFilter(['highlight','drawing','text'].includes(n.kind)?'marks':'all');setTab('notes');setSide(true);}
  async function draw(value){setDrawTool('');if(value.geometry.type==='text'){compose({...value,kind:'text',color:markColor},'text');return;}try{await api('/notes',json({paper_id:p.id,...value,kind:'drawing',color:markColor}));await loadNotes();notify('图形已保存，可撤销');}catch(e){notify(e.message);}}
  function openLink(link){
    if(link.type==='reference'){
      const labels=link.labels||parseReferenceLabels(link.label);
      setReferenceView(labels.map(label=>refs.items.find(r=>String(r.label)===String(label))||{label,text:'尚未识别这条参考文献。可以跳到文末查看。',missing:true}));
    }else if(link.type==='author-reference'){
      const matched=refs.items.filter(r=>link.referenceIds?.includes(r.id));if(matched.length)setReferenceView(matched);
    }else{
      const match=figures.find(f=>{const m=f.caption?.match(/(?:Fig(?:ure)?\.?|Table|图|表)\s*(\d+)/i);return m&&m[1]===link.label&&(/Table|表/i.test(m[0]))===link.table;});
      if(match)setFigureView(match);else{setTab('figures');setSide(true);notify('未能匹配该图表，请从图表列表查看');}
    }
  }
  function locateReference(item){
    setReferenceView(null);
    if(item.page){go(item.page,item.rect?.[1]||0);setFlash({page:item.page,rects:item.rect?[item.rect]:[]});clearTimeout(flashTimer.current);flashTimer.current=setTimeout(()=>setFlash(null),2200);}
    else{setSearch('References');setNavigationMode('search');setNavigationOpen(true);}
  }
  async function openLocalReference(match){
    try{const library=await api('/library'),target=library.papers.find(item=>item.id===match.id);if(!target?.filename){notify('这篇文章尚未添加 PDF');return;}
      await onUpdate(p,progressPatch(documentRef.current?.position()));onSwitch(target);
    }catch(e){notify(e.message);}
  }
  async function addImage(e){const file=e.target.files[0];if(!file)return;if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>1000000){notify('请选择不超过 1 MB 的 PNG、JPEG 或 WebP 图片');e.target.value='';return;}const reader=new FileReader();reader.onload=()=>setContent(c=>c+'\n\n![本地插图]('+reader.result+')\n');reader.readAsDataURL(file);e.target.value='';}
  return <div ref={readerRef} className={'reader reader-ux reader-tone-'+tone+' '+(dark?'reader-dark':'')+(!folded?' reader-annotation-open':'')}><header className="reader-header"><button className="btn reader-back" disabled={closingReader} onClick={closeReader}><ArrowLeft size={17} /> 文献库</button><div className="reader-heading"><span>{p.journal || '我的文献'}</span><strong>{p.title}</strong></div><div className="reader-header-actions"><button className="icon-btn copy-paper-link" title="复制文献链接" aria-label="复制文献链接" onClick={()=>copyPaperLink(p).then(()=>notify('文献链接已复制')).catch(()=>notify('复制失败，可复制地址栏中的链接'))}><Link size={17}/></button><button className={'icon-btn ' + (p.starred ? 'starred' : '')} title="星标" onClick={async () => { try { setP(await onUpdate(p, { starred: p.starred ? 0 : 1 })); } catch (e) { notify(e.message); } }}><Star size={18} fill={p.starred ? 'currentColor' : 'none'} /></button><button className="icon-btn" title="切换背景" onClick={() => setDark(!dark)}>{dark ? <Sun size={18} /> : <Moon size={18} />}</button><div className="export-wrap"><button className="btn" onClick={() => setExportMenu(!exportMenu)}><Download size={15} /> 导出 <ChevronDown size={12} /></button>{exportMenu && <div className="dropdown">{[['original','原始 PDF'], ['md', 'Markdown 笔记'], ['html', '分享笔记 HTML'], ['pdf', '带标注的 PDF'], ['bib', 'BibTeX 引用']].map(([key, text]) => <a key={key} href={`/api/papers/${p.id}/export/${key}`} onClick={() => setExportMenu(false)}>{text}</a>)}</div>}</div><button className="icon-btn" title="切换侧栏" onClick={() => setSide(!side)}>{side ? <PanelRightClose size={19} /> : <PanelRightOpen size={19} />}</button></div></header>
    <div className="reader-toolbar primary-reader-toolbar">
      <button className={'tool-btn navigation-toggle '+(navigationOpen?'pressed':'')} aria-label={navigationOpen?'收起左侧目录':'展开左侧目录'} aria-expanded={navigationOpen} onClick={()=>setNavigationOpen(v=>!v)}><PanelLeftOpen size={17}/><span>目录</span></button>
      <span className="toolbar-divider"/>
      <button className={'tool-btn '+(!folded?'pressed':'')} aria-label={folded?'展开标注工具':'收起标注工具'} aria-expanded={!folded} onClick={()=>setFolded(!folded)}><Pencil size={16}/><span>标注</span></button>
      <button className={'tool-btn '+(cropMode?'pressed':'')} onClick={()=>{setFigureCapture(undefined);setPanMode(false);setDrawTool('');setCropMode(!cropMode);clearSelection();}}><ScanLine size={16}/><span>截图</span></button>
      <button className="tool-btn" onClick={()=>compose(null,'summary')}><NotebookPen size={16}/><span>记笔记</span></button>
      <div className="toolbar-spacer"/>
      <button className="tool-btn" onClick={()=>{setTab('translation');setSide(true);}}><Languages size={16}/><span>对照翻译</span></button>
      <button className="tool-btn ai-tool" onClick={()=>{setTab('ai');setSide(true);}}><Sparkles size={16}/>AI 辅读</button>
    </div>
    {!folded&&<div className="reader-detail-tools">
      <button className="tool-btn" disabled={!history.undo} onClick={()=>replay('undo')} title="Ctrl/Cmd+Z">↶ 撤销</button><button className="tool-btn" disabled={!history.redo} onClick={()=>replay('redo')} title="Ctrl/Cmd+Shift+Z">↷ 重做</button>
      <span className="toolbar-divider"/><ColorChoices value={markColor} onChange={setMarkColor}/>
      <select aria-label="PDF 标注工具" value={drawTool} onChange={e=>{setDrawTool(e.target.value);setPanMode(false);setFigureCapture(undefined);setCropMode(false);clearSelection();}}><option value="">选择文字</option><option value="text">文字标注</option><option value="rect">矩形</option><option value="ellipse">椭圆</option><option value="line">直线</option><option value="arrow">箭头</option><option value="pen">自由笔迹</option></select>
      <div className="toolbar-spacer"/>
      <select aria-label="阅读背景" value={tone} onChange={e=>setTone(e.target.value)}><option value="gray">灰白背景</option><option value="sepia">米色背景</option></select>
      <button className="tool-btn" onClick={()=>{if(document.fullscreenElement)document.exitFullscreen();else readerRef.current.requestFullscreen?.().catch(()=>notify('浏览器未允许全屏'));}}>全屏</button>
      <button className="tool-btn" aria-label="快捷键帮助" onClick={()=>setHelp(true)}>?</button>
    </div>}
    <div className="reader-body">{navigationOpen&&<ReaderNavigation pid={p.id} info={info} page={page} pages={p.pages} mode={navigationMode} onMode={setNavigationMode} search={search} onSearch={setSearch} results={results} onSearchResult={n=>documentRef.current?.goToSearchResult(n)} onPage={go} onClose={()=>setNavigationOpen(false)}/>}<div className="reader-canvas" onPointerDownCapture={e=>{if(e.button===0&&e.target.closest('.pdf-scroll'))setDismissedTranslation(selection?.key||'');}}>
      {drawTool&&<div className="crop-hint">{drawTool==='text'?'点击页面放置文字':'在页面拖动绘制'} <button onClick={()=>setDrawTool('')}>取消</button></div>}
      {cropMode && <div className="crop-hint"><ScanLine size={16} />{figureCapture!==undefined?"拖动框选需要保存的图表区域":"在任意页面拖动框选截图"} <button onClick={() => {setCropMode(false);setFigureCapture(undefined);}}>取消</button></div>}
      <SelectionToolbar selection={selection} containerRef={readerRef} hidden={cropMode||!!drawTool||panMode||!!requestPreview||!!noteModal||!!referenceView}>
        {selection?.segments?.length>1&&<span className="selection-count">{selection.segments.length} 段</span>}
        <button title="复制全部累计摘录（Ctrl/Cmd+C 复制当前连续选区）" onClick={()=>navigator.clipboard.writeText(selection.quote).then(()=>notify('已复制全部累计摘录')).catch(()=>notify('复制失败，请使用浏览器复制'))}>复制全部</button><button title="高亮选中文字" onClick={saveHighlight}><Highlighter size={15}/>高亮</button><button onClick={()=>compose()}><Quote size={15}/>摘录</button>
        <button disabled={aiBusy} onClick={()=>ask('translate_selection','翻译以下选中内容，并解释其中的专业术语。',selection.quote)}><Languages size={15}/>翻译</button>
        <button disabled={aiBusy||isLongSelection(selection?.quote)} title={isLongSelection(selection?.quote)?'查词用于单词或短语':'查询所选词语'} onClick={e=>{const r=e.currentTarget.getBoundingClientRect();ask('dictionary','查询单词或短语释义',selection.quote,{x:r.x,y:r.y,width:r.width,height:r.height});}}><BookOpen size={15}/>查词</button>
        <button onClick={()=>{setDismissedTranslation(selection.key);setAiSelection(selection.quote);setAiSelectionPage(selection.page);setTab('ai');setSide(true);}}><Sparkles size={15}/>提问</button>
        <button aria-label={selectionAction==='translate'?'关闭选区自动翻译':'开启选区自动翻译'} title={selectionAction==='translate'?'长段文字会自动翻译，点击关闭':'点击开启长段文字自动翻译'} aria-pressed={selectionAction==='translate'} onClick={()=>changeSelectionAction(selectionAction==='translate'?'toolbar':'translate').catch(e=>notify(e.message))}><Settings size={14}/></button>
        <button aria-label="取消文字选区" title="取消选区" onClick={clearSelection}><X size={14}/></button>
      </SelectionToolbar>
      <PdfDocument ref={documentRef} pid={p.id} initialPage={initial.page||1} initialOffset={initial.read_offset||0} zoom={zoom} notes={notes} figures={figures} references={refs.items} search={search} onSearchResults={setResults} cropMode={cropMode}
        drawTool={drawTool} panMode={panMode} onClearSelection={clearSelection} markColor={markColor} selection={selection} flash={flash} onLink={openLink} onBlank={n=>compose(n,'summary')} onDraw={draw} onNote={openNote}
        onPage={observePage} onLayout={setInfo} onSelection={selectSegments} onCrop={finishCrop} onFigure={setFigureView}/>
      <ReadingControls page={page} pages={p.pages} zoom={zoom} onPage={go} onZoom={changeZoom} onPan={dx=>documentRef.current?.panBy(dx)} onFit={()=>setZoom(100)} onSearch={()=>{setNavigationMode('search');setNavigationOpen(true);}} panMode={panMode} onPanMode={changePanMode}/>
    </div>
      {side && <aside className={'reader-side '+(tab==='translation'?'translation-side':'')}><div className="reader-tabs">{[['notes', NotebookPen, '笔记'], ['figures', Image, '图表'], ['references', Link, '引文'], ['ai', Sparkles, 'AI'], ['translation',Languages,'翻译'], ['info',FileText,'资料']].map(([key, C, text]) => <button className={tab === key ? 'active' : ''} key={key} onClick={() => setTab(key)}><C size={16} />{text}</button>)}</div><div className="side-content">
        {pin && <div className="pinned-figure"><header><span><Pin size={13} /> 固定图表 · 第 {pin.page} 页</span><button className="icon-btn" onClick={() => setPin(null)}><X size={14} /></button></header><button className="figure-preview-button" aria-label="放大固定图表" onClick={() => setFigureView(pin)}><img src={cropURL(p.id, pin.page, pin.rect)} alt="固定图表" /><span><Maximize2 size={14}/>点击放大</span></button><button className="figure-ask" onClick={() => { setAiFigure(pin); setAiSelection(''); setTab('ai'); setQuestion('解释这张图表或公式，说明主要信息及其与正文的关系。'); }}><Sparkles size={13} />询问这张图表</button></div>}
        {tab==='notes'&&<NotesPanel pid={p.id} notes={notes} page={page} compose={compose} onLocate={locateNote} onFigure={setFigureView} notify={notify} reload={loadNotes} activeId={activeNote} filter={noteFilter} setFilter={setNoteFilter}/>}
        {tab==='translation'&&<TranslationPanel pid={p.id} notify={notify} reload={loadTranslations} rows={translations} page={page} onPage={go} compose={compose} ask={ask} busy={aiBusy}/>}
        {tab==='info'&&<ReaderInfo paper={p} folders={folders} notify={notify} onUpdate={async values=>{const saved=await onUpdate(p,{...values,...progressPatch(documentRef.current?.position())});setP(saved);return saved;}} onSwitch={async v=>{try{await onUpdate(p,progressPatch(documentRef.current?.position()));onSwitch(v);}catch(e){notify(e.message);}}}/>}
        {tab==='figures'&&<FigureCatalog pid={p.id} figures={figures} loading={figuresLoading} onFigure={setFigureView} onLocate={go} onPin={setPin} onCapture={captureFigure} reload={loadFigures} notify={notify}/>}
        {tab==='references'&&<><div className="side-heading"><h3>参考文献 <small>{refs.items.length}</small></h3></div><p className="side-description">点击正文引用或下方条目，查看对应文章和出处。</p>{refs.items.map(r=><ReferenceCard key={r.id||r.label} item={r} compact onLocate={locateReference} onOpenLocal={openLocalReference} notify={notify} onExpand={item=>setReferenceView([item])}/>)}{!refs.items.length&&<Empty icon={Link} title="尚未识别出参考文献" text="可通过全文搜索查找 References，或跳到文末查看。"/>}</>}

        {tab === 'ai' && <><DeepReading notes={notes} page={page} compose={compose} ask={ask} busy={aiBusy}/><div className="ai-intro"><span className="ai-orb"><Sparkles size={24} /></span><h3>一起读懂这篇论文</h3><p>回答依据文献文本，并提供页码线索。<br />模型服务可在设置中更换。</p></div><div className="prompt-grid">{['这篇论文的核心问题是什么？', '梳理研究方法与主要结论', '有哪些局限性和未解决的问题？'].map(q => <button key={q} disabled={aiBusy} onClick={() => ask('chat', q, '')}>{q}<ArrowUpRight size={13} /></button>)}<div><button disabled={aiBusy} onClick={() => ask('translate_page', '完整翻译当前页面。', '')}><Languages size={14} />翻译本页</button><button disabled={aiBusy} onClick={() => ask('translate_full', '完整翻译所有提供的页面，保留页码。', '')}>全文翻译</button></div></div>{messages.map(m => <div className={'chat-message ' + m.role} key={m.id}><span>{m.role === 'assistant' ? '阅读助手' : '你'}</span><Markdown text={m.content} />{m.role === 'assistant' && <button className="chat-save" onClick={() => compose({ page, content: m.content, kind: 'summary' }, 'summary')}><NotebookPen size={13} />存为笔记</button>}</div>)}{aiBusy && <div className="ai-working"><LoaderCircle size={17} className="spin" /> 正在等待模型回应…</div>}<div className="question-box">{aiFigure && <div className="context-chip"><Image size={12} /><span>已附上第 {aiFigure.page} 页图表 · 需要视觉模型</span><button onClick={() => setAiFigure(null)}><X size={12} /></button></div>}{aiSelection && <div className="context-chip"><Quote size={12} /><span>{aiSelection.slice(0, 75)}</span><button onClick={() => setAiSelection('')}><X size={12} /></button></div>}<textarea value={question} onChange={e => setQuestion(e.target.value)} placeholder="围绕这篇论文提问…" rows="3" /><footer><small>基于本文 · 可核对原文</small><button disabled={aiBusy || !question.trim()} onClick={() => ask()} title="预览问题"><Send size={16} /></button></footer></div></>}
      </div><footer className="reader-side-footer"><ShieldCheck size={12} /> 笔记自动保存在本机</footer></aside>}
    </div>
    {figureEdit&&<FigureRegionEditor pid={p.id} figure={figureEdit} onClose={()=>setFigureEdit(null)} onSaved={async()=>{setFigureEdit(null);await loadFigures();setTab('figures');setSide(true);notify('图表区域已保存');}}/>}
    {figureView && <FigureViewer figure={figureView} index={figures.findIndex(f=>f.page===figureView.page&&JSON.stringify(f.rect)===JSON.stringify(figureView.rect))} total={figures.length} onNavigate={index=>setFigureView(figures[index])} src={cropURL(p.id,figureView.page,figureView.rect)+'&scale=3'} onClose={closeFigure} onPin={figure => {setPin(figure);setSide(true);}} onLocate={figure => go(figure.page,figure.rect[1])}/>}
    {noteModal && <FloatingEditor title={noteModal.id ? '编辑笔记' : '新建阅读笔记'} onClose={() => setNoteModal(null)}><div className="note-compose-tabs">{!noteModal.id && !['text','drawing'].includes(kind) && <select value={kind} onChange={e => setKind(e.target.value)}>{Object.entries(kindNames).filter(([k]) => !['highlight','drawing','text'].includes(k)).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}{!noteModal.quote&&!noteModal.rects?.length&&!noteModal.segments?.length&&!noteModal.geometry?.type?<label className="free-note-page">第 <input aria-label="自由笔记页码" type="number" min={1} max={p.pages} value={noteModal.page||page} onChange={e=>setNoteModal({...noteModal,page:Number(e.target.value)||1})}/> 页</label>:<span>第 {noteModal.page||page} 页{noteModal.segments?.length>1?` · ${noteModal.segments.length} 段`:''}</span>}<button className="btn small" onClick={() => setPreviewNote(!previewNote)}>{previewNote ? '继续编辑' : '预览'}</button></div>{noteModal.quote && <blockquote className="compose-quote">{noteModal.quote}</blockquote>}{kind === 'screenshot' && noteModal.rects?.[0] && <img className="compose-crop" src={cropURL(p.id, noteModal.page, noteModal.rects[0])} alt="所选截图" />}{previewNote ? <div className="note-preview"><Markdown text={content} /></div> : <textarea className="note-editor" value={content} onChange={e => setContent(e.target.value)} placeholder="写下你的观察与思考… 支持 Markdown 和 $LaTeX$ 公式" rows="8" autoFocus />}<label className="btn small insert-local-image"><Image size={13}/>插入本地图片<input className="hidden" type="file" accept="image/png,image/jpeg,image/webp" onChange={addImage}/></label><label className="field">笔记标签<input value={noteTags} onChange={e => setNoteTags(e.target.value)} placeholder="例如：方法, 关键结论" /></label><footer><small>原文位置会随笔记保存</small><button className="btn primary" disabled={savingNote || (!content.trim() && !noteModal.quote && !noteModal.rects?.length)} onClick={saveNote}>{savingNote ? <LoaderCircle className="spin" size={16} /> : <Check size={16} />} 保存笔记</button></footer></FloatingEditor>}
    {referenceView&&<ReferencePopup items={referenceView} onClose={()=>setReferenceView(null)} onLocate={locateReference} onOpenLocal={openLocalReference} notify={notify}/>}
    {help&&<Modal title="阅读快捷键" onClose={()=>setHelp(false)}><dl className="shortcut-list"><dt>Page Up / Down、← / →</dt><dd>上一页 / 下一页</dd><dt>Home / End</dt><dd>文档首尾</dd><dt>Ctrl / Cmd + 追加选区</dt><dd>选择多个片段，可跨页</dd><dt>Ctrl / Cmd + Z</dt><dd>撤销最近的笔记或标注操作</dd><dt>Ctrl / Cmd + Shift + Z</dt><dd>重做；输入框使用文字编辑器原生撤销</dd><dt>Alt / Option + R</dt><dd>截图框选</dd><dt>双击 PDF 空白 / 笔记空白</dt><dd>在当前页写自由笔记</dd><dt>Esc</dt><dd>关闭浮窗 / 退出绘制</dd></dl></Modal>}
    {selectionAction==='translate'&&selection&&isLongSelection(selection.quote)&&dismissedTranslation!==selection.key&&!cropMode&&!drawTool&&!panMode&&!requestPreview&&!noteModal&&!referenceView&&!figureView&&<SelectionTranslation key={selection.key} paperId={p.id} selection={selection} containerRef={readerRef} onClose={()=>setDismissedTranslation(selection.key)} onSave={saveSelectionTranslation} onChangeAction={changeSelectionAction} onComplete={loadTranslations}/>}
    {requestPreview?.mode==='dictionary'?<DictionaryPopover preview={requestPreview} paperId={p.id} anchor={requestPreview.anchor} onClose={()=>setRequestPreview(null)} onSave={saveVocabulary} onComplete={loadTranslations} onRenew={async()=>({...requestPreview,...await api('/translation/preview',json(requestPreview.queryBody))})}/>:requestPreview&&<UserRequestPreview preview={requestPreview} onSend={()=>runPreview(requestPreview)} onClose={()=>setRequestPreview(null)} busy={aiBusy}/>}

  </div>;
}

createRoot(document.getElementById('root')).render(<App />);
