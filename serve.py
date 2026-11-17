#!/usr/bin/env python3
"""Vista de navegador con PDF y voz local. Escucha únicamente en 127.0.0.1."""
import argparse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent
if __name__ == '__main__' and Path(sys.prefix).resolve() != (ROOT / '.venv').resolve() and (ROOT / '.venv/bin/python').is_file():
    import os
    os.execv(str(ROOT / '.venv/bin/python'), [str(ROOT / '.venv/bin/python'), str(Path(__file__)), *sys.argv[1:]])

from shadowing import Library, ShadowError, MAX_REQUEST
from storage import StateStore


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT / 'web'), **kwargs)

    def list_directory(self, path):
        self.send_error(404)

    def do_POST(self):
        allowed = {f'127.0.0.1:{self.server.server_port}', f'localhost:{self.server.server_port}'}
        host, origin = self.headers.get('Host'), self.headers.get('Origin')
        if (host not in allowed or self.headers.get('X-Un-Ratito') != '1'
                or (origin and origin != f'http://{host}')
                or self.headers.get('Sec-Fetch-Site', 'same-origin') not in ('same-origin', 'none')):
            self.send_error(403)
            return
        if self.path != '/api/shadowing':
            self.send_error(404)
            return
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if length < 1 or length > MAX_REQUEST:
                self.send_error(413)
                return
            self.connection.settimeout(210)
            message = json.loads(self.rfile.read(length))
            response = {'result': self.server.library.dispatch(message)}
        except ShadowError as error:
            response = {'error': str(error), 'code': error.code}
        except Exception:
            response = {'error': 'No se pudo completar la operación. Comprueba el archivo y el espacio disponible.', 'code': 'storage'}
        content = json.dumps(response, ensure_ascii=False).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def end_headers(self):
        self.send_header('X-Content-Type-Options', 'nosniff')
        super().end_headers()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=8765)
    args = parser.parse_args()
    server = ThreadingHTTPServer(('127.0.0.1', args.port), Handler)
    server.library = Library(StateStore().path.parent / 'shadowing')
    print(f'Un ratito: http://127.0.0.1:{args.port}/ · Ctrl+C para cerrar', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        for token in list(server.library.uploads): server.library.upload_cancel(token)
        server.server_close()


if __name__ == '__main__':
    main()
