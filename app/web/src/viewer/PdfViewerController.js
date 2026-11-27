import {getDocument, AnnotationMode, AnnotationEditorType} from 'pdfjs-dist/build/pdf.mjs';
import {PDFViewer, EventBus, PDFLinkService, PDFFindController, DownloadManager, LinkTarget} from 'pdfjs-dist/web/pdf_viewer.mjs';
import {pageContentBounds, pageNumberToIndex, pageIndexToNumber, normalizeViewRotation, storedPointToView, viewPointToStored, viewFractionForJump} from './CoordinateAdapter.js';
import {adaptDocumentTextLayers} from './TextLayerAdapter.js';
import {wheelZoomKind, gestureZoomStep, anchoredScroll, roundZoom} from './GestureZoom.js';
import {largestVisiblePage} from './visiblePage.js';

// Wheel zoom over these controls keeps the browser default.
const GESTURE_IGNORE = 'input,textarea,select,[role="dialog"],[role="menu"],[contenteditable="true"]';

const clamp = (value, min, max) => Math.max(min, Math.min(max, Number(value) || 0));

/** Owns one official PDF.js viewer. All business-facing page numbers are 1-based. */
export class PdfViewerController {
  constructor({container, viewerElement, zoom = 100, zoomMode = zoom === 100 ? 'fit' : 'manual', rotation = 0, onPage, onReady, onError, onProgress, onReadingActivity, onZoom, loadTimeout = 60000, dependencies = {}}) {
    const api = {PDFViewer, EventBus, PDFLinkService, PDFFindController, DownloadManager, getDocument, ...dependencies};
    this.container = container;
    this.viewerElement = viewerElement;
    this.onPage = onPage;
    this.onReady = onReady;
    this.onError = onError;
    this.onProgress = onProgress;
    this.onReadingActivity = onReadingActivity;
    this.onZoom = onZoom;
    this.loadTimeout = loadTimeout;
    this.zoom = roundZoom(clamp(zoom, 25, 400));
    this.zoomMode = zoomMode === 'fit' ? 'fit' : 'manual';
    this.manualBaseScale = null;
    // Temporary whole-view rotation (PD-RDR-004): memory only, never written to the PDF or reading progress.
    this.rotation = normalizeViewRotation(rotation);
    this.rotationAnchor = null;
    this.resizeAnchor = null;
    container.dataset.viewRotation = String(this.rotation);
    this.ready = false;
    this.gesture = null;
    this.gestureSteps = null;
    this.gestureFrame = null;
    this.disposed = false;
    this.generation = 0;
    this.loadingTask = null;
    this.taskDestructions = new WeakMap();
    this.loadAbort = null;
    this.pdfDocument = null;
    this.abort = new AbortController();
    this.eventBus = new api.EventBus();
    this.linkService = new api.PDFLinkService({eventBus: this.eventBus, externalLinkTarget: LinkTarget.BLANK,
      externalLinkRel: 'noopener noreferrer nofollow', ignoreDestinationZoom: true});
    this.findController = new api.PDFFindController({linkService: this.linkService, eventBus: this.eventBus});
    this.viewer = new api.PDFViewer({container, viewer: viewerElement, eventBus: this.eventBus,
      linkService: this.linkService, findController: this.findController, downloadManager: new api.DownloadManager(),
      textLayerMode: 1, annotationMode: AnnotationMode.ENABLE_FORMS,
      annotationEditorMode: AnnotationEditorType.DISABLE, enableSelectionRendering: false,
      imageResourcesPath: '/pdfjs/images/', enableAutoLinking: true,
      maxCanvasPixels: 24000000, maxCanvasDim: 6000, enableDetailCanvas: true,
      minDurationToUpdateCanvas: 100, abortSignal: this.abort.signal});
    this.linkService.setViewer(this.viewer);
    this.getDocument = api.getDocument;
    this.scrollFrame = null;
    this.resizeFrame = null;
    this.scrollListener = () => this.schedulePosition();
    container.addEventListener('scroll', this.scrollListener, {passive: true, signal: this.abort.signal});
    // Non-passive on purpose: preventDefault stops Chrome's whole-page zoom, but only
    // for wheel events inside this scroll area.
    container.addEventListener('wheel', event => this.onWheel(event), {passive: false, signal: this.abort.signal});
    this.lastWidth = container.clientWidth;
    this.resizeObserver = new ResizeObserver(() => {
      const width = container.clientWidth;
      if (width === this.lastWidth) return;
      this.preserveResizePosition();
      this.lastWidth = width;
      cancelAnimationFrame(this.resizeFrame);
      if (!width) return;
      this.resizeFrame = requestAnimationFrame(() => { if (this.ready) this.setZoom(this.zoom, {resize:true}); });
    });
    this.resizeObserver.observe(container);
    this.on('updatefindcontrolstate',event=>{
      if(event.state===3)this.clearSearchFlash?.();
      else if(event.state===0||event.state===2)queueMicrotask(()=>this.flashSearchResult());
    });
    this.on('textlayerrendered',event=>{if(event.pageNumber===this.findController.selected?.pageIdx+1)queueMicrotask(()=>this.flashSearchResult());});
  }

  on(event, callback) {
    if (this.disposed) return () => {};
    this.eventBus.on(event, callback, {signal: this.abort.signal});
    return () => this.eventBus.off(event, callback);
  }

  getPageView(pageNumber) { return this.viewer.getPageView(pageNumberToIndex(Math.max(1, Math.round(pageNumber) || 1))); }

  async load(pid, {page = 1, fraction = 0} = {}) {
    if (this.disposed) return;
    this.clearSearchNavigation?.();
    this.clearSearchFlash?.();
    const generation = ++this.generation;
    this.loadAbort?.abort();
    const loadAbort = this.loadAbort = new AbortController();
    const cancelled = new Promise(resolve => loadAbort.signal.addEventListener('abort', () => resolve(null), {once: true}));
    this.ready = false;
    this.resizeAnchor = null;
    this.manualBaseScale = null;
    this.gesture = null;
    this.gestureSteps = null;
    this.pendingPosition = {page, fraction};
    const previous = this.loadingTask;
    this.loadingTask = null;
    this.viewer.setDocument(null);
    this.linkService.setDocument(null);
    this.pdfDocument = null;
    if (previous) await this.destroyTask(previous);
    if (this.disposed || generation !== this.generation) return;
    let task, deadline;
    const timeout = new Promise((_, reject) => { deadline = setTimeout(() => reject(new Error('PDF loading timed out. Please reopen it.')), this.loadTimeout); });
    const wait = promise => Promise.race([promise, cancelled, timeout]);
    const progress = value => { if (this.isCurrent(generation)) this.onProgress?.(value); };
    try {
      progress({stage:'downloading'});
      task = this.loadingTask = this.getDocument({url: `/api/papers/${encodeURIComponent(pid)}/pdf`,
      cMapUrl: '/pdfjs/cmaps/', cMapPacked: true, standardFontDataUrl: '/pdfjs/standard_fonts/',
      wasmUrl: '/pdfjs/wasm/', isEvalSupported: false, useWasm: false, disableWorkerRendering: true,
      fontExtraProperties: true});
      task.onProgress = ({loaded,total}) => progress({stage:'downloading',loaded,total});
      task.onPassword = () => { if (this.isCurrent(generation)) this.onError?.(new Error('Unlock this PDF locally before importing it.')); loadAbort.abort(); };
      const doc = await wait(task.promise);
      if (!doc || !this.isCurrent(generation)) { await this.destroyTask(task); return; }
      progress({stage:'pages'});
      adaptDocumentTextLayers(doc);
      this.pdfDocument = doc;
      const initialized = new Promise(resolve => this.eventBus.on('pagesinit', resolve, {once: true, signal: loadAbort.signal}));
      this.linkService.setDocument(doc);
      this.viewer.setDocument(doc);
      await wait(Promise.race([initialized, this.viewer.pagesPromise]));
      if (!this.isCurrent(generation)) return;
      if (this.rotation) this.viewer.pagesRotation = this.rotation;
      this.applyZoom();
      // All placeholder sizes must be resolved before restoring an offset. A
      // late change in an earlier page's height must not move the saved anchor.
      // First-page reading must not wait for every page in a long PDF. Saved
      // offsets on later pages still wait for page sizes before restoration.
      if (this.pendingPosition.page > 1) await wait(this.viewer.pagesPromise);
      if (!this.isCurrent(generation)) return;
      const target = this.pendingPosition;
      await wait(this.ensurePage(target.page));
      if (!this.isCurrent(generation)) return;
      this.viewer.currentPageNumber = clamp(Math.round(target.page) || 1, 1, doc.numPages);
      this.applyZoom(undefined, {rebase: true});
      this.scrollToPosition(target);
      await wait(new Promise(resolve => requestAnimationFrame(resolve)));
      if (!this.isCurrent(generation)) return;
      this.scrollToPosition(target);
      this.ready = true;
      this.pendingPosition = null;
      this.onReady?.(doc);
      this.eventBus.dispatch('paperdeskready', {source: this, document: doc});
      this.schedulePosition();
    } catch (error) {
      if (this.isCurrent(generation)) {
        this.onError?.(error);
        this.viewer.setDocument(null);
        this.linkService.setDocument(null);
        this.pdfDocument = null;
        if (this.loadingTask === task) this.loadingTask = null;
      }
      await this.destroyTask(task);
    } finally { clearTimeout(deadline); loadAbort.abort(); }
  }

  destroyTask(task) {
    if (!task) return Promise.resolve();
    let destruction = this.taskDestructions.get(task);
    if (!destruction) {
      destruction = Promise.resolve().then(() => task.destroy()).catch(() => {});
      this.taskDestructions.set(task, destruction);
    }
    return destruction;
  }

  isCurrent(generation) { return !this.disposed && generation === this.generation; }

  async ensurePage(page) {
    const number = clamp(Math.round(page) || 1, 1, this.pdfDocument?.numPages || 1);
    const view = this.getPageView(number), doc = this.pdfDocument;
    if (view && !view.pdfPage && doc) {
      const pdfPage = await doc.getPage(number);
      if (doc === this.pdfDocument && !this.disposed && !view.pdfPage) view.setPdfPage(pdfPage);
    }
    return number;
  }

  applyZoom(page = this.viewer.currentPageNumber, {rebase = false} = {}) {
    if (!this.pdfDocument || !this.viewer.pagesCount || !this.container.clientWidth) return;
    // Fit mode follows the current page and viewport. Manual mode stores its fit-width
    // reference at the explicit zoom, so opening or resizing sidebars only changes the viewport.
    this.viewer.currentPageNumber = clamp(Math.round(page) || 1, 1, this.viewer.pagesCount);
    if (this.zoomMode === 'fit') {
      this.viewer.currentScaleValue = 'page-width';
    } else {
      if (rebase || !(this.manualBaseScale > 0)) {
        this.viewer.currentScaleValue = 'page-width';
        this.manualBaseScale = this.viewer.currentScale;
      }
      // A numeric scale also takes PDF.js itself out of automatic page-width following.
      this.viewer.currentScale = this.manualBaseScale * this.zoom / 100;
    }
  }

  // Keep the reading point before a side-panel resize. At very small widths the document can become shorter than
  // the viewport and the browser clamps scrollTop; that temporary clamped point must not become the next anchor.
  preserveResizePosition() {
    if (!this.resizeAnchor) this.resizeAnchor = this.position();
  }

  setZoom(zoom, {resize = false, mode = resize ? this.zoomMode : 'manual'} = {}) {
    const previousMode = this.zoomMode;
    const next = mode === 'fit' ? 100 : roundZoom(clamp(zoom, 25, 400));
    // Manual input, buttons and fit width start the next gesture from a clean step count.
    if (next !== this.zoom) this.gestureSteps = null;
    this.zoom = next;
    this.zoomMode = mode === 'fit' ? 'fit' : 'manual';
    if (!this.ready) return;
    const anchor = this.resizeAnchor || this.position();
    if (!resize) this.resizeAnchor = null;
    this.ready = false;
    this.applyZoom(anchor?.page, {rebase: !resize && previousMode === 'fit'});
    if (anchor) this.scrollToPosition(anchor);
    this.ready = true;
    this.schedulePosition();
  }

  fitWidth() { this.setZoom(100, {mode: 'fit'}); }

  // One reader-wide turn on top of each page's own /Rotate. Fit width refits to the turned page, the zoom
  // percentage stays, and the current page keeps the same content point at the view centre. Turning again
  // without scrolling reuses that point, so four turns land where the reader started (fit width may rescale when the
  // current page's size differs from the page the view was last fitted to, as for any zoom change).
  setRotation(rotation) {
    const next = normalizeViewRotation(rotation);
    if (next === this.rotation) return;
    this.resizeAnchor = null;
    const kept = this.rotationAnchor, scrolled = !kept || kept.top !== this.container.scrollTop || kept.left !== this.container.scrollLeft;
    const anchor = this.ready ? (scrolled ? this.centerAnchor() : kept.anchor) : null;
    this.rotation = next;
    this.container.dataset.viewRotation = String(next);
    this.rotationAnchor = null;
    if (!this.ready) return;
    this.ready = false;
    this.viewer.pagesRotation = next;
    this.applyZoom(anchor?.page, {rebase: true});
    if (anchor) this.centerOn(anchor);
    this.viewer.update();
    this.ready = true;
    if (anchor) this.rotationAnchor = {anchor, top: this.container.scrollTop, left: this.container.scrollLeft};
    this.schedulePosition();
  }

  // The stored point of the current page that sits at the view centre (clamped onto that page).
  centerAnchor() {
    const position = this.position();
    if (!position) return null;
    const bounds = pageContentBounds(this.getPageView(position.page).div), root = this.container.getBoundingClientRect();
    const view = [clamp((root.left + root.width / 2 - bounds.left) / Math.max(1, bounds.width), 0, 1),
      clamp((root.top + root.height / 2 - bounds.top) / Math.max(1, bounds.height), 0, 1)];
    return {page: position.page, point: viewPointToStored(view, this.rotation)};
  }

  centerOn({page, point}) {
    const view = this.getPageView(page);
    if (!view) return;
    this.viewer.scrollPageIntoView({pageNumber: page});
    const [x, y] = storedPointToView(point, this.rotation), bounds = pageContentBounds(view.div), root = this.container.getBoundingClientRect();
    // Never let the page top pass below the reading line: the page number must not change with a turn.
    const pageAtLine = this.container.scrollTop + bounds.top - root.top - 24;
    this.container.scrollTop = Math.max(0, pageAtLine, this.container.scrollTop + bounds.top - root.top + y * bounds.height - root.height / 2);
    // A page that fits across is centred whole; a wider one keeps the anchor point in the middle.
    const across = bounds.width <= this.container.clientWidth ? .5 : x;
    this.container.scrollLeft = Math.max(0, this.container.scrollLeft + bounds.left - root.left + across * bounds.width - root.width / 2);
  }

  onWheel(event) {
    if (this.disposed || !wheelZoomKind(event) || event.target?.closest?.(GESTURE_IGNORE)) return;
    event.preventDefault();
    if (!this.ready) return;
    // Small pinch deltas accumulate into 10-point steps; scale updates coalesce per animation frame.
    const base = this.gesture?.zoom ?? this.zoom;
    const {zoom, state} = gestureZoomStep(base, event, this.gestureSteps, performance.now());
    this.gestureSteps = state;
    this.gesture = {zoom, x: event.clientX, y: event.clientY};
    if (!this.gestureFrame) this.gestureFrame = requestAnimationFrame(() => { this.gestureFrame = null; this.flushGesture(); });
  }

  flushGesture() {
    const gesture = this.gesture;
    this.gesture = null;
    if (!gesture || !this.ready || this.disposed || gesture.zoom === this.zoom) return;
    this.zoomAt(gesture.zoom, gesture.x, gesture.y);
    this.onZoom?.(this.zoom);
  }

  // Same scale path as setZoom, but the pointer's content point stays put. Not reading activity.
  zoomAt(zoom, clientX, clientY) {
    this.resizeAnchor = null;
    const box = this.container.getBoundingClientRect();
    const x = Number.isFinite(clientX) ? clientX - box.left : box.width / 2, y = Number.isFinite(clientY) ? clientY - box.top : box.height / 2;
    const oldScale = this.viewer.currentScale, left = this.container.scrollLeft, top = this.container.scrollTop;
    const previousMode = this.zoomMode;
    this.zoom = roundZoom(clamp(zoom, 25, 400));
    this.zoomMode = 'manual';
    this.ready = false;
    this.applyZoom(undefined, {rebase: previousMode === 'fit'});
    const ratio = this.viewer.currentScale / oldScale;
    this.container.scrollLeft = anchoredScroll(left, x, ratio, this.container.scrollWidth - this.container.clientWidth);
    this.container.scrollTop = anchoredScroll(top, y, ratio, this.container.scrollHeight - this.container.clientHeight);
    this.viewer.update();
    this.ready = true;
    this.schedulePosition();
  }

  // `fraction` (and optional `x`) are stored page coordinates; the view rotation decides where they are on screen.
  scrollToPosition({page, fraction = 0, x}) {
    const number = clamp(Math.round(page) || 1, 1, this.viewer.pagesCount || 1);
    const view = this.getPageView(number);
    if (!view) return;
    this.viewer.scrollPageIntoView({pageNumber: number});
    const bounds = pageContentBounds(view.div), root = this.container.getBoundingClientRect();
    const onScreen = viewFractionForJump({fraction: clamp(fraction, 0, .999), x}, this.rotation);
    const top = this.container.scrollTop + bounds.top - root.top + clamp(onScreen, 0, .999) * bounds.height - 24;
    this.container.scrollTop = Math.max(0, top);
    this.viewer.update();
  }

  async jumpTo(page, fraction = 0, x) {
    if (!this.ready) { this.pendingPosition = {page, fraction, x}; return; }
    this.resizeAnchor = null;
    const generation = this.generation;
    const number = await this.ensurePage(page);
    if (!this.isCurrent(generation)) return;
    this.ready = false;
    this.applyZoom(number);
    this.scrollToPosition({page: number, fraction, x});
    this.ready = true;
    this.schedulePosition();
  }

  position() {
    if (!this.ready || this.disposed || !this.viewer.pagesCount) return null;
    if (this.resizeAnchor) return this.resizeAnchor;
    const root = this.container.getBoundingClientRect();
    const y = root.top + 24;
    let low = 0, high = this.viewer.pagesCount - 1;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (this.viewer.getPageView(mid).div.getBoundingClientRect().top <= y) low = mid;
      else high = mid - 1;
    }
    const bounds = pageContentBounds(this.viewer.getPageView(low).div);
    const fraction = clamp((y - bounds.top) / Math.max(1, bounds.height), 0, .999);
    if (!this.rotation) return {page: pageIndexToNumber(low), fraction};
    // Rotated: report the stored point at the reading line (view centre horizontally), so saved progress and
    // zoom anchors stay in the PDF's own orientation.
    const across = Number.isFinite(bounds.left) && bounds.width > 0 ? clamp((root.left + root.width / 2 - bounds.left) / bounds.width, 0, 1) : .5;
    const [x, stored] = viewPointToStored([across, fraction], this.rotation);
    return {page: pageIndexToNumber(low), fraction: clamp(stored, 0, .999), x: clamp(x, 0, 1)};
  }

  visiblePage() {
    if (!this.ready || this.disposed || !this.viewer.pagesCount) return null;
    const root = this.container.getBoundingClientRect();
    const viewport = {left: root.left + (this.container.clientLeft || 0), top: root.top + (this.container.clientTop || 0),
      width: this.container.clientWidth ?? root.width, height: this.container.clientHeight ?? root.height};
    // PDF.js lays page placeholders out vertically even before their canvas renders. Skip pages above the view
    // with binary search, then measure only intersecting page surfaces (mixed sizes and rotations included).
    let low = 0, high = this.viewer.pagesCount;
    while (low < high) {
      const mid = Math.floor((low + high) / 2), rect = this.viewer.getPageView(mid).div.getBoundingClientRect();
      if (rect.top + rect.height <= viewport.top) low = mid + 1;
      else high = mid;
    }
    const candidates = [];
    for (let index = low; index < this.viewer.pagesCount; index++) {
      const div = this.viewer.getPageView(index).div;
      if (div.getBoundingClientRect().top >= viewport.top + viewport.height) break;
      candidates.push({page: pageIndexToNumber(index), bounds: pageContentBounds(div)});
    }
    const scrollHeight = this.container.scrollHeight, scrollTop = this.container.scrollTop;
    const atBottom = Number.isFinite(scrollHeight) && Number.isFinite(scrollTop) && scrollHeight - viewport.height - scrollTop <= 1;
    return largestVisiblePage(viewport, candidates, {lastPage: this.viewer.pagesCount, atBottom});
  }

  // This method is deliberately absent from scroll/render/zoom/restore paths.
  // Native intent arrives before the default scroll; consumers sample position
  // after it settles rather than persisting this pre-movement snapshot.
  readingActivity(type) {
    if (!['scroll', 'navigate', 'selection', 'annotation', 'resume'].includes(type)) return false;
    this.resizeAnchor = null;
    const position = this.position();
    if (!position) return false;
    this.onReadingActivity?.({type, ...position});
    return true;
  }

  schedulePosition() {
    cancelAnimationFrame(this.scrollFrame);
    this.scrollFrame = requestAnimationFrame(() => {
      const position = this.position();
      if (!position) return;
      const visiblePage = this.resizeAnchor?.page ?? this.visiblePage();
      if (visiblePage !== null) this.onPage?.(visiblePage);
      this.eventBus.dispatch('paperdeskposition', {source: this, ...position});
    });
  }

  search(query, options = {}) {
    this.clearSearchNavigation?.();
    this.clearSearchFlash?.();
    this.searchState = {query: String(query || ''), caseSensitive: false, entireWord: false,
      highlightAll: true, findPrevious: false, matchDiacritics: false, ...options};
    this.eventBus.dispatch('find', {source: this, type: '', ...this.searchState});
  }

  findAgain(previous = false) {
    this.clearSearchNavigation?.();
    if (!this.searchState?.query) return;
    this.eventBus.dispatch('find', {source: this, ...this.searchState, type: 'again', findPrevious: previous});
  }

  searchSnapshot() {
    return {pageMatches: this.findController.pageMatches || [], pageMatchesLength: this.findController.pageMatchesLength || [],
      selected: this.findController.selected, query: this.searchState?.query || ''};
  }

  flashSearchResult(){
    this.clearSearchFlash?.();
    if(this.disposed||!this.searchState?.query)return;
    const page=this.findController.selected?.pageIdx+1;
    if(!Number.isSafeInteger(page)||page<1)return;
    const elements=[...(this.getPageView(page)?.div.querySelectorAll?.('.textLayer .highlight.selected')||[])];
    if(!elements.length)return;
    for(const element of elements)element.classList.add('paperdesk-search-flash');
    const clear=()=>{clearTimeout(timer);for(const element of elements)element.classList.remove('paperdesk-search-flash');if(this.clearSearchFlash===clear)this.clearSearchFlash=null;};
    const timer=setTimeout(clear,2000);this.clearSearchFlash=clear;
  }

  goToSearchResult(result) {
    this.clearSearchNavigation?.();
    const page=result?.page,matchIndex=result?.matchIndex,generation=this.generation,query=this.searchState?.query;
    if(!this.ready||!query||!Number.isSafeInteger(page)||!Number.isSafeInteger(matchIndex)||matchIndex<0||
      !this.findController.pageMatches?.[page-1]?.some((_,index)=>index===matchIndex))return Promise.resolve(false);
    // PDF.js exposes match arrays and selected through public getters, but no
    // arbitrary select method. Advance its own find cursor; never edit private
    // offsets or manufacture another selected/highlight layer.
    return new Promise(resolve=>{
      let finished=false,steps=0;
      const finish=value=>{if(finished)return;finished=true;clearTimeout(timeout);off();if(this.clearSearchNavigation===cancel)this.clearSearchNavigation=null;resolve(value);};
      const cancel=()=>finish(false);
      const step=()=>{
        if(finished)return;
        if(!this.isCurrent(generation)||!this.ready||this.searchState?.query!==query){finish(false);return;}
        const pageMatches=this.findController.pageMatches||[];
        const matches=pageMatches.flatMap((items,pageIdx)=>(items||[]).map((_,matchIdx)=>({pageIdx,matchIdx})));
        const target=matches.findIndex(item=>item.pageIdx===page-1&&item.matchIdx===matchIndex);
        const selected=this.findController.selected,current=matches.findIndex(item=>item.pageIdx===selected?.pageIdx&&item.matchIdx===selected?.matchIdx);
        if(target<0||steps>matches.length+1){finish(false);return;}
        if(current===target){this.getPageView(page)?.div.querySelector('.textLayer .highlight.selected')?.scrollIntoView({block:'center'});this.flashSearchResult();finish(true);return;}
        // Until every page has official results, a cyclic shortcut could enter
        // not-yet-indexed pages. Stay in document order during that interval.
        const complete=!!this.pdfDocument?.numPages&&Array.from({length:this.pdfDocument.numPages},(_,index)=>Array.isArray(pageMatches[index])).every(Boolean);
        const previous=current>=0&&(complete?(current-target+matches.length)%matches.length<(target-current+matches.length)%matches.length:target<current);
        steps++;
        this.eventBus.dispatch('find',{source:this,...this.searchState,type:'again',findPrevious:previous});
      };
      const off=this.on('updatefindcontrolstate',event=>{if(event.state!==3&&event.rawQuery===query)queueMicrotask(step);});
      const timeout=setTimeout(cancel,5000);
      this.clearSearchNavigation=cancel;
      step();
    });
  }

  focus() { this.container.focus({preventScroll: true}); }
  panBy(dx) { if (Number.isFinite(dx)) this.container.scrollBy({left: dx, behavior: 'smooth'}); }

  async dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.ready = false;
    ++this.generation;
    this.loadAbort?.abort();
    this.clearSearchNavigation?.();
    this.clearSearchFlash?.();
    cancelAnimationFrame(this.scrollFrame);
    cancelAnimationFrame(this.resizeFrame);
    cancelAnimationFrame(this.gestureFrame);
    this.gesture = null;
    this.gestureSteps = null;
    this.resizeObserver.disconnect();
    // PDFViewer has no public destroy(). setDocument(null) cancels rendering,
    // clears pages and document listeners; abortSignal removes lifetime listeners
    // and its ResizeObserver in the pinned 6.5.438 implementation.
    this.viewer.setDocument(null);
    this.linkService.setDocument(null);
    this.findController.setDocument(null);
    this.abort.abort();
    this.viewer.renderingQueue.onIdle = null;
    this.pdfDocument = null;
    const task = this.loadingTask;
    this.loadingTask = null;
    await Promise.allSettled([this.destroyTask(task), this.viewer.l10n?.destroy?.()]);
  }
}
