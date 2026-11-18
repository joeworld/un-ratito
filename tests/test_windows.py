import json
import sys
import tempfile
import threading
import unittest
import wave
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app_windows import Desktop, PAGE
from recording_windows import Recorder
from storage import StateStore
from windows_smoke import cleanup


class BridgeTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.store = StateStore(Path(self.temp.name) / 'estado.json')
        self.store.write({'saved': [1, 500], 'learned': [500], 'pinned': False})
        self.desktop = Desktop(self.store)
        self.addCleanup(self.desktop.close)
        self.messages = []
        self.desktop.notify = self.messages.append
        self.desktop.window = SimpleNamespace(on_top=False)

    def send(self, **message):
        self.desktop.handle({'bridge': 'un-ratito', **message})

    def test_progress_survives_initialize_and_update(self):
        self.send(type='initialize')
        self.assertEqual(self.messages[-1]['state']['saved'], [1, 500])
        self.send(type='state', state={'saved': [1100], 'words':['sobremesa'], 'learned': [500], 'level': 'C2', 'pinned': True, 'showEnglish': True, 'viewMode':'expanded', 'audioSettings':{'speed':'slow','pause':4,'transition':8},'dailyCount':12,'dailyAnchor':{'date':'2026-11-18','offset':85},'dailyPlayback':{'repetitions':2,'loop':False},'textSize':'large'})
        state = self.store.read()
        self.assertEqual(state['saved'], [1100])
        self.assertEqual(state['words'], ['sobremesa'])
        self.assertEqual(state['learned'], [500])
        self.assertFalse(state['pinned'])
        self.assertFalse(state['showEnglish'])
        self.assertEqual(state['level'], 'C2')
        self.assertEqual(state['viewMode'], 'expanded')
        self.assertEqual(state['audioSettings'], {'speed':'slow','pause':4,'transition':8})
        self.assertTrue(self.messages[-1]['success'])
        self.assertEqual(state['dailyCount'], 12)
        self.assertEqual(state['dailyPlayback'], {'repetitions':2,'loop':False})
        self.assertEqual(state['dailyAnchor'], {'date':'2026-11-18','offset':85})
        self.assertEqual(state['textSize'], 'large')

    def test_pin_and_window_do_not_overwrite_progress(self):
        self.send(type='pin', pinned=True)
        self.desktop.resized(450, 780)
        self.desktop.moved(100, 80)
        self.assertTrue(self.desktop.closing())
        state = self.store.read()
        self.assertTrue(state['pinned'])
        self.assertEqual(state['saved'], [1, 500])
        self.assertEqual(state['window']['width'], 450)

    def test_invalid_messages_and_navigation_are_rejected(self):
        for message in [None, [], {'type': 'state', 'state': {}}, {'bridge': 'other', 'type': 'state', 'state': {}}]:
            self.desktop.handle(message)
        self.send(type='state', state=[])
        for identifier in [True, 0, 1101, '1']:
            self.send(type='record-start', id=identifier, request='example')
        self.assertIsNone(self.desktop.recorder)
        self.assertEqual(self.store.read()['saved'], [1, 500])
        for uri, cancelled in [(PAGE, False), (PAGE + '#detail', False), ('https://example.com', True), ('file:///C:/secret.txt', True)]:
            event = SimpleNamespace(Uri=uri, Cancel=False)
            self.desktop.on_navigation(None, event)
            self.assertEqual(event.Cancel, cancelled)

    def test_write_failure_is_reported(self):
        with patch.object(self.store, 'write', side_effect=OSError('sin espacio')):
            with self.assertLogs(level='ERROR'):
                self.send(type='state', state={'saved': [5]})
        self.assertFalse(self.messages[-1]['success'])

    def test_windows_storage_uses_local_appdata(self):
        with patch('storage.sys.platform', 'win32'), patch.dict('os.environ', {'LOCALAPPDATA': self.temp.name}):
            self.assertEqual(StateStore().path, Path(self.temp.name) / 'un-ratito/estado.json')


class SmokeCleanupTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='ratito-smoke-test-')
        self.addCleanup(self.temp.cleanup)
        self.directory = Path(self.temp.name) / 'smoke'
        self.cache_file = self.directory / 'webview-cache/EBWebView/BrowserMetrics/metrics.pma'
        self.cache_file.parent.mkdir(parents=True)
        self.cache_file.write_bytes(b'cache')
        self.report = Path(self.temp.name) / 'report.json'

    def locked(self, filename=None, code=5):
        error = PermissionError(13, 'Access is denied', str(filename or self.cache_file))
        error.winerror = code
        return error

    def test_retries_a_releasing_cache_lock_and_removes_the_directory(self):
        import shutil
        effects = iter([self.locked(), self.locked(code=32), None])
        def attempt():
            error = next(effects)
            if error:
                raise error
            shutil.rmtree(self.directory)
        temporary = SimpleNamespace(name=str(self.directory), cleanup=Mock(side_effect=attempt))
        with patch('windows_smoke.time.sleep') as sleep:
            self.assertTrue(cleanup(temporary, self.report))
        self.assertEqual(temporary.cleanup.call_count, 3)
        self.assertEqual([call.args[0] for call in sleep.call_args_list], [.1, .2])
        self.assertFalse(self.directory.exists())

    def test_persistent_cache_lock_preserves_both_success_and_failure_reports(self):
        for ok in (True, False):
            with self.subTest(ok=ok):
                original = {'ok': ok, 'checks': {'audio': True}, 'error': 'original failure' if not ok else None}
                self.report.write_text(json.dumps(original), encoding='utf-8')
                temporary = SimpleNamespace(name=str(self.directory), cleanup=Mock(side_effect=self.locked()))
                with patch('windows_smoke.time.sleep') as sleep:
                    self.assertFalse(cleanup(temporary, self.report))
                self.assertEqual(temporary.cleanup.call_count, 6)
                self.assertEqual(sleep.call_count, 5)
                result = json.loads(self.report.read_text(encoding='utf-8'))
                self.assertIn('cleanup_warning', result)
                for key, value in original.items():
                    self.assertEqual(result[key], value)

    def test_unrelated_cleanup_errors_are_not_suppressed(self):
        errors = [self.locked(self.directory / 'estado.json'),
                  self.locked(Path(self.temp.name) / 'another-cache/metrics.pma'),
                  self.locked(code=112), OSError('disk error')]
        for error in errors:
            with self.subTest(error=error):
                temporary = SimpleNamespace(name=str(self.directory), cleanup=Mock(side_effect=error))
                with patch('windows_smoke.time.sleep') as sleep:
                    with self.assertRaises(OSError):
                        cleanup(temporary, self.report)
                    sleep.assert_not_called()
                self.assertEqual(temporary.cleanup.call_count, 1)

    @unittest.skipUnless(sys.platform == 'win32', 'Windows file sharing semantics')
    def test_real_windows_cache_lock_is_released_before_retry(self):
        import ctypes
        from ctypes import wintypes
        kernel = ctypes.WinDLL('kernel32', use_last_error=True)
        kernel.CreateFileW.argtypes = [wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD,
                                      ctypes.c_void_p, wintypes.DWORD, wintypes.DWORD, wintypes.HANDLE]
        kernel.CreateFileW.restype = wintypes.HANDLE
        kernel.CloseHandle.argtypes = [wintypes.HANDLE]
        temporary = tempfile.TemporaryDirectory(dir=self.temp.name)
        # Usamos un TemporaryDirectory real para verificar su limpieza y sus reintentos.
        self.addCleanup(temporary.cleanup)
        cache = Path(temporary.name) / 'webview-cache/EBWebView/BrowserMetrics'
        cache.mkdir(parents=True)
        target = cache / 'metrics.pma'
        target.write_bytes(b'cache')
        handle = kernel.CreateFileW(str(target), 0x80000000, 0, None, 3, 0, None)
        self.assertNotEqual(handle, ctypes.c_void_p(-1).value)
        release = threading.Timer(.35, lambda: kernel.CloseHandle(handle))
        release.start()
        try:
            self.assertTrue(cleanup(temporary, self.report))
            self.assertFalse(Path(temporary.name).exists())
        finally:
            release.join()


class Audio:
    def __init__(self, fallback=False, failure=False):
        self.fallback, self.failure = fallback, failure
        self.stream = None

    def check_input_settings(self, **settings):
        if self.failure or (self.fallback and settings['samplerate'] == 16000):
            raise RuntimeError('dispositivo no disponible')

    def query_devices(self, **kwargs):
        return {'default_samplerate': 48000}

    def RawInputStream(self, **settings):
        self.stream = SimpleNamespace(start=lambda: None, abort=lambda: None, close=lambda: None, **settings)
        return self.stream

    def samples(self, seconds=1):
        stream = self.stream
        frames = int(stream.samplerate * seconds)
        stream.callback(bytes(frames * 2), frames, None, False)


class Recognition:
    def __init__(self):
        self.path = None
        self.release = None
        self.started = threading.Event()

    def analyze(self, path, phrase):
        self.path = path
        with wave.open(str(path), 'rb') as recording:
            assert recording.getframerate() == 16000
            assert recording.getnchannels() == 1
            assert recording.getsampwidth() == 2
            assert recording.getnframes() == 16000
        self.started.set()
        if self.release:
            self.release.wait(3)
        return {'transcript': phrase, 'comparison': {'exact': True}}


class RecordingTest(unittest.TestCase):
    def make(self, audio=None):
        messages = []
        finished = threading.Event()
        recognition = Recognition()
        def notify(message):
            messages.append(message)
            if message['stage'] in ('result', 'error'):
                finished.set()
        recorder = Recorder(notify, audio=audio or Audio(), recognizer=recognition)
        self.addCleanup(recorder.close)
        return recorder, recognition, messages, finished

    def test_capture_resamples_and_deletes_temporary_audio(self):
        recorder, recognition, messages, finished = self.make(Audio(fallback=True))
        recorder.start({'id': 1, 'phrase': 'Buenos días'}, 'take1')
        recorder.audio.samples()
        recorder.stop()
        self.assertTrue(finished.wait(3))
        self.assertEqual([m['stage'] for m in messages], ['recording', 'analysing', 'result'])
        self.assertTrue(messages[-1]['recording'].startswith('data:audio/wav;base64,'))
        self.assertFalse(recognition.path.exists())

    def test_cancel_drops_stale_analysis_and_removes_temporary_audio(self):
        recorder, recognition, messages, finished = self.make()
        recognition.release = threading.Event()
        recorder.start({'id': 1, 'phrase': 'Buenos días'}, 'take1')
        recorder.audio.samples()
        recorder.stop()
        self.assertTrue(recognition.started.wait(3))
        recorder.cancel()
        recognition.release.set()
        recorder.pool.shutdown(wait=True)
        self.assertNotIn('result', [m['stage'] for m in messages])
        self.assertFalse(recognition.path.exists())

    def test_unavailable_microphone_and_short_recording(self):
        recorder, _, messages, _ = self.make(Audio(failure=True))
        recorder.start({'id': 1, 'phrase': 'Hola'}, 'take1')
        self.assertEqual(messages[-1]['stage'], 'error')
        self.assertIsNone(recorder.stream)
        recorder.audio = Audio()
        recorder.start({'id': 1, 'phrase': 'Hola'}, 'take2')
        recorder.audio.samples(.1)
        recorder.stop()
        self.assertIn('corta', messages[-1]['message'])
        self.assertIsNone(recorder.timer)

    def test_disconnected_device_can_be_cancelled_and_closed(self):
        recorder, _, _, _ = self.make()
        recorder.start({'id': 1, 'phrase': 'Hola'}, 'take1')
        def disconnected():
            raise RuntimeError('dispositivo desconectado')
        recorder.stream.abort = recorder.stream.close = disconnected
        with self.assertLogs('recording_windows', level='WARNING'):
            recorder.cancel()
        self.assertIsNone(recorder.stream)
        self.assertIsNone(recorder.timer)

    def test_capture_is_bounded_and_old_timer_cannot_stop_new_take(self):
        recorder, _, messages, _ = self.make()
        recorder.start({'id': 1, 'phrase': 'Hola'}, 'take1')
        serial = recorder.serial
        recorder.audio.samples(31)
        self.assertEqual(recorder.size, 16000 * 2 * 30)
        recorder.start({'id': 1, 'phrase': 'Hola'}, 'take2')
        recorder.stop(serial)
        self.assertIsNotNone(recorder.stream)
        self.assertEqual(messages[-1]['request'], 'take2')
        recorder.cancel()
        self.assertIsNone(recorder.stream)
        self.assertFalse(recorder.chunks)


if __name__ == '__main__':
    unittest.main()
