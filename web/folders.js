/* Carpetas de Guardadas. Las frases siguen siendo las mismas al moverlas. */
(function(root){
  'use strict';
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  class Section{
    constructor({getState,getEntries,onChange,announce}){
      Object.assign(this,{getState,getEntries,onChange,announce});
      this.dialog=document.createElement('dialog');this.dialog.className='folder-dialog';this.dialog.setAttribute('aria-labelledby','folder-title');document.body.append(this.dialog);
      this.dialog.addEventListener('close',()=>{const resolve=this.resolve;this.resolve=null;resolve?.(null);});
      this.dialog.addEventListener('click',event=>{
        const button=event.target.closest('button');if(!button||button.disabled)return;
        if(button.hasAttribute('data-folder-close'))this.dialog.close();
        if(button.hasAttribute('data-folder-pick')){const resolve=this.resolve;this.resolve=null;this.dialog.close();resolve?.(button.dataset.folderPick);}
        if(button.hasAttribute('data-folder-new'))this.edit(null,true);
        if(button.hasAttribute('data-folder-back'))this.renderPicker();
        if(button.hasAttribute('data-folder-delete')){
          const state=this.getState();delete state.savedFolders[this.editId];
          for(const [id,folder] of Object.entries(state.phraseFolders))if(folder===this.editId)delete state.phraseFolders[id];
          this.onChange();this.dialog.close();this.announce('Carpeta eliminada. Las frases siguen en Guardadas.');
        }
      });
      this.dialog.addEventListener('submit',event=>{
        event.preventDefault();const state=this.getState(),name=this.dialog.querySelector('input').value.trim().replace(/\s+/g,' ');
        const feedback=this.dialog.querySelector('[role="alert"]');
        if(!name){feedback.textContent='Escribe un nombre para la carpeta.';return;}
        if(Object.entries(state.savedFolders).some(([id,label])=>id!==this.editId&&root.Ratito.normalize(label)===root.Ratito.normalize(name))){feedback.textContent='Ya tienes una carpeta con ese nombre.';return;}
        if(!this.editId&&Object.keys(state.savedFolders).length>=100){feedback.textContent='Puedes tener hasta 100 carpetas. Renombra una de las que ya tienes.';return;}
        const id=this.editId||`folder-${crypto.randomUUID()}`;state.savedFolders[id]=name;this.onChange(id);
        if(this.resolve){const resolve=this.resolve;this.resolve=null;this.dialog.close();resolve(id);}else{this.dialog.close();this.announce(this.editId?'Nombre actualizado.':'Carpeta creada.');}
      });
    }
    header(title){return `<div class="folder-heading"><h2 id="folder-title">${title}</h2><button type="button" class="icon-button" data-folder-close aria-label="Cerrar carpetas">×</button></div>`;}
    picker(force=false){
      this.moving=force;
      if(!force&&!Object.keys(this.getState().savedFolders).length)return Promise.resolve('general');
      this.renderPicker();if(!this.dialog.open)this.dialog.showModal();
      return new Promise(resolve=>{this.resolve=resolve;});
    }
    renderPicker(){
      const state=this.getState(),rows=this.getEntries();
      this.dialog.innerHTML=this.header(this.moving?'Mover a…':'Guardar en…')+`<p class="folder-intro">${this.moving?'Elige la nueva carpeta de esta frase.':'Elige un lugar para volver a esta frase.'}</p><div class="folder-choices">${[['general','Sin carpeta'],...Object.entries(state.savedFolders)].map(([id,name])=>`<button data-folder-pick="${escape(id)}"><span>${escape(name)}</span><small>${root.Ratito.inFolder(rows,state,id).length}</small><span aria-hidden="true">→</span></button>`).join('')}</div><button class="text-button folder-create" data-folder-new>+ Nueva carpeta</button>`;
    }
    edit(id=null,fromPicker=false){
      this.editId=id;
      this.dialog.innerHTML=this.header(id?'Editar carpeta':'Nueva carpeta')+`<form><label for="folder-name">Nombre de la carpeta</label><input id="folder-name" maxlength="60" required autocomplete="off" placeholder="Por ejemplo, Para el trabajo" value="${escape(this.getState().savedFolders[id]||'')}"><p role="alert"></p><button class="primary full-width" type="submit">${id?'Guardar nombre':fromPicker?(this.moving?'Crear y mover aquí':'Crear y guardar aquí'):'Crear carpeta'}</button></form>${id?'<div class="folder-delete"><p>Si eliminas la carpeta, sus frases pasan a «Sin carpeta».</p><button class="text-button" data-folder-delete>Eliminar carpeta</button></div>':fromPicker?'<button class="text-button folder-create" data-folder-back>← Elegir otra carpeta</button>':''}`;
      if(!this.dialog.open)this.dialog.showModal();this.dialog.querySelector('input').focus();
    }
    navigation(selected){
      const state=this.getState(),rows=this.getEntries();
      return `<div class="saved-folders"><div class="folder-bar"><span class="section-label">TUS CARPETAS</span><button class="text-button" data-action="new-folder">+ Nueva carpeta</button></div><div class="folder-tabs" role="group" aria-label="Carpetas de frases">${[['all','Todas'],['general','Sin carpeta'],...Object.entries(state.savedFolders)].map(([id,name])=>`<button data-saved-folder="${escape(id)}" aria-pressed="${selected===id}"><span>${escape(name)}</span><small>${root.Ratito.inFolder(rows,state,id).length}</small></button>`).join('')}</div>${state.savedFolders[selected]?'<button class="text-button folder-edit" data-action="edit-folder">Editar carpeta</button>':''}</div>`;
    }
  }
  root.RatitoFolders={Section};
})(typeof globalThis!=='undefined'?globalThis:this);
