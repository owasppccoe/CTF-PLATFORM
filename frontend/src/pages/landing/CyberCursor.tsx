import React, { useEffect, useRef, useState } from 'react';
import './CyberCursor.css';

interface TrailPoint {
  x: number;
  y: number;
  id: number;
}

const CyberCursor: React.FC = () => {
  const [isVisible, setIsVisible] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [isClicking, setIsClicking] = useState(false);

  const dotRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);

  const mousePos = useRef({ x: -100, y: -100 });
  const ringPos = useRef({ x: -100, y: -100 });
  const trailRef = useRef<TrailPoint[]>([]);
  const [, setTick] = useState(0);

  const rafId = useRef<number | null>(null);

  useEffect(() => {
    // Hide default cursor while CyberCursor is active (fine pointer only)
    const isFine = window.matchMedia('(pointer: fine)').matches;
    if (isFine) document.body.classList.add('hide-target-cursor');
    return () => { document.body.classList.remove('hide-target-cursor'); };
  }, []);

  useEffect(() => {
    let pointId = 0;
    let lastTrailTime = 0;

    const handleMouseMove = (e: MouseEvent) => {
      mousePos.current = { x: e.clientX, y: e.clientY };

      if (!isVisible) setIsVisible(true);

      // Check if hovering over clickable elements
      const target = e.target as HTMLElement | null;
      if (target) {
        const interactive = target.closest('a, button, input, [role="button"], .true-focus-word, .btn');
        setIsHovered(!!interactive);
      }

      // Add trail point periodically
      const now = performance.now();
      if (now - lastTrailTime > 35) {
        lastTrailTime = now;
        trailRef.current.push({ x: e.clientX, y: e.clientY, id: pointId++ });
        if (trailRef.current.length > 7) {
          trailRef.current.shift();
        }
        setTick(t => t + 1);
      }
    };

    const handleMouseDown = () => setIsClicking(true);
    const handleMouseUp = () => setIsClicking(false);
    const handleMouseLeave = () => setIsVisible(false);
    const handleMouseEnter = () => setIsVisible(true);

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    window.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('mouseup', handleMouseUp);
    document.addEventListener('mouseleave', handleMouseLeave);
    document.addEventListener('mouseenter', handleMouseEnter);

    // Smooth animation loop for trailing ring
    const animate = () => {
      const { x: mx, y: my } = mousePos.current;

      // Position inner dot instantly
      if (dotRef.current) {
        dotRef.current.style.transform = `translate3d(${mx}px, ${my}px, 0) translate(-50%, -50%)`;
      }

      // Smooth lerp for outer ring
      ringPos.current.x += (mx - ringPos.current.x) * 0.18;
      ringPos.current.y += (my - ringPos.current.y) * 0.18;

      if (ringRef.current) {
        ringRef.current.style.transform = `translate3d(${ringPos.current.x}px, ${ringPos.current.y}px, 0) translate(-50%, -50%)`;
      }

      rafId.current = requestAnimationFrame(animate);
    };

    rafId.current = requestAnimationFrame(animate);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('mouseup', handleMouseUp);
      document.removeEventListener('mouseleave', handleMouseLeave);
      document.removeEventListener('mouseenter', handleMouseEnter);
      if (rafId.current) cancelAnimationFrame(rafId.current);
    };
  }, [isVisible]);

  if (!isVisible) return null;

  return (
    <div className="cyber-cursor-wrapper" aria-hidden="true">
      {/* Particle Trail */}
      {trailRef.current.map((pt, i) => {
        const ratio = (i + 1) / trailRef.current.length;
        const size = Math.max(2, Math.round(5 * ratio));
        const opacity = (0.45 * ratio).toFixed(2);
        return (
          <div
            key={pt.id}
            className="cyber-cursor-trail-dot"
            style={{
              width: `${size}px`,
              height: `${size}px`,
              opacity,
              transform: `translate3d(${pt.x}px, ${pt.y}px, 0) translate(-50%, -50%)`,
            }}
          />
        );
      })}

      {/* Outer Reticle Ring */}
      <div
        ref={ringRef}
        className={`cyber-cursor-ring ${isHovered ? 'hovered' : ''} ${isClicking ? 'clicking' : ''}`}
      />

      {/* Inner Dot */}
      <div
        ref={dotRef}
        className={`cyber-cursor-dot ${isHovered ? 'hovered' : ''} ${isClicking ? 'clicking' : ''}`}
      />
    </div>
  );
};

export default CyberCursor;
