import React, { useEffect, useRef, useCallback, useMemo } from 'react';
import { gsap } from 'gsap';
import './TargetCursor.css';

export interface TargetCursorProps {
  targetSelector?: string;
  spinDuration?: number;
  hideDefaultCursor?: boolean;
  hoverDuration?: number;
  parallaxOn?: boolean;
}

const TargetCursor: React.FC<TargetCursorProps> = ({
  targetSelector = '.cursor-target, button, a, [role="button"], input[type="submit"], input[type="button"], .btn, .nav-tab, .challenge-card',
  spinDuration = 2,
  hideDefaultCursor = true,
  hoverDuration = 0.2,
  parallaxOn = true,
}) => {
  const cursorRef = useRef<HTMLDivElement>(null);
  const cornersRef = useRef<NodeListOf<HTMLDivElement> | null>(null);
  const spinTl = useRef<gsap.core.Timeline | null>(null);

  const constants = useMemo(
    () => ({
      borderWidth: 3,
      cornerSize: 12,
      parallaxStrength: 0.05,
    }),
    []
  );

  const moveCursor = useCallback((x: number, y: number) => {
    if (!cursorRef.current) return;
    gsap.killTweensOf(cursorRef.current, 'x,y');
    gsap.to(cursorRef.current, {
      x,
      y,
      duration: 0.06,
      ease: 'power3.out',
    });
  }, []);

  useEffect(() => {
    if (!cursorRef.current) return;

    const isFinePointer = window.matchMedia('(pointer: fine)').matches;
    if (hideDefaultCursor && isFinePointer) {
      document.body.classList.add('hide-target-cursor');
    }

    const cursor = cursorRef.current;
    const corners = cursor.querySelectorAll<HTMLDivElement>('.target-cursor-corner');
    cornersRef.current = corners;

    let activeTarget: Element | null = null;
    let currentTargetMove: ((ev: Event) => void) | null = null;
    let currentLeaveHandler: (() => void) | null = null;
    let isAnimatingToTarget = false;
    let resumeTimeout: ReturnType<typeof setTimeout> | null = null;

    const cleanupTarget = (target: Element) => {
      if (currentTargetMove) {
        target.removeEventListener('mousemove', currentTargetMove);
      }
      if (currentLeaveHandler) {
        target.removeEventListener('mouseleave', currentLeaveHandler);
      }
      currentTargetMove = null;
      currentLeaveHandler = null;
    };

    gsap.set(cursor, {
      xPercent: -50,
      yPercent: -50,
      x: window.innerWidth / 2,
      y: window.innerHeight / 2,
    });

    const createSpinTimeline = () => {
      if (spinTl.current) {
        spinTl.current.kill();
      }
      const timeline = gsap
        .timeline({ repeat: -1 })
        .to(cursor, { rotation: '+=360', duration: spinDuration, ease: 'none' });
      spinTl.current = timeline;
    };

    createSpinTimeline();

    // Mouse movement handler
    let rafId: number | null = null;
    let mouseX = window.innerWidth / 2;
    let mouseY = window.innerHeight / 2;

    const moveHandler = (e: MouseEvent) => {
      mouseX = e.clientX;
      mouseY = e.clientY;
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        moveCursor(mouseX, mouseY);
        rafId = null;
      });
    };
    window.addEventListener('mousemove', moveHandler, { passive: true });

    // Scroll handler: check if still hovering target
    let scrollRafId: number | null = null;
    const scrollHandler = () => {
      if (!activeTarget || !cursorRef.current || scrollRafId) return;
      scrollRafId = requestAnimationFrame(() => {
        const curX = gsap.getProperty(cursorRef.current!, 'x') as number;
        const curY = gsap.getProperty(cursorRef.current!, 'y') as number;
        const elementUnder = document.elementFromPoint(curX, curY);
        const isStillOver =
          elementUnder &&
          (elementUnder === activeTarget || elementUnder.closest(targetSelector) === activeTarget);

        if (!isStillOver && currentLeaveHandler) {
          currentLeaveHandler();
        }
        scrollRafId = null;
      });
    };
    window.addEventListener('scroll', scrollHandler, { passive: true });

    // Target enter handler
    const enterHandler = (e: MouseEvent) => {
      const directTarget = e.target as Element | null;
      if (!directTarget) return;

      const target = directTarget.closest(targetSelector);
      if (!target || !cursorRef.current || !cornersRef.current) return;

      if (activeTarget === target) return;

      if (activeTarget) {
        cleanupTarget(activeTarget);
      }

      if (resumeTimeout) {
        clearTimeout(resumeTimeout);
        resumeTimeout = null;
      }

      activeTarget = target;

      gsap.killTweensOf(cursorRef.current, 'rotation');
      spinTl.current?.pause();
      gsap.to(cursorRef.current, { rotation: 0, duration: 0.15, ease: 'power2.out' });

      const updateCorners = (evMouseX?: number, evMouseY?: number) => {
        if (!cursorRef.current || !cornersRef.current || !target) return;
        const rect = target.getBoundingClientRect();
        const cursorRect = cursorRef.current.getBoundingClientRect();
        const cursorCenterX = cursorRect.left + cursorRect.width / 2;
        const cursorCenterY = cursorRect.top + cursorRect.height / 2;

        const cornersArr = Array.from(cornersRef.current);
        const { borderWidth, cornerSize, parallaxStrength } = constants;

        const tlOffset = {
          x: rect.left - cursorCenterX - borderWidth,
          y: rect.top - cursorCenterY - borderWidth,
        };
        const trOffset = {
          x: rect.right - cursorCenterX + borderWidth - cornerSize,
          y: rect.top - cursorCenterY - borderWidth,
        };
        const brOffset = {
          x: rect.right - cursorCenterX + borderWidth - cornerSize,
          y: rect.bottom - cursorCenterY + borderWidth - cornerSize,
        };
        const blOffset = {
          x: rect.left - cursorCenterX - borderWidth,
          y: rect.bottom - cursorCenterY + borderWidth - cornerSize,
        };

        if (parallaxOn && evMouseX !== undefined && evMouseY !== undefined) {
          const targetCenterX = rect.left + rect.width / 2;
          const targetCenterY = rect.top + rect.height / 2;
          const mouseOffsetX = (evMouseX - targetCenterX) * parallaxStrength;
          const mouseOffsetY = (evMouseY - targetCenterY) * parallaxStrength;

          tlOffset.x += mouseOffsetX;
          tlOffset.y += mouseOffsetY;
          trOffset.x += mouseOffsetX;
          trOffset.y += mouseOffsetY;
          brOffset.x += mouseOffsetX;
          brOffset.y += mouseOffsetY;
          blOffset.x += mouseOffsetX;
          blOffset.y += mouseOffsetY;
        }

        const tl = gsap.timeline();
        const offsets = [tlOffset, trOffset, brOffset, blOffset];

        cornersArr.forEach((corner, index) => {
          tl.to(
            corner,
            {
              x: offsets[index].x,
              y: offsets[index].y,
              duration: hoverDuration,
              ease: 'power2.out',
            },
            0
          );
        });
      };

      isAnimatingToTarget = true;
      updateCorners(e.clientX, e.clientY);

      setTimeout(() => {
        isAnimatingToTarget = false;
      }, 10);

      let moveThrottle: number | null = null;
      const targetMove = (ev: Event) => {
        if (moveThrottle || isAnimatingToTarget) return;
        moveThrottle = requestAnimationFrame(() => {
          const mouseEv = ev as MouseEvent;
          updateCorners(mouseEv.clientX, mouseEv.clientY);
          moveThrottle = null;
        });
      };

      const leaveHandler = () => {
        activeTarget = null;
        isAnimatingToTarget = false;

        if (cornersRef.current) {
          const cornersArr = Array.from(cornersRef.current);
          gsap.killTweensOf(cornersArr);

          const { cornerSize } = constants;
          const positions = [
            { x: -cornerSize * 1.5, y: -cornerSize * 1.5 },
            { x: cornerSize * 0.5, y: -cornerSize * 1.5 },
            { x: cornerSize * 0.5, y: cornerSize * 0.5 },
            { x: -cornerSize * 1.5, y: cornerSize * 0.5 },
          ];

          const tl = gsap.timeline();
          cornersArr.forEach((corner, index) => {
            tl.to(
              corner,
              {
                x: positions[index].x,
                y: positions[index].y,
                duration: 0.3,
                ease: 'power3.out',
              },
              0
            );
          });
        }

        resumeTimeout = setTimeout(() => {
          if (!activeTarget && cursorRef.current) {
            const currentRotation = (gsap.getProperty(cursorRef.current, 'rotation') as number) || 0;
            const normalizedRotation = currentRotation % 360;

            spinTl.current?.kill();
            const timeline = gsap
              .timeline({ repeat: -1 })
              .to(cursorRef.current, {
                rotation: '+=360',
                duration: spinDuration,
                ease: 'none',
              });
            spinTl.current = timeline;

            gsap.to(cursorRef.current, {
              rotation: normalizedRotation + 360,
              duration: spinDuration * (1 - normalizedRotation / 360),
              ease: 'none',
              onComplete: () => {
                spinTl.current?.restart();
              },
            });
          }
          resumeTimeout = null;
        }, 50);

        cleanupTarget(target);
      };

      currentTargetMove = targetMove;
      currentLeaveHandler = leaveHandler;

      target.addEventListener('mousemove', targetMove);
      target.addEventListener('mouseleave', leaveHandler, { once: true });
    };

    window.addEventListener('mouseover', enterHandler, { passive: true });

    return () => {
      window.removeEventListener('mousemove', moveHandler);
      window.removeEventListener('mouseover', enterHandler);
      window.removeEventListener('scroll', scrollHandler);

      if (rafId) cancelAnimationFrame(rafId);
      if (scrollRafId) cancelAnimationFrame(scrollRafId);
      if (activeTarget) cleanupTarget(activeTarget);
      if (resumeTimeout) clearTimeout(resumeTimeout);

      spinTl.current?.kill();
      document.body.classList.remove('hide-target-cursor');
    };
  }, [targetSelector, spinDuration, hoverDuration, moveCursor, constants, hideDefaultCursor, parallaxOn]);

  return (
    <div ref={cursorRef} className="target-cursor-wrapper" aria-hidden="true">
      <div className="target-cursor-dot" />
      <div className="target-cursor-corner corner-tl" />
      <div className="target-cursor-corner corner-tr" />
      <div className="target-cursor-corner corner-br" />
      <div className="target-cursor-corner corner-bl" />
    </div>
  );
};

export default TargetCursor;
