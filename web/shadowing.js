/* Lectura, documentos privados y controles compartidos con Solo audio. */
(() => {
  'use strict';
  const pending=new Map();
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function receive(message){
    const request=pending.get(message.request);if(!request)return;
    clearTimeout(request.timer);pending.delete(message.request);
    if(message.error)request.reject(Object.assign(new Error(message.error),{code:message.code}));else request.resolve(message.result);
  }
  function preferences(value={}){
    const number=(key,min,max,fallback)=>Number.isInteger(value[key])?Math.max(min,Math.min(max,value[key])):fallback;
    return {mode:['read','shadow','listen'].includes(value.mode)?value.mode:'shadow',simultaneous:value.simultaneous===true,
      speed:['slow','natural','fast'].includes(value.speed)?value.speed:'natural',repetitions:number('repetitions',1,5,2),
      pause:number('pause',1,30,5),transition:number('transition',0,30,1),narrationPause:number('narrationPause',0,3,0),loop:value.loop===true};
  }
  class Section{
    constructor({main,loop,native,isNative,isVisible,activate,isCurrent,viewControl,announce}){
      Object.assign(this,{main,loop,native,isNative,isVisible,activate,isCurrent,viewControl,announce});
      this.stories=window.RATITO_STORIES;this.documents=[];this.state={preferences:preferences(),positions:{}};
      this.doc=null;this.screen='shelf';this.level='';this.error='';this.loaded=false;this.loading=false;this.busy=false;
      this.remote=false;this.capabilities={pdf:false,voice:false};this.cache=new Map();this.saving=Promise.resolve();this.lastSaved='';
      this.lastHighlight=-1;this.textPage=0;this.follow=true;this.openRevision=0;this.selectionTimer=null;this.importFile=null;
      document.addEventListener('click',event=>this.click(event));
      document.addEventListener('change',event=>this.change(event));
      document.addEventListener('keydown',event=>{
        if(this.isVisible()&&event.target.matches('[data-segment]')&&['Enter',' '].includes(event.key)){
          event.preventDefault();this.start(Number(event.target.dataset.segment));
        }
      });
    }
    async request(action,values={}){
      if(this.isNative){
        const request=`shadow-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        return new Promise((resolve,reject)=>{
          const timer=setTimeout(()=>{pending.delete(request);reject(new Error('La preparación está tardando demasiado. Vuelve a intentarlo.'));},action==='upload-finish'?210000:90000);
          pending.set(request,{resolve,reject,timer});
          if(!this.native({type:'shadowing',request,action,...values})){clearTimeout(timer);pending.delete(request);reject(new Error('No se pudo conectar con la aplicación.'));}
        });
      }
      if(this.remote){
        const response=await fetch('/api/shadowing',{method:'POST',headers:{'Content-Type':'application/json','X-Un-Ratito':'1'},body:JSON.stringify({action,...values})});
        if(!response.ok)throw Object.assign(new Error('No se pudo conectar con la aplicación. Abre de nuevo el servidor local.'),{code:response.status===404||response.status===501?'unavailable':'server'});
        const result=await response.json();if(result.error)throw Object.assign(new Error(result.error),{code:result.code});return result.result;
      }
      if(action==='save'){localStorage.setItem('un-ratito-shadowing',JSON.stringify(this.state));return true;}
      throw new Error('Abre la aplicación de escritorio o inicia «python serve.py» para importar y escuchar tus PDF.');
    }
    async load(){
      if(this.loading||this.loaded)return;this.loading=true;this.loadAttempted=true;
      try{
        let result;
        if(this.isNative)result=await this.request('list');
        else{
          if(location.protocol==='http:'){
            this.remote=true;
            try{result=await this.request('list');}catch(error){if(error.code&&error.code!=='unavailable')throw error;this.remote=false;}
          }
          if(!result){
            const saved=JSON.parse(localStorage.getItem('un-ratito-shadowing')||'{}');
            result={documents:[],state:saved,capabilities:{pdf:false,voice:false}};
          }
        }
        this.documents=result.documents;this.capabilities=result.capabilities;
        this.state={preferences:preferences(result.state.preferences),positions:result.state.positions||{}};this.loaded=true;
      }catch(error){this.error=error.message;}
      this.loading=false;if(this.isVisible())this.render();
    }
    render(){
      if(!this.loaded&&!this.loading&&!this.loadAttempted)this.load();
      if(this.screen==='reader'&&this.doc)this.renderReader();else this.renderShelf();
    }
    notice(){
      return `<p class="shadow-error" role="alert" ${this.error?'':'hidden'}>${escape(this.error)} <button class="text-button" data-shadow="${!this.loaded?'retry-save':'dismiss-error'}">${!this.loaded?'Reintentar':'Cerrar'}</button></p>`;
    }
    renderShelf(){
      const stories=this.stories.filter(doc=>!this.level||doc.level===this.level);
      const row=doc=>{
        const pos=this.state.positions[doc.id],saved=pos?(pos.complete?'Completado':`Continuar · frase ${pos.index+1}`):`${doc.count} frases`;
        return `<li><button class="story-link" data-story="${escape(doc.id)}"><span class="story-meta">${escape(doc.level||'MI DOCUMENTO')} · ${escape(doc.kind||'Documento')}</span><strong>${escape(doc.title)}</strong><span>${escape(doc.description||(doc.kind==='Word'?'Documento Word':`${doc.pages} páginas`))}</span><span class="story-progress">${saved} <span aria-hidden="true">→</span></span></button>${doc.id.startsWith('pdf-')?`<button class="text-button delete-document" data-delete="${escape(doc.id)}">Eliminar</button>`:''}</li>`;
      };
      this.main.innerHTML=`<section class="shadow-page"><div class="page-header"><h1>Shadowing.</h1>${this.viewControl()}</div><p class="collection-count">Historias para escuchar, seguir y repetir.</p>${this.notice()}<div class="shadow-import"><div><h2>Tu próxima lectura</h2><p>Trae un PDF o Word y hazlo tuyo, frase a frase.</p></div><button class="secondary" data-shadow="import" ${this.busy||!this.loaded?'disabled':''}>${this.busy?'Preparando…':'Añadir documento'}</button>${this.busy?`<p id="import-progress" class="tiny-note" role="status">${escape(this.importProgress||'Preparando…')}</p><button class="text-button" data-shadow="cancel-import">Cancelar importación</button>`:''}<input id="shadow-file" type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" hidden><p class="tiny-note">PDF con texto o Word (.docx) · hasta 100 MB · solo en este ordenador</p>${this.importFile?'<form id="pdf-password-form"><label>Contraseña del PDF<input id="pdf-password" type="password" maxlength="128" autocomplete="off"></label><button type="submit" class="secondary">Abrir PDF</button><button type="button" class="text-button" data-shadow="cancel-pending">Cancelar</button></form>':''}${this.loaded&&!(this.capabilities.pdf||this.capabilities.word)?'<p class="tiny-note">Para importar PDF, abre la aplicación de escritorio o la vista local con <code>python serve.py</code>.</p>':''}</div>${this.documents.length?`<h2 class="section-label">TUS DOCUMENTOS</h2><ul class="story-list personal-stories">${this.documents.map(row).join('')}</ul>`:''}<div class="story-filter"><h2 class="section-label">PARA EMPEZAR</h2><label><span class="sr-only">Nivel de las historias</span><select id="shadow-level"><option value="">Todos los niveles</option>${[...new Set(this.stories.map(doc=>doc.level))].map(level=>`<option ${this.level===level?'selected':''}>${level}</option>`).join('')}</select></label></div><ul class="story-list">${stories.map(row).join('')}</ul><button class="text-button study-launch" data-study-context="">Ayuda para estudiar ↗</button><p class="tiny-note story-footnote">Tres relatos originales para empezar. Amplía tu biblioteca con tus propios documentos.</p></section>`;
      this.loop.emit();
      document.querySelector('#pdf-password-form')?.addEventListener('submit',event=>{event.preventDefault();this.importPDF(this.importFile,document.querySelector('#pdf-password').value);});
    }
    async open(id){
      const revision=++this.openRevision;
      try{
        const doc=this.stories.find(s=>s.id===id)||await this.request('get',{id});
        if(revision!==this.openRevision)return;
        if(this.doc?.id!==id){this.persistPosition(this.loop.snapshot());this.loop.stop();this.lastSaved='';this.lastHighlight=-1;}
        this.doc=doc;this.screen='reader';this.error='';this.textPage=Math.floor((this.state.positions[id]?.index||0)/80);this.follow=true;
        if(this.isVisible()){this.render();this.main.scrollTop=0;}
      }catch(error){this.error=error.message;if(this.isVisible())this.render();}
    }
    renderReader(){
      const doc=this.doc,p=this.state.preferences;
      const settingsOpen=document.querySelector('.shadow-reader .audio-settings')?.open,studyOpen=document.querySelector('.reader-study details')?.open;
      const options=[['read','Leer y escuchar'],['shadow','Shadowing'],['listen','Solo audio']];
      this.main.innerHTML=`<section class="shadow-page shadow-reader"><div class="reader-top"><button class="text-button" data-shadow="shelf">← Historias y documentos</button>${this.viewControl()}</div><div class="reader-heading"><p class="eyebrow">${escape(doc.level||'TU DOCUMENTO')}${doc.originalStructure?' (orientativo)':''} · ${escape(doc.kind)}</p><h1>${escape(doc.title)}</h1></div>${this.notice()}${doc.missingPages?.length?`<p class="pdf-note">${doc.missingPages.length} de ${doc.pages} páginas no contienen texto legible y no se leerán. Puede que sean imágenes o páginas en blanco.</p>`:''}<div class="shadow-layout"><aside class="shadow-transport"><label class="reader-mode">Cómo quieres practicar<select id="shadow-mode">${options.map(([value,label])=>`<option value="${value}" ${p.mode===value?'selected':''}>${label}</option>`).join('')}</select></label><div class="audio-kicker"><span id="shadow-position"></span><span id="shadow-repetition"></span></div><p id="shadow-status" class="loop-status" role="status"></p>${window.RatitoAudio.controls()}<div class="reader-tools"><button class="text-button" data-shadow="previous" aria-label="Frase anterior">← Anterior</button><button class="text-button" data-shadow="repeat">↻ Repetir frase</button></div><progress id="shadow-progress" max="${doc.count}" value="0" aria-label="Progreso de lectura"></progress><details class="audio-settings"><summary>Ajustar la escucha</summary><div class="settings-fields"><label>Velocidad<select id="shadow-speed">${[['slow','Despacio'],['natural','Natural'],['fast','Un poco más rápido · 1,15×']].map(([value,label])=>`<option value="${value}" ${p.speed===value?'selected':''}>${label}</option>`).join('')}</select></label>${p.mode==='shadow'?`<label>Cómo repetir<select id="shadow-simultaneous"><option value="false" ${!p.simultaneous?'selected':''}>Después del audio</option><option value="true" ${p.simultaneous?'selected':''}>A la vez que el audio</option></select></label><label>Escuchas de cada frase<input id="shadow-repetitions" type="number" min="1" max="5" value="${p.repetitions}"></label>${!p.simultaneous?`<label>Tu turno para repetir · segundos<input id="shadow-pause" type="number" min="1" max="30" value="${p.pause}"></label>`:''}`:''}<label>${p.mode==='listen'?'Entre párrafos':'Entre frases'} · segundos<input id="shadow-${p.mode==='listen'?'narrationPause':'transition'}" type="number" min="0" max="${p.mode==='listen'?3:30}" value="${p.mode==='listen'?p.narrationPause:p.transition}"></label><label class="reader-check"><input id="shadow-loop" type="checkbox" ${p.loop?'checked':''}>Volver a empezar al terminar</label></div></details><p class="tiny-note">${p.mode==='shadow'?(p.simultaneous?'Habla a la vez que la voz; intenta seguir su ritmo.':'Escucha cada frase y repítela durante tu turno.'):'Puedes cambiar de ventana y seguir escuchando. Mantén la aplicación abierta y el ordenador despierto.'}</p></aside><article class="shadow-text-area" aria-label="Texto de la lectura">${p.mode==='listen'?'<h2 id="shadow-current-text" class="shadow-now"></h2>':`<div class="reading-toolbar"><span>Selecciona una palabra para entenderla.</span><button class="text-button" data-shadow="follow" aria-pressed="${this.follow}">Seguir la voz</button></div><div id="shadow-text" class="shadow-text"></div><div class="pagination"><button data-shadow="page-prev" aria-label="Texto anterior">←</button><span id="shadow-page-label"></span><button data-shadow="page-next" aria-label="Texto siguiente">→</button></div>`}${this.studyControls()}<details class="story-credit"><summary>Sobre este texto</summary><p>${escape(doc.id.startsWith('pdf-')?'Documento importado por ti. Se guarda el texto extraído, no el archivo original. Los saltos de línea, las columnas y las tablas pueden necesitar revisión.':`${doc.author} · ${doc.kind}. ${doc.source||'Texto original para practicar español cotidiano.'}`)}</p>${doc.sourceUrl?`<p class="tiny-note">${escape(doc.sourceUrl)}</p><p>${escape(doc.sourceNote)}</p>`:''}</details></article></div></section>`;
      if(settingsOpen)document.querySelector('.shadow-reader .audio-settings').open=true;
      if(studyOpen||this.organizing){const details=document.querySelector('.reader-study details');if(details)details.open=true;}
      this.renderText();this.update(this.loop.snapshot());this.loop.emit();
    }
    renderText(){
      const target=document.querySelector('#shadow-text');if(!target||!this.doc)return;
      const start=this.textPage*80,segments=this.doc.segments.slice(start,start+80);let paragraph=null,html='';
      segments.forEach((segment,offset)=>{
        if(segment.paragraph!==paragraph){if(paragraph!==null)html+='</p>';html+='<p>';paragraph=segment.paragraph;}
        html+=`<span data-segment="${start+offset}" tabindex="0" role="button" aria-label="Escuchar: ${escape(segment.text)}">${escape(segment.text)}</span> `;
      });
      target.innerHTML=html+'</p>';this.lastHighlight=-1;
      document.querySelector('#shadow-page-label').textContent=`Frases ${start+1}–${Math.min(start+80,this.doc.count)} de ${this.doc.count}`;
      document.querySelector('[data-shadow="page-prev"]').disabled=this.textPage===0;
      document.querySelector('[data-shadow="page-next"]').disabled=start+80>=this.doc.count;
    }
    studyControls(){
      const index=this.state.positions[this.doc.id]?.index||0,context=this.doc.segments[index]?.text||'';
      return `<div class="reader-study"><button class="text-button" data-study-context="${escape(context)}">Preguntar sobre esta frase ↗</button>${this.doc.id.startsWith('pdf-')?`<details><summary>Organizar esta lectura</summary><p class="tiny-note">La ayuda identifica el título, estima el nivel y organiza los párrafos sin cambiar las palabras. Se envía el texto completo a Anthropic (hasta 60.000 caracteres y 600 frases). Necesita conexión y consume saldo de tu cuenta.</p><button class="secondary" data-shadow="organize" ${this.organizing?'disabled':''}>${this.organizing?'Organizando…':'Organizar con ayuda'}</button>${this.doc.originalStructure?'<button class="text-button" data-shadow="restore">Restaurar organización original</button>':''}</details>`:''}</div>`;
    }
    async organize(action){
      if(this.organizing)return;this.organizing=true;const id=this.doc.id;this.error='';this.renderReader();
      try{
        const doc=await this.request(action==='restore'?'study-restore':'study-organize',{id});
        this.documents=this.documents.map(d=>d.id===id?doc:d);
        if(this.doc?.id===id){this.doc=doc;this.announce(action==='restore'?'Organización original restaurada.':'Lectura organizada. El nivel indicado es orientativo.');}
      }catch(error){this.error=error.message;}
      this.organizing=false;if(this.isVisible())this.render();
    }
    items(){if(this.state.preferences.mode==='listen'&&this.doc.narration)return this.doc.narration;return this.doc.segments.map((segment,index)=>({id:index,phrase:segment.text,audio:segment.audio}));}
    program(index=0,offset=0){
      const p=this.state.preferences,turns=p.mode==='shadow'&&!p.simultaneous,id=this.doc.id;
      return {index,offset,title:this.doc.title,repetitions:p.mode==='shadow'?p.repetitions:1,loop:p.loop,
        gap:turns?p.pause:0,transition:p.mode==='listen'?p.narrationPause:turns?Math.max(p.pause,p.transition):p.transition,
        source:(entry,speed)=>this.source(id,entry.id,speed,entry.end)};
    }
    async source(id,index,speed,end){
      const doc=this.stories.find(s=>s.id===id);
      if(doc)return end===undefined?doc.segments[index].audio[speed]:doc.narration.find(group=>group.id===index&&group.end===end).audio[speed];
      const key=`${id}:${index}:${end??'phrase'}:${speed}`;
      if(!this.cache.has(key)){
        const promise=this.request('audio',{id,index,speed,end}).then(data=>{
          const raw=atob(data.split(',')[1]),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
          return URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}));
        }).catch(error=>{this.cache.delete(key);throw error;});
        this.cache.set(key,promise);
        while(this.cache.size>12){const [old,value]=this.cache.entries().next().value;this.cache.delete(old);value.then(url=>URL.revokeObjectURL(url)).catch(()=>{});}
      }
      return this.cache.get(key);
    }
    start(index,offset=0){
      if(!this.doc)return;
      const position=this.state.positions[this.doc.id];
      if(index===undefined){index=position?.complete?0:position?.index||0;offset=position?.complete?0:position?.offset||0;}
      const items=this.items();
      const itemIndex=Math.max(0,items.findIndex(item=>item.id===index||item.end>index));
      this.activate();this.loop.start(items,{...this.state.preferences},this.program(itemIndex,items[itemIndex]?.id===index?offset:0));
    }
    command(command){
      if(!this.doc)return;
      if(command==='stop'){this.persistPosition(this.loop.snapshot(),true);this.loop.stop();return;}
      if(command==='next'){
        if(!this.isCurrent()||!this.loop.active){const items=this.items(),index=this.state.positions[this.doc.id]?.index||0,at=items.findIndex(item=>item.id===index||item.end>index);return this.start(items[Math.min(at+1,items.length-1)].id);}
        this.loop.next();return;
      }
      if(!this.isCurrent()||['idle','ended'].includes(this.loop.status))return this.start();
      if(this.loop.status==='playing')this.loop.pause();else this.loop.resume();
    }
    persistPosition(snapshot,force=false){
      if(!this.doc||!this.isCurrent()||snapshot.status==='idle')return;
      const position={index:snapshot.entry?.id??snapshot.index,offset:snapshot.phase==='phrase'?snapshot.offset:0,complete:snapshot.status==='ended'};
      const signature=`${this.doc.id}:${position.index}:${Math.floor(position.offset/5)}:${snapshot.status}:${snapshot.phase}`;
      this.state.positions[this.doc.id]=position;
      if(force||signature!==this.lastSaved){this.lastSaved=signature;this.persist({id:this.doc.id,position});}
    }
    persist(extra={}){
      const message={preferences:{...this.state.preferences},...extra};
      this.saving=this.saving.catch(()=>{}).then(()=>this.request('save',message)).catch(error=>{
        this.error=`No se ha guardado el punto de lectura. ${error.message}`;
        if(this.isVisible()){
          const notice=document.querySelector('.shadow-error');if(notice){notice.hidden=false;notice.textContent=this.error;const retry=document.createElement('button');retry.className='text-button';retry.dataset.shadow='retry-save';retry.textContent='Reintentar';notice.append(retry);}
        }
      });
    }
    update(snapshot){
      const current=this.isCurrent()&&this.loop.active;
      if(current)this.persistPosition(snapshot);
      // Preparar el siguiente bloque también cuando se consulta otra sección.
      if(current&&snapshot.status==='playing'&&!snapshot.loading&&this.doc?.id.startsWith('pdf-')){
        const next=this.loop.items[snapshot.index+1],speed=this.state.preferences.speed==='slow'?'slow':'natural';
        const key=next?`${this.doc.id}:${next.id}:${next.end??'phrase'}:${speed}`:'';
        if(next&&key!==this.prefetchKey){this.prefetchKey=key;this.source(this.doc.id,next.id,speed,next.end).catch(()=>{});}
      }
      if(!this.isVisible()||this.screen!=='reader'||!this.doc)return;
      const position=this.state.positions[this.doc.id]||{index:0};
      const index=current?(snapshot.entry?.id??snapshot.index):position.index;
      const status=current?snapshot.status:'idle',p=this.state.preferences;
      const toggle=document.querySelector('#loop-toggle');if(!toggle)return;
      toggle.textContent=status==='playing'?'Pausar':status==='error'?'Reintentar':status==='paused'?'Reanudar':position.complete?'Volver a escuchar':'Reproducir';
      const items=this.items(),itemIndex=current?snapshot.index:Math.max(0,items.findIndex(item=>item.id===index||item.end>index));
      document.querySelector('#loop-next').disabled=itemIndex>=items.length-1&&!p.loop;
      document.querySelector('#loop-next').setAttribute('aria-label',p.mode==='listen'?'Pasar al siguiente párrafo':'Pasar a la siguiente frase');
      document.querySelector('[data-shadow="previous"]').setAttribute('aria-label',p.mode==='listen'?'Párrafo anterior':'Frase anterior');
      document.querySelector('[data-shadow="repeat"]').textContent=p.mode==='listen'?'↻ Repetir párrafo':'↻ Repetir frase';
      document.querySelector('#loop-stop').disabled=!current;
      document.querySelector('#shadow-position').textContent=p.mode==='listen'?`Párrafo ${itemIndex+1} de ${items.length}`:`Frase ${index+1} de ${this.doc.count}`;
      document.querySelector('#shadow-repetition').textContent=p.mode==='shadow'?`Escucha ${current?snapshot.repetition:1} de ${p.repetitions}`:'';
      const label=document.querySelector('#shadow-status');
      label.textContent=snapshot.loading&&current?'Preparando el audio…':status==='error'?snapshot.error:status==='paused'?'En pausa':status==='ended'?'Lectura terminada.':status==='playing'?(snapshot.phase==='gap'?(p.mode==='shadow'&&!p.simultaneous?'Tu turno. Repítela en voz alta.':'Una pausa…'):'Escuchando'):position.complete?'Lectura terminada.':position.index?'Continúa donde lo dejaste.':'Cuando quieras, empezamos.';
      document.querySelector('#shadow-progress').value=position.complete?this.doc.count:index;
      const help=document.querySelector('.reader-study [data-study-context]');if(help)help.dataset.studyContext=this.doc.segments[index]?.text||'';
      const large=document.querySelector('#shadow-current-text');if(large)large.textContent=(current?snapshot.entry?.phrase:this.items().find(item=>item.id===index||item.end>index)?.phrase)||this.doc.segments[index]?.text||'';
      if(current&&this.follow&&Math.floor(index/80)!==this.textPage){this.textPage=Math.floor(index/80);this.renderText();}
      if(index!==this.lastHighlight){
        document.querySelectorAll('[data-segment][aria-current]').forEach(node=>node.removeAttribute('aria-current'));
        const node=document.querySelector(`[data-segment="${index}"]`);node?.setAttribute('aria-current','true');this.lastHighlight=index;
        if(current&&this.follow&&node&&!document.querySelector('#dictionary').open){
          const box=node.getBoundingClientRect(),mainBox=this.main.getBoundingClientRect();
          if(box.top<mainBox.top+40||box.bottom>mainBox.bottom-40)this.main.scrollBy({top:box.top-mainBox.top-this.main.clientHeight*.4,behavior:'auto'});
        }
      }
    }
    progress(text){
      this.importProgress=text;const target=document.querySelector('#import-progress');if(target)target.textContent=text;
    }
    async cancelImport(){
      this.cancelRequested=true;this.progress('Cancelando…');
      if(this.uploadToken)try{await this.request('upload-cancel',{token:this.uploadToken});}catch(error){this.error=error.message;}
    }
    async importPDF(file,password=''){
      if(!file||this.busy)return;
      if(file.size>100*1024*1024){this.error='Elige un PDF o Word de hasta 100 MB.';this.render();return;}
      this.busy=true;this.error='';this.cancelRequested=false;this.importProgress='Preparando la importación…';this.screen='shelf';this.renderShelf();
      let keep=false;
      try{
        if(this.uploadToken&&file!==this.importFile){await this.request('upload-cancel',{token:this.uploadToken});this.uploadToken=null;this.importFile=null;}
        if(!this.uploadToken){
          const upload=await this.request('upload-start',{name:file.name,size:file.size});this.uploadToken=upload.token;
          for(let offset=0;offset<file.size;offset+=upload.chunkSize){
            if(this.cancelRequested)throw Object.assign(new Error('Importación cancelada.'),{code:'cancelled'});
            const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=()=>reject(new Error('No se pudo abrir el archivo.'));reader.readAsDataURL(file.slice(offset,offset+upload.chunkSize));});
            const result=await this.request('upload-chunk',{token:this.uploadToken,offset,data});
            this.progress(`Cargando en este ordenador · ${Math.round(result.received/result.total*100)} %`);
          }
        }
        if(this.cancelRequested)throw Object.assign(new Error('Importación cancelada.'),{code:'cancelled'});
        this.progress('Organizando el texto… Los documentos largos pueden tardar unos minutos.');
        const doc=await this.request('upload-finish',{token:this.uploadToken,password});
        this.uploadToken=null;this.importFile=null;if(!this.documents.some(d=>d.id===doc.id))this.documents.push(doc);
        this.busy=false;this.announce('Tu documento está listo.');
        if(this.isVisible())await this.open(doc.id);
      }catch(error){
        this.error=error.code==='cancelled'?'':error.message;
        keep=error.code==='password'&&!this.cancelRequested;this.importFile=keep?file:null;
        if(error.code==='cancelled')this.announce('Importación cancelada.');
      }finally{
        if(!keep&&this.uploadToken){await this.request('upload-cancel',{token:this.uploadToken}).catch(()=>{});this.uploadToken=null;}
        this.busy=false;if(this.isVisible())this.render();
      }
    }
    click(event){
      if(!this.isVisible())return;
      const story=event.target.closest('[data-story]');if(story)return this.open(story.dataset.story);
      const segment=event.target.closest('[data-segment]');
      if(segment){clearTimeout(this.selectionTimer);if(event.detail===1)this.selectionTimer=setTimeout(()=>{if(window.getSelection().isCollapsed&&!document.querySelector('#dictionary').open)this.start(Number(segment.dataset.segment));},300);return;}
      const remove=event.target.closest('[data-delete]');
      if(remove){
        if(remove.dataset.confirm!=='true'){remove.dataset.confirm='true';remove.textContent='Eliminar texto y audio';return;}
        const id=remove.dataset.delete;remove.disabled=true;
        (async()=>{try{if(this.doc?.id===id){if(this.isCurrent())this.loop.stop();this.doc=null;}await this.saving;await this.request('delete',{id});this.documents=this.documents.filter(d=>d.id!==id);delete this.state.positions[id];for(const [key,value]of this.cache)if(key.startsWith(id+':')){this.cache.delete(key);value.then(url=>URL.revokeObjectURL(url)).catch(()=>{});}this.announce('Documento eliminado.');}catch(error){this.error=error.message;}if(this.isVisible())this.render();})();return;
      }
      const button=event.target.closest('[data-shadow]');if(!button)return;
      const action=button.dataset.shadow;
      if(action==='cancel-import')return this.cancelImport();
      if(action==='cancel-pending'){this.cancelImport().then(()=>{this.uploadToken=null;this.importFile=null;this.error='';this.render();});return;}
      if(action==='import'){if(!this.capabilities.pdf&&!this.capabilities.word){this.error='Abre Un ratito en su ventana de escritorio o con «python serve.py» para importar documentos.';return this.render();}return document.querySelector('#shadow-file').click();}
      if(action==='shelf'){this.screen='shelf';this.openRevision++;this.render();this.main.scrollTop=0;return;}
      if(action==='dismiss-error'){this.error='';this.render();return;}
      if(action==='organize'||action==='restore')return this.organize(action);
      if(action==='retry-save'){this.error='';if(!this.loaded){this.loadAttempted=false;this.load();}else this.persist({id:this.doc?.id,position:this.doc?this.state.positions[this.doc.id]:undefined});this.render();return;}
      if(action==='repeat')return this.start(this.isCurrent()&&this.loop.active?(this.loop.snapshot().entry?.id??this.loop.index):this.state.positions[this.doc.id]?.index||0);
      if(action==='previous')return this.start(Math.max(0,(this.isCurrent()&&this.loop.active?(this.loop.snapshot().entry?.id??this.loop.index):this.state.positions[this.doc.id]?.index||0)-1));
      if(action==='follow'){this.follow=!this.follow;button.setAttribute('aria-pressed',String(this.follow));this.lastHighlight=-1;return this.update(this.loop.snapshot());}
      if(action==='page-prev'||action==='page-next'){this.follow=false;this.textPage+=action==='page-next'?1:-1;this.renderText();this.update(this.loop.snapshot());this.loop.emit();document.querySelector('[data-shadow="follow"]').setAttribute('aria-pressed','false');}
    }
    change(event){
      if(event.target.id==='shadow-file'){this.importPDF(event.target.files[0]);return;}
      if(event.target.id==='shadow-level'){this.level=event.target.value;this.renderShelf();return;}
      const oldMode=this.state.preferences.mode,snapshot=this.loop.snapshot();
      const key=event.target.id.replace(/^shadow-/, '');
      if(!event.target.id.startsWith('shadow-')||!['mode','speed','simultaneous','repetitions','pause','transition','narrationPause','loop'].includes(key))return;
      const value=event.target.type==='checkbox'?event.target.checked:['pause','transition','narrationPause','repetitions'].includes(key)?Number(event.target.value):key==='simultaneous'?event.target.value==='true':event.target.value;
      this.state.preferences=preferences({...this.state.preferences,[key]:value});this.persist();
      if(this.isCurrent()&&this.loop.active){
        if(key==='mode'&&(oldMode==='listen'||value==='listen')){this.start(snapshot.entry?.id??snapshot.index);if(snapshot.status!=='playing')this.loop.pause();}
        else{this.loop.configure(this.state.preferences);this.loop.setProgram(this.program());}
      }
      this.render();document.querySelector(`#${event.target.id}`)?.focus({preventScroll:true});
    }
  }
  window.RatitoShadowing={Section,receive,preferences};
})();
