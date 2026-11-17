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
