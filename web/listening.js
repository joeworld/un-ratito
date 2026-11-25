/* Optional voice and weather. A single controller follows the existing player. */
(() => {
  'use strict';
  const BASE=location.pathname.startsWith('/ur/')?new URL('/ur/resources/',location.href).href:'https://playground.opsbrain.io/ur/resources/',CACHE='ur-ambience-v1';
  const sounds={rain:['Lluvia','ee6a2a1ea6ddb2970922e3399ce234c60f784cc644c1f6692e83d97c6a27419e'],drizzle:['Llovizna','78908cac876a338041b7c3db52081151e331ba76f082b11587c5c04284cc9071'],storm:['Tormenta suave','8e1607deec8d48e9affffc987b1d56610ae9d77a8547495d5ad366caffe493df'],hail:['Granizo suave','0d7725798d12bad1747ec384108b7d744a52f0a7cd8edcc8d00a7dffedf9f17d']};
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let controller=null,availability={},feedback='',poll=null;
  const url=id=>BASE+'ambience/'+id+'.wav';
  const mb=n=>(n/1e6).toLocaleString('es',{maximumFractionDigits:1})+' MB';
  function controls(state){
    const s=state.listening;
    return `<div class="settings-fields ambience-controls"><label>Ambiente<select data-listening="ambience"><option value="none">Sin fondo</option>${Object.entries(sounds).map(([id,[name]])=>`<option value="${id}" ${s.ambience===id?'selected':''} ${availability[id]?.installed?'':'disabled'}>${name}${availability[id]?.installed?'':' · descargar'}</option>`).join('')}</select></label><label>Apagar después de<select data-listening="sleepMinutes">${[0,15,30,60,90,120].map(n=>`<option value="${n}" ${s.sleepMinutes===n?'selected':''}>${n?n+' minutos':'Sin temporizador'}</option>`).join('')}</select></label><label>Voz <output data-volume="voiceVolume">${s.voiceVolume}%</output><input aria-label="Volumen de la voz" data-listening="voiceVolume" type="range" min="0" max="100" value="${s.voiceVolume}"></label><label>Fondo <output data-volume="ambienceVolume">${s.ambienceVolume}%</output><input aria-label="Volumen del fondo" data-listening="ambienceVolume" type="range" min="0" max="100" value="${s.ambienceVolume}"></label></div>`;
  }
  function row(id,name,size){
    const a=availability[id]||{},progress=a.downloading?Math.min(99,Math.floor(100*(a.received||0)/(a.bytes||size))):0;
    return `<div class="sound-download"><div><strong>${name}</strong><small>${a.error?esc(a.error):a.downloading?'Descargando · '+progress+'%':a.installed?'Disponible':'Descarga opcional · '+mb(size)}</small></div><div class="sound-actions">${id==='carlfm'?'<button class="text-button" data-listening-action="sample">Escuchar muestra</button>':''}<button class="secondary" data-listening-action="${a.installed?'remove':'download'}" data-resource="${id}" ${a.downloading?'disabled':''}>${a.downloading?'Descargando…':a.installed?'Eliminar descarga':'Descargar'}</button></div></div>`;
  }
  function panel(state){return `<section class="settings-group listening-preferences" aria-labelledby="settings-voice"><h2 id="settings-voice">La voz que te acompaña</h2><p>Español de España. La voz habitual sigue siendo la predeterminada.</p><label>Voz<select data-listening="voice"><option value="davefx" ${state.listening.voice==='davefx'?'selected':''}>Habitual · Davefx</option><option value="carlfm" ${state.listening.voice==='carlfm'?'selected':''} ${availability.carlfm?.installed?'':'disabled'}>Carlfm · España${availability.carlfm?.installed?'':' · descargar'}</option></select></label>${row('carlfm','Una segunda voz',28135200)}<p class="tiny-note">Una alternativa más ligera, con menos detalle que la voz habitual. Escucha la muestra antes de elegir.${window.RatitoWeb?' En la web, la voz se prepara en el servidor; sin conexión podrás repetir los audios que ya hayas escuchado.':' Una vez descargada, funciona sin conexión.'}</p><h2 class="ambience-heading">Escuchar con calma</h2><p>Un fondo suave mientras escuchas tus frases o lecturas. Se pausa y se detiene con ellas.</p>${controls(state)}<p class="tiny-note">El temporizador empieza al reproducir una lista nueva. Si lo cambias durante la escucha, cuenta desde ese momento.</p><details class="sound-library"><summary>Descargar sonidos de fondo</summary><div>${Object.entries(sounds).map(([id,[name]])=>row(id,name,1764044)).join('')}</div><p class="tiny-note">Bucles ambientales originales, sin voces. Se guardan en este dispositivo y puedes eliminarlos cuando quieras.</p></details><p class="listening-feedback tiny-note" role="status">${esc(feedback)}</p></section>`;}
  class Controller {
    constructor({loop,request,getState,save,announce}){
      Object.assign(this,{loop,request,getState,save,announce});this.bg=new Audio();this.bg.loop=true;this.bg.preload='auto';this.sample=new Audio();this.cache=new Map();this.serial=0;this.active=false;this.deadline=0;this.lastMinutes=0;
      this.native=!!window.RatitoDesktop?.android;
      this.bg.addEventListener('error',()=>{this.bg.pause();this.notice('No se pudo abrir el fondo. Las frases siguen disponibles.');});
      document.addEventListener('click',e=>{const b=e.target.closest('[data-listening-action]');if(b)this.action(b);});
      document.addEventListener('change',e=>{if(e.target.dataset.listening)this.change(e.target);});
      document.addEventListener('input',e=>{if(e.target.dataset.listening&&e.target.type==='range')this.change(e.target);});
      loop.audio.addEventListener('timeupdate',()=>this.checkTimer());
    }
    settings(){return window.Ratito.cleanListening(this.getState().listening);}
    notice(text){feedback=text;document.querySelectorAll('.listening-feedback').forEach(e=>e.textContent=text);this.announce(text);}
    redraw(){document.querySelectorAll('.listening-preferences').forEach(e=>{const open=e.querySelector('.sound-library')?.open;e.outerHTML=panel(this.getState());if(open)document.querySelector('.sound-library').open=true;});}
    async refresh(){
      try{
        let next={...availability};try{next=await this.request('listening-status');}catch{if(!window.RatitoWeb)throw new Error('offline');}
        if(window.RatitoWeb&&window.caches){const cache=await caches.open(CACHE);for(const id of Object.keys(sounds))next[id]={installed:!!await cache.match(url(id))};}
        availability=next;this.redraw();clearTimeout(poll);if(Object.values(availability).some(a=>a.downloading))poll=setTimeout(()=>this.refresh(),1500);
      }catch{/* Keep local playback usable when the server cannot be reached. */}
    }
    async action(button){
      const action=button.dataset.listeningAction,id=button.dataset.resource;
      try{
        if(action==='sample'){
          if(!this.sample.paused){this.sample.pause();button.textContent='Escuchar muestra';return;}
          this.loop.pause();this.bg.pause();this.sample.pause();this.sample.src=BASE+'voices/carlfm/sample.mp3';this.sample.volume=.65;await this.sample.play();button.textContent='Detener muestra';this.sample.onended=()=>{button.textContent='Escuchar muestra';};return;
        }
        button.disabled=true;
        if(action==='download'&&window.RatitoWeb&&sounds[id]){
          this.notice('Descargando '+sounds[id][0].toLocaleLowerCase('es')+'…');
          const response=await fetch(url(id));if(!response.ok||response.redirected)throw new Error('No se pudo descargar. Vuelve a intentarlo.');
          const data=await response.arrayBuffer();if(data.byteLength!==1764044)throw new Error('La descarga está incompleta. Vuelve a intentarlo.');
          const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),v=>v.toString(16).padStart(2,'0')).join('');
          if(digest!==sounds[id][1])throw new Error('No se pudo verificar la descarga. Vuelve a intentarlo.');
          await (await caches.open(CACHE)).put(url(id),new Response(data,{headers:{'Content-Type':'audio/wav'}}));
          this.notice('Sonido descargado. Ya puedes elegirlo como fondo.');
        }else if(action==='remove'){
          const s=this.getState().listening;
          if(s.voice===id){s.voice='davefx';this.loop.pause();this.loop.serial++;this.loop.ready=false;this.loop.loading=false;}if(s.ambience===id){s.ambience='none';this.bg.pause();}
          this.save();this.apply();
          if(window.RatitoWeb&&sounds[id])await (await caches.open(CACHE)).delete(url(id));else await this.request('listening-remove',{id});
          const cached=this.cache.get(id);if(cached?.startsWith('blob:'))URL.revokeObjectURL(cached);this.cache.delete(id);
          this.notice('Descarga eliminada. Puedes recuperarla cuando quieras.');
        }else await this.request('listening-download',{id});
        await this.refresh();
      }catch(error){button.disabled=false;this.notice(error.message||'No se pudo completar. Vuelve a intentarlo.');}
    }
    change(field){
      const key=field.dataset.listening,old=this.settings();let value=['voiceVolume','ambienceVolume','sleepMinutes'].includes(key)?Number(field.value):field.value;
      this.getState().listening=window.Ratito.cleanListening({...old,[key]:value});
      if(key==='ambience'&&old.ambience==='none'&&value!=='none'&&old.voiceVolume===100)this.getState().listening.voiceVolume=65;
      this.save();document.querySelectorAll(`[data-volume="${key}"]`).forEach(e=>e.textContent=value+'%');
      if(key==='voice'){this.loop.pause();this.loop.serial++;this.loop.loading=false;this.notice(this.loop.active?'Voz elegida. Pulsa Reanudar para escucharla.':'Voz elegida. Se usará en tu próxima escucha.');this.loop.ready=false;}
      if(key==='sleepMinutes'&&this.loop.status==='playing')this.deadline=value?Date.now()+value*60000:0;
      this.apply();if(key==='ambience')this.redraw();
    }
    apply(){
      const s=this.settings();
      if(this.native){this.loop.send('mix',{listening:s});return;}
      this.gain(this.loop.audio,s.voiceVolume/100,'voice');this.bg.volume=s.ambienceVolume/100;
      if(this.bgGain)this.bgGain.gain.value=s.ambienceVolume/100;
      if(this.loop.status==='playing')this.update(this.loop.snapshot());else this.bg.pause();
    }
    gain(audio,value,name){
      // Safari ignores HTMLMediaElement.volume. Web Audio provides real gain there.
      if(/iPad|iPhone|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1){
        try{
          if(!this.context)this.context=new (window.AudioContext||window.webkitAudioContext)();
          if(!this[name+'Gain']){const node=this.context.createMediaElementSource(audio),gain=this.context.createGain();node.connect(gain);gain.connect(this.context.destination);this[name+'Gain']=gain;}
          this[name+'Gain'].gain.value=value;this.context.resume().catch(()=>{});return;
        }catch{/* Desktop volume remains available if Web Audio is absent. */}
      }
      audio.volume=value;
    }
    prime(){
      this.sample.pause();
      if(this.native)return;
      this.gain(this.loop.audio,this.settings().voiceVolume/100,'voice');this.gain(this.bg,this.settings().ambienceVolume/100,'bg');
      if(this.settings().ambience!=='none'&&!this.bg.src)window.RatitoWeb?.primeAudio(this.bg);
    }
    async source(id){
      if(this.cache.has(id))return this.cache.get(id);
      let source;
      if(window.RatitoWeb){const response=await (await caches.open(CACHE)).match(url(id));if(!response)throw new Error('Descarga este ambiente en Ajustes para usarlo en este dispositivo.');source=URL.createObjectURL(await response.blob());}
      else source=await this.request('listening-sound',{id});
      this.cache.set(id,source);return source;
    }
    update(snapshot){
      if(this.native)return;
      const s=this.settings();
      if(snapshot.status==='idle'||snapshot.status==='ended'){this.active=false;this.deadline=0;}
      if(snapshot.status!=='playing'){this.serial++;this.pending=null;this.bg.pause();return;}
      if(!this.active){this.active=true;this.deadline=s.sleepMinutes?Date.now()+s.sleepMinutes*60000:0;}
      if(this.checkTimer())return;
      this.gain(this.loop.audio,s.voiceVolume/100,'voice');
      if(s.ambience==='none'){this.serial++;this.bg.pause();this.current=null;return;}
      if(this.current===s.ambience&&this.bg.src){this.gain(this.bg,s.ambienceVolume/100,'bg');if(this.bg.paused)this.bg.play().catch(()=>this.notice('Pulsa Reanudar para activar el fondo.'));return;}
      if(this.pending===s.ambience)return;
      const token=++this.serial;this.pending=s.ambience;
      this.source(s.ambience).then(source=>{
        if(token!==this.serial)return;
        this.pending=null;this.current=s.ambience;this.bg.src=source;this.bg.loop=true;this.gain(this.bg,s.ambienceVolume/100,'bg');
        return this.bg.play();
      }).catch(error=>{if(token===this.serial){this.pending=null;this.current=null;this.bg.pause();this.notice(error.message);}});
    }
    checkTimer(){if(this.deadline&&Date.now()>=this.deadline){this.deadline=0;this.loop.stop();this.bg.pause();this.notice('Ha terminado el tiempo de escucha.');return true;}return false;}
    voiceSource(entry,speed){return this.request('voice-audio',{text:entry.phrase,speed,voice:this.settings().voice});}
  }
  window.RatitoListening={Controller,panel,controls,init(options){controller=new Controller(options);controller.refresh();return controller;},get settings(){return controller?.settings();},prime:()=>controller?.prime(),update:s=>controller?.update(s),voiceSource:(entry,speed)=>controller.voiceSource(entry,speed),begin:()=>{if(controller){controller.active=false;controller.deadline=0;}},refresh:()=>controller?.refresh()};
})();
