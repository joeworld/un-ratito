/* Ayuda opcional: las consultas se envían únicamente al pulsar Consultar. */
(() => {
  'use strict';
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function sourceURL(value){
    try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password?url.href:'';}catch{return '';}
  }
  // Solo admitimos párrafos, énfasis, listas y citas. El contenido nunca se interpreta como HTML.
  function formatAnswer(result){
    const sources=(result.sources||[]).map((source,i)=>({...source,number:i+1,url:sourceURL(source.url)})).filter(source=>source.url);
    const valid=new Set(sources.map(source=>source.number));
    let text=(result.parts||[]).map(part=>{
      const content=String(part.text||'').replace(/[\uE000\uE001]/g,'');
      const citations=[...new Set(part.sources||[])].filter(n=>valid.has(n)).map(n=>`\uE000${n}\uE001`).join('');
      return content.replace(/\s*$/,tail=>citations+tail);
    }).join('').replace(/\r\n?/g,'\n').replace(/((?:\uE000\d+\uE001)+)([.,;:!?])/g,'$2$1').trim();
    const inline=value=>escape(value).replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g,'$1<em>$2</em>')
      .replace(/\uE000(\d+)\uE001/g,(_,n)=>`<sup class="study-citation"><a href="#study-source-${n}" data-study-citation="${n}" aria-label="Ver fuente ${n}">${n}</a></sup>`);
    const blocks=[];let paragraph=[],list=[],listType='',quote=[];
    const flushParagraph=()=>{if(paragraph.length){blocks.push(`<p>${inline(paragraph.join(' '))}</p>`);paragraph=[];}};
    const flushList=()=>{if(list.length){blocks.push(`<${listType}>${list.map(item=>`<li>${inline(item)}</li>`).join('')}</${listType}>`);list=[];listType='';}};
    const flushQuote=()=>{if(quote.length){blocks.push(`<blockquote>${inline(quote.join(' '))}</blockquote>`);quote=[];}};
    for(const raw of text.split('\n')){
      const line=raw.trim(),bullet=line.match(/^([-*+] |\d+[.)] )(.+)$/);
      const heading=line.match(/^#{1,4}\s+(.+)$/)||line.match(/^\*\*([\p{L}\p{N} ¿?¡!,;—–-]{1,64})\*\*:?$/u)||(/^[^:]{1,64}:$/.test(line)&&!bullet?[null,line.slice(0,-1)]:null);
      if(!line){flushParagraph();flushList();flushQuote();continue;}
      if(heading){flushParagraph();flushList();flushQuote();blocks.push(`<h4>${inline(heading[1].replace(/:$/,''))}</h4>`);continue;}
      if(bullet){flushParagraph();flushQuote();const type=/^\d/.test(bullet[1])?'ol':'ul';if(listType&&listType!==type)flushList();listType=type;list.push(bullet[2]);continue;}
      if(line.startsWith('> ')){flushParagraph();flushList();quote.push(line.slice(2));continue;}
      if(list.length){list[list.length-1]+=' '+line;continue;}
      flushQuote();paragraph.push(line);
    }
    flushParagraph();flushList();flushQuote();
    return `<h3 class="study-answer-label" id="study-answer-title">Para entenderlo</h3><div class="study-prose">${blocks.join('')}</div>${sources.length?`<details class="study-sources"><summary>Fuentes consultadas <span>${sources.length}</span></summary><ol>${sources.map(source=>`<li id="study-source-${source.number}" value="${source.number}" tabindex="-1"><a href="${escape(source.url)}" target="_blank" rel="noopener noreferrer">${escape(source.title)}</a><span>${escape(new URL(source.url).hostname.replace(/^www\./,''))}</span></li>`).join('')}</ol></details>`:''}`;
  }
  class Help {
    constructor(request,isNative=false,container=null){
      this.isNative=isNative;this.request=request;this.busy=false;this.context='';this.revision=0;
      this.embedded=Boolean(container);const dialog=container||document.createElement('dialog');if(!container){dialog.id='study-help';document.body.append(dialog);}dialog.setAttribute('aria-labelledby',container?'learn-title':'study-title');this.dialog=dialog;
      dialog.addEventListener('click',event=>{
        const citation=event.target.closest('[data-study-citation]');
        if(citation){event.preventDefault();dialog.querySelector('.study-sources').open=true;this.find(`#study-source-${citation.dataset.studyCitation}`).focus();return;}
        const link=event.target.closest('.study-sources a');
        if(link&&this.isNative){event.preventDefault();this.request('study-source',{url:link.href}).catch(error=>this.message(error.message));}
      });
      if(!container)document.addEventListener('click',event=>{const button=event.target.closest('[data-study-context]');if(button)this.open(button.dataset.studyContext);});
    }
    find(selector){return this.dialog.querySelector(this.embedded?selector.replace(/#study-/g,'#learn-'):selector);}
    async open(context=''){
      this.context=context.slice(0,2000);const revision=++this.revision;
      this.dialog.innerHTML=`<div class="study-sheet"><header class="study-header"><div><p class="eyebrow">Ayuda para estudiar</p><h2 id="study-title">Aclara tu duda.</h2></div><button class="icon-button" aria-label="Cerrar ayuda" id="study-close">×</button></header><div class="study-body">${this.context?`<div class="study-context"><p class="study-label">Sobre esta frase</p><blockquote>${escape(this.context)}</blockquote></div>`:''}<p id="study-message" class="study-message" role="status">Preparando…</p><details id="study-composer" class="study-composer" open hidden><summary><span class="study-label">Tu pregunta</span><span id="study-question-preview"></span><span class="study-edit">Editar</span></summary><form id="study-question-form"><label class="sr-only" for="study-question">¿Qué te gustaría entender?</label><textarea id="study-question" maxlength="1000" rows="3" required placeholder="¿Qué te gustaría entender?"></textarea><div class="study-form-actions"><label class="study-search"><input id="study-search" type="checkbox"><span>Consultar fuentes en internet<small>RAE y Cervantes · coste adicional</small></span></label><button class="primary" id="study-submit" ${this.busy?'disabled':''}>${this.busy?'Preparando…':'Consultar'}</button></div><p class="study-privacy">Se envía${this.context?'n esta pregunta y la frase':' tu pregunta'} a Anthropic. Consume saldo de tu cuenta.</p></form></details><section id="study-answer" class="study-answer" aria-labelledby="study-answer-title" aria-live="polite" hidden></section><div id="study-connection" class="study-connection"></div></div></div>`;
      if(this.embedded){
        this.dialog.innerHTML=this.dialog.innerHTML.replace(/(id|for|aria-labelledby)="study-([^"]+)"/g,'$1="learn-$2"');
        this.find('.study-header').remove();
        const form=this.find('#study-question-form'),suggestions=document.createElement('div');suggestions.className='study-suggestions';
        for(const [label,text]of [['Una expresión','Explícame esta expresión con ejemplos cotidianos de España: '],['Conversaciones','Dame un diálogo breve y natural en español de España, de nivel B1, para practicar esta situación: '],['Revisar un texto','Ayúdame a expresar esto de forma natural en España. Explica brevemente los cambios: ']]){const button=document.createElement('button');button.type='button';button.textContent=label;button.onclick=()=>{const input=this.find('#study-question');input.value=text;input.focus();};suggestions.append(button);}form.prepend(suggestions);
      }else{this.find('#study-close').onclick=()=>this.dialog.close();if(!this.dialog.open)this.dialog.showModal();}
      this.dialog.scrollTop=0;
      this.find('#study-question-form').onsubmit=event=>{event.preventDefault();this.ask();};
      try{const status=await this.request('study-status');if(revision===this.revision)this.connection(status);}catch(error){if(revision===this.revision)this.message(error.message);}
    }
    message(text){const target=this.find('#study-message');target.textContent=text;target.hidden=!text;}
    connection(status){
      const target=this.find('#study-connection');
      this.message(status.configured?'':window.RatitoWeb?'Conecta tu cuenta para consultar tus dudas. Tus frases y lecturas no necesitan esta ayuda.':'Conecta tu cuenta para consultar tus dudas. El resto de Un ratito funciona sin conexión.');
      target.innerHTML=status.configured?'<details><summary>Ajustes de la ayuda</summary><p>Conexión con Anthropic preparada. Tu clave se mantiene en este dispositivo.</p><button class="text-button" id="study-forget">Retirar clave</button></details>':`<form id="study-key-form"><label class="study-label" for="study-key">Clave de Anthropic</label><input id="study-key" type="password" autocomplete="off" spellcheck="false" required placeholder="sk-ant-…"><label class="study-search"><input id="study-remember" type="checkbox" checked><span>Guardar de forma segura en este dispositivo</span></label><p class="study-privacy">Las consultas necesitan internet y consumen saldo de tu cuenta.</p><button class="secondary">Guardar conexión</button></form>`;
      if(window.RatitoWeb)target.innerHTML=target.innerHTML.replace('Tu clave se mantiene en este dispositivo.','Tu clave se guarda cifrada en tu servidor privado.').replace('Guardar de forma segura en este dispositivo','Guardar cifrada en mi servidor privado');
      if(this.embedded)target.innerHTML=target.innerHTML.replace(/(id|for)="study-([^"]+)"/g,'$1="learn-$2"');
      this.find('#study-composer').hidden=!status.configured;
      if(status.configured)this.find('#study-question').focus({preventScroll:true});
      this.find('#study-key-form')?.addEventListener('submit',async event=>{
        event.preventDefault();const revision=this.revision,input=this.find('#study-key'),key=input.value,remember=this.find('#study-remember').checked;input.value='';
        const submit=target.querySelector('button');submit.disabled=true;
        try{const status=await this.request('study-key',{key,remember});if(revision===this.revision)this.connection(status);}catch(error){if(revision===this.revision)this.message(error.message);submit.disabled=false;}
      });
      this.find('#study-forget')?.addEventListener('click',async event=>{
        const revision=this.revision;event.target.disabled=true;
        try{const status=await this.request('study-forget');if(revision===this.revision)this.connection(status);}catch(error){if(revision===this.revision)this.message(error.message);event.target.disabled=false;}
      });
    }
    async ask(){
      if(this.busy)return;
      const question=this.find('#study-question').value.trim();if(!question)return;
      this.busy=true;const revision=this.revision,button=this.find('#study-submit'),answer=this.find('#study-answer');
      button.disabled=true;button.textContent='Preparando…';this.message('');answer.hidden=true;answer.setAttribute('aria-busy','true');
      try{
        const result=await this.request('study-ask',{question,context:this.context,search:this.find('#study-search').checked});
        if(revision!==this.revision)return;
        answer.innerHTML=formatAnswer(result);if(this.embedded)answer.innerHTML=answer.innerHTML.replace(/study-source-/g,'learn-source-').replace(/id="study-answer-title"/g,'id="learn-answer-title"');answer.hidden=false;
        this.find('#study-question-preview').textContent=question;this.find('#study-composer').open=false;this.dialog.scrollTop=0;
      }catch(error){if(revision===this.revision)this.message(error.message);}
      finally{
        this.busy=false;
        const current=this.find('#study-submit');current.disabled=false;current.textContent='Consultar';
        answer.removeAttribute('aria-busy');
      }
    }
  }
  if(typeof module!=='undefined'&&module.exports)module.exports={formatAnswer};
  else window.RatitoStudy=Help;
})();
