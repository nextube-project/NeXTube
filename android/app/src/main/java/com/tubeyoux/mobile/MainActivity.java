package com.tubeyoux.mobile;

import android.app.Dialog;
import android.app.PictureInPictureParams;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.Manifest;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Typeface;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.util.Log;
import android.util.Rational;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.CookieManager;
import androidx.webkit.WebViewFeature;
import android.webkit.ValueCallback;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final String TAG = "TubeYouX";
    public static final String DESKTOP_USER_AGENT = 
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";

    private static MainActivity instance;

    public static boolean isBackgroundAudioActive() {
        return instance != null && instance.isVideoPlaying;
    }

    public static void handleMediaAction(final String action) {handleMediaAction(action,-1);}
    public static void handleMediaAction(final String action, final long ms) {
        if (instance == null) return;
        instance.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (instance.bridge != null && instance.bridge.getWebView() != null) {
                    instance.bridge.getWebView().evaluateJavascript(
                        "window.__onMediaAction && window.__onMediaAction('" + action + "'," + (ms<0?"undefined":String.valueOf(ms/1000.0)) + ");",
                        null
                    );
                }
            }
        });
    }

    private volatile boolean isVideoPlaying = false;
    private volatile boolean isShortsActive = false;
    private PowerManager.WakeLock wakeLock;

    private boolean askedNotifications=false;
    private boolean pipAllowed=true;
    private android.app.Dialog shield;
    private android.os.CancellationSignal authSignal;
    boolean lockEnabled(){
        return Build.VERSION.SDK_INT>=30 && getSharedPreferences("privacy",MODE_PRIVATE).getBoolean("locked",false);
    }
    private void secureWindow(){
        int flag=android.view.WindowManager.LayoutParams.FLAG_SECURE;
        if(lockEnabled())getWindow().addFlags(flag);
        else getWindow().clearFlags(flag);
        updatePipParams();
    }
    private void cover(){
        if(!lockEnabled() || isFinishing() || shield!=null)return;
        shield=new android.app.Dialog(this,android.R.style.Theme_Material_NoActionBar_Fullscreen);
        android.widget.Button button=new android.widget.Button(this);
        button.setText("Unlock NeXTube");
        button.setOnClickListener(v->authenticate(null));
        shield.setContentView(button);
        shield.setCancelable(false);
        shield.show();
    }
    @Override public void onStart(){
        super.onStart();
        secureWindow();
        cover();
        if(shield!=null)authenticate(null);
    }
    void authenticate(com.getcapacitor.PluginCall call){
        if(Build.VERSION.SDK_INT<30 || authSignal!=null || (call!=null && shield!=null)){
            if(call!=null)call.reject("Requires Android 11+ and an unlocked app");
            return;
        }
        int methods=android.hardware.biometrics.BiometricManager.Authenticators.BIOMETRIC_STRONG |
            android.hardware.biometrics.BiometricManager.Authenticators.DEVICE_CREDENTIAL;
        android.hardware.biometrics.BiometricPrompt prompt=new android.hardware.biometrics.BiometricPrompt.Builder(this)
            .setTitle(call==null?"Unlock NeXTube":lockEnabled()?"Disable app lock":"Enable app lock")
            .setAllowedAuthenticators(methods).build();
        authSignal=new android.os.CancellationSignal();
        prompt.authenticate(authSignal,getMainExecutor(),new android.hardware.biometrics.BiometricPrompt.AuthenticationCallback(){
            @Override public void onAuthenticationSucceeded(android.hardware.biometrics.BiometricPrompt.AuthenticationResult r){
                authSignal=null;
                if(isFinishing()||isDestroyed()||!getLifecycle().getCurrentState().isAtLeast(androidx.lifecycle.Lifecycle.State.STARTED))return;
                if(call!=null){
                    getSharedPreferences("privacy",MODE_PRIVATE).edit().putBoolean("locked",!lockEnabled()).apply();
                    secureWindow();
                    com.getcapacitor.JSObject out=new com.getcapacitor.JSObject();
                    out.put("enabled",lockEnabled());
                    call.resolve(out);
                }else if(shield!=null){shield.dismiss();shield=null;}
            }
            @Override public void onAuthenticationError(int code,CharSequence err){
                authSignal=null;
                if(call!=null)call.reject(err.toString());
            }
        });
    }
    public void enterPipMode() {
        if(lockEnabled() || !pipAllowed || isInPictureInPictureMode())return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                PictureInPictureParams.Builder builder = new PictureInPictureParams.Builder();
                Rational aspectRatio = isShortsActive ? new Rational(9, 16) : new Rational(16, 9);
                builder.setAspectRatio(aspectRatio);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    builder.setAutoEnterEnabled(true);
                    builder.setSeamlessResizeEnabled(true);
                }
                enterPictureInPictureMode(builder.build());
            } catch (Exception e) {
                Log.e(TAG, "Failed to enter native PiP: " + e.getMessage());
            }
        }
    }

    private void updatePipParams() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            try {
                PictureInPictureParams.Builder builder = new PictureInPictureParams.Builder();
                Rational aspectRatio = isShortsActive ? new Rational(9, 16) : new Rational(16, 9);
                builder.setAspectRatio(aspectRatio);
                builder.setAutoEnterEnabled(isVideoPlaying && pipAllowed && !lockEnabled());
                builder.setSeamlessResizeEnabled(true);
                setPictureInPictureParams(builder.build());
            } catch (Exception e) {
                Log.w(TAG, "Could not update PiP params: " + e.getMessage());
            }
        }
    }

    @Override
    protected void onUserLeaveHint() {
        super.onUserLeaveHint();
        if (isVideoPlaying && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            enterPipMode();
        }
    }

    @Override
    public void onPictureInPictureModeChanged(boolean isInPictureInPictureMode, Configuration newConfig) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig);
        Log.i(TAG, "onPictureInPictureModeChanged: " + isInPictureInPictureMode);
        if (this.bridge != null && this.bridge.getWebView() != null) {
            final boolean inPip = isInPictureInPictureMode;
            this.bridge.getWebView().post(new Runnable() {
                @Override
                public void run() {
                    bridge.getWebView().evaluateJavascript(
                        "window.__onAndroidPipChange && window.__onAndroidPipChange(" + inPip + ");", null
                    );
                }
            });
        }
    }

    @Override
    public void onPause() {
        super.onPause();
        // Keep WebView timers alive and maintain media playback when screen is locked
        if (this.bridge != null && this.bridge.getWebView() != null) {
            this.bridge.getWebView().resumeTimers();
            if (isVideoPlaying || TransferService.active) {
                this.bridge.getWebView().onResume();
            }
        }
    }

    @Override
    public void onStop() {
        super.onStop();
        if (bridge!=null && bridge.getWebView()!=null)
            bridge.getWebView().evaluateJavascript("window.dispatchEvent(new Event('nx-background'))",null);
        if(authSignal!=null)authSignal.cancel();
        cover();
        // Keep audio running in background when screen is turned off or locked
        if (this.bridge != null && this.bridge.getWebView() != null && (isVideoPlaying || TransferService.active)) {
            this.bridge.getWebView().resumeTimers();
            this.bridge.getWebView().onResume();
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        if (this.bridge != null && this.bridge.getWebView() != null) {
            this.bridge.getWebView().resumeTimers();
            this.bridge.getWebView().onResume();
        }
    }

    public class NativeScreenInterface {
        public void setFullscreen(final boolean fullscreen) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        if (fullscreen) {
                            Log.i(TAG, "Entering native landscape fullscreen");
                            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                                WindowInsetsController controller = getWindow().getInsetsController();
                                if (controller != null) {
                                    controller.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                                    controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                                }
                            } else {
                                getWindow().getDecorView().setSystemUiVisibility(
                                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                                    | View.SYSTEM_UI_FLAG_FULLSCREEN
                                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                                );
                            }
                        } else {
                            Log.i(TAG, "Exiting native fullscreen to portrait");
                            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                                WindowInsetsController controller = getWindow().getInsetsController();
                                if (controller != null) {
                                    controller.show(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                                }
                            } else {
                                getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
                            }
                        }
                    } catch (Exception e) {
                        Log.e(TAG, "Error toggling native fullscreen: " + e.getMessage(), e);
                    }
                }
            });
        }

        public void enterPip() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    enterPipMode();
                }
            });
        }

        public void setPipModeType(final String type) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    pipAllowed=!"disabled".equals(type);
                    isShortsActive = "shorts".equalsIgnoreCase(type);
                    updatePipParams();
                }
            });
        }

        public void setVideoPlaying(final boolean playing) {
            setMediaNotification(playing, "NeXTube Playback", "Playing in background", null, false);
        }

        public void setVideoPlayingWithDetails(final boolean playing, final String title, final String channel) {
            setMediaNotification(playing, title, channel, null, false);
        }

        public void setMediaNotification(final boolean playing, final String title, final String channel, final String thumbnailUrl, final boolean isLooping) {
            isVideoPlaying = playing;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    updatePipParams();
                    if (playing) {
                        updateBackgroundMediaService(playing, title, channel, thumbnailUrl, isLooping);
                    } else {
                        // Keep notification paused or update it
                        updateBackgroundMediaService(playing, title, channel, thumbnailUrl, isLooping);
                    }
                    try {
                        AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
                        if (am != null && playing) {
                            am.requestAudioFocus(null, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN);
                        }
                    } catch (Exception ignored) {}
                    try {
                        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                        if (playing) {
                            if (wakeLock == null && pm != null) {
                                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "TubeYouX:BackgroundAudio");
                                wakeLock.setReferenceCounted(false);
                            }
                            if (wakeLock != null && !wakeLock.isHeld()) {
                                wakeLock.acquire(4 * 60 * 60 * 1000L); // 4h safety max
                            }
                        } else {
                            if (wakeLock != null && wakeLock.isHeld()) {
                                wakeLock.release();
                            }
                        }
                    } catch (Exception e) {
                        Log.w(TAG, "WakeLock toggle error: " + e.getMessage());
                    }
                }
            });
        }

        public void setScreenBrightness(final float brightness) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        WindowManager.LayoutParams lp = getWindow().getAttributes();
                        lp.screenBrightness = Math.max(0.01f, Math.min(1.0f, brightness));
                        getWindow().setAttributes(lp);
                    } catch (Exception e) {
                        Log.w(TAG, "Error setting screen brightness: " + e.getMessage());
                    }
                }
            });
        }

        public void setMediaVolume(final float volumeFraction) {
            try {
                AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
                if (am != null) {
                    int max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
                    int target = Math.round(Math.max(0f, Math.min(1f, volumeFraction)) * max);
                    am.setStreamVolume(AudioManager.STREAM_MUSIC, target, 0);
                }
            } catch (Exception e) {
                Log.w(TAG, "Error setting media volume: " + e.getMessage());
            }
        }

        public void openGoogleSync() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        startGoogleSyncDialog();
                    } catch (Exception e) {
                        Log.e(TAG, "Error opening Google Sync: " + e.getMessage(), e);
                    }
                }
            });
        }
    }

    private Dialog syncDialog;

    private boolean isChannelsUrl(String url) {
        if (url == null) return false;
        // Never trigger on Google Accounts / login endpoints
        if (url.contains("accounts.google.com") || url.contains("accounts.youtube.com") 
            || url.contains("ServiceLogin") || url.contains("signin/identifier") 
            || url.contains("CheckCookie") || url.contains("v3/signin")) {
            return false;
        }
        // Must be on YouTube
        boolean isYT = url.contains("m.youtube.com") || url.contains("www.youtube.com") || url.contains("youtube.com");
        if (!isYT) return false;
        // Must be specifically on the channels or subscriptions endpoint
        return url.contains("/feed/channels") || url.contains("/feed/subscriptions");
    }

    private void startGoogleSyncDialog() {
        if (isFinishing() || isDestroyed()) return;
        if (syncDialog != null && syncDialog.isShowing()) {
            syncDialog.dismiss();
        }

        syncDialog = new Dialog(this, android.R.style.Theme_DeviceDefault_NoActionBar_Fullscreen);
        syncDialog.requestWindowFeature(Window.FEATURE_NO_TITLE);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor("#000000"));
        root.setLayoutParams(new ViewGroup.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, 
            ViewGroup.LayoutParams.MATCH_PARENT
        ));

        // Top App Bar
        LinearLayout topBar = new LinearLayout(this);
        topBar.setOrientation(LinearLayout.HORIZONTAL);
        topBar.setGravity(Gravity.CENTER_VERTICAL);
        topBar.setBackgroundColor(Color.parseColor("#000000"));
        int padH = (int) (14 * getResources().getDisplayMetrics().density);
        int padV = (int) (10 * getResources().getDisplayMetrics().density);
        topBar.setPadding(padH, padV, padH, padV);

        final TextView titleView = new TextView(this);
        titleView.setText("Sign in with Google");
        titleView.setTextColor(Color.WHITE);
        titleView.setTextSize(15f);
        titleView.setTypeface(Typeface.DEFAULT_BOLD);
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1.0f);
        topBar.addView(titleView, titleLp);

        // "Import Channels" button in the top bar (manual trigger & confirmation)
        final TextView importBtn = new TextView(this);
        importBtn.setText("Import Channels");
        importBtn.setTextColor(Color.WHITE);
        importBtn.setTextSize(13f);
        importBtn.setTypeface(Typeface.DEFAULT_BOLD);
        importBtn.setBackgroundColor(Color.parseColor("#CC0000"));
        int btnPadH = (int) (12 * getResources().getDisplayMetrics().density);
        int btnPadV = (int) (6 * getResources().getDisplayMetrics().density);
        importBtn.setPadding(btnPadH, btnPadV, btnPadH, btnPadV);
        importBtn.setVisibility(View.GONE);
        LinearLayout.LayoutParams importLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        importLp.setMargins(0, 0, (int) (10 * getResources().getDisplayMetrics().density), 0);
        topBar.addView(importBtn, importLp);

        TextView closeBtn = new TextView(this);
        closeBtn.setText("✕");
        closeBtn.setTextColor(Color.parseColor("#AAAAAA"));
        closeBtn.setTextSize(20f);
        int closePad = (int) (6 * getResources().getDisplayMetrics().density);
        closeBtn.setPadding(closePad, closePad, closePad, closePad);
        closeBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                if (syncDialog != null) syncDialog.dismiss();
                if (bridge != null && bridge.getWebView() != null) {
                    bridge.getWebView().evaluateJavascript(
                        "window.__onGoogleSubscriptionsImported && window.__onGoogleSubscriptionsImported(null);", 
                        null
                    );
                }
            }
        });
        topBar.addView(closeBtn);
        root.addView(topBar);

        // Progress bar
        final ProgressBar progressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setIndeterminate(true);
        progressBar.setLayoutParams(new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, 
            (int) (3 * getResources().getDisplayMetrics().density)
        ));
        root.addView(progressBar);

        FrameLayout frameLayout = new FrameLayout(this);
        frameLayout.setLayoutParams(new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, 
            0, 
            1.0f
        ));

        final WebView syncWebView = new WebView(this);
        syncWebView.setLayoutParams(new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, 
            ViewGroup.LayoutParams.MATCH_PARENT
        ));
        WebSettings ws = syncWebView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setDatabaseEnabled(true);
        ws.setSupportZoom(false);
        ws.setUserAgentString("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.6367.113 Mobile Safari/537.36");

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            cookieManager.setAcceptThirdPartyCookies(syncWebView, true);
        }

        final LinearLayout statusOverlay = new LinearLayout(this);
        statusOverlay.setOrientation(LinearLayout.VERTICAL);
        statusOverlay.setGravity(Gravity.CENTER);
        statusOverlay.setBackgroundColor(Color.parseColor("#EE000000"));
        statusOverlay.setVisibility(View.GONE);
        statusOverlay.setLayoutParams(new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, 
            ViewGroup.LayoutParams.MATCH_PARENT
        ));

        ProgressBar spinner = new ProgressBar(this);
        statusOverlay.addView(spinner);

        final TextView statusText = new TextView(this);
        statusText.setText("Connecting to account...");
        statusText.setTextColor(Color.WHITE);
        statusText.setTextSize(14f);
        statusText.setTypeface(Typeface.DEFAULT_BOLD);
        statusText.setPadding(0, padV, 0, 0);
        statusOverlay.addView(statusText);

        frameLayout.addView(syncWebView);
        frameLayout.addView(statusOverlay);
        root.addView(frameLayout);

        syncDialog.setContentView(root);
        syncDialog.setOnDismissListener(new DialogInterface.OnDismissListener() {
            @Override
            public void onDismiss(DialogInterface dialog) {
                try {
                    syncWebView.stopLoading();
                    syncWebView.destroy();
                } catch (Exception ignored) {}
            }
        });

        final boolean[] extracted = new boolean[]{false};
        final boolean[] wasOnAccountsPage = new boolean[]{false};

        importBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                statusText.setText("Extracting subscribed channels...");
                statusOverlay.setVisibility(View.VISIBLE);
                executeChannelExtraction(syncWebView, syncDialog, statusOverlay, statusText, true);
            }
        });

        syncWebView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                super.onPageStarted(view, url, favicon);
                progressBar.setVisibility(View.VISIBLE);
                if (url != null && (url.contains("accounts.google.com") || url.contains("ServiceLogin"))) {
                    wasOnAccountsPage[0] = true;
                    titleView.setText("Sign in with Google");
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                progressBar.setVisibility(View.GONE);
                Log.i(TAG, "Google Sync page finished: " + url);

                if (url == null) return;

                if (url.contains("accounts.google.com") || url.contains("ServiceLogin")) {
                    wasOnAccountsPage[0] = true;
                    titleView.setText("Sign in with Google");
                    statusOverlay.setVisibility(View.GONE);
                    return;
                }

                boolean isYT = url.contains("m.youtube.com") || url.contains("www.youtube.com") || url.contains("youtube.com");
                if (isYT) {
                    titleView.setText("Subscriptions Sync");
                    importBtn.setVisibility(View.VISIBLE);

                    // If redirected to YouTube home page after logging in, redirect to channels feed
                    if (wasOnAccountsPage[0] && (url.equals("https://m.youtube.com/") || url.startsWith("https://m.youtube.com/?"))) {
                        wasOnAccountsPage[0] = false;
                        view.loadUrl("https://m.youtube.com/feed/channels");
                        return;
                    }

                    if (isChannelsUrl(url)) {
                        if (!extracted[0]) {
                            extracted[0] = true;
                            statusText.setText("Reading your subscriptions...");
                            statusOverlay.setVisibility(View.VISIBLE);
                            syncWebView.postDelayed(new Runnable() {
                                @Override
                                public void run() {
                                    executeChannelExtraction(syncWebView, syncDialog, statusOverlay, statusText, false);
                                }
                            }, 1500);
                        }
                    }
                }
            }
        });

        syncWebView.loadUrl("https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fm.youtube.com%2Ffeed%2Fchannels");
        syncDialog.show();
    }

    private void executeChannelExtraction(final WebView syncWebView, final Dialog dialog, final View statusOverlay, final TextView statusText, final boolean isManual) {
        final String extractionScript = 
            "(function() {\n" +
            "  try {\n" +
            "    var channels = [];\n" +
            "    var seen = {};\n" +
            "    function add(id, name, avatar, subs) {\n" +
            "      if (!name || seen[id || name]) return;\n" +
            "      var key = id || name;\n" +
            "      seen[key] = true;\n" +
            "      channels.push({\n" +
            "        id: id || ('ch_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)),\n" +
            "        name: name.trim(),\n" +
            "        avatar: avatar || '',\n" +
            "        subscribers: subs || 'Subscribed'\n" +
            "      });\n" +
            "    }\n" +
            "    if (window.ytInitialData) {\n" +
            "      function walk(o) {\n" +
            "        if (!o || typeof o !== 'object') return;\n" +
            "        var cr = o.channelRenderer || o.compactChannelRenderer || o.gridChannelRenderer;\n" +
            "        if (cr) {\n" +
            "          var id = cr.channelId || (cr.navigationEndpoint && cr.navigationEndpoint.browseEndpoint && cr.navigationEndpoint.browseEndpoint.browseId);\n" +
            "          var name = (cr.title && (cr.title.simpleText || (cr.title.runs && cr.title.runs[0] && cr.title.runs[0].text))) || '';\n" +
            "          var thumbs = cr.thumbnail && cr.thumbnail.thumbnails;\n" +
            "          var avatar = thumbs && thumbs.length > 0 ? thumbs[thumbs.length - 1].url : '';\n" +
            "          if (avatar && avatar.indexOf('//') === 0) avatar = 'https:' + avatar;\n" +
            "          var subs = (cr.subscriberCountText && (cr.subscriberCountText.simpleText || (cr.subscriberCountText.runs && cr.subscriberCountText.runs[0] && cr.subscriberCountText.runs[0].text))) || 'Subscribed';\n" +
            "          if (name) add(id, name, avatar, subs);\n" +
            "        }\n" +
            "        for (var k in o) {\n" +
            "          if (Object.prototype.hasOwnProperty.call(o, k)) walk(o[k]);\n" +
            "        }\n" +
            "      }\n" +
            "      walk(window.ytInitialData);\n" +
            "    }\n" +
            "    var links = document.querySelectorAll('a[href*=\"/@\"], a[href*=\"/channel/\"], ytm-compact-channel-renderer a');\n" +
            "    for (var i = 0; i < links.length; i++) {\n" +
            "      var a = links[i];\n" +
            "      var href = a.getAttribute('href') || '';\n" +
            "      var id = '';\n" +
            "      if (href.indexOf('/channel/') !== -1) {\n" +
            "        id = href.split('/channel/')[1].split('/')[0].split('?')[0];\n" +
            "      } else if (href.indexOf('/@') !== -1) {\n" +
            "        id = 'ch_' + href.split('/@')[1].split('/')[0].split('?')[0];\n" +
            "      }\n" +
            "      var name = a.textContent ? a.textContent.trim() : '';\n" +
            "      var img = a.querySelector('img');\n" +
            "      var avatar = img ? (img.getAttribute('src') || '') : '';\n" +
            "      if (avatar && avatar.indexOf('//') === 0) avatar = 'https:' + avatar;\n" +
            "      if (name && name.length > 1 && name.length < 60) add(id, name, avatar, 'Subscribed');\n" +
            "    }\n" +
            "    return JSON.stringify(channels);\n" +
            "  } catch(e) {\n" +
            "    return JSON.stringify([]);\n" +
            "  }\n" +
            "})();";

        syncWebView.evaluateJavascript(extractionScript, new ValueCallback<String>() {
            @Override
            public void onReceiveValue(final String jsonResult) {
                boolean hasChannels = jsonResult != null 
                    && !jsonResult.equals("\"[]\"") 
                    && !jsonResult.equals("[]") 
                    && !jsonResult.equals("null")
                    && jsonResult.length() > 10;

                if (hasChannels) {
                    if (statusText != null) statusText.setText("Importing channels...");
                    syncWebView.postDelayed(new Runnable() {
                        @Override
                        public void run() {
                            deliverChannelsToApp(jsonResult, dialog);
                        }
                    }, 600);
                } else if (!isManual) {
                    syncWebView.postDelayed(new Runnable() {
                        @Override
                        public void run() {
                            syncWebView.evaluateJavascript(extractionScript, new ValueCallback<String>() {
                                @Override
                                public void onReceiveValue(final String retryResult) {
                                    boolean retryHasChannels = retryResult != null 
                                        && !retryResult.equals("\"[]\"") 
                                        && !retryResult.equals("[]") 
                                        && !retryResult.equals("null")
                                        && retryResult.length() > 10;
                                    if (retryHasChannels) {
                                        if (statusText != null) statusText.setText("Importing channels...");
                                        deliverChannelsToApp(retryResult, dialog);
                                    } else {
                                        // DO NOT CLOSE DIALOG! Let user see YouTube and manually tap Import
                                        if (statusOverlay != null) statusOverlay.setVisibility(View.GONE);
                                    }
                                }
                            });
                        }
                    }, 2200);
                } else {
                    if (statusText != null) statusText.setText("No channels found on this page. Scroll or navigate to Subscriptions.");
                    syncWebView.postDelayed(new Runnable() {
                        @Override
                        public void run() {
                            if (statusOverlay != null) statusOverlay.setVisibility(View.GONE);
                        }
                    }, 2000);
                }
            }
        });
    }

    private void deliverChannelsToApp(final String jsonResult, final Dialog dialog) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    if (dialog != null && dialog.isShowing()) {
                        dialog.dismiss();
                    }
                    if (bridge != null && bridge.getWebView() != null) {
                        String safeJson = jsonResult == null ? "[]" : jsonResult;
                        bridge.getWebView().evaluateJavascript(
                            "window.__onGoogleSubscriptionsImported && window.__onGoogleSubscriptionsImported(" + safeJson + ");", 
                            null
                        );
                    }
                } catch (Exception e) {
                    Log.e(TAG, "Error delivering channels to app: " + e.getMessage(), e);
                }
            }
        });
    }

    void askNotificationPermission(){
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                if (!askedNotifications && hasWindowFocus() && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    askedNotifications=true;
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 101);
                }
            }
    }

    private void updateBackgroundMediaService(boolean playing, String title, String channel, String thumbnailUrl, boolean isLooping) {
        try {
            if(playing)askNotificationPermission();
            Intent intent = new Intent(this, BackgroundAudioService.class);
            intent.setAction(BackgroundAudioService.ACTION_UPDATE);
            intent.putExtra(BackgroundAudioService.EXTRA_TITLE, title != null ? title : "NeXTube Playback");
            intent.putExtra(BackgroundAudioService.EXTRA_CHANNEL, channel != null ? channel : "NeXTube");
            intent.putExtra(BackgroundAudioService.EXTRA_THUMBNAIL_URL, thumbnailUrl != null ? thumbnailUrl : "");
            intent.putExtra(BackgroundAudioService.EXTRA_IS_PLAYING, playing);
            intent.putExtra(BackgroundAudioService.EXTRA_IS_LOOPING, isLooping);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(intent);
            } else {
                startService(intent);
            }
        } catch (Exception e) {
            Log.e(TAG, "Failed updating background audio service: " + e.getMessage(), e);
        }
    }

    private void startBackgroundService(String title, String channel) {
        try {
            Intent intent = new Intent(this, BackgroundAudioService.class);
            intent.setAction(BackgroundAudioService.ACTION_START);
            intent.putExtra(BackgroundAudioService.EXTRA_TITLE, title != null ? title : "NeXTube Playback");
            intent.putExtra(BackgroundAudioService.EXTRA_CHANNEL, channel != null ? channel : "NeXTube");
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(intent);
            } else {
                startService(intent);
            }
        } catch (Exception e) {
            Log.e(TAG, "Failed starting background audio service: " + e.getMessage(), e);
        }
    }

    private void stopBackgroundService() {
        try {
            Intent intent = new Intent(this, BackgroundAudioService.class);
            intent.setAction(BackgroundAudioService.ACTION_STOP);
            startService(intent);
        } catch (Exception e) {
            Log.w(TAG, "Failed stopping background audio service: " + e.getMessage());
        }
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Register only when Capacitor can restrict plugin messages to the main frame.
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            registerPlugin(ScreenPlugin.class);
            registerPlugin(DevicePrivacyPlugin.class);
            registerPlugin(LocalDeckPlugin.class);
            registerPlugin(NativeMediaPlugin.class);
        }
        super.onCreate(savedInstanceState);
        instance = this;
        Log.i(TAG, "MainActivity onCreate called. bridge is: " + this.bridge);
        if (this.bridge != null) {
            this.bridge.setWebViewClient(new CustomBridgeWebViewClient(this.bridge));
            Log.i(TAG, "CustomBridgeWebViewClient successfully set on bridge!");
            if (this.bridge.getWebView() != null) {

                WebSettings settings = this.bridge.getWebView().getSettings();
                settings.setMediaPlaybackRequiresUserGesture(false);
                settings.setJavaScriptEnabled(true);
                settings.setDomStorageEnabled(true);
                // Set desktop user agent so YouTube iframes never render mobile player overlay / stuck action buttons
                settings.setUserAgentString(DESKTOP_USER_AGENT);
            }
        }
    }

    @Override
    public void onDestroy() {
        stopService(new android.content.Intent(this,TransferService.class));
        if (instance == this) {
            instance = null;
        }
        stopBackgroundService();
        if(shield!=null)shield.dismiss();
        super.onDestroy();
        try {
            if (wakeLock != null && wakeLock.isHeld()) {
                wakeLock.release();
            }
        } catch (Exception ignored) {}
    }
}
