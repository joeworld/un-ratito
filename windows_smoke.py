"""Diagnóstico de instalación en CI, con estado aislado y sin abrir el micrófono."""
import json
import threading
import time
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
    const gap=new Audio(window.RatitoAudio.silence(2));
    await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error('pausa-timeout')),10000);
      gap.onloadedmetadata=()=>{clearTimeout(timer);resolve();};
      gap.onerror=()=>{clearTimeout(timer);reject(new Error('pausa-no-compatible'));};
      gap.load();
    });
    check(Math.abs(gap.duration-2)<.01,'pausas-de-audio');
    document.querySelector('#detail').close();
    document.querySelector('[data-action="toggle-view"]').click();
    check(document.documentElement.dataset.view==='expanded','vista-ampliada');
    document.querySelector('[data-action="start-daily"]').click();
    document.querySelector('#loop-toggle').click();
    check(document.querySelector('#loop-toggle').getAttribute('aria-label')==='Reanudar Solo audio','audio-pausa');
    const queueClick=index=>document.querySelector(`button[data-queue-index="${index}"]`).click();
    queueClick(4);
    check(document.querySelector('#audio-position').textContent==='Frase 5 de 5'&&document.querySelector('#loop-toggle').textContent==='Reanudar','elegir-frase-en-pausa');
    check(document.querySelector('[data-queue-index="4"]').getAttribute('aria-current')==='true','frase-elegida-marcada');
    document.querySelector('#loop-toggle').click();queueClick(2);
    check(document.querySelector('#audio-position').textContent==='Frase 3 de 5'&&document.querySelector('#loop-toggle').textContent==='Pausar','elegir-frase-reproduciendo');
    document.querySelector('#loop-toggle').click();queueClick(0);

    document.querySelector('#loop-next').click();
    check(document.querySelector('#audio-position').textContent==='Frase 2 de 5','audio-siguiente');
    const pause=document.querySelector('#loop-pause'),transition=document.querySelector('#loop-transition');
    pause.value='4';pause.dispatchEvent(new Event('input',{bubbles:true}));
    transition.value='8';transition.dispatchEvent(new Event('input',{bubbles:true}));
    document.querySelector('#loop-stop').click();
    check(document.querySelector('#loop-next').disabled,'audio-detenido');
    queueClick(3);
    check(document.querySelector('#audio-position').textContent==='Frase 4 de 5'&&document.querySelector('#loop-toggle').textContent==='Reanudar','elegir-frase-despues-de-detener');
    document.querySelector('#loop-stop').click();

    document.querySelector('[data-view="shadowing"]').click();
    for(let attempt=0;attempt<100&&(!document.querySelector('[data-shadow="import"]')||document.querySelector('[data-shadow="import"]').disabled);attempt++)await new Promise(resolve=>setTimeout(resolve,100));
    check(document.querySelectorAll('[data-story]').length===3,'tres-lecturas');
    check(!document.querySelector('[data-shadow="import"]').disabled,'importacion-disponible');
    document.querySelector('[data-story]').click();
    for(let attempt=0;attempt<100&&!document.querySelector('#shadow-mode');attempt++)await new Promise(resolve=>setTimeout(resolve,100));
    const mode=document.querySelector('#shadow-mode');
    check(!!mode,'abrir-lectura');
    mode.value='listen';mode.dispatchEvent(new Event('change',{bubbles:true}));
    check(document.querySelector('#shadow-position').textContent==='Párrafo 1 de 6','narracion-por-parrafos');
    const storyAudio=new Audio(window.RATITO_STORIES[0].narration[0].audio.natural);
    await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error('historia-audio-timeout')),10000);
      storyAudio.onloadedmetadata=()=>{clearTimeout(timer);resolve();};
      storyAudio.onerror=()=>{clearTimeout(timer);reject(new Error('historia-audio-no-compatible'));};
      storyAudio.load();
    });
    check(storyAudio.duration>0,'audio-de-historias');
    document.querySelector('[data-study-context]').click();
    check(document.querySelector('#study-help').open,'abrir-ayuda');
    document.querySelector('#study-close').click();
    document.querySelector('[data-view="dictionary"]').click();
    document.querySelector('#lexicon-search').value='sobremesa';
    document.querySelector('#lexicon-form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
    for(let attempt=0;attempt<100&&!document.querySelector('#lexicon-word');attempt++)await new Promise(resolve=>setTimeout(resolve,100));
    check(document.querySelector('#lexicon-word')?.textContent==='sobremesa','seccion-diccionario');
    document.querySelector('#lexicon-result [data-word-save]').click();
    check(!!document.querySelector('#lexicon-favorites [data-word-open="sobremesa"]'),'palabra-favorita');
    document.querySelector('[data-view="learn"]').click();
    for(let attempt=0;attempt<100&&!document.querySelector('#learn-key');attempt++)await new Promise(resolve=>setTimeout(resolve,100));
    check(!!document.querySelector('#learn-key'),'ayuda-sin-clave');
    document.querySelector('[data-view="audio"]').click();
    check(document.querySelector('#audio-position').textContent==='Frase 1 de 5','volver-a-diarias');
    document.querySelector('#loop-stop').click();
    document.querySelector('[data-view="settings"]').click();
    check(!!document.querySelector('#setting-count'),'abrir-ajustes');
    const setPreference=(id,value)=>{const field=document.querySelector(id);if(field.type==='checkbox')field.checked=value;else field.value=value;field.dispatchEvent(new Event('change',{bubbles:true}));};
    setPreference('#setting-count','12');setPreference('#setting-repetitions','2');
    setPreference('#setting-loop',false);setPreference('#setting-text','large');
    setPreference('#setting-count','31');
    check(document.querySelector('#setting-count').getAttribute('aria-invalid')==='true','limite-de-frases');
    setPreference('#setting-count','12');
    document.querySelector('[data-view="today"]').click();
    check(document.querySelectorAll('.daily-list [data-phrase]').length===12,'doce-frases');
    check(document.documentElement.dataset.textSize==='large','texto-grande');
    document.querySelector('[data-view="audio"]').click();
    check(document.querySelector('#audio-position').textContent==='Frase 1 de 12','audio-cantidad-configurable');
    check(document.querySelector('#audio-repetitions').textContent.includes('de 2'),'audio-repeticiones-configurables');
    document.querySelector('#loop-toggle').click();
    for(let index=0;index<12;index++)document.querySelector('#loop-next').click();
    check(document.querySelector('#audio-loop-status').textContent==='Has terminado la selección de hoy.','audio-sin-bucle');
    document.querySelector('#loop-stop').click();
    document.querySelector('[data-view="settings"]').click();
    check(document.querySelector('#setting-count').value==='12','volver-a-ajustes');
    document.querySelector('[data-view="saved"]').click();
    check(!document.querySelector('[data-action="start-saved"]'),'guardadas-vacias');
    document.querySelector('[data-view="today"]').click();
    const favorites=[...document.querySelectorAll('[data-phrase]')].slice(0,2).map(button=>button.dataset.phrase);
    for(const id of favorites){document.querySelector(`[data-phrase="${id}"]`).click();document.querySelector('#toggle-save').click();document.querySelector('#detail').close();}
    document.querySelector('[data-view="saved"]').click();
    document.querySelector('#search').value='sin coincidencias';document.querySelector('#search').dispatchEvent(new Event('input',{bubbles:true}));
    document.querySelector('[data-action="start-saved"]').click();
    check(document.querySelector('#audio-position').textContent==='Frase 1 de 2','audio-todas-las-guardadas');
    check(document.querySelector('#audio-repetitions').textContent.includes('de 2'),'guardadas-mismas-repeticiones');
    check(document.querySelector('.audio-side h2').textContent==='TUS FRASES GUARDADAS','origen-guardadas');
    queueClick(1);
    check(document.querySelector('#audio-position').textContent==='Frase 2 de 2','elegir-frase-guardada');
    const chosenPhrase=document.querySelector('#audio-phrase').textContent;
    document.querySelector('[data-action="audio-detail"]').click();
    check(document.querySelector('#detail-title').textContent===chosenPhrase,'entender-frase-elegida');
    document.querySelector('#detail').close();queueClick(0);

    document.querySelector('#loop-toggle').click();
    document.querySelector('[data-view="shadowing"]').click();
    document.querySelector('[data-shadow="shelf"]').click();document.querySelectorAll('[data-story]')[1].click();
    check(!document.querySelector('#audio-mini').hidden,'guardadas-al-abrir-lectura');
    document.querySelector('#audio-mini [data-loop="next"]').click();
    document.querySelector('[data-action="open-audio"]').click();
    check(document.querySelector('#audio-position').textContent==='Frase 2 de 2','guardadas-control-desde-shadowing');
    const savedPhrase=document.querySelector('#audio-phrase').textContent;
    document.querySelector('[data-view="settings"]').click();
    setPreference('#setting-count','1');setPreference('#setting-level','A1');
    document.querySelector('[data-action="open-audio"]').click();
    check(document.querySelector('#audio-position').textContent==='Frase 2 de 2'&&document.querySelector('#audio-phrase').textContent===savedPhrase,'guardadas-independientes-del-dia');
    document.querySelector('#loop-next').click();
    check(document.querySelector('#audio-loop-status').textContent==='Has escuchado todas tus frases guardadas.','guardadas-fin-del-ciclo');
    document.querySelector('#loop-toggle').click();
    check(document.querySelector('#audio-position').textContent==='Frase 1 de 2','guardadas-volver-a-escuchar');
    document.querySelector('[data-view="audio"]').click();
    check(document.querySelector('#audio-position').textContent==='Frase 1 de 1'&&document.querySelector('.audio-side h2').textContent==='LAS FRASES DE HOY','guardadas-volver-a-hoy');
    document.querySelector('#loop-stop').click();
    document.querySelector('[data-view="settings"]').click();setPreference('#setting-count','12');setPreference('#setting-level','');
    document.querySelector('[data-view="saved"]').click();document.querySelector('[data-action="start-saved"]').click();document.querySelector('#loop-toggle').click();
    for(let index=0;index<2;index++){document.querySelector('[data-action="audio-detail"]').click();document.querySelector('#toggle-save').click();document.querySelector('#detail').close();}
    check(!document.querySelector('#audio-phrase')&&document.querySelector('.empty h2').textContent==='Aún no hay frases guardadas.','guardadas-quitar-durante-escucha');
    document.querySelector('[data-view="settings"]').click();
    // Mis notas atraviesa el puente nativo, persiste y usa el mismo audio local.
    const until=async(selector)=>{for(let i=0;i<100;i++){const node=document.querySelector(selector);if(node)return node;await new Promise(resolve=>setTimeout(resolve,100));}throw new Error('No apareció '+selector);};
    const writeNote=(id,value)=>{const node=document.querySelector(id);node.value=value;node.dispatchEvent(new Event('input',{bubbles:true}));};
    document.querySelector('[data-view="notes"]').click();
    (await until('[data-note="new"]')).click();
    writeNote('#note-title','Una nota de prueba');writeNote('#note-text','Me viene de perlas.\n\nNos ponemos al día.');writeNote('#note-source','Una conversación');
    document.querySelector('[data-view="today"]').click();document.querySelector('[data-view="notes"]').click();
    check(document.querySelector('#note-text').value.includes('Nos ponemos al día.'),'notas-borrador-al-navegar');
    document.querySelector('#note-form').requestSubmit();
    await until('[data-note="edit"]');
    check(document.querySelectorAll('[data-note-part]').length===2,'notas-guardar-y-leer');
    document.querySelector('#loop-toggle').click();
    for(let i=0;i<150&&document.querySelector('#note-audio-status').textContent!=='Escuchando';i++)await new Promise(resolve=>setTimeout(resolve,100));
    check(document.querySelector('#note-audio-status').textContent==='Escuchando','notas-voz-local');
    document.querySelector('#loop-toggle').click();document.querySelector('[data-view="today"]').click();
    check(!document.querySelector('#audio-mini').hidden&&document.querySelector('.mini-title').textContent.includes('MIS NOTAS'),'notas-reproductor-compartido');
    document.querySelector('[data-action="open-audio"]').click();document.querySelector('[data-note="edit"]').click();
    writeNote('#note-text','Antes. Este frase. Después.');
    document.querySelector('#note-text').setSelectionRange(7,18);
    document.querySelector('[data-note="correct"]').click();await until('[data-note="correction-apply"]');
    check(document.querySelector('#note-text').value==='Antes. Este frase. Después.','notas-correccion-voluntaria');
    document.querySelector('[data-note="correction-apply"]').click();
    check(document.querySelector('#note-text').value==='Antes. Esta frase. Después.','notas-corregir-seleccion');
    document.querySelector('[data-note="correction-undo"]').click();
    check(document.querySelector('#note-text').value==='Antes. Este frase. Después.','notas-deshacer-correccion');
    writeNote('#note-text','Estaba a punto de salir.');document.querySelector('#note-form').requestSubmit();await until('[data-note="edit"]');
    check(document.querySelector('[data-note-part]').textContent==='Estaba a punto de salir.','notas-editar');
    document.querySelector('[data-note="remove"]').click();await until('[data-note="trash"]');document.querySelector('[data-note="trash"]').click();
    (await until('[data-note-restore]')).click();
    for(let i=0;i<100&&document.querySelector('[data-note-restore]');i++)await new Promise(resolve=>setTimeout(resolve,100));
    document.querySelector('[data-note="shelf"]').click();await until('[data-note-open]');
    writeNote('#notes-search','conversacion');
    check((await until('[data-note-open]')).textContent.includes('Estaba a punto de salir.'),'notas-recuperar');
    document.querySelector('[data-view="settings"]').click();
    setPreference('#family-setting-conjugations','1');setPreference('#family-setting-subjunctives','1');setPreference('#family-setting-person','vosotros');
    document.querySelector('[data-view="library"]').click();writeNote('#search','Hay que ponerse las pilas');
    document.querySelector('[data-phrase]').click();document.querySelector('[data-family-open]').click();
    check(document.querySelector('#family-summary').textContent==='1 conjugación · 1 frase con subjuntivo','familia-ajustes-compartidos');
    document.querySelector('[data-family-generate]').click();await until('[data-family-select]');
    check(document.querySelectorAll('[data-family-select]').length===2,'familia-generar-cantidades');
    check(!document.querySelector('[data-family-remove]'),'familia-revisar-antes-de-guardar');
    document.querySelector('[data-family-save]').click();await until('[data-family-remove]');
    check(document.querySelector('#saved-count').textContent==='2','familia-guardar');
    document.querySelector('[data-family-close]').click();document.querySelector('#toggle-save').click();document.querySelector('#detail').close();
    document.querySelector('[data-view="saved"]').click();
    check(document.querySelectorAll('[data-phrase]').length===3,'familia-guardadas-mezcladas');
    document.querySelector('[data-action="start-saved"]').click();queueClick(1);
    for(let i=0;i<150&&document.querySelector('#audio-loop-status').textContent!=='Escuchando';i++)await new Promise(resolve=>setTimeout(resolve,100));
    check(document.querySelector('#audio-loop-status').textContent==='Escuchando'&&document.querySelector('#audio-phrase').textContent==='Os pusisteis las pilas.','familia-voz-local-en-lista');
    document.querySelector('#loop-toggle').click();queueClick(2);
    check(document.querySelector('#loop-toggle').textContent==='Reanudar','familia-elegir-en-pausa');
    document.querySelector('[data-action="audio-detail"]').click();
    check(document.querySelector('.variant-origin').textContent.includes('Hay que ponerse las pilas.'),'familia-volver-al-origen');
    document.querySelector('#toggle-save').click();
    for(let i=0;i<100&&document.querySelector('#toggle-save').getAttribute('aria-pressed')==='true';i++)await new Promise(resolve=>setTimeout(resolve,50));
    check(document.querySelector('#toggle-save').getAttribute('aria-pressed')==='false','familia-quitar-guardada');
    document.querySelector('#detail').close();document.querySelector('#loop-stop').click();
    document.querySelector('[data-view="settings"]').click();
    // Exercise folders with a generated variant in the installed desktop window.
    document.querySelector('[data-view="saved"]').click();
    document.querySelector('[data-action="new-folder"]').click();
    document.querySelector('#folder-name').value='Repaso';document.querySelector('.folder-dialog form').requestSubmit();
    const folderButton=[...document.querySelectorAll('[data-saved-folder]')].find(b=>b.textContent.includes('Repaso'));
    check(!!folderButton,'carpeta-creada');const folderId=folderButton.dataset.savedFolder;
    const movedId=document.querySelector('[data-move-phrase^="variant-"]').dataset.movePhrase;
    document.querySelector(`[data-move-phrase="${movedId}"]`).click();
    document.querySelector(`[data-folder-pick="${folderId}"]`).click();
    await new Promise(resolve=>setTimeout(resolve,100));
    document.querySelector(`[data-saved-folder="${folderId}"]`).click();
    check(document.querySelectorAll('[data-phrase]').length===1,'carpeta-filtra-variante');
    document.querySelector('[data-solo-phrase]').click();
    check(document.querySelector('#audio-position').textContent==='Frase 1 de 1','carpeta-audio-individual');
    check(!document.querySelector('[data-queue-index]')&&document.querySelector('#audio-phrase').textContent==='Escucha. Repite. Hazla tuya.','carpeta-audio-sin-texto');
    document.querySelector('#loop-stop').click();document.querySelector('[data-view="saved"]').click();
    document.querySelector('[data-action="edit-folder"]').click();document.querySelector('[data-folder-delete]').click();
    check(document.querySelectorAll('[data-phrase]').length===2,'eliminar-carpeta-conserva-frases');
    document.querySelector('[data-view="settings"]').click();
    window.RatitoDesktop.send({type:'smoke-result',report:{ok:true,checks:report}});
  } catch(error) {
    window.chrome.webview.postMessage({bridge:'un-ratito',type:'smoke-result',report:{ok:false,error:String(error),checks:report,page:{url:location.href,ready:document.readyState,text:document.body?.innerText.slice(0,1200),scripts:[...document.scripts].map(s=>s.src)}}});
  }
})();
"""


def cleanup(temporary, report_path):
    """WebView2 puede soltar su caché después de que se cierre la ventana."""
    cache = (Path(temporary.name) / 'webview-cache').resolve()
    for attempt in range(6):
        try:
            temporary.cleanup()
            return True
        except OSError as error:
            # Solo toleramos bloqueos de Windows dentro de la caché aislada
            # de esta prueba. Otros errores de limpieza siguen siendo fallos.
            if (getattr(error, 'winerror', None) not in (5, 32, 33)
                    or not error.filename
                    or not Path(error.filename).resolve().is_relative_to(cache)):
                raise
            if attempt < 5:
                time.sleep(.1 * 2 ** attempt)
    # El runner es desechable. Conservamos el resultado real de la prueba,
    # incluido cualquier fallo, y dejamos constancia de la caché pendiente.
    report = Path(report_path)
    if report.is_file():
        result = json.loads(report.read_text(encoding='utf-8'))
        result['cleanup_warning'] = 'WebView2 sigue usando su caché temporal; se eliminará con el runner.'
        report.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
    return False


def attach(app, report_path):
    handle = app.handle
    path = Path(report_path)
    navigation = app.on_navigation
    navigations = []
    def on_navigation(sender, args):
        navigation(sender, args)
        navigations.append({'url': str(args.Uri), 'cancelled': args.Cancel})
    app.on_navigation = on_navigation
    def receive(message):
        if isinstance(message, dict) and message.get('bridge') == 'un-ratito' and message.get('type') == 'smoke-result':
            report = message['report']
            report['navigations'] = navigations
            if report.get('ok'):
                report['saved_state'] = app.store.path.is_file()
                saved = app.store.read()
                report['saved_preferences'] = saved['viewMode'] == 'expanded' and saved['audioSettings']['pause'] == 4 and saved['audioSettings']['transition'] == 8
                report['saved_words'] = saved['words'] == ['sobremesa']
                report['saved_families'] = saved['familySettings'] == {'conjugations': 1, 'subjunctives': 1, 'person': 'vosotros', 'autoSave': False}
                report['saved_settings'] = report['saved_families'] and saved['dailyCount'] == 12 and saved['dailyPlayback'] == {'repetitions': 2, 'loop': False} and saved['textSize'] == 'large'
                report['ok'] = report['saved_state'] and report['saved_preferences'] and report['saved_words'] and report['saved_settings']
            path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
            app.window.destroy()
        else:
            if (isinstance(message, dict) and message.get('type') == 'shadowing'
                    and message.get('action') == 'study-correct' and app.shadowing):
                # Solo en --smoke-test: comprobar el puente sin red ni saldo real.
                assistant = app.shadowing.library.assistant
                assistant.session_key = 'sk-ant-ci-placeholder'
                def correction(body):
                    text = json.loads(body['messages'][0]['content'])['text']
                    assert text == 'Este frase.'
                    return {'stop_reason': 'end_turn', 'content': [{'type': 'text', 'text':
                        json.dumps({'text': 'Esta frase.', 'changes': ['«Esta» concuerda con «frase».']})}]}
                assistant.transport = correction
            if (isinstance(message, dict) and message.get('type') == 'shadowing'
                    and message.get('action') == 'family-generate' and app.shadowing):
                assistant = app.shadowing.library.assistant
                assistant.session_key = 'sk-ant-ci-placeholder'
                def family(body):
                    settings = json.loads(body['messages'][0]['content'])['settings']
                    assert settings == {'conjugations': 1, 'subjunctives': 1, 'person': 'vosotros'}
                    rows = [{'phrase': text, 'kind': kind, 'form': form, 'meaning': 'Esforzarse.', 'usage': 'Al animar al equipo.', 'level': 'B1'} for text,kind,form in [
                        ('Os pusisteis las pilas.', 'conjugation', 'Vosotros · pretérito indefinido'),
                        ('Espero que os pongáis las pilas.', 'subjunctive', 'Vosotros · presente de subjuntivo')]]
                    return {'stop_reason': 'end_turn', 'content': [{'type': 'text', 'text': json.dumps({'variants': rows})}]}
                assistant.transport = family
            handle(message)
    app.handle = receive
    def loaded():
        app.window.run_js(SCRIPT)
    app.window.events.loaded += loaded
    def timeout():
        if not path.exists():
            path.write_text(json.dumps({'ok': False, 'error': 'La interfaz no terminó de arrancar.'}), encoding='utf-8')
            app.window.destroy()
    timer = threading.Timer(45, timeout)
    timer.daemon = True
    timer.start()
    return timer
