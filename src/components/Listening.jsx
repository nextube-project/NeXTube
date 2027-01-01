import React,{useState,useRef,useEffect} from 'react'
import {registerPlugin} from '@capacitor/core'
import {Heart,Play,Pause,Shuffle,Repeat1,SkipBack,SkipForward,ChevronDown,X,AudioLines,Disc3,ListMusic,ListPlus,Mic2,Settings2} from 'lucide-react'
import {getAppSettings,updateAppSettings,KEYS,channelLabel} from '../services/storageService'
import {secureGetSync,secureSetSync} from '../services/secureStorage'
import {parseLrc,lineAt} from '../services/lyrics'
import './listening.css'

export const Deck=registerPlugin('LocalDeck')
export function Artwork({video}){
  const [bad,setBad]=useState(false)
  const hue=[...video.id].reduce((n,c)=>(n*31+c.charCodeAt(0))%360,0)
  return video.thumbnail&&!bad?<img className="cover" alt="" src={video.thumbnail} onError={()=>setBad(true)}/>:
    <div className="cover vinyl" style={{'--tone':hue}}><Disc3 size="58%" strokeWidth={1}/></div>
}
function TimedText({id,currentTime,seek}){
  const [lines,set]=useState(()=>secureGetSync(KEYS.LYRICS,{})[id]||[])
  const [message,say]=useState('')
  const row=lineAt(lines,currentTime)
  const box=useRef(null)
  useEffect(()=>{
    const node=box.current?.children[row]
    if(node)box.current.scrollTo({top:node.offsetTop-(box.current.clientHeight-node.clientHeight)/2,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
  },[row,lines])
  async function load(e){
    const file=e.target.files[0]
    if(!file)return
    e.target.value=''
    try{
      if(file.size>120000)throw Error('Choose an LRC file under 120 KB.')
      const parsed=parseLrc(await file.text())
      if(!parsed.length)throw Error('No timestamped lines found.')
      const all={...secureGetSync(KEYS.LYRICS,{}),[id]:parsed}
      if(JSON.stringify(all).length>600000)throw Error('Lyrics storage full. Remove another file first.')
      secureSetSync(KEYS.LYRICS,all);set(parsed);say('')
    }catch(err){say(err.message)}
  }
  return <div className="timed">
    <div ref={box}>{lines.length?lines.map((l,i)=><button key={i} aria-current={i===row} onClick={()=>seek(l.at)}>{l.text}</button>):<p>Choose a synced lyrics file for this track. Tap a line to jump to it.</p>}</div>
    {message&&<small role="alert">{message}</small>}
    <label>Import .lrc<input type="file" hidden onChange={load}/></label>
    {!!lines.length&&<button onClick={()=>{const all={...secureGetSync(KEYS.LYRICS,{})};delete all[id];secureSetSync(KEYS.LYRICS,all);set([])}}>Remove</button>}
  </div>
}
export function MiniMusic({video,isPlaying,togglePlay,progressPct,expand,close,next,restart}){
  const drag=useRef(null)
  const suppress=useRef(false)
  const finish=e=>{
    const node=e.currentTarget
    node.style.removeProperty('translate')
    if(!drag.current)return
    const dx=e.clientX-drag.current.x,dy=e.clientY-drag.current.y
    drag.current=null
    suppress.current=Math.abs(dx)>12||Math.abs(dy)>12
    if(Math.abs(dy)>Math.abs(dx)){if(dy< -36)expand();return}
    if(dx< -45&&next)next()
    if(dx>45)restart()
  }
  return <div className="dock-content">
    <button className="dock-open" aria-label="Expand music player"
      onPointerDown={e=>{suppress.current=false;drag.current={x:e.clientX,y:e.clientY};e.currentTarget.setPointerCapture(e.pointerId)}}
      onPointerMove={e=>{if(drag.current)e.currentTarget.style.translate=Math.max(-28,Math.min(28,(e.clientX-drag.current.x)*.4))+'px'}}
      onPointerCancel={e=>{drag.current=null;e.currentTarget.style.removeProperty('translate')}}
      onPointerUp={finish} onClick={e=>{if(!e.detail||!suppress.current)expand()}}>
      <span className="disc-ring" style={{'--progress':progressPct+'%'}}><Artwork key={video.id} video={video}/></span>
      <span key={video.id}><b>{video.title}</b><small>{channelLabel(video)}</small></span>
    </button>
    <button onClick={restart} aria-label="Restart track"><SkipBack size={17}/></button>
    <button className="dock-play" onClick={togglePlay} aria-label={isPlaying?'Pause':'Play'}>{isPlaying?<Pause fill="currentColor"/>:<Play fill="currentColor"/>}</button>
    <button disabled={!next} onClick={next} aria-label="Next"><SkipForward size={17}/></button>
    <button onClick={close} aria-label="Close player"><X size={17}/></button>
  </div>
}
export function NowPlaying({video,currentTime,duration,formatTime,scrubber,isPlaying,togglePlay,shuffle,setShuffle,isLooping,setIsLooping,isLiked,toggleLike,queue,failed,fade,setFade,sound,setSound,eqFailed,minimize,close,back,restart,retry,seek,loading,next,settings,playlist,openQueue,equalizer}){
  const [panel,set]=useState('art')
  const start=useRef(null)
  const toggle=p=>set(panel===p?'art':p)
  useEffect(()=>{
    if(panel==='art')return
    const cancel=e=>{if(!e.defaultPrevented){e.preventDefault();set('art')}}
    window.addEventListener('nx-controls-back',cancel)
    return ()=>window.removeEventListener('nx-controls-back',cancel)
  },[panel])
  return <section className="nx-music listening">
    {getAppSettings().ambient&&video.thumbnail&&<img className="ambient" onError={e=>e.currentTarget.hidden=true} key={video.id} src={video.thumbnail} alt=""/>}
    <header><button aria-label="Minimize" onClick={minimize}><ChevronDown/></button>
      <button disabled={!!video.isAudioOnly} onClick={back}>{video.local?'On this device':video.isAudioOnly?'Audio':'Back to video'}</button>
      <button aria-label="Close player" onClick={close}><X size={21}/></button></header>
    <div className="art-stage" onTouchStart={e=>{if(panel==='art')start.current=e.touches[0].clientY}}
      onTouchEnd={e=>{if(start.current==null)return;const dy=e.changedTouches[0].clientY-start.current;start.current=null;if(dy< -65)openQueue();if(dy>65)minimize()}}>
      {panel==='lyrics'?<TimedText key={video.id} {...{id:video.id,currentTime,seek}}/>:panel==='sound'?
      <div className="tone-controls"><h3>Sound</h3>
        {['low','mid','high'].map((k,i)=><label key={k}>{['Bass','Mid','Treble'][i]}<input type="range" min="-10" max="10" value={sound[k]} onChange={e=>setSound({...sound,[k]:+e.target.value})}/>{sound[k]} dB</label>)}
        {eqFailed&&<small>Equalizer unavailable on this device.</small>}
        <label>Crossfade<select value={fade} onChange={e=>{setFade(e.target.value);updateAppSettings({fade:e.target.value})}}>
          {['0','2','4','6'].map(n=><option key={n} value={n}>{n==='0'?'Gapless':n+' seconds'}</option>)}</select></label>
        <button onClick={()=>setSound({low:0,mid:0,high:0})}>Reset levels</button>
      </div>:<Artwork video={video} key={video.id}/>}
    </div>
    <div className="track-info"><div><strong>{video.title}</strong><small>{channelLabel(video)||'Local audio'}</small></div>
      <button aria-label="Favourite" aria-pressed={isLiked} onClick={toggleLike}><Heart fill={isLiked?'currentColor':'none'}/></button></div>
    {failed?<button onClick={retry}>{video.local?'Check file access · Retry':'Playback interrupted · Retry'}</button>:loading?<small role="status">Loading audio…</small>:null}
    <div className="music-scrub"><input type="range" aria-label="Track position" {...scrubber} style={{'--played':Math.min(100,currentTime*100/(duration||1))+'%'}}/>
      <div><span>{formatTime(currentTime)}</span><span>{formatTime(duration)}</span></div></div>
    <div className="nx-row transport">
      <button aria-label="Shuffle" aria-pressed={shuffle} onClick={()=>setShuffle(v=>!v)}><Shuffle/></button>
      <button aria-label="Restart" onClick={restart}><SkipBack fill="currentColor"/></button>
      <button className="nx-main" aria-label={isPlaying?'Pause':'Play'} onClick={togglePlay}>{isPlaying?<Pause fill="currentColor"/>:<Play fill="currentColor"/>}</button>
      <button aria-label="Next" disabled={!next} onClick={next}><SkipForward fill="currentColor"/></button>
      <button aria-label="Repeat" aria-pressed={isLooping} onClick={()=>setIsLooping(v=>!v)}><Repeat1/></button>
    </div>
    <div className="nx-row tools">
      <button aria-pressed={panel==='lyrics'} onClick={()=>toggle('lyrics')}><Mic2/>Lyrics</button>
      <button onClick={playlist}><ListPlus/>Playlist</button>
      <button onClick={openQueue}><ListMusic/>Queue ({queue.length})</button>
      <button aria-pressed={panel==='sound'} onClick={()=>video.local?toggle('sound'):equalizer()}><AudioLines/>Sound</button>
      <button onClick={settings} aria-label="Speed & timer"><Settings2/>Settings</button>
    </div>
    {queue[0]&&<button className="up-next" onClick={openQueue}>Up next · {queue[0].title}</button>}
  </section>
}
