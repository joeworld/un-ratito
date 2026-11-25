/* Android runs the existing queue contract in a foreground audio service. */
(() => {
  'use strict';
  if(!window.RatitoDesktop?.android)return;
  const Base=window.RatitoAudio.Player;
  class AndroidPlayer extends Base {
    constructor(options){
      super({...options,mediaSession:null,metadata:null});
      this.onProgress=options.onProgress||(()=>{});
      window.RatitoAndroidPlayer=this;
      this.send('attach');
    }
    send(action,values={}){window.RatitoDesktop.send({type:'audio',action,...values});}
    receive(value){
      // Only the first attach may adopt another queue. Late native events must
      // never undo a user's newer selection (or restart a stopped queue).
      if(value.queueId!==this.queueId){
        if(!value.attached||this.queueId!==undefined)return;
        this.queueId=value.queueId;
      }
      if(value.items){this.items=value.items;this.program=value.program;this.settings=value.settings;}
      for(const key of ['status','phase','index','repetition','cycle','error','loading','offset','context'])this[key]=value[key];
      this.program.repetitions=value.repetitions;this.ready=!value.loading;
      this.onChange(this.snapshot());this.onProgress(this.snapshot());
    }
    snapshot(){return {...super.snapshot(),offset:this.offset||0,context:this.context};}
    start(items,settings=this.settings,program={}){
      this.beforePlay();this.items=[...items];this.settings=window.RatitoAudio.cleanSettings(settings);
      this.program={repetitions:3,loop:true,...program,listening:window.RatitoListening?.settings};this.index=program.index||0;this.repetition=1;this.cycle=1;this.phase='phrase';this.error='';
      this.status=program.autoplay===false?'paused':'playing';this.loading=true;this.offset=program.offset||0;
      this.queueId=`${Date.now()}-${Math.random().toString(36).slice(2)}`;
      this.context=program.context||'daily';this.onChange(this.snapshot());
      this.send('start',{queueId:this.queueId,items:this.items,settings:this.settings,program:this.program});
    }
    configure(settings){this.settings=window.RatitoAudio.cleanSettings(settings);this.send('configure',{settings:this.settings});}
    setProgram(program={}){this.program={...program,listening:window.RatitoListening?.settings};this.send('program',{program:this.program});}
    pause(){if(this.status==='playing')this.send('pause');}
    resume(){this.beforePlay();this.send('resume');}
    seek(index,autoplay=true){if(autoplay)this.beforePlay();this.send('seek',{index,autoplay});}
    repeat(){this.seek(this.index);}
    next(){this.send('next');}
    previous(){this.send('previous');}
    stop(notify=true){
      this.send('stop');this.queueId=`stopped-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      this.status='idle';this.context=null;this.index=0;this.repetition=1;this.cycle=1;
      this.phase='phrase';this.error='';this.loading=false;this.ready=false;this.offset=0;
      if(notify)this.onChange(this.snapshot());
    }
    emit(){this.onChange(this.snapshot());}
  }
  window.RatitoAudio.Player=AndroidPlayer;
})();
