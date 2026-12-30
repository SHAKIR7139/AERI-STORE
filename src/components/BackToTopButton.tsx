import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUp } from 'lucide-react';

const BUTTON_SIZE = 36;
const STROKE_WIDTH = 2.5;
const RADIUS = (BUTTON_SIZE - STROKE_WIDTH) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const SHOW_AFTER_SCROLL_PX = 300;

export const BackToTopButton: React.FC = () => {
  const [scrollProgress, setScrollProgress] = useState(0);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const updateProgress = () => {
      const docEl = document.documentElement;
      const scrollTop = window.scrollY || docEl.scrollTop || 0;
      const maxScroll = docEl.scrollHeight - window.innerHeight;
      setIsVisible(scrollTop > SHOW_AFTER_SCROLL_PX);
      if (maxScroll <= 0) {
        setScrollProgress(0);
        return;
      }
      const clamped = Math.min(1, Math.max(0, scrollTop / maxScroll));
      setScrollProgress(clamped);
    };

    updateProgress();
    window.addEventListener('scroll', updateProgress, { passive: true });
    window.addEventListener('resize', updateProgress, { passive: true });

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(updateProgress)
        : null;
    if (observer && document.body) {
      observer.observe(document.body);
    }

    return () => {
      window.removeEventListener('scroll', updateProgress);
      window.removeEventListener('resize', updateProgress);
      observer?.disconnect();
    };
  }, []);

  const handleScrollToTop = () => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({
      top: 0,
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  };

  const dashOffset = CIRCUMFERENCE * (1 - scrollProgress);

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.button
          key="back-to-top-btn"
          type="button"
          initial={{ opacity: 0, scale: 0.6, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.6, y: 12 }}
          whileHover={{ scale: 1.08 }}
          whileTap={{ scale: 0.92 }}
          transition={{ type: 'spring', stiffness: 420, damping: 26 }}
          onClick={handleScrollToTop}
          aria-label="Back to top"
          title="Back to top"
          className="fixed bottom-[130px] right-6 z-[44] w-9 h-9 rounded-full bg-white hover:bg-indigo-50 text-indigo-600 shadow-lg shadow-slate-900/15 flex items-center justify-center focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-300 print:hidden"
        >
      <svg
        width={BUTTON_SIZE}
        height={BUTTON_SIZE}
        viewBox={`0 0 ${BUTTON_SIZE} ${BUTTON_SIZE}`}
        aria-hidden="true"
        className="absolute inset-0 -rotate-90 pointer-events-none"
      >
        <circle
          cx={BUTTON_SIZE / 2}
          cy={BUTTON_SIZE / 2}
          r={RADIUS}
          fill="none"
          stroke="#E2E8F0"
          strokeWidth={STROKE_WIDTH}
        />
        <circle
          cx={BUTTON_SIZE / 2}
          cy={BUTTON_SIZE / 2}
          r={RADIUS}
          fill="none"
          stroke="#4F46E5"
          strokeWidth={STROKE_WIDTH}
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={dashOffset}
        />
      </svg>
      <ArrowUp className="w-3.5 h-3.5 relative z-10" strokeWidth={2.5} />
        </motion.button>
      )}
    </AnimatePresence>
  );
};
