import React from 'react';
import { X, Play, ListOrdered } from 'lucide-react';

export default function QueueSheet({ 
  queue = [], 
  queueIndex = 0, 
  currentVideo,
  onPlayQueueItem, 
  onReorder,onRemoveFromQueue, 
  onClearQueue, 
  onClose 
}) {
  return (
    <div className="yt-sheet-backdrop" onClick={onClose} style={{ zIndex: 100002 }}>
      <div className="yt-bottom-sheet" onClick={(e) => e.stopPropagation()} style={{ maxHeight: '82%' }}>
        <div className="sheet-handle-bar" />
        <div className="sheet-header-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ListOrdered size={20} color="var(--yt-blue, #3ea6ff)" />
            <span className="sheet-title">Playback Queue ({queue.length})</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {queue.length > 0 && (
              <button 
                onClick={onClearQueue}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--yt-red, #ff0000)',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Clear all
              </button>
            )}
            <button className="sheet-close-btn" onClick={onClose}>
              <X size={20} />
            </button>
          </div>
        </div>

        <div style={{ padding: '8px 16px 24px 16px', overflowY: 'auto' }}>
          {/* Now Playing Banner */}
          {currentVideo && (
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              padding: '10px 12px',
              background: 'rgba(62, 166, 255, 0.12)',
              border: '1px solid rgba(62, 166, 255, 0.25)',
              borderRadius: 10,
              marginBottom: 14
            }}>
              <div style={{ position: 'relative', width: 68, height: 42, borderRadius: 6, overflow: 'hidden', flexShrink: 0, background: '#000' }}>
                <img src={currentVideo.thumbnail} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Play size={14} color="#fff" fill="#fff" />
                </div>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--yt-blue, #3ea6ff)', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                  Now Playing
                </span>
                <div style={{ fontSize: 13, fontWeight: 600, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {currentVideo.title}
                </div>
                <div style={{ fontSize: 11, color: 'var(--yt-text-secondary)' }}>
                  {typeof currentVideo.channel === 'object' ? currentVideo.channel?.name : currentVideo.channel || 'Creator'}
                </div>
              </div>
            </div>
          )}

          {/* Queue List */}
          {queue.length > 0 ? (
            <div>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--yt-text-secondary)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                Up next ({queue.length}) · Drag to reorder
              </div>
              {queue.map((item, index) => {
                const isCurrent = index === queueIndex;
                return (
                  <div
                    data-order={index} key={`${item.id}_${index}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      padding: '8px 10px',
                      borderRadius: 10,
                      background: isCurrent ? 'rgba(255,255,255,0.06)' : 'transparent',
                      marginBottom: 6,
                      cursor: 'pointer'
                    }}
                    onClick={() => {
                      onPlayQueueItem(index);
                      onClose();
                    }}
                  >
                    <button aria-label={'Move '+item.title} className="queue-grip"
                      onClick={e=>e.stopPropagation()}
                      onKeyDown={e=>{if(['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();onReorder(index,index+(e.key==='ArrowUp'?-1:1))}}}
                      onPointerDown={e=>{e.stopPropagation();e.currentTarget.setPointerCapture(e.pointerId)}}
                      onPointerMove={e=>{
                        if(!e.currentTarget.hasPointerCapture(e.pointerId))return
                        const row=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-order]')
                        e.currentTarget.closest('.yt-bottom-sheet').querySelectorAll('[data-order]').forEach(r=>r.classList.toggle('drop-target',r===row))
                      }}
                      onLostPointerCapture={e=>e.currentTarget.closest('.yt-bottom-sheet')?.querySelectorAll('.drop-target').forEach(r=>r.classList.remove('drop-target'))}
                      onPointerUp={e=>{
                        const row=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-order]')
                        if(row)onReorder(index,Number(row.dataset.order))
                      }}>⠿</button>
                    <div style={{ position: 'relative', width: 68, height: 42, borderRadius: 6, overflow: 'hidden', flexShrink: 0, background: '#222' }}>
                      <img src={item.thumbnail} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      <span style={{ position: 'absolute', bottom: 2, right: 2, background: 'rgba(0,0,0,0.85)', fontSize: 9, padding: '1px 3px', borderRadius: 3, color: '#fff' }}>
                        {item.duration || 'Video'}
                      </span>
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: isCurrent ? 'var(--yt-blue, #3ea6ff)' : '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {item.title}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--yt-text-secondary)', marginTop: 2 }}>
                        {typeof item.channel === 'object' ? item.channel?.name : item.channel || 'Creator'}
                      </div>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveFromQueue(index);
                      }}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'var(--yt-text-secondary)',
                        padding: 6,
                        cursor: 'pointer',
                        borderRadius: '50%'
                      }}
                      title="Remove from queue"
                    >
                      <X size={16} />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '40px 16px', color: 'var(--yt-text-secondary)' }}>
              <ListOrdered size={36} style={{ opacity: 0.3, marginBottom: 10 }} />
              <div style={{ fontSize: 14, fontWeight: 600, color: '#fff', marginBottom: 4 }}>
                Your queue is empty
              </div>
              <div style={{ fontSize: 12 }}>
                Tap the three dots (⋮) on any video or playlist and select "Play Next" or "Add to Queue".
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
