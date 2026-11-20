"""Read-only document inventory and references. No application imports or writes."""
import hashlib
import json
import re
import subprocess
import threading
import time
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path
from urllib.parse import unquote, urlsplit
from zoneinfo import ZoneInfo

ROLES = {
    'product': {'label': '产品经理', 'color': '#f5ac68'},
    'engineering': {'label': '开发工程师', 'color': '#6cafff'},
    'qa': {'label': '测试工程师', 'color': '#62d5ac'},
    'architecture': {'label': '架构师', 'color': '#ba9aff'},
    'shared': {'label': '共享规范', 'color': '#b7c6d9'},
    'coordination': {'label': '协作与交接', 'color': '#69d9e5'},
}
EXECUTION_ROLES = {'product', 'engineering', 'qa', 'architecture'}
TZ = ZoneInfo('America/New_York')


def prose(text):
    return re.sub(r'^(`{3,}|~{3,})[^\n]*\n.*?^\1\s*$', '', text, flags=re.M | re.S)


def anchors(text):
    text = prose(text)
    result = set(re.findall(r'<a\s+[^>]*id=[\'"]([^\'"]+)', text))
    seen = Counter()
    for heading in re.findall(r'^#{1,6}\s+(.+)', prose(text), flags=re.M):
        slug = ''.join(c for c in heading.strip().lower().replace('`', '')
                       if c.isalnum() or c in '_- ').replace(' ', '-')
        result.add(slug + ('-' + str(seen[slug]) if seen[slug] else ''))
        seen[slug] += 1
    return result


def references(text):
    text = re.sub(r'`[^`\n]*`', '', prose(text))
    result = re.findall(r'(?<!!)\[[^\]]*\]\(\s*(<[^>]+>|[^\s)]+)(?:\s+[\'"][^\n]*?[\'"])?\s*\)', text)
    result += re.findall(r'<a\s+[^>]*href=[\'"]([^\'"]+)', text)
    definitions = dict(re.findall(r'^\s*\[([^\]]+)\]:\s*(\S+)', text, flags=re.M))
    for label, key in re.findall(r'\[([^\]]+)\]\[([^\]]*)\]', text):
        value = definitions.get(key or label)
        if value:
            result.append(value)
    return [value.strip('<>') for value in result]


def role_for(path, text):
    if path in {'AGENTS.md', 'docs/COMMUNICATION.md'} or path.startswith('docs/collaboration/'):
        return 'coordination'
    if path == 'docs/PRODUCT_PROMPT.md':
        return 'product'
    if path == 'docs/TEST_PLAN.md' or path.startswith('app/qa/'):
        return 'qa'
    for role in EXECUTION_ROLES:
        if path.startswith('docs/' + role + '/'):
            if role == 'engineering':
                for line in text[:2400].splitlines():
                    if re.match(r'^-\s*维护(?:人|角色)', line) and re.search('架构师|架构审查', line):
                        return 'architecture'
            return role
    if path.startswith('tools/docgraph/'):
        return 'architecture'
    return 'shared'


def document_kind(path):
    name = Path(path).name
    if name == 'README.md':
        return 'index'
    if 'TEMPLATE' in name.upper():
        return 'template'
    if re.match(r'\d{4}-\d{2}-\d{2}-\d+', name):
        return 'record'
    return 'spec'


class DocumentGraph:
    def __init__(self, root):
        self.root = Path(root).resolve()
        self.started = time.time()
        self.previous = None
        self.session_new = set()
        self.events = []
        self.history_head = None
        self.first_committed = {}
        self.lock = threading.RLock()

    def files(self):
        candidates = list(self.root.glob('*.md')) + list((self.root / 'docs').rglob('*.md'))
        candidates += [self.root / 'app/README.md', self.root / 'tools/docgraph/README.md']
        candidates += list((self.root / 'app/qa').glob('*.md'))
        result = []
        for path in candidates:
            try:
                if not path.is_file() or path.is_symlink() or path.stat().st_size > 2 * 1024 * 1024:
                    continue
                path.resolve().relative_to(self.root)
            except (OSError, ValueError):
                continue
            result.append(path)
        return sorted(set(result))

    def git(self, *args):
        try:
            result = subprocess.run(['git', '--no-optional-locks', '-C', str(self.root), *args],
                                    capture_output=True, timeout=8, check=False)
            return result.stdout.decode('utf-8', errors='replace') if result.returncode == 0 else ''
        except (OSError, subprocess.TimeoutExpired):
            return ''

    def git_state(self):
        head = self.git('rev-parse', '--short', 'HEAD').strip()
        if head != self.history_head:
            self.history_head = head
            self.first_committed = {}
            stamp = None
            for line in self.git('log', '--reverse', '--diff-filter=A', '--format=@@%ct', '--name-only', '--',
                                 '*.md').splitlines():
                if line.startswith('@@'):
                    stamp = int(line[2:])
                elif line.strip() and stamp:
                    self.first_committed.setdefault(line.strip(), stamp)
        status = {}
        parts = self.git('status', '--porcelain=v1', '-z', '--untracked-files=all').split('\0')
        index = 0
        while index < len(parts):
            part = parts[index]
            index += 1
            if len(part) < 4:
                continue
            state, path = part[:2], part[3:]
            status[path] = state
            if 'R' in state or 'C' in state:
                index += 1
        return head, status

    def resolve(self, source, target):
        try:
            parsed = urlsplit(target)
        except ValueError:
            return None, '', 'invalid'
        if parsed.scheme or parsed.netloc:
            return None, '', 'external'
        raw = unquote(parsed.path)
        if not raw:
            path = self.root / source
        elif raw.startswith('/'):
            path = self.root / raw.lstrip('/') if raw.startswith(('/docs/', '/README.md', '/AGENTS.md', '/app/')) else Path(raw)
        else:
            path = (self.root / source).parent / raw
        # Editor-style code links (`file.py:120`, `file.jsx:40:3`) point at the file itself.
        line = re.match(r'^(.*\.[A-Za-z0-9]+):\d+(?::\d+)?$', path.as_posix())
        if line and not path.exists():
            path = Path(line.group(1))
        path = path.resolve()
        try:
            relative = path.relative_to(self.root).as_posix()
        except ValueError:
            return None, '', 'outside'
        # A folder link opens its README when it has one; otherwise the existing folder itself is the target.
        if path.is_dir() and (path / 'README.md').exists():
            path = path / 'README.md'
            relative = path.relative_to(self.root).as_posix()
        return relative, unquote(parsed.fragment), 'local'

    def snapshot(self):
        with self.lock:
            now = time.time()
            head, git_status = self.git_state()
            texts, nodes, fingerprints = {}, [], {}
            for path in self.files():
                relative = path.relative_to(self.root).as_posix()
                try:
                    text = path.read_text(encoding='utf-8')
                    stat = path.stat()
                except (OSError, UnicodeError):
                    continue
                title = next(iter(re.findall(r'^#\s+(.+)', text, flags=re.M)), path.stem)
                role = role_for(relative, text)
                code = re.search(r'\b(?:ENG|PM|QA)-\d{8}-(\d{3})\b', title)
                short_code = (re.search(r'\b(?:ENG|PM|QA)', title).group() + '-' + code.group(1)) if code else ''
                if short_code and '附件' in title:
                    short_code += '·附'
                label = re.sub(r'^(?:ENG|PM|QA)-\d{8}-\d{3}\s*[：:·]?\s*', '', title)
                if path.name == 'README.md':
                    label = '项目入口' if relative == 'README.md' else ROLES[role]['label'] + '索引'
                if relative == 'docs/COMMUNICATION.md':
                    label = '角色通信入口'
                label = {'docs/PRODUCT_PROMPT.md': '产品需求 PRD', 'docs/FEATURE_STATUS.md': '功能状态',
                         'docs/TEST_PLAN.md': '验收计划', 'docs/USAGE.md': '使用说明',
                         'AGENTS.md': 'AGENTS 协作规则', 'app/README.md': '应用说明',
                         'tools/docgraph/README.md': '图谱工具说明'}.get(relative, label)
                birth = getattr(stat, 'st_birthtime', None)
                nodes.append({'id': relative, 'title': title, 'label': label, 'code': short_code,
                              'role': role, 'kind': document_kind(relative), 'bytes': stat.st_size,
                              'modified': stat.st_mtime, 'created': birth,
                              'firstCommitted': self.first_committed.get(relative),
                              'gitStatus': git_status.get(relative, ''), 'isUntracked': git_status.get(relative) == '??'})
                texts[relative] = text
                fingerprints[relative] = hashlib.sha256(text.encode()).hexdigest()
            if self.previous is not None:
                for path in sorted(fingerprints.keys() - self.previous.keys()):
                    self.session_new.add(path)
                    self.events.insert(0, {'kind': 'added', 'path': path, 'time': now})
                for path in sorted(self.previous.keys() - fingerprints.keys()):
                    self.events.insert(0, {'kind': 'removed', 'path': path, 'time': now})
                for path in sorted(fingerprints.keys() & self.previous.keys()):
                    if fingerprints[path] != self.previous[path]:
                        self.events.insert(0, {'kind': 'changed', 'path': path, 'time': now})
            self.previous = fingerprints
            self.events = self.events[:80]
            index = {node['id']: node for node in nodes}
            edges, broken = {}, []
            anchor_index = {name: anchors(text) for name, text in texts.items()}
            for source, text in texts.items():
                for target in references(text):
                    destination, anchor, kind = self.resolve(source, target)
                    if kind != 'local':
                        continue
                    target_path = self.root / destination
                    if not target_path.exists():
                        broken.append({'source': source, 'target': target, 'reason': '目标不存在'})
                        continue
                    if destination in index and anchor and anchor not in anchor_index[destination]:
                        broken.append({'source': source, 'target': target, 'reason': '锚点不存在'})
                    if destination in index and destination != source:
                        edges.setdefault((source, destination), {'source': source, 'target': destination, 'types': []})
                        if 'link' not in edges[(source, destination)]['types']:
                            edges[(source, destination)]['types'].append('link')
                for mention in re.findall(r'`([^`\n]+\.md)`', prose(text)):
                    candidate = self.root / mention if mention.startswith(('docs/', 'app/', 'tools/')) else (self.root / source).parent / mention
                    try:
                        destination = candidate.resolve().relative_to(self.root).as_posix()
                    except ValueError:
                        continue
                    if destination in index and destination != source:
                        edge = edges.setdefault((source, destination), {'source': source, 'target': destination, 'types': []})
                        if 'mention' not in edge['types']:
                            edge['types'].append('mention')
            explicit = [edge for edge in edges.values() if 'link' in edge['types']]
            incoming, outgoing = defaultdict(list), defaultdict(list)
            for edge in explicit:
                incoming[edge['target']].append(edge['source'])
                outgoing[edge['source']].append(edge['target'])
            for node in nodes:
                nid = node['id']
                node.update({'incoming': len(incoming[nid]), 'outgoing': len(outgoing[nid]),
                             'isolated': not incoming[nid] and not outgoing[nid],
                             'unreferenced': not incoming[nid],
                             'indexOnly': bool(incoming[nid]) and all(index[src]['kind'] == 'index' for src in incoming[nid]),
                             'sessionNew': nid in self.session_new})
            cross = [edge for edge in explicit if index[edge['source']]['role'] in EXECUTION_ROLES
                     and index[edge['target']]['role'] in EXECUTION_ROLES
                     and index[edge['source']]['role'] != index[edge['target']]['role']]
            today = datetime.fromtimestamp(now, TZ).date()
            created_today = sum(node['created'] is not None and datetime.fromtimestamp(node['created'], TZ).date() == today for node in nodes)
            revision = hashlib.sha256(json.dumps([fingerprints, git_status, head], sort_keys=True).encode()).hexdigest()[:16]
            return {'revision': revision, 'generatedAt': now, 'startedAt': self.started, 'rootName': self.root.name,
                    'head': head or None, 'roles': ROLES, 'nodes': nodes, 'edges': list(edges.values()),
                    'brokenLinks': broken, 'events': self.events,
                    'metrics': {'documents': len(nodes), 'links': len(explicit), 'crossRole': len(cross),
                                'isolated': sum(node['isolated'] for node in nodes),
                                'unreferenced': sum(node['unreferenced'] for node in nodes),
                                'indexOnly': sum(node['indexOnly'] for node in nodes),
                                'untracked': sum(node['isUntracked'] for node in nodes),
                                'createdToday': created_today, 'sessionNew': sum(node['sessionNew'] for node in nodes)}}

    def document(self, name):
        allowed = {path.relative_to(self.root).as_posix(): path for path in self.files()}
        if name not in allowed:
            raise FileNotFoundError(name)
        return {'path': name, 'text': allowed[name].read_text(encoding='utf-8')}
