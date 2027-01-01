import React from 'react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('NeXTube ErrorBoundary caught an error:', error, errorInfo);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: '#000000',
          color: '#fff',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
          textAlign: 'center',
          zIndex: 9999999
        }}>
          <div style={{
            width: 56,
            height: 56,
            borderRadius: '50%',
            background: 'rgba(255, 68, 68, 0.15)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 16
          }}>
            <span style={{ fontSize: 28 }}>⚠️</span>
          </div>
          <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>Something went wrong</h2>
          <p style={{ fontSize: 13, color: '#aaa', maxWidth: 300, lineHeight: 1.5, marginBottom: 16 }}>
            An unexpected glitch occurred. Tap below to reload and restore your session safely.
          </p>
          {this.state.error && (
            <div style={{
              background: '#1a1a1a',
              border: '1px solid #333',
              borderRadius: 8,
              padding: '8px 12px',
              maxWidth: '92%',
              maxHeight: 120,
              overflowY: 'auto',
              marginBottom: 16,
              textAlign: 'left'
            }}>
              <div style={{ color: '#ff6666', fontSize: 11, fontFamily: 'monospace', wordBreak: 'break-all' }}>
                {String(this.state.error?.message || this.state.error)}
              </div>
            </div>
          )}
          <button
            onClick={this.handleReset}
            style={{
              background: 'var(--yt-red, #f00)',
              color: '#fff',
              border: 'none',
              padding: '10px 24px',
              borderRadius: 20,
              fontSize: 14,
              fontWeight: 600,
              cursor: 'pointer'
            }}
          >
            Reload App
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

