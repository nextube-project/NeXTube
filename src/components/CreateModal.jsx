import React, { useState, useRef } from 'react';
import { X, Video, UploadCloud, Radio, Edit3 } from 'lucide-react';
import { addUserVideo, addUserPost } from '../services/storageService';

export default function CreateModal({ onClose, onVideoCreated }) {
  const [subView, setSubView] = useState('menu'); // 'menu' | 'upload_details' | 'post' | 'live'
  const [selectedFile, setSelectedFile] = useState(null);
  const [videoTitle, setVideoTitle] = useState('');
  const [postContent, setPostContent] = useState('');
  const [liveStreamActive, setLiveStreamActive] = useState(false);
  const [toastMsg, setToastMsg] = useState(null);

  const fileInputRef = useRef(null);
  const liveVideoRef = useRef(null);
  const liveMediaStreamRef = useRef(null);

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 2500);
  };

  const handleSelectUpload = () => {
    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
      setVideoTitle(file.name.replace(/\.[^/.]+$/, ''));
      setSubView('upload_details');
    }
  };

  const handlePublishVideo = (isShort = false) => {
    if (!selectedFile) return;
    const url = URL.createObjectURL(selectedFile);
    const newVideo = {
      title: videoTitle.trim() || 'My Uploaded Video',
      videoUrl: url,
      thumbnail: '',
      duration: isShort ? '0:30' : '03:45',
      category: isShort ? 'Shorts' : 'All',
      description: 'Uploaded directly on this device with NeXTube.'
    };
    addUserVideo(newVideo);
    if (onVideoCreated) onVideoCreated(newVideo);
    showToast('Video published successfully!');
    setTimeout(() => onClose(), 800);
  };

  const handlePublishPost = () => {
    if (!postContent.trim()) return;
    addUserPost(postContent);
    showToast('Post published to Community!');
    setTimeout(() => onClose(), 800);
  };

  const handleStartLive = async () => {
    setSubView('live');
    try {
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        liveMediaStreamRef.current = stream;
        if (liveVideoRef.current) {
          liveVideoRef.current.srcObject = stream;
        }
        setLiveStreamActive(true);
      }
    } catch (err) {
      console.warn("Camera access denied or unavailable:", err);
      setLiveStreamActive(false);
    }
  };

  const handleStopLive = () => {
    if (liveMediaStreamRef.current) {
      liveMediaStreamRef.current.getTracks().forEach(track => track.stop());
      liveMediaStreamRef.current = null;
    }
    setLiveStreamActive(false);
    setSubView('menu');
  };

  return (
    <div className="yt-sheet-backdrop" onClick={onClose}>
      <div className="yt-bottom-sheet" onClick={(e) => e.stopPropagation()} style={{ maxHeight: '85%' }}>
        <div className="sheet-handle-bar" />

        {/* Hidden File Picker */}
        <input 
          ref={fileInputRef}
          type="file" 
          accept="video/*" 
          style={{ display: 'none' }}
          onChange={handleFileChange}
        />

        {/* Toast */}
        {toastMsg && (
          <div style={{
            position: 'absolute',
            top: -45,
            left: '50%',
            transform: 'translateX(-50%)',
            background: '#222',
            color: '#fff',
            padding: '8px 16px',
            borderRadius: 20,
            fontSize: 13,
            border: '1px solid #444',
            zIndex: 100
          }}>
            {toastMsg}
          </div>
        )}

        {/* Header */}
        <div className="sheet-header-row">
          <div className="sheet-title">
            {subView === 'menu' && 'Create'}
            {subView === 'upload_details' && 'Upload Video'}
            {subView === 'post' && 'Create a Post'}
            {subView === 'live' && 'Go Live Preview'}
          </div>
          <button className="sheet-close-btn" onClick={() => {
            if (liveStreamActive) handleStopLive();
            onClose();
          }}>
            <X size={20} />
          </button>
        </div>

        {/* 1. MAIN ACTIONS MENU */}
        {subView === 'menu' && (
          <div style={{ padding: '8px 0 20px 0' }}>
            <button className="create-action-row" onClick={handleSelectUpload}>
              <div className="create-icon-bubble" style={{ background: '#3ea6ff22', color: '#3ea6ff' }}>
                <UploadCloud size={20} />
              </div>
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontWeight: 600 }}>Upload a video</div>
                <div style={{ fontSize: 12, color: 'var(--yt-text-secondary)' }}>Select any video file from device</div>
              </div>
            </button>

            <button className="create-action-row" onClick={handleSelectUpload}>
              <div className="create-icon-bubble" style={{ background: '#ff000022', color: '#ff0000' }}>
                <Video size={20} />
              </div>
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontWeight: 600 }}>Create a Short</div>
                <div style={{ fontSize: 12, color: 'var(--yt-text-secondary)' }}>Upload vertical video under 60 seconds</div>
              </div>
            </button>

            <button className="create-action-row" onClick={handleStartLive}>
              <div className="create-icon-bubble" style={{ background: '#2ba64022', color: '#2ba640' }}>
                <Radio size={20} />
              </div>
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontWeight: 600 }}>Go live</div>
                <div style={{ fontSize: 12, color: 'var(--yt-text-secondary)' }}>Launch device camera & stream</div>
              </div>
            </button>

            <button className="create-action-row" onClick={() => setSubView('post')}>
              <div className="create-icon-bubble" style={{ background: '#f9a82522', color: '#f9a825' }}>
                <Edit3 size={20} />
              </div>
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontWeight: 600 }}>Create a post</div>
                <div style={{ fontSize: 12, color: 'var(--yt-text-secondary)' }}>Publish an update to Community tab</div>
              </div>
            </button>
          </div>
        )}

        {/* 2. UPLOAD DETAILS FORM */}
        {subView === 'upload_details' && (
          <div style={{ padding: '10px 18px 24px 18px' }}>
            <div style={{ marginBottom: 14 }}>
              <label style={{ fontSize: 12, color: 'var(--yt-text-secondary)', display: 'block', marginBottom: 6 }}>Title</label>
              <input 
                type="text" 
                value={videoTitle}
                onChange={(e) => setVideoTitle(e.target.value)}
                placeholder="Give your video a title..."
                style={{
                  width: '100%',
                  background: '#222',
                  border: '1px solid #333',
                  borderRadius: 10,
                  padding: '10px 14px',
                  color: '#fff',
                  fontSize: 14,
                  outline: 'none'
                }}
              />
            </div>

            <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
              <button 
                className="yt-subscribed-pill-btn" 
                style={{ flex: 1, padding: 12, justifyContent: 'center', background: '#3ea6ff', color: '#000', fontWeight: 700 }}
                onClick={() => handlePublishVideo(false)}
              >
                Publish as Video
              </button>
              <button 
                className="yt-subscribed-pill-btn" 
                style={{ flex: 1, padding: 12, justifyContent: 'center', background: '#ff0033', color: '#fff', fontWeight: 700 }}
                onClick={() => handlePublishVideo(true)}
              >
                Publish as Short
              </button>
            </div>
          </div>
        )}

        {/* 3. CREATE POST FORM */}
        {subView === 'post' && (
          <div style={{ padding: '10px 18px 24px 18px' }}>
            <textarea 
              rows={4}
              value={postContent}
              onChange={(e) => setPostContent(e.target.value)}
              placeholder="What's on your mind? Share an update with subscribers..."
              style={{
                width: '100%',
                background: '#222',
                border: '1px solid #333',
                borderRadius: 10,
                padding: '12px 14px',
                color: '#fff',
                fontSize: 14,
                outline: 'none',
                resize: 'none'
              }}
            />
            <button 
              className="yt-subscribed-pill-btn" 
              style={{ width: '100%', marginTop: 14, padding: 12, justifyContent: 'center', background: '#fff', color: '#000', fontWeight: 700 }}
              onClick={handlePublishPost}
              disabled={!postContent.trim()}
            >
              Post to Community
            </button>
          </div>
        )}

        {/* 4. GO LIVE CAMERA VIEW */}
        {subView === 'live' && (
          <div style={{ padding: '10px 18px 24px 18px', textAlign: 'center' }}>
            <div style={{
              width: '100%',
              height: 220,
              background: '#111',
              borderRadius: 12,
              overflow: 'hidden',
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <video 
                ref={liveVideoRef}
                autoPlay 
                playsInline 
                muted 
                style={{ width: '100%', height: '100%', objectFit: 'cover' }} 
              />
              {!liveStreamActive && (
                <div style={{ position: 'absolute', color: 'var(--yt-text-secondary)', fontSize: 13 }}>
                  Camera stream active (Broadcasting to NeXTube)
                </div>
              )}
            </div>

            <button 
              className="yt-subscribed-pill-btn" 
              style={{ width: '100%', marginTop: 16, padding: 12, justifyContent: 'center', background: '#ff0033', color: '#fff', fontWeight: 700 }}
              onClick={handleStopLive}
            >
              End Live Broadcast
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
