import base64
import json
from pathlib import Path
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
import threading
from unittest.mock import patch

from shadowing import Library, ShadowError, MAX_PDF, UPLOAD_CHUNK
from test_shadowing import pdf_bytes


class LargeImportTest(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.library=Library(Path(self.temp.name))

    def test_uploads_multiple_chunks_validates_order_and_deduplicates(self):
        raw=pdf_bytes()+b'\n%'+b' '* (2*UPLOAD_CHUNK)
        token=self.library.upload_start('Largo.pdf',len(raw))['token']
        with self.assertRaises(ShadowError):self.library.upload_chunk(token,1,base64.b64encode(raw[:100]).decode())
        for offset in range(0,len(raw),UPLOAD_CHUNK):
            result=self.library.upload_chunk(token,offset,base64.b64encode(raw[offset:offset+UPLOAD_CHUNK]).decode())
        self.assertEqual(result['received'],len(raw))
        doc=self.library.upload_finish(token)
        self.assertEqual(doc['count'],2);self.assertFalse(list(Path(self.temp.name).glob('upload-*')))
        self.assertEqual(self.library.uploads,{})

    def test_100mb_limit_and_cancel_remove_only_staging(self):
        token=self.library.upload_start('Limite.pdf',MAX_PDF)['token']
        self.library.upload_chunk(token,0,base64.b64encode(pdf_bytes()).decode())
        with self.assertRaises(ShadowError):self.library.upload_finish(token)
        self.library.upload_cancel(token)
        self.assertFalse(list(Path(self.temp.name).glob('upload-*')))
        for size in [MAX_PDF+1,0,-1,'100']:
            with self.assertRaises(ShadowError):self.library.upload_start('Grande.pdf',size)

    def test_password_retry_does_not_upload_the_file_again(self):
        raw=pdf_bytes(password='secreto')
        token=self.library.upload_start('Privado.pdf',len(raw))['token']
        self.library.upload_chunk(token,0,base64.b64encode(raw).decode())
        with self.assertRaises(ShadowError) as error:self.library.upload_finish(token)
        self.assertEqual(error.exception.code,'password');self.assertIn(token,self.library.uploads)
        self.assertEqual(self.library.upload_finish(token,'secreto')['count'],2)
        self.assertNotIn(token,self.library.uploads)

    def test_cancellation_during_extraction_never_commits_a_document(self):
        ready=threading.Event();released=threading.Event()
        class Process:
            def __init__(self,*args,**kwargs):ready.set()
            def wait(self,timeout=None):released.wait(2);return -15
            def poll(self):return None if not released.is_set() else -15
            def terminate(self):released.set()
        raw=pdf_bytes();token=self.library.upload_start('Cancelado.pdf',len(raw))['token']
        self.library.upload_chunk(token,0,base64.b64encode(raw).decode())
        with patch('shadowing.subprocess.Popen',Process),ThreadPoolExecutor() as pool:
            result=pool.submit(self.library.upload_finish,token);self.assertTrue(ready.wait(2))
            self.library.upload_cancel(token)
            with self.assertRaises(ShadowError) as error:result.result(timeout=3)
            self.assertEqual(error.exception.code,'cancelled')
        self.assertEqual(self.library.list()['documents'],[])
        self.assertFalse(list(Path(self.temp.name).glob('upload-*')))

if __name__=='__main__':unittest.main()
