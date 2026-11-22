package es.unratito.app;

import android.media.*;
import org.json.*;
import org.vosk.Model;
import org.vosk.Recognizer;
import java.io.*;
import java.util.concurrent.atomic.AtomicBoolean;

final class OralPractice {
    private final MainActivity activity;
    private final RatitoApp app;
    private volatile Session current;
    private Model model;
    private static final class Session {
        final JSONObject input; final AtomicBoolean stop=new AtomicBoolean(),cancel=new AtomicBoolean();
        Session(JSONObject input){this.input=input;}
    }
    OralPractice(MainActivity activity,RatitoApp app){this.activity=activity;this.app=app;}
    void start(JSONObject input){
        cancel();Session session=new Session(input);current=session;
        app.speech.execute(()->run(session));
    }
    private void emit(Session session,String stage,Object... extras){
        if(current!=session||session.cancel.get())return;
        JSONObject value=Json.object("type","recording","request",session.input.optString("request"),"id",session.input.opt("id"),"stage",stage);
        try{for(int i=0;i<extras.length;i+=2)value.put((String)extras[i],extras[i+1]);}catch(JSONException ignored){}
        app.emit(value);
    }
    private void run(Session session){
        AudioRecord recorder=null;
        try{
            if(model==null)model=app.recognitionModel();
            if(session.cancel.get())return;
            int buffer=Math.max(8192,AudioRecord.getMinBufferSize(16000,AudioFormat.CHANNEL_IN_MONO,AudioFormat.ENCODING_PCM_16BIT));
            recorder=new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION,16000,AudioFormat.CHANNEL_IN_MONO,AudioFormat.ENCODING_PCM_16BIT,buffer);
            if(recorder.getState()!=AudioRecord.STATE_INITIALIZED)throw new IOException("Mic");
            ByteArrayOutputStream pcm=new ByteArrayOutputStream();byte[] chunk=new byte[3200];StringBuilder transcript=new StringBuilder();
            try(Recognizer recognizer=new Recognizer(model,16000)){
                recorder.startRecording();emit(session,"recording");
                while(!session.stop.get()&&!session.cancel.get()&&pcm.size()<960000){
                    int n=recorder.read(chunk,0,chunk.length);if(n<=0)throw new IOException("Mic read");
                    pcm.write(chunk,0,n);if(recognizer.acceptWaveForm(chunk,n))transcript.append(Json.parse(recognizer.getResult()).optString("text")).append(' ');
                }
                recorder.stop();if(session.cancel.get())return;
                emit(session,"analysing");transcript.append(Json.parse(recognizer.getFinalResult()).optString("text"));
                JSONObject result=Json.parse(app.backend().callAttr("comparison",session.input.optString("phrase"),transcript.toString().trim(),pcm.toByteArray()).toString());
                emit(session,"result","transcript",result.opt("transcript"),"comparison",result.opt("comparison"),"duration",result.opt("duration"),"recording",result.opt("recording"));
            }
        }catch(Exception e){emit(session,"error","message","No se ha podido escuchar la grabación. Comprueba el micrófono y vuelve a intentarlo.");}
        finally{if(recorder!=null)recorder.release();if(current==session)current=null;}
    }
    void stop(String request,boolean cancel){Session session=current;if(session!=null&&session.input.optString("request").equals(request)){session.stop.set(true);session.cancel.set(cancel);}}
    void cancelOnBackground(){Session session=current;if(session!=null)emit(session,"error","message","La grabación se ha detenido al salir. Puedes volver a intentarlo.");cancel();}
    void cancel(){Session session=current;if(session!=null){session.cancel.set(true);session.stop.set(true);}current=null;}
}
