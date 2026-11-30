"""Private recovery points for the one-time browser preference migration; never portable exports."""
import hashlib
import json
import math
import os
import re
import time
import uuid

from backend.shared.errors import InvalidInput, OperationFailed
from backend.storage import retention

KEY = re.compile(r'paperdesk\.reader\.(?:zoom|layout)\.[a-f0-9]{32}')
IDENTITY = re.compile(r'[a-f0-9]{32}')


def _path(ctx, identity):
    if not isinstance(identity,str) or not IDENTITY.fullmatch(identity):
        raise InvalidInput('浏览器恢复点编号无效')
    folder=ctx.data/'client-migration-points';folder.mkdir(mode=0o700,exist_ok=True)
    if folder.is_symlink():raise OperationFailed('浏览器恢复点目录无效')
    return folder/(identity+'.json')


def _write(path, value):
    temporary=path.with_name(uuid.uuid4().hex+'.tmp')
    try:
        fd=os.open(temporary,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
        with os.fdopen(fd,'w') as stream:
            json.dump(value,stream,ensure_ascii=False,allow_nan=False);stream.flush();os.fsync(stream.fileno())
        os.replace(temporary,path)
    finally:temporary.unlink(missing_ok=True)


def _read(path):
    try:
        saved=json.loads(path.read_text())
        values=saved['preferences']
        encoded=json.dumps(values,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()
        if saved['id']!=path.stem or not isinstance(values,dict) or any(not KEY.fullmatch(k) or not isinstance(v,str) for k,v in values.items()):
            raise ValueError('invalid checkpoint')
        if hashlib.sha256(encoded).hexdigest()!=saved['sha256'] or any(type(saved[k]) not in (float,int) or not math.isfinite(saved[k]) for k in ('created',)):
            raise ValueError('invalid checkpoint digest or time')
        if saved['verified'] is not None and (type(saved['verified']) not in (float,int) or not math.isfinite(saved['verified'])):
            raise ValueError('invalid verification time')
        return saved
    except (OSError,ValueError,TypeError,KeyError):
        raise OperationFailed('浏览器恢复点无法校验，原件已保留') from None


def checkpoint(ctx, identity, body):
    if not isinstance(body,dict) or set(body) not in ({'preferences'},{'verified'}):
        raise InvalidInput('浏览器恢复点参数无效')
    with ctx.lock:
        path=_path(ctx,identity)
        if path.is_symlink():raise OperationFailed('浏览器恢复点无效')
        if path.exists():
            saved=_read(path)
        else:
            values=body.get('preferences')
            if not isinstance(values,dict) or any(not KEY.fullmatch(k) or not isinstance(v,str) for k,v in values.items()):
                raise InvalidInput('浏览器恢复点只接受论文缩放和布局')
            encoded=json.dumps(values,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()
            if len(encoded)>4*1024*1024:raise InvalidInput('浏览器恢复点过大')
            saved={'id':identity,'created':time.time(),'verified':None,'preferences':values,'sha256':hashlib.sha256(encoded).hexdigest()}
            _write(path,saved)
        if 'verified' in body:
            if body['verified'] is not True:raise InvalidInput('浏览器恢复点参数无效')
            if saved['verified'] is None:
                saved['verified']=time.time();_write(path,saved)
        retention.register(ctx,path,'client_migration',generated=saved['created'],verified=saved['verified'])
        if saved['verified'] is not None:retention.verified(ctx,path,saved['verified'])
        return {k:saved[k] for k in ('id','created','verified','sha256')}


def recover(ctx):
    folder=ctx.data/'client-migration-points'
    if not folder.is_dir() or folder.is_symlink():return
    for path in folder.glob('*.json'):
        if path.is_symlink() or not IDENTITY.fullmatch(path.stem):continue
        try:item=_read(path)
        except OperationFailed:continue
        retention.register(ctx,path,'client_migration',generated=item['created'],verified=item['verified'])
        if item['verified'] is not None:retention.verified(ctx,path,item['verified'])
