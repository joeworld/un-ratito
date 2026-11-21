package es.unratito.app;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.File;
import org.json.JSONObject;
/** Older images ship an obsolete WebView, so test native compatibility separately. */
@RunWith(AndroidJUnit4.class)
public class NativeCompatibilityTest {
    @Test public void offlineBackendVoiceRecognitionAndKeystore()throws Exception {
        RatitoApp app=(RatitoApp)InstrumentationRegistry.getInstrumentation().getTargetContext().getApplicationContext();
        JSONObject ready=Json.parse(app.backend().callAttr("handle","{\"type\":\"initialize\"}").toString());
        assertEquals(5,ready.getJSONObject("state").getInt("dailyCount"));
        File audio=new File(app.getCacheDir(),"test.wav");app.synthesize("Vamos a tomar un café.",false,audio.toString(),true);assertTrue(audio.length()>10000);audio.delete();
        try(org.vosk.Model model=new org.vosk.Model(new File(app.models(),"vosk-model-small-es-0.42").toString());org.vosk.Recognizer recognizer=new org.vosk.Recognizer(model,16000)){assertNotNull(recognizer.getFinalResult());}
        app.writeSecret("native-compatibility-test");assertEquals("native-compatibility-test",app.readSecret());app.writeSecret("");
    }
}
