"""Captura Windows con PortAudio; análisis y WAV temporales siempre locales."""
import audioop  # El instalador incluye Python 3.12.
import base64
import logging
import tempfile
import threading
import wave
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from pronunciation import Recognizer


class Recorder:
    def __init__(self, notify, audio=None, recognizer=None):
        if audio is None:
            import sounddevice as audio
        self.audio = audio
        self.notify = notify
        self.recognizer = recognizer or Recognizer()
        self.pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix='ratito-voz')
        self.lock = threading.RLock()
        self.stream = self.timer = self.request = None
        self.serial = 0
        self.chunks = []
        self.size = 0
        self.rate = 16000
        self.closed = False
        self.overflow = False

    def _emit(self, serial, request, stage, **data):
        with self.lock:
            valid = not self.closed and serial == self.serial
        if valid:
            self.notify({'type': 'recording', 'id': request['id'],
                         'request': request['request'], 'stage': stage, **data})

    @staticmethod
    def _dispose(stream):
        if stream:
            try:
                stream.abort()
            except Exception:
                logging.getLogger(__name__).warning('El dispositivo de sonido ya no responde al detenerlo.')
            finally:
                try:
                    stream.close()
                except Exception:
                    logging.getLogger(__name__).warning('El dispositivo de sonido ya estaba desconectado.')

    def start(self, entry, request):
        self.cancel()
        with self.lock:
            if self.closed:
                return
            serial = self.serial
            self.request = current = {'id': entry['id'], 'phrase': entry['phrase'], 'request': request}
            self.chunks, self.size, self.overflow = [], 0, False
        try:
            rate = 16000
            try:
                self.audio.check_input_settings(samplerate=rate, channels=1, dtype='int16')
            except Exception:
                rate = int(self.audio.query_devices(kind='input')['default_samplerate'])
                self.audio.check_input_settings(samplerate=rate, channels=1, dtype='int16')
            if not 8000 <= rate <= 192000:
                raise ValueError('Frecuencia no admitida')
            self.rate = rate

            def capture(data, frames, timing, status):
                with self.lock:
                    if serial != self.serial or self.stream is None:
                        return
                    remaining = rate * 2 * 30 - self.size
                    chunk = bytes(data)[:max(0, remaining)]
                    self.chunks.append(chunk)
                    self.size += len(chunk)
                    self.overflow |= bool(status)

            stream = self.audio.RawInputStream(samplerate=rate, channels=1, dtype='int16', callback=capture)
            with self.lock:
                if serial != self.serial or self.closed:
                    stream.close()
                    return
                self.stream = stream
            stream.start()
            self._emit(serial, current, 'recording')
            with self.lock:
                if serial == self.serial and self.stream is stream:
                    self.timer = threading.Timer(30, lambda: self.stop(serial))
                    self.timer.daemon = True
                    self.timer.start()
        except Exception:
            self._emit(serial, current, 'error', message='No se pudo abrir el micrófono. Revisa la entrada predeterminada y permite el acceso al micrófono a las aplicaciones de escritorio en Configuración de Windows.')
            self.cancel()

    def stop(self, expected=None):
        with self.lock:
            if self.stream is None or (expected is not None and expected != self.serial):
                return
            stream, self.stream = self.stream, None
            if self.timer:
                self.timer.cancel()
                self.timer = None
            serial, request = self.serial, dict(self.request)
            data, rate, overflow = b''.join(self.chunks), self.rate, self.overflow
            self.chunks = []
        self._dispose(stream)
        if overflow:
            self._emit(serial, request, 'error', message='Se ha interrumpido parte del audio. Cierra otras aplicaciones de sonido y vuelve a grabar.')
            return
        if len(data) < rate:  # Menos de medio segundo.
            self._emit(serial, request, 'error', message='La toma es muy corta. Pulsa Grabar y di la frase completa antes de terminar.')
            return
        self._emit(serial, request, 'analysing')
        with self.lock:
            if self.closed or serial != self.serial:
                return
            self.pool.submit(self._analyze, serial, request, data, rate)

    def _analyze(self, serial, request, data, rate):
        try:
            if rate != 16000:
                data, _ = audioop.ratecv(data, 2, 1, rate, 16000, None)
            with tempfile.TemporaryDirectory(prefix='un-ratito-grabacion-') as directory:
                path = Path(directory) / 'toma.wav'
                with wave.open(str(path), 'wb') as output:
                    output.setparams((1, 2, 16000, 0, 'NONE', 'not compressed'))
                    output.writeframes(data)
                result = self.recognizer.analyze(path, request['phrase'])
                clip = 'data:audio/wav;base64,' + base64.b64encode(path.read_bytes()).decode('ascii')
            self._emit(serial, request, 'result', **result, recording=clip)
        except Exception:
            logging.getLogger(__name__).exception('Fallo del análisis local de voz')
            self._emit(serial, request, 'error', message='No se pudo analizar la toma. Comprueba la instalación del modelo de voz y vuelve a intentarlo.')

    def cancel(self):
        with self.lock:
            self.serial += 1
            stream, self.stream = self.stream, None
            if self.timer:
                self.timer.cancel()
                self.timer = None
            self.request = None
            self.chunks = []
        self._dispose(stream)

    def close(self):
        with self.lock:
            self.closed = True
        self.cancel()
        self.pool.shutdown(wait=True, cancel_futures=True)
