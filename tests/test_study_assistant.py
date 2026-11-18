import base64
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import urllib.error
import zipfile

from shadowing import Library, ShadowError, extract_docx
from study_assistant import Assistant, StudyError


def word_bytes():
    output=io.BytesIO()
    with zipfile.ZipFile(output,'w',zipfile.ZIP_DEFLATED) as archive:
        archive.writestr('word/document.xml','''<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:t>Una mañana de barrio</w:t></w:r></w:p><w:p><w:r><w:t>Lucía va al mercado. Compra tomates.</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Después vuelve a casa.</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>''')
    return output.getvalue()


class StudyTest(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.library=Library(Path(self.temp.name)/'library')
        self.document=self.library.import_pdf(base64.b64encode(word_bytes()).decode(),'documento.docx')
        self.library.assistant.session_key='sk-ant-test-not-a-real-secret'

    def response(self, value):
        return {'stop_reason':'end_turn','content':[{'type':'text','text':json.dumps(value)}]}

    def test_word_reads_title_paragraphs_and_tables_offline(self):
        doc=self.document
        self.assertEqual(doc['title'],'Una mañana de barrio');self.assertEqual(doc['kind'],'Word');self.assertEqual(doc['count'],4)
        self.assertEqual(doc['segments'][-1]['text'],'Después vuelve a casa.')
        self.assertEqual(self.library.get(doc['id']),doc)
        with self.assertRaises(ShadowError):self.library.import_pdf(base64.b64encode(word_bytes()).decode(),'old.doc')

    def test_word_rejects_entities_and_expansion(self):
        path=Path(self.temp.name)/'bad.docx'
        with zipfile.ZipFile(path,'w') as archive:archive.writestr('word/document.xml','<!DOCTYPE doc [<!ENTITY data "private">]><doc>&data;</doc>')
        with self.assertRaises(ShadowError):extract_docx(path)
        with zipfile.ZipFile(path,'w',zipfile.ZIP_DEFLATED) as archive:archive.writestr('word/document.xml',b' '* (21*1024*1024))
        with self.assertRaises(ShadowError):extract_docx(path)

    def test_organization_preserves_every_word_and_bookmark_and_is_reversible(self):
        body=[]
        self.library.assistant.transport=lambda value:(body.append(value) or self.response({'title':'Mañana en el mercado','level':'A2','paragraphStarts':[0,1,3]}))
        id=self.document['id'];self.library.save({'id':id,'position':{'index':2,'offset':.5}})
        changed=self.library.dispatch({'action':'study-organize','id':id})
        self.assertEqual([s['text'] for s in changed['segments']],[s['text'] for s in self.document['segments']])
        self.assertEqual(changed['title'],'Mañana en el mercado');self.assertEqual(changed['level'],'A2')
        self.assertEqual(self.library.state()['positions'][id]['index'],2)
        self.assertNotIn('tools',body[0]);self.assertEqual(body[0]['output_config']['format']['type'],'json_schema')
        restored=self.library.restore(id)
        self.assertEqual(restored.pop('revision'),2)
        self.assertEqual(restored,self.document)

    def test_invalid_or_truncated_response_never_overwrites_import(self):
        for result in [self.response({'title':'Test','level':'A2','paragraphStarts':[1]}), self.response({'title':'Test','level':'A2','paragraphStarts':[0,3,2]}), {'stop_reason':'max_tokens','content':[]}]:
            self.library.assistant.transport=lambda body:result
            with self.assertRaises(ShadowError):self.library.dispatch({'action':'study-organize','id':self.document['id']})
            self.assertEqual(self.library.get(self.document['id']),self.document)

    def test_no_calls_for_import_or_playback_and_offline_failure_preserves_library(self):
        with patch('urllib.request.build_opener') as network:
            self.library.list();self.library.get(self.document['id']);self.library.save({'preferences':{'mode':'read'}})
            network.assert_not_called()
            network.return_value.open.side_effect=urllib.error.URLError('offline')
            with self.assertRaisesRegex(ShadowError,'conectar'):self.library.dispatch({'action':'study-organize','id':self.document['id']})
        self.assertEqual(self.library.get(self.document['id']),self.document)

    def test_pause_suggestions_only_insert_markers_and_preserve_manual_breaks(self):
        bodies=[]
        def transport(body):
            bodies.append(body)
            return self.response({'pauses':[{'afterWord':0,'seconds':.5},{'afterWord':1,'seconds':1.5},{'afterWord':3,'seconds':1}]})
        self.library.assistant.transport=transport
        text='Echar humo [pausa 2s] tener actividad.\nOtra entrada.'
        result=self.library.dispatch({'action':'study-pauses','text':text})
        self.assertEqual(result,{'text':'Echar [pausa 0.5s] humo [pausa 2s] tener actividad.\nOtra entrada.','count':1})
        self.assertEqual(self.library.get(self.document['id']),self.document)
        self.assertNotIn('tools',bodies[0])
        payload=json.loads(bodies[0]['messages'][0]['content'])
        self.assertEqual(payload['protectedAfter'],[1,3])
        self.assertEqual([w['text'] for w in payload['words']],['Echar','humo','tener','actividad.','Otra','entrada.'])

    def test_invalid_or_offline_pause_suggestions_never_change_a_document(self):
        for pauses in [[{'afterWord':500,'seconds':1}],[{'afterWord':True,'seconds':1}],[{'afterWord':0,'seconds':99}],[{'afterWord':0,'seconds':1},{'afterWord':0,'seconds':2}],None]:
            self.library.assistant.transport=lambda body:self.response({'pauses':pauses})
            with self.assertRaises(ShadowError):self.library.dispatch({'action':'study-pauses','text':'Hola mundo.'})
            self.assertEqual(self.library.get(self.document['id']),self.document)
        def offline(body):raise urllib.error.URLError('offline')
        self.library.assistant.transport=offline
        with self.assertRaisesRegex(ShadowError,'conectar'):self.library.dispatch({'action':'study-pauses','text':'Hola mundo.'})
        self.assertEqual(self.library.get(self.document['id']),self.document)
        with patch.object(self.library.assistant,'call') as network:
            with self.assertRaises(StudyError):self.library.assistant.pauses('a'*20001)
            network.assert_not_called()

    def test_note_correction_only_sends_selected_text_and_never_saves_it(self):
        note=self.library.dispatch({'action':'note-save','title':'Título privado','source':'Origen privado','text':'Yo he aprendido muchas cosa.'})
        bodies=[]
        self.library.assistant.transport=lambda body:(bodies.append(body) or self.response({'text':'He aprendido muchas cosas.','changes':['«Cosas» va en plural después de «muchas».']}))
        result=self.library.dispatch({'action':'study-correct','text':'Yo he aprendido muchas cosa.'})
        self.assertEqual(result['text'],'He aprendido muchas cosas.')
        self.assertEqual(json.loads(bodies[0]['messages'][0]['content']),{'text':'Yo he aprendido muchas cosa.'})
        self.assertNotIn('tools',bodies[0])
        self.assertEqual(self.library.get(note['id']),note)

    def test_correction_preserves_manual_pauses_and_line_breaks(self):
        text='Este frase es natural. [pausa 1,5s]\n\nMe gusta.'
        corrected='Esta frase es natural. [pausa 1,5s]\n\nMe gusta.'
        self.library.assistant.transport=lambda body:self.response({'text':corrected,'changes':['«Esta» concuerda con «frase».']})
        self.assertEqual(self.library.assistant.correct(text)['text'],corrected)
        for bad in [corrected.replace('[pausa 1,5s]',''),corrected.replace('1,5s','2s'),corrected.replace('\n\n',' '),None,'', 'x'*9001]:
            self.library.assistant.transport=lambda body:self.response({'text':bad,'changes':[]})
            with self.assertRaises(StudyError):self.library.assistant.correct(text)
        for changes in [None, [3], ['x'*301], ['cambio']*5]:
            self.library.assistant.transport=lambda body:self.response({'text':corrected,'changes':changes})
            with self.assertRaises(StudyError):self.library.assistant.correct(text)

    def test_correction_limit_offline_incomplete_and_no_changes(self):
        with patch.object(self.library.assistant,'call') as call:
            for text in ['',None,'x'*6001,'Hola\x00']:
                with self.assertRaises(StudyError):self.library.assistant.correct(text)
            call.assert_not_called()
        def offline(body):raise urllib.error.URLError('offline')
        self.library.assistant.transport=offline
        with self.assertRaisesRegex(StudyError,'conectar'):self.library.assistant.correct('Hola.')
        self.library.assistant.transport=lambda body:{'stop_reason':'max_tokens','content':[]}
        with self.assertRaisesRegex(StudyError,'incompleta'):self.library.assistant.correct('Hola.')
        self.library.assistant.transport=lambda body:self.response({'text':'Hola.','changes':['No cambia.']})
        self.assertEqual(self.library.assistant.correct('Hola.'),{'text':'Hola.','changes':[]})

    def test_key_uses_secure_store_or_session_and_errors_never_echo_secrets(self):
        assistant=Assistant()
        with patch('study_assistant.secure_store') as store:
            assistant.configure('sk-ant-test-abcdefghijklmnopqrstuvwxyz',False);store.assert_not_called()
            assistant.configure('sk-ant-test-abcdefghijklmnopqrstuvwxyz',True);store.return_value.set_password.assert_called_once()
            store.return_value.set_password.side_effect=RuntimeError('sk-ant-sensitive')
            with self.assertRaises(StudyError) as error:assistant.configure('sk-ant-test-abcdefghijklmnopqrstuvwxyz',True)
            self.assertNotIn('sk-ant-sensitive',str(error.exception))
        self.assertEqual(assistant.status(),{'configured':True})

    def test_search_is_explicit_and_only_cited_https_sources_are_rendered(self):
        requests=[]
        def transport(body):
            requests.append(body)
            return {'stop_reason':'end_turn','content':[{'type':'text','text':'Una explicación.','citations':[{'url':'https://www.rae.es/duda','title':'RAE'},{'url':'javascript:alert(1)','title':'bad'}]}]}
        self.library.assistant.transport=transport
        result=self.library.assistant.ask('¿Cómo se utiliza?','Contexto')
        self.assertNotIn('tools',requests[-1]);self.assertEqual(len(result['sources']),1);self.assertEqual(result['parts'][0]['sources'],[1])
        self.library.assistant.ask('Recursos fiables','',True)
        self.assertEqual(requests[-1]['tools'][0]['max_uses'],2)

if __name__=='__main__':unittest.main()
