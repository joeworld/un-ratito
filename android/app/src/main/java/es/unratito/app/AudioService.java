package es.unratito.app;

import android.app.*;
import android.content.*;
import android.content.res.AssetFileDescriptor;
import android.media.*;
import android.media.session.*;
import android.os.*;
import org.json.*;
import java.io.*;
import java.util.ArrayDeque;
import java.util.concurrent.RejectedExecutionException;

/** Playback belongs to Android, so locking the phone never depends on JS timers. */
public class AudioService extends Service {
    private static final ArrayDeque<JSONObject> pending=new ArrayDeque<>();
    private final Handler handler=new Handler(Looper.getMainLooper());
    private RatitoApp app;
    private MediaPlayer player,ambience;
    private String ambienceKey="";
    private boolean ambienceReady;
    private long sleepDeadline;
    private final Runnable sleepTimer=()->{if(active()){stop();app.emit(Json.object("type","listening-finished"));}};
    private MediaSession session;
    private AudioManager manager;
    private AudioFocusRequest focus;
    private PowerManager.WakeLock wake;
    private JSONArray items=new JSONArray();
    private JSONObject settings=new JSONObject(),program=new JSONObject();
    private int index,repetition=1,cycle=1,serial;
    private String status="idle",phase="phrase",error="",queueId="";
    private boolean loading,prepared,hasFocus,resumeAfterFocusLoss,stopping;
    private AudioCheckpoint checkpoint;
    private long gapRemaining;
    private double offset;
    private final Runnable shutdown=this::stopIfIdle;
    private final Runnable tick=new Runnable(){public void run(){if(!status.equals("idle")){emit(false);progress(false);handler.postDelayed(this,5000);}}};
    private final BroadcastReceiver noisy=new BroadcastReceiver(){public void onReceive(Context c,Intent i){pause();}};

    public static void dispatch(Context context,JSONObject message){
        RatitoApp app=(RatitoApp)context.getApplicationContext();
        String action=message.optString("action");
        if(app.playback!=null){
            if(!app.playback.stopping){app.playback.command(message);return;}
            // stopSelf has been requested, but onDestroy has not run yet.
            // Keep a new start for the replacement service, not the dying one.
            if(action.equals("start"))pending.add(message);
            else if(action.equals("stop"))pending.clear();
            return;
        }
        if(!action.equals("start")){if(action.equals("stop"))pending.clear();return;}
        pending.add(message);context.startForegroundService(new Intent(context,AudioService.class));
    }
    @Override public void onCreate(){
        super.onCreate();app=(RatitoApp)getApplication();app.playback=this;checkpoint=new AudioCheckpoint(this,app.storage);
        manager=(AudioManager)getSystemService(AUDIO_SERVICE);
        AudioAttributes attributes=new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build();
        focus=new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN).setAudioAttributes(attributes).setWillPauseWhenDucked(true).setOnAudioFocusChangeListener(this::audioFocusChanged,handler).build();
        wake=((PowerManager)getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"unratito:audio");wake.setReferenceCounted(false);
        session=new MediaSession(this,"Un Ratito");session.setCallback(new MediaSession.Callback(){
            @Override public void onPlay(){resume();} @Override public void onPause(){pause();}
            @Override public void onStop(){stop();} @Override public void onSkipToNext(){next();}
            @Override public void onSkipToPrevious(){seek((index-1+items.length())%Math.max(1,items.length()),status.equals("playing"));}
        });
        session.setActive(true);
        NotificationManager notifications=(NotificationManager)getSystemService(NOTIFICATION_SERVICE);
        notifications.createNotificationChannel(new NotificationChannel("listening","Escuchar español",NotificationManager.IMPORTANCE_LOW));
        IntentFilter filter=new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        if(Build.VERSION.SDK_INT>=33)registerReceiver(noisy,filter,RECEIVER_NOT_EXPORTED);else registerReceiver(noisy,filter);
        startForeground(71,notification());
    }
    @Override public int onStartCommand(Intent intent,int flags,int startId){
        if(!pending.isEmpty()){
            while(!pending.isEmpty())command(pending.removeFirst());
        }else if(!active()){
            // Android can recreate a reclaimed service without recreating the WebView.
            final int token=serial;
            checkpoint.read(saved->handler.post(()->{
                if(token!=serial||active())return;
                if(saved==null){stop();return;}
                restore(saved);
                if(intent!=null&&intent.getAction()!=null)command(Json.object("action",intent.getAction()));
            }));
        }else if(intent!=null&&intent.getAction()!=null)command(Json.object("action",intent.getAction()));
        return START_STICKY;
    }
    @Override public IBinder onBind(Intent intent){return null;}
    private int repetitions(){return Math.max(1,Math.min(5,program.optInt("repetitions",3)));}
    private JSONObject entry(){JSONObject e=items.optJSONObject(index);return e==null?new JSONObject():e;}
    private boolean active(){return !status.equals("idle");}
    public void command(JSONObject message){
        switch(message.optString("action")){
            case "start":
                handler.removeCallbacks(shutdown);resumeAfterFocusLoss=false;
                progress(false);releasePlayer();releaseAmbience();if(wake.isHeld())wake.release();queueId=message.optString("queueId");items=message.optJSONArray("items");if(items==null||items.length()==0||items.length()>20000){stop();return;}
                settings=Json.child(message,"settings");program=Json.child(message,"program");index=Math.max(0,Math.min(items.length()-1,program.optInt("index",0)));repetition=1;cycle=1;phase="phrase";
                offset=Math.max(0,Math.min(300,program.optDouble("offset",0)));status=program.optBoolean("autoplay",true)?"playing":"paused";
                if(status.equals("playing")&&!gainFocus()){status="paused";}else if(status.equals("paused"))abandonFocus();
                if(status.equals("playing"))resetSleep();else{sleepDeadline=0;handler.removeCallbacks(sleepTimer);}checkpoint.queue(queueId,items,settings,program);
                handler.removeCallbacks(tick);handler.postDelayed(tick,5000);load();break;
            case "mix":
                JSONObject previous=Json.child(program,"listening"),next=Json.child(message,"listening");
                try{program.put("listening",next);}catch(JSONException ignored){}
                if(previous.optInt("sleepMinutes")!=next.optInt("sleepMinutes"))resetSleep();
                checkpoint.queue(queueId,items,settings,program);
                if(!previous.optString("voice","davefx").equals(next.optString("voice","davefx"))&&active()){offset=0;load();}
                syncAmbience();volumes();break;
            case "configure":settings=Json.child(message,"settings");checkpoint.queue(queueId,items,settings,program);speed();break;
            case "program":program=Json.child(message,"program");try{program.put("sleepDeadline",sleepDeadline);}catch(JSONException ignored){}repetition=Math.min(repetition,repetitions());checkpoint.queue(queueId,items,settings,program);emit(false);break;
            case "pause":pause();break;case "resume":resume();break;case "stop":stop();break;
            case "next":next();break;case "previous":seek((index-1+items.length())%Math.max(1,items.length()),status.equals("playing"));break;
            case "seek":seek(message.optInt("index",0),message.optBoolean("autoplay",true));break;
            case "attach":emit(true);break;
        }
    }
    private void restore(JSONObject saved){
        items=saved.optJSONArray("items");queueId=saved.optString("queueId");settings=Json.child(saved,"settings");program=Json.child(saved,"program");
        sleepDeadline=program.optLong("sleepDeadline",0);scheduleSleep();
        JSONObject position=Json.child(saved,"position");index=Math.max(0,Math.min(items.length()-1,position.optInt("index")));
        repetition=Math.max(1,Math.min(repetitions(),position.optInt("repetition",1)));cycle=Math.max(1,position.optInt("cycle",1));
        phase=position.optString("phase","phrase");offset=Math.max(0,position.optDouble("offset",0));gapRemaining=position.optLong("gapRemaining",0);
        status=gainFocus()?"playing":"paused";
        handler.removeCallbacks(tick);handler.postDelayed(tick,5000);load(true);emit(true);
    }
    // A brief interruption (navigation, a call) may resume; a manual pause never does.
    void audioFocusChanged(int change){
        if(change==AudioManager.AUDIOFOCUS_GAIN){
            hasFocus=true;
            if(resumeAfterFocusLoss){resumeAfterFocusLoss=false;resume();}
        }else if(change==AudioManager.AUDIOFOCUS_LOSS_TRANSIENT||change==AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK){
            boolean wasPlaying=status.equals("playing")||resumeAfterFocusLoss;
            hasFocus=false;pause(false);resumeAfterFocusLoss=wasPlaying;
        }else if(change==AudioManager.AUDIOFOCUS_LOSS){hasFocus=false;pause();}
    }
    private boolean gainFocus(){
        // Android 15+ requires a foreground service before requesting focus.
        startForeground(71,notification());
        if(!hasFocus)hasFocus=manager.requestAudioFocus(focus)==AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
        if(hasFocus&&!wake.isHeld())wake.acquire();return hasFocus;
    }
    private void abandonFocus(){resumeAfterFocusLoss=false;hasFocus=false;manager.abandonAudioFocusRequest(focus);if(wake.isHeld())wake.release();}
    private void releasePlayer(){
        serial++;loading=false;prepared=false;
        if(player!=null){player.setOnCompletionListener(null);player.release();player=null;}
    }
    private void load(){load(false);}
    private void load(boolean restoring){
        releasePlayer();error="";if(status.equals("idle"))return;
        if(phase.equals("gap")){
            if(!restoring)gapRemaining=(long)(gapSeconds()*1000);
            if(gapRemaining<=0){advance();return;}
        }
        final int token=serial;loading=true;emit(false);
        final boolean gap=phase.equals("gap");
        if(gap){prepare("audio/listening-pause.wav",token);return;}
        JSONObject selected=entry(),source=Json.child(program,"nativeSource");String speed=settings.optString("speed").equals("slow")?"slow":"natural";
        app.speech.execute(()->{
            try{
                String voice=Json.child(program,"listening").optString("voice","davefx");
                String uri=voice.equals("davefx")?Json.child(selected,"audio").optString(speed):"";
                if(uri.isEmpty())uri=app.backend().callAttr("resolve",Json.object("entry",selected,"source",source,"speed",speed,"voice",voice).toString()).toString();
                final String path=uri;handler.post(()->{if(token==serial&&active())prepare(path,token);});
            }catch(Exception e){handler.post(()->{if(token==serial)fail("No se pudo preparar el audio. Pulsa Reintentar.");});}
        });
    }
    private void prepare(String source,int token){
        try{
            player=new MediaPlayer();player.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
            player.setWakeMode(this,PowerManager.PARTIAL_WAKE_LOCK);
            if(source.startsWith(RatitoApp.ORIGIN+"/audio/"))player.setDataSource(app.audioPath(source).toString());
            else{
                String path=source.replaceFirst("^\\./","");
                // Catalog phrases and starter stories have separate bundled folders.
                if(!path.matches("(?:audio|story-audio)/[A-Za-z0-9_-]+\\.(?:ogg|wav)"))throw new IOException("Source");
                try(AssetFileDescriptor asset=getAssets().openFd("web/"+path)){player.setDataSource(asset.getFileDescriptor(),asset.getStartOffset(),asset.getLength());}
            }
            player.setOnPreparedListener(mp->{
                if(token!=serial)return;
                int target=phase.equals("gap")?Math.max(0,mp.getDuration()-(int)gapRemaining):(int)(offset*1000);
                if(target>0){mp.setOnSeekCompleteListener(ready->ready(ready,token));mp.seekTo(target);}
                else ready(mp,token);
            });
            player.setOnCompletionListener(mp->{if(token==serial&&status.equals("playing")){if(phase.equals("gap"))advance();else{phase="gap";load();}}});
            player.setOnErrorListener((mp,what,extra)->{if(token==serial)fail("No se pudo reproducir. Pulsa Reintentar.");return true;});
            player.prepareAsync();
        }catch(Exception e){fail("No se pudo abrir el audio. Pulsa Reintentar.");}
    }
    private void ready(MediaPlayer mp,int token){
        if(token!=serial)return;mp.setOnSeekCompleteListener(null);prepared=true;loading=false;offset=0;
        volumes();if(status.equals("playing")){speed();mp.start();}emit(false);
    }
    private void speed(){if(player!=null&&prepared){boolean playing=player.isPlaying();try{player.setPlaybackParams(new PlaybackParams().setSpeed(!phase.equals("gap")&&settings.optString("speed").equals("fast")?1.15f:1f).setPitch(1));if(!playing)player.pause();}catch(RuntimeException ignored){}}emit(false);}
    private double gapSeconds(){
        boolean last=repetition==repetitions();String key=last?"transition":"gap";
        double seconds=program.has(key)&&!program.isNull(key)?program.optDouble(key,0):settings.optDouble(last?"transition":"pause",last?5:2);
        seconds=Math.max(0,Math.min(30,seconds));double custom=entry().optDouble("pauseAfter",0);
        if(last&&custom>=.2&&custom<=30){String policy=program.optString("pausePolicy");if(policy.equals("exact"))seconds=custom;else if(policy.equals("minimum"))seconds=Math.max(seconds,custom);}
        return seconds;
    }
    private void advance(){
        phase="phrase";offset=0;
        if(repetition<repetitions())repetition++;
        else{repetition=1;if(index==items.length()-1&&!program.optBoolean("loop",true)){finish();return;}index++;if(index==items.length()){index=0;cycle++;}}
        progress(false);load();
    }
    private double position(){return phase.equals("phrase")&&player!=null&&prepared?player.getCurrentPosition()/1000.0:offset;}
    private void pause(){pause(true);}
    private void pause(boolean userInitiated){
        if(userInitiated)abandonFocus();
        if(!status.equals("playing"))return;
        status="paused";
        if(player!=null&&prepared)player.pause();if(wake.isHeld())wake.release();progress(false);emit(false);
    }
    private void resume(){
        if(!active()||status.equals("playing"))return;
        resumeAfterFocusLoss=false;
        if(!gainFocus()){emit(false);return;}
        if(status.equals("ended")){seek(0,true);return;}
        boolean retry=status.equals("error");status="playing";if(sleepDeadline==0)resetSleep();
        if(retry)load();else if(prepared&&player!=null)player.start();emit(false);
    }
    private void seek(int target,boolean autoplay){
        if(items.length()==0)return;resumeAfterFocusLoss=false;if(!autoplay)abandonFocus();progress(false);index=Math.max(0,Math.min(items.length()-1,target));repetition=1;phase="phrase";offset=0;status=autoplay&&gainFocus()?"playing":"paused";load();
    }
    private void next(){
        if(!active())return;if(index==items.length()-1&&!program.optBoolean("loop",true)){finish();return;}
        int target=(index+1)%items.length();if(target==0)cycle++;seek(target,status.equals("playing"));
    }
    private void resetSleep(){
        int minutes=Json.child(program,"listening").optInt("sleepMinutes",0);
        if(minutes!=15&&minutes!=30&&minutes!=60&&minutes!=90&&minutes!=120)minutes=0;
        sleepDeadline=minutes==0?0:System.currentTimeMillis()+minutes*60000L;
        try{program.put("sleepDeadline",sleepDeadline);}catch(JSONException ignored){}scheduleSleep();
    }
    private void scheduleSleep(){handler.removeCallbacks(sleepTimer);if(sleepDeadline>0)handler.postDelayed(sleepTimer,Math.max(1,sleepDeadline-System.currentTimeMillis()));}
    private float volume(String key,int fallback){return Math.max(0,Math.min(100,Json.child(program,"listening").optInt(key,fallback)))/100f;}
    private void volumes(){
        if(player!=null){float v=volume("voiceVolume",100);player.setVolume(v,v);}
        if(ambience!=null){float v=volume("ambienceVolume",45);ambience.setVolume(v,v);}
    }
    private void releaseAmbience(){if(ambience!=null){ambience.release();ambience=null;}ambienceKey="";ambienceReady=false;}
    private void syncAmbience(){
        String key=Json.child(program,"listening").optString("ambience","none");
        if(!key.matches("rain|drizzle|storm|hail")||status.equals("idle")||status.equals("ended")||status.equals("error")){releaseAmbience();return;}
        if(status.equals("paused")){if(ambience!=null&&ambienceReady&&ambience.isPlaying())ambience.pause();return;}
        if(ambience!=null&&ambienceKey.equals(key)){volumes();if(ambienceReady&&!ambience.isPlaying())ambience.start();return;}
        releaseAmbience();ambienceKey=key;
        try{
            File file=new File(getFilesDir(),"shadowing/listening/"+key+"/"+key+".wav");
            if(!file.isFile())return;
            MediaPlayer background=new MediaPlayer();ambience=background;
            background.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build());
            background.setWakeMode(this,PowerManager.PARTIAL_WAKE_LOCK);background.setDataSource(file.toString());background.setLooping(true);
            background.setOnPreparedListener(mp->{if(mp!=ambience)return;ambienceReady=true;volumes();if(status.equals("playing"))mp.start();});
            background.setOnErrorListener((mp,what,extra)->{if(mp==ambience)releaseAmbience();return true;});background.prepareAsync();
        }catch(Exception error){releaseAmbience();}
    }
    private void finish(){progress(true);releasePlayer();status="ended";abandonFocus();emit(false);}
    private void stop(){handler.removeCallbacks(sleepTimer);sleepDeadline=0;abandonFocus();progress(false);releasePlayer();status="idle";index=0;repetition=1;phase="phrase";error="";offset=0;emit(false);handler.postDelayed(shutdown,500);}
    void stopIfIdle(){
        if(!status.equals("idle")||stopping)return;
        // Removing a media notification can send a delayed onStop from System UI.
        // Keep it during a quick queue switch, and disconnect the old session
        // before removal so that callback cannot stop a replacement queue.
        stopping=true;session.setCallback(null);session.setActive(false);
        stopForeground(STOP_FOREGROUND_REMOVE);stopSelf();
    }
    private void fail(String message){releasePlayer();status="error";error=message;abandonFocus();emit(false);}
    private void progress(boolean complete){
        String id=Json.child(program,"nativeSource").optString("id");if(id.isEmpty()||!active())return;
        int segment=entry().optInt("id",0);double time=position();boolean finished=complete||status.equals("ended");
        try{app.storage.execute(()->{try{app.backend().callAttr("progress",id,segment,time,finished);}catch(Exception ignored){}});}catch(RejectedExecutionException ignored){}
    }
    private void emit(boolean attach){
        syncAmbience();
        long remaining=phase.equals("gap")&&prepared&&player!=null?Math.max(0,player.getDuration()-player.getCurrentPosition()):gapRemaining;
        checkpoint.position(queueId,status.equals("playing"),Json.object("index",index,"repetition",repetition,"cycle",cycle,"phase",phase,"offset",position(),"gapRemaining",remaining));
        JSONObject result=Json.object("type","android-audio","queueId",queueId,"attached",attach,"status",status,"phase",phase,"index",index,"repetition",repetition,"repetitions",repetitions(),"cycle",cycle,"entry",entry(),"total",items.length(),"loading",loading,"error",error,"offset",position(),"context",program.optString("context","daily"));
        if(attach)try{result.put("items",items).put("program",program).put("settings",settings);}catch(JSONException ignored){}
        app.emit(result);
        int state=status.equals("playing")?PlaybackState.STATE_PLAYING:status.equals("idle")?PlaybackState.STATE_STOPPED:PlaybackState.STATE_PAUSED;
        session.setPlaybackState(new PlaybackState.Builder().setActions(PlaybackState.ACTION_PLAY|PlaybackState.ACTION_PAUSE|PlaybackState.ACTION_STOP|PlaybackState.ACTION_SKIP_TO_NEXT|PlaybackState.ACTION_SKIP_TO_PREVIOUS).setState(state,(long)(position()*1000),1f).build());
        session.setMetadata(new MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE,(program.optBoolean("hideText",false)?"Solo audio":entry().optString("phrase","Un Ratito"))).putString(MediaMetadata.METADATA_KEY_ARTIST,program.optString("title","Español a tu ritmo")).build());
        if(active())((NotificationManager)getSystemService(NOTIFICATION_SERVICE)).notify(71,notification());
    }
    private PendingIntent action(String value){return PendingIntent.getService(this,value.hashCode(),new Intent(this,AudioService.class).setAction(value),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);}
    private Notification notification(){
        boolean playing=status.equals("playing");
        PendingIntent open=PendingIntent.getActivity(this,0,new Intent(this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(this,"listening").setSmallIcon(R.drawable.ic_ratito).setContentTitle((program.optBoolean("hideText",false)?"Solo audio":entry().optString("phrase","Un Ratito"))).setContentText(loading?"Preparando el audio…":program.optString("title","Español a tu ritmo")).setContentIntent(open).setOnlyAlertOnce(true).setOngoing(playing)
            .addAction(new Notification.Action.Builder(android.R.drawable.ic_media_previous,"Anterior",action("previous")).build())
            .addAction(new Notification.Action.Builder(playing?android.R.drawable.ic_media_pause:android.R.drawable.ic_media_play,playing?"Pausar":"Reanudar",action(playing?"pause":"resume")).build())
            .addAction(new Notification.Action.Builder(android.R.drawable.ic_media_next,"Siguiente",action("next")).build())
            .addAction(new Notification.Action.Builder(android.R.drawable.ic_menu_close_clear_cancel,"Detener",action("stop")).build())
            .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0,1,2)).setDeleteIntent(action("stop")).build();
    }
    @Override public void onDestroy(){
        stopping=true;handler.removeCallbacksAndMessages(null);releasePlayer();releaseAmbience();
        if(wake.isHeld())wake.release();manager.abandonAudioFocusRequest(focus);session.release();unregisterReceiver(noisy);
        if(app.playback==this)app.playback=null;super.onDestroy();
        if(!pending.isEmpty())startForegroundService(new Intent(this,AudioService.class));
    }
}
