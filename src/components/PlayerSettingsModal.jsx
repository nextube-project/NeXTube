import React, { useState } from 'react';
import { 
  X, 
  Gauge, 
  Sliders, 
  Check, 
  ChevronRight, 
  ArrowLeft, 
  Repeat, 
  Headphones, 
  Moon, 
  ShieldCheck, 
  PictureInPicture 
} from 'lucide-react';

export default function PlayerSettingsModal({ 
  speed,
  currentSpeed = speed || 1.0, 
  onSelectSpeed, 
  quality,
  currentQuality = quality || 'Auto', 
  onSelectQuality,
  isLooping,
  onToggleLoop,
  isAudioOnly,
  onToggleAudioOnly,
  isSponsorBlockEnabled = true,
  onToggleSponsorBlock,
  sleepTimerType = 'off',
  sleepTimerRemaining = null,
  onSelectSleepTimer,
  onEnterPip,
  audioTrack,onDetails, initialPage, onClose 
}) {

  const [page,setPage]=useState(initialPage)
  const back=()=>page==='main'||page===initialPage?onClose():setPage('main')
  React.useEffect(()=>{
    const close=e=>{
      if(e.type==='keydown' && e.key!=='Escape')return
      e.preventDefault()
      back()
    }
    window.addEventListener('nx-controls-back',close)
    window.addEventListener('keydown',close)
    return ()=>{
      window.removeEventListener('nx-controls-back',close)
      window.removeEventListener('keydown',close)
    }
  })
  const titles={main:'Playback',quality:'Video quality',speed:'Playback speed',timer:'Sleep timer'}
  const row=(Icon,label,value,action)=>(
    <button className="pc-row" onClick={action}><Icon size={20}/>{label}<small>{value}</small><ChevronRight size={17}/></button>
  )
  const toggle=(Icon,label,value,action)=>(
    <button className="pc-row" role="switch" aria-checked={value} onClick={action}><Icon size={20}/>{label}<i/></button>
  )
  const option=(label,detail,selected,action)=>(
    <button key={label} className="pc-row" aria-pressed={selected} onClick={()=>{action();back()}}>
      {label}<small>{detail}</small>{selected && <Check size={19}/>}
    </button>
  )
  const adjust=n=>onSelectSpeed(Math.max(.25,Math.min(8,Math.round(n*20)/20)))
  return <div className="pc-mask" onClick={e=>{e.stopPropagation();onClose()}} onTouchStart={e=>e.stopPropagation()} onTouchEnd={e=>e.stopPropagation()}>
    <section role="dialog" aria-modal="true" aria-label={titles[page]} onClick={e=>e.stopPropagation()}>
      <header>{page!==initialPage && <button aria-label="Back" onClick={back}><ArrowLeft size={20}/></button>}
        {titles[page]}<button aria-label="Close settings" onClick={onClose}><X size={20}/></button></header>
      <div key={page} className="pc-scroll">
        {page==='main' && <>
          {!audioTrack&&row(Sliders,titles.quality,currentQuality,()=>setPage('quality'))}
          {row(Gauge,titles.speed,currentSpeed+'×',()=>setPage('speed'))}
          {row(Moon,titles.timer,sleepTimerRemaining||'Off',()=>setPage('timer'))}
          <hr/>
          {toggle(Repeat,audioTrack?'Repeat track':'Repeat video',isLooping,onToggleLoop)}
          {!audioTrack&&toggle(Headphones,'Audio only',isAudioOnly,onToggleAudioOnly)}
          {!audioTrack&&toggle(ShieldCheck,'Skip sponsored segments',isSponsorBlockEnabled,onToggleSponsorBlock)}
          {row(Sliders,'Playback details','',()=>{onClose();onDetails()})}
          {!audioTrack&&row(PictureInPicture,'Picture-in-picture','',()=>{onClose();onEnterPip()})}
        </>}
        {page==='quality' && <>
          <p>The video source may adjust your selection.</p>
          {['Auto','1080p','720p','480p','360p','240p','144p'].map((v,i)=>option(v,['Adapts to connection','Full HD','HD','Standard','Lower data','','Least data'][i],v===currentQuality,()=>onSelectQuality(v)))}
        </>}
        {page==='timer' && ['off','10','15','30','45','60','end_of_video'].map(v=>option(v==='off'?'Off':v==='end_of_video'?'End of video':v+' minutes','',String(sleepTimerType)===v,()=>onSelectSleepTimer(v)))}
        {page==='speed' && <>
          <div className="pc-step"><button aria-label="Slower" onClick={()=>adjust(currentSpeed-.05)}>−</button>
            {currentSpeed}×<button aria-label="Faster" onClick={()=>adjust(currentSpeed+.05)}>+</button></div>
          <input aria-label="Playback speed" type="range" min=".25" max="8" step=".05" value={currentSpeed} onChange={e=>adjust(+e.target.value)}/>
          <div className="pc-speeds">{[.25,.5,.75,1,1.25,1.5,1.75,2,2.5,3,4,8].map(v=><button key={v} aria-pressed={v===currentSpeed} onClick={()=>adjust(v)}>{v===1?'Normal':v+'×'}</button>)}</div>
          <button className="pc-done" onClick={back}>Done</button>
        </>}
      </div>
    </section>
  </div>
}
