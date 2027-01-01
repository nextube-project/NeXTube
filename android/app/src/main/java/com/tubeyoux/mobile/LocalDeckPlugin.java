package com.tubeyoux.mobile;

import android.app.Activity;
import android.content.*;
import android.media.*;
import android.net.Uri;
import android.os.*;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import java.util.UUID;

@CapacitorPlugin(name="LocalDeck")
public class LocalDeckPlugin extends Plugin {
    private final Handler main=new Handler(Looper.getMainLooper());
    private MediaPlayer current,next;
    private String id="",nextId="";
    private boolean ready,queued,playing,overlap,resumeOnConnect,disconnected;
    private int fade,offset;
    private float rate=1;
    private AudioManager audio;
    private android.media.audiofx.Equalizer eq;
    private int[] levels={0,0,0};

    @PluginMethod public void pick(PluginCall call){
        Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType("audio/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call,pick,"selected");
    }
    @ActivityCallback private void selected(PluginCall call,ActivityResult result){
        if(call==null)return;
        Intent data=result.getData();
        if(result.getResultCode()!=Activity.RESULT_OK||data==null){call.resolve();return;}
        new Thread(()->{
            JSArray songs=new JSArray();
            ClipData clip=data.getClipData();
            int count=clip==null?1:clip.getItemCount();
            for(int i=0;i<count;i++){
                Uri uri=clip==null?data.getData():clip.getItemAt(i).getUri();
                if(uri==null||!"content".equals(uri.getScheme()))continue;
                MediaMetadataRetriever r=new MediaMetadataRetriever();
                try{
                    getContext().getContentResolver().takePersistableUriPermission(uri,Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    r.setDataSource(getContext(),uri);
                    JSObject song=new JSObject();
                    String key="local-"+UUID.nameUUIDFromBytes(uri.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));
                    getContext().getSharedPreferences("localTracks",0).edit().putString(key,uri.toString()).apply();
                    song.put("id",key);
                    String title=r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE);
                    if(title==null)title=uri.getLastPathSegment();
                    song.put("title",title==null?"Track":title.substring(title.lastIndexOf('/')+1));
                    song.put("channel",r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST));
                    song.put("album",r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUM));
                    song.put("duration",Long.parseLong(r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION))/1000);
                    song.put("local",true);song.put("music",true);song.put("isAudioOnly",true);
                    String art=cover(r,key);
                    if(art!=null)song.put("art",art);
                    songs.put(song);
                }catch(Exception ignored){}finally{try{r.release();}catch(Exception ignored){}}
            }
            JSObject out=new JSObject();out.put("songs",songs);out.put("count",count);call.resolve(out);
        }).start();
    }
    private String cover(MediaMetadataRetriever r,String key){
        try{
            byte[] raw=r.getEmbeddedPicture();
            if(raw==null||raw.length>8000000)return null;
            android.graphics.BitmapFactory.Options options=new android.graphics.BitmapFactory.Options();
            options.inJustDecodeBounds=true;
            android.graphics.BitmapFactory.decodeByteArray(raw,0,raw.length,options);
            options.inSampleSize=1;
            while(Math.max(options.outWidth,options.outHeight)/options.inSampleSize>768)options.inSampleSize*=2;
            options.inJustDecodeBounds=false;
            android.graphics.Bitmap image=android.graphics.BitmapFactory.decodeByteArray(raw,0,raw.length,options);
            if(image==null)return null;
            java.io.File file=new java.io.File(getContext().getCacheDir(),key+".jpg");
            try(java.io.FileOutputStream out=new java.io.FileOutputStream(file)){
                if(!image.compress(android.graphics.Bitmap.CompressFormat.JPEG,88,out))return null;
            }finally{image.recycle();}
            return file.getAbsolutePath();
        }catch(Exception ignored){return null;}
    }
    private void send(String event){
        JSObject out=new JSObject();out.put("id",id);out.put("event",event);
        if(ready&&current!=null)try{
            out.put("time",current.getCurrentPosition()/1000.0);
            out.put("duration",current.getDuration()/1000.0);
            out.put("playing",current.isPlaying());
        }catch(Exception ignored){}
        notifyListeners("status",out);
    }
    private void volume(float amount){
        if(current!=null&&ready)current.setVolume(amount,amount);
    }
    private void discardNext(){
        if(current!=null&&ready)try{current.setNextMediaPlayer(null);}catch(Exception ignored){}
        if(next!=null)next.release();
        next=null;nextId="";queued=false;overlap=false;
        volume(1);
    }
    private void clear(){
        main.removeCallbacks(tick);
        discardNext();
        if(eq!=null){eq.release();eq=null;}
        if(current!=null)current.release();
        current=null;ready=false;playing=false;id="";disconnected=false;
    }
    private void applyEq(){
        try{
            if(eq==null)eq=new android.media.audiofx.Equalizer(0,current.getAudioSessionId());
            short[] range=eq.getBandLevelRange();
            for(short b=0;b<eq.getNumberOfBands();b++){
                int hz=eq.getCenterFreq(b)/1000;
                int level=levels[hz<300?0:hz<3500?1:2]*100;
                eq.setBandLevel(b,(short)Math.max(range[0],Math.min(range[1],level)));
            }
            eq.setEnabled(true);
        }catch(Exception ignored){if(eq!=null)eq.release();eq=null;}
    }
    private void start(){
        if(!ready)return;
        current.start();
        try{current.setPlaybackParams(current.getPlaybackParams().setSpeed(rate));}catch(Exception ignored){}
        if(overlap&&next!=null)next.start();
        main.removeCallbacks(tick);main.post(tick);
    }
    private void pause(){
        playing=false;
        if(ready&&current.isPlaying())current.pause();
        if(overlap&&next!=null)next.pause();
        main.removeCallbacks(tick);
    }
    private final Runnable tick=new Runnable(){
        public void run(){
            if(!playing||!ready)return;
            try{
                int left=current.getDuration()-current.getCurrentPosition();
                if(queued&&fade>0&&left<=fade&&left>0&&next.getDuration()>fade){
                    if(!overlap){
                        next.setVolume(0,0);next.start();overlap=true;
                        try{next.setPlaybackParams(next.getPlaybackParams().setSpeed(rate));}catch(Exception ignored){}
                    }
                    float a=left/(float)fade;
                    volume(a);next.setVolume(1-a,1-a);
                }
                send("time");
                main.postDelayed(this,overlap?60:350);
            }catch(Exception e){send("error");clear();}
        }
    };
    private void complete(MediaPlayer p){
        if(p!=current)return;
        if(!queued){playing=false;main.removeCallbacks(tick);send("ended");return;}
        String previous=id;
        if(eq!=null){eq.release();eq=null;}
        current=next;id=nextId;next=null;nextId="";queued=false;overlap=false;
        p.release();volume(1);applyEq();start();
        JSObject out=new JSObject();out.put("id",previous);out.put("event","advance");out.put("next",id);
        notifyListeners("status",out);
    }
    private void prepare(String key,boolean preload)throws Exception{
        String uri=getContext().getSharedPreferences("localTracks",0).getString(key,null);
        if(uri==null)throw new IllegalArgumentException();
        MediaPlayer p=new MediaPlayer();
        if(preload){next=p;nextId=key;}else{current=p;id=key;}
        p.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build());
        p.setOnCompletionListener(this::complete);
        p.setOnErrorListener((player,w,x)->{
            if(player==current){send("error");clear();}
            else if(player==next)discardNext();
            return true;
        });
        p.setOnPreparedListener(player->{
            try{
                if(player==current){
                    ready=true;applyEq();if(eq==null)send("equalizerUnavailable");
                    if(offset>0&&offset<player.getDuration())player.seekTo(offset);
                    if(playing)start();
                }else if(player==next)queued=true;
                if(ready&&queued&&fade==0)current.setNextMediaPlayer(next);
            }catch(Exception e){if(player==next)discardNext();else{send("error");clear();}}
        });
        p.setDataSource(getContext(),Uri.parse(uri));p.prepareAsync();
    }
    @PluginMethod public void control(PluginCall call){
        main.post(()->{
            String action=call.getString("action",""),key=call.getString("id","");
            try{
                if(action.equals("open")){
                    if(!key.equals(id)||current==null||call.getBoolean("retry",false)){
                        clear();playing=true;offset=call.getInt("offset",0);rate=call.getDouble("speed",1.0).floatValue();
                        prepare(key,false);
                    }else send("time");
                }else if(action.equals("close"))clear();
                else if(key.equals(id)&&current!=null){
                    switch(action){
                        case "queue":
                            discardNext();fade=call.getInt("fade",0);
                            String wanted=call.getString("next","");
                            if(!wanted.isEmpty()&&!wanted.equals(id))prepare(wanted,true);
                            break;
                        case "play": disconnected=false;playing=true;start();break;
                        case "pause": disconnected=false;pause();break;
                        case "seek":
                            offset=call.getInt("offset",0);
                            if(overlap){next.pause();next.seekTo(0);overlap=false;volume(1);}
                            if(ready)current.seekTo(offset);
                            break;
                        case "speed": rate=call.getDouble("speed",1.0).floatValue();if(playing)start();break;
                        case "sound":
                            resumeOnConnect=call.getBoolean("bluetooth",false);
                            levels=new int[]{call.getInt("low",0),call.getInt("mid",0),call.getInt("high",0)};
                            if(ready){applyEq();if(eq==null){call.reject("Equalizer unavailable");return;}}
                            break;
                    }
                }
                call.resolve();
            }catch(Exception e){
                if(action.equals("queue"))discardNext();else{send("error");clear();}
                call.reject("Could not "+action+" audio");
            }
        });
    }
    private boolean bluetooth(AudioDeviceInfo[] devices){
        for(AudioDeviceInfo d:devices)if(d.isSink()&&(d.getType()==AudioDeviceInfo.TYPE_BLUETOOTH_A2DP||d.getType()==26))return true;
        return false;
    }
    private final AudioDeviceCallback route=new AudioDeviceCallback(){
        @Override public void onAudioDevicesRemoved(AudioDeviceInfo[] devices){
            if(playing&&bluetooth(devices)){pause();disconnected=resumeOnConnect;send("paused");}
        }
        @Override public void onAudioDevicesAdded(AudioDeviceInfo[] devices){
            if(disconnected&&resumeOnConnect&&bluetooth(devices)){disconnected=false;playing=true;start();send("resumed");}
        }
    };
    @Override public void load(){
        audio=(AudioManager)getContext().getSystemService(Context.AUDIO_SERVICE);
        audio.registerAudioDeviceCallback(route,main);
    }
    @Override protected void handleOnDestroy(){audio.unregisterAudioDeviceCallback(route);main.post(this::clear);}
}
