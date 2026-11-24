import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from storage import StateStore, clean_state


class StorageTest(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.path = Path(self.temporary.name) / 'data/estado.json'
        self.store = StateStore(self.path)

    def test_folders_preserve_originals_and_variants_and_remove_deleted_assignments(self):
        variant = 'variant-' + 'a' * 24
        self.store.write({'saved': [3, 9], 'savedFolders': {'folder-12345678': '  En casa  '},
                          'phraseFolders': {'3': 'folder-12345678', variant: 'folder-12345678'}, 'audioTextHidden': True})
        state = self.store.read()
        self.assertEqual(state['saved'], [3, 9])
        self.assertEqual(state['savedFolders'], {'folder-12345678': 'En casa'})
        self.assertEqual(len(state['phraseFolders']), 2)
        self.assertTrue(state['audioTextHidden'])
        state['savedFolders']['folder-12345678'] = None
        self.store.write(state)
        self.assertEqual(self.store.read()['phraseFolders'], {})
        self.assertEqual(self.store.read()['saved'], [3, 9])

    def test_invalid_folder_state_is_ignored(self):
        state = clean_state({'savedFolders': {'bad': 'No', 'folder-12345678': '   ', 'folder-abcdefgh': 'Sí'},
                             'phraseFolders': {'0': 'folder-abcdefgh', '1101': 'folder-abcdefgh',
                                               '1': {}, '2': 'deleted', '3': 'folder-abcdefgh'}})
        self.assertEqual(state['savedFolders'], {'folder-abcdefgh': 'Sí'})
        self.assertEqual(state['phraseFolders'], {'3': 'folder-abcdefgh'})

    def test_roundtrip(self):
        state = self.store.read()
        state.update(startDate='2026-11-17', saved=[3, 8], learned=[8], pinned=False,
                     window={'width': 420, 'height': 730, 'x': 100, 'y': 40})
        self.store.write(state)
        self.assertEqual(StateStore(self.path).read(), state)
        self.assertEqual(list(self.path.parent.glob('*.tmp')), [])
        state['saved'] = []
        self.store.write(state)
        self.assertEqual(StateStore(self.path).read()['saved'], [])

    def test_v1_migration_preserves_progress_and_v2_preferences(self):
        self.path.parent.mkdir()
        self.path.write_text(json.dumps({'version':1,'startDate':'2026-10-15','saved':[23,499],'learned':[499],'pinned':False}))
        migrated=self.store.read()
        self.assertEqual(migrated['saved'],[23,499])
        self.assertEqual(migrated['learned'],[499])
        self.assertEqual(migrated['startDate'],'2026-10-15')
        self.assertFalse(migrated['pinned'])
        migrated.update(level='C2',showEnglish=False,saved=[23,499,1100])
        self.store.write(migrated)
        self.assertEqual(self.store.read(),migrated)

    def test_invalid_data(self):
        state = clean_state({'saved':[True,1,1,'2',3,1101,-5], 'learned':None, 'startDate':'2026-02-30',
                             'window':{'width':100000, 'height':0, 'x':'bad'}})
        self.assertEqual(state['saved'], [1,3])
        self.assertEqual(state['learned'], [])
        self.assertNotEqual(state['startDate'], '2026-02-30')
        self.assertEqual(state['window'], {'width':1200, 'height':520})

    def test_preserves_corrupt_file(self):
        self.path.parent.mkdir()
        self.path.write_text('{not json')
        self.assertEqual(self.store.read()['saved'], [])
        backup = list(self.path.parent.glob('estado.json.corrupto-*'))
        self.assertEqual(len(backup),1)
        self.assertEqual(backup[0].read_text(),'{not json')
        self.assertTrue(self.store.warning)

    def test_view_and_listening_preferences_roundtrip_and_validate(self):
        state = self.store.read()
        state.update(viewMode='expanded', audioSettings={'speed': 'slow', 'pause': 4, 'transition': 7})
        self.store.write(state)
        self.assertEqual(self.store.read(), state)
        result = clean_state({'viewMode': 'huge', 'audioSettings': {'speed': 'unknown', 'pause': 100, 'transition': 1}})
        self.assertEqual(result['viewMode'], 'compact')
        self.assertEqual(result['audioSettings'], {'speed': 'natural', 'pause': 10, 'transition': 11})
        self.assertEqual(clean_state({'audioSettings': None})['audioSettings']['pause'], 2)

    def test_favorite_words_roundtrip_normalization_and_rejection(self):
        self.store.write({'saved':[3], 'words':[' CAFÉ ', 'cafe\u0301','echar   humo', '<script>', 3, '', 'palabra'*30]})
        data=self.store.read()
        self.assertEqual(data['words'],['café','echar humo'])
        self.assertEqual(data['saved'],[3])
        self.assertEqual(clean_state({'words':None})['words'],[])

    def test_global_settings_roundtrip_and_migration(self):
        old = {'version': 2, 'startDate': '2026-11-01', 'saved': [42], 'learned': [17]}
        self.store.write(old)
        state = self.store.read()
        self.assertEqual(state['dailyCount'], 5)
        self.assertEqual(state['dailyAnchor'], {'date': '2026-11-01', 'offset': 0})
        self.assertEqual(state['dailyPlayback'], {'repetitions': 3, 'loop': True})
        state.update(dailyCount=12, dailyAnchor={'date': '2026-11-18', 'offset': 85},
                     dailyPlayback={'repetitions': 2, 'loop': False}, textSize='large')
        self.store.write(state)
        self.assertEqual(self.store.read(), state)
        self.assertEqual(state['saved'], [42])
        self.assertEqual(state['learned'], [17])
        invalid = clean_state({'startDate':'2026-11-01','dailyCount':True,'dailyAnchor':{'date':'2026-02-30','offset':85},'dailyPlayback':{'repetitions':True,'loop':'no'},'textSize':'huge'})
        self.assertEqual(invalid['dailyCount'], 5)
        self.assertEqual(invalid['dailyAnchor'], {'date': '2026-11-01', 'offset': 0})
        self.assertEqual(invalid['dailyPlayback'], {'repetitions': 3, 'loop': True})
        self.assertEqual(invalid['textSize'], 'normal')

    def test_write_error_propagates(self):
        blocker = Path(self.temporary.name) / 'blocked'
        blocker.write_text('file')
        with self.assertRaises(OSError):
            StateStore(blocker / 'state.json').write({})


if __name__ == '__main__':
    unittest.main()
