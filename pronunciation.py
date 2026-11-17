"""Reconocimiento y comentarios orientativos, sin puntuar el acento."""
import json
import re
import threading
import unicodedata
import wave
from difflib import SequenceMatcher
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def normalize_word(word):
    # Se omiten tildes vocálicas; ñ y n siguen siendo sonidos distintos.
    word=word.lower().replace('ñ','\x00')
    return ''.join(c for c in unicodedata.normalize('NFD',word) if not unicodedata.combining(c)).replace('\x00','ñ')


def compare_transcript(phrase, transcript):
    target=re.findall(r'[^\W\d_]+',phrase,flags=re.UNICODE)
    heard=re.findall(r'[^\W\d_]+',transcript,flags=re.UNICODE)
    a,b=[normalize_word(w) for w in target],[normalize_word(w) for w in heard]
    matches=set()
    for block in SequenceMatcher(None,a,b,autojunk=False).get_matching_blocks():
        matches.update(range(block.a,block.a+block.size))
    words=[{'word':word,'matched':i in matches} for i,word in enumerate(target)]
    missing=[item['word'] for item in words if not item['matched']]
    if not heard:
        message='No se han reconocido palabras. Comprueba el micrófono, acércate un poco y vuelve a intentarlo.'
    elif len(matches)==len(target) and a==b:
        message='El reconocedor ha identificado todas las palabras de la frase. Ahora compara tu ritmo y entonación con el modelo.'
    elif missing:
        message='Escucha de nuevo este grupo y repítelo con calma: «'+' '.join(missing[:8])+'». Puede ser una diferencia al hablar o un error del reconocedor.'
    else:
        message='Se han reconocido las palabras principales y también palabras adicionales. Escucha tu grabación y compárala con el modelo.'
    return {'words':words,'matched':len(matches),'total':len(target),'message':message,'exact':a==b and bool(a)}


def decode_vosk_result(payload):
    """Normaliza los decimales del protocolo de Vosk sin cambiar la región del sistema.

    Vosk 0.3.45 hereda LC_NUMERIC de GTK y puede emitir «1,000000» en
    conf/start/end. Solo se reparan estos campos numéricos si falla el JSON;
    el texto reconocido (que puede contener comas) permanece intacto.
    """
    try:
        return json.loads(payload)
    except json.JSONDecodeError:
        normalized=re.sub(
            r'("(?:conf|start|end)"\s*:\s*-?\d+),(\d+)(?=\s*[,}])',
            r'\1.\2',payload)
        return json.loads(normalized)


class Recognizer:
    def __init__(self):
        self.model=None
        self.lock=threading.Lock()

    def analyze(self,path,phrase):
        from vosk import Model, KaldiRecognizer, SetLogLevel
        SetLogLevel(-1)
        with self.lock:
            if self.model is None:
                self.model=Model(str(ROOT/'models/vosk-model-small-es-0.42'))
            recognizer=KaldiRecognizer(self.model,16000)
            recognizer.SetWords(True)
            segments=[]
            with wave.open(str(path),'rb') as stream:
                if stream.getnchannels()!=1 or stream.getsampwidth()!=2 or stream.getframerate()!=16000:
                    raise ValueError('Se necesita audio mono de 16 kHz y 16 bits.')
                duration=stream.getnframes()/16000
                while chunk:=stream.readframes(4000):
                    if recognizer.AcceptWaveform(chunk): segments.append(decode_vosk_result(recognizer.Result()))
            segments.append(decode_vosk_result(recognizer.FinalResult()))
        transcript=' '.join(s.get('text','') for s in segments).strip()
        words=[w for segment in segments for w in segment.get('result',[])]
        comparison=compare_transcript(phrase,transcript)
        pauses=[(left,right) for left,right in zip(words,words[1:]) if right['start']-left['end']>1.8]
        rhythm=None
        if len(words)>=6 and pauses:
            left,right=pauses[0]
            rhythm=f'Hay una pausa larga entre «{left["word"]}» y «{right["word"]}». Escucha si el modelo une esas palabras o separa dos ideas.'
        return {'transcript':transcript,'comparison':comparison,'duration':round(duration,1),'rhythm':rhythm,
                'notice':'Comprobación orientativa de palabras reconocidas. No evalúa todos los sonidos ni certifica tu acento.'}
