/**
 * Video Chapters & Key Moments Service
 * Parses timestamps and titles from YouTube video descriptions
 */

export function parseVideoChapters(description, totalDuration = 0) {
  if (!description || typeof description !== 'string') return [];

  const chapterRegex = /(?:^|\n)\s*[([?]?(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[)\]]?\s*[-–—:|]?\s*(.+?)(?=\r?\n|$)/g;
  let chapters = [];
  let match;

  while ((match = chapterRegex.exec(description)) !== null) {
    const hours = match[1] ? parseInt(match[1], 10) : 0;
    const minutes = parseInt(match[2], 10);
    const seconds = parseInt(match[3], 10);
    const title = (match[4] || '').trim();

    if (isNaN(minutes) || isNaN(seconds)) continue;
    const timeInSeconds = (hours * 3600) + (minutes * 60) + seconds;

    if (title && title.length > 0 && !chapters.some(c => c.time === timeInSeconds)) {
      const formatted = hours > 0
        ? `${hours}:${minutes < 10 ? '0' : ''}${minutes}:${seconds < 10 ? '0' : ''}${seconds}`
        : `${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;

      chapters.push({
        time: timeInSeconds,
        formattedTime: formatted,
        title: title.replace(/^[-•–—|:\s]+/, '').trim()
      });
    }
  }

  // Sort chronologically
  chapters.sort((a, b) => a.time - b.time);

  // Filter out any timestamps beyond totalDuration if duration is known
  if (totalDuration > 0) {
    chapters = chapters.filter(c => c.time < totalDuration);
  }

  // Require at least 2 distinct chapter marks to qualify as true chapters
  if (chapters.length < 2) return [];

  // Ensure first chapter starts at 0:00 (like real YouTube)
  if (chapters[0].time > 0) {
    if (chapters[0].time <= 15) {
      chapters[0].time = 0;
    } else {
      chapters.unshift({
        time: 0,
        formattedTime: '0:00',
        title: 'Intro'
      });
    }
  }

  return chapters;
}

export function getCurrentChapter(chapters, currentTime = 0) {
  if (!chapters || chapters.length === 0) return null;

  for (let i = chapters.length - 1; i >= 0; i--) {
    if (currentTime >= chapters[i].time) {
      return {
        current: chapters[i],
        index: i,
        next: chapters[i + 1] || null,
        total: chapters.length
      };
    }
  }

  return {
    current: chapters[0],
    index: 0,
    next: chapters[1] || null,
    total: chapters.length
  };
}

