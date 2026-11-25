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
    @Before public void open()throws Exception{
        app=(RatitoApp)InstrumentationRegistry.getInstrumentation().getTargetContext().getApplicationContext();
        JSONObject initial=Json.parse(app.backend().callAttr("handle","{\"type\":\"initialize\"}").toString()).getJSONObject("state");
        initial.put("saved",new JSONArray("[1,2]"));initial.put("dailyPlayback",Json.object("repetitions",2,"loop",true));
        File rain=new File(app.getFilesDir(),"shadowing/listening/rain/rain.wav");rain.getParentFile().mkdirs();
        try(InputStream in=InstrumentationRegistry.getInstrumentation().getContext().getAssets().open("rain.wav");OutputStream out=new FileOutputStream(rain)){byte[] b=new byte[65536];int n;while((n=in.read(b))>0)out.write(b,0,n);}
        initial.put("listening",Json.object("voice","davefx","ambience","rain","voiceVolume",65,"ambienceVolume",45,"sleepMinutes",0));
        initial.put("audioSettings",Json.object("speed","natural","pause",2,"transition",3));
        app.backend().callAttr("handle",Json.object("type","state","state",initial).toString());
        ui.open();
    }
    @After public void close()throws Exception{
        shell("dumpsys deviceidle unforce");shell("dumpsys battery reset");shell("input keyevent 224");shell("wm dismiss-keyguard");
        main(()->{if(app.playback!=null)app.playback.command(Json.object("action","stop"));});
        Thread.sleep(600);ui.close();
        JSONObject state=Json.parse(app.backend().callAttr("handle","{\"type\":\"initialize\"}").toString()).getJSONObject("state");state.put("listening",new JSONObject());
        app.backend().callAttr("handle",Json.object("type","state","state",state).toString());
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
        // Use actual saved phrases and the same button as the user. A fabricated
        // saved queue would correctly be removed by the initial library refresh.
        ui.js("document.querySelector('[data-view=saved]').click()");
        ui.awaitJs("Boolean(document.querySelector('[data-action=start-saved]'))&&!document.body.innerText.includes('Abriendo tus variantes')",20);
        ui.js("document.querySelector('[data-action=start-saved]').click()");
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
        long deadline=SystemClock.elapsedRealtime()+10000;
        while((power.isInteractive()||!power.isDeviceIdleMode())&&SystemClock.elapsedRealtime()<deadline)Thread.sleep(100);
        assertFalse("Screen must be off",power.isInteractive());
        assertTrue("Doze must be active: "+idle+" / "+shell("dumpsys deviceidle get deep"),power.isDeviceIdleMode());
        int lastCycle=state().optInt("cycle");
        for(int minute=0;minute<6;minute++){
            Thread.sleep(60000);JSONObject current=state();
            assertNotNull("Service survived",app.playback);
            assertFalse("Screen stayed off",power.isInteractive());assertTrue("Device stayed in Doze",power.isDeviceIdleMode());
            assertEquals(current.toString(),"playing",current.optString("status"));
            java.lang.reflect.Field field=AudioService.class.getDeclaredField("ambience");field.setAccessible(true);
            android.media.MediaPlayer rain=(android.media.MediaPlayer)field.get(app.playback);
            assertNotNull("Background survived",rain);assertTrue("Rain keeps playing with screen off",rain.isPlaying());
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
