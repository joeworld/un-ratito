"""Prepara audios neuronales locales, reanudables, a dos velocidades."""
import argparse
import hashlib
import json
import os
import subprocess
import tempfile
import wave
from pathlib import Path

from piper import PiperVoice
from speech import synthesize

ROOT = Path(__file__).resolve().parent


def generate(originals=False, source=None, output=None):
    if source:
        entries = json.loads(Path(source).read_text())
    elif originals:
        from generar_contenido import original_entries
        entries = original_entries()[1]
    else:
        entries = json.loads((ROOT/'catalogo.json').read_text())['entries']
    output = Path(output) if output else ROOT/'web/audio'
    output.mkdir(exist_ok=True)
    manifest_path = output/'manifest.json'
    manifest = json.loads(manifest_path.read_text()) if manifest_path.exists() else {}
    model = ROOT/'models/davefx/voice.onnx'
    voice_hash = hashlib.sha256(model.read_bytes()+(model.with_suffix('.onnx.json')).read_bytes()).hexdigest()
    voice = PiperVoice.load(model)
    with tempfile.TemporaryDirectory(prefix='ratito-voz-') as temporary:
        wav = Path(temporary)/'phrase.wav'
        for index, entry in enumerate(entries):
            for speed, scale in [('natural',1.0), ('slow',1.35)]:
                key = f'{entry["id"]}-{speed}'
                digest = hashlib.sha256((voice_hash+'|'+entry['phrase']+'|'+str(scale)+('|narration-v1' if entry.get('narration') else '')).encode()).hexdigest()
                destination = output/f'{key}.ogg'
                if destination.exists() and destination.stat().st_size>1000 and manifest.get(key,{}).get('hash')==digest:
                    continue
                with wave.open(str(wav),'wb') as stream:
                    synthesize(voice, entry['phrase'], stream, speed, entry.get('narration', False))
                with wave.open(str(wav)) as stream:
                    duration = stream.getnframes()/stream.getframerate()
                    assert duration>0.15
                temporary_ogg = output/f'.{key}.tmp'
                subprocess.run(['ffmpeg','-nostdin','-y','-loglevel','error','-i',str(wav),'-c:a','libvorbis','-q:a','5','-f','ogg',str(temporary_ogg)],check=True)
                os.replace(temporary_ogg,destination)
                manifest[key]={'hash':digest,'duration':round(duration,3),'voice':'es_ES-davefx-medium','engine':'Piper 1.8.0'}
            if (index+1)%25==0 or index==len(entries)-1:
                temp_manifest=manifest_path.with_suffix('.tmp')
                temp_manifest.write_text(json.dumps(manifest,ensure_ascii=False,indent=2))
                os.replace(temp_manifest,manifest_path)
                print(f'Audio: {index+1}/{len(entries)} frases · dos velocidades',flush=True)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--originales',action='store_true')
    parser.add_argument('--source',type=Path,help='Colección JSON individual para preparar audios por lotes')
    args=parser.parse_args()
    generate(args.originales,args.source)
