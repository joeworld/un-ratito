"""Biblioteca y voz de Shadowing: documentos y audio exclusivamente locales."""
import base64
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import threading
import time
import uuid
import shutil
import unicodedata
import wave
import zipfile
import xml.etree.ElementTree as ET
from study_assistant import Assistant, StudyError
from speech import narration_groups, synthesize, MAX_NARRATION

ROOT = Path(__file__).resolve().parent
MAX_PDF = 100 * 1024 * 1024
UPLOAD_CHUNK = 1024 * 1024
MAX_REQUEST = 2 * 1024 * 1024
MAX_TEXT = 2_000_000
MAX_SEGMENTS = 20_000
CACHE_LIMIT = 250 * 1024 * 1024


class ShadowError(ValueError):
    def __init__(self, message, code='document'):
        super().__init__(message)
        self.code = code


def edited_segments(text, allow_empty=False):
    """Editor notation is local data, never spoken or passed to a model."""
    if not isinstance(text, str) or len(text) > 50_000:
        raise ShadowError('Este tramo es demasiado largo. Usa hasta 50.000 caracteres.')
    parts = re.split(r'(\[pausa[^\]\n]*\]|\n+)', text.replace('\r\n', '\n'), flags=re.I)
    result, paragraph = [], 0
    for part in parts:
        if part.lower().startswith('[pausa'):
            match = re.fullmatch(r'\[pausa\s+(\d+(?:[.,]\d+)?)\s*s\]', part, re.I)
            if not match or not .2 <= float(match[1].replace(',', '.')) <= 30:
                raise ShadowError('Escribe las pausas así: [pausa 1s]. Pueden durar de 0,2 a 30 segundos.')
            if not result:
                raise ShadowError('Añade la pausa después de una palabra o frase.')
            result[-1]['pauseAfter'] = round(float(match[1].replace(',', '.')), 2)
        elif part.startswith('\n'):
            if result: result[-1].setdefault('pauseAfter', 1 if len(part) > 1 else .6)
            paragraph += 1
        else:
            if re.search(r'\[pausa\b', part, re.I):
                raise ShadowError('Hay una pausa sin cerrar. Usa, por ejemplo, [pausa 1s].')
            for segment in segments_from_pages([part]):
                result.append({**segment, 'paragraph': paragraph})
    if not result and not allow_empty:
        raise ShadowError('Escribe algo de texto antes de guardar o escuchar.')
    return result


def atomic_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    descriptor, name = tempfile.mkstemp(prefix='.ratito-', dir=path.parent)
    try:
        with os.fdopen(descriptor, 'w', encoding='utf-8') as output:
            json.dump(value, output, ensure_ascii=False)
            output.flush()
            os.fsync(output.fileno())
        os.replace(name, path)
    finally:
        Path(name).unlink(missing_ok=True)


def segments_from_pages(pages):
    """Une líneas de maquetación y conserva párrafos/páginas; limita unidades largas."""
    result = []
    paragraph = 0
    abbreviations = re.compile(r'\b(?:Sr|Sra|Srta|Dr|Dra|D|Dña|Ud|Uds|pág|págs|núm|aprox|etc)\.', re.I)
    for page_number, raw in enumerate(pages, 1):
        text = unicodedata.normalize('NFC', raw).replace('\x00', '').replace('\u00ad', '')
        text = re.sub(r'(\w)-\s*\n\s*(?=[a-záéíóúüñ])', r'\1', text)
        for block in re.split(r'\n\s*\n|\n(?=\s*[—–])', text):
            block = re.sub(r'\s+', ' ', block).strip()
            if not block or not any(c.isalpha() for c in block):
                continue
            masked = abbreviations.sub(lambda m: m[0].replace('.', '\ue000'), block)
            masked = re.sub(r'(?<=\d)\.(?=\d)', '\ue000', masked)
            masked = re.sub(r'\b([A-ZÁÉÍÓÚÑ])\.(?=\s+[A-ZÁÉÍÓÚÑ])', lambda m: m[1] + '\ue000', masked)
            sentences = re.split(r'(?<=[.!?…])\s+(?=[¿¡«“\"—A-ZÁÉÍÓÚÜÑ0-9])', masked)
            for sentence in sentences:
                sentence = sentence.replace('\ue000', '.').strip()
                # Una oración muy larga se divide en grupos respirables, sin perder palabras.
                while sentence:
                    end = len(sentence)
                    if end > 420:
                        candidates = [sentence.rfind(char, 180, 420) + 1 for char in ';,:']
                        end = max(candidates) if max(candidates) > 180 else sentence.rfind(' ', 0, 420)
                        if end <= 0:
                            end = 420
                    piece, sentence = sentence[:end].strip(), sentence[end:].strip()
                    result.append({'text': piece, 'paragraph': paragraph, 'page': page_number})
                    if len(result) > MAX_SEGMENTS:
                        raise ShadowError('El documento es demasiado largo. Divídelo en partes de hasta 20.000 frases.')
            paragraph += 1
    return result


def extract_pdf(path, password=''):
    from pypdf import PdfReader
    try:
        reader = PdfReader(path, strict=False)
        if reader.is_encrypted and not reader.decrypt(password):
            raise ShadowError('Este PDF necesita una contraseña para abrirse.', 'password')
        if len(reader.pages) > 1000:
            raise ShadowError('El PDF supera las 1.000 páginas. Divídelo en varios documentos.')
        pages, missing, size = [], [], 0
        for number, page in enumerate(reader.pages, 1):
            content = page.extract_text() or ''
            size += len(content)
            if size > MAX_TEXT:
                raise ShadowError('El PDF contiene demasiado texto. Divídelo en partes más pequeñas.')
            pages.append(content)
            if not any(char.isalpha() for char in content):
                missing.append(number)
        segments = segments_from_pages(pages)
        if not segments:
            raise ShadowError('No se ha encontrado texto seleccionable. Si es un documento escaneado, guarda una copia con reconocimiento de texto (OCR) y vuelve a importarla.', 'no_text')
        title = str((reader.metadata or {}).get('/Title', '')).strip()[:160]
        return {'segments': segments, 'pages': len(pages), 'missingPages': missing, 'title': title}
    except ShadowError:
        raise
    except Exception as error:
        raise ShadowError('No se ha podido leer este PDF. Comprueba que se abre correctamente y prueba con una copia nueva.') from error


def extract_docx(path):
    """Lee Word sin macros ni vínculos externos, con límites antes de descomprimir."""
    try:
        with zipfile.ZipFile(path) as archive:
            infos = archive.infolist()
            if len(infos) > 10_000 or archive.getinfo('word/document.xml').file_size > 20 * 1024 * 1024:
                raise ShadowError('Este Word es demasiado grande al descomprimirse. Divídelo en partes más pequeñas.')
            xml = archive.read('word/document.xml')
            if len(xml) > 20 * 1024 * 1024 or b'<!DOCTYPE' in xml or b'<!ENTITY' in xml:
                raise ShadowError('No se puede leer este formato de Word de forma segura. Guarda una copia nueva en .docx.')
            root = ET.fromstring(xml)
            ns = {'w': 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
            paragraphs, title = [], ''
            for paragraph in root.findall('.//w:body//w:p', ns):
                text = ''.join(node.text or '' for node in paragraph.findall('.//w:t', ns)).strip()
                if not text:
                    continue
                paragraphs.append(text)
                style = paragraph.find('w:pPr/w:pStyle', ns)
                if not title and style is not None and style.get('{'+ns['w']+'}val', '').lower() in ('title', 'titulo', 'título'):
                    title = text[:160]
            text = '\n\n'.join(paragraphs)
            if len(text) > MAX_TEXT:
                raise ShadowError('El documento contiene demasiado texto. Divídelo en partes más pequeñas.')
            segments = segments_from_pages([text])
            if not segments:
                raise ShadowError('Este Word no contiene texto legible. Guarda una copia con texto y vuelve a importarlo.')
            return {'segments': segments, 'pages': 1, 'missingPages': [], 'title': title}
    except ShadowError:
        raise
    except (OSError, ValueError, KeyError, ET.ParseError, zipfile.BadZipFile):
        raise ShadowError('No se ha podido abrir este Word. Guarda una copia en formato .docx y vuelve a intentarlo.') from None


def extract_worker(source, destination):
    # Aísla el análisis de archivos ajenos y limita recursos donde el SO lo permite.
    if sys.platform != 'win32':
        import resource
        resource.setrlimit(resource.RLIMIT_AS, (1024 ** 3, 1024 ** 3))
        resource.setrlimit(resource.RLIMIT_CPU, (120, 120))
    try:
        password_path = Path(source).with_suffix('.password')
        password = password_path.read_text(encoding='utf-8') if password_path.exists() else ''
        value = {'result': extract_docx(source) if Path(source).suffix == '.docx' else extract_pdf(source, password)}
    except ShadowError as error:
        value = {'error': str(error), 'code': error.code}
    except Exception:
        value = {'error': 'No se ha podido preparar el PDF. Prueba con una parte más pequeña.', 'code': 'document'}
    atomic_json(Path(destination), value)


def clean_preferences(value):
    value = value if isinstance(value, dict) else {}
    def integer(name, low, high, default):
        v = value.get(name)
        return max(low, min(high, v)) if type(v) is int else default
    return {'mode': value.get('mode') if value.get('mode') in ('read', 'shadow', 'listen') else 'shadow',
            'simultaneous': value.get('simultaneous') is True,
            'speed': value.get('speed') if value.get('speed') in ('slow', 'natural', 'fast') else 'natural',
            'repetitions': integer('repetitions', 1, 5, 2), 'pause': integer('pause', 1, 30, 5),
            'transition': integer('transition', 0, 30, 1), 'narrationPause': integer('narrationPause', 0, 3, 0), 'loop': value.get('loop') is True}


class Library:
    def __init__(self, directory, voice_factory=None):
        self.directory = Path(directory)
        self.lock = threading.RLock()
        self.voice_lock = threading.Lock()
        self.voice = None
        self.voice_factory = voice_factory
        self.voice_key = "davefx"
        from listening import Resources
        self.resources = Resources(self.directory / "listening")
        self.assistant = Assistant()
        self.uploads = {}
        self.upload_lock = threading.RLock()
        self.stories = {s['id']: s for s in json.loads((ROOT / 'historias.json').read_text(encoding='utf-8'))}

    @contextmanager
    def locked(self):
        # Comparten biblioteca la ventana y el servidor local: evita perder marcadores.
        with self.lock:
            self.directory.mkdir(parents=True, exist_ok=True)
            with (self.directory / '.library.lock').open('a+b') as stream:
                if sys.platform == 'win32':
                    import msvcrt
                    stream.seek(0, 2)
                    if not stream.tell(): stream.write(b'0'); stream.flush()
                    stream.seek(0)
                    msvcrt.locking(stream.fileno(), msvcrt.LK_LOCK, 1)
                else:
                    import fcntl
                    fcntl.flock(stream, fcntl.LOCK_EX)
                try:
                    yield
                finally:
                    if sys.platform == 'win32':
                        stream.seek(0); msvcrt.locking(stream.fileno(), msvcrt.LK_UNLCK, 1)
                    else:
                        fcntl.flock(stream, fcntl.LOCK_UN)

    def available(self):
        return {'word': True, 'pdf': bool(importlib.util.find_spec('pypdf')),
                'voice': bool(importlib.util.find_spec('piper') and (ROOT / 'models/davefx/voice.onnx').is_file())}

    def document_path(self, identifier):
        if not isinstance(identifier, str) or not identifier.startswith('pdf-'):
            raise ShadowError('Abre Mis notas para modificar tus apuntes.')
        return self.path(identifier)

    def path(self, identifier):
        if not isinstance(identifier, str) or not re.fullmatch(r'(?:pdf|note)-[a-f0-9]{24}', identifier):
            raise ShadowError('No se ha encontrado el documento.')
        return self.directory / ('notes' if identifier.startswith('note-') else 'documents') / f'{identifier}.json'

    def state(self):
        path = self.directory / 'state.json'
        try:
            data = json.loads(path.read_text(encoding='utf-8'))
            if not isinstance(data, dict) or not isinstance(data.get('positions', {}), dict):
                raise ValueError('estado')
            return {'preferences': clean_preferences(data.get('preferences')), 'positions': data.get('positions', {})}
        except FileNotFoundError:
            return {'preferences': clean_preferences({}), 'positions': {}}
        except (ValueError, UnicodeError):
            raise ShadowError('No se pudo leer el punto de lectura. Tu archivo sigue guardado; cierra la aplicación y recupera una copia de shadowing/state.json.', 'storage')

    def get(self, identifier):
        if identifier in self.stories:
            doc = self.stories[identifier]
            return {**doc, 'narration': narration_groups(doc['segments'])}
        try:
            doc = json.loads(self.path(identifier).read_text(encoding='utf-8'))
            doc['narration'] = narration_groups(doc['segments'])
            return doc
        except (OSError, ValueError) as error:
            raise ShadowError('No se ha podido abrir esta nota. Comprueba que sigue en Mis notas.' if isinstance(identifier,str) and identifier.startswith('note-') else 'No se ha podido abrir este documento. Puedes volver a importar el PDF.') from error

    def list(self):
        documents = []
        for path in sorted((self.directory / 'documents').glob('pdf-*.json')):
            try:
                doc = json.loads(path.read_text(encoding='utf-8'))
                documents.append({k: doc[k] for k in ('id', 'title', 'pages', 'count', 'kind', 'level') if k in doc})
            except (ValueError, KeyError):
                continue
        with self.lock:
            return {'documents': documents, 'state': self.state(), 'capabilities': self.available()}

    def validate_name(self, name):
        extension = Path(str(name)).suffix.lower()
        if extension not in ('.pdf', '.docx'):
            raise ShadowError('Elige un PDF o Word .docx. Si tienes un .doc antiguo, guarda una copia como .docx.')
        if extension == '.pdf' and not self.available()['pdf']:
            raise ShadowError('Falta el lector de PDF. Instala las dependencias indicadas en el README.', 'unavailable')
        return extension

    def upload_start(self, name, size):
        extension = self.validate_name(name)
        if type(size) is not int or not 0 < size <= MAX_PDF:
            raise ShadowError('Elige un documento de hasta 100 MB.')
        with self.upload_lock:
            for token, upload in list(self.uploads.items()):
                if not upload.get('processing') and time.monotonic()-upload['created'] > 1800:
                    self.upload_cancel(token)
            if len(self.uploads) >= 2:
                raise ShadowError('Hay documentos preparándose. Espera a que terminen antes de añadir otro.')
            self.directory.mkdir(parents=True, exist_ok=True)
            folder = Path(tempfile.mkdtemp(prefix='upload-', dir=self.directory))
            token = uuid.uuid4().hex
            source = folder / ('document' + extension)
            source.touch(mode=0o600)
            self.uploads[token] = {'source': source, 'name': str(name)[:240], 'size': size, 'offset': 0,
                                   'digest': hashlib.sha256(), 'created': time.monotonic(), 'cancelled': threading.Event()}
            return {'token': token, 'chunkSize': UPLOAD_CHUNK}

    def upload_chunk(self, token, offset, data):
        if not isinstance(data, str) or len(data) > UPLOAD_CHUNK*4//3+4:
            raise ShadowError('No se pudo recibir una parte del documento. Vuelve a importarlo.')
        try:
            content = base64.b64decode(data, validate=True)
        except ValueError:
            raise ShadowError('No se pudo leer una parte del documento. Vuelve a importarlo.') from None
        with self.upload_lock:
            upload = self.uploads.get(token) if isinstance(token, str) else None
            if not upload or upload.get('processing') or upload['cancelled'].is_set():
                raise ShadowError('La importación se ha cancelado o ha caducado.', 'cancelled')
            if type(offset) is not int or offset != upload['offset'] or not 0 < len(content) <= UPLOAD_CHUNK or offset+len(content) > upload['size']:
                raise ShadowError('Una parte del documento está incompleta. Vuelve a importarlo.')
            with upload['source'].open('ab') as output:
                output.write(content)
            upload['digest'].update(content)
            upload['offset'] += len(content)
            return {'received': upload['offset'], 'total': upload['size']}

    def upload_cancel(self, token):
        with self.upload_lock:
            upload = self.uploads.get(token) if isinstance(token, str) else None
            if not upload:
                return True
            upload['cancelled'].set()
            process = upload.get('process')
            if process and process.poll() is None:
                try: process.terminate()
                except ProcessLookupError: pass
            if not upload.get('processing'):
                self.uploads.pop(token, None)
                shutil.rmtree(upload['source'].parent, ignore_errors=True)
        return True

    def upload_finish(self, token, password=''):
        with self.upload_lock:
            upload = self.uploads.get(token) if isinstance(token, str) else None
            if not upload or upload['cancelled'].is_set():
                raise ShadowError('La importación se ha cancelado.', 'cancelled')
            if upload.get('processing') or upload['offset'] != upload['size']:
                raise ShadowError('El documento aún no se ha recibido completo.')
            upload['processing'] = True
        keep = False
        try:
            return self.import_path(upload['source'], upload['name'], upload['digest'].hexdigest(), password, upload)
        except ShadowError as error:
            keep = error.code == 'password' and not upload['cancelled'].is_set()
            raise
        finally:
            with self.upload_lock:
                upload['processing'] = False
                if not keep:
                    self.uploads.pop(token, None)
                    shutil.rmtree(upload['source'].parent, ignore_errors=True)

    def import_pdf(self, encoded, name, password=''):
        # Adaptador para importaciones pequeñas y pruebas; la interfaz usa bloques.
        if not isinstance(encoded, str) or len(encoded) > UPLOAD_CHUNK*4//3+4:
            raise ShadowError('Utiliza Añadir documento para cargar este archivo por partes.')
        try:
            content = base64.b64decode(encoded, validate=True)
        except ValueError:
            raise ShadowError('El archivo no se ha recibido completo. Vuelve a elegirlo.') from None
        upload = self.upload_start(name, len(content))
        try:
            self.upload_chunk(upload['token'], 0, encoded)
            return self.upload_finish(upload['token'], password)
        finally:
            self.upload_cancel(upload['token'])

    def import_path(self, source, name, digest, password='', upload=None):
        extension = self.validate_name(name)
        with source.open('rb') as stream:
            header = stream.read(1024)
        if (extension == '.pdf' and b'%PDF-' not in header) or (extension == '.docx' and not header.startswith(b'PK')):
            raise ShadowError('El archivo no es un PDF o Word .docx válido.')
        identifier = 'pdf-' + digest[:24]
        if self.path(identifier).is_file():
            return self.get(identifier)
        if len(list((self.directory / 'documents').glob('*.json'))) >= 100:
            raise ShadowError('Tu biblioteca ya contiene 100 documentos. Elimina alguno antes de añadir otro.')
        parsed = self.extract_document(source, password, upload)
        if 'error' in parsed:
            raise ShadowError(parsed['error'], parsed.get('code', 'document'))
        doc = {'id': identifier, 'kind': 'Word' if extension == '.docx' else 'PDF', **parsed['result']}
        doc['title'] = doc.get('title') or Path(str(name)).stem[:160] or 'Mi documento'
        doc['count'] = len(doc['segments'])
        doc['narration'] = narration_groups(doc['segments'])
        with self.upload_lock, self.locked():
            if upload is not None and upload['cancelled'].is_set():
                raise ShadowError('Importación cancelada.', 'cancelled')
            if self.path(identifier).is_file(): return self.get(identifier)
            atomic_json(self.path(identifier), doc)
        return doc

    def extract_document(self, source, password='', upload=None):
        """Overridable platform boundary; desktop keeps its isolated worker."""
        output = source.parent / 'result.json'
        source.with_suffix('.password').write_text(str(password)[:128], encoding='utf-8')
        command = [sys.executable]
        if not getattr(sys, 'frozen', False):
            command.append(str(ROOT / 'shadowing.py'))
        command += ['--extract-pdf', str(source), str(output)]
        try:
            process = subprocess.Popen(command, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                       creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
            if upload is not None:
                with self.upload_lock:
                    upload['process'] = process
                    if upload['cancelled'].is_set(): process.terminate()
            try:
                status = process.wait(timeout=180)
            except subprocess.TimeoutExpired:
                process.kill();process.wait()
                raise
            if upload is not None and upload['cancelled'].is_set():
                raise ShadowError('Importación cancelada. Tu archivo original no se ha modificado.', 'cancelled')
            if status:
                raise OSError('worker failed')
            parsed = json.loads(output.read_text(encoding='utf-8'))
        except (subprocess.SubprocessError, OSError, ValueError) as error:
            if isinstance(error, ShadowError): raise
            raise ShadowError('Este documento necesita demasiado tiempo o memoria. Divídelo en partes más pequeñas; tu archivo original se conserva.') from error
        finally:
            source.with_suffix('.password').unlink(missing_ok=True)
        return parsed

    def save(self, message):
        with self.locked():
            state = self.state()
            if 'preferences' in message:
                state['preferences'] = clean_preferences(message['preferences'])
            identifier, position = message.get('id'), message.get('position')
            if identifier is not None and isinstance(position, dict):
                doc = self.get(identifier)
                index = position.get('index', 0)
                offset = position.get('offset', 0)
                state['positions'][identifier] = {
                    'index': max(0, min(len(doc['segments']) - 1, index)) if type(index) is int else 0,
                    'offset': max(0, min(300, offset)) if type(offset) in (int, float) and offset == offset else 0,
                    'complete': position.get('complete') is True}
            atomic_json(self.directory / 'state.json', state)
        return True

    def delete(self, identifier):
        self.document_path(identifier)
        with self.voice_lock, self.locked():
            path = self.path(identifier)
            state = self.state()
            state['positions'].pop(identifier, None)
            atomic_json(self.directory / 'state.json', state)
            path.unlink(missing_ok=True)
            import shutil
            shutil.rmtree(self.directory / 'audio' / identifier, ignore_errors=True)
        return True

    def audio(self, identifier, index, speed, end=None):
        with self.voice_lock, self.locked():
            doc = self.get(identifier)
            if type(index) is not int or not 0 <= index < len(doc['segments']):
                raise ShadowError('No se ha encontrado la frase.')
            speed = 'slow' if speed == 'slow' else 'natural'
            text = doc['segments'][index]['text']
            narrative = end is not None
            if narrative:
                if type(end) is not int or not index < end <= len(doc['segments']):
                    raise ShadowError('No se ha encontrado el párrafo.')
                text = ' '.join(s['text'] for s in doc['segments'][index:end])
                if len(text) > MAX_NARRATION:
                    raise ShadowError('Este párrafo necesita dividirse en fragmentos más pequeños.')
            if narrative and any('pauseAfter' in s for s in doc['segments'][index:end - 1]):
                raise ShadowError('Este fragmento contiene una pausa. Abre de nuevo la lectura.')
            return self._audio_text(identifier, text, speed, narrative)

    def preview_audio(self, text, speed, voice="davefx"):
        if not isinstance(text, str) or not 0 < len(text) <= MAX_NARRATION or '[pausa' in text.lower():
            raise ShadowError('Selecciona un fragmento más corto para escucharlo.')
        with self.voice_lock, self.locked():
            return self._audio_text('preview', text, speed, True, voice) if voice != 'davefx' else self._audio_text('preview', text, speed, True)

    def _audio_text(self, identifier, text, speed, narrative, voice="davefx"):
        if voice not in ("davefx", "carlfm"): raise ShadowError("Esta voz no está disponible.")
        if voice != "davefx" and not self.resources.ready(voice): raise ShadowError("Descarga primero esta voz en Ajustes.")
        speed = 'slow' if speed == 'slow' else 'natural'
        if not self.available()['voice'] and self.voice_factory is None:
            raise ShadowError('Falta la voz para leer documentos. Instala la voz de Shadowing siguiendo el README; las historias incluidas sí tienen audio.', 'unavailable')
        digest = hashlib.sha256((voice + '-medium-1.8|' + ('narration-v1|' if narrative else '') + speed + '|' + text).encode()).hexdigest()
        destination = self.directory / 'audio' / identifier / (digest + '.wav')
        if not destination.is_file():
            if self.voice is None or self.voice_key != voice:
                if self.voice_factory:
                    self.voice = self.voice_factory()
                else:
                    from piper import PiperVoice
                    self.voice = PiperVoice.load(ROOT / 'models/davefx/voice.onnx' if voice == 'davefx' else self.resources.path(voice) / 'voice.onnx')
                self.voice_key = voice
            destination.parent.mkdir(parents=True, exist_ok=True)
            descriptor, temporary = tempfile.mkstemp(suffix='.wav', dir=destination.parent)
            os.close(descriptor)
            try:
                with wave.open(temporary, 'wb') as output:
                    synthesize(self.voice, text, output, speed, narrative)
                os.replace(temporary, destination)
            finally:
                Path(temporary).unlink(missing_ok=True)
        content = destination.read_bytes()
        os.utime(destination, None)
        files = sorted((self.directory / 'audio').glob('*/*.wav'), key=lambda p: p.stat().st_mtime, reverse=True)
        total = 0
        for path in files:
            total += path.stat().st_size
            if total > CACHE_LIMIT and path != destination:
                path.unlink(missing_ok=True)
        return 'data:audio/wav;base64,' + base64.b64encode(content).decode('ascii')

    def edit(self, message):
        identifier = message.get('id')
        self.document_path(identifier)
        title, changes = message.get('title'), message.get('changes')
        if not isinstance(title, str) or not title.strip() or len(title) > 160:
            raise ShadowError('Pon un título de hasta 160 caracteres.')
        if not isinstance(changes, list) or len(changes) > 500:
            raise ShadowError('No se han podido leer los cambios.')
        with self.voice_lock, self.locked():
            doc = self.get(identifier)
            if message.get('revision') != doc.get('revision', 0):
                raise ShadowError('Esta lectura ha cambiado en otra ventana. Conserva tu texto y vuelve a abrirla antes de editar.', 'conflict')
            original = json.loads(json.dumps(doc['segments']))
            segments, cursor, positions = [], 0, []
            if any(not isinstance(c, dict) or type(c.get('start')) is not int for c in changes):
                raise ShadowError('El tramo no es válido.')
            for change in sorted(changes, key=lambda c: c['start']):
                start, end = change.get('start'), change.get('end')
                if type(end) is not int or not cursor <= start < end <= doc['count']:
                    raise ShadowError('Los tramos editados se superponen o no son válidos.')
                replacement = edited_segments(change.get('text'), allow_empty=True)
                for segment in replacement: segment['page'] = doc['segments'][start].get('page', 1)
                segments.extend(doc['segments'][cursor:start])
                positions.append((start, end, len(replacement)))
                for segment in replacement: segment['paragraph'] = f"edit-{start}-{segment['paragraph']}"
                segments.extend(replacement)
                cursor = end
            segments.extend(doc['segments'][cursor:])
            if not segments:
                raise ShadowError('La lectura necesita al menos una frase. No se han guardado los cambios.')
            if len(segments) > MAX_SEGMENTS or sum(len(s['text']) for s in segments) > MAX_TEXT:
                raise ShadowError('La lectura supera el límite de 20.000 frases o 2.000.000 de caracteres.')
            previous, paragraph = object(), -1
            for segment in segments:
                if segment['paragraph'] != previous: previous = segment['paragraph']; paragraph += 1
                segment['paragraph'] = paragraph
            doc.setdefault('importedText', {'title': doc['title'], 'segments': original})
            doc.update(title=title.strip(), segments=segments, count=len(segments), revision=doc.get('revision', 0) + 1)
            doc.pop('originalStructure', None)
            doc['narration'] = narration_groups(segments)
            state = self.state()
            position = state['positions'].get(identifier)
            if position and changes:
                old, shift = position['index'], 0
                for start, end, count in positions:
                    if start <= old < end:
                        position.update(index=start + shift, offset=0, complete=False)
                        break
                    if end <= old: shift += count - (end - start)
                else: position['index'] = min(len(segments) - 1, old + shift)
            atomic_json(self.path(identifier), doc)
            atomic_json(self.directory / 'state.json', state)
            shutil.rmtree(self.directory / 'audio' / identifier, ignore_errors=True)
            return {'document': doc, 'position': position}

    def organize(self, identifier):
        self.document_path(identifier)
        path = self.path(identifier)
        doc = self.get(identifier)
        suggestion = self.assistant.organize(doc)
        with self.locked():
            latest = self.get(identifier)  # No resucitar un documento eliminado durante la consulta.
            if latest.get('revision', 0) != doc.get('revision', 0):
                raise ShadowError('El texto cambió durante la consulta. Vuelve a organizarlo.')
            latest.setdefault('originalStructure', {'title': latest['title'], 'paragraphs': [s['paragraph'] for s in latest['segments']]})
            latest.update(title=suggestion['title'], level=suggestion['level'])
            starts = set(suggestion['paragraphStarts'])
            paragraph = -1
            for i, segment in enumerate(latest['segments']):
                if i in starts: paragraph += 1
                segment['paragraph'] = paragraph
            latest['narration'] = narration_groups(latest['segments'])
            latest['revision'] = latest.get('revision', 0) + 1
            atomic_json(path, latest)
            return latest

    def restore(self, identifier):
        self.document_path(identifier)
        with self.locked():
            doc = self.get(identifier)
            original = doc.pop('originalStructure', None)
            if original:
                doc['title'] = original['title']
                doc.pop('level', None)
                for segment, paragraph in zip(doc['segments'], original['paragraphs']):
                    segment['paragraph'] = paragraph
                doc['narration'] = narration_groups(doc['segments'])
                doc['revision'] = doc.get('revision', 0) + 1
                atomic_json(self.path(identifier), doc)
            return doc

    def dispatch(self, message):
        if not isinstance(message, dict):
            raise ShadowError('La solicitud no es válida.')
        action = message.get('action')
        if isinstance(action, str) and action.startswith('listening-'):
            from listening import ResourceError
            try:
                if action == 'listening-status': return self.resources.status()
                if action == 'listening-download': return self.resources.start(message.get('id'))
                if action == 'listening-remove':
                    with self.voice_lock:
                        if self.voice_key == message.get('id'): self.voice = None
                        return self.resources.remove(message.get('id'))
                if action == 'listening-sound': return self.resources.sound(message.get('id'))
            except ResourceError as error: raise ShadowError(str(error)) from None
        if action == 'voice-audio': return self.preview_audio(message.get('text'), message.get('speed'), message.get('voice', 'davefx'))
        if isinstance(action, str) and action.startswith('family-'):
            from families import Families
            return Families(self).dispatch(message)
        if isinstance(action, str) and action.startswith(('note-', 'notes-')):
            from notes import Notes
            return Notes(self).dispatch(message)
        if isinstance(action, str) and action.startswith('study-'):
            try:
                if action == 'study-correct': return self.assistant.correct(message.get('text'))
                if action == 'study-pauses':
                    edited_segments(message.get('text'))
                    return self.assistant.pauses(message.get('text'))
                if action == 'study-source': return self.assistant.open_source(message.get('url'))
                if action == 'study-status': return self.assistant.status()
                if action == 'study-key': return self.assistant.configure(message.get('key'), message.get('remember') is True)
                if action == 'study-forget': return self.assistant.forget()
                if action == 'study-organize': return self.organize(message.get('id'))
                if action == 'study-restore': return self.restore(message.get('id'))
                if action == 'study-ask': return self.assistant.ask(message.get('question'), message.get('context', ''), message.get('search') is True)
            except StudyError as error:
                raise ShadowError(str(error), 'study') from None
        if action == 'upload-start': return self.upload_start(message.get('name'), message.get('size'))
        if action == 'upload-chunk': return self.upload_chunk(message.get('token'), message.get('offset'), message.get('data'))
        if action == 'upload-finish': return self.upload_finish(message.get('token'), message.get('password', ''))
        if action == 'upload-cancel': return self.upload_cancel(message.get('token'))
        if action == 'list': return self.list()
        if action == 'edit': return self.edit(message)
        if action == 'preview': return narration_groups(edited_segments(message.get('text')))
        if action == 'preview-audio': return self.preview_audio(message.get('text'), message.get('speed'), message.get('voice', 'davefx'))
        if action == 'get': return self.get(message.get('id'))
        if action == 'import': return self.import_pdf(message.get('data'), message.get('name'), message.get('password', ''))
        if action == 'save': return self.save(message)
        if action == 'delete': return self.delete(message.get('id'))
        if action == 'audio': return self.audio(message.get('id'), message.get('index'), message.get('speed'), message.get('end'))
        raise ShadowError('Esta acción no está disponible.')


class Bridge:
    """Trabajo fuera del hilo de interfaz, con una cola acotada."""
    def __init__(self, directory, notify):
        self.library = Library(directory)
        self.notify = notify
        self.pool = ThreadPoolExecutor(max_workers=2, thread_name_prefix='ratito-shadowing')
        self.pending = threading.BoundedSemaphore(8)
        self.closed = False

    def handle(self, message):
        request = message.get('request')
        if not isinstance(request, str) or not 0 < len(request) <= 80 or self.closed:
            return
        if not self.pending.acquire(blocking=False):
            self.notify({'type': 'shadowing', 'request': request, 'error': 'Hay una tarea en curso. Prueba de nuevo en un momento.', 'code': 'busy'})
            return
        def work():
            response = {'type': 'shadowing', 'request': request}
            try:
                response['result'] = self.library.dispatch(message)
            except ShadowError as error:
                response.update(error=str(error), code=error.code)
            except Exception:
                response.update(error='No se pudo completar la operación. Comprueba el espacio disponible y vuelve a intentarlo.', code='storage')
            finally:
                self.pending.release()
            if not self.closed:
                self.notify(response)
        self.pool.submit(work)

    def close(self):
        self.closed = True
        for token in list(self.library.uploads): self.library.upload_cancel(token)
        self.pool.shutdown(wait=False, cancel_futures=True)


if __name__ == '__main__' and len(sys.argv) == 4 and sys.argv[1] == '--extract-pdf':
    extract_worker(sys.argv[2], sys.argv[3])
