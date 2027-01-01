import {Capacitor} from '@capacitor/core'
import React,{useState,useEffect} from 'react'
import {History,Search,Library,Shuffle,TrendingUp,ListPlus,FolderPlus,Play,ChevronLeft,X} from 'lucide-react'
import {getWatchHistory,getDownloads,getFavourites,channelLabel,KEYS} from '../services/storageService'
import {secureGetSync,secureSetSync} from '../services/secureStorage'
import {privateMode,uniqueVideos} from '../services/profiles'
import {searchYouTubeLive} from '../services/youtubeApi'
import {Artwork,Deck} from './Listening'

export default function MusicHome({onSearch,play,enqueue,playList,playerOpen}){
 const [browse,setBrowse]=useState(false)
 const [tracks,setTracks]=useState(null)
 const [genre,choose]=useState('Popular')
 const [tab,select]=useState('Listen')
 const [detail,view]=useState('')
 const [query,search]=useState('')
 const [attempt,retry]=useState(0)
 const [notice,say]=useState('')
 const [local,save]=useState(()=>secureGetSync(KEYS.TRACKS,[]))
 const recent=getWatchHistory().filter(v=>v.music)
 const saved=getDownloads().filter(v=>v.isAudioOnly&&v.status==='completed')
 const favourites=getFavourites().filter(v=>v.music||v.isAudioOnly)
 const library=uniqueVideos([...local,...saved,...recent,...favourites])
 useEffect(()=>{
   if(tab!=='Listen')return
   let active=true
   setTracks(null)
   searchYouTubeLive(genre+' music official audio',attempt>0).then(r=>{if(active)setTracks(r.videos)}).catch(()=>{if(active)setTracks([])})
   return ()=>{active=false}
 },[genre,attempt,tab])
 useEffect(()=>{
   if(playerOpen||(!detail&&tab==='Listen'&&!browse))return
   const back=e=>{e.preventDefault();if(detail)view('');else{select('Listen');search('');setBrowse(false)}}
   window.addEventListener('nx-music-back',back)
   return ()=>window.removeEventListener('nx-music-back',back)
 },[detail,playerOpen,tab,browse])
 function store(items){save(items);secureSetSync(KEYS.TRACKS,items)}
 async function add(){
   try{
    const {songs,count}=await Deck.pick()
    if(!songs)return
    store(uniqueVideos([...songs.map(({art,...v})=>({...v,thumbnail:art?Capacitor.convertFileSrc(art):'',channel:v.channel||'Unknown artist'})),...local]))
    select('Device');view('');search('')
    say(count>songs.length?'Some files could not be opened.':'')
   }catch{say('File selection requires the Android app.')}
 }
 const group=v=>tab==='Albums'?v.album:channelLabel(v)
 const matches=v=>[v.title,channelLabel(v),v.album].join(' ').toLowerCase().includes(query.trim().toLowerCase())
 const list=(title,items)=>items.length>0&&<section>
   <div className="music-section"><h2>{title}</h2>{items.length>1&&<button onClick={()=>playList(items.map(v=>({...v,music:true})))}><Play size={15}/>Play all</button>}</div>
   {items.map(v=><div className="track" key={v.id}>
    <button onClick={()=>play(v)}><Artwork video={v}/><span><strong>{v.title}</strong><small>{channelLabel(v)||'Local audio'}</small></span></button>
    <button aria-label={'Queue '+v.title} onClick={()=>enqueue({...v,music:true})}><ListPlus size={21}/></button>
    {tab==='Device'&&v.local&&<button aria-label={'Remove '+v.title+' from list'} onClick={()=>store(local.filter(t=>t.id!==v.id))}><X size={17}/></button>}
   </div>)}</section>
 const groups=[...new Set(library.filter(matches).map(group).filter(Boolean))]
 const items=(tab==='History'?recent:tab==='Device'?local:tab==='Favourites'?favourites:library.filter(v=>group(v)===detail)).filter(matches)
 const featured=uniqueVideos([...(tracks||[]),...recent,...favourites,...saved,...local]).slice(0,9)
 const move=t=>{select(t);view('');search('');say('');setBrowse(t!=='Listen')}
 const shufflePlay=()=>{
   const mix=[...featured]
   for(let i=mix.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[mix[i],mix[j]]=[mix[j],mix[i]]}
   playList(mix.map(v=>({...v,music:true})))
 }
 return <div className="music-home studio">
  <header className="music-heading"><h1>NeXTube <span>Music</span></h1>
   <button aria-label="Music history" onClick={()=>move('History')}><History/></button>
   <button aria-label="Trending music" onClick={()=>{move('Listen');choose('Trending');retry(n=>n+1)}}><TrendingUp/></button>
   <button aria-label="Search music" onClick={onSearch}><Search/></button>
   <button aria-label="Music library" aria-pressed={browse} onClick={()=>move(browse?'Listen':'Device')}><Library/></button>
  </header>
  {browse&&<div className="search-chips">{['Listen','Device','Artists','Albums','Favourites','History'].map(t=><button key={t} aria-pressed={tab===t} onClick={()=>move(t)}>{t}</button>)}</div>}
  {notice&&<p role="status">{notice}</p>}
  {tab==='Listen'?<>
    <div className="search-chips moods"><button aria-label="Shuffle featured tracks" disabled={!featured.length} onClick={shufflePlay}><Shuffle size={17}/></button>
     {['Feel good','Workout','Energize','Relax','Focus','Popular','Trending','Kannada','Hindi','English','Lo-fi','Instrumental'].map(g=><button key={g} aria-pressed={genre===g} onClick={()=>choose(g)}>{g}</button>)}
    </div>
    {featured.length?<Spotlight key={genre+featured[0].id} tracks={featured} play={play}/>:tracks===null?<div className="nx-skeleton spotlight-loading"/>:null}
    {recent.length>0&&<Shelf title="Recently played" caption="Pick up where you left off" items={recent} play={play}/>}
    {favourites.length>0&&<Shelf title="Favourites" caption="From your library" items={favourites} play={play}/>}
    {tracks?.length>0&&<Shelf title={genre+' picks'} caption="Discover music" items={tracks.length>9?tracks.slice(9):tracks} play={play}/>}
    {list('Downloaded audio',saved)}
    {!tracks?<p role="status">Loading music…</p>:tracks.length?list('Play next',tracks.slice(0,8)):<button onClick={()=>retry(n=>n+1)}>Reload music</button>}
    <button className="library-link" onClick={()=>move('Device')}><Library size={18}/> Browse your library</button>
  </>:<>
    {tab==='Device'&&!privateMode&&<button className="library-link" onClick={add}><FolderPlus size={19}/>Add files</button>}
    {detail&&<button onClick={()=>view('')}><ChevronLeft size={18}/> {tab}</button>}
    <input type="search" placeholder="Find a track, artist or album" value={query} onChange={e=>search(e.target.value)}/>
    {!detail&&['Artists','Albums'].includes(tab)?groups.length?groups.map(name=><div className="track" key={name}><button onClick={()=>{view(name);search('')}}><Artwork video={library.find(v=>group(v)===name)}/><span><strong>{name}</strong><small>{library.filter(v=>group(v)===name).length} tracks</small></span></button></div>):<p>No matching {tab.toLowerCase()}. Add music files with artist and album information.</p>:items.length?list(detail||tab,items):<p>{query?'No matching tracks.':tab==='History'?'Music you play will appear here.':tab==='Device'?'Add audio files from your device to listen offline.':'Tap the heart on a track to save it here.'}</p>}
  </>}
 </div>
}

function Spotlight({tracks,play}){
 const rail=React.useRef(null)
 const slides=tracks.length>2?[tracks.at(-1),...tracks.slice(0,-1)]:tracks
 React.useLayoutEffect(()=>{
   const node=rail.current
   const cards=Array.from(node.children)
   let active=cards.length>2?1:0
   let frame=0
   const paint=()=>{
     const middle=node.scrollLeft+node.clientWidth/2
     let nearest=Infinity
     for(const [i,card] of cards.entries()){
       const distance=Math.abs(card.offsetLeft+card.offsetWidth/2-middle)
       if(distance<nearest){nearest=distance;active=i}
       card.style.setProperty('--near',String(Math.max(0,1-distance/card.offsetWidth)))
     }
   }
   const sync=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(paint)}
   const center=()=>{
     const card=cards[active]
     node.scrollLeft=card.offsetLeft+(card.offsetWidth-node.clientWidth)/2
     paint()
   }
   center()
   const observer=new ResizeObserver(center)
   observer.observe(node)
   node.addEventListener('scroll',sync,{passive:true})
   return ()=>{observer.disconnect();node.removeEventListener('scroll',sync);cancelAnimationFrame(frame)}
 },[slides.length])
 return <div className="spotlight" role="region" aria-label="Featured tracks" ref={rail}>
   {slides.map(v=><button key={v.id} onClick={()=>play(v)}><Artwork video={v}/><span><b>{v.title}</b><small>{channelLabel(v)||'On this device'}</small></span></button>)}
 </div>
}
function Shelf({title,caption,items,play}){
 return <section className="collection">
   <header><Artwork video={items[0]} key={items[0].id}/><div><small>{caption}</small><h2>{title}</h2></div></header>
   <div className="sleeves">{items.slice(0,12).map(v=><button key={v.id} onClick={()=>play(v)}><Artwork video={v}/><b>{v.title}</b><small>{channelLabel(v)}</small></button>)}</div>
 </section>
}
