"""Displayed coordinates remain aligned for rotations and scaled PDF UserUnit."""
import hashlib
import uuid

import pymupdf as fitz
import pytest
from api_contract_helpers import create_note
from test_workflows import client
from backend.pdf_coordinates import display_matrix


def rotate_normalized(rect, rotation):
    x,y,w,h=rect
    return {0:[x,y,w,h],90:[1-y-h,x,h,w],180:[1-x-w,1-y-h,w,h],270:[y,1-x-w,h,w]}[rotation]


@pytest.fixture(params=[(r,u) for r in (0,90,180,270) for u in (1,2)])
def rotated_paper(request):
    rotation,unit=request.param
    doc=fitz.open();page=doc.new_page(width=400,height=600)
    page.insert_text((35,30),'Rotation '+uuid.uuid4().hex,fontsize=8)
    page.insert_text((40,60),'Table 1. Rotated table')
    for y in (80,110,140,170):page.draw_line((40,y),(300,y))
    for x in (40,170,300):page.draw_line((x,80),(x,170))
    cells=[['Name','Count'],['Alpha','12'],['Beta','20']]
    for ri,row in enumerate(cells):
        for ci,value in enumerate(row):page.insert_text((48+ci*130,100+ri*30),value)
    image=fitz.Pixmap(fitz.csRGB,120,80,b'\xff\x00\x00'*(120*80),False)
    page.insert_image(fitz.Rect(60,260,180,340),stream=image.tobytes('png'))
    page.insert_text((60,360),'Figure 1. Red image')
    page.insert_text((40,390),'RotationEvidence')
    page.draw_rect(fitz.Rect(50,440,250,540),color=(0,0,1),fill=(0,0,1))
    page.insert_text((50,560),'Figure 2. Blue vector')
    doc.xref_set_key(page.xref,'UserUnit',str(unit));page.set_rotation(rotation)
    page=doc.reload_page(page)
    raw_word=next(w for w in page.get_text('words') if w[4]=='RotationEvidence')
    norm_word=[raw_word[0]/(400*unit),raw_word[1]/(600*unit),(raw_word[2]-raw_word[0])/(400*unit),(raw_word[3]-raw_word[1])/(600*unit)]
    raw=doc.tobytes();doc.close()
    response=client.post('/api/import',files={'file':('rotated.pdf',raw,'application/pdf')})
    assert response.status_code==200,response.text
    paper=response.json()['paper']
    yield {'id':paper['id'],'rotation':rotation,'unit':unit,'cells':cells,'sha':hashlib.sha256(raw).hexdigest(),
           'word':rotate_normalized(norm_word,rotation)}
    client.delete('/api/papers/'+paper['id'])


def test_words_and_search_use_displayed_coordinates(rotated_paper):
    p=rotated_paper;pid=p['id']
    page=client.get(f'/api/papers/{pid}/page/1').json()
    word=next(w for w in page['words'] if w['text']=='RotationEvidence')
    assert [word[k] for k in ('x','y','w','h')]==pytest.approx(p['word'],abs=.000001)
    hit=client.get(f'/api/papers/{pid}/search',params={'q':'RotationEvidence'}).json()[0]
    assert hit['rects'][0]==pytest.approx(p['word'],abs=.000001)
    width,height=(600,400) if p['rotation'] in (90,270) else (400,600)
    assert page['width']==width*p['unit'] and page['height']==height*p['unit']
    x,y,w,h=p['word']
    image=fitz.Pixmap(client.get(f'/api/papers/{pid}/crop',params={'page':1,'x':x,'y':y,'w':w,'h':h,'scale':1}).content)
    assert min(image.samples)<100  # The text crop contains ink, not an unrelated white area.


def test_rotated_figures_and_tables_match_display_and_crop(rotated_paper):
    p=rotated_paper;pid=p['id']
    response=client.get(f'/api/papers/{pid}/figures');assert response.status_code==200,response.text
    figures=response.json()
    table=next(f for f in figures if f['kind']=='table')
    assert table['cells']==p['cells']
    assert table['rect']==pytest.approx(rotate_normalized([.1,80/600,.65,90/600],p['rotation']),abs=.000002)
    raster=next(f for f in figures if f['source']=='raster')
    assert raster['rect']==pytest.approx(rotate_normalized([.15,260/600,.3,80/600],p['rotation']),abs=.000002)
    vector=next(f for f in figures if f['source']=='vector')
    assert vector['rect']==pytest.approx(rotate_normalized([.125,440/600,.5,100/600],p['rotation']),abs=.000002)
    for figure,expected in ((raster,(255,0,0)),(vector,(0,0,255))):
        x,y,w,h=figure['rect']
        response=client.get(f'/api/papers/{pid}/crop',params={'page':1,'x':x,'y':y,'w':w,'h':h,'scale':1})
        assert response.status_code==200,response.text
        image=fitz.Pixmap(response.content)
        assert image.pixel(image.width//2,image.height//2)==expected
    assert hashlib.sha256(client.get(f'/api/papers/{pid}/pdf').content).hexdigest()==p['sha']


def test_manual_table_clip_inverse_rotation_and_persistence(rotated_paper):
    p=rotated_paper;pid=p['id']
    rect=rotate_normalized([.09,78/600,.67,94/600],p['rotation'])
    response=client.post(f'/api/papers/{pid}/figures',json={'page':1,'rect':rect,'kind':'table','caption':'Manually corrected rotation'})
    assert response.status_code==200,response.text
    saved=response.json()
    assert saved['cells']==p['cells']
    assert saved['rect']==pytest.approx(rect)
    found=next(v for v in client.get(f'/api/papers/{pid}/figures').json() if v['id']==saved['id'])
    assert found['cells']==p['cells'] and found['caption']=='Manually corrected rotation'


@pytest.mark.parametrize('rotation',[90,270])
def test_rotated_three_line_table(rotation):
    doc=fitz.open();page=doc.new_page(width=400,height=600)
    page.insert_text((35,30),'Ruled rotation '+uuid.uuid4().hex,fontsize=8)
    page.insert_text((40,60),'Table 2. Three line table')
    for y in (80,110,200):page.draw_line((40,y),(350,y))
    cells=[['Name','Count'],['Alpha','12'],['Beta','20'],['Gamma','25']]
    for ri,row in enumerate(cells):
        for ci,value in enumerate(row):page.insert_text((48+ci*180,100+ri*30),value)
    page.set_rotation(rotation)
    response=client.post('/api/import',files={'file':('ruled.pdf',doc.tobytes(),'application/pdf')});doc.close()
    assert response.status_code==200,response.text
    pid=response.json()['paper']['id']
    try:
        table=next(f for f in client.get(f'/api/papers/{pid}/figures').json() if f['kind']=='table')
        assert table['source']=='ruled' and table['cells']==cells
        assert all(0<=v<=1 for v in table['rect'])
    finally:
        client.delete('/api/papers/'+pid)


def test_annotation_export_preserves_displayed_regions_and_text_direction(rotated_paper):
    p=rotated_paper;pid=p['id']
    highlight=[.12,.15,.22,.04];screenshot=[.52,.2,.2,.14]
    def add(kind,content,**fields):
        response=create_note(client, {'paper_id':pid,'page':1,'kind':kind,'content':content,'color':'blue',**fields})
        assert response.status_code==200,response.text
    add('excerpt','highlight',segments=[{'page':1,'quote':'selected','rects':[highlight]}])
    add('screenshot','screenshot',rects=[screenshot])
    points=[[.18,.56],[.35,.70],[.43,.62]]
    for shape in ('rect','ellipse','line','arrow','pen'):
        add('drawing',shape,geometry={'type':shape,'points':points if shape=='pen' else [points[0],points[-1]]})
    add('text','Horizontal note',geometry={'type':'text','points':[[.15,.8]]})
    response=client.get(f'/api/papers/{pid}/export/pdf');assert response.status_code==200,response.text
    with fitz.open(stream=response.content,filetype='pdf') as doc:
        page=doc[0];rotation=page.rotation;matrix=display_matrix(page);width,height=page.rect.width,page.rect.height
        # PyMuPDF 1.26 also misreports Annot.rect with rotated UserUnit pages.
        # Read annotation geometry in the unrotated view, then use the verified matrix.
        page.set_rotation(0)
        annotations={a.info['content']:a for a in page.annots()}
        assert len(annotations)==8
        def norm_rect(rect):
            r=rect*matrix
            return [r.x0/width,r.y0/height,r.width/width,r.height/height]
        vertices=[fitz.Point(v)*matrix for v in annotations['highlight'].vertices]
        bbox=fitz.Rect(min(v.x for v in vertices),min(v.y for v in vertices),max(v.x for v in vertices),max(v.y for v in vertices))
        assert [bbox.x0/width,bbox.y0/height,bbox.width/width,bbox.height/height]==pytest.approx(highlight,abs=.00001)
        assert norm_rect(annotations['screenshot'].rect)==pytest.approx(screenshot,abs=.012)
        for shape in ('rect','ellipse'):
            assert norm_rect(annotations[shape].rect)==pytest.approx([.18,.56,.25,.06],abs=.012)
        for shape in ('line','arrow'):
            actual=[fitz.Point(v)*matrix for v in annotations[shape].vertices]
            for actual_point,expected in zip(actual,[points[0],points[-1]]):
                assert [actual_point.x/width,actual_point.y/height]==pytest.approx(expected,abs=.00001)
        actual=[fitz.Point(v)*matrix for v in annotations['pen'].vertices[0]]
        for actual_point,expected in zip(actual,points):
            assert [actual_point.x/width,actual_point.y/height]==pytest.approx(expected,abs=.00001)
        text=annotations['Horizontal note']
        assert norm_rect(text.rect)==pytest.approx([.15,.8,min(250/width,.85),min(80/height,.2)],abs=.00001)
        assert text.rotation==(rotation or -1)
        page.set_rotation(rotation)
        text_lines=[line for block in text.get_text('dict')['blocks'] if block['type']==0 for line in block['lines']]
        assert text_lines and text_lines[0]['dir']==pytest.approx((1,0),abs=.001)
    assert hashlib.sha256(client.get(f'/api/papers/{pid}/pdf').content).hexdigest()==p['sha']


def test_multi_page_excerpt_exports_on_each_rotated_source_page():
    doc=fitz.open()
    for rotation in (90,270):
        page=doc.new_page(width=400,height=600)
        page.insert_text((40,60),'Cross-page evidence '+uuid.uuid4().hex)
        doc.xref_set_key(page.xref,'UserUnit','2');page.set_rotation(rotation)
    response=client.post('/api/import',files={'file':('cross-page-rotation.pdf',doc.tobytes(),'application/pdf')});doc.close()
    assert response.status_code==200,response.text
    pid=response.json()['paper']['id']
    rects=[[.1,.2,.25,.04],[.5,.7,.3,.05]]
    try:
        response=create_note(client, {'paper_id':pid,'page':1,'kind':'excerpt','content':'Multi-page',
           'segments':[{'page':i+1,'quote':f'Evidence {i+1}','rects':[r]} for i,r in enumerate(rects)]})
        assert response.status_code==200,response.text
        response=client.get(f'/api/papers/{pid}/export/pdf');assert response.status_code==200,response.text
        with fitz.open(stream=response.content,filetype='pdf') as exported:
            for index,page in enumerate(exported):
                width,height=page.rect.width,page.rect.height;matrix=display_matrix(page);page.set_rotation(0)
                annotations=list(page.annots());assert len(annotations)==1
                vertices=[fitz.Point(v)*matrix for v in annotations[0].vertices]
                x0,y0=min(v.x for v in vertices),min(v.y for v in vertices)
                x1,y1=max(v.x for v in vertices),max(v.y for v in vertices)
                assert [x0/width,y0/height,(x1-x0)/width,(y1-y0)/height]==pytest.approx(rects[index],abs=.00001)
    finally:
        client.delete('/api/papers/'+pid)
