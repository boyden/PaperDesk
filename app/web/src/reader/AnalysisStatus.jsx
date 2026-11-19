import {tr} from '../shared/i18n';
import React from 'react';

// Architecture 06 D4: queued/running progress from the analysis process, or a failure the reader may retry.
export function analysisStatusText(state) {
  if (state?.status === 'queued') return tr(" · 排队中");
  if (state?.status === 'running' && state.total) return tr` · 已分析 ${state.done}/${state.total} 页`;
  return '';
}

export function AnalysisStatus({state, running, loading = false, onRetry}) {
  if (state?.status === 'failed') {
    return <div className="ai-working" role="alert"><span>{state.error}</span>{state.retryable && <button className="btn small" onClick={onRetry}>{tr("重试")}</button>}</div>;
  }
  if (!state && !loading) return null;
  return <p className="ai-working" role="status">{running}{analysisStatusText(state)}</p>;
}
