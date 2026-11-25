"""Stage shared code and verified mobile assets. Never copies user data or keys."""
import concurrent.futures, hashlib, json, shutil, tarfile, urllib.request, zipfile, wave
from pathlib import Path
ROOT=Path(__file__).resolve().parent.parent
BUILD=ROOT/'build'
DOWNLOADS=BUILD/'android-downloads'
SOURCES={
    'sherpa.aar': ('https://github.com/k2-fsa/sherpa-onnx/releases/download/v1.13.8/sherpa-onnx-1.13.8.aar','633c24321e06b1fe79feafa03ea16cbc0f8a286641e2da3559bac91bdb13bd96'),
    'davefx.tar.bz2': ('https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-es_ES-davefx-medium.tar.bz2','a3f6beb54a9cb893279f72978a22f807a4d9fc9c7848157b524d5cc7b7f58b22'),
    'vosk.zip': ('https://alphacephei.com/vosk/models/vosk-model-small-es-0.42.zip','09b239888f633ef2f0b4e09736e3d9936acfd810bc65d53fad45261762c6511f'),
}
def download(item):
    name,(url,expected)=item; path=DOWNLOADS/name
    if not path.exists(): urllib.request.urlretrieve(url,path)
    if hashlib.file_digest(path.open('rb'),'sha256').hexdigest()!=expected: raise ValueError('Checksum mismatch: '+name)
    return name

def main():
    DOWNLOADS.mkdir(parents=True,exist_ok=True)
    with concurrent.futures.ThreadPoolExecutor(3) as pool: list(pool.map(download,SOURCES.items()))
    assets=BUILD/'android-assets';python=BUILD/'android-python'
    assets.mkdir(exist_ok=True);python.mkdir(exist_ok=True)
    shutil.copytree(ROOT/'web',assets/'web',dirs_exist_ok=True)
    # Intentional pauses use the same native audio clock as speech, including with
    # the screen off. A 30-second PCM segment is seeked to the requested duration.
    with wave.open(str(assets/'web/audio/listening-pause.wav'),'wb') as pause:
        pause.setparams((1,2,16000,0,'NONE','not compressed'))
        pause.writeframes(bytes(30*16000*2))
    for name in ('listening','shadowing','storage','speech','notes','families','study_assistant','pronunciation'):
        shutil.copy2(ROOT/(name+'.py'),python)
    for name in ('listening-assets.json','catalogo.json','contenido_c1.json','contenido_c2.json','metadatos_originales.json','historias.json'):
        shutil.copy2(ROOT/name,python)
    shutil.copytree(ROOT/'third_party',assets/'third_party',dirs_exist_ok=True)
    shutil.copy2(ROOT/'LICENSE',assets/'LICENSE.txt')
    models=assets/'models';models.mkdir(exist_ok=True)
    with tarfile.open(DOWNLOADS/'davefx.tar.bz2') as archive: archive.extractall(models,filter='data')
    with zipfile.ZipFile(DOWNLOADS/'vosk.zip') as archive: archive.extractall(models)
    print('Shared interface, Python library and offline voices staged.')
if __name__=='__main__':main()
