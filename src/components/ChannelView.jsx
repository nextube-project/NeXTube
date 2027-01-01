import React, { useState, useEffect, useMemo } from 'react';
import { ArrowLeft, Check, Search, MoreVertical, Bell, ChevronDown, Link2, X } from 'lucide-react';
import { fetchChannelContent, fetchMoreChannelVideos, fetchMoreChannelShorts } from '../services/youtubeApi';
import { isChannelSubscribed, toggleSubscription, DEFAULT_AVATAR, DEFAULT_AVATAR_FALLBACK } from '../services/storageService';

export default function ChannelView({ channel, onClose, onSelectVideo, onSelectShort }) {
  const channelObj = useMemo(() => {
    if (!channel) {
      return {
        name: 'Creator',
        avatar: DEFAULT_AVATAR,
        subscribers: 'Creator'
      };
    }
    if (typeof channel === 'string') {
      return {
        name: channel.trim() || 'Creator',
        avatar: DEFAULT_AVATAR,
        subscribers: 'Creator'
      };
    }
    return {
      name: channel.name || 'Creator',
      avatar: channel.avatar || DEFAULT_AVATAR,
      subscribers: channel.subscribers || 'Creator',
      id: channel.id
    };
  }, [channel]);

  const [channelContent, setChannelContent] = useState({ videos: [], shorts: [], channelInfo: null });
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('home');
  const [isSubscribed, setIsSubscribed] = useState(() => isChannelSubscribed(channelObj.name));
  const [isSearchingChannel, setIsSearchingChannel] = useState(false);
  const [channelSearchQuery, setChannelSearchQuery] = useState('');
  const [showOptionsSheet, setShowOptionsSheet] = useState(false);
  const [toastMsg, setToastMsg] = useState(null);

  // Pagination & Infinite Scroll States
  const [videoPage, setVideoPage] = useState(1);
  const [shortsPage, setShortsPage] = useState(1);
  const [isFetchingMore, setIsFetchingMore] = useState(false);
  const [hasMoreVideos, setHasMoreVideos] = useState(true);
  const [hasMoreShorts, setHasMoreShorts] = useState(true);

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 2500);
  };

  const loadMoreVideos = async () => {
    if (isFetchingMore || !hasMoreVideos || isLoading) return;
    setIsFetchingMore(true);
    const nextPage = videoPage + 1;
    try {
      const more = await fetchMoreChannelVideos(channelObj.name, nextPage);
      if (more && more.length > 0) {
        setChannelContent(prev => {
          const existingIds = new Set(prev.videos.map(v => v.id));
          const fresh = more.filter(v => !existingIds.has(v.id));
          if (fresh.length === 0) {
            setHasMoreVideos(false);
            return prev;
          }
          return {
            ...prev,
            videos: [...prev.videos, ...fresh]
          };
        });
        setVideoPage(nextPage);
      } else {
        setHasMoreVideos(false);
      }
    } catch (e) {
      console.warn('Failed to load more channel videos:', e);
    } finally {
      setIsFetchingMore(false);
    }
  };

  const loadMoreShorts = async () => {
    if (isFetchingMore || !hasMoreShorts || isLoading) return;
    setIsFetchingMore(true);
    const nextPage = shortsPage + 1;
    try {
      const more = await fetchMoreChannelShorts(channelObj.name, nextPage);
      if (more && more.length > 0) {
        setChannelContent(prev => {
          const existingIds = new Set(prev.shorts.map(s => s.id));
          const fresh = more.filter(s => !existingIds.has(s.id));
          if (fresh.length === 0) {
            setHasMoreShorts(false);
            return prev;
          }
          return {
            ...prev,
            shorts: [...prev.shorts, ...fresh]
          };
        });
        setShortsPage(nextPage);
      } else {
        setHasMoreShorts(false);
      }
    } catch (e) {
      console.warn('Failed to load more channel shorts:', e);
    } finally {
      setIsFetchingMore(false);
    }
  };

  const handleScroll = (e) => {
    const target = e.currentTarget;
    if (!target) return;
    const { scrollTop, scrollHeight, clientHeight } = target;
    if (scrollHeight - (scrollTop + clientHeight) < 450) {
      if (currentTab === 'videos' || currentTab === 'home') {
        loadMoreVideos();
      } else if (currentTab === 'shorts') {
        loadMoreShorts();
      }
    }
  };

  // Fetch real channel content (videos + shorts + metadata)
  useEffect(() => {
    let isMounted = true;
    queueMicrotask(() => {
      if (isMounted) setIsLoading(true);
    });
    fetchChannelContent(channelObj.name)
      .then((content) => {
        if (isMounted) {
          setChannelContent(content || { videos: [], shorts: [], channelInfo: null });
          setIsLoading(false);
        }
      })
      .catch(() => {
        if (isMounted) {
          setChannelContent({ videos: [], shorts: [], channelInfo: null });
          setIsLoading(false);
        }
      });
    return () => { isMounted = false; };
  }, [channelObj.name]);

  const videos = channelContent.videos || [];
  const shorts = channelContent.shorts || [];
  const info = channelContent.channelInfo;

  // Filter content by search query if user is searching within the channel
  const filteredVideos = channelSearchQuery.trim()
    ? videos.filter(v => v.title?.toLowerCase().includes(channelSearchQuery.toLowerCase()))
    : videos;

  const filteredShorts = channelSearchQuery.trim()
    ? shorts.filter(s => s.title?.toLowerCase().includes(channelSearchQuery.toLowerCase()))
    : shorts;

  const hasVideos = filteredVideos.length > 0;
  const hasShorts = filteredShorts.length > 0;

  // Dynamically compute available tabs: NO mock tabs, only real sections with content
  const availableTabs = useMemo(() => {
    const list = [];
    if (hasVideos || hasShorts) {
      list.push({ id: 'home', label: 'Home' });
    }
    if (hasVideos) {
      list.push({ id: 'videos', label: 'Videos' });
    }
    if (hasShorts) {
      list.push({ id: 'shorts', label: 'Shorts' });
    }
    list.push({ id: 'about', label: 'About' });
    return list;
  }, [hasVideos, hasShorts]);

  // Derive valid active tab directly during render
  const currentTab = useMemo(() => {
    if (availableTabs.some(t => t.id === activeTab)) {
      return activeTab;
    }
    return availableTabs[0]?.id || 'about';
  }, [availableTabs, activeTab]);

  const handle = `@${channelObj.name.toLowerCase().replace(/[\s\-_]+/g, '-')}`;
  const bannerUrl = info?.banner || null;
  const subscribersText = info?.subscribers || channelObj.subscribers || 'Creator';
  const bioText = info?.description || '';

  const handleToggleSub = () => {
    const next = toggleSubscription(channelObj);
    setIsSubscribed(next);
  };

  const handleShareChannel = () => {
    const channelUrl = `https://youtube.com/${handle}`;
    if (navigator.share) {
      navigator.share({ title: channelObj.name, url: channelUrl }).catch(() => {});
    } else {
      navigator.clipboard?.writeText(channelUrl);
      showToast('Channel link copied to clipboard!');
    }
    setShowOptionsSheet(false);
  };

  return (
    <div className="yt-channel-page">
      {/* Toast Notification */}
      {toastMsg && (
        <div className="yt-clean-toast">
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Top Header Bar */}
      <div className="yt-channel-top-nav safe-channel-top">
        <button className="yt-icon-btn" onClick={onClose} title="Back">
          <ArrowLeft size={22} />
        </button>

        {isSearchingChannel ? (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', marginLeft: 8 }}>
            <input 
              type="text" 
              placeholder={`Search in ${channelObj.name}...`}
              value={channelSearchQuery}
              onChange={(e) => setChannelSearchQuery(e.target.value)}
              autoFocus
              style={{
                width: '100%',
                background: '#222',
                border: 'none',
                borderRadius: 18,
                padding: '6px 14px',
                color: '#fff',
                fontSize: 14,
                outline: 'none'
              }}
            />
            <button className="yt-icon-btn" onClick={() => { setIsSearchingChannel(false); setChannelSearchQuery(''); }} style={{ marginLeft: 6 }}>
              <X size={18} />
            </button>
          </div>
        ) : (
          <>
            <span style={{ fontSize: 16, fontWeight: 700, marginLeft: 8, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {channelObj.name}
            </span>
            <div style={{ flex: 1 }} />
            <button className="yt-icon-btn" onClick={() => setIsSearchingChannel(true)} title="Search channel">
              <Search size={22} />
            </button>
            <button className="yt-icon-btn" onClick={() => setShowOptionsSheet(true)} title="Channel options">
              <MoreVertical size={22} />
            </button>
          </>
        )}
      </div>

      <div className="yt-channel-scroll-area" onScroll={handleScroll}>
        {/* Banner */}
        {bannerUrl&&<div className="yt-channel-banner-wrap" style={{ background: 'linear-gradient(135deg, #141414 0%, #000000 100%)' }}>
          {bannerUrl ? (
            <img 
              src={bannerUrl} 
              alt="Channel banner" 
              className="yt-channel-banner"
              onError={(e) => {
                e.target.style.display = 'none';
              }}
            />
          ) : (
            <div style={{ width: '100%', height: '100%' }} />
          )}
        </div>}

        {/* Channel Info */}
        <div className="yt-channel-meta-container">
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <img 
              src={channelObj.avatar} 
              alt={channelObj.name} 
              className="yt-channel-big-avatar" 
              onError={(e) => {
                e.currentTarget.onerror = null;
                e.currentTarget.src = DEFAULT_AVATAR_FALLBACK;
              }}
            />
            <div style={{ flex: 1 }}>
              <div className="yt-channel-title-row">
                <h1 className="yt-channel-name-heading">{channelObj.name}</h1>

              </div>
              <p className="yt-channel-subtext">{handle}</p>
              <p className="yt-channel-subtext">
                {subscribersText} {videos.length > 0 ? `• ${videos.length} videos` : ''}
              </p>
            </div>
          </div>

          <p className="yt-channel-bio">
            {bioText}
          </p>

          <div className="yt-channel-links-row">
            <Link2 size={14} />
            <span style={{ fontWeight: 500 }}>youtube.com/{handle}</span>
          </div>

          <div className="yt-channel-action-buttons-row">
            <button 
              className={`yt-channel-pill-btn ${isSubscribed ? 'subbed' : ''}`}
              onClick={handleToggleSub}
            >
              <Bell size={16} fill={isSubscribed ? 'currentColor' : 'none'} />
              <span>{isSubscribed ? 'Subscribed' : 'Subscribe'}</span>
              <ChevronDown size={14} />
            </button>
          </div>
        </div>

        {/* Dynamic Navigation Tabs (Only real sections with content appear) */}
        {availableTabs.length > 1 && (
          <div className="yt-channel-tabs-slider">
            {availableTabs.map((tab) => (
              <button
                key={tab.id}
                className={`yt-channel-tab-item ${currentTab === tab.id ? 'active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}

        {/* Tab 1: HOME (Featured content, Shorts shelf, and Latest uploads) */}
        {currentTab === 'home' && (
          <div style={{ paddingBottom: 24 }}>
            {isLoading && (
              <div style={{ textAlign: 'center', padding: '30px 20px', color: 'var(--yt-text-secondary)' }}>
                Loading content from {channelObj.name}...
              </div>
            )}

            {/* Horizontal Shorts Shelf on Channel Home */}
            {!isLoading && hasShorts && (
              <div style={{ padding: '16px 0 10px 0' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 16px 10px 16px' }}>
                  <h3 style={{ fontSize: 16, fontWeight: 700, color: '#fff', margin: 0 }}>Shorts</h3>
                  {availableTabs.some(t => t.id === 'shorts') && (
                    <button 
                      onClick={() => setActiveTab('shorts')}
                      style={{ background: 'none', border: 'none', color: 'var(--yt-text-secondary)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
                    >
                      View all
                    </button>
                  )}
                </div>
                <div style={{
                  display: 'flex',
                  gap: 10,
                  overflowX: 'auto',
                  padding: '0 16px',
                  scrollbarWidth: 'none',
                  WebkitOverflowScrolling: 'touch'
                }}>
                  {filteredShorts.map((short) => (
                    <div
                      key={short.id}
                      onClick={() => onSelectShort && onSelectShort({
                        ...short,
                        channel: { name: channelObj.name, avatar: channelObj.avatar }
                      })}
                      style={{
                        flexShrink: 0,
                        width: 140,
                        cursor: 'pointer'
                      }}
                    >
                      <div style={{
                        position: 'relative',
                        width: 140,
                        height: 240,
                        borderRadius: 12,
                        overflow: 'hidden',
                        background: '#1a1a1a'
                      }}>
                        <img
                          src={short.thumbnail}
                          alt={short.title}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          loading="lazy"
                        />
                        <div style={{
                          position: 'absolute',
                          inset: 0,
                          background: 'linear-gradient(to top, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0) 50%)'
                        }} />
                        <div style={{
                          position: 'absolute',
                          bottom: 8,
                          left: 8,
                          right: 8,
                          zIndex: 2
                        }}>
                          <p style={{
                            color: '#fff',
                            fontSize: 12,
                            fontWeight: 600,
                            margin: 0,
                            lineHeight: 1.3,
                            display: '-webkit-box',
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: 'vertical',
                            overflow: 'hidden'
                          }}>
                            {short.title}
                          </p>
                          <span style={{ color: '#aaa', fontSize: 11, marginTop: 3, display: 'block' }}>
                            {short.views || 'Short'}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Videos List on Channel Home */}
            {!isLoading && hasVideos && (
              <div style={{ padding: '8px 16px 0 16px' }}>
                <h3 style={{ fontSize: 16, fontWeight: 700, color: '#fff', margin: '8px 0 12px 0' }}>Videos</h3>
                <div className="yt-channel-videos-horizontal-list">
                  {filteredVideos.map((vid) => (
                    <div 
                      key={vid.id} 
                      className="yt-channel-video-row-card"
                      onClick={() => onSelectVideo({ ...vid, channel: { name: channelObj.name, avatar: channelObj.avatar } })}
                    >
                      <div className="yt-row-thumb-box">
                        <img src={vid.thumbnail} alt={vid.title} />
                        <span className="yt-row-duration">{vid.duration || '10:00'}</span>
                      </div>
                      <div className="yt-row-details">
                        <h4 className="yt-row-video-title">{vid.title}</h4>
                        <p className="yt-row-meta">{channelObj.name}</p>
                        <p className="yt-row-meta">{vid.views || '120K'} views • {vid.timestamp || 'Recently'}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Bottom Infinite Loading Spinner on Home */}
            {isFetchingMore && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px 0', color: 'var(--yt-text-secondary)', gap: 8 }}>
                <div className="feed-spinner" style={{ width: 20, height: 20 }} />
                <span style={{ fontSize: 12 }}>Loading more...</span>
              </div>
            )}

            {!isLoading && !hasVideos && !hasShorts && (
              <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--yt-text-secondary)' }}>
                No uploads found for this channel.
              </div>
            )}
          </div>
        )}

        {/* Tab 2: VIDEOS (Dedicated list of real uploaded videos) */}
        {currentTab === 'videos' && (
          <div className="yt-channel-videos-horizontal-list" style={{ padding: '8px 16px 24px 16px' }}>
            {filteredVideos.map((vid) => (
              <div 
                key={vid.id} 
                className="yt-channel-video-row-card"
                onClick={() => onSelectVideo({ ...vid, channel: { name: channelObj.name, avatar: channelObj.avatar } })}
              >
                <div className="yt-row-thumb-box">
                  <img src={vid.thumbnail} alt={vid.title} />
                  <span className="yt-row-duration">{vid.duration || '10:00'}</span>
                </div>
                <div className="yt-row-details">
                  <h4 className="yt-row-video-title">{vid.title}</h4>
                  <p className="yt-row-meta">{channelObj.name}</p>
                  <p className="yt-row-meta">{vid.views || '120K'} views • {vid.timestamp || 'Recently'}</p>
                </div>
              </div>
            ))}
            {isFetchingMore && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px 0', color: 'var(--yt-text-secondary)', gap: 8 }}>
                <div className="feed-spinner" style={{ width: 20, height: 20 }} />
                <span style={{ fontSize: 12 }}>Loading more videos...</span>
              </div>
            )}
          </div>
        )}

        {/* Tab 3: SHORTS (Dedicated 3-column Shorts grid) */}
        {currentTab === 'shorts' && (
          <div className="yt-channel-shorts-grid" style={{ padding: '12px 16px 30px 16px' }}>
            {filteredShorts.map((short) => (
              <div
                key={short.id}
                className="yt-channel-short-card"
                onClick={() => onSelectShort && onSelectShort({
                  ...short,
                  channel: { name: channelObj.name, avatar: channelObj.avatar }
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
                  <p className="yt-channel-short-title">{short.title}</p>
                  <span className="yt-channel-short-views">{short.views || 'Short'}</span>
                </div>
              </div>
            ))}
            {isFetchingMore && (
              <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px 0', color: 'var(--yt-text-secondary)', gap: 8 }}>
                <div className="feed-spinner" style={{ width: 20, height: 20 }} />
                <span style={{ fontSize: 12 }}>Loading more shorts...</span>
              </div>
            )}
          </div>
        )}

        {/* Tab 4: ABOUT (Real channel details) */}
        {currentTab === 'about' && (
          <div style={{ padding: '16px 20px 40px 20px', color: '#ccc', fontSize: 14, lineHeight: 1.6 }}>
            <h3 style={{ color: '#fff', fontSize: 16, marginBottom: 8 }}>About {channelObj.name}</h3>
            <p>{bioText}</p>
            <div style={{ marginTop: 16, borderTop: '1px solid #333', paddingTop: 14 }}>
              <p style={{ color: 'var(--yt-text-secondary)', fontSize: 13 }}>Channel link: https://youtube.com/{handle}</p>
              <p style={{ color: 'var(--yt-text-secondary)', fontSize: 13, marginTop: 4 }}>Subscribers: {subscribersText}</p>
              {videos.length > 0 && (
                <p style={{ color: 'var(--yt-text-secondary)', fontSize: 13, marginTop: 4 }}>Uploaded videos: {videos.length}</p>
              )}
              {shorts.length > 0 && (
                <p style={{ color: 'var(--yt-text-secondary)', fontSize: 13, marginTop: 4 }}>Uploaded shorts: {shorts.length}</p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Channel Options Bottom Sheet */}
      {showOptionsSheet && (
        <div className="yt-sheet-backdrop" onClick={() => setShowOptionsSheet(false)}>
          <div className="yt-bottom-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle-bar" />
            <div className="sheet-header-row">
              <span className="sheet-title">{channelObj.name}</span>
              <button className="sheet-close-btn" onClick={() => setShowOptionsSheet(false)}>
                <X size={20} />
              </button>
            </div>
            <div style={{ padding: '8px 0 20px 0' }}>
              <button className="create-action-row" onClick={handleShareChannel}>
                <Link2 size={20} />
                <span>Share channel</span>
              </button>
              <button className="create-action-row" onClick={handleToggleSub}>
                <Bell size={20} />
                <span>{isSubscribed ? 'Unsubscribe' : 'Subscribe'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
