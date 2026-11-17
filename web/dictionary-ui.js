/* Una palabra, sin salir de la frase. El diálogo queda sobre la ficha abierta. */
(() => {
  'use strict';
  const dictionary=window.RatitoDictionary;
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const dialog=document.querySelector('#dictionary');
  const content=document.querySelector('#dictionary-result');
  const input=document.querySelector('#dictionary-search');
  let generation=0,anchor=null,returnFocus=null,lastSelection='',selectionTimer;
  let result=null,active=0,expanded=false;

  function position() {
    const width=Math.min(366,window.innerWidth-24);
    dialog.style.width=`${width}px`;
    const height=Math.min(dialog.scrollHeight,window.innerHeight-32,500);
    let left=(window.innerWidth-width)/2,top=(window.innerHeight-height)/2;
    if(anchor){
      left=Math.max(12,Math.min(window.innerWidth-width-12,anchor.left));
      const below=window.innerHeight-anchor.bottom-16,above=anchor.top-16;
      top=below>=height?anchor.bottom+9:above>=height?anchor.top-height-9:Math.max(16,Math.min(window.innerHeight-height-16,anchor.bottom+9));
    }
    dialog.style.left=`${left}px`;dialog.style.top=`${Math.max(16,top)}px`;
  }
  function show(anchorRect=null,focusSearch=false) {
    anchor=anchorRect;
    if(!dialog.open){returnFocus=document.activeElement;dialog.showModal();}
    position();
    if(focusSearch)input.focus();
    else document.querySelector('#dictionary-close').focus({preventScroll:true});
  }
  function render() {
    const items=result.entries;
    if(!items.length){
      content.innerHTML=`<div class="dictionary-empty"><h3>${result.invalid?'Escribe una palabra.':'Todavía no está aquí.'}</h3><p>${result.invalid?'Puedes buscar una palabra o una expresión breve.':`No hemos encontrado «${escape(result.query)}» en este diccionario. Prueba con el infinitivo, el singular o revisa la tilde.`}</p></div>`;
      position();return;
    }
    content.innerHTML=formatResult(result,active,expanded);
    position();
  }
  function formatResult(result,active=0,expanded=false,prefix='dictionary'){
    const items=result.entries;
    const entry=items[active],senses=expanded?entry.senses:entry.senses.slice(0,3);
    return `${result.approximate?'<p class="dictionary-note">Coincidencia aproximada: comprueba la tilde.</p>':''}<div class="dictionary-heading"><span class="dictionary-kicker">${entry.word===result.query?'LA PALABRA':result.derived?'POSIBLE FORMA CON PRONOMBRE DE':'FORMA O VARIANTE DE'}</span><h2 id="${prefix}-word">${escape(entry.word)}</h2>${entry.word!==result.query?`<p class="dictionary-form">Has buscado «${escape(result.query)}».</p>`:''}</div><button class="word-save text-button" data-word-save="${escape(entry.word)}" aria-pressed="${window.RatitoVocabulary?.has(entry.word)||false}">${window.RatitoVocabulary?.has(entry.word)?'♥ En favoritos':'♡ Guardar palabra'}</button>${items.length>1?`<div class="dictionary-variants" role="group" aria-label="Posibles palabras de origen">${items.map((item,i)=>`<button data-dictionary-entry="${i}" aria-pressed="${active===i}">${escape(item.word)}</button>`).join('')}</div><p class="dictionary-note">Elige el sentido que encaje con tu frase.</p>`:''}<ol class="dictionary-senses">${senses.map(s=>`<li><span class="dictionary-pos">${escape(s[0])}</span><p>${escape(s[1])}</p>${s[2]?`<span class="dictionary-labels">${escape(s[2])}</span>`:''}</li>`).join('')}</ol>${entry.senses.length>3?`<button class="dictionary-more" id="${prefix}-more" aria-expanded="${expanded}">${expanded?'Ver menos':`Ver ${entry.senses.length-3} significados más`} <span aria-hidden="true">${expanded?'↑':'↓'}</span></button>`:''}<details class="dictionary-credit"><summary>Fuente: ${escape(entry.source)} · CC BY-SA 4.0</summary><p>${entry.source==='Un ratito'?'Definición complementaria original de Un ratito.':'Autores de Wikcionario en español. Edición del 1 de noviembre de 2026, extraída por Kaikki. Definiciones y formas compactadas para esta aplicación.'}</p>${entry.source==='Wikcionario'?`<p class="dictionary-source">es.wiktionary.org/wiki/${escape(entry.word)}</p>`:''}<p>Licencia: creativecommons.org/licenses/by-sa/4.0/<br>Texto completo y procedencia en web/dictionary/LICENSE.txt.</p></details>`;
  }
  async function lookup(word) {
    const ticket=++generation;
    result=null;active=0;expanded=false;dialog.scrollTop=0;
    content.innerHTML='<p class="dictionary-loading" role="status">Buscando en tu diccionario…</p>';
    position();
    try{
      const found=await dictionary.lookup(word);
      if(ticket!==generation||!dialog.open)return;
      result=found;render();
    }catch(_){
      if(ticket!==generation||!dialog.open)return;
      content.innerHTML='<div class="dictionary-empty"><h3>No se ha podido abrir.</h3><p>No se pudo leer el archivo local del diccionario. Pulsa «Buscar» para intentarlo de nuevo.</p></div>';position();
    }
  }
  function open(word='',rect=null) {
    clearTimeout(selectionTimer);
    input.value=word;
    if(!word)content.innerHTML='<div class="dictionary-welcome"><span aria-hidden="true">Aa</span><h3>Una palabra, una pista.</h3><p>Escribe aquí o selecciona una palabra en español dentro de una frase o su explicación.</p><p class="dictionary-note">Definiciones en español · todo en tu ordenador.</p></div>';
    show(rect,!word);
    if(word)lookup(word);
  }
  window.RatitoWordCard={open,formatResult,close:()=>dialog.close()};
  document.querySelector('#dictionary-form').addEventListener('submit',event=>{event.preventDefault();lookup(input.value);});
  dialog.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(button?.id==='dictionary-close')dialog.close();
    else if(button?.id==='dictionary-more'){expanded=!expanded;render();document.querySelector('#dictionary-more')?.focus({preventScroll:true});}
    else if(button?.dataset.dictionaryEntry!==undefined){active=Number(button.dataset.dictionaryEntry);expanded=false;render();dialog.querySelector(`[data-dictionary-entry="${active}"]`)?.focus({preventScroll:true});}
    else if(event.target===dialog){const b=dialog.getBoundingClientRect();if(event.clientX<b.left||event.clientX>b.right||event.clientY<b.top||event.clientY>b.bottom)dialog.close();}
  });
  // Escape closes only the word card, never the phrase below it.
  dialog.addEventListener('keydown',event=>event.stopPropagation());
  dialog.addEventListener('close',()=>{
    ++generation;clearTimeout(selectionTimer);lastSelection='';
    window.getSelection()?.removeAllRanges();
    if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});
  });
  document.addEventListener('words-changed',()=>{if(dialog.open&&result?.entries.length)render();});
  document.addEventListener('click',event=>{
    if(event.target.closest('[data-dictionary-open]'))open();
  });
  function selectedWord() {
    const selection=window.getSelection();
    if(!selection||selection.isCollapsed||selection.rangeCount!==1){lastSelection='';return;}
    const range=selection.getRangeAt(0),node=range.commonAncestorContainer;
    const parent=node.nodeType===Node.ELEMENT_NODE?node:node.parentElement;
    if(!parent?.closest(dialog.open?'#dictionary-result':'#main,#detail-content')||parent.closest('input,textarea,select,[lang="en"],.ipa,button:not(.phrase-button)'))return;
    const word=selection.toString().trim();
    if(!dictionary.valid(dictionary.normalize(word))||word.split(/\s+/).length>5)return;
    if(word===lastSelection)return;
    lastSelection=word;
    open(word,range.getBoundingClientRect());
  }
  // Waiting until pointer release preserves drag-selection and double-click.
  document.addEventListener('pointerup',()=>{clearTimeout(selectionTimer);selectionTimer=setTimeout(selectedWord,160);});
  document.addEventListener('keyup',event=>{if(event.shiftKey||event.key==='Shift'){clearTimeout(selectionTimer);selectionTimer=setTimeout(selectedWord,160);}});
  window.addEventListener('resize',()=>{if(dialog.open)position();});
})();
