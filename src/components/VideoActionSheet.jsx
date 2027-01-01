import React from 'react';
import { 
  PlaySquare, 
  ListPlus, 
  ListVideo, 
  Download, 
  Share2, 
  X
} from 'lucide-react';

export default function VideoActionSheet({ 
  video, 
  onClose, 
  onPlayNext, 
  onAddToQueue, 
  onSaveToPlaylist, 
  defaultDownload,onHide,onDownload, 
  onShare 
}) {
  const [choosing,choose]=React.useState(false)
  if (!video) return null;

  const channelName = typeof video.channel === 'object' && video.channel !== null 
    ? (video.channel.name || 'Creator') 
    : (video.channel || 'Creator');

  return (
    <div className="yt-sheet-backdrop" onClick={onClose} style={{ zIndex: 100001 }}>
      <div className="yt-bottom-sheet" onClick={(e) => e.stopPropagation()} style={{ maxHeight: '70%' }}>
        <div className="sheet-handle-bar" />
        
        {/* Header Preview */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '12px 18px 14px 18px',
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)'
        }}>
          <div style={{ position: 'relative', width: 72, height: 44, borderRadius: 6, overflow: 'hidden', flexShrink: 0, background: '#222' }}>
            <img src={video.thumbnail} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            {video.duration && (
              <span style={{ position: 'absolute', bottom: 2, right: 2, background: 'rgba(0,0,0,0.85)', fontSize: 9, padding: '1px 3px', borderRadius: 3, color: '#fff' }}>
                {video.duration}
              </span>
            )}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {video.title}
            </div>
            <div style={{ fontSize: 11, color: 'var(--yt-text-secondary)', marginTop: 2 }}>
              {channelName} {video.views ? `• ${video.views}` : ''}
            </div>
          </div>
          <button className="sheet-close-btn" onClick={onClose} style={{ padding: 4 }}>
            <X size={18} />
          </button>
        </div>

        {choosing?<div style={{overflowY:'auto',padding:'12px 20px'}}><h3>Download quality</h3>
         {['1080p FHD','720p HD','480p SD','360p Data Saver','Audio Only'].map(q=><button key={q} style={{...actionItemStyle,minHeight:48}} onClick={()=>{onDownload(video,q);onClose()}}>{q}</button>)}
        </div>:<>
        {onHide&&<button style={actionItemStyle} onClick={onHide}>Hide this channel from Home</button>}
        {/* Action Options List */}
        <div style={{ padding: '8px 10px 24px 10px' }}>
          <button
            onClick={() => {
              onPlayNext(video);
              onClose();
            }}
            style={actionItemStyle}
          >
            <div style={iconBoxStyle}>
              <PlaySquare size={19} color="#fff" />
            </div>
            <div style={{ textAlign: 'left' }}>
              <div style={actionTitleStyle}>Play next</div>
              <div style={actionSubStyle}>Play immediately after current video</div>
            </div>
          </button>

          <button
            onClick={() => {
              onAddToQueue(video);
              onClose();
            }}
            style={actionItemStyle}
          >
            <div style={iconBoxStyle}>
              <ListPlus size={19} color="#fff" />
            </div>
            <div style={{ textAlign: 'left' }}>
              <div style={actionTitleStyle}>Add to queue</div>
              <div style={actionSubStyle}>Add to end of active playback queue</div>
            </div>
          </button>

          <button
            onClick={() => {
              onSaveToPlaylist(video);
            }}
            style={actionItemStyle}
          >
            <div style={iconBoxStyle}>
              <ListVideo size={19} color="#fff" />
            </div>
            <div style={{ textAlign: 'left' }}>
              <div style={actionTitleStyle}>Save to playlist</div>
              <div style={actionSubStyle}>Add to Watch Later or custom playlist</div>
            </div>
          </button>

          <button
            onClick={() => {
              if(defaultDownload==='Ask')return choose(true)
              onDownload(video,defaultDownload);
              onClose();
            }}
            style={actionItemStyle}
          >
            <div style={iconBoxStyle}>
              <Download size={19} color="#fff" />
            </div>
            <div style={{ textAlign: 'left' }}>
              <div style={actionTitleStyle}>Download</div>
              <div style={actionSubStyle}>Uses your download preference</div>
            </div>
          </button>

          <button
            onClick={() => {
              onShare(video);
              onClose();
            }}
            style={actionItemStyle}
          >
            <div style={iconBoxStyle}>
              <Share2 size={19} color="#fff" />
            </div>
            <div style={{ textAlign: 'left' }}>
              <div style={actionTitleStyle}>Share</div>
              <div style={actionSubStyle}>Copy link or send to other apps</div>
            </div>
          </button>
        </div>
        </>}
      </div>
    </div>
  );
}

const actionItemStyle = {
  color:'var(--yt-text-primary)',
  display: 'flex',
  alignItems: 'center',
  gap: 14,
  width: '100%',
  padding: '10px 14px',
  background: 'none',
  border: 'none',
  borderRadius: 10,
  cursor: 'pointer',
  transition: 'background 0.15s ease'
};

const iconBoxStyle = {
  width: 38,
  height: 38,
  borderRadius: '50%',
  background: 'rgba(255, 255, 255, 0.08)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  flexShrink: 0
};

const actionTitleStyle = {
  fontSize: 14,
  fontWeight: 600,
  color: '#fff'
};

const actionSubStyle = {
  fontSize: 11,
  color: 'var(--yt-text-secondary)',
  marginTop: 2
};
