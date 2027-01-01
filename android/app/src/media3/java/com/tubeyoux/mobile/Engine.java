package com.tubeyoux.mobile;

import android.view.TextureView;
import androidx.media3.common.*;
import androidx.media3.database.StandaloneDatabaseProvider;
import androidx.media3.datasource.*;
import androidx.media3.datasource.cache.*;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.offline.*;
import com.getcapacitor.PluginCall;
import java.io.File;
import java.util.concurrent.Executors;

@androidx.media3.common.util.UnstableApi
final class Engine {
    static final String NAME="Media3 ExoPlayer";
    static DownloadManager manager;
    static SimpleCache cache;
    private static SimpleCache recent;
    private static synchronized SimpleCache playbackCache(android.content.Context ctx){
        if(recent==null){
            File folder=new File(ctx.getCacheDir(),"recentMedia");
            recent=new SimpleCache(folder,new LeastRecentlyUsedCacheEvictor(96L*1024*1024),
                new StandaloneDatabaseProvider(ctx));
        }
        return recent;
    }
    final NativeMediaPlugin owner;
    final ExoPlayer p;
    static void init(NativeMediaPlugin o){
        if(manager!=null)return;
        android.content.Context ctx=o.getContext().getApplicationContext();
        StandaloneDatabaseProvider db=new StandaloneDatabaseProvider(ctx);
        cache=new SimpleCache(new File(ctx.getNoBackupFilesDir(),"offline3"),new NoOpCacheEvictor(),db);
        DefaultHttpDataSource.Factory http=new DefaultHttpDataSource.Factory()
            .setConnectTimeoutMs(9000).setReadTimeoutMs(16000)
            .setContentTypePredicate(type->type!=null&&(type.startsWith("video/")||type.startsWith("audio/")));
        manager=new DownloadManager(ctx,db,cache,http,Executors.newFixedThreadPool(3));
        manager.setMaxParallelDownloads(3);
        manager.setMinRetryCount(2);
        manager.resumeDownloads();
    }
    Engine(NativeMediaPlugin o){
        owner=o;
        androidx.media3.exoplayer.DefaultLoadControl load=new androidx.media3.exoplayer.DefaultLoadControl.Builder()
            .setBufferDurationsMs(18000,55000,900,2600)
            .setBackBuffer(12000,true)
            .build();
        p=new ExoPlayer.Builder(o.getContext()).setLoadControl(load).build();
        p.setAudioAttributes(AudioAttributes.DEFAULT,true);
        p.addListener(new Player.Listener(){
            public void onVideoSizeChanged(VideoSize s){owner.videoSize(Engine.this,s.width,s.height);}
            public void onPlaybackStateChanged(int state){
                if(state==Player.STATE_ENDED)owner.event(Engine.this,"ended",0,0,false);
            }
            public void onPlayerError(PlaybackException error){owner.event(Engine.this,"error",0,0,false);}
        });
    }
    void open(TextureView v,PluginCall c,String id){
        p.setVideoTextureView(v);
        File saved=new File(owner.getContext().getNoBackupFilesDir(),"media-"+id);
        if(c.getBoolean("offline",false)&&saved.isFile()){
            p.setMediaItem(MediaItem.fromUri(android.net.Uri.fromFile(saved)));
        }else if(c.getBoolean("offline",false)){
            init(owner);
            CacheDataSource.Factory local=new CacheDataSource.Factory().setCache(cache)
                .setCacheWriteDataSinkFactory(null).setUpstreamDataSourceFactory(null);
            MediaItem item=new MediaItem.Builder().setUri("https://offline.invalid/"+id).setCustomCacheKey(id).build();
            p.setMediaSource(new androidx.media3.exoplayer.source.ProgressiveMediaSource.Factory(local).createMediaSource(item));
        }else{
            String url=NativeMediaPlugin.https(c);
            MediaItem item=MediaItem.fromUri(url);
            if(c.getBoolean("privateMode",false)){
                p.setMediaItem(item);
            }else{
                try{
                    // Different formats and signed URLs must never share byte offsets.
                    String resource=id+"-"+java.util.UUID.nameUUIDFromBytes(url.getBytes(java.nio.charset.StandardCharsets.UTF_8));
                    CacheDataSource.Factory source=new CacheDataSource.Factory()
                        .setCache(playbackCache(owner.getContext().getApplicationContext()))
                        .setCacheKeyFactory(spec->resource)
                        .setFlags(CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR)
                        .setUpstreamDataSourceFactory(new DefaultHttpDataSource.Factory()
                            .setConnectTimeoutMs(6500).setReadTimeoutMs(12000));
                    p.setMediaSource(new androidx.media3.exoplayer.source.ProgressiveMediaSource.Factory(source).createMediaSource(item));
                }catch(RuntimeException unavailable){p.setMediaItem(item);}
            }
        }
        p.seekTo(c.getInt("offset",0));
        p.setPlaybackSpeed(c.getDouble("speed",1d).floatValue());
        p.setPlayWhenReady(c.getBoolean("play",true));
        p.prepare();
    }
    void command(String action,double value){
        switch(action){
            case "play":p.play();break;
            case "pause":p.pause();break;
            case "seek":p.seekTo((long)value);break;
            case "speed":p.setPlaybackSpeed((float)value);break;
            case "volume":p.setVolume((float)value);break;
        }
    }
    long buffered(){return p.getTotalBufferedDuration();}
    void tick(){if(p.getPlaybackState()!=Player.STATE_ENDED)owner.event(this,"tick",p.getCurrentPosition(),p.getDuration(),p.isPlaying());}
    void release(){p.release();}
    static void remove(NativeMediaPlugin o,String id){
        new File(o.getContext().getNoBackupFilesDir(),"media-"+id).delete();
        init(o);manager.removeDownload(id);
    }
    static void download(NativeMediaPlugin o,NativeMediaPlugin.Job j){
        init(o);
        DownloadRequest request=new DownloadRequest.Builder(j.id,android.net.Uri.parse(NativeMediaPlugin.https(j.call)))
            .setCustomCacheKey(j.id).setMimeType(j.call.getBoolean("audio",false)?"audio/mp4":"video/mp4").build();
        class Monitor implements DownloadManager.Listener,Runnable {
            public void run(){
                if(j.done||j.cancelled){manager.removeListener(this);return;}
                for(Download d:manager.getCurrentDownloads())if(j.id.equals(d.request.id))j.progress(d.getBytesDownloaded(),d.contentLength);
                o.ui.postDelayed(this,500);
            }
            public void onDownloadChanged(DownloadManager m,Download d,Exception error){
                if(!j.id.equals(d.request.id)||!request.uri.equals(d.request.uri)||j.cancelled)return;
                if(d.state==Download.STATE_COMPLETED||d.state==Download.STATE_FAILED){
                    m.removeListener(this);o.ui.removeCallbacks(this);
                    long size=d.getBytesDownloaded();
                    if(d.state==Download.STATE_COMPLETED&&size>0&&(d.contentLength<0||size==d.contentLength)){
                        j.finish(size,null);return;
                    }
                    String message="Incomplete download";
                    for(Throwable cause=error;cause!=null;cause=cause.getCause())
                        if(cause instanceof HttpDataSource.InvalidResponseCodeException)
                            message="HTTP "+((HttpDataSource.InvalidResponseCodeException)cause).responseCode;
                    m.removeDownload(j.id);
                    j.finish(0,message);
                }
            }
        }
        Monitor monitor=new Monitor();
        manager.addListener(monitor);
        j.pause=paused->manager.setStopReason(j.id,paused?1:0);
        j.stop=()->{manager.removeListener(monitor);manager.removeDownload(j.id);};
        manager.addDownload(request);monitor.run();
    }
}
