"""Reading time: seconds of active reading per paper and local day, and the 30-day statistics."""
import math
import time

from backend.shared.errors import InvalidInput



def add_seconds(ctx, pid, body):
    """Add one reported interval (0–30 s) to today's reading time of the paper."""
    ctx.paper(pid)
    seconds = body.get('seconds', 0)
    if type(seconds) not in (int, float) or not math.isfinite(seconds) or not 0 <= seconds <= 30:
        raise InvalidInput('阅读时间无效')
    with ctx.connect() as c:
        c.execute('INSERT INTO reading_activity VALUES(?,?,?) ON CONFLICT(paper_id,day) DO UPDATE SET seconds=seconds+excluded.seconds', (pid, time.strftime('%Y-%m-%d'), seconds))
    return {'ok': True}


def statistics(ctx):
    with ctx.connect() as c:
        return {'days': [dict(r) for r in c.execute('SELECT day,sum(seconds) seconds,count(DISTINCT paper_id) papers FROM reading_activity GROUP BY day ORDER BY day DESC LIMIT 30')], 'seconds': c.execute('SELECT coalesce(sum(seconds),0) FROM reading_activity').fetchone()[0]}
