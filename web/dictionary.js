/* Consulta local de Wikcionario. No se envía el texto ni se abre una conexión. */
(function (root) {
  'use strict';
  const normalize = text => String(text ?? '').normalize('NFC').toLocaleLowerCase('es').trim().replace(/\s+/g, ' ');
  const fold = text => text.replace(/[áéíóúü]/g, c => ({á:'a',é:'e',í:'i',ó:'o',ú:'u',ü:'u'}[c]));
  const valid = text => text.length > 0 && text.length <= 100 && /^[\p{L}\p{M}]+(?:[ '’\-][\p{L}\p{M}]+)*$/u.test(text);
  function bucket(word) {
    let hash = 2166136261;
    for (const char of fold(word)) hash = Math.imul(hash ^ char.codePointAt(0), 16777619) >>> 0;
    return hash % 64;
  }
  function create(load) {
    async function exact(word) { const chunk = await load(bucket(word)); return Object.hasOwn(chunk, word) ? chunk[word] : null; }
    async function resolve(word, seen, depth = 0) {
      if (seen.has(word) || depth > 4 || seen.size > 24) return [];
      seen.add(word);
      const record = await exact(word);
      if (!record) return [];
      const results = typeof record === 'string' ? [] : [{word, senses: record[0], priority:record[2] || 0, source:record[3] || 'Wikcionario'}];
      const refs = typeof record === 'string' ? record : record[1];
      if (refs) for (const target of refs.split('|')) results.push(...await resolve(target, seen, depth + 1));
      return results;
    }
    async function lookup(input) {
      const query = normalize(input);
      if (!valid(query)) return {query, entries:[], invalid:true};
      let candidates = [query], approximate = false;
      if (!await exact(query)) {
        const chunk = await load(bucket(query));
        candidates = Object.keys(chunk).filter(word => fold(word) === fold(query)).slice(0, 8);
        approximate = candidates.length > 0;
      }
      const seen = new Set(), entries = [];
      for (const word of candidates) entries.push(...await resolve(word, seen));
      // Los pronombres unidos al verbo no aparecen siempre en Wikcionario.
      // Solo proponemos una raíz si el diccionario confirma su uso verbal.
      let derived=false;
      if(!entries.length && !query.includes(' ')){
        const suffixes=['selos','selas','selo','sela','seme','sete','senos','melos','melas','melo','mela','telos','telas','telo','tela','noslos','noslas','noslo','nosla','oslos','oslas','oslo','osla','les','los','las','nos','me','te','se','os','lo','la','le'];
        for(const suffix of suffixes){
          if(!query.endsWith(suffix)||query.length<=suffix.length+1)continue;
          const stem=query.slice(0,-suffix.length);
          const candidates=fold(stem)==='di'?['decir']:[...new Set([stem,fold(stem)])];
          for(const candidate of candidates){
            const found=await resolve(candidate,new Set());
            for(const item of found){
              const verbal=item.senses.filter(s=>/^Verbo\b/i.test(s[0]));
              if(verbal.length&&!entries.some(e=>e.word===item.word))entries.push({...item,senses:verbal});
            }
          }
          if(entries.length){derived=true;break;}
        }
      }
      entries.sort((a, b) => a.priority - b.priority);
      return {query, entries, approximate, derived};
    }
    return {lookup};
  }
  const cache = new Map(), pending = new Map();
  function register(id, data) {
    cache.set(id, data);
    while (cache.size > 8) cache.delete(cache.keys().next().value);
    pending.get(id)?.resolve(data);
  }
  function load(id) {
    if (cache.has(id)) { const chunk=cache.get(id); cache.delete(id);cache.set(id,chunk);return Promise.resolve(chunk); }
    if (pending.has(id)) return pending.get(id).promise;
    const script = document.createElement('script');
    let resolve, reject;
    const promise = new Promise((yes, no) => {resolve=yes;reject=no;});
    pending.set(id,{promise, resolve});
    const cleanup=()=>{clearTimeout(timer);pending.delete(id);script.remove();};
    const fail=()=>{cleanup();reject(new Error('No se pudo leer el diccionario local.'));};
    const timer=setTimeout(fail,12000);
    script.onload=()=>{if(!cache.has(id))return fail();cleanup();};
    script.onerror=fail;
    script.src=`dictionary/${String(id).padStart(2,'0')}.js`;
    document.head.append(script);
    return promise;
  }
  const api = {normalize, fold, valid, bucket, create, register, ...create(load)};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RatitoDictionary = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
