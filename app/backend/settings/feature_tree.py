"""Read-only projection of the one feature inventory (PD-QLT-005).

The document is shipped beside app/, not in the user's data directory. No cache or
persisted projection: a refresh reads one coherent byte snapshot again. Mermaid
diagrams are illustrations; only the authoritative headings and coverage rows count.
"""
import hashlib
import re

from backend.shared.errors import Unavailable


COVERAGE_FIELDS = ('implementation', 'automatic', 'interface', 'external', 'acceptance')
TABLE_HEADER = ('盘点编号', '子功能／控制点', '实现核对', '自动 A', '界面 U', '外部／设备 E', '完整验收 G／证据')


class InventoryFormatError(ValueError):
    pass


def table_cells(line):
    # Markdown escaped pipes belong to the cell, not to a new column. Preserve
    # other Markdown verbatim so evidence is never silently interpreted as PASS.
    return [cell.strip().replace(r'\|', '|') for cell in re.split(r'(?<!\\)\|', line.strip().strip('|'))]


def parse_inventory(text):
    nodes = []
    by_id = {}
    module = feature = None
    in_inventory = table = False
    found_inventory = False
    coverage_headers = set()
    fence = None

    def add(node_id, name, kind, parent, line):
        if node_id in by_id:
            raise InventoryFormatError('duplicate node: ' + node_id)
        node = dict(id=node_id, name=name, kind=kind, parent_id=parent,
                    children=[], source_line=line, coverage=None, source_notes=[])
        nodes.append(node)
        by_id[node_id] = node
        if parent:
            by_id[parent]['children'].append(node_id)
        return node

    root = add('ROOT', 'PaperDesk 功能树', 'root', None, 1)
    for number, raw in enumerate(text.splitlines(), 1):
        line = raw.strip()
        marker = re.match(r'^(`{3,}|~{3,})', line)
        if marker:
            token = marker.group(1)
            if fence is None:
                fence = token
            elif token[0] == fence[0] and len(token) >= len(fence):
                fence = None
            continue
        if fence:
            continue
        if line == '## 功能树与逐项覆盖':
            if found_inventory:
                raise InventoryFormatError('duplicate inventory section')
            in_inventory = True
            found_inventory = True
            root['source_line'] = number
            continue
        if line.startswith('## ') and in_inventory:
            in_inventory = False
        if not in_inventory:
            continue
        group = re.fullmatch(r'### (.+（([A-Z]+)）)', line)
        if group:
            module = add('module-' + group.group(2).lower(), group.group(1), 'module', 'ROOT', number)
            feature = None
            table = False
        elif line.startswith('### '):
            raise InventoryFormatError('invalid module at line ' + str(number))
        elif line.startswith('#### '):
            main = re.fullmatch(r'#### (PD-([A-Z]+)-\d{3}) (.+)', line)
            if not main or not module or module['id'] != 'module-' + main.group(2).lower():
                raise InventoryFormatError('invalid main node at line ' + str(number))
            feature = add(main.group(1), main.group(3), 'feature', module['id'], number)
            table = False
        elif line.startswith('|'):
            cells = table_cells(line)
            if tuple(cells) == TABLE_HEADER:
                if not feature or table:
                    raise InventoryFormatError('unexpected coverage header at line ' + str(number))
                table = True
                coverage_headers.add(feature['id'])
            elif all(re.fullmatch(r':?-+:?', cell) for cell in cells):
                continue
            elif table and feature:
                leaf = re.fullmatch(r'(PD-[A-Z]+-\d{3})/F\d{2,}', cells[0])
                if len(cells) != 7 or not leaf or leaf.group(1) != feature['id'] or not cells[1]:
                    raise InventoryFormatError('invalid coverage row at line ' + str(number))
                node = add(cells[0], cells[1], 'leaf', feature['id'], number)
                node['coverage'] = dict(zip(COVERAGE_FIELDS, cells[2:]))
            else:
                raise InventoryFormatError('coverage without main node at line ' + str(number))
        elif line.startswith('- '):
            (feature or module or root)['source_notes'].append(line[2:])

    if not found_inventory or any(node['id'] not in coverage_headers for node in nodes if node['kind'] == 'feature'):
        raise InventoryFormatError('inventory section or coverage table is missing')
    if fence is not None:
        raise InventoryFormatError('unclosed code block')
    return nodes


def read(ctx):
    """Only this fixed repository resource is readable; ctx.data is never touched."""
    try:
        payload = (ctx.root.parent / 'docs' / 'FEATURE_STATUS.md').read_bytes()
        nodes = parse_inventory(payload.decode('utf-8'))
    except (OSError, UnicodeError, InventoryFormatError) as error:
        # Do not expose OS paths or document contents in the HTTP error/log.
        raise Unavailable('功能总表暂时无法读取，请重试；若仍失败，请检查总表文件及格式。') from error
    return dict(root_id='ROOT', source='docs/FEATURE_STATUS.md',
                revision=hashlib.sha256(payload).hexdigest(), nodes=nodes)
