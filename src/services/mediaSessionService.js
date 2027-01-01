/**
 * TubeYouX Background Audio & Lock-Screen MediaSession Service
 * Integrates with Android & browser system media controls (Lock screen, Notification Shade,
 * Bluetooth headsets, smartwatch, car displays) with metadata, album art, scrubbing, and play/pause.
 */

// Silent WAV base64 string (1-second silent stereo PCM) to anchor Android audio focus
const SILENT_AUDIO_URI = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

class MediaSessionManager {
  constructor() {
    this.keepAliveAudio = null;
    this.currentMetadata = null;
    this.handlers = {};
    this.isInitialized = false;
  }

  init() {
    if (this.isInitialized || typeof window === 'undefined') return;

    try {
      this.keepAliveAudio = document.createElement('audio');
      this.keepAliveAudio.id = 'tubeyoux-background-keepalive';
      this.keepAliveAudio.src = SILENT_AUDIO_URI;
      this.keepAliveAudio.loop = true;
      this.keepAliveAudio.volume = 0.001; // Silent to human ear, active for Android OS
      this.keepAliveAudio.setAttribute('playsinline', 'true');
      this.keepAliveAudio.setAttribute('webkit-playsinline', 'true');
      this.keepAliveAudio.preload = 'auto';
      this.keepAliveAudio.style.display = 'none';
      document.body.appendChild(this.keepAliveAudio);
    } catch (e) {
      console.warn('[MediaSession] Could not create keep-alive audio:', e);
    }

    this.isInitialized = true;
  }

  setMetadata({ title, artist, album = 'TubeYouX', thumbnail }) {
    if (typeof window === 'undefined' || !('mediaSession' in navigator)) return;
    this.init();

    const cleanTitle = title || 'TubeYouX Video';
    const cleanArtist = artist || 'YouTube';
    const artworkList = [];

    if (thumbnail) {
      const sizes = ['96x96', '128x128', '192x192', '256x256', '384x384', '512x512'];
      sizes.forEach((size) => {
        artworkList.push({
          src: thumbnail,
          sizes: size,
          type: 'image/jpeg'
        });
      });
    }

    try {
      if (window.MediaMetadata) {
        navigator.mediaSession.metadata = new window.MediaMetadata({
          title: cleanTitle,
          artist: cleanArtist,
          album: album,
          artwork: artworkList
        });
      }
      this.currentMetadata = { title: cleanTitle, artist: cleanArtist, thumbnail };
    } catch (err) {
      console.warn('[MediaSession] setMetadata error:', err);
    }
  }

  setPlaybackState(isPlaying) {
    if (typeof window === 'undefined' || !('mediaSession' in navigator)) return;
    this.init();

    try {
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';

      // Keep silent audio in sync so Android maintains foreground audio priority
      if (this.keepAliveAudio) {
        if (isPlaying) {
          const playPromise = this.keepAliveAudio.play();
          if (playPromise !== undefined) {
            playPromise.catch(() => {
              // Ignore autoplay restrictions, user interaction will resolve it
            });
          }
        } else {
          this.keepAliveAudio.pause();
        }
      }
    } catch (err) {
      console.warn('[MediaSession] setPlaybackState error:', err);
    }
  }

  setPositionState({ duration = 0, playbackRate = 1.0, position = 0 }) {
    if (typeof window === 'undefined' || !('mediaSession' in navigator)) return;
    if (!('setPositionState' in navigator.mediaSession)) return;

    try {
      if (typeof duration === 'number' && duration > 0 && !isNaN(duration) && !isNaN(position)) {
        const safePos = Math.min(Math.max(0, position), duration);
        const safeRate = typeof playbackRate === 'number' && playbackRate > 0 ? playbackRate : 1.0;
        navigator.mediaSession.setPositionState({
          duration: duration,
          playbackRate: safeRate,
          position: safePos
        });
      }
    } catch {
      // Browsers throw if position > duration or rate <= 0, gracefully ignored
    }
  }

  setHandlers({
    onPlay,
    onPause,
    onSeekBackward,
    onSeekForward,
    onSeekTo,
    onPreviousTrack,
    onNextTrack,
    onStop
  }) {
    if (typeof window === 'undefined' || !('mediaSession' in navigator)) return;
    this.init();

    this.handlers = {
      onPlay,
      onPause,
      onSeekBackward,
      onSeekForward,
      onSeekTo,
      onPreviousTrack,
      onNextTrack,
      onStop
    };

    const actionMap = [
      ['play', () => { this.handlers.onPlay?.(); }],
      ['pause', () => { this.handlers.onPause?.(); }],
      ['stop', () => {
        if (this.handlers.onStop) this.handlers.onStop();
        else this.handlers.onPause?.();
      }],
      ['seekbackward', (details) => {
        const skipTime = details?.seekOffset || 10;
        this.handlers.onSeekBackward?.(skipTime);
      }],
      ['seekforward', (details) => {
        const skipTime = details?.seekOffset || 10;
        this.handlers.onSeekForward?.(skipTime);
      }],
      ['seekto', (details) => {
        if (typeof details?.seekTime === 'number') {
          this.handlers.onSeekTo?.(details.seekTime);
        }
      }],
      ['previoustrack', () => { this.handlers.onPreviousTrack?.(); }],
      ['nexttrack', () => { this.handlers.onNextTrack?.(); }]
    ];

    actionMap.forEach(([action, handler]) => {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // Some actions might not be supported on older devices
      }
    });
  }

  clear() {
    if (typeof window === 'undefined' || !('mediaSession' in navigator)) return;

    try {
      navigator.mediaSession.playbackState = 'none';
      navigator.mediaSession.metadata = null;

      const actions = ['play', 'pause', 'stop', 'seekbackward', 'seekforward', 'seekto', 'previoustrack', 'nexttrack'];
      actions.forEach((act) => {
        try {
          navigator.mediaSession.setActionHandler(act, null);
        } catch { }
      });

      if (this.keepAliveAudio) {
        this.keepAliveAudio.pause();
        this.keepAliveAudio.currentTime = 0;
      }
    } catch (err) {
      console.warn('[MediaSession] clear error:', err);
    }
  }
}

export const mediaSessionService = new MediaSessionManager();
