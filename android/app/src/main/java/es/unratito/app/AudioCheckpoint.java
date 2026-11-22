package es.unratito.app;

import android.content.Context;
import android.provider.Settings;
import android.util.AtomicFile;
import org.json.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.function.Consumer;

/** Private recovery point for a running service, never an instruction to autoplay at app launch. */
final class AudioCheckpoint {
    private final AtomicFile queue,position;
    private final ExecutorService disk;
    private final int boot;
    AudioCheckpoint(Context context,ExecutorService disk){
        this.disk=disk;
        queue=new AtomicFile(new File(context.getNoBackupFilesDir(),"listening-queue.json"));
        position=new AtomicFile(new File(context.getNoBackupFilesDir(),"listening-position.json"));
        boot=Settings.Global.getInt(context.getContentResolver(),Settings.Global.BOOT_COUNT,-1);
    }
    void queue(String id,JSONArray items,JSONObject settings,JSONObject program){
        String value=Json.object("queueId",id,"items",items,"settings",settings,"program",program).toString();
        disk.execute(()->write(queue,value));
    }
    void position(String id,boolean playing,JSONObject state){
        String value=Json.object("queueId",id,"playing",playing,"position",state,"boot",boot,"saved",System.currentTimeMillis()).toString();
        disk.execute(()->write(position,value));
    }
    void read(Consumer<JSONObject> callback){
        disk.execute(()->{
            JSONObject result=null;
            try{
                JSONObject state=new JSONObject(new String(position.readFully(),StandardCharsets.UTF_8));
                long age=System.currentTimeMillis()-state.optLong("saved");
                if(state.optBoolean("playing")&&state.optInt("boot",-2)==boot&&age>=0&&age<24*60*60*1000L){
                    JSONObject saved=new JSONObject(new String(queue.readFully(),StandardCharsets.UTF_8));
                    JSONArray items=saved.optJSONArray("items");
                    if(items!=null&&items.length()>0&&items.length()<=20000&&saved.optString("queueId").equals(state.optString("queueId")))
                        result=saved.put("position",state.getJSONObject("position"));
                }
            }catch(IOException|JSONException ignored){}
            callback.accept(result);
        });
    }
    private static void write(AtomicFile file,String text){
        FileOutputStream out=null;
        try{out=file.startWrite();out.write(text.getBytes(StandardCharsets.UTF_8));file.finishWrite(out);}
        catch(IOException e){if(out!=null)file.failWrite(out);}
    }
}
