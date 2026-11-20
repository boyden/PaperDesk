"""Persistent cache of automatic PDF analysis results (architecture 06, D5).

A separate SQLite file next to the library. It holds only reproducible automatic
results, so it may be deleted at any time and is never part of a backup. Manual
figure corrections stay in the main library (`figure_regions`).
"""
import hashlib
import json
import sqlite3
import threading
import time
import zlib
from pathlib import Path

LIMIT_BYTES = 256 * 1024 * 1024
QUARANTINE_ROWS = 20
TOUCH_SECONDS = 60
SCHEMA_VERSION = 1


class AnalysisCache:
    def __init__(self, path, limit=LIMIT_BYTES):
        self.path = Path(path)
        self.limit = limit
        self.lock = threading.Lock()
        self.ready = False

    def _open(self):
        c = sqlite3.connect(self.path, timeout=30)
        c.execute('PRAGMA journal_mode=WAL')
        return c

    def _initialize(self):
        if self.ready:
            return
        try:
            self._create()
        except sqlite3.DatabaseError:
            self._isolate_file()
            self._create()
        self.ready = True

    def _create(self):
        with self._open() as c:
            version = c.execute('PRAGMA user_version').fetchone()[0]
            if version not in (0, SCHEMA_VERSION):
                raise sqlite3.DatabaseError('unknown analysis cache schema')
            c.executescript('''
            CREATE TABLE IF NOT EXISTS results(
              sha256 TEXT NOT NULL, kind TEXT NOT NULL, algorithm TEXT NOT NULL, engine TEXT NOT NULL,
              options TEXT NOT NULL, payload BLOB NOT NULL, checksum TEXT NOT NULL, bytes INTEGER NOT NULL,
              created REAL NOT NULL, accessed REAL NOT NULL,
              PRIMARY KEY(sha256, kind, algorithm, engine, options));
            CREATE INDEX IF NOT EXISTS results_accessed ON results(accessed);
            CREATE TABLE IF NOT EXISTS quarantine(
              sha256 TEXT, kind TEXT, algorithm TEXT, engine TEXT, options TEXT,
              payload BLOB, checksum TEXT, reason TEXT, at REAL);
            ''')
            c.execute('PRAGMA user_version=%d' % SCHEMA_VERSION)
        c.close()

    def _isolate_file(self):
        # An unreadable cache file is moved aside (never deleted) and rebuilt empty.
        stamp = time.strftime('%Y%m%d-%H%M%S')
        for suffix in ('', '-wal', '-shm'):
            source = Path(str(self.path) + suffix)
            if source.exists():
                source.replace(Path(str(self.path) + '.corrupt-' + stamp + suffix))
        self.ready = False

    def _guard(self, action):
        with self.lock:
            self._initialize()
            try:
                return action()
            except sqlite3.DatabaseError:
                self._isolate_file()
                self._initialize()
                return action()

    def get(self, key):
        """Return the verified payload for `key`, or None. Damaged rows are quarantined."""
        def read():
            c = self._open()
            try:
                row = c.execute('SELECT payload,checksum,accessed FROM results WHERE sha256=? AND kind=? AND algorithm=? AND engine=? AND options=?', key).fetchone()
                if row is None:
                    return None
                blob, checksum, accessed = row
                try:
                    raw = zlib.decompress(blob)
                    if hashlib.sha256(raw).hexdigest() != checksum:
                        raise ValueError('checksum mismatch')
                    payload = json.loads(raw)
                except (zlib.error, ValueError, TypeError) as error:
                    with c:
                        self._quarantine(c, key, blob, checksum, str(error)[:200])
                    return None
                now = time.time()
                if now - accessed > TOUCH_SECONDS:
                    with c:
                        c.execute('UPDATE results SET accessed=? WHERE sha256=? AND kind=? AND algorithm=? AND engine=? AND options=?', (now, *key))
                return payload
            finally:
                c.close()
        return self._guard(read)

    def put(self, key, payload):
        raw = json.dumps(payload, ensure_ascii=False, separators=(',', ':')).encode()
        blob = zlib.compress(raw, 6)
        checksum = hashlib.sha256(raw).hexdigest()

        def write():
            c = self._open()
            try:
                now = time.time()
                # One transaction: the result appears complete or not at all.
                with c:
                    c.execute('INSERT OR REPLACE INTO results VALUES(?,?,?,?,?,?,?,?,?,?)',
                              (*key, blob, checksum, len(blob), now, now))
                    total = c.execute('SELECT COALESCE(SUM(bytes),0) FROM results').fetchone()[0]
                    # Least recently read first; the result just written is never evicted.
                    older = c.execute('SELECT rowid,bytes FROM results WHERE NOT (sha256=? AND kind=? AND algorithm=? AND engine=? AND options=?) ORDER BY accessed', key).fetchall()
                    for rowid, size in older:
                        if total <= self.limit:
                            break
                        c.execute('DELETE FROM results WHERE rowid=?', (rowid,))
                        total -= size
            finally:
                c.close()
        self._guard(write)

    def forget(self, sha256):
        """Remove every automatic result of one PDF (the paper and its file were deleted)."""
        def remove():
            c = self._open()
            try:
                with c:
                    c.execute('DELETE FROM results WHERE sha256=?', (sha256,))
                    c.execute('DELETE FROM quarantine WHERE sha256=?', (sha256,))
            finally:
                c.close()
        self._guard(remove)

    def _quarantine(self, c, key, blob, checksum, reason):
        c.execute('INSERT INTO quarantine VALUES(?,?,?,?,?,?,?,?,?)', (*key, blob, checksum, reason, time.time()))
        c.execute('DELETE FROM results WHERE sha256=? AND kind=? AND algorithm=? AND engine=? AND options=?', key)
        c.execute('DELETE FROM quarantine WHERE rowid NOT IN (SELECT rowid FROM quarantine ORDER BY at DESC LIMIT ?)', (QUARANTINE_ROWS,))
