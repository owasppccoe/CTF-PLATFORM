import React from 'react';
import { useCursorStore } from '../../store/cursorStore';

interface CursorToggleProps {
  variant?: 'landing' | 'player' | 'navbar';
  className?: string;
}

export const CursorToggle: React.FC<CursorToggleProps> = ({
  variant = 'player',
  className = '',
}) => {
  const { cursorMode, toggleCursorMode } = useCursorStore();
  const isBox = cursorMode === 'box';

  // Simple, subtle switch track (no glowing blur)
  const switchTrackStyle: React.CSSProperties = {
    position: 'relative',
    width: '26px',
    height: '14px',
    borderRadius: '7px',
    background: isBox ? 'rgba(0, 255, 102, 0.25)' : 'rgba(255, 255, 255, 0.08)',
    border: `1px solid ${isBox ? 'rgba(0, 255, 102, 0.45)' : 'rgba(255, 255, 255, 0.15)'}`,
    transition: 'all 0.2s ease',
    display: 'inline-flex',
    alignItems: 'center',
    flexShrink: 0,
  };

  // Simple, crisp switch thumb (no neon shadow)
  const switchThumbStyle: React.CSSProperties = {
    position: 'absolute',
    top: '2px',
    left: '2px',
    width: '8px',
    height: '8px',
    borderRadius: '50%',
    background: isBox ? '#00ff66' : '#64748b',
    transform: isBox ? 'translateX(12px)' : 'translateX(0px)',
    transition: 'transform 0.2s ease, background-color 0.2s ease',
  };

  if (variant === 'landing') {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={isBox}
        id="landing-cursor-toggle-btn"
        className={`cursor-target ${className}`}
        onClick={toggleCursorMode}
        title={isBox ? 'Cursor: Box (Click for Normal)' : 'Cursor: Normal (Click for Box)'}
        aria-label="Toggle animated box cursor"
        style={{
          height: '36px',
          padding: '0 14px',
          fontSize: '0.84rem',
          fontFamily: 'var(--font-mono)',
          fontWeight: 600,
          letterSpacing: '0.04em',
          cursor: 'pointer',
          color: isBox ? 'rgba(255, 255, 255, 0.9)' : 'rgba(255, 255, 255, 0.7)',
          background: 'rgba(255, 255, 255, 0.04)',
          border: '1px solid rgba(255, 255, 255, 0.12)',
          borderRadius: '6px',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '8px',
          transition: 'all 0.2s ease',
          whiteSpace: 'nowrap',
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.color = '#ffffff';
          e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.28)';
          e.currentTarget.style.background = 'rgba(255, 255, 255, 0.08)';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.color = isBox ? 'rgba(255, 255, 255, 0.9)' : 'rgba(255, 255, 255, 0.7)';
          e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.12)';
          e.currentTarget.style.background = 'rgba(255, 255, 255, 0.04)';
        }}
      >
        <span>Cursor</span>
        <div style={switchTrackStyle}>
          <div style={switchThumbStyle} />
        </div>
      </button>
    );
  }

  // Default 'player' (exact same .btn .btn--sm .btn--ghost style as all other player nav buttons)
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isBox}
      id="nav-cursor-toggle-btn"
      className={`btn btn--sm btn--ghost cursor-target ${className}`}
      onClick={toggleCursorMode}
      title={isBox ? 'Cursor: Box (Click for Normal)' : 'Cursor: Normal (Click for Box)'}
      aria-label="Toggle animated box cursor"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '8px',
      }}
    >
      <span>Cursor</span>
      <div style={switchTrackStyle}>
        <div style={switchThumbStyle} />
      </div>
    </button>
  );
};

export default CursorToggle;
