package com.tubeyoux.mobile;

import android.media.*;
import android.view.*;
import android.graphics.SurfaceTexture;
import com.getcapacitor.PluginCall;
import java.io.*;
import java.net.*;
import javax.net.ssl.HttpsURLConnection;

final class Engine implements TextureView.SurfaceTextureListener {
    static final String NAME="Android MediaPlayer";
    final NativeMediaPlugin owner;
    final MediaPlayer p=new MediaPlayer();
    Surface surface;
    TextureView view;
    boolean ready,wanted=true,ended;
    float rate=1;
    int offset;
    Engine(NativeMediaPlugin o){owner=o;}
    static File file(NativeMediaPlugin o,String id){
        return new File(o.getContext().getNoBackupFilesDir(),"media-"+id);
    }
    void open(TextureView v,PluginCall c,String id)throws Exception{
        view=v;v.setSurfaceTextureListener(this);
        if(v.isAvailable())onSurfaceTextureAvailable(v.getSurfaceTexture(),0,0);
        p.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).build());
        offset=c.getInt("offset",0);
        rate=c.getDouble("speed",1d).floatValue();
        wanted=c.getBoolean("play",true);
        p.setOnVideoSizeChangedListener((m,w,h)->owner.videoSize(this,w,h));
        p.setOnErrorListener((m,a,b)->{ready=false;owner.event(this,"error",0,0,false);return true;});
        p.setOnCompletionListener(m->{ended=true;owner.event(this,"ended",0,0,false);});
        p.setOnPreparedListener(m->{
            ready=true;
            if(offset>0)seek(offset);
            if(wanted)start();
        });
        p.setDataSource(c.getBoolean("offline",false)?file(owner,id).getAbsolutePath():NativeMediaPlugin.https(c));
        p.prepareAsync();
    }
    void start(){
        ended=false;
        try{p.start();p.setPlaybackParams(p.getPlaybackParams().setSpeed(rate));}
        catch(Exception e){if(!p.isPlaying())owner.event(this,"error",0,0,false);}
    }
    void seek(int ms){
        ended=false;
        if(android.os.Build.VERSION.SDK_INT>=26)p.seekTo(ms,MediaPlayer.SEEK_CLOSEST);
        else p.seekTo(ms);
    }
    void command(String action,double value){
        switch(action){
            case "seek":offset=(int)value;if(ready)seek(offset);break;
            case "pause":wanted=false;if(ready&&p.isPlaying())p.pause();break;
            case "play":wanted=true;if(ready)start();break;
            case "speed":rate=(float)value;if(ready&&p.isPlaying())start();break;
            case "volume":p.setVolume((float)value,(float)value);break;
        }
    }
    long buffered(){return 0;}
    void tick(){
        if(ready&&!ended)try{owner.event(this,"tick",p.getCurrentPosition(),p.getDuration(),p.isPlaying());}
        catch(IllegalStateException e){ready=false;owner.event(this,"error",0,0,false);}
    }
    public void onSurfaceTextureAvailable(SurfaceTexture t,int w,int h){
        surface=new Surface(t);p.setSurface(surface);
    }
    public void onSurfaceTextureSizeChanged(SurfaceTexture t,int w,int h){}
    public void onSurfaceTextureUpdated(SurfaceTexture t){}
    public boolean onSurfaceTextureDestroyed(SurfaceTexture t){
        p.setSurface(null);if(surface!=null)surface.release();surface=null;return true;
    }
    void release(){
        if(view!=null)view.setSurfaceTextureListener(null);
        p.release();if(surface!=null)surface.release();
    }
    static void remove(NativeMediaPlugin o,String id){file(o,id).delete();}
    static void download(NativeMediaPlugin o,NativeMediaPlugin.Job j){
        new Thread(()->{
            File tmp=null;
            HttpsURLConnection conn=null;
            try{
                conn=(HttpsURLConnection)new URL(NativeMediaPlugin.https(j.call)).openConnection();
                conn.setConnectTimeout(9000);conn.setReadTimeout(16000);
                conn.setRequestProperty("Accept-Encoding","identity");
                int code=conn.getResponseCode();
                if(code!=200){j.finish(0,"HTTP "+code);return;}
                String mime=conn.getContentType();
                if(mime==null||!mime.toLowerCase(java.util.Locale.ROOT).startsWith(j.call.getBoolean("audio",false)?"audio/":"video/")){
                    j.finish(0,"Unsupported stream");return;
                }
                long total=conn.getContentLengthLong(),bytes=0,last=0;
                File dest=file(o,j.id);
                if(total>dest.getParentFile().getUsableSpace()){j.finish(0,"Insufficient storage");return;}
                tmp=File.createTempFile("transfer-",".part",dest.getParentFile());
                try(InputStream input=conn.getInputStream();FileOutputStream output=new FileOutputStream(tmp)){
                    byte[] block=new byte[65536];
                    while(!j.cancelled){
                        if(j.paused){Thread.sleep(200);continue;}
                        int n=input.read(block);
                        if(n<0)break;
                        output.write(block,0,n);bytes+=n;
                        long now=android.os.SystemClock.elapsedRealtime();
                        if(now-last>=450){last=now;j.progress(bytes,total);}
                    }
                    output.getFD().sync();
                }
                if(j.cancelled)return;
                if(bytes<=0||total>0&&bytes!=total){j.finish(0,"Incomplete download");return;}
                final File saved=tmp;final long size=bytes;
                o.ui.post(()->{
                    if(j.cancelled||!saved.renameTo(dest)){saved.delete();j.finish(0,"Could not save file");}
                    else j.finish(size,null);
                });
                tmp=null;
            }catch(Exception e){j.finish(0,"Transfer interrupted");}
            finally{if(conn!=null)conn.disconnect();if(tmp!=null)tmp.delete();}
        },"NeXTube-transfer").start();
    }
}
