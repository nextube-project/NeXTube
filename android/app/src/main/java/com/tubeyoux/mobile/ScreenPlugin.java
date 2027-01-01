package com.tubeyoux.mobile;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "NeXTubeScreen")
public class ScreenPlugin extends Plugin {
    @PluginMethod
    public void control(PluginCall call) {
        MainActivity activity = (MainActivity) getActivity();
        if (activity == null || activity.isFinishing()) {
            call.reject("Activity unavailable");
            return;
        }
        MainActivity.NativeScreenInterface screen = activity.new NativeScreenInterface();
        boolean playing = call.getBoolean("playing", false);
        String title = call.getString("title", "");
        String channel = call.getString("channel", "");
        switch (call.getString("action", "")) {
            case "position":
                activity.runOnUiThread(()->BackgroundAudioService.updatePosition(
                    call.getDouble("position",0.0),call.getDouble("duration",0.0),call.getDouble("speed",1.0)));
                break;
            case "setFullscreen": screen.setFullscreen(call.getBoolean("fullscreen", false)); break;
            case "enterPip": screen.enterPip(); break;
            case "setPipModeType": screen.setPipModeType(call.getString("type", "none")); break;
            case "setVideoPlaying": screen.setVideoPlaying(playing); break;
            case "setVideoPlayingWithDetails": screen.setVideoPlayingWithDetails(playing, title, channel); break;
            case "setMediaNotification":
                screen.setMediaNotification(playing, title, channel, call.getString("thumbnailUrl"),
                    call.getBoolean("isLooping", false));
                break;
            case "setScreenBrightness": screen.setScreenBrightness(call.getDouble("brightness", 0.5).floatValue()); break;
            case "setMediaVolume": screen.setMediaVolume(call.getDouble("volumeFraction", 0.5).floatValue()); break;
            case "openGoogleSync": screen.openGoogleSync(); break;
            default: call.reject("Unknown screen action"); return;
        }
        call.resolve();
    }
}
