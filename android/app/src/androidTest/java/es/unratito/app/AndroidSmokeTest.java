package es.unratito.app;

import android.content.Context;
import android.graphics.Bitmap;
import android.os.SystemClock;
import android.media.MediaMetadata;
import android.media.session.*;
import androidx.test.core.app.ActivityScenario;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import org.junit.*;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;
import org.json.*;
import java.io.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicReference;

@RunWith(AndroidJUnit4.class)
public class AndroidSmokeTest {
    RatitoApp app;
    ActivityScenario<MainActivity> scenario;
    MainActivity activity;
    @Before public void open()throws Exception{
        app=(RatitoApp)InstrumentationRegistry.getInstrumentation().getTargetContext().getApplicationContext();
        scenario=ActivityScenario.launch(MainActivity.class);scenario.onActivity(a->activity=a);
        awaitJs("Boolean(window.NATIVE_STATE && document.querySelector('[data-phrase]'))",30);
    }
    @After public void close(){if(scenario!=null)scenario.close();}
    String js(String script)throws Exception{
        CountDownLatch done=new CountDownLatch(1);AtomicReference<String> result=new AtomicReference<>();
        InstrumentationRegistry.getInstrumentation().runOnMainSync(()->activity.web.evaluateJavascript(script,value->{result.set(value);done.countDown();}));
        assertTrue("JavaScript callback",done.await(10,TimeUnit.SECONDS));return result.get();
    }
    void awaitJs(String expression,int seconds)throws Exception{
        long deadline=SystemClock.elapsedRealtime()+seconds*1000L;String last="";
        while(SystemClock.elapsedRealtime()<deadline){last=js(expression);if("true".equals(last))return;Thread.sleep(100);}
        fail(expression+" -> "+last);
    }
    JSONObject backend(String action,Object... extra)throws Exception{
        JSONObject message=Json.object("type","shadowing","action",action,"request","test");for(int i=0;i<extra.length;i+=2)message.put((String)extra[i],extra[i+1]);
        JSONObject result=Json.parse(app.backend().callAttr("handle",message.toString()).toString());assertFalse(result.toString(),result.has("error"));return result;
    }
    @Test public void sharedInterfaceNotesAndOfflineDocuments()throws Exception{
        assertEquals("1100",js("PHRASE_DATA.entries.length"));assertEquals("true",js("RatitoDesktop.android"));
        assertEquals("3",js("RATITO_STORIES.length"));
        JSONObject note=backend("note-save","title","Una tarde en Madrid","text","He quedado con Ana. [pausa 1s] Vamos a tomar un café.","source","Prueba Android").getJSONObject("result");
        String id=note.getString("id");assertTrue(backend("notes-list").toString().contains(id));
        String audio=backend("audio","id",id,"index",0,"end",1,"speed","natural").getString("result");
        assertTrue(app.audioPath(audio).length()>10000);
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();try(InputStream in=InstrumentationRegistry.getInstrumentation().getContext().getAssets().open("lectura.pdf")){byte[] b=new byte[4096];int n;while((n=in.read(b))>0)bytes.write(b,0,n);}
        JSONObject doc=backend("import","data",android.util.Base64.encodeToString(bytes.toByteArray(),android.util.Base64.NO_WRAP),"name","Lectura.pdf").getJSONObject("result");assertEquals(2,doc.getInt("count"));
        backend("save","id",doc.getString("id"),"position",Json.object("index",1,"offset",2.0));
        assertEquals(1,backend("list").getJSONObject("result").getJSONObject("state").getJSONObject("positions").getJSONObject(doc.getString("id")).getInt("index"));
        js("document.querySelector('[data-view=notes]').click()");awaitJs("document.body.innerText.includes('Una tarde en Madrid')",10);
        File shot=new File(app.getExternalFilesDir(null),"android-notes.png");try(FileOutputStream out=new FileOutputStream(shot)){InstrumentationRegistry.getInstrumentation().getUiAutomation().takeScreenshot().compress(Bitmap.CompressFormat.PNG,100,out);}
        ByteArrayOutputStream encrypted=new ByteArrayOutputStream();
        try(InputStream in=InstrumentationRegistry.getInstrumentation().getContext().getAssets().open("lectura-protegida.pdf")){byte[] b=new byte[4096];int n;while((n=in.read(b))>0)encrypted.write(b,0,n);}
        JSONObject protectedDoc=backend("import","data",android.util.Base64.encodeToString(encrypted.toByteArray(),android.util.Base64.NO_WRAP),"name","Protegida.pdf","password","prueba").getJSONObject("result");assertEquals(2,protectedDoc.getInt("count"));
        js("RatitoAndroidPlayer.start([{id:1,phrase:'Documento importado'}],{speed:'natural'},{repetitions:1,loop:false,gap:0,transition:0,context:'shadow',nativeSource:{id:"+JSONObject.quote(doc.getString("id"))+"}})");
        awaitJs("RatitoAndroidPlayer.status==='ended'",40);
        js("RatitoAndroidPlayer.stop()");awaitJs("RatitoAndroidPlayer.status==='idle'",5);
        app.storage.submit(()->{}).get(10,TimeUnit.SECONDS);
        assertTrue(backend("list").getJSONObject("result").getJSONObject("state").getJSONObject("positions").getJSONObject(doc.getString("id")).getBoolean("complete"));
        backend("delete","id",protectedDoc.getString("id"));
        backend("delete","id",doc.getString("id"));backend("note-trash","id",id,"revision",note.getInt("revision"));
    }
    @Test public void backgroundAudioUsesQueueRepetitionsAndPause()throws Exception{
        js("window.audioEvents=[]; const original=RatitoAndroidPlayer.onChange; RatitoAndroidPlayer.onChange=s=>{audioEvents.push({...s});original(s);}; RatitoAndroidPlayer.start(PHRASE_DATA.entries.slice(0,2),{speed:'natural',pause:1,transition:2},{repetitions:2,loop:true,gap:.2,transition:.3,context:'daily',title:'Prueba Android'});");
        awaitJs("audioEvents.some(s=>s.status==='playing'&&!s.loading)",15);
        // The Activity stops, while Android owns the queue and wake lock.
        scenario.moveToState(androidx.lifecycle.Lifecycle.State.CREATED);
        Thread.sleep(12500);
        assertNotNull(app.playback);
        scenario.moveToState(androidx.lifecycle.Lifecycle.State.RESUMED);
        awaitJs("audioEvents.some(s=>s.index===1)&&audioEvents.some(s=>s.repetition===2)&&audioEvents.some(s=>s.cycle>=2)",15);
        js("RatitoAndroidPlayer.pause()");awaitJs("RatitoAndroidPlayer.status==='paused'",5);
        int previous=Integer.parseInt(js("RatitoAndroidPlayer.index"));Thread.sleep(1200);assertEquals(previous,Integer.parseInt(js("RatitoAndroidPlayer.index")));
        js("RatitoAndroidPlayer.seek(1)");awaitJs("RatitoAndroidPlayer.index===1&&RatitoAndroidPlayer.status==='playing'",5);
        js("RatitoAndroidPlayer.stop()");awaitJs("RatitoAndroidPlayer.status==='idle'",5);
    }
    @Test public void privateKeyAndStateSurviveReopening()throws Exception{
        app.writeSecret("test-secret-for-keystore");assertEquals("test-secret-for-keystore",app.readSecret());
        assertFalse(app.getSharedPreferences("private",Context.MODE_PRIVATE).getString("anthropic","").contains("test-secret"));app.writeSecret("");
        JSONObject initial=Json.parse(app.backend().callAttr("handle","{\"type\":\"initialize\"}").toString()).getJSONObject("state");initial.put("saved",new JSONArray("[1,2]"));initial.put("dailyCount",8);
        assertTrue(Json.parse(app.backend().callAttr("handle",Json.object("type","state","state",initial).toString()).toString()).getBoolean("success"));
        scenario.recreate();scenario.onActivity(a->activity=a);awaitJs("window.NATIVE_STATE?.dailyCount===8",20);
        assertEquals("[1,2]",js("NATIVE_STATE.saved"));
    }
    @Test public void savedFoldersPersistAndUseTheNativeAudioQueue()throws Exception{
        JSONObject initial=Json.parse(app.backend().callAttr("handle","{\"type\":\"initialize\"}").toString()).getJSONObject("state");
        try{
            JSONObject empty=new JSONObject(initial.toString());empty.put("saved",new JSONArray());empty.put("savedFolders",new JSONObject());empty.put("phraseFolders",new JSONObject());empty.put("level","");
            app.backend().callAttr("handle",Json.object("type","state","state",empty).toString());
            scenario.recreate();scenario.onActivity(a->activity=a);awaitJs("Boolean(document.querySelector('[data-phrase]'))",20);
            js("document.querySelector('[data-phrase]').click();document.querySelector('#toggle-save').click();document.querySelector('#detail').close();document.querySelector('[data-view=saved]').click()");
            awaitJs("document.querySelectorAll('#main [data-move-phrase]').length===1",10);
            js("document.querySelector('[data-action=new-folder]').click();document.querySelector('#folder-name').value='Repaso Android';document.querySelector('.folder-dialog form').requestSubmit()");
            awaitJs("Boolean(document.querySelector('[data-saved-folder^=folder-]'))",5);
            js("document.querySelector('#main [data-move-phrase]').click();document.querySelector('[data-folder-pick^=folder-]').click()");
            awaitJs("document.querySelector('#main [data-move-phrase]').textContent.includes('Repaso Android')",5);
            app.storage.submit(()->{}).get(10,TimeUnit.SECONDS);
            scenario.recreate();scenario.onActivity(a->activity=a);awaitJs("Boolean(window.NATIVE_STATE?.savedFolders && Object.keys(NATIVE_STATE.savedFolders).length===1)",20);
            assertEquals("1",js("Object.keys(NATIVE_STATE.phraseFolders).length"));
            js("document.querySelector('[data-view=saved]').click();document.querySelector('[data-saved-folder^=folder-]').click();document.querySelector('[data-solo-phrase]').click()");
            awaitJs("RatitoAndroidPlayer.status==='playing' && RatitoAndroidPlayer.items.length===1",15);
            assertEquals("true",js("RatitoAndroidPlayer.program.hideText===true && RatitoAndroidPlayer.program.savedScope.kind==='phrase'"));
            assertEquals("true",js("!document.querySelector('[data-queue-index]') && document.querySelector('#audio-phrase').textContent==='Escucha. Repite. Hazla tuya.'"));
            js("RatitoAndroidPlayer.stop()");awaitJs("RatitoAndroidPlayer.status==='idle'",5);
        }finally{
            app.storage.submit(()->{}).get(10,TimeUnit.SECONDS);
            app.backend().callAttr("handle",Json.object("type","state","state",initial).toString());
        }
    }
    @Test public void recognizerAndComparisonAreLocal()throws Exception{
        // Loading the actual model catches ABI and 16 KB failures without a fake microphone.
        try(org.vosk.Model model=new org.vosk.Model(new File(app.models(),"vosk-model-small-es-0.42").toString());org.vosk.Recognizer recognizer=new org.vosk.Recognizer(model,16000)){
            assertTrue(recognizer.acceptWaveForm(new byte[32000],32000)||!recognizer.getPartialResult().isEmpty());
        }
        JSONObject result=Json.parse(app.backend().callAttr("comparison","Hay que ponerse las pilas.","hay que ponerse las pilas",new byte[32000]).toString());assertEquals(5,result.getJSONObject("comparison").getInt("matched"));
        JSONObject signed=Json.parse(app.backend().callAttr("comparison","hola","hola",new byte[]{-1,-128,127,0}).toString());
        byte[] wav=android.util.Base64.decode(signed.getString("recording").split(",")[1],android.util.Base64.DEFAULT);
        assertEquals(-1,wav[wav.length-4]);assertEquals(-128,wav[wav.length-3]);
    }
}
