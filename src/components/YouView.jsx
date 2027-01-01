import {getFavourites} from '../services/storageService'
import {subscribeDownloads,removeVideoDownload,pauseTransfer,running,startVideoDownload,cancelVideoDownload} from '../services/offlineDownloadService'
import Preferences,{Row,sections,changeProfile} from './Preferences'
import {privateMode,active,profiles} from '../services/profiles'
import React,{useState,useRef} from 'react'
import {History,ListVideo,Download,Settings,Users,Trash2,ArrowLeft,Play,Shuffle,Pencil,Heart,Glasses,Plus,HelpCircle} from 'lucide-react'
import './library.css'
import { checkForAppUpdate, APP_VERSION, TELEGRAM_URL, GITHUB_REPO_URL } from '../services/updateService';
import { 
  getWatchHistory, 
  clearWatchHistory, 
  removeFromWatchHistory,
  getPlaylists, 
  createPlaylist,
  deletePlaylist,
  removeVideoFromPlaylist,
  getSubscriptions,

  getDownloads,


  getUserProfile,
  saveUserProfile,
  DEFAULT_AVATAR,
  DEFAULT_AVATAR_FALLBACK
} from '../services/storageService';
import { 
  importSubscriptionsFromFile, 
  exportSubscriptionsAsJSON, 
  exportSubscriptionsAsCSV,
  startGoogleWebSync
} from '../services/subscriptionsImportExport';
export default function YouView({ onSelectVideo, onPlayPlaylist,onNestedChange,playerOpen }) {
  const [filterText,setFilterText]=useState('');
  const [historyList, setHistoryList] = useState(getWatchHistory);
  const [playlists, setPlaylists] = useState(getPlaylists);
  const [items,setItems]=useState(getDownloads)
  const downloads=items.filter(d=>d.status==='completed')
  const transfers=items.filter(d=>d.status!=='completed')
  React.useEffect(()=>subscribeDownloads(setItems),[])
  React.useEffect(()=>{
    if(playerOpen)return
    setHistoryList(getWatchHistory())
    setPlaylists(getPlaylists())
  },[playerOpen])
  const favourites=getFavourites()
  const [profile, setProfile] = useState(getUserProfile);

  const [checkingUpdate, setCheckingUpdate] = useState(false);

  const handleCheckUpdate = async () => {
    if (checkingUpdate) return;
    setCheckingUpdate(true);
    try {
      const res = await checkForAppUpdate(true);
      if (res?.reason === "unavailable") throw new Error("Cannot verify latest release");
      if (res && res.hasUpdate) {
        window.dispatchEvent(new CustomEvent('nextube_show_update_modal', { detail: res }));
      } else {
        showToast(`NeXTube is up to date (v${APP_VERSION}) ✨`);
      }
    } catch {
      showToast('Could not check for updates. Try again later.');
    } finally {
      setCheckingUpdate(false);
    }
  };

  React.useEffect(() => {
    const handleUpdate = () => setProfile(getUserProfile());
    window.addEventListener('tubeyoux_profile_updated', handleUpdate);
    return () => window.removeEventListener('tubeyoux_profile_updated', handleUpdate);
  }, []);

  // Edit Profile form state
  const [editName, setEditName] = useState('');
  const [editHandle, setEditHandle] = useState('');
  const [editAvatar, setEditAvatar] = useState('');
  const [editBio, setEditBio] = useState('');

  const handleOpenEditProfile = () => {
    const cur = getUserProfile();
    setEditName(cur.name || 'You');
    setEditHandle(cur.handle || '@user');
    setEditAvatar(cur.avatar || DEFAULT_AVATAR);
    setEditBio(cur.bio || '');
    go('edit');
  };

  const handleSaveProfile = (e) => {
    if (e) e.preventDefault();
    let formattedHandle = editHandle.trim();
    if (formattedHandle && !formattedHandle.startsWith('@')) {
      formattedHandle = `@${formattedHandle}`;
    }
    const updated = saveUserProfile({
      name: editName.trim() || 'You',
      handle: formattedHandle || '@user',
      avatar: editAvatar.trim() || DEFAULT_AVATAR,
      bio: editBio.trim()
    });
    setProfile(updated);back();
    
    showToast('Profile updated');
  };

  const handleAvatarFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      if (!event.target?.result) return;
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          const size = Math.min(img.width, img.height);
          canvas.width = 200;
          canvas.height = 200;
          const ctx = canvas.getContext('2d');
          const sx = (img.width - size) / 2;
          const sy = (img.height - size) / 2;
          ctx.drawImage(img, sx, sy, size, size, 0, 0, 200, 200);
          const compressed = canvas.toDataURL('image/jpeg', 0.85);
          setEditAvatar(compressed);
        } catch {
          setEditAvatar(event.target.result);
        }
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  };

  // Nested library and preference pages share the same Back stack.
  const [stack,navigate]=useState([])
  const page=stack.at(-1)||'you'
  React.useLayoutEffect(()=>{
    onNestedChange(page!=='you')
    return ()=>onNestedChange(false)
  },[page,onNestedChange])
  const go=id=>{if(id==='history')setHistoryList(getWatchHistory());navigate(prev=>[...prev,id])}
  const back=()=>navigate(prev=>prev.slice(0,-1))
  const root=useRef(null)
  const previousDepth=useRef(0)
  React.useLayoutEffect(()=>{
    const distance=stack.length<previousDepth.current?-12:12
    previousDepth.current=stack.length
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)return
    const anim=root.current?.animate?.([{opacity:.4,translate:distance+'px 0'},{opacity:1,translate:'0 0'}],{duration:175,easing:'ease-out'})
    return ()=>anim?.cancel()
  },[stack])
  React.useLayoutEffect(()=>{
    const body=root.current?.closest('main')
    if(body)body.scrollTop=0
    if(!stack.length)return
    const close=e=>{
      if(e.type==='keydown' && e.key!=='Escape')return
      e.preventDefault()
      back()
    }
    const reset=()=>navigate([])
    window.addEventListener('nx-profile-root',reset)
    window.addEventListener('nx-profile-back',close)
    window.addEventListener('keydown',close)
    return ()=>{window.removeEventListener('nx-profile-root',reset);window.removeEventListener('nx-profile-back',close);window.removeEventListener('keydown',close)}
  },[stack])
  const [selectedPlaylist, setSelectedPlaylist] = useState(null);

  const [newPlaylistTitle, setNewPlaylistTitle] = useState('');
  const [toastMsg, setToastMsg] = useState(null);

  const [vaultProcessing, setVaultProcessing] = useState(false);
  const vaultFileInputRef = useRef(null);

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 2500);
  };

  const handleDeletePlaylist = (playlistId) => {
    const updated = deletePlaylist(playlistId);
    setPlaylists(updated);
    setSelectedPlaylist(null);back();
    showToast('Playlist deleted');
  };

  const handleRemoveVideoFromPlaylist = (playlistId, videoId) => {
    const updated = removeVideoFromPlaylist(playlistId, videoId);
    setPlaylists(updated);
    if (selectedPlaylist && selectedPlaylist.id === playlistId) {
      const match = updated.find(p => p.id === playlistId);
      setSelectedPlaylist(match || null);
    }
    showToast('Removed from playlist');
  };

  const handlePlayAllInPlaylist = (pl, shuffle = false) => {
    const vids = pl.videos || [];
    if (vids.length === 0) {
      showToast('Playlist is empty');
      return;
    }
    let list = [...vids];
    if (shuffle) {
      for(let i=list.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1)); [list[i],list[j]]=[list[j],list[i]]}
    }
    onPlayPlaylist(list);
    
    showToast(`Playing "${pl.title}"`);
  };

  const handleVaultFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setVaultProcessing(true);
    try {
      const res = await importSubscriptionsFromFile(file);
      showToast(`Imported ${res.addedCount} new channels! (Total: ${res.totalCount})`);
      
    } catch (err) {
      showToast(err.message || 'Failed to parse file');
    } finally {
      setVaultProcessing(false);
      if (vaultFileInputRef.current) vaultFileInputRef.current.value = '';
    }
  };

  const handleVaultGoogleSync = () => {
    setVaultProcessing(true);
    showToast('Connecting to account...');
    startGoogleWebSync((res) => {
      setVaultProcessing(false);
      if (res.cancelled) {
        showToast('Sync cancelled');
        return;
      }
      if (res.isWebFallback) {
        window.open(res.takeoutUrl, '_blank');
        showToast('Opened Google Takeout in browser');
        return;
      }
      if (res.success) {
        showToast(`Imported ${res.addedCount} new channels! (Total: ${res.totalCount})`);
        
      } else {
        showToast(res.error || 'Failed to sync subscriptions');
      }
    });
  };

  const handleSelectHistoryVideo = (hist) => {
    const fullVideo = {
      id: hist.id,
      title: hist.title,
      thumbnail: hist.thumbnail,
      duration: hist.duration,
      channel: { name: hist.channel, avatar: hist.channelAvatar || hist.thumbnail },
      music:hist.music,local:hist.local,album:hist.album,videoUrl:hist.videoUrl
    };
    onSelectVideo(fullVideo);
  };

  const handleClearHistory = () => {
    clearWatchHistory();
    setHistoryList([]);
    showToast('Watch history cleared');
  };

  const handleRemoveHistoryItem = (id, e) => {
    e.stopPropagation();
    const updated = removeFromWatchHistory(id);
    setHistoryList(updated);
  };

  const handleCreatePlaylist = () => {
    if (!newPlaylistTitle.trim()) return;
    const updated = createPlaylist(newPlaylistTitle);
    if (updated) setPlaylists(updated);
    setNewPlaylistTitle('');
    showToast('Playlist created!');
  };


  const titles={profiles:'Switch profile',edit:'Edit profile',history:'Watch history',playlists:'Playlists',playlist:selectedPlaylist?.title,downloads:'Downloads',likes:'Liked videos',settings:'Settings',sync:'Subscriptions',help:'Help',...Object.fromEntries(sections.map(([id,name])=>[id,name]))}
  const list=page==='history'?historyList.filter(h=>[h.title,h.channel].join(' ').toLowerCase().includes(filterText.trim().toLowerCase())):
    page==='downloads'?downloads:page==='likes'?favourites:selectedPlaylist?.videos||[]
  const play=(item,index)=>{
    if(page==='history')handleSelectHistoryVideo(item)
    else if(page==='downloads')onSelectVideo(item)
    else onPlayPlaylist(list,index)
  }
  const remove=(item,e)=>{
    if(page==='history')handleRemoveHistoryItem(item.id,e)
    if(page==='downloads' && confirm('Remove this download from your device?'))removeVideoDownload(item.id)
    if(page==='playlist')handleRemoveVideoFromPlaylist(selectedPlaylist.id,item.id)
  }
  const togglePrivate=()=>changeProfile(active,!privateMode).catch(e=>showToast(e.message))
  const sync={handleVaultGoogleSync,handleVaultFileChange,vaultProcessing,vaultFileInputRef,exportSubscriptionsAsJSON,exportSubscriptionsAsCSV,getSubscriptions}
  const about={handleCheckUpdate,checkingUpdate,APP_VERSION,TELEGRAM_URL,GITHUB_REPO_URL}
  return <section className="library" ref={root}>
    {toastMsg && <div role="status" className="yt-clean-toast">{toastMsg}</div>}
    {page!=='you' && <header className="library-bar">
      <button aria-label="Back" onClick={back}><ArrowLeft/></button>
      <h1>{titles[page]}</h1>
    </header>}
    {page==='you' && <>
      <header className="identity">
        <img src={profile.avatar||DEFAULT_AVATAR} alt="" onError={e=>{e.currentTarget.src=DEFAULT_AVATAR_FALLBACK}}/>
        <div><h1>{privateMode?'Incognito':profile.name}</h1><span>{privateMode?'Temporary local session':profile.handle}</span></div>
        {!privateMode && <button aria-label="Edit profile" onClick={handleOpenEditProfile}><Pencil size={19}/></button>}
      </header>
      {!privateMode && <Row icon={Users} title="Switch profile" value={profiles().find(p=>p.id===active)?.name} onClick={()=>go('profiles')}/>}
      <Row icon={Glasses} title={privateMode?'Exit incognito':'Go incognito'} onClick={togglePrivate}/>
      <h2>Library</h2>
      <Row icon={History} title="Watch history" value={historyList.length} onClick={()=>go('history')}/>
      <Row icon={ListVideo} title="Playlists" value={playlists.length} onClick={()=>go('playlists')}/>
      <Row icon={Download} title="Downloads" value={transfers.length?transfers.length+' active or pending':downloads.length} onClick={()=>go('downloads')}/>
      <Row icon={Heart} title="Liked videos" value={favourites.length} onClick={()=>go('likes')}/>
      <hr/>
      <Row icon={Settings} title="Settings" onClick={()=>go('settings')}/>
      <Row icon={HelpCircle} title="Help" onClick={()=>go('help')}/>
    </>}
    {page==='edit' && <form className="edit-profile" onSubmit={handleSaveProfile}>
      <label className="photo"><img src={editAvatar||DEFAULT_AVATAR} alt=""/>Change photo<input type="file" hidden accept="image/*" onChange={handleAvatarFile}/></label>
      <button type="button" onClick={()=>setEditAvatar(DEFAULT_AVATAR)}>Remove photo</button>
      <label>Name<input required maxLength={60} value={editName} onChange={e=>setEditName(e.target.value)}/></label>
      <label>Handle<input maxLength={40} value={editHandle} onChange={e=>setEditHandle(e.target.value)}/></label>
      <label>Bio<textarea rows={3} maxLength={300} value={editBio} onChange={e=>setEditBio(e.target.value)}/></label>
      <button className="primary">Save changes</button>
    </form>}
    {page==='playlists' && <>
      <form className="create-list" onSubmit={e=>{e.preventDefault();handleCreatePlaylist()}}>
        <input aria-label="Playlist name" placeholder="New playlist name" required maxLength={80} value={newPlaylistTitle} onChange={e=>setNewPlaylistTitle(e.target.value)}/>
        <button className="primary"><Plus size={17}/> Create</button>
      </form>
      {playlists.map(pl=><Row key={pl.id} icon={ListVideo} title={pl.title} value={pl.count} onClick={()=>{setSelectedPlaylist(pl);go('playlist')}}/>)}
      {!playlists.length && <p>Create a playlist, then use Save on any video to add it.</p>}
    </>}
    {page==='history' && <>
      <input type="search" placeholder="Search watch history" value={filterText} onChange={e=>setFilterText(e.target.value)}/>
      {!!historyList.length && <button className="text-action" onClick={()=>confirm('Clear watch history for this profile?')&&handleClearHistory()}>Clear history</button>}
    </>}
    {page==='downloads' && <>
      <p>{downloads.length} saved · {(downloads.reduce((n,d)=>n+(d.downloadedBytes||0),0)/1048576).toFixed(1)} MB</p>
      {transfers.map(d=><div className="transfer" key={d.id}><strong>{d.title}</strong>
        <small style={{display:'block',marginTop:6}}>{d.quality} · {((d.downloadedBytes||0)/1048576).toFixed(1)} MB {d.totalBytes>0&&'of '+(d.totalBytes/1048576).toFixed(1)+' MB'} {running(d.id)&&d.status==='downloading'&&d.speed} {running(d.id)&&d.status==='downloading'&&d.eta>0&&' · '+Math.floor(d.eta/60)+'m '+d.eta%60+'s left'}</small>
        <progress value={running(d.id)?d.progress??undefined:0} max="100"/><span>{!running(d.id)?d.errorMsg||'Interrupted':d.status==='queued'?'Queued':d.status==='saving'?'Saving…':d.status==='paused'?'Paused':d.progress==null?d.fileSize:d.progress+'%'}</span>
        <button hidden={running(d.id)&&['queued','saving'].includes(d.status)} onClick={()=>running(d.id)?pauseTransfer(d.id,d.status!=='paused'):startVideoDownload(d,d.quality)}>{running(d.id)?d.status==='paused'?'Resume':'Pause':d.partial?'Resume':'Retry'}</button>
        {!running(d.id)&&d.isAudioOnly&&d.errorMsg?.includes('403')&&<button onClick={()=>startVideoDownload({...d,partial:undefined},'360p Data Saver')}>Try video with audio</button>}
        <button onClick={()=>cancelVideoDownload(d.id)}>Cancel</button></div>)}
      {!!downloads.length && <h2>On this device</h2>}
    </>}
    {['playlist','likes'].includes(page) && <div className="library-tools">
      {!!list.length && <><button onClick={()=>onPlayPlaylist(list)}><Play size={16}/>Play all</button><button onClick={()=>handlePlayAllInPlaylist({videos:list,title:titles[page]},true)}><Shuffle size={16}/>Shuffle</button></>}
      {page==='playlist' && <button aria-label="Delete playlist" onClick={()=>confirm('Delete this playlist?')&&handleDeletePlaylist(selectedPlaylist.id)}><Trash2 size={18}/></button>}
    </div>}
    {['playlist','downloads','likes','history'].includes(page) && <>
      {!list.length && !(page==='downloads'&&transfers.length) && <p>{page==='history'&&filterText?'No matches.':{history:'Videos you watch will appear here.',likes:'Like a video to find it here.',downloads:privateMode?'Exit incognito to download videos.':'Use Download on a video to save it here.',playlist:'Use Save on a video to add it here.'}[page]}</p>}
      {list.map((item,i)=><div className="saved" key={item.id}>
        <button onClick={()=>play(item,i)}><img loading="lazy" src={item.thumbnail} alt=""/><span><strong>{item.title}</strong>
        <small>{item.channel?.name || (typeof item.channel==='string'?item.channel:'')}{page==='downloads'?' · '+item.quality:''}</small></span></button>
        {page!=='likes' && <button aria-label={'Remove '+item.title} onClick={e=>remove(item,e)}><Trash2 size={17}/></button>}
      </div>)}
    </>}
    <Preferences page={page} go={go} sync={sync} about={about} downloads={downloads} say={showToast}/>
  </section>
}
