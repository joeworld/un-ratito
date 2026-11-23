/* Apuntes personales. Comparten la voz y el reproductor de Un ratito. */
(() => {
  'use strict';
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  class Section {
    constructor(options){
      Object.assign(this,options);
      this.screen='shelf';this.doc=null;this.draft=null;this.loaded=false;this.loading=false;
      this.rows=[];this.page=1;this.pages=1;this.total=0;this.query='';this.trash=false;this.error='';
      this.saving=Promise.resolve();this.busy=false;this.listRevision=0;this.openRevision=0;
      document.addEventListener('click',e=>this.click(e));
      document.addEventListener('input',e=>this.input(e));
      document.addEventListener('submit',e=>{if(e.target.id==='note-form'){e.preventDefault();this.save();}});
    }
    get slot(){return this.isNative?'desktop':'browser';}
    async load(){
      if(this.loading)return;this.loading=true;this.error='';
      try{
        const [result,draft]=await Promise.all([this.request('notes-list',{}),this.request('note-draft-get',{slot:this.slot})]);
        Object.assign(this,{rows:result.notes,total:result.total,pages:result.pages,page:result.page,voice:result.voice,draft,loaded:true});
      }catch(error){this.error=error.message;}
      this.loading=false;if(this.isVisible())this.render();
    }
    async list(){
      const revision=++this.listRevision;this.listing=true;
      try{
        const result=await this.request('notes-list',{query:this.query,page:this.page,trash:this.trash});
        if(revision!==this.listRevision)return;
        Object.assign(this,{rows:result.notes,total:result.total,pages:result.pages,page:result.page,voice:result.voice});this.error='';
      }catch(error){if(revision===this.listRevision)this.error=error.message;}
      if(revision===this.listRevision){this.listing=false;if(this.isVisible()&&this.screen==='shelf')this.renderRows();this.notice();}
    }
    notice(){
      const target=this.main.querySelector('#notes-error');
      if(target){target.hidden=!this.error;target.textContent=this.error;}
    }
    render(){
      if(!this.loaded&&!this.loading&&!this.error)this.load();
      const heading=this.screen==='editor'?(this.draft?.id?'Editar nota.':'Nueva nota.'):this.screen==='reader'?escape(this.doc?.title):this.trash?'Papelera.':'Mis notas.';
      this.main.innerHTML=`<section class="notes-page"><div class="page-header"><h1>${heading}</h1>${this.viewControl()}</div><p id="notes-error" class="shadow-error" role="alert" hidden></p><div id="notes-content"></div></section>`;
      this.notice();
      if(!this.loaded){this.main.querySelector('#notes-content').innerHTML=this.loading?'<p class="tiny-note" role="status">Abriendo tus notas…</p>':'<button class="secondary" data-note="retry">Volver a intentar</button>';return;}
      if(this.screen==='editor'&&this.draft)this.renderEditor();
      else if(this.screen==='reader'&&this.doc)this.renderReader();
      else this.renderShelf();
      this.refreshMini();
    }
    renderShelf(){
      this.main.querySelector('#notes-content').innerHTML=`<p class="collection-count">${this.trash?'Aquí puedes recuperar las notas que apartaste.':'Lo que aprendes, a mano para volver.'}</p><div class="notes-tools">${this.trash?'<button class="text-button" data-note="shelf">← Mis notas</button>':`<button class="primary" data-note="new">${this.draft?'Continuar borrador':'Nueva nota'}</button><button class="text-button" data-note="trash">Papelera</button>`}</div><label class="search-box notes-search"><span aria-hidden="true">⌕</span><input id="notes-search" type="search" maxlength="200" placeholder="Buscar entre tus apuntes…" aria-label="Buscar notas" value="${escape(this.query)}"></label><div id="notes-results"></div><p class="tiny-note notes-footnote">${window.RatitoWeb?'Guardadas en tu biblioteca privada. Sin conexión puedes abrir las notas que ya has consultado y escuchar sus audios descargados.':'Guardadas en este ordenador. Puedes leerlas y escucharlas sin conexión.'}</p>`;
      this.renderRows();
    }
    renderRows(){
      const target=this.main.querySelector('#notes-results');if(!target)return;
      target.innerHTML=`<p class="result-meta" role="status">${this.total} ${this.total===1?'nota':'notas'}</p>${this.rows.length?`<ul class="notes-list">${this.rows.map(row=>`<li><${this.trash?'div':'button'} ${this.trash?'':'data-note-open="'+row.id+'"'} class="note-link"><strong>${escape(row.title)}</strong><span>${escape(row.excerpt)}</span><small>${escape(row.source||new Intl.DateTimeFormat('es-ES',{day:'numeric',month:'short'}).format(new Date(row.updated)))}</small></${this.trash?'div':'button'}><button class="text-button" ${this.trash?'data-note-restore':'data-note-listen'}="${row.id}" aria-label="${this.trash?'Recuperar':'Escuchar'}: ${escape(row.title)}">${this.trash?'Recuperar':'▶ Escuchar'}</button></li>`).join('')}</ul><div class="pagination"><button data-note="prev" aria-label="Página anterior" ${this.page===1?'disabled':''}>←</button><span>${this.page} de ${this.pages}</span><button data-note="next" aria-label="Página siguiente" ${this.page===this.pages?'disabled':''}>→</button></div>`:`<div class="empty"><h2>${this.query?'No hay coincidencias.':this.trash?'La papelera está vacía.':'Una frase que quieras recordar.'}</h2><p>${this.query?'Prueba con otra palabra.':this.trash?'Las notas que apartes aparecerán aquí.':'Escribe o pega lo que hayas aprendido en otra aplicación, un libro o una conversación. Después, escúchalo a tu ritmo.'}</p>${!this.query&&!this.trash?'<button class="secondary" data-note="new">Escribir mi primera nota</button>':''}</div>`}`;
    }
    renderEditor(){
      const d=this.draft;
      this.main.querySelector('#notes-content').innerHTML=`<button class="text-button notes-back" data-note="back">← Mis notas</button><form id="note-form" class="note-form"><label for="note-title">Título <span>opcional</span></label><input id="note-title" name="title" maxlength="160" value="${escape(d.title)}" placeholder="Una idea para recordarlo"><label for="note-text">Tu nota</label><textarea id="note-text" name="text" maxlength="20000" rows="10" required placeholder="Una expresión, un ejemplo, algo que has aprendido…" aria-describedby="note-hint">${escape(d.text)}</textarea><div class="note-editor-meta"><p id="note-hint">Separa las ideas en párrafos para escucharlas con más claridad.</p><span id="note-count">${d.text.length.toLocaleString('es-ES')} / 20.000</span></div><details class="note-pauses"><summary>Añadir una pausa al escuchar</summary><p>Escribe <code>[pausa 2s]</code> donde quieras dejar dos segundos de silencio. Puedes usar entre 0,2 y 30 segundos.</p></details><div id="note-correction"></div><label for="note-source">Dónde lo aprendiste <span>opcional</span></label><input id="note-source" name="source" maxlength="160" value="${escape(d.source)}" placeholder="Un libro, una conversación, otra aplicación…"><div class="note-save-actions"><button type="submit" class="primary" ${this.busy?'disabled':''}>${this.busy?'Guardando…':'Guardar nota'}</button><button type="button" class="text-button" data-note="discard" ${this.busy?'disabled':''}>Descartar borrador</button></div><p id="note-draft-status" class="tiny-note" role="status">${escape(this.draftStatus||'')}</p>${this.conflict?'<button type="button" class="secondary" data-note="copy">Guardar como nota nueva</button>':''}</form>`;
      this.renderCorrection();
      this.main.querySelectorAll('#note-form input,#note-form textarea').forEach(field=>{field.disabled=this.busy;});
    }
    renderCorrection(){
      if(!this.isVisible()||this.screen!=='editor')return;
      const target=this.main.querySelector('#note-correction');if(!target)return;
      const c=this.correction,valid=c&&c.draft===this.draft,stale=valid&&this.draft.text!==c.before;
      const undo=this.correctionUndo,canUndo=undo&&undo.draft===this.draft&&this.draft.text===undo.after;
      target.innerHTML=`<div class="note-correction-tools"><button type="button" class="secondary" data-note="correct" ${this.busy||c?.pending?'disabled':''}>${c?.pending?'Revisando…':'Corregir con IA'}</button>${canUndo?'<button type="button" class="text-button" data-note="correction-undo">Deshacer corrección</button>':''}</div><p class="tiny-note">Selecciona una frase para revisar solo esa parte. Se envía a Claude la selección o, si no hay selección, la nota entera. Necesita conexión y saldo.</p>${valid&&c.pending?'<p class="tiny-note" role="status">Preparando una propuesta. Puedes seguir escribiendo.</p>':''}${valid&&c.error?`<p class="correction-message" role="alert">${escape(c.error)}</p>${c.connection?'<button type="button" class="text-button" data-study-context="">Revisar conexión</button>':''}`:''}${valid&&c.result?`<section class="note-proposal" aria-labelledby="note-proposal-title">${stale?'<p class="correction-message" role="status">Has cambiado el texto desde la consulta. Vuelve a corregirlo para revisar tu última versión.</p>':''}<h3 id="note-proposal-title">${c.result.text===c.original?'Sin cambios propuestos.':'Una forma de decirlo'}</h3>${c.result.text!==c.original?`<p class="note-corrected">${escape(c.result.text)}</p>${c.result.changes.length?`<ul>${c.result.changes.map(change=>`<li>${escape(change)}</li>`).join('')}</ul>`:''}<details><summary>Ver el original</summary><p class="note-original">${escape(c.original)}</p></details><div class="note-proposal-actions"><button type="button" class="primary" data-note="correction-apply" ${stale||this.busy?'disabled':''}>Usar corrección</button><button type="button" class="text-button" data-note="correction-dismiss">Descartar propuesta</button></div>`:'<p class="tiny-note">No se proponen cambios.</p><button type="button" class="text-button" data-note="correction-dismiss">Cerrar</button>'}</section>`:''}`;
    }
    async correct(){
      if(this.busy||this.correction?.pending||!this.draft)return;
      const field=this.main.querySelector('#note-text'),before=this.draft.text;
      const selected=field&&field.selectionEnd>field.selectionStart;
      const start=selected?field.selectionStart:0,end=selected?field.selectionEnd:before.length;
      const original=before.slice(start,end),c={draft:this.draft,before,start,end,original,pending:false};
      this.correction=c;
      if(!original.trim()||original.length>6000){c.error='Selecciona una frase o un fragmento de hasta 6.000 caracteres para corregirlo.';this.renderCorrection();return;}
      c.pending=true;this.renderCorrection();
      try{
        const result=await this.request('study-correct',{text:original});
        if(this.correction!==c||this.draft!==c.draft)return;
        if(before.length-original.length+result.text.length>20000)throw new Error('La propuesta supera el tamaño de una nota. Prueba con una selección más corta.');
        c.result=result;
      }catch(error){if(this.correction===c&&this.draft===c.draft){c.error=error.message;c.connection=true;}}
      finally{c.pending=false;if(this.correction===c)this.renderCorrection();}
    }
    applyCorrection(){
      const c=this.correction;
      if(this.busy||!c?.result||this.draft!==c.draft||this.draft.text!==c.before)return;
      const after=c.before.slice(0,c.start)+c.result.text+c.before.slice(c.end);
      this.correctionUndo={draft:this.draft,before:c.before,after};this.draft.text=after;this.correction=null;
      this.renderEditor();this.queueDraft();this.announce('Corrección aplicada al borrador. Guarda la nota cuando esté a tu gusto.');
    }
    undoCorrection(){
      const u=this.correctionUndo;
      if(this.busy||!u||this.draft!==u.draft||this.draft.text!==u.after)return;
      this.draft.text=u.before;this.correctionUndo=null;this.correction=null;
      this.renderEditor();this.queueDraft();this.announce('Texto anterior recuperado.');
    }
    beginEdit(doc=null){
      if(this.draft){
        if(doc&&doc.id!==this.draft.id)this.announce('Primero termina o descarta el borrador que tienes abierto.');
      }else{
        this.correction=null;this.correctionUndo=null;
        this.draft=doc?{id:doc.id,revision:doc.revision,title:doc.title,text:doc.text,source:doc.source}:{id:null,revision:null,title:'',text:'',source:''};
        this.queueDraft();
      }
      if(this.isCurrent())this.loop.pause();
      this.screen='editor';this.error='';this.render();this.main.querySelector('#note-text')?.focus();
    }
    input(event){
      if(!this.isVisible())return;
      if(event.target.id==='notes-search'){
        this.query=event.target.value;this.page=1;this.listRevision++;
        clearTimeout(this.searchTimer);this.searchTimer=setTimeout(()=>this.list(),180);return;
      }
      if(this.screen!=='editor'||!event.target.closest('#note-form')||!this.draft||this.busy)return;
      this.draft[event.target.name]=event.target.value;
      if(event.target.name==='text'){this.correctionUndo=null;this.renderCorrection();}
      this.main.querySelector('#note-count').textContent=`${this.draft.text.length.toLocaleString('es-ES')} / 20.000`;
      this.draftStatus='Guardando borrador…';this.showDraftStatus();
      clearTimeout(this.draftTimer);this.draftTimer=setTimeout(()=>this.queueDraft(),350);
    }
    showDraftStatus(){const target=this.main.querySelector('#note-draft-status');if(target)target.textContent=this.draftStatus;}
    queueDraft(value=this.draft){
      clearTimeout(this.draftTimer);
      const draft=value?{...value}:null;
      const operation=this.saving.catch(()=>{}).then(()=>this.request('note-draft-save',{slot:this.slot,draft}));
      this.saving=operation;
      operation.then(()=>{this.draftStatus=draft?'Borrador guardado.':'';this.showDraftStatus();},()=>{this.draftStatus='No se ha guardado el borrador. Pulsa «Guardar nota» para volver a intentarlo.';this.showDraftStatus();});
      return operation;
    }
    leave(){if(this.screen==='editor'&&this.draft&&!this.busy)this.queueDraft();}
    async save(copy=false){
      if(this.busy||!this.draft)return;this.busy=true;this.error='';this.conflict=false;
      const draft={...this.draft};if(copy){draft.id=null;draft.revision=null;}
      this.render();
      try{
        await this.queueDraft();
        const doc=await this.request('note-save',draft);
        this.draft={...draft,id:doc.id,revision:doc.revision};
        // Borrar el borrador solo después de guardar el texto correctamente.
        await this.queueDraft(null);
        if(this.isCurrent())this.loop.stop();
        this.doc=doc;this.draft=null;this.correction=null;this.correctionUndo=null;this.screen='reader';this.announce('Nota guardada.');
        this.list();
      }catch(error){this.error=error.message;this.conflict=['conflict','missing'].includes(error.code);}
      this.busy=false;if(this.isVisible())this.render();
    }
    async open(id,play=false){
      const revision=++this.openRevision;this.error='';
      try{
        const doc=await this.request('note-get',{id});
        if(revision!==this.openRevision||!this.isVisible())return;
        const restoring=window.RatitoDesktop?.android&&!this.doc&&this.loop.program.nativeSource?.id===id;
        if(this.isCurrent()&&!restoring&&(this.doc?.id!==id||this.doc?.revision!==doc.revision))this.loop.stop();
        this.doc=doc;this.screen='reader';this.render();this.main.scrollTop=0;
        if(play)this.start();
      }catch(error){if(revision===this.openRevision){this.error=error.message;this.notice();}}
    }
    renderReader(){
      const items=this.doc.narration;
      this.main.querySelector('#notes-content').innerHTML=`<div class="note-reader-meta"><button class="text-button" data-note="back">← Mis notas</button><button class="text-button" data-note="edit">Editar nota</button></div>${this.doc.source?`<p class="note-origin">${escape(this.doc.source)}</p>`:''}<div class="note-reader-layout"><aside class="note-listening"><p class="section-label">ESCUCHAR TU NOTA</p>${window.RatitoAudio.controls()}<label class="note-speed">Velocidad<select data-preference="audio.speed" aria-label="Velocidad de la nota">${[['slow','Despacio'],['natural','Natural'],['fast','Ágil']].map(([v,l])=>`<option value="${v}" ${this.getSpeed()===v?'selected':''}>${l}</option>`).join('')}</select></label><label class="settings-switch"><span><strong>Volver a empezar al terminar</strong><small>Comparte este ajuste con Hoy y Guardadas.</small></span><input data-preference="daily.loop" type="checkbox" role="switch" ${this.getLoop()?'checked':''}></label><p id="note-audio-status" class="loop-status" role="status"></p><p id="note-position" class="tiny-note"></p></aside><div class="note-reading" aria-label="Texto de la nota">${items.map((item,index)=>`<button class="note-passage" data-note-part="${index}" aria-label="Escuchar parte ${index+1}"><span>${escape(item.phrase)}</span>${item.pauseAfter?`<small>Pausa · ${String(item.pauseAfter).replace('.',',')} s</small>`:''}</button>`).join('')}</div></div><div class="note-footer"><button class="text-button" data-note="remove">Mover a la papelera</button></div>`;
      this.update(this.loop.snapshot());
    }
    program(index=0){
      const doc=this.doc;
      return {index,context:'notes',nativeSource:{id:doc.id},title:doc.title,repetitions:1,loop:this.getLoop(),gap:0,transition:0,pausePolicy:'exact',source:(entry,speed)=>this.audioSource(doc,entry,speed)};
    }
    configureLoop(){
      // Keep the active source, including a native queue restored before opening its note.
      this.loop.setProgram({...this.loop.program,loop:this.getLoop(),source:this.loop.source});
      this.loop.emit();
    }
    start(index=0){
      if(!this.doc)return;
      this.activate();
      this.loop.start(this.doc.narration,{speed:this.getSpeed()},this.program(index));
    }
    command(command){
      if(!this.doc)return;
      if(!this.isCurrent()||!this.loop.active||this.loop.status==='ended'){if(command==='toggle')this.start();return;}
      if(command==='stop')this.loop.stop();else if(command==='next')this.loop.next();else if(this.loop.status==='playing')this.loop.pause();else this.loop.resume();
    }
    update(snapshot){
      const current=this.isCurrent()&&this.loop.active;
      if(current&&this.doc&&snapshot.status==='playing'&&!snapshot.loading){
        const next=this.loop.items[snapshot.index+1],key=next?`${this.doc.id}:${this.doc.revision}:${next.id}:${this.getSpeed()}`:'';
        if(next&&key!==this.prefetchKey){this.prefetchKey=key;this.audioSource(this.doc,next,this.getSpeed()==='slow'?'slow':'natural').catch(()=>{});}
      }
      if(!this.isVisible()||this.screen!=='reader'||!this.doc)return;
      const toggle=this.main.querySelector('#loop-toggle');if(!toggle)return;
      const status=current?snapshot.status:'idle';
      toggle.textContent=status==='playing'?'Pausar':status==='paused'?'Reanudar':status==='error'?'Reintentar':status==='ended'?'Volver a escuchar':'Reproducir';
      toggle.setAttribute('aria-label',`${toggle.textContent} nota`);
      this.main.querySelector('#loop-next').setAttribute('aria-label','Pasar a la siguiente parte');
      this.main.querySelector('#loop-next').disabled=!current||(!this.getLoop()&&snapshot.index>=this.doc.narration.length-1)||status==='ended';
      this.main.querySelector('#loop-stop').disabled=!current;
      this.main.querySelector('#note-audio-status').textContent=current&&snapshot.loading?'Preparando el audio…':status==='error'?snapshot.error:status==='paused'?'En pausa':status==='ended'?'Nota terminada.':status==='playing'?(snapshot.phase==='gap'?'Una pausa…':'Escuchando'):'';
      this.main.querySelector('#note-position').textContent=current?`Parte ${snapshot.index+1} de ${snapshot.total}${this.getLoop()?' · Vuelta '+snapshot.cycle:''}`:'';
      this.main.querySelectorAll('[data-note-part]').forEach(button=>{if(current&&Number(button.dataset.notePart)===snapshot.index)button.setAttribute('aria-current','true');else button.removeAttribute('aria-current');});
    }
    async recover(id){
      try{await this.request('note-restore',{id});this.announce('Nota recuperada.');await this.list();}catch(error){this.error=error.message;this.notice();}
    }
    async remove(){
      try{
        if(this.isCurrent())this.loop.stop();
        await this.request('note-trash',{id:this.doc.id});this.doc=null;this.screen='shelf';this.trash=false;this.query='';this.page=1;
        this.announce('Nota en la papelera. Puedes recuperarla cuando quieras.');await this.list();if(this.isVisible())this.render();
      }catch(error){this.error=error.message;this.notice();}
    }
    click(event){
      if(!this.isVisible())return;
      const button=event.target.closest('button');if(!button)return;
      if(button.dataset.noteOpen)return this.open(button.dataset.noteOpen);
      if(button.dataset.noteListen)return this.open(button.dataset.noteListen,true);
      if(button.dataset.noteRestore)return this.recover(button.dataset.noteRestore);
      if(button.dataset.notePart!==undefined){
        // Un doble clic sigue permitiendo consultar una palabra en el diccionario.
        clearTimeout(this.selectionTimer);
        if(event.detail===0)this.start(Number(button.dataset.notePart));
        else if(event.detail===1)this.selectionTimer=setTimeout(()=>{if(button.isConnected&&window.getSelection().isCollapsed&&!document.querySelector('#dictionary').open)this.start(Number(button.dataset.notePart));},300);
        return;
      }
      const action=button.dataset.note;if(!action||this.busy)return;
      if(action==='correct')return this.correct();
      if(action==='correction-apply')return this.applyCorrection();
      if(action==='correction-undo')return this.undoCorrection();
      if(action==='correction-dismiss'){this.correction=null;this.renderCorrection();return;}
      if(action==='retry')return this.load();
      if(action==='new')return this.beginEdit();
      if(action==='edit')return this.beginEdit(this.doc);
      if(action==='copy')return this.save(true);
      if(action==='remove')return this.remove();
      if(action==='discard'){
        this.busy=true;
        this.queueDraft(null).then(()=>{this.draft=null;this.correction=null;this.correctionUndo=null;this.conflict=false;this.screen='shelf';},error=>{this.error=error.message;}).finally(()=>{this.busy=false;if(this.isVisible())this.render();});return;
      }
      if(['back','shelf','trash'].includes(action)){
        this.leave();this.openRevision++;this.screen='shelf';this.trash=action==='trash';this.query='';this.page=1;this.error='';this.render();this.list();this.main.scrollTop=0;return;
      }
      if(action==='prev'||action==='next'){this.page+=action==='next'?1:-1;this.list();}
    }
  }
  window.RatitoNotes={Section};
})();
