#!/usr/bin/env python3
"""Repeatable, isolated regression suites. No production data or server changes.

Copies the app sources into a temporary stage, builds the frontend and runs the selected suite there with a
temporary PAPERDESK_DATA; reports go to ../archive/qa/runs/<time>-<suite>/. Run from app/:
.venv/bin/python scripts/qa/run_qa.py [smoke|reader|notes|figures|translation|library|full] (--list shows them).
"""
import argparse
from datetime import datetime
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import signal
import subprocess
import sys
import tempfile
import time
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[2]
# Patterns are relative to tests/ (ADR-08 E3): backend/ is Python, web/ and extension/ are Node.
SUITES = {
    'smoke': (['backend/test_core_api.py', 'backend/test_paper_routes.py', 'backend/test_pdf_delivery.py'],
              ['web/paper-routes.test.mjs', 'web/selection-actions.test.mjs', 'web/selection_translation.test.mjs', 'web/request-preview-actions.test.mjs']),
    'reader': (['backend/test_pdf_delivery.py', 'backend/test_pdf_rotation.py', 'backend/test_pdf_resolution.py', 'backend/test_paper_routes.py', 'backend/test_paper_identity.py'],
               ['web/pdf*.test.mjs', 'web/paper-routes.test.mjs', 'web/selection*.test.mjs', 'web/viewer-controller.test.mjs', 'web/reader-bridge.test.mjs', 'web/coordinate-adapter.test.mjs', 'web/text-layer-adapter.test.mjs']),
    'notes': (['backend/test_reader_details.py', 'backend/test_reading_exports.py'],
              ['web/selection*.test.mjs', 'web/notes-review.test.mjs', 'web/takeaway.test.mjs']),
    'figures': (['backend/test_figure_catalog.py', 'backend/test_reference_catalog.py', 'backend/test_pdf_rotation.py'],
                ['web/figure-window-geometry.test.mjs', 'web/reference_links.test.mjs']),
    'translation': (['backend/test_core_api.py', 'backend/test_request_review.py', 'backend/test_translation_jobs.py', 'backend/test_selection_actions.py', 'backend/test_dictionary_details.py', 'backend/test_reading_exports.py', 'backend/test_model_preview_and_write_limits.py'],
                    ['web/selection*.test.mjs', 'web/request-preview-actions.test.mjs']),
    'library': (['backend/test_core_api.py', 'backend/test_reader_details.py', 'backend/test_paper_routes.py', 'backend/test_paper_identity.py', 'backend/test_readpaper_folders.py', 'backend/test_readpaper_conversion_and_repair.py', 'backend/test_model_preview_and_write_limits.py', 'backend/test_discovery_metrics.py'],
                ['web/paper-routes.test.mjs', 'web/library-list.test.mjs', 'web/route-metadata.test.mjs', 'web/takeaway.test.mjs']),
    'full': (['backend/test_*.py'], ['web/*.test.mjs', 'extension/*.test.mjs']),
}
COPY_DIRS = ('backend', 'web', 'tests', 'scripts', 'licenses', 'mcp', 'extension')
COPY_FILES = ('package.json', 'package-lock.json', 'vite.config.js', 'requirements.txt', '.importlinter')


def source_hashes(root):
    paths = [root / p for p in COPY_FILES if (root / p).is_file()]
    for folder in COPY_DIRS:
        paths.extend(p for p in (root / folder).rglob('*') if p.is_file() and p.name != '.DS_Store'
                     and not {'__pycache__', '.pytest_cache', 'node_modules'} & set(p.parts))
    return {str(p.relative_to(root)): hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(paths)}


def report_directory(app_root, stamp, suite):
    return Path(app_root).resolve().parent / 'archive' / 'qa' / 'runs' / (stamp + '-' + suite)


def run_step(name, command, cwd, env, report, timeout):
    started = time.monotonic()
    log = report / (name + '.log')
    print('Running ' + name + ' …', flush=True)
    with log.open('w') as stream:
        stream.write('$ ' + ' '.join(map(str, command)) + '\n')
        stream.flush()
        process = subprocess.Popen(list(map(str, command)), cwd=cwd, env=env,
                                   stdout=stream, stderr=subprocess.STDOUT, start_new_session=True)
        try:
            code = process.wait(timeout=timeout)
            status = 'PASS' if code == 0 else 'FAIL'
        except (subprocess.TimeoutExpired, KeyboardInterrupt) as error:
            os.killpg(process.pid, signal.SIGTERM)
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                os.killpg(process.pid, signal.SIGKILL)
                process.wait()
            status = 'TIMEOUT' if isinstance(error, subprocess.TimeoutExpired) else 'INTERRUPTED'
            code = process.returncode
    result = dict(name=name, status=status, exit_code=code,
                  seconds=round(time.monotonic() - started, 2), log=log.name,
                  command=list(map(str, command)))
    print(f"  {status} ({result['seconds']} s): {log}", flush=True)
    return result


def expand_tests(stage, patterns):
    files = sorted({str(p.relative_to(stage)) for pattern in patterns for p in (stage / 'tests').glob(pattern)})
    for pattern in patterns:
        if not list((stage / 'tests').glob(pattern)):
            raise RuntimeError('Suite references missing test: ' + pattern)
    return files


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('suite', choices=SUITES, nargs='?', default='smoke')
    parser.add_argument('--list', action='store_true', help='List suites without running')
    parser.add_argument('--timeout', type=int, default=600, help='Maximum seconds per step')
    args = parser.parse_args()
    if args.list:
        for name, (py, js) in SUITES.items():
            print(name + '\n  Python: ' + ', '.join(py) + '\n  JS: ' + ', '.join(js))
        return 0
    if args.timeout < 1:
        parser.error('--timeout must be positive')
    python = ROOT / '.venv/bin/python'
    node = shutil.which('node')
    if not python.exists() or not node or not (ROOT / 'node_modules/vite/bin/vite.js').exists() \
            or (args.suite == 'full' and not (ROOT / '.venv/bin/lint-imports').exists()):
        parser.error('Need project .venv, Node and installed npm dependencies; see ../docs/TEST_PLAN.md')
    stamp = datetime.now(ZoneInfo('America/New_York')).strftime('%Y%m%d-%H%M%S-%f')
    report = report_directory(ROOT, stamp, args.suite)
    report.mkdir(parents=True)
    summary = dict(suite=args.suite, started_at=datetime.now(ZoneInfo('America/New_York')).isoformat(),
                   platform=platform.platform(), python=str(python), node=node, steps=[],
                   browser_status='NOT_RUN', release_status='NOT_ASSESSED',
                   production_data_access=False, live_services_tested=False)
    before = source_hashes(ROOT)
    try:
        with tempfile.TemporaryDirectory(prefix='paperdesk-qa-') as temp:
            stage = Path(temp) / 'app'
            stage.mkdir()
            ignore = shutil.ignore_patterns('__pycache__', '.pytest_cache', 'node_modules', '*.pyc', '.DS_Store')
            for folder in COPY_DIRS:
                if (ROOT / folder).exists():
                    shutil.copytree(ROOT / folder, stage / folder, ignore=ignore)
            for file in COPY_FILES:
                if (ROOT / file).exists():
                    shutil.copy2(ROOT / file, stage / file)
            (stage / 'node_modules').symlink_to(ROOT / 'node_modules', target_is_directory=True)
            if (ROOT / 'mcp/node_modules').is_dir():
                (stage / 'mcp/node_modules').symlink_to(ROOT / 'mcp/node_modules', target_is_directory=True)
            snapshot = source_hashes(stage)
            (report / 'source-manifest.json').write_text(json.dumps(snapshot, indent=2) + '\n')
            summary['snapshot_consistent'] = before == snapshot == source_hashes(ROOT)
            summary['node_version'] = subprocess.check_output([node, '--version'], text=True).strip()
            summary['python_version'] = subprocess.check_output([str(python), '--version'], text=True).strip()
            env = dict(os.environ, PAPERDESK_DATA=str(Path(temp) / 'data'), PYTHONDONTWRITEBYTECODE='1',
                       PYTEST_DISABLE_PLUGIN_AUTOLOAD='1', PAPERDESK_PDFJS_DOCUMENTS='[]',
                       PYTHONPATH=str(stage), CI='1')
            for key in ('PYTEST_ADDOPTS', 'PYTEST_PLUGINS', 'NODE_OPTIONS'):
                env.pop(key, None)
            py, js = SUITES[args.suite]
            commands = [
                ('assets', [node, 'scripts/build/copy-pdfjs-assets.mjs']),
                ('build', [node, 'node_modules/vite/bin/vite.js', 'build']),
                ('python', [python, '-m', 'pytest', '-q', '-p', 'scripts.qa.qa_network_guard',
                            '-o', 'cache_dir=' + str(Path(temp) / 'pytest-cache'),
                            '--junitxml=' + str(report / 'python.xml'), *expand_tests(stage, py)]),
                ('javascript', [node, '--test', *expand_tests(stage, js)]),
            ]
            if args.suite == 'full':
                mcp_tests = sorted(str(p.relative_to(stage)) for p in (stage / 'mcp/tests').glob('*.test.mjs'))
                if not mcp_tests:
                    raise RuntimeError('Missing MCP protocol tests')
                commands.append(('mcp', [node, '--test', '--test-concurrency=1', *mcp_tests]))
                # Backend dependency rules (ADR-07 D6); a broken contract fails QA.
                commands.append(('imports', [ROOT / '.venv/bin/lint-imports', '--config', '.importlinter', '--no-cache']))
            for name, command in commands:
                # API tests need the freshly built index. A build failure is a blocker.
                if name == 'python' and any(s['status'] != 'PASS' for s in summary['steps'] if s['name'] in ('assets', 'build')):
                    summary['steps'].append(dict(name=name, status='BLOCKED', reason='Fresh frontend build unavailable'))
                    continue
                step = run_step(name, command, stage, env, report, args.timeout)
                summary['steps'].append(step)
                if step['status'] == 'INTERRUPTED':
                    break
    except Exception as error:
        summary['error'] = str(error)
    summary['source_unchanged_during_run'] = before == source_hashes(ROOT)
    passed = (len(summary['steps']) == (6 if args.suite == 'full' else 4) and all(s['status'] == 'PASS' for s in summary['steps'])
              and not summary.get('error'))
    summary['automatic_status'] = 'PASS' if passed else 'FAIL'
    if not summary.get('snapshot_consistent') or not summary['source_unchanged_during_run']:
        summary['automatic_status'] = 'STALE'
    (report / 'summary.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2) + '\n')
    lines = [f"# QA {args.suite}: {summary['automatic_status']}", '',
             f"运行时间：{summary['started_at']}", '',
             '| 步骤 | 状态 | 秒 | 日志 |', '|---|---|---:|---|']
    for step in summary['steps']:
        lines.append(f"| {step['name']} | {step['status']} | {step.get('seconds', '—')} | {step.get('log', step.get('reason', ''))} |")
    lines += ['', '浏览器、真实触控板、真实模型及外部服务：NOT_RUN。发布结论：NOT_ASSESSED。',
              'PASS 只表示本次所选自动检查通过；STALE 表示执行期间源码变化，需要在稳定版本重跑。',
              '源文件 SHA-256 见 source-manifest.json；Python 逐项结果见 python.xml。', '']
    if summary.get('error'):
        lines += ['错误：' + summary['error'], '']
    (report / 'RESULT.md').write_text('\n'.join(lines))
    shutil.copy2(ROOT / 'qa/RUN_TEMPLATE.md', report / 'MANUAL_CHECK.md')
    print('\nResult: ' + summary['automatic_status'] + '\nReport: ' + str(report / 'RESULT.md'))
    return 0 if summary['automatic_status'] == 'PASS' else 1


if __name__ == '__main__':
    sys.exit(main())
