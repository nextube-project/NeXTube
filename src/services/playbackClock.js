// Ignore late timestamps from the old position and require movement after a seek.
export function sampleSeek(pending, seconds, playing) {
  if (!Number.isFinite(seconds) || seconds < 0) return 'ignore'
  if (!pending) return 'accept'
  // Allow a delayed first update at high playback speeds, then verify movement.
  const elapsed = pending.started == null ? 0 : Math.max(0, Date.now()-pending.started)/1000
  const advance = Math.min(45,elapsed*(pending.rate || 1))
  if (pending.first == null) {
    if (seconds < pending.target-3 || seconds > pending.target+3+advance) return 'ignore'
    if (!pending.resume) return 'accept'
    pending.first = seconds
    return 'wait'
  }
  const delta = seconds - pending.first
  if (delta < 0 && Math.abs(seconds-pending.target)<=2) pending.first=seconds
  if (!playing || delta <= 0.025 || delta > 10+advance) return 'wait'
  return 'accept'
}

export function durationSeconds(value) {
  if (typeof value === 'number') return Number.isFinite(value) && value>0 ? value : 0
  if (typeof value !== 'string') return 0
  if (/^\d+(?::[0-5]\d){1,2}$/.test(value.trim()))
    return value.split(':').reduce((sum,n)=>sum*60+Number(n),0)
  const units = {hour:3600,minute:60,second:1}
  return Array.from(value.matchAll(/(\d+)\s*(hour|minute|second)s?/gi))
    .reduce((sum,m)=>sum+Number(m[1])*units[m[2].toLowerCase()],0)
}

// A moving audio clock alone does not prove that video frames are decoding.
export function frameStalled(sample, frames, now) {
  if (!Number.isFinite(frames) || frames<=0 || sample.count!==frames) {
    sample.count=frames
    sample.at=now
    return false
  }
  return now-sample.at>=8000
}
