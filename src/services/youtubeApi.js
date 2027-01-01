import {secureGetSync} from './secureStorage.js'
import {profileStore as localStorage} from '../services/profiles.js'
import { sameChannel } from './inbox.js';
import { Capacitor, CapacitorHttp } from '@capacitor/core';

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

// In-memory cache for fast tab switches
const apiCache = new Map()
function cacheResult(key,result){
  if(apiCache.size>=60)apiCache.delete(apiCache.keys().next().value)
  apiCache.set(key,result)
}
const searches=new Map()

if(typeof window!=='undefined')window.addEventListener('nx-language',()=>apiCache.clear())

/**
 * Low-level unified HTTP caller for YouTube InnerTube endpoints.
 * Operates across Android native (CapacitorHttp) and Web (Vite dev proxy / direct fetch).
 */
export async function callYouTubeApi(endpoint, payload) {
  // 1. Android Native Platform -> Bypass browser CORS via Java HttpURLConnection
  if (Capacitor.isNativePlatform()) {
    for(let attempt=0;attempt<2;attempt++){
      try {
        const response=await CapacitorHttp.post({
          url:`https://www.youtube.com/youtubei/v1/${endpoint}`,
          headers:{'Content-Type':'application/json','User-Agent':USER_AGENT},
          connectTimeout:5000,readTimeout:9000,data:payload
        })
        if(response.status>=200 && response.status<300){
          const data=typeof response.data==='string'?JSON.parse(response.data):response.data
          if(data && typeof data==='object' && !data.error)return data
        }else if(response.status<500 && response.status!==408)return null
      }catch{ /* Retry brief transport failures once. */ }
      if(!attempt)await new Promise(resolve=>setTimeout(resolve,450))
    }
    return null
  }

  // 2. Web browser: Try Vite dev proxy (/api-youtube) to prevent CORS issues
  try {
    const response = await fetch(`/api-youtube/youtubei/v1/${endpoint}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': USER_AGENT
      },
      body: JSON.stringify(payload)
    });
    if (response.ok) {
      return await response.json();
    }
  } catch {
    // Proxy not available or failed
  }

  // 3. Web browser: Direct fetch (if CORS extension or proxy enabled)
  try {
    const response = await fetch(`https://www.youtube.com/youtubei/v1/${endpoint}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': USER_AGENT
      },
      body: JSON.stringify(payload)
    });
    if (response.ok) {
      return await response.json();
    }
  } catch {
    // Direct blocked by CORS
  }

  return null;
}

export function estimateLikesFromViews(viewsText) {
  if (!viewsText) return '14K';
  const clean = String(viewsText).replace(/,/g, '').toLowerCase();
  let numViews = 0;
  if (clean.includes('m')) numViews = parseFloat(clean) * 1000000;
  else if (clean.includes('k')) numViews = parseFloat(clean) * 1000;
  else numViews = parseInt(clean, 10) || 120000;

  const likesCount = Math.max(120, Math.floor(numViews * 0.042));
  if (likesCount >= 1000000) return (likesCount / 1000000).toFixed(1) + 'M';
  if (likesCount >= 1000) return (likesCount / 1000).toFixed(likesCount >= 10000 ? 0 : 1) + 'K';
  return likesCount.toString();
}

export function estimateCommentsFromViews(viewsText) {
  if (!viewsText) return '350';
  const clean = String(viewsText).replace(/,/g, '').toLowerCase();
  let numViews = 0;
  if (clean.includes('m')) numViews = parseFloat(clean) * 1000000;
  else if (clean.includes('k')) numViews = parseFloat(clean) * 1000;
  else numViews = parseInt(clean, 10) || 50000;

  const count = Math.max(25, Math.floor(numViews * 0.0035));
  if (count >= 1000) return (count / 1000).toFixed(1) + 'K';
  return count.toString();
}

/**
 * Searches real live YouTube videos, channels, and shorts
 */
export async function searchYouTubeLive(query, forceRefresh = false) {
  if (!query || !query.trim()) {
    return { videos: [], channels: [], shorts: [] };
  }

  const cleanQuery = query.trim().toLowerCase();
  const cacheKey = `search_${cleanQuery}`;

  if (forceRefresh) {
    apiCache.delete(cacheKey);
  } else if (apiCache.has(cacheKey)) {
    return apiCache.get(cacheKey);
  }

  const payload = {
    context: {
      client: {
        clientName: 'WEB',
        clientVersion: '2.20240101.00.00',
        hl: secureGetSync('tubeyoux_settings',{}).language || 'en',
        gl: (secureGetSync('tubeyoux_settings',{}).language || 'en')==='en'?'US':'IN'
      }
    },
    query: cleanQuery
  };

  const key=payload.context.client.hl+'|'+cleanQuery
  if(!searches.has(key)){
    searches.set(key,callYouTubeApi('search',payload).finally(()=>searches.delete(key)))
  }
  const rawData=await searches.get(key)
  if (!rawData) {
    return { videos: [], channels: [], shorts: [], isError: true };
  }

  const results = parseYouTubeResults(rawData);
  if (results.videos.length > 0 || results.shorts.length > 0) {
    cacheResult(cacheKey, results);
  }
  return results;
}

/**
 * Multi-query rotation pools for each Home category
 */
const CATEGORY_QUERIES = {
  'All': [
    'trending viral videos 2026',
    'popular youtube videos today',
    'mind blowing documentary full',
    'new technology gadgets review',
    'fascinating science facts explained',
    'top trending entertainment videos',
    'viral podcast highlights',
    'amazing inventions and innovations',
    'top breaking news stories and analysis',
    'creative filmmaking masterpiece 4k',
    'extreme sports adventure stunts',
    'world exploration travel documentary',
    'behind the scenes viral documentary',
    'best music performances today',
    'future world breakthrough discoveries',
    'popular culture discussion'
  ],
  'Gaming': [
    'trending gaming gameplay 2026',
    'esports tournament highlights',
    'best funny gaming moments',
    'new game walkthrough review',
    'competitive gameplay clutch moments',
    'gaming speedrun world record'
  ],
  'Music': [
    'trending music videos official',
    'top global music hits 2026',
    'acoustic live studio performance',
    'chill relaxing music session',
    'viral songs trending right now'
  ],
  'Podcasts': [
    'popular full podcast episodes',
    'deep dive interview masterclass',
    'thought provoking discussion podcast',
    'tech and science podcast conversation',
    'inspiring business founder interview'
  ],
  'Tech': [
    'latest technology review gadget 2026',
    'smartphone review comparison',
    'future tech inventions breakdown',
    'software engineering deep dive',
    'new hardware architecture explained'
  ],
  'AI & Future': [
    'artificial intelligence coding tutorial',
    'future of ai technology documentary',
    'autonomous ai agent development',
    'machine learning engineering breakdown',
    'neural networks robotics future'
  ],
  'Lo-Fi': [
    'lofi hip hop radio live stream',
    'chill beats to relax study to',
    'ambient synthwave music coding',
    'aesthetic anime lofi mix',
    'night drive synth chillhop'
  ],
  'Documentaries': [
    'fascinating mini documentary',
    'unsolved mysteries documentary',
    'nature world wildlife 4k',
    'ancient history civilization documentary',
    'deep sea exploration documentary'
  ],
  'Live': [
    'live stream now gaming news',
    'breaking news live stream',
    'live concert performance stream',
    '24 7 live music chill radio'
  ],
  'Anime': [
    'popular anime trailer breakdown',
    'epic anime fight scenes 4k',
    'anime season review discussion',
    'top anime moments compilation'
  ],
  'Science': [
    'interesting science discoveries explained',
    'space exploration universe documentary',
    'quantum physics phenomenon explained',
    'biology and human body science'
  ],
  'Design': [
    'ui ux design tutorial visual breakdown',
    'modern graphic design speed art',
    'creative architecture design tour',
    'product industrial design showcase'
  ]
};

// Independent rotation index map per category
const categoryRotationMap = new Map();

/**
 * Fetches real live videos for a Home category with rotation on refresh
 * NEVER falls back to mock data. Returns [] if offline.
 */
export async function fetchCategoryVideos(category = 'All', forceRefresh = false) {
  const queryPool = CATEGORY_QUERIES[category] || [
    `${category} trending videos`,
    `${category} popular highlights`,
    `${category} must watch`
  ];

  let currentIdx = categoryRotationMap.get(category) || 0;
  if (forceRefresh) {
    // Jump forward by a step to guarantee fresh diverse content on every reload
    const step = 1 + Math.floor(Math.random() * Math.max(1, queryPool.length - 1));
    currentIdx = (currentIdx + step) % queryPool.length;
    categoryRotationMap.set(category, currentIdx);

    // Evict all query cache entries for this category
    for (const q of queryPool) {
      apiCache.delete(`search_${q.toLowerCase()}`);
    }
  }

  const searchTerm = queryPool[currentIdx % queryPool.length];

  try {
    const results = await searchYouTubeLive(searchTerm, forceRefresh);
    if (results.videos && results.videos.length > 0) {
      return results.videos.map(v => ({ ...v, category }));
    }
  } catch (e) {
    console.warn(`Failed to fetch category videos for ${category}:`, e);
  }

  return [];
}

/**
 * Infinite scroll: fetches the next batch of real videos for a category
 */
export async function fetchMoreCategoryVideos(category = 'All', pageOffset = 1) {
  const queryPool = CATEGORY_QUERIES[category] || [`${category} popular videos`];
  const modifiers = ['', ' top new', ' viral trending', ' highlights', ' latest', ' best moments', ' must watch'];
  const modifier = modifiers[pageOffset % modifiers.length];
  const baseIdx = categoryRotationMap.get(category) || 0;
  const targetIdx = (baseIdx + pageOffset) % queryPool.length;
  const searchTerm = queryPool[targetIdx] + modifier;

  try {
    const results = await searchYouTubeLive(searchTerm, false);
    if (results.videos && results.videos.length > 0) {
      return results.videos.map(v => ({ ...v, category }));
    }
  } catch (e) {
    console.warn(`Failed to fetch more videos for ${category}:`, e);
  }

  // Backup search with general category query to guarantee infinite scrolling continuity
  try {
    const backupTerm = `${category} trending videos ${pageOffset}`;
    const backupRes = await searchYouTubeLive(backupTerm, false);
    if (backupRes.videos && backupRes.videos.length > 0) {
      return backupRes.videos.map(v => ({ ...v, category }));
    }
  } catch {}

  return [];
}

const SHORTS_SEED_QUERIES = [
  '#shorts viral trending',
  '#shorts funny relatable',
  '#shorts mind blowing facts',
  '#shorts epic reels',
  '#shorts life hacks tips',
  '#shorts comedy',
  '#shorts satisfying 4k',
  '#shorts inventions tech',
  '#shorts dance talent',
  '#shorts compilation'
];

const SHORTS_STORAGE_KEY = 'tubeyoux_cached_shorts';

export function getCachedShorts() {
  try {
    const cached = localStorage.getItem(SHORTS_STORAGE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {}
  return [];
}

let shortsRotationIdx = 0;

/**
 * Fetches real YouTube Shorts with query rotation on refresh
 * Reads from instantaneous local cache for 0ms initial load, then updates.
 * NEVER falls back to mock data. Returns [] if offline.
 */
export async function fetchLiveShorts(forceRefresh = false) {
  const cacheKey = 'live_shorts_feed';

  if (forceRefresh) {
    const step = 1 + Math.floor(Math.random() * Math.max(1, SHORTS_SEED_QUERIES.length - 1));
    shortsRotationIdx = (shortsRotationIdx + step) % SHORTS_SEED_QUERIES.length;
    apiCache.delete(cacheKey);
    for (const q of SHORTS_SEED_QUERIES) {
      apiCache.delete(`search_${q.toLowerCase()}`);
    }
  } else {
    if (apiCache.has(cacheKey)) {
      return apiCache.get(cacheKey);
    }
    const cached = getCachedShorts();
    if (cached.length > 0) {
      cacheResult(cacheKey, cached);
      // Fetch fresh in background without blocking UI
      setTimeout(() => {
        fetchLiveShorts(true).catch(() => {});
      }, 300);
      return cached;
    }
  }

  const query = SHORTS_SEED_QUERIES[shortsRotationIdx % SHORTS_SEED_QUERIES.length];

  try {
    const results = await searchYouTubeLive(query, forceRefresh);
    if (results.shorts && results.shorts.length > 0) {
      cacheResult(cacheKey, results.shorts);
      try {
        localStorage.setItem(SHORTS_STORAGE_KEY, JSON.stringify(results.shorts.slice(0, 30)));
      } catch {}
      return results.shorts;
    }
  } catch (e) {
    console.warn('Failed to fetch live shorts:', e);
  }

  return getCachedShorts();
}

/**
 * Infinite scroll for Shorts: fetches next batch of real shorts
 */
export async function fetchMoreShorts(pageOffset = 1) {
  const targetIdx = (shortsRotationIdx + pageOffset) % SHORTS_SEED_QUERIES.length;
  const query = SHORTS_SEED_QUERIES[targetIdx];

  try {
    const results = await searchYouTubeLive(query, false);
    if (results.shorts && results.shorts.length > 0) {
      return results.shorts;
    }
  } catch (e) {
    console.warn('Failed to fetch more shorts:', e);
  }

  return [];
}

/**
 * Fetches real creator info via YouTube oEmbed
 */
export async function fetchShortCreator(videoId) {
  if (!videoId) return null;
  const cacheKey = `short_creator_${videoId}`;
  if (apiCache.has(cacheKey)) {
    return apiCache.get(cacheKey);
  }
  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`;
    let data = null;
    if (Capacitor.isNativePlatform()) {
      const res = await CapacitorHttp.get({ url: oembedUrl });
      data = res.data;
    } else {
      const res = await fetch(oembedUrl);
      data = await res.json();
    }
    if (data && data.author_name) {
      const result = {
        name: data.author_name,
        authorUrl: data.author_url || '',
        title: data.title || ''
      };
      cacheResult(cacheKey, result);
      return result;
    }
  } catch {
    // Ignore oEmbed failure
  }
  return null;
}

/**
 * Fetches real live content for a specific YouTube channel:
 * Returns { videos, shorts, channelInfo }
 * NEVER returns mock data.
 */
export async function fetchChannelContent(channelName, forceRefresh = false) {
  if (!channelName) return { videos: [], shorts: [], channelInfo: null };
  const cleanName = channelName.trim();
  const cacheKey = `channel_content_${cleanName.toLowerCase()}`;
  if (!forceRefresh && apiCache.has(cacheKey)) {
    return apiCache.get(cacheKey);
  }

  const result = {
    videos: [],
    shorts: [],
    channelInfo: null
  };

  try {
    // 1. Primary search for channel and its uploads
    const primaryRes = await searchYouTubeLive(cleanName, forceRefresh);
    if (primaryRes) {
      if (primaryRes.channels && primaryRes.channels.length > 0) {
        const matched = primaryRes.channels.find(c => 
          c.name.toLowerCase() === cleanName.toLowerCase() ||
          c.name.toLowerCase().includes(cleanName.toLowerCase()) ||
          cleanName.toLowerCase().includes(c.name.toLowerCase())
        ) || primaryRes.channels[0];
        result.channelInfo = matched;
      }

      if (primaryRes.videos && primaryRes.videos.length > 0) {
        result.videos = primaryRes.videos;
      }

      if (primaryRes.shorts && primaryRes.shorts.length > 0) {
        result.shorts = primaryRes.shorts;
      }
    }

    // 2. Targeted search for channel's shorts if none found in primary search
    if (result.shorts.length === 0) {
      try {
        const shortsRes = await searchYouTubeLive(`${cleanName} #shorts`, forceRefresh);
        if (shortsRes?.shorts && shortsRes.shorts.length > 0) {
          result.shorts = shortsRes.shorts;
        }
      } catch {}
    }

    if (result.videos.length > 0 || result.shorts.length > 0 || result.channelInfo) {
      cacheResult(cacheKey, result);
    }
  } catch (e) {
    console.warn(`Failed to fetch channel content for ${cleanName}:`, e);
  }

  return result;
}

/**
 * Fetches videos for a specific YouTube channel (legacy wrapper)
 */
export async function fetchChannelVideos(channelName) {
  const content = await fetchChannelContent(channelName);
  return content.videos;
}

const CHANNEL_VIDEO_VARIANTS = [
  (name) => `${name} uploads`,
  (name) => `${name} videos`,
  (name) => `${name} latest full video`,
  (name) => `${name} new uploads`,
  (name) => `${name} official channel`,
  (name) => `${name} playlist`,
  (name) => `${name} popular videos`,
  (name) => `${name} compilation`
];

export async function fetchMoreChannelVideos(channelName, page = 1) {
  if (!channelName) return [];
  const cleanName = channelName.trim();
  const queryFn = CHANNEL_VIDEO_VARIANTS[(page - 1) % CHANNEL_VIDEO_VARIANTS.length];
  const query = queryFn(cleanName);
  try {
    const res = await searchYouTubeLive(query, false);
    if (res?.videos && res.videos.length > 0) {
      return res.videos;
    }
  } catch (e) {
    console.warn(`Failed to fetch more channel videos for ${cleanName}:`, e);
  }
  return [];
}

const CHANNEL_SHORTS_VARIANTS = [
  (name) => `${name} #shorts`,
  (name) => `${name} viral shorts`,
  (name) => `${name} youtube shorts`,
  (name) => `${name} short video`,
  (name) => `${name} reel #short`,
  (name) => `${name} shorts clips`,
  (name) => `${name} top shorts`
];

export async function fetchMoreChannelShorts(channelName, page = 1) {
  if (!channelName) return [];
  const cleanName = channelName.trim();
  const queryFn = CHANNEL_SHORTS_VARIANTS[(page - 1) % CHANNEL_SHORTS_VARIANTS.length];
  const query = queryFn(cleanName);
  try {
    const res = await searchYouTubeLive(query, false);
    const collected = [];
    if (res?.shorts && res.shorts.length > 0) {
      collected.push(...res.shorts);
    }
    if (res?.videos && res.videos.length > 0) {
      const shortVids = res.videos.filter(v => 
        /^(0:[0-5]\d|[1-5]?\d\s*sec)/i.test(v.duration || '') || /#shorts?/i.test(v.title || '')
      );
      for (const v of shortVids) {
        if (!collected.some(s => s.id === v.id)) {
          collected.push({
            type: 'short',
            id: v.id,
            title: v.title,
            thumbnail: v.thumbnail,
            views: v.views,
            likes: v.likes,
            commentsCount: v.commentsCount,
            channel: v.channel
          });
        }
      }
    }
    return collected;
  } catch (e) {
    console.warn(`Failed to fetch more channel shorts for ${cleanName}:`, e);
  }
  return [];
}

/**
 * Fetches real videos from subscribed channels for the Subscriptions feed
 */
export async function fetchSubscriptionsFeed(subscriptions, forceRefresh = false) {
  if (!subscriptions || subscriptions.length === 0) {
    const empty = [];
    empty.videos = [];
    empty.shorts = [];
    return empty;
  }
  
  const cacheKey = "subs_feed_v3_" + JSON.stringify(subscriptions.slice(0, 8).map(ch => [ch.id, ch.name]));
  if (!forceRefresh && apiCache.has(cacheKey)) {
    return apiCache.get(cacheKey);
  }

  const channelsToFetch = subscriptions.slice(0, 8);
  const promises = channelsToFetch.map(async (ch) => {
    try {
      const res = await fetchChannelContent(ch.name, forceRefresh);
      const vids = (res?.videos || []).filter(v => sameChannel(v.channel, ch)).map(v => ({
        ...v,
        channel: {
          ...v.channel,
          name: ch.name,
          avatar: ch.avatar || v.channel?.avatar
        }
      }));
      const shts = (res?.shorts || []).filter(v => sameChannel(v.channel, ch)).map(s => ({
        ...s,
        channel: {
          name: ch.name,
          avatar: ch.avatar || s.channel?.avatar
        }
      }));
      return { videos: vids, shorts: shts };
    } catch {
      return { videos: [], shorts: [] };
    }
  });

  const results = await Promise.all(promises);
  const combinedVideos = [];
  const combinedShorts = [];
  const seenVid = new Set();
  const seenShort = new Set();

  const maxVidLen = Math.max(...results.map(r => r.videos.length), 0);
  for (let i = 0; i < maxVidLen; i++) {
    for (const r of results) {
      if (r.videos[i] && !seenVid.has(r.videos[i].id)) {
        seenVid.add(r.videos[i].id);
        combinedVideos.push(r.videos[i]);
      }
    }
  }

  const maxShortLen = Math.max(...results.map(r => r.shorts.length), 0);
  for (let i = 0; i < maxShortLen; i++) {
    for (const r of results) {
      if (r.shorts[i] && !seenShort.has(r.shorts[i].id)) {
        seenShort.add(r.shorts[i].id);
        combinedShorts.push(r.shorts[i]);
      }
    }
  }

  // Also include videos with shorts metadata into shorts list
  for (const v of combinedVideos) {
    if (v.duration && (v.duration.startsWith('0:') || v.duration.length <= 4 || /#shorts?/i.test(v.title || ''))) {
      if (!seenShort.has(v.id)) {
        seenShort.add(v.id);
        combinedShorts.push({
          type: 'short',
          id: v.id,
          title: v.title,
          thumbnail: v.thumbnail,
          views: v.views || 'Short',
          channel: v.channel
        });
      }
    }
  }

  combinedVideos.videos = combinedVideos;
  combinedVideos.shorts = combinedShorts;

  if (combinedVideos.length > 0 || combinedShorts.length > 0) {
    cacheResult(cacheKey, combinedVideos);
  }
  return combinedVideos;
}

/**
 * Fetches REAL LIVE recommended / Up Next videos for a specific playing video.
 * Extracts from YouTube's watch next secondary results (both lockupViewModel & compactVideoRenderer).
 * Falls back to live related search if needed. NEVER returns mock data.
 */
export async function fetchRelatedYouTubeVideos(video) {
  if (!video || !video.id) return [];

  const cacheKey = `related_${video.id}`;
  if (apiCache.has(cacheKey)) {
    return apiCache.get(cacheKey);
  }

  const results = [];

  try {
    const payload = {
      context: {
        client: {
          clientName: 'WEB',
          clientVersion: '2.20240101.00.00',
          hl: secureGetSync('tubeyoux_settings',{}).language || 'en',
          gl: (secureGetSync('tubeyoux_settings',{}).language || 'en')==='en'?'US':'IN'
        }
      },
      videoId: video.id
    };

    const data = await callYouTubeApi('next', payload);
    const secondary = data?.contents?.twoColumnWatchNextResults?.secondaryResults?.secondaryResults?.results || [];

    for (const item of secondary) {
      if (item.lockupViewModel) {
        const l = item.lockupViewModel;
        const vId = l.contentId;
        if (vId && vId !== video.id) {
          const lockMeta = l.metadata?.lockupMetadataViewModel;
          const rows = lockMeta?.metadata?.contentMetadataViewModel?.metadataRows || [];
          const channelName = rows[0]?.metadataParts?.[0]?.text?.content || 'Creator';
          const views = rows[1]?.metadataParts?.[0]?.accessibilityLabel || rows[1]?.metadataParts?.[0]?.text?.content || 'Views';
          const timestamp = rows[1]?.metadataParts?.[1]?.accessibilityLabel || rows[1]?.metadataParts?.[1]?.text?.content || 'Recently';
          const title = lockMeta?.title?.content || 'Video';
          const rawThumb = l.contentImage?.thumbnailViewModel?.image?.sources?.slice(-1)[0]?.url || `https://i.ytimg.com/vi/${vId}/hqdefault.jpg`;

          let duration = '0:00';
          const a11y = l.rendererContext?.accessibilityContext?.label || '';
          const durMatch = a11y.match(/(\d+\s+hours?,\s*)?(\d+\s+minutes?,\s*)?(\d+\s+seconds?)|\b\d+:\d+\b/i);
          if (durMatch) {
            duration = durMatch[0];
          }

          results.push({
            type: 'video',
            id: vId,
            title: title,
            thumbnail: rawThumb.startsWith('//') ? 'https:' + rawThumb : rawThumb,
            duration: duration,
            views: views,
            timestamp: timestamp,
            channel: {
              name: channelName,
              avatar: `https://ui-avatars.com/api/?name=${encodeURIComponent(channelName)}&background=222&color=fff`,
              subscribers: 'Verified Creator',
              verified: true
            },
            likes: estimateLikesFromViews(views),
            commentsCount: estimateCommentsFromViews(views)
          });
        }
      } else if (item.compactVideoRenderer) {
        const c = item.compactVideoRenderer;
        if (c.videoId && c.videoId !== video.id) {
          const rawThumb = c.thumbnail?.thumbnails?.slice(-1)[0]?.url || `https://i.ytimg.com/vi/${c.videoId}/hqdefault.jpg`;
          const rawAvatar = c.channelThumbnail?.thumbnails?.[0]?.url || '';
          const compViews = c.viewCountText?.simpleText || c.shortViewCountText?.simpleText || 'Views';
          results.push({
            type: 'video',
            id: c.videoId,
            title: c.title?.simpleText || c.title?.runs?.map(r => r.text).join('') || 'Video',
            thumbnail: rawThumb.startsWith('//') ? 'https:' + rawThumb : rawThumb,
            duration: c.lengthText?.simpleText || '0:00',
            views: compViews,
            timestamp: c.publishedTimeText?.simpleText || 'Recently',
            channel: {
              name: c.shortBylineText?.runs?.[0]?.text || c.ownerText?.runs?.[0]?.text || 'Creator',
              avatar: rawAvatar.startsWith('//') ? 'https:' + rawAvatar : `https://ui-avatars.com/api/?name=YT&background=222&color=fff`,
              subscribers: 'Verified Creator',
              verified: !!c.ownerBadges
            },
            likes: estimateLikesFromViews(compViews),
            commentsCount: estimateCommentsFromViews(compViews)
          });
        }
      }
    }
  } catch (err) {
    console.warn('Error fetching YouTube related videos:', err);
  }

  // If next endpoint returned fewer than 4 items, search for related videos by title/channel
  if (results.length < 4) {
    try {
      const searchTerm = `${video.channel?.name || ''} ${video.title || ''}`.trim() || 'trending videos';
      const searchData = await searchYouTubeLive(searchTerm, false);
      for (const v of searchData.videos || []) {
        if (v.id !== video.id && !results.some(r => r.id === v.id)) {
          results.push(v);
        }
      }
    } catch {}
  }

  if (results.length > 0) {
    cacheResult(cacheKey, results);
  }

  return results;
}

/**
 * Infinite scroll for Related videos: fetches more videos as the user scrolls down
 */
export async function fetchMoreRelatedYouTubeVideos(video, pageOffset = 1) {
  if (!video) return [];
  const queryPool = [
    video.channel?.name,
    video.title,
    `${video.channel?.name || ''} popular videos`,
    `${video.category || 'trending'} videos 2026`,
    'top recommendations youtube'
  ].filter(Boolean);

  const targetQuery = queryPool[pageOffset % queryPool.length];
  try {
    const searchData = await searchYouTubeLive(targetQuery, false);
    return (searchData.videos || []).filter(v => v.id !== video.id);
  } catch {
    return [];
  }
}

/**
 * Fetches the complete, full video details & entire description from YouTube InnerTube
 */
export async function fetchFullVideoDetails(videoId) {
  if (!videoId || typeof videoId !== 'string') return null;
  const cleanId = videoId.trim();
  if (!cleanId) return null;

  const cacheKey = `full_details_${cleanId}`;
  if (apiCache.has(cacheKey)) {
    return apiCache.get(cacheKey);
  }

  try {
    const data = await playerMetadata(cleanId)
    const videoDetails = data?.videoDetails;
    if (videoDetails && videoDetails.shortDescription) {
      const details = {
        id: cleanId,
        title: videoDetails.title || '',
        description: videoDetails.shortDescription || '',
        channel: {
          id: videoDetails.channelId || '',
          name: videoDetails.author || ''
        },
        viewCount: videoDetails.viewCount || '',
        lengthSeconds: videoDetails.lengthSeconds || ''
      };
      cacheResult(cacheKey, details);
      return details;
    }
  } catch (err) {
    console.warn('Error fetching video details via InnerTube:', err);
  }

  // Fallback: Invidious public instance
  try {
    const invRes = await fetch(`https://inv.nadeko.net/api/v1/videos/${encodeURIComponent(cleanId)}`);
    if (invRes.ok) {
      const invData = await invRes.json();
      if (invData && (invData.description || invData.title)) {
        const details = {
          id: cleanId,
          title: invData.title || '',
          description: invData.description || '',
          channel: {
            id: invData.authorId || '',
            name: invData.author || ''
          },
          viewCount: invData.viewCount || ''
        };
        cacheResult(cacheKey, details);
        return details;
      }
    }
  } catch {}

  return null;
}

/**
 * Fetches REAL LIVE YouTube comments directly from YouTube
 */
const threads = new Map()
export function fetchRealYouTubeComments(videoId, token='') {
  if(token)return requestComments(videoId,token)
  const existing=threads.get(videoId)
  if(existing && existing.until>Date.now())return existing.task
  const entry={until:Date.now()+60000}
  const forget=()=>{if(threads.get(videoId)===entry)threads.delete(videoId)}
  entry.task=requestComments(videoId).then(rows=>{
    if(!rows.length)forget()
    return rows
  }).catch(error=>{forget();throw error})
  threads.set(videoId,entry)
  if(threads.size>8)threads.delete(threads.keys().next().value)
  return entry.task
}

async function requestComments(videoId,pageToken) {
  if (!videoId) return [];

  try {
    let continuationToken=pageToken
    if(!continuationToken){
    // Step 1: Get continuation token for comments
    const nextPayload = {
      context: {
        client: {
          clientName: 'WEB',
          clientVersion: '2.20240101.00.00'
        }
      },
      videoId: videoId
    };

    const nextData = await callYouTubeApi('next', nextPayload);
    const sections = nextData?.contents?.twoColumnWatchNextResults?.results?.results?.contents || [];
    if(!nextData)throw Error('Could not load comments')
    sections.push(...(nextData.contents?.singleColumnWatchNextResults?.results?.results?.contents || []))

    for (const sec of sections) {
      if (/comment/i.test(sec.itemSectionRenderer?.targetId || sec.itemSectionRenderer?.sectionIdentifier || '')) {
        continuationToken = sec.itemSectionRenderer?.contents?.find(row=>row.continuationItemRenderer)?.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token;
      }
    }

    // Check engagementPanels (Shorts comments location)
    if (!continuationToken) {
      const panels = nextData?.engagementPanels || [];
      for (const p of panels) {
        const panel = p.engagementPanelSectionListRenderer;
        if (panel?.panelIdentifier?.includes('comments') || panel?.targetId?.includes('comments')) {
          const contents = panel?.content?.sectionListRenderer?.contents || [];
          for (const c of contents) {
            const itemContents = c.itemSectionRenderer?.contents || [];
            for (const ic of itemContents) {
              const t = ic.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token;
              if (t) {
                continuationToken = t;
                break;
              }
            }
            if (continuationToken) break;
          }
        }
        if (continuationToken) break;
      }
    }

    if (!continuationToken) {
      return [];
    }

    }
    // Step 2: Fetch actual comments using token
    const comPayload = {
      context: {
        client: {
          clientName: 'WEB',
          clientVersion: '2.20240101.00.00'
        }
      },
      continuation: continuationToken
    };

    const comData = await callYouTubeApi('next', comPayload);
    if(!comData)throw Error('Could not load comments')
    const endpoints=[...(comData.onResponseReceivedEndpoints||[]),...(comData.onResponseReceivedActions||[])]
    const mutations = comData?.frameworkUpdates?.entityBatchUpdate?.mutations || [];
    const realComments = [];

    for (const m of mutations) {
      const payload = m.payload?.commentEntityPayload;
      if (payload && payload.properties?.content?.content) {
        const rawAvatar = payload.author?.avatarThumbnailUrl || payload.author?.avatar?.image?.sources?.[0]?.url || '';
        realComments.push({
          id: payload.properties?.commentId || 'c_' + Math.random(),
          author: payload.author?.displayName || '@youtube_user',
          avatar: rawAvatar.startsWith('//') ? 'https:' + rawAvatar : (rawAvatar || 'https://yt3.ggpht.com/a/default-user=s88-c-k-c0x00ffffff-no-rj'),
          time: payload.properties?.publishedTime || 'Recently',
          timestampMs: Date.now(),
          text: payload.properties?.content?.content || '',
          likes: payload.toolbar?.likeCountNotliked || '0',
          liked: false
        });
      }
    }

    // Step 2b: Also parse from continuation items if mutations were empty
    if (realComments.length === 0) {

      for (const ep of endpoints) {
        const items = ep.reloadContinuationItemsCommand?.continuationItems || ep.appendContinuationItemsAction?.continuationItems || [];
        for (const it of items) {
          const cr = it.commentThreadRenderer?.comment?.commentRenderer;
          if (cr) {
            const text = cr.contentText?.runs?.map(r => r.text).join('') || cr.contentText?.simpleText || '';
            const rawAvatar = cr.authorThumbnail?.thumbnails?.[0]?.url || '';
            if (text) {
              realComments.push({
                id: cr.commentId || 'c_' + Math.random(),
                author: cr.authorText?.simpleText || '@youtube_user',
                avatar: rawAvatar.startsWith('//') ? 'https:' + rawAvatar : (rawAvatar || 'https://yt3.ggpht.com/a/default-user=s88-c-k-c0x00ffffff-no-rj'),
                time: cr.publishedTimeText?.runs?.[0]?.text || cr.publishedTimeText?.simpleText || 'Recently',
                timestampMs: Date.now(),
                text: text,
                likes: cr.voteCount?.simpleText || '0',
                liked: false
              });
            }
          }
        }
      }
    }

    for(const ep of endpoints){
      const command=ep.appendContinuationItemsAction || ep.reloadContinuationItemsCommand
      if(!command || /repl/i.test(command.targetId||''))continue
      const next=command.continuationItems?.find(row=>row.continuationItemRenderer)
        ?.continuationItemRenderer.continuationEndpoint?.continuationCommand?.token
      if(next && next!==continuationToken)realComments.next=next
    }
    return realComments
  } catch (err) {
    throw new Error('Comments could not be loaded',{cause:err})
  }
}

/**
 * Parses raw YouTube search payload into standard videos, channels, and shorts
 */
function parseYouTubeResults(data) {
  const videos = [];
  const channels = [];
  const shorts = [];

  if (!data) return { videos, channels, shorts };

  const extractVideo = (v) => {
    if (!v || !v.videoId) return;
    const rawAvatar = v.channelThumbnailSupportedRenderers?.channelThumbnailWithLinkRenderer?.thumbnail?.thumbnails?.[0]?.url || '';
    const rawThumb = v.thumbnail?.thumbnails?.slice(-1)[0]?.url || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`;

    const titleText = v.title?.runs?.map(r => r.text).join('') || v.title?.simpleText || 'Video';
    const durText = v.lengthText?.simpleText || (v.badges?.some(b => b.metadataBadgeRenderer?.style === 'BADGE_STYLE_TYPE_LIVE_NOW') ? 'LIVE' : '0:00');
    const viewsText = v.viewCountText?.simpleText || v.shortViewCountText?.simpleText || 'Views';
    const owner = v.ownerText?.runs?.[0] || v.longBylineText?.runs?.[0] || v.shortBylineText?.runs?.[0];
    const creatorName = owner?.text || 'Creator';

    videos.push({
      type: 'video',
      id: v.videoId,
      title: titleText,
      thumbnail: rawThumb.startsWith('//') ? 'https:' + rawThumb : rawThumb,
      duration: durText,
      views: viewsText,
      timestamp: v.publishedTimeText?.simpleText || 'Recently',
      channel: {
        id: owner?.navigationEndpoint?.browseEndpoint?.browseId,
        name: creatorName,
        avatar: rawAvatar.startsWith('//') ? 'https:' + rawAvatar : (rawAvatar || 'https://yt3.ggpht.com/a/default-user=s88-c-k-c0x00ffffff-no-rj'),
        subscribers: 'Subscribed',
        verified: !!v.ownerBadges
      },
      likes: estimateLikesFromViews(viewsText),
      commentsCount: estimateCommentsFromViews(viewsText),
      description: v.detailedMetadataSnippets?.[0]?.snippetText?.runs?.map(r => r.text).join('') || 'Watch this video.'
    });

    // Also populate shorts if this video is vertical or under 60 seconds with shorts tags
    const isUnder60s = /^(0:[0-5]\d|[1-5]?\d\s*sec)/i.test(durText);
    const hasShortTag = /#shorts?|#reels?/i.test(titleText);
    if ((isUnder60s || hasShortTag) && v.videoId && !shorts.some(s => s.id === v.videoId)) {
      shorts.push({
        type: 'short',
        id: v.videoId,
        title: titleText,
        thumbnail: rawThumb.startsWith('//') ? 'https:' + rawThumb : rawThumb,
        views: viewsText,
        likes: estimateLikesFromViews(viewsText),
        commentsCount: estimateCommentsFromViews(viewsText),
        channel: {
          name: creatorName,
          avatar: rawAvatar.startsWith('//') ? 'https:' + rawAvatar : `https://ui-avatars.com/api/?name=${encodeURIComponent(creatorName)}&background=ff0000&color=fff`
        }
      });
    }
  };

  const primary = data.contents?.twoColumnSearchResultsRenderer?.primaryContents;
  const sections = primary?.sectionListRenderer?.contents || data.contents?.sectionListRenderer?.contents || [];

  for (const s of sections) {
    const list = s.itemSectionRenderer?.contents || [];
    for (const item of list) {
      if (item.channelRenderer) {
        const c = item.channelRenderer;
        const rawAvatar = c.thumbnail?.thumbnails?.[0]?.url || '';
        channels.push({
          type: 'channel',
          id: c.channelId,
          name: c.title?.simpleText || 'Creator',
          avatar: rawAvatar.startsWith('//') ? 'https:' + rawAvatar : rawAvatar,
          subscribers: c.videoCountText?.simpleText || c.subscriberCountText?.simpleText || 'Verified Creator',
          description: c.descriptionSnippet?.runs?.map(r => r.text).join('') || ''
        });
      } else if (item.videoRenderer) {
        extractVideo(item.videoRenderer);
      } else if (item.shelfRenderer?.content?.verticalListRenderer?.items) {
        for (const sub of item.shelfRenderer.content.verticalListRenderer.items) {
          if (sub.videoRenderer) extractVideo(sub.videoRenderer);
        }
      } else if (item.gridShelfViewModel) {
        // Modern YouTube Shorts container
        for (const c of item.gridShelfViewModel.contents || []) {
          const lockup = c.shortsLockupViewModel;
          if (lockup) {
            const videoId = lockup.onTap?.innertubeCommand?.reelWatchEndpoint?.videoId || 
                            (lockup.entityId ? lockup.entityId.replace('shorts-shelf-item-', '') : '');
            if (videoId) {
              const rawThumb = lockup.thumbnailViewModel?.thumbnailViewModel?.image?.sources?.[0]?.url || 
                               `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
              
              let creatorName = '';
              const a11y = lockup.accessibilityText || '';
              const a11yMatch = a11y.match(/(?:play video by|by)\s+([^–\-\d]+?)(?:\s*[-–]|\s+\d|\s*$)/i);
              if (a11yMatch && a11yMatch[1]?.trim()) {
                creatorName = a11yMatch[1].trim();
              }

              shorts.push({
                type: 'short',
                id: videoId,
                title: lockup.overlayMetadata?.primaryText?.content || lockup.accessibilityText || 'Short',
                thumbnail: rawThumb,
                views: lockup.overlayMetadata?.secondaryText?.content || 'Views',
                likes: estimateLikesFromViews(lockup.overlayMetadata?.secondaryText?.content),
                commentsCount: estimateCommentsFromViews(lockup.overlayMetadata?.secondaryText?.content),
                channel: {
                  name: creatorName || 'Creator',
                  avatar: `https://ui-avatars.com/api/?name=${encodeURIComponent(creatorName || 'YT')}&background=ff0000&color=fff`
                }
              });
            }
          }
        }
      } else if (item.reelShelfRenderer) {
        // Classic Shorts shelf
        for (const r of item.reelShelfRenderer.items || []) {
          const reel = r.reelItemRenderer;
          if (reel && reel.videoId) {
            const rawThumb = reel.thumbnail?.thumbnails?.slice(-1)[0]?.url || '';
            const reelCreator = reel.channelName?.simpleText || 
                               reel.ownerText?.runs?.[0]?.text || 
                               reel.shortBylineText?.runs?.[0]?.text || 
                               '';
            const reelViews = reel.viewCountText?.simpleText || 'Views';
            const reelThumb = rawThumb.startsWith('//') ? 'https:' + rawThumb : rawThumb;
            if (!shorts.some(s => s.id === reel.videoId)) {
              shorts.push({
                type: 'short',
                id: reel.videoId,
                title: reel.headline?.simpleText || 'Short',
                thumbnail: reelThumb || `https://i.ytimg.com/vi/${reel.videoId}/hqdefault.jpg`,
                views: reelViews,
                likes: estimateLikesFromViews(reelViews),
                commentsCount: estimateCommentsFromViews(reelViews),
                channel: {
                  name: reelCreator || 'Creator',
                  avatar: `https://ui-avatars.com/api/?name=${encodeURIComponent(reelCreator || 'YT')}&background=ff0000&color=fff`
                }
              });
            }
          }
        }
      } else if (item.richShelfRenderer) {
        // Modern rich shelf shorts
        for (const c of item.richShelfRenderer.contents || []) {
          const reel = c.richItemRenderer?.content?.reelItemRenderer;
          const lockup = c.richItemRenderer?.content?.shortsLockupViewModel;
          if (reel && reel.videoId && !shorts.some(s => s.id === reel.videoId)) {
            const rawThumb = reel.thumbnail?.thumbnails?.slice(-1)[0]?.url || `https://i.ytimg.com/vi/${reel.videoId}/hqdefault.jpg`;
            const reelCreator = reel.channelName?.simpleText || reel.ownerText?.runs?.[0]?.text || '';
            const reelViews = reel.viewCountText?.simpleText || 'Views';
            shorts.push({
              type: 'short',
              id: reel.videoId,
              title: reel.headline?.simpleText || 'Short',
              thumbnail: rawThumb.startsWith('//') ? 'https:' + rawThumb : rawThumb,
              views: reelViews,
              likes: estimateLikesFromViews(reelViews),
              commentsCount: estimateCommentsFromViews(reelViews),
              channel: {
                name: reelCreator || 'Creator',
                avatar: `https://ui-avatars.com/api/?name=${encodeURIComponent(reelCreator || 'YT')}&background=ff0000&color=fff`
              }
            });
          } else if (lockup) {
            const videoId = lockup.onTap?.innertubeCommand?.reelWatchEndpoint?.videoId || 
                            (lockup.entityId ? lockup.entityId.replace('shorts-shelf-item-', '') : '');
            if (videoId && !shorts.some(s => s.id === videoId)) {
              const rawThumb = lockup.thumbnailViewModel?.thumbnailViewModel?.image?.sources?.[0]?.url || 
                               `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
              shorts.push({
                type: 'short',
                id: videoId,
                title: lockup.overlayMetadata?.primaryText?.content || lockup.accessibilityText || 'Short',
                thumbnail: rawThumb,
                views: lockup.overlayMetadata?.secondaryText?.content || 'Views',
                likes: estimateLikesFromViews(lockup.overlayMetadata?.secondaryText?.content),
                commentsCount: estimateCommentsFromViews(lockup.overlayMetadata?.secondaryText?.content),
                channel: {
                  name: 'Creator',
                  avatar: `https://ui-avatars.com/api/?name=YT&background=ff0000&color=fff`
                }
              });
            }
          }
        }
      }
    }
  }

  return { videos, channels, shorts };
}

// Share the player response with the details panel. Never persist signed URLs.
const pendingPlayers=new Map()
const recentPlayers=new Map()
export function invalidatePlayer(id){recentPlayers.delete(id)}
export function playerMetadata(cleanId){
  const recent=recentPlayers.get(cleanId)
  if(recent?.until>Date.now())return Promise.resolve(recent.data)
  if(pendingPlayers.has(cleanId))return pendingPlayers.get(cleanId)
    const payload = {
      context: {
        client: {
          clientName: 'WEB',
          clientVersion: '2.20240101.00.00',
          hl: secureGetSync('tubeyoux_settings',{}).language || 'en',
          gl: (secureGetSync('tubeyoux_settings',{}).language || 'en')==='en'?'US':'IN'
        }
      },
      videoId: cleanId
    };


  const task=callYouTubeApi('player',payload).then(data=>{
    if(data?.streamingData){
      if(recentPlayers.size>=6)recentPlayers.delete(recentPlayers.keys().next().value)
      recentPlayers.set(cleanId,{data,until:Date.now()+30000})
    }
    return data
  }).finally(()=>pendingPlayers.delete(cleanId))
  pendingPlayers.set(cleanId,task)
  return task
}
