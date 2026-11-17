const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const code=fs.readFileSync(path.join(__dirname,'../web/desktop.js'),'utf8');
function context(search,transport=true){
  const messages=[];
  const sandbox={window:{},location:{search},URLSearchParams,setTimeout,clearTimeout};
  if(transport)sandbox.window.chrome={webview:{postMessage:m=>messages.push(m)}};
  vm.runInNewContext(code,sandbox);
  return {...sandbox,messages};
}
test('El navegador y Linux no esperan a WebView2',async()=>{
  const c=context('');await c.window.RatitoDesktop.ready;
  assert.equal(c.window.RatitoDesktop.windows,false);
  assert.equal(c.messages.length,0);
});
test('Windows espera al progreso nativo y envía solo por WebView2',async()=>{
  const c=context('?desktop=windows');
  assert.equal(c.messages[0].type,'initialize');
  const state={saved:[1,500],level:'C2',pinned:false};
  c.window.RatitoDesktop.receive({type:'ready',state,warning:null,capabilities:{recording:true}});
  await c.window.RatitoDesktop.ready;
  assert.equal(c.window.NATIVE_STATE,state);
  c.window.RatitoDesktop.send({type:'record-stop',request:'r1'});
  assert.equal(c.messages[1].bridge,'un-ratito');
  let saved; c.window.nativeSaveResult=value=>{saved=value;};
  c.window.RatitoDesktop.receive({type:'saved',success:false});
  assert.equal(saved,false);
});
test('Si falta el puente Windows, el arranque falla sin usar otro progreso',async()=>{
  const c=context('?desktop=windows',false);
  await assert.rejects(c.window.RatitoDesktop.ready,/WebView2/);
  assert.equal(c.window.NATIVE_STATE,undefined);
});
