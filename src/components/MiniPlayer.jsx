import React, { useState, useRef, useEffect } from 'react';
import { Play, Pause, X } from 'lucide-react';

export default function MiniPlayer({ video, isPlaying, initialTime = 0, onTogglePlay, onExpand, onClose }) {
  // Position state (default: bottom-right corner)
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isMiniLoading, setIsMiniLoading] = useState(true);
  const [internalPlaying, setInternalPlaying] = useState(isPlaying);
  const [currentPlayTime, setCurrentPlayTime] = useState(initialTime || 0);
  
  const iframeRef = useRef(null);
  const videoRef = useRef(null);
  const isDraggingRef = useRef(false);
  const dragStartPosRef = useRef({ x: 0, y: 0 });
  const elementStartPosRef = useRef({ x: 0, y: 0 });
  const hasMovedRef = useRef(false);
  const lastToggleTimeRef = useRef(0);

  useEffect(() => {
    queueMicrotask(() => {
      setInternalPlaying(isPlaying);
    });
  }, [isPlaying]);

  useEffect(() => {
    queueMicrotask(() => {
      setIsMiniLoading(true);
      setCurrentPlayTime(initialTime || 0);
    });
    const t = setTimeout(() => setIsMiniLoading(false), 1600);
    return () => clearTimeout(t);
  }, [video?.id, initialTime]);

  // Synchronize playback progress timer
  useEffect(() => {
    let interval = null;
    if (internalPlaying) {
      interval = setInterval(() => {
        setCurrentPlayTime(prev => prev + 1);
      }, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [internalPlaying]);

  // Listen for YouTube iframe time updates
  useEffect(() => {
    const handleMsg = (e) => {
      try {
        const d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
        if (d?.event === 'infoDelivery' && d?.info?.currentTime) {
          setCurrentPlayTime(Math.floor(d.info.currentTime));
        }
      } catch {}
    };
    window.addEventListener('message', handleMsg);
    return () => window.removeEventListener('message', handleMsg);
  }, []);

  if (!video) return null;

  // Handle Play/Pause Toggle with PostMessage to YouTube iframe
  const handleTogglePlay = (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    const now = Date.now();
    if (now - lastToggleTimeRef.current < 300) return;
    lastToggleTimeRef.current = now;

    const nextState = !internalPlaying;
    setInternalPlaying(nextState);
    if (onTogglePlay) {
      onTogglePlay(nextState);
    }

    // Control native HTML5 video
    if (videoRef.current) {
      if (nextState) {
        videoRef.current.play().catch(() => {});
      } else {
        videoRef.current.pause();
      }
    }

    // Control YouTube iframe embed
    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage(JSON.stringify({
        event: 'command',
        func: nextState ? 'playVideo' : 'pauseVideo',
        args: []
      }), '*');
    }
  };

  // Touch Drag Handling for physical mobile phone screen
  const handleTouchStart = (e) => {
    const touch = e.touches[0];
    isDraggingRef.current = true;
    hasMovedRef.current = false;
    dragStartPosRef.current = { x: touch.clientX, y: touch.clientY };
    elementStartPosRef.current = { ...position };
  };

  const handleTouchMove = (e) => {
    if (!isDraggingRef.current) return;
    const touch = e.touches[0];
    const dx = touch.clientX - dragStartPosRef.current.x;
    const dy = touch.clientY - dragStartPosRef.current.y;

    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
      hasMovedRef.current = true;
    }

    setPosition({
      x: elementStartPosRef.current.x + dx,
      y: elementStartPosRef.current.y + dy
    });
  };

  const handleTouchEnd = () => {
    isDraggingRef.current = false;
  };

  // Mouse Drag Handling for testing
  const handleMouseDown = (e) => {
    isDraggingRef.current = true;
    hasMovedRef.current = false;
    dragStartPosRef.current = { x: e.clientX, y: e.clientY };
    elementStartPosRef.current = { ...position };

    const onMouseMove = (moveEvent) => {
      if (!isDraggingRef.current) return;
      const dx = moveEvent.clientX - dragStartPosRef.current.x;
      const dy = moveEvent.clientY - dragStartPosRef.current.y;
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
        hasMovedRef.current = true;
      }
      setPosition({
        x: elementStartPosRef.current.x + dx,
        y: elementStartPosRef.current.y + dy
      });
    };

    const onMouseUp = () => {
      isDraggingRef.current = false;
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const handleClick = () => {
    // If not dragging, expand back to normal watch player preserving currentPlayTime
    if (!hasMovedRef.current && onExpand) {
      onExpand(currentPlayTime);
    }
  };

  return (
    <div 
      className="yt-floating-pip-miniplayer"
      style={{
        transform: `translate(${position.x}px, ${position.y}px)`
      }}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onMouseDown={handleMouseDown}
      onClick={handleClick}
    >
      {/* Loading Curtain: hides iframe embed splash so sponsor message is NEVER visible */}
      {isMiniLoading && (
        <div className="yt-player-curtain">
          <img src={video.thumbnail} alt="" className="yt-curtain-poster" />
          <div className="yt-curtain-spinner-ring" style={{ width: 28, height: 28, borderWidth: 2 }} />
        </div>
      )}

      {/* Video Content inside floating PIP */}
      {video.videoUrl ? (
        <video 
          ref={videoRef}
          src={video.videoUrl} 
          className="pip-media" 
          autoPlay 
          playsInline 
          muted={false}
        />
      ) : (
        <div className="pip-iframe-wrapper">
          <iframe
            ref={iframeRef}
            src={`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&playsinline=1&controls=0&modestbranding=1&rel=0&iv_load_policy=3&showinfo=0&disablekb=1&enablejsapi=1&fs=0${currentPlayTime > 0 ? `&start=${Math.floor(currentPlayTime)}` : ''}`}
            title="miniplayer"
            frameBorder="0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          />
        </div>
      )}

      {/* Floating Action Controls on Miniplayer */}
      <div 
        className="pip-overlay-controls" 
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        onTouchEnd={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <button 
          className="pip-control-btn"
          onClick={handleTogglePlay}
          onTouchEnd={handleTogglePlay}
          title={internalPlaying ? "Pause" : "Play"}
          type="button"
        >
          {internalPlaying ? <Pause size={15} fill="#fff" /> : <Play size={15} fill="#fff" />}
        </button>

        <button 
          className="pip-control-btn"
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          onTouchEnd={(e) => {
            e.stopPropagation();
            onClose();
          }}
          title="Close player"
          type="button"
        >
          <X size={15} />
        </button>
      </div>
    </div>
  );
}
