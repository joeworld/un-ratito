"""Notas personales locales: texto, borradores y papelera, sin servicios externos."""
import json
import re
import time
import unicodedata
import uuid

from shadowing import ShadowError, atomic_json, edited_segments
from speech import narration_groups

MAX_NOTE = 20_000
MAX_NOTES = 500


def clean_fields(message, draft=False):
    fields = {}
    for key, maximum in (('title', 160), ('text', MAX_NOTE), ('source', 160)):
        value = message.get(key, '')
        if not isinstance(value, str) or len(value) > maximum or '\x00' in value:
            raise ShadowError(f'El texto supera el límite de {maximum:,} caracteres.'.replace(',', '.'), 'note')
        fields[key] = value.replace('\r\n', '\n')
    if not draft and not fields['text'].strip():
        raise ShadowError('Escribe una frase o un apunte antes de guardar.', 'note')
    return fields


def search_text(text):
    return ''.join(c for c in unicodedata.normalize('NFD', text.lower()) if not unicodedata.combining(c))


class Notes:
    def __init__(self, library):
        self.library = library

    def path(self, identifier, trash=False):
        if not isinstance(identifier, str) or not re.fullmatch(r'note-[a-f0-9]{24}', identifier):
            raise ShadowError('No se ha encontrado esta nota.', 'note')
        return self.library.directory / ('notes-trash' if trash else 'notes') / f'{identifier}.json'

    def listing(self, message):
        query = message.get('query', '')
        if not isinstance(query, str) or len(query) > 200:
            raise ShadowError('Prueba con una búsqueda más corta.', 'note')
        words = search_text(query).split()
        trash = message.get('trash') is True
        folder = self.library.directory / ('notes-trash' if trash else 'notes')
        rows = []
        with self.library.locked():
            for path in folder.glob('note-*.json'):
                try:
                    doc = json.loads(path.read_text(encoding='utf-8'))
                    if not all(word in search_text(doc['title']+' '+doc['text']+' '+doc.get('source', '')) for word in words):
                        continue
                    rows.append({k: doc[k] for k in ('id','title','source','updated','revision')})
                    rows[-1]['excerpt'] = re.sub(r'\[pausa[^\]]*\]', '', doc['text'])[:180]
                except (OSError, ValueError, KeyError, TypeError):
                    continue
        rows.sort(key=lambda item: (item['updated'], item['id']), reverse=True)
        pages = max(1, (len(rows)+19)//20)
        page = message.get('page', 1)
        page = max(1, min(pages, page)) if type(page) is int else 1
        return {'notes': rows[(page-1)*20:page*20], 'total': len(rows), 'page': page, 'pages': pages,
                'voice': self.library.available()['voice']}

    def save(self, message):
        fields = clean_fields(message)
        segments = edited_segments(fields['text'])
        identifier = message.get('id')
        with self.library.voice_lock, self.library.locked():
            previous = None
            if identifier is not None:
                path = self.path(identifier)
                if not path.is_file():
                    raise ShadowError('Esta nota ya no está en tu biblioteca. Tu borrador sigue aquí; guárdalo como una nota nueva.', 'missing')
                previous = self.library.get(identifier)
                if message.get('revision') != previous.get('revision'):
                    raise ShadowError('Esta nota cambió en otra ventana. Tu borrador se conserva. Puedes guardarlo como una nota nueva.', 'conflict')
            else:
                if len(list((self.library.directory/'notes').glob('note-*.json'))) >= MAX_NOTES:
                    raise ShadowError('Tu banco tiene 500 notas. Mueve alguna a la papelera antes de añadir otra.', 'note')
                identifier = 'note-'+uuid.uuid4().hex[:24]
                path = self.path(identifier)
            now = int(time.time()*1000)
            doc = {'id': identifier, 'kind': 'Nota', 'level': '', 'pages': 1,
                   **fields, 'title': fields['title'].strip() or fields['text'].strip().splitlines()[0][:80],
                   'created': previous['created'] if previous else now, 'updated': now,
                   'revision': previous['revision']+1 if previous else 1,
                   'segments': segments, 'count': len(segments)}
            atomic_json(path, doc)
            # Cada contenido tiene su propia clave de audio; editar no reutiliza la voz antigua.
            doc['narration'] = narration_groups(segments)
            return doc

    def trash(self, message, restore=False):
        identifier = message.get('id')
        source, target = self.path(identifier, restore), self.path(identifier, not restore)
        with self.library.locked():
            if not source.is_file():
                raise ShadowError('La nota ya no está en esta lista. Actualízala para ver los cambios.', 'missing')
            if restore and len(list((self.library.directory/'notes').glob('note-*.json'))) >= MAX_NOTES:
                raise ShadowError('Tu banco tiene 500 notas. Mueve alguna a la papelera antes de restaurar esta.', 'note')
            if target.exists():
                raise ShadowError('Ya hay una copia de esta nota. No se ha sustituido.', 'conflict')
            target.parent.mkdir(parents=True, exist_ok=True)
            source.replace(target)
        return True

    def draft(self, message, write=False):
        slot = message.get('slot')
        if slot not in ('desktop', 'browser') and not (isinstance(slot, str) and re.fullmatch(r'web-[a-f0-9]{32}', slot)):
            raise ShadowError('No se ha podido identificar el borrador.', 'note')
        path = self.library.directory / f'notes-draft-{slot}.json'
        with self.library.locked():
            if write:
                value = message.get('draft')
                if value is None:
                    path.unlink(missing_ok=True)
                else:
                    if not isinstance(value, dict): raise ShadowError('No se ha podido guardar el borrador.', 'note')
                    fields = clean_fields(value, draft=True)
                    identifier = value.get('id')
                    if identifier is not None: self.path(identifier)
                    revision = value.get('revision')
                    if revision is not None and (type(revision) is not int or revision < 1):
                        raise ShadowError('No se ha podido guardar el borrador.', 'note')
                    atomic_json(path, {**fields, 'id': identifier, 'revision': revision})
                return True
            try:
                return json.loads(path.read_text(encoding='utf-8'))
            except FileNotFoundError:
                return None
            except (ValueError, UnicodeError):
                raise ShadowError('No se pudo abrir el borrador. El archivo se conserva en tu ordenador.', 'storage')

    def dispatch(self, message):
        action = message['action']
        if action == 'notes-list': return self.listing(message)
        if action == 'note-get':
            self.path(message.get('id'))
            return self.library.get(message['id'])
        if action == 'note-save': return self.save(message)
        if action == 'note-trash': return self.trash(message)
        if action == 'note-restore': return self.trash(message, restore=True)
        if action == 'note-draft-get': return self.draft(message)
        if action == 'note-draft-save': return self.draft(message, write=True)
        raise ShadowError('Esta acción no está disponible.')
