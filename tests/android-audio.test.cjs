const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const audio=require('../web/audio-loop.js');
function fixture(){
  const messages=[],events=[],progress=[];
  const window={RatitoDesktop:{android:true,send:m=>messages.push(JSON.parse(JSON.stringify(m)))},RatitoAudio:{...audio}};
  vm.runInNewContext(fs.readFileSync('web/android-audio.js','utf8'),{window});
  const player=new window.RatitoAudio.Player({audio:{preload:'',addEventListener(){},currentTime:0},onChange:s=>events.push(s),onProgress:s=>progress.push(s)});
  return {player,messages,events,progress};
}
test('Android shares queue settings without invoking browser audio sources',()=>{
  const {player,messages}=fixture();
  player.start([{id:1,phrase:'¿Qué tal?',audio:{natural:'audio/1-natural.ogg'}}],{speed:'slow'},
    {context:'shadow',nativeSource:{id:'story-a1-pan'},repetitions:2,loop:false,gap:4,source:()=>{throw Error('Browser source must not run');}});
  const request=messages.at(-1);
  assert.equal(request.action,'start');assert.equal(request.program.repetitions,2);
  assert.equal(request.program.source,undefined);assert.equal(request.program.nativeSource.id,'story-a1-pan');
  assert.equal(request.settings.speed,'slow');assert.equal(request.program.loop,false);
});
test('Native pause and offsets reach the existing UI and reading position handler',()=>{
  const {player,events,progress}=fixture();
  player.start([{id:4,phrase:'Una frase.'}],{},{});
  player.receive({status:'paused',phase:'phrase',index:0,repetition:2,repetitions:3,cycle:1,loading:false,error:'',offset:4.5,context:'daily'});
  assert.equal(events.at(-1).status,'paused');assert.equal(progress.at(-1).offset,4.5);
  player.seek(0,false);assert.equal(player.status,'paused');
});
test('Android WebMessage transport never falls through to Windows',async()=>{
  const sent=[];const window={RatitoAndroid:{postMessage:m=>sent.push(JSON.parse(m))}};
  vm.runInNewContext(fs.readFileSync('web/desktop.js','utf8'),{window,document:{documentElement:{dataset:{}}},location:{search:''},URLSearchParams,setTimeout,clearTimeout});
  assert.equal(sent[0].type,'initialize');
  window.RatitoDesktop.receive({type:'ready',state:{saved:[]},capabilities:{android:true}});
  await window.RatitoDesktop.ready;
  assert.equal(window.RatitoDesktop.native,true);assert.equal(window.RatitoDesktop.windows,false);
});

test('An old queue cannot replace the selection of a newly started queue',()=>{
  const {player}=fixture();player.start([{id:1,phrase:'Hoy.'}],{},{});
  player.receive({queueId:'old-session',index:7,status:'playing'});
  assert.equal(player.index,0);
});
test('Reattaching restores an existing native queue without restarting it',()=>{
  const {player,messages}=fixture();const count=messages.length;
  player.receive({attached:true,queueId:'restored',items:[{id:1,phrase:'Hola.'}],program:{repetitions:2},settings:{speed:'slow'},status:'playing',phase:'phrase',index:0,repetition:2,repetitions:2,cycle:3,error:'',offset:1.2,context:'saved'});
  assert.equal(player.items.length,1);assert.equal(player.cycle,3);assert.equal(player.context,'saved');assert.equal(player.queueId,'restored');assert.equal(messages.length,count);
});
