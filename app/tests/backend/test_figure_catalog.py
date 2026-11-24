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
from test_core_api import client, connect, ctx
from api_contract_helpers import restore_backup, figure_items
from backend.analysis.figures import scan, caption_label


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
    export = ctx.mcp_access.tasks.export_function('table_csv', [figure_paper['id']], None, table['id'])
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
    restore=restore_backup(client, archive, 'backup.zip')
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


# Caption-anchored regions (QA-20261122-001 A01-A06), checked on generated pages with scan() directly.

PROSE = ('Body text of the article continues here with enough words to read as a normal paragraph of prose. '
         'It is set in the regular body size and spans the column like any other running text in a paper.')


def _prose(page, rect, size=10):
    assert page.insert_textbox(rect, PROSE, fontsize=size) >= 0


def _scan(doc):
    return scan(doc, lambda done, total: None)


def _box(item, page):
    # One point of slack absorbs the six-digit rounding of normalized rectangles.
    x, y, w, h = item['rect']
    return fitz.Rect(x*page.rect.width-1, y*page.rect.height-1, (x+w)*page.rect.width+1, (y+h)*page.rect.height+1)


def _png(width, height, value=90):
    image = fitz.Pixmap(fitz.csRGB, fitz.IRect(0, 0, width, height), False)
    image.clear_with(value)
    return image.tobytes('png')


def test_caption_labels_skip_prose_references():
    assert caption_label('Figure 3. Integration of patterns') == ('figure', '3')
    assert caption_label('Fig. 2 | a, Overview') == ('figure', '2')
    assert caption_label('TABLE IV Results') == ('table', 'IV')
    assert caption_label('Table S2: Extra') == ('table', 'S2')
    assert caption_label('表6. HER2对照玻片特性') == ('table', '6')
    assert caption_label('图1\u2003乳腺癌组织学观察') == ('figure', '1')
    for prose in ('Figure 5 shows distances', 'Table 1 summarizes the cohort', 'Figure 3) and', 'Figure is shown',
                  '表 6 所示的细胞系特性', '图2 显示了结果', '表1 中的数据', '图 3 和图 4'):
        assert caption_label(prose) is None


def test_multi_panel_figure_with_one_caption_is_one_complete_item():
    doc = fitz.open()
    _prose(doc.new_page(width=600, height=800), fitz.Rect(50, 60, 550, 700))  # fixes the body font size
    page = doc.new_page(width=600, height=800)
    page.insert_image(fitz.Rect(60, 20, 140, 45), stream=_png(80, 25))  # unrelated graphic above the prose
    _prose(page, fitz.Rect(50, 50, 550, 120))
    page.insert_image(fitz.Rect(60, 150, 200, 260), stream=_png(140, 110))          # panel A (raster)
    page.insert_text((60, 145), 'A', fontsize=9)
    for i in range(4):                                                              # panel B (bars), far right
        page.draw_rect(fitz.Rect(400+i*30, 260-i*25, 420+i*30, 260), color=(.2, .3, .7), fill=(.3, .4, .8))
    page.draw_line((395, 150), (395, 260)); page.draw_line((395, 260), (540, 260))
    page.insert_text((395, 145), 'B', fontsize=9)
    page.insert_text((60, 300), 'Low proximity: worse prognosis', fontsize=7)        # label row between panels
    for k in range(5):                                                              # panel C, 60pt below
        page.draw_line((60+k*80, 420-k*12), (140+k*80, 400-k*12), width=1.2, color=(.8, .1, .1))
    page.insert_text((60, 335), 'C', fontsize=9)
    page.insert_text((60, 450), 'Figure 3. Shared caption for panels A, B and C.', fontsize=9)
    _prose(page, fitz.Rect(50, 480, 550, 560))
    items = _scan(doc)
    figures = [f for f in items if f['caption'].startswith('Figure 3')]
    assert len(figures) == 1 and figures[0]['kind'] == 'image' and figures[0]['source'] == 'mixed'
    box = _box(figures[0], page)
    assert box.contains(fitz.Rect(60, 150, 200, 260)) and box.contains(fitz.Rect(400, 185, 540, 260))
    assert box.y1 >= 419 and box.y0 >= 120 and box.y1 < 440  # every panel; not the prose or the caption
    assert not [f for f in items if f['page'] == 2 and f is not figures[0] and _box(f, page).intersects(box)]


def test_bordered_chart_inside_a_figure_region_is_not_a_table():
    doc = fitz.open()
    page = doc.new_page(width=600, height=800)
    _prose(page, fitz.Rect(50, 40, 550, 110))
    page.insert_text((60, 140), 'Table 1. Real table', fontsize=9)
    for y in (150, 175, 200):
        page.draw_line((60, y), (300, y), width=.7)
    for x in (60, 180, 300):
        page.draw_line((x, 150), (x, 200), width=.7)
    for ri, row in enumerate([['Name', 'Score'], ['Alpha', '0.75']]):
        for ci, value in enumerate(row):
            page.insert_text((66+ci*120, 167+ri*25), value, fontsize=9)
    _prose(page, fitz.Rect(50, 220, 550, 290))
    # A boxed bar chart: frame, grid lines and bars form a lines_strict "table" without a Table caption.
    page.draw_rect(fitz.Rect(80, 320, 380, 520), color=(0, 0, 0), width=.8)
    for y in (360, 400, 440, 480):
        page.draw_line((80, y), (380, y), width=.4)
    for x in (180, 280):
        page.draw_line((x, 320), (x, 520), width=.4)
    for i, top in enumerate((420, 380, 340)):
        page.draw_rect(fitz.Rect(100+i*100, top, 160+i*100, 520), color=(0, 0, 0), fill=(.4, .5, .9))
        page.insert_text((120+i*100, top-4), str(10*(i+1)), fontsize=7)
    page.insert_text((80, 545), 'Figure 2. Bar chart with a bordered plot area.', fontsize=9)
    items = _scan(doc)
    tables = [f for f in items if f['kind'] == 'table']
    assert [t['caption'] for t in tables] == ['Table 1. Real table']
    assert tables[0]['cells'] == [['Name', 'Score'], ['Alpha', '0.75']]
    figure = next(f for f in items if f['caption'].startswith('Figure 2'))
    assert figure['kind'] == 'image' and _box(figure, page).contains(fitz.Rect(80, 320, 380, 520))


def test_row_shaded_table_under_its_caption_is_one_table_with_cells():
    doc = fitz.open()
    page = doc.new_page(width=600, height=800)
    page.insert_text((50, 60), 'TABLE 1. Baseline Characteristics', fontsize=9)
    rows = [['Characteristic', 'Arm A', 'Arm B'], ['Age, years', '58', '61'], ['Female', '180', '185'],
            ['Region', '133', '134'], ['East Asia', '21', '24'], ['Stage IV', '75', '74']]
    page.draw_line((50, 70), (550, 70), width=.6)
    for ri, row in enumerate(rows):
        y = 85+ri*20
        if ri % 2:
            page.draw_rect(fitz.Rect(50, y-13, 550, y+5), color=None, fill=(.9, .9, .92))
        for ci, value in enumerate(row):
            page.insert_text((56+ci*190, y), value, fontsize=8)
    page.insert_text((50, 225), 'Abbreviations: ABC, advanced breast cancer.', fontsize=8)
    _prose(page, fitz.Rect(50, 260, 550, 340))
    items = _scan(doc)
    assert [f['kind'] for f in items] == ['table']
    table = items[0]
    assert table['caption'] == 'TABLE 1. Baseline Characteristics' and table['cells'] == rows
    box = _box(table, page)
    assert box.y0 >= 64 and 190 <= box.y1 < 215  # rows and shading only; the note stays outside


def test_corrections_survive_reanalysis_that_moves_automatic_regions(figure_paper):
    pid = figure_paper['id']
    catalog = figures(figure_paper)
    image = next(f for f in catalog if f['caption'].startswith('Figure 2'))
    table = next(f for f in catalog if f['kind'] == 'table')
    corrected = client.post(f'/api/papers/{pid}/figures', json={**image, 'caption': 'Figure 2. Checked by hand'})
    assert corrected.status_code == 200, corrected.text
    assert client.delete(f"/api/papers/{pid}/figures/{table['id']}").status_code == 200
    manual = client.post(f'/api/papers/{pid}/figures', json={'page': 1, 'rect': [.1, .8, .3, .1], 'kind': 'image'}).json()
    # A newer algorithm returns slightly different rectangles, so no automatic id matches the stored rows.
    automatic = ctx.figures.automatic_state(pid)['result']
    moved = [{**item, 'rect': [item['rect'][0]+.004, item['rect'][1]+.003, item['rect'][2], item['rect'][3]]}
             for item in automatic]
    after = ctx.figures.overlay(pid, moved)
    ids = {f['id'] for f in after}
    assert image['id'] in ids and table['id'] not in ids and manual['id'] in ids
    assert next(f for f in after if f['id'] == image['id'])['caption'] == 'Figure 2. Checked by hand'
    # The moved copies of the corrected and the hidden region do not come back as duplicates.
    assert [f['caption'] for f in after if f['page'] == 2] == ['Figure 2. Checked by hand']
    assert not [f for f in after if f['kind'] == 'table']
    assert table['id'] in {f['id'] for f in ctx.figures.overlay(pid, moved, include_hidden=True)}
    assert client.get(f'/api/papers/{pid}/figures/hidden').json()['count'] == 1
    with connect() as c:
        assert c.execute('SELECT count(*) FROM figure_regions WHERE paper_id=?', (pid,)).fetchone()[0] == 3


def test_pairing_ties_never_depend_on_object_identity():
    # QA 2026-11-22: sorting caption pairs by id(caption) made two tables swap numbers between runs of the same PDF.
    from pathlib import Path
    source = (Path(__file__).resolve().parents[2] / 'backend' / 'analysis' / 'figures.py').read_text(encoding='utf-8')
    assert 'id(caption)' not in source


# figures-3 (HOF-20261122-025): header/footer bars, side captions, captions facing a full-page figure.

def _bar_page(doc):
    page = doc.new_page(width=600, height=800)
    page.draw_rect(fitz.Rect(0, 15, 600, 45), color=None, fill=(.1, .3, .6))                # journal colour bar
    page.insert_text((40, 35), 'Nature Machine Intelligence', fontsize=11, color=(1, 1, 1))  # header words on it
    page.insert_image(fitz.Rect(60, 70, 540, 300), stream=_png(240, 115))                  # figure 25pt under it
    page.insert_text((60, 320), 'Fig. 1 | Overview of the method.', fontsize=9)
    _prose(page, fitz.Rect(50, 350, 550, 450))
    return page


def test_header_bar_is_page_furniture_not_part_of_a_figure():
    doc = fitz.open()
    page = _bar_page(doc)
    items = _scan(doc)
    figure = next(f for f in items if f['caption'].startswith('Fig. 1'))
    box = _box(figure, page)
    assert box.contains(fitz.Rect(60, 70, 540, 300)) and box.y0 >= 44  # the bar and its header words stay out
    assert [f['caption'] for f in items] == ['Fig. 1 | Overview of the method.']  # the bar is no candidate either


def test_side_caption_takes_the_figure_beside_it_and_stops_at_prose():
    doc = fitz.open()
    _prose(doc.new_page(width=600, height=800), fitz.Rect(50, 60, 550, 700))  # fixes the body font size
    page = doc.new_page(width=600, height=800)
    _prose(page, fitz.Rect(50, 60, 550, 150))
    page.insert_image(fitz.Rect(60, 200, 330, 380), stream=_png(135, 90))   # left: the figure
    page.insert_image(fitz.Rect(60, 395, 330, 430), stream=_png(135, 18))   # a strip stacked under it, same side
    caption = fitz.Rect(345, 220, 545, 330)
    assert page.insert_textbox(caption, 'Figure 4. Caption set beside its figure, as some journals do. '
                               'It runs over several short lines next to the image.', fontsize=9) >= 0
    _prose(page, fitz.Rect(50, 480, 550, 600))
    items = _scan(doc)
    figure = next(f for f in items if f['caption'].startswith('Figure 4'))
    box = _box(figure, page)
    assert figure['page'] == 2 and figure['source'] == 'raster'
    assert box.contains(fitz.Rect(60, 200, 330, 430)) and box.x1 < 346 and box.y1 < 480  # not the caption or prose


def test_side_table_caption_takes_the_grid_beside_it():
    doc = fitz.open()
    page = doc.new_page(width=600, height=800)
    _prose(page, fitz.Rect(50, 60, 550, 150))
    assert page.insert_textbox(fitz.Rect(50, 195, 160, 300), 'Table 2. Scores of the three methods on the held-out '
                               'cohort, set to the left of the table.', fontsize=9) >= 0
    for y in (200, 230, 260, 290):
        page.draw_line((180, y), (540, y), width=.7)
    for x in (180, 300, 420, 540):
        page.draw_line((x, 200), (x, 290), width=.7)
    rows = [['Method', 'AUC', 'n'], ['Alpha', '0.75', '120'], ['Beta', '0.88', '118']]
    for ri, row in enumerate(rows):
        for ci, value in enumerate(row):
            page.insert_text((186+ci*120, 219+ri*30), value, fontsize=9)
    _prose(page, fitz.Rect(50, 340, 550, 440))
    tables = [f for f in _scan(doc) if f['kind'] == 'table']
    assert len(tables) == 1 and tables[0]['caption'].startswith('Table 2') and tables[0]['cells'] == rows
    assert _box(tables[0], page).contains(fitz.Rect(181, 201, 539, 289))


def _caption_page(doc, caption):
    page = doc.new_page(width=600, height=800)
    _prose(page, fitz.Rect(50, 60, 550, 300))
    page.insert_text((50, 330), caption, fontsize=9)
    _prose(page, fitz.Rect(50, 360, 550, 600))
    return page


def _full_page_figure(doc):
    page = doc.new_page(width=600, height=800)
    page.insert_image(fitz.Rect(40, 60, 560, 740), stream=_png(260, 340))
    return page


def test_caption_facing_a_full_page_figure_pairs_and_each_page_lends_once():
    doc = fitz.open()
    _caption_page(doc, 'Figure 2. Legend printed on the page before its figure.')
    _full_page_figure(doc)
    _caption_page(doc, 'Figure 3. A second caption that finds no figure of its own.')
    items = _scan(doc)
    captioned = [(f['page'], f['caption'][:8]) for f in items if f['caption']]
    # The item stays on the figure's page with the caption from page 1; page 2 is not lent again to Figure 3.
    assert captioned == [(2, 'Figure 2')]
    assert next(f for f in items if f['caption'])['source'] == 'raster'


def test_caption_with_a_region_on_its_own_page_is_not_paired_across_pages():
    doc = fitz.open()
    page = doc.new_page(width=600, height=800)
    page.insert_image(fitz.Rect(60, 80, 540, 300), stream=_png(240, 110))
    page.insert_text((60, 320), 'Figure 1. A figure on the same page as its caption.', fontsize=9)
    _prose(page, fitz.Rect(50, 350, 550, 600))
    _full_page_figure(doc)  # uncaptioned; must not take Figure 1
    _prose(doc.new_page(width=600, height=800), fitz.Rect(50, 60, 550, 700))
    # A page with a figure caption of its own does not lend its figure, even when its own caption found nothing.
    _caption_page(doc, 'Figure 2. Caption with nothing near it.')
    lender = doc.new_page(width=600, height=800)
    lender.insert_image(fitz.Rect(40, 60, 560, 500), stream=_png(260, 220))
    _prose(lender, fitz.Rect(50, 520, 550, 600))  # its own caption is cut off from the figure by prose
    lender.insert_text((50, 630), 'Figure 5. A caption of this page that found nothing.', fontsize=9)
    items = _scan(doc)
    assert [(f['page'], f['caption'][:8]) for f in items if f['caption']] == [(1, 'Figure 1')]
    assert sorted(f['page'] for f in items if not f['caption']) == [2, 5]


def test_figures_3_scan_is_deterministic():
    doc = fitz.open()
    _bar_page(doc)
    _caption_page(doc, 'Figure 2. Legend printed on the page before its figure.')
    _full_page_figure(doc)
    data = doc.tobytes()
    runs = []
    for _ in range(2):
        with fitz.open(stream=data, filetype='pdf') as copy:
            runs.append(json.dumps(_scan(copy), sort_keys=True))
    assert runs[0] == runs[1]


def test_decision_trace_records_each_caption_and_never_changes_results():
    doc = fitz.open()
    _bar_page(doc)
    _caption_page(doc, 'Figure 2. Legend printed on the page before its figure.')
    _full_page_figure(doc)
    page = doc.new_page(width=600, height=800)  # several large graphics no caption takes
    for y in (60, 300, 540):
        page.insert_image(fitz.Rect(60, y, 300, y+200), stream=_png(120, 100))
    data = doc.tobytes()
    with fitz.open(stream=data, filetype='pdf') as copy:
        plain = _scan(copy)
    trace = []
    with fitz.open(stream=data, filetype='pdf') as copy:
        traced = scan(copy, lambda done, total: None, trace)
    assert traced == plain
    assert sorted(f['page'] for f in plain if not f['caption']) == [4, 4, 4]
    decisions = {(e['page'], e['step'], e['result']) for e in trace}
    assert (1, 'b figure', 'paired') in decisions and (2, '6 facing page', 'paired') in decisions
    assert (4, '5 uncaptioned', 'kept') in decisions


# Table fixes (QA-20261122-001 box annotation; ENG-20261123-005): caption side per document, rules in pieces, parts, bilingual.

def _ruled(page, x0, x1, ys, rows, pieces=1, size=9):
    """A three-line style table: full rules at ys (each drawn in `pieces` touching segments) and text rows."""
    for y in ys:
        step = (x1-x0)/pieces
        for i in range(pieces):
            page.draw_line((x0+i*step, y), (x0+(i+1)*step, y), width=.6)
    top = ys[0]
    for r, row in enumerate(rows):
        for c, value in enumerate(row):
            page.insert_text((x0+4+c*(x1-x0)/len(row), top+14+r*16), value, fontsize=size)


ROWS = [['Method', 'AUC', 'n'], ['Alpha', '0.75', '120'], ['Beta', '0.88', '118'], ['Gamma', '0.91', '97']]


def test_tables_with_captions_below_them_are_found_and_kept_apart():
    doc = fitz.open()
    page = doc.new_page(width=600, height=800)
    _ruled(page, 60, 540, [60, 78, 130], ROWS)
    page.insert_text((60, 145), 'Table 1. Scores with the caption under the table.', fontsize=9)
    _ruled(page, 60, 540, [200, 218, 270], ROWS)
    page.insert_text((60, 285), 'Table 2. A second table, caption under it too.', fontsize=9)
    _prose(page, fitz.Rect(50, 330, 550, 450))
    trace = []
    items = scan(doc, lambda done, total: None, trace)
    tables = {f['caption'][:7]: _box(f, page) for f in items if f['kind'] == 'table'}
    assert set(tables) == {'Table 1', 'Table 2'}
    assert tables['Table 1'].contains(fitz.Rect(61, 61, 539, 129)) and tables['Table 1'].y1 < 140
    assert tables['Table 2'].contains(fitz.Rect(61, 201, 539, 269)) and tables['Table 2'].y0 > 150
    assert {'page': 0, 'step': '1 layout', 'result': 'below', 'why': 'table captions sit below their tables'} in trace


def test_a_table_in_two_side_by_side_halves_is_one_table():
    doc = fitz.open()
    page = doc.new_page(width=600, height=800)
    page.insert_text((60, 70), 'Table 3. Two halves printed side by side under one caption.', fontsize=9)
    page.draw_line((60, 80), (540, 80), width=.6)  # one rule across both halves
    _ruled(page, 60, 290, [92, 110, 170], ROWS)
    _ruled(page, 310, 540, [92, 110, 170], ROWS)
    _prose(page, fitz.Rect(50, 220, 550, 330))
    tables = [f for f in _scan(doc) if f['kind'] == 'table']
    assert len(tables) == 1 and _box(tables[0], page).contains(fitz.Rect(61, 81, 539, 169))


def test_rules_drawn_in_pieces_make_one_full_width_table():
    doc = fitz.open()
    page = doc.new_page(width=600, height=800)
    page.insert_text((60, 50), 'Table 4. Rules drawn one segment per column.', fontsize=9)
    _ruled(page, 60, 540, [60, 78, 130], ROWS, pieces=6)  # each segment 80pt; a short column underline too
    page.draw_line((380, 74), (430, 74), width=.4)
    _prose(page, fitz.Rect(50, 180, 550, 280))
    tables = [f for f in _scan(doc) if f['kind'] == 'table']
    assert len(tables) == 1 and _box(tables[0], page).contains(fitz.Rect(61, 61, 539, 129))


def test_bilingual_caption_is_one_caption_and_takes_the_table_not_the_prose():
    doc = fitz.open()
    page = doc.new_page(width=600, height=800)
    _prose(page, fitz.Rect(50, 40, 550, 140), size=8)
    page.insert_text((60, 160), '表 3 评价标准', fontsize=9, fontname='china-s')
    page.insert_text((60, 171), 'Table 3 The evaluation criteria', fontsize=9)
    _ruled(page, 60, 540, [180, 198, 250], ROWS)
    tables = [f for f in _scan(doc) if f['kind'] == 'table']
    assert len(tables) == 1 and '\n' in tables[0]['caption']
    box = _box(tables[0], page)
    assert box.contains(fitz.Rect(61, 181, 539, 249)) and box.y0 > 150


def test_chart_gridlines_are_not_a_ruled_table():
    doc = fitz.open()
    page = doc.new_page(width=600, height=800)
    page.insert_text((60, 50), 'Table 5. A table caption above a bar chart that has gridlines.', fontsize=9)
    for y in (70, 100, 130, 160, 190):
        page.draw_line((60, y), (540, y), width=.3)
    for i in range(12):
        page.draw_rect(fitz.Rect(70+i*38, 190-20-i*5, 90+i*38, 190), color=None, fill=(.3, .5, .8))
    assert not [f for f in _scan(doc) if f['kind'] == 'table' and f['source'] == 'ruled']


def test_a_caption_stored_in_one_block_with_its_table_ends_at_the_rule_under_it():
    # QA-20261122-001 round 2: the PDF keeps the caption and the table's rows in one text block.
    doc = fitz.open()
    page = doc.new_page(width=600, height=800)
    text = 'Table 2: Ablation results with the caption glued to the table text.\n' + '\n'.join(
        '    '.join(row) for row in ROWS)
    page.insert_text((60, 100), text, fontsize=9, lineheight=1.4)
    assert len(page.get_text('blocks')) == 1, 'the test needs caption and rows in one block'
    for y in (103, 115.5, 140.5, 153):  # rules under the caption, under the header, a midrule, bottom
        page.draw_line((55, y), (545, y), width=.6)
    _prose(page, fitz.Rect(50, 300, 550, 420))
    tables = [f for f in _scan(doc) if f['kind'] == 'table']
    assert len(tables) == 1 and tables[0]['caption'].startswith('Table 2: Ablation results')
    assert 'Gamma' not in tables[0]['caption'], 'the rows are the table, not the caption'
    box = _box(tables[0], page)
    assert box.y0 > 95 and box.contains(fitz.Rect(60, 104, 200, 152))  # the caption line (90-103) stays out


def test_a_bare_table_number_takes_its_title_and_a_table_printed_as_outlines_is_found():
    # IEEE style: "TABLE V" and its title are separate blocks; the table itself is drawn glyph by glyph, so
    # there is no text to read under the rules (QA-20261122-001 round 2).
    doc = fitz.open()
    page = doc.new_page(width=600, height=800)
    page.insert_text((280, 60), 'TABLE V', fontsize=8)
    page.insert_text((150, 72), 'C-INDEX COMPARISON OF THE SAME SETTINGS ON THREE DATASETS', fontsize=8)
    for y in (80, 92, 150):
        page.draw_line((80, y), (520, y), width=.6)
    for row in range(6):  # glyph outlines: small filled shapes, no text
        for col in range(5):
            page.draw_rect(fitz.Rect(90+col*85, 84+row*10, 140+col*85, 90+row*10), color=None, fill=(0, 0, 0))
    _prose(page, fitz.Rect(50, 250, 550, 380))
    trace = []
    items = scan(doc, lambda done, total: None, trace)
    tables = [f for f in items if f['kind'] == 'table']
    assert len(tables) == 1 and tables[0]['caption'] == 'TABLE V\nC-INDEX COMPARISON OF THE SAME SETTINGS ON THREE DATASETS'
    assert _box(tables[0], page).contains(fitz.Rect(90, 84, 480, 140)) and _box(tables[0], page).y0 > 75
    assert any(t['step'] == 'e picture table' and t['result'] == 'paired' for t in trace)


def test_a_title_line_starting_with_a_digit_still_makes_a_caption():
    assert caption_label('TABLE 7\n1:1 verification on IJB-B and IJB-C.') == ('table', '7')
    assert caption_label('Table 2\nshows that the model ...') is None  # prose continues on the next line
    assert caption_label('Table 2 1:1 verification') is None


def _outlined_table(page, top, rows=5):
    """A table drawn as glyph outlines (small filled shapes, no text) between a top and a bottom rule."""
    page.draw_line((80, top), (520, top), width=.6)
    for row in range(rows):
        for col in range(5):
            page.draw_rect(fitz.Rect(90+col*85, top+4+row*10, 140+col*85, top+10+row*10), color=None, fill=(0, 0, 0))
    page.draw_line((80, top+8+rows*10), (520, top+8+rows*10), width=.6)


def test_picture_tables_over_their_captions_keep_their_own_numbers():
    # QA-20261122-001 round 2: tables printed as pictures, each caption under its table; looking down from a
    # caption would give it the next caption's table, so the page's direction is the one that pairs every caption.
    doc = fitz.open()
    page = doc.new_page(width=600, height=800)
    for n, top in enumerate((80, 200, 320), 1):
        _outlined_table(page, top)
        page.insert_text((80, top+70), 'Table %d. Results printed as a picture, caption under the table.' % n, fontsize=8)
    _prose(page, fitz.Rect(50, 450, 550, 560))
    tables = {f['caption'][:7]: _box(f, page) for f in _scan(doc) if f['kind'] == 'table'}
    assert set(tables) == {'Table 1', 'Table 2', 'Table 3'}
    for n, top in enumerate((80, 200, 320), 1):
        box = tables['Table %d' % n]
        assert box.contains(fitz.Rect(90, top+4, 480, top+50)) and box.y1 < top+64, (n, box)


def test_a_caption_printed_inside_its_tables_frame_takes_that_table():
    # Radiology style: the caption bar sits inside the table's frame, two such tables side by side.
    doc = fitz.open()
    page = doc.new_page(width=600, height=800)
    for x0, x1, n in ((50, 280, 2), (310, 550, 3)):
        page.insert_text((x0+6, 92), 'Table %d' % n, fontsize=9)
        page.insert_text((x0+6, 104), 'Title of table %d over its rows' % n, fontsize=8)
        page.draw_rect(fitz.Rect(x0, 82, x1, 200), color=None, fill=(.9, .9, .95), overlay=False)  # shaded frame
        _ruled(page, x0, x1, [86, 112, 130, 190], ROWS)  # the frame's top rule runs through the caption bar
    _prose(page, fitz.Rect(50, 300, 550, 420))
    trace = []
    tables = {f['caption'][:7]: _box(f, page) for f in scan(doc, lambda done, total: None, trace) if f['kind'] == 'table'}
    assert set(tables) == {'Table 2', 'Table 3'}
    assert tables['Table 2'].x1 < 300 and tables['Table 3'].x0 > 290
    assert [t['why'] for t in trace if t['step'] == 'a line table'] == ['ruled table 0pt away'] * 2


def test_a_table_stored_as_one_text_block_is_found_whole_and_kept_from_the_caption_above():
    # A table without rules whose rows are one text block, caption under each table. The upper caption must not
    # take the lower table's rows: they sit closer to their own caption than to it.
    doc = fitz.open()
    page = doc.new_page(width=600, height=800)
    for r, cells in enumerate((('Name', 'A', 'B'), ('Base', '0.1', '0.2'))):
        for x, cell in zip((80, 180, 260), cells):
            page.insert_text((x, 90+r*9), cell, fontsize=7)
    page.insert_text((60, 116), 'Table 1. Small table above.', fontsize=8)
    for r in range(4):  # cells written one by one: one text block, four cells on each baseline
        for c, x in enumerate((80, 180, 260, 340)):
            page.insert_text((x, 142+r*9), 'Method %d' % (r+1) if c == 0 else '0.%d%d' % (r, c), fontsize=7)
    page.insert_text((60, 186), 'Table 2. A table printed as one block of text.', fontsize=8)
    _prose(page, fitz.Rect(50, 300, 550, 420))
    trace = []
    tables = {f['caption'][:7]: _box(f, page) for f in scan(doc, lambda done, total: None, trace) if f['kind'] == 'table'}
    assert set(tables) == {'Table 1', 'Table 2'}
    assert tables['Table 1'].y1 < 112 and tables['Table 1'].y0 < 84, tables['Table 1']
    assert tables['Table 2'].y0 > 120 and tables['Table 2'].y1 > 160, tables['Table 2']
