const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const context={window:{},Map};vm.runInNewContext(fs.readFileSync('web/shadowing.js','utf8'),context);
const {Section}=context.window.RatitoShadowing;
test('Prepara el siguiente párrafo después de cargar el actual, incluso desde otra sección',()=>{
  const calls=[],section={isCurrent:()=>true,isVisible:()=>false,loop:{active:true,items:[{id:0,end:3},{id:3,end:6}]},doc:{id:'pdf-test'},state:{preferences:{speed:'natural'}},persistPosition:()=>{},source:(...args)=>{calls.push(args);return Promise.resolve('audio.wav');}};
  const snapshot={status:'playing',index:0,loading:true};
  Section.prototype.update.call(section,snapshot);assert.equal(calls.length,0);
  snapshot.loading=false;Section.prototype.update.call(section,snapshot);
  assert.deepEqual(calls,[['pdf-test',3,'natural',6]]);
  Section.prototype.update.call(section,snapshot);assert.equal(calls.length,1);
  section.state.preferences.speed='slow';Section.prototype.update.call(section,snapshot);assert.deepEqual(calls[1],['pdf-test',3,'slow',6]);
  snapshot.status='paused';section.state.preferences.speed='natural';Section.prototype.update.call(section,snapshot);assert.equal(calls.length,2);
});

test('El editor conserva marcas y párrafos al volver a abrir un documento',()=>{
  assert.equal(context.window.RatitoShadowing.editorText([{text:'Echar humo',paragraph:0,pauseAfter:.5},{text:'tener actividad.',paragraph:0},{text:'Otro día.',paragraph:1}]),'Echar humo [pausa 0.5s] tener actividad.\n\nOtro día.');
});
test('La vista previa nunca modifica el punto de lectura ni prepara audio del documento',()=>{
  const section={previewing:true,isVisible:()=>false,persistPosition:()=>assert.fail('No guardar una prueba')};
  Section.prototype.persistPosition.call(section,{status:'playing'});
  Section.prototype.update.call(section,{status:'playing'});
});

test('Un documento largo se edita en tramos acotados sin saltarse ninguna frase',()=>{
  const segments=Array.from({length:20000},(_,i)=>({text:`Frase ${i}.`,paragraph:Math.floor(i/13)}));
  const section={doc:{id:'pdf-long',title:'Lectura larga',segments,count:segments.length},isCurrent:()=>false,state:{positions:{'pdf-long':{index:9000}}},render:()=>{}};
  Section.prototype.beginEdit.call(section);
  let end=0;for(const chunk of section.editor.chunks){assert.equal(chunk.start,end);assert(chunk.end-chunk.start<=40);end=chunk.end;}
  assert.equal(end,segments.length);
  const current=section.editor.chunks[section.editor.page];assert(current.start<=9000&&current.end>9000);
});

test('Las pausas sugeridas son un borrador y no reemplazan cambios hechos durante la consulta',async()=>{
  let resolve;const chunk={text:'Hola mundo.'},editor={chunks:[chunk],page:0};
  const section={editor,suggesting:false,editSaving:false,captureEdit:()=>{},stopPreview:()=>{},editorMessage:()=>{},renderEditor:()=>{},request:()=>new Promise(r=>resolve=r),announce:()=>{},isVisible:()=>false};
  const first=Section.prototype.suggestPauses.call(section);chunk.text='Mi cambio manual.';
  resolve({text:'Hola [pausa 1s] mundo.',count:1});await first;
  assert.equal(chunk.text,'Mi cambio manual.');assert.equal(section.suggesting,false);
  const second=Section.prototype.suggestPauses.call(section);resolve({text:'Mi [pausa 1s] cambio manual.',count:1});await second;
  assert.equal(chunk.beforeSuggestion,'Mi cambio manual.');assert.equal(chunk.text,'Mi [pausa 1s] cambio manual.');
});

test('Abrir una historia conserva el audio de frases y detiene solo la lectura anterior',async()=>{
  let current=false,stopped=0,persisted=0;
  const section={stories:[{id:'one'},{id:'two'}],openRevision:0,isVisible:()=>false,isCurrent:()=>current,
    loop:{snapshot:()=>({}),stop:()=>stopped++},persistPosition:()=>persisted++,state:{positions:{}}};
  await Section.prototype.open.call(section,'one');
  assert.equal(section.doc.id,'one');assert.equal(stopped,0);assert.equal(persisted,0);
  current=true;await Section.prototype.open.call(section,'two');
  assert.equal(section.doc.id,'two');assert.equal(stopped,1);assert.equal(persisted,1);
});
