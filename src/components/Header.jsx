import React from 'react';
import { Bell, Search } from 'lucide-react';
import logoMark from '../assets/nextube-mark.png';

export default function Header({ onOpenSearch, onOpenNotifications, onTabChange, unreadCount }) {
  return (
    <header className="yt-header nextube-header">
      {/* NeXTube Custom Brand Logo */}
      <div className="nextube-logo-box" onClick={() => onTabChange('home')}>
        <img src={logoMark} alt="NeXTube" className="nextube-header-icon" />
        <div className="nextube-brand-text">
          <span className="brand-accent">NeX</span><span className="brand-main">Tube</span>
        </div>
      </div>

      {/* Header Actions: Notifications & Search moved to far right */}
      <div className="yt-header-actions">
        <button 
          className="yt-icon-btn" 
          title="Notifications"
          onClick={onOpenNotifications}
        >
          <Bell size={20} strokeWidth={2} />
          {unreadCount > 0 && <span className="yt-icon-badge">{unreadCount}</span>}
        </button>

        <button 
          className="yt-icon-btn" 
          title="Search"
          onClick={onOpenSearch}
        >
          <Search size={20} strokeWidth={2.2} />
        </button>
      </div>
    </header>
  );
}
