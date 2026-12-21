"""Run P1-I3 using disposable local processes and databases. No deployment or network services."""
import argparse
import contextlib
import json
import os
import secrets
import shutil
import socket
import sqlite3
import subprocess
import tempfile
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def free_port():
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        return sock.getsockname()[1]


def wait_ready(process, url):
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    deadline = time.monotonic() + 20
    while time.monotonic() < deadline:
        if process.poll() is not None:
            raise RuntimeError('An isolated service exited during startup')
        try:
            with opener.open(url, timeout=0.5) as response:
                if response.status == 200:
                    return
        except OSError:
            pass
        time.sleep(0.05)
    raise RuntimeError('An isolated service did not become ready')


@contextlib.contextmanager
def service(command, env, ready, log):
    with log.open('ab') as output:
        process = subprocess.Popen(command, env=env, stdout=output, stderr=subprocess.STDOUT)
        try:
            try:
                wait_ready(process, ready)
            except RuntimeError:
                output.flush()
                message = log.read_text(errors='replace')
                for name in ('API_SECRET_KEY', 'ADMIN_SESSION_SECRET', 'P1_TEST_PASSWORD'):
                    message = message.replace(env[name], '[redacted]')
                token = Path(env['KINBOTE_CREDENTIAL_FILE']).read_text()
                message = message.replace(token, '[redacted]')
                print(message[-4000:], flush=True)
                raise
            yield
        finally:
            process.terminate()
            try:
                process.wait(timeout=12)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--backend', type=Path, required=True)
    parser.add_argument('--kinbote', type=Path, required=True)
    args = parser.parse_args()
    backend, kinbote = args.backend.resolve(), args.kinbote.resolve()
    python = backend / '.venv/bin/python'
    if not python.is_file() or not (kinbote / 'src/kinbote/api.py').is_file():
        raise SystemExit('Provide prepared local backend and Kinbote checkouts')
    browser_cache = Path.home() / '.cache/ms-playwright'
    with tempfile.TemporaryDirectory(prefix='shade-p1-i3-') as tmp:
        temp = Path(tmp)
        # Import the real backend from a disposable source copy so its settings cannot read
        # the checkout's .env. All database and credential paths point inside this directory.
        shutil.copytree(backend / 'src', temp / 'src',
                        ignore=shutil.ignore_patterns('__pycache__', '*.pyc', '.*', '*.egg-info'))
        data = temp / 'data'
        data.mkdir()
        (data / 'tenants.cfg').write_text('andy\njamie\n')
        sql = temp / 'sql'
        sql.mkdir()
        for tenant in ('andy', 'jamie'):
            with sqlite3.connect(data / f'{tenant}.db') as db:
                for script in sorted((backend / 'tests/fixtures/sql').glob('*.sql')):
                    db.executescript(script.read_text())
        token = secrets.token_urlsafe(48)
        credential = temp / 'machine-token'
        credential.write_text(token)
        credential.chmod(0o600)
        registry = temp / 'registry.json'
        registry.write_text(json.dumps([{
            'credential_reference': 'test-machine', 'token': token, 'service_id': 'shade-backend',
            'library_id': 'library-a', 'permissions': ['shelves:map-status:read'], 'enabled': True,
        }]))
        registry.chmod(0o600)
        backend_port, kinbote_port, web_port = free_port(), free_port(), free_port()
        config = temp / 'binding.json'
        config.write_text(json.dumps({'bindings': [{
            'tenant': 'andy', 'library_id': 'library-a', 'enabled': True, 'qualified_loopback': True,
            'endpoint': f'http://127.0.0.1:{kinbote_port}', 'credential_file': str(credential),
        }]}))
        config.chmod(0o600)
        password = secrets.token_urlsafe(24)
        env = {
            'PATH': os.environ['PATH'], 'HOME': str(temp), 'LANG': 'C.UTF-8',
            'VOLTA_HOME': str(Path.home() / '.volta'),
            'P1_ISOLATED_ROOT': str(temp),
            'PYTHONPATH': os.pathsep.join(map(str, (temp / 'src', ROOT / 'scripts', kinbote / 'src'))),
            'API_SECRET_KEY': secrets.token_urlsafe(48), 'ADMIN_SESSION_SECRET': secrets.token_urlsafe(48),
            'DB_DIR': str(data), 'SQL_DIR': str(sql), 'BACKUP_DIR': str(temp / 'backups'),
            'KINBOTE_CONFIG_FILE': str(config), 'KINBOTE_DATABASE_PATH': str(temp / 'kinbote.db'),
            'KINBOTE_PORT': str(kinbote_port), 'KINBOTE_SHADE_ENABLED': 'true',
            'KINBOTE_CREDENTIAL_FILE': str(registry), 'P1_TEST_PASSWORD': password,
            'SHADE_API_PROXY': '1', 'SHADE_API_PROXY_TARGET': f'http://127.0.0.1:{backend_port}',
            'SHADE_STEDDING_RELEASE': '1', 'P1_WEB_PORT': str(web_port),
            'PLAYWRIGHT_BROWSERS_PATH': str(browser_cache),
        }
        subprocess.run([str(python), '-m', 'p1_i3_server'], env=env, check=True, stdout=subprocess.DEVNULL)
        # Shade's kinbote.py and the Kinbote package share a module name.
        private_env = {**env, 'PYTHONPATH': os.pathsep.join(map(str, (ROOT / 'scripts', kinbote / 'src')))}
        subprocess.run([str(python), '-c', 'from kinbote.cli import main; main()', 'migrate'],
                       env=private_env, check=True, stdout=subprocess.DEVNULL)
        uvicorn = [str(python), '-m', 'uvicorn']
        shade = [*uvicorn, 'p1_i3_server:shade_app', '--factory', '--host', '127.0.0.1',
                 '--port', str(backend_port), '--no-access-log']
        private = [*uvicorn, 'p1_i3_server:kinbote_app', '--factory', '--host', '127.0.0.1',
                   '--port', str(kinbote_port), '--no-access-log']
        private_ready = f'http://127.0.0.1:{kinbote_port}/health/ready'

        def browser(phase):
            print(f'P1-I3 browser phase: {phase}', flush=True)
            subprocess.run(['yarn', 'playwright', 'test', '--config', 'playwright.p1-i3.config.ts'],
                           cwd=ROOT, env={**env, 'P1_PHASE': phase}, check=True)

        with service(shade, env, f'http://127.0.0.1:{backend_port}/health', temp / 'shade.log'):
            with service(private, private_env, private_ready, temp / 'kinbote.log'):
                browser('connected')
            browser('outage')
            with service(private, private_env, private_ready, temp / 'kinbote.log'):
                browser('reconnected')
        for log in (temp / 'shade.log', temp / 'kinbote.log'):
            contents = log.read_text(errors='replace')
            for secret in (token, password, env['API_SECRET_KEY'], env['ADMIN_SESSION_SECRET']):
                if secret in contents:
                    raise RuntimeError('A synthetic credential appeared in service diagnostics')
        print('P1-I3 service diagnostic redaction checks passed', flush=True)


if __name__ == '__main__':
    main()
