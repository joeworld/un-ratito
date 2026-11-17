"""Micrófono local: grabación explícita, límite de 30 s y borrado al cerrar."""
import base64
import logging
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import gi
gi.require_version('Gst','1.0')
from gi.repository import GLib, Gst
from pronunciation import Recognizer


class Recorder:
    def __init__(self, notify):
        Gst.init(None)
        self.notify=notify
        self.recognizer=Recognizer()
        self.pool=ThreadPoolExecutor(max_workers=1,thread_name_prefix='ratito-voz')
        self.temporary=tempfile.TemporaryDirectory(prefix='un-ratito-grabacion-')
        self.pipeline=None
        self.bus=None
        self.bus_handler=None
        self.timer=None
        self.finalize_timer=None
        self.request=None
        self.serial=0
        self.finished=False
        self.inflight=set()

    def emit(self,stage,**kwargs):
        if self.request:
            self.notify({'type':'recording','request':self.request['request'],'id':self.request['id'],'stage':stage,**kwargs})

    def start(self,entry,request):
        self.cancel()
        self.serial+=1
        self.request={'id':entry['id'],'phrase':entry['phrase'],'request':request}
        self.path=Path(self.temporary.name)/f'toma-{self.serial}.wav'
        self.finished=False
        try:
            self.pipeline=Gst.parse_launch('autoaudiosrc ! audioconvert ! audioresample ! audio/x-raw,format=S16LE,rate=16000,channels=1 ! wavenc ! filesink location="'+str(self.path)+'"')
            self.bus=self.pipeline.get_bus()
            self.bus.add_signal_watch()
            self.bus_handler=self.bus.connect('message',self.on_message)
            if self.pipeline.set_state(Gst.State.PLAYING)==Gst.StateChangeReturn.FAILURE:
                raise RuntimeError('No se pudo iniciar la captura.')
            self.timer=GLib.timeout_add_seconds(30,self.stop)
            self.emit('recording')
        except Exception:
            self.emit('error',message='No se pudo abrir el micrófono. Comprueba la entrada de sonido y sus permisos.')
            self.cleanup_pipeline()

    def stop(self):
        self.remove_timer()
        if self.pipeline and not self.finished:
            self.finished=True
            self.emit('analysing')
            if self.pipeline.send_event(Gst.Event.new_eos()):
                self.finalize_timer=GLib.timeout_add_seconds(5,self.finish_failed)
            else:
                self.finish_failed()
        return False

    def finish_failed(self):
        self.finalize_timer=None
        self.emit('error',message='No se pudo finalizar la toma. Revisa el micrófono y vuelve a intentarlo.')
        self.cleanup_pipeline()
        return False

    def remove_timer(self):
        if self.timer:
            GLib.source_remove(self.timer)
            self.timer=None

    def cleanup_pipeline(self):
        self.remove_timer()
        if self.finalize_timer:
            GLib.source_remove(self.finalize_timer)
            self.finalize_timer=None
        if self.pipeline:
            self.pipeline.set_state(Gst.State.NULL)
            self.pipeline=None
        if self.bus:
            if self.bus_handler: self.bus.disconnect(self.bus_handler)
            self.bus.remove_signal_watch()
            self.bus=None
            self.bus_handler=None

    def on_message(self,_bus,message):
        if message.type==Gst.MessageType.ERROR:
            self.emit('error',message='La grabación se ha interrumpido. Revisa el micrófono y vuelve a intentarlo.')
            self.cleanup_pipeline()
        elif message.type==Gst.MessageType.EOS:
            self.cleanup_pipeline()
            serial=self.serial
            path=self.path
            request=dict(self.request)
            self.inflight.add(path)
            future=self.pool.submit(self.recognizer.analyze,path,request['phrase'])
            def complete(result):
                try:
                    analysis=result.result()
                    clip=base64.b64encode(path.read_bytes()).decode('ascii')
                    response={**analysis,'recording':'data:audio/wav;base64,'+clip}
                except Exception:
                    logging.getLogger(__name__).exception('Fallo del análisis local de voz')
                    response={'error':'Se ha producido un error al analizar el audio local. Vuelve a intentarlo.'}
                finally:
                    path.unlink(missing_ok=True)
                    self.inflight.discard(path)
                GLib.idle_add(self.deliver,serial,response)
            future.add_done_callback(complete)

    def deliver(self,serial,response):
        if serial==self.serial and self.request:
            if 'error' in response: self.emit('error',message=response['error'])
            else: self.emit('result',**response)
        return False

    def cancel(self):
        self.serial+=1
        self.cleanup_pipeline()
        self.request=None
        # Las tareas de análisis eliminan sus propias tomas cuando terminan.
        for path in Path(self.temporary.name).glob('*.wav'):
            if path not in self.inflight:
                path.unlink(missing_ok=True)

    def close(self):
        self.cancel()
        self.pool.shutdown(wait=True,cancel_futures=True)
        self.temporary.cleanup()
