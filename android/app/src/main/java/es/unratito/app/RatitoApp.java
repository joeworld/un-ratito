package es.unratito.app;

import android.app.Application;
import android.os.Handler;
import android.os.Looper;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.chaquo.python.Python;
import com.chaquo.python.PyObject;
import com.chaquo.python.android.AndroidPlatform;
import com.k2fsa.sherpa.onnx.*;
import org.json.*;
import java.io.*;
import java.nio.file.*;
import java.security.KeyStore;
import java.util.concurrent.*;
import java.util.function.Consumer;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;

public class RatitoApp extends Application {
    public final Handler main = new Handler(Looper.getMainLooper());
    public final ExecutorService workers = new ThreadPoolExecutor(2,2,0,TimeUnit.SECONDS,new ArrayBlockingQueue<>(12));
    public final ExecutorService speech = Executors.newSingleThreadExecutor();
    public final ExecutorService storage = Executors.newSingleThreadExecutor();
    public volatile Consumer<String> receiver;
    private PyObject backend;
    private OfflineTts voice;
    private String voiceKey="";
    private org.vosk.Model recognitionModel;
    public synchronized org.vosk.Model recognitionModel() throws IOException {
        if(recognitionModel==null)recognitionModel=new org.vosk.Model(new File(models(),"vosk-model-small-es-0.42").toString());
        return recognitionModel;
    }
    private File models;
    public volatile AudioService playback;
    public static final String ORIGIN = "https://appassets.androidplatform.net";

    @Override public void onCreate() { super.onCreate(); }
    public synchronized PyObject backend() {
        if(backend==null){
            if(!Python.isStarted()) Python.start(new AndroidPlatform(this));
            backend=Python.getInstance().getModule("android_bridge").get("Backend").call(getFilesDir().getAbsolutePath(),this);
        }
        return backend;
    }
    public void emit(JSONObject value){emit(value.toString());}
    public void emit(String value){main.post(()->{if(receiver!=null)receiver.accept(value);});}
    public void request(String raw){
        ExecutorService executor=Json.parse(raw).optString("type").equals("state")?storage:workers;
        try { executor.execute(()->{
            try {emit(backend().callAttr("handle",raw).toString());}
            catch(Exception error){
                try { JSONObject input=new JSONObject(raw);
                    if(input.optString("type").equals("shadowing"))emit(new JSONObject().put("type","shadowing").put("request",input.optString("request")).put("error","No se ha podido completar. Inténtalo de nuevo."));
                    else if(input.optString("type").equals("state"))emit(new JSONObject().put("type","saved").put("success",false));
                }catch(JSONException ignored){}
            }
        }); } catch(RejectedExecutionException ignored) {
            try {JSONObject input=new JSONObject(raw);emit(new JSONObject().put("type","shadowing").put("request",input.optString("request")).put("error","Hay varias tareas en curso. Espera un momento."));}catch(JSONException ignored2){}
        }
    }
    public synchronized File models() throws IOException {
        if(models==null){
            File destination=new File(getNoBackupFilesDir(),"voices-1");
            if(!new File(destination,".ready").exists()){
                copyAssets("models",destination);
                new File(destination,".ready").createNewFile();
            }
            models=destination;
        }
        return models;
    }
    private void copyAssets(String source,File destination) throws IOException {
        String[] children=getAssets().list(source);
        if(children!=null&&children.length>0){
            if(!destination.isDirectory()&&!destination.mkdirs())throw new IOException("Storage");
            for(String child:children)copyAssets(source+"/"+child,new File(destination,child));
        }else try(InputStream in=getAssets().open(source);OutputStream out=new FileOutputStream(destination)){byte[] buffer=new byte[65536];int n;while((n=in.read(buffer))!=-1)out.write(buffer,0,n);}
    }
    public synchronized void synthesize(String text,boolean slow,String filename,boolean narrative) throws Exception { synthesize(text,slow,filename,narrative,"davefx"); }
    public synchronized void synthesize(String text,boolean slow,String filename,boolean narrative,String selected) throws Exception {
        if(!selected.equals("davefx")&&!selected.equals("carlfm"))throw new IOException("Voice");
        if(voice==null||!voiceKey.equals(selected)){
            if(voice!=null){voice.release();voice=null;}
            File dir=new File(models(),"vits-piper-es_ES-davefx-medium");
            OfflineTtsVitsModelConfig vits=new OfflineTtsVitsModelConfig();
            File optional=new File(getFilesDir(),"shadowing/listening/carlfm");
            vits.setModel(new File(selected.equals("davefx")?dir:optional,selected.equals("davefx")?"es_ES-davefx-medium.onnx":"android.onnx").toString());
            vits.setTokens(new File(selected.equals("davefx")?dir:optional,"tokens.txt").toString());
            vits.setDataDir(new File(dir,"espeak-ng-data").toString());
            OfflineTtsModelConfig model=new OfflineTtsModelConfig();model.setVits(vits);model.setNumThreads(2);
            OfflineTtsConfig config=new OfflineTtsConfig();config.setModel(model);config.setMaxNumSentences(10);config.setSilenceScale(0.2f);
            voice=new OfflineTts(null,config);voiceKey=selected;
        }
        if(!voice.generate(text,0,slow?0.74f:1f).save(filename))throw new IOException("Audio");
    }
    private javax.crypto.SecretKey secretKey() throws Exception {
        KeyStore store=KeyStore.getInstance("AndroidKeyStore");store.load(null);
        if(!store.containsAlias("un-ratito-anthropic")){
            KeyGenerator generator=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
            generator.init(new KeyGenParameterSpec.Builder("un-ratito-anthropic",KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());generator.generateKey();
        }
        return (javax.crypto.SecretKey)store.getKey("un-ratito-anthropic",null);
    }
    public synchronized String readSecret() throws Exception {
        String stored=getSharedPreferences("private",MODE_PRIVATE).getString("anthropic","");if(stored.isEmpty())return "";
        String[] fields=stored.split(":");Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE,secretKey(),new GCMParameterSpec(128,Base64.decode(fields[0],Base64.NO_WRAP)));
        return new String(cipher.doFinal(Base64.decode(fields[1],Base64.NO_WRAP)),java.nio.charset.StandardCharsets.UTF_8);
    }
    public synchronized void writeSecret(String value) throws Exception {
        String stored="";
        if(!value.isEmpty()){
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.ENCRYPT_MODE,secretKey());
            stored=Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP)+":"+Base64.encodeToString(cipher.doFinal(value.getBytes(java.nio.charset.StandardCharsets.UTF_8)),Base64.NO_WRAP);
        }
        if(!getSharedPreferences("private",MODE_PRIVATE).edit().putString("anthropic",stored).commit())throw new IOException("Storage");
    }
    public boolean openSource(String value) {
        android.net.Uri uri=android.net.Uri.parse(value);
        if(!"https".equals(uri.getScheme())||uri.getHost()==null)return false;
        try{startActivity(new android.content.Intent(android.content.Intent.ACTION_VIEW,uri).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK));return true;}
        catch(android.content.ActivityNotFoundException error){return false;}
    }
    public File audioPath(String url) throws IOException {
        if(!url.startsWith(ORIGIN+"/audio/"))throw new IOException("Invalid source");
        File root=new File(getFilesDir(),"shadowing/audio").getCanonicalFile();
        File file=new File(root,url.substring((ORIGIN+"/audio/").length())).getCanonicalFile();
        if(!file.toPath().startsWith(root.toPath())||!file.getName().matches("[a-f0-9]{64}\\.wav"))throw new IOException("Invalid audio");
        return file;
    }
}
