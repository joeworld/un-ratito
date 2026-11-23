const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const core=require('../web/core.js');
function setup({offline=false,stored={},saved=[]}={}){
  const local=new Map(Object.entries(stored));let remote=core.cleanState({saved}),online=!offline;
  const posts=[],events={};
  const context={console,JSON,Promise,TypeError,AbortSignal,Event,queueMicrotask,structuredClone,
    RatitoWebConfig:{version:'test'},navigator:{onLine:!offline,userActivation:{isActive:false}},
    localStorage:{getItem:key=>local.get(key)||null,setItem:(key,value)=>local.set(key,value),removeItem:key=>local.delete(key)},
    location:{replace:()=>assert.fail('Unexpected login redirect')},
    document:{head:{append(){}},createElement:()=>({}),querySelector:()=>null,addEventListener:(name,cb)=>events[name]=cb,dispatchEvent(){}},
    addEventListener:(name,cb)=>events[name]=cb,
    fetch:async(url,options)=>{
      if(!online)throw new TypeError('Offline');
      if(options.method==='POST'){
        const change=JSON.parse(options.body);posts.push(change);
        for(const [key,value] of Object.entries(change.set))remote[key]=value&&typeof value==='object'?{...remote[key],...value}:value;
        for(const key of ['saved','learned','words'])if(change[key])remote[key]=[...new Set([...remote[key].filter(v=>!change[key].remove.includes(v)),...change[key].add])];
      }
      return {ok:true,status:200,json:async()=>({state:structuredClone(remote)})};
    }};
  context.window=context;vm.createContext(context);vm.runInContext(fs.readFileSync('web/web-client.js','utf8'),context);
  return {web:context.RatitoWeb,local,posts,events,setOnline(value){online=value;context.navigator.onLine=value;},get remote(){return remote;},set remote(value){remote=value;}};
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));
test('Web favourites merge with another device without sending a stale full list',async()=>{
  const app=setup({saved:[1]});await app.web.ready;
  app.remote.saved.push(3);const state=app.web.state;state.saved.push(2);app.web.save(state);await settle();
  assert.deepEqual(app.remote.saved,[1,3,2]);
  assert.deepEqual(app.posts[0].saved,{add:[2],remove:[]});
  assert.deepEqual([...app.web.state.saved],[1,3,2]);
});
test('Offline preference changes survive a reload and synchronise after reconnecting',async()=>{
  const initial=core.cleanState({saved:[1]});
  const app=setup({offline:true,stored:{'ur-web-state':JSON.stringify(initial)}});await app.web.ready;
  const state=app.web.state;state.dailyCount=12;state.saved.push(2);app.web.save(state);await settle();
  assert.equal(JSON.parse(app.local.get('ur-web-pending')).length,1);
  const reopened=setup({saved:[1,3],stored:Object.fromEntries(app.local)});await reopened.web.ready;
  assert.equal(reopened.remote.dailyCount,12);assert.deepEqual(reopened.remote.saved,[1,3,2]);
  assert.deepEqual(JSON.parse(reopened.local.get('ur-web-pending')),[]);
});
test('A second edit during synchronisation is retained and eventually saved',async()=>{
  const app=setup();await app.web.ready;
  let state=app.web.state;state.saved=[5];app.web.save(state);
  state=app.web.state;state.saved=[5,6];state.audioSettings.speed='slow';app.web.save(state);
  await settle();await settle();
  assert.deepEqual(app.remote.saved,[5,6]);assert.equal(app.remote.audioSettings.speed,'slow');
  assert.deepEqual(JSON.parse(app.local.get('ur-web-pending')),[]);
});
