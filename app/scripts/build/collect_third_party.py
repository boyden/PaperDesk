#!/usr/bin/env python3
"""Collect exact installed dependency notices without downloading or executing dependencies.

Run with app/.venv/bin/python after installing the locked npm/Python dependencies.
Only app/licenses/third-party is regenerated; existing direct-dependency notices keep
their established paths. Missing non-platform packages or version drift fail closed.
"""
import hashlib
import importlib.metadata as metadata
import json
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
LICENSES = ROOT / 'app/licenses'
GENERATED = LICENSES / 'third-party'
DIRECT = {
    'react': 'react-LICENSE', 'react-dom': 'react-dom-LICENSE',
    'lucide-react': 'lucide-react-LICENSE', 'katex': 'katex-LICENSE',
    'marked': 'marked-LICENSE.md', 'pdfjs-dist': 'pdfjs-dist-LICENSE',
    'dompurify': 'dompurify-LICENSE', 'markdown-it-py': 'markdown-it-py-LICENSE',
    'mdurl': 'mdurl-LICENSE', 'latex2mathml': 'latex2mathml-LICENSE',
}


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def notice_name(path):
    return bool(re.match(r'^(licen[cs]e|copying|notice|authors)(?:[.\-_]|$)', path.name, re.I))


def copy_notices(name, version, files, group):
    result = []
    for source, relative in files:
        filename = Path(relative).name
        if name in DIRECT and filename.upper().startswith('LICENSE'):
            destination = LICENSES / (DIRECT[name] if filename.upper() in {'LICENSE', 'LICENSE.MD'}
                                       else DIRECT[name] + '.' + filename.removeprefix('LICENSE').lstrip('.-'))
            # Keep the established names for these existing dual/bundled notices.
            if name == 'dompurify' and filename == 'LICENSE-MPL':
                destination = LICENSES / 'dompurify-LICENSE-MPL'
            if name == 'markdown-it-py' and filename == 'LICENSE.markdown-it':
                destination = LICENSES / 'markdown-it-py-LICENSE.markdown-it'
        else:
            destination = GENERATED / group / (name + '@' + version) / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, destination)
        result.append({'path': destination.relative_to(ROOT).as_posix(), 'sha256': digest(destination)})
    return result


def npm_entries(lock_relative):
    lock = ROOT / lock_relative
    packages = json.loads(lock.read_text())['packages']
    entries = []
    for key, package in packages.items():
        if not key:
            continue
        name = key.rsplit('node_modules/', 1)[1]
        installed = lock.parent / key
        representative = None
        if name.startswith('@esbuild/'):
            representative = 'esbuild'
        elif name.startswith('@rollup/rollup-'):
            representative = 'rollup'
        elif name.startswith('@napi-rs/canvas-'):
            representative = '@napi-rs/canvas'
        source = lock.parent / 'node_modules' / representative if representative else installed
        actual = json.loads((source / 'package.json').read_text())
        if actual['version'] != package['version']:
            raise ValueError('Installed version differs from lock: ' + name)
        files = [(p, p.name) for p in source.iterdir() if p.is_file() and notice_name(p)]
        if not files:
            raise ValueError('Missing license text: ' + name)
        entries.append({
            'ecosystem': 'npm', 'name': name, 'version': package['version'],
            'license': package['license'], 'lock': lock_relative,
            'development': package.get('dev', False), 'optional': package.get('optional', False),
            'notice_source_package': representative or name,
            'notices': copy_notices(representative or name, package['version'], files, 'npm'),
        })
    return entries


def python_entries():
    normalize = lambda value: re.sub(r'[-_.]+', '-', value).lower()
    installed = {normalize(d.metadata['Name']): d for d in metadata.distributions()}
    entries = []
    for line in (ROOT / 'app/requirements-lock.txt').read_text().splitlines():
        if not line.strip() or line.lstrip().startswith('#'):
            continue
        name, version = line.split('==')
        distribution = installed[normalize(name)]
        if distribution.version != version:
            raise ValueError('Installed version differs from lock: ' + name)
        files = []
        for path in distribution.files or []:
            source = distribution.locate_file(path)
            if not source.is_file() or not notice_name(Path(path)):
                continue
            parts = list(Path(path).parts)
            info = next((i for i, p in enumerate(parts) if p.endswith('.dist-info')), None)
            relative = Path(*parts[info + 1:]) if info is not None else Path(*parts)
            files.append((source, relative))
        if not files:
            raise ValueError('Missing license text: ' + name)
        expression = distribution.metadata.get('License-Expression') or distribution.metadata.get('License')
        classifiers = [x for x in distribution.metadata.get_all('Classifier', []) if x.startswith('License ::')]
        entries.append({
            'ecosystem': 'python', 'name': name, 'version': version,
            'license': expression or '; '.join(classifiers),
            'lock': 'app/requirements-lock.txt',
            'notices': copy_notices(name, version, files, 'python'),
        })
    return entries


def main():
    # This directory contains only this collector's generated license copies.
    if GENERATED.exists():
        shutil.rmtree(GENERATED)
    entries = npm_entries('app/package-lock.json') + npm_entries('app/mcp/package-lock.json') + python_entries()
    pdfjs = ROOT / 'app/node_modules/pdfjs-dist'
    bundled = []
    for folder in ('cmaps', 'standard_fonts', 'wasm', 'iccs'):
        for source in sorted((pdfjs / folder).rglob('*')):
            if source.is_file() and notice_name(source):
                destination = GENERATED / 'pdfjs' / source.relative_to(pdfjs)
                destination.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(source, destination)
                bundled.append({'path': destination.relative_to(ROOT).as_posix(), 'sha256': digest(destination)})
    inventory = {'project_license': 'AGPL-3.0-only', 'dependencies': entries, 'pdfjs_bundled_notices': bundled}
    (LICENSES / 'inventory.json').write_text(json.dumps(inventory, ensure_ascii=False, indent=2) + '\n')
    rows = []
    for entry in entries:
        links = ', '.join('[text](%s)' % p['path'] for p in entry['notices'])
        name = entry['name'] + (' (platform variant; notices from ' + entry['notice_source_package'] + ')'
                                if entry.get('notice_source_package', entry['name']) != entry['name'] else '')
        scope = ('build/test' if entry.get('development') else 'dependency') + ('; optional' if entry.get('optional') else '')
        rows.append('| %s | %s | %s | %s | %s | %s |' % (
            entry['ecosystem'], name, entry['version'], entry['license'].replace('|', '\\|'), scope, links))
    introduction = (ROOT / 'app/licenses/NOTICE_INTRO.txt').read_text().rstrip()
    notices = introduction + '\n\n## Locked dependency inventory\n\n'
    notices += 'Generated by `app/scripts/build/collect_third_party.py`; %d lock entries. Platform variants retain the matching parent package notice.\n\n' % len(entries)
    notices += '| Ecosystem | Component | Version | Upstream license declaration | Scope | Original notices |\n|---|---|---|---|---|---|\n'
    notices += '\n'.join(rows) + '\n\n## PDF.js bundled resources\n\n'
    notices += '\n'.join('- [%s](%s)' % (p['path'].split('pdfjs/', 1)[1], p['path']) for p in bundled) + '\n'
    (ROOT / 'THIRD_PARTY_NOTICES.md').write_text(notices)
    print(json.dumps({'dependencies': len(entries), 'pdfjs_notices': len(bundled)}, indent=2))


if __name__ == '__main__':
    main()
