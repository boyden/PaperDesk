"""Bounded MCP receipts and their content copies; no business-domain writes."""
import json
import time
from backend.storage import retention
from backend.shared import request_identity
SECONDS = retention.SECONDS


def operation_expired(c, row, now):
    if row['status'] in ('task', 'command'):
        table = 'mcp_tasks' if row['status'] == 'task' else 'mcp_reader_commands'
        ended = c.execute('SELECT finished_at FROM ' + table + ' WHERE operation_id=?', (row['operation_id'],)).fetchone()
        return ended is None or ended['finished_at'] is not None and ended['finished_at'] + SECONDS <= now
    return row['expires'] <= now


def migrate(c):
    for row in c.execute('SELECT connection_id,request_id FROM mcp_operations').fetchall():
        key = request_identity.upgrade(row['request_id'])
        if key != row['request_id']:
            c.execute('UPDATE mcp_operations SET request_id=? WHERE connection_id=? AND request_id=?', (key, row['connection_id'], row['request_id']))
    c.execute('UPDATE mcp_artifacts SET expires=created+? WHERE expires!=created+?', (SECONDS, SECONDS))


def sweep(c, ctx, now):
    return {'artifacts': expire_artifacts(c, ctx, now), 'operations': _operations(c, now)}


def _operations(c, now):
    # Retention starts at terminal time. Active operations, including uncertain executions,
    # remain addressable until settled; a read never settles or extends them here.
    ended = '''SELECT o.operation_id FROM mcp_operations o
        LEFT JOIN mcp_tasks t ON t.operation_id=o.operation_id
        LEFT JOIN mcp_reader_commands r ON r.operation_id=o.operation_id
        WHERE (o.status IN ('succeeded','expired') AND o.expires<=?)
        OR (o.status='task' AND t.finished_at IS NOT NULL AND t.finished_at<=?)
        OR (o.status='command' AND r.finished_at IS NOT NULL AND r.finished_at<=?)'''
    ids = [r[0] for r in c.execute(ended, (now, now - SECONDS, now - SECONDS))]
    for op in ids:
        c.execute('DELETE FROM mcp_translation_bindings WHERE operation_id=?', (op,))
        c.execute('DELETE FROM mcp_reader_commands WHERE operation_id=?', (op,))
        c.execute('DELETE FROM mcp_tasks WHERE operation_id=?', (op,))
        c.execute('DELETE FROM mcp_operations WHERE operation_id=?', (op,))
    return len(ids)


def expire_artifacts(c, ctx, now):
    count = 0
    for row in c.execute('SELECT artifact_id FROM mcp_artifacts WHERE created<=?', (now - SECONDS,)).fetchall():
        retention.remove(ctx, 'mcp-exports/' + row['artifact_id'])
        c.execute('DELETE FROM mcp_artifacts WHERE artifact_id=?', (row['artifact_id'],))
        count += 1
    return count


def without_paper(value, pid):
    if isinstance(value, list):
        return [item for child in value if (item := without_paper(child, pid)) is not None]
    if not isinstance(value, dict):
        return value
    if value.get('paper_id') == pid or value.get('pid') == pid or isinstance(value.get('paper'), dict) and value['paper'].get('id') == pid:
        return None
    cleaned = {}
    for key, child in value.items():
        if key == 'paper_ids' and isinstance(child, list):
            cleaned[key] = [item for item in child if item != pid]
        else:
            item = without_paper(child, pid)
            if item is not None:
                cleaned[key] = item
    return cleaned


def delete_paper(ctx, c, pid):
    """Remove content copies, retaining only bounded request outcomes until their original expiry."""
    for row in c.execute('SELECT artifact_id,operation_id,scope_json FROM mcp_artifacts').fetchall():
        if pid in json.loads(row['scope_json']).get('paper_ids', []):
            retention.queue_delete(c, 'mcp-exports/' + row['artifact_id'])
            c.execute('DELETE FROM mcp_artifacts WHERE artifact_id=?', (row['artifact_id'],))
            c.execute("UPDATE mcp_tasks SET result_json=? WHERE operation_id=?", (json.dumps({'deleted': True}), row['operation_id']))
    owned = {r[0] for r in c.execute('SELECT operation_id FROM mcp_translation_bindings WHERE paper_id=? UNION SELECT operation_id FROM mcp_reader_commands WHERE paper_id=?', (pid, pid))}
    for op in owned:
        ended = c.execute('SELECT finished_at FROM mcp_tasks WHERE operation_id=? UNION ALL SELECT finished_at FROM mcp_reader_commands WHERE operation_id=?', (op,op)).fetchall()
        finished = next((r[0] for r in ended if r[0] is not None), None)
        deadline = (time.time() if finished is None else finished) + SECONDS
        c.execute('DELETE FROM mcp_translation_bindings WHERE operation_id=?', (op,))
        c.execute('DELETE FROM mcp_reader_commands WHERE operation_id=?', (op,))
        c.execute('DELETE FROM mcp_tasks WHERE operation_id=?', (op,))
        c.execute("UPDATE mcp_operations SET status='succeeded',result_json=?,expires=? WHERE operation_id=?",
                  (json.dumps({'deleted': True}), deadline, op))
    for table, update in [('mcp_operations', 'UPDATE mcp_operations SET result_json=? WHERE operation_id=?'),
                          ('mcp_tasks', 'UPDATE mcp_tasks SET result_json=? WHERE operation_id=?')]:
        for row in c.execute('SELECT operation_id,result_json FROM ' + table + ' WHERE result_json IS NOT NULL').fetchall():
            raw = json.loads(row['result_json'])
            clean = without_paper(raw, pid)
            if clean != raw:
                c.execute(update, (json.dumps({'deleted': True} if clean is None else clean, ensure_ascii=False), row['operation_id']))
