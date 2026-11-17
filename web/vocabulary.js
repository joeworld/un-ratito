/* Búsqueda y palabras favoritas: el mismo diccionario local de las lecturas. */
(() => {
  'use strict';
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  class Vocabulary {
    constructor({main,getWords,setWords,viewControl,announce}){
      Object.assign(this,{main,getWords,setWords,viewControl,announce});this.query='';this.result=null;this.active=0;this.expanded=false;this.generation=0;this.page=0;
      window.RatitoVocabulary={has:word=>this.getWords().includes(word),toggle:word=>this.toggle(word)};
      document.addEventListener('click',event=>{const button=event.target.closest('[data-word-save]');if(button)this.toggle(button.dataset.wordSave);});
    }
    toggle(word){
      const words=this.getWords(),saved=words.includes(word);
      if(!saved&&words.length>=2000){this.announce('Ya tienes 2.000 palabras. Quita alguna antes de añadir otra.');return;}
      this.setWords(saved?words.filter(w=>w!==word):[...words,word]);
      this.announce(saved?'Palabra quitada de favoritos.':'Palabra guardada.');document.dispatchEvent(new Event('words-changed'));
      if(document.querySelector('#lexicon-page')){this.renderFavorites();this.renderResult();}
    }
    render(){
      this.main.innerHTML=`<section class="shadow-page vocabulary-page" id="lexicon-page"><div class="page-header"><h1>Diccionario.</h1>${this.viewControl()}</div><p class="collection-count">Encuentra el sentido. Quédate con la palabra.</p><form class="word-search" id="lexicon-form" role="search"><label class="sr-only" for="lexicon-search">Buscar una palabra en español</label><input type="search" id="lexicon-search" maxlength="100" placeholder="Una palabra o expresión…" value="${escape(this.query)}" autocomplete="off"><button class="primary">Buscar</button></form><p class="tiny-note">Definiciones en español · sin conexión</p><div class="vocabulary-layout"><article id="lexicon-result" aria-live="polite"></article><aside class="word-favorites"><h2>Mis palabras</h2><p class="tiny-note">Tus favoritas, para volver a ellas.</p><div id="lexicon-favorites"></div></aside></div></section>`;
      this.main.querySelector('#lexicon-form').onsubmit=event=>{event.preventDefault();this.lookup(this.main.querySelector('#lexicon-search').value);};
      this.main.querySelector('#lexicon-page').onclick=event=>{
        const button=event.target.closest('button');if(!button)return;
        if(button.dataset.wordOpen){this.lookup(button.dataset.wordOpen);return;}
        if(button.dataset.dictionaryEntry!==undefined){this.active=Number(button.dataset.dictionaryEntry);this.expanded=false;this.renderResult();}
        if(button.id==='lexicon-more'){this.expanded=!this.expanded;this.renderResult();}
        if(button.dataset.wordsPage){this.page+=Number(button.dataset.wordsPage);this.renderFavorites();}
      };
      this.renderResult();this.renderFavorites();
    }
    renderFavorites(){
      const target=document.querySelector('#lexicon-favorites');if(!target)return;
      const words=[...this.getWords()].sort((a,b)=>a.localeCompare(b,'es')),pages=Math.max(1,Math.ceil(words.length/20));this.page=Math.min(this.page,pages-1);
      target.innerHTML=words.length?`<ul>${words.slice(this.page*20,(this.page+1)*20).map(word=>`<li><button data-word-open="${escape(word)}">${escape(word)}<span aria-hidden="true">→</span></button><button class="remove-word" data-word-save="${escape(word)}" aria-label="Quitar ${escape(word)} de favoritos">×</button></li>`).join('')}</ul>${pages>1?`<div class="pagination"><button data-words-page="-1" ${!this.page?'disabled':''} aria-label="Favoritas anteriores">←</button><span>${this.page+1} de ${pages}</span><button data-words-page="1" ${this.page===pages-1?'disabled':''} aria-label="Favoritas siguientes">→</button></div>`:''}`:'<p class="words-empty">Cuando una palabra te interese, pulsa «Guardar palabra». También puedes hacerlo mientras lees.</p>';
    }
    renderResult(){
      const target=document.querySelector('#lexicon-result');if(!target)return;
      if(!this.result){target.innerHTML='<div class="dictionary-welcome"><span aria-hidden="true">Aa</span><h3>¿Qué palabra te ronda?</h3><p>Busca aquí su significado o selecciónala en cualquier lectura.</p></div>';return;}
      target.innerHTML=this.result.entries.length?window.RatitoWordCard.formatResult(this.result,this.active,this.expanded,'lexicon'):`<div class="dictionary-empty"><h3>${this.result.invalid?'Escribe una palabra.':'No la hemos encontrado.'}</h3><p>Prueba con el infinitivo, el singular o revisa la tilde.</p></div>`;
    }
    async lookup(word){
      this.query=word;const ticket=++this.generation,input=document.querySelector('#lexicon-search');if(input)input.value=word;
      const target=document.querySelector('#lexicon-result');if(target)target.innerHTML='<p class="dictionary-loading">Buscando…</p>';
      try{const result=await window.RatitoDictionary.lookup(word);if(ticket!==this.generation)return;this.result=result;this.active=0;this.expanded=false;this.renderResult();}
      catch{if(ticket===this.generation&&target?.isConnected)target.innerHTML='<p class="shadow-error" role="alert">No se pudo abrir el diccionario. Pulsa Buscar para intentarlo de nuevo.</p>';}
    }
  }
  window.RatitoVocabularySection=Vocabulary;
})();
