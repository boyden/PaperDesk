#!/usr/bin/env python3
"""Apply an explicitly authorized reading-position correction plan.

Dry-run by default (read-only connection). With --apply it locks the database
(BEGIN IMMEDIATE), checks integrity, takes an SQLite online backup, re-checks
every target against the plan's recorded before-values, updates only reading
position fields in that single transaction and verifies that nothing else in
the database changed before committing. Targets that already hold the planned
values are reported as already_corrected, so a repeated run is a no-op. A paper
with a real local reading save (pdf:*) or any drift from the recorded values is
skipped, never overwritten. A successful apply also writes a revert plan that
restores the exact before-values through this same tool.
"""
import argparse
import hashlib
import json
import math
from pathlib import Path
import sqlite3
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from backend.reading.rules import position_evidence, valid_position
from backend.reading.service import source_records

POSITION_FIELDS = ('page', 'read_offset', 'reading_progress', 'last_read_at',
                   'read_position_known', 'read_position_evidence')
GUARD_FIELDS = POSITION_FIELDS + ('status', 'pages')


class PlanError(ValueError):
    pass


def load_plan(path):
    plan = json.loads(path.read_text(encoding='utf-8'))
    targets = plan.get('targets')
    if not isinstance(targets, list) or not targets:
        raise PlanError('plan.targets must be a non-empty list')
    ids = [t.get('paper_id') for t in targets]
    if any(not isinstance(i, str) or not i for i in ids) or len(set(ids)) != len(ids):
        raise PlanError('paper_id values must be unique non-empty strings')
    for target in targets:
        before, after = target.get('before'), {**plan.get('after', {}), **target.get('after', {})}
        if not isinstance(before, dict) or not set(POSITION_FIELDS) <= set(before) <= set(GUARD_FIELDS):
            raise PlanError(f'{target["paper_id"]}: before must record every position field and only guard fields')
        if not after or not set(after) <= set(POSITION_FIELDS):
            raise PlanError(f'{target["paper_id"]}: after may only contain reading position fields')
        for value in list(before.values()) + list(after.values()):
            if isinstance(value, bool) or isinstance(value, float) and not math.isfinite(value):
                raise PlanError(f'{target["paper_id"]}: invalid value {value!r}')
        target['resolved_after'] = after
    return plan


def same(current, expected):
    if current is None or expected is None or isinstance(current, str) or isinstance(expected, str):
        return current == expected and type(current) is type(expected)
    return float(current) == float(expected)


def _encode(value):
    if isinstance(value, bytes):
        return {'blob': value.hex()}
    return value


def table_digest(c, table, where='', params=(), exclude=()):
    columns = [r[1] for r in c.execute(f'PRAGMA table_info("{table}")') if r[1] not in exclude]
    selected = ','.join(f'"{name}"' for name in columns)
    try:
        rows = c.execute(f'SELECT {selected} FROM "{table}" {where} ORDER BY rowid', params)
    except sqlite3.OperationalError:
        rows = c.execute(f'SELECT {selected} FROM "{table}" {where} ORDER BY ' + selected, params)
    digest, count = hashlib.sha256(json.dumps(columns).encode()), 0
    for row in rows:
        digest.update(json.dumps([_encode(v) for v in row], ensure_ascii=False).encode() + b'\n')
        count += 1
    return {'rows': count, 'sha256': digest.hexdigest()}


def database_digest(c, target_ids=()):
    tables = [r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")]
    schema = hashlib.sha256(json.dumps([tuple(r) for r in c.execute(
        'SELECT type,name,tbl_name,sql FROM sqlite_master ORDER BY type,name')]).encode()).hexdigest()
    marks = ','.join('?' * len(target_ids))
    return {
        'schema_sha256': schema,
        'tables': {t: table_digest(c, t) for t in tables},
        'papers_without_position_fields': table_digest(c, 'papers', exclude=POSITION_FIELDS),
        'papers_outside_targets': table_digest(c, 'papers', f'WHERE id NOT IN ({marks})' if target_ids else '', tuple(target_ids)),
    }


def evaluate(c, plan, target):
    row = c.execute('SELECT * FROM papers WHERE id=?', (target['paper_id'],)).fetchone()
    item = {'paper_id': target['paper_id'], 'short_id': target.get('short_id'),
            'planned_before': target['before'], 'planned_after': target['resolved_after']}
    if row is None:
        return {**item, 'status': 'skipped', 'reason': 'paper_missing'}
    paper = dict(row)
    current = {k: paper.get(k) for k in GUARD_FIELDS}
    item['current'] = current
    after = target['resolved_after']
    if all(same(current[k], v) for k, v in after.items()):
        return {**item, 'status': 'already_corrected'}
    if str(current['read_position_evidence'] or '').startswith('pdf:'):
        return {**item, 'status': 'skipped', 'reason': 'local_reading_evidence'}
    drift = sorted(k for k, v in target['before'].items() if not same(current[k], v))
    if drift:
        return {**item, 'status': 'skipped', 'reason': 'before_mismatch', 'fields': drift}
    required = plan.get('require_assessment')
    if required:
        records, error = source_records(c, paper['id'])
        assessment = position_evidence(paper, records, error)['evidence']
        item['assessment'] = assessment
        if assessment != required:
            return {**item, 'status': 'skipped', 'reason': 'assessment_mismatch'}
    if not valid_position({**paper, **after}):
        return {**item, 'status': 'skipped', 'reason': 'invalid_after_position'}
    return {**item, 'status': 'ready'}


def revert_plan(plan, applied):
    targets = []
    for item in applied:
        after = item['planned_after']
        guard = {**{k: item['current'][k] for k in GUARD_FIELDS if k not in POSITION_FIELDS}, **{
            k: (after[k] if k in after else item['current'][k]) for k in POSITION_FIELDS}}
        targets.append({'paper_id': item['paper_id'], 'short_id': item['short_id'], 'before': guard,
                        'after': {k: item['current'][k] for k in after}})
    return {'plan_id': f'revert-{plan.get("plan_id", "plan")}',
            'description': 'Restores the exact position values recorded before the original apply.',
            'targets': targets}


def file_sha256(path):
    digest = hashlib.sha256()
    with path.open('rb') as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b''):
            digest.update(chunk)
    return digest.hexdigest()


def run(database, plan_path, report_path, backup_path=None, apply=False):
    plan = load_plan(plan_path)
    report = {'plan_id': plan.get('plan_id'), 'plan': str(plan_path), 'database': str(database),
              'mode': 'apply' if apply else 'dry_run', 'started_at': time.time(), 'applied': 0}
    if not apply:
        with sqlite3.connect(database.as_uri() + '?mode=ro', uri=True) as c:
            c.row_factory = sqlite3.Row
            c.execute('BEGIN')
            before = c.total_changes
            report['integrity_check'] = c.execute('PRAGMA integrity_check').fetchone()[0]
            items = [evaluate(c, plan, t) for t in plan['targets']]
            for item in items:
                if item['status'] == 'ready':
                    item['status'] = 'would_apply'
            report['digest'] = database_digest(c)
            report['connection_changes'] = c.total_changes - before
        report['items'] = items
        return report

    c = sqlite3.connect(database, timeout=30, isolation_level=None)
    c.row_factory = sqlite3.Row
    try:
        c.execute('BEGIN IMMEDIATE')
        report['integrity_check_before'] = c.execute('PRAGMA integrity_check').fetchone()[0]
        if report['integrity_check_before'] != 'ok':
            raise RuntimeError('integrity_check failed before apply; nothing written')
        items = [evaluate(c, plan, t) for t in plan['targets']]
        ready = [i for i in items if i['status'] == 'ready']
        if not ready:
            c.execute('ROLLBACK')
            report.update(items=items, backup=None, note='no target needs a write; no backup taken')
            return report
        ids = [i['paper_id'] for i in ready]
        before_digest = database_digest(c, ids)
        # The writer's RESERVED lock blocks every other writer, while a separate
        # reader may still copy the unchanged pages (a connection cannot back
        # itself up while it holds the write transaction).
        try:
            reader = sqlite3.connect(database.as_uri() + '?mode=ro', uri=True, timeout=30)
            copy = sqlite3.connect(backup_path)
            try:
                reader.backup(copy)
            finally:
                reader.close()
            backup_check = copy.execute('PRAGMA integrity_check').fetchone()[0]
            backup_digest = database_digest(copy, ids)
            copy.close()
        except BaseException:
            Path(backup_path).unlink(missing_ok=True)
            raise
        if backup_check != 'ok' or backup_digest != before_digest:
            raise RuntimeError('backup verification failed; nothing written')
        report['backup'] = {'path': str(backup_path), 'sha256': file_sha256(backup_path),
                            'integrity_check': backup_check, 'matches_pre_apply_digest': True}
        for item in ready:
            after = item['planned_after']
            assigns = ','.join(f'{k}=?' for k in after)
            guards = ' AND '.join(f'{k} IS ?' for k in GUARD_FIELDS)
            changed = c.execute(f'UPDATE papers SET {assigns} WHERE id=? AND {guards}',
                                (*after.values(), item['paper_id'], *(item['current'][k] for k in GUARD_FIELDS))).rowcount
            if changed != 1:
                raise RuntimeError(f'{item["paper_id"]}: guarded update touched {changed} rows')
        after_digest = database_digest(c, ids)
        unchanged_tables = {t for t in before_digest['tables'] if t != 'papers'}
        checks = {
            'schema_unchanged': after_digest['schema_sha256'] == before_digest['schema_sha256'],
            'other_tables_unchanged': all(after_digest['tables'][t] == before_digest['tables'][t] for t in unchanged_tables)
                                      and set(after_digest['tables']) == set(before_digest['tables']),
            'papers_count_unchanged': after_digest['tables']['papers']['rows'] == before_digest['tables']['papers']['rows'],
            'non_position_fields_unchanged': after_digest['papers_without_position_fields'] == before_digest['papers_without_position_fields'],
            'non_target_papers_unchanged': after_digest['papers_outside_targets'] == before_digest['papers_outside_targets'],
        }
        for item in ready:
            row = dict(c.execute('SELECT * FROM papers WHERE id=?', (item['paper_id'],)).fetchone())
            item['after'] = {k: row[k] for k in GUARD_FIELDS}
            checks[f'{item["paper_id"]}_matches_plan'] = (
                all(same(row[k], v) for k, v in item['planned_after'].items()) and
                all(same(row[k], item['current'][k]) for k in GUARD_FIELDS if k not in item['planned_after']))
        report['verification'] = checks
        if not all(checks.values()):
            raise RuntimeError('post-update verification failed; transaction rolled back')
        c.execute('COMMIT')
        for item in ready:
            item['status'] = 'applied'
        report['applied'] = len(ready)
        report['digest_before'], report['digest_after'] = before_digest, after_digest
        report['integrity_check_after'] = c.execute('PRAGMA integrity_check').fetchone()[0]
        report['foreign_key_violations'] = len(c.execute('PRAGMA foreign_key_check').fetchall())
        report['items'] = items
        report['revert_plan'] = revert_plan(plan, ready)
        return report
    except BaseException:
        if c.in_transaction:
            c.execute('ROLLBACK')
        raise
    finally:
        c.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--database', type=Path, required=True)
    parser.add_argument('--plan', type=Path, required=True)
    parser.add_argument('--report', type=Path, required=True, help='new JSON report file')
    parser.add_argument('--backup', type=Path, help='new SQLite backup file (required with --apply)')
    parser.add_argument('--apply', action='store_true', help='write; default is a read-only dry run')
    args = parser.parse_args()
    database, plan, report_path = args.database.resolve(), args.plan.resolve(), args.report.resolve()
    backup = args.backup.resolve() if args.backup else None
    paths = [database, plan, report_path] + ([backup] if backup else [])
    if not database.is_file() or not plan.is_file() or report_path.exists() or len(set(paths)) != len(paths):
        parser.error('database and plan must exist; report must be a new, distinct file')
    if args.apply and (backup is None or backup.exists()):
        parser.error('--apply requires --backup pointing to a new file')
    report_path.parent.mkdir(parents=True, exist_ok=True)
    if backup:
        backup.parent.mkdir(parents=True, exist_ok=True)
    report = run(database, plan, report_path, backup, args.apply)
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    revert_path = None
    if report.get('revert_plan'):
        revert_path = report_path.with_name(report_path.stem + '.revert-plan.json')
        revert_path.write_text(json.dumps(report['revert_plan'], ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    summary = {}
    for item in report['items']:
        summary[item['status']] = summary.get(item['status'], 0) + 1
    print(json.dumps({'mode': report['mode'], 'applied': report['applied'], 'statuses': summary,
                      'report': str(report_path), 'revert_plan': str(revert_path) if revert_path else None,
                      'backup': (report.get('backup') or {}).get('path')}, ensure_ascii=False))


if __name__ == '__main__':
    main()
