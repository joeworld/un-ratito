/* Puente mínimo de WebView2; no usa eval, servidor ni conexiones de red. */
(() => {
  'use strict';
  const windows=Boolean(window.chrome?.webview)||new URLSearchParams(location.search).get('desktop')==='windows';
  const android=Boolean(window.RatitoAndroid);
  if(!windows&&!android){window.RatitoDesktop={windows:false,ready:Promise.resolve()};return;}
  let resolveReady,rejectReady;
  const ready=new Promise((resolve,reject)=>{resolveReady=resolve;rejectReady=reject;});
  const timer=setTimeout(()=>rejectReady(new Error('La aplicación no responde. Cierra Un ratito y vuelve a abrirlo.')),20000);
  function send(message){
    if(android){window.RatitoAndroid.postMessage(JSON.stringify({bridge:'un-ratito',...message}));return;}
    if(!window.chrome?.webview)throw new Error('WebView2 no está disponible.');
    window.chrome.webview.postMessage({bridge:'un-ratito',...message});
  }
  function receive(message){
    if(message.type==='android-audio'){window.RatitoAndroidPlayer?.receive(message);return;}
    if(message.type==='ready'){
      window.NATIVE_STATE=message.state;
      window.NATIVE_WARNING=message.warning;
      window.NATIVE_CAPABILITIES=message.capabilities;
      clearTimeout(timer);resolveReady();
    }else if(message.type==='saved')window.nativeSaveResult?.(message.success);
    else window.onNativeMessage?.(message);
  }
  window.RatitoDesktop={windows,android,native:true,ready,send,receive};
  if(android)document.documentElement.dataset.platform='android';
  try{send({type:'initialize'});}catch(error){clearTimeout(timer);rejectReady(error);}
})();
