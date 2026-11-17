"""Comprueba captura y cancelación con un tono artificial; nunca abre el micrófono."""
import sys
import time
import unittest
import wave
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from recording import Recorder, Gst, GLib

class RecordingTest(unittest.TestCase):
    def setUp(self):
        self.events=[]
        self.recorder=Recorder(self.events.append)
        self.addCleanup(self.recorder.close)
        real_parse=Gst.parse_launch
        self.patch=patch('recording.Gst.parse_launch',side_effect=lambda text:real_parse(text.replace('autoaudiosrc','audiotestsrc is-live=true')))
        self.patch.start()
        self.addCleanup(self.patch.stop)
        def analyze(path,phrase):
            with wave.open(str(path)) as clip:
                self.assertEqual(clip.getframerate(),16000)
                self.assertEqual(clip.getnchannels(),1)
                self.assertGreater(clip.getnframes(),0)
            return {'transcript':'prueba','comparison':{'exact':True},'duration':0.2}
        self.recorder.recognizer.analyze=analyze

    def pump(self,predicate,timeout=4):
        deadline=time.monotonic()+timeout
        while not predicate() and time.monotonic()<deadline:
            while GLib.MainContext.default().pending():GLib.MainContext.default().iteration(False)
            time.sleep(0.01)
        self.assertTrue(predicate(),'El evento esperado no llegó')

    def test_completed_recording_has_audio_and_deletes_temporary_take(self):
        self.recorder.start({'id':1,'phrase':'prueba'},'request-1')
        GLib.timeout_add(180,self.recorder.stop)
        self.pump(lambda:any(e['stage']=='result' for e in self.events))
        self.assertEqual([e['stage'] for e in self.events],['recording','analysing','result'])
        self.assertTrue(self.events[-1]['recording'].startswith('data:audio/wav;base64,'))
        self.assertEqual(list(Path(self.recorder.temporary.name).glob('*.wav')),[])
        self.assertIsNone(self.recorder.pipeline)

    def test_cancel_stops_capture_and_suppresses_stale_results(self):
        self.recorder.start({'id':1,'phrase':'prueba'},'old')
        old=self.recorder.serial
        self.recorder.cancel()
        self.recorder.deliver(old,{'transcript':'stale'})
        self.assertIsNone(self.recorder.pipeline)
        self.assertIsNone(self.recorder.request)
        self.assertEqual(len(self.events),1)
        self.assertEqual(list(Path(self.recorder.temporary.name).glob('*.wav')),[])


class SpanishLocaleIntegrationTest(unittest.TestCase):
    def test_real_recognizer_after_gstreamer_with_spanish_locale(self):
        import locale
        previous=locale.setlocale(locale.LC_NUMERIC)
        try:
            locale.setlocale(locale.LC_NUMERIC,'es_ES.UTF-8')
        except locale.Error:
            self.skipTest('El sistema no tiene la región es_ES.UTF-8')
        self.addCleanup(locale.setlocale,locale.LC_NUMERIC,previous)
        self.assertEqual(locale.localeconv()['decimal_point'],',')
        events=[]
        recorder=Recorder(events.append)
        self.addCleanup(recorder.close)
        source=Path(__file__).resolve().parents[1]/'web/audio/11-natural.ogg'
        real_parse=Gst.parse_launch
        # Sustituye únicamente la entrada: el audio pasa por GStreamer,
        # el archivo WAV, el hilo de trabajo y el modelo real de Vosk.
        with patch('recording.Gst.parse_launch',side_effect=lambda text:real_parse(
                text.replace('autoaudiosrc',f'filesrc location="{source}" ! oggdemux ! vorbisdec'))):
            recorder.start({'id':11,'phrase':'Por favor.'},'spanish-region')
            deadline=time.monotonic()+15
            while not any(e['stage'] in ('result','error') for e in events) and time.monotonic()<deadline:
                while GLib.MainContext.default().pending():GLib.MainContext.default().iteration(False)
                time.sleep(.01)
        final=next((e for e in events if e['stage'] in ('result','error')),None)
        self.assertIsNotNone(final,'El análisis no terminó')
        self.assertEqual(final['stage'],'result',final.get('message'))
        self.assertEqual(final['transcript'],'por favor')
        self.assertTrue(final['comparison']['exact'])
        self.assertTrue(final['recording'].startswith('data:audio/wav;base64,'))
        self.assertEqual(list(Path(recorder.temporary.name).glob('*.wav')),[])
        self.assertEqual(locale.localeconv()['decimal_point'],',')
