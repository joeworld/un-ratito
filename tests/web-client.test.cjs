const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const core=require('../web/core.js');
function setup({offline=false,stored={},saved=[],shadowing=null}={}){
  const local=new Map(Object.entries(stored));let remote=core.cleanState({saved}),online=!offline;
  const posts=[],events={},cached=new Map();
  const cache={put:async(key,value)=>cached.set(key,value.clone()),match:async key=>cached.get(typeof key==='string'?key:key.url)?.clone(),keys:async()=>[...cached.keys()].map(url=>({url})),delete:async key=>cached.delete(typeof key==='string'?key:key.url)};
  const context={console,JSON,Promise,TypeError,AbortSignal,Event,queueMicrotask,structuredClone,Response,TextEncoder,crypto:require("node:crypto").webcrypto,caches:{open:async()=>cache,match:cache.match},
    RatitoWebConfig:{version:'test'},navigator:{onLine:!offline,userActivation:{isActive:false}},
    localStorage:{getItem:key=>local.get(key)||null,setItem:(key,value)=>local.set(key,value),removeItem:key=>local.delete(key)},
    location:{replace:()=>assert.fail('Unexpected login redirect')},
    document:{head:{append(){}},createElement:()=>({}),querySelector:()=>null,addEventListener:(name,cb)=>events[name]=cb,dispatchEvent(){}},
    addEventListener:(name,cb)=>events[name]=cb,
    fetch:async(url,options)=>{
      if(!online)throw new TypeError('Offline');
      if(url.endsWith('/shadowing'))return {ok:true,status:200,json:async()=>({result:await shadowing(JSON.parse(options.body))})};
      if(options.method==='POST'){
        const change=JSON.parse(options.body);posts.push(change);
        for(const [key,value] of Object.entries(change.set))remote[key]=value&&typeof value==='object'?{...remote[key],...value}:value;
        for(const key of ['saved','learned','words'])if(change[key])remote[key]=[...new Set([...remote[key].filter(v=>!change[key].remove.includes(v)),...change[key].add])];
      }
      remote=core.cleanState(remote);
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

test('Opening the offline app without changes does not enqueue a fictitious save',async()=>{
  const initial=core.cleanState({saved:[1]});const app=setup({offline:true,stored:{'ur-web-state':JSON.stringify(initial)}});
  await app.web.ready;app.web.save(app.web.state);await settle();
  assert.deepEqual(JSON.parse(app.local.get('ur-web-pending')),[]);
});


test('Saving a note refreshes the offline shelf and makes its text readable without a server',async()=>{
  let note=null;
  const app=setup({shadowing:async message=>{
    if(message.action==='note-save')return note={id:'note-test',title:message.title,text:message.text,revision:1};
    if(message.action==='notes-list')return {notes:note?[note]:[],page:1,pages:1,total:note?1:0,voice:true};
    throw new Error('Unexpected request');
  }});
  await app.web.ready;
  await app.web.request('notes-list',{});
  await app.web.request('note-save',{title:'Mi nota',text:'Hoy vamos al mercado.'});
  app.setOnline(false);
  const list=await app.web.request('notes-list',{query:'',page:1,trash:false});
  const doc=await app.web.request('note-get',{id:'note-test'});
  assert.equal(list.notes[0].title,'Mi nota');assert.equal(doc.text,'Hoy vamos al mercado.');
});

test('Las carpetas y los movimientos se sincronizan por frase sin borrar cambios de otro dispositivo',async()=>{
  const app=setup({saved:[1,2]});await app.web.ready;
  app.remote.savedFolders={'folder-abcdefgh':'Trabajo'};app.remote.phraseFolders={'2':'folder-abcdefgh'};
  const state=app.web.state;state.savedFolders={'folder-12345678':'Casa'};state.phraseFolders={'1':'folder-12345678'};app.web.save(state);await settle();
  assert.deepEqual(app.remote.savedFolders,{'folder-abcdefgh':'Trabajo','folder-12345678':'Casa'});
  assert.deepEqual(app.remote.phraseFolders,{'1':'folder-12345678','2':'folder-abcdefgh'});
  const moved=app.web.state;delete moved.phraseFolders['1'];delete moved.savedFolders['folder-12345678'];app.web.save(moved);await settle();
  assert.deepEqual(app.remote.phraseFolders,{'2':'folder-abcdefgh'});assert.deepEqual(app.remote.saved,[1,2]);
  assert.deepEqual(app.posts[1].set.phraseFolders,{'1':null});
});
test('Crear una carpeta y mover una frase sin conexión se conserva al volver a abrir',async()=>{
  const initial=core.cleanState({saved:[1]});const app=setup({offline:true,stored:{'ur-web-state':JSON.stringify(initial)}});await app.web.ready;
  const state=app.web.state;state.savedFolders={'folder-12345678':'Repasar'};state.phraseFolders={'1':'folder-12345678'};app.web.save(state);await settle();
  const reopened=setup({saved:[1,2],stored:Object.fromEntries(app.local)});await reopened.web.ready;
  assert.deepEqual(reopened.remote.phraseFolders,{'1':'folder-12345678'});assert.deepEqual(reopened.remote.saved,[1,2]);
});
