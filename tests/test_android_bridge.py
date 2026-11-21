"""Shared backend checks without launching an emulator on the user's computer."""
import importlib.util
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('android_bridge',ROOT/'android/app/src/main/python/android_bridge.py')
bridge=importlib.util.module_from_spec(spec);spec.loader.exec_module(bridge)

class Native:
    def __init__(self):self.secret='';self.calls=0
    def readSecret(self):return self.secret
    def writeSecret(self,value):self.secret=value
    def synthesize(self,text,slow,path,narrative):
        import wave
        self.calls+=1
        with wave.open(path,'wb') as out:out.setparams((1,2,22050,0,'NONE','not compressed'));out.writeframes(b'\x01\x00'*2205)

class AndroidBridgeTest(unittest.TestCase):
    def setUp(self):
        self.directory=tempfile.TemporaryDirectory();self.addCleanup(self.directory.cleanup)
        self.native=Native()
        self.original=bridge.study_assistant.secure_store
        self.addCleanup(setattr,bridge.study_assistant,'secure_store',self.original)
        self.backend=bridge.Backend(self.directory.name,self.native)
    def call(self,**kwargs):return json.loads(self.backend.handle(json.dumps(kwargs)))
    def test_state_and_optional_key_stay_local(self):
        result=self.call(type='initialize');self.assertTrue(result['capabilities']['android'])
        state=result['state'];state.update(dailyCount=12,saved=[1,3]);self.assertTrue(self.call(type='state',state=state)['success'])
        self.assertEqual(self.call(type='initialize')['state']['dailyCount'],12)
        store=bridge.SecureStore(self.native);store.set_password('s','a','example');self.assertEqual(store.get_password('s','a'),'example');store.delete_password('s','a');self.assertIsNone(store.get_password('s','a'))
    def test_notes_audio_cache_and_url_do_not_need_the_desktop_voice(self):
        note=self.call(type='shadowing',action='note-save',request='1',title='Un café',text='Vamos a tomar un café.')['result']
        first=self.call(type='shadowing',action='audio',request='2',id=note['id'],index=0,speed='natural')['result']
        again=self.call(type='shadowing',action='audio',request='3',id=note['id'],index=0,speed='natural')['result']
        self.assertEqual(first,again);self.assertEqual(self.native.calls,1)
        self.assertTrue(first.startswith('https://appassets.androidplatform.net/audio/note-'))
        resolved=self.backend.resolve(json.dumps({'entry':{'id':0},'source':{'id':note['id']},'speed':'natural'}))
        self.assertEqual(resolved,first)
    def test_signed_microphone_bytes_are_preserved(self):
        import base64
        result=json.loads(self.backend.comparison('Un café','un café',[-1,-128,127,0]))
        self.assertEqual(result['comparison']['matched'],2)
        self.assertEqual(base64.b64decode(result['recording'].split(',')[1])[-4:],b'\xff\x80\x7f\x00')
    def test_word_extraction_does_not_start_a_subprocess(self):
        source=Path(self.directory.name)/'text.docx';source.write_bytes(b'PK')
        with patch('shadowing.extract_docx',return_value={'segments':[{'text':'Hola','paragraph':0,'page':1}]}),patch('shadowing.subprocess.Popen',side_effect=AssertionError('Android must not fork')):
            self.assertEqual(self.backend.library.extract_document(source)['result']['segments'][0]['text'],'Hola')

if __name__=='__main__':unittest.main()
