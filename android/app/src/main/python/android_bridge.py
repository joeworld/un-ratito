"""Android boundaries around the same local library used on the desktop."""
import base64, hashlib, io, json, os, threading, wave
from pathlib import Path
import shadowing
import study_assistant
from storage import StateStore, clean_state
from pronunciation import compare_transcript


class SecureStore:
    def __init__(self, native): self.native = native
    def get_password(self, service, account): return self.native.readSecret() or None
    def set_password(self, service, account, value): self.native.writeSecret(value)
    def delete_password(self, service, account): self.native.writeSecret('')


class AndroidAssistant(study_assistant.Assistant):
    def __init__(self, native):
        super().__init__()
        self.native = native

    def open_source(self, url):
        if not isinstance(url, str) or url not in self.sources or not url.startswith('https://'):
            raise study_assistant.StudyError('Vuelve a consultar la fuente antes de abrirla.')
        if not self.native.openSource(url):
            raise study_assistant.StudyError('No se ha podido abrir el enlace. Comprueba que tienes un navegador instalado.')
        return True


class AndroidLibrary(shadowing.Library):
    def __init__(self, directory, native):
        super().__init__(directory)
        self.native = native
        self.resources.android = True
        self.assistant = AndroidAssistant(native)

    def available(self): return {'word': True, 'pdf': True, 'voice': True}

    def extract_document(self, source, password='', upload=None):
        # Android cannot fork a desktop Python executable. Work stays off the UI
        # thread; the shared file, text and page limits still apply.
        if upload and upload['cancelled'].is_set(): raise shadowing.ShadowError('Importación cancelada.', 'cancelled')
        value = shadowing.extract_docx(source) if source.suffix == '.docx' else shadowing.extract_pdf(source, password)
        if upload and upload['cancelled'].is_set(): raise shadowing.ShadowError('Importación cancelada.', 'cancelled')
        return {'result': value}

    def _audio_text(self, identifier, text, speed, narrative, voice="davefx"):
        if voice not in ("davefx", "carlfm"): raise shadowing.ShadowError("Esta voz no está disponible.")
        if voice == "carlfm" and not self.resources.ready(voice): raise shadowing.ShadowError("Descarga primero esta voz en Ajustes.")
        digest = hashlib.sha256(('sherpa-'+voice+'-1.13.8|'+speed+'|'+text).encode()).hexdigest()
        destination = self.directory/'audio'/identifier/(digest+'.wav')
        destination.parent.mkdir(parents=True,exist_ok=True)
        if not destination.is_file():
            temporary = destination.with_suffix('.part.wav')
            try:
                if voice == 'davefx': self.native.synthesize(text, speed == 'slow', str(temporary), narrative)
                else: self.native.synthesize(text, speed == 'slow', str(temporary), narrative, voice)
                os.replace(temporary,destination)
            finally: temporary.unlink(missing_ok=True)
        os.utime(destination,None)
        total = 0
        for path in sorted((self.directory/'audio').glob('*/*.wav'),key=lambda p:p.stat().st_mtime,reverse=True):
            total += path.stat().st_size
            if total > shadowing.CACHE_LIMIT and path != destination: path.unlink(missing_ok=True)
        # Local appassets endpoint streams audio instead of copying it through JS.
        return 'https://appassets.androidplatform.net/audio/'+identifier+'/'+destination.name


class Backend:
    def __init__(self, directory, native):
        self.native = native
        self.store = StateStore(Path(directory)/'estado.json')
        self.state_lock = threading.Lock()
        study_assistant.secure_store = lambda: SecureStore(native)
        self.library = AndroidLibrary(Path(directory)/'shadowing',native)

    def handle(self, raw):
        message=json.loads(raw)
        kind=message.get('type')
        if kind=='initialize':
            with self.state_lock: state=self.store.read()
            return json.dumps({'type':'ready','state':state,'warning':self.store.warning,'capabilities':{'pin':False,'recording':True,'android':True}})
        if kind=='state':
            with self.state_lock:
                try: self.store.write(clean_state(message.get('state')));success=True
                except OSError: success=False
            return json.dumps({'type':'saved','success':success})
        if kind=='shadowing':
            response={'type':'shadowing','request':message.get('request')}
            try: response['result']=self.library.dispatch(message)
            except (shadowing.ShadowError,study_assistant.StudyError) as error: response.update(error=str(error),code=getattr(error,'code','study'))
            except Exception: response.update(error='No se ha podido completar. Inténtalo de nuevo.',code='unavailable')
            return json.dumps(response,ensure_ascii=False)
        return '{}'

    def resolve(self, raw):
        item=json.loads(raw);source=item['source'];entry=item['entry'];speed=item['speed']
        if item.get('voice', 'davefx') != 'davefx': return self.library.preview_audio(entry['phrase'], speed, item['voice'])
        if source.get('kind')=='preview': return self.library.preview_audio(entry['phrase'],speed)
        if source.get('id'):
            return self.library.audio(source['id'],entry['id'],speed,entry.get('end'))
        if entry.get('variant'):
            return self.library.dispatch({'action':'family-audio','id':entry['id'],'speed':speed})
        raise shadowing.ShadowError('No se ha encontrado el audio.')

    def progress(self, identifier, index, offset, complete):
        self.library.save({'id':identifier,'position':{'index':index,'offset':offset,'complete':complete}})

    def comparison(self, phrase, transcript, pcm):
        data=bytes(n & 255 for n in pcm)
        with io.BytesIO() as stream:
            with wave.open(stream,'wb') as wav:
                wav.setparams((1,2,16000,0,'NONE','not compressed'));wav.writeframes(data)
            recording=base64.b64encode(stream.getvalue()).decode()
        return json.dumps({'transcript':transcript,'comparison':compare_transcript(phrase,transcript),'duration':round(len(data)/32000,1),'recording':'data:audio/wav;base64,'+recording})
