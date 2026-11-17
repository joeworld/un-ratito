"""Diagnóstico de instalación en CI, con estado aislado y sin abrir el micrófono."""
import json
import threading
from pathlib import Path

SCRIPT = r"""
(async () => {
  const report={};
  const check=(ok,what)=>{if(!ok)throw new Error(what);report[what]=true;};
  try {
    await window.RatitoDesktop.ready;
    await new Promise(resolve=>setTimeout(resolve,150));
    check(window.NATIVE_CAPABILITIES.recording,'modelo-disponible');
    check(document.querySelectorAll('.daily-list [data-phrase]').length===5,'cinco-frases');
    check(!document.querySelector('#desktop-tools').hidden,'chincheta');
    const dictionary=await window.RatitoDictionary.lookup('viviendas');
    check(dictionary.entries.some(e=>e.word==='vivienda'),'diccionario-local');
    document.querySelector('[data-phrase]').click();
    check(document.querySelector('#detail').open,'abrir-frase');
    check(document.querySelector('#phrase-english').hidden,'ingles-oculto');
    document.querySelector('#reveal-english').click();
    check(!document.querySelector('#phrase-english').hidden,'ingles-voluntario');
    const audio=new Audio('audio/1-natural.ogg');
    await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error('audio-timeout')),10000);
      audio.onloadedmetadata=()=>{clearTimeout(timer);resolve();};
      audio.onerror=()=>{clearTimeout(timer);reject(new Error('audio-no-compatible'));};
      audio.load();
    });
    check(audio.duration>0,'audio-ogg');
    window.RatitoDesktop.send({type:'smoke-result',report:{ok:true,checks:report}});
  } catch(error) {
    window.chrome.webview.postMessage({bridge:'un-ratito',type:'smoke-result',report:{ok:false,error:String(error),checks:report}});
  }
})();
"""


def attach(app, report_path):
    handle = app.handle
    path = Path(report_path)
    def receive(message):
        if isinstance(message, dict) and message.get('bridge') == 'un-ratito' and message.get('type') == 'smoke-result':
            report = message['report']
            if report.get('ok'):
                report['saved_state'] = app.store.path.is_file()
                report['ok'] = report['saved_state']
            path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
            app.window.destroy()
        else:
            handle(message)
    app.handle = receive
    app.window.events.loaded += lambda: app.window.run_js(SCRIPT)
    def timeout():
        if not path.exists():
            path.write_text(json.dumps({'ok': False, 'error': 'La interfaz no terminó de arrancar.'}), encoding='utf-8')
            app.window.destroy()
    timer = threading.Timer(45, timeout)
    timer.daemon = True
    timer.start()
    return timer
