"""Hosted boundaries: device access, private routes and concurrent personal state."""
import json
from pathlib import Path
import tempfile
import unittest
from cryptography.fernet import Fernet
from werkzeug.security import generate_password_hash
from web_host import create_app


class WebHostTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.path = Path(self.tmp.name)
        self.config = {'data_dir': str(self.path), 'password_hash': generate_password_hash('test-only-password'),
                       'encryption_key': Fernet.generate_key().decode(), 'origin': 'https://example.test', 'testing': True}
        self.app = create_app(self.config)
        self.client = self.app.test_client()
        self.headers = {'Origin': 'https://example.test', 'X-Un-Ratito': '1'}

    def tearDown(self):
        self.tmp.cleanup()

    def login(self, client=None):
        return (client or self.client).post('/ur/login', data={'password': 'test-only-password'}, headers=self.headers)

    def post(self, path, payload, client=None):
        return (client or self.client).post('/ur/api/' + path, json=payload, headers=self.headers)

    def test_every_private_entry_requires_a_device_cookie(self):
        for path in ('/ur/', '/ur/index.html', '/ur/data.js', '/ur/audio/0001.ogg', '/ur/sw.js', '/ur/web-config.js'):
            self.assertEqual(self.client.get(path).status_code, 303, path)
        self.assertEqual(self.client.get('/ur/api/state').status_code, 401)
        self.assertEqual(self.post('shadowing', {'action': 'list'}).status_code, 401)
        self.assertEqual(self.client.get('/').status_code, 404)
        self.assertEqual(self.client.get('/api/state').status_code, 404)
        self.assertEqual(self.client.get('/ur-other').status_code, 404)

    def test_only_curated_public_sounds_bypass_login(self):
        response=self.client.get('/ur/resources/ambience/rain.wav')
        self.assertEqual(response.status_code,200)
        self.assertEqual(response.mimetype,'audio/x-wav' if response.mimetype=='audio/x-wav' else 'audio/wav')
        for path in ('/ur/resources/state.json','/ur/resources/../catalogo.json','/ur/api/shadowing'):
            self.assertIn(self.client.get(path).status_code,(303,401))
        self.login()
        self.assertEqual(self.client.get('/ur/resources/state.json').status_code,404)

    def test_session_is_remembered_secure_and_revocable(self):
        response = self.login()
        cookie = response.headers['Set-Cookie']
        for flag in ('Secure', 'HttpOnly', 'SameSite=Strict', 'Path=/ur/', 'Max-Age=31536000'):
            self.assertIn(flag, cookie)
        self.assertEqual(self.client.get('/ur/').status_code, 200)
        self.assertNotIn('test-only-password', (self.path / 'sessions.sqlite3').read_bytes().decode(errors='ignore'))
        self.assertEqual(self.post('logout', {}).status_code, 200)
        self.assertEqual(self.client.get('/ur/api/state').status_code, 401)

    def test_wrong_password_and_cross_origin_are_rejected(self):
        self.assertEqual(self.client.post('/ur/login', data={'password': 'wrong'}, headers=self.headers).status_code, 401)
        self.assertEqual(self.client.post('/ur/login', data={'password': 'test-only-password'}, headers={'Origin': 'https://evil.test'}).status_code, 403)
        self.login()
        self.assertEqual(self.client.post('/ur/api/state', json={}, headers={'Origin': 'https://example.test'}).status_code, 403)
        self.assertEqual(self.client.post('/ur/api/state', json={}, headers={'Origin': 'https://evil.test', 'X-Un-Ratito': '1'}).status_code, 403)

    def test_login_rate_limit(self):
        for _ in range(8):
            self.client.post('/ur/login', data={'password': 'wrong'}, headers=self.headers)
        self.assertEqual(self.login().status_code, 429)

    def test_two_devices_merge_favourites_and_nested_preferences(self):
        other = self.app.test_client()
        self.login(); self.login(other)
        self.post('state', {'saved': {'add': [1, 2], 'remove': []}, 'set': {'audioSettings': {'speed': 'slow'}}})
        self.post('state', {'saved': {'add': [3], 'remove': [1]}, 'set': {'audioSettings': {'pause': 4}}}, other)
        state = self.client.get('/ur/api/state').json['state']
        self.assertEqual(state['saved'], [2, 3])
        self.assertEqual(state['audioSettings']['speed'], 'slow')
        self.assertEqual(state['audioSettings']['pause'], 4)
        self.assertEqual(state, other.get('/ur/api/state').json['state'])

    def test_folders_merge_by_id_and_deleted_folders_keep_phrases(self):
        other = self.app.test_client(); self.login(); self.login(other)
        first, second = 'folder-12345678', 'folder-abcdefgh'
        self.post('state', {'saved': {'add': [1, 2]}, 'set': {'savedFolders': {first: 'Casa'}, 'phraseFolders': {'1': first}}})
        self.post('state', {'set': {'savedFolders': {second: 'Trabajo'}, 'phraseFolders': {'2': second}}}, other)
        state = self.client.get('/ur/api/state').json['state']
        self.assertEqual(state['savedFolders'], {first: 'Casa', second: 'Trabajo'})
        self.post('state', {'set': {'phraseFolders': {'1': second}}})
        self.post('state', {'set': {'savedFolders': {first: None}}}, other)
        state = self.client.get('/ur/api/state').json['state']
        self.assertEqual(state['phraseFolders'], {'1': second, '2': second})
        self.post('state', {'set': {'phraseFolders': {'1': None}}})
        self.post('state', {'set': {'savedFolders': {second: None}}}, other)
        state = self.client.get('/ur/api/state').json['state']
        self.assertEqual(state['saved'], [1, 2])
        self.assertEqual(state['savedFolders'], {})
        self.assertEqual(state['phraseFolders'], {})

    def test_shared_notes_and_private_device_drafts(self):
        other = self.app.test_client(); self.login(); self.login(other)
        draft = {'title': 'Un café', 'text': 'Nos tomamos un café.', 'source': ''}
        self.assertTrue(self.post('shadowing', {'action': 'note-draft-save', 'draft': draft}).json['result'])
        self.assertIsNone(self.post('shadowing', {'action': 'note-draft-get'}, other).json['result'])
        note = self.post('shadowing', {'action': 'note-save', **draft}).json['result']
        read = self.post('shadowing', {'action': 'note-get', 'id': note['id']}, other).json['result']
        self.assertEqual(read['title'], draft['title'])

    def test_key_is_encrypted_and_never_returned(self):
        self.login()
        key = 'sk-ant-' + 'a' * 30
        response = self.post('shadowing', {'action': 'study-key', 'key': key, 'remember': True})
        self.assertEqual(response.json, {'result': {'configured': True}})
        self.assertNotIn(key.encode(), (self.path / 'assistant.enc').read_bytes())
        reopened = create_app(self.config).test_client()
        self.login(reopened)
        self.assertTrue(self.post('shadowing', {'action': 'study-status'}, reopened).json['result']['configured'])
        self.post('shadowing', {'action': 'study-forget'})
        self.assertFalse((self.path / 'assistant.enc').exists())

    def test_traversal_and_unavailable_resources_are_not_exposed(self):
        self.login()
        for path in ('/ur/../web_host.py', '/ur/%2e%2e/web_host.py', '/ur/.git/config', '/ur/api/secrets'):
            self.assertEqual(self.client.get(path).status_code, 404, path)
        self.assertEqual(self.client.get('/ur/sw.js').headers['Service-Worker-Allowed'], '/ur/')

    def test_mp3_fallback_and_range_requests(self):
        site = self.path / 'site'; site.mkdir(); (site / 'sample.mp3').write_bytes(b'0123456789')
        config = {**self.config, 'web_dir': str(site)}
        client = create_app(config).test_client(); self.login(client)
        response = client.get('/ur/sample.ogg', headers={'Range': 'bytes=2-5'})
        self.assertEqual(response.status_code, 206)
        self.assertEqual(response.data, b'2345')
        self.assertEqual(response.mimetype, 'audio/mpeg')
        self.assertEqual(response.headers['Content-Range'], 'bytes 2-5/10')

if __name__ == '__main__':
    unittest.main()
