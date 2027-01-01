/**
 * SponsorBlock Service
 * Automatically fetches sponsor, intro, outro, and self-promotion skip segments
 * from the open-source SponsorBlock API (https://sponsor.ajay.app).
 */

const sponsorCache = new Map();

export const CATEGORY_COLORS = {
  sponsor: '#00d66c',      // Green
  intro: '#00d8d8',        // Cyan
  outro: '#029fe8',        // Light Blue
  selfpromo: '#f8d347',    // Yellow
  interaction: '#cc00e8',  // Purple
  preview: '#008fd5'
};

export const CATEGORY_LABELS = {
  sponsor: 'Sponsor',
  intro: 'Intro',
  outro: 'Outro',
  selfpromo: 'Self Promotion',
  interaction: 'Interaction Reminder',
  preview: 'Preview'
};

/**
 * Fetch skip segments for a given YouTube video ID
 */
export async function fetchSponsorSegments(videoId) {
  if (!videoId) return [];
  
  if(sponsorCache.size>128)sponsorCache.delete(sponsorCache.keys().next().value)
  if (sponsorCache.has(videoId)) {
    return sponsorCache.get(videoId);
  }

  try {
    const url = `https://sponsor.ajay.app/api/skipSegments?videoID=${encodeURIComponent(videoId)}&categories=["sponsor","intro","outro","interaction","selfpromo"]`;
    const res = await fetch(url, { signal:AbortSignal.timeout(5500), method: 'GET', headers: { 'Accept': 'application/json' } });
    
    if (res.status === 404) {
      sponsorCache.set(videoId, []);
      return [];
    }

    if (!res.ok) {
      return [];
    }

    const data = await res.json();
    if (Array.isArray(data)) {
      const segments = data.map(item => ({
        category: item.category || 'sponsor',
        start: Array.isArray(item.segment) ? item.segment[0] : 0,
        end: Array.isArray(item.segment) ? item.segment[1] : 0,
        uuid: item.UUID || Math.random().toString()
      })).filter(s => Number.isFinite(s.start)&&Number.isFinite(s.end)&&s.start>=0&&s.end>s.start);

      sponsorCache.set(videoId, segments);
      return segments;
    }
  } catch (err) {
    // Network offline or blocked - fails silently
  }

  return [];
}

