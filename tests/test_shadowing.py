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
from shadowing import Library, ShadowError, extract_pdf, segments_from_pages, clean_preferences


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


if __name__=='__main__':unittest.main()
