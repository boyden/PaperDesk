"""PM014 explicit engines and the current single-click selection action.

All transport is mocked. No service, settings file or user library is touched.
"""
from copy import deepcopy
from concurrent.futures import ThreadPoolExecutor
import asyncio
import threading
from unittest.mock import AsyncMock, patch

import httpx
import pytest

from api_contract_helpers import update_settings
from test_core_api import client, connect
from test_reader_details import paper, clean_added_records
from test_model_preview_and_write_limits import services
from backend import app as backend
from backend.translation.transports import ENGINES
REAL_GET_SETTINGS = backend.ctx.get_settings


def prepare(paper, **values):
    return client.post('/api/translation/preview', json={'paper_id':paper['id'],'page':2,
        'mode':'dictionary','selection':'intensity',**values})


def fake(provider, text='definition'):
    value = {'choices':[{'message':{'content':text},'finish_reason':'stop'}]} if provider=='model' else (
        [{'translations':[{'text':text}]}] if provider=='microsoft' else {'ec':{'word':[{'trs':[{'pos':'n.','tran':text}]}]}})
    return httpx.Response(200,request=httpx.Request('POST','https://mock.invalid'),json=value)


def execute(preview, provider, *, action='lookup', response=None, **values):
    with patch.object(httpx,'AsyncClient') as transport:
        session=AsyncMock()
        session.request.return_value=response if response is not None else fake(provider)
        session.post.return_value=response if response is not None else fake(provider)
        transport.return_value.__aenter__.return_value=session
        endpoint='/api/ai/run' if preview['engine']=='ai' else '/api/translation/run'
        result=client.post(endpoint,json={'token':preview['token'],'action':action,**values})
    return result, session


def test_settings_dictionary_catalog_is_local_and_contains_only_supported_services(services):
    before=deepcopy(services)
    with patch.object(httpx,'AsyncClient') as transport:
        settings=client.get('/api/settings').json()
        transport.assert_not_called()
    assert set(settings['dictionary_engines'])=={'microsoft','youdao_dict','free_dictionary','merriam_webster','bing_dict'}
    assert set(settings['dictionary_engines']) < set(settings['translation_engines'])
    for key,item in settings['dictionary_engines'].items():
        assert item['name'] and item['name']!=key and item['remote'] is True
        # Merriam-Webster needs its own key; without one it is listed but unavailable, with the reason.
        assert item['available'] is (key!='merriam_webster') and bool(item['disabled_reason'])==(key=='merriam_webster')
        assert not any('key' in field or 'token' in field for field in item)
    assert services==before


@pytest.mark.parametrize('engine', [{'name':'unconfigured','url':''},
    {'name':'needs credentials','url':'https://mock.invalid','required_key':True}])
def test_disabled_dictionary_reports_reason_and_cannot_prepare(paper,services,engine):
    with patch.dict(ENGINES,{'youdao_dict':engine}),patch.object(httpx,'AsyncClient') as transport:
        item=client.get('/api/settings').json()['dictionary_engines']['youdao_dict']
        assert not item['available'] and item['disabled_reason']
        result=prepare(paper,translation_provider='youdao_dict')
        assert result.status_code==400 and result.json()['detail']==item['disabled_reason']
        transport.assert_not_called()


@pytest.mark.parametrize('provider',['microsoft','youdao_dict'])
def test_explicit_dictionary_engine_binds_snapshot_only_word_and_local_coordinates(paper,services,provider):
    services['dictionary_provider']='youdao_dict' if provider=='microsoft' else 'microsoft'
    original=deepcopy(services)
    segments=[{'page':2,'quote':'intensity','rects':[[.1,.2,.2,.03]]},
              {'page':1,'quote':'OTHER OLD SELECTION','rects':[]}]
    with patch.object(httpx,'AsyncClient') as transport:
        result=prepare(paper,translation_provider=provider,segments=segments,question='PRIVATE QUESTION')
        assert result.status_code==200,result.text
        transport.assert_not_called()
    preview=result.json()
    assert preview['endpoint']==ENGINES[provider]['url']
    snapshot=backend.ctx.previews[preview['token']]
    assert snapshot['settings']['translation_provider']==provider
    assert snapshot['source_segments']==segments[:1]
    assert 'OTHER OLD' not in str(preview['payload']) and 'PRIVATE QUESTION' not in str(preview['payload'])
    result,session=execute(preview,provider,translation_provider='model',selection='DO NOT SEND')
    assert result.status_code==200,result.text
    assert session.request.call_count==1 and session.post.call_count==0
    assert session.request.call_args.args[1]==ENGINES[provider]['url']
    request=session.request.call_args.kwargs
    assert request['json']==['intensity'] if provider=='microsoft' else request['params']['q']=='intensity'
    assert services==original
    row=next(r for r in client.get(f"/api/papers/{paper['id']}/translations").json() if r['batch']==preview['token'])
    assert row['source_provider']==provider and row['mode']=='dictionary'
    assert row['source_segments']==segments[:1]


@pytest.mark.parametrize('provider',['model','tencent','google',None,{},['microsoft']])
def test_non_dictionary_engines_cannot_be_used_as_lookup(paper,services,provider):
    # None means no explicit choice and therefore remains the configured default.
    with patch.object(httpx,'AsyncClient') as transport:
        result=prepare(paper,translation_provider=provider)
        assert result.status_code==(200 if provider is None else 400)
        transport.assert_not_called()


def test_switching_dictionary_creates_independent_history_and_note_identities(paper,services):
    first=prepare(paper,translation_provider='microsoft').json()
    assert execute(first,'microsoft',response=fake('microsoft','first definition'))[0].status_code==200
    history=client.get(f"/api/papers/{paper['id']}/translations").json()
    first_row=next(r for r in history if r['batch']==first['token'])
    def save(row):
        return client.post('/api/notes',json={'paper_id':paper['id'],'task_token':row['batch'],
            'history_result_id':row['id'],'kind':'vocabulary','content':row['translated']})
    saved=save(first_row)
    assert saved.status_code==200
    original=client.get('/api/notes',params={'paper_id':paper['id']}).json()[0]
    history=client.get(f"/api/papers/{paper['id']}/translations").json()
    second=prepare(paper,translation_provider='youdao_dict').json()
    result,session=execute(second,'youdao_dict',response=httpx.Response(503,request=httpx.Request('GET','https://mock.invalid')))
    assert result.status_code==502 and session.request.call_count==1
    assert client.get('/api/notes',params={'paper_id':paper['id']}).json()==[original]
    assert client.get(f"/api/papers/{paper['id']}/translations").json()==history
    # A retry creates a new immutable task; the failed single-use token is spent.
    assert execute(second,'youdao_dict')[0].status_code==400
    third=prepare(paper,translation_provider='youdao_dict').json()
    assert third['token'] not in {first['token'],second['token']}
    assert execute(third,'youdao_dict',response=fake('youdao_dict','other definition'))[0].status_code==200
    actual=client.get(f"/api/papers/{paper['id']}/translations").json()
    assert len(actual)==2 and {r['source_provider'] for r in actual}=={'microsoft','youdao_dict'}
    assert len(client.get('/api/notes',params={'paper_id':paper['id']}).json())==1
    second_row=next(r for r in actual if r['batch']==third['token'])
    stored=save(second_row)
    assert stored.status_code==200 and stored.json()['id']!=original['id']
    notes=client.get('/api/notes',params={'paper_id':paper['id']}).json()
    assert len(notes)==2 and next(n for n in notes if n['id']==original['id'])==original
    assert save(second_row).json()['id']==stored.json()['id']


def test_late_dictionary_response_keeps_its_own_task_and_provider(paper,services):
    slow=prepare(paper,translation_provider='microsoft').json()
    fast=prepare(paper,translation_provider='youdao_dict').json()
    started,release=threading.Event(),threading.Event()
    async def respond(method,url,**kwargs):
        if url==ENGINES['microsoft']['url']:
            started.set()
            assert await asyncio.to_thread(release.wait,5),'slow mock was not released'
            return fake('microsoft','late Microsoft result')
        return fake('youdao_dict','fast dictionary result')
    with patch.object(httpx,'AsyncClient') as transport:
        session=AsyncMock();session.request.side_effect=respond
        transport.return_value.__aenter__.return_value=session
        with ThreadPoolExecutor(max_workers=1) as executor:
            delayed=executor.submit(client.post,'/api/translation/run',json={'token':slow['token'],'action':'lookup'})
            try:
                assert started.wait(5)
                immediate=client.post('/api/translation/run',json={'token':fast['token'],'action':'lookup'})
                assert immediate.status_code==200,immediate.text
            finally:
                release.set()
            assert delayed.result(timeout=5).status_code==200
    history=client.get(f"/api/papers/{paper['id']}/translations").json()
    by_token={row['batch']:row for row in history}
    assert by_token[slow['token']]['translated']=='late Microsoft result'
    assert by_token[slow['token']]['source_provider']=='microsoft'
    assert by_token[fast['token']]['source_provider']=='youdao_dict'
    assert 'fast dictionary result' in by_token[fast['token']]['translated']
    assert client.get('/api/notes',params={'paper_id':paper['id']}).json()==[]


def test_explicit_dictionary_override_does_not_escape_settings_revocation(paper,services):
    preview=prepare(paper,translation_provider='microsoft').json()
    services['model']='changed setting'
    result,session=execute(preview,'microsoft')
    assert result.status_code==403 and session.request.call_count==0
    services['model']='acceptance-test'
    result,session=execute(preview,'microsoft')
    assert result.status_code==400 and session.request.call_count==0


@pytest.mark.parametrize('provider',['microsoft','model'])
def test_explicit_selection_action_executes_exact_snapshot_once_without_send(paper,services,provider):
    services.update(translation_provider=provider,translation_url=ENGINES['microsoft']['url'],
                    provider='compatible',base_url='https://model.example/v1')
    selected='Only this selected passage.'
    preview=prepare(paper,mode='translate_selection',selection=selected,question='UNSELECTED QUESTION').json()
    assert preview['remote'] is True
    result,session=execute(preview,provider,action='translate_selection',selection='FORGED WHOLE PAGE')
    assert result.status_code==200,result.text
    assert session.request.call_count+session.post.call_count==1
    payload=session.post.call_args.kwargs['json'] if provider=='model' else session.request.call_args.kwargs['json']
    if provider=='model':
        assert payload==preview['payload']
        assert [m['content'] for m in payload['messages'] if m['role']=='user']==[selected]
    else:
        assert payload==[selected]
    assert 'FORGED' not in str(payload) and 'UNSELECTED' not in str(payload) and paper['title'] not in str(payload)
    repeated,session=execute(preview,provider,action='translate_selection')
    assert repeated.status_code==400 and session.request.call_count+session.post.call_count==0


@pytest.mark.parametrize('provider',['microsoft','model'])
@pytest.mark.parametrize('mode',['dictionary','translate_page','translate_full','chat'])
def test_selection_action_cannot_bypass_other_mode_approval(paper,services,provider,mode):
    services.update(translation_provider=provider,translation_url=ENGINES['microsoft']['url'],
                    provider='compatible',base_url='https://model.example/v1')
    prepared=(client.post('/api/ai/preview',json={'paper_id':paper['id'],'mode':'chat','question':'Explain'}) if mode=='chat' else prepare(paper,mode=mode,selection='' if mode in {'translate_page','translate_full'} else 'intensity',question='Translate'))
    assert prepared.status_code==200,prepared.text
    preview=prepared.json()
    if mode=='chat':
        assert preview['model_choice']['effort']=='' and 'reasoning_effort' not in preview['payload']
    result,session=execute(preview,provider,action='translate_selection',approval='Send',mode='translate_selection')
    assert result.status_code==403 and session.request.call_count+session.post.call_count==0


@pytest.mark.parametrize('provider',['microsoft','model'])
def test_selection_click_still_revoked_by_settings_change(paper,services,provider):
    services.update(translation_provider=provider,translation_url=ENGINES['microsoft']['url'],
                    provider='compatible',base_url='https://model.example/v1')
    preview=prepare(paper,mode='translate_selection').json()
    services['translation_target']='de'
    result,session=execute(preview,provider,action='translate_selection')
    assert result.status_code==403 and session.request.call_count+session.post.call_count==0
    services['translation_target']='zh'
    assert execute(preview,provider,action='translate_selection')[0].status_code==400


def test_actual_selection_segments_cannot_exceed_limit_via_short_summary(paper,services):
    services.update(translation_provider='microsoft',translation_url=ENGINES['microsoft']['url'])
    with patch.object(httpx,'AsyncClient') as transport:
        result=prepare(paper,mode='translate_selection',selection='short',
            segments=[{'page':2,'quote':'x'*20001,'rects':[]}])
        assert result.status_code==400 and '20000' in result.json()['detail']
        transport.assert_not_called()


@pytest.mark.parametrize('provider,remote',[('model',False),('model',True),('microsoft',True)])
def test_selection_snapshot_has_one_action_contract_without_send_substitute(paper,services,provider,remote):
    services.update(translation_provider=provider,translation_url=ENGINES['microsoft']['url'],
        provider='compatible' if remote else 'ollama',base_url='https://model.example/v1' if remote else 'http://127.0.0.1:11434/v1')
    preview=prepare(paper,mode='translate_selection').json()
    endpoint='/api/ai/run' if provider=='model' else '/api/translation/run'
    bad=[{}, {'approval':'Send'}, {'approval':'I approve submission'}, {'action':'lookup'}, {'action':'translate_selected'},
         {'action':'translate_selection','approval':''}, {'action':'translate_selection','approval':'Send'},
         {'action':'translate_selection','approval':None}]
    with patch.object(httpx,'AsyncClient') as transport:
        for body in bad:
            response=client.post(endpoint,json={'token':preview['token'],**body})
            assert response.status_code==403,response.text
        transport.assert_not_called()
    result,session=execute(preview,provider,action='translate_selection')
    assert result.status_code==200,result.text
    assert session.request.call_count+session.post.call_count==1
    result,session=execute(preview,provider,action='translate_selection')
    assert result.status_code==400 and session.request.call_count+session.post.call_count==0


@pytest.mark.parametrize('provider',['microsoft','youdao_dict'])
def test_dictionary_snapshot_requires_lookup_without_approval(paper,services,provider):
    preview=prepare(paper,translation_provider=provider).json()
    assert 'dictionary_action' not in backend.ctx.previews[preview['token']]
    with patch.object(httpx,'AsyncClient') as transport:
        for body in [{},{'approval':'Send'},{'action':'translate_selection'},
                     {'action':'lookup','approval':''},{'action':'lookup','approval':'Send'}]:
            response=client.post('/api/translation/run',json={'token':preview['token'],**body})
            assert response.status_code==403,response.text
        transport.assert_not_called()
    result,session=execute(preview,provider)
    assert result.status_code==200,result.text
    assert session.request.call_count==1


@pytest.mark.parametrize('mode',[None,'','unknown','chat',{},[]])
def test_translation_preview_requires_one_explicit_current_mode(paper,services,mode):
    body={'paper_id':paper['id'],'page':1,'selection':'intensity'}
    if mode is not None:body['mode']=mode
    with patch.object(httpx,'AsyncClient') as transport:
        assert client.post('/api/translation/preview',json=body).status_code==400
        transport.assert_not_called()


def test_dictionary_named_ai_snapshot_cannot_execute_as_lookup_or_send(paper,services):
    services.update(provider='compatible',base_url='https://model.example/v1')
    prepared=client.post('/api/ai/preview',json={'paper_id':paper['id'],'mode':'dictionary','question':'Explain','selection':'intensity'})
    assert prepared.status_code==200,prepared.text
    assert prepared.json()['model_choice']['effort']=='' and 'reasoning_effort' not in prepared.json()['payload']
    token=prepared.json()['token']
    with patch.object(httpx,'AsyncClient') as transport:
        for body in [{'action':'lookup'},{'approval':'Send'},{'action':'translate_selection'}]:
            assert client.post('/api/ai/run',json={'token':token,**body}).status_code==403
        transport.assert_not_called()


@pytest.mark.parametrize('provider,reader_choice',[('compatible',False),('compatible',True),('ollama',True)])
def test_unsupported_effort_still_rejects_ai_preview_before_any_transport(paper,services,provider,reader_choice):
    services['provider']=provider
    if provider=='compatible':
        services['base_url']='https://model.example/v1'
    body={'paper_id':paper['id'],'mode':'chat','question':'Explain'}
    if reader_choice:
        body['model_choice']={'provider':provider,'model':services['model'],'effort':'medium'}
    else:
        # The original failure: a compatible model inherits an unsupported setting before payload creation.
        services['reasoning_effort']='medium'
    with patch.object(httpx,'AsyncClient') as transport:
        prepared=client.post('/api/ai/preview',json=body)
        assert prepared.status_code==400,prepared.text
        assert '不支持所选推理强度' in prepared.json()['detail'] and 'token' not in prepared.json()
        transport.assert_not_called()


def test_provider_never_reclassifies_translation_mode_as_dictionary(paper,services):
    catalog=client.get('/api/settings').json()
    assert catalog['dictionary_engines']['youdao_dict']['available']
    assert not catalog['translation_engines']['youdao_dict']['available']
    with patch.object(httpx,'AsyncClient') as transport:
        for mode in ['translate_selection','translate_page','translate_full']:
            response=prepare(paper,mode=mode,translation_provider='youdao_dict')
            assert response.status_code==400,response.text
        dictionary=prepare(paper,translation_provider='youdao_dict')
        assert dictionary.status_code==200
        snapshot=backend.ctx.previews[dictionary.json()['token']]
        assert snapshot['mode']=='dictionary' and snapshot['pages']==[2]
        transport.assert_not_called()


def test_translation_catalog_uses_actual_profiles_without_mutating_global_engines(services):
    engines=deepcopy(ENGINES)
    services.update(translation_provider='microsoft',translation_url=ENGINES['microsoft']['url'],
        translation_keys={'deepl':{'url':ENGINES['deepl']['url'],'key':'SECRET-DEEPL'}})
    with patch.object(httpx,'AsyncClient') as remote,patch.object(httpx,'Client') as local:
        result=client.get('/api/settings')
        remote.assert_not_called();local.assert_not_called()
    assert result.status_code==200
    catalog=result.json()['translation_engines']
    assert catalog['microsoft']['available'] and catalog['microsoft']['remote']
    assert catalog['deepl']['available'] and catalog['deepl']['disabled_reason']==''
    assert not catalog['tencent']['available'] and '密钥' in catalog['tencent']['disabled_reason']
    assert catalog['model']['available'] and not catalog['model']['remote']
    assert 'SECRET' not in result.text and ENGINES==engines
    services['model']=''
    model=client.get('/api/settings').json()['translation_engines']['model']
    assert not model['available'] and model['disabled_reason']


def test_persistent_default_save_is_local_revokes_pending_and_preserves_old_results(paper,services,tmp_path):
    # An existing settings file (a pre-r1 user on local Ollama): its model service, and so the "current AI service" translation, stays local.
    (tmp_path/'settings.json').write_text('{"provider": "ollama"}')
    with patch.object(backend.ctx, 'settings_path',tmp_path/'settings.json'),patch.object(backend.ctx, 'get_settings',REAL_GET_SETTINGS):
        completed=prepare(paper,mode='translate_selection').json()
        assert execute(completed,'microsoft',action='translate_selection')[0].status_code==200
        history=client.get(f"/api/papers/{paper['id']}/translations").json()
        pending=prepare(paper,mode='translate_selection').json()
        with patch.object(httpx,'AsyncClient') as remote,patch.object(httpx,'Client') as local:
            changed=update_settings(client, {'translation_provider':'model'})
            assert changed.status_code==200,changed.text
            assert changed.json()['translation_provider']=='model'
            assert client.get('/api/settings').json()['translation_provider']=='model'
            # Read a fresh settings object from disk, as on a backend restart.
            assert REAL_GET_SETTINGS()['translation_provider']=='model'
            assert client.get(f"/api/papers/{paper['id']}/translations").json()==history
            assert client.get('/api/notes',params={'paper_id':paper['id']}).json()==[]
            for mode in ['translate_selection','translate_page','translate_full']:
                prepared=prepare(paper,mode=mode,selection='intensity' if mode=='translate_selection' else '',question='Translate')
                assert prepared.status_code==200,prepared.text
                assert prepared.json()['engine']=='ai'
            remote.assert_not_called();local.assert_not_called()
        revoked,session=execute(pending,'microsoft',action='translate_selection')
        assert revoked.status_code==403 and session.request.call_count==0
        with patch.object(httpx,'AsyncClient') as transport:
            denied=update_settings(client, {'translation_provider':'deepl'})
            assert denied.status_code==400 and '密钥' in denied.json()['detail']
            assert REAL_GET_SETTINGS()['translation_provider']=='model'
            transport.assert_not_called()
