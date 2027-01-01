import React, { useState, useEffect } from 'react';
import {ChevronLeft, ChevronRight} from 'lucide-react'
import {uniqueVideos} from '../services/profiles'
import { fetchLiveShorts, getCachedShorts } from '../services/youtubeApi';

function isClickSuppressed() {
  return Boolean(window.__lastPipClosedTime && Date.now() - window.__lastPipClosedTime < 600);
}

export default function ShortsShelf({ onSelectShort, refreshTrigger }) {
  const [shelfShorts, setShelfShorts] = useState(()=>uniqueVideos(getCachedShorts()).slice(0,10));
  const rail=React.useRef(null)
  const [limits,setLimits]=useState({start:true,end:false})
  function measure(){
    const node=rail.current
    if(node)setLimits({start:node.scrollLeft<2,end:node.scrollLeft+node.clientWidth>=node.scrollWidth-2})
  }
  useEffect(()=>{
    if(!rail.current)return
    const observer=new ResizeObserver(measure)
    observer.observe(rail.current)
    return ()=>observer.disconnect()
  },[shelfShorts])
  function step(direction){
    const node=rail.current
    node.scrollBy({left:direction*(node.firstElementChild.offsetWidth+10),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
  }

  useEffect(() => {
    let isMounted = true;
    const force = Boolean(refreshTrigger && refreshTrigger > 0);
    fetchLiveShorts(force).then((live) => {
      if (isMounted && live && live.length > 0) {
        setShelfShorts(uniqueVideos(live).slice(0,10));
      }
    }).catch(() => {});
    return () => { isMounted = false; };
  }, [refreshTrigger]);

  if (shelfShorts.length === 0) {
    return null;
  }

  const handleCardClick = (short, e) => {
    if (isClickSuppressed()) {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      return;
    }
    onSelectShort(short);
  };

  return (
    <div className="shorts-shelf">
      <div className="shorts-shelf-header">
        <div className="shorts-shelf-title">
          <svg className="shorts-icon-svg" width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
            <path d="M17.77 10.32L16.27 9.42L17.77 8.52C19.72 7.35 20.37 4.85 19.2 2.9C18.03 0.95 15.53 0.3 13.58 1.47L5.58 6.27C4.19 7.1 3.32 8.6 3.25 10.22C3.18 11.84 3.92 13.4 5.23 14.33L6.73 15.23L5.23 16.13C3.28 17.3 2.63 19.8 3.8 21.75C4.97 23.7 7.47 24.35 9.42 23.18L17.42 18.38C18.81 17.55 19.68 16.05 19.75 14.43C19.82 12.81 19.08 11.25 17.77 10.32ZM10 15V9L15 12L10 15Z" />
          </svg>
          <span>Shorts</span>
        </div>
        <div className="shelf-steps">
          <button disabled={limits.start} aria-label="Previous Shorts" onClick={()=>step(-1)}><ChevronLeft size={20}/></button>
          <button disabled={limits.end} aria-label="More Shorts" onClick={()=>step(1)}><ChevronRight size={20}/></button>
        </div>
      </div>
      <div className="shorts-grid-scroll" aria-label="Shorts" ref={rail} onScroll={measure}>
        {shelfShorts.map((short) => (
          <button type="button"
            key={short.id} 
            className="short-shelf-card"
            onClick={(e) => handleCardClick(short, e)}
          >
            <img 
              src={short.thumbnail} 
              alt="" 
              className="short-shelf-thumb" 
              loading="lazy" 
            />
            <span className="short-shelf-info">
              <span className="short-shelf-card-title">{short.title}</span>
              {short.views && <span className="short-shelf-views">{short.views}</span>}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
