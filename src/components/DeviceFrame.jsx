import React from 'react';
import { Smartphone, Monitor, Wifi, Battery } from 'lucide-react';
import { Capacitor } from '@capacitor/core';

export default function DeviceFrame({ 
  children, 
  deviceMode, 
  onToggleDeviceMode 
}) {
  const isNative = Capacitor.isNativePlatform();

  // On physical mobile devices (Android / iOS), render 100% full-bleed native
  if (isNative) {
    return (
      <div 
        className="mobile-wrapper native-mode"
        style={{ 
          width: '100vw', 
          height: '100vh', 
          maxHeight: '100vh',
          display: 'flex', 
          flexDirection: 'column', 
          position: 'relative', 
          background: 'var(--yt-bg)',
          overflow: 'hidden'
        }}
      >
        {children}
      </div>
    );
  }

  return (
    <div className="app-container">
      {/* Top Device Viewport Switcher Toolbar (Desktop only) */}
      <div className="device-switcher-bar">
        <button 
          className={`device-switcher-btn ${deviceMode === 'phone' ? 'active' : ''}`}
          onClick={() => onToggleDeviceMode('phone')}
        >
          <Smartphone size={15} />
          <span>iPhone 16 Pro View</span>
        </button>

        <button 
          className={`device-switcher-btn ${deviceMode === 'fullscreen' ? 'active' : ''}`}
          onClick={() => onToggleDeviceMode('fullscreen')}
        >
          <Monitor size={15} />
          <span>Fullscreen Web</span>
        </button>
      </div>

      {/* Main Mobile App Wrapper */}
      <div className={`mobile-wrapper ${deviceMode === 'phone' ? 'device-mode' : 'fullscreen-mode'}`}>
        {/* iOS Status Bar (Visible in phone mode) */}
        {deviceMode === 'phone' && (
          <div className="mobile-status-bar">
            <span>9:41</span>
            
            {/* Dynamic Island */}
            <div className="dynamic-island">
              <div className="island-camera" />
              <div className="island-sensor" />
            </div>

            <div className="status-right-icons">
              <span style={{ fontSize: 11, fontWeight: 700 }}>5G</span>
              <Wifi size={14} strokeWidth={2.5} />
              <Battery size={16} strokeWidth={2.5} />
            </div>
          </div>
        )}

        {/* The Mobile App Inner Content */}
        {children}

        {/* iOS Home Indicator */}
        {deviceMode === 'phone' && <div className="home-indicator" />}
      </div>
    </div>
  );
}
