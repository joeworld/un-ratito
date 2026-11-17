import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from pronunciation import compare_transcript, decode_vosk_result

class PronunciationTest(unittest.TestCase):
    def test_recognized_words_do_not_claim_accent_quality(self):
        result=compare_transcript('¡Qué día más bueno!','que día mas bueno')
        self.assertTrue(result['exact'])
        self.assertEqual(result['matched'],4)
        self.assertNotIn('perfect',result['message'])

    def test_silence_and_partial_words(self):
        self.assertEqual(compare_transcript('Me viene bien','')['matched'],0)
        result=compare_transcript('Me viene bien','me bien')
        self.assertEqual(result['matched'],2)
        self.assertFalse(result['words'][1]['matched'])
        self.assertIn('error al reconocer la grabación',result['message'])

    def test_added_words_repetition_and_enye(self):
        self.assertFalse(compare_transcript('Me viene bien','me viene muy bien')['exact'])
        self.assertEqual(compare_transcript('No no no','no')['matched'],1)
        self.assertFalse(compare_transcript('año','ano')['exact'])


class VoskProtocolTest(unittest.TestCase):
    def test_spanish_decimal_fields_and_spoken_commas(self):
        payload = '{"result":[{"conf":1,000000,"start":0,150000,"end":0,750000,"word":"favor"}],"text":"por favor, cuesta 1,50"}'
        result=decode_vosk_result(payload)
        self.assertEqual(result['result'][0],{'conf':1.0,'start':0.15,'end':0.75,'word':'favor'})
        self.assertEqual(result['text'],'por favor, cuesta 1,50')

    def test_standard_json_and_other_errors(self):
        import json
        payload='{"result":[{"conf":0.9,"start":0.1,"end":0.75}],"text":"por favor"}'
        self.assertEqual(decode_vosk_result(payload),json.loads(payload))
        with self.assertRaises(json.JSONDecodeError):
            decode_vosk_result('{not json}')
