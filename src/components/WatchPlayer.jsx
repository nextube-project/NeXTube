import {nativeMedia,nativeSource,hasNativeMedia,invalidateSource} from '../services/offlineDownloadService'
import {Deck,NowPlaying,MiniMusic} from './Listening'
import {frameStalled} from '../services/playbackClock.js'
import {registerPlugin as nativePlugin} from '@capacitor/core'
const audioPanel=nativePlugin('DevicePrivacy')
import {RotateCcw as BackTen, RotateCw as AheadTen} from 'lucide-react'
import {sampleSeek,durationSeconds as parseDurationSeconds} from '../services/playbackClock.js'
import {recordProgress} from '../services/storageService'
import {privateMode,profileStore as localStorage} from '../services/profiles.js'
import { PLAYER_ORIGIN, isActivePlayer } from '../services/playerMessages.js';
import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  Shuffle, Repeat1, SkipForward, SkipBack, Heart,
  ThumbsUp,
  ThumbsDown,
  Share2,
  Download,
  Bookmark,
  Bell,
  Settings,
  Play,
  Pause,
  MoreHorizontal,
  RotateCcw,
  RotateCw,
  FastForward,
  Maximize2,
  Minimize2,
  ChevronDown,
  X,
  Gauge,
  Sliders,
  Check,
  Headphones,
  Music,
  Sun,
  Volume1,
  Volume2,
  VolumeX,
  Moon,
  ShieldCheck,
  PictureInPicture2,
  ChevronRight,
  ListOrdered
} from 'lucide-react';
import VideoCard from './VideoCard';
import PlayerSettingsModal from './PlayerSettingsModal';
import BottomNav from './BottomNav';
import ChaptersSheet from './ChaptersSheet';
import SaveToPlaylistSheet from './SaveToPlaylistSheet';
import QueueSheet from './QueueSheet';
import {
  fetchSponsorSegments,
  CATEGORY_COLORS,
  CATEGORY_LABELS
} from '../services/sponsorBlockService';
import {
  parseVideoChapters,
  getCurrentChapter
} from '../services/chaptersService';
import {
  fetchRealYouTubeComments,
  fetchRelatedYouTubeVideos,
  fetchMoreRelatedYouTubeVideos,
  fetchFullVideoDetails
} from '../services/youtubeApi';
import {
  addToWatchHistory,
  isVideoLiked,
  toggleLikeVideo,
  isChannelSubscribed,
  toggleSubscription,
  isVideoDownloaded,
  getAppSettings,
  DEFAULT_AVATAR,
  DEFAULT_AVATAR_FALLBACK
} from '../services/storageService';
import {
  startVideoDownload,
  getOfflinePlayableUrl,
  subscribeDownloads,
  getDownloads
} from '../services/offlineDownloadService';
import {
  recordWatchEvent,
  recordLikeEvent,
  recordSubscribeEvent
} from '../services/recommendationEngine';
import { mediaSessionService } from '../services/mediaSessionService';
import { fetchVideoVotes, formatVoteCount } from '../services/returnDislikeService';

function formatTime(totalSeconds) {
  if (!totalSeconds || isNaN(totalSeconds)) return '0:00';
  const sec = Math.floor(totalSeconds);
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const remainingSecs = sec % 60;
  const padSecs = remainingSecs < 10 ? `0${remainingSecs}` : remainingSecs;
  if (hrs > 0) {
    const padMins = mins < 10 ? `0${mins}` : mins;
    return `${hrs}:${padMins}:${padSecs}`;
  }
  return `${mins}:${padSecs}`;
}

export default function WatchPlayer({
  video,
  isPlayerOpen = true,
  initialTime = 0,
  isExternalHidden = false,
  onMinimize,
  onExpand,
  onClose,
  onSelectVideo,
  onOpenComments, activeTab, onNavigate,
  onOpenChannel,
  onFullscreenChange,
  queue = [],
  onPlayNextInQueue,
  onRemoveFromQueue,
  onReorder,onClearQueue,
  onPlayQueueItem
}) {
  const channelObj = useMemo(() => {
    const raw = video?.channel;
    const name = typeof raw === 'object' && raw !== null ? (raw.name || 'Creator') : (typeof raw === 'string' && raw.trim() ? raw.trim() : 'Creator');
    const avatar = typeof raw === 'object' && raw !== null
      ? (raw.avatar || video?.channelAvatar || video?.thumbnail || DEFAULT_AVATAR)
      : (video?.channelAvatar || video?.thumbnail || DEFAULT_AVATAR);
    const subscribers = (typeof raw === 'object' && raw !== null ? raw.subscribers : null) || video?.channelSubscribers || '1.2M subscribers';
    return { name, avatar, subscribers, id: (typeof raw === 'object' && raw !== null ? raw.id : null) || `ch_${name}` };
  }, [video?.channel, video?.channelAvatar, video?.thumbnail, video?.channelSubscribers]);

  const [isPlaying, setIsPlaying] = useState(true);
  const [shuffle,setShuffle]=useState(false)
  const [music,setMusic]=useState(()=>!!video?.music||!!video?.isAudioOnly||localStorage.getItem('nx.music')==='1')
  useEffect(()=>{setMusic(!!video?.music||!!video?.isAudioOnly||localStorage.getItem('nx.music')==='1')},[video?.id,video?.music])
  const [diagnostics,inspect]=useState(false)
  const debug=useRef({state:'Opening',quality:'Auto'})
  const [attempt,retry]=useState(0)
  const [failed,fail]=useState(false)
  const retries=useRef(0)
  const recoveryStart=useRef(null)
  const [isVideoLoading, setIsVideoLoading] = useState(true);
  const [isLiked, setIsLiked] = useState(() => isVideoLiked(video?.id));
  const [isDisliked, setIsDisliked] = useState(false);
  const [voteData, setVoteData] = useState(null);

  useEffect(() => {
    let isMounted = true;
    if (!video?.id) {
      setVoteData(null);
      return;
    }
    setVoteData(null)
    if(!getAppSettings().dislikeCounts)return
    if(video.local)return
    fetchVideoVotes(video.id).then((votes) => {
      if (isMounted && votes) {
        setVoteData(votes);
      }
    }).catch(() => {});
    return () => { isMounted = false; };
  }, [video?.id]);

  const displayedLikeCount = useMemo(() => {
    if (voteData && typeof voteData.likes === 'number') {
      const net = voteData.likes + (isLiked ? 1 : 0);
      return formatVoteCount(net);
    }
    return video?.likes || 'Like';
  }, [voteData, isLiked, video?.likes]);

  const displayedDislikeCount = useMemo(() => {
    if (voteData && typeof voteData.dislikes === 'number') {
      const net = voteData.dislikes + (isDisliked ? 1 : 0);
      return formatVoteCount(net);
    }
    return null;
  }, [voteData, isDisliked]);

  const currentLikeRatio = useMemo(() => {
    if (!voteData || typeof voteData.likes !== 'number' || typeof voteData.dislikes !== 'number') return null;
    const netLikes = voteData.likes + (isLiked ? 1 : 0);
    const netDislikes = voteData.dislikes + (isDisliked ? 1 : 0);
    const total = netLikes + netDislikes;
    if (total <= 0) return 100;
    return Math.round((netLikes / total) * 100);
  }, [voteData, isLiked, isDisliked]);

  const [isSubscribed, setIsSubscribed] = useState(() => isChannelSubscribed(channelObj.name));
  const [isDownloaded, setIsDownloaded] = useState(() => isVideoDownloaded(video?.id));
  const isSaved = false;
  const [showQueueSheet, setShowQueueSheet] = useState(false);
  useEffect(()=>{
    if(!diagnostics&&!showQueueSheet)return
    const back=e=>{e.preventDefault();inspect(false);setShowQueueSheet(false)}
    window.addEventListener('nx-controls-back',back)
    return ()=>window.removeEventListener('nx-controls-back',back)
  },[diagnostics,showQueueSheet])
  const [showSaveSheet, setShowSaveSheet] = useState(false);

  const [isDescExpanded, setIsDescExpanded] = useState(false);
  const [fullDescription, setFullDescription] = useState(null);

  useEffect(() => {
    let isMounted = true;
    if (!video?.id) {
      setFullDescription(null);
      return;
    }
    if(video.local)return
    fetchFullVideoDetails(video.id).then((details) => {
      if (isMounted && details?.description) {
        setFullDescription(details.description);
      }
    }).catch(() => {});
    return () => { isMounted = false; };
  }, [video?.id]);

  const activeDescription = fullDescription || video?.description || video?.title || '';
  const [showControls, setShowControls] = useState(false);
  const [toastMsg, setToastMsg] = useState(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [offlineStreamUrl, setOfflineStreamUrl] = useState(null);
  const [downloadProgress, setDownloadProgress] = useState(null);
  const [isAudioOnly, setIsAudioOnly] = useState(() => !!video?.isAudioOnly || !!video?.quality?.toLowerCase?.().includes('audio'));

  // Settings & Speed (up to 8x) & Quality
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(()=>getAppSettings().preferredSpeed);
  const [playbackQuality, setPlaybackQuality] = useState(()=>getAppSettings().defaultQuality);
  const [isLooping, setIsLooping] = useState(false);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const showSpeedMenuRef = useRef(false);
  const [showQualityMenu, setShowQualityMenu] = useState(false);
  const showQualityMenuRef = useRef(false);
  const [showQualitySheet, setShowQualitySheet] = useState(false);
  const showControlsRef = useRef(false);

  useEffect(() => {
    showControlsRef.current = showControls;
  }, [showControls]);
  const toggleFullscreen = (e) => {
    if (e) e.stopPropagation();
    const next = !isFullscreen;
    setIsFullscreen(next);
    if (onFullscreenChange) {
      onFullscreenChange(next);
    }
    try {
      if (window.AndroidScreen?.setFullscreen) {
        window.AndroidScreen.setFullscreen(next);
      }
    } catch (err) {
      console.error('Failed to set native fullscreen:', err);
    }
    try {
      if (next) {
        screen.orientation?.lock?.('landscape').catch(() => { });
      } else {
        screen.orientation?.unlock?.();
      }
    } catch { }
  };

  // Sync fullscreen state with window helpers for native hardware back button
  useEffect(() => {
    window.__isPlayerFullscreen = isFullscreen;
    window.__exitPlayerFullscreen = () => {
      setIsFullscreen(false);
      if (onFullscreenChange) onFullscreenChange(false);
      try {
        if (window.AndroidScreen?.setFullscreen) {
          window.AndroidScreen.setFullscreen(false);
        }
      } catch { }
      try {
        screen.orientation?.unlock?.();
      } catch { }
    };
    return () => {
      window.__isPlayerFullscreen = false;
      window.__exitPlayerFullscreen = null;
    };
  }, [isFullscreen, onFullscreenChange]);

  // Clean up native fullscreen when unmounting or closing player
  useEffect(() => {
    return () => {
      try {
        if (window.AndroidScreen?.setFullscreen) {
          window.AndroidScreen.setFullscreen(false);
        }
      } catch { }
      try {
        screen.orientation?.unlock?.();
      } catch { }
    };
  }, []);

  // Floating Miniplayer Dragging State
  const playerRootRef = useRef(null);
  const [pipPosition, setPipPosition] = useState({ x: 0, y: 0 });
  const pipPosRef = useRef({ x: 0, y: 0 });
  const pipDraggingRef = useRef(false);
  const pipStartPosRef = useRef({ x: 0, y: 0 });
  const pipElementStartRef = useRef({ x: 0, y: 0 });
  const pipHasMovedRef = useRef(false);

  // Time & Scrubber State
  const sessionRef=useRef('')
  const rejectedStream=useRef(null)
  useEffect(()=>{rejectedStream.current=null;setFallbackId('')},[video.id])
  const [fallbackId,setFallbackId]=useState('')
  const [engine,setEngine]=useState('')
  const eligible=useMemo(()=>hasNativeMedia()&&!video.local&&
    (!isVideoDownloaded(video.id)||getDownloads().some(d=>d.id===video.id&&d.nativeFile)),[video.id,video.local])
  const useNative=eligible&&fallbackId!==video.id
  function nativeCommand(action,value=0){
    if(sessionRef.current)nativeMedia.control({session:sessionRef.current,action,value}).catch(()=>{})
  }
  const [unusableDirect,skipDirect]=useState(null)
  const activeVideoUrl = offlineStreamUrl || (unusableDirect===video?.id?null:video?.videoUrl);
  const initialDuration = parseDurationSeconds(video?.duration);
  const [mediaDuration, setMediaDuration] = useState(0);
  const duration = mediaDuration > 0 ? mediaDuration : initialDuration;
  const [currentTime, setCurrentTime] = useState(initialTime || 0);
  const progressPct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  const lastRealTimeUpdateRef = useRef(0);
  const isVideoLoadingRef = useRef(isVideoLoading);
  useEffect(() => {
    isVideoLoadingRef.current = isVideoLoading;
  }, [isVideoLoading]);

  const isPlayingRef = useRef(isPlaying);
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  const playbackSpeedRef = useRef(playbackSpeed);
  useEffect(() => {
    playbackSpeedRef.current = playbackSpeed;
  }, [playbackSpeed]);

  const position=useRef(null)
  useEffect(()=>{
    const id=video?.id
    const save=()=>{if(position.current?.seconds>0)recordProgress(id,position.current.percent,position.current.seconds,position.current.music)}
    const timer=setInterval(save,15000)
    window.addEventListener("nx-background",save)
    return ()=>{clearInterval(timer);window.removeEventListener("nx-background",save);save();position.current=null}
  },[video?.id])
  useEffect(()=>{if(duration>0&&!draggingSeek.current&&!pendingSeek.current)position.current={percent:100*currentTime/duration,seconds:currentTime,music}},[currentTime,duration,music])


  // Miniplayer Drag Handlers (hardware accelerated 60fps, keeps within screen bounds)
  const handlePipTouchStart = (e) => {
    e.stopPropagation();
    const touch = e.touches[0];
    pipDraggingRef.current = true;
    pipHasMovedRef.current = false;
    pipStartPosRef.current = { x: touch.clientX, y: touch.clientY };
    pipElementStartRef.current = { ...pipPosition };
    pipPosRef.current = { ...pipPosition };
  };

  const handlePipTouchMove = (e) => {
    e.stopPropagation();
    if (!pipDraggingRef.current) return;
    const touch = e.touches[0];
    const dx = touch.clientX - pipStartPosRef.current.x;
    const dy = touch.clientY - pipStartPosRef.current.y;

    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
      pipHasMovedRef.current = true;
    }

    const pipW = 180;
    const pipH = 101;
    const minX = -(window.innerWidth - pipW - 24);
    const maxX = 12;
    const minY = -(window.innerHeight - pipH - 120);
    const maxY = 24;

    const newX = Math.min(maxX, Math.max(minX, pipElementStartRef.current.x + dx));
    const newY = Math.min(maxY, Math.max(minY, pipElementStartRef.current.y + dy));
    pipPosRef.current = { x: newX, y: newY };

    if (playerRootRef.current) {
      playerRootRef.current.style.transform = `translate(${newX}px, ${newY}px)`;
    }
  };

  const handlePipTouchEnd = (e) => {
    e.stopPropagation();
    pipDraggingRef.current = false;
    setPipPosition(pipPosRef.current);
    if (!pipHasMovedRef.current) {
      handlePipExpand(e);
    }
  };

  // Gesture drag down interactive animation
  const videoBoxRef = useRef(null);
  const [dragY, setDragY] = useState(0);
  const [isGestureDragging, setIsGestureDragging] = useState(false);
  const touchStartYRef = useRef(0);
  const touchStartXRef = useRef(0);
  const touchCurrentYRef = useRef(0);
  const isGestureActiveRef = useRef(false);

  // 2X Speed Press-and-Hold & Double-Tap Seeking states
  const [isSpeed2xActive, setIsSpeed2xActive] = useState(false);
  const longPressTimerRef = useRef(null);
  const isHolding2xRef = useRef(false);
  const preSpeedRef = useRef(1.0);
  const lastTapTimeRef = useRef(0);
  const lastTapXRef = useRef(0);
  const singleTapTimerRef = useRef(null);
  const lastTouchEndTimeRef = useRef(0);
  const [doubleTapFeedback, setDoubleTapFeedback] = useState(null);

  // 1. Native Android PiP state
  const [isInNativePip, setIsInNativePip] = useState(false);

  // 2. Brightness & Volume Gesture HUD
  const [brightnessLevel, setBrightnessLevel] = useState(1.0);
  const [volumeLevel, setVolumeLevel] = useState(1.0);
  const [activeHud, setActiveHud] = useState(null); // 'brightness' | 'volume' | null
  const currentBrightnessRef = useRef(1.0);
  const currentVolumeRef = useRef(1.0);
  const initialBrightnessRef = useRef(1.0);
  const initialVolumeRef = useRef(1.0);
  const gestureTypeRef = useRef(null); // 'minimize' | 'brightness' | 'volume' | null
  const hudTimerRef = useRef(null);

  // 3. SponsorBlock States
  const [sponsorSegments, setSponsorSegments] = useState([]);
  const [isSponsorBlockEnabled, setIsSponsorBlockEnabled] = useState(() => {
    try { return localStorage.getItem('tubeyoux_sponsorblock') !== 'false'; } catch { return true; }
  });
  const [skippedToast, setSkippedToast] = useState(null);
  const lastSkippedUuidRef = useRef(null);
  const ignoreNextVideoSelectUntilRef = useRef(0);
  const lastSpeedHudTapRef = useRef(0);
  const lastQualityHudTapRef = useRef(0);

  // 4. Video Chapters & Key Moments
  const chapters = useMemo(() => {
    return parseVideoChapters(activeDescription, duration);
  }, [activeDescription, duration]);
  const activeChapterInfo = useMemo(() => {
    const res = getCurrentChapter(chapters, currentTime);
    return res?.current || null;
  }, [chapters, currentTime]);

  const chapterSegments = useMemo(() => {
    if (!chapters || chapters.length < 2 || duration <= 0) return null;
    return chapters.map((ch, idx) => {
      const startTime = ch.time;
      const nextTime = idx < chapters.length - 1 ? chapters[idx + 1].time : duration;
      const segDuration = Math.max(0.1, nextTime - startTime);
      const widthPct = (segDuration / duration) * 100;
      return {
        ...ch,
        startTime,
        endTime: nextTime,
        segDuration,
        widthPct
      };
    });
  }, [chapters, duration]);

  const [isChaptersSheetOpen, setIsChaptersSheetOpen] = useState(false);

  // 5. Sleep Timer States
  const [sleepTimerType, setSleepTimerType] = useState('off');
  const [sleepTimerEndTime, setSleepTimerEndTime] = useState(null);
  const [sleepTimerRemaining, setSleepTimerRemaining] = useState(null);

  // Comments Sheet state
  const [showNav,setShowNav]=useState(false)
  const scrollAnchor=useRef(0)
  useEffect(()=>{
    scrollAnchor.current=0
    setShowNav(false)
  },[video.id,isPlayerOpen,music,isFullscreen])
  const [realComments, setRealComments] = useState([]);
  const [isLoadingComments, setIsLoadingComments] = useState(false);

  // Real YouTube Recommended Videos
  const [relatedVideos, setRelatedVideos] = useState([]);
  const [isLoadingRelated, setIsLoadingRelated] = useState(true);
  const [isLoadingMoreRelated, setIsLoadingMoreRelated] = useState(false);
  const [relatedPage, setRelatedPage] = useState(0);


  const iframeRef = useRef(null);
  const videoElementRef = useRef(null);
  const controlsTimeoutRef = useRef(null);
  const toastTimeoutRef = useRef(null);
  const userPausedRef = useRef(false);

  // Check if offline playable Blob URL is available in IndexedDB
  useEffect(() => {
    let active = true;
    let objectUrl
    setOfflineStreamUrl(null)
    setIsAudioOnly(getAppSettings().audioOnlyMode || !!video?.isAudioOnly || !!video?.quality?.toLowerCase().includes('audio'))
    if (!useNative && video?.id && isVideoDownloaded(video.id)) {
      getOfflinePlayableUrl(video.id).then(url => {
        if (!active && url) URL.revokeObjectURL(url)
        if (active && url) {
          objectUrl=url
          setOfflineStreamUrl(url);
          const dls = getDownloads();
          const match = dls.find(d => d.id === video.id && d.status === 'completed');
          if (match && (match.isAudioOnly || match.quality?.toLowerCase().includes('audio'))) {
            setIsAudioOnly(true);
          }
        }
      });
    }
    return () => { active = false; if(objectUrl)URL.revokeObjectURL(objectUrl) };
  }, [video?.id]);

  // Sync real-time download status (only marked Downloaded once completed)
  useEffect(() => {
    if (!video?.id) return;
    setIsDownloaded(isVideoDownloaded(video.id));
    const unsub = subscribeDownloads((list) => {
      const match = list.find(d => d.id === video.id);
      if (match) {
        setIsDownloaded(match.status === 'completed');
        if (['queued','downloading','saving','paused'].includes(match.status)) {
          setDownloadProgress(match.status==='queued'?'Queued':match.status==='saving'?'Saving…':match.status==='paused'?'Paused':match.progress==null?match.fileSize:match.progress+'%');
        } else {
          setDownloadProgress(null);
        }
      } else {
        setIsDownloaded(false);
        setDownloadProgress(null);
      }
    });
    return unsub;
  }, [video?.id]);

  // Sync audio-only mode when switching videos
  useEffect(() => {
    if (!video) return;
    if (video.isAudioOnly || video.quality?.toLowerCase?.().includes('audio')) {
      queueMicrotask(() => {
        setIsAudioOnly(true);
      });
    }
  }, [video]);

  const showToast = (msg) => {
    setToastMsg(msg);
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    toastTimeoutRef.current = setTimeout(() => setToastMsg(null), 2500);
  };

  // 1. Native Android PiP Event Listener and Trigger
  useEffect(() => {
    const handlePipEvent = (e) => {
      const inPip = e.detail?.inPip;
      setIsInNativePip(!!inPip);
      if (inPip) {
        setShowControls(false);
      }
    };
    window.addEventListener('androidPipChange', handlePipEvent);
    return () => {
      window.removeEventListener('androidPipChange', handlePipEvent);
    };
  }, []);

  const handleEnterPip = () => {
    try {
      if (getAppSettings().pipEnabled && window.AndroidScreen?.enterPip) {
        window.AndroidScreen.enterPip();
      }
    } catch (err) {
      console.warn('Native PiP not available:', err);
    }
  };

  // 2. Keep screen awake and background audio running via native wake lock & foreground service
  useEffect(() => {
    try {
      if (!video?.id && !video?.title) return;
      const active = isPlaying && !isExternalHidden && !failed;
      const chName = typeof video?.channel === 'object' ? video.channel?.name : video?.channel || 'NeXTube';
      const thumb = video.local?'':video?.thumbnail || video?.channelAvatar || '';
      if (window.AndroidScreen?.setMediaNotification) {
        window.AndroidScreen.setMediaNotification(
          active,
          video?.title || 'NeXTube Playback',
          chName,
          thumb,
          isLooping
        );
      } else if (window.AndroidScreen?.setVideoPlayingWithDetails) {
        window.AndroidScreen.setVideoPlayingWithDetails(active, video?.title || 'NeXTube Playback', chName);
      } else if (window.AndroidScreen?.setVideoPlaying) {
        window.AndroidScreen.setVideoPlaying(active);
      }
    } catch { }
  }, [video?.id, isPlaying, isExternalHidden, failed, video?.title, video?.channel, video?.thumbnail, video?.channelAvatar, isLooping]);

  useEffect(() => {
    return () => {
      try {
        if (window.AndroidScreen?.setMediaNotification) {
          window.AndroidScreen.setMediaNotification(false, '', '', '', false);
        } else if (window.AndroidScreen?.setVideoPlaying) {
          window.AndroidScreen.setVideoPlaying(false);
        }
      } catch { }
    };
  }, []);

  // 3. SponsorBlock: Fetch segments for current video
  const unskippedUuidsRef = useRef(new Set());
  useEffect(() => {
    let active = true;
    unskippedUuidsRef.current.clear();
    setSponsorSegments([]);
    setSkippedToast(null);
    if (!video?.id || video.local || !isSponsorBlockEnabled) {
      setSponsorSegments([]);
      return;
    }
    fetchSponsorSegments(video.id)
      .then((segs) => {
        if (active) setSponsorSegments(segs || []);
      })
      .catch(() => {
        if (active) setSponsorSegments([]);
      });
    return () => {
      active = false;
    };
  }, [video?.id,isSponsorBlockEnabled]);

  const handleToggleSponsorBlock = (val) => {
    const next = typeof val === 'boolean' ? val : !isSponsorBlockEnabled;
    setIsSponsorBlockEnabled(next);
    try {
      localStorage.setItem('tubeyoux_sponsorblock', String(next));
    } catch { }
    showToast(next ? 'SponsorBlock enabled' : 'SponsorBlock disabled');
  };

  // 4. SponsorBlock: Auto-skip during playback
  useEffect(() => {
    if (pendingSeek.current || draggingSeek.current || !isSponsorBlockEnabled || !sponsorSegments?.length || !isPlaying || isVideoLoading) return;
    const match = sponsorSegments.find((seg) => {
      if (unskippedUuidsRef.current.has(seg.uuid)) return false;
      return currentTime >= seg.startTime && currentTime < (seg.endTime - 0.4);
    });
    if (match) {
      const target = match.endTime;
      seekMediaTo(target);
      setCurrentTime(target);
      lastRealTimeUpdateRef.current = Date.now();
      setSkippedToast({
        segment: match,
        label: CATEGORY_LABELS[match.category] || 'segment'
      });
      if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
      toastTimeoutRef.current = setTimeout(() => {
        setSkippedToast(null);
      }, 4500);
    }
  }, [currentTime, isSponsorBlockEnabled, sponsorSegments, isPlaying, isVideoLoading]);

  const handleUnskip = (segment) => {
    if (!segment) return;
    unskippedUuidsRef.current.add(segment.uuid);
    setSkippedToast(null);
    seekMediaTo(segment.startTime);
    setCurrentTime(segment.startTime);
    lastRealTimeUpdateRef.current = Date.now();
    showToast('Unskipped segment');
  };

  // 5. Sleep Timer Selection & Execution
  const handleSelectSleepTimer = (type) => {
    setSleepTimerType(type);
    if (type === 'off') {
      setSleepTimerEndTime(null);
      setSleepTimerRemaining(null);
      showToast('Sleep timer turned off');
    } else if (type === 'end_of_video') {
      setSleepTimerEndTime(null);
      setSleepTimerRemaining('End of video');
      showToast('Sleep timer: End of video');
    } else {
      const mins = Number(type) || 15;
      const end = Date.now() + mins * 60 * 1000;
      setSleepTimerEndTime(end);
      setSleepTimerRemaining(`${mins}:00`);
      showToast(`Sleep timer set to ${mins} minutes`);
    }
  };

  useEffect(() => {
    if (sleepTimerType === 'off' || sleepTimerType==='end_of_video') return;

    const timer = setInterval(() => {
      if (sleepTimerEndTime) {
        const remainingMs = sleepTimerEndTime - Date.now();
        if (remainingMs <= 0) {
          pauseVideo();
          setSleepTimerType('off');
          setSleepTimerEndTime(null);
          setSleepTimerRemaining(null);
          showToast('Sleep timer: Playback paused');
        } else {
          const totalSec = Math.ceil(remainingMs / 1000);
          const m = Math.floor(totalSec / 60);
          const s = totalSec % 60;
          setSleepTimerRemaining(`${m}:${s < 10 ? '0' : ''}${s}`);
        }
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [sleepTimerType, sleepTimerEndTime]);

  // Store initial start time strictly once per video.id so minimize / expand NEVER changes iframeSrc
  const draggingSeek = useRef(false)
  const pendingSeek = useRef(null)
  const seekTimers = useRef([])
  function cancelSeek() {
    seekTimers.current.forEach(clearTimeout)
    seekTimers.current=[]
    pendingSeek.current=null
  }
  useEffect(()=>{draggingSeek.current=false;return cancelSeek},[video?.id])
  const clock=useRef({seconds:0,at:0})
  const buffer=useRef({ms:0,at:0})
  const [seeking,setSeeking]=useState(false)
  const frames=useRef({})
  const lastNative=useRef(0)
  const watchFrames=useRef(false)
  watchFrames.current=isPlayerOpen&&!music&&!isAudioOnly&&!isExternalHidden&&!isInNativePip
  useEffect(()=>{
    frames.current={}
    lastNative.current=0
  },[video.id,attempt,music,isAudioOnly,isPlayerOpen,isPlaying,seeking])
  function checkFrames(count,hasPicture,playing){
    if(!watchFrames.current||!hasPicture||!playing||document.hidden||pendingSeek.current||draggingSeek.current||userPausedRef.current){
      frames.current={}
      return false
    }
    if(!frameStalled(frames.current,count,Date.now()))return false
    frames.current={}
    debug.current.state='Video frames stalled'
    if(retries.current++<2)reloadMedia()
    else{fail(true);setIsPlaying(false)}
    return true
  }
  function acceptTime(seconds,playing){
    if(draggingSeek.current)return false
    if(sampleSeek(pendingSeek.current,seconds,playing)!=='accept')return false
    const seekConfirmed=!!pendingSeek.current
    if(seekConfirmed){cancelSeek();setSeeking(false)}
    if((seekConfirmed || (retries.current && seconds>=clock.current.seconds-3 && seconds<clock.current.seconds) || seconds>clock.current.seconds || (seconds<1 && clock.current.seconds>2 && videoElementRef.current?.loop)) && playing){
      if(retries.current){
        recoveryStart.current ??= Date.now()
        if(Date.now()-recoveryStart.current>=5000 && (!frames.current.count || Date.now()-frames.current.at<1500)){retries.current=0;recoveryStart.current=null}
      }
      clock.current={seconds,at:Date.now()}
      setIsVideoLoading(false)
      fail(false)
    }
    return true
  }
  const videoInitialTimesRef = useRef({});
  if (video?.id && videoInitialTimesRef.current[video.id] === undefined) {
    videoInitialTimesRef.current = {[video.id]:initialTime || 0};
  }

  // Stable YouTube embed URL keyed STRICTLY on video.id (NEVER reloads on time tick, minimize, or expand)
  const iframeSrc = useMemo(() => {
    if (!video?.id) return '';
    const start = videoInitialTimesRef.current[video.id] || 0;
    const startSec = start > 0 ? `&start=${Math.floor(start)}` : '';
    const origin = typeof window !== 'undefined' && window.location.origin ? `&origin=${encodeURIComponent(window.location.origin)}` : '';
    return `https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&controls=0&modestbranding=1&rel=0&playsinline=1&iv_load_policy=3&showinfo=0&disablekb=1&enablejsapi=1&fs=0${origin}${startSec}`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [video?.id,attempt]);

  // Auto-pause video if hidden externally (e.g. navigating to Shorts)
  useEffect(() => {
    if (isExternalHidden && isPlaying) {
      nativeCommand('pause');if(video.local)Deck.control({action:'pause',id:video.id})
      queueMicrotask(() => {
        setIsPlaying(false);
      });
      if (videoElementRef.current) {
        videoElementRef.current.pause();
      }
      if (iframeRef.current?.contentWindow) {
        iframeRef.current.contentWindow.postMessage(JSON.stringify({
          event: 'command',
          func: 'pauseVideo',
          args: []
        }), PLAYER_ORIGIN);
      }
    }
  }, [isExternalHidden, isPlaying]);

  // Sync initialTime when opening or expanding
  useEffect(() => {
    if (initialTime > 0) {
      queueMicrotask(() => {
        setCurrentTime(initialTime);
      });
      if (videoElementRef.current) {
        videoElementRef.current.currentTime = initialTime;
      }
    }
  }, [initialTime]);

  // Auto-play handler ref initialized before media listeners
  const handleVideoEndedRef = useRef(null);

  // Listen for real-time video progress and player state updates
  useEffect(() => {
    const handleMsg = (e) => {
      if (!isActivePlayer(e, iframeRef.current)) return;
      try {
        const d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
        if (!d) return;
        if(d.event==='onReady'||d.event==='initialDelivery'){
          const prefs=getAppSettings()
          const post=(func,arg)=>iframeRef.current?.contentWindow?.postMessage(JSON.stringify({event:'command',func,args:[arg]}),PLAYER_ORIGIN)
          if(playbackSpeedRef.current!==1)post('setPlaybackRate',playbackSpeedRef.current)
          const quality={'1080p':'hd1080','720p':'hd720','480p':'large','360p':'medium','240p':'small','144p':'tiny'}[prefs.defaultQuality]
          if(quality)post('setPlaybackQuality',quality)
        }
        if(d.videoId && d.videoId!==video.id)return
        if(d.event==='onError'){
          debug.current.state='Provider error '+d.info
          if(![2,100,101,150,153].includes(Number(d.info)) && !userPausedRef.current && retries.current<2){
            retries.current++
            reloadMedia()
          }else{cancelSeek();setSeeking(false);fail(true);setIsPlaying(false)}
          return
        }
        if(draggingSeek.current)return
        const native=d.type==='tubeYouX_timeupdate'
        const info=native?d:d.info
        const state=d.event==='onStateChange'?d.info:info?.playerState
        if(info?.videoQuality)debug.current.quality=info.videoQuality
        if(state!=null||native)debug.current.state=({0:'Ended',1:'Playing',2:'Paused',3:'Buffering'})[state]||d.event
        const length=info?.duration
        if(Number.isFinite(length) && length>0)setMediaDuration(length)
        const time=info?.currentTime
        if(native)lastNative.current=Date.now()
        const stale=!native && Date.now()-lastNative.current<1200
        const moving=native?!d.paused && d.readyState>=2:state===1 || state==null
        if(native && checkFrames(d.frames,d.videoWidth>0,moving))return
        if(!stale && Number.isFinite(time)){
          if(!acceptTime(time,moving) && state!==0 && d.event!=='ended')return
          lastRealTimeUpdateRef.current=Date.now()
          setCurrentTime(time)
        }
        if(pendingSeek.current && state!==0 && d.event!=='ended')return
        if(state===0 || (native && d.event==='ended')){
          if(!isPlayingRef.current)return
          cancelSeek();setSeeking(false)
          isPlayingRef.current=false
          setIsPlaying(false)
          setIsVideoLoading(false)
          handleVideoEndedRef.current?.()
        }else if(state===3 || (native && d.event==='waiting')){
          if(!userPausedRef.current)setIsVideoLoading(true)
        }else if(state===1 || (native && moving)){
          if(!userPausedRef.current)setIsPlaying(true)
        }else if(state===2 || (native && d.event==='pause')){
          if(userPausedRef.current){setIsPlaying(false);setIsVideoLoading(false)}
          else if(isPlayingRef.current)setIsVideoLoading(true)
        }
      } catch { }
    };
    window.addEventListener('message', handleMsg);
    return () => window.removeEventListener('message', handleMsg);
  }, [video?.id]);

  // Reset state when switching video
  useEffect(() => {
    if (!video?.id) return;
    setPlaybackSpeed(getAppSettings().preferredSpeed)
    setPlaybackQuality(getAppSettings().defaultQuality)
    setIsSponsorBlockEnabled(localStorage.getItem('tubeyoux_sponsorblock')!=='false')
    setIsLiked(isVideoLiked(video.id))
    setIsDisliked(false)
    userPausedRef.current = false;
    debug.current={state:'Opening',quality:'Auto'}
    setMediaDuration(0);
    const startT = videoInitialTimesRef.current[video.id] || initialTime || 0;
    clock.current={seconds:startT,at:Date.now()}
    setSeeking(false)
    setCurrentTime(startT);
    lastRealTimeUpdateRef.current = 0;
    setIsVideoLoading(true);
  }, [video?.id, initialTime]);



  // Reset & load video + real comments + real related recommendations
  useEffect(() => {
    if (!video) return;

    let isMounted = true;
    queueMicrotask(() => {
      if (isMounted) {
        setIsVideoLoading(true);
        setIsPlaying(true);
        setRealComments([]);setIsLoadingComments(true);
        setIsLoadingRelated(true);
        setRelatedVideos([]);
        setRelatedPage(0);
      }
    });

    addToWatchHistory(video);
    if(video.local){
      retries.current=0;fail(false)
      return ()=>{isMounted=false}
    }
    recordWatchEvent(video);

    // Fetch real live comments
    if(!getAppSettings().hideComments)fetchRealYouTubeComments(video.id)
      .then((comments) => {
        if (isMounted) {
          setRealComments(comments);
          setIsLoadingComments(false);
        }
      })
      .catch(() => {
        if (isMounted) setIsLoadingComments(false);
      });

    // Fetch real live YouTube recommended videos (Up Next)
    fetchRelatedYouTubeVideos(video)
      .then((related) => {
        if (isMounted) {
          setRelatedVideos(related || []);
          setIsLoadingRelated(false);
        }
      })
      .catch(() => {
        if (isMounted) setIsLoadingRelated(false);
      });

    retries.current=0
    fail(false)
    return () => {isMounted=false}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [video?.id]);

  function reloadMedia(at=pendingSeek.current?.target ?? clock.current.seconds){
    cancelSeek()
    frames.current={}
    setSeeking(false)
    recoveryStart.current=null
    clock.current={seconds:at,at:Date.now()}
    videoInitialTimesRef.current[video.id]=Math.max(0,at||0)
    userPausedRef.current=false
    fail(false)
    setIsVideoLoading(true)
    setIsPlaying(true)
    if(video.local)Deck.control({action:'close'}).catch(()=>{})
    retry(n=>n+1)
  }
  useEffect(()=>{
    if(failed || isExternalHidden || !isPlaying)return
    clock.current.at=Date.now()
    let nudged=false
    const timer=setInterval(()=>{
      if(document.hidden){frames.current={};clock.current.at=Date.now();nudged=false;return}
      if(draggingSeek.current || pendingSeek.current || userPausedRef.current)return
      const idle=Date.now()-clock.current.at
      if(idle<2000){nudged=false;return}
      setIsVideoLoading(true)
      if(sessionRef.current&&idle<20000&&Date.now()-buffer.current.at<3000)return
      if(idle<10000){
        if(!nudged && idle>=3000){
          nudged=true
          nativeCommand('play')
          const frame=iframeRef.current?.contentWindow
          frame?.postMessage(JSON.stringify({event:'listening',id:video.id}),PLAYER_ORIGIN)
          frame?.postMessage(JSON.stringify({event:'command',func:'playVideo',args:[]}),PLAYER_ORIGIN)
          videoElementRef.current?.play().catch(()=>{})
        }
        return
      }
      if(retries.current++<2){
        if(sessionRef.current)invalidateSource(video).catch(()=>{})
        reloadMedia()
      }else {fail(true);setIsPlaying(false)}
    },1000)
    return ()=>clearInterval(timer)
  },[video?.id,attempt,isPlaying,isExternalHidden,failed])
  useEffect(()=>{
    const visibility=e=>{
      frames.current={}
      if(e.type==='nx-background'||document.hidden){
        if(!getAppSettings().backgroundAudio&&isPlayingRef.current)pauseVideo()
      }else if(!userPausedRef.current&&isPlayingRef.current&&!isExternalHidden){
        clock.current.at=Date.now()
        iframeRef.current?.contentWindow?.postMessage(JSON.stringify({event:'listening',id:video.id}),PLAYER_ORIGIN)
      }
    }
    document.addEventListener('visibilitychange',visibility)
    window.addEventListener('nx-background',visibility)
    return ()=>{document.removeEventListener('visibilitychange',visibility);window.removeEventListener('nx-background',visibility)}
  },[video?.id,isExternalHidden])
  // Controls auto-hide: Stays open indefinitely while speed or quality control dialog is open
  const updateSpeedMenuState = (isOpen) => {
    if (!isOpen) {
      window.__lastModalOrSheetClosedTime = Date.now();
      ignoreNextVideoSelectUntilRef.current = Date.now() + 650;
    }
    setShowSpeedMenu(isOpen);
    showSpeedMenuRef.current = isOpen;
    if (isOpen) {
      if (showQualityMenuRef.current) {
        setShowQualityMenu(false);
        showQualityMenuRef.current = false;
      }
      if (controlsTimeoutRef.current) {
        clearTimeout(controlsTimeoutRef.current);
        controlsTimeoutRef.current = null;
      }
      setShowControls(true);
    } else {
      resetControlsTimeout();
    }
  };

  const updateQualityMenuState = (isOpen) => {
    if (!isOpen) {
      window.__lastModalOrSheetClosedTime = Date.now();
      ignoreNextVideoSelectUntilRef.current = Date.now() + 650;
    }
    setShowQualityMenu(isOpen);
    showQualityMenuRef.current = isOpen;
    if (isOpen) {
      if (showSpeedMenuRef.current) {
        setShowSpeedMenu(false);
        showSpeedMenuRef.current = false;
      }
      if (controlsTimeoutRef.current) {
        clearTimeout(controlsTimeoutRef.current);
        controlsTimeoutRef.current = null;
      }
      setShowControls(true);
    } else {
      resetControlsTimeout();
    }
  };

  const resetControlsTimeout = () => {
    if (controlsTimeoutRef.current) {
      clearTimeout(controlsTimeoutRef.current);
      controlsTimeoutRef.current = null;
    }
    setShowControls(true);
    // While speed or quality dialog is active, keep controls visible indefinitely!
    if (showSpeedMenuRef.current || showQualityMenuRef.current) {
      return;
    }
    controlsTimeoutRef.current = setTimeout(() => {
      if (!draggingSeek.current && !showSpeedMenuRef.current && !showQualityMenuRef.current) {
        setShowControls(false);
      }
    }, 3200);
  };

  useEffect(() => {
    showSpeedMenuRef.current = showSpeedMenu;
    if (showSpeedMenu) {
      if (controlsTimeoutRef.current) {
        clearTimeout(controlsTimeoutRef.current);
        controlsTimeoutRef.current = null;
      }
      queueMicrotask(() => {
        setShowControls(true);
      });
    }
  }, [showSpeedMenu]);

  useEffect(() => {
    showQualityMenuRef.current = showQualityMenu;
    if (showQualityMenu) {
      if (controlsTimeoutRef.current) {
        clearTimeout(controlsTimeoutRef.current);
        controlsTimeoutRef.current = null;
      }
      queueMicrotask(() => {
        setShowControls(true);
      });
    }
  }, [showQualityMenu]);

  const toggleControls = (e) => {
    if (e) e.stopPropagation();
    if (showSpeedMenuRef.current || showQualityMenuRef.current) {
      updateSpeedMenuState(false);
      updateQualityMenuState(false);
      return;
    }
    if (showControls) {
      setShowControls(false);
      if (controlsTimeoutRef.current) {
        clearTimeout(controlsTimeoutRef.current);
        controlsTimeoutRef.current = null;
      }
    } else {
      resetControlsTimeout();
    }
  };

  // Play / Pause Functions
  const pauseVideo = () => {
    nativeCommand('pause');if(video.local)Deck.control({action:'pause',id:video.id})
    cancelSeek(); setSeeking(false); setIsVideoLoading(false); userPausedRef.current = true;
    setIsPlaying(false);
    if (videoElementRef.current) {
      videoElementRef.current.pause();
    }
    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage(JSON.stringify({
        event: 'command',
        func: 'pauseVideo',
        args: []
      }), PLAYER_ORIGIN);
    }
  };

  const playVideo = () => {
    nativeCommand('play');if(video.local)Deck.control({action:'play',id:video.id})
    userPausedRef.current = false;
    setIsPlaying(true);
    if (videoElementRef.current) {
      videoElementRef.current.play().catch(() => { });
    }
    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage(JSON.stringify({
        event: 'command',
        func: 'playVideo',
        args: []
      }), PLAYER_ORIGIN);
    }
  };

  const togglePlay = (e) => {
    if (e) {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
    }
    if (isPlaying) {
      pauseVideo();
    } else {
      playVideo();
    }
    resetControlsTimeout();
  };

  const sentPosition=useRef(-10)
  useEffect(()=>{
    if(isExternalHidden || draggingSeek.current)return
    if(Math.abs(sentPosition.current-currentTime)>=3 || !isPlaying || currentTime===0){
      window.AndroidScreen?.position?.(currentTime,duration,playbackSpeed)
      sentPosition.current=currentTime
    }
  },[currentTime,duration,playbackSpeed,isPlaying,isExternalHidden])
  // Background Audio & Lock-Screen MediaSession Sync
  useEffect(() => {
    if (video) {
      mediaSessionService.setMetadata({
        title: video.title,
        artist: video.channelTitle || video.channel?.name || (typeof video.channel==='string'?video.channel:'Creator'),
        album: 'NeXTube',
        thumbnail: video.local?'':video.thumbnail || (video.id ? `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg` : '')
      });
    }
  }, [video]);

  useEffect(() => {
    mediaSessionService.setPlaybackState(isPlaying && !isVideoLoading);
  }, [isPlaying, isVideoLoading]);

  useEffect(() => {
    if (duration > 0) {
      mediaSessionService.setPositionState({
        duration: duration,
        playbackRate: playbackSpeed || 1.0,
        position: currentTime
      });
    }
  }, [currentTime, duration, playbackSpeed]);

  useEffect(() => {
    mediaSessionService.setHandlers({
      onPlay: () => {
        playVideo();
      },
      onPause: () => {
        pauseVideo();
      },
      onSeekBackward: (offset = 10) => {
        const target = Math.max(0, currentTime - offset);
        seekMediaTo(target);
        setCurrentTime(target);
        lastRealTimeUpdateRef.current = Date.now();
      },
      onSeekForward: (offset = 10) => {
        const target = Math.min(duration || 100, currentTime + offset);
        seekMediaTo(target);
        setCurrentTime(target);
        lastRealTimeUpdateRef.current = Date.now();
      },
      onSeekTo: (targetTime) => {
        if (typeof targetTime === 'number' && !isNaN(targetTime)) {
          seekMediaTo(targetTime);
          setCurrentTime(targetTime);
          lastRealTimeUpdateRef.current = Date.now();
        }
      },
      onNextTrack: () => {
        handleVideoEndedRef.current?.();
      },
      onPreviousTrack: () => {
        if (currentTime > 4) {
          seekMediaTo(0);
          setCurrentTime(0);
          lastRealTimeUpdateRef.current = Date.now();
        }
      }
    });
  }, [currentTime, duration, isPlaying]);

  useEffect(() => {
    return () => {
      mediaSessionService.clear();
    };
  }, []);

  // Miniplayer debounced controls (Prevents double-firing from touchEnd + simulated click)
  const lastPipActionTimeRef = useRef(0);
  const lastExpandTimeRef = useRef(0);

  const handlePipTogglePlay = (e) => {
    if (e) {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
    }
    const now = Date.now();
    if (now - lastPipActionTimeRef.current < 350) return;
    lastPipActionTimeRef.current = now;
    togglePlay();
  };

  const handlePipClose = (e) => {
    if (e) {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
    }
    const now = Date.now();
    if (now - lastPipActionTimeRef.current < 350) return;
    lastPipActionTimeRef.current = now;
    window.__lastPipClosedTime = now;
    if (onClose) onClose();
  };

  const handlePipExpand = (e) => {
    if (e) {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
    }
    const now = Date.now();
    if (now - lastExpandTimeRef.current < 400) return;
    lastExpandTimeRef.current = now;
    if (!pipHasMovedRef.current && onExpand) {
      onExpand(currentTime);
    }
  };

  const triggerMinimize = () => {
    setShowControls(false);
    updateSpeedMenuState(false);
    updateQualityMenuState(false);
    if (onMinimize) onMinimize(currentTime);
  };

  // Seek forward/backward
  const handleRewind10 = (e) => {
    if (e) e.stopPropagation();
    const target = Math.max(0, currentTime - 10);
    lastRealTimeUpdateRef.current = Date.now();
    setCurrentTime(target);
    seekMediaTo(target);
    if (showControlsRef.current) {
      resetControlsTimeout();
    }
  };

  const handleForward10 = (e) => {
    if (e) e.stopPropagation();
    const target = Math.min(duration, currentTime + 10);
    lastRealTimeUpdateRef.current = Date.now();
    setCurrentTime(target);
    seekMediaTo(target);
    if (showControlsRef.current) {
      resetControlsTimeout();
    }
  };

  function sendSeek(target,resume){
    if(sessionRef.current){
      nativeCommand('seek',Math.round(target*1000))
      if(resume)nativeCommand('play')
      return
    }
    if(video.local){Deck.control({action:'seek',id:video.id,offset:Math.round(target*1000)});return}
    const media=videoElementRef.current
    if(media){
      media.currentTime=target
      if(resume && media.paused)media.play().catch(()=>{})
      return
    }
    const frame=iframeRef.current?.contentWindow
    const command=(func,args=[])=>frame?.postMessage(JSON.stringify({event:'command',func,args}),PLAYER_ORIGIN)
    command('seekTo',[target,true])
    if(resume)command('playVideo')
    else command('pauseVideo')
  }

  function seekMediaTo(value){
    if(!Number.isFinite(value))return
    cancelSeek()
    const target=Math.max(0,duration>0?Math.min(value,duration-0.2):value)
    const resume=!userPausedRef.current && !isExternalHidden
    frames.current={}
    buffer.current={ms:0,at:0}
    pendingSeek.current={target,resume,started:Date.now(),rate:playbackSpeedRef.current}
    setSeeking(resume)
    setIsVideoLoading(resume)
    clock.current={seconds:target,at:Date.now()}
    retries.current=0
    lastRealTimeUpdateRef.current=Date.now()
    setCurrentTime(target)
    fail(false)
    if(resume)setIsPlaying(true)
    sendSeek(target,resume)
    seekTimers.current=[
      setTimeout(()=>{
        if(!resume || userPausedRef.current)return
        // Repeating seekTo here discards the buffer on slow connections.
        nativeCommand('play')
        if(videoElementRef.current)videoElementRef.current.play().catch(()=>{})
        else iframeRef.current?.contentWindow?.postMessage(JSON.stringify({event:'command',func:'playVideo',args:[]}),PLAYER_ORIGIN)
      },1800),
      setTimeout(function checkSeek(){
        if(sessionRef.current&&pendingSeek.current&&Date.now()-buffer.current.at<3000&&Date.now()-pendingSeek.current.started<24000){
          seekTimers.current.push(setTimeout(checkSeek,3000))
          return
        }
        if(resume && !userPausedRef.current){retries.current=1;reloadMedia(target)}
        else cancelSeek()
      },15000)
    ]
  }

  // Both music and video share one pointer stream. Ignore incoming timestamps until release.
  const scrubber={
    min:0,max:duration||100,step:0.1,value:Math.min(currentTime,duration||100),
    onPointerDown(e){
      e.stopPropagation()
      cancelSeek()
      setSeeking(false)
      draggingSeek.current=true
      e.currentTarget.setPointerCapture(e.pointerId)
      clearTimeout(controlsTimeoutRef.current)
    },
    onChange(e){
      const value=e.currentTarget.valueAsNumber
      if(draggingSeek.current)setCurrentTime(value)
      else seekMediaTo(value)
    },
    onPointerUp:finishScrub,
    onLostPointerCapture:finishScrub,
    onPointerCancel(){draggingSeek.current=false;setCurrentTime(clock.current.seconds);resetControlsTimeout()},
    onClick:e=>e.stopPropagation()
  }
  function finishScrub(e){
      if(!draggingSeek.current)return
      draggingSeek.current=false
      seekMediaTo(e.currentTarget.valueAsNumber)
      resetControlsTimeout()
  }

  // Auto-play next video in queue or top recommended on video end (or repeat if looping)
  const handleVideoEnded = useCallback(() => {
    if(sleepTimerType==='end_of_video'){
      setSleepTimerType('off')
      setSleepTimerRemaining(null)
      pauseVideo()
      return
    }
    if (isLooping) {
      seekMediaTo(0);
      setCurrentTime(0);
      playVideo();
      return;
    }
    if (queue && queue.length > 0 && onPlayNextInQueue) {
      if(shuffle && onPlayQueueItem)onPlayQueueItem(Math.floor(Math.random()*queue.length));
      else onPlayNextInQueue();
    } else if (relatedVideos && relatedVideos.length > 0) {
      const settings = getAppSettings();
      if (settings?.autoPlayNext !== false) {
        showToast(`Playing next: ${relatedVideos[0].title}`);
        onSelectVideo({...relatedVideos[0],music});
      }
    }
  }, [music,sleepTimerType,isLooping, queue, onPlayNextInQueue, relatedVideos, onSelectVideo,shuffle,onPlayQueueItem]);

  handleVideoEndedRef.current = handleVideoEnded;
  useEffect(() => {
    handleVideoEndedRef.current = handleVideoEnded;
  }, [handleVideoEnded]);

  const [sound,setSound]=useState({low:0,mid:0,high:0})
  const [fade,setFade]=useState(()=>getAppSettings().fade)
  const [bluetooth,bt]=useState(()=>getAppSettings().bluetooth)
  useEffect(()=>{
    const update=()=>{setFade(getAppSettings().fade);bt(getAppSettings().bluetooth)}
    window.addEventListener('nx-settings',update)
    return ()=>window.removeEventListener('nx-settings',update)
  },[])
  const [eqFailed,setEqFailed]=useState(false)
  const audioPreferred=useNative&&!isVideoDownloaded(video.id)&&(music||isAudioOnly)
  const advance=useRef()
  advance.current=onPlayNextInQueue
  useEffect(()=>{
    if(!useNative)return
    const controller=new AbortController()
    const session=crypto.randomUUID?.()||String(Date.now())+'-'+Math.random()
    sessionRef.current=session
    const alive=()=>sessionRef.current===session
    buffer.current={ms:0,at:0}
    clock.current.at=Date.now()
    setEngine('')
    let opened=false,sourceUrl=null,recovering=false
    let fallbackTimer
    const close=()=>nativeMedia.control({action:'close',session}).catch(()=>{})
    function fallback(){
      if(!alive())return
      controller.abort()
      clearTimeout(fallbackTimer)
      sessionRef.current=''
      close()
      cancelSeek();setSeeking(false)
      if(isVideoDownloaded(video.id)){
        fail(true);setIsPlaying(false);return
      }
      videoInitialTimesRef.current[video.id]=clock.current.seconds
      setFallbackId(video.id)
      setEngine('')
      clock.current.at=Date.now()
      retry(n=>n+1)
    }
    const listener=nativeMedia.addListener('clock',s=>{
      if(!alive()||s.session!==session)return
      if(s.event==='error'){
        if(recovering)return
        if(!sourceUrl||rejectedStream.current||userPausedRef.current||isVideoDownloaded(video.id)){
          fallback();return
        }
        recovering=true
        rejectedStream.current=sourceUrl
        const offset=pendingSeek.current?.target??clock.current.seconds
        invalidateSource(video).then(()=>{
          if(alive()&&!userPausedRef.current){retries.current=1;reloadMedia(offset)}
          else if(alive())fallback()
        }).catch(fallback)
        return
      }
      if(s.event==='ended'){
        cancelSeek();setSeeking(false);setIsPlaying(false)
        handleVideoEndedRef.current?.()
        return
      }
      if(s.duration>0)setMediaDuration(s.duration)
      if(Number.isFinite(s.buffered)){
        if(s.buffered>buffer.current.ms&&!s.moving)buffer.current.at=Date.now()
        buffer.current.ms=s.buffered
        debug.current.state=(s.moving?'Playing':'Waiting')+' · '+Math.round(s.buffered/1000)+'s buffered'
      }
      if(!s.moving&&!userPausedRef.current)return
      if(s.moving&&userPausedRef.current){nativeCommand('pause');return}
      if(!acceptTime(s.position,s.moving))return
      setCurrentTime(s.position)
      if(s.moving){
        clearTimeout(fallbackTimer)
        if(!retries.current)rejectedStream.current=null
        setEngine(s.engine)
        setIsVideoLoading(false)
        if(!userPausedRef.current)setIsPlaying(true)
      }
    })
    const layout=()=>{
      if(!alive()||!opened||!videoBoxRef.current)return
      const {x,y,width,height}=videoBoxRef.current.getBoundingClientRect()
      nativeMedia.control({action:'layout',session,x,y,width,height,viewport:window.innerWidth}).catch(fallback)
    }
    const observer=new ResizeObserver(layout)
    if(videoBoxRef.current)observer.observe(videoBoxRef.current)
    window.addEventListener('resize',layout)
    fallbackTimer=setTimeout(fallback,8500)
    nativeSource(video,controller.signal,playbackQuality,rejectedStream.current,audioPreferred).then(async source=>{
      if(!alive())return
      if(!source)return fallback()
      sourceUrl=source.url
      clock.current.at=Date.now()
      clearTimeout(fallbackTimer)
      await listener
      if(!alive())return
      const offset=Math.round((pendingSeek.current?.target??clock.current.seconds)*1000)
      await nativeMedia.control({action:'open',session,...source,offset,privateMode,
        speed:playbackSpeedRef.current,play:!userPausedRef.current&&!isExternalHidden})
      opened=true;layout()
    }).catch(fallback)
    return ()=>{
      controller.abort();clearTimeout(fallbackTimer);observer.disconnect()
      window.removeEventListener('resize',layout)
      if(alive())sessionRef.current=''
      close()
      listener.then(l=>l.remove()).catch(()=>{})
    }
  },[video.id,useNative,attempt,audioPreferred])
  useEffect(()=>{
    if(!useNative||(!isPlayerOpen&&!isInNativePip)||((music||isAudioOnly)&&!isInNativePip))return
    document.documentElement.classList.add('native-picture')
    return ()=>document.documentElement.classList.remove('native-picture')
  },[useNative,music,isAudioOnly,isPlayerOpen,isInNativePip])
  const nextId=queue[0]?.local&&!isLooping&&!shuffle&&sleepTimerType!=='end_of_video'?queue[0].id:''
  useEffect(()=>{
    if(!video.local)return
    const id=video.id
    let active=true
    const listener=Deck.addListener('status',s=>{
      if(!active||s.id!==id)return
      if(s.event==='advance'){advance.current();return}
      if(s.event==='ended'){setIsPlaying(false);handleVideoEndedRef.current?.();return}
      if(s.event==='error'){cancelSeek();setIsPlaying(false);fail(true);return}
      if(s.event==='paused'||s.event==='resumed'){
        userPausedRef.current=s.event==='paused'
        setIsPlaying(!userPausedRef.current)
      }
      if(s.event==='equalizerUnavailable'){setEqFailed(true);return}
      if(s.duration>0)setMediaDuration(s.duration)
      if(Number.isFinite(s.time)&&acceptTime(s.time,s.playing)){
        setCurrentTime(s.time)
        if(s.playing)setIsVideoLoading(false)
      }
    })
    Deck.control({action:'open',id,offset:Math.round((videoInitialTimesRef.current[id]||0)*1000),
      speed:getAppSettings().preferredSpeed}).catch(()=>{if(active){fail(true);setIsPlaying(false)}})
    return ()=>{active=false;listener.then(l=>l.remove()).catch(()=>{})}
  },[video.id,attempt])
  useEffect(()=>{
    if(!video.local)return
    return ()=>{Deck.control({action:'close'}).catch(()=>{})}
  },[!!video.local])
  useEffect(()=>{
    if(video.local)Deck.control({action:'queue',id:video.id,next:nextId,fade:Number(fade)*1000}).catch(()=>{})
  },[video.id,attempt,nextId,fade])
  useEffect(()=>{
    if(video.local)Deck.control({action:'sound',id:video.id,...sound,bluetooth}).then(()=>setEqFailed(false)).catch(()=>setEqFailed(true))
  },[video.id,attempt,sound,bluetooth])
  // Notification bar & Android lock-screen playback controls listener
  useEffect(() => {
    window.__onMediaAction = (action, param) => {
      switch (action) {
        case 'play': playVideo();break;
        case 'pause': pauseVideo();break;
        case 'seek': seekMediaTo(param);break;
        case 'toggle_play':
          if (isPlaying) {
            pauseVideo();
          } else {
            playVideo();
          }
          break;
        case 'rewind':
          {
            const offset = typeof param === 'number' ? param : 10;
            const target = Math.max(0, currentTime - offset);
            seekMediaTo(target);
            setCurrentTime(target);
            lastRealTimeUpdateRef.current = Date.now();
          }
          break;
        case 'forward':
          {
            const offset = typeof param === 'number' ? param : 10;
            const target = Math.min(duration || (currentTime + offset), currentTime + offset);
            seekMediaTo(target);
            setCurrentTime(target);
            lastRealTimeUpdateRef.current = Date.now();
          }
          break;
        case 'prev':
          if (currentTime > 4) {
            seekMediaTo(0);
            setCurrentTime(0);
            lastRealTimeUpdateRef.current = Date.now();
          } else {
            seekMediaTo(0);
            setCurrentTime(0);
          }
          break;
        case 'next':
          handleVideoEndedRef.current?.();
          break;
        case 'toggle_repeat':
          setIsLooping(prev => {
            const next = !prev;
            showToast(next ? 'Repeat Track: ON' : 'Repeat Track: OFF');
            return next;
          });
          break;
        case 'close':
          pauseVideo();
          if (onClose) onClose();
          break;
        default:
          break;
      }
    };
    return () => {
      delete window.__onMediaAction;
    };
  }, [isPlaying, currentTime, duration, isLooping, pauseVideo, playVideo, onClose, showToast]);

  // Mobile Touch Gestures: Downward Swipe (minimize), Edge Swipes (brightness/volume), Double-Tap Rewind/Forward, Long-Press 2X Speed
  const handleTouchStart = (e) => {
    // Ignore touches on interactive HUD controls, sliders, buttons, or speed/quality menus
    if (e.target?.closest?.('button, input, .yt-speed-control-dialog, .yt-quality-control-dialog, .yt-speed-outside-backdrop, .yt-quality-outside-backdrop, .yt-sponsorblock-toast, .yt-chapter-hud-btn, .yt-chapters-undimmed-panel, .yt-chapters-fullscreen-backdrop')) {
      return;
    }

    const touch = e.touches[0];
    const clientX = touch.clientX;
    const clientY = touch.clientY;
    touchStartXRef.current = clientX;
    touchStartYRef.current = clientY;
    touchCurrentYRef.current = clientY;
    isGestureActiveRef.current = false;
    gestureTypeRef.current = null;
    initialBrightnessRef.current = brightnessLevel;
    initialVolumeRef.current = volumeLevel;

    // Start 2X Speed Press-and-Hold timer (triggers anywhere on empty video surface!)
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = setTimeout(() => {
      isHolding2xRef.current = true;
      setIsSpeed2xActive(true);
      nativeCommand("speed",2)
      preSpeedRef.current = playbackSpeed || 1.0;
      if (videoElementRef.current) {
        videoElementRef.current.playbackRate = 2.0;
      }
      if (iframeRef.current?.contentWindow) {
        iframeRef.current.contentWindow.postMessage(JSON.stringify({
          event: 'command',
          func: 'setPlaybackRate',
          args: [2]
        }), PLAYER_ORIGIN);
        iframeRef.current.contentWindow.postMessage(JSON.stringify({
          type: 'tubeYouX_set_speed',
          speed: 2
        }), PLAYER_ORIGIN);
      }
    }, 250);
  };

  const handleTouchMove = (e) => {
    if (e.target?.closest?.('button, input, .yt-speed-control-dialog, .yt-quality-control-dialog, .yt-speed-outside-backdrop, .yt-quality-outside-backdrop, .yt-sponsorblock-toast, .yt-chapter-hud-btn, .yt-chapters-undimmed-panel, .yt-chapters-fullscreen-backdrop')) {
      return;
    }

    const touch = e.touches[0];
    const dy = touch.clientY - touchStartYRef.current;
    const dx = touch.clientX - touchStartXRef.current;
    touchCurrentYRef.current = touch.clientY;

    if (Math.abs(dy) > 10 || Math.abs(dx) > 10) {
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
    }

    if (isHolding2xRef.current) return;

    const boxRect = videoBoxRef.current?.getBoundingClientRect();
    const boxW = boxRect ? boxRect.width : window.innerWidth;
    const relX = boxRect ? touchStartXRef.current - boxRect.left : touchStartXRef.current;

    // Determine gesture type once movement threshold is met
    if (!gestureTypeRef.current && Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
      if(!getAppSettings().gestures){
        if(!isFullscreen && dy>8)gestureTypeRef.current='minimize'
      } else if (isFullscreen) {
        gestureTypeRef.current = relX < boxW * 0.5 ? 'brightness' : 'volume';
      } else {
        if (relX < boxW * 0.35) {
          gestureTypeRef.current = 'brightness';
        } else if (relX > boxW * 0.65) {
          gestureTypeRef.current = 'volume';
        } else if (dy > 8) {
          gestureTypeRef.current = 'minimize';
        }
      }
    }

    if (gestureTypeRef.current === 'brightness') {
      const delta = -dy / Math.max(180,(boxRect?.height || 250)*0.78);
      const nextB = Math.max(0.01, Math.min(1.0, initialBrightnessRef.current + delta));
      setBrightnessLevel(nextB);
      currentBrightnessRef.current = nextB;
      setActiveHud('brightness');
      if (hudTimerRef.current) clearTimeout(hudTimerRef.current);
      try {
        if (window.AndroidScreen?.setScreenBrightness) {
          window.AndroidScreen.setScreenBrightness(nextB);
        }
      } catch { }
    } else if (gestureTypeRef.current === 'volume') {
      const delta = -dy / Math.max(180,(boxRect?.height || 250)*0.78);
      const nextV = Math.max(0.0, Math.min(1.0, initialVolumeRef.current + delta));
      setVolumeLevel(nextV);
      currentVolumeRef.current = nextV;
      setActiveHud('volume');
      if (hudTimerRef.current) clearTimeout(hudTimerRef.current);
      try {
        if (window.AndroidScreen?.setMediaVolume) {
          window.AndroidScreen.setMediaVolume(nextV);
        }
      } catch { }
      if (videoElementRef.current) {
        videoElementRef.current.volume = nextV;
      }
      if (iframeRef.current?.contentWindow) {
        iframeRef.current.contentWindow.postMessage(JSON.stringify({
          event: 'command',
          func: 'setVolume',
          args: [Math.round(nextV * 100)]
        }), PLAYER_ORIGIN);
      }
    } else if (gestureTypeRef.current === 'minimize') {
      if (dy > 8) {
        isGestureActiveRef.current = true;
        setIsGestureDragging(true);
        setDragY(dy);
      }
    }
  };

  const handleTouchEnd = (e) => {
    if (Date.now() < ignoreNextVideoSelectUntilRef.current) {
      return;
    }
    // If touch ended on controls or dialogs, do not trigger video tap / double-tap actions
    if (e.target?.closest?.('button, input, .yt-speed-control-dialog, .yt-quality-control-dialog, .yt-speed-outside-backdrop, .yt-quality-outside-backdrop, .yt-sponsorblock-toast, .yt-chapter-hud-btn, .yt-chapters-undimmed-panel, .yt-chapters-fullscreen-backdrop')) {
      return;
    }

    const now = Date.now();
    lastTouchEndTimeRef.current = now;

    // Schedule gesture HUD fadeout
    if (activeHud) {
      if (hudTimerRef.current) clearTimeout(hudTimerRef.current);
      hudTimerRef.current = setTimeout(() => {
        setActiveHud(null);
      }, 1000);
    }

    // 1. If 2X hold was active, restore normal speed immediately
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    if (isHolding2xRef.current) {
      isHolding2xRef.current = false;
      setIsSpeed2xActive(false);
      const restoreSpeed = preSpeedRef.current || 1.0;
      nativeCommand("speed",restoreSpeed)
      if (videoElementRef.current) {
        videoElementRef.current.playbackRate = restoreSpeed;
      }
      if (iframeRef.current?.contentWindow) {
        iframeRef.current.contentWindow.postMessage(JSON.stringify({
          event: 'command',
          func: 'setPlaybackRate',
          args: [restoreSpeed]
        }), PLAYER_ORIGIN);
        iframeRef.current.contentWindow.postMessage(JSON.stringify({
          type: 'tubeYouX_set_speed',
          speed: restoreSpeed
        }), PLAYER_ORIGIN);
      }
      return;
    }

    // 2. Drag-down gesture to minimize
    const dy = touchCurrentYRef.current - touchStartYRef.current;
    const dx = (e.changedTouches?.[0]?.clientX || touchStartXRef.current) - touchStartXRef.current;
    if (gestureTypeRef.current === 'minimize') {
      if (isGestureActiveRef.current && dy > 80) {
        setDragY(0);
        setIsGestureDragging(false);
        isGestureActiveRef.current = false;
        gestureTypeRef.current = null;
        triggerMinimize();
        return;
      }
      setDragY(0);
      setIsGestureDragging(false);
      isGestureActiveRef.current = false;
      gestureTypeRef.current = null;
      return;
    }

    // If swipe was brightness or volume, finish without triggering tap
    if (gestureTypeRef.current === 'brightness' || gestureTypeRef.current === 'volume') {
      gestureTypeRef.current = null;
      return;
    }

    // 3. If dragging motion occurred, skip tap handling
    if (Math.abs(dy) > 10 || Math.abs(dx) > 10) {
      return;
    }

    // 4. Double-Tap vs Single-Tap Detection (Works seamlessly whether controls are visible or hidden!)
    const tapX = touchStartXRef.current;
    const boxRect = videoBoxRef.current?.getBoundingClientRect();
    const boxW = boxRect ? boxRect.width : window.innerWidth;
    const relX = boxRect ? tapX - boxRect.left : tapX;

    if (now - lastTapTimeRef.current < 280) {
      // Double tap!
      if (singleTapTimerRef.current) {
        clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      lastTapTimeRef.current = 0;

      if (relX < boxW * 0.5) {
        // Rewind 10s
        handleRewind10();
        setDoubleTapFeedback({ type: 'rewind', ts: now });
        setTimeout(() => setDoubleTapFeedback(null), 650);
      } else {
        // Forward 10s
        handleForward10();
        setDoubleTapFeedback({ type: 'forward', ts: now });
        setTimeout(() => setDoubleTapFeedback(null), 650);
      }
    } else {
      // Single tap: delay to allow potential double tap
      lastTapTimeRef.current = now;
      lastTapXRef.current = tapX;
      if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
      singleTapTimerRef.current = setTimeout(() => {
        toggleControls();
      }, 260);
    }
  };

  const handleClickVideo = (e) => {
    if (e) e.stopPropagation();
    if (Date.now() < ignoreNextVideoSelectUntilRef.current) {
      return;
    }
    if (e.target?.closest?.('button, input, .yt-speed-control-dialog, .yt-quality-control-dialog, .yt-speed-outside-backdrop, .yt-quality-outside-backdrop, .yt-sponsorblock-toast, .yt-chapter-hud-btn, .yt-chapters-undimmed-panel, .yt-chapters-fullscreen-backdrop')) {
      return;
    }
    const now = Date.now();
    // Ignore synthetic click event triggered by touchEnd
    if (now - lastTouchEndTimeRef.current < 450 && lastTouchEndTimeRef.current > 0) return;
    toggleControls();
  };

  // Mapping between speed (0.25x - 8.0x) and slider percent (0% - 100%)
  // 0% -> 0.25x | 25% -> 1.0x | 50% -> 2.0x | 75% -> 4.0x | 100% -> 8.0x

  const handleSelectSpeed = (speed) => {
    window.__lastModalOrSheetClosedTime = Date.now();
    ignoreNextVideoSelectUntilRef.current = Date.now() + 650;
    nativeCommand('speed',speed)
    if(video.local)Deck.control({action:'speed',id:video.id,speed})
    setPlaybackSpeed(speed);
    showToast(`Speed: ${speed}x`);
    if (videoElementRef.current) {
      videoElementRef.current.playbackRate = speed;
    }
    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage(JSON.stringify({
        event: 'command',
        func: 'setPlaybackRate',
        args: [speed]
      }), PLAYER_ORIGIN);
      iframeRef.current.contentWindow.postMessage(JSON.stringify({
        type: 'tubeYouX_set_speed',
        speed: speed
      }), PLAYER_ORIGIN);
    }
  };


  useEffect(()=>{
    const connection=navigator.connection
    if(playbackQuality!=='Auto'||!connection)return
    const adapt=()=>{
      const low=connection.saveData||getAppSettings().dataSaver||['slow-2g','2g','3g'].includes(connection.effectiveType)
      iframeRef.current?.contentWindow?.postMessage(JSON.stringify({event:'command',func:'setPlaybackQuality',args:[low?'small':'auto']}),PLAYER_ORIGIN)
    }
    const timer=setTimeout(adapt,1800)
    connection.addEventListener?.('change',adapt)
    return ()=>{clearTimeout(timer);connection.removeEventListener?.('change',adapt)}
  },[video?.id,attempt,playbackQuality])
  const handleSelectQuality = (q) => {
    window.__lastModalOrSheetClosedTime = Date.now();
    ignoreNextVideoSelectUntilRef.current = Date.now() + 650;
    if(useNative && q!==playbackQuality&&!isVideoDownloaded(video.id))reloadMedia()
    setPlaybackQuality(q);
    showToast(`Quality: ${q}`);
    updateQualityMenuState(false);
    const ytQualityMap = {
      'Auto': 'auto',
      '1080p': 'hd1080',
      '720p': 'hd720',
      '480p': 'large',
      '360p': 'medium',
      '240p': 'small',
      '144p': 'tiny'
    };
    const ytQ = ytQualityMap[q] || 'auto';
    if (iframeRef.current?.contentWindow) {
      try {
        iframeRef.current.contentWindow.postMessage(JSON.stringify({
          event: 'command',
          func: 'setPlaybackQuality',
          args: [ytQ]
        }), PLAYER_ORIGIN);
        iframeRef.current.contentWindow.postMessage(JSON.stringify({
          event: 'command',
          func: 'setPlaybackQualityRange',
          args: [ytQ, ytQ]
        }), PLAYER_ORIGIN);
      } catch { }
    }
  };

  const toggleLike = () => {
    const nextLiked = toggleLikeVideo(music?{...video,music:true}:video);
    setIsLiked(nextLiked);
    if (nextLiked) {
      setIsDisliked(false);
      if(!video.local)recordLikeEvent(video);
      if(!music)showToast('Added to Liked videos');
    }
  };

  const toggleDislike = () => {
    if (isDisliked) {
      setIsDisliked(false);
    } else {
      setIsDisliked(true);
      if (isLiked) {
        toggleLikeVideo(music?{...video,music:true}:video);
        setIsLiked(false);
      }
    }
  };

  const handleToggleSubscribe = () => {
    if (!channelObj.name) return;
    const nextSub = toggleSubscription(channelObj);
    setIsSubscribed(nextSub);
    if (nextSub) {
      recordSubscribeEvent(channelObj);
    }
  };

  const handleShare = () => {
    const videoUrl = `https://youtube.com/watch?v=${video.id}`;
    if (navigator.share) {
      navigator.share({
        title: video.title,
        text: `Watch ${video.title} on NeXTube`,
        url: videoUrl,
      }).catch(() => { });
    } else {
      navigator.clipboard?.writeText(videoUrl);
      showToast('Link copied to clipboard!');
    }
  };

  // Infinite scroll for related videos as user scrolls near bottom of watch area
  const handleScrollRelated = (e) => {
    const el = e.currentTarget;
    const y=Math.max(0,el.scrollTop)
    const delta=y-scrollAnchor.current
    if(Math.abs(delta)>=12 || y===0){
      if(delta)setShowNav(delta<0)
      scrollAnchor.current=y
    }
    if (isLoadingRelated || isLoadingMoreRelated || relatedVideos.length === 0) return;
    if (el.scrollHeight - (el.scrollTop + el.clientHeight) < 650) {
      setIsLoadingMoreRelated(true);
      const nextPage = relatedPage + 1;
      fetchMoreRelatedYouTubeVideos(video, nextPage)
        .then((more) => {
          if (more && more.length > 0) {
            setRelatedVideos((prev) => {
              const existingIds = new Set(prev.map((v) => v.id));
              const fresh = more.filter((v) => !existingIds.has(v.id) && v.id !== video.id);
              return fresh.length > 0 ? [...prev, ...fresh] : prev;
            });
            setRelatedPage(nextPage);
          }
        })
        .catch(() => { })
        .finally(() => {
          setIsLoadingMoreRelated(false);
        });
    }
  };

  // ==================== UNIFIED WATCH PLAYER (SEAMLESS FULL-SCREEN & MINIPLAYER) ====================
  const dragProgress = Math.min(dragY / 280, 1);

  const rootStyle = !isPlayerOpen
    ? {
      position: 'fixed',
      bottom: 'calc(var(--yt-nav-height, 56px) + env(safe-area-inset-bottom, 16px) + 16px)',
      right: 16,
      width: 180,
      aspectRatio: '16 / 9',
      zIndex: 2000050,
      borderRadius: 12,
      overflow: 'hidden',
      boxShadow: '0 8px 24px rgba(0,0,0,0.85)',
      border: '1.5px solid rgba(255,255,255,0.2)',
      background: '#000',
      touchAction: 'none',
      transform: `translate(${pipPosition.x}px, ${pipPosition.y}px)`,
      display: isExternalHidden ? 'none' : 'block'
    }
    : {
      position: 'fixed',
      inset: 0,
      zIndex: isFullscreen ? 9999999 : 2000000,
      display: isExternalHidden ? 'none' : 'flex',
      flexDirection: 'column',
      backgroundColor: dragY > 0 ? `rgba(0, 0, 0, ${Math.max(0, 1 - dragProgress * 1.5)})` : '#000000',
      overflow: 'hidden',
      pointerEvents: dragY > 150 ? 'none' : 'auto'
    };

  function changeMode(next){
    setMusic(next)
    localStorage.setItem('nx.music',next?'1':'0')
  }
  const videoBoxStyle = !isPlayerOpen
    ? {
      position: 'relative',
      width: '100%',
      height: '100%',
      overflow: 'hidden',
      backgroundColor: '#000'
    }
    : {
      position: isFullscreen ? 'fixed' : 'relative',
      top: isFullscreen ? 0 : 'auto',
      left: isFullscreen ? 0 : 'auto',
      width: isFullscreen ? '100vw' : '100%',
      height: isFullscreen ? '100vh' : 'auto',
      zIndex: isFullscreen ? 9999999 : 10,
      backgroundColor: '#000',
      transform: !isFullscreen && dragY > 0 ? `translate(${-(dragProgress * 15)}px, ${dragY}px) scale(${1 - dragProgress * 0.45})` : 'none',
      transformOrigin: 'top center',
      borderRadius: !isFullscreen && dragY > 0 ? `${Math.min(dragY * 0.12, 16)}px` : '0px',
      boxShadow: !isFullscreen && dragY > 0 ? '0 12px 36px rgba(0,0,0,0.85)' : 'none',
      transition: isGestureDragging ? 'none' : 'transform 0.22s cubic-bezier(0.16, 1, 0.3, 1), border-radius 0.22s ease',
      overflow: 'hidden'
    };

  return (
    <div
      ref={playerRootRef}
      className={!isPlayerOpen ? (music&&!isInNativePip?'nx-docked':'yt-floating-pip-miniplayer') : `yt-watch-page-container ${isFullscreen ? 'is-fullscreen' : ''} ${isInNativePip ? 'in-native-pip' : ''}`}
      onTouchStart={!isPlayerOpen && !music ? handlePipTouchStart : undefined}
      onTouchMove={!isPlayerOpen && !music ? handlePipTouchMove : undefined}
      onTouchEnd={!isPlayerOpen && !music ? handlePipTouchEnd : undefined}
      onClick={!isPlayerOpen && !music ? handlePipExpand : undefined}
      style={rootStyle}
    >
      {/* Toast Notification Banner (expanded mode) */}
      {isPlayerOpen && toastMsg && (
        <div className="yt-clean-toast">
          <span>{toastMsg}</span>
        </div>
      )}

      {/* PERSISTENT VIDEO SURFACE - NEVER UNMOUNTS, NEVER RESTARTS */}
      <div
        ref={videoBoxRef}
        className={`yt-player-aspect-box ${!isPlayerOpen ? 'in-pip' : ''} ${isFullscreen ? 'is-fullscreen' : ''}`}
        onTouchStart={isPlayerOpen ? handleTouchStart : undefined}
        onTouchMove={isPlayerOpen ? handleTouchMove : undefined}
        onTouchEnd={isPlayerOpen ? handleTouchEnd : undefined}
        onTouchCancel={isPlayerOpen ? handleTouchEnd : undefined}
        onClick={isPlayerOpen ? handleClickVideo : undefined}
        aria-hidden={music && isPlayerOpen && !isInNativePip}
        inert={music && isPlayerOpen && !isInNativePip}
        style={videoBoxStyle}
      >
        {/* Loading Curtain */}
        {failed && isPlayerOpen && <div className="nx-error" onClick={e=>e.stopPropagation()}><span>Playback unavailable</span><button onClick={()=>{retries.current=0;reloadMedia()}}>Retry</button></div>}
        {isPlayerOpen && isVideoLoading && !failed && (
          <div className="yt-player-curtain">
            <span className="nx-buffer-label">{seeking?'Seeking to '+formatTime(currentTime):retries.current?'Reconnecting…':'Buffering…'}</span>
            <div role="status" aria-label={seeking?"Seeking":"Buffering"} className="yt-curtain-spinner-ring" />
          </div>
        )}

        {/* Media Surface (Audio / Video / Iframe) */}
        {useNative ? (!isPlayerOpen&&!isInNativePip&&video.thumbnail?<img alt="" src={video.thumbnail} style={{width:'100%',height:'100%',objectFit:'cover'}}/>:null) : video.local ? null : activeVideoUrl ? (
          <video
            ref={videoElementRef}
            key={video.id+'-media-'+attempt}
            src={activeVideoUrl}
            poster={video.thumbnail}
            className="yt-player-media-element"
            autoPlay
            playsInline
            loop={isLooping&&sleepTimerType!=='end_of_video'}
            onLoadedMetadata={e=>{
              e.currentTarget.playbackRate=playbackSpeedRef.current
              const at=videoInitialTimesRef.current[video.id]
              if(at>0 && at<e.currentTarget.duration)e.currentTarget.currentTime=at
            }}
            onTimeUpdate={(e) => {
              const media=e.currentTarget
              if(checkFrames(media.getVideoPlaybackQuality?.().totalVideoFrames,media.videoWidth>0,!media.paused))return
              if(!acceptTime(media.currentTime,!media.paused))return
              lastRealTimeUpdateRef.current = Date.now();
              setCurrentTime(e.target.currentTime);
              if (e.target.currentTime > 0) setIsVideoLoading(false);
            }}
            onPlay={() => {
              setIsPlaying(true);
            }}
            onPlaying={() => {
              lastRealTimeUpdateRef.current = Date.now();
              setIsPlaying(true);
              setIsVideoLoading(false);
            }}
            onPause={() => {
              if (userPausedRef.current) {
                setIsPlaying(false);
              } else {
                // Background/lockscreen automatic unpause
                if (videoElementRef.current) {
                  setTimeout(() => {
                    if (!userPausedRef.current && !isExternalHidden && !videoElementRef.current?.ended && isPlayingRef.current && videoElementRef.current?.paused) {
                      videoElementRef.current.play().catch(() => {});
                    }
                  }, 80);
                }
              }
            }}
            onWaiting={() => setIsVideoLoading(true)}
            onDurationChange={(e) => {
              if (e.target.duration && !isNaN(e.target.duration)) {
                setMediaDuration(e.target.duration);
              }
            }}
            onError={() => {
              if(!offlineStreamUrl && /^[a-zA-Z0-9_-]{11}$/.test(video.id)){
                skipDirect(video.id)
                reloadMedia()
              }else if(retries.current++<2)reloadMedia()
              else {fail(true);setIsPlaying(false)}
            }}
            onEnded={() => handleVideoEndedRef.current?.()}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'contain',
              opacity: isAudioOnly ? 0 : 1,
              transition: 'opacity 0.2s ease'
            }}
          />
        ) : (
          <iframe
            ref={iframeRef}
            onLoad={e=>{
              const frame=e.currentTarget.contentWindow
              frame?.postMessage(JSON.stringify({event:'listening',id:video.id}),PLAYER_ORIGIN)
              for(const name of ['onStateChange','onError']){
                frame?.postMessage(JSON.stringify({event:'command',func:'addEventListener',args:[name]}),PLAYER_ORIGIN)
              }
            }}
            key={video.id+'-embed-'+attempt}
            className="yt-player-media-element"
            src={iframeSrc}
            title={video.title}
            frameBorder="0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            style={{
              width: '100%',
              height: '100%',
              border: 'none',
              pointerEvents: 'none',
              opacity: isAudioOnly ? 0 : 1,
              transition: 'opacity 0.2s ease'
            }}
          />
        )}

        {/* 1. FLOATING MINIPLAYER OVERLAYS (ONLY when !isPlayerOpen) */}
        {!isPlayerOpen && (!music||isInNativePip) && (
          <>
            {(music || isAudioOnly || video?.isAudioOnly) && (
              <div style={{ position: 'absolute', inset: 0, background: '#121218', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4, padding: 8, zIndex: 1004 }}>
                <img src={video.thumbnail} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: 0.45 }} />
                <Headphones size={20} color="var(--yt-red)" style={{ position: 'relative', zIndex: 2 }} />
                <span style={{ position: 'relative', zIndex: 2, fontSize: 10, color: '#fff', fontWeight: 700, textAlign: 'center', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '85%' }}>
                  {video.title}
                </span>
              </div>
            )}

            {/* Top Left: Pause / Play Button (Debounced, no double-firing) */}
            <button
              className="pip-control-btn pip-top-left"
              onClick={handlePipTogglePlay}
              onTouchStart={(e) => e.stopPropagation()}
              onTouchEnd={handlePipTogglePlay}
              title={isPlaying ? "Pause" : "Play"}
              type="button"
              style={{
                position: 'absolute',
                top: 6,
                left: 6,
                zIndex: 1010,
                background: 'rgba(0,0,0,0.7)',
                border: 'none',
                borderRadius: '50%',
                width: 28,
                height: 28,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
                cursor: 'pointer'
              }}
            >
              {isPlaying ? <Pause size={13} fill="#fff" /> : <Play size={13} fill="#fff" />}
            </button>

            {/* Top Right: Close Button (Debounced, no double-firing) */}
            <button
              className="pip-control-btn pip-top-right"
              onClick={handlePipClose}
              onTouchStart={(e) => e.stopPropagation()}
              onTouchEnd={handlePipClose}
              title="Close player"
              type="button"
              style={{
                position: 'absolute',
                top: 6,
                right: 6,
                zIndex: 1010,
                background: 'rgba(0,0,0,0.7)',
                border: 'none',
                borderRadius: '50%',
                width: 28,
                height: 28,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
                cursor: 'pointer'
              }}
            >
              <X size={14} />
            </button>

            {/* Bottom red progress line */}
            <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 3, background: 'rgba(255,255,255,0.2)', zIndex: 1010 }}>
              <div style={{ height: '100%', width: `${progressPct}%`, background: 'var(--yt-red, #f00)', transition: 'width 0.3s linear' }} />
            </div>

            {/* Touch shield for tap-to-expand */}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                zIndex: 1005,
                background: 'transparent'
              }}
            />
          </>
        )}

        {/* 2. FULL EXPANDED HUD OVERLAYS (ONLY when isPlayerOpen) */}
        {isPlayerOpen && (
          <>

            {/* Audio-Only Visualizer Curtain */}
            {isAudioOnly && (
              <div
                className="yt-audio-only-curtain"
                style={{
                  position: 'absolute',
                  inset: 0,
                  zIndex: 8,
                  background: 'radial-gradient(circle at center, #1c1c24 0%, #09090b 100%)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 12,
                  padding: 20
                }}
              >
                <div style={{ position: 'relative', width: 92, height: 92, borderRadius: '50%', overflow: 'hidden', boxShadow: '0 8px 32px rgba(0,0,0,0.85)', border: '2px solid rgba(255,255,255,0.18)' }}>
                  <img src={video.thumbnail} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Music size={26} color="#fff" />
                  </div>
                </div>
                <div style={{ textAlign: 'center', maxWidth: '85%' }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {video.title}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--yt-text-secondary)', marginTop: 2 }}>
                    {channelObj.name}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(255,0,0,0.15)', padding: '4px 12px', borderRadius: 20, border: '1px solid rgba(255,0,0,0.3)' }}>
                  <Headphones size={13} color="var(--yt-red)" />
                  <span style={{ fontSize: 11, fontWeight: 700, color: '#ff4444' }}>Audio-Only Mode • 85% Data Saved</span>
                </div>
              </div>
            )}

            {/* Double Tap Seek Feedback Ripple Overlays */}
            {doubleTapFeedback && doubleTapFeedback.type === 'rewind' && (
              <div className="yt-seek-ripple yt-seek-ripple-left">
                <div className="yt-seek-pill">
                  <RotateCcw size={28} />
                  <span>10 seconds</span>
                </div>
              </div>
            )}
            {doubleTapFeedback && doubleTapFeedback.type === 'forward' && (
              <div className="yt-seek-ripple yt-seek-ripple-right">
                <div className="yt-seek-pill">
                  <RotateCw size={28} />
                  <span>10 seconds</span>
                </div>
              </div>
            )}

            {/* 2X Hold Speed Banner */}
            {isSpeed2xActive && (
              <div className="yt-speed-hold-badge">
                <FastForward size={16} fill="#fff" />
                <span>2X Speed</span>
              </div>
            )}

            {/* Brightness / Volume Swipe Gesture HUD */}
            {activeHud === 'brightness' && (
              <div className="yt-gesture-hud left">
                {brightnessLevel <= 0.05 ? <Moon size={22} color="#fff" /> : <Sun size={22} color="#fff" />}
                <div className="yt-gesture-meter">
                  <div className="yt-gesture-fill" style={{ height: `${Math.round(brightnessLevel * 100)}%` }} />
                </div>
                <span className="yt-gesture-val">{Math.round(brightnessLevel * 100)}%</span>
              </div>
            )}

            {activeHud === 'volume' && (
              <div className="yt-gesture-hud right">
                {volumeLevel <= 0.01 ? (
                  <VolumeX size={22} color="#fff" />
                ) : volumeLevel < 0.5 ? (
                  <Volume1 size={22} color="#fff" />
                ) : (
                  <Volume2 size={22} color="#fff" />
                )}
                <div className="yt-gesture-meter">
                  <div className="yt-gesture-fill" style={{ height: `${Math.round(volumeLevel * 100)}%` }} />
                </div>
                <span className="yt-gesture-val">{Math.round(volumeLevel * 100)}%</span>
              </div>
            )}

            {/* SponsorBlock Auto-Skip Toast */}
            {skippedToast && (
              <div className="yt-sponsorblock-toast" onClick={(e) => e.stopPropagation()}>
                <div className="yt-sponsorblock-toast-icon">
                  <ShieldCheck size={16} color="#00d26a" />
                </div>
                <span className="yt-sponsorblock-toast-text">
                  Skipped {skippedToast.label}
                </span>
                <button
                  type="button"
                  className="yt-sponsorblock-unskip-btn"
                  onClick={() => handleUnskip(skippedToast.segment)}
                >
                  Unskip
                </button>
              </div>
            )}

            {/* Transient Clean Overlay Controls */}
            <div className={`yt-clean-player-hud ${showControls ? 'visible' : ''}`}>

              {/* Top Controls: Minimize chevron, Close, Playback Speed (up to 8x), Video Quality, Settings Gear */}
              <div
                className="yt-clean-hud-top"
                style={{ display: 'flex', justifyContent: 'space-between', width: '100%', position: 'relative', zIndex: 10003 }}
              >
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    className="yt-player-float-btn"
                    onClick={triggerMinimize}
                    title="Minimize to Picture-in-Picture"
                  >
                    <ChevronDown size={22} />
                  </button>
                  {onClose && (
                    <button
                      className="yt-player-float-btn"
                      onClick={onClose}
                      title="Close player"
                    >
                      <X size={20} />
                    </button>
                  )}
                </div>

                {/* Right side of HUD top: Play speed up to 8x, Video Quality & Settings Gear */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, position: 'relative' }}>
                  {/* Playback Speed Button (0.25x - 8x) */}
                  <button
                    type="button"
                    className="yt-hud-pill-badge"
                    onTouchStart={(e) => e.stopPropagation()}
                    onTouchEnd={(e) => {
                      e.stopPropagation();
                      if (e.cancelable) e.preventDefault();
                      const now = Date.now();
                      if (now - lastSpeedHudTapRef.current < 350) return;
                      lastSpeedHudTapRef.current = now;
                      updateSpeedMenuState(!showSpeedMenuRef.current);
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      const now = Date.now();
                      if (now - lastSpeedHudTapRef.current < 350) return;
                      lastSpeedHudTapRef.current = now;
                      updateSpeedMenuState(!showSpeedMenuRef.current);
                    }}
                    title="Playback Speed (0.25x - 8x)"
                    style={{
                      height: 26,
                      width: 'auto',
                      minWidth: 'unset',
                      maxWidth: 'none',
                      padding: '0 8px',
                      borderRadius: 13,
                      background: playbackSpeed !== 1.0 ? 'var(--yt-red, #ff0000)' : 'rgba(0, 0, 0, 0.6)',
                      fontSize: 11,
                      fontWeight: 600,
                      color: '#fff',
                      border: '1px solid rgba(255, 255, 255, 0.2)',
                      backdropFilter: 'blur(8px)',
                      WebkitBackdropFilter: 'blur(8px)',
                      position: 'relative',
                      zIndex: 10006,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      whiteSpace: 'nowrap',
                      lineHeight: 1,
                      boxSizing: 'border-box',
                      cursor: 'pointer'
                    }}
                  >
                    <span style={{ whiteSpace: 'nowrap', lineHeight: 1 }}>
                      {playbackSpeed.toFixed(playbackSpeed % 1 === 0 ? 0 : 2)}x
                    </span>
                  </button>

                  {/* Video Quality Button (beside speed option) */}
                  <button
                    type="button"
                    className="yt-hud-pill-badge"
                    onTouchStart={(e) => e.stopPropagation()}
                    onTouchEnd={(e) => {
                      e.stopPropagation();
                      if (e.cancelable) e.preventDefault();
                      const now = Date.now();
                      if (now - lastQualityHudTapRef.current < 350) return;
                      lastQualityHudTapRef.current = now;
                      updateQualityMenuState(!showQualityMenuRef.current);
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      const now = Date.now();
                      if (now - lastQualityHudTapRef.current < 350) return;
                      lastQualityHudTapRef.current = now;
                      updateQualityMenuState(!showQualityMenuRef.current);
                    }}
                    title="Video Quality"
                    style={{
                      height: 26,
                      width: 'auto',
                      minWidth: 'unset',
                      maxWidth: 'none',
                      padding: '0 8px',
                      borderRadius: 13,
                      background: playbackQuality !== 'Auto' ? 'var(--yt-red, #ff0000)' : 'rgba(0, 0, 0, 0.6)',
                      fontSize: 11,
                      fontWeight: 600,
                      color: '#fff',
                      border: '1px solid rgba(255, 255, 255, 0.2)',
                      backdropFilter: 'blur(8px)',
                      WebkitBackdropFilter: 'blur(8px)',
                      position: 'relative',
                      zIndex: 10006,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 4,
                      whiteSpace: 'nowrap',
                      lineHeight: 1,
                      boxSizing: 'border-box',
                      cursor: 'pointer'
                    }}
                  >
                    <Sliders size={12} style={{ flexShrink: 0 }} />
                    <span style={{ whiteSpace: 'nowrap', lineHeight: 1 }}>{playbackQuality}</span>
                  </button>


                  {/* Picture in Picture Button */}
                  <button
                    className="yt-player-float-btn"
                    onTouchStart={(e) => e.stopPropagation()}
                    onTouchEnd={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      handleEnterPip();
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleEnterPip();
                    }}
                    title="Picture-in-Picture"
                  >
                    <PictureInPicture2 size={18} />
                  </button>

                  <button
                    className="yt-player-float-btn"
                    onClick={() => setIsSettingsOpen(true)}
                    title="Settings (Speed & Quality)"
                  >
                    <Settings size={20} />
                  </button>
                </div>
              </div>

              {/* Center Clean Controls: Pause / Play Button */}
              <div className="yt-clean-hud-center" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {!isVideoLoading && !draggingSeek.current && <>
                <button className="nx-skip" aria-label="Back 10 seconds" onClick={handleRewind10}><BackTen/>10</button>
                <button
                  className="yt-clean-play-circle"
                  onTouchStart={(e) => e.stopPropagation()}
                  onTouchEnd={e=>e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    togglePlay(e);
                  }}
                  title={isPlaying ? "Pause" : "Play"}
                >
                  {isPlaying ? <Pause size={27} fill="currentColor" /> : <Play size={27} fill="currentColor" style={{ marginLeft: 3 }} />}
                </button>
                <button className="nx-skip" aria-label="Forward 10 seconds" onClick={handleForward10}><AheadTen/>10</button>
                </>}
              </div>

              {draggingSeek.current && <output className="seek-readout">{formatTime(currentTime)}</output>}
              {/* Bottom Clean Scrubber Bar (Signature YouTube Layout) */}
              <div className="yt-clean-hud-bottom">
                {/* 1. Full-Width Progress Scrubber Track */}
                <div className="yt-hud-full-scrubber-container">
                  {/* Visual Segments (with 2px chapter gaps) or Single Red Track */}
                  {chapterSegments && chapterSegments.length > 1 ? (
                    <div
                      style={{
                        position: 'absolute',
                        left: 0,
                        right: 0,
                        height: 4,
                        display: 'flex',
                        gap: 2,
                        pointerEvents: 'none',
                        borderRadius: 2,
                        overflow: 'hidden'
                      }}
                    >
                      {chapterSegments.map((seg, idx) => {
                        const segFillPct = currentTime >= seg.endTime
                          ? 100
                          : currentTime <= seg.startTime
                          ? 0
                          : Math.min(100, Math.max(0, ((currentTime - seg.startTime) / seg.segDuration) * 100));

                        return (
                          <div
                            key={idx}
                            style={{
                              flex: seg.segDuration,
                              height: '100%',
                              background: 'rgba(255, 255, 255, 0.35)',
                              position: 'relative',
                              overflow: 'hidden'
                            }}
                          >
                            <div
                              style={{
                                height: '100%',
                                width: `${segFillPct}%`,
                                background: '#ff0000',
                                transition: 'width 0.1s linear'
                              }}
                            />
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div
                      style={{
                        position: 'absolute',
                        left: 0,
                        right: 0,
                        height: 4,
                        background: 'rgba(255, 255, 255, 0.35)',
                        borderRadius: 2,
                        overflow: 'hidden',
                        pointerEvents: 'none'
                      }}
                    >
                      <div
                        style={{
                          height: '100%',
                          width: `${progressPct}%`,
                          background: '#ff0000',
                          transition: 'width 0.1s linear'
                        }}
                      />
                    </div>
                  )}

                  {/* SponsorBlock segments overlay on scrubber */}
                  {isSponsorBlockEnabled && sponsorSegments.length > 0 && duration > 0 && (
                    <div style={{ position: 'absolute', left: 0, right: 0, height: 4, pointerEvents: 'none', zIndex: 2 }}>
                      {sponsorSegments.map((seg, idx) => {
                        const leftPct = Math.min(100, Math.max(0, (seg.startTime / duration) * 100));
                        const widthPct = Math.min(100 - leftPct, Math.max(0.5, ((seg.endTime - seg.startTime) / duration) * 100));
                        return (
                          <div
                            key={seg.uuid || idx}
                            style={{
                              position: 'absolute',
                              left: `${leftPct}%`,
                              width: `${widthPct}%`,
                              height: '100%',
                              background: CATEGORY_COLORS[seg.category] || '#00d26a',
                              borderRadius: 1
                            }}
                          />
                        );
                      })}
                    </div>
                  )}

                  {/* Native Scrubber Input across 100% full width */}
                  <input
                    type="range"
                    aria-label="Video position" {...scrubber}
                    aria-valuetext={formatTime(currentTime)} className="yt-clean-scrubber-track yt-hud-range"
                  />
                </div>

                {/* 2. Controls & Metadata Row Below Progress Bar */}
                <div className="yt-hud-controls-row">
                  {/* Left: Time and Active Chapter grouped together */}
                  <div className="yt-hud-time-chapter-group">
                    <span className="watch-time">{formatTime(currentTime)} <span>/ {formatTime(duration)}</span></span>
                    {activeChapterInfo && (
                      <>
                        <span style={{ opacity: 0.5, fontSize: 10 }}>•</span>
                        <button
                          type="button"
                          className="yt-chapter-hud-btn"
                          onTouchStart={(e) => e.stopPropagation()}
                          onTouchEnd={(e) => {
                            e.stopPropagation();
                            if (e.cancelable) e.preventDefault();
                            setIsChaptersSheetOpen(true);
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setIsChaptersSheetOpen(true);
                          }}
                          title="View Chapters"
                        >
                          <span className="yt-chapter-hud-title">{activeChapterInfo.title}</span>
                          <ChevronRight size={12} style={{ flexShrink: 0, opacity: 0.8 }} />
                        </button>
                      </>
                    )}
                  </div>

                  {/* Right: Fullscreen Toggle Button alone */}
                  <button
                    className="yt-icon-btn yt-hud-fullscreen-btn"
                    style={{ padding: 4, flexShrink: 0 }}
                    onTouchStart={(e) => e.stopPropagation()}
                    onTouchEnd={(e) => {
                      e.stopPropagation();
                      toggleFullscreen(e);
                    }}
                    onClick={toggleFullscreen}
                    title={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
                  >
                    {isFullscreen ? <Minimize2 size={18} /> : <Maximize2 size={16} />}
                  </button>
                </div>
              </div>
            </div>

            {/* Bottom Red Progress Line (when HUD is hidden, just like YouTube) */}
            {!showControls && duration > 0 && (
              <div
                style={{
                  position: 'absolute',
                  bottom: 0,
                  left: 0,
                  right: 0,
                  height: 3,
                  background: 'transparent',
                  zIndex: 8,
                  pointerEvents: 'none'
                }}
              >
                {/* Sponsor segments */}
                {isSponsorBlockEnabled && sponsorSegments.length > 0 && (
                  <div style={{ position: 'absolute', inset: 0, zIndex: 3 }}>
                    {sponsorSegments.map((seg, idx) => {
                      const leftPct = Math.min(100, Math.max(0, (seg.startTime / duration) * 100));
                      const widthPct = Math.min(100 - leftPct, Math.max(0.5, ((seg.endTime - seg.startTime) / duration) * 100));
                      return (
                        <div
                          key={seg.uuid || idx}
                          style={{
                            position: 'absolute',
                            left: `${leftPct}%`,
                            width: `${widthPct}%`,
                            height: '100%',
                            background: CATEGORY_COLORS[seg.category] || '#00d26a'
                          }}
                        />
                      );
                    })}
                  </div>
                )}

                {/* Chapter segmented progress bar with division gaps */}
                {chapterSegments && chapterSegments.length > 1 ? (
                  <div style={{ display: 'flex', width: '100%', height: '100%', gap: 2 }}>
                    {chapterSegments.map((seg, idx) => {
                      const segFillPct = currentTime >= seg.endTime
                        ? 100
                        : currentTime <= seg.startTime
                        ? 0
                        : Math.min(100, Math.max(0, ((currentTime - seg.startTime) / seg.segDuration) * 100));
                      return (
                        <div
                          key={idx}
                          style={{
                            flex: seg.segDuration,
                            height: '100%',
                            background: 'rgba(255, 255, 255, 0.25)',
                            overflow: 'hidden',
                            position: 'relative'
                          }}
                        >
                          <div
                            style={{
                              height: '100%',
                              width: `${segFillPct}%`,
                              background: '#ff0000',
                              transition: 'width 0.2s linear'
                            }}
                          />
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div style={{ position: 'relative', width: '100%', height: '100%', background: 'rgba(255, 255, 255, 0.25)' }}>
                    <div
                      style={{
                        position: 'absolute',
                        top: 0,
                        bottom: 0,
                        left: 0,
                        width: `${progressPct}%`,
                        background: '#ff0000',
                        transition: 'width 0.25s linear',
                        zIndex: 2
                      }}
                    />
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

          {isPlayerOpen&&diagnostics&&<div className="pc-mask" onClick={()=>inspect(false)}><section><header>Playback details<button onClick={()=>inspect(false)}>Done</button></header>
            <div className="pc-scroll"><p>{useNative?(engine||'Native media'):video.local?'Android audio':offlineStreamUrl?'Saved on device':activeVideoUrl?'Direct media':'Embedded player'} · {failed?'Unavailable':isVideoLoading?'Buffering':isPlaying?'Playing':'Paused'}</p>
            <p>{formatTime(currentTime)} / {formatTime(duration)} · {playbackSpeed}×</p>
            <p>Quality request {playbackQuality} · {debug.current.quality}</p><p>Recovery attempts {retries.current} · {debug.current.state}</p>
            <p>{navigator.onLine?'Online':'Offline'} {navigator.connection?.effectiveType}</p></div></section></div>}
      {music&&!isInNativePip&&(isPlayerOpen?
        <NowPlaying {...{video,currentTime,duration,formatTime,scrubber,isPlaying,togglePlay,shuffle,setShuffle,isLooping,setIsLooping,isLiked,toggleLike,queue,failed,fade,setFade,sound,setSound,eqFailed}}
          minimize={triggerMinimize} close={onClose} back={()=>changeMode(false)} restart={()=>seekMediaTo(0)}
          retry={()=>{retries.current=0;reloadMedia()}} seek={seekMediaTo} loading={isVideoLoading}
          next={queue.length||relatedVideos.length?()=>queue.length?(shuffle?onPlayQueueItem(Math.floor(Math.random()*queue.length)):onPlayNextInQueue()):onSelectVideo({...relatedVideos[0],music:true}):null}
          settings={()=>setIsSettingsOpen(true)} playlist={()=>setShowSaveSheet(true)} openQueue={()=>setShowQueueSheet(true)}
          equalizer={()=>audioPanel.equalizer().catch(()=>showToast('No system equalizer available'))}/>
        :<MiniMusic restart={()=>seekMediaTo(0)} {...{video,isPlaying,togglePlay,progressPct}} expand={onExpand} close={onClose} next={queue.length?onPlayNextInQueue:relatedVideos.length?()=>onSelectVideo({...relatedVideos[0],music:true}):null}/>)}
          {isPlayerOpen && !music && !isFullscreen && showNav &&
            <div className="watch-nav"><BottomNav activeTab={activeTab} onTabChange={onNavigate}/></div>}

      {/* 2. VIDEO DETAILS & ACTIONS SCROLL AREA */}
      {isPlayerOpen && !music && (
        <div
          className="yt-watch-scroll-area"
          onScroll={handleScrollRelated}
          style={{
            opacity: dragY > 0 ? Math.max(0, 1 - dragProgress * 3.5) : 1,
            transform: dragY > 0 ? `translateY(${dragY * 0.3}px)` : 'none',
            pointerEvents: dragY > 0 ? 'none' : 'auto',
            transition: isGestureDragging ? 'none' : 'opacity 0.2s ease, transform 0.2s ease'
          }}
        >
          <div className="nx-title">
            <h1>{video.title}</h1>
            <button className="music-switch" onClick={()=>changeMode(true)}><Headphones size={17}/> Music</button>
          </div>
          <button className="nx-meta" aria-expanded={isDescExpanded} onClick={()=>setIsDescExpanded(!isDescExpanded)}>
            {[video.views,video.timestamp].filter(Boolean).join(' · ')} <strong>{isDescExpanded?'Show less':'More'}</strong>
          </button>
          {isDescExpanded && <div className="nx-description">{activeDescription || 'No description provided.'}</div>}
        {/* Channel Bar: Avatar, Name, Subscribers, and clean Subscribe button */}
            <div className="yt-watch-channel-bar">
              <div
                className="yt-watch-channel-info"
                onClick={() => {
                  if (onOpenChannel) {
                    triggerMinimize();
                    onOpenChannel(channelObj);
                  }
                }}
              >
                <img
                  src={channelObj.avatar}
                  alt={channelObj.name}
                  className="yt-watch-channel-pic"
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = DEFAULT_AVATAR_FALLBACK;
                  }}
                />
                <div className="yt-watch-channel-texts">
                  <span className="yt-watch-channel-title">{channelObj.name}</span>
                  {channelObj.subscribers && channelObj.subscribers!=='Verified Creator' && <span className="yt-watch-sub-count">{channelObj.subscribers}</span>}
                </div>
              </div>

              <button
                className={`yt-subscribe-btn ${isSubscribed ? 'subscribed' : ''}`}
                onClick={handleToggleSubscribe}
              >
                {isSubscribed ? (
                  <>
                    <Bell size={14} fill="currentColor" />
                    <span>Subscribed</span>
                  </>
                ) : (
                  <span>Subscribe</span>
                )}
              </button>
            </div>

            {/* Horizontal Action Buttons Carousel */}
            <div className="yt-watch-actions-scroll-row">
              {/* Like / Dislike Combined Pill with Return YouTube Dislike (RYD) */}
              <div
                className="yt-like-dislike-pill"
                style={{ position: 'relative', overflow: 'hidden' }}
                title={voteData ? `Likes: ${voteData.likes?.toLocaleString()} | Dislikes: ${voteData.dislikes?.toLocaleString()} (${voteData.likeRatio}% positive)` : undefined}
              >
                <div style={{ display: 'flex', alignItems: 'center', height: '100%' }}>
                  <button
                    className={`yt-pill-btn yt-like-btn ${isLiked ? 'active' : ''}`}
                    onClick={toggleLike}
                  >
                    <ThumbsUp size={16} fill={isLiked ? '#fff' : 'none'} />
                    <span>{displayedLikeCount}</span>
                  </button>
                  <div className="yt-pill-divider" />
                  <button
                    className={`yt-pill-btn yt-dislike-btn ${isDisliked ? 'active' : ''}`}
                    onClick={toggleDislike}
                  >
                    <ThumbsDown size={16} fill={isDisliked ? '#fff' : 'none'} />
                    {displayedDislikeCount && (
                      <span style={{ fontSize: 13, fontWeight: 500 }}>{displayedDislikeCount}</span>
                    )}
                  </button>
                </div>
                {/* RYD Sentiment Ratio Bar */}
                {currentLikeRatio !== null && (
                  <div
                    style={{
                      position: 'absolute',
                      bottom: 0,
                      left: 0,
                      right: 0,
                      height: 2,
                      backgroundColor: 'rgba(255, 255, 255, 0.25)',
                      pointerEvents: 'none'
                    }}
                  >
                    <div
                      style={{
                        width: `${currentLikeRatio}%`,
                        height: '100%',
                        backgroundColor: '#fff',
                        transition: 'width 0.3s ease'
                      }}
                    />
                  </div>
                )}
              </div>

              {/* Share Pill */}
              <button className="yt-action-pill-btn" onClick={handleShare}>
                <Share2 size={16} />
                <span>Share</span>
              </button>

              {/* Download Pill (opens quality selection dialog) */}
              <button
                className="yt-action-pill-btn"
                onClick={()=>{
                  const q=getAppSettings().downloadQuality
                  if(privateMode)return showToast('Exit incognito to download')
                  if(q==='Ask'||isDownloaded||downloadProgress!==null)return setShowQualitySheet(true)
                  startVideoDownload(video,q)
                }}
                style={{ color: isDownloaded ? 'var(--yt-blue)' : downloadProgress !== null ? 'var(--yt-red)' : '#fff' }}
              >
                <Download size={16} />
                <span>{isDownloaded ? 'Downloaded' : downloadProgress !== null ? downloadProgress : 'Download'}</span>
              </button>

              {/* Audio-Only Mode Toggle Pill */}
              <button
                className="yt-action-pill-btn"
                onClick={() => {
                  const next = !isAudioOnly;
                  setIsAudioOnly(next);
                  showToast(next ? 'Audio view enabled. Embedded video may still stream.' : 'Video playback restored');
                }}
                style={{
                  color: isAudioOnly ? 'var(--yt-red)' : '#fff',
                  background: isAudioOnly ? 'rgba(255, 0, 0, 0.15)' : undefined,
                  borderColor: isAudioOnly ? 'rgba(255, 0, 0, 0.4)' : undefined,
                  fontWeight: isAudioOnly ? 700 : 500
                }}
                title="Audio-Only Background Streaming (Save 85% Data)"
              >
                <Headphones size={16} color={isAudioOnly ? "var(--yt-red)" : "#fff"} />
                <span>{isAudioOnly ? 'Audio Only' : 'Audio Only'}</span>
              </button>

              {/* Queue Pill */}
              <button
                className="yt-action-pill-btn"
                onClick={() => setShowQueueSheet(true)}
                style={{
                  color: queue && queue.length > 0 ? 'var(--yt-blue, #3ea6ff)' : '#fff',
                  background: queue && queue.length > 0 ? 'rgba(62, 166, 255, 0.15)' : undefined,
                  borderColor: queue && queue.length > 0 ? 'rgba(62, 166, 255, 0.4)' : undefined
                }}
              >
                <ListOrdered size={16} />
                <span>Queue {queue && queue.length > 0 ? `(${queue.length})` : ''}</span>
              </button>

              {/* Save to Playlist Pill */}
              <button className="yt-action-pill-btn" onClick={() => setShowSaveSheet(true)}>
                <Bookmark size={16} fill={isSaved ? 'currentColor' : 'none'} />
                <span>Save</span>
              </button>

              {/* 3 Dots More Pill */}
              <button className="yt-action-pill-btn yt-pill-circle" onClick={() => setIsSettingsOpen(true)}>
                <MoreHorizontal size={18} />
              </button>
            </div>

            {!getAppSettings().hideComments && <>
            <div
              className="yt-watch-comments-card"
              onClick={() => {

                if (onOpenComments) onOpenComments();
              }}
            >
              <div className="yt-comments-card-header">
                <span style={{ fontWeight: 700, fontSize: 13 }}>Comments</span>
                <span style={{ color: 'var(--yt-text-secondary)', fontSize: 12, marginLeft: 6 }}>
                  {video.commentsCount || ''}
                </span>
                <div style={{ flex: 1 }} />
                <span style={{ color: 'var(--yt-text-secondary)', fontSize: 16 }}>⋮</span>
              </div>

              {realComments.length > 0 ? (
                <div className="yt-comments-teaser-row">
                  <img
                    src={realComments[0].avatar}
                    alt=""
                    className="yt-comments-teaser-avatar"
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = DEFAULT_AVATAR_FALLBACK;
                    }}
                  />
                  <div className="yt-comments-teaser-content">
                    <span className="yt-comments-teaser-author">{realComments[0].author}</span>
                    <p className="yt-comments-teaser-text">{realComments[0].text}</p>
                  </div>
                </div>
              ) : (
                <div className="yt-comments-teaser-row" style={{ color: 'var(--yt-text-secondary)', fontSize: 13 }}>
                  <span>{isLoadingComments ? 'Loading comments...' : 'Tap to read comments'}</span>
                </div>
              )}
            </div>

            </>}
            {/* Up Next Recommended Videos Feed (Full bleed edge-to-edge) */}
            <div className="yt-watch-related-list" style={{ marginTop: 16 }}>
              {isLoadingRelated && relatedVideos.length === 0 && (
                <div style={{ textAlign: 'center', padding: '36px 0', color: 'var(--yt-text-secondary)', fontSize: 13 }}>
                  <div className="feed-spinner" style={{ margin: '0 auto 12px', width: 28, height: 28 }} />
                  <span>Loading recommended videos...</span>
                </div>
              )}

              {relatedVideos.map((item) => (
                <VideoCard
                  key={item.id}
                  video={item}
                  onSelectVideo={(vid) => {
                    const now = Date.now();
                    if (
                      now < ignoreNextVideoSelectUntilRef.current ||
                      (window.__lastModalOrSheetClosedTime && now - window.__lastModalOrSheetClosedTime < 650)
                    ) {
                      return;
                    }
                    if (onSelectVideo) onSelectVideo(vid);
                  }}
                />
              ))}

              {/* Bottom loading spinner when scrolling for more */}
              {isLoadingMoreRelated && (
                <div className="feed-loading-more" style={{ padding: '20px 0 40px' }}>
                  <div className="feed-spinner" />
                </div>
              )}
            </div>
          </div>
      )}

          {/* Download Quality Selection Bottom Sheet */}
          {isPlayerOpen && showQualitySheet && (
            <div className="yt-sheet-backdrop" onClick={() => setShowQualitySheet(false)}>
              <div className="yt-bottom-sheet" onClick={(e) => e.stopPropagation()} style={{ maxHeight: '65%' }}>
                <div className="sheet-handle-bar" />
                <div className="sheet-header-row">
                  <span className="sheet-title">Download video</span>
                  <button className="sheet-close-btn" onClick={() => setShowQualitySheet(false)}>
                    <X size={20} />
                  </button>
                </div>

                <div style={{ padding: '8px 16px 24px 16px' }}>
                  <p style={{ fontSize: 13, color: 'var(--yt-text-secondary)', marginBottom: 14 }}>
                    Choose a preferred quality. Availability depends on the source.
                  </p>
                  {[
                    { label: 'Full HD (1080p)', size: 'Most detail', res: '1080p FHD' },
                    { label: 'High Definition (720p)', size: 'Balanced', res: '720p HD', recommended: true },
                    { label: 'Medium (480p)', size: 'Less data', res: '480p SD' },
                    { label: 'Low (360p)', size: 'Data saver', res: '360p Data Saver' },
                    { label: 'Audio stream', size: 'Audio only', res: 'Audio Only' }
                  ].map(q => (
                    <div
                      key={q.res}
                      onClick={() => {
                        if(privateMode){showToast('Exit incognito to download');return}
                        startVideoDownload(video, q.res);
                        setShowQualitySheet(false);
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
                        border: q.recommended ? '1px solid var(--yt-red)' : '1px solid #333'
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 14 }}>{q.label}</div>
                        <div style={{ fontSize: 12, color: 'var(--yt-text-secondary)' }}>{q.size} {q.recommended && '• Recommended'}</div>
                      </div>
                      <Download size={18} color={q.recommended ? "var(--yt-red)" : "#fff"} />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Settings Modal (Speed, Quality, Audio Only, PiP, SponsorBlock, Sleep Timer) */}
          {isPlayerOpen && (isSettingsOpen || showSpeedMenu || showQualityMenu) && (
            <PlayerSettingsModal audioTrack={!!video.isAudioOnly} initialPage={showSpeedMenu?'speed':showQualityMenu?'quality':'main'}
              isLooping={isLooping} onToggleLoop={()=>setIsLooping(v=>!v)}
              onDetails={()=>inspect(true)} speed={playbackSpeed}
              quality={playbackQuality}
              onSelectSpeed={handleSelectSpeed}
              onSelectQuality={handleSelectQuality}
              isAudioOnly={isAudioOnly}
              onToggleAudioOnly={() => {
                const next = !isAudioOnly;
                setIsAudioOnly(next);
                showToast(next ? 'Audio-only mode enabled' : 'Video restored');
              }}
              isSponsorBlockEnabled={isSponsorBlockEnabled}
              onToggleSponsorBlock={handleToggleSponsorBlock}
              sleepTimerType={sleepTimerType}
              sleepTimerRemaining={sleepTimerRemaining}
              onSelectSleepTimer={handleSelectSleepTimer}
              onEnterPip={handleEnterPip}
              onClose={()=>{setIsSettingsOpen(false);updateSpeedMenuState(false);updateQualityMenuState(false)}}
            />
          )}

          {/* Video Chapters Bottom Sheet */}
          {isPlayerOpen && isChaptersSheetOpen && (
            <ChaptersSheet
              chapters={chapters}
              currentTime={currentTime}
              isFullscreen={isFullscreen}
              onSeek={(time) => {
                seekMediaTo(time);
                setCurrentTime(time);
                lastRealTimeUpdateRef.current = Date.now();
                resetControlsTimeout();
              }}
              onClose={() => setIsChaptersSheetOpen(false)}
            />
          )}



          {/* Save to Playlist Sheet */}
          {showSaveSheet && (
            <SaveToPlaylistSheet
              video={video}
              onClose={() => setShowSaveSheet(false)}
              onToast={showToast}
            />
          )}

          {/* Playback Queue Sheet */}
          {showQueueSheet && (
            <QueueSheet
              queue={queue}
              currentVideo={video}
              onPlayQueueItem={(idx) => {
                if (onPlayQueueItem) onPlayQueueItem(idx);
                setShowQueueSheet(false);
              }}
              onRemoveFromQueue={onRemoveFromQueue}
              onReorder={onReorder} onClearQueue={onClearQueue}
              onClose={() => setShowQueueSheet(false)}
            />
          )}
        </div>
      );
}
