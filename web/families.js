/* Variantes de una expresión, con selección explícita y biblioteca local. */
(function(root){
  'use strict';
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  class Section{
    constructor({request,getState,onChange,announce,listen,stop,chooseFolder,onFiled}){
      Object.assign(this,{request,getState,onChange,announce,listen,stop,chooseFolder,onFiled});this.entries=[];this.loaded=false;this.busy=false;this.error='';this.parent=null;this.selected=new Set();
      this.dialog=document.createElement('dialog');this.dialog.id='phrase-family';this.dialog.className='family-sheet';this.dialog.setAttribute('aria-labelledby','family-title');document.body.append(this.dialog);
      this.dialog.addEventListener('close',()=>this.stop());
      this.dialog.addEventListener('click',event=>{
        const button=event.target.closest('button');if(!button)return;
        if(button.dataset.familyClose!==undefined)this.dialog.close();
        if(button.dataset.familyGenerate!==undefined)this.generate();
        if(button.dataset.familyRetry!==undefined)this.load().then(()=>this.render());
        if(button.dataset.familySave!==undefined)this.saveSelected();
        if(button.dataset.familyListen){const entry=this.entries.find(e=>e.id===button.dataset.familyListen);if(entry)this.listen(entry);}
        if(button.dataset.familyRemove)this.setSaved([button.dataset.familyRemove],false).then(()=>this.render()).catch(error=>{this.error=error.message;this.render();});
      });
      this.dialog.addEventListener('change',event=>{
        if(event.target.dataset.familySelect){const id=event.target.dataset.familySelect;if(event.target.checked)this.selected.add(id);else this.selected.delete(id);this.updateSelection();}
      });
    }
    accept(rows){this.entries=rows;this.loaded=true;this.error='';this.onChange(rows);}
    async load(){
      try{this.accept(await this.request('family-list',{}));return true;}
      catch(error){this.error=error.message;this.onChange(this.entries);return false;}
    }
    async open(parent){
      this.stop();this.parent=parent;this.selected.clear();this.render();if(!this.dialog.open)this.dialog.showModal();this.dialog.scrollTop=0;
      if(!this.busy){await this.load();if(this.dialog.open)this.render();}
    }
    summary(){const f=this.getState().familySettings;return `${f.conjugations} ${f.conjugations===1?'conjugación':'conjugaciones'} · ${f.subjunctives} ${f.subjunctives===1?'frase con subjuntivo':'frases con subjuntivo'}`;}
    preferencesChanged(){const el=this.dialog.querySelector('#family-summary');if(el)el.textContent=this.summary();}
    render(){
      if(!this.parent)return;
      const rows=this.entries.filter(e=>e.parent===this.parent.id);
      this.dialog.innerHTML=`<div class="family-heading"><p class="eyebrow">FAMILIA DE FRASES</p><button class="icon-button" data-family-close aria-label="Cerrar familia de frases">×</button></div><h2 id="family-title">${escape(this.parent.phrase)}</h2><p class="family-intro">La misma expresión, en otras situaciones.</p><details class="family-options"><summary><span>Qué quieres practicar<small id="family-summary">${this.summary()}</small></span><span aria-hidden="true">⌄</span></summary>${root.RatitoSettings.familyFields(this.getState(),'family-dialog')}</details><div class="family-generate"><button class="primary" data-family-generate ${this.busy||!this.loaded?'disabled':''}>${this.busy?'Preparando variantes…':rows.length?'Crear más variantes':'Crear variantes con IA'}</button><p class="tiny-note">Solo se envía esta expresión, sus variantes y tus opciones a Claude. Necesita conexión y saldo.</p></div><p class="family-error" role="alert" ${this.error?'':'hidden'}>${escape(this.error)} ${!this.loaded?'<button class="text-button" data-family-retry>Reintentar</button>':''}</p>${!this.loaded&&!this.error?'<p class="tiny-note" role="status">Abriendo esta familia…</p>':''}${!rows.length?`<div class="family-empty"><span class="family-rule" aria-hidden="true"></span><h3>Haz tuya la expresión.</h3><p>Cambia quién habla, cuándo ocurre o qué desea. Escucha cada propuesta y guarda las que quieras practicar.</p></div>`:'<div class="family-groups">'+KINDS.map(([kind,title,subtitle])=>{
        const group=rows.filter(r=>r.kind===kind);if(!group.length)return '';
        return `<section class="family-group"><div class="family-group-heading"><h3>${title}</h3><span>${group.length}</span></div><p class="tiny-note">${subtitle}</p><ol>${group.map(r=>`<li class="family-row ${r.saved?'is-saved':''}"><label class="family-choice"><input type="checkbox" data-family-select="${r.id}" ${r.saved?'checked disabled':this.selected.has(r.id)?'checked':''} aria-label="Seleccionar: ${escape(r.phrase)}"><span><small>${escape(r.form)}</small><strong>${escape(r.phrase)}</strong></span></label><p>${escape(r.usage)}</p><div class="family-row-actions"><button class="text-button" data-family-listen="${r.id}" aria-label="Escuchar: ${escape(r.phrase)}">▶ Escuchar</button>${r.saved?`<button class="text-button family-saved" data-family-remove="${r.id}" aria-label="Quitar de Guardadas: ${escape(r.phrase)}">✓ Guardada <span>· Quitar</span></button>`:''}</div></li>`).join('')}</ol></section>`;
      }).join('')+'</div>'}<p id="family-audio-status" class="audio-status" role="status"></p>${rows.length?`<footer class="family-footer"><span>Se escuchan junto a tus otras frases.</span><button class="primary" data-family-save></button></footer><p class="tiny-note family-review">Propuestas de IA. Revisa que encajen con lo que quieres decir.</p>`:''}`;
      this.updateSelection();
    }
    updateSelection(){const button=this.dialog.querySelector('[data-family-save]');if(!button)return;const count=this.entries.filter(r=>r.parent===this.parent.id&&!r.saved&&this.selected.has(r.id)).length;const allSaved=this.entries.filter(r=>r.parent===this.parent.id).every(r=>r.saved);button.disabled=(!count&&!allSaved)||this.saving;button.textContent=this.saving?'Guardando…':count?`Guardar ${count} ${count===1?'variante':'variantes'}`:allSaved?'Listo':'Selecciona tus variantes';}
    async generate(){
      if(this.busy||!this.loaded)return;
      const parent=this.parent,settings={...this.getState().familySettings};
      if(!settings.conjugations&&!settings.subjunctives){this.error='Elige al menos una conjugación o una frase con subjuntivo.';this.render();this.dialog.querySelector('details').open=true;return;}
      this.busy=true;this.error='';this.render();
      try{
        const result=await this.request('family-generate',{parent:parent.id,settings,autoSave:settings.autoSave});this.accept(result.entries);
        if(this.parent.id===parent.id){this.selected=new Set(result.generated.filter(id=>!this.entries.find(e=>e.id===id)?.saved));}
        this.announce(settings.autoSave?'Variantes añadidas a Guardadas.':'Variantes listas. Escucha y elige las tuyas.');
      }catch(error){this.error=error.message;}
      finally{this.busy=false;if(this.dialog.open)this.render();}
    }
    async setSaved(ids,saved){this.accept(await this.request('family-save',{ids,saved}));}
    async saveSelected(){
      if(this.saving)return;const ids=this.entries.filter(r=>r.parent===this.parent.id&&!r.saved&&this.selected.has(r.id)).map(r=>r.id);
      if(!ids.length){if(this.entries.filter(r=>r.parent===this.parent.id).every(r=>r.saved))this.dialog.close();return;}this.saving=true;this.updateSelection();
      try{
        const folder=await (this.chooseFolder?.()??Promise.resolve('general'));if(folder===null)return;
        // Limit each request; a family can contain several generations.
        for(let i=0;i<ids.length;i+=10)await this.setSaved(ids.slice(i,i+10),true);
        this.onFiled?.(ids,folder);this.selected.clear();this.announce('Variantes añadidas a Guardadas.');
      }catch(error){this.error=error.message;}
      finally{this.saving=false;this.render();}
    }
  }
  const KINDS=[['conjugation','Otras personas y tiempos','La expresión cambia contigo.'],['subjunctive','Deseos, dudas y posibilidades','El subjuntivo, dentro de una frase completa.']];
  root.RatitoFamilies={Section};
})(typeof globalThis!=='undefined'?globalThis:this);
