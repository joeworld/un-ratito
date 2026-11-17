const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const dictionary=require('../web/dictionary.js');
const data=require('../web/data.js');
const chunks=new Map();
function load(id){
  if(!chunks.has(id))vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../web/dictionary',`${String(id).padStart(2,'0')}.js`),'utf8'),{RatitoDictionary:{register:(n,chunk)=>chunks.set(n,chunk)}});
  return chunks.get(id);
}
const engine=dictionary.create(async id=>load(id));

test('los datos se cargan por fragmentos y el índice coincide con el generador',()=>{
  let words=0;
  for(let i=0;i<64;i++){
    for(const [word,record] of Object.entries(load(i))){
      assert.equal(dictionary.bucket(word),i,word);
      assert.equal(dictionary.normalize(word),word);
      assert(dictionary.valid(word),word);
      assert(record.length>0,word);words++;
    }
  }
  const manifest=require('../web/dictionary/manifest.json');
  assert.equal(words,manifest.wordsAndForms);
  assert(manifest.dataBytes<40_000_000);
});
test('resuelve conjugaciones, género, plurales y ambigüedades sin perder el lema',async()=>{
  const words=async query=>(await engine.lookup(query)).entries.map(e=>e.word);
  assert.deepEqual(await words('VIVIENDAS'),['vivienda']);
  const went=await words('fuimos');assert(went.includes('ir'));assert(went.includes('ser'));
  assert.equal((await words('buena'))[0],'bueno');
  assert.equal((await engine.lookup('currar')).entries[0].senses[0][1],'Trabajar.');
});
test('las tildes exactas prevalecen y la ñ nunca se confunde con la n',async()=>{
  assert.equal((await engine.lookup('té')).entries[0].word,'té');
  assert.equal((await engine.lookup('te')).entries[0].word,'te');
  assert.equal((await engine.lookup('año')).entries[0].word,'año');
  assert.equal((await engine.lookup('ano')).entries[0].word,'ano');
  const approximate=await engine.lookup('gimnásio');
  assert(approximate.approximate);assert.equal(approximate.entries[0].word,'gimnasio');
});
test('reconoce pronombres unidos y solo propone raíces verbales existentes',async()=>{
  for(const word of ['decírmelo','dímelo']){
    const result=await engine.lookup(word);assert(result.derived);
    assert.deepEqual(result.entries.map(e=>e.word),['decir']);
  }
  assert((await engine.lookup('habérseme')).entries.some(e=>e.word==='haber'));
  assert((await engine.lookup('oírla')).entries.some(e=>e.word==='oír'));
  assert.equal((await engine.lookup('inexistentezzzmelo')).entries.length,0);
});
test('cada palabra de las 1100 frases tiene una entrada o raíz consultable',async()=>{
  const words=new Set(data.entries.flatMap(e=>e.phrase.toLowerCase().match(/[\p{L}\p{M}]+/gu)||[]));
  const missing=[];
  for(const word of words)if(!(await engine.lookup(word)).entries.length)missing.push(word);
  assert.deepEqual(missing,[]);
});
test('limita remisiones cíclicas, distingue falta de datos y errores de lectura',async()=>{
  const cyclic=dictionary.create(async()=>({uno:'dos',dos:'uno'}));
  assert.deepEqual((await cyclic.lookup('uno')).entries,[]);
  const broken=dictionary.create(async()=>{throw new Error('archivo ausente');});
  await assert.rejects(broken.lookup('casa'),/archivo ausente/);
  for(const word of ['', '<script>', 'a'.repeat(101)])assert((await engine.lookup(word)).invalid);
  assert.equal((await engine.lookup('zzzinexistente')).entries.length,0);
});
