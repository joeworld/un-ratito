"""Optional, checksum-pinned audio resources. Downloads never block the audio worker."""
import base64
import hashlib
import json
import os
from pathlib import Path
import shutil
import tempfile
import threading
import urllib.request

ROOT = Path(__file__).resolve().parent
CATALOG = json.loads((ROOT / 'listening-assets.json').read_text(encoding='utf-8'))


class ResourceError(ValueError):
    pass


class Resources:
    def __init__(self, directory, android=False):
        self.directory = Path(directory)
        self.android = android
        self.jobs = {}
        self.lock = threading.RLock()

    def files(self, key):
        if key == 'carlfm':
            names = ('android.onnx', 'tokens.txt', 'MODEL_CARD') if self.android else ('voice.onnx', 'voice.onnx.json', 'MODEL_CARD')
            return {name: CATALOG['voices']['carlfm']['files'][name] for name in names}
        if key in CATALOG['ambiences']:
            return {key+'.wav': CATALOG['ambiences'][key]}
        raise ResourceError('Este sonido no está disponible.')

    def path(self, key):
        self.files(key)
        return self.directory / key

    def ready(self, key):
        files = self.files(key)
        return all((self.path(key)/name).is_file() and (self.path(key)/name).stat().st_size == item['bytes'] for name,item in files.items())

    def status(self):
        with self.lock:
            return {key: {'installed': self.ready(key), 'bytes': sum(f['bytes'] for f in self.files(key).values()),
                          **self.jobs.get(key, {})} for key in ('carlfm', *CATALOG['ambiences'])}

    def start(self, key):
        self.files(key)
        with self.lock:
            if self.ready(key) or self.jobs.get(key, {}).get('downloading'): return self.status()
            self.jobs[key] = {'downloading': True, 'received': 0, 'error': ''}
            threading.Thread(target=self._download, args=(key,), daemon=True, name='ratito-download').start()
        return self.status()

    def _download(self, key):
        temporary = None
        try:
            self.directory.mkdir(parents=True, exist_ok=True)
            temporary = Path(tempfile.mkdtemp(prefix=key+'-', dir=self.directory))
            for name, item in self.files(key).items():
                digest = hashlib.sha256(); received = 0
                request = urllib.request.Request(CATALOG['base'] + item['path'], headers={'User-Agent':'UnRatito/optional-audio'})
                with urllib.request.urlopen(request, timeout=45) as response, (temporary/name).open('wb') as stream:
                    while chunk := response.read(65536):
                        received += len(chunk)
                        if received > item['bytes']: raise ResourceError('Descarga no válida. Vuelve a intentarlo.')
                        stream.write(chunk);digest.update(chunk)
                        with self.lock: self.jobs[key]['received'] += len(chunk)
                if received != item['bytes'] or digest.hexdigest() != item['sha256']:
                    raise ResourceError('No se pudo verificar la descarga. Vuelve a intentarlo.')
            with self.lock:
                if self.path(key).exists(): shutil.rmtree(self.path(key))
                os.replace(temporary, self.path(key));temporary = None
                self.jobs.pop(key, None)
        except Exception:
            with self.lock: self.jobs[key] = {'downloading': False, 'error':'No se pudo descargar. Comprueba la conexión y el espacio disponible; puedes reintentarlo.'}
        finally:
            if temporary: shutil.rmtree(temporary, ignore_errors=True)

    def remove(self, key):
        with self.lock:
            if self.jobs.get(key,{}).get('downloading'): raise ResourceError('Espera a que termine la descarga.')
            shutil.rmtree(self.path(key), ignore_errors=True)
            self.jobs.pop(key, None)
        return self.status()

    def sound(self, key):
        if key not in CATALOG['ambiences'] or not self.ready(key):
            raise ResourceError('Descarga primero este ambiente en Ajustes.')
        return 'data:audio/wav;base64,'+base64.b64encode((self.path(key)/(key+'.wav')).read_bytes()).decode('ascii')
