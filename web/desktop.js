/* Puente mínimo de WebView2; no usa eval, servidor ni conexiones de red. */
(() => {
  'use strict';
  const windows=Boolean(window.chrome?.webview)||new URLSearchParams(location.search).get('desktop')==='windows';
  if(!windows){window.RatitoDesktop={windows:false,ready:Promise.resolve()};return;}
  let resolveReady,rejectReady;
  const ready=new Promise((resolve,reject)=>{resolveReady=resolve;rejectReady=reject;});
  const timer=setTimeout(()=>rejectReady(new Error('El escritorio no responde.')),20000);
  function send(message){
    if(!window.chrome?.webview)throw new Error('WebView2 no está disponible.');
    window.chrome.webview.postMessage({bridge:'un-ratito',...message});
  }
  function receive(message){
    if(message.type==='ready'){
      window.NATIVE_STATE=message.state;
      window.NATIVE_WARNING=message.warning;
      window.NATIVE_CAPABILITIES=message.capabilities;
      clearTimeout(timer);resolveReady();
    }else if(message.type==='saved')window.nativeSaveResult?.(message.success);
    else window.onNativeMessage?.(message);
  }
  window.RatitoDesktop={windows:true,ready,send,receive};
  try{send({type:'initialize'});}catch(error){clearTimeout(timer);rejectReady(error);}
})();
