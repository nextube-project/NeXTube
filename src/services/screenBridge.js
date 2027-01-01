import { Capacitor, registerPlugin } from '@capacitor/core';

if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('NeXTubeScreen')) {
  const plugin = registerPlugin('NeXTubeScreen');
  const send = (action, args = {}) => plugin.control({ action, ...args })
    .catch(() => console.warn('Screen control unavailable:', action));
  window.AndroidScreen = Object.freeze({
    position:(position,duration,speed)=>send('position',{position,duration,speed}),
    setFullscreen: fullscreen => send('setFullscreen', { fullscreen }),
    enterPip: () => send('enterPip'),
    setPipModeType: type => send('setPipModeType', { type }),
    setVideoPlaying: playing => send('setVideoPlaying', { playing }),
    setVideoPlayingWithDetails: (playing, title, channel) =>
      send('setVideoPlayingWithDetails', { playing, title, channel }),
    setMediaNotification: (playing, title, channel, thumbnailUrl, isLooping) =>
      send('setMediaNotification', { playing, title, channel, thumbnailUrl, isLooping }),
    setScreenBrightness: brightness => send('setScreenBrightness', { brightness }),
    setMediaVolume: volumeFraction => send('setMediaVolume', { volumeFraction }),
    openGoogleSync: () => send('openGoogleSync'),
  });
}
