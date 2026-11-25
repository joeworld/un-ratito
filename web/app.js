/* Un ratito: interfaz local, audio neuronal y práctica contextual. */
(async () => {
  'use strict';
  try { await window.RatitoDesktop?.ready; await window.RatitoWeb?.ready; }
  catch (_) {
    document.querySelector('#initial-warning').textContent='No se pudo abrir la conexión con la aplicación. Cierra la ventana y vuelve a abrir Un ratito. Tu progreso sigue guardado.';
    document.querySelector('#initial-warning').hidden=false;
    return;
  }
  const data=window.PHRASE_DATA, core=window.Ratito;
  const $=selector=>document.querySelector(selector);
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const categories=new Map(data.categories.map(c=>[c.id,c]));
  const entries=new Map(data.entries.map(e=>[e.id,e]));
  const isNative=Boolean((window.RatitoDesktop?.native || window.webkit?.messageHandlers?.desktop) && window.NATIVE_STATE);
  const canRecord=Boolean(isNative && window.NATIVE_CAPABILITIES?.recording || window.RatitoWeb && window.MediaRecorder && navigator.mediaDevices?.getUserMedia);
  let initialWarning='';
  function readState(){
    if(isNative) return window.NATIVE_STATE;
    if(window.RatitoWeb) return window.RatitoWeb.state;
    try{return JSON.parse(localStorage.getItem('un-ratito-v1')||'{}');}
    catch(_){initialWarning='No se pudo leer el progreso anterior de este navegador.';return {};}
  }
  let state=core.cleanState(readState());
  // La antigua preferencia global se sustituye por una consulta voluntaria en cada frase.
  state.showEnglish=false;
  let englishRevealed=false,phraseOpenTimer;
  let settingsReturn='today';
  let view='today',page=1,query='',category='',date=core.dateKey();
  let detailIds=[],detailIndex=0,detailTab='understand',returnFocus,toastTimer;
  let practiceIndex=0,practiceMode='context',practiceRevealed=false,practiceAnswer='';
  let recordRequest=null,recordClock=null,recordSeconds=0,recordStage='idle';
  let lastSpeed='natural',playingId=null,playSerial=0;
  const main=$('#main'),detail=$('#detail'),audio=new Audio();
  audio.preload='none';
  function native(message){
    if(window.RatitoWeb?.record(message))return true;
    if(!isNative) return false;
    try{
      if(window.RatitoDesktop?.native) window.RatitoDesktop.send(message);
      else window.webkit.messageHandlers.desktop.postMessage(JSON.stringify(message));
      return true;
    }
    catch(_){return false;}
  }
  function announce(text){clearTimeout(toastTimer);$('#toast').textContent=text;$('#toast').hidden=false;toastTimer=setTimeout(()=>{$('#toast').hidden=true;},3800);}
  window.nativeSaveResult=success=>{$('#save-error').hidden=success;};
  function save(){
    if(window.RatitoWeb){window.RatitoWeb.save(state);return;}
    if(isNative){if(!native({type:'state',state}))window.nativeSaveResult(false);}
    else{try{localStorage.setItem('un-ratito-v1',JSON.stringify(state));window.nativeSaveResult(true);}catch(_){window.nativeSaveResult(false);}}
  }
  function levelControl(){
    return `<div class="level-control"><label for="level-select">Tu nivel</label><select id="level-select" aria-label="Elegir nivel"><option value="" ${!state.level?'selected':''}>Todos · ${data.entries.length} frases</option>${data.levels.map(level=>`<option value="${level}" ${state.level===level?'selected':''}>${level} · ${data.counts[level]} frases</option>`).join('')}</select><button class="dictionary-launch" data-dictionary-open aria-label="Abrir diccionario" title="Diccionario en español">Aa</button></div>`;
  }
  const rotations=new Map();
  const daily=()=>{
    if(!rotations.has(state.level))rotations.set(state.level,core.rotation(data,state.level));
    return core.daily(rotations.get(state.level),state.dailyAnchor.date,date,state.dailyCount,state.dailyAnchor.offset);
  };
  const activeEntry=()=>entries.get(detailIds[detailIndex]);
  const practiceEntry=()=>{
    const pool=core.rotation(data,state.level);
    return pool[(core.ordinal(date)+practiceIndex)%pool.length];
  };
  function viewControl(){
    const expanded=state.viewMode==='expanded';
    return `<div class="view-actions"><button class="settings-launch" data-view="settings" aria-label="Abrir ajustes" title="Ajustes"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3" fill="var(--paper)"/><circle cx="15" cy="17" r="3" fill="var(--paper)"/></svg><span>Ajustes</span></button><button class="view-toggle" data-action="toggle-view" aria-label="${expanded?'Cambiar a vista compacta':'Cambiar a vista ampliada'}"><span aria-hidden="true">↔</span> ${expanded?'Compacta':'Ampliar'}</button></div>`;
  }
  function applyView(){document.documentElement.dataset.view=state.viewMode;document.documentElement.dataset.textSize=state.textSize;}
  let shadow=null,notes=null,audioContext='daily',savedFolder='all',audioScope={kind:'all'};
  const loop=new window.RatitoAudio.Player({audio:new Audio(),onChange:updateAudioUI,beforePlay:()=>{stopMedia();window.RatitoListening?.prime();},
    mediaSession:navigator.mediaSession,metadata:window.MediaMetadata,
    onProgress:snapshot=>{if(audioContext==='shadow')shadow?.persistPosition(snapshot);}});
  loop.configure(state.audioSettings);
  shadow=new window.RatitoShadowing.Section({main,loop,native,isNative,viewControl,announce,
    isVisible:()=>view==='shadowing',isCurrent:()=>audioContext==='shadow',
    activate:()=>{audioContext='shadow';stopMedia();}});
  const studyHelp=new window.RatitoStudy((action,values)=>{if(!shadow.isNative)shadow.remote=['http:','https:'].includes(location.protocol);return shadow.request(action,values);},isNative);
  notes=new window.RatitoNotes.Section({main,loop,isNative,viewControl,announce,request:studyHelp.request,
    isVisible:()=>view==='notes',isCurrent:()=>audioContext==='notes',getSpeed:()=>state.audioSettings.speed,getLoop:()=>state.dailyPlayback.loop,
    activate:()=>{if(audioContext==='shadow')shadow.persistPosition(loop.snapshot(),true);audioContext='notes';stopMedia();},
    audioSource:(doc,entry,speed)=>shadow.source(doc.id,entry.id,speed,entry.end,doc.revision),
    refreshMini:()=>updateMini(loop.snapshot())});
  const listening=window.RatitoListening.init({loop,request:studyHelp.request,getState:()=>state,save,announce});
  const vocabulary=new window.RatitoVocabularySection({main,getWords:()=>state.words,setWords:words=>{state.words=core.cleanWords(words);save();},viewControl,announce});
  const learningPanel=document.createElement('div');learningPanel.className='learning-panel';
  const learningHelp=new window.RatitoStudy(studyHelp.request,isNative,learningPanel);let learningOpened=false;
  function renderLearning(){
    main.innerHTML=`<section class="shadow-page learning-page"><div class="page-header"><h1 id="learn-title">Ayuda para aprender.</h1>${viewControl()}</div><p class="collection-count">Tus dudas, tus ejemplos, a tu ritmo.</p><p class="tiny-note">Con Claude · ayuda opcional con conexión</p><div id="learning-host"></div></section>`;
    main.querySelector('#learning-host').append(learningPanel);
    if(!learningOpened){learningOpened=true;learningHelp.open();}
  }
  let variants=[];
  const families=new window.RatitoFamilies.Section({request:studyHelp.request,getState:()=>state,announce,stop:stopMedia,
    listen:entry=>play(entries.get(entry.id),'natural'),chooseFolder:()=>folders.picker(),onFiled:(ids,folder)=>filePhrases(ids,folder),onChange:rows=>{
      variants=rows.map(row=>({...row,variant:true,category:entries.get(row.parent).category,register:entries.get(row.parent).register,focus:row.form}));
      variants.forEach(row=>entries.set(row.id,row));
      $('#saved-count').textContent=savedPhrases().length||'';
      refreshSavedAudio();if(view==='saved'||view==='audio'&&audioContext==='saved')render();
    }});
  const savedPhrases=()=>core.savedFamily(data.entries,state.saved,variants);
  const phraseSource=(entry,speed)=>state.listening.voice==='carlfm'?window.RatitoListening.voiceSource(entry,speed):entry.variant?shadow.source(entry.id,0,speed):entry.audio[speed];
  const folders=new window.RatitoFolders.Section({getState:()=>state,getEntries:savedPhrases,announce,onChange:()=>{
    save();refreshSavedAudio();if(view==='saved')renderLibrary();if(detail.open)renderDetail();
  }});
  const folderLabel=id=>id==='all'?'Todas las guardadas':id==='general'?'Sin carpeta':state.savedFolders[id]||'Sin carpeta';
  function filePhrases(ids,folder){
    for(const id of ids){if(folder==='general')delete state.phraseFolders[id];else if(state.savedFolders[folder])state.phraseFolders[id]=folder;}
    save();refreshSavedAudio();if(view==='saved')renderLibrary();if(detail.open)renderDetail();
  }
  function scopedPhrases(){
    if(audioScope.kind==='phrase')return [entries.get(audioScope.id)].filter(Boolean);
    return core.inFolder(savedPhrases(),state,audioScope.kind==='folder'?audioScope.id:'all');
  }
  const audioItems=()=>loop.active&&loop.program.context===audioContext?loop.items:audioContext==='saved'?scopedPhrases():daily();
  const audioTitle=()=>audioContext!=='saved'?'Las frases de hoy':audioScope.kind==='phrase'?'Una frase, a tu ritmo':audioScope.kind==='folder'?folderLabel(audioScope.id):'Tus frases guardadas';
  const phraseProgram=()=>({...state.dailyPlayback,context:audioContext,savedScope:{...audioScope},hideText:state.audioTextHidden,source:phraseSource,title:audioTitle()});
  function phraseExtras(entry){
    const saved=entry.variant?entry.saved:state.saved.includes(entry.id);
    return `<div class="phrase-extras"><button class="text-button" data-solo-phrase="${entry.id}">▶ Solo audio · sin texto</button>${saved?`<button class="text-button" data-move-phrase="${entry.id}">${escape(folderLabel(state.phraseFolders[entry.id]||'general'))} · Mover</button>`:''}</div>`;
  }
  async function movePhrase(id){
    const folder=await folders.picker(true);if(folder===null)return;
    filePhrases([id],folder);announce(`Frase en «${folderLabel(folder)}».`);
  }
  async function savePhrase(entry){
    const folder=Object.keys(state.savedFolders).length?await folders.picker():'general';if(folder===null)return;
    try{
      if(entry.variant)await families.setSaved([entry.id],true);
      else if(!state.saved.includes(entry.id))state.saved.push(entry.id);
      filePhrases([entry.id],folder);render();if(detail.open)renderDetail();announce(`Guardada en «${folderLabel(folder)}».`);
    }catch(error){announce(error.message);}
  }
  function soloPhrase(id){
    const entry=entries.get(id);if(!entry)return;
    if(audioContext==='shadow')shadow.persistPosition(loop.snapshot(),true);
    loop.stop(false);stopMedia();audioContext='saved';audioScope={kind:'phrase',id};
    state.audioTextHidden=true;save();if(detail.open)detail.close();
    view='audio';render();main.scrollTop=0;
    loop.start([entry],state.audioSettings,phraseProgram());
  }
  function audioLabel(snapshot){
    if(snapshot.status==='idle')return 'Todo listo para escuchar';
    if(snapshot.status==='ended')return audioContext==='daily'?'Has terminado la selección de hoy.':audioScope.kind==='all'?'Has escuchado todas tus frases guardadas.':'Has terminado esta selección.';
    if(snapshot.status==='paused')return 'En pausa';
    if(snapshot.status==='error')return snapshot.error;
    if(snapshot.loading)return 'Preparando el audio…';
    return snapshot.phase==='gap'?(snapshot.repetition===state.dailyPlayback.repetitions?'Una pausa antes de la siguiente':'Tu turno: repítela si te apetece'):'Escuchando';
  }
  function audioButton(snapshot){return snapshot.status==='playing'?'Pausar':snapshot.status==='paused'?'Reanudar':snapshot.status==='error'?'Reintentar':snapshot.status==='ended'?'Volver a escuchar':'Reproducir';}
  function renderAudio(){
    const items=audioItems(),saved=audioContext==='saved';
    if(!items.length){main.innerHTML=`<section class="audio-page ${state.audioTextHidden?'text-hidden':''}"><div class="page-header"><h1>Solo audio.</h1>${viewControl()}</div><div class="empty"><h2>Aún no hay frases guardadas.</h2><p>Guarda alguna frase para escucharla aquí.</p><button class="primary" data-view="saved">Ir a Guardadas</button></div></section>`;return;}
    main.innerHTML=`<section class="audio-page ${state.audioTextHidden?'text-hidden':''}"><div class="page-header"><h1>Solo audio.</h1>${viewControl()}</div><p class="collection-count">${items.length} ${items.length===1?'frase':'frases'}. ${state.dailyPlayback.repetitions===1?'Una escucha':state.dailyPlayback.repetitions+' escuchas'}. A tu ritmo.</p>${saved?'<button class="text-button audio-source-back" data-view="saved">← Tus frases guardadas</button>':levelControl()}<div class="audio-layout"><div class="listening-room"><div class="audio-kicker"><span id="audio-position"></span><span id="audio-cycle"></span></div><h2 id="audio-phrase" tabindex="-1"></h2><p id="audio-topic" class="audio-topic"></p><div id="audio-repetitions" class="repeat-dots" aria-label="Repeticiones"></div><p id="audio-loop-status" class="loop-status" role="status"></p>${window.RatitoAudio.controls()}<div id="cycle-progress" class="cycle-progress" aria-label="Progreso del ciclo"></div><button class="audio-text-toggle text-button" data-action="toggle-audio-text" aria-pressed="${state.audioTextHidden}">${state.audioTextHidden?'Mostrar texto':'Ocultar texto'}</button><button class="audio-explore text-button" data-action="audio-detail" ${state.audioTextHidden?'hidden':''}>Entender esta frase</button></div><aside class="audio-side"><h2 class="section-label">${escape(audioTitle().toLocaleUpperCase('es'))}</h2><ol class="audio-queue">${(state.audioTextHidden?[]:items).map((entry,index)=>`<li><button class="queue-phrase" data-queue-index="${index}" aria-label="Ir a la frase ${index+1}: ${escape(entry.phrase)}"><span class="queue-number" aria-hidden="true">${String(index+1).padStart(2,'0')}</span><span>${escape(entry.phrase)}</span></button></li>`).join('')}</ol><details class="audio-settings"><summary>Ajustar la escucha</summary>${window.RatitoSettings.audioFields(state,'loop')}</details><button class="settings-link" data-view="settings">Voz y sonidos de fondo <span aria-hidden="true">↗</span></button><details class="background-help"><summary>Escuchar en segundo plano</summary><p>${window.RatitoDesktop?.android?'Puedes bloquear la pantalla o usar otras aplicaciones. Controla la escucha desde la notificación de Un ratito.</p><p>Si tu dispositivo detiene el audio, abre los ajustes de la aplicación y permite el uso de batería en segundo plano o selecciona «Sin restricciones».</p><button class="text-button" data-action="battery-settings">Abrir ajustes de Android ↗</button><p class="tiny-note">El nombre de esta opción puede variar según el dispositivo.':'Puedes cambiar de ventana o minimizar Un ratito. Mantén la aplicación abierta y el ordenador despierto. En el móvil, la reproducción con la pantalla bloqueada depende del navegador y del ahorro de batería.'}</p></details></aside></div></section>`;
    updateAudioUI(loop.snapshot());
  }
  function updateAudioUI(snapshot){
    window.RatitoListening?.update(snapshot);
    if(window.RatitoDesktop?.android&&snapshot.status!=='idle'&&snapshot.context){audioContext=snapshot.context;if(audioContext==='saved'&&loop.program.savedScope)audioScope=loop.program.savedScope;}
    if(audioContext==='shadow'){shadow?.update(snapshot);updateMini(snapshot);return;}
    if(audioContext==='notes'){notes?.update(snapshot);updateMini(snapshot);return;}
    const items=audioItems(),entry=snapshot.status==='idle'?items[0]:(snapshot.entry||items[0]),index=snapshot.status==='idle'?0:snapshot.index;
    if(view==='audio'&&$('#audio-phrase')&&entry){
      $('#audio-position').textContent=`Frase ${index+1} de ${items.length}`;
      $('#audio-cycle').textContent=`Vuelta ${snapshot.cycle}`;
      $('#audio-phrase').textContent=state.audioTextHidden?'Escucha. Repite. Hazla tuya.':entry.phrase;
      $('#audio-topic').textContent=state.audioTextHidden?'El texto está oculto. Tú marcas el ritmo.':`${entry.level} · ${categories.get(entry.category)?.name||''}`;
      $('#audio-repetitions').innerHTML=`<span>Repetición ${snapshot.status==='idle'?1:snapshot.repetition} de ${state.dailyPlayback.repetitions}</span><div aria-hidden="true">${Array.from({length:state.dailyPlayback.repetitions},(_,i)=>i+1).map(i=>`<i class="${i===snapshot.repetition?'current':i<snapshot.repetition?'complete':''}"></i>`).join('')}</div>`;
      $('#audio-loop-status').textContent=audioLabel(snapshot);
      $('#audio-loop-status').classList.toggle('has-error',snapshot.status==='error');
      $('#loop-toggle').textContent=audioButton(snapshot);
      $('#loop-toggle').setAttribute('aria-label',`${audioButton(snapshot)} Solo audio`);
      $('#loop-next').disabled=!loop.active||snapshot.status==='ended';$('#loop-stop').disabled=!loop.active;
      $('#cycle-progress').innerHTML=items.length>30?`<progress value="${index+1}" max="${items.length}" aria-label="Frase ${index+1} de ${items.length}"></progress>`:Array.from({length:items.length},(_,i)=>`<span class="${i===index?'current':i<index?'complete':''}" aria-label="Frase ${i+1}${i===index?', actual':''}"></span>`).join('');
      document.querySelectorAll('[data-queue-index]').forEach(item=>{if(Number(item.dataset.queueIndex)===index)item.setAttribute('aria-current','true');else item.removeAttribute('aria-current');});
    }
    updateMini(snapshot);
  }
  function updateMini(snapshot){
    const isShadow=audioContext==='shadow',isNote=audioContext==='notes',entry=snapshot.entry;
    const mini=$('#audio-mini');
    mini.hidden=!loop.active||snapshot.status==='ended'||(isShadow?view==='shadowing'&&shadow.screen==='reader':isNote?view==='notes'&&notes.screen==='reader':view==='audio');
    if(!mini.hidden&&entry){
      if(!mini.firstElementChild)mini.innerHTML='<button class="mini-title" data-action="open-audio"><span></span><strong></strong></button><button data-loop="toggle"></button><button data-loop="next" aria-label="Siguiente frase" title="Siguiente frase">→</button><button data-loop="stop" aria-label="Detener" title="Detener">■</button>';
      mini.querySelector('.mini-title span').textContent=`${isShadow?'SHADOWING':isNote?'MIS NOTAS':audioContext==='saved'?'GUARDADAS':'SOLO AUDIO'} · ${snapshot.index+1}/${snapshot.total} · ${snapshot.repetition}/${snapshot.repetitions}`;
      mini.querySelector('.mini-title strong').textContent=!isShadow&&!isNote&&state.audioTextHidden?'Escuchando sin texto':entry.phrase;
      const toggle=mini.querySelector('[data-loop="toggle"]');
      toggle.textContent=snapshot.status==='playing'?'Ⅱ':'▶';toggle.setAttribute('aria-label',audioButton(snapshot));toggle.title=audioButton(snapshot);
    }
  }
  function openAudio(start=true,source='daily',scope=null){
    if(scope){if(JSON.stringify(scope)!==JSON.stringify(audioScope)&&audioContext===source)loop.stop(false);audioScope=scope;}
    if(source==='saved'&&!families.loaded&&!families.error){announce('Espera a que se abran tus variantes, o reintenta desde Guardadas.');return;}
    if(source==='saved'&&!scopedPhrases().length){announce('Guarda alguna frase para escucharla aquí.');return;}
    if(audioContext!==source){if(audioContext==='shadow')shadow.persistPosition(loop.snapshot(),true);loop.stop(false);audioContext=source;}
    stopMedia();view='audio';render();main.scrollTop=0;
    if(start&&!loop.active)loop.start(audioItems(),state.audioSettings,phraseProgram());
  }
  function audioCommand(command,fromMini=false){
    if(!fromMini&&view==='notes'&&notes.screen==='reader')return notes.command(command);
    if(!fromMini&&view==='shadowing'&&shadow.screen==='reader')return shadow.command(command);
    if(audioContext==='notes')return notes.command(command);
    if(audioContext==='shadow')return shadow.command(command);
    if(command==='stop')loop.stop();
    else if(command==='next')loop.next();
    else if(loop.status==='playing')loop.pause();
    else if(loop.active)loop.resume();
    else loop.start(audioItems(),state.audioSettings,phraseProgram());
  }
  function selectAudio(index){
    const items=audioItems();
    if(view!=='audio'||audioContext==='shadow'||!Number.isInteger(index)||index<0||index>=items.length)return;
    stopMedia();
    if(!loop.active)loop.start(items,state.audioSettings,{...phraseProgram(),index,autoplay:false});
    else loop.seek(index,loop.status==='playing');
  }
  function refreshAudio(){if(audioContext==='daily'){loop.replace(daily(),phraseProgram());if(view==='audio')renderAudio();}}
  function refreshSavedAudio(){
    if(audioContext!=='saved')return;
    const items=scopedPhrases(),snapshot=loop.snapshot();
    if(items.map(e=>e.id).join('|')===loop.items.map(e=>e.id).join('|'))return;
    if(!items.length){loop.stop();return;}
    const current=items.findIndex(entry=>entry.id===snapshot.entry?.id);
    loop.replace(items,{...phraseProgram(),index:current<0?Math.min(snapshot.index,items.length-1):current});
  }

  function phraseRow(entry,index){
    const learned=state.learned.includes(entry.id);
    return `<li class="${view==='saved'?'saved-phrase-row':''}"><button class="phrase-button ${learned?'is-learned':''}" data-phrase="${entry.id}" aria-label="${escape(entry.phrase)}${learned?' · Ya la entiendo':''}"><span class="phrase-number" aria-hidden="true">${String(index).padStart(2,'0')}</span><span class="phrase-copy"><span class="phrase-text">${escape(entry.phrase)}</span><span class="phrase-topic"><b class="inline-level">${entry.level}</b> ${escape(categories.get(entry.category).name)}${entry.variant?' · '+(entry.kind==='subjunctive'?'Subjuntivo':'Variante'):state.saved.includes(entry.id)?' · Guardada':''}</span></span><span class="phrase-arrow" aria-hidden="true">${learned?'✓':'›'}</span></button>${view==='saved'?`<div class="saved-row-actions"><button data-solo-phrase="${entry.id}" aria-label="Escuchar sin texto: ${escape(entry.phrase)}">▶ Solo audio</button><button data-move-phrase="${entry.id}" aria-label="Mover a una carpeta: ${escape(entry.phrase)}">${escape(folderLabel(state.phraseFolders[entry.id]||'general'))} · Mover</button></div>`:''}</li>`;
  }
  function renderHome(){
    const items=daily(),known=items.filter(e=>state.learned.includes(e.id)).length;
    const formatted=new Intl.DateTimeFormat('es-ES',{weekday:'long',day:'numeric',month:'short'}).format(new Date());
    main.innerHTML=`<section class="home"><div class="topline"><span class="eyebrow">ESPAÑOL DE AQUÍ</span><div class="top-actions">${viewControl()}<button class="icon-button info-button" id="show-about" aria-label="Acerca de Un ratito">i</button></div></div><div class="intro"><div><h1>Un ratito, cada día.</h1><p class="subheading">Escúchalo. Entiéndelo. Hazlo tuyo.</p></div></div>${levelControl()}<button class="listen-daily" data-action="start-daily"><span>▶ &nbsp;Solo audio</span><span>${items.length===1?'La frase de hoy':'Las '+items.length+' de hoy'} →</span></button><div class="daily-column"><div class="today-label"><time datetime="${date}">${escape(formatted)}</time><span class="day-badge">${items.length} ${items.length===1?'frase':'frases'} para hoy</span></div><ol class="daily-list">${items.map((e,i)=>phraseRow(e,i+1)).join('')}</ol></div><div class="progress-area"><div class="progress-top"><span>${known===items.length?'Un poquito más tuyas.':`${known} de ${items.length} · ya las entiendo`}</span><div class="progress-dots" aria-hidden="true">${items.map(e=>`<span class="${state.learned.includes(e.id)?'done':''}"></span>`).join('')}</div></div><p class="little-note">Toca una frase para explorarla y escucharla.</p></div></section>`;
  }
  function filtered(){return core.filter(view==='saved'?core.inFolder(savedPhrases(),state,savedFolder):data.entries,{query,category,level:state.level});}
  function renderLibrary(){
    if(!['all','general'].includes(savedFolder)&&!state.savedFolders[savedFolder])savedFolder='general';
    const saved=view==='saved',savedCount=core.inFolder(savedPhrases(),state,savedFolder).length;
    main.innerHTML=`<section class="library"><div class="page-header"><h1>${saved?'Para volver.':'La biblioteca.'}</h1>${viewControl()}</div><p class="collection-count">${saved?'Las frases que quieres tener cerca.':`${data.entries.length.toLocaleString('es-ES')} expresiones. De A1 a C2.`}</p>${saved?folders.navigation(savedFolder):''}${saved&&savedCount?`<button class="listen-daily listen-saved" data-action="start-saved"><span>▶ &nbsp;${savedFolder==='all'?'Escuchar guardadas':'Escuchar carpeta'}</span><span>${savedCount===1?'Una frase':savedCount+' frases'} →</span></button><p class="tiny-note saved-listen-note">${savedFolder==='all'?'Todas tus guardadas':escape(folderLabel(savedFolder))} · Con tus pausas y repeticiones.</p>`:''}${saved&&!families.loaded?`<p class="tiny-note" role="status">${families.error?escape(families.error)+' <button class="text-button" data-action="retry-families">Reintentar</button>':'Abriendo tus variantes…'}</p>`:''}${levelControl()}<div class="library-tools"><label class="search-box"><span aria-hidden="true">⌕</span><input id="search" type="search" placeholder="Una frase, palabra o matiz…" aria-label="Buscar expresiones" autocomplete="off" value="${escape(query)}"></label><select id="category" aria-label="Filtrar por tema"><option value="">Todos los temas</option>${data.categories.map(c=>`<option value="${c.id}" ${c.id===category?'selected':''}>${escape(c.name)}</option>`).join('')}</select></div><div id="results"></div></section>`;
    renderResults();
  }
  function renderResults(){
    const result=core.paginate(filtered(),page);page=result.page;
    if(!result.total){
      const empty=view==='saved'&&!savedPhrases().length;
      if(view==='saved'&&!empty&&!core.inFolder(savedPhrases(),state,savedFolder).length){$('#results').innerHTML='<div class="empty"><h2>Un espacio para tus frases.</h2><p>Al guardar una frase, elige esta carpeta. También puedes mover aquí las que ya tienes.</p><button class="secondary" data-saved-folder="all">Ver todas las guardadas</button></div>';return;}
      $('#results').innerHTML=`<div class="empty"><div class="empty-symbol" aria-hidden="true">${empty?'♡':'⌕'}</div><h2>${empty?'Un rincón para tus favoritas.':'No hay coincidencias.'}</h2><p>${empty?'Abre una frase y pulsa «Guardar». La tendrás aquí cuando quieras volver.':'Prueba con otra palabra, tema o nivel.'}</p><button class="primary" data-action="${empty?'browse':'clear'}">${empty?'Explorar la biblioteca':'Quitar filtros'}</button></div>`;return;
    }
    $('#results').innerHTML=`<p class="result-meta" role="status">${result.total} ${result.total===1?'expresión':'expresiones'}</p><ol class="daily-list" start="${(page-1)*20+1}">${result.items.map((e,i)=>phraseRow(e,(page-1)*20+i+1)).join('')}</ol><div class="pagination" aria-label="Páginas de expresiones"><button data-action="previous-page" aria-label="Página anterior" ${page===1?'disabled':''}>←</button><span>Página ${page} de ${result.totalPages}</span><button data-action="next-page" aria-label="Página siguiente" ${page===result.totalPages?'disabled':''}>→</button></div>`;
  }
  function renderPractice(){
    const entry=practiceEntry();
    main.innerHTML=`<section class="library practice-page"><div class="page-header"><h1>Ahora, tú.</h1>${viewControl()}</div><p class="collection-count">De reconocer una frase a saber usarla.</p>${levelControl()}<div class="segmented" aria-label="Tipo de práctica"><button data-practice-mode="context" aria-pressed="${practiceMode==='context'}">En contexto</button><button data-practice-mode="listen" aria-pressed="${practiceMode==='listen'}">Escucha y escribe</button></div><article class="practice-card"><div class="eyebrow">${entry.level} · ${escape(categories.get(entry.category).name)}</div><h2>${practiceMode==='context'?'¿Cómo lo dirías?':'Afina el oído.'}</h2>${practiceMode==='context'?`<p class="practice-situation">${escape(entry.usage)}</p><p class="context-hint">Intención: ${escape(entry.meaning)}</p>`:'<p class="practice-situation">Escucha la frase sin mirar el texto. Después escribe lo que has entendido.</p><div class="audio-buttons"><button class="primary" data-practice-audio="natural">▶ Escuchar</button><button class="secondary" data-practice-audio="slow">Despacio</button></div><p id="listen-status" class="audio-status" role="status"></p>'}<label class="answer-label" for="practice-answer">${practiceMode==='context'?'Tu propuesta':'Lo que has oído'}</label><textarea id="practice-answer" rows="3" placeholder="Escribe aquí…">${escape(practiceAnswer)}</textarea><button class="primary full-width" data-action="reveal-practice">${practiceMode==='context'?'Ver una opción natural':'Comprobar lo que he oído'}</button><div id="practice-result" ${practiceRevealed?'':'hidden'}></div></article><button class="text-button full-width" data-action="next-practice">Probar con otra frase →</button></section>`;
    if(practiceRevealed)renderPracticeAnswer();
  }
  function renderPracticeAnswer(){
    const entry=practiceEntry();
    const result=$('#practice-result');
    let comparison='Puede haber varias respuestas válidas. Compara la intención y el registro de tu propuesta.';
    if(practiceMode==='listen'){
      const check=core.compareWords(entry.phrase,practiceAnswer);
      comparison=check.exact?'Has reconocido todas las palabras. Repítela ahora imitando el ritmo.':`Compara tu respuesta con la frase y vuelve a escuchar los grupos que te hayan costado. No hace falta acertar las tildes ni la puntuación.`;
    }
    result.hidden=false;
    result.innerHTML=`<h3>Una forma de decirlo</h3><p class="practice-solution">${escape(entry.phrase)}</p><p>${escape(comparison)}</p>${entry.nuance?`<p class="practice-nuance">${escape(entry.nuance)}</p>`:''}<button class="secondary full-width" data-action="practice-detail">Explorar y practicar en voz alta</button>`;
  }
  function render(){
    const scroll=main.scrollTop;
    if(view==='today')renderHome();else if(view==='audio')renderAudio();else if(view==='practice')renderPractice();else if(view==='shadowing')shadow.render();else if(view==='notes')notes.render();else if(view==='dictionary')vocabulary.render();else if(view==='learn')renderLearning();else if(view==='settings')main.innerHTML=window.RatitoSettings.render(state,isNative,Boolean(window.RatitoDesktop?.android));else renderLibrary();
    document.querySelectorAll('[data-view]').forEach(button=>{if(button.dataset.view===view)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');});
    $('#saved-count').textContent=savedPhrases().length||'';main.scrollTop=scroll;updateAudioUI(loop.snapshot());
  }
  function changeView(next){notes.leave();if(next==='settings'&&view!=='settings')settingsReturn=view;if(shadow.screen==='editor')shadow.captureEdit();if(next==='audio')return openAudio();stopMedia();view=next;page=1;query='';category='';render();if(next==='settings')window.RatitoListening.refresh();main.scrollTop=0;}
  function detailPanel(entry){
    if(detailTab==='understand')return `<p class="meaning">${escape(entry.meaning)}</p><button class="english-reveal" id="reveal-english" aria-expanded="${englishRevealed}" aria-controls="phrase-english">${englishRevealed?'Ocultar significado en inglés':'Ver significado en inglés'} <span aria-hidden="true">${englishRevealed?'−':'+'}</span></button><div id="phrase-english" class="english-translation" ${englishRevealed?'':'hidden'}><span class="section-label">SIGNIFICADO EN INGLÉS</span><p lang="en">${escape(entry.english)}</p></div><button class="text-button study-launch" data-study-context="${escape(entry.phrase)}">Tengo una duda sobre esta frase ↗</button><section class="usage-section"><h3>Cuándo y cómo usarla</h3><p>${escape(entry.usage)}</p></section><section class="conversation" aria-label="Ejemplo de conversación"><h3>En una conversación</h3>${entry.dialogue.map(line=>`<p>${escape(line)}</p>`).join('')}</section>`;
    if(detailTab==='use')return `<section class="usage-section"><span class="section-label">EN QUÉ FIJARTE</span><h3 class="focus-title">${escape(entry.focus)}</h3><p>${escape(entry.nuance||entry.usage)}</p></section>${entry.alternative?`<section class="alternative"><h3>Otra forma de decirlo</h3><p class="alternative-phrase">${escape(entry.alternative)}</p><p class="tiny-note">Elige la versión que encaje con la confianza y la situación.</p></section>`:''}<section class="transfer-exercise"><h3>Llévala a tu vida</h3><p>Piensa en una situación parecida de tu casa, tu trabajo o tus amigos. Di la frase adaptándola a esa situación.</p><button class="secondary full-width" data-detail-tab="pronounce">Ensayarla en voz alta →</button></section>`;
    return `<section class="phonetics"><span class="section-label">TRANSCRIPCIÓN FONÉTICA ORIENTATIVA</span><p class="ipa" lang="es">[${escape(entry.ipa)}]</p><p class="tiny-note">ˈ señala el acento principal: la siguiente vocal es tónica. ˌ indica un apoyo secundario. Guía automática de pronunciación peninsular, con variaciones según la persona y el contexto.</p><details><summary>Cómo leer los signos</summary><p class="tiny-note">θ: z de «zapato» · x: j de «jamón» · ɲ: ñ de «niño» · ʝ: y de «yo» · ɾ: r de «cara» · r: rr de «perro». β, ð y ɣ representan las formas suaves de b, d y g. Por ejemplo, [kˈasa] lleva el acento en «ca».</p></details><details><summary>Claves para pronunciarla</summary><ul>${entry.pronunciationTips.map(t=>`<li>${escape(t)}</li>`).join('')}</ul></details></section><section class="oral-practice"><h3>Escucha. Repite. Compárate.</h3><p>Graba hasta 30 segundos. Escúchate y comprueba qué palabras reconoce el ordenador.</p><div class="record-buttons"><button class="primary" id="start-recording" ${canRecord?'':'disabled'}>● Grabar mi voz</button><button class="secondary" id="stop-recording" disabled>Terminar</button></div><p id="record-status" class="audio-status" role="status">${canRecord?'La grabación y el análisis se quedan en este ordenador.':(isNative?'No se ha podido abrir la práctica oral. Cierra y vuelve a abrir Un ratito; si continúa, revisa la instalación de voz indicada en el README.':'El micrófono está disponible en la ventana de escritorio de Un ratito.')}</p><div id="record-result"></div><p class="tiny-note">${window.RatitoWeb?'La grabación se envía a tu servidor privado para comparar palabras y se borra al terminar. No se evalúa tu acento.':'La comparación te orienta sobre las palabras, no sobre tu acento. Tu grabación se borra al terminar.'}</p></section>`;
  }
  function renderDetail(){
    const entry=activeEntry();if(!entry)return;
    if(entry.variant)return renderVariant(entry);
    const saved=state.saved.includes(entry.id),learned=state.learned.includes(entry.id);
    $('#detail-content').innerHTML=`<div class="sheet-bar"><span class="detail-category">${escape(categories.get(entry.category).name)}</span><div class="sheet-tools"><button class="dictionary-launch" data-dictionary-open aria-label="Abrir diccionario" title="Diccionario en español">Aa</button><button class="icon-button" data-close="detail" aria-label="Cerrar explicación">×</button></div></div><h2 id="detail-title" tabindex="-1">${escape(entry.phrase)}</h2><p class="word-hint">Selecciona una palabra para ver qué significa.</p><div class="detail-tags"><span class="level-badge">${entry.level}</span><span class="detail-register">${entry.register==='Ambos'?'Formal e informal':escape(entry.register)}</span></div><div class="audio-toolbar" aria-label="Pronunciación de la frase"><div class="audio-buttons"><button class="audio-play" data-audio="natural" aria-label="Escuchar pronunciación natural">▶ Natural</button><button data-audio="slow" aria-label="Escuchar pronunciación lenta">Despacio</button><button data-audio="repeat" aria-label="Repetir pronunciación">↻ Repetir</button><button data-action="stop-audio" aria-label="Detener audio">■</button></div><p id="speech-status" class="audio-status" role="status"></p></div><div class="detail-tabs" role="tablist" aria-label="Aprender esta frase">${[['understand','Entender'],['pronounce','Pronunciar'],['use','Usarla']].map(([key,label])=>`<button role="tab" data-detail-tab="${key}" aria-selected="${detailTab===key}" aria-controls="detail-panel" id="tab-${key}">${label}</button>`).join('')}</div><div id="detail-panel" role="tabpanel" aria-labelledby="tab-${detailTab}">${detailPanel(entry)}</div><button class="family-launch" data-family-open="${entry.id}"><span><strong>Familia de esta frase</strong><small>Cambia la persona, el tiempo o la intención.</small></span><span aria-hidden="true">→</span></button><div class="detail-actions"><button class="secondary" id="toggle-save" aria-pressed="${saved}">${saved?'♥ Guardada':'♡ Guardar'}</button><button class="primary" id="toggle-learned" aria-pressed="${learned}">${learned?'✓ Ya la entiendo':'Ya la entiendo'}</button></div>${phraseExtras(entry)}<div class="detail-navigation"><button data-action="previous-phrase" ${detailIndex===0?'disabled':''}>← Anterior</button><span>${detailIndex+1} de ${detailIds.length}</span><button data-action="next-phrase" ${detailIndex===detailIds.length-1?'disabled':''}>Siguiente →</button></div>`;
  }
  function renderVariant(entry){
    const parent=entries.get(entry.parent);
    $('#detail-content').innerHTML=`<div class="sheet-bar"><span class="detail-category">FAMILIA DE FRASES</span><button class="icon-button" data-close="detail" aria-label="Cerrar explicación">×</button></div><h2 id="detail-title" tabindex="-1">${escape(entry.phrase)}</h2><div class="detail-tags"><span class="level-badge">${entry.level}</span><span>${escape(entry.form)}</span></div><div class="audio-toolbar"><div class="audio-buttons"><button class="audio-play" data-audio="natural">▶ Natural</button><button data-audio="slow">Despacio</button><button data-audio="repeat">↻ Repetir</button><button data-action="stop-audio" aria-label="Detener audio">■</button></div><p id="speech-status" class="audio-status" role="status"></p></div><p class="meaning">${escape(entry.meaning)}</p><section class="usage-section"><h3>Cuándo usarla</h3><p>${escape(entry.usage)}</p></section><div class="variant-origin"><span class="section-label">VIENE DE ESTA EXPRESIÓN</span><button class="text-button" data-family-parent="${parent.id}">${escape(parent.phrase)} ↗</button></div><button class="family-launch" data-family-open="${parent.id}"><span><strong>Ver la familia completa</strong><small>Escucha y guarda otras formas de decirlo.</small></span><span aria-hidden="true">→</span></button><div class="detail-actions"><button class="secondary" id="toggle-save" aria-pressed="${entry.saved}">${entry.saved?'♥ Guardada':'♡ Guardar'}</button></div>${phraseExtras(entry)}<div class="detail-navigation"><button data-action="previous-phrase" ${detailIndex===0?'disabled':''}>← Anterior</button><span>${detailIndex+1} de ${detailIds.length}</span><button data-action="next-phrase" ${detailIndex===detailIds.length-1?'disabled':''}>Siguiente →</button></div>`;
  }
  function openPhrase(id,ids){
    stopMedia();detailIds=ids||(view==='today'?daily():core.paginate(filtered(),page).items).map(e=>e.id);
    detailIndex=detailIds.indexOf(id);if(detailIndex<0)return;
    englishRevealed=false;detailTab='understand';returnFocus=document.activeElement;renderDetail();if(!detail.open)detail.showModal();detail.scrollTop=0;$('#detail-title').focus({preventScroll:true});
  }
  async function toggle(key){
    const entry=activeEntry();
    if(key==='saved'&&!(entry.variant?entry.saved:state.saved.includes(entry.id)))return savePhrase(entry);
    if(entry.variant){
      if(key!=='saved')return;
      const button=$('#toggle-save');button.disabled=true;
      try{await families.setSaved([entry.id],!entry.saved);delete state.phraseFolders[entry.id];save();if(activeEntry()?.id===entry.id)renderDetail();}
      catch(error){announce(error.message);if(button.isConnected)button.disabled=false;}
      return;
    }
    if(key==='saved')delete state.phraseFolders[entry.id];
    const id=activeEntry().id,exists=state[key].includes(id);
    state[key]=exists?state[key].filter(item=>item!==id):[...state[key],id];save();
    if(key==='saved')refreshSavedAudio();
    const button=$(key==='saved'?'#toggle-save':'#toggle-learned');button.setAttribute('aria-pressed',String(!exists));
    button.textContent=key==='saved'?(exists?'♡ Guardar':'♥ Guardada'):(exists?'Ya la entiendo':'✓ Ya la entiendo');render();renderDetail();
  }
  function nextPhrase(direction){
    const next=detailIndex+direction;if(next<0||next>=detailIds.length)return;
    stopMedia();englishRevealed=false;detailIndex=next;renderDetail();detail.scrollTop=0;$('#detail-title').focus({preventScroll:true});
  }
  function audioStatus(text){for(const selector of ['#speech-status','#listen-status','#family-audio-status'])if($(selector))$(selector).textContent=text;}
  function stopAudio(){playSerial++;audio.pause();audio.loop=false;audio.currentTime=0;playingId=null;audioStatus('');}
  async function play(entry,speed){
    if(!entry)return;loop.pause();stopMedia();const token=++playSerial;lastSpeed=speed==='repeat'?lastSpeed:speed;playingId=entry.id;
    try{
      if(entry.variant)audioStatus('Preparando el audio…');
      const source=phraseSource(entry,lastSpeed);
      if(typeof source!=='string')window.RatitoWeb?.primeAudio(audio);
      const url=typeof source==='string'?source:await source;
      if(token!==playSerial)return;
      audio.loop=false;audio.src=url;listening.gain(audio,state.listening.voiceVolume/100,'single');audio.currentTime=0;await audio.play();if(token===playSerial)audioStatus('');
    }catch(error){if(token===playSerial)audioStatus(entry.variant&&error.code?error.message:'No se ha podido reproducir el audio. Vuelve a intentarlo.');}
  }
  audio.addEventListener('ended',()=>{playingId=null;audioStatus('');});
  audio.addEventListener('error',()=>{if(playingId!==null)audioStatus('No se pudo abrir el audio. Vuelve a intentarlo o revisa la instalación.');});
  function cancelRecording(){
    if(recordRequest)native({type:'record-cancel',request:recordRequest});
    if(['starting','recording','analysing'].includes(recordStage)&&$('#record-status'))$('#record-status').textContent='Grabación cancelada. Puedes volver a intentarlo.';
    recordRequest=null;recordStage='idle';clearInterval(recordClock);recordClock=null;
    if($('#start-recording'))$('#start-recording').disabled=!canRecord;
    if($('#stop-recording'))$('#stop-recording').disabled=true;
  }
  function stopMedia(){stopAudio();cancelRecording();document.querySelectorAll('audio').forEach(item=>item.pause());}
  function startRecording(){
    if(!canRecord)return;loop.pause();stopAudio();document.querySelectorAll('audio').forEach(item=>item.pause());cancelRecording();$('#record-result').innerHTML='';
    recordRequest=`${Date.now()}-${Math.random().toString(36).slice(2,9)}`;recordStage='starting';
    $('#start-recording').disabled=true;$('#record-status').textContent='Abriendo el micrófono…';
    if(!native({type:'record-start',id:activeEntry().id,phrase:activeEntry().phrase,request:recordRequest})){
      cancelRecording();$('#record-status').textContent='No se pudo abrir el micrófono.';
    }
  }
  window.onNativeMessage=message=>{
    if(message.type==='listening-finished'){announce('Ha terminado el tiempo de escucha.');return;}
    if(message.type==='shadowing')return window.RatitoShadowing.receive(message);
    if(message.type!=='recording'||message.request!==recordRequest||!detail.open||message.id!==activeEntry()?.id)return;
    const status=$('#record-status');if(!status)return;
    recordStage=message.stage;
    if(message.stage==='recording'){
      recordSeconds=0;status.textContent='● Grabando · 0 / 30 s';$('#stop-recording').disabled=false;
      clearInterval(recordClock);recordClock=setInterval(()=>{recordSeconds++;status.textContent=`● Grabando · ${Math.min(recordSeconds,30)} / 30 s`;},1000);
    }else if(message.stage==='analysing'){
      clearInterval(recordClock);status.textContent='Escuchando tu grabación…';$('#stop-recording').disabled=true;
    }else{
      clearInterval(recordClock);$('#start-recording').disabled=false;$('#stop-recording').disabled=true;
      if(message.stage==='error'){status.textContent=message.message;return;}
      if(message.stage==='result'){
        const result=message.comparison;status.textContent=`${result.matched} de ${result.total} palabras coinciden · ${message.duration} s`;
        $('#record-result').innerHTML=`<div class="recognition-result"><h4>Lo que se ha entendido</h4><p class="transcript">${escape(message.transcript||'No se han reconocido palabras.')}</p><div class="word-comparison">${result.words.map(w=>`<span class="${w.matched?'word-matched':'word-unclear'}">${escape(w.word)}</span>`).join(' ')}</div><p>${escape(result.message)}</p>${message.rhythm?`<p>${escape(message.rhythm)}</p>`:''}<label class="section-label">ESCUCHAR MI GRABACIÓN</label><audio controls preload="metadata" src="${escape(message.recording)}" aria-label="Mi grabación"></audio></div>`;
      }
    }
  };
  document.addEventListener('click',async event=>{
    const button=event.target.closest('button');if(!button||button.disabled)return;
    if(button.id==='pin-note'){
      const pinned=button.getAttribute('aria-pressed')!=='true';
      if(native({type:'pin',pinned})){button.setAttribute('aria-pressed',String(pinned));button.textContent=pinned?'Fijada encima':'Fijar encima';}
      return;
    }
    if(button.dataset.soloPhrase)return soloPhrase(button.dataset.soloPhrase.startsWith('variant-')?button.dataset.soloPhrase:Number(button.dataset.soloPhrase));
    if(button.dataset.movePhrase)return movePhrase(button.dataset.movePhrase);
    if(button.dataset.savedFolder){savedFolder=button.dataset.savedFolder;page=1;query='';category='';renderLibrary();return;}
    if(button.dataset.queueIndex!==undefined)return selectAudio(Number(button.dataset.queueIndex));
    if(button.dataset.loop)return audioCommand(button.dataset.loop,Boolean(button.closest('#audio-mini')));
    if(button.dataset.view)return changeView(button.dataset.view);
    if(button.dataset.close)return $(`#${button.dataset.close}`).close();
    if(button.dataset.phrase){
      clearTimeout(phraseOpenTimer);
      const open=()=>{
        const selection=window.getSelection();
        if(!button.isConnected||detail.open||$('#dictionary').open)return;
        if(selection&&!selection.isCollapsed&&button.contains(selection.anchorNode))return;
        openPhrase(button.dataset.phrase.startsWith('variant-')?button.dataset.phrase:Number(button.dataset.phrase));
      };
      // Un doble clic selecciona la palabra; Enter y el clic sencillo abren la frase.
      if(event.detail===0)open();
      else if(event.detail===1)phraseOpenTimer=setTimeout(open,300);
      return;
    }
    if(button.dataset.familyOpen)return families.open(entries.get(Number(button.dataset.familyOpen)));
    if(button.dataset.familyParent)return openPhrase(Number(button.dataset.familyParent),[Number(button.dataset.familyParent)]);
    if(button.dataset.audio)return play(activeEntry(),button.dataset.audio);
    if(button.dataset.practiceAudio)return play(practiceEntry(),button.dataset.practiceAudio);
    if(button.dataset.detailTab){stopMedia();detailTab=button.dataset.detailTab;renderDetail();$(`#tab-${detailTab}`).focus();return;}
    if(button.dataset.practiceMode){stopMedia();practiceMode=button.dataset.practiceMode;practiceRevealed=false;practiceAnswer='';renderPractice();return;}
    if(button.id==='show-about')return $('#about').showModal();
    if(button.id==='reveal-english'){englishRevealed=!englishRevealed;$('#phrase-english').hidden=!englishRevealed;button.setAttribute('aria-expanded',String(englishRevealed));button.innerHTML=`${englishRevealed?'Ocultar significado en inglés':'Ver significado en inglés'} <span aria-hidden="true">${englishRevealed?'−':'+'}</span>`;return;}
    if(button.id==='retry-save')return save();
    if(button.id==='toggle-save')return toggle('saved');
    if(button.id==='toggle-learned')return toggle('learned');
    if(button.id==='start-recording')return startRecording();
    if(button.id==='stop-recording'){native({type:'record-stop',request:recordRequest});button.disabled=true;return;}
    switch(button.dataset.action){
      case 'new-folder':return folders.edit();
      case 'edit-folder':return folders.edit(savedFolder);
      case 'toggle-audio-text':state.audioTextHidden=!state.audioTextHidden;save();loop.setProgram(phraseProgram());loop.emit();renderAudio();return;
      case 'retry-families':await families.load();return;
      case 'settings-back':view=settingsReturn;render();main.scrollTop=0;document.querySelector('[data-view="settings"]')?.focus({preventScroll:true});return;
      case 'battery-settings':window.RatitoDesktop?.send({type:'battery-settings'});return;
      case 'toggle-view':if(shadow.screen==='editor')shadow.captureEdit();state.viewMode=state.viewMode==='expanded'?'compact':'expanded';applyView();save();render();document.querySelector('[data-action="toggle-view"]')?.focus({preventScroll:true});return;
      case 'start-daily':openAudio();if(loop.status==='paused')loop.resume();return;
      case 'start-saved':openAudio(true,'saved',savedFolder==='all'?{kind:'all'}:{kind:'folder',id:savedFolder});if(loop.status==='paused'||loop.status==='ended')loop.resume();return;
      case 'open-audio':
        if(window.RatitoDesktop?.android&&loop.program.nativeSource?.id){
          const section=audioContext==='notes'?notes:shadow;view=audioContext==='notes'?'notes':'shadowing';
          if(!section.doc){render();await section.open(loop.program.nativeSource.id);return;}
        }
        if(audioContext==='notes'){view='notes';notes.screen='reader';render();return;}if(audioContext==='shadow'){view='shadowing';shadow.screen=shadow.previewing?'editor':'reader';render();return;}return openAudio(false,audioContext);
      case 'audio-detail':return openPhrase((loop.snapshot().entry||audioItems()[0]).id,audioItems().map(entry=>entry.id));
      case 'stop-audio':return stopAudio();
      case 'next-phrase':return nextPhrase(1);
      case 'previous-phrase':return nextPhrase(-1);
      case 'browse':return changeView('library');
      case 'clear':query='';category='';state.level='';page=1;save();refreshAudio();renderLibrary();return $('#search').focus();
      case 'next-page':page++;break;
      case 'previous-page':page--;break;
      case 'reveal-practice':practiceAnswer=$('#practice-answer').value;practiceRevealed=true;return renderPracticeAnswer();
      case 'next-practice':stopMedia();practiceIndex++;practiceRevealed=false;practiceAnswer='';renderPractice();main.scrollTop=0;return;
      case 'practice-detail':return openPhrase(practiceEntry().id,[practiceEntry().id]);
      default:return;
    }
    renderResults();main.scrollTop=0;$('#search').focus({preventScroll:true});
  });
  function applySetting(field,commit=true){
    const key=field.dataset.preference;
    let value=field.type==='checkbox'?field.checked:(field.type==='number'||key==='daily.repetitions')?Number(field.value):field.value;
    const feedback=$('#settings-feedback');
    if(field.type==='number'&&(!field.value.trim()||!Number.isInteger(value)||value<Number(field.min)||value>Number(field.max))){
      if(commit){field.setAttribute('aria-invalid','true');if(feedback)feedback.textContent=`Escribe un número entero entre ${field.min} y ${field.max}.`;}
      return;
    }
    field.removeAttribute('aria-invalid');
    if(key==='dailyCount'){
      if(state.dailyCount!==value){state=core.changeDailyCount(state,value,date);refreshAudio();}
    }else if(key==='level'){
      state.level=value;page=1;practiceIndex=0;practiceAnswer='';practiceRevealed=false;refreshAudio();
    }else if(key==='viewMode'||key==='textSize'){
      state[key]=value;applyView();
    }else if(key.startsWith('audio.')){
      state.audioSettings=core.cleanAudioSettings({...state.audioSettings,[key.slice(6)]:value});
      if(audioContext!=='shadow')loop.configure(state.audioSettings);
    }else if(key.startsWith('family.')){
      state.familySettings=core.cleanFamilySettings({...state.familySettings,[key.slice(7)]:value});families.preferencesChanged();
    }else if(key.startsWith('daily.')){
      state.dailyPlayback=core.cleanDailyPlayback({...state.dailyPlayback,[key.slice(6)]:value});
      if(['daily','saved'].includes(audioContext)){loop.setProgram(phraseProgram());loop.emit();}
      else if(audioContext==='notes'&&key==='daily.loop'){notes.configureLoop();}
    }else return;
    save();
    const transition=document.querySelector('[data-preference="audio.transition"]');
    if(transition){transition.min=state.audioSettings.pause+1;if(commit||key==='audio.pause')transition.value=state.audioSettings.transition;}
    if(feedback)feedback.textContent='Preferencias guardadas.';
    if(view==='audio'&&$('.audio-page .collection-count')){
      $('.audio-page .collection-count').textContent=`${audioItems().length} ${audioItems().length===1?'frase':'frases'}. ${state.dailyPlayback.repetitions===1?'Una escucha':state.dailyPlayback.repetitions+' escuchas'}. A tu ritmo.`;
      updateAudioUI(loop.snapshot());
    }
  }
  document.addEventListener('input',event=>{
    if(['audio.pause','audio.transition'].includes(event.target.dataset.preference))return applySetting(event.target,false);
    if(event.target.id==='search'){query=event.target.value;page=1;renderResults();}
    if(event.target.id==='practice-answer')practiceAnswer=event.target.value;
  });
  document.addEventListener('change',event=>{
    if(event.target.dataset.preference)return applySetting(event.target);
    if(event.target.id==='category'){category=event.target.value;page=1;renderResults();}
    if(event.target.id==='level-select'){stopMedia();state.level=event.target.value;page=1;practiceIndex=0;practiceAnswer='';practiceRevealed=false;save();refreshAudio();render();main.scrollTop=0;$('#level-select').focus();}
  });
  document.addEventListener('keydown',event=>{
    if(event.key==='Enter'&&event.target.dataset.preference&&event.target.type==='number'){event.preventDefault();event.target.blur();return;}
    if(folders.dialog.open||families.dialog.open||!detail.open||event.shiftKey||$('#dictionary').open||['INPUT','TEXTAREA','AUDIO'].includes(event.target.tagName))return;
    if(event.target.getAttribute('role')==='tab'&&(event.key==='ArrowRight'||event.key==='ArrowLeft')){
      event.preventDefault();const tabs=['understand','pronounce','use'];const shift=event.key==='ArrowRight'?1:-1;
      stopMedia();detailTab=tabs[(tabs.indexOf(detailTab)+shift+3)%3];renderDetail();$(`#tab-${detailTab}`).focus();return;
    }
    if(event.key==='ArrowRight'){event.preventDefault();nextPhrase(1);}
    if(event.key==='ArrowLeft'){event.preventDefault();nextPhrase(-1);}
  });
  detail.addEventListener('close',()=>{
    stopMedia();const id=returnFocus?.dataset?.phrase;const target=document.querySelector(`[data-phrase="${id}"]`);
    if(target)target.focus({preventScroll:true});else document.querySelector(`[data-view="${view}"]`).focus();
  });
  for(const dialog of document.querySelectorAll('dialog:not(#dictionary)'))dialog.addEventListener('click',event=>{
    if(event.target!==dialog)return;const box=dialog.getBoundingClientRect();
    if(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)dialog.close();
  });
  function checkDay(){const current=core.dateKey();if(current===date)return;date=current;refreshAudio();if(view==='today')render();announce(`Un nuevo día. Ya tienes ${daily().length} ${daily().length===1?'frase nueva':'frases nuevas'}.`);}
  setInterval(checkDay,15000);window.addEventListener('focus',checkDay);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkDay();});
  window.addEventListener('beforeunload',()=>{notes.leave();if(audioContext==='shadow')shadow.persistPosition(loop.snapshot(),true);if(!window.RatitoDesktop?.android)loop.stop();stopMedia();});
  document.addEventListener('play',event=>{if(event.target.closest?.('#record-result')){loop.pause();stopAudio();}},true);
  if(!isNative)$('#storage-description').textContent='Esta vista guarda tu progreso en este navegador, por separado de la aplicación de escritorio. El audio funciona sin internet; la grabación y su análisis están en la ventana de escritorio.';
  if(window.RatitoDesktop?.android)$('#storage-description').textContent='Tu progreso y tu biblioteca se guardan en este dispositivo. El aprendizaje y la práctica oral funcionan sin conexión. Actualizar conserva los datos; desinstalar la aplicación los borra.';
  if(window.NATIVE_CAPABILITIES?.pin){
    $('#desktop-tools').hidden=false;
    $('#pin-note').setAttribute('aria-pressed',String(window.NATIVE_STATE.pinned));
    $('#pin-note').textContent=window.NATIVE_STATE.pinned?'Fijada encima':'Fijar encima';
  }
  applyView();render();save();families.load();
  if(window.NATIVE_WARNING||initialWarning){$('#initial-warning').textContent=window.NATIVE_WARNING||initialWarning;$('#initial-warning').hidden=false;}
  if(window.RatitoWeb){
    window.RatitoWeb.onState=value=>{
      const previousSaved=JSON.stringify([state.saved,state.savedFolders,state.phraseFolders]),previousHidden=state.audioTextHidden,previousListening=JSON.stringify(state.listening);
      state=core.cleanState(value);applyView();
      if(previousListening!==JSON.stringify(state.listening))listening.apply();
      if(previousSaved!==JSON.stringify([state.saved,state.savedFolders,state.phraseFolders]))refreshSavedAudio();
      $('#saved-count').textContent=savedPhrases().length||'';
      if(view==='audio'&&previousHidden!==state.audioTextHidden)renderAudio();
      if(!loop.active&&!detail.open&&notes?.screen!=='editor'&&shadow?.screen!=='editor'&&!main.contains(document.activeElement))render();
    };
    document.addEventListener('ratito-web-refresh',()=>{
      if(notes.screen==='shelf'&&notes.loaded)notes.list();
      if(shadow.screen==='shelf'&&shadow.loaded){shadow.loaded=false;shadow.load();}
      if(!loop.active)families.load();
    });
    $('#recording-privacy-description').textContent='El micrófono solo se activa al pulsar Grabar y se detiene a los 30 segundos. La grabación se envía a tu servidor privado para comparar palabras y se borra al terminar. Necesita conexión y no puntúa tu acento.';
    $('#storage-description').textContent='Tu biblioteca se guarda en tu servidor privado y se comparte entre tus dispositivos. Los contenidos descargados también están disponibles sin conexión.';
  }
})();
