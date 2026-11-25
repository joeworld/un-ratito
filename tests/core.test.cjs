const {test}=require('node:test');
const assert=require('node:assert/strict');
const core=require('../web/core.js');
const data=require('../web/data.js');
const originals=require('./originales_v1.json');

test('1100 frases completas, originales conservadas y 300 nuevas de cada nivel avanzado',()=>{
  assert.equal(data.entries.length,1100);
  assert.equal(data.categories.length,20);
  assert.equal(new Set(data.entries.map(e=>core.normalize(e.phrase))).size,1100);
  assert.equal(new Set(data.entries.map(e=>e.id)).size,1100);
  assert.equal(data.counts.C1,300);assert.equal(data.counts.C2,300);
  for(const level of data.levels)assert(data.counts[level]>=25);
  for(const old of originals){
    const now=data.entries.find(e=>e.id===old.id);
    for(const key of ['id','phrase','meaning','category','dialogue'])assert.deepEqual(now[key],old[key]);
    assert.equal(now.originalRegister,old.register);
  }
  for(const category of data.categories)assert.equal(data.entries.filter(e=>e.category===category.id).length,55);
  for(const entry of data.entries){
    for(const key of ['phrase','meaning','english','level','register','usage','focus','ipa'])assert(entry[key],`${entry.id}: ${key}`);
    assert.equal(entry.dialogue.length,2);
    assert(data.categories.some(c=>c.id===entry.category));
    assert(['Formal','Informal','Ambos'].includes(entry.register));
    assert(entry.pronunciationTips.length);
    assert(entry.audio.natural&&entry.audio.slow);
  }
});
test('rotación de todos los niveles: cinco al día, cobertura completa y continuidad en el límite',()=>{
  for(const level of ['',...data.levels]){
    const sequence=core.rotation(data,level),seen=new Set(),dailyIds=[];
    assert.deepEqual(core.rotation(data,level),sequence);
    for(let day=0;day<Math.ceil(sequence.length/5)+1;day++){
      const date=core.dateKey(new Date(2026,0,1+day,12));
      const items=core.daily(sequence,'2026-01-01',date);
      assert.equal(items.length,5);assert.equal(new Set(items.map(e=>e.id)).size,5);
      if(level)assert(items.every(e=>e.level===level));
      items.forEach(e=>{seen.add(e.id);dailyIds.push(e.id);});
    }
    assert.equal(seen.size,sequence.length);
    assert.equal(new Set(dailyIds.slice(0,sequence.length)).size,sequence.length);
    assert.deepEqual(dailyIds.slice(sequence.length,sequence.length+5),sequence.slice(0,5).map(e=>e.id));
  }
  assert.deepEqual(core.daily([],'2026-01-01'),[]);
});
test('fecha local estable y cambios de horario sin saltos',()=>{
  process.env.TZ='Europe/Madrid';
  assert.equal(core.dateKey(new Date('2026-11-16T23:30:00Z')),'2026-11-17');
  assert.equal(core.ordinal('2026-03-30')-core.ordinal('2026-03-29'),1);
  assert.equal(core.ordinal('2026-10-26')-core.ordinal('2026-10-25'),1);
  assert.equal(core.ordinal('2028-03-01')-core.ordinal('2028-02-28'),2);
  assert(Number.isNaN(core.ordinal('2026-02-30')));
  const sequence=core.rotation(data);
  assert.deepEqual(core.daily(sequence,'2026-11-17','2026-11-16'),sequence.slice(0,5));
  assert.notDeepEqual(core.daily(sequence,'2026-11-17','2026-11-17'),core.daily(sequence,'2026-11-17','2026-11-18'));
});
test('búsqueda combinada por texto, inglés, nivel, tema y favoritas',()=>{
  assert(core.filter(data.entries,{query:'QUE TAL'}).some(e=>e.phrase==='¿Qué tal?'));
  assert(core.filter(data.entries,{query:'bateria'}).some(e=>e.phrase.includes('batería')));
  assert.equal(core.filter(data.entries,{category:'casa'}).length,55);
  assert.equal(core.filter(data.entries,{category:'casa',level:'C2'}).length,15);
  assert.deepEqual(core.filter(data.entries,{saved:[]}),[]);
  assert.equal(core.filter(data.entries,{saved:[1,1100]}).length,2);
  assert.equal(core.filter(data.entries,{saved:[1,1100],level:'C2'}).length,1);
  assert(core.filter(data.entries,{query:data.entries[0].english}).some(e=>e.id===1));
  assert.equal(core.filter(data.entries,{query:'zzzznoexiste'}).length,0);
});
test('paginación cubre toda la colección y sus límites',()=>{
  const ids=[];
  for(let page=1;page<=55;page++)ids.push(...core.paginate(data.entries,page).items.map(e=>e.id));
  assert.equal(new Set(ids).size,1100);
  assert.equal(core.paginate(data.entries,999).page,55);
  assert.equal(core.paginate(data.entries,0).page,1);
  assert.equal(core.paginate([],1).totalPages,1);
  assert.equal(core.paginate(data.entries.filter(e=>e.category==='casa'),3).items.length,15);
});
test('migra el progreso original, conserva nuevos IDs y valida preferencias',()=>{
  const state=core.cleanState({version:1,startDate:'2026-02-31',saved:[1,1,2,'3',null,501,1100,1101,-1],learned:'bad'},'2026-11-17');
  assert.deepEqual(state,{listening:{voice:'davefx',ambience:'none',voiceVolume:100,ambienceVolume:45,sleepMinutes:0},savedFolders:{},phraseFolders:{},audioTextHidden:false,familySettings:{conjugations:2,subjunctives:2,person:'varied',autoSave:false},version:3,startDate:'2026-11-17',dailyCount:5,dailyAnchor:{date:'2026-11-17',offset:0},dailyPlayback:{repetitions:3,loop:true},textSize:'normal',saved:[1,2,501,1100],learned:[],words:[],level:'',showEnglish:false,viewMode:'compact',audioSettings:{speed:'natural',pause:2,transition:5}});
  assert.equal(core.cleanState({level:'C2',showEnglish:false}).level,'C2');
  assert.equal(core.cleanState({level:'C2',showEnglish:false}).showEnglish,false);
  assert.equal(core.cleanState({level:'C3'}).level,'');
});
test('dictado tolera tildes y puntuación, distingue ñ y palabras omitidas o añadidas',()=>{
  assert(core.compareWords('¿Qué tal?','que tal').exact);
  assert(!core.compareWords('año','ano').exact);
  assert.equal(core.compareWords('me viene bien','me bien').differences,1);
  assert(!core.compareWords('me viene bien','me viene muy bien').exact);
});

test('Las palabras favoritas se normalizan sin alterar las frases guardadas',()=>{
  const value=core.cleanState({words:[' CAFÉ ','cafe\u0301','echar   humo','<script>',3,''],saved:[7]});
  assert.deepEqual(value.words,['café','echar humo']);assert.deepEqual(value.saved,[7]);
  assert.deepEqual(core.cleanState({words:null}).words,[]);
});


test('La cantidad diaria respeta los límites, evita duplicados y recorre el nivel completo',()=>{
  for(const level of ['',...data.levels])for(const count of [1,3,7,12,30]){
    const sequence=core.rotation(data,level),seen=new Set();
    for(let day=0;day<Math.ceil(sequence.length/count);day++){
      const items=core.daily(sequence,'2026-01-01',core.dateKey(new Date(2026,0,1+day,12)),count);
      assert.equal(items.length,Math.min(count,sequence.length));
      assert.equal(new Set(items.map(e=>e.id)).size,items.length);
      items.forEach(e=>seen.add(e.id));
    }
    assert.equal(seen.size,sequence.length);
  }
  assert.deepEqual(core.daily([1,2],'2026-01-01','2026-01-01',30),[1,2]);
  for(const invalid of [null,'12',NaN,Infinity,3.5,true])assert.equal(core.cleanDailyCount(invalid),5);
  assert.equal(core.cleanDailyCount(100),30);assert.equal(core.cleanDailyCount(0),1);
});
test('Cambiar la cantidad conserva las frases de hoy y continúa sin saltos al día siguiente',()=>{
  const sequence=core.rotation(data),today='2026-11-18';
  let state=core.cleanState({startDate:'2026-11-01',saved:[42],learned:[17]});
  const selection=(s,date=today)=>core.daily(sequence,s.dailyAnchor.date,date,s.dailyCount,s.dailyAnchor.offset);
  const original=selection(state);
  state=core.changeDailyCount(state,12,today);
  assert.deepEqual(selection(state).slice(0,5),original);
  assert.deepEqual(selection(state,'2026-11-19'),sequence.slice(97,109));
  state=core.changeDailyCount(state,3,today);assert.deepEqual(selection(state),original.slice(0,3));
  state=core.changeDailyCount(state,5,today);assert.deepEqual(selection(state),original);
  assert.deepEqual(state.saved,[42]);assert.deepEqual(state.learned,[17]);
  assert.deepEqual(core.cleanState(JSON.parse(JSON.stringify(state))),state);
});
test('Las preferencias antiguas conservan los valores predeterminados y rechazan datos inválidos',()=>{
  const state=core.cleanState({startDate:'2026-11-01',dailyCount:'30',dailyAnchor:{date:'bad',offset:20},dailyPlayback:{repetitions:true,loop:'no'},textSize:'huge'});
  assert.equal(state.dailyCount,5);assert.deepEqual(state.dailyAnchor,{date:'2026-11-01',offset:0});
  assert.deepEqual(state.dailyPlayback,{repetitions:3,loop:true});assert.equal(state.textSize,'normal');
  assert.deepEqual(core.cleanDailyPlayback({repetitions:99,loop:false}),{repetitions:5,loop:false});
});

test('family settings persist and mixed favourites stay grouped by their original phrase',()=>{
  const settings={conjugations:0,subjunctives:3,person:'vosotros',autoSave:true};
  assert.deepEqual(core.cleanState({familySettings:settings}).familySettings,settings);
  assert.deepEqual(core.cleanFamilySettings({conjugations:true,subjunctives:99,person:'bad'}),{conjugations:2,subjunctives:5,person:'varied',autoSave:false});
  const entries=[{id:1},{id:2},{id:3}],variants=[{id:'variant-a',parent:1,saved:true},{id:'variant-b',parent:2,saved:false},{id:'variant-c',parent:2,saved:true}];
  assert.deepEqual(core.savedFamily(entries,[1,3],variants).map(e=>e.id),[1,'variant-a','variant-c',3]);
  assert.deepEqual(core.cleanState({saved:['variant-a',1]}).saved,[1]);
});

test('Las carpetas conservan las frases originales y las variantes, con una sola ubicación',()=>{
  const variant={id:'variant-'+'a'.repeat(24),parent:1,saved:true},folder='folder-12345678';
  const state=core.cleanState({saved:[1,2],savedFolders:{[folder]:'  En   casa  '},phraseFolders:{1:folder,[variant.id]:folder},audioTextHidden:true});
  const rows=core.savedFamily([{id:1},{id:2}],state.saved,[variant]);
  assert.equal(state.savedFolders[folder],'En casa');assert.equal(state.audioTextHidden,true);
  assert.deepEqual(core.inFolder(rows,state,folder).map(e=>e.id),[1,variant.id]);
  assert.deepEqual(core.inFolder(rows,state,'general').map(e=>e.id),[2]);
  delete state.savedFolders[folder];const deleted=core.cleanState(state);
  assert.deepEqual(deleted.saved,[1,2]);assert.deepEqual(deleted.phraseFolders,{});
  assert.equal(core.inFolder(rows,deleted,'general').length,3);
});
test('Los datos de carpetas inválidos no cambian Guardadas',()=>{
  const state=core.cleanState({saved:[4],savedFolders:{'__proto__':'bad','folder-12345678':'Bien'},phraseFolders:{0:'folder-12345678',1101:'folder-12345678',4:'missing',5:null}});
  assert.deepEqual(state.saved,[4]);assert.deepEqual(state.phraseFolders,{});assert.equal(Object.keys(state.savedFolders).length,1);
});
