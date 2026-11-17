import http.client
import json
import tempfile
import threading
import unittest
from pathlib import Path
from http.server import ThreadingHTTPServer
from serve import Handler
from shadowing import Library


class ServerTest(unittest.TestCase):
    def test_local_api_rejects_cross_origin_and_missing_header(self):
        class QuietHandler(Handler):
            def log_message(self,*args):pass
        with tempfile.TemporaryDirectory() as directory:
            server=ThreadingHTTPServer(('127.0.0.1',0),QuietHandler)
            server.library=Library(Path(directory))
            thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
            try:
                for headers,status in [({},403),({'X-Un-Ratito':'1','Origin':'https://outside.example'},403),({'X-Un-Ratito':'1','Sec-Fetch-Site':'cross-site'},403),({'X-Un-Ratito':'1'},200)]:
                    connection=http.client.HTTPConnection('127.0.0.1',server.server_port)
                    connection.request('POST','/api/shadowing',json.dumps({'action':'list'}),headers)
                    response=connection.getresponse();self.assertEqual(response.status,status)
                    body=response.read()
                    if status==200:self.assertEqual(json.loads(body)['result']['documents'],[])
                    connection.close()
            finally:server.shutdown();server.server_close();thread.join()

if __name__=='__main__':unittest.main()
