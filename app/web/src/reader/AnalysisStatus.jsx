import {tr} from '../shared/i18n';
import React from 'react';
import {apiErrorMessage} from '../shared/apiErrorMessage';

// Architecture 06 D4: queued/running progress from the analysis process, or a failure the reader may retry.
export function analysisStatusText(state) {
  if (state?.status === 'queued') return tr(" · 排队中");
  if (state?.status === 'running' && state.total) return tr` · 已分析 ${state.done}/${state.total} 页`;
  return '';
}

export function AnalysisStatus({state, running, loading = false, hasContent = false, hidden = false, onRetry}) {
  if(hidden)return null;
  if (state?.status === 'failed') {
    return <div className="ai-working" role="alert"><span>{apiErrorMessage(state.error)}</span>{state.retryable && <button className="btn small" disabled={!!state.retrying} aria-busy={state.retrying||undefined} onClick={onRetry}>{tr("重试")}</button>}</div>;
  }
  if (hasContent || !state && !loading) return null;
  return <p className="ai-working" role="status">{running}{analysisStatusText(state)}</p>;
}

// D1 (PD-FIG-002 / PD-REF-001): a figure or citation click waiting for analysis. The reader keeps
// its position; the result appears only if this click is still current. A failure offers a retry.
export function analysisWaitText({kind, context, status, error}) {
  const label = context?.type === 'figure' ? `${context.table ? 'Table' : 'Fig.'} ${context.label}` : context?.label || '';
  if (status === 'failed') return kind === 'figures' ? tr`图表分析失败，暂时无法打开 ${label}：${apiErrorMessage(error)}` : tr`参考文献分析失败，暂时无法显示 ${label}：${apiErrorMessage(error)}`;
  return kind === 'figures' ? tr`正在准备图表 ${label}，可继续阅读` : tr`正在识别参考文献 ${label}，可继续阅读`;
}

export function AnalysisWaitHint({state, onCancel, onRetry}) {
  const failed = state.status === 'failed';
  return <div className="crop-hint analysis-wait-hint" role={failed ? 'alert' : 'status'}>
    <span>{analysisWaitText(state)}</span>
    {failed && state.retryable && <button onClick={onRetry}>{tr("重试")}</button>}
    <button onClick={onCancel}>{failed ? tr("关闭") : tr("取消")}</button>
  </div>;
}
