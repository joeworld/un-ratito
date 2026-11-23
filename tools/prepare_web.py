#!/usr/bin/env python3
"""Prepare the existing assets for Safari and fetch checksum-pinned speech models."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parents[1]

def download(url, path, digest):
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists() and hashlib.sha256(path.read_bytes()).hexdigest() == digest:
        return
    temporary = path.with_suffix('.download')
    urllib.request.urlretrieve(url, temporary)
    if hashlib.sha256(temporary.read_bytes()).hexdigest() != digest:
        temporary.unlink()
        raise ValueError('Speech model checksum mismatch')
    temporary.replace(path)

def prepare(models_only=False):
    models = json.loads((ROOT / 'modelos.json').read_text())
    voice = models['voice']
    download(voice['source'], ROOT / voice['file'], voice['sha256'])
    for name in ('voice.onnx.json', 'MODEL_CARD'):
        shutil.copyfile(ROOT / 'third_party/davefx' / name, ROOT / 'models/davefx' / name)
    recognition = models['recognition']
    destination = ROOT / recognition['directory']
    if not destination.is_dir():
        with tempfile.TemporaryDirectory() as work:
            archive = Path(work) / 'recognition.zip'
            download(recognition['source'], archive, recognition['download_sha256'])
            with zipfile.ZipFile(archive) as source:
                for member in source.infolist():
                    target = (ROOT / 'models' / member.filename).resolve()
                    if not target.is_relative_to((ROOT / 'models').resolve()):
                        raise ValueError('Invalid model archive')
                source.extractall(ROOT / 'models')
    if models_only:
        return
    def convert(path):
        subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-i', str(path), '-map_metadata', '-1', '-codec:a', 'libmp3lame', '-b:a', '64k', '-ar', '24000', '-y', str(path.with_suffix('.mp3'))], check=True)
        path.unlink()
    audio = list((ROOT / 'web').rglob('*.ogg'))
    with ThreadPoolExecutor(max_workers=2) as pool:
        list(pool.map(convert, audio))
    # URLs stay .ogg; web_host sends MP3 with the correct media type.
    assets = [str(path.relative_to(ROOT / 'web')) for path in (ROOT / 'web').rglob('*') if path.is_file() and path.parts[-2] == 'dictionary']
    assets += [str(path.relative_to(ROOT / 'web').with_suffix('.ogg')) for path in (ROOT / 'web').rglob('*.mp3')]
    (ROOT / 'web/offline-assets.json').write_text(json.dumps(sorted(assets)))
    version = __import__('os').environ.get('RATITO_VERSION', 'development')
    sw = ROOT / 'web/sw.js'
    sw.write_text(sw.read_text().replace("ur-shell-1", 'ur-shell-' + version[:12]))
    print(f'Prepared {len(audio)} recordings and verified speech models.')

if __name__ == '__main__':
    prepare('--models-only' in __import__('sys').argv)
