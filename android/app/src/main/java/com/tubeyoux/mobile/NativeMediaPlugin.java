package com.tubeyoux.mobile;

import android.graphics.*;
import android.os.*;
import android.view.*;
import android.webkit.WebView;
import android.widget.FrameLayout;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.*;

@CapacitorPlugin(name="NativeMedia")
public class NativeMediaPlugin extends Plugin {
    final Handler ui=new Handler(Looper.getMainLooper());
    final Map<String,Job> jobs=new HashMap<>();
    private Engine player;
    private FrameLayout layer;
    private TextureView texture;
    private String session="";
    private int vw,vh;
    private boolean destroyed;
    private final Runnable poll=new Runnable(){
        public void run(){
            if(player!=null){
                player.tick();
                if(player!=null)ui.postDelayed(this,350);
            }
        }
    };
    private static String key(PluginCall c){
        String raw=c.getString("key","");
        if(raw.isEmpty())throw new IllegalArgumentException();
        return UUID.nameUUIDFromBytes(raw.getBytes(java.nio.charset.StandardCharsets.UTF_8)).toString();
    }
    static String https(PluginCall c){
        String url=c.getString("url","");
        android.net.Uri uri=android.net.Uri.parse(url);
        if(!"https".equals(uri.getScheme())||uri.getHost()==null||uri.getUserInfo()!=null)
            throw new IllegalArgumentException("Expected HTTPS media");
        return url;
    }
    void event(Engine from,String type,long ms,long duration,boolean moving){
        if(from!=player)return;
        JSObject data=new JSObject();
        data.put("session",session);data.put("event",type);
        data.put("position",Math.max(0,ms)/1000d);data.put("duration",Math.max(0,duration)/1000d);
        data.put("buffered",from.buffered());
        data.put("moving",moving);data.put("engine",Engine.NAME);
        notifyListeners("clock",data);
    }
    void videoSize(Engine from,int w,int h){
        if(player!=from)return;
        vw=w;vh=h;fit();
    }
    private void fit(){
        if(texture==null||vw<=0||vh<=0)return;
        int w=texture.getWidth(),h=texture.getHeight();
        if(w<=0||h<=0)return;
        float ratio=(float)vw*h/(vh*(float)w);
        Matrix m=new Matrix();
        m.setScale(Math.min(1,ratio),Math.min(1,1/ratio),w/2f,h/2f);
        texture.setTransform(m);
    }
    private void mount(){
        WebView web=bridge.getWebView();
        ViewGroup parent=(ViewGroup)web.getParent();
        layer=new FrameLayout(getContext());
        layer.setBackgroundColor(Color.BLACK);
        texture=new TextureView(getContext());
        texture.setOpaque(false);
        texture.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob)->fit());
        layer.addView(texture,new FrameLayout.LayoutParams(1,1));
        parent.addView(layer,parent.indexOfChild(web),new ViewGroup.LayoutParams(-1,-1));
        web.setBackgroundColor(Color.TRANSPARENT);
    }
    private void close(){
        ui.removeCallbacks(poll);
        Engine old=player;player=null;
        if(old!=null)old.release();
        if(layer!=null&&layer.getParent()!=null)((ViewGroup)layer.getParent()).removeView(layer);
        layer=null;texture=null;vw=vh=0;
    }
    @PluginMethod public void control(PluginCall c){
        ui.post(()->{
            String action=c.getString("action","");
            String token=c.getString("session","");
            if(destroyed){c.reject("Player closed");return;}
            try{
                if(action.equals("open")){
                    close();session=token;mount();
                    player=new Engine(this);
                    player.open(texture,c,key(c));ui.post(poll);
                }else if(token.equals(session)&&player!=null){
                    if(action.equals("close"))close();
                    else if(action.equals("layout")){
                        double scale=bridge.getWebView().getWidth()/Math.max(1d,c.getDouble("viewport",1d));
                        FrameLayout.LayoutParams p=new FrameLayout.LayoutParams(
                            Math.max(1,(int)Math.round(c.getDouble("width",0d)*scale)),
                            Math.max(1,(int)Math.round(c.getDouble("height",0d)*scale)));
                        p.leftMargin=(int)Math.round(c.getDouble("x",0d)*scale);
                        p.topMargin=(int)Math.round(c.getDouble("y",0d)*scale);
                        texture.setLayoutParams(p);
                    }else player.command(action,c.getDouble("value",0d));
                }
                c.resolve();
            }catch(Exception ex){
                if(action.equals("open"))close();
                c.reject("Native player unavailable");
            }
        });
    }
    final class Job {
        final PluginCall call;
        final String id;
        boolean done;
        volatile boolean cancelled,paused;
        Runnable stop=()->{};
        java.util.function.Consumer<Boolean> pause=value->{};
        Job(PluginCall c,String key){call=c;id=key;}
        void progress(long bytes,long total){
            ui.post(()->{
                if(done)return;
                JSObject p=new JSObject();p.put("key",call.getString("key"));
                p.put("bytes",bytes);p.put("total",Math.max(0,total));
                notifyListeners("bytes",p);
            });
        }
        void finish(long bytes,String error){
            ui.post(()->{
                if(done)return;
                done=true;jobs.remove(id);
                if(error!=null||cancelled||bytes<=0)call.reject(cancelled?"Cancelled":error!=null?error:"Empty download");
                else{JSObject result=new JSObject();result.put("bytes",bytes);result.put("engine",Engine.NAME);call.resolve(result);}
            });
        }
    }
    @PluginMethod public void transfer(PluginCall c){
        ui.post(()->{
            try{
                String id=key(c);
                Job job=jobs.get(id);
                switch(c.getString("action","")){
                    case "start":
                        https(c);
                        if(job!=null||destroyed){c.reject("Transfer unavailable");return;}
                        job=new Job(c,id);jobs.put(id,job);
                        try{Engine.download(this,job);}catch(Exception e){job.finish(0,"Cannot start download");}
                        return;
                    case "pause":
                        if(job!=null){job.paused=c.getBoolean("paused",false);job.pause.accept(job.paused);}
                        break;
                    case "remove":
                        if(job!=null){job.cancelled=true;job.stop.run();job.finish(0,"Cancelled");}
                        Engine.remove(this,id);break;
                }
                c.resolve();
            }catch(Exception e){c.reject("Invalid transfer");}
        });
    }
    @Override protected void handleOnDestroy(){
        ui.post(()->{
            destroyed=true;close();
            for(Job j:new ArrayList<>(jobs.values())){j.cancelled=true;j.stop.run();j.finish(0,"Interrupted");}
        });
    }
}
