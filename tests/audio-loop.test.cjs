const {test}=require('node:test');
const assert=require('node:assert/strict');
const {Player,cleanSettings,silence}=require('../web/audio-loop.js');
const core=require('../web/core.js');
class Audio{
  constructor(){this.events={};this.currentTime=0;this.paused=true;this.ended=false;this.src='';this.reject=null;}
  addEventListener(event,callback){this.events[event]=callback;}
  play(){this.paused=false;this.ended=false;return this.reject?Promise.reject(this.reject):Promise.resolve();}
  pause(){this.paused=true;this.events.pause?.();}
  load(){this.currentTime=0;this.ended=false;}
  removeAttribute(name){if(name==='src')this.src='';}
  end(){this.ended=true;this.paused=true;this.events.ended();}
}
const items=Array.from({length:5},(_,i)=>({id:i+1,phrase:`Frase ${i+1}`,audio:{natural:`${i+1}.ogg`,slow:`${i+1}-slow.ogg`}}));
function setup(){const audio=new Audio(),changes=[],before=[];const p=new Player({audio,pauseSource:s=>`pause:${s}`,onChange:s=>changes.push(s),beforePlay:()=>before.push(true)});return {audio,p,changes,before};}
test('Tres repeticiones por frase, pausa entre ellas y ciclo indefinido de cinco',()=>{
  const {audio,p}=setup();p.start(items);
  for(let cycle=1;cycle<=3;cycle++)for(let index=0;index<5;index++)for(let repetition=1;repetition<=3;repetition++){
    assert.equal(p.index,index);assert.equal(p.repetition,repetition);assert.equal(p.cycle,cycle);assert.equal(p.phase,'phrase');
    assert.equal(audio.src,`${index+1}.ogg`);audio.end();
    assert.equal(p.phase,'gap');assert.equal(audio.src,repetition===3?'pause:5':'pause:2');audio.end();
  }
  assert.equal(p.index,0);assert.equal(p.repetition,1);assert.equal(p.cycle,4);assert.equal(p.status,'playing');
});
test('Pausar conserva la posición tanto durante la frase como durante la pausa',()=>{
  const {audio,p}=setup();p.start(items);audio.currentTime=1.25;p.pause();
  assert.equal(p.status,'paused');assert.equal(audio.currentTime,1.25);p.resume();assert.equal(audio.currentTime,1.25);
  audio.end();audio.currentTime=.8;p.pause();assert.equal(p.phase,'gap');p.resume();assert.equal(audio.currentTime,.8);
  audio.end();assert.equal(p.repetition,2);
});
test('Siguiente reinicia repeticiones y conserva una pausa voluntaria',()=>{
  const {audio,p}=setup();p.start(items);audio.end();p.next();assert.equal(p.index,1);assert.equal(p.repetition,1);assert.equal(p.phase,'phrase');
  p.pause();p.next();assert.equal(p.index,2);assert.equal(p.status,'paused');assert.equal(audio.paused,true);
  p.next();p.next();p.next();assert.equal(p.index,0);assert.equal(p.cycle,2);
});
test('Detener libera el audio; un ended tardío no reinicia la reproducción',()=>{
  const {audio,p}=setup();p.start(items);audio.end();p.stop();audio.end();
  assert.equal(p.status,'idle');assert.equal(audio.src,'');assert.equal(p.cycle,1);assert.equal(p.repetition,1);
  p.start(items);assert.equal(p.phase,'phrase');assert.equal(audio.src,'1.ogg');
});
test('Los ajustes usan los audios lentos existentes y mantienen una transición más larga',()=>{
  const {audio,p}=setup();p.start(items,{speed:'slow',pause:4,transition:2});assert.equal(audio.src,'1-slow.ogg');assert.equal(audio.playbackRate,1);
  audio.end();assert.equal(audio.src,'pause:4');p.configure({speed:'fast',pause:1,transition:3});audio.end();assert.equal(audio.src,'1.ogg');assert.equal(audio.playbackRate,1.15);
  for(const value of [null,{}, {speed:'wrong',pause:-1,transition:Infinity},{speed:'slow',pause:10,transition:2},{pause:2.5,transition:8}])assert.deepEqual(cleanSettings(value),core.cleanAudioSettings(value));
});
test('Cambiar el nivel o el día sustituye toda la selección sin duplicar reproductores',()=>{
  const {audio,p}=setup();p.start(items);p.next();p.replace(items.slice().reverse());assert.equal(p.index,0);assert.equal(audio.src,'5.ogg');assert.equal(p.cycle,1);
  p.pause();p.replace(items);assert.equal(p.status,'paused');assert.equal(audio.src,'1.ogg');p.stop();p.replace(items);assert.equal(p.status,'idle');
});
test('Errores y bloqueos de reproducción se muestran sin bucles de reintentos',async()=>{
  const {audio,p}=setup();audio.reject={name:'NotAllowedError'};p.start(items);await Promise.resolve();
  assert.equal(p.status,'error');assert.match(p.error,/Reanudar/);audio.reject=null;p.resume();await Promise.resolve();assert.equal(p.status,'playing');
  audio.events.error();assert.equal(p.status,'error');assert.equal(audio.paused,true);
});
test('Una reproducción rechazada después de detener no cambia el estado',async()=>{
  const {audio,p}=setup();audio.reject={name:'AbortError'};p.start(items);p.stop();await Promise.resolve();assert.equal(p.status,'idle');
});
test('Los controles de auriculares y del sistema respetan pausa, reanudar y siguiente',()=>{
  const audio=new Audio(),handlers={};const media={setActionHandler:(key,value)=>{handlers[key]=value;}};
  const p=new Player({audio,pauseSource:String,mediaSession:media,metadata:class{constructor(value){Object.assign(this,value);}}});
  p.start(items);assert.equal(media.metadata.title,'Frase 1');handlers.pause();assert.equal(media.playbackState,'paused');handlers.play();handlers.nexttrack();assert.equal(p.index,1);handlers.stop();assert.equal(media.playbackState,'none');assert.equal(handlers.play,null);
});
test('Una interrupción externa pausa la secuencia sin reiniciarla',()=>{
  const {audio,p}=setup();p.start(items);audio.currentTime=.5;audio.pause();assert.equal(p.status,'paused');p.resume();assert.equal(p.repetition,1);assert.equal(audio.currentTime,.5);
});
test('Las pausas son WAV PCM válidos de la duración solicitada',()=>{
  const wav=Buffer.from(silence(3).split(',')[1],'base64');assert.equal(wav.toString('ascii',0,4),'RIFF');assert.equal(wav.toString('ascii',8,12),'WAVE');assert.equal(wav.readUInt32LE(24),8000);assert.equal(wav.readUInt16LE(34),16);assert.equal(wav.readUInt32LE(40),3*8000*2);assert(wav.subarray(44).every(byte=>byte===0));
});

test('Lectura finita: recorre el documento una vez y termina en la última frase',()=>{
  const {audio,p}=setup();p.start(items,{}, {repetitions:1,loop:false,gap:0,transition:0});
  for(let index=0;index<items.length;index++){assert.equal(p.index,index);audio.end();}
  assert.equal(p.status,'ended');assert.equal(p.index,4);audio.end();assert.equal(p.status,'ended');
});
test('Shadowing respeta las escuchas y el turno de repetición, incluido el último',()=>{
  const {audio,p}=setup();p.start(items.slice(0,2),{}, {repetitions:2,loop:false,gap:8,transition:12});
  for(let index=0;index<2;index++)for(let repetition=1;repetition<=2;repetition++){
    assert.equal(p.index,index);assert.equal(p.repetition,repetition);audio.end();
    assert.equal(audio.src,repetition===2?'pause:12':'pause:8');audio.end();
  }
  assert.equal(p.status,'ended');
});
test('Detener o pausar durante la preparación impide que empiece un audio tardío',async()=>{
  const {audio,p}=setup();let finish;
  const source=()=>new Promise(resolve=>{finish=resolve;});
  p.start(items,{}, {source,loop:false});assert.equal(p.loading,true);p.pause();finish('late.wav');await Promise.resolve();
  assert.equal(p.status,'paused');assert.equal(audio.paused,true);assert.notEqual(audio.src,'late.wav');
  p.resume();finish('ready.wav');await Promise.resolve();assert.equal(audio.src,'ready.wav');assert.equal(audio.paused,false);
  p.next();p.stop();finish('stopped.wav');await Promise.resolve();assert.equal(p.status,'idle');assert.equal(audio.src,'');
});
test('Reanuda una lectura en la frase y posición guardadas y puede repetirla',()=>{
  const {audio,p}=setup();p.start(items,{}, {index:2,offset:1.2,repetitions:1,loop:false,gap:0,transition:0});
  assert.equal(p.index,2);assert.equal(audio.currentTime,1.2);p.repeat();assert.equal(p.index,2);assert.equal(audio.currentTime,0);
  p.pause();p.next();assert.equal(p.index,3);assert.equal(p.status,'paused');
});
test('Volver a las cinco diarias restaura su programa después de una lectura',()=>{
  const {audio,p}=setup();p.start(items,{}, {repetitions:1,loop:false,gap:0,transition:0});p.stop();p.start(items);
  assert.equal(p.program.repetitions,3);assert.equal(p.program.loop,true);audio.end();assert.equal(audio.src,'pause:2');
});
test('Reanuda desde el principio tras completar una lectura y aplica el marcador al cargar metadatos',()=>{
  const {audio,p}=setup();p.start(items.slice(0,1),{}, {repetitions:1,loop:false,gap:0,transition:0});
  audio.end();assert.equal(p.status,'ended');p.resume();assert.equal(p.status,'playing');assert.equal(p.index,0);
  p.start(items,{}, {index:1,offset:2.4});audio.currentTime=0;audio.duration=3;audio.events.loadedmetadata();
  assert.equal(audio.currentTime,2.4);p.next();audio.events.loadedmetadata();assert.equal(audio.currentTime,0);
});

test('Las pausas del texto se respetan en escucha y se amplían para practicar',()=>{
  const {audio,p}=setup(),text=[{...items[0],pauseAfter:.5},items[1]];
  p.start(text,{}, {repetitions:1,loop:false,transition:0,pausePolicy:'exact'});
  audio.end();assert.equal(audio.src,'pause:0.5');p.pause();p.resume();audio.end();assert.equal(p.index,1);
  p.start(text,{}, {repetitions:2,loop:false,gap:4,transition:5,pausePolicy:'minimum'});
  audio.end();assert.equal(audio.src,'pause:4');audio.end();audio.end();assert.equal(audio.src,'pause:5');
  p.start(text,{}, {repetitions:1,loop:false,transition:2});audio.end();assert.equal(audio.src,'pause:2');
});


test('La selección configurable respeta repeticiones, final y sustitución del día sin volver a cinco',()=>{
  const {audio,p}=setup(),selection=Array.from({length:12},(_,i)=>({...items[0],id:i+1}));
  const program={repetitions:2,loop:false};
  p.start(selection,{},program);
  for(let i=0;i<12;i++)for(let j=0;j<2;j++){assert.equal(p.index,i);audio.end();audio.end();}
  assert.equal(p.status,'ended');assert.equal(p.snapshot().total,12);
  p.replace(selection.slice(0,7),program);
  assert.equal(p.status,'paused');assert.equal(p.program.repetitions,2);assert.equal(p.program.loop,false);assert.equal(p.items.length,7);
  p.resume();p.pause();p.replace(selection.slice(0,1),{repetitions:1,loop:true});
  assert.equal(p.status,'paused');p.resume();audio.end();audio.end();assert.equal(p.cycle,2);
});

test('Guardadas usa el mismo ciclo y conserva la frase al actualizar la lista',()=>{
  const {audio,p}=setup(),favorites=[items[1],items[4]],program={repetitions:2,loop:true,title:'Tus frases guardadas'};
  p.start(favorites,{speed:'slow',pause:3,transition:6},program);
  for(let cycle=1;cycle<=2;cycle++)for(let index=0;index<2;index++)for(let repetition=1;repetition<=2;repetition++){
    assert.equal(p.snapshot().entry.id,favorites[index].id);assert.equal(p.cycle,cycle);
    audio.end();assert.equal(audio.src,repetition===2?'pause:6':'pause:3');audio.end();
  }
  p.next();p.pause();p.replace([items[0],...favorites],{...program,index:2});
  assert.equal(p.snapshot().entry.id,5);assert.equal(p.status,'paused');assert.equal(p.program.title,'Tus frases guardadas');
  p.replace([],program);assert.equal(p.status,'idle');assert.equal(audio.src,'');
});

test('Elegir una frase reinicia su audio y sus repeticiones, manteniendo la pausa',()=>{
  const {audio,p}=setup();p.start(items);audio.end();audio.end();
  assert.equal(p.repetition,2);
  p.seek(4,p.status==='playing');assert.equal(p.index,4);assert.equal(p.repetition,1);assert.equal(p.phase,'phrase');assert.equal(p.status,'playing');assert.equal(audio.currentTime,0);
  audio.end();p.pause();p.seek(1,p.status==='playing');
  assert.equal(p.index,1);assert.equal(p.phase,'phrase');assert.equal(p.status,'paused');assert.equal(audio.paused,true);assert.equal(audio.src,'2.ogg');
  p.stop();p.start(items,{speed:'slow'},{index:3,repetitions:2,loop:false,autoplay:false});
  assert.equal(p.status,'paused');assert.equal(p.index,3);assert.equal(audio.src,'4-slow.ogg');assert.equal(audio.paused,true);
  p.resume();assert.equal(audio.paused,false);assert.equal(p.program.repetitions,2);assert.equal(p.program.loop,false);
});

test('Web speech starts the existing audio element during the tap without advancing the phrase while loading',async()=>{
  const {audio,p}=setup();let resolve;
  globalThis.RatitoWeb={primeAudio:element=>{element.src='silent-unlock';element.loop=true;element.play();}};
  try{
    p.start(items,undefined,{source:()=>new Promise(done=>resolve=done)});
    assert.equal(audio.src,'silent-unlock');assert.equal(p.loading,true);
    audio.end();assert.equal(p.index,0);assert.equal(p.repetition,1);
    resolve('prepared-speech.wav');await Promise.resolve();
    assert.equal(audio.src,'prepared-speech.wav');assert.equal(audio.loop,false);assert.equal(p.ready,true);
    p.stop();assert.equal(audio.loop,false);
  }finally{delete globalThis.RatitoWeb;}
});

test('Una frase o carpeta usa el mismo reproductor y oculta el título del sistema',()=>{
 const audio=new Audio(),session={setActionHandler(){}},metadata=class{constructor(value){Object.assign(this,value);}};
 const p=new Player({audio,mediaSession:session,metadata});
 p.start([items[2]],undefined,{context:'saved',savedScope:{kind:'phrase',id:3},hideText:true,repetitions:1,loop:true});
 assert.equal(audio.src,'3.ogg');assert.equal(session.metadata.title,'Solo audio');
 audio.end();audio.end();assert.equal(audio.src,'3.ogg');assert.equal(p.cycle,2);
 p.start([items[1],items[4]],undefined,{context:'saved',savedScope:{kind:'folder',id:'folder-12345678'},repetitions:1,loop:false});
 assert.equal(p.program.savedScope.id,'folder-12345678');assert.equal(p.program.context,'saved');
 assert.equal(audio.src,'2.ogg');audio.end();audio.end();assert.equal(audio.src,'5.ogg');audio.end();audio.end();assert.equal(p.status,'ended');
});
