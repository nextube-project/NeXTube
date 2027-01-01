import metadata from '../../package.json' with { type: 'json' };

export const APP_VERSION = metadata.version;
export const APP_BUILD = metadata.androidBuild;
export const TELEGRAM_URL = 'https://t.me/nextubeproject';
export const GITHUB_REPO_URL = 'https://github.com/nextube-project/NeXTube';
export const GITHUB_RELEASES_URL = GITHUB_REPO_URL + '/releases/latest';
const api = 'https://api.github.com/repos/nextube-project/NeXTube/releases/latest';
const mirror = 'https://raw.githubusercontent.com/nextube-project/NeXTube/main/version.json';
const lastCheckKey = 'nextube_last_update_check_' + APP_VERSION;

function version(value) {
  return typeof value === 'string' && /^v?\d+\.\d+\.\d+$/.test(value)
    ? value.replace(/^v/, '') : null;
}

export function isNewerVersion(remote, local) {
  if (!version(remote) || !version(local)) return false;
  const parts = version(local).split('.').map(Number);
  const delta = version(remote).split('.').map((n, i) => Number(n) - parts[i]);
  return (delta.find(n => n !== 0) || 0) > 0;
}

async function readRelease(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, { cache: 'no-store', signal: controller.signal });
    if (!response.ok) return null;
    const data = await response.json();
    const tag = url === api ? data.tag_name : data.version;
    const number = version(tag);
    if (!number || data.draft || data.prerelease) return null;
    const asset = data.assets?.find(a => /\.apk$/i.test(a.name || ''));
    const link = url === api ? asset?.browser_download_url : data.downloadUrl;
    const validLink = typeof link === 'string' && ['v' + number, number].some(t =>
      link.startsWith(GITHUB_REPO_URL + '/releases/download/' + t + '/') &&
      /^[\w.-]+\.apk$/i.test(link.split('/').pop()) &&
      !link.includes('..') && link.split('/').length === 9);
    return {
      hasUpdate: isNewerVersion(number, APP_VERSION),
      currentVersion: APP_VERSION,
      latestVersion: 'v' + number,
      title: data.name || data.title || 'NeXTube v' + number,
      changelog: data.body || data.changelog || 'See release notes on GitHub.',
      downloadUrl: validLink ? link : GITHUB_RELEASES_URL,
      releasePageUrl: GITHUB_RELEASES_URL,
    };
  } catch { return null; }
  finally { clearTimeout(timeout); }
}

export async function checkForAppUpdate(isManual = false) {
  if (!isManual) {
    try {
      const age = Date.now() - Number(localStorage.getItem(lastCheckKey));
      if (age >= 0 && age < 8 * 3600000) return { hasUpdate: false, reason: 'recently_checked' };
    } catch { /* Storage unavailable. Still attempt the check. */ }
  }
  const release = await readRelease(api);
  const result = release || await readRelease(mirror);
  // An old mirror cannot prove the app is up to date when GitHub is unreachable.
  if (!release && !result?.hasUpdate) return { hasUpdate: false, reason: 'unavailable' };
  try { localStorage.setItem(lastCheckKey, String(Date.now())); } catch { /* No cache. */ }
  return result;
}
