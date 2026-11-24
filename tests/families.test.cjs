const {test}=require('node:test');const assert=require('node:assert/strict');const vm=require('node:vm');const fs=require('node:fs');
const context={};vm.runInNewContext(fs.readFileSync('web/families.js','utf8'),context);const proto=context.RatitoFamilies.Section.prototype;
function section(){return Object.assign(Object.create(proto),{parent:{id:1,phrase:'Original'},entries:[],loaded:true,busy:false,error:'',selected:new Set(),dialog:{open:true,querySelector:()=>({})},getState:()=>({familySettings:{conjugations:2,subjunctives:2,person:'varied',autoSave:false}}),render:()=>{},onChange:()=>{},announce:()=>{},updateSelection:()=>{}});}
test('La generación es explícita y no guarda salvo que se configure',async()=>{
 const s=section(),calls=[];s.request=async(action,data)=>{calls.push({action,data});return action==='family-list'?[]:{entries:[{id:'v',parent:1,saved:data.autoSave}],generated:['v']};};
 await s.load();assert.equal(calls[0].action,'family-list');await s.generate();assert.equal(calls[1].data.autoSave,false);assert(s.selected.has('v'));
 s.getState=()=>({familySettings:{conjugations:1,subjunctives:0,person:'yo',autoSave:true}});await s.generate();assert.equal(calls[2].data.autoSave,true);assert.equal(s.selected.size,0);
});
test('No hay consultas duplicadas ni resultados seleccionados en otra familia',async()=>{
 const s=section();let resolve,calls=0;s.request=()=>{calls++;return new Promise(r=>resolve=r);};const request=s.generate();await s.generate();assert.equal(calls,1);
 s.parent={id:2};resolve({entries:[{id:'v',parent:1,saved:false}],generated:['v']});await request;assert.equal(s.selected.size,0);assert.equal(s.parent.id,2);assert.equal(s.entries.length,1);
});
test('Sin conexión se conservan las variantes y la selección',async()=>{
 const s=section();s.entries=[{id:'v',parent:1,saved:false}];s.selected.add('v');s.request=async()=>{throw new Error('Sin conexión');};
 await s.generate();assert.equal(s.entries.length,1);assert.equal(s.error,'Sin conexión');await s.saveSelected();assert(s.selected.has('v'));assert.equal(s.saving,false);
});
test('No se permite pedir cero variantes',async()=>{
 const s=section();s.getState=()=>({familySettings:{conjugations:0,subjunctives:0}});s.request=()=>assert.fail('No enviar');await s.generate();assert.match(s.error,/al menos una/);
});
test('Las propuestas y su forma gramatical se muestran como texto',()=>{
 const s=section();s.dialog={querySelector:()=>null};s.getState=()=>({familySettings:{conjugations:2,subjunctives:2}});context.RatitoSettings={familyFields:()=>''};
 s.entries=[{id:'variant-test',parent:1,kind:'conjugation',phrase:'<img src=x onerror=mal()>',form:'<script>mal()</script>',usage:'<b>texto</b>'}];s.render=proto.render;s.render();assert(!s.dialog.innerHTML.includes('<img'));assert(!s.dialog.innerHTML.includes('<script>'));assert(s.dialog.innerHTML.includes('&lt;img'));
});

test('Cancelar la elección de carpeta no guarda variantes; elegirla archiva toda la selección',async()=>{
 const s=section();s.entries=[{id:'v',parent:1,saved:false}];s.selected.add('v');let calls=0,filed;
 s.request=async()=>{calls++;return [{id:'v',parent:1,saved:true}];};s.chooseFolder=async()=>null;
 await s.saveSelected();assert.equal(calls,0);assert(s.selected.has('v'));assert.equal(s.saving,false);
 s.chooseFolder=async()=> 'folder-12345678';s.onFiled=(ids,folder)=>filed={ids:[...ids],folder};await s.saveSelected();
 assert.equal(calls,1);assert.deepEqual(filed,{ids:['v'],folder:'folder-12345678'});assert.equal(s.selected.size,0);
});
