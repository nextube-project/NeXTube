const byId = id => document.getElementById(id);
const root = document.documentElement;
try { root.style.colorScheme = localStorage.getItem('nextube-theme') || 'light dark'; } catch {}
byId('theme').onclick = () => {
  const current = root.style.colorScheme;
  const dark = current === 'dark' || (current === 'light dark' && matchMedia('(prefers-color-scheme: dark)').matches);
  root.style.colorScheme = dark ? 'light' : 'dark';
  try { localStorage.setItem('nextube-theme', root.style.colorScheme); } catch {}
};

const repo = 'nextube-project/NeXTube';
const base = 'https://github.com/' + repo + '/releases/';
async function releases() {
  const response = await fetch('https://api.github.com/repos/' + repo + '/releases');
  if (!response.ok) return;
  const builds = (await response.json()).filter(r => !r.draft && r.published_at)
    .map(r => ({...r, file: r.assets.find(a => a.state === 'uploaded' && a.size > 0 &&
      /^NeXTube.*\.apk$/i.test(a.name) && !/debug/i.test(a.name) &&
      a.browser_download_url.startsWith(base + 'download/'))}))
    .filter(r => r.file).sort((a,b) => Date.parse(b.published_at)-Date.parse(a.published_at));
  const latest = builds[0];
  if (!latest) return;
  const date = new Date(latest.published_at).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
  byId('meta').textContent = [latest.tag_name + (latest.prerelease ? ' preview' : ' stable'), (latest.file.size/1e6).toFixed(1)+' MB',date].join(' · ');
  byId('apk').href = latest.file.browser_download_url;
  byId('notes').href = base + 'tag/' + encodeURIComponent(latest.tag_name);
  const stable = builds.find(r => !r.prerelease);
  if (stable === latest) byId('stable').hidden = true;
  else if (stable) {
    byId('stable').href = stable.file.browser_download_url;
    byId('stable').textContent = 'Download stable ' + stable.tag_name;
  }
}
releases().catch(() => {}); // Keep static release links if GitHub is offline or rate-limited.
