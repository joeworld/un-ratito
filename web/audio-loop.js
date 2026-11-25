/* Una única pista activa, con escuchas y pausas ajustables. */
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
    constructor({audio,onChange=()=>{},pauseSource=silence,mediaSession=null,metadata=null,beforePlay=()=>{},onProgress=()=>{}}={}){
      this.audio=audio;this.onChange=onChange;this.beforePlay=beforePlay;this.pauseSource=pauseSource;
      this.mediaSession=mediaSession;this.metadata=metadata;this.settings=cleanSettings();this.program={repetitions:3,loop:true,gap:null,transition:null};this.loading=false;this.ready=false;this.source=null;this.offset=0;this.seekTime=0;
      audio.addEventListener('loadedmetadata',()=>{if(this.seekTime>0){try{audio.currentTime=Math.min(this.seekTime,Number.isFinite(audio.duration)?Math.max(0,audio.duration-.05):this.seekTime);}catch(_){}this.seekTime=0;}});
      audio.addEventListener('timeupdate',()=>onProgress(this.snapshot()));
      this.items=[];this.index=0;this.repetition=1;this.cycle=1;this.phase='phrase';this.status='idle';this.serial=0;
      this.error='';this.cache=new Map();audio.preload='auto';audio.preservesPitch=true;
      audio.addEventListener('ended',()=>{if(this.ready&&this.status==='playing'&&audio.ended)this.advance();});
      audio.addEventListener('error',()=>{if(this.status!=='idle')this.fail('No se pudo abrir el audio. Pulsa Reintentar; si vuelve a fallar, revisa la instalación.');});
      audio.addEventListener('pause',()=>{
        // También respeta pausas externas: auriculares, controles del sistema o interrupciones.
        if(!this.loading&&this.status==='playing'&&audio.paused&&!audio.ended&&audio.currentTime>0){this.status='paused';this.serial++;this.emit();}
      });
    }
    get active(){return this.status!=='idle';}
    snapshot(){return {status:this.status,phase:this.phase,index:this.index,repetition:this.repetition,cycle:this.cycle,
      entry:this.items[this.index]||null,total:this.items.length,error:this.error,loading:this.loading,
      repetitions:this.program.repetitions,offset:this.phase==='phrase'?(this.audio.currentTime||0):0};}
    emit(){
      this.onChange(this.snapshot());
      if(this.mediaSession){
        try{
          this.mediaSession.playbackState=this.status==='playing'?'playing':this.status==='idle'?'none':'paused';
          if(this.active&&this.metadata&&this.items.length)this.mediaSession.metadata=new this.metadata({title:this.program.hideText?'Solo audio':this.items[this.index].phrase,artist:'Un ratito',album:this.program.title||'Las frases de hoy'});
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
    start(items,settings=this.settings,program={}){
      this.beforePlay();this.stop(false);root.RatitoListening?.begin?.();this.items=[...items];this.configure(settings);
      this.setProgram(program);this.index=Math.max(0,Math.min(this.items.length-1,Number.isInteger(program.index)?program.index:0));
      this.offset=Number.isFinite(program.offset)?Math.max(0,Math.min(300,program.offset)):0;
      if(!this.items.length){this.emit();return;}
      this.status=program.autoplay===false?'paused':'playing';this.controls();this.load();
    }
    replace(items,program={}){
      const previous=this.status;
      if(previous==='idle'){this.items=[...items];this.emit();return;}
      this.start(items,this.settings,program);
      if(previous!=='playing')this.pause();
    }
    setProgram(program={}){
      const seconds=(value)=>typeof value==='number'&&Number.isFinite(value)?Math.max(0,Math.min(30,value)):null;
      this.program={context:program.context,savedScope:program.savedScope,hideText:program.hideText===true,repetitions:Number.isInteger(program.repetitions)?Math.max(1,Math.min(5,program.repetitions)):3,
        loop:program.loop!==false,gap:seconds(program.gap),transition:seconds(program.transition),title:program.title||'',pausePolicy:program.pausePolicy};
      this.repetition=Math.min(this.repetition,this.program.repetitions);
      if('source' in program)this.source=program.source;else this.source=null;
    }
    load(){
      const token=++this.serial;
      this.ready=false;this.loading=false;this.seekTime=0;
      // Detener primero evita que la frase anterior siga sonando durante la preparación.
      this.audio.removeAttribute('src');this.audio.load();this.error='';
      const apply=src=>{
        if(token!==this.serial||this.status==='idle')return;
        this.loading=false;this.ready=true;if(root.RatitoWeb)this.audio.loop=false;this.audio.src=src;
        this.audio.playbackRate=this.phase==='phrase'&&this.settings.speed==='fast'?1.15:1;
        this.seekTime=this.offset;try{this.audio.currentTime=this.offset;}catch(_){}this.offset=0;this.emit();
        if(this.status==='playing')this.play(token);
      };
      try{
        const speed=this.settings.speed==='slow'?'slow':'natural';
        const result=this.phase==='gap'?this.gapSource():root.RatitoListening?.settings?.voice==='carlfm'?root.RatitoListening.voiceSource(this.items[this.index],speed):this.source?this.source(this.items[this.index],speed):this.items[this.index].audio[speed];
        if(result&&typeof result.then==='function'){
          this.loading=true;this.emit();
          if(this.status==='playing')root.RatitoWeb?.primeAudio(this.audio);
          result.then(apply).catch(error=>{if(token===this.serial)this.fail(error?.message||'No se pudo preparar el audio. Vuelve a intentarlo.');});
        }else apply(result);
      }catch(error){this.fail(error?.message||'No se pudo abrir el audio.');}
    }
    gapSeconds(){
      const final=this.repetition===this.program.repetitions,base=final?(this.program.transition??this.settings.transition):(this.program.gap??this.settings.pause);
      const pause=this.items[this.index]?.pauseAfter;
      if(final&&['exact','minimum'].includes(this.program.pausePolicy)&&Number.isFinite(pause)&&pause>=.2&&pause<=30)return this.program.pausePolicy==='minimum'?Math.max(base,pause):pause;
      return base;
    }
    gapSource(){
      const seconds=this.gapSeconds();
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
      if(this.phase==='phrase'&&this.gapSeconds()>0)this.phase='gap';
      else{
        this.phase='phrase';
        if(this.repetition<this.program.repetitions)this.repetition++;
        else{
          this.repetition=1;
          if(this.index===this.items.length-1&&!this.program.loop){
            this.status='ended';this.loading=false;this.emit();return;
          }
          this.index++;if(this.index===this.items.length){this.index=0;this.cycle++;}
        }
      }
      this.load();
    }
    pause(){
      if(this.status!=='playing')return;
      this.status='paused';this.serial++;if(this.loading){this.loading=false;this.ready=false;}this.audio.pause();this.emit();
    }
    resume(){
      if(!this.items.length||this.status==='playing'||this.status==='idle')return;
      if(this.status==='ended'){this.seek(0);return;}
      this.beforePlay();const failed=this.status==='error'||!this.ready;this.status='playing';this.controls();
      if(failed)this.load();else{this.emit();this.play();}
    }
    seek(index,autoplay=true){
      if(!this.items.length)return;
      this.index=Math.max(0,Math.min(this.items.length-1,index));this.repetition=1;this.phase='phrase';this.offset=0;
      if(autoplay){this.beforePlay();this.status='playing';this.controls();}else this.status='paused';
      this.load();
    }
    repeat(){this.seek(this.index);}
    next(){
      if(!this.active||!this.items.length)return;
      if(this.index===this.items.length-1&&!this.program.loop){this.audio.pause();this.status='ended';this.serial++;this.emit();return;}
      this.index++;if(this.index===this.items.length){this.index=0;this.cycle++;}
      this.repetition=1;this.phase='phrase';if(this.status==='error')this.status='paused';this.load();
    }
    previous(){
      if(!this.active||!this.items.length)return;
      this.index=(this.index-1+this.items.length)%this.items.length;this.repetition=1;this.phase='phrase';this.load();
    }
    stop(notify=true){
      this.serial++;this.status='idle';this.index=0;this.repetition=1;this.cycle=1;this.phase='phrase';this.error='';this.loading=false;this.ready=false;this.offset=0;this.seekTime=0;
      this.audio.pause();if(root.RatitoWeb)this.audio.loop=false;this.audio.removeAttribute('src');this.audio.load();
      if(this.mediaSession){for(const action of ['play','pause','stop','nexttrack','previoustrack']){try{this.mediaSession.setActionHandler(action,null);}catch(_){}}}
      if(notify)this.emit();
    }
    fail(message){this.serial++;this.loading=false;this.ready=false;this.status='error';this.error=message;this.audio.pause();this.emit();}
  }
  const controls=()=>'<div class="loop-controls"><button class="primary" data-loop="toggle" id="loop-toggle">Reproducir</button><button class="secondary" data-loop="next" id="loop-next" aria-label="Pasar a la siguiente frase">Siguiente →</button><button class="text-button" data-loop="stop" id="loop-stop">Detener</button></div>';
  const api={Player,cleanSettings,silence,controls};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.RatitoAudio=api;
})(typeof globalThis!=='undefined'?globalThis:this);
