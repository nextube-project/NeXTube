import {active,profiles,privateMode} from './profiles.js'
// NeXTube Local Storage Service - Persistent AES-GCM Encrypted State Management
import { secureGetSync, secureSetSync, initializeSecureStorage } from './secureStorage';

export const KEYS = {
  FAVOURITES:'nx.favourites',
  SEARCH:'tubeyoux_search_history',
  INBOX: 'nextube_inbox',
  TRACKS:'nx.tracks',LYRICS:'nx.lyrics',
  MUTED:'nx.muted',
  HISTORY: 'tubeyoux_history',
  SUBSCRIPTIONS: 'tubeyoux_subscriptions',
  LIKED_IDS: 'tubeyoux_liked_ids',
  DOWNLOADS: 'tubeyoux_downloads',
  PLAYLISTS: 'tubeyoux_playlists',
  SETTINGS: 'tubeyoux_settings',
  USER_VIDEOS: 'tubeyoux_user_videos',
  USER_POSTS: 'tubeyoux_user_posts',
  USER_PROFILE: 'tubeyoux_user_profile',
  AFFINITY_PROFILE: 'tubeyoux_affinity_profile',
  QUEUE: 'tubeyoux_queue'
};

export async function hydrateAllStorage() {
  await initializeSecureStorage(Object.values(KEYS));
}

function safeGet(key, fallback) {
  return secureGetSync(key, fallback);
}

function safeSet(key, value) {
  secureSetSync(key, value);
  if (key === KEYS.SUBSCRIPTIONS) queueMicrotask(() => window.dispatchEvent(new Event('nextube_subscriptions_changed')));
}

// ==================== WATCH HISTORY ====================

export function getWatchHistory() {
  const items=safeGet(KEYS.HISTORY, [])
  const days=Number(getAppSettings().historyDays)
  if(!days)return items
  const fresh=items.filter(v=>v.watchedAt>Date.now()-days*86400000)
  if(fresh.length!==items.length)safeSet(KEYS.HISTORY,fresh)
  return fresh
}

export function addToWatchHistory(video) {
  if(!getAppSettings().recordHistory)return;
  if (!video || !video.id) return;
  const list = getWatchHistory();
  const filtered = list.filter((item) => item.id !== video.id);
  const newEntry = {
    id: video.id,
    title: video.title,
    channel: video.channel?.name || (typeof video.channel==='string'?video.channel:'YouTube Creator'),
    channelAvatar: video.channel?.avatar || '',
    thumbnail: video.thumbnail || '',
    duration: video.duration || '10:00',
    seconds:list.find(v=>v.id===video.id)?.seconds||0,
    local:!!video.local,album:video.album,music:!!video.music,
    progress: list.find(v=>v.id===video.id)?.progress || 0,
    watchedAt: Date.now(),
    videoUrl: video.videoUrl,
  };
  const updated = [newEntry, ...filtered].slice(0, 50);
  safeSet(KEYS.HISTORY, updated);
  return updated;
}

export function removeFromWatchHistory(id) {
  const list = getWatchHistory();
  const updated = list.filter((item) => item.id !== id);
  safeSet(KEYS.HISTORY, updated);
  return updated;
}

export function clearWatchHistory() {
  safeSet(KEYS.HISTORY, []);
  return [];
}

// ==================== SUBSCRIPTIONS ====================

const MOCK_CHANNEL_IDS = new Set(['ch1', 'ch2', 'ch3', 'ch4', 'ch5']);

export function getSubscriptions() {
  const list = safeGet(KEYS.SUBSCRIPTIONS, []);
  // Cleanse any mock channels that might have been saved in earlier app runs
  const cleaned = (list || []).filter(ch => ch && !MOCK_CHANNEL_IDS.has(ch.id));
  if (cleaned.length !== (list || []).length) {
    safeSet(KEYS.SUBSCRIPTIONS, cleaned);
  }
  return cleaned;
}

export function isChannelSubscribed(channelName) {
  if (!channelName) return false;
  const list = getSubscriptions();
  return list.some((ch) => ch.name.toLowerCase() === channelName.toLowerCase());
}

export function toggleSubscription(channel) {
  if (!channel || !channel.name) return false;
  const list = getSubscriptions();
  const exists = list.some((ch) => ch.name.toLowerCase() === channel.name.toLowerCase());
  let updated;
  if (exists) {
    updated = list.filter((ch) => ch.name.toLowerCase() !== channel.name.toLowerCase());
  } else {
    updated = [
      {
        id: channel.id || 'ch_' + Date.now(),
        name: channel.name,
        avatar: channel.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(channel.name || 'Channel')}&background=272727&color=fff`,
        subscribers: channel.subscribers || 'Subscribed',
        hasNew: true,
      },
      ...list,
    ];
  }
  safeSet(KEYS.SUBSCRIPTIONS, updated);
  return !exists;
}

export function setSubscriptions(list) {
  safeSet(KEYS.SUBSCRIPTIONS, list || []);
  return list || [];
}

export function importSubscriptions(newChannels) {
  if (!Array.isArray(newChannels) || newChannels.length === 0) {
    return { addedCount: 0, totalCount: getSubscriptions().length };
  }
  const current = getSubscriptions();
  const existingNames = new Set(current.map(c => (c.name || '').trim().toLowerCase()));
  const existingIds = new Set(current.map(c => c.id).filter(Boolean));

  let added = 0;
  const toAdd = [];

  for (const ch of newChannels) {
    if (!ch || !ch.name) continue;
    const cleanName = ch.name.trim();
    if (!cleanName) continue;
    const nameKey = cleanName.toLowerCase();

    if (existingNames.has(nameKey) || (ch.id && existingIds.has(ch.id))) {
      continue;
    }

    existingNames.add(nameKey);
    if (ch.id) existingIds.add(ch.id);

    toAdd.push({
      id: ch.id || `ch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      avatar: ch.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(cleanName)}&background=272727&color=fff`,
      subscribers: ch.subscribers || 'Subscribed',
      hasNew: true,
      importedAt: Date.now()
    });
    added++;
  }

  const updated = [...toAdd, ...current];
  safeSet(KEYS.SUBSCRIPTIONS, updated);
  return { addedCount: added, totalCount: updated.length };
}

export function exportSubscriptions() {
  return getSubscriptions();
}

// ==================== LIKED VIDEOS ====================

export function getLikedIds() {
  return safeGet(KEYS.LIKED_IDS, []);
}

export function isVideoLiked(id) {
  if (!id) return false;
  const liked = getLikedIds();
  return liked.includes(id);
}

export function toggleLikeVideo(video) {
  if (!video || !video.id) return false;
  const liked = getLikedIds();
  const exists = liked.includes(video.id);
  const updated = exists ? liked.filter((id) => id !== video.id) : [...liked, video.id];
  safeSet(KEYS.LIKED_IDS, updated);
  const favourites=getFavourites().filter(v=>v.id!==video.id)
  if(!exists)favourites.unshift(video)
  safeSet(KEYS.FAVOURITES,favourites.slice(0,200))
  return !exists;
}

// ==================== DOWNLOADS / OFFLINE ====================

export function getDownloads() {
  return safeGet(KEYS.DOWNLOADS, []);
}

export function updateDownloadsList(list) {
  safeSet(KEYS.DOWNLOADS, list);
  return list;
}

export function isVideoDownloaded(id) {
  if (!id) return false;
  const list = getDownloads();
  return list.some((v) => v.id === id && v.status === 'completed');
}

export function getVideoDownloadInfo(id) {
  if (!id) return null;
  const list = getDownloads();
  return list.find((v) => v.id === id) || null;
}

export function toggleDownloadVideo(video) {
  if (!video || !video.id) return false;
  const list = getDownloads();
  const exists = list.some((v) => v.id === video.id);
  let updated;
  if (exists) {
    updated = list.filter((v) => v.id !== video.id);
  } else {
    updated = [
      {
        id: video.id,
        title: video.title,
        channel: video.channel?.name || 'YouTube Creator',
        thumbnail: video.thumbnail || '',
        duration: video.duration || '10:00',
        fileSize: '42.8 MB',
        quality: '720p HD',
        downloadedAt: Date.now(),
        videoUrl: video.videoUrl,
      },
      ...list,
    ];
  }
  safeSet(KEYS.DOWNLOADS, updated);
  return !exists;
}

export function saveDownloadWithQuality(video, quality = '720p HD') {
  if (!video || !video.id) return false;
  const list = getDownloads();
  const filtered = list.filter((v) => v.id !== video.id);
  const sizeMap = {
    '1080p': '78.5 MB',
    '720p': '42.8 MB',
    '480p': '23.4 MB',
    '360p': '14.1 MB'
  };
  const sizeKey = Object.keys(sizeMap).find(k => quality.includes(k)) || '720p';
  const updated = [
    {
      id: video.id,
      title: video.title,
      channel: video.channel?.name || video.channel || 'YouTube Creator',
      thumbnail: video.thumbnail || '',
      duration: video.duration || '10:00',
      fileSize: sizeMap[sizeKey],
      quality: quality,
      downloadedAt: Date.now(),
      videoUrl: video.videoUrl,
    },
    ...filtered,
  ];
  safeSet(KEYS.DOWNLOADS, updated);
  return true;
}

export function removeDownload(id) {
  const list = getDownloads();
  const updated = list.filter((v) => v.id !== id);
  safeSet(KEYS.DOWNLOADS, updated);
  return updated;
}

// ==================== PLAYLISTS ====================

export function getPlaylists() {
  const raw = safeGet(KEYS.PLAYLISTS, []);
  // Cleanse any legacy mock playlists (e.g. pl3 "Coding Masterclass", fake counts)
  const cleaned = (raw || []).filter(pl => pl && pl.id !== 'pl3' && !pl.title?.toLowerCase().includes('coding masterclass'));
  return cleaned.map(pl => {
    const realCount = Array.isArray(pl.videos) ? pl.videos.length : 0;
    return {
      ...pl,
      count: `${realCount} video${realCount === 1 ? '' : 's'}`,
      thumbnail: pl.videos?.[0]?.thumbnail || pl.thumbnail || ''
    };
  });
}

export function createPlaylist(title, description = '') {
  if (!title || !title.trim()) return;
  const list = getPlaylists();
  const newPl = {
    id: 'pl_' + Date.now(),
    title: title.trim(),
    description,
    count: '0 videos',
    visibility: 'Private',
    thumbnail: '',
    videos: [],
    createdAt: Date.now(),
  };
  const updated = [newPl, ...list];
  safeSet(KEYS.PLAYLISTS, updated);
  return updated;
}

export function addVideoToPlaylist(playlistId, video) {
  const list = getPlaylists();
  const updated = list.map((pl) => {
    if (pl.id === playlistId) {
      const videos = pl.videos || [];
      if (!videos.some((v) => v.id === video.id)) {
        const nextVideos = [...videos, video];
        return {
          ...pl,
          videos: nextVideos,
          count: `${nextVideos.length} videos`,
          thumbnail: video.thumbnail || pl.thumbnail,
        };
      }
    }
    return pl;
  });
  safeSet(KEYS.PLAYLISTS, updated);
  return updated;
}

export function deletePlaylist(playlistId) {
  const list = getPlaylists();
  const updated = list.filter((pl) => pl.id !== playlistId);
  safeSet(KEYS.PLAYLISTS, updated);
  return updated;
}

export function removeVideoFromPlaylist(playlistId, videoId) {
  const list = getPlaylists();
  const updated = list.map((pl) => {
    if (pl.id === playlistId) {
      const remaining = (pl.videos || []).filter(v => v.id !== videoId);
      return {
        ...pl,
        videos: remaining,
        count: `${remaining.length} videos`,
        thumbnail: remaining[0]?.thumbnail || pl.thumbnail
      };
    }
    return pl;
  });
  safeSet(KEYS.PLAYLISTS, updated);
  return updated;
}

// ==================== PLAYBACK QUEUE ====================

export function getPlaybackQueue() {
  return safeGet(KEYS.QUEUE, []);
}

export function savePlaybackQueue(queue) {
  safeSet(KEYS.QUEUE, queue || []);
  return queue || [];
}

// ==================== USER UPLOADED VIDEOS ====================

export function getUserVideos() {
  return safeGet(KEYS.USER_VIDEOS, []);
}

export function addUserVideo(videoData) {
  const list = getUserVideos();
  const profile = getUserProfile();
  const newVid = {
    id: 'uv_' + Date.now(),
    title: videoData.title || 'Untitled Upload',
    videoUrl: videoData.videoUrl,
    thumbnail: videoData.thumbnail || '',
    duration: videoData.duration || '0:45',
    views: '0 views',
    timestamp: 'Just now',
    category: videoData.category || 'All',
    channel: {
      name: profile.name || 'You',
      avatar: profile.avatar || DEFAULT_AVATAR,
      subscribers: 'Local Creator',
      verified: false,
    },
    likes: '0',
    commentsCount: '0',
    description: videoData.description || 'Uploaded locally from NeXTube.',
  };
  const updated = [newVid, ...list];
  safeSet(KEYS.USER_VIDEOS, updated);
  return updated;
}

// ==================== USER POSTS ====================

export function getUserPosts() {
  return safeGet(KEYS.USER_POSTS, []);
}

export function addUserPost(content) {
  if (!content || !content.trim()) return;
  const profile = getUserProfile();
  const list = getUserPosts();
  const newPost = {
    id: 'post_' + Date.now(),
    author: profile.name || 'You',
    avatar: profile.avatar || DEFAULT_AVATAR,
    time: 'Just now',
    content: content.trim(),
    likes: 0,
  };
  const updated = [newPost, ...list];
  safeSet(KEYS.USER_POSTS, updated);
  return updated;
}

// ==================== APP SETTINGS ====================

export const DEFAULT_SETTINGS = {
  density:'normal',ambient:true,fade:'0',bluetooth:false,
  historyDays:'0', transferLimit:'2', resume:true, hideMusic:false, hideComments:false,
  language:'en', gestures:true, recordHistory:true, subscriptionAlerts:true,
  showBadge:true, dislikeCounts:true, downloadQuality:'Ask',
  theme: 'system', hideShorts:false, hideSubscriptions:false, sponsorBlock:true,
  autoPlayNext: true,
  backgroundAudio: true,
  audioOnlyMode: false,
  pipEnabled: true,
  defaultQuality: 'Auto',
  preferredSpeed: 1.0,
  dataSaver: false,
};

export function getAppSettings() {
  return {...DEFAULT_SETTINGS,...safeGet(KEYS.SETTINGS, DEFAULT_SETTINGS)};
}

export function updateAppSettings(partial) {
  const current = getAppSettings();
  const updated = { ...current, ...partial };
  safeSet(KEYS.SETTINGS, updated);
  return updated;
}

// ==================== USER PROFILE ====================

// Clean Google-style neutral avatar silhouette (SVG Data URI, 100% offline, 0ms)
export const DEFAULT_AVATAR = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Ccircle cx='50' cy='50' r='50' fill='%23383838'/%3E%3Ccircle cx='50' cy='38' r='18' fill='%239e9e9e'/%3E%3Cpath d='M22 84 C26 62 38 56 50 56 C62 56 74 62 78 84 Z' fill='%239e9e9e'/%3E%3C/svg%3E";
export const DEFAULT_AVATAR_FALLBACK = DEFAULT_AVATAR;
export const DEFAULT_AVATAR_SVG = DEFAULT_AVATAR;

export const DEFAULT_USER_PROFILE = {
  name: "You",
  handle: "@user",
  avatar: DEFAULT_AVATAR,
  bio: "Local Channel Profile",
  subscribers: "0 subscribers"
};

export function getUserProfile() {
  const saved = safeGet(KEYS.USER_PROFILE, null);
  if (!saved) return {...DEFAULT_USER_PROFILE,name:privateMode?'Incognito':profiles().find(p=>p.id===active)?.name||'You'};
  // Cleanse legacy mock details or dead URLs if present
  let cleanName = saved.name;
  let cleanHandle = saved.handle;
  let cleanAvatar = saved.avatar;
  if (cleanName === 'Alex Rivera') cleanName = 'You';
  if (cleanHandle === '@alexrivera_dev' || cleanHandle === '@mychannel') cleanHandle = '@user';
  // Remove any legacy Unsplash random person photos or dead URLs
  if (
    !cleanAvatar ||
    cleanAvatar.includes('unsplash.com') ||
    cleanAvatar.includes('default_avatar.svg') ||
    cleanAvatar.includes('default-user=s88')
  ) {
    cleanAvatar = DEFAULT_AVATAR;
  }
  return {
    ...DEFAULT_USER_PROFILE,
    ...saved,
    name: cleanName || 'You',
    handle: cleanHandle || '@user',
    avatar: cleanAvatar || DEFAULT_AVATAR
  };
}

export function saveUserProfile(profile) {
  const current = getUserProfile();
  const updated = { ...current, ...profile };
  safeSet(KEYS.USER_PROFILE, updated);
  try {
    window.dispatchEvent(new CustomEvent('tubeyoux_profile_updated', { detail: updated }));
  } catch {}
  return updated;
}


export function getFavourites(){return safeGet(KEYS.FAVOURITES,[])}
export function recordProgress(id,percent,seconds,music){
  const history=getWatchHistory()
  if(!getAppSettings().recordHistory||!history.some(h=>h.id===id)||!Number.isFinite(percent))return
  safeSet(KEYS.HISTORY,history.map(h=>h.id===id?{...h,seconds,music:music||h.music,progress:Math.min(100,Math.round(percent))}:h))
}

export function resumeAt(id){
  const p=getAppSettings()
  if(!p.resume||!p.recordHistory)return 0
  const item=getWatchHistory().find(v=>v.id===id)
  return item?.progress<97 && item.seconds>=5 ? item.seconds : 0
}
export function channelLabel(v){return v?.channel?.name || (typeof v?.channel==='string'?v.channel:'')}
export function muted(){return safeGet(KEYS.MUTED,[])}
export function toggleMute(name){
  if(!name)return
  const names=muted()
  safeSet(KEYS.MUTED,names.includes(name)?names.filter(n=>n!==name):[...names,name])
  window.dispatchEvent(new Event('nx-settings'))
}
