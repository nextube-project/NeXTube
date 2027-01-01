/**
 * Return YouTube Dislike (RYD) Service
 * Fetches crowd-sourced and archived dislike counts & like/dislike ratios
 * from the official public community API: https://returnyoutubedislikeapi.com
 */

const rydCache = new Map();

/**
 * Format numbers cleanly into compact strings (e.g. 1.2K, 521K, 1.5M)
 */
export function formatVoteCount(count) {
  if (typeof count !== 'number' || isNaN(count) || count < 0) return null;
  if (count < 1000) return String(count);
  if (count < 10000) return (count / 1000).toFixed(1).replace(/\.0$/, '') + 'K';
  if (count < 1000000) return Math.round(count / 1000) + 'K';
  return (count / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
}

/**
 * Fetches live votes for a YouTube video/short ID
 */
export async function fetchVideoVotes(videoId) {
  if (!videoId || typeof videoId !== 'string') return null;
  const cleanId = videoId.trim();
  if (!cleanId) return null;

  if(rydCache.size>128)rydCache.delete(rydCache.keys().next().value)
  if (rydCache.has(cleanId)) {
    return rydCache.get(cleanId);
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 4500);

  try {
    const res = await fetch(`https://returnyoutubedislikeapi.com/votes?videoId=${encodeURIComponent(cleanId)}`, {
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (!res.ok) {
      return null;
    }

    const data = await res.json();
    if (!data || ![data.likes,data.dislikes].every(v=>Number.isFinite(v)&&v>=0)) {
      return null;
    }

    const likes = typeof data.likes === 'number' ? data.likes : 0;
    const dislikes = typeof data.dislikes === 'number' ? data.dislikes : 0;
    const totalVotes = likes + dislikes;
    const likeRatio = totalVotes > 0 ? Math.round((likes / totalVotes) * 100) : 100;

    const result = {
      id: cleanId,
      likes,
      dislikes,
      rating: data.rating || 0,
      viewCount: data.viewCount || 0,
      formattedLikes: formatVoteCount(likes),
      formattedDislikes: formatVoteCount(dislikes),
      likeRatio
    };

    rydCache.set(cleanId, result);
    return result;
  } catch {
    clearTimeout(timeoutId);
    return null;
  }
}

