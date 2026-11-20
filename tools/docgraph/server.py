#!/usr/bin/env python3
"""Loopback-only, dependency-free document network website."""
import argparse
import json
import os
import signal
import subprocess
import sys
import time
import urllib.error
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from graph import DocumentGraph

HERE = Path(__file__).resolve().parent
APP = 'PaperDesk DocGraph'


def make_handler(graph):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def send(self, status, data, mime='application/json; charset=utf-8'):
            payload = json.dumps(data, ensure_ascii=False).encode() if isinstance(data, (dict, list)) else data
            self.send_response(status)
            self.send_header('Content-Type', mime)
            self.send_header('Content-Length', str(len(payload)))
            self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.send_header('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'")
            self.end_headers()
            self.wfile.write(payload)

        def do_GET(self):
            origin = self.headers.get('Origin')
            host = self.headers.get('Host', '')
            if (host.split(':')[0] not in {'127.0.0.1', 'localhost'}
                    or self.headers.get('Sec-Fetch-Site') == 'cross-site'
                    or (origin and origin not in {'http://' + host})):
                return self.send(403, {'error': '仅允许同源本机访问'})
            parsed = urlsplit(self.path)
            try:
                if parsed.path == '/health':
                    return self.send(200, {'app': APP, 'root': str(graph.root), 'pid': os.getpid()})
                if parsed.path == '/api/graph':
                    return self.send(200, graph.snapshot())
                if parsed.path == '/api/document':
                    name = parse_qs(parsed.query).get('path', [''])[0]
                    return self.send(200, graph.document(name))
                assets = {'/': ('index.html', 'text/html; charset=utf-8'),
                          '/app.js': ('app.js', 'text/javascript; charset=utf-8'),
                          '/model.js': ('model.js', 'text/javascript; charset=utf-8'),
                          '/style.css': ('style.css', 'text/css; charset=utf-8')}
                if parsed.path in assets:
                    name, mime = assets[parsed.path]
                    return self.send(200, (HERE / name).read_bytes(), mime)
                return self.send(404, {'error': '页面不存在'})
            except (OSError, UnicodeError):
                return self.send(404, {'error': '文档不存在或当前无法读取'})

    return Handler


def health(port, root):
    try:
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with opener.open('http://127.0.0.1:%d/health' % port, timeout=1) as response:
            result = json.load(response)
        return result if result.get('app') == APP and result.get('root') == str(root) else None
    except (OSError, ValueError, urllib.error.URLError):
        return None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['start', 'serve', 'stop', 'status'], nargs='?', default='start')
    parser.add_argument('--root', type=Path, default=HERE.parents[1])
    parser.add_argument('--port', type=int, default=8425)
    parser.add_argument('--open', action='store_true')
    args = parser.parse_args()
    root = args.root.resolve()
    if not root.is_dir() or not 1024 <= args.port <= 65535:
        parser.error('Need an existing project root and a port between 1024 and 65535')
    url = 'http://127.0.0.1:%d' % args.port
    if args.action == 'serve':
        graph = DocumentGraph(root)
        graph.snapshot()
        server = ThreadingHTTPServer(('127.0.0.1', args.port), make_handler(graph))
        print('Document network: ' + url, flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            server.server_close()
        return
    runtime = root / 'archive/docgraph'
    current = health(args.port, root)
    if args.action == 'status':
        print('Running: ' + url if current else 'Document network is stopped.')
        return
    if args.action == 'stop':
        if current:
            os.kill(current['pid'], signal.SIGTERM)
        print('Document network stopped.' if current else 'Document network is already stopped.')
        return
    if not current:
        runtime.mkdir(parents=True, exist_ok=True)
        with (runtime / 'server.log').open('a') as log:
            process = subprocess.Popen([sys.executable, '-B', str(HERE / 'server.py'), 'serve',
                                        '--root', str(root), '--port', str(args.port)],
                                       stdin=subprocess.DEVNULL, stdout=log, stderr=log,
                                       start_new_session=True)
        for _ in range(40):
            current = health(args.port, root)
            if current:
                break
            if process.poll() is not None:
                raise SystemExit('Cannot start document network; check port and archive/docgraph/server.log.')
            time.sleep(.15)
        if not current:
            process.terminate()
            raise SystemExit('Document network did not become ready.')
    print('Document network: ' + url)
    if args.open:
        webbrowser.open(url)


if __name__ == '__main__':
    main()
