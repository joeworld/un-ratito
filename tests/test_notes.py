import base64
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from notes import Notes, MAX_NOTE
from shadowing import Library, ShadowError


class NotesTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.library = Library(Path(directory.name) / 'shadowing')
        self.notes = Notes(self.library)

    def save(self, **values):
        return self.notes.save({'text': 'Me viene de perlas.\n\nLo aprendí en una conversación.', **values})

    def test_roundtrip_preserves_text_and_source_separate_from_documents(self):
        text = '¡Qué ilusión! [pausa 2s]\n\nA ver si nos vemos pronto.'
        doc = self.save(title=' Reencuentros ', text=text, source='Mi otro cuaderno')
        reopened = Library(self.library.directory)
        loaded = reopened.dispatch({'action': 'note-get', 'id': doc['id']})
        self.assertEqual(loaded['text'], text)
        self.assertEqual(loaded['source'], 'Mi otro cuaderno')
        self.assertEqual(loaded['title'], 'Reencuentros')
        self.assertEqual(loaded['narration'][0]['pauseAfter'], 2)
        self.assertEqual(reopened.list()['documents'], [])
        self.assertEqual(len(reopened.stories), 3)
        self.assertEqual(reopened.dispatch({'action':'notes-list'})['total'], 1)

    def test_search_finds_body_and_source_ignoring_accents_with_pagination(self):
        for i in range(23): self.save(title=f'Apunte {i}', source='Conversación')
        first = self.notes.listing({'query': 'CONVERSACION perlas', 'page':1})
        self.assertEqual((first['total'],first['pages'],len(first['notes'])), (23,2,20))
        second = self.notes.listing({'query':'conversacion', 'page':99})
        self.assertEqual(len(second['notes']),3)
        self.assertEqual(second['page'],2)
        self.assertEqual(self.notes.listing({'query':'palabra inexistente'})['total'],0)

    def test_edit_conflict_preserves_saved_note_and_draft(self):
        doc = self.save()
        draft = {'id':doc['id'],'revision':doc['revision'],'text':'Mi versión pendiente.'}
        self.notes.draft({'slot':'desktop','draft':draft},write=True)
        changed = self.save(id=doc['id'],revision=doc['revision'],text='Una idea distinta.')
        self.assertEqual(changed['revision'],2)
        with self.assertRaises(ShadowError) as error:self.notes.save(draft)
        self.assertEqual(error.exception.code,'conflict')
        self.assertEqual(self.library.get(doc['id'])['text'],'Una idea distinta.')
        self.assertEqual(self.notes.draft({'slot':'desktop'})['text'],draft['text'])
        self.assertIsNone(self.notes.draft({'slot':'browser'}))
        self.notes.draft({'slot':'desktop','draft':None},write=True)
        self.assertIsNone(self.notes.draft({'slot':'desktop'}))

    def test_trash_restore_and_deleted_edit_cannot_resurrect_silently(self):
        doc=self.save()
        self.notes.trash({'id':doc['id']})
        self.assertEqual(self.notes.listing({})['total'],0)
        self.assertEqual(self.notes.listing({'trash':True})['total'],1)
        with self.assertRaises(ShadowError):self.library.get(doc['id'])
        with self.assertRaises(ShadowError) as error:self.save(id=doc['id'],revision=1)
        self.assertEqual(error.exception.code,'missing')
        self.notes.trash({'id':doc['id']},restore=True)
        self.assertEqual(self.library.get(doc['id'])['text'],doc['text'])
        self.assertEqual(self.notes.listing({'trash':True})['total'],0)

    def test_note_limits_validation_and_untrusted_paths(self):
        for fields in ({'text':''},{'text':' '*20},{'text':'a'*(MAX_NOTE+1)},{'title':'a'*161},{'source':123},{'text':'\x00'}):
            with self.assertRaises(ShadowError):self.save(**fields)
        for identifier in ('../estado','note-../../estado','pdf-'+'a'*24,None):
            with self.assertRaises(ShadowError):self.notes.trash({'id':identifier})
        with self.assertRaises(ShadowError):self.notes.draft({'slot':'../../estado','draft':None},write=True)
        with patch('notes.MAX_NOTES',1):
            doc=self.save()
            with self.assertRaises(ShadowError):self.save()
            self.save(id=doc['id'],revision=1,text='Se puede editar sin añadir otra.')
        for action in ('delete','edit','study-organize','study-restore'):
            with self.assertRaises(ShadowError):self.library.dispatch({'action':action,'id':doc['id']})
        self.assertTrue(self.notes.path(doc['id']).is_file())

    def test_existing_voice_cache_reused_and_invalidated_on_changed_text(self):
        calls=[]
        class Voice:
            def synthesize_wav(self,text,stream,syn_config):
                calls.append(text)
                stream.setparams((1,2,16000,0,'NONE','not compressed'));stream.writeframes(bytes(32000))
        self.library.voice_factory=Voice
        doc=self.save(text='Me viene de perlas.')
        audio=self.library.audio(doc['id'],0,'natural')
        self.assertTrue(base64.b64decode(audio.split(',')[1]).startswith(b'RIFF'))
        self.assertEqual(self.library.audio(doc['id'],0,'natural'),audio)
        self.assertEqual(calls,['Me viene de perlas.'])
        self.save(id=doc['id'],revision=1,text='Estaba a punto de salir.')
        self.library.audio(doc['id'],0,'natural')
        self.assertEqual(calls,['Me viene de perlas.','Estaba a punto de salir.'])

    def test_long_notes_keep_every_word_and_corrupt_files_are_not_overwritten(self):
        text='Esto me interesa. '*900
        doc=self.save(text=text)
        self.assertEqual(' '.join(s['text'] for s in doc['segments']).split(),text.split())
        self.assertTrue(all(len(s['text'])<=420 for s in doc['segments']))
        path=self.library.directory/'notes-draft-desktop.json'
        path.write_text('corrupto')
        with self.assertRaises(ShadowError):self.notes.draft({'slot':'desktop'})
        self.assertEqual(path.read_text(),'corrupto')


if __name__ == '__main__': unittest.main()
