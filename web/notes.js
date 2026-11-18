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
      this.main.querySelector('#notes-content').innerHTML=`<p class="collection-count">${this.trash?'Aquí puedes recuperar las notas que apartaste.':'Lo que aprendes, a mano para volver.'}</p><div class="notes-tools">${this.trash?'<button class="text-button" data-note="shelf">← Mis notas</button>':`<button class="primary" data-note="new">${this.draft?'Continuar borrador':'Nueva nota'}</button><button class="text-button" data-note="trash">Papelera</button>`}</div><label class="search-box notes-search"><span aria-hidden="true">⌕</span><input id="notes-search" type="search" maxlength="200" placeholder="Buscar entre tus apuntes…" aria-label="Buscar notas" value="${escape(this.query)}"></label><div id="notes-results"></div><p class="tiny-note notes-footnote">Guardadas en este ordenador. Puedes leerlas y escucharlas sin conexión.</p>`;
      this.renderRows();
    }
    renderRows(){
      const target=this.main.querySelector('#notes-results');if(!target)return;
      target.innerHTML=`<p class="result-meta" role="status">${this.total} ${this.total===1?'nota':'notas'}</p>${this.rows.length?`<ul class="notes-list">${this.rows.map(row=>`<li><${this.trash?'div':'button'} ${this.trash?'':'data-note-open="'+row.id+'"'} class="note-link"><strong>${escape(row.title)}</strong><span>${escape(row.excerpt)}</span><small>${escape(row.source||new Intl.DateTimeFormat('es-ES',{day:'numeric',month:'short'}).format(new Date(row.updated)))}</small></${this.trash?'div':'button'}><button class="text-button" ${this.trash?'data-note-restore':'data-note-listen'}="${row.id}" aria-label="${this.trash?'Recuperar':'Escuchar'}: ${escape(row.title)}">${this.trash?'Recuperar':'▶ Escuchar'}</button></li>`).join('')}</ul><div class="pagination"><button data-note="prev" aria-label="Página anterior" ${this.page===1?'disabled':''}>←</button><span>${this.page} de ${this.pages}</span><button data-note="next" aria-label="Página siguiente" ${this.page===this.pages?'disabled':''}>→</button></div>`:`<div class="empty"><h2>${this.query?'No hay coincidencias.':this.trash?'La papelera está vacía.':'Una frase que quieras recordar.'}</h2><p>${this.query?'Prueba con otra palabra.':this.trash?'Las notas que apartes aparecerán aquí.':'Escribe o pega lo que hayas aprendido en otra aplicación, un libro o una conversación. Después, escúchalo a tu ritmo.'}</p>${!this.query&&!this.trash?'<button class="secondary" data-note="new">Escribir mi primera nota</button>':''}</div>`}`;
    }
    renderEditor(){
      const d=this.draft;
      this.main.querySelector('#notes-content').innerHTML=`<button class="text-button notes-back" data-note="back">← Mis notas</button><form id="note-form" class="note-form"><label for="note-title">Título <span>opcional</span></label><input id="note-title" name="title" maxlength="160" value="${escape(d.title)}" placeholder="Una idea para recordarlo"><label for="note-text">Tu nota</label><textarea id="note-text" name="text" maxlength="20000" rows="10" required placeholder="Una expresión, un ejemplo, algo que has aprendido…" aria-describedby="note-hint">${escape(d.text)}</textarea><div class="note-editor-meta"><p id="note-hint">Separa las ideas en párrafos para escucharlas con más claridad.</p><span id="note-count">${d.text.length.toLocaleString('es-ES')} / 20.000</span></div><details class="note-pauses"><summary>Añadir una pausa al escuchar</summary><p>Escribe <code>[pausa 2s]</code> donde quieras dejar dos segundos de silencio. Puedes usar entre 0,2 y 30 segundos.</p></details><label for="note-source">Dónde lo aprendiste <span>opcional</span></label><input id="note-source" name="source" maxlength="160" value="${escape(d.source)}" placeholder="Un libro, una conversación, otra aplicación…"><div class="note-save-actions"><button type="submit" class="primary" ${this.busy?'disabled':''}>${this.busy?'Guardando…':'Guardar nota'}</button><button type="button" class="text-button" data-note="discard" ${this.busy?'disabled':''}>Descartar borrador</button></div><p id="note-draft-status" class="tiny-note" role="status">${escape(this.draftStatus||'')}</p>${this.conflict?'<button type="button" class="secondary" data-note="copy">Guardar como nota nueva</button>':''}</form>`;
      this.main.querySelectorAll('#note-form input,#note-form textarea').forEach(field=>{field.disabled=this.busy;});
    }
    beginEdit(doc=null){
      if(this.draft){
        if(doc&&doc.id!==this.draft.id)this.announce('Primero termina o descarta el borrador que tienes abierto.');
      }else{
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
        this.doc=doc;this.draft=null;this.screen='reader';this.announce('Nota guardada.');
        this.list();
      }catch(error){this.error=error.message;this.conflict=['conflict','missing'].includes(error.code);}
      this.busy=false;if(this.isVisible())this.render();
    }
    async open(id,play=false){
      const revision=++this.openRevision;this.error='';
      try{
        const doc=await this.request('note-get',{id});
        if(revision!==this.openRevision||!this.isVisible())return;
        if(this.isCurrent()&&(this.doc?.id!==id||this.doc?.revision!==doc.revision))this.loop.stop();
        this.doc=doc;this.screen='reader';this.render();this.main.scrollTop=0;
        if(play)this.start();
      }catch(error){if(revision===this.openRevision){this.error=error.message;this.notice();}}
    }
    renderReader(){
      const items=this.doc.narration;
      this.main.querySelector('#notes-content').innerHTML=`<div class="note-reader-meta"><button class="text-button" data-note="back">← Mis notas</button><button class="text-button" data-note="edit">Editar nota</button></div>${this.doc.source?`<p class="note-origin">${escape(this.doc.source)}</p>`:''}<div class="note-reader-layout"><aside class="note-listening"><p class="section-label">ESCUCHAR TU NOTA</p>${window.RatitoAudio.controls()}<label class="note-speed">Velocidad<select data-preference="audio.speed" aria-label="Velocidad de la nota">${[['slow','Despacio'],['natural','Natural'],['fast','Ágil']].map(([v,l])=>`<option value="${v}" ${this.getSpeed()===v?'selected':''}>${l}</option>`).join('')}</select></label><p id="note-audio-status" class="loop-status" role="status"></p><p id="note-position" class="tiny-note"></p></aside><div class="note-reading" aria-label="Texto de la nota">${items.map((item,index)=>`<button class="note-passage" data-note-part="${index}" aria-label="Escuchar parte ${index+1}"><span>${escape(item.phrase)}</span>${item.pauseAfter?`<small>Pausa · ${String(item.pauseAfter).replace('.',',')} s</small>`:''}</button>`).join('')}</div></div><div class="note-footer"><button class="text-button" data-note="remove">Mover a la papelera</button></div>`;
      this.update(this.loop.snapshot());
    }
    start(index=0){
      if(!this.doc)return;
      const doc=this.doc;this.activate();
      this.loop.start(doc.narration,{speed:this.getSpeed()},{index,title:doc.title,repetitions:1,loop:false,gap:0,transition:0,pausePolicy:'exact',source:(entry,speed)=>this.audioSource(doc,entry,speed)});
    }
    command(command){
      if(!this.doc)return;
      if(!this.isCurrent()||!this.loop.active||this.loop.status==='ended'){if(command==='toggle')this.start();return;}
      if(command==='stop')this.loop.stop();else if(command==='next')this.loop.next();else if(this.loop.status==='playing')this.loop.pause();else this.loop.resume();
    }
    update(snapshot){
      const current=this.isCurrent()&&this.loop.active;
      if(current&&snapshot.status==='playing'&&!snapshot.loading){
        const next=this.loop.items[snapshot.index+1],key=next?`${this.doc.id}:${this.doc.revision}:${next.id}:${this.getSpeed()}`:'';
        if(next&&key!==this.prefetchKey){this.prefetchKey=key;this.audioSource(this.doc,next,this.getSpeed()==='slow'?'slow':'natural').catch(()=>{});}
      }
      if(!this.isVisible()||this.screen!=='reader'||!this.doc)return;
      const toggle=this.main.querySelector('#loop-toggle');if(!toggle)return;
      const status=current?snapshot.status:'idle';
      toggle.textContent=status==='playing'?'Pausar':status==='paused'?'Reanudar':status==='error'?'Reintentar':status==='ended'?'Volver a escuchar':'Reproducir';
      toggle.setAttribute('aria-label',`${toggle.textContent} nota`);
      this.main.querySelector('#loop-next').setAttribute('aria-label','Pasar a la siguiente parte');
      this.main.querySelector('#loop-next').disabled=!current||snapshot.index>=this.doc.narration.length-1||status==='ended';
      this.main.querySelector('#loop-stop').disabled=!current;
      this.main.querySelector('#note-audio-status').textContent=current&&snapshot.loading?'Preparando el audio…':status==='error'?snapshot.error:status==='paused'?'En pausa':status==='ended'?'Nota terminada.':status==='playing'?(snapshot.phase==='gap'?'Una pausa…':'Escuchando'):'';
      this.main.querySelector('#note-position').textContent=current?`Parte ${snapshot.index+1} de ${snapshot.total}`:'';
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
      if(action==='retry')return this.load();
      if(action==='new')return this.beginEdit();
      if(action==='edit')return this.beginEdit(this.doc);
      if(action==='copy')return this.save(true);
      if(action==='remove')return this.remove();
      if(action==='discard'){
        this.busy=true;
        this.queueDraft(null).then(()=>{this.draft=null;this.conflict=false;this.screen='shelf';},error=>{this.error=error.message;}).finally(()=>{this.busy=false;if(this.isVisible())this.render();});return;
      }
      if(['back','shelf','trash'].includes(action)){
        this.leave();this.openRevision++;this.screen='shelf';this.trash=action==='trash';this.query='';this.page=1;this.error='';this.render();this.list();this.main.scrollTop=0;return;
      }
      if(action==='prev'||action==='next'){this.page+=action==='next'?1:-1;this.list();}
    }
  }
  window.RatitoNotes={Section};
})();
