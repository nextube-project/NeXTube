/**
 * Subscriptions Import & Export Utility
 * Handles:
 * 1. Google Takeout CSV (subscriptions.csv: "Channel Id,Channel Url,Channel Title")
 * 2. NewPipe / LibreTube / Invidious JSON exports
 * 3. Plain text lists (one channel name or @handle per line)
 * 4. Export to standard JSON & Takeout-compatible CSV
 */

import { importSubscriptions, exportSubscriptions } from './storageService';

/**
 * Parses Google Takeout CSV text into an array of channel objects
 */
export function parseTakeoutCSV(csvText) {
  if (!csvText || typeof csvText !== 'string') return [];
  const lines = csvText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (lines.length <= 1) return [];

  // Parse header
  const header = lines[0].split(',').map(h => h.trim().toLowerCase().replace(/"/g, ''));
  const idIdx = header.findIndex(h => h.includes('id'));
  const urlIdx = header.findIndex(h => h.includes('url'));
  const titleIdx = header.findIndex(h => h.includes('title') || h.includes('name'));

  const channels = [];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;

    // Simple CSV splitter that respects quoted strings
    const parts = [];
    let cur = '';
    let inQuotes = false;
    for (let c = 0; c < line.length; c++) {
      const char = line[c];
      if (char === '"') {
        inQuotes = !inQuotes;
      } else if (char === ',' && !inQuotes) {
        parts.push(cur.trim());
        cur = '';
      } else {
        cur += char;
      }
    }
    parts.push(cur.trim());

    const id = idIdx >= 0 && parts[idIdx] ? parts[idIdx].replace(/"/g, '') : null;
    const title = titleIdx >= 0 && parts[titleIdx] ? parts[titleIdx].replace(/"/g, '') : parts[0]?.replace(/"/g, '');
    const url = urlIdx >= 0 && parts[urlIdx] ? parts[urlIdx].replace(/"/g, '') : '';

    if (title && title.toLowerCase() !== 'channel title') {
      channels.push({
        id: id || `ch_takeout_${Date.now()}_${i}`,
        name: title,
        url: url,
        avatar: `https://ui-avatars.com/api/?name=${encodeURIComponent(title)}&background=272727&color=fff`,
        subscribers: 'Imported from Google'
      });
    }
  }

  return channels;
}

/**
 * Parses NewPipe / LibreTube or generic JSON exports
 */
export function parseNewPipeJSON(jsonText) {
  try {
    const data = typeof jsonText === 'string' ? JSON.parse(jsonText) : jsonText;
    const channels = [];

    // Format 1: NewPipe export { app_version, subscriptions: [...] }
    if (data && Array.isArray(data.subscriptions)) {
      for (const s of data.subscriptions) {
        const name = s.name || s.title || s.channelTitle;
        if (!name) continue;
        channels.push({
          id: s.id || s.url?.split('/').pop() || `ch_np_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: name.trim(),
          avatar: s.avatar_url || s.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=272727&color=fff`,
          subscribers: 'Imported from NewPipe'
        });
      }
      return channels;
    }

    // Format 2: Direct array of subscriptions
    if (Array.isArray(data)) {
      for (const s of data) {
        const name = s.name || s.title || s.channelTitle || s.channel;
        if (!name) continue;
        channels.push({
          id: s.id || `ch_json_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: typeof name === 'string' ? name.trim() : 'Channel',
          avatar: s.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=272727&color=fff`,
          subscribers: s.subscribers || 'Subscribed'
        });
      }
      return channels;
    }

    return [];
  } catch (e) {
    console.warn('Failed to parse JSON subscriptions:', e);
    return [];
  }
}

/**
 * Parses raw text input (e.g. user pasted channel names or @handles line-by-line)
 */
export function parseTextList(rawText) {
  if (!rawText || typeof rawText !== 'string') return [];
  const lines = rawText.split(/\r?\n/).map(l => l.trim().replace(/^@/, '')).filter(Boolean);
  return lines.map((name, i) => ({
    id: `ch_text_${Date.now()}_${i}`,
    name,
    avatar: `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=272727&color=fff`,
    subscribers: 'Subscribed'
  }));
}

/**
 * Universal importer: detects whether file is CSV, JSON, or plain text
 */
export async function importSubscriptionsFromFile(file) {
  if (!file) throw new Error('No file selected');
  const text = await file.text();
  const fileName = (file.name || '').toLowerCase();

  let channels = [];
  if (fileName.endsWith('.json') || text.trim().startsWith('{') || text.trim().startsWith('[')) {
    channels = parseNewPipeJSON(text);
  } else if (fileName.endsWith('.csv') || text.includes('Channel Id') || text.includes('Channel URL') || text.includes(',')) {
    channels = parseTakeoutCSV(text);
    if (channels.length === 0) {
      channels = parseTextList(text);
    }
  } else {
    channels = parseTextList(text);
  }

  if (channels.length === 0) {
    throw new Error('No valid channels found in the file.');
  }

  return importSubscriptions(channels);
}

/**
 * Export subscriptions as JSON file download
 */
export function exportSubscriptionsAsJSON(asText=false) {
  const subs = exportSubscriptions();
  const exportPayload = {
    app: 'TubeYouX',
    version: '1.0.0',
    exportedAt: new Date().toISOString(),
    count: subs.length,
    subscriptions: subs
  };

  if(asText===true)return JSON.stringify(exportPayload,null,2);
  const blob = new Blob([JSON.stringify(exportPayload, null, 2)], { type: 'application/json' });
  triggerFileDownload(blob, `tubeyoux_subscriptions_${Date.now()}.json`);
  return subs.length;
}

/**
 * Export subscriptions as Google Takeout-compatible CSV
 */
export function exportSubscriptionsAsCSV(asText=false) {
  const subs = exportSubscriptions();
  let csv = 'Channel Id,Channel Url,Channel Title\r\n';
  for (const s of subs) {
    const id = s.id || '';
    const url = s.url || `https://www.youtube.com/channel/${id}`;
    const title = `"${(s.name || '').replace(/"/g, '""')}"`;
    csv += `${id},${url},${title}\r\n`;
  }

  if(asText===true)return csv;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  triggerFileDownload(blob, `subscriptions_takeout_${Date.now()}.csv`);
  return subs.length;
}

/**
 * Starts 1-Tap Google Subscriptions Web Sync.
 * If running on Android with native bridge, opens the secure YouTube login dialog.
 * If in desktop browser, falls back gracefully to direct Takeout link.
 */
export function startGoogleWebSync(callback) {
  if (typeof window !== 'undefined' && window.AndroidScreen?.openGoogleSync) {
    window.__onGoogleSubscriptionsImported = (rawResult) => {
      try {
        if (!rawResult) {
          if (callback) callback({ success: false, cancelled: true });
          return;
        }
        let parsed = rawResult;
        if (typeof parsed === 'string') {
          try {
            parsed = JSON.parse(parsed);
            if (typeof parsed === 'string') parsed = JSON.parse(parsed);
          } catch {}
        }
        if (!Array.isArray(parsed) || parsed.length === 0) {
          if (callback) callback({ success: false, error: 'No subscribed channels found. Please make sure you are signed in.' });
          return;
        }
        const res = importSubscriptions(parsed);
        if (callback) callback({ success: true, addedCount: res.addedCount, totalCount: res.totalCount });
      } catch (err) {
        if (callback) callback({ success: false, error: err.message || 'Failed to process channels' });
      }
    };
    window.AndroidScreen.openGoogleSync();
  } else {
    if (callback) {
      callback({
        success: false,
        isWebFallback: true,
        takeoutUrl: 'https://takeout.google.com/takeout/custom/youtube?hl=en'
      });
    }
  }
}

function triggerFileDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1000);
}

