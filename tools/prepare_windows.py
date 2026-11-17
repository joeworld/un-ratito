"""Recursos reproducibles del instalador; ninguna descarga ocurre durante el uso."""
import hashlib
import importlib.metadata
import json
import shutil
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'build/resources'
OUT.mkdir(parents=True, exist_ok=True)
model = json.loads((ROOT / 'modelos.json').read_text(encoding='utf-8'))['recognition']
archive = OUT / 'vosk-es.zip'
if not archive.exists() or hashlib.sha256(archive.read_bytes()).hexdigest() != model['download_sha256']:
    urllib.request.urlretrieve(model['source'], archive)
assert hashlib.sha256(archive.read_bytes()).hexdigest() == model['download_sha256'], 'Modelo Vosk no coincide'
with zipfile.ZipFile(archive) as package:
    for member in package.infolist():
        target = (ROOT / 'models' / member.filename).resolve()
        if not target.is_relative_to((ROOT / 'models').resolve()):
            raise ValueError('Ruta no válida en el modelo')
    package.extractall(ROOT / 'models')
# La misma voz de las frases permite leer PDF nuevos sin conexión.
voice = json.loads((ROOT / 'modelos.json').read_text(encoding='utf-8'))['voice']
voice_path = ROOT / voice['file']
voice_path.parent.mkdir(parents=True, exist_ok=True)
if not voice_path.exists() or hashlib.sha256(voice_path.read_bytes()).hexdigest() != voice['sha256']:
    urllib.request.urlretrieve(voice['source'], voice_path)
assert hashlib.sha256(voice_path.read_bytes()).hexdigest() == voice['sha256'], 'La voz no coincide'
shutil.copyfile(ROOT / 'third_party/davefx/voice.onnx.json', voice_path.with_suffix('.onnx.json'))
shutil.copyfile(ROOT / 'third_party/davefx/MODEL_CARD', voice_path.parent / 'MODEL_CARD')
# Bootstrapper oficial de Microsoft, cuya firma Authenticode se comprueba en CI.
url = 'https://go.microsoft.com/fwlink/p/?LinkId=2124703'
urllib.request.urlretrieve(url, OUT / 'MicrosoftEdgeWebview2Setup.exe')
licenses = OUT / 'licenses'
licenses.mkdir(exist_ok=True)
for dist in importlib.metadata.distributions():
    name = dist.metadata['Name']
    target = licenses / name
    target.mkdir(exist_ok=True)
    (target / 'METADATA.txt').write_text(dist.read_text('METADATA') or dist.read_text('PKG-INFO') or name, encoding='utf-8')
    for entry in dist.files or []:
        if any(part.lower().startswith(('license', 'copying', 'notice')) for part in entry.parts):
            source = Path(dist.locate_file(entry))
            if source.is_file():
                destination = target / str(entry).replace('/', '_').replace('\\', '_')
                shutil.copyfile(source, destination)
# Licencia de la distribución de Python incluida en el ejecutable.
import sys
python_license = Path(sys.base_prefix) / 'LICENSE.txt'
if python_license.exists():
    shutil.copyfile(python_license, licenses / 'Python-LICENSE.txt')
print('Modelo verificado, WebView2 y licencias preparados.')
