const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const context={window:{}};vm.runInNewContext(fs.readFileSync('web/notes.js','utf8'),context);
const proto=context.window.RatitoNotes.Section.prototype;
function editor(text,start=0,end=0){
  const section=Object.assign(Object.create(proto),{draft:{text},busy:false,isVisible:()=>true,screen:'editor',
    main:{querySelector:()=>({selectionStart:start,selectionEnd:end})},renderCorrection:()=>{},renderEditor:()=>{},queueDraft:()=>{},announce:()=>{}});
  return section;
}
test('La corrección envía solo la selección, se aplica al borrador y se puede deshacer',async()=>{
  const section=editor('Antes. Este frase. Después.',7,18),calls=[];
  section.request=async(action,payload)=>{calls.push([action,payload]);return {text:'Esta frase.',changes:['Concordancia.']};};
  await section.correct();
  assert.equal(section.draft.text,'Antes. Este frase. Después.');
  assert.equal(calls[0][0],'study-correct');assert.equal(calls[0][1].text,'Este frase.');
  section.applyCorrection();assert.equal(section.draft.text,'Antes. Esta frase. Después.');
  section.undoCorrection();assert.equal(section.draft.text,'Antes. Este frase. Después.');
});
test('Una respuesta tardía no reemplaza cambios manuales ni otro borrador',async()=>{
  const section=editor('Este frase.');let resolve;
  section.request=()=>new Promise(r=>resolve=r);
  let pending=section.correct();section.draft.text='Mi texto nuevo.';
  resolve({text:'Esta frase.',changes:[]});await pending;section.applyCorrection();
  assert.equal(section.draft.text,'Mi texto nuevo.');
  section.correction=null;pending=section.correct();section.draft={text:'Otra nota.'};
  resolve({text:'Algo distinto.',changes:[]});await pending;section.applyCorrection();
  assert.equal(section.draft.text,'Otra nota.');
});
test('Deshacer nunca borra una edición posterior y descartar nunca cambia el texto',async()=>{
  const section=editor('Este frase.');section.request=async()=>({text:'Esta frase.',changes:[]});
  await section.correct();section.correction=null;section.applyCorrection();assert.equal(section.draft.text,'Este frase.');
  await section.correct();section.applyCorrection();section.draft.text='Esta frase. Mi añadido.';
  section.undoCorrection();assert.equal(section.draft.text,'Esta frase. Mi añadido.');
});
test('El límite evita consultas y un fallo de conexión conserva el borrador',async()=>{
  const section=editor('a'.repeat(6001));section.request=()=>assert.fail('No consultar un texto demasiado largo');
  await section.correct();assert.match(section.correction.error,/6.000/);
  section.draft.text='Mi frase.';section.request=async()=>{throw new Error('Sin conexión');};
  await section.correct();assert.equal(section.draft.text,'Mi frase.');assert.equal(section.correction.error,'Sin conexión');assert.equal(section.correction.pending,false);
});
test('La propuesta y los comentarios son texto escapado, nunca HTML ejecutable',()=>{
  const section=editor('<img src=x>');const target={};section.main.querySelector=()=>target;
  section.correction={draft:section.draft,before:section.draft.text,original:section.draft.text,result:{text:'<script>mal</script>',changes:['<img src=x onerror=alert(1)>']}};
  proto.renderCorrection.call(section);
  assert(!target.innerHTML.includes('<script>'));assert(!target.innerHTML.includes('<img '));assert(target.innerHTML.includes('&lt;script&gt;'));
});

test('Notes use the saved loop preference, retain custom pauses and finish when disabled',()=>{
  const {Player}=require('../web/audio-loop.js');
  const audio={currentTime:0,addEventListener(){},removeAttribute(){},load(){},pause(){},play(){return Promise.resolve();}};
  const player=new Player({audio,pauseSource:s=>`pause:${s}`});
  let looping=true;
  const section=Object.assign(Object.create(proto),{doc:{id:'note-test',title:'Mi nota',narration:[{id:0,phrase:'Hola.',pauseAfter:2},{id:1,phrase:'Hasta luego.'}]},
    loop:player,getLoop:()=>looping,getSpeed:()=> 'natural',activate(){},audioSource:(doc,entry)=>`${doc.id}/${entry.id}.wav`});
  section.start();assert.equal(audio.src,'note-test/0.wav');
  player.advance();assert.equal(audio.src,'pause:2');player.advance();assert.equal(player.index,1);
  player.advance();assert.equal(player.index,0);assert.equal(player.cycle,2);assert.equal(player.status,'playing');
  player.pause();looping=false;section.configureLoop();assert.equal(player.status,'paused');
  player.resume();player.advance();player.advance();player.advance();assert.equal(player.status,'ended');
  section.start(1);assert.equal(player.index,1);player.advance();assert.equal(player.status,'ended');
});
