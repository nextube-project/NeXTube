package com.tubeyoux.mobile;

import android.app.*;
import android.content.Intent;
import android.os.*;
import androidx.core.app.NotificationCompat;

// Keeps the WebView transfer process in the foreground while it owns a download.
public class TransferService extends Service {
    static volatile boolean active;
    private static final String CHANNEL="nx_transfers";
    @Override public IBinder onBind(Intent intent){return null;}
    @Override public int onStartCommand(Intent intent,int flags,int startId){
        if(intent==null){stopSelf();return START_NOT_STICKY;}
        NotificationManager manager=getSystemService(NotificationManager.class);
        if(Build.VERSION.SDK_INT>=26)manager.createNotificationChannel(
            new NotificationChannel(CHANNEL,"Downloads",NotificationManager.IMPORTANCE_LOW));
        int percent=intent.getIntExtra("percent",-1);
        Intent open=new Intent(this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        Notification notification=new NotificationCompat.Builder(this,CHANNEL)
            .setSmallIcon(android.R.drawable.stat_sys_download)
            .setContentTitle("NeXTube downloads").setContentText(intent.getStringExtra("text"))
            .setContentIntent(PendingIntent.getActivity(this,17,open,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT))
            .setOnlyAlertOnce(true).setOngoing(true).setProgress(100,Math.max(0,percent),percent<0).build();
        startForeground(5341,notification);
        active=true;
        return START_NOT_STICKY;
    }
    @Override public void onTimeout(int id,int type){stopSelf();}
    @Override public void onDestroy(){active=false;super.onDestroy();}
}
