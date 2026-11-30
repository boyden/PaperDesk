"""One local retention clock; domains keep their data and task execution responsibilities.

No mtime-based deletion, renewable deadlines, permanent deletion lists, or scan of
user export locations. Unknown historical files are preserved for migration review.
"""
import json
import math
import shutil
import threading
import time
from pathlib import Path

SECONDS = 30 * 24 * 3600
SCHEMA = '''CREATE TABLE IF NOT EXISTS retention_files(
    path TEXT PRIMARY KEY, kind TEXT NOT NULL, generated REAL NOT NULL,
    verified REAL, owners_json TEXT NOT NULL DEFAULT '[]')'''


def register(ctx, path, kind, *, generated=None, verified=None, owners=()):
    path = Path(path).absolute()
    relative = path.relative_to(ctx.data).as_posix()
    with ctx.connect() as c:
        c.execute(SCHEMA)
        c.execute('INSERT OR IGNORE INTO retention_files VALUES(?,?,?,?,?)',
                  (relative, kind, time.time() if generated is None else generated, verified, json.dumps(list(owners))))


def verified(ctx, path, now=None):
    with ctx.connect() as c:
        c.execute('UPDATE retention_files SET verified=COALESCE(verified,?) WHERE path=?',
                  (time.time() if now is None else now, Path(path).relative_to(ctx.data).as_posix()))


def remove(ctx, relative):
    """Only app-owned paths; a symlink, including any ancestor, is never followed."""
    path = ctx.data / relative
    if Path(relative).is_absolute() or '..' in Path(relative).parts:
        raise ValueError('unsafe managed path')
    for ancestor in path.parents:
        if ancestor == ctx.data:
            break
        if ancestor.is_symlink():
            raise ValueError('unsafe managed parent')
    if path.is_symlink() or path.is_file():
        path.unlink()
    elif path.exists():
        shutil.rmtree(path)


def migrate(ctx):
    """Register only files with a reliable existing completion/generation time."""
    with ctx.connect() as c:
        c.execute(SCHEMA)
        # These upgrades recorded applied only after content/count verification.
        for row in c.execute('SELECT applied,report FROM schema_upgrades').fetchall() if c.execute("SELECT 1 FROM sqlite_master WHERE name='schema_upgrades'").fetchone() else []:
            report = json.loads(row['report'])
            path = report.get('recovery_point')
            if path and (ctx.data / path).is_file():
                c.execute('INSERT OR IGNORE INTO retention_files VALUES(?,?,?,?,?)', (path, 'migration', row['applied'], row['applied'], '[]'))

def queue_delete(c, relative):
    c.execute(SCHEMA)
    c.execute('INSERT OR REPLACE INTO retention_files VALUES(?,?,?,?,?)', (relative, 'deleted_content', time.time(), None, '[]'))


def sweep_files(c, ctx, now):
    count = 0
    for row in c.execute("SELECT * FROM retention_files WHERE kind='deleted_content' OR (verified IS NOT NULL AND verified<=?)", (now - SECONDS,)).fetchall():
        remove(ctx, row['path'])
        c.execute('DELETE FROM retention_files WHERE path=?', (row['path'],))
        count += 1
    return count


def sweep(ctx, now=None):
    return ctx.sweep_retention(time.time() if now is None else now)


class Worker:
    def __init__(self, ctx, interval=60, clock=time.time):
        self.ctx, self.interval, self.clock = ctx, interval, clock
        self.stop = threading.Event()
        self.thread = None
        self.error = None

    def start(self):
        try:
            sweep(self.ctx, self.clock())
        except Exception as error:
            self.error = type(error).__name__
        def run():
            while not self.stop.wait(self.interval):
                try:
                    sweep(self.ctx, self.clock())
                    self.error = None
                except Exception as error:
                    # No paper text, credentials or private paths in a background log.
                    self.error = type(error).__name__
        self.thread = threading.Thread(target=run, name='paperdesk-retention', daemon=True)
        self.thread.start()

    def close(self):
        self.stop.set()
        if self.thread:
            self.thread.join(timeout=5)


