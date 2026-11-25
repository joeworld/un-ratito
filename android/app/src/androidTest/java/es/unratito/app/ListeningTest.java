package es.unratito.app;

import android.media.MediaPlayer;
import android.os.SystemClock;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import org.junit.*;
import org.junit.runner.RunWith;
import org.json.*;
import java.io.*;
import java.lang.reflect.Field;
import java.util.concurrent.TimeUnit;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class ListeningTest {
    private RatitoApp app;
    private final AndroidSmokeTest ui=new AndroidSmokeTest();
    private Object field(Object o,String name)throws Exception {Field f=o.getClass().getDeclaredField(name);f.setAccessible(true);return f.get(o);}
    private void copy(String asset,File target)throws Exception{
        target.getParentFile().mkdirs();
        try(InputStream in=InstrumentationRegistry.getInstrumentation().getContext().getAssets().open(asset);OutputStream out=new FileOutputStream(target)){byte[] b=new byte[65536];int n;while((n=in.read(b))>0)out.write(b,0,n);}
    }
    @Before public void open()throws Exception{
        app=(RatitoApp)InstrumentationRegistry.getInstrumentation().getTargetContext().getApplicationContext();
        for(String name:new String[]{"android.onnx","tokens.txt","MODEL_CARD"})copy("carlfm/"+name,new File(app.getFilesDir(),"shadowing/listening/carlfm/"+name));
        copy("rain.wav",new File(app.getFilesDir(),"shadowing/listening/rain/rain.wav"));
        JSONObject state=Json.parse(app.backend().callAttr("handle","{\"type\":\"initialize\"}").toString()).getJSONObject("state");
        state.put("listening",Json.object("voice","carlfm","ambience","rain","voiceVolume",65,"ambienceVolume",45,"sleepMinutes",15));
        app.backend().callAttr("handle",Json.object("type","state","state",state).toString());ui.open();
    }
    @After public void close()throws Exception{
        InstrumentationRegistry.getInstrumentation().runOnMainSync(()->{if(app.playback!=null)app.playback.command(Json.object("action","stop"));});
        app.storage.submit(()->{}).get(10,TimeUnit.SECONDS);
        JSONObject state=Json.parse(app.backend().callAttr("handle","{\"type\":\"initialize\"}").toString()).getJSONObject("state");state.put("listening",new JSONObject());
        app.backend().callAttr("handle",Json.object("type","state","state",state).toString());ui.close();
    }
    private void command(String action){InstrumentationRegistry.getInstrumentation().runOnMainSync(()->app.playback.command(Json.object("action",action)));}
    private void awaitAudio()throws Exception{
        long end=SystemClock.elapsedRealtime()+35000;
        while(SystemClock.elapsedRealtime()<end){
            if(app.playback!=null){
                MediaPlayer voice=(MediaPlayer)field(app.playback,"player"),rain=(MediaPlayer)field(app.playback,"ambience");
                if(voice!=null&&rain!=null&&Boolean.TRUE.equals(field(app.playback,"prepared"))&&Boolean.TRUE.equals(field(app.playback,"ambienceReady"))&&voice.isPlaying()&&rain.isPlaying())return;
                assertNotEquals("error",field(app.playback,"status"));
            }
            Thread.sleep(100);
        }
        fail("The voice and background did not play together");
    }
    @Test public void optionalVoiceAndRainPlayPauseResumeAndStopTogether()throws Exception{
        ui.js("RatitoAndroidPlayer.start(PHRASE_DATA.entries.slice(0,3),{speed:'natural'},{repetitions:3,loop:true,gap:2,transition:3,context:'daily'})");
        awaitAudio();assertEquals("carlfm",field(app,"voiceKey"));
        assertTrue(((Long)field(app.playback,"sleepDeadline"))>System.currentTimeMillis());
        MediaPlayer rain=(MediaPlayer)field(app.playback,"ambience");assertTrue(rain.isLooping());
        command("pause");assertFalse(rain.isPlaying());assertFalse(((MediaPlayer)field(app.playback,"player")).isPlaying());
        command("resume");awaitAudio();
        ui.scenario.recreate();ui.scenario.onActivity(a->ui.activity=a);
        ui.awaitJs("window.RatitoAndroidPlayer?.status==='playing'",20);awaitAudio();
        // Expire the same timer callback used by the service without waiting 15 minutes.
        Runnable timer=(Runnable)field(app.playback,"sleepTimer");
        InstrumentationRegistry.getInstrumentation().runOnMainSync(timer);
        ui.awaitJs("RatitoAndroidPlayer.status==='idle'",10);
        if(app.playback!=null){assertNull(field(app.playback,"ambience"));assertNull(field(app.playback,"player"));}
    }
}
