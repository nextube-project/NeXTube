import {getAppSettings} from './storageService'
// NeXTube Intelligent On-Device Recommendation Engine
// Operates 100% locally on the device with zero cloud tracking
import { searchYouTubeLive } from './youtubeApi';
import { getWatchHistory, getSubscriptions, getLikedIds } from './storageService';
import { secureGetSync, secureSetSync } from './secureStorage';

const STORAGE_KEY = 'tubeyoux_affinity_profile';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'your', 'have', 'more',
  'what', 'when', 'where', 'which', 'who', 'will', 'with', 'about', 'into',
  'just', 'like', 'than', 'them', 'then', 'they', 'video', 'watch', 'official',
  'full', '2025', '2026', '2024', 'live', 'best', 'part', 'episode'
]);

function extractKeywords(text) {
  if (!text) return [];
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s#]/g, ' ')
    .split(/\s+/)
    .filter(word => word.length >= 3 && !STOP_WORDS.has(word))
    .slice(0, 10);
}

// Default initial baseline affinity for clean state
function getDefaultAffinity() {
  return {
    channels: {},   // { "Channel Name": score }
    categories: {}, // { "Category": score }
    keywords: {},   // { "keyword": score }
    lastWatchedId: null,
    lastUpdated: Date.now()
  };
}

export function getAffinityProfile() {
  return secureGetSync(STORAGE_KEY, getDefaultAffinity());
}

export function saveAffinityProfile(profile) {
  secureSetSync(STORAGE_KEY, profile);
}

export function resetRecommendationProfile() {
  const fresh = getDefaultAffinity();
  saveAffinityProfile(fresh);
  return fresh;
}

/**
 * Record a watch interaction (updates channel, category, and keyword weights)
 */
export function recordWatchEvent(video, progress = 50) {
  if (!video || video.local || !video.id || !getAppSettings().recordHistory) return;
  const profile = getAffinityProfile();

  // 1. Channel Weight (+2 on watch, +3 if finished > 75%)
  const chName = video.channel?.name || (typeof video.channel==='string'?video.channel:'YouTube Creator');
  const chBonus = progress > 75 ? 5 : 2;
  profile.channels[chName] = (profile.channels[chName] || 0) + chBonus;

  // 2. Category Weight
  if (video.category) {
    profile.categories[video.category] = (profile.categories[video.category] || 0) + 3;
  }

  // 3. Keyword Weights
  const words = extractKeywords(`${video.title} ${video.description || ''}`);
  for (const w of words) {
    profile.keywords[w] = (profile.keywords[w] || 0) + 1;
  }

  profile.lastWatchedId = video.id;
  profile.lastUpdated = Date.now();
  saveAffinityProfile(profile);
}

/**
 * Record a Like interaction (+5 weight to creator and keywords)
 */
export function recordLikeEvent(video) {
  if (!video) return;
  const profile = getAffinityProfile();
  const chName = video.channel?.name || (typeof video.channel==='string'?video.channel:'YouTube Creator');
  profile.channels[chName] = (profile.channels[chName] || 0) + 5;

  const words = extractKeywords(video.title);
  for (const w of words) {
    profile.keywords[w] = (profile.keywords[w] || 0) + 2;
  }

  saveAffinityProfile(profile);
}

/**
 * Record a Subscribe interaction (+10 weight)
 */
export function recordSubscribeEvent(channel) {
  if (!channel || !channel.name) return;
  const profile = getAffinityProfile();
  profile.channels[channel.name] = (profile.channels[channel.name] || 0) + 10;
  saveAffinityProfile(profile);
}

/**
 * Compute an affinity score for a given video based on the user's on-device profile
 */
export function scoreVideoForUser(video, profile) {
  if (!video) return 0;
  let score = 0;

  // Channel match
  const chName = video.channel?.name;
  if (chName && profile.channels[chName]) {
    score += profile.channels[chName] * 3;
  }

  // Category match
  if (video.category && profile.categories[video.category]) {
    score += profile.categories[video.category] * 2;
  }

  // Keyword match in title
  const words = extractKeywords(video.title);
  for (const w of words) {
    if (profile.keywords[w]) {
      score += profile.keywords[w];
    }
  }

  return score;
}

/**
 * Generates a personalized Home feed tailored to the user's on-device watch habits.
 * When forceRefresh is true, returns the fresh live videos directly without stale pinning.
 */
export async function getPersonalizedFeed(baseVideos = [], isForceRefresh = false) {
  if (isForceRefresh || !baseVideos || baseVideos.length === 0) {
    return baseVideos;
  }

  const profile = getAffinityProfile();
  const history = getWatchHistory().filter(v=>!v.local);
  const subs = getSubscriptions();
  const likedIds = new Set(getLikedIds());

  const hasAffinity = Object.keys(profile.channels).length > 0 || Object.keys(profile.keywords).length > 0;
  if (!hasAffinity && !subs.length) {
    return baseVideos;
  }

  // Top Channels
  const topChannels = Object.entries(profile.channels)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([name]) => name);

  // Top Keywords
  const topKeywords = Object.entries(profile.keywords)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([w]) => w);

  // Fallback to top subscribed channels if new profile
  if (topChannels.length === 0 && subs.length > 0) {
    topChannels.push(...subs.slice(0, 3).map(s => s.name));
  }

  let candidates = [...baseVideos];

  // Fetch real YouTube videos matching top interests asynchronously
  const fetchPromises = [];

  // Query top channel
  if (!getAppSettings().dataSaver && topChannels.length > 0) {
    fetchPromises.push(
      searchYouTubeLive(topChannels[0]).then(res => res.videos || [])
    );
  }

  // Query top keyword combo
  if (!getAppSettings().dataSaver && topKeywords.length > 0) {
    const kwQuery = topKeywords.slice(0, 2).join(' ');
    fetchPromises.push(
      searchYouTubeLive(kwQuery).then(res => res.videos || [])
    );
  }

  try {
    const results = await Promise.race([Promise.all(fetchPromises.map(p=>p.catch(()=>[]))),new Promise(resolve=>setTimeout(()=>resolve([]),3000))]);
    for (const list of results) {
      if (list && list.length > 0) {
        candidates.push(...list);
      }
    }
  } catch (err) {
    console.warn('Error fetching personalized candidates:', err);
  }

  // Deduplicate by ID
  const seenIds = new Set();
  const uniqueVideos = [];
  for (const v of candidates) {
    if (v && v.id && !seenIds.has(v.id)) {
      seenIds.add(v.id);
      uniqueVideos.push(v);
    }
  }

  // Filter out videos watched within the last 2 hours unless liked
  const recentHistoryIds = new Set(history.slice(0, 5).map(h => h.id));

  // Score and Rank
  const scored = uniqueVideos.map(video => {
    let score = scoreVideoForUser(video, profile);

    // Boost if user liked
    if (likedIds.has(video.id)) score += 15;

    // Slight recency penalty if already in top 5 recent history
    if (recentHistoryIds.has(video.id) && !likedIds.has(video.id)) {
      score -= 10;
    }

    return { video, score };
  });

  // Sort descending by calculated score
  scored.sort((a, b) => b.score - a.score);

  return scored.map(item => item.video);
}

