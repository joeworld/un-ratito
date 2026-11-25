import hashlib
import io
import json
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch
from listening import Resources, ResourceError
from storage import clean_state
from shadowing import Library, ShadowError

class ListeningTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.resources=Resources(Path(self.tmp.name)/'listening')
    def fixture(self, content=b'RIFFtest'):
        return {'base':'https://playground.opsbrain.io/ur/resources/','ambiences':{'rain':{'bytes':len(content),'path':'ambience/rain.wav','sha256':hashlib.sha256(content).hexdigest()}},'voices':{'carlfm':{'files':{name:{'bytes':1,'path':name,'sha256':'unused'} for name in ('voice.onnx','voice.onnx.json','MODEL_CARD')}}}}
    def wait(self):
        deadline=time.monotonic()+2
        while self.resources.jobs.get('rain',{}).get('downloading') and time.monotonic()<deadline:time.sleep(.01)
    def test_verified_download_is_atomic_and_can_be_removed(self):
        with patch('listening.CATALOG',self.fixture()),patch('listening.urllib.request.urlopen',return_value=io.BytesIO(b'RIFFtest')):
            self.resources.start('rain');self.wait()
            self.assertTrue(self.resources.ready('rain'))
            self.assertTrue(self.resources.sound('rain').startswith('data:audio/wav;base64,'))
            self.resources.remove('rain');self.assertFalse(self.resources.ready('rain'))
    def test_corrupt_and_truncated_downloads_are_not_installed(self):
        for body in (b'badbytes',b'RIFF',b'RIFFtestExtra'):
            with patch('listening.CATALOG',self.fixture()),patch('listening.urllib.request.urlopen',return_value=io.BytesIO(body)):
                self.resources.start('rain');self.wait()
                self.assertFalse(self.resources.ready('rain'));self.assertIn('error',self.resources.status()['rain'])
                self.assertEqual(list(self.resources.directory.iterdir()),[])
    def test_resources_cannot_read_or_remove_other_paths(self):
        for key in ('../state.json','/tmp','davefx','https://example.com/file'):
            with self.assertRaises(ResourceError):self.resources.remove(key)
            with self.assertRaises(ResourceError):self.resources.start(key)
    def test_existing_users_keep_default_voice_and_no_ambient(self):
        state=clean_state({'saved':[12],'listening':{'voice':'unknown','voiceVolume':float('nan'),'ambienceVolume':300,'sleepMinutes':-4}})
        self.assertEqual(state['saved'],[12]);self.assertEqual(state['listening'],{'voice':'davefx','ambience':'none','voiceVolume':100,'ambienceVolume':100,'sleepMinutes':0})
    def test_uninstalled_voice_never_silently_uses_another_voice(self):
        library=Library(self.tmp.name)
        with self.assertRaisesRegex(ShadowError,'Descarga primero'):
            library.dispatch({'action':'voice-audio','voice':'carlfm','text':'Nos vemos mañana.','speed':'natural'})
    def test_native_download_is_small_and_separate_from_the_default(self):
        self.resources.android=True
        files=self.resources.files('carlfm');self.assertIn('android.onnx',files);self.assertIn('tokens.txt',files)
        self.assertLess(sum(v['bytes'] for v in files.values()),30_000_000)
        self.assertNotIn('davefx',str(self.resources.path('carlfm')))
