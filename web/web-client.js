/* Hosted adapter: the shared screens and audio player also run in the native apps. */
(() => {
  'use strict';
  if(!window.RatitoWebConfig)return;
  for(const [rel,href] of [['manifest','manifest.webmanifest'],['apple-touch-icon','apple-touch-icon.png']]){const link=document.createElement('link');link.rel=rel;link.href=href;document.head.append(link);}
  const PREFIX='/ur/',STORE='ur-web-state',PENDING='ur-web-pending',API_CACHE='ur-api-v1';
  const clone=value=>JSON.parse(JSON.stringify(value));
  const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}};
  let state=read(STORE,{}),pending=read(PENDING,[]),flushing=null;
  const status=text=>{const target=document.querySelector('#web-sync-status');if(target)target.textContent=text;};
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  function patch(before,after){
    const change={set:{}};
    for(const [key,value] of Object.entries(after)){
      if(['saved','learned','words'].includes(key)){
        const previous=before[key]||[];
        change[key]={add:value.filter(v=>!previous.includes(v)),remove:previous.filter(v=>!value.includes(v))};
      }else if(['savedFolders','phraseFolders'].includes(key)){
        const previous=before[key]||{},next=value||{},delta={};
        for(const id of new Set([...Object.keys(previous),...Object.keys(next)]))if(!same(previous[id],next[id]))delta[id]=next[id]??null;
        if(Object.keys(delta).length)change.set[key]=delta;
      }else if(!same(before[key],value)){
        change.set[key]=value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.entries(value).filter(([k,v])=>!same(before[key]?.[k],v))):value;
      }
    }
    return change;
  }
  function apply(value,change){
    value=clone(value);
    for(const [key,v] of Object.entries(change.set||{}))value[key]=v&&typeof v==='object'&&!Array.isArray(v)?{...value[key],...v}:v;
    for(const key of ['savedFolders','phraseFolders'])if(value[key])for(const [id,item] of Object.entries(value[key]))if(item===null)delete value[key][id];
    for(const key of ['saved','learned','words'])if(change[key])value[key]=[...new Set([...(value[key]||[]).filter(v=>!change[key].remove.includes(v)),...change[key].add])];
    return value;
  }
  function persist(){localStorage.setItem(STORE,JSON.stringify(state));localStorage.setItem(PENDING,JSON.stringify(pending));}
  async function api(path,body){
    const response=await fetch(PREFIX+'api/'+path,{signal:AbortSignal.timeout(path==='state'?12000:240000),method:body===undefined?'GET':'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Un-Ratito':'1'},body:body===undefined?undefined:JSON.stringify(body)});
    if(response.status===401){await clearPrivateData();location.replace(PREFIX+'login');throw new Error('Vuelve a entrar para continuar.');}
    const result=await response.json();
    if(!response.ok||result.error)throw Object.assign(new Error(result.error||'No se pudo conectar. Vuelve a intentarlo.'),{code:result.code||'server'});
    return result;
  }
  async function sync(){
    if(flushing)return flushing;
    flushing=(async()=>{
      let succeeded=false;
      try{
        while(pending.length){
          const result=await api('state',pending[0]);pending.shift();
          state=pending.reduce(apply,result.state);persist();
        }
        const result=await api('state');state=pending.reduce(apply,result.state);persist();
        window.RatitoWeb.onState?.(clone(state));status('Tu biblioteca está al día.');window.nativeSaveResult?.(true);succeeded=true;
      }catch(error){status(navigator.onLine?'No se ha podido sincronizar. Tus cambios siguen en este dispositivo.':'Sin conexión · tus cambios se sincronizarán al volver.');window.nativeSaveResult?.(true);}
      finally{flushing=null;if(succeeded&&pending.length)queueMicrotask(sync);}
    })();return flushing;
  }
  async function cacheKey(action,values){
    if(action==='notes-list')values={query:values.query||'',page:values.page||1,trash:values.trash===true};
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify({action,...values})));
    return PREFIX+'offline-data/'+action+'/'+Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
  }
  async function cacheResult(action,values,result){
    if(!('caches' in window))return;
    try{
      const key=await cacheKey(action,values),cache=await caches.open(API_CACHE);
      await cache.put(key,new Response(JSON.stringify(result),{headers:{'Content-Type':'application/json'}}));
      const keys=await cache.keys();while(keys.length>100)await cache.delete(keys.shift());
    }catch{/* Storage quota must not interrupt learning. */}
  }
  async function refreshCachedLibrary(action,values,result){
    const value=result.result;
    if(action==='note-draft-save')await cacheResult('note-draft-get',{slot:values.slot},{result:values.draft});
    if(['note-save','note-trash','note-restore'].includes(action)){
      if(value?.id)await cacheResult('note-get',{id:value.id},result);
      await cacheResult('notes-list',{},await api('shadowing',{action:'notes-list'}));
    }
    if(['upload-finish','import','edit','study-organize','study-restore','delete'].includes(action)){
      if(value?.id)await cacheResult('get',{id:value.id},result);
      await cacheResult('list',{},await api('shadowing',{action:'list'}));
    }
    if(action==='delete'||action==='note-trash'){
      const cache=await caches.open(API_CACHE);await cache.delete(await cacheKey(action==='delete'?'get':'note-get',{id:values.id}));
    }
  }
  async function request(action,values={}){
    const readable=['list','get','notes-list','note-get','note-draft-get','family-list','audio','preview-audio','voice-audio'].includes(action);
    const key=readable?await cacheKey(action,values):null;
    try{
      const result=await api('shadowing',{action,...values});
      if(key)await cacheResult(action,values,result);
      // Successful writes update the offline shelf and document, not just the open screen.
      if(!readable)try{await refreshCachedLibrary(action,values,result);}catch{/* The original write succeeded. */}
      return result.result;
    }catch(error){
      // A server rejection must never resurrect deleted or unauthorised content.
      if((error instanceof TypeError||error.name==='TimeoutError')&&key&&'caches' in window){const cached=await caches.match(key);if(cached)return (await cached.json()).result;}
      if(error instanceof TypeError||error.name==='TimeoutError')throw new Error('Necesitas conexión para esta acción. Las frases y audios descargados siguen disponibles.');
      throw error;
    }
  }
  async function clearPrivateData(){
    if('caches' in window)for(const key of await caches.keys())if(key.startsWith('ur-'))await caches.delete(key);
    for(const key of [STORE,PENDING,'ur-web-download'])localStorage.removeItem(key);
    if('serviceWorker' in navigator)for(const registration of await navigator.serviceWorker.getRegistrations())if(new URL(registration.scope).pathname===PREFIX)await registration.unregister();
  }
  let recording=null,recordURL=null;
  function record(message){
    if(!message.type.startsWith('record-'))return false;
    const notify=(stage,values={})=>window.onNativeMessage?.({...message,type:'recording',stage,...values});
    if(message.type==='record-cancel'){
      if(recording){recording.cancelled=true;clearTimeout(recording.timer);recording.stream?.getTracks().forEach(t=>t.stop());if(recording.recorder?.state==='recording')recording.recorder.stop();recording=null;}
      if(recordURL){URL.revokeObjectURL(recordURL);recordURL=null;}return true;
    }
    if(message.type==='record-stop'){if(recording?.recorder?.state==='recording')recording.recorder.stop();return true;}
    const session={cancelled:false};recording=session;
    (async()=>{
      try{
        const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}});session.stream=stream;
        if(session.cancelled){stream.getTracks().forEach(t=>t.stop());return;}
        const type=['audio/mp4','audio/webm;codecs=opus','audio/webm'].find(t=>MediaRecorder.isTypeSupported(t));
        const recorder=new MediaRecorder(stream,type?{mimeType:type}:{});session.recorder=recorder;const chunks=[];
        recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
        recorder.onstop=async()=>{
          clearTimeout(session.timer);stream.getTracks().forEach(t=>t.stop());if(session.cancelled)return;
          notify('analysing');
          try{
            const blob=new Blob(chunks,{type:recorder.mimeType});const form=new FormData();form.append('audio',blob,'recording');form.append('phrase',message.phrase);
            const response=await fetch(PREFIX+'api/recording',{method:'POST',headers:{'X-Un-Ratito':'1'},body:form});const result=await response.json();
            if(!response.ok)throw new Error(result.error||'No se pudo comparar la grabación.');
            if(session.cancelled)return;
            recordURL=URL.createObjectURL(blob);notify('result',{...result,recording:recordURL});
          }catch(error){if(!session.cancelled)notify('error',{message:error.message});}
        };
        recorder.start();notify('recording');session.timer=setTimeout(()=>{if(recorder.state==='recording')recorder.stop();},30000);
      }catch{if(!session.cancelled)notify('error',{message:'No se pudo abrir el micrófono. Permite su uso en los ajustes de este sitio.'});}
    })();return true;
  }
  function primeAudio(audio){
    // Start the same media element during the user's tap, before awaiting speech.
    // Safari applies its gesture permission to each element, not to the whole page.
    if(navigator.userActivation?.isActive===false)return false;
    audio.src=window.RatitoAudio.silence(.25);audio.loop=true;
    Promise.resolve(audio.play()).catch(()=>{});return true;
  }
  function refreshLibrary(){document.dispatchEvent(new Event('ratito-web-refresh'));}
  function settings(){return `<section class="settings-group web-settings"><h2>Tu biblioteca, contigo</h2><p>Notas, documentos, frases guardadas y ajustes se comparten entre tus dispositivos.</p><p id="web-sync-status" class="tiny-note" role="status">${navigator.onLine?'Tu biblioteca está al día.':'Sin conexión · disponible lo que ya has descargado.'}</p><button class="settings-link" data-web="sync">Sincronizar ahora <span aria-hidden="true">↻</span></button><h3>También sin conexión</h3><p class="tiny-note">Descarga las frases, sus audios y el diccionario (unos 110 MB). Las notas y lecturas consultadas se conservan en este dispositivo; sus audios, después de escucharlos. Importar, editar y usar la ayuda requieren conexión.</p><button class="settings-link" data-web="download">Descargar para este dispositivo <span aria-hidden="true">↓</span></button><p id="web-download-status" class="tiny-note" role="status"></p><h3>En tu pantalla de inicio</h3><p class="tiny-note">En iPhone o iPad: abre esta página en Safari, pulsa Compartir y elige «Añadir a la pantalla de inicio». En Android, elige «Instalar aplicación» en el menú del navegador.</p><button class="settings-link" data-web="logout">Cerrar sesión en este dispositivo <span aria-hidden="true">↗</span></button></section>`;}
  async function download(button){
    button.disabled=true;const label=document.querySelector('#web-download-status');
    try{
      const response=await fetch(PREFIX+'offline-assets.json');if(!response.ok)throw new Error();const files=await response.json();const cache=await caches.open('ur-media-v1');
      for(let i=0;i<files.length;i++){
        const url=PREFIX+files[i];if(!await cache.match(url)){const file=await fetch(url);if(!file.ok||file.redirected)throw new Error();await cache.put(url,file);}
        if(label)label.textContent=`Descargando ${i+1} de ${files.length} archivos…`;
      }
      if(label)label.textContent='Todo listo para estudiar sin conexión en este dispositivo.';
    }catch{if(label)label.textContent='La descarga no ha terminado. Comprueba la conexión y el espacio disponible; puedes reanudarla aquí.';}
    finally{button.disabled=false;}
  }
  document.addEventListener('click',async event=>{
    const button=event.target.closest('[data-web]');if(!button)return;
    if(button.dataset.web==='sync'){await sync();refreshLibrary();}
    if(button.dataset.web==='download')await download(button);
    if(button.dataset.web==='logout'){
      button.disabled=true;
      try{await api('logout',{});await clearPrivateData();location.replace(PREFIX+'login');}
      catch{button.disabled=false;status('Conéctate a internet para cerrar la sesión de forma segura.');}
    }
  });
  window.RatitoWeb={get state(){return clone(state);},request,record,settings,primeAudio,save(value){
      const change=patch(state,value),changed=Object.keys(change.set).length||['saved','learned','words'].some(key=>change[key]?.add.length||change[key]?.remove.length);
      if(changed)pending.push(change);state=clone(value);
      try{persist();window.nativeSaveResult?.(true);}catch{window.nativeSaveResult?.(false);}
      if(pending.length)sync();
    },ready:null};
  window.RatitoWeb.ready=(async()=>{
    await sync();
    if(!Object.keys(state).length)throw new Error('Conéctate a internet para abrir tu biblioteca por primera vez.');
    if('serviceWorker' in navigator)navigator.serviceWorker.register(PREFIX+'sw.js',{scope:PREFIX}).catch(()=>{});
  })();
  window.addEventListener('online',async()=>{await sync();refreshLibrary();});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')sync().then(refreshLibrary);});
})();
