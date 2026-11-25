"""Estado local pequeño, validado y guardado mediante sustitución atómica."""
import datetime
import json
import math
import re
import unicodedata
import os
import sys
import tempfile
import time
from pathlib import Path


def clean_audio_settings(value):
    source = value if isinstance(value, dict) else {}
    def seconds(key, low, high, default):
        value = source.get(key)
        return max(low, min(high, math.floor(value + .5))) if type(value) in (int, float) and math.isfinite(value) else default
    pause = seconds('pause', 1, 10, 2)
    return {'speed': source.get('speed') if source.get('speed') in ('slow', 'natural', 'fast') else 'natural',
            'pause': pause, 'transition': max(pause + 1, seconds('transition', 2, 30, 5))}


def clean_listening(value):
    s = value if isinstance(value, dict) else {}
    def volume(key, fallback):
        v = s.get(key)
        return max(0, min(100, math.floor(v + .5))) if type(v) in (int, float) and math.isfinite(v) else fallback
    return {'voice': 'carlfm' if s.get('voice') == 'carlfm' else 'davefx',
            'ambience': s.get('ambience') if s.get('ambience') in ('rain','drizzle','storm','hail') else 'none',
            'voiceVolume': volume('voiceVolume',100), 'ambienceVolume': volume('ambienceVolume',45),
            'sleepMinutes': s.get('sleepMinutes') if type(s.get('sleepMinutes')) is int and s['sleepMinutes'] in (0,15,30,60,90,120) else 0}


def clean_words(value):
    if not isinstance(value, list): return []
    words = []
    for word in value:
        if not isinstance(word, str): continue
        word = re.sub(r'\s+', ' ', unicodedata.normalize('NFC', word).lower().strip())
        if not 0 < len(word) <= 100 or not all(c.isalpha() or c in " '’-" or unicodedata.category(c).startswith('M') for c in word): continue
        if not all(part and any(c.isalpha() for c in part) for part in re.split("[ '’-]", word)): continue
        if word not in words: words.append(word)
        if len(words) == 2000: break
    return words


def clean_family_settings(value):
    source = value if isinstance(value, dict) else {}
    def count(key):
        value = source.get(key)
        return max(0, min(5, value)) if type(value) is int else 2
    return {'conjugations': count('conjugations'), 'subjunctives': count('subjunctives'),
            'person': source.get('person') if source.get('person') in ('varied','yo','tú','él/ella','nosotros','vosotros','ellos/ellas') else 'varied',
            'autoSave': source.get('autoSave') is True}


def clean_folders(value):
    if not isinstance(value, dict): return {}
    return dict(list((key, re.sub(r'\s+', ' ', unicodedata.normalize('NFC', name).strip())[:60])
                     for key, name in value.items()
                     if re.fullmatch(r'folder-[a-z0-9-]{8,64}', key) and isinstance(name, str) and name.strip())[:100])


def clean_phrase_folders(value, folders):
    if not isinstance(value, dict): return {}
    return dict(list((key, folder) for key, folder in value.items()
                     if isinstance(folder, str) and folder in folders
                     and (re.fullmatch(r'variant-[a-f0-9]{24}', key)
                          or re.fullmatch(r'[1-9]\d{0,3}', key) and int(key) <= 1100))[:10000])


def clean_state(value):
    source = value if isinstance(value, dict) else {}
    date = source.get('startDate')
    try:
        if not isinstance(date, str) or len(date) != 10:
            raise ValueError('fecha')
        datetime.date.fromisoformat(date)
    except (ValueError, TypeError):
        date = datetime.date.today().isoformat()

    def ids(key):
        values = source.get(key, [])
        if not isinstance(values, list):
            return []
        return sorted({x for x in values if type(x) is int and 1 <= x <= 1100})

    anchor = source.get('dailyAnchor')
    try:
        if (not isinstance(anchor, dict) or not isinstance(anchor.get('date'), str)
                or len(anchor['date']) != 10 or type(anchor.get('offset')) is not int
                or not 0 <= anchor['offset'] <= 1_000_000_000):
            raise ValueError('rotación')
        datetime.date.fromisoformat(anchor['date'])
        anchor = {'date': anchor['date'], 'offset': anchor['offset']}
    except (TypeError, ValueError):
        anchor = {'date': date, 'offset': 0}
    playback = source.get('dailyPlayback')
    playback = playback if isinstance(playback, dict) else {}
    repetitions = playback.get('repetitions')
    count = source.get('dailyCount')
    folders = clean_folders(source.get('savedFolders'))
    result = {'listening': clean_listening(source.get('listening')), 'savedFolders': folders, 'phraseFolders': clean_phrase_folders(source.get('phraseFolders'), folders),
              'audioTextHidden': source.get('audioTextHidden') is True, 'version': 3, 'familySettings': clean_family_settings(source.get('familySettings')),
              'dailyCount': max(1, min(30, count)) if type(count) is int else 5,
              'dailyAnchor': anchor,
              'dailyPlayback': {'repetitions': max(1, min(5, repetitions)) if type(repetitions) is int else 3,
                                'loop': playback.get('loop') is not False},
              'textSize': 'large' if source.get('textSize') == 'large' else 'normal', 'startDate': date, 'saved': ids('saved'), 'learned': ids('learned'),
              'words': clean_words(source.get('words')),
              'pinned': source.get('pinned', True) is not False,
              'level': source.get('level', '') if source.get('level', '') in ('', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2') else '',
              'showEnglish': source.get('showEnglish', False) is True,
              'viewMode': 'expanded' if source.get('viewMode') == 'expanded' else 'compact',
              'audioSettings': clean_audio_settings(source.get('audioSettings'))}
    geometry = source.get('window')
    if isinstance(geometry, dict):
        limits = {'width': (360, 1200), 'height': (520, 1600), 'x': (-20000, 20000), 'y': (-20000, 20000)}
        result['window'] = {k: max(low, min(high, geometry[k])) for k, (low, high) in limits.items()
                            if type(geometry.get(k)) is int}
    return result


class StateStore:
    def __init__(self, path=None):
        if sys.platform == 'win32':
            base = Path(os.environ.get('LOCALAPPDATA', Path.home() / 'AppData/Local'))
        else:
            base = Path(os.environ.get('XDG_DATA_HOME', Path.home() / '.local/share'))
        self.path = Path(path) if path else base / 'un-ratito/estado.json'
        self.warning = None

    def read(self):
        try:
            value = json.loads(self.path.read_text(encoding='utf-8'))
            if not isinstance(value, dict):
                raise ValueError('El estado no es un objeto')
            return clean_state(value)
        except FileNotFoundError:
            return clean_state({})
        except (ValueError, UnicodeError):
            backup = self.path.with_name(self.path.name + f'.corrupto-{time.time_ns()}')
            try:
                self.path.rename(backup)
                self.warning = 'No se pudo leer el progreso anterior. Hemos conservado una copia y abierto una nota nueva.'
            except OSError:
                self.warning = 'No se pudo leer ni copiar el progreso anterior. Comprueba los permisos de la carpeta de datos.'
            return clean_state({})
        except OSError:
            self.warning = 'No se pudo leer el progreso. Comprueba los permisos de la carpeta de datos.'
            return clean_state({})

    def write(self, value):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        descriptor, temporary = tempfile.mkstemp(dir=self.path.parent, prefix='.estado-', suffix='.tmp')
        try:
            with os.fdopen(descriptor, 'w', encoding='utf-8') as stream:
                json.dump(clean_state(value), stream, ensure_ascii=False, indent=2)
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temporary, self.path)
        finally:
            if os.path.exists(temporary):
                os.unlink(temporary)
