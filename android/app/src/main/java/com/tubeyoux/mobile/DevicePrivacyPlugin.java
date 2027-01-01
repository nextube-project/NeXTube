package com.tubeyoux.mobile;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.*;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.*;
import java.util.Arrays;

@CapacitorPlugin(name="DevicePrivacy")
public class DevicePrivacyPlugin extends Plugin {
    @PluginMethod public void equalizer(PluginCall call) {
        try {
            Intent panel=new Intent(android.media.audiofx.AudioEffect.ACTION_DISPLAY_AUDIO_EFFECT_CONTROL_PANEL);
            panel.putExtra(android.media.audiofx.AudioEffect.EXTRA_AUDIO_SESSION,0);
            panel.putExtra(android.media.audiofx.AudioEffect.EXTRA_PACKAGE_NAME,getContext().getPackageName());
            getActivity().startActivity(panel);
            call.resolve();
        } catch(Exception e){call.reject("No system equalizer available");}
    }
    @PluginMethod public void transfer(PluginCall call) {
        try {
            String text=call.getString("text","");
            Intent intent=new Intent(getContext(),TransferService.class);
            if(text.isEmpty())getContext().stopService(intent);
            else {
                if(!TransferService.active && getActivity() instanceof MainActivity){
                    MainActivity host=(MainActivity)getActivity();
                    host.runOnUiThread(host::askNotificationPermission);
                }
                intent.putExtra("text",text).putExtra("percent",call.getInt("percent",-1).intValue());
                if(TransferService.active)getContext().startService(intent);
                else androidx.core.content.ContextCompat.startForegroundService(getContext(),intent);
            }
            call.resolve();
        } catch(Exception e){call.reject("Notification unavailable");}
    }
    @PluginMethod public void notificationSettings(PluginCall call) {
        try {
            Intent intent = android.os.Build.VERSION.SDK_INT >= 26
                ? new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE,getContext().getPackageName())
                : new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    android.net.Uri.parse("package:"+getContext().getPackageName()));
            getActivity().startActivity(intent);
            call.resolve();
        } catch(Exception e) {call.reject("Open Android Settings to manage notifications.");}
    }
    @PluginMethod public void status(PluginCall call) {
        JSObject out=new JSObject();
        out.put("enabled", ((MainActivity)getActivity()).lockEnabled());
        call.resolve(out);
    }
    @PluginMethod public void toggle(PluginCall call) {
        MainActivity a=(MainActivity)getActivity();
        a.runOnUiThread(()->a.authenticate(call));
    }
    @PluginMethod public void exportSettings(PluginCall call) {
        String json=call.getString("json","");
        String format=call.getString("format","settings");
        boolean csv="csv".equals(format);
        String name=csv?"subscriptions.csv":("json".equals(format)?"subscriptions.json":"NeXTube-settings.json");
        if(json.length()>4000000){call.reject("Backup too large");return;}
        startActivityForResult(call,new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .setType(csv?"text/csv":"application/json").putExtra(Intent.EXTRA_TITLE,name),"save");
    }
    @ActivityCallback private void save(PluginCall call, ActivityResult result) {
        if(call==null)return;
        if(result.getResultCode()!=Activity.RESULT_OK || result.getData()==null){call.reject("Cancelled");return;}
        try(OutputStream out=getContext().getContentResolver().openOutputStream(result.getData().getData())){
            out.write(call.getString("json","").getBytes(java.nio.charset.StandardCharsets.UTF_8));
        } catch(Exception ex){call.reject("Cannot save settings");return;}
        call.resolve();
    }
    @PluginMethod public void verify(PluginCall call) {
        if(android.os.Build.VERSION.SDK_INT<28){call.reject("Android 9 or newer required");return;}
        startActivityForResult(call,new Intent(Intent.ACTION_OPEN_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE).setType("application/vnd.android.package-archive"),"inspect");
    }
    @ActivityCallback private void inspect(PluginCall call, ActivityResult result) {
        if(call==null)return;
        if(result.getResultCode()!=Activity.RESULT_OK || result.getData()==null){call.reject("Cancelled");return;}
        new Thread(()->{
            File tmp=null;
            try{
                tmp=File.createTempFile("update-",".apk",getContext().getCacheDir());
                try(InputStream in=getContext().getContentResolver().openInputStream(result.getData().getData());
                    OutputStream out=new FileOutputStream(tmp)){
                    byte[] buf=new byte[65536]; int n,total=0;
                    while((n=in.read(buf))!=-1){
                        if((total+=n)>200*1024*1024)throw new IOException();
                        out.write(buf,0,n);
                    }
                }
                PackageManager pm=getContext().getPackageManager();
                PackageInfo apk=pm.getPackageArchiveInfo(tmp.getAbsolutePath(),PackageManager.GET_SIGNING_CERTIFICATES);
                PackageInfo me=pm.getPackageInfo(getContext().getPackageName(),PackageManager.GET_SIGNING_CERTIFICATES);
                if(apk==null || !me.packageName.equals(apk.packageName) || apk.getLongVersionCode()<=me.getLongVersionCode()
                    || apk.signingInfo==null || !Arrays.equals(me.signingInfo.getApkContentsSigners(),apk.signingInfo.getApkContentsSigners()))
                    throw new IOException();
                call.resolve();
            }catch(Exception ex){call.reject("Cannot confirm a newer build with the same package and signer.");}
            finally{if(tmp!=null)tmp.delete();}
        }).start();
    }
}