import React, { useState, useEffect, useRef } from 'react';
import VideoCard from './VideoCard';
import { getSubscriptions, importSubscriptions } from '../services/storageService';
import { fetchSubscriptionsFeed } from '../services/youtubeApi';
import { 
  importSubscriptionsFromFile, 
  exportSubscriptionsAsJSON, 
  exportSubscriptionsAsCSV,
  startGoogleWebSync
} from '../services/subscriptionsImportExport';
import { 
  Tv, 
  Compass, 
  Loader2, 
  FileDown, 
  FileText, 
  X, 
  ArrowUpDown,
  FileCode,
  HelpCircle,
  ChevronDown,
  ChevronUp
} from 'lucide-react';

export default function SubscriptionsView({ 
  onDiscover,
  onSelectVideo, 
  onSelectShort, 
  onOpenChannel, 
  onExplore, 
  onOpenMenu 
}) {
  const [activeFilter, setActiveFilter] = useState('All');
  const [selectedChannel, setSelectedChannel] = useState(null);
  const [videos, setVideos] = useState([]);
  const [shorts, setShorts] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isImportExportOpen, setIsImportExportOpen] = useState(false);
  const [showTakeoutHelp, setShowTakeoutHelp] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [toastMsg, setToastMsg] = useState(null);
  const [subsVersion, setSubsVersion] = useState(0);

  const fileInputRef = useRef(null);

  const subscriptions = getSubscriptions();
  const subFilters = ['All', 'Today', 'Videos', 'Shorts', 'Live'];

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  };

  // Load real YouTube videos and shorts from subscribed channels
  useEffect(() => {
    let isMounted = true;
    if (subscriptions.length === 0) {
      setVideos([]);
      setShorts([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    fetchSubscriptionsFeed(subscriptions, subsVersion > 0)
      .then((feed) => {
        if (isMounted) {
          const vids = feed?.videos || feed || [];
          const shts = feed?.shorts || [];
          setVideos(vids);
          onDiscover(vids);
          setShorts(shts);
          setIsLoading(false);
        }
      })
      .catch((err) => {
        console.warn('Failed to load subscriptions feed:', err);
        if (isMounted) {
          setVideos([]);
          setShorts([]);
          setIsLoading(false);
        }
      });

    return () => { isMounted = false; };
  }, [subscriptions.length, subsVersion, onDiscover]);

  // Handle 1-Tap Google Sync
  const handleStartGoogleSync = () => {
    setIsProcessing(true);
    showToast('Connecting to account...');
    startGoogleWebSync((res) => {
      setIsProcessing(false);
      if (res.cancelled) {
        showToast('Sync cancelled');
        return;
      }
      if (res.isWebFallback) {
        window.open(res.takeoutUrl, '_blank');
        showToast('Opened Google Takeout in browser');
        return;
      }
      if (res.success) {
        showToast(`Imported ${res.addedCount} new channels! (Total: ${res.totalCount})`);
        setSubsVersion(prev => prev + 1);
        setIsImportExportOpen(false);
      } else {
        showToast(res.error || 'Failed to sync subscriptions');
      }
    });
  };

  // Handle file import
  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsProcessing(true);
    try {
      const res = await importSubscriptionsFromFile(file);
      showToast(`Imported ${res.addedCount} new channels! (Total: ${res.totalCount})`);
      setSubsVersion(prev => prev + 1);
      setIsImportExportOpen(false);
    } catch (err) {
      showToast(err.message || 'Failed to parse file');
    } finally {
      setIsProcessing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Filter subscription feed according to selected channel & active chip
  const filteredVideos = videos.filter((v) => {
    if (selectedChannel && (v.channel?.name || '').toLowerCase() !== selectedChannel.name.toLowerCase()) {
      return false;
    }
    if (activeFilter === 'All') return true;
    if (activeFilter === 'Today') {
      const ts = (v.timestamp || '').toLowerCase();
      return ts.includes('hour') || ts.includes('minute') || ts.includes('day') || ts.includes('today') || ts.includes('recently');
    }
    if (activeFilter === 'Live') {
      return v.duration === 'LIVE' || (v.badges && v.badges.includes('LIVE'));
    }
    if (activeFilter === 'Videos') {
      return v.duration !== 'LIVE';
    }
    return true;
  });

  // Filtered Shorts for the dedicated Shorts tab
  const filteredShorts = shorts.filter((s) => {
    if (selectedChannel) {
      const chName = (s.channel?.name || s.channel || '').toLowerCase();
      return chName === selectedChannel.name.toLowerCase();
    }
    return true;
  });

  if (subscriptions.length === 0) {
    return (
      <div style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '80px 24px',
        textAlign: 'center',
        minHeight: '60vh'
      }}>
        {toastMsg && (
          <div className="yt-clean-toast">
            <span>{toastMsg}</span>
          </div>
        )}

        <div style={{
          width: 80,
          height: 80,
          borderRadius: '50%',
          background: 'rgba(255, 255, 255, 0.05)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: 20
        }}>
          <Tv size={38} color="var(--yt-text-secondary)" />
        </div>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: '#fff', marginBottom: 8 }}>
          Don't miss a thing
        </h2>
        <p style={{ fontSize: 13, color: 'var(--yt-text-secondary)', maxWidth: 290, lineHeight: 1.5, marginBottom: 24 }}>
          Subscribe to your favorite creators, or import your subscriptions from Google Takeout or NewPipe.
        </p>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
          <button
            onClick={() => setIsImportExportOpen(true)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              background: 'rgba(255, 255, 255, 0.12)',
              color: '#fff',
              border: '1px solid rgba(255, 255, 255, 0.18)',
              padding: '10px 18px',
              borderRadius: 24,
              fontSize: 14,
              fontWeight: 600,
              cursor: 'pointer'
            }}
          >
            <FileDown size={17} />
            <span>Import Subscriptions</span>
          </button>

          {onExplore && (
            <button
              onClick={onExplore}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                background: '#fff',
                color: '#000',
                border: 'none',
                padding: '10px 20px',
                borderRadius: 24,
                fontSize: 14,
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              <Compass size={18} />
              <span>Explore Videos</span>
            </button>
          )}
        </div>

        {/* Import/Export Modal */}
        {isImportExportOpen && renderImportExportSheet()}
      </div>
    );
  }

  function renderImportExportSheet() {
    return (
      <div className="yt-sheet-backdrop" onClick={() => setIsImportExportOpen(false)}>
        <div 
          className="yt-bottom-sheet pitch-dark-sheet" 
          onClick={(e) => e.stopPropagation()} 
          style={{ maxHeight: '88%', background: '#000000', borderTop: '1px solid #1f1f1f' }}
        >
          <div className="sheet-handle-bar" style={{ background: '#333333' }} />
          <div className="sheet-header-row" style={{ borderBottom: '1px solid #161616', padding: '12px 18px' }}>
            <span className="sheet-title" style={{ color: '#ffffff', fontWeight: 700, fontSize: 16 }}>Import Subscriptions</span>
            <button className="sheet-close-btn" onClick={() => setIsImportExportOpen(false)}>
              <X size={20} color="#ffffff" />
            </button>
          </div>

          <div style={{ padding: '14px 18px 24px 18px', overflowY: 'auto' }}>
            <p style={{ fontSize: 13, color: '#888888', lineHeight: 1.5, marginBottom: 16, marginTop: 0 }}>
              Choose how you would like to load your subscribed channels into NeXTube:
            </p>

            {/* Option 1: 1-Tap Google / YouTube Sync */}
            <div 
              onClick={handleStartGoogleSync}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                padding: '14px 16px',
                background: '#000000',
                borderRadius: 14,
                cursor: 'pointer',
                marginBottom: 12,
                border: '1px solid #ff2b2b',
                boxShadow: '0 4px 16px rgba(255, 0, 0, 0.15)'
              }}
            >
              <div style={{
                width: 44,
                height: 44,
                borderRadius: '50%',
                background: '#ff0000',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}>
                <Tv size={22} color="#ffffff" />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <div style={{ fontSize: 15, fontWeight: 700, color: '#ffffff' }}>Sync with YouTube Account</div>
                  <span style={{ fontSize: 10, fontWeight: 800, background: '#ff0000', color: '#ffffff', padding: '1px 6px', borderRadius: 6 }}>1-TAP</span>
                </div>
                <div style={{ fontSize: 12, color: '#999999', marginTop: 3, lineHeight: 1.4 }}>
                  Sign in once to automatically load all your subscribed creators and avatars.
                </div>
              </div>
            </div>

            {/* Hidden file input */}
            <input 
              type="file" 
              ref={fileInputRef} 
              style={{ display: 'none' }} 
              accept=".csv,.json,.txt"
              onChange={handleFileChange} 
            />

            {/* Option 2: Inbound File Import */}
            <div 
              onClick={() => fileInputRef.current?.click()}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                padding: '14px 16px',
                background: '#000000',
                borderRadius: 14,
                cursor: 'pointer',
                marginBottom: 12,
                border: '1px solid #222222'
              }}
            >
              <div style={{ 
                width: 44, 
                height: 44, 
                borderRadius: '50%', 
                background: 'rgba(62, 166, 255, 0.12)', 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center',
                flexShrink: 0
              }}>
                <FileDown size={22} color="#3ea6ff" />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 15, fontWeight: 600, color: '#ffffff' }}>Import Backup File</div>
                <div style={{ fontSize: 12, color: '#999999', marginTop: 3, lineHeight: 1.4 }}>
                  Select a Google Takeout <span style={{ color: '#3ea6ff' }}>subscriptions.csv</span> or NewPipe JSON file.
                </div>
              </div>
            </div>

            {/* Step-by-step helper guide */}
            <div style={{
              background: '#000000',
              borderRadius: 12,
              border: '1px solid #1a1a1a',
              padding: '12px 14px',
              marginBottom: 16
            }}>
              <div 
                onClick={() => setShowTakeoutHelp(prev => !prev)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  cursor: 'pointer'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#888888', fontWeight: 600 }}>
                  <HelpCircle size={15} color="#3ea6ff" />
                  <span>How to get your YouTube subscriptions file</span>
                </div>
                {showTakeoutHelp ? <ChevronUp size={16} color="#888888" /> : <ChevronDown size={16} color="#888888" />}
              </div>

              {showTakeoutHelp && (
                <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid #161616', fontSize: 12, color: '#cccccc', lineHeight: 1.6 }}>
                  <div><strong>1.</strong> Visit <span style={{ color: '#3ea6ff' }}>takeout.google.com</span> on your browser.</div>
                  <div style={{ marginTop: 4 }}><strong>2.</strong> Deselect all, check only <strong>YouTube</strong> &gt; <strong>subscriptions</strong>, and download.</div>
                  <div style={{ marginTop: 4 }}><strong>3.</strong> Tap <em>Import Backup File</em> above and select the downloaded file.</div>
                </div>
              )}
            </div>

            {/* Export Section (Only when subscriptions exist) */}
            {subscriptions.length > 0 && (
              <div style={{ borderTop: '1px solid #1a1a1a', paddingTop: 14 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: '#888888', marginBottom: 10 }}>
                  Backup Subscriptions ({subscriptions.length} channels)
                </div>
                <div style={{ display: 'flex', gap: 10 }}>
                  <button
                    onClick={() => {
                      const c = exportSubscriptionsAsJSON();
                      showToast(`Exported ${c} channels to JSON!`);
                    }}
                    style={{
                      flex: 1,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      background: '#000000',
                      border: '1px solid #222222',
                      color: '#ffffff',
                      padding: '10px 12px',
                      borderRadius: 10,
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer'
                    }}
                  >
                    <FileCode size={15} color="#3ea6ff" />
                    <span>Export JSON</span>
                  </button>

                  <button
                    onClick={() => {
                      const c = exportSubscriptionsAsCSV();
                      showToast(`Exported ${c} channels to CSV!`);
                    }}
                    style={{
                      flex: 1,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      background: '#000000',
                      border: '1px solid #222222',
                      color: '#ffffff',
                      padding: '10px 12px',
                      borderRadius: 10,
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer'
                    }}
                  >
                    <FileText size={15} color="#2ba640" />
                    <span>Export CSV</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ paddingBottom: 24 }}>
      {toastMsg && (
        <div className="yt-clean-toast">
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Top Channel Avatars Strip + Import/Export Button */}
      <div className="subs-header-strip" style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 14px', overflowX: 'auto' }}>
        {/* All Channels Option */}
        <div
          className="subs-story-avatar-wrap"
          onClick={() => setSelectedChannel(null)}
          style={{ cursor: 'pointer', textAlign: 'center', flexShrink: 0 }}
        >
          <div className="subs-avatar-ring" style={{
            border: selectedChannel === null ? '2px solid #fff' : '2px solid transparent',
            padding: 2,
            borderRadius: '50%'
          }}>
            <div style={{
              width: 52,
              height: 52,
              borderRadius: '50%',
              background: '#272727',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              fontSize: 13,
              fontWeight: 700
            }}>
              All
            </div>
          </div>
          <span className="subs-story-name" style={{
            fontSize: 11,
            color: selectedChannel === null ? '#fff' : 'var(--yt-text-secondary)',
            fontWeight: selectedChannel === null ? 700 : 500,
            marginTop: 4,
            display: 'block'
          }}>
            All
          </span>
        </div>

        {/* Subscribed Channels */}
        {subscriptions.map((ch) => {
          const isSelected = selectedChannel?.name?.toLowerCase() === ch.name?.toLowerCase();
          return (
            <div 
              key={ch.id || ch.name} 
              className="subs-story-avatar-wrap"
              onClick={() => {
                if (isSelected) {
                  if (onOpenChannel) onOpenChannel(ch);
                } else {
                  setSelectedChannel(ch);
                }
              }}
              style={{ cursor: 'pointer', textAlign: 'center', flexShrink: 0 }}
            >
              <div className="subs-avatar-ring" style={{
                border: isSelected ? '2px solid #ff0000' : '2px solid transparent',
                padding: 2,
                borderRadius: '50%',
                position: 'relative'
              }}>
                <img 
                  src={ch.avatar} 
                  alt={ch.name} 
                  className="subs-avatar-img" 
                  style={{ width: 52, height: 52, borderRadius: '50%', objectFit: 'cover' }}
                />
                {ch.hasNew && <span className="subs-blue-dot" />}
              </div>
              <span className="subs-story-name" style={{
                fontSize: 11,
                color: isSelected ? '#fff' : 'var(--yt-text-secondary)',
                fontWeight: isSelected ? 700 : 500,
                marginTop: 4,
                display: 'block',
                maxWidth: 60,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap'
              }}>
                {ch.name}
              </span>
            </div>
          );
        })}

        {/* Quick Import / Manage Button at End of Stories */}
        <div
          className="subs-story-avatar-wrap"
          onClick={() => setIsImportExportOpen(true)}
          style={{ cursor: 'pointer', textAlign: 'center', flexShrink: 0 }}
        >
          <div className="subs-avatar-ring" style={{
            border: '2px solid rgba(255,255,255,0.15)',
            padding: 2,
            borderRadius: '50%'
          }}>
            <div style={{
              width: 52,
              height: 52,
              borderRadius: '50%',
              background: '#1f1f1f',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--yt-blue, #3ea6ff)'
            }}>
              <ArrowUpDown size={20} />
            </div>
          </div>
          <span className="subs-story-name" style={{
            fontSize: 11,
            color: 'var(--yt-text-secondary)',
            fontWeight: 500,
            marginTop: 4,
            display: 'block'
          }}>
            Manage
          </span>
        </div>
      </div>

      {/* Active Selected Channel Bar (if filtered to one channel) */}
      {selectedChannel && (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '6px 16px',
          background: 'rgba(255, 255, 255, 0.06)',
          margin: '0 12px 6px',
          borderRadius: 8
        }}>
          <span style={{ fontSize: 13, color: '#fff', fontWeight: 600 }}>
            {selectedChannel.name}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              onClick={() => onOpenChannel && onOpenChannel(selectedChannel)}
              style={{ background: 'none', border: 'none', color: 'var(--yt-blue, #3ea6ff)', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
            >
              View channel
            </button>
            <button
              onClick={() => setSelectedChannel(null)}
              style={{ background: 'none', border: 'none', color: 'var(--yt-text-secondary)', fontSize: 12, cursor: 'pointer' }}
            >
              Show all
            </button>
          </div>
        </div>
      )}

      {/* Sub-Filters */}
      <div style={{ display: 'flex', gap: 8, padding: '6px 14px 10px', overflowX: 'auto', scrollbarWidth: 'none' }}>
        {subFilters.map((f) => (
          <button
            key={f}
            className={`category-chip ${activeFilter === f ? 'active' : ''}`}
            onClick={() => setActiveFilter(f)}
          >
            {f}
          </button>
        ))}
      </div>

      {/* Loading state */}
      {isLoading && videos.length === 0 && shorts.length === 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '60px 20px', color: 'var(--yt-text-secondary)' }}>
          <Loader2 size={28} className="spin-disc" style={{ marginBottom: 12 }} />
          <span style={{ fontSize: 13 }}>Loading feed from your subscribed creators...</span>
        </div>
      )}

      {/* TAB 1: DEDICATED SHORTS TAB (3-column vertical reel layout) */}
      {!isLoading && activeFilter === 'Shorts' && (
        <div>
          {filteredShorts.length > 0 ? (
            <div className="yt-channel-shorts-grid" style={{ padding: '8px 14px 40px 14px' }}>
              {filteredShorts.map((short) => (
                <div
                  key={short.id}
                  className="yt-channel-short-card"
                  onClick={() => onSelectShort && onSelectShort({
                    ...short,
                    channel: short.channel || { name: selectedChannel?.name || 'Creator', avatar: selectedChannel?.avatar }
                  })}
                >
                  <img
                    src={short.thumbnail}
                    alt={short.title}
                    className="yt-channel-short-thumb"
                    loading="lazy"
                  />
                  <div className="yt-channel-short-gradient" />
                  <div className="yt-channel-short-overlay">
                    <span className="yt-channel-short-title">{short.title}</span>
                    <span className="yt-channel-short-views">{short.views || 'Short'}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '50px 20px', color: 'var(--yt-text-secondary)' }}>
              <p style={{ fontSize: 14, fontWeight: 500, marginBottom: 4 }}>No shorts found</p>
              <span style={{ fontSize: 12 }}>Check back soon for new shorts from your subscribed creators.</span>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: VIDEOS / ALL / TODAY / LIVE FEED */}
      {!isLoading && activeFilter !== 'Shorts' && (
        <div style={{ marginTop: 4 }}>
          {filteredVideos.map((video) => (
            <VideoCard 
              key={video.id} 
              video={video} 
              onSelectVideo={onSelectVideo} 
              onOpenMenu={onOpenMenu}
            />
          ))}

          {filteredVideos.length === 0 && (
            <div style={{ textAlign: 'center', padding: '50px 20px', color: 'var(--yt-text-secondary)' }}>
              <p style={{ fontSize: 14, fontWeight: 500, marginBottom: 4 }}>No videos found</p>
              <span style={{ fontSize: 12 }}>Check back soon for new uploads from your subscribed creators.</span>
            </div>
          )}
        </div>
      )}

      {/* Import/Export Modal */}
      {isImportExportOpen && renderImportExportSheet()}
    </div>
  );
}
