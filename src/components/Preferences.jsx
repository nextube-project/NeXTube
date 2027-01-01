import {clearArtwork} from '../services/thumbnailCache'
import {CATEGORIES} from '../data/mockData'
import React,{useState,useEffect} from 'react'
import {registerPlugin,Capacitor} from '@capacitor/core'
import {active,privateMode,profiles,createProfile,switchProfile,profileStore,validateSettings} from '../services/profiles'
import {muted,toggleMute,getWatchHistory,getAppSettings,updateAppSettings,DEFAULT_SETTINGS,KEYS} from '../services/storageService'
import {flushWrites} from '../services/secureStorage'
import {hasTransfers,eraseMedia} from '../services/offlineDownloadService'

const device=registerPlugin('DevicePrivacy')
import {Monitor,PlayCircle,PictureInPicture2,Download,ShieldCheck,Bell,SlidersHorizontal,Database,Info,ChevronRight,Check,UserRound} from 'lucide-react'
import {resetRecommendationProfile} from '../services/recommendationEngine'
import {secureSetSync} from '../services/secureStorage'

export const sections=[
 ['general','General',Monitor,'Theme, content language, tabs'],
 ['playback','Playback',PlayCircle,'Speed, quality, autoplay, gestures'],
 ['background','Background & PiP',PictureInPicture2,'Background audio and floating video'],
 ['storage','Downloads',Download,'Quality and device storage'],
 ['privacy','Privacy & security',ShieldCheck,'App lock, history and local data'],
 ['notifications','Notifications',Bell,'Playback and subscription alerts'],
 ['advanced','Advanced',SlidersHorizontal,'Data saver, SponsorBlock, dislikes'],
 ['backup','Backup & restore',Database,'Settings and subscriptions'],
 ['about','About',Info,'Version, updates and project links']
]

export function Row({icon:Icon,title,detail,value,onClick,disabled=false,danger=false}){
 return <button type="button" disabled={disabled} className={'lib-row'+(danger?' danger':'')} onClick={onClick}>
  {Icon && <Icon size={21} strokeWidth={1.8}/>}
  <span><strong>{title}</strong>{detail && <small>{detail}</small>}</span>
  {value!=null && <em>{value}</em>}
  {!disabled && <ChevronRight size={17}/>}
 </button>
}
export async function changeProfile(id,guest=false){
 if(hasTransfers())throw Error('Finish or cancel your downloads before switching.')
 await flushWrites()
 switchProfile(id,guest)
}

export default function Preferences({page,go,downloads,say,sync,about}){
 const [query,search]=useState('')
 useEffect(()=>{if(page==='you')search('')},[page])
 const [name,setName]=useState('')
 const [label,setLabel]=useState(profiles().find(p=>p.id===active)?.name||'')
 const [settings,setSettings]=useState(()=>({...getAppSettings(),sponsorBlock:profileStore.getItem('tubeyoux_sponsorblock')!=='false'}))
 const [locked,lock]=useState(false)

 const native=Capacitor.isPluginAvailable('DevicePrivacy')

 useEffect(()=>{if(native)device.status().then(v=>lock(v.enabled)).catch(e=>say(e.message))},[native])
 async function change(action){
   try{
    if(hasTransfers())throw Error('Finish or cancel transfers first.')
    await flushWrites()
    await action()
   }catch(e){say(e.message)}
 }
 function save(patch){
   if(patch.language && patch.language!==settings.language){clearCache();window.dispatchEvent(new Event('nx-language'))}
   setSettings(updateAppSettings(patch))
   if(patch.historyDays)getWatchHistory()
   if(patch.sponsorBlock!==undefined)profileStore.setItem('tubeyoux_sponsorblock',patch.sponsorBlock)
   window.dispatchEvent(new Event('nx-settings'))
   if(patch.pipEnabled!==undefined)window.AndroidScreen?.setPipModeType?.(patch.pipEnabled?'video':'disabled')
   return flushWrites()
 }
 function clearCache(){
   profileStore.removeItem('tubeyoux_cached_shorts')
   profileStore.removeItem('nx.home')
   for(const cat of ['Explore',...CATEGORIES])profileStore.removeItem('nx.feed.'+cat)
   clearArtwork().catch(()=>{})
 }
 async function erase(remove){
   if(!confirm('Erase all local data and downloads for this profile?'))return
   await eraseMedia()
   clearCache()
   for(const k of [...Object.values(KEYS),'tubeyoux_search_history','tubeyoux_sponsorblock','tubeyoux_device_entropy','nx.music'])profileStore.removeItem(k)
   if(remove)localStorage.setItem('nx.profiles',JSON.stringify(profiles().slice(1).filter(p=>p.id!==active)))
   switchProfile(remove?'main':active)
 }
 function backup(){
   const data={format:'nextube-settings-1',settings:{...settings,sponsorBlock:profileStore.getItem('tubeyoux_sponsorblock')!=='false'}}
   if(native)return device.exportSettings({json:JSON.stringify(data)}).then(()=>say('Settings saved')).catch(e=>say(e.message))
   const a=document.createElement('a')
   a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}))
   a.download='NeXTube-settings.json'; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),30000)
 }

 function toggle(key,title,detail,invert=false){
   const checked=invert?!settings[key]:!!settings[key]
   return <button className="lib-row" role="switch" aria-checked={checked} aria-label={title}
     onClick={()=>save({[key]:!settings[key]})}>
     <span><strong>{title}</strong>{detail&&<small>{detail}</small>}</span>
     <i className="lib-switch"/>
   </button>
 }
 function pick(key,title,options,detail){
   return <label className="lib-row"><span><strong>{title}</strong>{detail&&<small>{detail}</small>}</span>
     <select aria-label={title} value={settings[key]} onChange={e=>save({[key]:key==='preferredSpeed'?Number(e.target.value):e.target.value})}>
       {Object.entries(options).map(([k,v])=><option value={k} key={k}>{v}</option>)}
     </select></label>
 }
 function rename(e){
   e.preventDefault()
   const next=label.trim()
   if(!next||profiles().some(p=>p.id!==active&&p.name.toLowerCase()===next.toLowerCase()))return say('Use a unique profile name')
   if(active==='main')localStorage.setItem('nx.mainName',next)
   else localStorage.setItem('nx.profiles',JSON.stringify(profiles().slice(1).map(p=>p.id===active?{...p,name:next}:p)))
   setLabel(next)
   say('Profile renamed')
 }
 const size=downloads.reduce((sum,d)=>sum+(Number(d.downloadedBytes)||0),0)
 const restore=async e=>{
   const file=e.target.files[0]
   e.target.value=''
   if(!file)return
   try{
     if(file.size>16384)throw Error('File too large')
     const patch=validateSettings(JSON.parse(await file.text()),DEFAULT_SETTINGS)
     if(!confirm('Replace settings for this profile?'))return
     await save(patch)
     say('Settings restored')
   }catch(err){say(err.message)}
 }
 async function exportChannels(format){
   const serialize=format==='csv'?sync.exportSubscriptionsAsCSV:sync.exportSubscriptionsAsJSON
   if(!native)return serialize()
   try{
     await device.exportSettings({json:serialize(true),format})
     say('Subscriptions saved')
   }catch(e){say(e.message)}
 }
 switch(page){
 case 'settings':{
   const results=sections.filter(([id,title,icon,hint])=>(title+' '+hint).toLowerCase().includes(query.trim().toLowerCase()))
   return <>
     <input type="search" placeholder="Search settings" value={query} onChange={e=>search(e.target.value)}/>
     {privateMode&&<p>Changes last until you exit incognito.</p>}
     {results.map(([id,title,icon,detail])=><Row key={id} {...{title,icon,detail}} onClick={()=>go(id)}/>)}
     {!results.length&&<p>No matching settings.</p>}
   </>
 }
 case 'profiles':return <>
   {profiles().map(p=><Row key={p.id} title={p.name} icon={p.id===active?Check:UserRound} value={p.id===active?'Current':null} disabled={p.id===active} onClick={()=>changeProfile(p.id).catch(e=>say(e.message))}/>)}
   <p>Profiles have separate libraries and settings. YouTube sign-in cookies are shared.</p>
   <h2>New profile</h2>
   <form className="create-list" onSubmit={e=>{e.preventDefault();change(()=>changeProfile(createProfile(name)))}}>
    <input placeholder="Profile name" maxLength={32} required value={name} onChange={e=>setName(e.target.value)}/><button className="primary">Create</button></form>
   <h2>Current profile label</h2>
   <form className="create-list" onSubmit={rename}><input aria-label="Current profile label" value={label} required maxLength={32} onChange={e=>setLabel(e.target.value)}/><button className="primary">Rename</button></form>
   {active!=='main'&&<Row title="Delete this profile" danger onClick={()=>change(()=>erase(true))}/>}
 </>
 case 'general':return <>
   {pick('density','Layout spacing',{compact:'Compact',normal:'Standard',roomy:'Roomy'})}
   {toggle('ambient','Ambient artwork','Use album colours in the music player.')}
   {pick('theme','Theme',{system:'System',light:'Light',dark:'Dark',amoled:'AMOLED'})}
   {pick('language','Content language',{en:'English',kn:'ಕನ್ನಡ',hi:'हिन्दी',te:'తెలుగు',ta:'தமிழ்'},'Preferred language for new YouTube results.')}
   <h2>Bottom navigation</h2>
   {toggle('hideMusic','Show Music tab',null,true)}
   {toggle('hideComments','Show comments',null,true)}
   {toggle('hideShorts','Show Shorts tab',null,true)}
   {toggle('hideSubscriptions','Show Subscriptions tab',null,true)}
 </>
 case 'playback':return <>
   {pick('fade','Local track transitions',{'0':'Gapless','2':'2s fade','4':'4s fade','6':'6s fade'},'Between queued files on this device.')}
   {toggle('bluetooth','Resume local music on Bluetooth reconnect','Only after a Bluetooth disconnection paused playback.')}
   {toggle('resume','Resume unfinished videos','Continue from your saved watch position.')}
   {pick('preferredSpeed','Default speed',Object.fromEntries([0.5,0.75,1,1.25,1.5,1.75,2].map(n=>[n,n+'×'])))}
   {pick('defaultQuality','Preferred quality',Object.fromEntries(['Auto','1080p','720p','480p','360p','240p','144p'].map(q=>[q,q])),'The video provider may override this.')}
   {toggle('autoPlayNext','Autoplay next video','Continue with related videos after the queue ends.')}
   {toggle('gestures','Swipe controls','Swipe vertically on the left for brightness or right for volume.')}
   {toggle('audioOnlyMode','Start in audio view','Hide the picture. Embedded videos may still use video data.')}
   <p>Speed, quality and audio view apply to the next video.</p>
 </>
 case 'background':return <>
   {toggle('backgroundAudio','Background audio','Keep playing when you leave NeXTube.')}
   {toggle('pipEnabled','Picture-in-picture','Float the video over other apps. Requires Android permission.')}
   {locked&&<p>App lock currently blocks picture-in-picture.</p>}
 </>
 case 'storage':return <>
   {pick('transferLimit','Concurrent downloads',{'1':'1','2':'2','3':'3'},'Additional downloads wait in the queue.')}
   {pick('downloadQuality','Download quality',{'Ask':'Ask every time','1080p FHD':'1080p','720p HD':'720p','480p SD':'480p','Audio Only':'Audio only'},'For supported streams.')}
   <h2>Device storage</h2>
   <Row title="Manage downloads" detail={downloads.length+' saved · '+(size/1048576).toFixed(1)+' MB recorded'} onClick={()=>go('downloads')}/>
 </>
 case 'privacy':return <>
   {native&&!privateMode&&<button className="lib-row" role="switch" aria-checked={locked} onClick={()=>device.toggle().then(v=>lock(v.enabled)).catch(e=>say(e.message))}><span><strong>App lock</strong><small>Android 11+ biometrics or device credentials. Disables PiP for all profiles.</small></span><i className="lib-switch"/></button>}
   {toggle('recordHistory','Save watch history','Applies to videos you open from now on.')}
   {pick('historyDays','Delete watch history after',{'0':'Never','7':'7 days','30':'30 days','90':'90 days'},'Older entries are removed when history is read.')}
   {muted().map(n=><Row key={n} title={n} value="Unhide" onClick={()=>{toggleMute(n);setSettings({...settings})}}/>)}
   <Row title="Manage watch history"  onClick={()=>go('history')}/>
   <Row title="Clear search history" onClick={()=>{if(confirm('Clear saved searches?')){secureSetSync(KEYS.SEARCH,[]);say('Search history cleared')}}}/>
   <Row title="Clear feed cache" detail="Keep your downloads and library." onClick={()=>{clearCache();say('Saved feeds cleared')}}/>
   <Row title="Reset recommendations" onClick={()=>{if(confirm('Reset learned viewing preferences?')){resetRecommendationProfile();say('Recommendations reset')}}}/>
   {!privateMode&&<Row title="Reset profile data" danger detail="Erase this profile’s library, downloads and preferences." onClick={()=>change(()=>erase(false))}/>}
 </>
 case 'notifications':return <>
   {toggle('subscriptionAlerts','Subscription inbox','Collect new uploads as you browse. Existing items stay available.')}
   {toggle('showBadge','Unread badge','Show the unread count on the bell.')}
   {native&&<Row title="Playback notifications" detail="Manage notification visibility and sound in Android." onClick={()=>device.notificationSettings().catch(e=>say(e.message))}/>}
 </>
 case 'advanced':return <>
   {toggle('dataSaver','Data saver','Reduce preloading and recommendation requests.')}
   {toggle('sponsorBlock','SponsorBlock','Skip community-marked segments on supported videos.')}
   {toggle('dislikeCounts','Show dislike estimates','Fetch estimates from Return YouTube Dislike for new videos.')}
 </>
 case 'backup':return <>
   <h2>Settings</h2>
   <Row title="Export settings" detail="Save this profile’s preferences as JSON." onClick={backup}/>
   <label className="lib-row"><span><strong>Restore settings</strong><small>Choose a NeXTube JSON backup.</small></span><ChevronRight size={17}/><input hidden type="file" accept=".json,application/json" onChange={restore}/></label>
   <h2>Library</h2>
   <Row title="Subscriptions" detail="Sync, import or export channels" onClick={()=>go('sync')}/>
   <p>Settings backups exclude downloads, history and sign-in data.</p>
 </>
 case 'sync':return <>
   <p>{sync.getSubscriptions().length} channels in this profile</p>
   <Row title="Sync from YouTube" disabled={sync.vaultProcessing} onClick={sync.handleVaultGoogleSync}/>
   <Row title="Import subscriptions" detail="Google Takeout CSV, JSON or text" disabled={sync.vaultProcessing} onClick={()=>sync.vaultFileInputRef.current.click()}/>
   <input hidden type="file" accept=".csv,.json,.txt" ref={sync.vaultFileInputRef} onChange={sync.handleVaultFileChange}/>
   <Row title="Export JSON" onClick={()=>exportChannels('json')}/>
   <Row title="Export CSV" onClick={()=>exportChannels('csv')}/>
 </>
 case 'about':return <>
   <h2>NeXTube {about.APP_VERSION}</h2>
   <Row title={about.checkingUpdate?'Checking…':'Check for updates'} disabled={about.checkingUpdate} onClick={about.handleCheckUpdate}/>
   {native&&<Row title="Verify update APK" detail="Compare the package, version and signer with this installation." onClick={()=>device.verify().then(()=>say('Newer APK with a matching signer')).catch(e=>say(e.message))}/>}
   <Row title="Telegram channel" onClick={()=>window.open(about.TELEGRAM_URL,'_system')}/>
   <Row title="GitHub project" onClick={()=>window.open(about.GITHUB_REPO_URL,'_system')}/>
 </>
 case 'help':return <>
   <h2>Music</h2><p>Open a video and tap Music beside its title. Tap Back to video to return without restarting.</p>
   <h2>Offline playback</h2><p>Tap Download on a supported video. Open You → Downloads to pause, retry or remove it.</p>
   <h2>Profiles</h2><p>Use the pencil to change your photo or display name. Switch profile changes the local library. Incognito does not hide activity from YouTube.</p>
   <Row title="Settings" onClick={()=>go('settings')}/>
 </>
 default:return null
 }
}
