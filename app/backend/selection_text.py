"""PD-STC-003: the text a selection translation actually sends.

Trim the ends (incl. Unicode spaces) and turn every real LF/CRLF/CR line break, together with the
whitespace touching it, into one ordinary space. Other spaces, tabs, hyphens and a literal
backslash-n stay as they are. Idempotent. The original selection stays the source; only the sent
snapshot uses this.
"""
import re

_LINE_BREAK = re.compile(r'[^\S\r\n]*(?:\r\n|\r|\n)(?:[^\S\r\n]*(?:\r\n|\r|\n))*[^\S\r\n]*')


def send_text(text):
    return _LINE_BREAK.sub(' ', str(text)).strip()
