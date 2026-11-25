const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const core=require('../web/core.js');
function setup(){
 class Audio {constructor(){this.paused=true;this.src='';this.volume=1;this.listeners={};}addEventListener(k,f){this.listeners[k]=f;}play(){this.paused=false;return Promise.resolve();}pause(){this.paused=true;}}
 const document={addEventListener(){},querySelectorAll(){return [];},querySelector(){return null;}};
 const window={Ratito:core};let now=1000;
 const sandbox={window,document,Audio,navigator:{userAgent:'test',platform:'test'},location:{pathname:'/',href:'https://app.test/'},URL,crypto:globalThis.crypto,setTimeout,clearTimeout,Date:{now:()=>now}};
 vm.runInNewContext(fs.readFileSync('web/listening.js','utf8'),sandbox);
 const state=core.cleanState({listening:{ambience:'rain',voiceVolume:65,ambienceVolume:45,sleepMinutes:15}});
 const loop={audio:new Audio(),status:'idle',active:false,stops:0,pause(){this.status='paused';},stop(){this.status='idle';this.stops++;},snapshot(){return {status:this.status}}};
 const messages=[],requests=[];
 const controller=new window.RatitoListening.Controller({loop,getState:()=>state,save(){},announce:t=>messages.push(t),request:async(action,values)=>{requests.push({action,values});return 'data:audio/wav;base64,example';}});
 return {controller,loop,state,messages,requests,time:t=>now=t};
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));
test('weather continues through phrase gaps but pauses, resumes and stops with the queue',async()=>{
 const {controller:c,loop,state}=setup();loop.status='playing';c.update({status:'playing'});await settle();
 assert.equal(c.bg.paused,false);assert.equal(loop.audio.volume,.65);assert.equal(c.bg.volume,.45);
 const url=c.bg.src;c.update({status:'playing',phase:'gap'});assert.equal(c.bg.src,url);assert.equal(c.bg.paused,false);
 loop.status='paused';c.update({status:'paused'});assert.equal(c.bg.paused,true);
 loop.status='playing';c.update({status:'playing'});assert.equal(c.bg.paused,false);
 loop.status='ended';c.update({status:'ended'});assert.equal(c.bg.paused,true);assert.equal(c.deadline,0);
});
test('pausing while the sound loads does not leave a stuck pending background',async()=>{
 const {controller:c,loop}=setup();loop.status='playing';c.update({status:'playing'});loop.status='paused';c.update({status:'paused'});await settle();
 assert.equal(c.bg.paused,true);loop.status='playing';c.update({status:'playing'});await settle();assert.equal(c.bg.paused,false);
});
test('sleep timer stops both sources even after a long suspended callback',async()=>{
 const {controller:c,loop,time,messages}=setup();loop.status='playing';c.update({status:'playing'});await settle();
 time(1000+16*60000);assert.equal(c.checkTimer(),true);assert.equal(loop.stops,1);assert.equal(c.bg.paused,true);assert(messages.at(-1).includes('terminado'));
});
test('choosing the compact voice forwards the phrase and voice, never the catalog recording',async()=>{
 const {controller:c,state,requests}=setup();state.listening.voice='carlfm';await c.voiceSource({phrase:'Hay que ponerse las pilas.'},'slow');
 assert.equal(requests[0].action,'voice-audio');assert.equal(requests[0].values.voice,'carlfm');assert.equal(requests[0].values.speed,'slow');assert.equal(requests[0].values.text,'Hay que ponerse las pilas.');
});
test('bad preferences cannot amplify audio above one or introduce an arbitrary voice URL',()=>{
 assert.deepEqual(core.cleanListening({voice:'https://bad.test',voiceVolume:500,ambienceVolume:-20,ambience:'../../secret',sleepMinutes:999}),{voice:'davefx',ambience:'none',voiceVolume:100,ambienceVolume:0,sleepMinutes:0});
});
