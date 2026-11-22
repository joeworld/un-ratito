package es.unratito.app;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.*;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.webkit.*;
import java.io.*;
import java.util.Set;
import java.util.function.Consumer;
import org.json.*;

public class MainActivity extends ComponentActivity {
    WebView web;
    RatitoApp app;
    private Consumer<String> receiver;
    private ValueCallback<Uri[]> chooser;
    private JSONObject pendingRecord;
    private OralPractice oral;
    private boolean destroyed;

    @Override public void onCreate(Bundle state){
        super.onCreate(state);app=(RatitoApp)getApplication();
        FrameLayout root=new FrameLayout(this);root.setBackgroundColor(0xfffaf6d9);setContentView(root);
        root.setOnApplyWindowInsetsListener((v,insets)->{
            if(Build.VERSION.SDK_INT>=30){android.graphics.Insets edges=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());v.setPadding(edges.left,edges.top,edges.right,edges.bottom);}
            else v.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
            return insets;
        });
        web=new WebView(this);root.addView(web,new FrameLayout.LayoutParams(-1,-1));
        WebSettings settings=web.getSettings();settings.setJavaScriptEnabled(true);settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);settings.setAllowContentAccess(true);settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(false);settings.setSupportMultipleWindows(false);
        if(BuildConfig.DEBUG)WebView.setWebContentsDebuggingEnabled(true);
        WebViewAssetLoader loader=new WebViewAssetLoader.Builder().addPathHandler("/assets/",new WebViewAssetLoader.AssetsPathHandler(this)).addPathHandler("/audio/",path->{
            try{return new WebResourceResponse("audio/wav",null,new FileInputStream(app.audioPath(RatitoApp.ORIGIN+"/audio/"+path)));}
            catch(IOException e){return new WebResourceResponse("text/plain","UTF-8",404,"Not found",java.util.Map.of(),new ByteArrayInputStream(new byte[0]));}
        }).build();
        web.setWebViewClient(new WebViewClient(){
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request){
                WebResourceResponse local=loader.shouldInterceptRequest(request.getUrl());
                if(local!=null)return local;
                return new WebResourceResponse("text/plain","UTF-8",403,"Unavailable",java.util.Map.of(),new ByteArrayInputStream(new byte[0]));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){
                if(!request.isForMainFrame())return true;
                Uri uri=request.getUrl();
                if(uri.toString().startsWith(RatitoApp.ORIGIN+"/assets/web/index.html"))return false;
                if(request.hasGesture()&&"https".equals(uri.getScheme()))try{startActivity(new Intent(Intent.ACTION_VIEW,uri));}catch(ActivityNotFoundException ignored){}
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> callback,FileChooserParams params){
                if(chooser!=null)chooser.onReceiveValue(null);chooser=callback;
                Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                intent.putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"application/pdf","application/vnd.openxmlformats-officedocument.wordprocessingml.document"});
                try{startActivityForResult(intent,44);}catch(ActivityNotFoundException e){chooser.onReceiveValue(null);chooser=null;}
                return true;
            }
            @Override public void onPermissionRequest(PermissionRequest request){request.deny();}
        });
        if(!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)){
            TextView message=new TextView(this);message.setPadding(32,48,32,32);message.setText("Actualiza Android System WebView desde Google Play para abrir Un Ratito.");root.removeAllViews();root.addView(message);return;
        }
        WebViewCompat.addWebMessageListener(web,"RatitoAndroid",Set.of(RatitoApp.ORIGIN),(view,message,origin,mainFrame,reply)->{
            if(!mainFrame||!RatitoApp.ORIGIN.equals(origin.toString()))return;
            String raw=message.getData();if(raw==null||raw.length()>16*1024*1024)return;
            try{handle(Json.parse(raw));}catch(RuntimeException ignored){}
        });
        receiver=value->{if(!destroyed)web.evaluateJavascript("window.RatitoDesktop?.receive("+value+")",null);};app.receiver=receiver;
        oral=new OralPractice(this,app);
        web.loadUrl(RatitoApp.ORIGIN+"/assets/web/index.html?platform=android");
        getOnBackPressedDispatcher().addCallback(this,new OnBackPressedCallback(true){@Override public void handleOnBackPressed(){
            web.evaluateJavascript("(()=>{const ds=[...document.querySelectorAll('dialog[open]')];if(ds.length){ds.at(-1).close();return true;}return false;})()",value->{if(!"true".equals(value))moveTaskToBack(true);});
        }});
    }
    private void handle(JSONObject message){
        if(!message.optString("bridge").equals("un-ratito"))return;
        switch(message.optString("type")){
            case "audio":
                if(Build.VERSION.SDK_INT>=33&&message.optString("action").equals("start")&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED&&!getPreferences(0).getBoolean("notificationAsked",false)){
                    getPreferences(0).edit().putBoolean("notificationAsked",true).apply();requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},47);
                }
                AudioService.dispatch(this,message);break;
            case "battery-settings":
                try{startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+getPackageName())));}
                catch(ActivityNotFoundException e){Toast.makeText(this,"Abre los ajustes de Android y busca Un Ratito en Aplicaciones.",Toast.LENGTH_LONG).show();}
                break;
            case "record-start":
                pendingRecord=message;
                if(checkSelfPermission(Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED)requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO},45);
                else startRecord();break;
            case "record-stop":if(oral!=null)oral.stop(message.optString("request"),false);break;
            case "record-cancel":pendingRecord=null;if(oral!=null)oral.stop(message.optString("request"),true);break;
            case "initialize":case "state":case "shadowing":app.request(message.toString());break;
        }
    }
    private void startRecord(){if(pendingRecord!=null){oral.start(pendingRecord);pendingRecord=null;}}
    @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] results){super.onRequestPermissionsResult(request,permissions,results);
        if(request==45&&pendingRecord!=null){
            if(results.length>0&&results[0]==PackageManager.PERMISSION_GRANTED)startRecord();
            else{app.emit(Json.object("type","recording","request",pendingRecord.optString("request"),"id",pendingRecord.opt("id"),"stage","error","message","Permite el micrófono en los ajustes de Android para practicar en voz alta."));pendingRecord=null;}
        }
    }
    @Override protected void onActivityResult(int request,int result,Intent data){super.onActivityResult(request,result,data);if(request==44&&chooser!=null){chooser.onReceiveValue(result==RESULT_OK&&data!=null&&data.getData()!=null?new Uri[]{data.getData()}:null);chooser=null;}}
    @Override protected void onStop(){super.onStop();if(oral!=null)oral.cancelOnBackground();}
    @Override protected void onDestroy(){destroyed=true;if(app.receiver==receiver)app.receiver=null;if(chooser!=null)chooser.onReceiveValue(null);if(oral!=null)oral.cancel();if(web!=null)web.destroy();super.onDestroy();}
}
