import React, { useState } from 'react';
import { getPlaylists, createPlaylist, addVideoToPlaylist, removeVideoFromPlaylist } from '../services/storageService';
import { X, Plus, Check, Lock, Globe } from 'lucide-react';

export default function SaveToPlaylistSheet({ video, onClose, onToast }) {
  const [playlists, setPlaylists] = useState(getPlaylists);
  const [selectedIds, setSelectedIds] = useState(() => {
    const initial = new Set();
    const all = getPlaylists();
    all.forEach(pl => {
      if ((pl.videos || []).some(v => v.id === video?.id)) {
        initial.add(pl.id);
      }
    });
    return initial;
  });
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [newTitle, setNewTitle] = useState('');

  if (!video) return null;

  const handleToggleCheckbox = (plId) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(plId)) {
        next.delete(plId);
      } else {
        next.add(plId);
      }
      return next;
    });
  };

  const handleCreateNew = () => {
    if (!newTitle.trim()) return;
    const title = newTitle.trim();
    const createdList = createPlaylist(title);
    const newPl = createdList[0];
    setPlaylists(createdList);
    setSelectedIds(prev => new Set(prev).add(newPl.id));
    setNewTitle('');
    setIsCreatingNew(false);
  };

  const handleConfirmSave = () => {
    let latestPlaylists = getPlaylists();
    let savedNames = [];

    latestPlaylists.forEach(pl => {
      const isAlreadyIn = (pl.videos || []).some(v => v.id === video.id);
      const shouldBeIn = selectedIds.has(pl.id);

      if (shouldBeIn && !isAlreadyIn) {
        latestPlaylists = addVideoToPlaylist(pl.id, video);
        savedNames.push(pl.title);
      } else if (!shouldBeIn && isAlreadyIn) {
        latestPlaylists = removeVideoFromPlaylist(pl.id, video.id);
      } else if (shouldBeIn && isAlreadyIn) {
        savedNames.push(pl.title);
      }
    });

    if (savedNames.length > 0) {
      if (onToast) {
        onToast(`Saved to ${savedNames.length === 1 ? `"${savedNames[0]}"` : `${savedNames.length} playlists`}`);
      }
    } else {
      if (onToast) {
        onToast('Removed from playlists');
      }
    }

    onClose();
  };

  return (
    <div className="yt-sheet-backdrop" onClick={onClose} style={{ zIndex: 100002 }}>
      <div className="yt-bottom-sheet" onClick={(e) => e.stopPropagation()} style={{ maxHeight: '82%' }}>
        <div className="sheet-handle-bar" />
        <div className="sheet-header-row">
          <span className="sheet-title">Save video to...</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              onClick={handleConfirmSave}
              style={{
                background: 'var(--yt-blue, #3ea6ff)',
                color: '#000',
                border: 'none',
                borderRadius: 16,
                padding: '5px 14px',
                fontSize: 13,
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              Done
            </button>
            <button className="sheet-close-btn" onClick={onClose} title="Cancel">
              <X size={20} />
            </button>
          </div>
        </div>

        <div style={{ padding: '8px 16px 28px 16px', overflowY: 'auto' }}>
          {/* Existing Playlists with Checkboxes */}
          <div style={{ marginBottom: 16 }}>
            {playlists.map((pl) => {
              const isChecked = selectedIds.has(pl.id);
              return (
                <div
                  key={pl.id}
                  onClick={() => handleToggleCheckbox(pl.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '12px 10px',
                    borderRadius: 10,
                    cursor: 'pointer',
                    background: isChecked ? 'rgba(255, 255, 255, 0.08)' : 'transparent',
                    marginBottom: 4,
                    transition: 'background 0.15s ease'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div style={{
                      width: 22,
                      height: 22,
                      borderRadius: 4,
                      border: isChecked ? '2px solid var(--yt-blue, #3ea6ff)' : '2px solid #666',
                      background: isChecked ? 'var(--yt-blue, #3ea6ff)' : 'transparent',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      transition: 'all 0.15s ease'
                    }}>
                      {isChecked && <Check size={16} color="#000" strokeWidth={3} />}
                    </div>
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 600, color: '#fff' }}>{pl.title}</div>
                      <div style={{ fontSize: 11, color: 'var(--yt-text-secondary)', display: 'flex', alignItems: 'center', gap: 4, marginTop: 2 }}>
                        {pl.visibility === 'Private' ? <Lock size={10} /> : <Globe size={10} />}
                        <span>{pl.count || `${pl.videos?.length || 0} videos`} • {pl.visibility}</span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}

            {playlists.length === 0 && (
              <div style={{ padding: '16px 10px', color: 'var(--yt-text-secondary)', fontSize: 13, textAlign: 'center' }}>
                No playlists created yet. Create your first playlist below:
              </div>
            )}
          </div>

          {/* New Playlist Creator */}
          {!isCreatingNew ? (
            <button
              onClick={() => setIsCreatingNew(true)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                width: '100%',
                padding: '12px',
                background: '#222',
                border: '1px dashed #444',
                borderRadius: 10,
                color: 'var(--yt-blue, #3ea6ff)',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                justifyContent: 'center',
                marginBottom: 16
              }}
            >
              <Plus size={16} />
              <span>New playlist</span>
            </button>
          ) : (
            <div style={{ background: '#1c1c1c', borderRadius: 12, padding: '14px', border: '1px solid #333', marginBottom: 16 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: '#fff', marginBottom: 8 }}>
                New playlist
              </div>
              <input
                type="text"
                placeholder="Title"
                value={newTitle}
                autoFocus
                onChange={(e) => setNewTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCreateNew();
                }}
                style={{
                  width: '100%',
                  background: '#000000',
                  border: '1px solid #282828',
                  borderRadius: 8,
                  padding: '9px 12px',
                  color: '#fff',
                  fontSize: 13,
                  outline: 'none',
                  boxSizing: 'border-box',
                  marginBottom: 10
                }}
              />
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  onClick={() => setIsCreatingNew(false)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--yt-text-secondary)',
                    fontSize: 12,
                    fontWeight: 600,
                    padding: '6px 12px',
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleCreateNew}
                  disabled={!newTitle.trim()}
                  style={{
                    background: 'var(--yt-blue, #3ea6ff)',
                    color: '#000',
                    border: 'none',
                    borderRadius: 16,
                    padding: '6px 16px',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: newTitle.trim() ? 'pointer' : 'default',
                    opacity: newTitle.trim() ? 1 : 0.5
                  }}
                >
                  Create
                </button>
              </div>
            </div>
          )}

          {/* Bottom Confirmation Button */}
          <button
            type="button"
            onClick={handleConfirmSave}
            style={{
              width: '100%',
              background: '#fff',
              color: '#0f0f0f',
              border: 'none',
              borderRadius: 22,
              padding: '12px 18px',
              fontSize: 14,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              boxShadow: '0 2px 8px rgba(0,0,0,0.3)'
            }}
          >
            <Check size={18} strokeWidth={2.5} />
            <span>Confirm & Save</span>
          </button>
        </div>
      </div>
    </div>
  );
}
