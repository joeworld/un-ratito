(function (root) {
  'use strict';
  const DAY = 86400000;
  const normalize = text => String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es').trim();
  function dateKey(date = new Date()) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }
  function ordinal(key) {
    if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return NaN;
    const [y, m, d] = key.split('-').map(Number);
    const date = new Date(0);
    date.setUTCFullYear(y, m - 1, d);
    date.setUTCHours(0, 0, 0, 0);
    return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
      ? date.getTime() / DAY : NaN;
  }
  function cleanAudioSettings(value) {
    const source=value&&typeof value==='object'?value:{};
    const seconds=(n,min,max,fallback)=>typeof n==='number'&&Number.isFinite(n)?Math.max(min,Math.min(max,Math.round(n))):fallback;
    const pause=seconds(source.pause,1,10,2);
    return {speed:['slow','natural','fast'].includes(source.speed)?source.speed:'natural',pause,
      transition:Math.max(pause+1,seconds(source.transition,2,30,5))};
  }
  function cleanListening(value){
    const s=value&&typeof value==='object'?value:{};
    const volume=(key,fallback)=>Number.isFinite(s[key])?Math.max(0,Math.min(100,Math.round(s[key]))):fallback;
    return {voice:s.voice==='carlfm'?'carlfm':'davefx',ambience:['rain','drizzle','storm','hail'].includes(s.ambience)?s.ambience:'none',voiceVolume:volume('voiceVolume',100),ambienceVolume:volume('ambienceVolume',45),sleepMinutes:[0,15,30,60,90,120].includes(s.sleepMinutes)?s.sleepMinutes:0};
  }
  function cleanDailyCount(value){return Number.isInteger(value)?Math.max(1,Math.min(30,value)):5;}
  function cleanDailyPlayback(value){
    const source=value&&typeof value==='object'?value:{};
    return {repetitions:Number.isInteger(source.repetitions)?Math.max(1,Math.min(5,source.repetitions)):3,loop:source.loop!==false};
  }
  function cleanFamilySettings(value){
    const source=value&&typeof value==='object'?value:{};
    const count=key=>Number.isInteger(source[key])?Math.max(0,Math.min(5,source[key])):2;
    return {conjugations:count('conjugations'),subjunctives:count('subjunctives'),person:['varied','yo','tú','él/ella','nosotros','vosotros','ellos/ellas'].includes(source.person)?source.person:'varied',autoSave:source.autoSave===true};
  }
  function savedFamily(entries,saved,variants){
    const grouped=new Map();for(const variant of variants.filter(v=>v.saved)){if(!grouped.has(variant.parent))grouped.set(variant.parent,[]);grouped.get(variant.parent).push(variant);}
    return entries.flatMap(entry=>[...(saved.includes(entry.id)?[entry]:[]),...(grouped.get(entry.id)||[])]);
  }
  function cleanWords(value){
    return Array.isArray(value)?[...new Set(value.filter(w=>typeof w==='string').map(w=>w.normalize('NFC').toLocaleLowerCase('es').trim().replace(/\s+/g,' ')).filter(w=>w.length<=100&&/^[\p{L}\p{M}]+(?:[ '’\-][\p{L}\p{M}]+)*$/u.test(w)))].slice(0,2000):[];
  }
  function cleanFolders(value){
    const source=value&&typeof value==='object'&&!Array.isArray(value)?value:{};
    return Object.fromEntries(Object.entries(source).filter(([id,name])=>/^folder-[a-z0-9-]{8,64}$/.test(id)&&typeof name==='string'&&name.trim()).slice(0,100).map(([id,name])=>[id,name.normalize('NFC').trim().replace(/\s+/g,' ').slice(0,60)]));
  }
  function cleanPhraseFolders(value,folders){
    const source=value&&typeof value==='object'&&!Array.isArray(value)?value:{};
    return Object.fromEntries(Object.entries(source).filter(([id,folder])=>(/^(?:[1-9]\d{0,3}|variant-[a-f0-9]{24})$/.test(id))&&(id.startsWith('variant-')||Number(id)<=1100)&&Object.hasOwn(folders,folder)).slice(0,10000));
  }
  function inFolder(entries,state,folder='all'){
    return folder==='all'?entries:entries.filter(entry=>(state.phraseFolders[String(entry.id)]||'general')===folder);
  }
  function cleanState(value, today = dateKey()) {
    const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    const ids = list => Array.isArray(list) ? [...new Set(list.filter(id => Number.isInteger(id) && id >= 1 && id <= 1100))] : [];
    const startDate=Number.isFinite(ordinal(source.startDate))?source.startDate:today;
    const anchor=source.dailyAnchor;
    const validAnchor=anchor&&Number.isFinite(ordinal(anchor.date))&&Number.isInteger(anchor.offset)&&anchor.offset>=0&&anchor.offset<=1e9;
    const folders=cleanFolders(source.savedFolders);
    return {listening:cleanListening(source.listening),savedFolders:folders,phraseFolders:cleanPhraseFolders(source.phraseFolders,folders),audioTextHidden:source.audioTextHidden===true,version: 3, startDate, dailyCount:cleanDailyCount(source.dailyCount),
      dailyAnchor:validAnchor?{date:anchor.date,offset:anchor.offset}:{date:startDate,offset:0},
      familySettings:cleanFamilySettings(source.familySettings),dailyPlayback:cleanDailyPlayback(source.dailyPlayback),textSize:source.textSize==='large'?'large':'normal',
      saved: ids(source.saved), learned: ids(source.learned), words: cleanWords(source.words),
      level: ['', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'].includes(source.level) ? source.level : '',
      showEnglish: source.showEnglish === true,
      viewMode: source.viewMode === 'expanded' ? 'expanded' : 'compact',
      audioSettings: cleanAudioSettings(source.audioSettings)};
  }
  function shuffle(items, seed) {
    const result = [...items];
    let value = seed >>> 0;
    for (let i = result.length - 1; i > 0; i--) {
      value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
      const j = value % (i + 1);
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }
  function rotation(data, level = '') {
    const categories = shuffle(data.categories, 1087);
    const groups = categories.map((category, i) => shuffle(data.entries.filter(e => e.category === category.id && (!level || e.level === level)), 8713 + i * 127));
    const sequence = [];
    for (let round = 0; round < Math.max(0, ...groups.map(group => group.length)); round++) {
      for (const group of groups) if (group[round]) sequence.push(group[round]);
    }
    return sequence;
  }
  function daily(sequence, startDate, today = dateKey(), count = 5, startOffset = 0) {
    if (!sequence.length) return [];
    const difference = ordinal(today) - ordinal(startDate);
    const day = Number.isFinite(difference) ? Math.max(0, difference) : 0;
    const size=cleanDailyCount(count);
    const offset = ((Number.isInteger(startOffset)&&startOffset>=0?startOffset:0) + day * size) % sequence.length;
    return Array.from({length: Math.min(size, sequence.length)}, (_, i) => sequence[(offset + i) % sequence.length]);
  }
  function changeDailyCount(value, count, today = dateKey()) {
    const state=cleanState(value,today),next=cleanDailyCount(count);
    if(next!==state.dailyCount){
      const day=Math.max(0,ordinal(today)-ordinal(state.dailyAnchor.date));
      state.dailyAnchor={date:today,offset:state.dailyAnchor.offset+(Number.isFinite(day)?day:0)*state.dailyCount};
      state.dailyCount=next;
    }
    return state;
  }
  function filter(entries, {query = '', category = '', saved = null, level = ''} = {}) {
    const words = normalize(query).split(/\s+/).filter(Boolean);
    return entries.filter(entry => (!category || entry.category === category) && (!level || entry.level === level)
      && (!saved || saved.includes(entry.id))
      && words.every(word => normalize(`${entry.phrase} ${entry.meaning} ${entry.english || ''} ${entry.focus || ''}`).includes(word)));
  }
  function compareWords(expected, actual) {
    const words = text => String(text).toLocaleLowerCase('es').replace(/ñ/g,'~').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/~/g,'ñ').replace(/[^a-zñ0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
    const target = words(expected), heard = words(actual);
    const matrix = Array.from({length: target.length + 1}, () => Array(heard.length + 1).fill(0));
    for (let i = 0; i <= target.length; i++) matrix[i][0] = i;
    for (let j = 0; j <= heard.length; j++) matrix[0][j] = j;
    for (let i = 1; i <= target.length; i++) for (let j = 1; j <= heard.length; j++)
      matrix[i][j] = Math.min(matrix[i-1][j]+1, matrix[i][j-1]+1, matrix[i-1][j-1]+(target[i-1]===heard[j-1]?0:1));
    const differences = matrix[target.length][heard.length];
    return {exact: differences === 0, differences, total: target.length,
      similarity: target.length ? Math.max(0, Math.round(100 * (1 - differences / target.length))) : 0};
  }
  function paginate(entries, page = 1, size = 20) {
    const totalPages = Math.max(1, Math.ceil(entries.length / size));
    const current = Math.max(1, Math.min(Number.isInteger(page) ? page : 1, totalPages));
    return {items: entries.slice((current - 1) * size, current * size), page: current, totalPages, total: entries.length};
  }
  const api = {cleanListening,cleanFolders,cleanPhraseFolders,inFolder,cleanFamilySettings, savedFamily, cleanDailyCount, cleanDailyPlayback, changeDailyCount, cleanWords, normalize, dateKey, ordinal, cleanState, cleanAudioSettings, rotation, daily, filter, paginate, compareWords, shuffle};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Ratito = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
