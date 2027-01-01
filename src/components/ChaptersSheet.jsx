import React from 'react';
import { X, Check, Bookmark } from 'lucide-react';

export default function ChaptersSheet({ 
  chapters = [], 
  currentTime = 0, 
  onSelectChapter, 
  onSeek,
  onClose,
  isFullscreen = false
}) {
  const touchStartYRef = React.useRef(0);
  const isDraggingRef = React.useRef(false);

  const handleChapterClick = (time) => {
    if (onSeek) onSeek(time);
    else if (onSelectChapter) onSelectChapter(time);
  };

  const handleClose = (e) => {
    if (e) {
      e.stopPropagation();
      if (e.cancelable) e.preventDefault();
    }
    onClose();
  };

  const handleItemTouchStart = (e) => {
    e.stopPropagation();
    if (e.touches && e.touches[0]) {
      touchStartYRef.current = e.touches[0].clientY;
      isDraggingRef.current = false;
    }
  };

  const handleItemTouchMove = (e) => {
    if (e.touches && e.touches[0]) {
      if (Math.abs(e.touches[0].clientY - touchStartYRef.current) > 8) {
        isDraggingRef.current = true;
      }
    }
  };

  const handleItemTouchEnd = (e, time) => {
    e.stopPropagation();
    if (!isDraggingRef.current) {
      if (e.cancelable) e.preventDefault();
      handleChapterClick(time);
    }
  };

  return (
    <>
      {/* Fullscreen outside tap backdrop to close chapters panel */}
      {isFullscreen && (
        <div
          className="yt-chapters-fullscreen-backdrop"
          onTouchStart={(e) => {
            if (e.target === e.currentTarget) e.stopPropagation();
          }}
          onTouchEnd={(e) => {
            if (e.target === e.currentTarget) {
              e.stopPropagation();
              if (e.cancelable) e.preventDefault();
              onClose();
            }
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              e.stopPropagation();
              onClose();
            }
          }}
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 10004,
            background: 'transparent'
          }}
        />
      )}

      <div
        className={`yt-chapters-undimmed-panel ${isFullscreen ? 'is-fullscreen' : 'in-portrait'}`}
        onTouchStart={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'absolute',
          top: isFullscreen ? 0 : '56.25vw', // Sits directly below 16:9 video in portrait
          bottom: 0,
          right: 0,
          left: isFullscreen ? 'auto' : 0,
          width: isFullscreen ? 320 : '100%',
          maxWidth: isFullscreen ? '85vw' : '100%',
          backgroundColor: '#161616',
          zIndex: 10005,
          display: 'flex',
          flexDirection: 'column',
          boxShadow: isFullscreen ? '-6px 0 24px rgba(0,0,0,0.85)' : '0 -6px 24px rgba(0,0,0,0.85)',
          borderTop: !isFullscreen ? '1px solid rgba(255,255,255,0.1)' : 'none',
          borderLeft: isFullscreen ? '1px solid rgba(255,255,255,0.1)' : 'none',
          animation: isFullscreen ? 'ytChaptersSlideLeft 0.2s ease-out' : 'ytChaptersSlideUp 0.2s ease-out'
        }}
      >
        {/* Header (undimmed, sits right under video) */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 16px',
            borderBottom: '1px solid rgba(255,255,255,0.08)',
            flexShrink: 0
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Bookmark size={18} color="var(--yt-red, #ff0000)" />
            <span style={{ fontSize: 15, fontWeight: 700, color: '#fff' }}>Chapters</span>
            <span style={{ color: 'var(--yt-text-secondary, #aaa)', fontSize: 13, fontWeight: 500 }}>
              {chapters.length}
            </span>
          </div>
          <button
            type="button"
            onTouchStart={(e) => e.stopPropagation()}
            onTouchEnd={handleClose}
            onClick={handleClose}
            style={{
              background: 'none',
              border: 'none',
              color: '#fff',
              cursor: 'pointer',
              padding: 6,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
            title="Close Chapters"
          >
            <X size={20} />
          </button>
        </div>

        {/* Chapters Scrollable List */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '10px 12px 24px 12px' }}>
          {chapters.map((ch, idx) => {
            const isNext = chapters[idx + 1];
            const isActive = currentTime >= ch.time && (!isNext || currentTime < isNext.time);

            return (
              <div
                key={ch.time}
                onTouchStart={handleItemTouchStart}
                onTouchMove={handleItemTouchMove}
                onTouchEnd={(e) => handleItemTouchEnd(e, ch.time)}
                onClick={(e) => {
                  e.stopPropagation();
                  handleChapterClick(ch.time);
                }}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '12px 14px',
                borderRadius: 12,
                marginBottom: 6,
                cursor: 'pointer',
                backgroundColor: isActive ? 'rgba(255, 0, 0, 0.15)' : 'rgba(255, 255, 255, 0.04)',
                border: isActive ? '1px solid rgba(255, 0, 0, 0.5)' : '1px solid transparent',
                transition: 'background 0.15s ease'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, overflow: 'hidden' }}>
                <span style={{
                  fontSize: 12,
                  fontWeight: 700,
                  padding: '3px 8px',
                  borderRadius: 6,
                  background: isActive ? '#ff0000' : '#272727',
                  color: '#fff',
                  flexShrink: 0
                }}>
                  {ch.formattedTime}
                </span>
                <span style={{
                  fontSize: 14,
                  color: isActive ? '#fff' : 'var(--yt-text-primary, #f1f1f1)',
                  fontWeight: isActive ? 700 : 500,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap'
                }}>
                  {ch.title}
                </span>
              </div>

              {isActive && (
                <Check size={18} color="#ff0000" style={{ flexShrink: 0, marginLeft: 8 }} />
              )}
            </div>
          );
        })}
      </div>
    </div>
  </>
);
}
