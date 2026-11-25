"""Private /ur web edition. Desktop/native entry points remain independent."""
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import sqlite3
import subprocess
import tempfile
import threading
import time
from collections import defaultdict, deque

from cryptography.fernet import Fernet
from flask import Flask, abort, g, jsonify, redirect, render_template_string, request, send_file
from werkzeug.middleware.proxy_fix import ProxyFix
from werkzeug.security import check_password_hash

from shadowing import Library, ShadowError, MAX_REQUEST, atomic_json
from storage import clean_state
from study_assistant import Assistant, StudyError

ROOT = Path(__file__).resolve().parent
PREFIX = '/ur'
COOKIE = 'ratito_device'
YEAR = 365 * 24 * 3600


class HostedAssistant(Assistant):
    """An API key is encrypted at rest; it is never sent back to a browser."""
    def __init__(self, directory, encryption_key):
        super().__init__()
        self.path = directory / 'assistant.enc'
        self.cipher = Fernet(encryption_key.encode())

    def key(self):
        if self.session_key:
            return self.session_key
        try:
            return self.cipher.decrypt(self.path.read_bytes()).decode()
        except FileNotFoundError:
            return None

    def configure(self, value, remember=False):
        super().configure(value, False)
        if remember:
            temporary = self.path.with_suffix('.tmp')
            temporary.write_bytes(self.cipher.encrypt(self.session_key.encode()))
            temporary.chmod(0o600)
            temporary.replace(self.path)
        return self.status()

    def forget(self):
        self.path.unlink(missing_ok=True)
        self.session_key = None
        return self.status()


def create_app(config=None, library=None):
    if config is None:
        config = json.loads(Path(os.environ.get('RATITO_CONFIG', '/run/secrets/ratito.json')).read_text())
    directory = Path(config.get('data_dir', '/data'))
    directory.mkdir(parents=True, exist_ok=True)
    app = Flask(__name__, static_folder=None)
    app.config.update(MAX_CONTENT_LENGTH=4 * 1024 * 1024, TESTING=config.get('testing', False))
    app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=0)
    origin = config.get('origin', 'https://playground.opsbrain.io')
    secure = origin.startswith('https:')
    site = Path(config.get('web_dir', ROOT / 'web'))
    library = library or Library(directory / 'library')
    library.assistant = HostedAssistant(directory, config['encryption_key'])
    state_lock = threading.RLock()
    auth_lock = threading.Lock()
    attempts = defaultdict(deque)
    speech_limit = threading.BoundedSemaphore(1)
    database = directory / 'sessions.sqlite3'
    def db():
        connection = sqlite3.connect(database, timeout=10)
        connection.execute('CREATE TABLE IF NOT EXISTS sessions (digest TEXT PRIMARY KEY, expires INTEGER NOT NULL, device TEXT NOT NULL)')
        return connection
    with db() as connection:
        connection.execute('DELETE FROM sessions WHERE expires < ?', (time.time(),))
    state_path = directory / 'state.json'
    def read_state():
        return clean_state(json.loads(state_path.read_text()) if state_path.exists() else {})
    with state_lock:
        if not state_path.exists():
            atomic_json(state_path, read_state())

    @app.before_request
    def protect():
        if request.path == '/healthz':
            return None
        if request.path not in (PREFIX, PREFIX + '/') and not request.path.startswith(PREFIX + '/'):
            abort(404)
        if request.method not in ('GET', 'HEAD', 'OPTIONS'):
            if request.headers.get('Origin') != origin:
                abort(403)
            if request.path.startswith(PREFIX + '/api/') and request.headers.get('X-Un-Ratito') != '1':
                abort(403)
        public = {PREFIX, PREFIX + '/login', PREFIX + '/login.css', PREFIX + '/icon.svg',
                  PREFIX + '/icon-192.png', PREFIX + '/icon-512.png', PREFIX + '/apple-touch-icon.png'}
        from listening import CATALOG
        public_resources = {PREFIX + '/resources/' + item['path'] for item in CATALOG['voices']['carlfm']['files'].values()} | {PREFIX + '/resources/' + item['path'] for item in CATALOG['ambiences'].values()}
        if request.path in public or request.path in public_resources:
            return None
        token = request.cookies.get(COOKIE, '')
        digest = hashlib.sha256(token.encode()).hexdigest()
        with db() as connection:
            session = connection.execute('SELECT expires, device FROM sessions WHERE digest = ?', (digest,)).fetchone()
        if not session or session[0] <= time.time():
            if '/api/' in request.path:
                return jsonify(error='Vuelve a entrar para continuar.', code='login'), 401
            return redirect(PREFIX + '/login', 303)
        g.device = session[1]
        g.session = digest

    @app.after_request
    def headers(response):
        response.headers['X-Content-Type-Options'] = 'nosniff'
        response.headers['Referrer-Policy'] = 'same-origin'
        response.headers['X-Frame-Options'] = 'DENY'
        response.headers['Permissions-Policy'] = 'camera=(), geolocation=(), microphone=(self)'
        response.headers['Cache-Control'] = 'no-store'
        response.headers['Content-Security-Policy'] = ("default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; "
            "connect-src 'self'; font-src 'self'; media-src 'self' data: blob:; worker-src 'self'; manifest-src 'self'; "
            "base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'")
        if secure:
            response.headers['Strict-Transport-Security'] = 'max-age=31536000'
        return response

    @app.get('/healthz')
    def health():
        return jsonify(ok=True, version=os.environ.get('RATITO_VERSION', 'development'))

    @app.route(PREFIX + '/login', methods=['GET', 'POST'])
    def login():
        error, status = '', 200
        if request.method == 'POST':
            now = time.monotonic()
            address = request.remote_addr or 'unknown'
            with auth_lock:
                # Bounded IP memory; entries expire rather than growing forever.
                for ip in list(attempts):
                    while attempts[ip] and attempts[ip][0] < now - 900:
                        attempts[ip].popleft()
                    if not attempts[ip]:
                        del attempts[ip]
                blocked = len(attempts.get(address, ())) >= 8 or len(attempts) >= 10000
                if not blocked:
                    attempts[address].append(now)
            if blocked:
                error, status = 'Demasiados intentos. Espera 15 minutos antes de volver a probar.', 429
            elif len(request.form.get('password', '')) <= 512 and check_password_hash(config['password_hash'], request.form.get('password', '')):
                token = secrets.token_urlsafe(32)
                device = secrets.token_hex(16)
                with db() as connection:
                    connection.execute('DELETE FROM sessions WHERE expires < ?', (time.time(),))
                    connection.execute('INSERT INTO sessions VALUES (?, ?, ?)', (hashlib.sha256(token.encode()).hexdigest(), int(time.time()) + YEAR, device))
                with auth_lock:
                    attempts.pop(address, None)
                response = redirect(PREFIX + '/', 303)
                response.set_cookie(COOKIE, token, max_age=YEAR, secure=secure, httponly=True, samesite='Strict', path=PREFIX + '/')
                return response
            else:
                error = 'La contraseña no es correcta. Inténtalo de nuevo.'
                status = 401
        return render_template_string(LOGIN, error=error), status

    @app.post(PREFIX + '/api/logout')
    def logout():
        with db() as connection:
            connection.execute('DELETE FROM sessions WHERE digest = ?', (g.session,))
        response = jsonify(ok=True)
        response.delete_cookie(COOKIE, path=PREFIX + '/', secure=secure, httponly=True, samesite='Strict')
        return response

    @app.route(PREFIX + '/api/state', methods=['GET', 'POST'])
    def state():
        with state_lock:
            current = read_state()
            if request.method == 'POST':
                payload = request.get_json()
                if not isinstance(payload, dict) or not isinstance(payload.get('set', {}), dict):
                    abort(400)
                for key, value in payload.get('set', {}).items():
                    if key in current and key not in ('saved', 'learned', 'words'):
                        # Merge individual preferences from concurrently open devices.
                        if isinstance(current[key], dict) and isinstance(value, dict):
                            current[key].update(value)
                        else:
                            current[key] = value
                for key in ('saved', 'learned', 'words'):
                    delta = payload.get(key, {})
                    if not isinstance(delta, dict) or not isinstance(delta.get('add', []), list) or not isinstance(delta.get('remove', []), list):
                        abort(400)
                    current[key] = [v for v in current[key] if v not in delta.get('remove', [])] + delta.get('add', [])
                current = clean_state(current)
                atomic_json(state_path, current)
            return jsonify(state=current)

    @app.post(PREFIX + '/api/shadowing')
    def shadowing():
        if request.content_length and request.content_length > MAX_REQUEST:
            abort(413)
        message = request.get_json()
        if not isinstance(message, dict):
            abort(400)
        if message.get('action') in ('note-draft-get', 'note-draft-save'):
            message['slot'] = 'web-' + g.device
        try:
            return jsonify(result=library.dispatch(message))
        except ShadowError as error:
            return jsonify(error=str(error), code=error.code)
        except Exception:
            app.logger.exception('Library operation failed (%s)', str(message.get('action', ''))[:40])
            return jsonify(error='No se pudo completar la operación. Vuelve a intentarlo.', code='server'), 500

    @app.post(PREFIX + '/api/recording')
    def recording():
        uploaded = request.files.get('audio')
        phrase = request.form.get('phrase', '')
        if not uploaded or not 1 <= len(phrase) <= 1200:
            abort(400)
        if not speech_limit.acquire(blocking=False):
            return jsonify(error='Hay otra grabación en curso. Prueba de nuevo en unos segundos.'), 429
        try:
            with tempfile.TemporaryDirectory(prefix='ratito-recording-') as work:
                source, wav = Path(work) / 'recording', Path(work) / 'recording.wav'
                uploaded.save(source)
                subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-protocol_whitelist', 'file,pipe', '-i', str(source), '-t', '30', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', str(wav)], check=True, timeout=25, capture_output=True)
                if not hasattr(recording, 'recognizer'):
                    from pronunciation import Recognizer
                    recording.recognizer = Recognizer()
                return jsonify(recording.recognizer.analyze(wav, phrase))
        except Exception:
            return jsonify(error='No se pudo escuchar la grabación. Prueba otra vez con una frase completa.'), 400
        finally:
            speech_limit.release()

    @app.get(PREFIX)
    def canonical():
        return redirect(PREFIX + '/', 308)

    @app.get(PREFIX + '/resources/<path:filename>')
    def optional_resource(filename):
        from listening import CATALOG
        allowed = {item['path'] for item in CATALOG['voices']['carlfm']['files'].values()} | {item['path'] for item in CATALOG['ambiences'].values()}
        if filename not in allowed: abort(404)
        path = ROOT / 'resources' / filename
        if not path.is_file(): abort(404)
        return send_file(path, conditional=True)

    @app.get(PREFIX + '/web-config.js')
    def web_config():
        return app.response_class('window.RatitoWebConfig=' + json.dumps({'version': os.environ.get('RATITO_VERSION', 'development')}) + ';', mimetype='text/javascript')

    @app.get(PREFIX + '/')
    @app.get(PREFIX + '/<path:filename>')
    def assets(filename='index.html'):
        path = (site / filename).resolve()
        if not path.is_relative_to(site.resolve()) or any(part.startswith('.') for part in Path(filename).parts):
            abort(404)
        # Keep all existing audio URLs. Safari receives MP3 instead of unsupported Ogg.
        if path.suffix == '.ogg' and path.with_suffix('.mp3').is_file():
            path = path.with_suffix('.mp3')
        if not path.is_file():
            abort(404)
        response = send_file(path, conditional=True)
        if filename == 'sw.js':
            response.headers['Service-Worker-Allowed'] = PREFIX + '/'
        return response

    return app


LOGIN = '''<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#fbf7dc"><title>Entrar · Un ratito</title><link rel="icon" href="icon.svg"><link rel="apple-touch-icon" href="apple-touch-icon.png"><link rel="stylesheet" href="login.css"></head><body><main><a class="brand" href="/ur/">un ratito</a><p class="eyebrow">TU ESPACIO PARA EL ESPAÑOL</p><h1>Un momento<br>para ti.</h1><p>Lee, escucha y vuelve a esas palabras<br>que quieres hacer tuyas.</p><form method="post" action="/ur/login"><label for="password">Contraseña de acceso</label><input id="password" name="password" type="password" autocomplete="current-password" required maxlength="512" autofocus aria-describedby="login-help"><button type="submit">Entrar <span aria-hidden="true">→</span></button>{% if error %}<p class="error" role="alert">{{ error }}</p>{% endif %}</form><p id="login-help" class="hint">Recordaremos este dispositivo para la próxima vez.<br>Tu biblioteca te espera también en tus otros dispositivos.</p><footer>Un poquito cada día.</footer></main></body></html>'''
