"""Synthetic clients generate the current immutable bounded identity once per named intent."""
import re
import hashlib
import time

_KEYS = {}


def request_key(label):
    if not isinstance(label,str) or not re.fullmatch(r'[A-Za-z0-9._:-]{8,128}',label) or label.startswith('r1.'):
        return label
    if label not in _KEYS:
        _KEYS[label] = f'r1.{int(time.time() * 1000)-1000:013d}.' + hashlib.sha256(label.encode()).hexdigest()[:32]
    return _KEYS[label]
