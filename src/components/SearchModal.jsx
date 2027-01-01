import {secureGetSync,secureSetSync} from '../services/secureStorage'
import React, { useState, useRef } from 'react';
import { ArrowLeft, Search, X, History, Loader2 } from 'lucide-react';
import { searchYouTubeLive } from '../services/youtubeApi';
import VideoCard from './VideoCard';
import { getWatchHistory,getSubscriptions,toggleSubscription, isChannelSubscribed } from '../services/storageService';

export default function SearchModal({ onClose, onSelectVideo, onOpenChannel, onSelectShort }) {
  const [filter,setFilter]=useState('All')
  const input=useRef(null)
  const [query, setQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [results, setLiveResults] = useState({ videos: [], channels: [], shorts: [] });
  const [searchHistory,setSearchHistory]=useState(()=>secureGetSync('tubeyoux_search_history',[]))

  const categories=['Videos','Shorts','Channels'].filter(k=>results[k.toLowerCase()].length)
  const liveResults=Object.fromEntries(['videos','shorts','channels'].map(k=>[k,filter==='All'||filter.toLowerCase()===k?results[k]:[]]))
  const choices=React.useMemo(()=>[...new Set([...searchHistory,...getSubscriptions().map(c=>c.name),...getWatchHistory().map(v=>v.title)].filter(Boolean))],[searchHistory])
  const debounceTimerRef = useRef(null);

  // Save search to history
  const addToHistory = (term) => {
    if (!term || !term.trim()) return;
    const clean = term.trim();
    const updated = [clean, ...searchHistory.filter(h => h.toLowerCase() !== clean.toLowerCase())].slice(0, 15);
    setSearchHistory(updated);
    try {
      secureSetSync('tubeyoux_search_history',updated);
    } catch {}
  };

  // Delete search item from history
  const deleteHistoryItem = (itemToDelete, e) => {
    e.stopPropagation();
    const updated = searchHistory.filter(h => h !== itemToDelete);
    setSearchHistory(updated);
    try {
      secureSetSync('tubeyoux_search_history',updated);
    } catch {}
  };

  const clearAllHistory = () => {
    setSearchHistory([]);
    try {
      secureSetSync('tubeyoux_search_history',[]);
    } catch {}
  };

  // Trigger live YouTube search
  const request = useRef(0);
  React.useEffect(()=>()=>{clearTimeout(debounceTimerRef.current);request.current++},[])
  const performSearch = async (searchTerm, remember=true) => {
    clearTimeout(debounceTimerRef.current)
    const seq=++request.current
    if (!searchTerm || !searchTerm.trim()) {
      setLiveResults({ videos: [], channels: [], shorts: [] });
      setIsLoading(false);
      return;
    }

    if(remember){addToHistory(searchTerm);input.current?.blur()}
    setFilter('All')
    setIsLoading(true);

    try {
      const data = await searchYouTubeLive(searchTerm); if(seq!==request.current)return;
      setLiveResults(data || { videos: [], channels: [], shorts: [] });
    } catch (e) {
      if(seq!==request.current)return; console.warn("Search error:", e);
      setLiveResults({isError:true, videos: [], channels: [], shorts: [] });
    } finally {
      if(seq===request.current)setIsLoading(false);
    }
  };

  const handleQueryChange = (text) => {
    request.current++; setQuery(text);
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    setIsLoading(!!text.trim())
    debounceTimerRef.current = setTimeout(() => {
      performSearch(text,false);
    }, 450);
  };

  const handleSelectSuggestion = (text) => {
    request.current++; setQuery(text);
    performSearch(text);
  };

  const handleSelectShort = (short) => {
    if (onSelectShort) {
      onSelectShort(short);
    } else {
      onSelectVideo(short);
    }
    onClose();
  };

  const handleChannelClick = (channel) => {
    if (onOpenChannel) {
      onOpenChannel(channel);
      onClose();
    } else {
      handleSelectSuggestion(channel.name);
    }
  };

  return (
    <div className="yt-search-overlay">
      {/* Top Search Bar */}
      <div className="search-header safe-search-top">
        <button 
          className="yt-icon-btn" 
          onClick={onClose}
          title="Back"
        >
          <ArrowLeft size={22} />
        </button>

        <div className="search-input-box">

          <input
            ref={input} type="text" enterKeyHint="search" aria-label="Search NeXTube"
            placeholder="Videos, Shorts and channels"
            value={query}
            autoFocus
            onChange={(e) => handleQueryChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
                performSearch(query);
              }
            }}
          />
          {query.length > 0 && (
            <button 
              type="button" 
              className="sheet-close-btn" aria-label="Clear search" 
              onClick={() => {
                clearTimeout(debounceTimerRef.current); request.current++; setIsLoading(false); setQuery('');input.current?.focus();
                setLiveResults({ videos: [], channels: [], shorts: [] });
              }}
            >
              <X size={18} />
            </button>
          )}
        </div>

        <button 
          className="yt-icon-btn" 
          onClick={()=>performSearch(query)} disabled={!query.trim()}
          title="Search"
        >
          <Search size={21} />
        </button>
      </div>

      {/* Loading Indicator */}
      {isLoading && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '24px 0', color: 'var(--yt-text-secondary)' }}>
          <Loader2 size={24} className="spin-disc" style={{ animationDuration: '1s' }} />
          <span style={{ fontSize: 13 }}>Searching...</span>
        </div>
      )}

      {/* Search Results */}
      <div className="search-chips">{query.trim() && choices.filter(x=>x.toLowerCase().includes(query.trim().toLowerCase())&&x!==query).slice(0,4).map(x=><button key={x} onClick={()=>handleSelectSuggestion(x)}>{x}</button>)}</div>
      {!isLoading && query.trim() && categories.length>1 && <div className="search-chips">
        {['All',...categories].map(k=><button key={k} aria-pressed={filter===k} onClick={()=>setFilter(k)}>{k}</button>)}
      </div>}
      {isLoading ? null : query.trim() && results.isError ?
        <div className="query-empty" role="alert">Couldn’t load results.<button onClick={()=>performSearch(query)}>Retry</button></div>
        : query.trim().length > 0 ? (
        <div key={filter} style={{ flex: 1, overflowY: 'auto', padding: '10px 0 30px 0' }}>
          {/* Channels SECTION */}
          {liveResults.channels.length > 0 && (
            <div style={{ padding: '0 14px 16px 14px', borderBottom: '1px solid var(--yt-border-subtle)' }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--yt-text-secondary)', marginBottom: 12 }}>
                Channels
              </div>
              {liveResults.channels.map((ch) => {
                const subbed = isChannelSubscribed(ch.name);
                return (
                  <div 
                    key={ch.id} 
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, cursor: 'pointer' }}
                    onClick={() => handleChannelClick(ch)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <img 
                        src={ch.avatar} 
                        alt={ch.name} 
                        style={{ width: 48, height: 48, borderRadius: '50%', objectFit: 'cover' }} 
                      />
                      <div>
                        <h4 style={{ fontSize: 15, fontWeight: 600 }}>{ch.name}</h4>
                        <p style={{ fontSize: 12, color: 'var(--yt-text-secondary)' }}>{ch.subscribers}</p>
                      </div>
                    </div>
                    <button 
                      className={`yt-subscribed-pill-btn ${subbed ? 'subbed' : ''}`} 
                      style={{ padding: '6px 14px', fontSize: 12 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSubscription(ch);setLiveResults(prev=>({...prev}));
                      }}
                    >
                      {subbed ? 'Subscribed' : 'Subscribe'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* SHORTS SECTION */}
          {liveResults.shorts.length > 0 && (
            <div style={{ padding: '14px', borderBottom: '1px solid var(--yt-border-subtle)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14, fontWeight: 700, marginBottom: 10 }}>
                <span style={{ color: 'var(--yt-red)' }}>⚡</span>
                <span>Shorts</span>
              </div>
              <div className="shorts-grid-scroll">
                {liveResults.shorts.map((short) => (
                  <div 
                    key={short.id} 
                    className="short-shelf-card"
                    onClick={() => handleSelectShort(short)}
                  >
                    <img src={short.thumbnail} alt={short.title} className="short-shelf-thumb" />
                    <div className="short-shelf-info">
                      <h5 className="short-shelf-card-title">{short.title}</h5>
                      <p className="short-shelf-views">{short.views}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* VIDEOS SECTION */}
          <div style={{ paddingTop: 8 }}>
            {liveResults.videos.length > 0 ? (
              liveResults.videos.map((video) => (
                <VideoCard 
                  key={video.id} 
                  video={video} 
                  onSelectVideo={(v) => {
                    onSelectVideo(v);
                    onClose();
                  }} 
                />
              ))
            ) : (
              liveResults.channels.length === 0 && liveResults.shorts.length === 0 && (
                <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--yt-text-secondary)' }}>
                  <Search size={40} style={{ opacity: 0.4, marginBottom: 12 }} />
                  <p>No results found for "{query}"</p>
                </div>
              )
            )}
          </div>
        </div>
      ) : (
        /* SAVED Recent searches */
        <div className="search-suggestions-list">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 18px 4px 18px' }}>
            <span style={{ fontSize: 12, color: 'var(--yt-text-secondary)', fontWeight: 600 }}>
              Recent searches
            </span>
            {searchHistory.length > 0 && (
              <button 
                onClick={clearAllHistory}
                style={{ background: 'none', border: 'none', color: 'var(--yt-blue)', fontSize: 12, cursor: 'pointer' }}
              >
                Clear all
              </button>
            )}
          </div>

          {!searchHistory.length && <div className="query-empty"><History size={30}/>Your searches will appear here.</div>}
          {searchHistory.map((item, idx) => (
            <div 
              key={idx} 
              className="search-suggestion-item"
              onClick={() => handleSelectSuggestion(item)}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, flex: 1, minWidth: 0 }}>
                <History size={18} color="var(--yt-text-secondary)" style={{ flexShrink: 0 }} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {item}
                </span>
              </div>

              {/* Delete button from search history */}
              <button 
                className="yt-icon-btn"
                style={{ padding: 6, color: 'var(--yt-text-secondary)' }}
                onClick={(e) => deleteHistoryItem(item, e)}
                title="Remove from history"
              >
                <X size={16} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
