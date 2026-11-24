package es.unratito.app;

import android.os.SystemClock;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import org.junit.*;
import org.junit.runner.RunWith;
import org.json.*;
import java.util.concurrent.TimeUnit;
import static org.junit.Assert.*;

/** Exercise the real library buttons and audio sources, not substitute phrase clips. */
@RunWith(AndroidJUnit4.class)
public class AudioLibraryTest {
    private final AndroidSmokeTest ui=new AndroidSmokeTest();
    private RatitoApp app;
    @Before public void open()throws Exception{
        app=(RatitoApp)InstrumentationRegistry.getInstrumentation().getTargetContext().getApplicationContext();
        InstrumentationRegistry.getInstrumentation().runOnMainSync(()->{if(app.playback!=null)app.playback.command(Json.object("action","stop"));});
        app.storage.submit(()->{}).get(10,TimeUnit.SECONDS);
        JSONObject state=Json.parse(app.backend().callAttr("handle","{\"type\":\"initialize\"}").toString()).getJSONObject("state");
        state.put("saved",new JSONArray("[1,2,3]"));state.put("dailyPlayback",Json.object("repetitions",1,"loop",true));
        app.backend().callAttr("handle",Json.object("type","state","state",state).toString());ui.open();
    }
    @After public void close()throws Exception{
        InstrumentationRegistry.getInstrumentation().runOnMainSync(()->{if(app.playback!=null)app.playback.command(Json.object("action","stop"));});
        app.storage.submit(()->{}).get(10,TimeUnit.SECONDS);ui.close();
    }
    private void click(String selector)throws Exception{ui.js("document.querySelector("+JSONObject.quote(selector)+").click()");}
    private void select(String selector,String value)throws Exception{
        ui.js("(()=>{const el=document.querySelector("+JSONObject.quote(selector)+");el.value="+JSONObject.quote(value)+";el.dispatchEvent(new Event('change',{bubbles:true}));})()");
    }
    private void audible()throws Exception{
        long deadline=SystemClock.elapsedRealtime()+30000;
        while(SystemClock.elapsedRealtime()<deadline){
            ui.js("RatitoAndroidPlayer.send('attach')");
            if("true".equals(ui.js("RatitoAndroidPlayer.status==='playing'&&!RatitoAndroidPlayer.loading&&RatitoAndroidPlayer.phase==='phrase'&&RatitoAndroidPlayer.offset>.05")))return;
            assertNotEquals(ui.js("RatitoAndroidPlayer.error"),"\"error\"",ui.js("RatitoAndroidPlayer.status"));Thread.sleep(100);
        }
        fail("Audio did not advance: "+ui.js("RatitoAndroidPlayer.snapshot()"));
    }
    @Test public void startingWhileThePreviousServiceClosesKeepsPlaying()throws Exception{
        ui.js("RatitoAndroidPlayer.start(PHRASE_DATA.entries.slice(0,2),{speed:'natural'},{repetitions:1,loop:true,gap:0,transition:0,context:'daily'})");
        audible();
        JSONObject restart=Json.parse(ui.js("({action:'start',queueId:RatitoAndroidPlayer.queueId,items:RatitoAndroidPlayer.items,settings:RatitoAndroidPlayer.settings,program:RatitoAndroidPlayer.program})"));
        AudioService previous=app.playback;assertNotNull(previous);
        // Hold the main loop between stopSelf and onDestroy to reproduce the race.
        InstrumentationRegistry.getInstrumentation().runOnMainSync(()->{
            previous.command(Json.object("action","stop"));previous.stopIfIdle();
            AudioService.dispatch(app,restart);
        });
        long deadline=SystemClock.elapsedRealtime()+10000;
        while((app.playback==null||app.playback==previous)&&SystemClock.elapsedRealtime()<deadline)Thread.sleep(100);
        assertNotNull("Replacement service",app.playback);assertNotSame("Closed service must not consume the new queue",previous,app.playback);
        audible();assertEquals("\"daily\"",ui.js("RatitoAndroidPlayer.context"));
    }
    @Test public void changingBetweenTodayAndSavedNeverPlaysTheOtherQueue()throws Exception{
        for(int turn=0;turn<3;turn++){
            click("[data-view=audio]");audible();assertEquals("\"daily\"",ui.js("RatitoAndroidPlayer.context"));
            click("[data-view=saved]");ui.awaitJs("Boolean(document.querySelector('[data-action=start-saved]'))&&!document.body.innerText.includes('Abriendo tus variantes')",20);
            click("[data-action=start-saved]");audible();
            assertEquals("\"saved\"",ui.js("RatitoAndroidPlayer.context"));assertEquals("[1,2,3]",ui.js("RatitoAndroidPlayer.items.map(p=>p.id)"));
            click("[data-queue-index='1']");audible();assertEquals("2",ui.js("RatitoAndroidPlayer.snapshot().entry.id"));
            assertEquals("true",ui.js("document.querySelector('#audio-phrase').textContent===PHRASE_DATA.entries.find(p=>p.id===2).phrase"));
            click("[data-loop=stop]");click("[data-queue-index='2']");
            ui.awaitJs("RatitoAndroidPlayer.status==='paused'&&RatitoAndroidPlayer.index===2",10);
            click("[data-loop=toggle]");audible();assertEquals("3",ui.js("RatitoAndroidPlayer.snapshot().entry.id"));
        }
        ui.scenario.recreate();ui.scenario.onActivity(a->ui.activity=a);
        ui.awaitJs("window.RatitoAndroidPlayer?.context==='saved'&&RatitoAndroidPlayer.items.length===3",20);
        click("[data-action=open-audio]");assertEquals("3",ui.js("document.querySelectorAll('[data-queue-index]').length"));
        click("[data-queue-index='0']");audible();assertEquals("1",ui.js("RatitoAndroidPlayer.snapshot().entry.id"));
    }
    @Test public void starterStoriesPlayInAllThreeModesAndBothSpeeds()throws Exception{
        click("[data-view=shadowing]");ui.awaitJs("Boolean(document.querySelector('[data-story]'))",15);
        JSONArray stories=new JSONArray(ui.js("RATITO_STORIES.map(s=>s.id)"));
        for(int i=0;i<stories.length();i++){
            click("[data-story='"+stories.getString(i)+"']");ui.awaitJs("Boolean(document.querySelector('#shadow-mode'))",10);
            for(String mode:new String[]{"read","shadow","listen"}){
                select("#shadow-mode",mode);select("#shadow-speed",mode.equals("shadow")?"slow":"natural");
                click("[data-loop=toggle]");audible();assertEquals("\"shadow\"",ui.js("RatitoAndroidPlayer.context"));
                assertEquals("true",ui.js("RatitoAndroidPlayer.items[RatitoAndroidPlayer.index].audio.natural.startsWith('story-audio/')"));
                click("[data-loop=stop]");
            }
            click("[data-shadow=shelf]");
        }
    }
    @Test public void notesLoopAndRespectDisablingTheSavedPreference()throws Exception{
        JSONObject note=ui.backend("note-save","title","Repaso en bucle","text","Hola, qué tal estás. [pausa 0.2s] Hasta luego, nos vemos mañana para tomar un café en el barrio.").getJSONObject("result");
        String id=note.getString("id");
        click("[data-view=notes]");ui.awaitJs("Boolean(document.querySelector('[data-note-listen=\""+id+"\"]'))",15);
        click("[data-note-listen='"+id+"']");audible();
        ui.awaitJs("RatitoAndroidPlayer.cycle>=2&&RatitoAndroidPlayer.status==='playing'",25);
        assertEquals("true",ui.js("RatitoAndroidPlayer.program.loop"));
        click("[data-loop=toggle]");ui.awaitJs("RatitoAndroidPlayer.status==='paused'",5);
        click("[data-preference='daily.loop']");ui.awaitJs("RatitoAndroidPlayer.program.loop===false",5);
        assertEquals("\"paused\"",ui.js("RatitoAndroidPlayer.status"));
        click("[data-loop=toggle]");ui.awaitJs("RatitoAndroidPlayer.status==='ended'",25);
        app.storage.submit(()->{}).get(10,TimeUnit.SECONDS);
        ui.scenario.recreate();ui.scenario.onActivity(a->ui.activity=a);ui.awaitJs("window.NATIVE_STATE?.dailyPlayback.loop===false",20);
        click("[data-view=notes]");ui.awaitJs("Boolean(document.querySelector('[data-note-listen=\""+id+"\"]'))",15);
        click("[data-note-listen='"+id+"']");audible();ui.awaitJs("RatitoAndroidPlayer.status==='ended'",25);
        assertEquals("1",ui.js("RatitoAndroidPlayer.cycle"));
        ui.backend("note-trash","id",id,"revision",note.getInt("revision"));
    }
}
