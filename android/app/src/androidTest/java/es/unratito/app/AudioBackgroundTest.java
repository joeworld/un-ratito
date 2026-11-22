package es.unratito.app;

import android.content.*;
import android.media.AudioManager;
import android.os.*;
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
public class AudioBackgroundTest {
    private final AndroidSmokeTest ui=new AndroidSmokeTest();
    private final AtomicReference<JSONObject> latest=new AtomicReference<>(new JSONObject());
    private RatitoApp app;
    @Before public void open()throws Exception{ui.open();app=ui.app;}
    @After public void close()throws Exception{
        shell("dumpsys deviceidle unforce");shell("dumpsys battery reset");shell("input keyevent 224");shell("wm dismiss-keyguard");
        main(()->{if(app.playback!=null)app.playback.command(Json.object("action","stop"));});
        Thread.sleep(600);ui.close();
    }
    private void main(Runnable task){InstrumentationRegistry.getInstrumentation().runOnMainSync(task);}
    private String shell(String command)throws Exception{
        try(ParcelFileDescriptor fd=InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand(command);
            InputStream in=new ParcelFileDescriptor.AutoCloseInputStream(fd)){return new String(in.readAllBytes(),java.nio.charset.StandardCharsets.UTF_8);}
    }
    private void listen(){main(()->app.receiver=raw->{JSONObject event=Json.parse(raw);if(event.optString("type").equals("android-audio"))latest.set(event);});}
    private JSONObject state()throws Exception{
        main(()->{if(app.playback!=null)app.playback.command(Json.object("action","attach"));});
        main(()->{});return latest.get();
    }
    private void start()throws Exception{
        ui.js("RatitoAndroidPlayer.start(PHRASE_DATA.entries.slice(0,2),{speed:'natural',pause:2,transition:3},{repetitions:2,loop:true,context:'saved',title:'Tus frases guardadas'})");
        ui.awaitJs("RatitoAndroidPlayer.status==='playing'&&!RatitoAndroidPlayer.loading",20);listen();
    }
    private void await(String field,String expected)throws Exception{
        long until=SystemClock.elapsedRealtime()+15000;
        do{if(state().optString(field).equals(expected))return;Thread.sleep(100);}while(SystemClock.elapsedRealtime()<until);
        fail(expected+" -> "+state());
    }
    @Test public void sixMinutesWithScreenOffAndDeviceIdle()throws Exception{
        start();
        // Destroy the entire interface. Only the native service owns the queue now.
        ui.scenario.close();ui.scenario=null;listen();
        shell("dumpsys battery unplug");shell("input keyevent 223");
        String idle=shell("dumpsys deviceidle force-idle");assertTrue(idle,idle.contains("idle"));
        PowerManager power=(PowerManager)app.getSystemService(Context.POWER_SERVICE);
        assertFalse("Screen must be off",power.isInteractive());assertTrue("Doze must be active",power.isDeviceIdleMode());
        int lastCycle=state().optInt("cycle");
        for(int minute=0;minute<6;minute++){
            Thread.sleep(60000);JSONObject current=state();
            assertNotNull("Service survived",app.playback);
            assertEquals(current.toString(),"playing",current.optString("status"));
            assertTrue("Queue advanced while locked: "+current,current.optInt("cycle")>lastCycle);
            lastCycle=current.optInt("cycle");
        }
        // Notification/media controls must still be able to pause and resume.
        main(()->app.playback.command(Json.object("action","pause")));await("status","paused");
        int cycle=state().optInt("cycle");Thread.sleep(3500);assertEquals(cycle,state().optInt("cycle"));
        main(()->app.playback.command(Json.object("action","resume")));await("status","playing");
    }
    @Test public void transientFocusResumesButUserPauseAndPermanentLossDoNot()throws Exception{
        start();
        main(()->app.playback.audioFocusChanged(AudioManager.AUDIOFOCUS_LOSS_TRANSIENT));await("status","paused");
        main(()->app.playback.audioFocusChanged(AudioManager.AUDIOFOCUS_GAIN));await("status","playing");
        main(()->app.playback.audioFocusChanged(AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK));await("status","paused");
        main(()->app.playback.command(Json.object("action","pause")));
        main(()->app.playback.audioFocusChanged(AudioManager.AUDIOFOCUS_GAIN));assertEquals("paused",state().optString("status"));
        main(()->app.playback.command(Json.object("action","resume")));await("status","playing");
        main(()->app.playback.audioFocusChanged(AudioManager.AUDIOFOCUS_LOSS));await("status","paused");
        main(()->app.playback.audioFocusChanged(AudioManager.AUDIOFOCUS_GAIN));assertEquals("paused",state().optString("status"));
    }
    @Test public void serviceRecoveryKeepsSavedQueueAndRespectsStop()throws Exception{
        start();main(()->app.playback.command(Json.object("action","seek","index",1,"autoplay",true)));
        JSONObject previous=state();String id=previous.getString("queueId");
        app.storage.submit(()->{}).get(10,TimeUnit.SECONDS);
        // Recreate just the service, as Android does after reclaiming its process.
        main(()->app.stopService(new Intent(app,AudioService.class)));Thread.sleep(700);assertNull(app.playback);
        latest.set(new JSONObject());main(()->app.startForegroundService(new Intent(app,AudioService.class)));await("status","playing");
        JSONObject restored=state();assertEquals(id,restored.getString("queueId"));assertEquals("saved",restored.getString("context"));assertEquals(1,restored.getInt("index"));
        assertEquals(2,restored.getInt("total"));assertEquals(2,restored.getInt("repetitions"));
        main(()->app.playback.command(Json.object("action","stop")));await("status","idle");
        app.storage.submit(()->{}).get(10,TimeUnit.SECONDS);
        CountDownLatch read=new CountDownLatch(1);AtomicReference<JSONObject> saved=new AtomicReference<>();
        new AudioCheckpoint(app,app.storage).read(value->{saved.set(value);read.countDown();});assertTrue(read.await(10,TimeUnit.SECONDS));assertNull("Stop must cancel automatic recovery",saved.get());
    }
}
