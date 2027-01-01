import {privateMode} from '../services/profiles'
import {getAppSettings as preferences} from '../services/storageService'
import { PLAYER_ORIGIN, isActivePlayer } from '../services/playerMessages.js';
import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  ThumbsUp,
  ThumbsDown,
  MessageSquare,
  Share2,
  Music2,
  Volume2,
  VolumeX,
  Play,
  RotateCw,
  Search,
  WifiOff,
  FastForward,
  Download,
  X
} from 'lucide-react';
import { fetchLiveShorts, fetchMoreShorts, fetchShortCreator, getCachedShorts } from '../services/youtubeApi';
import {
  isChannelSubscribed,
  toggleSubscription,
  isVideoLiked,
  toggleLikeVideo,
  isVideoDownloaded,
  DEFAULT_AVATAR,
  DEFAULT_AVATAR_FALLBACK
} from '../services/storageService';
import {
  startVideoDownload,
  subscribeDownloads
} from '../services/offlineDownloadService';
import { fetchVideoVotes, formatVoteCount } from '../services/returnDislikeService';

export default function ShortsView({ onOpenComments, onOpenSearch, selectedShort, refreshTrigger }) {
  const [shortsList, setShortsList] = useState(() => {
    if (selectedShort && selectedShort.id) return [selectedShort];
    const cached = getCachedShorts();
    return cached.length > 0 ? cached : [];
  });
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(() => {
    if (selectedShort && selectedShort.id) return false;
    const cached = getCachedShorts();
    return cached.length === 0;
  });
  const [isFetchingMore, setIsFetchingMore] = useState(false);
  const [shortsPage, setShortsPage] = useState(0);
  const [networkError, setNetworkError] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);
  const [toastMsg, setToastMsg] = useState(null);
  const [showDownloadSheet, setShowDownloadSheet] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(null);

  const lastToggleTimeRef = useRef(0);

  // Pull-to-refresh & swipe gesture states
  const [pullDistance, setPullDistance] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [dragOffset, setDragOffset] = useState(0);

  const videoRef = useRef(null);
  const toastTimeoutRef = useRef(null);

  const touchStartYRef = useRef(0);
  const touchStartXRef = useRef(0);
  const touchDeltaYRef = useRef(0);
  const touchDeltaXRef = useRef(0);
  const isSwipingRef = useRef(false);
  const ignoreNextClickRef = useRef(false);

  // 2X Speed Press-and-Hold states (Hold rightmost edge)
  const [isSpeed2xActive, setIsSpeed2xActive] = useState(false);
  const longPressTimerRef = useRef(null);
  const isHolding2xRef = useRef(false);

  // Draggable Shorts Progress Bar
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(60);
  const [isDraggingScrubber, setIsDraggingScrubber] = useState(false);
  const [dragFraction, setDragFraction] = useState(0);
  const isDraggingScrubberRef = useRef(false);
  const durationRef = useRef(60);
  durationRef.current = duration;
  const scrubberContainerRef = useRef(null);

  const lastRealTimeUpdateRef = useRef(0);
  const activeShortIdRef = useRef(null);
  activeShortIdRef.current = shortsList[currentIndex]?.id;

  const prevTimeRef = useRef(0);
  const [isLoopingBack, setIsLoopingBack] = useState(false);

  useEffect(() => {
    if (currentTime < prevTimeRef.current - 1.5) {
      setIsLoopingBack(true);
      const t = setTimeout(() => setIsLoopingBack(false), 50);
      return () => clearTimeout(t);
    }
    prevTimeRef.current = currentTime;
  }, [currentTime]);

  const formatTime = (secs) => {
    if (!secs || isNaN(secs) || secs < 0) return '0:00';
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  useEffect(() => {
    setCurrentTime(0);
    setDuration(60);
    setIsDraggingScrubber(false);
    isDraggingScrubberRef.current = false;
    lastRealTimeUpdateRef.current = 0;
    prevTimeRef.current = 0;
    setIsLoopingBack(true);
    const t = setTimeout(() => setIsLoopingBack(false), 50);
    return () => clearTimeout(t);
  }, [currentIndex]);

  // Synchronized Fallback Progress Ticker:
  // Yields to live stream events when actively arriving, avoids backwards jitter
  useEffect(() => {
    const TICK_INTERVAL = 200;
    const interval = setInterval(() => {
      if (!isPlaying || isDraggingScrubber) return;
      // If real-time stream updates are actively flowing, yield to real time
      if (Date.now() - lastRealTimeUpdateRef.current < 550) return;
      // Never advance if no stream update has arrived yet for this short
      if (lastRealTimeUpdateRef.current === 0) return;

      const speed = isSpeed2xActive ? 2.0 : 1.0;
      const step = (TICK_INTERVAL / 1000) * speed;
      setCurrentTime((prev) => {
        const curDur = durationRef.current || 60;
        const next = prev + step;
        if (next >= curDur) return 0;
        return next;
      });
    }, TICK_INTERVAL);
    return () => clearInterval(interval);
  }, [isPlaying, isDraggingScrubber, isSpeed2xActive]);

  // Only the visible reel owns a decoder. Never infer playback from an iframe load.
  const pausedByUser = useRef(false)
  const [generation,remount] = useState(0)
  const [unavailable,setUnavailable] = useState(false)
  const [ready,setReady] = useState(null)
  const reelId = shortsList[currentIndex]?.id
  const replay = useRef(0)
  const loaded = ready === reelId && !!reelId
  function handleIframeLoaded(id) {
    const frame=document.getElementById('yt-short-iframe-'+id)
    if(!frame || activeShortIdRef.current!==id)return
    frame.contentWindow.postMessage(JSON.stringify({event:'listening',id}),PLAYER_ORIGIN)
    if(!pausedByUser.current)frame.contentWindow.postMessage(JSON.stringify({event:'command',func:'playVideo',args:[]}),PLAYER_ORIGIN)
  }
  useEffect(()=>{
    replay.current=0
    pausedByUser.current=false
    setIsPlaying(true)
    setReady(null)
    setUnavailable(false)
  },[reelId])
  function retryReel(){
    pausedByUser.current=false
    setUnavailable(false)
    setReady(null)
    setIsPlaying(true)
    remount(n=>n+1)
  }
  useEffect(()=>{
    if(!reelId || loaded || unavailable || pausedByUser.current)return
    const timers=[450,1500,3500].map(ms=>setTimeout(()=>{
      if(!pausedByUser.current)handleIframeLoaded(reelId)
    },ms))
    timers.push(setTimeout(()=>{
      if(pausedByUser.current)return
      if(!replay.current++ && navigator.onLine)retryReel()
      else setUnavailable(true)
    },8500))
    return ()=>timers.forEach(clearTimeout)
  },[reelId,generation,loaded,unavailable,isPlaying])

  // Preload next short's thumbnail for instant zero-lag swipe transitions
  useEffect(() => {
    const nextShort = shortsList[currentIndex + 1];
    if (!preferences().dataSaver && nextShort?.thumbnail) {
      const img = new Image();
      img.src = nextShort.thumbnail;
      if(navigator.connection?.saveData)return
      const hint=document.createElement('link')
      hint.rel='prefetch'
      hint.as='document'
      hint.href='https://www.youtube-nocookie.com/embed/'+nextShort.id+'?autoplay=1&mute=1&controls=0&disablekb=1&fs=0&iv_load_policy=3&showinfo=0&modestbranding=1&rel=0&playsinline=1&enablejsapi=1&origin='+encodeURIComponent(window.location.origin)
      if(!nextShort.videoUrl)document.head.appendChild(hint)
      const media=nextShort.videoUrl?document.createElement('video'):null
      if(media){media.preload='metadata';media.src=nextShort.videoUrl}
      return ()=>{hint.remove();if(media){media.removeAttribute('src');media.load()}}
    }
  }, [currentIndex, shortsList]);

  // Track download progress for the currently active short
  useEffect(() => {
    const unsub = subscribeDownloads((downloads) => {
      const activeShort = shortsList[currentIndex];
      if (!activeShort) return;
      const match = downloads.find(d => d.id === activeShort.id);
      if (match && ['queued','downloading','saving','paused'].includes(match.status)) {
        setDownloadProgress(match.status==='queued'?'Queued':match.status==='saving'?'Saving…':match.status==='paused'?'Paused':match.progress==null?match.fileSize:match.progress+'%');
      } else {
        setDownloadProgress(null);
      }
    });
    return unsub;
  }, [shortsList, currentIndex]);

  const showToast = (msg) => {
    setToastMsg(msg);
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    toastTimeoutRef.current = setTimeout(() => setToastMsg(null), 2500);
  };

  // If a specific short was passed from Search or ShortsShelf, jump to it or prepend it
  useEffect(() => {
    if (selectedShort && selectedShort.id) {
      queueMicrotask(() => {
        setShortsList((prev) => {
          const existingIdx = prev.findIndex(s => s.id === selectedShort.id);
          if (existingIdx !== -1) {
            setCurrentIndex(existingIdx);
            return prev;
          }
          setCurrentIndex(0);
          return [selectedShort, ...prev];
        });
        setIsPlaying(true);
      });
    }
  }, [selectedShort]);

  // Load live shorts (initial or reload)
  const loadShorts = useCallback(async (forceRefresh = false) => {
    if (forceRefresh) {
      setIsRefreshing(true);
    } else {
      setShortsList((prev) => {
        if (prev.length === 0) setIsLoading(true);
        return prev;
      });
    }
    setNetworkError(false);

    try {
      const live = await fetchLiveShorts(forceRefresh);
      if (live && live.length > 0) {
        if (selectedShort) {
          const others = live.filter(s => s.id !== selectedShort.id);
          setShortsList([selectedShort, ...others]);
          setCurrentIndex(0);
        } else {
          setShortsList(live);
        }
        if (forceRefresh) {
          setCurrentIndex(0);
          setShortsPage(0);
        }
        setNetworkError(false);
      } else {
        setShortsList((prev) => {
          if (prev.length === 0) setNetworkError(true);
          return prev;
        });
      }
    } catch {
      setShortsList((prev) => {
        if (prev.length === 0) setNetworkError(true);
        return prev;
      });
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [selectedShort]);

  // Initial mount
  useEffect(() => {
    queueMicrotask(() => {
      loadShorts(false);
    });

    // Notify Android activity of Shorts playback and 9:16 PiP aspect ratio
    try {
      if (window.AndroidScreen?.setVideoPlaying) {
        window.AndroidScreen.setVideoPlaying(true);
      }
      if (window.AndroidScreen?.setPipModeType) {
        window.AndroidScreen.setPipModeType(preferences().pipEnabled?'shorts':'disabled');
      }
    } catch {}

    return () => {
      try {
        if (window.AndroidScreen?.setPipModeType) {
          window.AndroidScreen.setPipModeType(preferences().pipEnabled?'video':'disabled');
        }
      } catch {}
    };
  }, [loadShorts]);

  // External reload trigger (e.g. user re-taps Shorts bottom nav tab)
  useEffect(() => {
    if (refreshTrigger > 0) {
      queueMicrotask(() => {
        loadShorts(true);
      });
    }
  }, [refreshTrigger, loadShorts]);

  // Infinite scroll: fetch more shorts
  const loadMoreShorts = useCallback(async () => {
    if (isFetchingMore) return;
    setIsFetchingMore(true);
    const nextPage = shortsPage + 1;

    try {
      const more = await fetchMoreShorts(nextPage);
      if (more && more.length > 0) {
        setShortsList((prev) => {
          const existingIds = new Set(prev.map(s => s.id));
          const fresh = more.filter(s => !existingIds.has(s.id));
          return fresh.length > 0 ? [...prev, ...fresh] : prev;
        });
        setShortsPage(nextPage);
      }
    } catch (e) {
      console.warn('Failed to load more shorts:', e);
    } finally {
      setIsFetchingMore(false);
    }
  }, [isFetchingMore, shortsPage]);

  const currentShort = shortsList[currentIndex];

  // Resolve real creator name via oEmbed if missing or generic
  useEffect(() => {
    let isMounted = true;
    if (currentShort?.id) {
      const currentName = currentShort.channel?.name || '';
      if (!currentName || currentName === 'YouTube Shorts' || currentName === 'Shorts Creator' || currentName === 'YouTube Creator') {
        fetchShortCreator(currentShort.id).then((creator) => {
          if (isMounted && creator?.name) {
            setShortsList((prev) => prev.map((s, idx) => {
              if (idx === currentIndex) {
                return {
                  ...s,
                  title: creator.title || s.title,
                  channel: {
                    ...s.channel,
                    name: creator.name,
                    avatar: `https://ui-avatars.com/api/?name=${encodeURIComponent(creator.name)}&background=e50914&color=fff&bold=true`
                  }
                };
              }
              return s;
            }));
          }
        }).catch(() => { });
      }
    }
    return () => { isMounted = false; };
  }, [currentShort?.id, currentIndex, currentShort?.channel?.name]);

  // Return YouTube Dislike (RYD) votes for active and adjacent Shorts
  const [shortVotesMap, setShortVotesMap] = useState({});

  useEffect(() => {
    let isMounted = true;
    if (currentShort?.id) {
      const sId = currentShort.id;
      if (preferences().dislikeCounts && !shortVotesMap[sId]) {
        fetchVideoVotes(sId).then((votes) => {
          if (isMounted && votes) {
            setShortVotesMap((prev) => ({ ...prev, [sId]: votes }));
          }
        }).catch(() => {});
      }
    }
    return () => { isMounted = false; };
  }, [currentShort?.id, shortVotesMap]);

  // Auto-loop short video when YouTube embed finishes (state 0 / ended) & sync play state
  useEffect(() => {
    const handleMsg = (e) => {
      try {
        const d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
        if (!d) return;

        const cur = shortsList[currentIndex];
        if (!cur?.id) return;
        const activeEl = document.getElementById(`yt-short-iframe-${cur.id}`);

        // STRICT GUARDS: If message came from another iframe or belongs to another videoId, discard!
        if (!isActivePlayer(e, activeEl)) {
          return;
        }
        if (d.videoId && d.videoId !== cur.id) {
          return;
        }

        if(d.event==='onError'){setUnavailable(true);return}
        if(d.type==='tubeYouX_timeupdate' && d.paused===false && d.currentTime>0){
          setReady(cur.id);setIsPlaying(true);setUnavailable(false)
        }
        // Capture time and duration updates from bridge postMessage
        if (d?.type === 'tubeYouX_timeupdate') {
          if (typeof d.currentTime === 'number' && !isDraggingScrubberRef.current) {
            lastRealTimeUpdateRef.current = Date.now();
            setCurrentTime(d.currentTime);
          }
          if (typeof d.duration === 'number' && d.duration > 0) {
            setDuration(d.duration);
          }
        }
        if (d?.info?.currentTime !== undefined && !isDraggingScrubberRef.current) {
          lastRealTimeUpdateRef.current = Date.now();
          setCurrentTime(d.info.currentTime);
        }
        if (d?.info?.duration !== undefined && d.info.duration > 0) {
          setDuration(d.info.duration);
        }

        const state = d?.info?.playerState !== undefined ? d.info.playerState : d?.info;

        // Ensure active short is unmuted when player is ready or begins playing
        if (d?.event === 'onReady' || d?.event === 'initialDelivery' || state === 1) {
          if (cur?.id && !isMuted) {
            if (activeEl?.contentWindow) {
              try {
                activeEl.contentWindow.postMessage(JSON.stringify({
                  event: 'command',
                  func: 'unMute',
                  args: []
                }), PLAYER_ORIGIN);
                activeEl.contentWindow.postMessage('{"event":"command","func":"unMute","args":""}', PLAYER_ORIGIN);
                activeEl.contentWindow.postMessage(JSON.stringify({
                  event: 'command',
                  func: 'setVolume',
                  args: [100]
                }), PLAYER_ORIGIN);
              } catch {}
            }
          }
        }

        if (d?.event === 'onStateChange' || d?.event === 'infoDelivery') {
          if (state === 1) {
            setIsPlaying(true);
            setReady(cur.id); setUnavailable(false);
          } else if (state === 2 && (pausedByUser.current || lastRealTimeUpdateRef.current>0)) {
            setIsPlaying(false);
          } else if (state === 0) {
            if (activeEl?.contentWindow) {
              activeEl.contentWindow.postMessage(JSON.stringify({
                event: 'command',
                func: 'seekTo',
                args: [0, true]
              }), PLAYER_ORIGIN);
              activeEl.contentWindow.postMessage(JSON.stringify({
                event: 'command',
                func: 'playVideo',
                args: []
              }), PLAYER_ORIGIN);
            }
          }
        }
      } catch { }
    };
    window.addEventListener('message', handleMsg);
    return () => window.removeEventListener('message', handleMsg);
  }, [currentIndex, isMuted, shortsList]);

  // When scrolling to new short, cleanly mute/pause all other iframes and unmute/play active
  useEffect(() => {
    if (shortsList.length === 0 || pausedByUser.current) return;
    const activeShort = shortsList[currentIndex];
    if (!activeShort) return;

    // 1. Mute and pause ALL other iframes to eliminate any potential audio overlap
    shortsList.forEach((s, idx) => {
      if (idx !== currentIndex) {
        const otherEl = document.getElementById(`yt-short-iframe-${s.id}`);
        if (otherEl?.contentWindow) {
          try {
            otherEl.contentWindow.postMessage(JSON.stringify({
              event: 'command',
              func: 'pauseVideo',
              args: []
            }), PLAYER_ORIGIN);
            otherEl.contentWindow.postMessage(JSON.stringify({
              event: 'command',
              func: 'mute',
              args: []
            }), PLAYER_ORIGIN);
          } catch {}
        }
      }
    });

    // 2. Play active video / iframe
    if (videoRef.current) {
      videoRef.current.muted = isMuted;
      videoRef.current.play().catch(() => { });
    }

    const activeEl = document.getElementById(`yt-short-iframe-${activeShort.id}`);
    if (activeEl?.contentWindow) {
      try {
        if (!isMuted) {
          activeEl.contentWindow.postMessage(JSON.stringify({
            event: 'command',
            func: 'unMute',
            args: []
          }), PLAYER_ORIGIN);
        } else {
          activeEl.contentWindow.postMessage(JSON.stringify({
            event: 'command',
            func: 'mute',
            args: []
          }), PLAYER_ORIGIN);
        }
        activeEl.contentWindow.postMessage(JSON.stringify({
          event: 'command',
          func: 'playVideo',
          args: []
        }), PLAYER_ORIGIN);
      } catch {}
    }
  }, [currentIndex, isMuted, shortsList]);

  const isLiked = isVideoLiked(currentShort?.id);
  const [dislikedMap, setDislikedMap] = useState({});
  const isDisliked = Boolean(dislikedMap[currentShort?.id]);
  const isSubscribed = isChannelSubscribed(currentShort?.channel?.name);

  const handleNext = () => {
    if (currentIndex < shortsList.length - 1) {
      const curEl = document.getElementById(`yt-short-iframe-${shortsList[currentIndex]?.id}`);
      if (curEl?.contentWindow) {
        try {
          curEl.contentWindow.postMessage(JSON.stringify({
            event: 'command',
            func: 'pauseVideo',
            args: []
          }), PLAYER_ORIGIN);
          curEl.contentWindow.postMessage(JSON.stringify({
            event: 'command',
            func: 'mute',
            args: []
          }), PLAYER_ORIGIN);
        } catch {}
      }
      if (videoRef.current) {
        videoRef.current.pause();
      }
      const next = currentIndex + 1;
      setCurrentIndex(next);
      setCurrentTime(0);
      lastRealTimeUpdateRef.current = 0;
      prevTimeRef.current = 0;
      setIsLoopingBack(true);
      setTimeout(() => setIsLoopingBack(false), 50);
      setIsPlaying(true);
      setDragOffset(0);
      if (next >= shortsList.length - 3) {
        loadMoreShorts();
      }
    } else { setDragOffset(0); loadMoreShorts(); }
  };

  const handlePrev = () => {
    if (currentIndex > 0) {
      const curEl = document.getElementById(`yt-short-iframe-${shortsList[currentIndex]?.id}`);
      if (curEl?.contentWindow) {
        try {
          curEl.contentWindow.postMessage(JSON.stringify({
            event: 'command',
            func: 'pauseVideo',
            args: []
          }), PLAYER_ORIGIN);
          curEl.contentWindow.postMessage(JSON.stringify({
            event: 'command',
            func: 'mute',
            args: []
          }), PLAYER_ORIGIN);
        } catch {}
      }
      if (videoRef.current) {
        videoRef.current.pause();
      }
      setCurrentIndex(prev => prev - 1);
      setCurrentTime(0);
      lastRealTimeUpdateRef.current = 0;
      prevTimeRef.current = 0;
      setIsLoopingBack(true);
      setTimeout(() => setIsLoopingBack(false), 50);
      setIsPlaying(true);
      setDragOffset(0);
    }
  };

  function requestDownload(short){
    if(privateMode)return showToast('Exit incognito to download')
    const q=preferences().downloadQuality
    if(q==='Ask'||isVideoDownloaded(short.id)||downloadProgress!==null)return setShowDownloadSheet(true)
    startVideoDownload(short,q)
  }

  const togglePlay = (e) => {
    if (e) {
      e.stopPropagation();
    }
    const now = Date.now();
    if (now - lastToggleTimeRef.current < 280) return;
    lastToggleTimeRef.current = now;

    const next = !isPlaying;
    pausedByUser.current=!next;
    setIsPlaying(next);
    if (videoRef.current) {
      if (next) videoRef.current.play().catch(() => { });
      else videoRef.current.pause();
    }
    const curEl = document.getElementById(`yt-short-iframe-${shortsList[currentIndex]?.id}`);
    if (curEl?.contentWindow) {
      const cmd = next ? 'playVideo' : 'pauseVideo';
      curEl.contentWindow.postMessage(JSON.stringify({
        event: 'command',
        func: cmd,
        args: []
      }), PLAYER_ORIGIN);
      curEl.contentWindow.postMessage(`{"event":"command","func":"${cmd}","args":""}`, PLAYER_ORIGIN);
    }
  };

  const toggleMute = (e) => {
    if (e) e.stopPropagation();
    const next = !isMuted;
    setIsMuted(next);
    if (videoRef.current) {
      videoRef.current.muted = next;
    }
    const curEl = document.getElementById(`yt-short-iframe-${shortsList[currentIndex]?.id}`);
    if (curEl?.contentWindow) {
      curEl.contentWindow.postMessage(JSON.stringify({
        event: 'command',
        func: next ? 'mute' : 'unMute',
        args: []
      }), PLAYER_ORIGIN);
    }
    showToast(next ? 'Muted' : 'Unmuted');
  };

  // Scrubber Seeking Calculations
  const calcSeekFraction = (clientX) => {
    if (!scrubberContainerRef.current) return 0;
    const rect = scrubberContainerRef.current.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    const offsetX = clientX - rect.left;
    return Math.max(0, Math.min(1, offsetX / rect.width));
  };

  const applySeek = (fraction) => {
    const curDur = durationRef.current || 60;
    const targetSeconds = fraction * curDur;
    setCurrentTime(targetSeconds);

    if (videoRef.current) {
      try {
        videoRef.current.currentTime = targetSeconds;
      } catch {}
    }

    const cur = shortsList[currentIndex];
    if (cur?.id) {
      const activeEl = document.getElementById(`yt-short-iframe-${cur.id}`);
      if (activeEl?.contentWindow) {
        try {
          activeEl.contentWindow.postMessage(JSON.stringify({
            event: 'command',
            func: 'seekTo',
            args: [targetSeconds, true]
          }), PLAYER_ORIGIN);
          activeEl.contentWindow.postMessage(`{"event":"command","func":"seekTo","args":[${targetSeconds},true]}`, PLAYER_ORIGIN);
        } catch {}
      }
    }
  };

  const handleScrubberTouchStart = (e) => {
    e.stopPropagation();
    const touch = e.touches[0];
    const frac = calcSeekFraction(touch.clientX);
    isDraggingScrubberRef.current = true;
    setIsDraggingScrubber(true);
    setDragFraction(frac);
  };

  const handleScrubberTouchMove = (e) => {
    e.stopPropagation();
    if (!isDraggingScrubberRef.current) return;
    const touch = e.touches[0];
    const frac = calcSeekFraction(touch.clientX);
    setDragFraction(frac);
  };

  const handleScrubberTouchEnd = (e) => {
    e.stopPropagation();
    if (!isDraggingScrubberRef.current) return;
    isDraggingScrubberRef.current = false;
    setIsDraggingScrubber(false);
    applySeek(dragFraction);
  };

  const handleScrubberMouseDown = (e) => {
    e.stopPropagation();
    const frac = calcSeekFraction(e.clientX);
    isDraggingScrubberRef.current = true;
    setIsDraggingScrubber(true);
    setDragFraction(frac);

    const onMouseMove = (moveEvt) => {
      moveEvt.stopPropagation();
      const f = calcSeekFraction(moveEvt.clientX);
      setDragFraction(f);
    };

    const onMouseUp = (upEvt) => {
      upEvt.stopPropagation();
      isDraggingScrubberRef.current = false;
      setIsDraggingScrubber(false);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      const finalFrac = calcSeekFraction(upEvt.clientX);
      applySeek(finalFrac);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  // Full Touch Drag, 2X Hold & Vertical Swipe Handling
  const handleTouchStart = (e) => {
    if (e.target?.closest?.('button, .shorts-right-actions, .shorts-top-bar, .shorts-bottom-overlay, .shorts-progress-bar-container')) {
      return;
    }
    const touch = e.touches[0];
    touchStartYRef.current = touch.clientY;
    touchStartXRef.current = touch.clientX;
    touchDeltaYRef.current = 0;
    touchDeltaXRef.current = 0;
    isSwipingRef.current = false;

    // Detect Press-and-Hold on Right Edge for 2X Playback
    if (touch.clientX > window.innerWidth * 0.65) {
      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = setTimeout(() => {
        isHolding2xRef.current = true;
        setIsSpeed2xActive(true);
        if (videoRef.current) {
          videoRef.current.playbackRate = 2.0;
        }
        const curEl = document.getElementById(`yt-short-iframe-${shortsList[currentIndex]?.id}`);
        if (curEl?.contentWindow) {
          curEl.contentWindow.postMessage(JSON.stringify({
            event: 'command',
            func: 'setPlaybackRate',
            args: [2]
          }), PLAYER_ORIGIN);
        }
      }, 260);
    }
  };

  const handleTouchMove = (e) => {
    if (e.target?.closest?.('button, .shorts-right-actions, .shorts-top-bar, .shorts-bottom-overlay, .shorts-progress-bar-container')) {
      return;
    }
    const touch = e.touches[0];
    const dy = touch.clientY - touchStartYRef.current;
    const dx = touch.clientX - touchStartXRef.current;
    touchDeltaYRef.current = dy;
    touchDeltaXRef.current = dx;

    if (Math.abs(dy) > 10 || Math.abs(dx) > 10) {
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      isSwipingRef.current = true;
    }

    if (!isHolding2xRef.current) {
      if (currentIndex === 0 && dy > 0) {
        setPullDistance(Math.min(dy * 0.45, 80));
        setDragOffset(dy * 0.35);
      } else {
        setDragOffset(dy);
      }
    }
  };

  const handleTouchEnd = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }

    // Release 2X Hold immediately back to 1.0X normal speed
    if (isHolding2xRef.current) {
      isHolding2xRef.current = false;
      setIsSpeed2xActive(false);
      if (videoRef.current) {
        videoRef.current.playbackRate = 1.0;
      }
      const curEl = document.getElementById(`yt-short-iframe-${shortsList[currentIndex]?.id}`);
      if (curEl?.contentWindow) {
        curEl.contentWindow.postMessage(JSON.stringify({
          event: 'command',
          func: 'setPlaybackRate',
          args: [1]
        }), PLAYER_ORIGIN);
      }
      ignoreNextClickRef.current = true;
      setTimeout(() => { ignoreNextClickRef.current = false; }, 300);
      return;
    }

    const dy = touchDeltaYRef.current;
    const dx = touchDeltaXRef.current;

    // Pull to refresh check at top
    if (currentIndex === 0 && dy > 60) {
      loadShorts(true);
      return;
    }

    setPullDistance(0);

    // Swipe Up -> Next Short
    if (dy < -55 && Math.abs(dy) > Math.abs(dx)) {
      handleNext();
      return;
    }

    // Swipe Down -> Previous Short
    if (dy > 55 && Math.abs(dy) > Math.abs(dx)) {
      handlePrev();
      return;
    }

    setDragOffset(0);

    // Clean Tap -> ONLY Play / Pause
    if (!isSwipingRef.current || (Math.abs(dy) < 10 && Math.abs(dx) < 10)) {
      togglePlay();
      ignoreNextClickRef.current = true;
      setTimeout(() => {
        ignoreNextClickRef.current = false;
      }, 350);
    }
  };

  const handleToggleLike = (e) => {
    if (e) e.stopPropagation();
    if (!currentShort) return;
    const next = toggleLikeVideo(currentShort);
    if (isDisliked) {
      setDislikedMap(prev => ({ ...prev, [currentShort.id]: false }));
    }
    showToast(next ? 'Added to Liked videos' : 'Removed from Liked videos');
  };

  const handleToggleDislike = (e) => {
    if (e) e.stopPropagation();
    if (!currentShort) return;
    setDislikedMap(prev => ({ ...prev, [currentShort.id]: !prev[currentShort.id] }));
    if (isLiked) {
      toggleLikeVideo(currentShort);
    }
  };

  const handleToggleSubscribe = (e) => {
    if (e) e.stopPropagation();
    if (!currentShort?.channel) return;
    const next = toggleSubscription(currentShort.channel);
  };

  const handleShare = (e) => {
    if (e) e.stopPropagation();
    if (!currentShort) return;
    const shortUrl = `https://youtube.com/shorts/${currentShort.id}`;
    if (navigator.share) {
      navigator.share({
        title: currentShort.title,
        text: `Watch ${currentShort.title} on NeXTube`,
        url: shortUrl,
      }).catch(() => { });
    } else {
      navigator.clipboard?.writeText(shortUrl);
      showToast('Link copied to clipboard!');
    }
  };

  // 1. Loading State Screen
  if (isLoading && shortsList.length === 0) {
    return (
      <div className="shorts-container" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: '#000' }}>
        <div className="feed-spinner" style={{ width: 36, height: 36, marginBottom: 16 }} />
        <span style={{ color: 'var(--yt-text-secondary)', fontSize: 14 }}>Loading Shorts...</span>
      </div>
    );
  }

  // 2. Offline / No Internet Screen
  if (shortsList.length === 0 || networkError) {
    return (
      <div className="shorts-container" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: '#000000', padding: 24, textAlign: 'center' }}>
        <div className="yt-no-internet-icon-circle">
          <WifiOff size={44} color="#aaa" />
        </div>
        <h3 className="yt-no-internet-title">Connect to the internet</h3>
        <p className="yt-no-internet-desc">
          You're offline. Check your connection or tap retry to load Shorts.
        </p>
        <button className="yt-retry-btn" onClick={() => loadShorts(true)}>
          <RotateCw size={16} />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  return (
    <div
      className="shorts-container"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      style={{ touchAction: 'pan-y' }}
    >
      {/* Toast Banner */}
      {toastMsg && (
        <div className="yt-clean-toast">
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Pull-To-Refresh Indicator at Top */}
      {(pullDistance > 0 || isRefreshing) && (
        <div
          className="shorts-pull-indicator"
          style={{
            opacity: Math.min((pullDistance / 50), 1),
            transform: `translateX(-50%) translateY(${Math.min(pullDistance * 0.5, 30)}px)`
          }}
        >
          <RotateCw size={16} className={isRefreshing ? "spin-disc" : ""} />
          <span>{isRefreshing ? 'Refreshing Shorts...' : pullDistance > 55 ? 'Release to reload' : 'Pull down to reload'}</span>
        </div>
      )}

      {/* Top Header inside Shorts */}
      <div
        className="shorts-top-bar"
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        onTouchEnd={(e) => e.stopPropagation()}
        style={{ justifyContent: 'flex-end' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            className="yt-icon-btn"
            style={{ background: 'rgba(0,0,0,0.45)' }}
            onClick={toggleMute}
            title="Mute / Unmute"
          >
            {isMuted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
          {onOpenSearch && (
            <button
              className="yt-icon-btn"
              style={{ background: 'rgba(0,0,0,0.45)' }}
              onClick={onOpenSearch}
              title="Search"
            >
              <Search size={18} />
            </button>
          )}
          <button
            className="yt-icon-btn"
            style={{ background: 'rgba(0,0,0,0.45)' }}
            onClick={() => loadShorts(true)}
            title="Reload Shorts"
          >
            <RotateCw size={18} />
          </button>
        </div>
      </div>

      {/* Vertical Continuous Sliding Reel Track */}
      <div
        className="shorts-slider-track"
        style={{
          display: 'flex',
          flexDirection: 'column',
          width: '100%',
          height: '100%',
          transform: `translateY(calc(${-currentIndex * 100}% + ${dragOffset}px))`,
          transition: dragOffset === 0 ? 'transform 0.28s cubic-bezier(0.2, 0.9, 0.3, 1)' : 'none'
        }}
      >
        {shortsList.map((short, idx) => {
          const isActive = idx === currentIndex;

          if (!isActive) {
            return (
              <div
                key={short.id || idx}
                style={{ width: '100%', height: '100%', flexShrink: 0, position: 'relative', background: '#000' }}
              >
                <img
                  src={short.thumbnail}
                  alt={short.title}
                  className="shorts-video-bg"
                  style={{ objectFit: 'cover' }}
                  loading="lazy"
                />
              </div>
            );
          }

          return (
            <div
              key={short.id || idx}
              className={`shorts-reel-item ${isActive ? 'active-short' : ''}`}
              onClick={(e) => {
                if (ignoreNextClickRef.current) return;
                if (isActive) togglePlay(e);
              }}
              style={{ width: '100%', height: '100%', flexShrink: 0, position: 'relative' }}
            >
              {/* Media Content: Active video plays, while Next short preloads in advance */}
              {short.videoUrl ? (
                <div className="shorts-media-cropper" style={{ position: 'relative' }}>
                  <video
                    ref={isActive ? videoRef : null}
                    key={short.id+'-'+generation}
                    src={short.videoUrl}
                    poster={short.thumbnail}
                    className="shorts-video-bg"
                    autoPlay={isActive}
                    loop
                    playsInline
                    muted={!isActive || isMuted}
                    preload="auto"
                    onTimeUpdate={(e) => {
                      if (isActive && !isDraggingScrubberRef.current) {
                        setCurrentTime(e.currentTarget.currentTime);
                        if (e.currentTarget.duration) setDuration(e.currentTarget.duration);
                      }
                    }}
                    onLoadedMetadata={(e) => {
                      if (isActive && e.currentTarget.duration) {
                        setDuration(e.currentTarget.duration);
                      }
                    }}
                    onEnded={(e) => {
                      e.currentTarget.currentTime = 0;
                      e.currentTarget.play().catch(() => { });
                    }}
                    onPlaying={() => {setReady(short.id);setUnavailable(false);setIsPlaying(true)}}
                    onError={()=>setUnavailable(true)}
                    onPause={() => { if (isActive) setIsPlaying(false); }}
                  />
                  <img
                    src={short.thumbnail}
                    alt={short.title}
                    className="shorts-video-bg"
                    style={{
                      position: 'absolute',
                      inset: 0,
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      zIndex: 2,
                      opacity: (isActive && loaded) ? 0 : 1,
                      transition: 'opacity 0.28s ease',
                      pointerEvents: 'none'
                    }}
                  />
                </div>
              ) : (
                <div className="shorts-media-cropper" style={{ position: 'relative' }}>
                  {/* Active reel */}
                  <iframe
                    id={`yt-short-iframe-${short.id}`}
                    key={short.id+'-'+generation}
                    src={`https://www.youtube-nocookie.com/embed/${short.id}?autoplay=1&mute=1&controls=0&disablekb=1&fs=0&iv_load_policy=3&showinfo=0&modestbranding=1&rel=0&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(window.location.origin)}`}
                    title={short.title}
                    className="shorts-iframe-scaled"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    style={{ pointerEvents: 'none' }}
                    onLoad={() => handleIframeLoaded(short.id)}
                    loading="eager"
                  />

                  {/* Thumbnail Poster Image on Top (Z-INDEX 2): Fades smoothly ONLY when video is actively playing. ZERO black screen! */}
                  <img
                    src={short.thumbnail}
                    alt={short.title}
                    className="shorts-video-bg"
                    style={{
                      position: 'absolute',
                      inset: 0,
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      zIndex: 2,
                      opacity: (isActive && loaded) ? 0 : 1,
                      transition: 'opacity 0.28s cubic-bezier(0.4, 0, 0.2, 1)',
                      pointerEvents: 'none'
                    }}
                    loading="eager"
                  />

                  {/* Transparent touch shield: intercepts touch events so YouTube mobile controls NEVER display */}
                  <div
                    className="shorts-touch-shield"
                    style={{
                      position: 'absolute',
                      inset: 0,
                      zIndex: 10,
                      background: 'transparent'
                    }}
                  />
                </div>
              )}

              {/* Play/Pause Clean Overlay: NO pause button shown while playing; shows Play icon when paused */}
              {unavailable && <div className="reel-recovery" onTouchStart={e=>e.stopPropagation()} onTouchEnd={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}>
                <span>Couldn’t play this Short</span><div><button onClick={()=>{replay.current=0;retryReel()}}>Retry</button>
                {idx<shortsList.length-1 && <button onClick={handleNext}>Next Short</button>}</div></div>}
              {!loaded && isPlaying && !unavailable && <span className="reel-loading" role="status" aria-label="Loading Short"/>}
              {isActive && !isPlaying && !unavailable && (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    zIndex: 14,
                    background: 'rgba(0,0,0,0.3)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    pointerEvents: 'none'
                  }}
                >
                  <div style={{
                    background: 'rgba(0,0,0,0.65)',
                    borderRadius: '50%',
                    width: 72,
                    height: 72,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxShadow: '0 4px 24px rgba(0,0,0,0.6)',
                    backdropFilter: 'blur(4px)',
                    border: '1px solid rgba(255,255,255,0.2)'
                  }}>
                    <Play size={36} fill="#fff" color="#fff" style={{ marginLeft: 3 }} />
                  </div>
                </div>
              )}

              {/* 2X Speed Press-and-Hold Badge */}
              {isActive && isSpeed2xActive && (
                <div className="yt-speed-hold-badge" style={{ position: 'absolute', top: 76, left: '50%', transform: 'translateX(-50%)', zIndex: 35 }}>
                  <FastForward size={16} fill="#fff" />
                  <span>2X Speed</span>
                </div>
              )}

              {/* Right Action Rail (Touch events isolated so buttons never pause the video) */}
              <div
                className="shorts-right-actions"
                onClick={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                onTouchEnd={(e) => e.stopPropagation()}
              >
                {/* Like */}
                <button
                  className="shorts-action-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isActive) handleToggleLike(e);
                  }}
                  onTouchStart={(e) => e.stopPropagation()}
                  onTouchEnd={(e) => {
                    e.stopPropagation();
                    if (e.cancelable) e.preventDefault();
                    if (isActive) handleToggleLike(e);
                  }}
                >
                  <div className="shorts-action-icon-circle">
                    <ThumbsUp size={22} fill={isActive && isLiked ? '#fff' : 'none'} />
                  </div>
                  <span>
                    {(() => {
                      const v = shortVotesMap[short.id];
                      if (isActive && isLiked) {
                        return v && typeof v.likes === 'number'
                          ? formatVoteCount(v.likes + 1)
                          : 'Liked';
                      }
                      return v?.formattedLikes || short.likes || '48K';
                    })()}
                  </span>
                </button>

                {/* Dislike */}
                <button
                  className="shorts-action-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isActive) handleToggleDislike(e);
                  }}
                  onTouchStart={(e) => e.stopPropagation()}
                  onTouchEnd={(e) => {
                    e.stopPropagation();
                    if (e.cancelable) e.preventDefault();
                    if (isActive) handleToggleDislike(e);
                  }}
                  title={shortVotesMap[short.id] ? `Dislikes: ${shortVotesMap[short.id].dislikes?.toLocaleString()}` : 'Dislike'}
                >
                  <div className="shorts-action-icon-circle">
                    <ThumbsDown size={22} fill={isActive && isDisliked ? '#fff' : 'none'} />
                  </div>
                  <span>
                    {(() => {
                      const v = shortVotesMap[short.id];
                      if (isActive && isDisliked) {
                        return v && typeof v.dislikes === 'number'
                          ? formatVoteCount(v.dislikes + 1)
                          : 'Disliked';
                      }
                      return v?.formattedDislikes || 'Dislike';
                    })()}
                  </span>
                </button>

                {!preferences().hideComments && <>
                <button
                  className="shorts-action-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onOpenComments) onOpenComments(short);
                  }}
                  onTouchStart={(e) => e.stopPropagation()}
                  onTouchEnd={(e) => {
                    e.stopPropagation();
                    if (e.cancelable) e.preventDefault();
                    if (onOpenComments) onOpenComments(short);
                  }}
                >
                  <div className="shorts-action-icon-circle">
                    <MessageSquare size={22} />
                  </div>
                  <span>{short.commentsCount || 'Comments'}</span>
                </button>

                </>}
                {/* Share */}
                <button
                  className="shorts-action-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isActive) handleShare(e);
                  }}
                  onTouchStart={(e) => e.stopPropagation()}
                  onTouchEnd={(e) => {
                    e.stopPropagation();
                    if (e.cancelable) e.preventDefault();
                    if (isActive) handleShare(e);
                  }}
                >
                  <div className="shorts-action-icon-circle">
                    <Share2 size={22} />
                  </div>
                  <span>Share</span>
                </button>

                {/* Download */}
                <button
                  className="shorts-action-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    if(isActive)requestDownload(short);
                  }}
                  onTouchStart={(e) => e.stopPropagation()}
                  onTouchEnd={(e) => {
                    e.stopPropagation();
                    if (e.cancelable) e.preventDefault();
                    if(isActive)requestDownload(short);
                  }}
                  title="Download Short"
                >
                  <div className="shorts-action-icon-circle" style={{
                    color: isVideoDownloaded(short.id) ? 'var(--yt-blue, #3ea6ff)' : downloadProgress !== null ? 'var(--yt-red, #ff0000)' : '#fff'
                  }}>
                    <Download size={22} />
                  </div>
                  <span>{isVideoDownloaded(short.id) ? 'Saved' : downloadProgress !== null ? downloadProgress : 'Download'}</span>
                </button>

                {/* Audio Sound Disc */}
                <div className="shorts-sound-disc" style={{ overflow: 'hidden' }}>
                  <img
                    src={short.channel?.avatar || DEFAULT_AVATAR}
                    alt="audio"
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = DEFAULT_AVATAR_FALLBACK;
                    }}
                  />
                </div>
              </div>

              {/* Bottom Metadata Overlay */}
              <div
                className="shorts-bottom-overlay"
                onClick={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                onTouchMove={(e) => e.stopPropagation()}
                onTouchEnd={(e) => e.stopPropagation()}
              >
                <div className="shorts-channel-badge">
                  <img
                    src={short.channel?.avatar || DEFAULT_AVATAR}
                    alt={short.channel?.name || 'Channel'}
                    style={{ width: 34, height: 34, borderRadius: '50%', objectFit: 'cover' }}
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = DEFAULT_AVATAR_FALLBACK;
                    }}
                  />
                  <span style={{ fontWeight: 700, fontSize: 13, textShadow: '0 1px 3px rgba(0,0,0,0.8)' }}>
                    {short.channel?.name || 'Creator'}
                  </span>
                  <button
                    className={`shorts-sub-btn ${isActive && isSubscribed ? 'subscribed' : ''}`}
                    onClick={isActive ? handleToggleSubscribe : undefined}
                    style={{
                      backgroundColor: isActive && isSubscribed ? '#272727' : '#fff',
                      color: isActive && isSubscribed ? '#fff' : '#000',
                    }}
                  >
                    {isActive && isSubscribed ? 'Subscribed' : 'Subscribe'}
                  </button>
                </div>

                <p className="shorts-caption">{short.title}</p>

                <div className="shorts-sound-ticker">
                  <Music2 size={14} />
                  <span>{short.sound || 'Original Sound'}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Draggable Progress Bar attached directly on top of the bottom section row */}
      <div
        ref={scrubberContainerRef}
        className={`shorts-progress-bar-container ${isDraggingScrubber ? 'dragging' : ''} ${isLoopingBack ? 'no-transition' : ''}`}
        onTouchStart={handleScrubberTouchStart}
        onTouchMove={handleScrubberTouchMove}
        onTouchEnd={handleScrubberTouchEnd}
        onTouchCancel={handleScrubberTouchEnd}
        onMouseDown={handleScrubberMouseDown}
        onClick={(e) => {
          e.stopPropagation();
          const frac = calcSeekFraction(e.clientX);
          applySeek(frac);
        }}
      >
        {isDraggingScrubber && (
          <div className="shorts-progress-drag-tooltip">
            {formatTime(dragFraction * (duration || 60))} / {formatTime(duration || 60)}
          </div>
        )}
        <div className="shorts-progress-track">
          <div
            className="shorts-progress-fill"
            style={{
              width: `${Math.min(100, Math.max(0, (isDraggingScrubber ? dragFraction : (currentTime / (duration || 60))) * 100))}%`
            }}
          >
            <div className="shorts-progress-thumb" />
          </div>
        </div>
      </div>

      {/* Download Quality Selection Bottom Sheet */}
      {showDownloadSheet && (
        <div className="yt-sheet-backdrop" onClick={() => setShowDownloadSheet(false)} style={{ zIndex: 100005 }}>
          <div className="yt-bottom-sheet" onClick={(e) => e.stopPropagation()} style={{ maxHeight: '68%' }}>
            <div className="sheet-handle-bar" />
            <div className="sheet-header-row">
              <span className="sheet-title">Download Short</span>
              <button className="sheet-close-btn" onClick={() => setShowDownloadSheet(false)}>
                <X size={20} />
              </button>
            </div>

            <div style={{ padding: '8px 16px 26px 16px' }}>
              <p style={{ fontSize: 13, color: 'var(--yt-text-secondary)', marginBottom: 14 }}>
                Select download quality for offline & in-device playback:
              </p>

              {[
                { label: 'Full HD (1080p Vertical)', size: '~8.5 MB', res: '1080p FHD' },
                { label: 'High Definition (720p Vertical)', size: '~4.8 MB', res: '720p HD', recommended: true },
                { label: 'Standard (480p)', size: '~2.6 MB', res: '480p SD' },
                { label: 'Audio Only (MP3 / Sound)', size: '~850 KB', res: 'Audio Only' }
              ].map((q) => (
                <div
                  key={q.res}
                  onClick={() => {
                    const currentShort = shortsList[currentIndex];
                    if (currentShort) {
                      if(privateMode){showToast('Exit incognito to download');return}
                      startVideoDownload(currentShort, q.res);
                      setShowDownloadSheet(false);
                    }
                  }}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '12px 14px',
                    borderRadius: 12,
                    marginBottom: 8,
                    background: '#222',
                    cursor: 'pointer',
                    border: q.recommended ? '1px solid var(--yt-red, #ff0000)' : '1px solid #333'
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 14, color: '#fff' }}>{q.label}</div>
                    <div style={{ fontSize: 12, color: 'var(--yt-text-secondary)', marginTop: 2 }}>
                      {q.size} {q.recommended && '• Recommended'}
                    </div>
                  </div>
                  <Download size={18} color={q.recommended ? "var(--yt-red, #ff0000)" : "#fff"} />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
