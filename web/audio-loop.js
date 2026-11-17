/* Cinco frases, tres escuchas cada una. Una única pista activa, también en las pausas. */
(function(root){
  'use strict';
  function cleanSettings(value){
    const source=value&&typeof value==='object'?value:{};
    const seconds=(n,min,max,fallback)=>typeof n==='number'&&Number.isFinite(n)?Math.max(min,Math.min(max,Math.round(n))):fallback;
    const pause=seconds(source.pause,1,10,2);
    return {speed:['slow','natural','fast'].includes(source.speed)?source.speed:'natural',pause,
      transition:Math.max(pause+1,seconds(source.transition,2,30,5))};
  }
  function silence(seconds){
    // WAV mono PCM: las pausas avanzan con el reloj de audio, sin temporizadores
    // que el navegador pueda ralentizar al cambiar de pestaña.
    const frames=8000*seconds,bytes=new Uint8Array(44+frames*2),view=new DataView(bytes.buffer);
    const text=(offset,value)=>[...value].forEach((char,i)=>view.setUint8(offset+i,char.charCodeAt(0)));
    text(0,'RIFF');view.setUint32(4,36+frames*2,true);text(8,'WAVE');text(12,'fmt ');
    view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
    view.setUint32(24,8000,true);view.setUint32(28,16000,true);view.setUint16(32,2,true);view.setUint16(34,16,true);
    text(36,'data');view.setUint32(40,frames*2,true);
    let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return 'data:audio/wav;base64,'+btoa(binary);
  }
  class Player{
    constructor({audio,onChange=()=>{},pauseSource=silence,mediaSession=null,metadata=null,beforePlay=()=>{}}={}){
      this.audio=audio;this.onChange=onChange;this.beforePlay=beforePlay;this.pauseSource=pauseSource;
      this.mediaSession=mediaSession;this.metadata=metadata;this.settings=cleanSettings();
      this.items=[];this.index=0;this.repetition=1;this.cycle=1;this.phase='phrase';this.status='idle';this.serial=0;
      this.error='';this.cache=new Map();audio.preload='auto';audio.preservesPitch=true;
      audio.addEventListener('ended',()=>{if(this.status==='playing'&&audio.ended)this.advance();});
      audio.addEventListener('error',()=>{if(this.status!=='idle')this.fail('No se pudo abrir el audio. Pulsa Reintentar; si vuelve a fallar, revisa la instalación.');});
      audio.addEventListener('pause',()=>{
        // También respeta pausas externas: auriculares, controles del sistema o interrupciones.
        if(this.status==='playing'&&audio.paused&&!audio.ended&&audio.currentTime>0){this.status='paused';this.serial++;this.emit();}
      });
    }
    get active(){return this.status!=='idle';}
    snapshot(){return {status:this.status,phase:this.phase,index:this.index,repetition:this.repetition,cycle:this.cycle,
      entry:this.items[this.index]||null,total:this.items.length,error:this.error};}
    emit(){
      this.onChange(this.snapshot());
      if(this.mediaSession){
        try{
          this.mediaSession.playbackState=this.status==='playing'?'playing':this.status==='idle'?'none':'paused';
          if(this.active&&this.metadata&&this.items.length)this.mediaSession.metadata=new this.metadata({title:this.items[this.index].phrase,artist:'Un ratito',album:'Las cinco de hoy'});
        }catch(_){}
      }
    }
    controls(){
      if(!this.mediaSession)return;
      for(const [action,handler] of Object.entries({play:()=>this.resume(),pause:()=>this.pause(),stop:()=>this.stop(),nexttrack:()=>this.next(),previoustrack:()=>this.previous()})){
        try{this.mediaSession.setActionHandler(action,handler);}catch(_){}
      }
    }
    configure(settings){
      this.settings=cleanSettings(settings);this.cache.clear();
      if(this.phase==='phrase')this.audio.playbackRate=this.settings.speed==='fast'?1.15:1;
      // El archivo lento se utiliza a partir de la próxima repetición.
    }
    start(items,settings=this.settings){
      this.beforePlay();this.stop(false);this.items=[...items];this.configure(settings);
      if(!this.items.length){this.emit();return;}
      this.status='playing';this.controls();this.load();
    }
    replace(items){
      const previous=this.status;
      if(previous==='idle'){this.items=[...items];this.emit();return;}
      this.start(items);
      if(previous!=='playing')this.pause();
    }
    load(){
      const token=++this.serial;
      // Cambiar src detiene el archivo anterior sin emitir una pausa del usuario.
      this.audio.src=this.phase==='gap'?this.gapSource():this.items[this.index].audio[this.settings.speed==='slow'?'slow':'natural'];
      this.audio.playbackRate=this.phase==='phrase'&&this.settings.speed==='fast'?1.15:1;
      this.audio.currentTime=0;this.error='';this.emit();
      if(this.status==='playing')this.play(token);
    }
    gapSource(){
      const seconds=this.repetition===3?this.settings.transition:this.settings.pause;
      if(!this.cache.has(seconds))this.cache.set(seconds,this.pauseSource(seconds));
      return this.cache.get(seconds);
    }
    play(token=++this.serial){
      try{
        Promise.resolve(this.audio.play()).catch(error=>{
          if(token!==this.serial||this.status!=='playing')return;
          this.fail(error?.name==='NotAllowedError'?'Pulsa Reanudar para seguir escuchando.':'No se pudo reproducir el audio. Comprueba la salida de sonido y vuelve a intentarlo.');
        });
      }catch(_){this.fail('No se pudo reproducir el audio. Vuelve a intentarlo.');}
    }
    advance(){
      if(this.phase==='phrase')this.phase='gap';
      else{
        this.phase='phrase';
        if(this.repetition<3)this.repetition++;
        else{this.repetition=1;this.index++;if(this.index===this.items.length){this.index=0;this.cycle++;}}
      }
      this.load();
    }
    pause(){
      if(this.status!=='playing')return;
      this.status='paused';this.serial++;this.audio.pause();this.emit();
    }
    resume(){
      if(!this.items.length||this.status==='playing'||this.status==='idle')return;
      this.beforePlay();const failed=this.status==='error';this.status='playing';this.controls();
      if(failed)this.load();else{this.emit();this.play();}
    }
    next(){
      if(!this.active||!this.items.length)return;
      this.index++;if(this.index===this.items.length){this.index=0;this.cycle++;}
      this.repetition=1;this.phase='phrase';if(this.status==='error')this.status='paused';this.load();
    }
    previous(){
      if(!this.active||!this.items.length)return;
      this.index=(this.index-1+this.items.length)%this.items.length;this.repetition=1;this.phase='phrase';this.load();
    }
    stop(notify=true){
      this.serial++;this.status='idle';this.index=0;this.repetition=1;this.cycle=1;this.phase='phrase';this.error='';
      this.audio.pause();this.audio.removeAttribute('src');this.audio.load();
      if(this.mediaSession){for(const action of ['play','pause','stop','nexttrack','previoustrack']){try{this.mediaSession.setActionHandler(action,null);}catch(_){}}}
      if(notify)this.emit();
    }
    fail(message){this.serial++;this.status='error';this.error=message;this.audio.pause();this.emit();}
  }
  const api={Player,cleanSettings,silence};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.RatitoAudio=api;
})(typeof globalThis!=='undefined'?globalThis:this);
