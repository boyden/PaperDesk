import {tr} from '../shared/i18n';
import React, {forwardRef, useEffect, useImperativeHandle, useRef, useState} from 'react';
import {GlobalWorkerOptions} from 'pdfjs-dist/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/build/pdf.worker.mjs?url';
import {PdfViewerController} from './PdfViewerController';
import {installReadingActivity} from './ReadingActivity.js';
import 'pdfjs-dist/web/pdf_viewer.css';
import './viewer-host.css';

GlobalWorkerOptions.workerSrc = workerUrl;

/** React owns these containers; PDF.js exclusively owns their page descendants. */
export const PdfViewerHost = forwardRef(function PdfViewerHost({pid, initialPage = 1, initialOffset = 0, zoom = 100, zoomMode = zoom === 100 ? 'fit' : 'manual', rotation = 0,
  onController, onReady, onPage, onError, onReadingActivity, onZoom, className = ''}, ref) {
  const container = useRef(null), viewerElement = useRef(null), controller = useRef(null);
  const callbacks = useRef({}), latestRotation = useRef(rotation);
  latestRotation.current = rotation;
  const [progress,setProgress]=useState(null),[slow,setSlow]=useState(false);
  callbacks.current = {onZoom, onController, onReady, onPage, onError, onReadingActivity};
  const [error, setError] = useState(''), [loading, setLoading] = useState(true), [attempt, setAttempt] = useState(0);
  useImperativeHandle(ref, () => ({get controller() { return controller.current; },
    jumpTo: (...args) => controller.current?.jumpTo(...args), position: () => controller.current?.position() || null,
    focus: () => controller.current?.focus(), panBy: dx => controller.current?.panBy(dx)}), []);
  useEffect(() => {
    setError(''); setLoading(true);setProgress(null);setSlow(false);
    const slowTimer=setTimeout(()=>setSlow(true),15000);
    let instance;
    try { instance = new PdfViewerController({container: container.current, viewerElement: viewerElement.current, zoom, zoomMode, rotation: latestRotation.current,
      onProgress: setProgress, onZoom: value => callbacks.current.onZoom?.(value),
      onReady: doc => { clearTimeout(slowTimer);setLoading(false); callbacks.current.onReady?.(doc); },
      onPage: page => callbacks.current.onPage?.(page),
      onReadingActivity: activity => callbacks.current.onReadingActivity?.(activity),
      onError: reason => { clearTimeout(slowTimer);setLoading(false); setError(reason?.message || String(reason)); callbacks.current.onError?.(reason); }}); } catch (reason) {
      clearTimeout(slowTimer);setLoading(false); setError(reason?.message || String(reason)); callbacks.current.onError?.(reason); return;
    }
    controller.current = instance;
    const removeReadingActivity = installReadingActivity(container.current, type => instance.readingActivity(type));
    callbacks.current.onController?.(instance);
    instance.load(pid, {page: initialPage, fraction: initialOffset});
    return () => { removeReadingActivity();clearTimeout(slowTimer);controller.current = null; callbacks.current.onController?.(null); void instance.dispose(); };
  }, [pid, attempt]);
  // A gesture already applied its zoom and reported it; skip the echo of the same value.
  useEffect(() => {
    const instance=controller.current;
    if(instance&&(instance.zoom!==zoom||instance.zoomMode!==zoomMode))instance.setZoom(zoom,{mode:zoomMode});
  }, [zoom,zoomMode]);
  // PD-RDR-004: the reader's temporary view rotation; a reopened controller starts from the same in-memory value.
  useEffect(() => { controller.current?.setRotation(rotation); }, [rotation]);
  return <div className={`paperdesk-viewer-host ${className}`} data-viewer-engine="pdfjs-viewer">
    <div ref={container} className="paperdesk-viewer-scroll pdf-scroll" tabIndex={0} aria-label={tr("PDF 连续阅读区")}>
      <div ref={viewerElement} className="pdfViewer" />
    </div>
    {loading && <div className="paperdesk-viewer-status" role="status">{progress?.stage==='pages'?tr('正在准备页面…'):tr("正在打开文档…")}{progress?.total>0&&<span> {Math.min(100,Math.round(progress.loaded/progress.total*100))}%</span>}{slow&&<p>{tr('加载较慢，可以重新打开 PDF。')}<button className="btn small" onClick={()=>setAttempt(value=>value+1)}>{tr('重新打开 PDF')}</button></p>}</div>}
    {error && <div className="paperdesk-viewer-status" role="alert">{tr("PDF 打开失败：")}{error==='PDF loading timed out. Please reopen it.'?tr('PDF 加载超时，请重新打开。'):error==='Unlock this PDF locally before importing it.'?tr('请先在本机解锁此 PDF，再导入。'):error}<button className="btn small" onClick={() => setAttempt(value => value + 1)}>{tr("重新打开 PDF")}</button></div>}
  </div>;
});
