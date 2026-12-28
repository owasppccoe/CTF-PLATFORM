import { Link } from 'react-router-dom';
import TrueFocus from './TrueFocus';

const waspLogo = '/owasp-wasp.png';

export default function LandingPage() {
  return (
    <div style={{ minHeight: '100vh', background: 'var(--color-bg)', color: 'var(--color-text-primary)', position: 'relative', overflow: 'hidden' }}>
      {/* Top Navbar */}
      <nav style={{
        position: 'sticky',
        top: 0,
        zIndex: 50,
        background: 'rgba(8, 9, 13, 0.88)',
        backdropFilter: 'blur(12px)',
        borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
        height: '68px',
        display: 'flex',
        alignItems: 'center',
      }}>
        <div className="container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
          {/* Logo on Left: OWASP PCCOE */}
          <Link to="/" style={{ display: 'flex', alignItems: 'center', gap: '14px', textDecoration: 'none' }}>
            <img
              src={waspLogo}
              alt="OWASP Wasp"
              style={{
                width: '40px',
                height: '40px',
                objectFit: 'contain',
                filter: 'brightness(2.2)',
              }}
            />
            <div>
              <div style={{
                fontFamily: 'var(--font-heading)',
                fontWeight: 800,
                fontSize: '1.4rem',
                color: '#fff',
                letterSpacing: '-0.02em',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                lineHeight: 1,
              }}>
                OWASP<span style={{ color: 'var(--color-neon)' }}>PCCOE</span>
                <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: 'var(--color-neon)', display: 'inline-block' }} />
              </div>
            </div>
          </Link>

          {/* Right: Navigation Links & Login Button */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <a
              href="https://owasppccoe.vercel.app/"
              target="_blank"
              rel="noopener noreferrer"
              id="nav-about-link"
              className="cursor-target"
              style={{
                height: '36px',
                padding: '0 16px',
                fontSize: '0.84rem',
                fontFamily: 'var(--font-mono)',
                fontWeight: 600,
                letterSpacing: '0.04em',
                textDecoration: 'none',
                color: 'rgba(255, 255, 255, 0.78)',
                background: 'rgba(255, 255, 255, 0.04)',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                borderRadius: '6px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'all 0.2s ease',
              }}
              onMouseEnter={e => {
                e.currentTarget.style.color = '#ffffff';
                e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.28)';
                e.currentTarget.style.background = 'rgba(255, 255, 255, 0.08)';
              }}
              onMouseLeave={e => {
                e.currentTarget.style.color = 'rgba(255, 255, 255, 0.78)';
                e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.12)';
                e.currentTarget.style.background = 'rgba(255, 255, 255, 0.04)';
              }}
            >
              About Us
            </a>

            <Link
              to="/login"
              id="nav-login-btn"
              className="cursor-target"
              style={{
                height: '36px',
                padding: '0 18px',
                fontSize: '0.84rem',
                fontFamily: 'var(--font-mono)',
                fontWeight: 600,
                letterSpacing: '0.04em',
                textDecoration: 'none',
                color: '#00ff66',
                background: 'rgba(0, 255, 102, 0.06)',
                border: '1px solid rgba(0, 255, 102, 0.35)',
                borderRadius: '6px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'all 0.2s ease',
              }}
              onMouseEnter={e => {
                e.currentTarget.style.background = 'rgba(0, 255, 102, 0.12)';
                e.currentTarget.style.borderColor = 'rgba(0, 255, 102, 0.65)';
                e.currentTarget.style.boxShadow = '0 0 10px rgba(0, 255, 102, 0.15)';
              }}
              onMouseLeave={e => {
                e.currentTarget.style.background = 'rgba(0, 255, 102, 0.06)';
                e.currentTarget.style.borderColor = 'rgba(0, 255, 102, 0.35)';
                e.currentTarget.style.boxShadow = 'none';
              }}
            >
              Login
            </Link>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section style={{ position: 'relative', width: '100%', height: 'calc(100vh - 68px)', minHeight: '680px', overflow: 'hidden', background: 'var(--color-bg)' }}>
        <div style={{ width: '100%', height: '100%', position: 'relative' }}>
          {/* Subtle Ambient Background Gradient */}
          <div style={{
            position: 'absolute',
            inset: 0,
            background: 'radial-gradient(circle at 50% 40%, rgba(20, 24, 35, 0.6) 0%, rgba(8, 9, 13, 0.95) 70%, var(--color-bg) 100%)',
            pointerEvents: 'none',
            zIndex: 1,
          }} />

          {/* Hero Content Centered Towards Page Center */}
          <div style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            padding: '40px 24px',
            zIndex: 10,
          }}>
            {/* OWASP PCCOE Heading & Center-Aligned Background Emblem */}
            <div style={{
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '100%',
              margin: '10px 0',
            }}>
              {/* Semi-transparent OWASP Wasp Background Emblem Perfectly Centered behind TrueFocus */}
              <img
                src={waspLogo}
                alt="OWASP Wasp Emblem"
                style={{
                  position: 'absolute',
                  top: '50%',
                  left: '50%',
                  transform: 'translate(-50%, -50%)',
                  width: 'min(650px, 92vw)',
                  height: 'min(650px, 92vw)',
                  objectFit: 'contain',
                  opacity: 0.1,
                  filter: 'brightness(2)',
                  userSelect: 'none',
                  pointerEvents: 'none',
                  zIndex: 1,
                }}
              />

              <h1 style={{
                position: 'relative',
                zIndex: 2,
                fontSize: 'clamp(5.5rem, 13vw, 10.5rem)',
                fontFamily: 'var(--font-heading)',
                fontWeight: 900,
                lineHeight: 1.05,
                color: '#ffffff',
                maxWidth: '1400px',
                margin: 0,
                textTransform: 'uppercase',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}>
                <TrueFocus
                  sentence="OWASP PCCOE"
                  manualMode={false}
                  blurAmount={5}
                  borderColor="#00ff66"
                  glowColor="rgba(0, 255, 102, 0.45)"
                  animationDuration={2}
                  pauseBetweenAnimations={1}
                />
              </h1>
            </div>

            {/* Plain & Minimal Subtitle Text */}
            <p style={{
              position: 'relative',
              zIndex: 3,
              fontSize: 'clamp(0.85rem, 1.4vw, 1rem)',
              color: 'rgba(255, 255, 255, 0.65)',
              fontFamily: 'var(--font-mono)',
              fontWeight: 500,
              letterSpacing: '0.04em',
              maxWidth: '680px',
              margin: '28px auto 0 auto',
              lineHeight: 1.5,
              textAlign: 'center',
            }}>
              The Official CTF Platform of OWASP PCCOE
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
