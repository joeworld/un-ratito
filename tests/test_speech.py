import io
import unittest
import wave
from types import SimpleNamespace
import numpy as np
from speech import narration_groups,synthesize,MAX_NARRATION

class NarrativeTest(unittest.TestCase):
    def test_groups_keep_every_sentence_and_bound_long_paragraphs(self):
        segments=[{'text':'Una frase de muestra. '*10,'paragraph':i//10} for i in range(25)]
        groups=narration_groups(segments)
        self.assertEqual(' '.join(group['phrase'] for group in groups),' '.join(s['text'] for s in segments))
        self.assertTrue(all(len(group['phrase'])<=MAX_NARRATION for group in groups))
        self.assertEqual([i for g in groups for i in range(g['id'],g['end'])],list(range(25)))
        self.assertTrue(all(len({s['paragraph'] for s in segments[g['id']:g['end']]})==1 for g in groups))

    def test_narration_synthesizes_one_continuous_phoneme_sequence(self):
        calls=[]
        class Voice:
            config=SimpleNamespace(sample_rate=22050)
            def phonemize(self,text):return [['h','o','l','a','.'],['a','d','i','o','s','.']]
            def phonemes_to_ids(self,phonemes):calls.append(phonemes);return list(range(len(phonemes)))
            def phoneme_ids_to_audio(self,ids,config):return np.ones(22050,dtype=np.float32)*.5
        buffer=io.BytesIO()
        with wave.open(buffer,'wb') as stream:synthesize(Voice(),'Hola. Adiós.',stream,narration=True)
        self.assertEqual(len(calls),1);self.assertIn(' ',calls[0])
        with wave.open(io.BytesIO(buffer.getvalue())) as result:
            self.assertEqual(result.getnframes(),22050);self.assertEqual(result.getnchannels(),1)

if __name__=='__main__':unittest.main()
