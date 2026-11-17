import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import NoteApp
from storage import StateStore


class NativeBridgeTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name) / 'estado.json'
        self.app = NoteApp(store=StateStore(self.path), testing=True)
        self.app.webview = Mock()

    def send(self, payload):
        result = Mock()
        result.get_js_value.return_value.to_string.return_value = json.dumps(payload)
        self.app.on_message(None, result)

    def test_progress_is_persisted_without_losing_window_preferences(self):
        self.app.state['pinned'] = False
        self.app.state['window'] = {'width':420, 'height':730}
        self.send({'type':'state', 'state':{'startDate':'2026-11-17', 'saved':[7,10], 'learned':[7], 'viewMode':'expanded', 'audioSettings':{'speed':'slow','pause':4,'transition':8}}})
        saved = StateStore(self.path).read()
        self.assertEqual(saved['saved'],[7,10])
        self.assertEqual(saved['learned'],[7])
        self.assertEqual(saved['viewMode'], 'expanded')
        self.assertEqual(saved['audioSettings'], {'speed':'slow','pause':4,'transition':8})
        self.assertFalse(saved['pinned'])
        self.assertEqual(saved['window']['width'],420)
        self.assertIn('true', self.app.webview.evaluate_javascript.call_args.args[0])

    def test_invalid_messages_cannot_reset_progress(self):
        self.app.state['saved']=[7]
        for payload in [[], {'type':'other'}, {'type':'state','state':None}, {'type':'state','state':'bad'}]:
            self.send(payload)
        self.assertEqual(self.app.state['saved'],[7])
        self.assertFalse(self.path.exists())

    def test_recording_uses_known_phrase_and_matching_request(self):
        self.app.catalog={1100:{'id':1100,'phrase':'Una prueba.'}}
        self.app.recorder=Mock()
        self.app.recorder.request={'request':'active'}
        self.send({'type':'record-start','id':1100,'request':'active','phrase':'No usar texto recibido'})
        self.app.recorder.start.assert_called_once_with(self.app.catalog[1100],'active')
        self.send({'type':'record-stop','request':'stale'})
        self.app.recorder.stop.assert_not_called()
        self.send({'type':'record-stop','request':'active'})
        self.app.recorder.stop.assert_called_once()
        self.send({'type':'record-cancel','request':'active'})
        self.app.recorder.cancel.assert_called_once()
        for identifier in [-1,1101,True,'1100']:
            self.send({'type':'record-start','id':identifier,'request':'test'})
        self.assertEqual(self.app.recorder.start.call_count,1)

    def test_save_failure_is_reported_to_interface(self):
        self.app.store.write = Mock(side_effect=OSError('simulated failure'))
        self.send({'type':'state', 'state':{'saved':[7]}})
        self.assertIn('false', self.app.webview.evaluate_javascript.call_args.args[0])


if __name__ == '__main__':
    unittest.main()
