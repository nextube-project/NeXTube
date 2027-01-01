import {restoreArtwork} from '../services/thumbnailCache'
import React from 'react';
import { MoreVertical } from 'lucide-react';
import { DEFAULT_AVATAR, DEFAULT_AVATAR_FALLBACK } from '../services/storageService';

export default function VideoCard({ video, onSelectVideo, onOpenMenu }) {
  const isLive = video.duration === 'LIVE';

  const handleCardClick = (e) => {
    // If miniplayer or any sheet/modal was closed recently, suppress ghost click event
    const now = Date.now();
    if (
      (window.__lastPipClosedTime && now - window.__lastPipClosedTime < 650) ||
      (window.__lastModalOrSheetClosedTime && now - window.__lastModalOrSheetClosedTime < 650)
    ) {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      return;
    }
    onSelectVideo(video);
  };

  return (
    <div className="yt-video-card" onClick={handleCardClick}>
      {/* 16:9 Thumbnail Box */}
      <div className="yt-thumbnail-wrapper">
        <img 
          src={video.thumbnail} 
          alt={video.title} 
          className="yt-thumbnail-img" onError={e=>restoreArtwork(e.currentTarget,video.thumbnail)} 
          decoding="async" loading="lazy"
        />
        <div className={`yt-duration-badge ${isLive ? 'live' : ''}`}>
          {isLive && <span className="yt-live-dot" />}
          {video.duration}
        </div>
      </div>

      {/* Video Info Row */}
      <div className="yt-video-info">
        <img 
          src={typeof video.channel === 'object' && video.channel !== null ? (video.channel.avatar || video.channelAvatar || video.thumbnail) : (video.channelAvatar || video.thumbnail || DEFAULT_AVATAR)} 
          alt={typeof video.channel === 'object' && video.channel !== null ? (video.channel.name || 'Creator') : (video.channel || 'Creator')} 
          className="yt-channel-avatar" 
          decoding="async" loading="lazy"
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = DEFAULT_AVATAR_FALLBACK;
          }}
        />

        <div className="yt-video-details">
          <h3 className="yt-video-title">{video.title}</h3>
          <p className="yt-video-meta">
            {[video.channel?.name || (typeof video.channel==='string'?video.channel:''),
              video.views, video.timestamp].filter(Boolean).join(' · ')}
          </p>
        </div>

        <button 
          className="yt-card-more-btn" aria-label="Video options"
          onClick={(e) => {
            e.stopPropagation();
            if (onOpenMenu) {
              onOpenMenu(video);
            } else if (typeof window !== 'undefined' && window.__openVideoMenu) {
              window.__openVideoMenu(video);
            }
          }}
        >
          <MoreVertical size={18} />
        </button>
      </div>
    </div>
  );
}
