"""Run the public-shell regression matrix on isolated, production-built npm consumers."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import shutil
import subprocess
import sys
import threading

ROOT = Path(__file__).resolve().parents[2]
parser = argparse.ArgumentParser()
parser.add_argument('--consumers', type=Path, required=True)
parser.add_argument('--chrome', required=True)
parser.add_argument('--output', type=Path, default=ROOT / '.scratch/shell-ux/acceptance/14')
parser.add_argument('--suites', nargs='+', default=['packaged'] + [f'{n:02}' for n in range(2, 14)])
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)

class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass

servers = []
results = []
try:
    urls = []
    for framework in ['vue', 'react']:
        directory = args.consumers.resolve() / f'{framework}-consumer' / 'dist'
        if not (directory / 'shell-acceptance.html').exists():
            raise RuntimeError(f'Missing isolated production build: {directory}')
        server = ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietHandler, directory=str(directory)))
        servers.append(server)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        urls.append(f'http://127.0.0.1:{server.server_port}')
    for suite in args.suites:
        source = (ROOT / 'scripts/packaged-acceptance/check.py' if suite == 'packaged'
                  else ROOT / f'.scratch/shell-ux/acceptance/{suite}/check-browser.py')
        directory = args.output / suite
        directory.mkdir(exist_ok=True)
        entry = directory / 'check-browser.py'
        shutil.copyfile(source, entry)
        print(f'Running {suite} on installed Vue/React production bundles...', flush=True)
        try:
            with (directory / 'run.log').open('w') as log:
                subprocess.run([sys.executable, str(entry), '--vue', urls[0], '--react', urls[1],
                                '--chrome', args.chrome], stdout=log, stderr=subprocess.STDOUT,
                               check=True, timeout=600)
            results.append({'suite': suite, 'passed': True})
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
            results.append({'suite': suite, 'passed': False})
            print((directory / 'run.log').read_text(), flush=True)
            raise
        finally:
            entry.unlink()
finally:
    for server in servers:
        server.shutdown()
        server.server_close()
    (args.output / 'results.json').write_text(json.dumps(results, indent=2) + '\n')
