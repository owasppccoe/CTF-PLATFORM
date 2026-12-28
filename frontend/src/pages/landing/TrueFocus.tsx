import React, { useEffect, useRef, useState, useCallback } from 'react';
import './TrueFocus.css';

export interface TrueFocusProps {
  sentence?: string;
  manualMode?: boolean;
  blurAmount?: number;
  borderColor?: string;
  glowColor?: string;
  animationDuration?: number;
  pauseBetweenAnimations?: number;
  className?: string;
  style?: React.CSSProperties;
}

const TrueFocus: React.FC<TrueFocusProps> = ({
  sentence = 'True Focus',
  manualMode = false,
  blurAmount = 5,
  borderColor = '#00ff66',
  glowColor,
  animationDuration = 2,
  pauseBetweenAnimations = 1,
  className = '',
  style = {}
}) => {
  const words = sentence.split(' ');
  const [currentIndex, setCurrentIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const wordRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const [focusRect, setFocusRect] = useState<{ left: number; top: number; width: number; height: number } | null>(null);

  const computedGlowColor = glowColor || (borderColor === '#00ff66' || borderColor === 'green' ? 'rgba(0, 255, 102, 0.45)' : borderColor === 'red' ? 'rgba(239, 68, 68, 0.7)' : borderColor);

  const updateFocusRect = useCallback(() => {
    const activeEl = wordRefs.current[currentIndex];
    const containerEl = containerRef.current;
    if (!activeEl || !containerEl) return;

    const activeRect = activeEl.getBoundingClientRect();
    const containerRect = containerEl.getBoundingClientRect();

    setFocusRect({
      left: activeRect.left - containerRect.left,
      top: activeRect.top - containerRect.top,
      width: activeRect.width,
      height: activeRect.height
    });
  }, [currentIndex]);

  // Update bounds on mount, index change, resize or fonts ready
  useEffect(() => {
    updateFocusRect();

    const handleResize = () => updateFocusRect();
    window.addEventListener('resize', handleResize);

    if (document.fonts) {
      document.fonts.ready.then(updateFocusRect);
    }

    const t = setTimeout(updateFocusRect, 50);

    return () => {
      window.removeEventListener('resize', handleResize);
      clearTimeout(t);
    };
  }, [updateFocusRect, sentence]);

  // Auto cycle focus through words
  useEffect(() => {
    if (manualMode || words.length <= 1) return;

    const intervalTime = (animationDuration + pauseBetweenAnimations) * 1000;
    const interval = setInterval(() => {
      setCurrentIndex(prev => (prev + 1) % words.length);
    }, intervalTime);

    return () => clearInterval(interval);
  }, [manualMode, animationDuration, pauseBetweenAnimations, words.length]);

  return (
    <div
      ref={containerRef}
      className={`true-focus-container ${className}`}
      style={style}
    >
      {words.map((word, index) => {
        const isFocused = index === currentIndex;
        return (
          <span
            key={`${word}-${index}`}
            ref={el => {
              wordRefs.current[index] = el;
            }}
            className="true-focus-word"
            style={{
              display: 'inline-block',
              transition: `filter ${animationDuration * 0.6}s cubic-bezier(0.25, 1, 0.5, 1), opacity ${animationDuration * 0.6}s cubic-bezier(0.25, 1, 0.5, 1), transform ${animationDuration * 0.6}s cubic-bezier(0.25, 1, 0.5, 1)`,
              filter: isFocused ? 'blur(0px)' : `blur(${blurAmount}px)`,
              opacity: isFocused ? 1 : 0.4,
              transform: isFocused ? 'scale(1)' : 'scale(0.97)',
              cursor: manualMode ? 'pointer' : 'default',
            }}
            onMouseEnter={() => {
              if (manualMode) {
                setCurrentIndex(index);
              }
            }}
          >
            {word}
          </span>
        );
      })}

      {focusRect && (
        <div
          className="true-focus-frame"
          style={{
            left: `${focusRect.left - 12}px`,
            top: `${focusRect.top - 8}px`,
            width: `${focusRect.width + 24}px`,
            height: `${focusRect.height + 16}px`,
            transition: `left ${animationDuration * 0.65}s cubic-bezier(0.25, 1, 0.5, 1), top ${animationDuration * 0.65}s cubic-bezier(0.25, 1, 0.5, 1), width ${animationDuration * 0.65}s cubic-bezier(0.25, 1, 0.5, 1), height ${animationDuration * 0.65}s cubic-bezier(0.25, 1, 0.5, 1)`,
          }}
        >
          <span
            className="true-focus-corner top-left"
            style={{
              borderColor,
              filter: `drop-shadow(0 0 6px ${computedGlowColor})`,
            }}
          />
          <span
            className="true-focus-corner top-right"
            style={{
              borderColor,
              filter: `drop-shadow(0 0 6px ${computedGlowColor})`,
            }}
          />
          <span
            className="true-focus-corner bottom-left"
            style={{
              borderColor,
              filter: `drop-shadow(0 0 6px ${computedGlowColor})`,
            }}
          />
          <span
            className="true-focus-corner bottom-right"
            style={{
              borderColor,
              filter: `drop-shadow(0 0 6px ${computedGlowColor})`,
            }}
          />
        </div>
      )}
    </div>
  );
};

export default TrueFocus;
