#!/usr/bin/env python3
"""Nota Windows: WebView2 local, puente limitado y progreso por usuario."""
import json
import logging
import sys
import tempfile
import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from storage import StateStore, clean_state

ROOT = Path(__file__).resolve().parent
# System.Uri en Windows trata la consulta de file:// como parte del nombre.
PAGE = (ROOT / 'web/index.html').as_uri()


class Desktop:
    def __init__(self, store=None, recorder_factory=None):
        self.store = store or StateStore()
        self.state = self.store.read()
        self.lock = threading.RLock()
        self.window = None
        self.recorder = None
        self.shadowing = None
        self.recorder_factory = recorder_factory
        self.closed = False
        self.catalog = {e['id']: e for e in json.loads((ROOT / 'catalogo.json').read_text(encoding='utf-8'))['entries']}
        self.queue = ThreadPoolExecutor(max_workers=1, thread_name_prefix='ratito-escritorio')

    def notify(self, payload):
        if self.window and not self.closed:
            self.window.run_js('window.RatitoDesktop && window.RatitoDesktop.receive(' + json.dumps(payload, ensure_ascii=True) + ')')

    def persist(self):
        try:
            self.store.write(self.state)
            return True
        except OSError:
            logging.exception('No se pudo guardar el progreso')
            return False

    def handle(self, message):
        if not isinstance(message, dict) or message.get('bridge') != 'un-ratito':
            return
        kind = message.get('type')
        if self.closed and kind != 'state':
            return
        if kind == 'initialize':
            self.notify({'type': 'ready', 'state': self.state, 'warning': self.store.warning,
                         'capabilities': {'pin': True, 'recording': (ROOT / 'models/vosk-model-small-es-0.42').is_dir()}})
        elif kind == 'shadowing':
            if self.shadowing is None:
                from shadowing import Bridge
                self.shadowing = Bridge(self.store.path.parent / 'shadowing', self.notify)
            self.shadowing.handle(message)
        elif kind == 'state' and isinstance(message.get('state'), dict):
            content = clean_state(message['state'])
            with self.lock:
                for key in ('startDate', 'saved', 'words', 'learned', 'level', 'viewMode', 'audioSettings', 'dailyCount', 'dailyAnchor', 'dailyPlayback', 'textSize', 'familySettings'):
                    self.state[key] = content[key]
                self.state['showEnglish'] = False
                success = self.persist()
            self.notify({'type': 'saved', 'success': success})
        elif kind == 'pin' and type(message.get('pinned')) is bool:
            self.window.on_top = message['pinned']
            with self.lock:
                self.state['pinned'] = message['pinned']
                success = self.persist()
            self.notify({'type': 'saved', 'success': success})
        elif kind == 'record-start':
            identifier, request = message.get('id'), message.get('request')
            if type(identifier) is not int or identifier not in self.catalog or not isinstance(request, str) or not 0 < len(request) <= 80:
                return
            if self.recorder is None:
                if self.recorder_factory is None:
                    from recording_windows import Recorder
                    self.recorder_factory = Recorder
                self.recorder = self.recorder_factory(self.notify)
            self.recorder.start(self.catalog[identifier], request)
        elif kind in ('record-stop', 'record-cancel') and self.recorder:
            if self.recorder.request and self.recorder.request['request'] == message.get('request'):
                self.recorder.stop() if kind == 'record-stop' else self.recorder.cancel()

    def attach_bridge(self):
        # Adaptador específico a pywebview 6.2.1. Sustituye su API dinámica
        # (new Function) por WebMessageReceived para conservar la CSP estricta.
        browser = self.window.native.browser
        browser.webview.WebMessageReceived -= browser.on_script_notify
        browser.webview.WebMessageReceived += self.on_message
        browser.webview.NavigationStarting += self.on_navigation

    def on_message(self, sender, args):
        try:
            if len(args.WebMessageAsJson) > 36 * 1024 * 1024:
                return
            message = json.loads(args.WebMessageAsJson)
            if message.get('type') != 'shadowing' and len(args.WebMessageAsJson) > 64000:
                return
            if not self.closed:
                self.queue.submit(self.handle, message)
        except (ValueError, RuntimeError):
            logging.exception('Mensaje de escritorio no válido')

    def on_navigation(self, sender, args):
        if str(args.Uri).split('#', 1)[0] != PAGE:
            args.Cancel = True

    def resized(self, width, height):
        with self.lock:
            self.state.setdefault('window', {}).update(width=int(width), height=int(height))

    def moved(self, x, y):
        with self.lock:
            self.state.setdefault('window', {}).update(x=int(x), y=int(y))

    def closing(self):
        with self.lock:
            success = self.persist()
        if not success:
            return self.window.create_confirmation_dialog('No se pudo guardar', 'No se ha podido guardar el progreso. ¿Quieres cerrar sin guardar los últimos cambios?')
        return True

    def close(self):
        self.closed = True
        self.queue.shutdown(wait=True, cancel_futures=False)
        if self.recorder:
            self.recorder.close()
        if self.shadowing:
            self.shadowing.close()


def self_test(report):
    """Verifica el paquete instalado sin abrir micrófonos ni modificar progreso."""
    import tempfile
    import wave
    import sounddevice
    import webview
    from pronunciation import Recognizer
    from recording_windows import Recorder
    catalog = json.loads((ROOT / 'catalogo.json').read_text(encoding='utf-8'))
    assert len(catalog['entries']) == 1100
    assert len(list((ROOT / 'web/audio').glob('*.ogg'))) == 2200
    assert len(list((ROOT / 'web/dictionary').glob('[0-9a-f][0-9a-f].js'))) == 64
    assert (ROOT / 'web/desktop.js').is_file()
    with tempfile.TemporaryDirectory() as directory:
        state = StateStore(Path(directory) / 'estado.json')
        state.write({'saved': [1, 1100], 'level': 'C2', 'words': ['sobremesa']})
        assert state.read()['words'] == ['sobremesa']
        assert state.read()['saved'] == [1, 1100]
        from shadowing import Library
        import base64
        import io
        import zipfile
        library = Library(Path(directory) / 'shadowing')
        assert len(library.stories) == 3
        assert len(list((ROOT / 'web/story-audio').glob('*.ogg'))) == 130
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, 'w') as archive:
            archive.writestr('word/document.xml', '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Hola. Vamos al mercado.</w:t></w:r></w:p></w:body></w:document>')
        document = library.import_pdf(base64.b64encode(buffer.getvalue()).decode(), 'Prueba.docx')
        assert document['count'] == 2
        speech = library.audio(document['id'], 0, 'natural')
        assert len(base64.b64decode(speech.split(',')[1])) > 1000
        narration = library.audio(document['id'], 0, 'natural', end=2)
        assert len(base64.b64decode(narration.split(',')[1])) > 1000
        library.save({'id': document['id'], 'position': {'index': 1}})
        assert Library(library.directory).state()['positions'][document['id']]['index'] == 1
        edited = library.edit({'id':document['id'],'revision':0,'title':'Pausas',
            'changes':[{'start':0,'end':2,'text':'Hola [pausa 0,5s] vamos al mercado.'}]})['document']
        assert edited['narration'][0]['pauseAfter'] == .5 and len(edited['narration']) == 2
        preview = library.preview_audio('Hola', 'natural')
        assert len(base64.b64decode(preview.split(',')[1])) > 1000
        assert Library(library.directory).get(document['id'])['revision'] == 1
        wav = Path(directory) / 'silencio.wav'
        with wave.open(str(wav), 'wb') as output:
            output.setparams((1, 2, 16000, 0, 'NONE', 'not compressed'))
            output.writeframes(bytes(32000))
        result = Recognizer().analyze(wav, 'Hola')
        assert result['duration'] == 1.0 and result['transcript'] == ''
    Path(report).write_text(json.dumps({'ok': True, 'phrases': 1100, 'audio': 2200,
                                       'dictionary_shards': 64, 'vosk': 'loaded', 'piper': 'synthesized', 'shadowing': 'imported-edited-and-bookmarked', 'portaudio': sounddevice.get_portaudio_version()[1]}), encoding='utf-8')


def single_instance():
    """Evita dos notas escribiendo a la vez sobre el mismo progreso."""
    import ctypes
    from ctypes import wintypes
    kernel = ctypes.WinDLL('kernel32', use_last_error=True)
    kernel.CreateMutexW.argtypes = [ctypes.c_void_p, wintypes.BOOL, wintypes.LPCWSTR]
    kernel.CreateMutexW.restype = wintypes.HANDLE
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    mutex = kernel.CreateMutexW(None, False, r'Local\joeworld.UnRatito')
    if not mutex:
        raise ctypes.WinError(ctypes.get_last_error())
    if ctypes.get_last_error() == 183:  # ERROR_ALREADY_EXISTS
        user = ctypes.WinDLL('user32', use_last_error=True)
        user.FindWindowW.argtypes = [wintypes.LPCWSTR, wintypes.LPCWSTR]
        user.FindWindowW.restype = wintypes.HWND
        user.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int]
        user.SetForegroundWindow.argtypes = [wintypes.HWND]
        window = user.FindWindowW(None, 'Un ratito · Español cotidiano')
        if window:
            user.ShowWindow(window, 9)
            user.SetForegroundWindow(window)
        kernel.CloseHandle(mutex)
        return None
    return lambda: kernel.CloseHandle(mutex)


def main():
    if len(sys.argv) == 4 and sys.argv[1] == '--extract-pdf':
        from shadowing import extract_worker
        extract_worker(sys.argv[2], sys.argv[3])
        return
    if len(sys.argv) == 3 and sys.argv[1] == '--self-test':
        self_test(sys.argv[2])
        return
    import webview
    smoke = len(sys.argv) == 3 and sys.argv[1] == '--smoke-test'
    release_instance = (lambda: None) if smoke else single_instance()
    if release_instance is None:
        return
    trace = None
    if smoke:
        import faulthandler
        trace = Path(sys.argv[2]).with_suffix('.trace.log').open('w')
        faulthandler.dump_traceback_later(35, file=trace)
    temporary = tempfile.TemporaryDirectory(prefix='ratito-smoke-') if smoke else None
    app = Desktop(StateStore(Path(temporary.name) / 'estado.json') if smoke else None)
    app.store.path.parent.mkdir(parents=True, exist_ok=True)
    logging.basicConfig(filename=app.store.path.parent / 'errores.log', level=logging.WARNING, encoding='utf-8')
    geometry = app.state.get('window', {})
    # Centrar siempre es seguro al cambiar de monitor; restaura el tamaño.
    app.window = webview.create_window('Un ratito · Español cotidiano', PAGE,
        width=geometry.get('width', 420), height=geometry.get('height', 730),
        min_size=(360, 520), on_top=app.state['pinned'], background_color='#fbf7dc',
        text_select=True)
    app.window.events.before_show += app.attach_bridge
    app.window.events.resized += app.resized
    app.window.events.moved += app.moved
    app.window.events.closing += app.closing
    timer = None
    if smoke:
        from windows_smoke import attach, cleanup
        timer = attach(app, sys.argv[2])
    webview.settings['ALLOW_DOWNLOADS'] = False
    webview.settings['OPEN_EXTERNAL_LINKS_IN_BROWSER'] = False
    webview.settings['ALLOW_FILE_URLS'] = True
    try:
        webview.start(gui='edgechromium', private_mode=True, http_server=False,
                      storage_path=str(app.store.path.parent / 'webview-cache'),
                      localization={'global.quitConfirmation': '¿Cerrar Un ratito?'})
    finally:
        app.close()
        release_instance()
        if trace:
            faulthandler.cancel_dump_traceback_later()
            trace.close()
        if timer:
            timer.cancel()
        if temporary:
            logging.shutdown()
            cleanup(temporary, sys.argv[2])


if __name__ == '__main__':
    if len(sys.argv) == 3 and sys.argv[1] in ('--smoke-test', '--self-test'):
        try:
            main()
        except Exception:
            import traceback
            Path(sys.argv[2]).write_text(json.dumps({'ok': False, 'error': traceback.format_exc()}), encoding='utf-8')
            raise SystemExit(1)
    else:
        main()
