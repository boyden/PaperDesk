"""ReadTools tests use only a private synthetic SQLite file and injected readers."""
import json
import sqlite3
from contextlib import contextmanager

import pytest
from backend.integrations.mcp.reads import ReadTools, READ_TOOLS, revision


CONNECTION = {'id': 'synthetic-client', 'name': 'Unit client', 'scopes': ['read'], 'scope_revision': 'scope-1'}
RUNTIME = {'installation_id': 'synthetic-installation', 'server_version': 'test-build', 'tools': list(READ_TOOLS)}


@pytest.fixture
def reads(tmp_path):
    path = tmp_path / 'synthetic.sqlite3'
    with sqlite3.connect(path) as c:
        c.executescript('''
          CREATE TABLE papers(id TEXT PRIMARY KEY,title TEXT,authors TEXT,year TEXT,journal TEXT,doi TEXT,
            tags TEXT,status TEXT,importance INTEGER,updated REAL,created REAL,last_read_at REAL,pages INTEGER,
            filename TEXT,fulltext TEXT,abstract TEXT,takeaway TEXT,folder_id TEXT,page INTEGER,read_offset REAL,reading_progress REAL);
          CREATE TABLE notes(id TEXT PRIMARY KEY,paper_id TEXT,page INTEGER,kind TEXT,content TEXT,quote TEXT,
            rects TEXT,segments TEXT,geometry TEXT,tags TEXT,color TEXT,created REAL,updated REAL,sort_order REAL,anchor_sha TEXT);
          CREATE TABLE translation_task_notes(note_id TEXT,paper_id TEXT,task_token TEXT,provider TEXT,target TEXT,model TEXT,source_json TEXT DEFAULT '{}');
          CREATE TABLE note_history(seq INTEGER PRIMARY KEY,paper_id TEXT,before_json TEXT,after_json TEXT,undone INTEGER);
          CREATE TABLE folders(id TEXT PRIMARY KEY,name TEXT,parent_id TEXT);
          CREATE TABLE paper_folders(paper_id TEXT,folder_id TEXT);
        ''')
        c.execute('INSERT INTO folders VALUES(?,?,?)', ('folder', 'Synthetic folder', None))
        for index in range(25):
            pid = f'{index:032x}'
            c.execute('INSERT INTO papers VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', (pid, f'Title {index:02}', 'Researcher', str(2020+index%3), 'Journal', f'10.0/{index}', json.dumps(['a', 'b'] if index%2 == 0 else ['a']), 'reading' if index%2 == 0 else 'unread', int(index%2 == 0), index//2, index, index, 5, 'private-name.pdf', 'NEVER RETURN PDF FULLTEXT', 'Long abstract', 'Why read it', '', 2, .5, 30))
            c.execute('INSERT INTO notes(id,paper_id,page,kind,content,quote,rects,segments,geometry,tags,color,created,updated,sort_order) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', (f'note-{index:02}', pid, 2, 'excerpt', ('personal analysis '+str(index)+' ') * 30, 'Real stored source '+str(index), json.dumps([[.1,.2,.3,.04]]), '[]', '{}', json.dumps(['tag']), 'yellow', index//2, index, 0))
        c.execute('INSERT INTO paper_folders VALUES(?,?)', ('0'*32, 'folder'))
        c.execute('INSERT INTO translation_task_notes VALUES(?,?,?,?,?,?,?)', ('note-00','0'*32,'saved-task','microsoft','zh','','{}'))
        c.execute('INSERT INTO note_history VALUES(?,?,?,?,?)', (1,'0'*32,'[]','[]',0))
        c.execute('ALTER TABLE papers ADD COLUMN sha256 TEXT')  # the current PDF a note anchor is compared with (PD-REF-003)
    state = {'writes': [], 'calls': {'library': 0, 'memberships': 0, 'unpack': 0}, 'path': path}

    @contextmanager
    def connect():
        c = sqlite3.connect('file:'+str(path)+'?mode=ro', uri=True)
        c.row_factory = sqlite3.Row
        def authorizer(action, one, two, database, trigger):
            if action in {sqlite3.SQLITE_INSERT,sqlite3.SQLITE_UPDATE,sqlite3.SQLITE_DELETE,sqlite3.SQLITE_CREATE_TABLE,sqlite3.SQLITE_DROP_TABLE,sqlite3.SQLITE_ALTER_TABLE}:
                state['writes'].append((action,one));return sqlite3.SQLITE_DENY
            return sqlite3.SQLITE_OK
        c.set_authorizer(authorizer)
        try:
            yield c
        finally:
            c.close()

    def unpack(row):
        state['calls']['unpack'] += 1
        value = dict(row)
        for key in ('tags','rects','segments','geometry'):
            if key in value:
                value[key] = json.loads(value[key])
        value.pop('fulltext',None)
        return value

    def library_rows(c,identifier=None):
        state['calls']['library'] += 1
        rows = [unpack(row) for row in c.execute('SELECT * FROM papers' + (' WHERE id=?' if identifier else ''), (identifier,) if identifier else ())]
        for row in rows:
            row['note_count'] = c.execute('SELECT count(*) FROM notes WHERE paper_id=?',(row['id'],)).fetchone()[0]
            row['secret'] = 'MUST NOT EXPOSE UNKNOWN FIELDS'
            row['absolute_path'] = '/private/do-not-return'
        return rows

    def memberships(c,papers):
        state['calls']['memberships'] += 1
        for row in papers:
            row['folder_ids'] = [item[0] for item in c.execute('SELECT folder_id FROM paper_folders WHERE paper_id=?',(row['id'],))]
        return papers

    state['tools'] = ReadTools(connect=connect,library_rows=library_rows,memberships=memberships,unpack=unpack)
    state['call'] = lambda name,args={},connection=CONNECTION,runtime=RUNTIME: state['tools'].call_read_tool(name,args,connection,runtime)
    yield state
    assert state['writes'] == []


def data(result):
    assert result['ok'] is True, result
    assert result['status'] == 'succeeded' and result['error'] is None
    assert 'operation_id' not in result
    return result['data']


def mutate(reads,sql,args=()):
    # Fixture setup between independent read calls, never the production reader.
    with sqlite3.connect(reads['path']) as c:
        c.execute(sql,args)


def test_status_whitelists_runtime_and_connection_without_opening_database(reads):
    connection = {**CONNECTION,'secret':'PRIVATE CONNECTION SECRET'}
    runtime = {**RUNTIME,'api_key':'PRIVATE RUNTIME SECRET','data_dir':'/private/path','tools':['get_status','unimplemented_tool']}
    result = data(reads['call']('get_status',{},connection,runtime))
    assert result['connection_id'] == CONNECTION['id'] and result['scope_revision'] == 'scope-1'
    assert result['installation_id'] == RUNTIME['installation_id'] and result['tools'] == ['paperdesk_get_status']
    assert result['limitations']['implemented_tools'] == ['paperdesk_get_status']
    assert reads['calls']['library'] == 0
    assert 'SECRET' not in json.dumps(result) and '/private' not in json.dumps(result)


@pytest.mark.parametrize('organize', [False, True])
def test_status_reports_current_bounded_request_identity_without_changing_permissions_or_reading_library(reads, organize):
    connection = {**CONNECTION, 'scopes': ['read', 'organize'] if organize else ['read']}
    result = data(reads['call']('get_status', {}, connection, RUNTIME))
    writes = result['limitations']['writes']
    if organize:
        assert writes == {
            'request_id': 'r1.<13-digit Unix milliseconds>.<32 lowercase random hex>; generate once per intended action and reuse only for the same payload; unknown keys dated in the future or at least 30 days ago cannot start new execution',
            'operation_retention_days': 30,
            'ui_refresh': 'not_pushed; open pages show the change after their next reload',
        }
        assert '8-128' not in writes['request_id']
    else:
        assert writes is None
    assert reads['calls'] == {'library': 0, 'memberships': 0, 'unpack': 0}
    assert reads['writes'] == []


@pytest.mark.parametrize('scopes',[[],['write'],'read',None])
def test_read_scope_is_required_even_when_tool_was_discovered(reads,scopes):
    result=reads['call']('list_papers',{}, {**CONNECTION,'scopes':scopes})
    assert result['error']['code']=='PERMISSION_DENIED' and reads['calls']['library']==0


@pytest.mark.parametrize('name,args',[
    ('paperdesk_list_papers',{}),('list_papers',{'unexpected':1}),('get_status',{'limit':1}),
    ('get_paper',{}),('get_note',{'note_id':''}),('get_paper',{'paper_id':1}),('list_notes',{'paper_id':None}),
    ('list_papers',{'limit':True}),('list_papers',{'limit':0}),('list_papers',{'limit':1.0}),
    ('list_papers',{'importance_min':6}),('list_papers',{'importance_min':True}),('list_papers',{'starred':True}),('list_papers',{'sort':'title'}),('list_papers',{'status':'read'}),
    ('list_notes',{'kinds':['excerpt','excerpt']}),('list_notes',{'kinds':['unknown']}),
    ('list_notes',{'tags':'tag'}),('list_notes',{'tags':['tag','tag']}),('list_notes',{'color':[]}),('list_notes',{'color':'none'}),
])
def test_strict_arguments_reject_invalid_types_unknown_fields_and_duplicate_arrays(reads,name,args):
    result=reads['call'](name,args)
    assert result['ok'] is False and result['error']['code']=='VALIDATION_ERROR'
    assert reads['calls']['library']==0


def test_limit_over_100_is_distinct_and_default_is_20(reads):
    assert reads['call']('list_papers',{'limit':101})['error']['code']=='LIMIT_EXCEEDED'
    result=data(reads['call']('list_papers'))
    assert result['total']==25 and len(result['items'])==20 and result['next_cursor']
    assert result['sort']=='updated_desc' and result['filters']=={}
    assert all('fulltext' not in row and 'abstract' not in row and 'filename' not in row and 'secret' not in row for row in result['items'])
    assert all(row['revision'] and row['ref'] and row['paper_id'] for row in result['items'])


def test_paper_pagination_is_complete_and_stable_for_equal_values(reads):
    ids=[];args={'limit':7}
    while True:
        result=data(reads['call']('list_papers',args));ids += [row['paper_id'] for row in result['items']]
        if not result['next_cursor']:
            break
        args={'limit':7,'cursor':result['next_cursor']}
    assert len(ids)==len(set(ids))==25
    assert ids[:3]==[f'{24:032x}',f'{22:032x}',f'{23:032x}']
    assert reads['calls']['library'] and reads['calls']['memberships'] and reads['calls']['unpack']


def test_filters_use_actual_memberships_all_tags_and_reading_state(reads):
    result=data(reads['call']('list_papers',{'folder_id':'folder','tags':['b','a'],'importance_min':1,'status':'reading','query':'researcher'}))
    assert [row['paper_id'] for row in result['items']]==['0'*32]
    assert result['filters']['tags']==['a','b']
    assert reads['call']('list_papers',{'folder_id':'missing'})['error']['code']=='NOT_FOUND'
    assert data(reads['call']('list_papers',{'query':'absent'}))['items']==[]


@pytest.mark.parametrize('change',[
    ('UPDATE papers SET title=? WHERE id=?',('Changed title','0'*32)),
    ('UPDATE notes SET content=? WHERE id=?',('Changed note without a timestamp bump','note-00')),
    ('UPDATE note_history SET undone=1',()),
    ('UPDATE folders SET name=?',('Changed folder',)),
])
def test_any_observable_library_snapshot_change_expires_the_cursor(reads,change):
    first=data(reads['call']('list_papers',{'limit':1}));mutate(reads,*change)
    result=reads['call']('list_papers',{'limit':1,'cursor':first['next_cursor']})
    assert result['ok'] is False and result['error']['code']=='CURSOR_EXPIRED'
    assert result['error']['details']['action']=='restart_listing'


def test_cursor_rejects_query_sort_connection_scope_or_installation_changes_and_malformed_payloads(reads):
    cursor=data(reads['call']('list_papers',{'limit':1}))['next_cursor']
    for args,connection,runtime in [
        ({'query':'Title','cursor':cursor},CONNECTION,RUNTIME),
        ({'sort':'title_asc','cursor':cursor},CONNECTION,RUNTIME),
        ({'cursor':cursor},{**CONNECTION,'id':'another'},RUNTIME),
        ({'cursor':cursor},{**CONNECTION,'scope_revision':'scope-2'},RUNTIME),
        ({'cursor':cursor},CONNECTION,{**RUNTIME,'installation_id':'another-installation'}),
    ]:
        assert reads['call']('list_papers',args,connection,runtime)['error']['code']=='CURSOR_EXPIRED'
    for invalid in ['nonsense',cursor[:-1]+'x','x'*5000]:
        assert reads['call']('list_papers',{'cursor':invalid})['error']['code']=='VALIDATION_ERROR'


def test_get_paper_resolves_stable_id_and_never_returns_path_fulltext_or_unknown_columns(reads):
    result=data(reads['call']('get_paper',{'paper_id':('0'*32)}))
    assert result['paper']['paper_id']=='0'*32 and 'short_id' not in result['paper']
    assert result['reader_url']=='/papers/'+('0'*32) and result['paper']['folder_ids']==['folder']
    assert result['paper']['abstract']=='Long abstract' and result['paper']['has_pdf'] is True
    assert result['ref'].startswith('paperdesk://papers/'+'0'*32+'/metadata?revision=')
    assert result['revision']==revision(result['paper']) and result['history_revision']
    serialized=json.dumps(result)
    assert 'private-name' not in serialized and 'NEVER RETURN' not in serialized and 'MUST NOT EXPOSE' not in serialized and '/private' not in serialized
    assert reads['call']('get_paper',{'paper_id':'missing'})['error']['code']=='NOT_FOUND'


def test_getters_only_unpack_the_requested_paper_or_note_not_every_note_body(reads):
    before=reads['calls']['unpack']
    data(reads['call']('get_paper',{'paper_id':('0'*32)}))
    assert reads['calls']['unpack']-before==1
    before=reads['calls']['unpack']
    data(reads['call']('get_note',{'note_id':'note-00'}))
    assert reads['calls']['unpack']-before==2


def test_note_lists_are_lightweight_while_get_note_returns_body_and_real_sources(reads):
    result=data(reads['call']('list_notes',{'paper_id':('0'*32),'kinds':['excerpt'],'tags':['tag'],'color':'yellow','query':'personal analysis'}))
    assert result['sort']=='created_desc' and result['filters']['paper_id']=='0'*32 and result['total']==1
    item=result['items'][0]
    assert item['note_id']=='note-00' and len(item['summary'])==240 and item['summary_truncated'] is True
    assert not {'content','quote','rects','segments','geometry'} & set(item)
    full=data(reads['call']('get_note',{'note_id':'note-00'}))
    assert full['note']['note_id']=='note-00' and len(full['note']['content'])>240
    assert full['note']['source_provider']=='microsoft' and full['note']['translation_target']=='zh'
    assert full['revision']==item['revision'] and full['refs'][0]['ref']==item['source_summary'][0]['ref']
    assert full['refs'][0]['paper_id']=='0'*32 and full['refs'][0]['page']==2 and full['refs'][0]['quote']=='Real stored source 0'
    assert full['refs'][0]['rects']==[[.1,.2,.3,.04]] and full['refs'][0]['precision']=='region'
    assert full['refs'][0]['ref'].startswith('note-source:'+'0'*32+':note-00:2:0:')
    assert full['history_revision']==data(reads['call']('get_paper',{'paper_id':('0'*32)}))['history_revision']


def test_note_pagination_is_stable_and_body_changes_invalidate_revision_and_cursor(reads):
    first=data(reads['call']('list_notes',{'limit':2}))
    assert [item['note_id'] for item in first['items']]==['note-24','note-22']
    second=data(reads['call']('list_notes',{'limit':3,'cursor':first['next_cursor']}))
    assert [item['note_id'] for item in second['items']]==['note-23','note-20','note-21']
    old=data(reads['call']('get_note',{'note_id':'note-00'}))
    mutate(reads,'UPDATE notes SET content=? WHERE id=?',('Explicit new thought','note-00'))
    updated=data(reads['call']('get_note',{'note_id':'note-00'}))
    assert old['revision']!=updated['revision'] and old['refs'][0]['ref']!=updated['refs'][0]['ref']
    assert reads['call']('list_notes',{'limit':2,'cursor':first['next_cursor']})['error']['code']=='CURSOR_EXPIRED'


def test_unknown_page_and_unanchored_personal_content_do_not_invent_sources(reads):
    mutate(reads,'UPDATE notes SET page=0,quote=?,rects=?,segments=? WHERE id=?',('Stored quote','[]','[]','note-00'))
    assert data(reads['call']('get_note',{'note_id':'note-00'}))['refs']==[]
    mutate(reads,'UPDATE notes SET page=2,quote=?,content=? WHERE id=?',('', 'My personal interpretation','note-00'))
    result=data(reads['call']('get_note',{'note_id':'note-00'}))
    assert result['refs']==[] and result['note']['page']==2


def test_cross_page_source_segments_keep_real_pages_and_missing_geometry_is_page_level(reads):
    segments=[{'page':1,'quote':'First page exact source','rects':[]},{'page':4,'quote':'Other page','rects':[[.2,.3,.4,.05]]}]
    mutate(reads,'UPDATE notes SET segments=? WHERE id=?',(json.dumps(segments),'note-00'))
    refs=data(reads['call']('get_note',{'note_id':'note-00'}))['refs']
    assert [ref['page'] for ref in refs]==[1,4] and [ref['segment_index'] for ref in refs]==[0,1]
    assert refs[0]['precision']=='page' and refs[0]['rects']==[] and refs[0]['quote']==segments[0]['quote']
    assert refs[1]['precision']=='region'


def test_malformed_stored_geometry_is_not_claimed_as_a_precise_ref(reads):
    mutate(reads,'UPDATE notes SET rects=?,geometry=? WHERE id=?',(json.dumps([[-1,0,1,1]]),json.dumps({'type':'invented','points':[[0,0]]}),'note-00'))
    result=data(reads['call']('get_note',{'note_id':'note-00'}))
    assert result['note']['rects']==[[-1,0,1,1]]
    assert result['refs'][0]['precision']=='page' and result['refs'][0]['rects']==[] and result['refs'][0]['geometry']=={}
    mutate(reads,'UPDATE notes SET quote=? WHERE id=?',('', 'note-00'))
    assert data(reads['call']('get_note',{'note_id':'note-00'}))['refs']==[]


def test_missing_notes_and_disabled_tools_fail_without_a_false_success(reads):
    assert reads['call']('get_note',{'note_id':'missing'})['error']['code']=='NOT_FOUND'
    assert reads['call']('get_note',{'note_id':'note-00'},CONNECTION,{**RUNTIME,'tools':['get_status']})['error']['code']=='PERMISSION_DENIED'


def test_every_supported_read_leaves_all_database_rows_and_timestamps_unchanged(reads):
    def snapshot():
        with sqlite3.connect(reads['path']) as c:
            return {table:list(c.execute('SELECT * FROM '+table)) for table in ['papers','notes','folders','paper_folders','note_history','translation_task_notes']}
    before=snapshot()
    for name,args in [('get_status',{}),('list_papers',{}),('get_paper',{'paper_id':('0'*32)}),('list_notes',{}),('get_note',{'note_id':'note-00'})]:
        data(reads['call'](name,args))
    assert snapshot()==before and reads['writes']==[]


def test_injected_failure_has_no_private_exception_text_or_credentials(reads):
    def failing(c):
        raise RuntimeError('/private/database.sqlite api_key=NOT FOR THE CLIENT')
    tools=ReadTools(connect=reads['tools'].connect,library_rows=failing,memberships=lambda c,p:p,unpack=dict)
    result=tools.call_read_tool('list_papers',{},CONNECTION,RUNTIME)
    assert result['ok'] is False and result['error']['code']=='INTERNAL_ERROR'
    assert '/private' not in json.dumps(result) and 'api_key' not in json.dumps(result)
