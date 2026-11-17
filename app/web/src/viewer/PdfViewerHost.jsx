import React, {forwardRef, useEffect, useImperativeHandle, useRef, useState} from 'react';
import {GlobalWorkerOptions} from 'pdfjs-dist/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/build/pdf.worker.mjs?url';
import {PdfViewerController} from './PdfViewerController';
import 'pdfjs-dist/web/pdf_viewer.css';
import './viewer-host.css';

GlobalWorkerOptions.workerSrc = workerUrl;

/** React owns these containers; PDF.js exclusively owns their page descendants. */
export const PdfViewerHost = forwardRef(function PdfViewerHost({pid, initialPage = 1, initialOffset = 0, zoom = 100,
  onController, onReady, onPage, onError, className = ''}, ref) {
  const container = useRef(null), viewerElement = useRef(null), controller = useRef(null);
  const callbacks = useRef({});
  callbacks.current = {onController, onReady, onPage, onError};
  const [error, setError] = useState(''), [loading, setLoading] = useState(true), [attempt, setAttempt] = useState(0);
  useImperativeHandle(ref, () => ({get controller() { return controller.current; },
    jumpTo: (...args) => controller.current?.jumpTo(...args), position: () => controller.current?.position() || null,
    focus: () => controller.current?.focus(), panBy: dx => controller.current?.panBy(dx)}), []);
  useEffect(() => {
    setError(''); setLoading(true);
    let instance;
    try { instance = new PdfViewerController({container: container.current, viewerElement: viewerElement.current, zoom,
      onReady: doc => { setLoading(false); callbacks.current.onReady?.(doc); },
      onPage: page => callbacks.current.onPage?.(page),
      onError: reason => { setLoading(false); setError(reason?.message || String(reason)); callbacks.current.onError?.(reason); }}); } catch (reason) {
      setLoading(false); setError(reason?.message || String(reason)); callbacks.current.onError?.(reason); return;
    }
    controller.current = instance;
    callbacks.current.onController?.(instance);
    instance.load(pid, {page: initialPage, fraction: initialOffset});
    return () => { controller.current = null; callbacks.current.onController?.(null); void instance.dispose(); };
  }, [pid, attempt]);
  useEffect(() => { controller.current?.setZoom(zoom); }, [zoom]);
  return <div className={`paperdesk-viewer-host ${className}`} data-viewer-engine="pdfjs-viewer">
    <div ref={container} className="paperdesk-viewer-scroll pdf-scroll" tabIndex={0} aria-label="PDF 连续阅读区">
      <div ref={viewerElement} className="pdfViewer" />
    </div>
    {loading && <div className="paperdesk-viewer-status" role="status">正在打开文档…</div>}
    {error && <div className="paperdesk-viewer-status" role="alert">PDF 打开失败：{error}<button className="btn small" onClick={() => setAttempt(value => value + 1)}>重新打开 PDF</button></div>}
  </div>;
});
