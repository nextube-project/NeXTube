package com.tubeyoux.mobile;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Log;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Native Android Foreground Service for Media Playback.
 * Maintains AudioFocus and KeepAlive WakeLock when screen is off/locked.
 * System transport controls for the active player.
 */
public class BackgroundAudioService extends Service {
    private static final String TAG = "NeXTubeAudioService";
    public static final String CHANNEL_ID = "nextube_playback_channel_v4";
    public static final int NOTIFICATION_ID = 90210;

    // Intents & Actions
    public static final String ACTION_START = "com.tubeyoux.mobile.action.START";
    public static final String ACTION_STOP = "com.tubeyoux.mobile.action.STOP";
    public static final String ACTION_UPDATE = "com.tubeyoux.mobile.action.UPDATE";
    public static final String ACTION_PLAY_PAUSE = "com.tubeyoux.mobile.action.PLAY_PAUSE";
    public static final String ACTION_PREV = "com.tubeyoux.mobile.action.PREV";
    public static final String ACTION_NEXT = "com.tubeyoux.mobile.action.NEXT";
    public static final String ACTION_REWIND = "com.tubeyoux.mobile.action.REWIND";
    public static final String ACTION_FORWARD = "com.tubeyoux.mobile.action.FORWARD";
    public static final String ACTION_REPEAT = "com.tubeyoux.mobile.action.REPEAT";
    public static final String ACTION_CLOSE = "com.tubeyoux.mobile.action.CLOSE";

    public static final String EXTRA_TITLE = "extra_title";
    public static final String EXTRA_CHANNEL = "extra_channel";
    public static final String EXTRA_THUMBNAIL_URL = "extra_thumbnail_url";
    public static final String EXTRA_IS_PLAYING = "extra_is_playing";
    public static final String EXTRA_IS_LOOPING = "extra_is_looping";

    private PowerManager.WakeLock wakeLock;
    private AudioManager audioManager;
    private AudioFocusRequest audioFocusRequest;
    private NotificationManager notificationManager;

    // Playback state
    private String currentTitle = "NeXTube Playback";
    private String currentChannel = "NeXTube";
    private String currentThumbnailUrl = null;
    private MediaSession session;
    private static BackgroundAudioService active;
    private long positionMs, durationMs;
    private float rate=1f;

    static void updatePosition(double position,double duration,double speed) {
        BackgroundAudioService service=active;
        if(service==null || service.session==null)return;
        service.positionMs=Math.max(0,(long)(position*1000));
        service.rate=(float)speed;
        long length=(long)(duration*1000);
        if(service.durationMs!=length){
            service.durationMs=length;
            service.publishMetadata();
        }
        service.publishState();
    }
    private void publishMetadata(){
        MediaMetadata.Builder b=new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE,currentTitle)
            .putString(MediaMetadata.METADATA_KEY_ARTIST,currentChannel);
        if(durationMs>0)b.putLong(MediaMetadata.METADATA_KEY_DURATION,durationMs);
        if(artwork!=null)b.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART,artwork);
        session.setMetadata(b.build());
    }
    private void publishState(){
        long actions=PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE
            | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_SKIP_TO_NEXT
            | PlaybackState.ACTION_REWIND | PlaybackState.ACTION_FAST_FORWARD | PlaybackState.ACTION_STOP;
        if(durationMs>0)actions|=PlaybackState.ACTION_SEEK_TO;
        session.setPlaybackState(new PlaybackState.Builder().setActions(actions)
            .addCustomAction(ACTION_REWIND,"Back 10 seconds",R.drawable.ic_notif_rewind10)
            .addCustomAction(ACTION_FORWARD,"Forward 10 seconds",R.drawable.ic_notif_forward10)
            .setState(isPlaying?PlaybackState.STATE_PLAYING:PlaybackState.STATE_PAUSED,positionMs,isPlaying?rate:0f).build());
    }
    private Bitmap artwork = null;
    private boolean isPlaying = true;
    private boolean isLooping = false;

    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @Override
    public void onCreate() {
        super.onCreate();
        notificationManager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        createNotificationChannel();
        session=new MediaSession(this,"NeXTube");
        session.setCallback(new MediaSession.Callback(){
            @Override public void onPlay(){MainActivity.handleMediaAction("play");}
            @Override public void onPause(){MainActivity.handleMediaAction("pause");}
            @Override public void onSkipToPrevious(){MainActivity.handleMediaAction("prev");}
            @Override public void onSkipToNext(){MainActivity.handleMediaAction("next");}
            @Override public void onRewind(){MainActivity.handleMediaAction("rewind");}
            @Override public void onFastForward(){MainActivity.handleMediaAction("forward");}
            @Override public void onSeekTo(long ms){MainActivity.handleMediaAction("seek",ms);}
            @Override public void onStop(){MainActivity.handleMediaAction("close");stopForegroundService();}
            @Override public void onCustomAction(String action,android.os.Bundle extras){
                if(ACTION_REWIND.equals(action))onRewind();
                if(ACTION_FORWARD.equals(action))onFastForward();
            }
        });
        active=this;
        session.setActive(true);
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        requestAudioFocus();
        acquireWakeLock();
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "NeXTube Media Playback",
                NotificationManager.IMPORTANCE_DEFAULT
            );
            channel.setDescription("Shows active playback controls in notification shade and lock screen");
            channel.setShowBadge(true);
            channel.setSound(null, null);
            channel.enableVibration(false);
            channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            if (notificationManager != null) {
                notificationManager.createNotificationChannel(channel);
            }
        }
    }

    private void requestAudioFocus() {
        if (audioManager == null) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                AudioAttributes playbackAttributes = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build();
                audioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                    .setAudioAttributes(playbackAttributes)
                    .setAcceptsDelayedFocusGain(true)
                    .setOnAudioFocusChangeListener(focusChange -> {
                        Log.i(TAG, "Audio focus change: " + focusChange);
                    })
                    .build();
                audioManager.requestAudioFocus(audioFocusRequest);
            } else {
                audioManager.requestAudioFocus(
                    null,
                    AudioManager.STREAM_MUSIC,
                    AudioManager.AUDIOFOCUS_GAIN
                );
            }
        } catch (Exception e) {
            Log.w(TAG, "Failed requesting audio focus: " + e.getMessage());
        }
    }

    private void acquireWakeLock() {
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null && (wakeLock == null || !wakeLock.isHeld())) {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "NeXTube:BackgroundAudioService");
                wakeLock.setReferenceCounted(false);
                wakeLock.acquire(8 * 60 * 60 * 1000L); // 8 hours max
            }
        } catch (Exception e) {
            Log.w(TAG, "Failed to acquire wake lock: " + e.getMessage());
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) return START_STICKY;

        String action = intent.getAction();
        if (action == null) action = ACTION_START;

        switch (action) {
            case ACTION_STOP:
                stopForegroundService();
                return START_NOT_STICKY;

            case ACTION_PLAY_PAUSE:
                isPlaying = !isPlaying;
                MainActivity.handleMediaAction("toggle_play");
                updateNotification();
                break;

            case ACTION_PREV:
                MainActivity.handleMediaAction("prev");
                break;

            case ACTION_NEXT:
                MainActivity.handleMediaAction("next");
                break;

            case ACTION_REWIND:
                MainActivity.handleMediaAction("rewind");
                break;

            case ACTION_FORWARD:
                MainActivity.handleMediaAction("forward");
                break;

            case ACTION_REPEAT:
                isLooping = !isLooping;
                MainActivity.handleMediaAction("toggle_repeat");
                updateNotification();
                break;

            case ACTION_CLOSE:
                MainActivity.handleMediaAction("close");
                stopForegroundService();
                return START_NOT_STICKY;

            case ACTION_START:
            case ACTION_UPDATE:
            default:
                if (intent.hasExtra(EXTRA_TITLE)) {
                    currentTitle = intent.getStringExtra(EXTRA_TITLE);
                }
                if (intent.hasExtra(EXTRA_CHANNEL)) {
                    currentChannel = intent.getStringExtra(EXTRA_CHANNEL);
                }
                if (intent.hasExtra(EXTRA_IS_PLAYING)) {
                    isPlaying = intent.getBooleanExtra(EXTRA_IS_PLAYING, true);
                }
                if (intent.hasExtra(EXTRA_IS_LOOPING)) {
                    isLooping = intent.getBooleanExtra(EXTRA_IS_LOOPING, false);
                }

                String newThumb = intent.getStringExtra(EXTRA_THUMBNAIL_URL);
                if (newThumb != null && !newThumb.equals(currentThumbnailUrl)) {
                    artwork=null;
                    positionMs=durationMs=0;
                    currentThumbnailUrl = newThumb;
                    loadThumbnailAsync(newThumb);
                }

                Notification notification = buildNotification();
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
                    } else {
                        startForeground(NOTIFICATION_ID, notification);
                    }
                } catch (Exception e) {
                    Log.e(TAG, "Failed startForeground: " + e.getMessage(), e);
                }
                break;
        }

        return START_STICKY;
    }

    private void loadThumbnailAsync(final String urlString) {
        if (urlString == null || urlString.trim().isEmpty()) {
            artwork = null;
            updateNotification();
            return;
        }

        executor.execute(() -> {
            try {
                URL url = new URL(urlString);
                HttpURLConnection connection = (HttpURLConnection) url.openConnection();
                connection.setConnectTimeout(6000);
                connection.setReadTimeout(6000);
                connection.setDoInput(true);
                connection.connect();
                try(InputStream input=connection.getInputStream()){
                    Bitmap raw=BitmapFactory.decodeStream(input);
                    if(raw==null)return;
                    int edge=Math.min(raw.getWidth(),raw.getHeight());
                    Bitmap crop=Bitmap.createBitmap(raw,(raw.getWidth()-edge)/2,(raw.getHeight()-edge)/2,edge,edge);
                    Bitmap result=Bitmap.createScaledBitmap(crop,384,384,true);
                    new android.os.Handler(getMainLooper()).post(()->{
                        if(active!=this || !urlString.equals(currentThumbnailUrl))return;
                        artwork=result;
                        updateNotification();
                    });
                }finally{connection.disconnect();}
            } catch (Exception e) {
                Log.w(TAG, "Failed downloading notification thumbnail: " + e.getMessage());
            }
        });
    }

    private PendingIntent createActionPendingIntent(String action, int requestCode) {
        Intent intent = new Intent(this, BackgroundAudioService.class);
        intent.setAction(action);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getService(this, requestCode, intent, flags);
    }

    private void updateNotification() {
        try {
            Notification notification = buildNotification();
            if (notificationManager != null) {
                notificationManager.notify(NOTIFICATION_ID, notification);
            }
        } catch (Exception e) {
            Log.w(TAG, "Error updating notification: " + e.getMessage());
        }
    }

    private Notification buildNotification() {
        Intent notificationIntent = new Intent(this, MainActivity.class);
        notificationIntent.setAction(Intent.ACTION_MAIN);
        notificationIntent.addCategory(Intent.CATEGORY_LAUNCHER);
        notificationIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);

        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            piFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent contentIntent = PendingIntent.getActivity(this, 0, notificationIntent, piFlags);

        session.setSessionActivity(contentIntent);
        publishMetadata();
        publishState();
        Notification.Builder builder=Build.VERSION.SDK_INT>=26
            ? new Notification.Builder(this,CHANNEL_ID) : new Notification.Builder(this);
        builder.setSmallIcon(R.drawable.ic_notif_play)
            .setContentTitle(currentTitle).setContentText(currentChannel)
            .setContentIntent(contentIntent).setLargeIcon(artwork)
            .setShowWhen(false).setOnlyAlertOnce(true).setOngoing(isPlaying)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setCategory(Notification.CATEGORY_TRANSPORT)
            .setDeleteIntent(createActionPendingIntent(ACTION_CLOSE,101))
            .addAction(R.drawable.ic_notif_prev,"Previous",createActionPendingIntent(ACTION_PREV,103))
            .addAction(R.drawable.ic_notif_rewind10,"Back 10 seconds",createActionPendingIntent(ACTION_REWIND,104))
            .addAction(isPlaying?R.drawable.ic_notif_pause:R.drawable.ic_notif_play,isPlaying?"Pause":"Play",createActionPendingIntent(ACTION_PLAY_PAUSE,105))
            .addAction(R.drawable.ic_notif_forward10,"Forward 10 seconds",createActionPendingIntent(ACTION_FORWARD,106))
            .addAction(R.drawable.ic_notif_next,"Next",createActionPendingIntent(ACTION_NEXT,107))
            .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0,2,4));
        return builder.build();
    }

    private void stopForegroundService() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE);
            } else {
                stopForeground(true);
            }
            if (notificationManager != null) {
                notificationManager.cancel(NOTIFICATION_ID);
            }
            if (wakeLock != null && wakeLock.isHeld()) {
                wakeLock.release();
            }
            if (audioManager != null && audioFocusRequest != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                audioManager.abandonAudioFocusRequest(audioFocusRequest);
            }
        } catch (Exception e) {
            Log.w(TAG, "Error stopping foreground service: " + e.getMessage());
        }
        stopSelf();
    }

    @Override
    public void onDestroy() {
        stopForegroundService();
        if(active==this)active=null;
        session.release();
        executor.shutdownNow();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
