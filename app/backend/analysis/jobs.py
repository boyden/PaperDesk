"""Scheduler for full-PDF analysis outside the API process (architecture 06, D3–D5).

The API process stays the only Uvicorn process. One analysis process (see
`backend.analysis.worker`) runs one task at a time; this scheduler orders the queue,
shares work between tabs, enforces time limits, restarts the process after a
crash or timeout and publishes complete results to the persistent cache.
"""
import hashlib
import importlib.util
import multiprocessing
import threading
import time

from backend.analysis import worker
from backend.analysis.cache import AnalysisCache

# Lower number runs first. A user's explicit click outranks the reader's own request.
PRIORITY = {'explicit': 0, 'reading': 1}
TOTAL_TIMEOUT = 120.0
PAGE_TIMEOUT = 30.0
STOP_GRACE = 2.0
STARTUP_TIMEOUT = 60.0


def rules_version(*modules):
    """Cache stamp of an analysis: a fingerprint of the source files its results come from.

    Nobody names or bumps a version by hand: any change to these files makes the old cache entries stop
    matching, so each paper is analysed again once when next opened."""
    digest = hashlib.sha256()
    for name in modules:
        digest.update(open(importlib.util.find_spec(name).origin, 'rb').read())
    return digest.hexdigest()[:16]


class Job:
    def __init__(self, key, task, path, priority):
        self.key, self.task, self.path = key, task, str(path)
        self.priority, self.requested = priority, time.monotonic()
        self.status, self.done, self.total = 'queued', 0, 0
        self.error, self.retryable = '', True
        self.discard = False  # Set when the paper was deleted while this job ran.

    def state(self):
        if self.status == 'failed':
            return {'status': 'failed', 'retryable': self.retryable, 'error': self.error}
        return {'status': self.status, 'done': self.done, 'total': self.total}


class AnalysisService:
    """`tasks` maps a kind to (module, function, rules version, options); see rules_version."""

    def __init__(self, cache_path, tasks, engine, total_timeout=TOTAL_TIMEOUT, page_timeout=PAGE_TIMEOUT):
        self.cache = AnalysisCache(cache_path)
        self.tasks, self.engine = tasks, engine
        self.total_timeout, self.page_timeout = total_timeout, page_timeout
        self.condition = threading.Condition()
        self.jobs = {}
        self.thread = self.process = self.conn = None
        self.closed = False
        self.context = multiprocessing.get_context('spawn')

    def key(self, kind, sha256):
        module, function, algorithm, options = self.tasks[kind]
        return (sha256, kind, algorithm, self.engine, options)

    # ---- API process side -------------------------------------------------

    def request(self, kind, sha256, path, priority='reading'):
        """Return {'status': 'complete', 'result': ...} or the job state; never computes in the caller."""
        key = self.key(kind, sha256)
        result = self.cache.get(key)
        if result is not None:
            return {'status': 'complete', 'result': result}
        with self.condition:
            job = self.jobs.get(key)
            if job is None:
                # The dispatcher writes the cache before dropping a finished job.
                result = self.cache.get(key)
                if result is not None:
                    return {'status': 'complete', 'result': result}
                job = self.jobs[key] = Job(key, self.tasks[kind], path, priority)
            elif job.status == 'failed':
                if priority != 'explicit':
                    return job.state()
                # An explicit request retries a failed analysis.
                job.status, job.done, job.total, job.error = 'queued', 0, 0, ''
                job.priority = priority
            elif PRIORITY[priority] < PRIORITY[job.priority]:
                job.priority = priority
            job.requested = time.monotonic()
            job.path = str(path)
            self._start()
            self.condition.notify_all()
            return job.state()

    def forget(self, sha256):
        with self.condition:
            for key in [k for k in self.jobs if k[0] == sha256]:
                self.jobs.pop(key).discard = True
        self.cache.forget(sha256)

    def start(self):
        with self.condition:
            self._start()

    def _start(self):
        if self.closed:
            raise RuntimeError('analysis service closed')
        if self.thread is None:
            self.thread = threading.Thread(target=self._dispatch, daemon=True, name='paperdesk-analysis-dispatch')
            self.thread.start()

    def close(self):
        with self.condition:
            self.closed = True
            self.condition.notify_all()
        self._stop_process()
        if self.thread is not None:
            self.thread.join(timeout=5)

    # ---- dispatcher thread ------------------------------------------------

    def _next(self):
        with self.condition:
            while not self.closed:
                queued = [job for job in self.jobs.values() if job.status == 'queued']
                if queued:
                    # Highest priority first; within a level, the most recently requested paper.
                    job = min(queued, key=lambda j: (PRIORITY[j.priority], -j.requested))
                    job.status, job.done, job.total = 'running', 0, 0
                    return job
                self.condition.wait()
        return None

    def _dispatch(self):
        # Pre-start the analysis process so the first task does not wait for its imports.
        try:
            self._ensure_process()
        except (EOFError, OSError, ValueError):
            self._stop_process()
        while True:
            job = self._next()
            if job is None:
                self._stop_process()  # Closed, possibly while the process was still starting.
                return
            try:
                outcome = self._run(job)
            except Exception as error:  # Keep the dispatcher alive whatever one job does.
                outcome = ('failed', True, '分析结果无法保存：' + type(error).__name__)
            with self.condition:
                if self.jobs.get(job.key) is not job:
                    continue  # Forgotten while running.
                if outcome[0] == 'result':
                    del self.jobs[job.key]
                else:
                    job.status, job.retryable, job.error = 'failed', outcome[1], outcome[2]

    def _ensure_process(self):
        if self.process is not None and self.process.is_alive():
            return
        self._stop_process()
        parent, child = self.context.Pipe()
        process = self.context.Process(target=worker.main, args=(child,), daemon=True, name='paperdesk-analysis')
        process.start()
        child.close()
        self.process, self.conn = process, parent
        if not parent.poll(STARTUP_TIMEOUT) or parent.recv() != ('ready',):
            raise OSError('analysis process did not start')

    def _stop_process(self):
        process, conn = self.process, self.conn
        self.process = self.conn = None
        if process is not None:
            if process.is_alive():
                process.kill()
            process.join(timeout=STOP_GRACE)
        if conn is not None:
            conn.close()

    def _run(self, job):
        """Run one job; returns ('result',) or ('failed', retryable, message)."""
        try:
            self._ensure_process()
            module, function, _, _ = job.task
            self.conn.send((module, function, job.path))
            started = last = time.monotonic()
            while True:
                now = time.monotonic()
                wait = min(started + self.total_timeout, last + self.page_timeout) - now
                if wait <= 0 or not self.conn.poll(wait):
                    self._stop_process()
                    limit = self.total_timeout if now - started >= self.total_timeout else self.page_timeout
                    return ('failed', True, '分析超时（超过 %d 秒），可稍后重试' % limit)
                message = self.conn.recv()
                if message[0] == 'progress':
                    last = time.monotonic()
                    with self.condition:
                        job.done, job.total = message[1], message[2]
                    continue
                if message[0] == 'error':
                    return ('failed', False, 'PDF 分析失败：' + message[1])
                digest, result = message[1], message[2]
                if digest != job.key[0]:
                    return ('failed', True, 'PDF 文件已变化，请重新打开后重试')
                if not isinstance(result, (list, dict)):
                    return ('failed', False, 'PDF 分析结果格式无效')
                with self.condition:
                    if not job.discard:
                        self.cache.put(job.key, result)
                return ('result',)
        except (EOFError, OSError, ValueError):
            self._stop_process()
            if self.closed:
                return ('failed', True, '服务正在关闭')
            return ('failed', True, '分析进程意外退出，可稍后重试')

