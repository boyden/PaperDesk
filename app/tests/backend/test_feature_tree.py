"""PD-QLT-005: inventory projection is fresh, literal and independent of library state."""
from collections import Counter
from pathlib import Path
from types import SimpleNamespace

from fastapi import FastAPI
from fastapi.responses import JSONResponse
from fastapi.testclient import TestClient
import pytest

from backend.settings import routes
from backend.settings.feature_tree import InventoryFormatError, parse_inventory, read
from backend.shared.errors import DomainError, Unavailable


DOCUMENT = '''# Inventory
## 功能树与逐项覆盖
<a id="module-gen"></a>
### 通用（GEN）
```mermaid
#### PD-FAKE-001 Diagram only
| PD-GEN-001/F99 | fake | 完成 | PASS | PASS | PASS | PASS |
```
#### PD-GEN-001 本机启动 · P0
- 需求：[原文](PRODUCT_PROMPT.md#pd-gen-001)。
- 实现线索：[记录](engineering/example.md)。
| 盘点编号 | 子功能／控制点 | 实现核对 | 自动 A | 界面 U | 外部／设备 E | 完整验收 G／证据 |
|---|---|---|---|---|---|---|
| PD-GEN-001/F01 | 启动 | 有实现报告 | 子集PASS | 未验 | 不适用 | 待验收；[证据](qa/example.md) |
| PD-GEN-001/F02 | 停止 | 待分项核对 | 未映射 | 受阻 | 未测 | 待验收 |
## 完整任务检查覆盖
### Not a module
'''


def source(tmp_path, text=DOCUMENT):
    (tmp_path / 'docs').mkdir(exist_ok=True)
    path = tmp_path / 'docs/FEATURE_STATUS.md'
    path.write_text(text, encoding='utf-8')
    return SimpleNamespace(root=tmp_path / 'app'), path


def test_projection_has_stable_ids_and_literal_evidence_without_parent_inference():
    nodes = parse_inventory(DOCUMENT)
    assert Counter(n['kind'] for n in nodes) == {'root': 1, 'module': 1, 'feature': 1, 'leaf': 2}
    assert [n['id'] for n in nodes] == ['ROOT', 'module-gen', 'PD-GEN-001', 'PD-GEN-001/F01', 'PD-GEN-001/F02']
    assert nodes[0]['children'] == ['module-gen']
    assert nodes[2]['children'] == ['PD-GEN-001/F01', 'PD-GEN-001/F02']
    assert nodes[3]['parent_id'] == 'PD-GEN-001'
    assert all(n['coverage'] is None for n in nodes[:3])
    assert nodes[3]['coverage'] == {'implementation': '有实现报告', 'automatic': '子集PASS', 'interface': '未验',
                                    'external': '不适用', 'acceptance': '待验收；[证据](qa/example.md)'}
    assert nodes[2]['source_notes'] == ['需求：[原文](PRODUCT_PROMPT.md#pd-gen-001)。', '实现线索：[记录](engineering/example.md)。']
    assert DOCUMENT.splitlines()[nodes[3]['source_line'] - 1].startswith('| PD-GEN-001/F01')


def test_escaped_pipes_and_empty_evidence_are_preserved():
    nodes = parse_inventory(DOCUMENT.replace('启动 | 有实现报告', r'长名称\|含分隔符 | 有实现报告').replace('待验收 |', ' |'))
    assert nodes[3]['name'] == '长名称|含分隔符'
    assert nodes[4]['coverage']['acceptance'] == ''


@pytest.mark.parametrize('changed', [
    '', DOCUMENT.replace('## 功能树与逐项覆盖', '## Wrong section'),
    DOCUMENT.replace('### 通用（GEN）', '### No stable module'),
    DOCUMENT.replace('PD-GEN-001 本机', 'PD-QLT-001 本机'),
    DOCUMENT.replace('| PD-GEN-001/F02 |', '| PD-GEN-001/F01 |'),
    DOCUMENT.replace('| PD-GEN-001/F02 |', '| PD-GEN-002/F02 |'),
    DOCUMENT.replace('停止 | 待分项核对 |', '停止 | extra | 待分项核对 |'),
    DOCUMENT.replace('| PD-GEN-001/F01 |', '| NOT-AN-ID |'),
    DOCUMENT.replace('#### PD-GEN-001 本机启动 · P0', ''),
    DOCUMENT.replace('| 盘点编号 |', '| Unknown header |'),
    DOCUMENT + '\n```\n',
    DOCUMENT.replace('### 通用（GEN）', '### 重复模块（GEN）\n### 通用（GEN）'),
])
def test_invalid_inventory_fails_as_a_whole_instead_of_silently_dropping_nodes(changed):
    with pytest.raises(InventoryFormatError):
        parse_inventory(changed)


def test_empty_actual_levels_remain_browsable_instead_of_inventing_children():
    assert parse_inventory('## 功能树与逐项覆盖\n')[0]['children'] == []
    empty_module = parse_inventory('## 功能树与逐项覆盖\n### 空模块（GEN）\n')
    assert empty_module[1]['children'] == []
    # Removing the last leaf is a valid update, provided its real coverage table
    # still exists. The selected old leaf can now be reported as invalid by UI.
    text = '\n'.join(line for line in DOCUMENT.splitlines() if not line.startswith('| PD-GEN-001/F0'))
    nodes = parse_inventory(text)
    assert len(nodes) == 3 and nodes[2]['children'] == []
    assert nodes[2]['coverage'] is None


def test_each_read_uses_current_source_and_never_calls_library_or_creates_data(tmp_path):
    ctx, path = source(tmp_path)
    before = read(ctx)
    path.write_text(DOCUMENT.replace('| PD-GEN-001/F02 | 停止 | 待分项核对 | 未映射 | 受阻 | 未测 | 待验收 |\n', ''), encoding='utf-8')
    after = read(ctx)
    assert before['revision'] != after['revision']
    assert after['nodes'][2]['children'] == ['PD-GEN-001/F01']
    assert not (tmp_path / 'app').exists()
    assert sorted(p.relative_to(tmp_path).as_posix() for p in tmp_path.rglob('*')) == ['docs', 'docs/FEATURE_STATUS.md']


@pytest.mark.parametrize('problem', ['missing', 'invalid_utf8', 'format', 'directory'])
def test_read_errors_are_safe_retriable_domain_errors(tmp_path, problem):
    ctx, path = source(tmp_path)
    if problem == 'missing':
        path.unlink()
    elif problem == 'invalid_utf8':
        path.write_bytes(b'\xff')
    elif problem == 'directory':
        path.unlink()
        path.mkdir()
    else:
        path.write_text('broken')
    with pytest.raises(Unavailable) as caught:
        read(ctx)
    assert str(tmp_path) not in str(caught.value)
    assert '重试' in str(caught.value)


def test_route_is_get_only_no_store_and_recovers_after_source_failure(tmp_path):
    ctx, path = source(tmp_path)
    app = FastAPI()
    async def error_handler(request, error):
        return JSONResponse({'detail': error.message}, status_code=error.status)
    app.add_exception_handler(DomainError, error_handler)
    app.include_router(routes.router(ctx))
    with TestClient(app) as client:
        good = client.get('/api/feature-tree?path=/etc/passwd')
        assert good.status_code == 200
        assert good.headers['cache-control'] == 'no-store'
        assert good.json()['source'] == 'docs/FEATURE_STATUS.md'
        assert good.json()['nodes'][1]['name'] == '通用（GEN）'
        for method in ('POST', 'PUT', 'PATCH', 'DELETE'):
            assert client.request(method, '/api/feature-tree').status_code == 405
        path.unlink()
        assert client.get('/api/feature-tree').status_code == 503
        path.write_text(DOCUMENT)
        assert client.get('/api/feature-tree').json() == good.json()


def test_independent_page_deep_link_serves_shell_without_opening_library(tmp_path):
    # No lifespan is entered: a read-only page/endpoint needs no initialized DB.
    from backend.app import create_app
    from backend.context import AppContext
    ctx, _ = source(tmp_path)
    (ctx.root / 'dist').mkdir(parents=True)
    (ctx.root / 'dist/index.html').write_text('<div id="root">shell</div>')
    context = AppContext(ctx.root, tmp_path / 'must-not-exist')
    client = TestClient(create_app(context))
    assert client.get('/feature-tree?node=PD-GEN-001%2FF01').text == '<div id="root">shell</div>'
    assert client.get('/api/feature-tree').status_code == 200
    assert not context.data.exists()
