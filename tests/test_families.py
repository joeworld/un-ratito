import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from families import Families, options
from shadowing import Library, ShadowError
from storage import clean_state
from study_assistant import StudyError


def proposals():
    return [{'phrase': text, 'kind': kind, 'form': form, 'meaning': 'Hacer un esfuerzo para empezar.', 'usage': 'Cuando necesitas actuar.', 'level': 'B1'} for text,kind,form in [
        ('Tengo que ponerme las pilas.','conjugation','Yo · presente de indicativo'),
        ('Tenemos que ponernos las pilas.','conjugation','Nosotros · presente de indicativo'),
        ('Ojalá se ponga las pilas.','subjunctive','Él/ella · presente de subjuntivo'),
        ('Espero que os pongáis las pilas.','subjunctive','Vosotros · presente de subjuntivo')]]


class FamilyTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.library=Library(Path(self.temp.name));self.store=Families(self.library)
        self.library.assistant.session_key='sk-ant-test-placeholder'
        self.calls=[]
        self.result=proposals()
        def transport(body):
            self.calls.append(body)
            return {'stop_reason':'end_turn','content':[{'type':'text','text':json.dumps({'variants':self.result})}]}
        self.library.assistant.transport=transport
        catalog=json.loads(Path('catalogo.json').read_text(encoding='utf-8'))
        self.parent=next(e['id'] for e in catalog['entries'] if e['phrase']=='Hay que ponerse las pilas.')
        self.message={'action':'family-generate','parent':self.parent,'settings':{'conjugations':2,'subjunctives':2,'person':'varied'}}

    def create(self, **kwargs):
        return self.library.dispatch({**self.message,**kwargs})

    def test_manual_selection_deduplication_and_restart_offline(self):
        result=self.create();rows=result['entries'];self.assertEqual(len(rows),4)
        self.assertTrue(all(not r['saved'] for r in rows))
        ids=result['generated'][:2]
        self.library.dispatch({'action':'family-save','ids':ids,'saved':True})
        again=self.create();self.assertEqual(again['generated'],result['generated']);self.assertEqual(len(again['entries']),4)
        self.assertEqual(sum(r['saved'] for r in again['entries']),2)
        with patch('study_assistant.Assistant.call') as call:
            restarted=Library(Path(self.temp.name))
            rows=restarted.dispatch({'action':'family-list'})
            restarted.dispatch({'action':'family-save','ids':ids,'saved':False})
            with patch.object(restarted,'_audio_text',return_value='local-wave') as voice:
                self.assertEqual(restarted.dispatch({'action':'family-audio','id':ids[0],'speed':'slow'}),'local-wave')
                voice.assert_called_once_with(ids[0],rows[0]['phrase'],'slow',narrative=False)
            call.assert_not_called()
        payload=json.loads(self.calls[0]['messages'][0]['content'])
        self.assertEqual(set(payload),{'expression','meaning','settings','existing'})
        self.assertNotIn('tools',self.calls[0])

    def test_auto_save_and_existing_resave(self):
        result=self.create(autoSave=True);self.assertTrue(all(r['saved'] for r in result['entries']))
        self.library.dispatch({'action':'family-save','ids':result['generated'],'saved':False})
        self.assertTrue(all(r['saved'] for r in self.create(autoSave=True)['entries']))

    def test_invalid_settings_never_call_ai(self):
        for key,value in [('conjugations',True),('conjugations',6),('subjunctives',-1),('person','bad')]:
            with self.assertRaises(ShadowError):self.create(settings={**self.message['settings'],key:value})
        with self.assertRaises(ShadowError):self.create(settings={'conjugations':0,'subjunctives':0,'person':'yo'})
        for parent in [True,'1',0,1101]:
            with self.assertRaises(ShadowError):self.create(parent=parent)
        self.assertEqual(self.calls,[])

    def test_invalid_response_never_changes_file(self):
        self.create();before=self.store.path.read_bytes()
        cases=[None,[],proposals()[:3],proposals()+proposals()[:1]]
        for field,value in [('kind','other'),('phrase',''),('phrase','x\x00'),('level','C3'),('form',5)]:
            rows=proposals();rows[0][field]=value;cases.append(rows)
        rows=proposals();rows[1]['phrase']=rows[0]['phrase'];cases.append(rows)
        rows=proposals();rows[0]['kind']='subjunctive';cases.append(rows)
        for rows in cases:
            self.result=rows
            with self.assertRaises(ShadowError):self.create()
            self.assertEqual(self.store.path.read_bytes(),before)

    def test_read_failure_and_atomic_favourite_validation(self):
        rows=self.create()['entries'];before=self.store.path.read_bytes()
        with self.assertRaises(ShadowError):self.store.save({'ids':[rows[0]['id'],'missing'],'saved':True})
        self.assertEqual(self.store.path.read_bytes(),before)
        self.store.path.write_text('broken')
        with self.assertRaises(ShadowError):self.create()
        self.assertEqual(self.store.path.read_text(),'broken')

    def test_generation_merges_changes_made_during_request(self):
        result=self.create();ids=result['generated'];old_transport=self.library.assistant.transport
        def transport(body):
            self.store.save({'ids':[ids[0]],'saved':True})
            return old_transport(body)
        self.library.assistant.transport=transport
        self.assertTrue(self.create()['entries'][0]['saved'])

    def test_settings_survive_state_roundtrip(self):
        values={'conjugations':0,'subjunctives':5,'person':'vosotros','autoSave':True}
        self.assertEqual(clean_state({'familySettings':values})['familySettings'],values)
        self.assertEqual(clean_state({'familySettings':{'conjugations':True,'subjunctives':99,'person':'other','autoSave':'yes'}})['familySettings'],{'conjugations':2,'subjunctives':5,'person':'varied','autoSave':False})


if __name__=='__main__':unittest.main()
