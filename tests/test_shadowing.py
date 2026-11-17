import base64
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import wave

from pypdf import PdfWriter
from pypdf.generic import DictionaryObject, NameObject, DecodedStreamObject
from shadowing import Library, ShadowError, extract_pdf, segments_from_pages, clean_preferences, edited_segments


def pdf_bytes(text='Buenos días. Hoy voy al mercado.', password=None, blank=False):
    writer = PdfWriter()
    page = writer.add_blank_page(width=595, height=842)
    if not blank:
        font = DictionaryObject({NameObject('/Type'): NameObject('/Font'), NameObject('/Subtype'): NameObject('/Type1'), NameObject('/BaseFont'): NameObject('/Helvetica'), NameObject('/Encoding'): NameObject('/WinAnsiEncoding')})
        page[NameObject('/Resources')] = DictionaryObject({NameObject('/Font'): DictionaryObject({NameObject('/F1'): writer._add_object(font)})})
        stream = DecodedStreamObject()
        stream.set_data(('BT /F1 14 Tf 45 780 Td (' + text.replace('\\', '\\\\').replace('(', '\\(').replace(')', '\\)') + ') Tj ET').encode('cp1252'))
        page[NameObject('/Contents')] = writer._add_object(stream)
    if password: writer.encrypt(password)
    output = io.BytesIO();writer.write(output);return output.getvalue()


class ShadowingTest(unittest.TestCase):
    def setUp(self):
        self.temporary=tempfile.TemporaryDirectory();self.addCleanup(self.temporary.cleanup)
        self.root=Path(self.temporary.name);self.library=Library(self.root/'shadowing')

    def test_sentence_segmentation_abbreviations_decimals_and_paragraphs(self):
        parts=segments_from_pages(['El Sr. López paga 3.50 euros. ¿Viene mañana? Sí.\n\nOtra línea\ncontinúa aquí.'])
        self.assertEqual([s['text'] for s in parts],['El Sr. López paga 3.50 euros.','¿Viene mañana?','Sí.','Otra línea continúa aquí.'])
        self.assertEqual(parts[-1]['paragraph'],1)
        long=segments_from_pages(['palabra '*300])
        self.assertTrue(all(len(s['text'])<=420 for s in long))
        self.assertEqual(' '.join(s['text'] for s in long).split(),['palabra']*300)

    def test_import_extracts_in_worker_and_deduplicates_preserving_bookmark(self):
        encoded=base64.b64encode(pdf_bytes()).decode()
        doc=self.library.import_pdf(encoded,'Mi lectura.pdf')
        self.assertEqual(doc['count'],2);self.assertEqual(doc['title'],'Mi lectura')
        self.library.save({'id':doc['id'],'position':{'index':1,'offset':.75},'preferences':{'mode':'read'}})
        again=self.library.import_pdf(encoded,'Otra copia.pdf')
        self.assertEqual(again['id'],doc['id']);self.assertEqual(len(self.library.list()['documents']),1)
        reopened=Library(self.library.directory)
        self.assertEqual(reopened.state()['positions'][doc['id']]['index'],1)
        self.assertEqual(reopened.state()['positions'][doc['id']]['offset'],.75)
        self.assertEqual(reopened.state()['preferences']['mode'],'read')
        self.assertFalse(list(self.library.directory.glob('import-*')))

    def test_password_blank_corrupt_and_mixed_pdf_feedback(self):
        path=self.root/'encrypted.pdf';path.write_bytes(pdf_bytes(password='clave'))
        with self.assertRaises(ShadowError) as error:extract_pdf(path)
        self.assertEqual(error.exception.code,'password')
        self.assertEqual(len(extract_pdf(path,'clave')['segments']),2)
        path.write_bytes(pdf_bytes(blank=True))
        with self.assertRaises(ShadowError) as error:extract_pdf(path)
        self.assertEqual(error.exception.code,'no_text')
        path.write_bytes(b'%PDF-corrupto')
        with self.assertRaises(ShadowError):extract_pdf(path)
        for data in ['no es base64',base64.b64encode(b'no pdf').decode()]:
            with self.assertRaises(ShadowError):self.library.import_pdf(data,'bad.pdf')

    def test_private_cache_reuses_audio_and_delete_removes_text_progress_and_audio(self):
        calls=[]
        class Voice:
            def synthesize_wav(self,text,stream,syn_config):
                calls.append((text,syn_config.length_scale));stream.setparams((1,2,16000,0,'NONE','not compressed'));stream.writeframes(bytes(32000))
        self.library.voice_factory=Voice
        doc=self.library.import_pdf(base64.b64encode(pdf_bytes()).decode(),'Texto.pdf')
        first=self.library.audio(doc['id'],0,'natural')
        self.assertEqual(first,self.library.audio(doc['id'],0,'natural'));self.assertEqual(len(calls),1)
        self.library.audio(doc['id'],0,'slow');self.assertEqual(calls[-1][1],1.35)
        self.library.save({'id':doc['id'],'position':{'index':1}})
        self.library.delete(doc['id'])
        self.assertEqual(self.library.list()['documents'],[]);self.assertNotIn(doc['id'],self.library.state()['positions'])
        self.assertFalse(list((self.library.directory/'audio').glob('*/*.wav')))

    def test_rejects_paths_outside_library_and_preserves_corrupt_state(self):
        for id in ['../estado','../../secret','story-other',None]:
            with self.assertRaises(ShadowError):self.library.delete(id)
        self.library.directory.mkdir(parents=True)
        path=self.library.directory/'state.json';path.write_text('not JSON')
        with self.assertRaises(ShadowError):self.library.save({'preferences':{}})
        self.assertEqual(path.read_text(),'not JSON')

    def test_exactly_three_initial_readings_and_all_audio_files_exist(self):
        self.assertEqual(len(self.library.stories),3)
        data=Path('web/stories.js').read_text().removeprefix('window.RATITO_STORIES = ').rstrip(';\n')
        for doc in json.loads(data):
            self.assertEqual(doc['count'],len(doc['segments']))
            for segment in doc['segments']:
                for audio in segment['audio'].values():self.assertGreater((Path('web')/audio).stat().st_size,1000)

    def test_preferences_and_saved_positions_are_bounded(self):
        self.assertEqual(clean_preferences({'repetitions':50,'pause':-1})['repetitions'],5)
        self.assertEqual(clean_preferences({'repetitions':50,'pause':-1})['pause'],1)
        id=next(iter(self.library.stories));self.library.save({'id':id,'position':{'index':9999,'offset':float('nan')}})
        self.assertEqual(self.library.state()['positions'][id]['offset'],0)
        self.assertLess(self.library.state()['positions'][id]['index'],self.library.stories[id]['count'])


class EditingTest(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.library=Library(Path(self.temp.name)/'shadowing')
        self.doc=self.library.import_pdf(base64.b64encode(pdf_bytes()).decode(),'Texto.pdf')
    def edit(self,text,**kwargs):
        return self.library.dispatch({'action':'edit','id':self.doc['id'],'title':'Mi lectura','revision':0,
            'changes':[{'start':0,'end':2,'text':text}],**kwargs})
    def test_markers_newlines_and_narration_keep_explicit_boundaries(self):
        text='Echar humo [pausa 0,5s] tener muchísima actividad.\nServirse un café [pausa 2s] poner café en la taza.'
        doc=self.edit(text)['document']
        self.assertEqual([s.get('pauseAfter') for s in doc['segments']],[.5,.6,2,None])
        self.assertEqual(len(doc['narration']),4)
        self.assertNotIn('[pausa',' '.join(s['text'] for s in doc['segments']))
        self.assertEqual(self.library.get(doc['id']),doc)
        self.assertEqual(doc['importedText']['segments'],self.doc['segments'])
        with self.assertRaises(ShadowError):self.library.audio(doc['id'],0,'natural',2)
    def test_invalid_changes_and_conflicts_never_replace_document(self):
        for text in ['', '[pausa 1s] Hola', 'Hola [pausa 0s]', 'Hola [pausa 31s]', 'Hola [pausa un segundo]', 'Hola [pausa 2s']:
            with self.subTest(text=text),self.assertRaises(ShadowError):self.edit(text)
            self.assertEqual(self.library.get(self.doc['id']),self.doc)
        self.edit('Hola. Otra frase.')
        with self.assertRaises(ShadowError) as error:self.edit('Cambios antiguos.')
        self.assertEqual(error.exception.code,'conflict')
        self.assertEqual(self.library.get(self.doc['id'])['segments'][0]['text'],'Hola.')
    def test_preview_is_unsaved_and_bookmark_moves_with_replaced_sections(self):
        self.library.save({'id':self.doc['id'],'position':{'index':1,'offset':8}})
        result=self.library.dispatch({'action':'preview','text':'Una [pausa 1s] prueba.'})
        self.assertEqual(result[0]['pauseAfter'],1)
        self.assertEqual(self.library.get(self.doc['id']),self.doc)
        edited=self.edit('Uno [pausa 1s] dos [pausa 1s] tres.',changes=[{'start':0,'end':1,'text':'Uno [pausa 1s] dos [pausa 1s] tres.'}])
        self.assertEqual(edited['position']['index'],3)
        self.assertEqual(edited['position']['offset'],8)
        self.assertEqual(edited['document']['segments'][-1]['text'],self.doc['segments'][-1]['text'])
        with self.assertRaises(ShadowError):self.library.preview_audio('a'*1001,'natural')
    def test_edits_preserve_original_and_reset_offset_inside_changed_text(self):
        self.library.save({'id':self.doc['id'],'position':{'index':1,'offset':8,'complete':True}})
        result=self.edit('Texto corregido [pausa 1s] con un descanso.')
        self.assertEqual(result['position'],{'index':0,'offset':0,'complete':False})
        again=self.edit('Otro texto.',revision=1,changes=[{'start':0,'end':2,'text':'Otro texto.'}])
        self.assertEqual(again['document']['importedText']['segments'],self.doc['segments'])
    def test_can_remove_a_section_without_losing_the_rest(self):
        result=self.edit('',changes=[{'start':0,'end':1,'text':''}])
        self.assertEqual(result['document']['segments'][0]['text'],self.doc['segments'][1]['text'])
        self.assertEqual(result['document']['count'],1)

    def test_title_edit_preserves_text_and_builtin_stories_cannot_be_modified(self):
        result=self.edit('',changes=[])
        self.assertEqual(result['document']['segments'],self.doc['segments'])
        with self.assertRaises(ShadowError):self.edit('Hola.',id=next(iter(self.library.stories)))


if __name__=='__main__':unittest.main()
