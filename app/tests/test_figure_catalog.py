"""Figure/table behavior checked against generated PDFs in an isolated library."""
import csv
import io
import json
import sqlite3
import tempfile
import uuid
import zipfile
from pathlib import Path

import pymupdf as fitz
import pytest
from test_workflows import client, connect, ctx
from backend.library import exports as paper_exports
from api_contract_helpers import figure_items


@pytest.fixture
def figure_paper():
    doc = fitz.open()
    page = doc.new_page(width=500, height=700)
    page.insert_text((45, 45), 'Figure catalog test '+uuid.uuid4().hex, fontsize=10)
    page.insert_text((55, 110), 'Table 1. Results')
    rows = [['Method', 'Score', 'Note'], ['Alpha', '0.75', '=SUM(1,2)'], ['Beta', '0.88', 'Verified'], ['Gamma', '0.91', 'Last row']]
    for i in range(5):
        page.draw_line((55, 130+i*30), (415, 130+i*30), width=.7)
    for i in range(4):
        page.draw_line((55+i*120, 130), (55+i*120, 250), width=.7)
    for ri, row in enumerate(rows):
        for ci, value in enumerate(row):
            page.insert_text((61+ci*120, 149+ri*30), value, fontsize=10)
    page.draw_line((80, 400), (80, 540))
    page.draw_line((80, 540), (270, 540))
    for i in range(3):
        page.draw_rect(fitz.Rect(90+i*50, 490-i*35, 120+i*50, 540), color=(.2,.4,.8), fill=(.3,.5,.9))
    page.insert_text((80, 565), 'Figure 1. Vector comparison')
    page = doc.new_page(width=500, height=700)
    image = fitz.Pixmap(fitz.csRGB, fitz.IRect(0,0,200,100), False)
    image.clear_with(120)
    page.insert_image(fitz.Rect(60, 100, 360, 250), stream=image.tobytes('png'))
    page.insert_text((60, 270), 'Figure 2. Embedded image')
    page.insert_text((50, 400), 'Plain prose without a table must stay ordinary text.')
    response = client.post('/api/import', files={'file': ('figures.pdf', doc.tobytes(), 'application/pdf')})
    doc.close()
    assert response.status_code == 200, response.text
    paper = response.json()['paper']
    yield paper
    client.delete('/api/papers/'+paper['id'])


def figures(paper):
    return figure_items(client, paper['id'])


def test_extracts_grid_cells_vector_and_raster_without_duplicate_table(figure_paper):
    catalog = figures(figure_paper)
    table = next(f for f in catalog if f['kind'] == 'table')
    assert table['cells'] == [['Method','Score','Note'],['Alpha','0.75','=SUM(1,2)'],['Beta','0.88','Verified'],['Gamma','0.91','Last row']]
    assert table['caption'] == 'Table 1. Results'
    assert len([f for f in catalog if f['kind']=='table']) == 1
    assert any(f['source']=='vector' and f['caption']=='Figure 1. Vector comparison' for f in catalog)
    assert any(f['source']=='raster' and f['page']==2 for f in catalog)
    assert len(catalog)==3
    assert [f['id'] for f in catalog] == [f['id'] for f in figures(figure_paper)]


def test_table_csv_contains_all_rows_and_neutralizes_formula_cells(figure_paper):
    table = next(f for f in figures(figure_paper) if f['kind']=='table')
    r = client.get(f"/api/papers/{figure_paper['id']}/figures/{table['id']}/table.csv")
    assert r.status_code == 200
    rows = list(csv.reader(io.StringIO(r.content.decode('utf-8-sig'))))
    assert rows[1][2] == "'=SUM(1,2)" and rows[-1] == ['Gamma','0.91','Last row']
    assert r.headers['content-disposition'].startswith('attachment;')
    # The MCP export reaches the same table through this app instance's figure catalog.
    export = paper_exports.mcp_export(ctx, 'table_csv', [figure_paper['id']], None, table['id'])
    assert export.content == r.content and export.details['rows'] == 4


def test_manual_region_and_caption_survive_reload_and_delete(figure_paper):
    pid = figure_paper['id']
    body = {'page':2,'rect':[.08,.5,.75,.15],'caption':'Manual region','kind':'image'}
    r = client.post(f'/api/papers/{pid}/figures',json=body)
    assert r.status_code==200,r.text
    saved = r.json()
    assert saved['manual'] is True
    found = next(f for f in figures(figure_paper) if f['id']==saved['id'])
    assert found['rect']==body['rect'] and found['caption']==body['caption']
    client.delete(f"/api/papers/{pid}/figures/{saved['id']}")
    assert saved['id'] not in [f['id'] for f in figures(figure_paper)]


def test_correct_hidden_restore_keeps_manual_boundary_and_caption(figure_paper):
    pid = figure_paper['id']
    image = next(f for f in figures(figure_paper) if f['source']=='raster')
    rect = [.1,.1,.7,.35]
    r = client.post(f'/api/papers/{pid}/figures',json={**image,'rect':rect,'caption':'Corrected figure'})
    assert r.status_code==200,r.text
    assert r.json()['corrected'] is True
    client.delete(f"/api/papers/{pid}/figures/{image['id']}")
    assert image['id'] not in [f['id'] for f in figures(figure_paper)]
    assert client.get(f'/api/papers/{pid}/figures/hidden').json()['count']==1
    client.post(f'/api/papers/{pid}/figures/restore',json={'ids':[image['id']]})
    recovered=next(f for f in figures(figure_paper) if f['id']==image['id'])
    assert recovered['rect']==rect and recovered['caption']=='Corrected figure'


def test_hidden_figures_can_be_restored_individually_without_unhiding_others(figure_paper):
    pid = figure_paper['id']
    automatic = [item for item in figures(figure_paper) if not item['manual']][:2]
    assert len(automatic) == 2
    for item in automatic:
        assert client.delete(f"/api/papers/{pid}/figures/{item['id']}").status_code == 200
    hidden = client.get(f'/api/papers/{pid}/figures/hidden').json()
    assert {item['id'] for item in automatic} <= {item['id'] for item in hidden['items']}
    response = client.post(f'/api/papers/{pid}/figures/restore', json={'ids': [automatic[0]['id']]})
    assert response.status_code == 200, response.text
    remaining = client.get(f'/api/papers/{pid}/figures/hidden').json()['items']
    assert automatic[1]['id'] in {item['id'] for item in remaining}
    assert automatic[0]['id'] not in {item['id'] for item in remaining}
    assert client.post(f'/api/papers/{pid}/figures/restore', json={}).status_code == 400
    assert client.post(f'/api/papers/{pid}/figures/restore', json={'ids': [automatic[0]['id']]}).status_code == 409


@pytest.mark.parametrize('changes',[{'page':0},{'page':3},{'page':True},{'rect':[0,0,-.1,.4]}, {'rect':[.8,0,.4,.4]}, {'rect':['x',0,.2,.2]}, {'rect':[0,0,.2]}, {'kind':'script'}])
def test_invalid_regions_are_rejected(figure_paper,changes):
    body={'page':1,'rect':[.1,.1,.3,.3],'kind':'image',**changes}
    assert client.post(f"/api/papers/{figure_paper['id']}/figures",json=body).status_code==400


def test_manual_table_without_grid_does_not_invent_cells(figure_paper):
    pid=figure_paper['id']
    r=client.post(f'/api/papers/{pid}/figures',json={'page':2,'rect':[.08,.5,.85,.15],'kind':'table'})
    assert r.status_code==200,r.text
    assert r.json()['cells']==[]
    assert client.get(f"/api/papers/{pid}/figures/{r.json()['id']}/table.csv").status_code==404


def test_manual_table_uses_selected_grid_and_backup_contains_corrections(figure_paper):
    pid=figure_paper['id']
    r=client.post(f'/api/papers/{pid}/figures',json={'page':1,'rect':[.1,.17,.75,.21],'kind':'table','caption':'Verified table'})
    assert r.status_code==200,r.text
    assert len(r.json()['cells'])==4
    fid=r.json()['id']
    archive=client.get('/api/backup').content
    with tempfile.TemporaryDirectory() as tmp:
        with zipfile.ZipFile(io.BytesIO(archive)) as z:
            path=Path(tmp)/'library.sqlite3';path.write_bytes(z.read('library.sqlite3'))
        with sqlite3.connect(path) as c:
            assert c.execute('SELECT caption FROM figure_regions WHERE id=?',(fid,)).fetchone()[0]=='Verified table'
    client.delete(f'/api/papers/{pid}')
    with connect() as c:
        assert c.execute('SELECT count(*) FROM figure_regions WHERE paper_id=?',(pid,)).fetchone()[0]==0
    restore=client.post('/api/restore',files={'file':('backup.zip',archive,'application/zip')})
    assert restore.status_code==200,restore.text
    assert next(f for f in figures(figure_paper) if f['id']==fid)['caption']=='Verified table'


def test_three_line_table_extracts_cells_without_treating_prose_as_table():
    doc=fitz.open();page=doc.new_page(width=500,height=700)
    page.insert_text((45,45),'Three line table '+uuid.uuid4().hex,fontsize=10)
    page.insert_text((55,110),'Table 2. Three-line results')
    for y in (130,160,250):
        page.draw_line((55,y),(415,y),width=.7)
    expected=[['Method','Score','Count'],['Alpha','0.75','12'],['Beta','0.88','18'],['Gamma','0.91','20']]
    for ri,row in enumerate(expected):
        for ci,value in enumerate(row):
            page.insert_text((61+ci*120,149+ri*30),value,fontsize=10)
    # Similar text columns outside caption/rules must not become a phantom table.
    for ri in range(4):
        page.insert_text((55,400+ri*20),'Ordinary left prose',fontsize=10)
        page.insert_text((270,400+ri*20),'Ordinary right prose',fontsize=10)
    r=client.post('/api/import',files={'file':('three-line.pdf',doc.tobytes(),'application/pdf')})
    doc.close();assert r.status_code==200,r.text
    paper=r.json()['paper']
    try:
        tables=[v for v in figures(paper) if v['kind']=='table']
        assert len(tables)==1
        assert tables[0]['source']=='ruled'
        assert tables[0]['cells']==expected
        assert tables[0]['caption']=='Table 2. Three-line results'
    finally:
        client.delete('/api/papers/'+paper['id'])


def test_adjacent_vector_panels_with_shared_caption_are_one_figure():
    doc=fitz.open();page=doc.new_page(width=500,height=700)
    page.insert_text((45,45),'Multi-panel figure '+uuid.uuid4().hex,fontsize=10)
    page.draw_rect(fitz.Rect(60,130,180,230),color=(.1,.3,.7))
    page.draw_rect(fitz.Rect(200,130,320,230),color=(.1,.3,.7))
    page.insert_text((60,255),'Figure 1. Shared caption for both vector panels')
    r=client.post('/api/import',files={'file':('panels.pdf',doc.tobytes(),'application/pdf')})
    doc.close();assert r.status_code==200,r.text
    paper=r.json()['paper']
    try:
        catalog=figures(paper)
        assert len(catalog)==1 and catalog[0]['source']=='vector'
        assert catalog[0]['rect'][2]>.5
    finally:
        client.delete('/api/papers/'+paper['id'])
