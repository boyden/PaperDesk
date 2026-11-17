"""Start/stop the local website without exposing it to the network."""
import argparse
import json
import os
from pathlib import Path
import signal
import shutil
import subprocess
import sys
import time
import urllib.request
import webbrowser

ROOT = Path(__file__).resolve().parent
DATA = Path(os.environ.get('PAPERDESK_DATA', ROOT / 'data')).resolve()
DATA.mkdir(parents=True, exist_ok=True)
STATE = DATA / 'server.json'


def ensure_ollama():
    """Reuse the user's existing Ollama installation and default model directory."""
    settings_path = DATA / 'settings.json'
    settings = json.loads(settings_path.read_text()) if settings_path.exists() else {}
    if settings.get('provider', 'ollama') != 'ollama' or settings.get('base_url', 'http://127.0.0.1:11434/v1').rstrip('/') != 'http://127.0.0.1:11434/v1':
        return
    def available():
        try:
            with urllib.request.urlopen('http://127.0.0.1:11434/api/version', timeout=1) as r:
                return bool(json.load(r).get('version'))
        except Exception:
            return False
    if available():
        return
    executable = shutil.which('ollama')
    if not executable and Path('/usr/local/bin/ollama').exists():
        executable = '/usr/local/bin/ollama'
    if not executable:
        print('Ollama not found. Basic reading remains available.')
        return
    env = dict(os.environ, OLLAMA_HOST='127.0.0.1:11434', OLLAMA_NO_CLOUD='1', OLLAMA_CONTEXT_LENGTH='16384', OLLAMA_NUM_PARALLEL='1', OLLAMA_MAX_LOADED_MODELS='1', OLLAMA_KEEP_ALIVE='5m')
    with open(DATA / 'ollama.log', 'a') as log:
        process = subprocess.Popen([executable, 'serve'], env=env, stdin=subprocess.DEVNULL, stdout=log, stderr=log, start_new_session=True)
    for _ in range(60):
        if available():
            print('Started existing Ollama locally; cloud features disabled.')
            return
        if process.poll() is not None:
            break
        time.sleep(.2)
    print('Ollama is not ready; see data/ollama.log. Basic reading remains available.')


def probe(port):
    try:
        with urllib.request.urlopen(f'http://127.0.0.1:{port}/api/health', timeout=1) as response:
            result = json.load(response)
        return result if result.get('app') == 'PaperDesk' and result.get('data_dir') == str(DATA) else None
    except Exception:
        return None


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=['start', 'stop', 'status', 'start-model'], nargs='?', default='start')
    parser.add_argument('--no-browser', action='store_true')
    parser.add_argument('--port', type=int, default=8421)
    args = parser.parse_args()
    if args.action == 'start-model':
        ensure_ollama()
        return
    port = args.port
    if STATE.exists():
        port = json.loads(STATE.read_text()).get('port', port)
    current = probe(port)
    url = f'http://127.0.0.1:{port}'
    if args.action == 'status':
        print('Running: ' + url if current else 'PaperDesk is stopped.')
        return
    if args.action == 'stop':
        if current:
            os.kill(current['pid'], signal.SIGTERM)
            for _ in range(30):
                if not probe(port):
                    break
                time.sleep(.1)
            print('PaperDesk stopped. All documents and notes are preserved.')
        else:
            print('PaperDesk is already stopped.')
        STATE.unlink(missing_ok=True)
        return
    ensure_ollama()
    if not current:
        python = ROOT / '.venv' / ('Scripts/python.exe' if os.name == 'nt' else 'bin/python')
        if not python.exists() or not (ROOT / 'dist/index.html').exists():
            raise SystemExit('First run setup.command (macOS), or follow README.md to install dependencies.')
        log = open(DATA / 'server.log', 'a')
        env = dict(os.environ, PAPERDESK_DATA=str(DATA), PYTHONDONTWRITEBYTECODE='1')
        process = subprocess.Popen([str(python), '-B', '-m', 'uvicorn', 'backend.app:app', '--host', '127.0.0.1', '--port', str(port)], cwd=ROOT, env=env, stdin=subprocess.DEVNULL, stdout=log, stderr=log, start_new_session=True)
        log.close()
        for _ in range(60):
            current = probe(port)
            if current:
                break
            if process.poll() is not None:
                raise SystemExit('Could not start PaperDesk. Port may be occupied; see data/server.log or use --port 8422.')
            time.sleep(.2)
        if not current:
            process.terminate()
            raise SystemExit('Server did not become ready. See data/server.log.')
        STATE.write_text(json.dumps({'pid': current['pid'], 'port': port}))
    print('PaperDesk is running at ' + url)
    print('Data directory: ' + str(DATA))
    if not args.no_browser:
        webbrowser.open(url)


if __name__ == '__main__':
    main()
