// Keep the original profile's keys intact for upgrades.
const disk = () => globalThis.localStorage
export const active = disk()?.getItem('nx.active') || 'main'
export const privateMode = globalThis.sessionStorage?.getItem('nx.private') === '1'
export const prefix = active === 'main' ? '' : 'nx.' + active + '.'
const transient = new Map()
export const profileStore = {
  getItem(key) { return privateMode ? transient.get(key) ?? null : disk()?.getItem(prefix + key) },
  setItem(key,value) {
    if (privateMode) transient.set(key,String(value))
    else disk().setItem(prefix + key,String(value))
  },
  removeItem(key) {
    if (privateMode) transient.delete(key)
    else disk().removeItem(prefix + key)
  }
}
export function profiles() {
  return [{id:'main',name:disk().getItem('nx.mainName')||'Main'},...JSON.parse(disk().getItem('nx.profiles') || '[]')]
}
export function createProfile(name) {
  name = name.trim()
  if (!name || name.length > 32 || profiles().some(p => p.name.toLowerCase() === name.toLowerCase())) throw Error('Choose a unique name of 1 to 32 characters.')
  const id = crypto.randomUUID()
  disk().setItem('nx.profiles',JSON.stringify([...profiles().slice(1),{name,id}]))
  return id
}
export function switchProfile(id,guest=false) {
  if (!profiles().some(p=>p.id===id)) throw Error('Unknown profile')
  disk().setItem('nx.active',id)
  sessionStorage.setItem('nx.private',guest?'1':'0')
  location.reload()
}
export function uniqueVideos(items) {
  const seen = new Set()
  return items.filter(v=>{
    const id = v?.youtubeEmbedId || v?.id
    if (!id || seen.has(id)) return false
    seen.add(id)
    return true
  })
}
export function validateSettings(data, defaults) {
  if (data?.format !== 'nextube-settings-1' || !data.settings || typeof data.settings!=='object' || Array.isArray(data.settings)) throw Error('Invalid settings file')
  const result = {}
  for (const [key,initial] of Object.entries(defaults)) {
    const v = data.settings[key]
    if (v === undefined) continue
    if (typeof v !== typeof initial || (typeof v==='string' && v.length>48) ||
      (key==='transferLimit'&&!['1','2','3'].includes(v)) ||
      (key==='historyDays'&&!['0','7','30','90'].includes(v)) ||
      (key==='density'&&!['normal','compact','roomy'].includes(v)) ||
      (key==='fade'&&!['0','2','4','6'].includes(v)) ||
      (key==='theme' && !['dark','light','system','amoled'].includes(v)) ||
      (key==='language'&&!['en','hi','kn','ta','te'].includes(v)) ||
      (key==='defaultQuality'&&!['Auto','1080p','720p','480p','360p','240p','144p'].includes(v)) ||
      (key==='downloadQuality'&&!['Ask','1080p FHD','720p HD','480p SD','Audio Only'].includes(v)) ||
      (key==='preferredSpeed' && !(v>=0.25 && v<=3))) throw Error('Invalid setting: '+key)
    result[key] = v
  }
  return result
}
