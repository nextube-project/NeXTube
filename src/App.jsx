import {rememberArtwork} from './services/thumbnailCache'
import {uniqueVideos,profileStore} from './services/profiles'
import {resumeAt,channelLabel,muted,toggleMute,getAppSettings} from './services/storageService'
import React, { useState, useEffect, useRef, useCallback } from 'react';
import Header from './components/Header';
import CategoryChips from './components/CategoryChips';
import VideoCard from './components/VideoCard';
import ShortsShelf from './components/ShortsShelf';
import BottomNav from './components/BottomNav';
const MusicHome=React.lazy(()=>import('./components/MusicHome'))
const WatchPlayer=React.lazy(()=>import('./components/WatchPlayer'));
const ShortsView=React.lazy(()=>import('./components/ShortsView'));
const SubscriptionsView=React.lazy(()=>import('./components/SubscriptionsView'));
const YouView=React.lazy(()=>import('./components/YouView'));
import CommentsSheet from './components/CommentsSheet';
const SearchModal=React.lazy(()=>import('./components/SearchModal'));
import NotificationsModal from './components/NotificationsModal';
const ChannelView=React.lazy(()=>import('./components/ChannelView'));
import DeviceFrame from './components/DeviceFrame';
import VideoActionSheet from './components/VideoActionSheet';
import SaveToPlaylistSheet from './components/SaveToPlaylistSheet';
import { RotateCw, WifiOff, Sparkles, ArrowDownToLine } from 'lucide-react';

import { mergeInbox, markRead } from './services/inbox.js';
import { secureGetSync, secureSetSync } from './services/secureStorage';
import { fetchCategoryVideos, fetchMoreCategoryVideos, fetchLiveShorts } from './services/youtubeApi';
import { getSubscriptions, KEYS, getPlaybackQueue, savePlaybackQueue, DEFAULT_AVATAR } from './services/storageService';
import { getPersonalizedFeed } from './services/recommendationEngine';
import { checkForAppUpdate, GITHUB_RELEASES_URL } from './services/updateService';
import { App as CapApp } from '@capacitor/app';

export default function App() {
  const [activeTab, setActiveTab] = useState('home');
  const [activeCategory, setActiveCategory] = useState('All');

  // Real live feed videos (starts empty, NEVER mock data!)
  const [feedVideos, setFeedVideos] = useState([]);
  const [isFeedLoading, setIsFeedLoading] = useState(true);
  const [isFetchingMore, setIsFetchingMore] = useState(false);
  const [feedPage, setFeedPage] = useState(0);
  const [networkError, setNetworkError] = useState(false);

  const [currentVideo, setCurrentVideo] = useState(null);
  const [isPlayerOpen, setIsPlayerOpen] = useState(false);
  const [selectedShort, setSelectedShort] = useState(null);

  // Channel View Modal
  const [selectedChannel, setSelectedChannel] = useState(null);

  // Modals & Drawers
  const [isCommentsOpen, setIsCommentsOpen] = useState(false);
  const [commentsVideo, setCommentsVideo] = useState(null);
  const [profileNested,setProfileNested]=useState(false)
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [inbox, setInbox] = useState(() => mergeInbox(secureGetSync(KEYS.INBOX, []), [], getSubscriptions()));
  const [prefs,setPrefs]=useState(getAppSettings)
  useEffect(()=>{
    const refresh=()=>setPrefs(getAppSettings())
    window.addEventListener('nx-settings',refresh)
    return ()=>window.removeEventListener('nx-settings',refresh)
  },[])
  const visibleFeed=React.useMemo(()=>{
    const hidden=new Set(muted())
    return feedVideos.filter(v=>!hidden.has(channelLabel(v)))
  },[feedVideos,prefs])
  const unreadCount = prefs.showBadge ? inbox.filter(n => n.unread).length : 0;
  const discover = useCallback(videos => {
    const subscriptions = getSubscriptions();
    setInbox(prev => mergeInbox(prev, getAppSettings().subscriptionAlerts?videos:[], subscriptions));
  }, []);
  useEffect(() => { secureSetSync(KEYS.INBOX, inbox); }, [inbox]);
  useEffect(() => {
    const refresh = () => discover(feedVideos);
    refresh();
    window.addEventListener('nextube_subscriptions_changed', refresh);
    return () => window.removeEventListener('nextube_subscriptions_changed', refresh);
  }, [feedVideos, discover]);
  const [connectionNotice, setConnectionNotice] = useState(null);
  const mainBodyRef = useRef(null);

  // Playback Queue & Video Context Menu
  const [queue, setQueue] = useState(getPlaybackQueue);
  const [actionMenuVideo, setActionMenuVideo] = useState(null);
  const [savePlaylistVideo, setSavePlaylistVideo] = useState(null);
  const [appToast, setAppToast] = useState(null);
  const [updateModal, setUpdateModal] = useState(null);

  const showAppToast = (msg) => {
    setAppToast(msg);
    setTimeout(() => setAppToast(null), 2800);
  };

  const handleAddToQueue = (video) => {
    setQueue((prev) => {
      const next = [...prev, video];
      savePlaybackQueue(next);
      return next;
    });
    showAppToast(`Added to queue (${queue.length + 1})`);
  };

  const handlePlayNext = (video) => {
    setQueue((prev) => {
      const next = [video, ...prev];
      savePlaybackQueue(next);
      return next;
    });
    showAppToast('Will play next');
  };

  const handlePlayNextInQueue = () => {
    if (queue.length > 0) {
      const nextVid = queue[0];
      const remaining = queue.slice(1);
      setQueue(remaining);
      savePlaybackQueue(remaining);
      setCurrentVideo({...nextVid,music:nextVid.music||currentVideo?.music});
      setPlaybackTime(0);
    } else {
      showAppToast('Queue is empty');
    }
  };

  const handlePlayQueueItem = (index) => {
    if (queue[index]) {
      const target = queue[index];
      const remaining = queue.filter((_, i) => i !== index);
      setQueue(remaining);
      savePlaybackQueue(remaining);
      setCurrentVideo({...target,music:target.music||currentVideo?.music});
      setPlaybackTime(0);
    }
  };

  const handleRemoveFromQueue = (index) => {
    setQueue((prev) => {
      const next = prev.filter((_, i) => i !== index);
      savePlaybackQueue(next);
      return next;
    });
    showAppToast('Removed from queue');
  };

  const handleClearQueue = () => {
    setQueue([]);
    savePlaybackQueue([]);
    showAppToast('Queue cleared');
  };

  const handlePlayPlaylist = (playlistVideos, startIndex = 0) => {
    if (!playlistVideos || playlistVideos.length === 0) return;
    const current = playlistVideos[startIndex];
    const upNext = [...playlistVideos.slice(startIndex + 1), ...playlistVideos.slice(0, startIndex)];
    setQueue(upNext);
    savePlaybackQueue(upNext);
    setCurrentVideo(current);
    setPlaybackTime(0);
    setIsPlayerOpen(true);
    showAppToast(`Playing playlist (${playlistVideos.length} videos)`);
  };

  useEffect(() => {
    window.__openVideoMenu = (v) => setActionMenuVideo(v);
  }, []);

  const handleOpenComments = (targetVideo = null) => {
    setCommentsVideo(targetVideo || currentVideo || visibleFeed[0]);
    setIsCommentsOpen(true);
  };

  // Device Mode: 'phone' (mockup on desktop) or 'fullscreen'
  const [deviceMode, setDeviceMode] = useState('phone');
  const [isPlayerFullscreen, setIsPlayerFullscreen] = useState(false);

  // Handle Android Native Hardware / Gesture Back Button
  useEffect(() => {
    let listener = null;
    let disposed=false;

    const setupBackListener = async () => {
      listener = await CapApp.addListener('backButton', () => {
        if(disposed)return;
        if(updateModal){setUpdateModal(null);return;}
        if (selectedChannel) {
          setSelectedChannel(null);
        } else if (isCommentsOpen) {
          setIsCommentsOpen(false);
        } else if (isNotificationsOpen) {
          setIsNotificationsOpen(false);
        } else if (isSearchOpen) {
          setIsSearchOpen(false);
        } else if (isPlayerOpen) {
          if(!window.dispatchEvent(new Event('nx-controls-back',{cancelable:true})))return
          if (isPlayerFullscreen || window.__isPlayerFullscreen) {
            window.__exitPlayerFullscreen?.();
            setIsPlayerFullscreen(false);
            return;
          }
          setIsPlayerOpen(false); // minimize to floating PIP miniplayer
        } else if(activeTab==='music' && !window.dispatchEvent(new Event('nx-music-back',{cancelable:true}))){
          return
        } else if(activeTab==='you' && !window.dispatchEvent(new Event('nx-profile-back',{cancelable:true}))){
          return
        } else if (activeTab !== 'home') {
          setActiveTab('home');
        } else {
          CapApp.exitApp();
        }
      });
      if(disposed) listener.remove();
    };

    setupBackListener();

    return () => {
      disposed=true;
      if (listener) listener.remove();
    };
  }, [selectedChannel, isCommentsOpen, isNotificationsOpen, isSearchOpen, isPlayerOpen, isPlayerFullscreen, activeTab,updateModal]);

// Hydrate encrypted storage and pre-warm live shorts feed on launch
useEffect(() => {

  if(!getAppSettings().hideShorts&&!getAppSettings().dataSaver&&navigator.onLine)fetchLiveShorts(false).catch(()=>{});

  // Native Android PiP global listener: toggles in-native-pip class on body
  window.__onAndroidPipChange = (inPip) => {
    document.body.classList.toggle('in-native-pip', !!inPip);
    window.dispatchEvent(new CustomEvent('androidPipChange', { detail: { inPip: !!inPip } }));
  };
  return () => {
    delete window.__onAndroidPipChange;
  };
}, []);

// Dynamic PiP aspect ratio sync: 9:16 for Shorts vs 16:9 for normal video
useEffect(() => {
  try {
    if (!getAppSettings().pipEnabled || (currentVideo?.isAudioOnly && activeTab!=='shorts')) window.AndroidScreen?.setPipModeType?.('disabled');
    else if (activeTab === 'shorts') {
      window.AndroidScreen?.setPipModeType?.('shorts');
    } else if (currentVideo) {
      window.AndroidScreen?.setPipModeType?.('video');
    } else {
      window.AndroidScreen?.setPipModeType?.('none');
    }
  } catch {}
}, [activeTab, currentVideo]);

const [shortsRefreshKey, setShortsRefreshKey] = useState(0);
const [homeRefreshKey, setHomeRefreshKey] = useState(0);
const [homePullDistance, setHomePullDistance] = useState(0);
const [isHomeRefreshing, setIsHomeRefreshing] = useState(false);
const homeTouchStartYRef = useRef(0);

// A slow response for a previous category must never overwrite the active one.
const feedRequest = useRef(0);
const loadedCategory = useRef(null);
const loadFeed = async (cat, forceRefresh = false) => {
  const request = ++feedRequest.current;
  const retain = loadedCategory.current === cat;
  let cached=[]
  if(!retain){
    try{
      const entry=JSON.parse(profileStore.getItem(cat==='All'?'nx.home':'nx.feed.'+cat))
      if(!navigator.onLine || Date.now()-entry.time<86400000)cached=uniqueVideos(entry.items)
    }catch{}
  }
  if (!retain) { loadedCategory.current = cached.length?cat:null; setFeedVideos(cached); }
  setIsFeedLoading(true);
  setIsFetchingMore(false);
  setNetworkError(false);
  if(!navigator.onLine && cached.length){setIsFeedLoading(false);return}
  if (forceRefresh) setHomeRefreshKey(prev => prev + 1);
  try {
    let videos
    for (let attempt=0;attempt<2;attempt++){
      let timer
      try {
        videos=await Promise.race([fetchCategoryVideos(cat,forceRefresh||!!attempt),new Promise(resolve=>{timer=setTimeout(()=>resolve([]),12000)})])
      }catch{}finally{clearTimeout(timer)}
      if(videos?.length || !navigator.onLine || request!==feedRequest.current)break
    }
    if (request !== feedRequest.current) return;
    if (!videos?.length) throw new Error('No feed available');
    if (cat === 'All') {
      try {
        const personalized = await getPersonalizedFeed(videos, forceRefresh);
        if (personalized?.length) videos = personalized;
      } catch { /* Keep the original feed. */ }
    }
    if (request !== feedRequest.current) return;
    loadedCategory.current = cat;
    setFeedPage(0);
    const fresh=uniqueVideos(videos)
    setFeedVideos(fresh)
    try{profileStore.setItem(cat==='All'?'nx.home':'nx.feed.'+cat,JSON.stringify({time:Date.now(),items:fresh.slice(0,12)}))}catch{}
    if(navigator.onLine && !getAppSettings().dataSaver && !navigator.connection?.saveData){
      for(const item of fresh.slice(0,3))if(item.thumbnail)rememberArtwork(item.thumbnail)
    }
  } catch {
    if (request !== feedRequest.current) return;
    if (retain || cached.length) {
      setConnectionNotice('Refresh failed. Showing earlier videos.');
      setTimeout(() => setConnectionNotice(null), 3200);
    } else setNetworkError(true);
  } finally {
    if (request === feedRequest.current) setIsFeedLoading(false);
  }
};

// Infinite Scroll: Fetch more videos when nearing bottom of Home feed
const loadMoreFeed = useCallback(async () => {
  if (isFeedLoading || isFetchingMore || networkError || feedVideos.length === 0) return;
  setIsFetchingMore(true);
  const request = feedRequest.current;
  const nextPage = feedPage + 1;

  try {
    const more = await fetchMoreCategoryVideos(activeCategory, nextPage);
    if (request !== feedRequest.current) return;
    if (more && more.length > 0) {
      setFeedVideos((prev) => {
        const existingIds = new Set(prev.map(v => v.youtubeEmbedId||v.id));
        const fresh = uniqueVideos(more).filter(v => !existingIds.has(v.youtubeEmbedId||v.id));
        return fresh.length > 0 ? [...prev, ...fresh] : prev;
      });
      setFeedPage(nextPage);
    }
  } catch (e) {
    console.warn('Failed to load more feed videos:', e);
  } finally {
    if (request === feedRequest.current) setIsFetchingMore(false);
  }
}, [isFeedLoading, isFetchingMore, networkError, feedVideos, feedPage, activeCategory]);

// Attach infinite scroll listener on mainBody container and window
useEffect(() => {
  if (activeTab !== 'home') return;
  const container = mainBodyRef.current;

  const onScroll = () => {
    if (isFeedLoading || isFetchingMore || networkError || feedVideos.length === 0) return;
    const scrollHeight = container ? container.scrollHeight : document.documentElement.scrollHeight;
    const scrollTop = container ? container.scrollTop : (window.scrollY || document.documentElement.scrollTop);
    const clientHeight = container ? container.clientHeight : window.innerHeight;
    if (scrollHeight - (scrollTop + clientHeight) < 850) {
      loadMoreFeed();
    }
  };

  if (container) {
    container.addEventListener('scroll', onScroll, { passive: true });
  }
  window.addEventListener('scroll', onScroll, { passive: true });

  return () => {
    if (container) container.removeEventListener('scroll', onScroll);
    window.removeEventListener('scroll', onScroll);
  };
}, [activeTab, isFeedLoading, isFetchingMore, networkError, feedVideos, loadMoreFeed]);

// Auto-Reconnect Listener: listen to 'online' & 'offline' & navigator.onLine
useEffect(() => {
  const handleOnline = () => {
    setConnectionNotice('Back online • Auto-reloading feed...');
    setTimeout(() => setConnectionNotice(null), 3200);
    loadFeed(activeCategory, true);
  };

  const handleOffline = () => {
    setConnectionNotice('No internet connection • Offline mode');
    setTimeout(() => setConnectionNotice(null), 3200);
  };

  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);

  return () => {
    window.removeEventListener('online', handleOnline);
    window.removeEventListener('offline', handleOffline);
  };
}, [activeCategory]);

// Fetch real YouTube videos on category change
useEffect(() => {
  let active = true;
  queueMicrotask(() => { if (active) loadFeed(activeCategory, false); });
  return () => { active = false; feedRequest.current++; };
}, [activeCategory]);

// Dismiss launch splash when intro finishes or feed is ready
useEffect(() => {
  const splashEl = document.getElementById('nextube-launch-splash');
  if (!splashEl) return;

  const dismissSplash = () => {
    if (splashEl.classList.contains('splash-hidden')) return;
    splashEl.classList.add('splash-hidden');
    setTimeout(() => {
      try {
        splashEl.remove();
      } catch {}
    }, 450);
  };

  const timer = setTimeout(dismissSplash, 380);

  return () => {
    clearTimeout(timer);
  };
}, []);

// In-app Update Checker: Checks for new versions on GitHub (silent on startup, manual via event)
useEffect(() => {
  const timer = setTimeout(async () => {
    try {
      const res = await checkForAppUpdate(false);
      if (res && res.hasUpdate) {
        setUpdateModal(res);
      }
    } catch {}
  }, 4500);

  const handleManualModal = (e) => {
    if (e.detail && e.detail.hasUpdate) {
      setUpdateModal(e.detail);
    }
  };
  window.addEventListener('nextube_show_update_modal', handleManualModal);

  return () => {
    clearTimeout(timer);
    window.removeEventListener('nextube_show_update_modal', handleManualModal);
  };
}, []);

// Tab change & tab re-tap refresh (Home & Shorts)
const handleTabChange = (targetTab) => {
  if (targetTab === activeTab) {
    if(targetTab==='you')window.dispatchEvent(new Event('nx-profile-root'))
    if (targetTab === 'home') {
      if (mainBodyRef.current) mainBodyRef.current.scrollTo({ top: 0, behavior: 'smooth' });
      window.scrollTo({ top: 0, behavior: 'smooth' });
      loadFeed(activeCategory, true); // TRUE = force refresh with new videos!
    } else if (targetTab === 'shorts') {
      setShortsRefreshKey(prev => prev + 1); // Triggers fresh reload in ShortsView!
    }
    return;
  }
  if(mainBodyRef.current)mainBodyRef.current.scrollTop=0
  setActiveTab(targetTab);
};

// Pull-to-refresh on Home Feed (ONLY when at the very top of the feed)
const handleHomeTouchStart = (e) => {
  const container = mainBodyRef.current;
  const currentScrollTop = container ? container.scrollTop : (window.scrollY || document.documentElement.scrollTop);
  if (currentScrollTop <= 8) {
    homeTouchStartYRef.current = e.touches[0].clientY;
  } else {
    homeTouchStartYRef.current = 0;
  }
};

const handleHomeTouchMove = (e) => {
  const container = mainBodyRef.current;
  const currentScrollTop = container ? container.scrollTop : (window.scrollY || document.documentElement.scrollTop);
  if (homeTouchStartYRef.current > 0 && currentScrollTop <= 8) {
    const dy = e.touches[0].clientY - homeTouchStartYRef.current;
    if (dy > 0) {
      setHomePullDistance(Math.min(dy * 0.45, 80));
    }
  }
};

const handleHomeTouchEnd = () => {
  if (homePullDistance > 55) {
    setIsHomeRefreshing(true);
    loadFeed(activeCategory, true).finally(() => {
      setIsHomeRefreshing(false);
      setHomePullDistance(0);
    });
  } else {
    setHomePullDistance(0);
  }
  homeTouchStartYRef.current = 0;
};

const [playbackTime, setPlaybackTime] = useState(0);

// Handle Video Selection -> opens full WatchPlayer from the very top
// Protected against ghost clicks right after closing the miniplayer
const handleSelectVideo = (video) => {
  if (window.__lastPipClosedTime && Date.now() - window.__lastPipClosedTime < 600) {
    return;
  }
  setCurrentVideo(video);
  setPlaybackTime(resumeAt(video.id));
  setIsPlayerOpen(true);
};

// Handle Shorts Selection
const handleSelectShort = (short = null) => {
  if (window.__lastPipClosedTime && Date.now() - window.__lastPipClosedTime < 600) {
    return;
  }
  setSelectedShort(short);
  setActiveTab('shorts');
  setIsPlayerOpen(false);
};

// Minimize Watch Player to floating PIP Miniplayer
const handleMinimizePlayer = () => {
  if (isPlayerFullscreen || window.__isPlayerFullscreen) {
    window.__exitPlayerFullscreen?.();
    setIsPlayerFullscreen(false);
  }
  setIsPlayerOpen(false);
};

// Expand MiniPlayer back to Full Watch Player
const handleExpandPlayer = () => {
  setIsPlayerOpen(true);
};

// Close Player Completely
const handleClosePlayer = () => {
  if (isPlayerFullscreen || window.__isPlayerFullscreen) {
    window.__exitPlayerFullscreen?.();
    setIsPlayerFullscreen(false);
  }
  setIsPlayerOpen(false);
  setCurrentVideo(null);
  setPlaybackTime(0);
};

return (
  <React.Suspense fallback={<div className="nx-skeleton"/>}><DeviceFrame deviceMode={deviceMode} onToggleDeviceMode={setDeviceMode}>
    {/* Auto-Reconnect / Network Toast Banner */}
    {connectionNotice && (
      <div
        className="yt-clean-toast"
        style={{
          background: connectionNotice.includes('online') ? '#107c41' : '#c42b1c',
          border: 'none'
        }}
      >
        <span>{connectionNotice}</span>
      </div>
    )}

    {!isPlayerOpen && !(activeTab==='you' && profileNested) && activeTab !== 'shorts' && activeTab !== 'music' && !isSearchOpen && !isPlayerFullscreen && (
      <Header
        onOpenSearch={() => setIsSearchOpen(true)}
        onOpenNotifications={() => setIsNotificationsOpen(true)}
        onTabChange={handleTabChange}
        unreadCount={unreadCount}
      />
    )}

    {/* Category Chips Bar: ONLY visible on Home when NOT watching a video */}
    {!isPlayerOpen && activeTab === 'home' && (
      <CategoryChips
        activeCategory={activeCategory}
        onSelectCategory={setActiveCategory}
      />
    )}

    {/* Main Body Content */}
    <main ref={mainBodyRef} className={`mobile-body ${activeTab === 'shorts' ? 'shorts-active' : ''}`}>
      {activeTab==='music' && <MusicHome onSearch={()=>setIsSearchOpen(true)} playerOpen={isPlayerOpen} playList={handlePlayPlaylist} play={v=>handleSelectVideo({...v,music:true})} enqueue={handleAddToQueue}/>}
      {/* HOME TAB */}
      {activeTab === 'home' && (
        <div
          style={{ paddingTop: 4, minHeight: '100%' }}
          onTouchStart={handleHomeTouchStart}
          onTouchMove={handleHomeTouchMove}
          onTouchEnd={handleHomeTouchEnd}
        >
          {/* Pull-to-refresh spinner */}
          {(homePullDistance > 0 || isHomeRefreshing) && (
            <div
              className="shorts-pull-indicator"
              style={{
                opacity: Math.min((homePullDistance / 50), 1),
                transform: `translateX(-50%) translateY(${Math.min(homePullDistance * 0.5, 30)}px)`
              }}
            >
              <RotateCw size={16} className={isHomeRefreshing ? "spin-disc" : ""} />
              <span>{isHomeRefreshing ? 'Refreshing feed...' : homePullDistance > 55 ? 'Release to reload' : 'Pull down to reload'}</span>
            </div>
          )}

          {/* Initial Loading State */}
          {isFeedLoading && !isHomeRefreshing && feedVideos.length === 0 && (
            <div role="status" aria-label="Loading videos"><div className="nx-skeleton"/><div className="nx-skeleton"/></div>
          )}

          {/* Offline / No Internet Connection View */}
          {!isFeedLoading && (feedVideos.length === 0 || networkError) && (
            <div className="yt-no-internet-view">
              <div className="yt-no-internet-icon-circle">
                <WifiOff size={44} color="#aaa" />
              </div>
              <h3 className="yt-no-internet-title">Connect to the internet</h3>
              <p className="yt-no-internet-desc">
                You're offline. Check your connection or tap retry to reload.
              </p>
              <button className="yt-retry-btn" onClick={() => loadFeed(activeCategory, true)}>
                <RotateCw size={16} />
                <span>Retry</span>
              </button>
            </div>
          )}

          {!isFeedLoading&&feedVideos.length>0&&!visibleFeed.length&&<p style={{padding:20}}>All channels in this feed are hidden. Manage hidden channels in Privacy settings.</p>}
          {/* First Video Card */}
          {visibleFeed[0] && (
            <VideoCard
              video={visibleFeed[0]}
              onSelectVideo={handleSelectVideo}
              onOpenMenu={(v) => setActionMenuVideo(v)}
            />
          )}

          {/* Shorts Shelf */}
          {!prefs.hideShorts && visibleFeed.length > 0 && (
            <ShortsShelf
              key={homeRefreshKey}
              refreshTrigger={homeRefreshKey}
              onSelectShort={handleSelectShort}
            />
          )}

          {/* Remaining Video Cards */}
          {visibleFeed.slice(1).map((video) => (
            <VideoCard
              key={video.id}
              video={video}
              onSelectVideo={handleSelectVideo}
              onOpenMenu={(v) => setActionMenuVideo(v)}
            />
          ))}

          {/* Bottom Infinite Loading Spinner */}
          {isFetchingMore && (
            <div className="feed-loading-more">
              <div className="feed-spinner" />
            </div>
          )}
        </div>
      )}

      {/* SHORTS TAB */}
      {activeTab === 'shorts' && (
        <ShortsView
          selectedShort={selectedShort}
          refreshTrigger={shortsRefreshKey}
          onOpenComments={handleOpenComments}
          onOpenSearch={() => setIsSearchOpen(true)}
        />
      )}

      {/* SUBSCRIPTIONS TAB */}
      {activeTab === 'subscriptions' && (
        <SubscriptionsView
          onDiscover={discover}
          onSelectVideo={handleSelectVideo}
          onSelectShort={handleSelectShort}
          onOpenMenu={(v) => setActionMenuVideo(v)}
          onOpenChannel={(ch) => {
            if (currentVideo) setIsPlayerOpen(false);
            setSelectedChannel(ch);
          }}
          onExplore={() => setActiveTab('home')}
        />
      )}

      {/* YOU (PROFILE) TAB */}
      {activeTab === 'you' && (
        <YouView onNestedChange={setProfileNested} playerOpen={isPlayerOpen}
          onSelectVideo={handleSelectVideo}
          onPlayPlaylist={handlePlayPlaylist}
        />
      )}
    </main>

    {/* Bottom Navigation Bar */}
    {!isPlayerOpen && !isPlayerFullscreen && !isSearchOpen && (
      <BottomNav
        activeTab={activeTab}
        onTabChange={handleTabChange}
      />
    )}

    {/* UNIFIED VIDEO PLAYER (Keeps playing seamlessly across full screen & miniplayer with zero flicker) */}
    {currentVideo && (
      <WatchPlayer
        video={currentVideo}
        isPlayerOpen={isPlayerOpen}
        initialTime={playbackTime}
        isExternalHidden={activeTab === 'shorts'}
        onMinimize={handleMinimizePlayer}
        onExpand={handleExpandPlayer}
        onClose={handleClosePlayer}
        onSelectVideo={handleSelectVideo}
        activeTab={activeTab} onNavigate={tab=>{handleMinimizePlayer();handleTabChange(tab)}}
        onOpenComments={() => handleOpenComments(currentVideo)}
        onOpenChannel={(ch) => {
          handleMinimizePlayer(playbackTime);
          const channelObj = typeof ch === 'object' && ch !== null
            ? ch
            : { name: typeof ch === 'string' && ch.trim() ? ch.trim() : 'Creator', avatar: DEFAULT_AVATAR };
          setSelectedChannel(channelObj);
        }}
        onFullscreenChange={setIsPlayerFullscreen}
        queue={queue}
        onPlayNextInQueue={handlePlayNextInQueue}
        onRemoveFromQueue={handleRemoveFromQueue}
        onReorder={(from,to)=>{
          if(from===to||!queue[from]||!queue[to])return
          const next=queue.slice()
          next.splice(to,0,next.splice(from,1)[0])
          savePlaybackQueue(next);setQueue(next)
        }}
        onClearQueue={handleClearQueue}
        onPlayQueueItem={handlePlayQueueItem}
      />
    )}

    {/* Dedicated Channel Page View */}
    {selectedChannel && (
      <ChannelView
        channel={selectedChannel}
        onClose={() => setSelectedChannel(null)}
        onSelectVideo={(video) => {
          setSelectedChannel(null);
          handleSelectVideo(video);
        }}
        onSelectShort={(short) => {
          setSelectedChannel(null);
          handleSelectShort(short);
        }}
      />
    )}

    {/* Slide-Up Comments Drawer */}
    {isCommentsOpen && (
      <CommentsSheet key={commentsVideo?.id}
        video={commentsVideo || currentVideo || visibleFeed[0]}
        onClose={() => setIsCommentsOpen(false)}
      />
    )}

    {/* Search Overlay */}
    {isSearchOpen && (
      <SearchModal
        onClose={() => setIsSearchOpen(false)}
        onSelectVideo={v=>handleSelectVideo(activeTab==='music'?{...v,music:true}:v)}
        onOpenChannel={(ch) => setSelectedChannel(ch)}
        onSelectShort={handleSelectShort}
      />
    )}

    {/* Notifications Drawer */}
    {isNotificationsOpen && (
      <NotificationsModal
        onClose={() => setIsNotificationsOpen(false)}
        onSelectVideo={handleSelectVideo}
        items={inbox}
        onNotificationsRead={id => setInbox(prev => markRead(prev, id))}
      />
    )}

    {/* Contextual Video Action Bottom Sheet */}
    {actionMenuVideo && (
      <VideoActionSheet
        video={actionMenuVideo}
        onClose={() => setActionMenuVideo(null)}
        onPlayNext={handlePlayNext}
        onAddToQueue={handleAddToQueue}
        onSaveToPlaylist={(v) => {
          setActionMenuVideo(null);
          setSavePlaylistVideo(v);
        }}
        onHide={channelLabel(actionMenuVideo)?()=>{toggleMute(channelLabel(actionMenuVideo));setActionMenuVideo(null);showAppToast('Hidden from Home')}:null}
        defaultDownload={prefs.downloadQuality} onDownload={async(v,quality)=>{
          const {startVideoDownload}=await import('./services/offlineDownloadService')
          const started=await startVideoDownload(v,quality)
          if(!started)showAppToast('Already saved, in progress or unavailable');
        }}
        onShare={(v) => {
          const shareUrl = `https://youtu.be/${v.id}`;
          if (navigator.clipboard) {
            navigator.clipboard.writeText(shareUrl);
            showAppToast('Link copied to clipboard!');
          }
        }}
      />
    )}

    {/* Save To Playlist Sheet */}
    {savePlaylistVideo && (
      <SaveToPlaylistSheet
        video={savePlaylistVideo}
        onClose={() => setSavePlaylistVideo(null)}
        onToast={showAppToast}
      />
    )}

    {/* App Global Toast */}
    {appToast && (
      <div className="yt-clean-toast">
        <span>{appToast}</span>
      </div>
    )}

    {/* In-App Update Modal */}
    {updateModal && (
      <div 
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 99999999,
          background: 'rgba(0, 0, 0, 0.75)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 20
        }}
        onClick={() => setUpdateModal(null)}
      >
        <div 
          style={{
            width: '100%',
            maxWidth: 360,
            background: '#1a1a1a',
            borderRadius: 20,
            border: '1px solid rgba(255, 255, 255, 0.14)',
            padding: 22,
            boxShadow: '0 20px 40px rgba(0,0,0,0.85)',
            display: 'flex',
            flexDirection: 'column',
            gap: 16
          }}
          onClick={e => e.stopPropagation()}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              background: 'rgba(229, 9, 20, 0.15)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <Sparkles size={24} color="#e50914" />
            </div>
            <div style={{ flex: 1 }}>
              <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: '#fff' }}>
                Update Available!
              </h3>
              <span style={{
                fontSize: 12,
                color: '#3ea6ff',
                fontWeight: 600,
                background: 'rgba(62, 166, 255, 0.1)',
                padding: '2px 8px',
                borderRadius: 6,
                display: 'inline-block',
                marginTop: 4
              }}>
                {updateModal.latestVersion}
              </span>
            </div>
          </div>

          <div style={{
            background: 'rgba(255,255,255,0.04)',
            borderRadius: 12,
            padding: 12,
            maxHeight: 160,
            overflowY: 'auto'
          }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: '#aaa', marginBottom: 6 }}>
              What's New:
            </div>
            <div style={{ fontSize: 13, color: '#eee', whiteSpace: 'pre-line', lineHeight: 1.5 }}>
              {updateModal.changelog}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10 }}>
            <button
              onClick={() => setUpdateModal(null)}
              style={{
                flex: 1,
                background: '#272727',
                border: 'none',
                color: '#aaa',
                padding: '12px 0',
                borderRadius: 12,
                fontSize: 14,
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Later
            </button>
            <button
              onClick={() => {
                const targetUrl = updateModal.downloadUrl || updateModal.releasePageUrl || GITHUB_RELEASES_URL;
                window.open(targetUrl, '_system');
                setUpdateModal(null);
              }}
              style={{
                flex: 2,
                background: '#e50914',
                border: 'none',
                color: '#fff',
                padding: '12px 0',
                borderRadius: 12,
                fontSize: 14,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6
              }}
            >
              <ArrowDownToLine size={16} />
              <span>Update Now</span>
            </button>
          </div>
        </div>
      </div>
    )}
  </DeviceFrame></React.Suspense>
);
}
