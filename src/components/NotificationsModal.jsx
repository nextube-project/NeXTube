import React from 'react';
import { X, CheckCheck, Bell } from 'lucide-react';

export default function NotificationsModal({ items: list, onClose, onSelectVideo, onNotificationsRead }) {
  const [onlyNew,filter]=React.useState(false)
  const unread=list.filter(item=>item.unread)
  const handleSelectNotif = (notif) => {
    onNotificationsRead(notif.id);
    onClose();
    onSelectVideo(notif.video);
  };

  return (
    <div className="yt-sheet-backdrop" onClick={onClose}>
      <div className="yt-bottom-sheet inbox-sheet" role="dialog" aria-label="Notifications" style={{ maxHeight: '85%' }} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle-bar" />

        <div className="sheet-header-row">
          <div className="sheet-title">Notifications</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {unread.length > 0 && (
              <button 
                className="mark-read" 
                title="Mark all as read"
                onClick={() => {filter(false);onNotificationsRead()}}
              >
                <CheckCheck size={17} />Mark all read
              </button>
            )}
            <button className="sheet-close-btn" aria-label="Close notifications" onClick={onClose}>
              <X size={20} />
            </button>
          </div>
        </div>

        {list.length>0 && <div className="inbox-filter">
          <button aria-pressed={!onlyNew} onClick={()=>filter(false)}>All</button>
          <button aria-pressed={onlyNew} onClick={()=>filter(true)}>Unread ({unread.length})</button>
        </div>}
        <div className="notifications-list">
          {(onlyNew?unread:list).map(({id,video,unread:unseen})=>(
            <button key={id} className={'notification-item'+(unseen?' unread':'')} onClick={()=>handleSelectNotif({id,video})}>
              {unseen && <span className="notification-unread-dot" aria-label="Unread"/>}
              <span className="notification-text-box">
                <span className="notification-time">{video.channel.name}</span>
                <span className="notification-title">{video.title}</span>
              </span>
              <span className="inbox-art"><img src={video.thumbnail} alt="" loading="lazy"/>
                {video.duration && <small>{video.duration}</small>}</span>
            </button>
          ))}
          {onlyNew && !unread.length && <p className="inbox-empty">You’re all caught up.</p>}
          {list.length === 0 && (
            <div style={{ textAlign: 'center', padding: '48px 24px', color: 'var(--yt-text-secondary)' }}>
              <Bell size={42} style={{ margin: '0 auto 12px', opacity: 0.4 }} />
              <h3 style={{ fontSize: 16, fontWeight: 600, color: 'var(--yt-text-primary)', marginBottom: 6 }}>No new videos yet</h3>
              <p style={{ fontSize: 13, lineHeight: 1.4 }}>
                Videos from channels you follow appear here as you browse Home and Subscriptions.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
