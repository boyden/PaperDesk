"""Library use cases behind the web routes that are more than one record call: the library view, the 7-day note
metric, folder creation and edits, and bulk updates (ADR-07 D9: routes only parse, call one function, wrap).

Each function keeps the connection and write-lock placement the route had: reads take a connection only, writes
take `ctx.lock` and one connection (one transaction)."""
import time
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from backend.shared.errors import InvalidInput, Unavailable
from backend.library import folders as library_folders
from backend.library import readpaper_sources
from backend.library import sidebar_order
from backend.library.records import bulk_update, library_rows
from backend.notes import service as notes


def library_view(ctx):
    """Papers with folder memberships, the folder tree, the organized-note count and the sidebar orders, in one read."""
    with ctx.connect() as c:
        papers = library_rows(c)
        library_folders.memberships(c, papers)
        folders = library_folders.ordered(c)
        note_count = notes.organized_count(c)
        order = sidebar_order.orders(c)
    return {'papers': papers, 'folders': folders, 'note_count': note_count, 'sidebar_order': order}


def value_metrics(ctx, tz):
    """Organized notes created in the 7 calendar days ending today in time zone `tz`."""
    try:
        now = datetime.fromtimestamp(time.time(), ZoneInfo(tz))
    except (ZoneInfoNotFoundError, ValueError):
        raise InvalidInput('时区无效')
    start = datetime.combine(now.date() - timedelta(days=6), datetime.min.time(), tzinfo=now.tzinfo).timestamp()
    def imported(c):
        try:
            return readpaper_sources.imported_native_ids(c)
        except (ValueError, TypeError):
            raise Unavailable('ReadPaper 来源记录无法确认，暂不能计算笔记概况；请查看迁移记录并重试')
    with ctx.connect() as c:
        # Provenance and the recent-note count are read in one snapshot.
        recent = notes.recent_organized_count(c, start, now.timestamp(), imported)
    return dict(new_notes_7d=recent, timezone=tz, period_start=start)


def create_folder(ctx, body):
    with ctx.connect() as c:
        return library_folders.create(c, body)


def update_folder(ctx, fid, body):
    with ctx.lock, ctx.connect() as c:
        library_folders.update(c, fid, body)


def bulk(ctx, body):
    """One bulk status/folder/tag update of up to 10,000 papers; returns {'updated': count}."""
    ids = body.get('ids', [])
    if not isinstance(ids, list) or len(ids) > 10000 or not ids or not all(isinstance(i, str) for i in ids):
        raise InvalidInput('请选择文献')
    ids = list(dict.fromkeys(ids))
    values = body.get('values', {})
    if set(values) - {'status', 'folder_ids', 'add_tags'}:
        raise InvalidInput('不支持此批量操作')
    with ctx.lock, ctx.connect() as c:
        bulk_update(c, ids, values)
    return {'updated': len(ids)}
