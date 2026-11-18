import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import NoteApp, use_local_environment
from storage import StateStore


class StartupTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='ratito con espacios ')
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.python = self.root / '.venv/bin/python'
        self.python.parent.mkdir(parents=True)
        self.python.touch()
        self.python.chmod(0o755)

    def test_direct_launch_uses_installed_environment_and_preserves_arguments(self):
        with patch('app.ROOT', self.root), patch('app.sys.prefix', '/usr'), patch('app.sys.argv', ['app.py', '--name', 'Español de aquí']), patch('app.os.execv') as execute:
            use_local_environment()
        execute.assert_called_once_with(str(self.python), [str(self.python), str(self.root / 'app.py'), '--name', 'Español de aquí'])

    def test_local_environment_does_not_restart_itself(self):
        with patch('app.ROOT', self.root), patch('app.sys.prefix', str(self.root / '.venv')), patch('app.os.execv') as execute:
            use_local_environment()
        execute.assert_not_called()

    def test_installation_without_environment_can_still_open(self):
        self.python.unlink()
        with patch('app.ROOT', self.root), patch('app.sys.prefix', '/usr'), patch('app.os.execv') as execute:
            use_local_environment()
        execute.assert_not_called()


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
        self.send({'type':'state', 'state':{'startDate':'2026-11-17', 'saved':[7,10], 'learned':[7], 'viewMode':'expanded', 'audioSettings':{'speed':'slow','pause':4,'transition':8},'dailyCount':12,'dailyAnchor':{'date':'2026-11-18','offset':85},'dailyPlayback':{'repetitions':2,'loop':False},'textSize':'large'}})
        saved = StateStore(self.path).read()
        self.assertEqual(saved['saved'],[7,10])
        self.assertEqual(saved['learned'],[7])
        self.assertEqual(saved['viewMode'], 'expanded')
        self.assertEqual(saved['audioSettings'], {'speed':'slow','pause':4,'transition':8})
        self.assertFalse(saved['pinned'])
        self.assertEqual(saved['window']['width'],420)
        self.assertIn('true', self.app.webview.evaluate_javascript.call_args.args[0])
        self.assertEqual(saved['dailyCount'], 12)
        self.assertEqual(saved['dailyPlayback'], {'repetitions':2,'loop':False})
        self.assertEqual(saved['dailyAnchor'], {'date':'2026-11-18','offset':85})
        self.assertEqual(saved['textSize'], 'large')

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
