"""Known automatic title badges are removed at ingestion; manual work and archived sources remain exact."""
import json
import zipfile
from pathlib import Path

import pytest

from backend.context import AppContext
from backend.integrations.readpaper.importer import merge_export
from backend.library import records, rules
from backend.library.readpaper_sources import stable


@pytest.fixture
def library(tmp_path):
    ctx=AppContext(Path(__file__).resolve().parents[2],tmp_path/'data')
    ctx.initialize()
    try:yield ctx
    finally:ctx.analysis.close()


def archive(path,docs):
    with zipfile.ZipFile(path,'w') as output:
        output.writestr('data.json',json.dumps({'docFolders':[],'docs':docs}))
    return path


@pytest.mark.parametrize('suffix',['Check for updates','Author Information'])
def test_automatic_badge_is_cleaned_and_exact_original_is_archived(library,tmp_path,suffix):
    title='A source-grounded study of virtual histology'
    doc={'id':'auto','docName':title+' '+suffix,'paperTitle':title+' '+suffix,'metaDoi':'10.1000/source'}
    source=archive(tmp_path/'readpaper.zip',[doc])
    with library.connect() as c:
        assert merge_export(c,source,library.data)['added']==1
        assert c.execute('SELECT title FROM papers').fetchone()[0]==title
        assert json.loads(c.execute('SELECT source_json FROM readpaper_sources').fetchone()[0])==[doc]
    pid=stable('paper','auto')
    records.update_paper(library,pid,{'title':'My own title '+suffix,'expected_fields':{'title':title}})
    with library.connect() as c:assert merge_export(c,source,library.data)['already_imported']==1
    assert library.paper(pid)['title']=='My own title '+suffix


def test_explicit_user_title_wins_without_cleaning(library,tmp_path):
    edited='My intentional title Author Information'
    docs=[{'id':'edited','userEditedDocName':edited,'metaDocName':'Automatic title Check for updates','docName':'Other title'},
          {'id':'meta','metaDocName':'A metadata title Author Information','docName':'Secondary automatic title'},
          {'id':'paper','paper':{'title':'A nested automatic title Check for updates'}}]
    with library.connect() as c:merge_export(c,archive(tmp_path/'readpaper.zip',docs),library.data)
    assert library.paper(stable('paper','edited'))['title']==edited
    assert library.paper(stable('paper','meta'))['title']=='A metadata title'
    assert library.paper(stable('paper','paper'))['title']=='A nested automatic title'


@pytest.mark.parametrize('value',[
    'How Author Information affects bibliographic analysis',
    'Why programs Check for updates while idle',
    'A title check for updates',
    'Author Information',
    'Check for updates',
    'Very long original title '+('unaltered '*160),
    'Original  spacing and special K symbols',
])
def test_uncertain_or_unrelated_title_content_is_not_rewritten(value):
    assert rules.automatic_title(value)==value.strip()


def test_browser_title_judgement_reuses_the_same_cleanup_without_a_dangling_separator():
    assert rules.page_title('A useful article | Author Information')=='A useful article'
    assert rules.page_title('A useful article | Check for updates')=='A useful article'
    assert rules.page_title('A useful article Check for updates')=='A useful article'
    assert rules.automatic_title('A useful article | Author Information')=='A useful article'
    assert not rules.usable_title('Check for updates')
