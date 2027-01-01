const name = ch => ch?.name?.trim().toLowerCase();
export function sameChannel(a, b) {
  if (/^UC[\w-]{22}$/.test(a?.id) && /^UC[\w-]{22}$/.test(b?.id)) return a.id === b.id;
  return !!name(a) && name(a) === name(b);
}

// These are discoveries in the user's feeds, not server push events.
export function mergeInbox(previous, videos, subscriptions) {
  const follows = v => subscriptions.some(ch => sameChannel(ch, v.channel));
  const kept = previous.filter(n => follows(n.video));
  const seen = new Set(kept.map(n => n.id));
  const fresh = [];
  for (const v of videos) {
    if (!v?.id || !v.title || seen.has(v.id) || !follows(v)) continue;
    seen.add(v.id);
    const { id, title, thumbnail, channel, duration, views } = v;
    fresh.push({ id, unread: true, video: { id, title, thumbnail, channel, duration, views, type: 'video' } });
    if (fresh.length === 30) break;
  }
  return [...fresh, ...kept].slice(0, 30);
}

export function markRead(items, id) {
  return items.map(item => !id || item.id === id ? { ...item, unread: false } : item);
}
