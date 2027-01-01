import {getAppSettings} from '../services/storageService'
import {privateMode} from '../services/profiles'
import React, { useState, useEffect } from 'react';
import { Home, Music, FolderHeart } from 'lucide-react';
import { getUserProfile, DEFAULT_AVATAR, DEFAULT_AVATAR_FALLBACK } from '../services/storageService';

export default function BottomNav({ activeTab, onTabChange }) {
  const [profile, setProfile] = useState(getUserProfile);

  useEffect(() => {
    const handleUpdate = (e) => {
      if (e && e.detail) {
        setProfile(e.detail);
      } else {
        setProfile(getUserProfile());
      }
    };
    window.addEventListener('focus', handleUpdate);
    window.addEventListener('storage', handleUpdate);
    window.addEventListener('tubeyoux_profile_updated', handleUpdate);
    return () => {
      window.removeEventListener('focus', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
      window.removeEventListener('tubeyoux_profile_updated', handleUpdate);
    };
  }, []);
  return (
    <nav className="yt-bottom-nav" aria-label="Main navigation">
      {/* Home Tab */}
      <button 
        className={`nav-tab-item ${activeTab === 'home' ? 'active' : ''}`}
        aria-label="Home" aria-current={activeTab==='home'?'page':undefined} onClick={()=>onTabChange('home')}
      >
        <Home size={22} strokeWidth={activeTab === 'home' ? 2.5 : 1.8} />
        <span>Home</span>
      </button>

      {!getAppSettings().hideMusic && <button className={'nav-tab-item '+(activeTab==='music'?'active':'')} aria-label="Music" aria-current={activeTab==='music'?'page':undefined} onClick={()=>onTabChange('music')}><Music size={22}/><span>Music</span></button>}
      {/* Shorts Tab */}
      {!getAppSettings().hideShorts && <button 
        className={`nav-tab-item ${activeTab === 'shorts' ? 'active' : ''}`}
        aria-label="Shorts" aria-current={activeTab==='shorts'?'page':undefined} onClick={()=>onTabChange('shorts')}
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill={activeTab === 'shorts' ? '#ff0000' : 'currentColor'}>
          <path d="M17.77 10.32L16.27 9.42L17.77 8.52C19.72 7.35 20.37 4.85 19.2 2.9C18.03 0.95 15.53 0.3 13.58 1.47L5.58 6.27C4.19 7.1 3.32 8.6 3.25 10.22C3.18 11.84 3.92 13.4 5.23 14.33L6.73 15.23L5.23 16.13C3.28 17.3 2.63 19.8 3.8 21.75C4.97 23.7 7.47 24.35 9.42 23.18L17.42 18.38C18.81 17.55 19.68 16.05 19.75 14.43C19.82 12.81 19.08 11.25 17.77 10.32ZM10 15V9L15 12L10 15Z" />
        </svg>
        <span>Shorts</span>
      </button>}

      {/* Subscriptions Tab */}
      {!getAppSettings().hideSubscriptions && <button 
        className={`nav-tab-item ${activeTab === 'subscriptions' ? 'active' : ''}`}
        aria-label="Subscriptions" aria-current={activeTab==='subscriptions'?'page':undefined} onClick={()=>onTabChange('subscriptions')}
      >
        <FolderHeart size={22} strokeWidth={activeTab === 'subscriptions' ? 2.5 : 1.8} />
        <span>Subs</span>
      </button>}

      {/* You Tab */}
      <button 
        className={`nav-tab-item ${activeTab === 'you' ? 'active' : ''}`}
        aria-label="You" aria-current={activeTab==='you'?'page':undefined} onClick={()=>onTabChange('you')}
      >
        <img 
          src={profile.avatar || DEFAULT_AVATAR} 
          alt={profile.name || 'You'} 
          className="nav-user-avatar" 
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = DEFAULT_AVATAR_FALLBACK;
          }}
        />
        <span>{privateMode?'Private':'You'}</span>
      </button>
    </nav>
  );
}
