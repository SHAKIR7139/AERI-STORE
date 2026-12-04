let lockCount = 0;
let savedScrollY = 0;
let lastTouchY = 0;

function handleTouchStart(e: TouchEvent) {
  if (e.touches.length === 1) {
    lastTouchY = e.touches[0].clientY;
  }
}

function handleTouchMove(e: TouchEvent) {
  const target = e.target as HTMLElement | null;
  const scrollable = target?.closest('[data-modal-scrollable="true"]') as HTMLElement | null;

  if (!scrollable) {
    if (e.cancelable) e.preventDefault();
    return;
  }

  const canScroll = scrollable.scrollHeight > scrollable.clientHeight + 1;
  if (!canScroll) {
    if (e.cancelable) e.preventDefault();
    return;
  }

  const currentY = e.touches[0]?.clientY ?? lastTouchY;
  const deltaY = currentY - lastTouchY;
  lastTouchY = currentY;

  const atTop = scrollable.scrollTop <= 0 && deltaY > 0;
  const atBottom =
    scrollable.scrollTop + scrollable.clientHeight >= scrollable.scrollHeight - 1 && deltaY < 0;

  if (atTop || atBottom) {
    if (e.cancelable) e.preventDefault();
  }
}

function handleWheel(e: WheelEvent) {
  const target = e.target as HTMLElement | null;
  const scrollable = target?.closest('[data-modal-scrollable="true"]') as HTMLElement | null;

  if (!scrollable) {
    if (e.cancelable) e.preventDefault();
    return;
  }

  const canScroll = scrollable.scrollHeight > scrollable.clientHeight + 1;
  if (!canScroll) {
    if (e.cancelable) e.preventDefault();
    return;
  }

  const atTop = scrollable.scrollTop <= 0 && e.deltaY < 0;
  const atBottom =
    scrollable.scrollTop + scrollable.clientHeight >= scrollable.scrollHeight - 1 && e.deltaY > 0;

  if (atTop || atBottom) {
    if (e.cancelable) e.preventDefault();
  }
}

export function lockBodyScroll(): () => void {
  if (typeof window === 'undefined') return () => {};

  if (lockCount === 0) {
    savedScrollY = window.scrollY || document.documentElement.scrollTop || 0;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overscrollBehavior = 'none';
    document.body.style.overscrollBehavior = 'none';

    document.addEventListener('touchstart', handleTouchStart, { passive: true, capture: true });
    document.addEventListener('touchmove', handleTouchMove, { passive: false, capture: true });
    document.addEventListener('wheel', handleWheel, { passive: false, capture: true });
  }
  lockCount += 1;

  let released = false;
  return () => {
    if (released) return;
    released = true;
    lockCount = Math.max(0, lockCount - 1);
    if (lockCount === 0) {
      document.removeEventListener('touchstart', handleTouchStart, { capture: true });
      document.removeEventListener('touchmove', handleTouchMove, { capture: true });
      document.removeEventListener('wheel', handleWheel, { capture: true });

      document.documentElement.style.overflow = 'auto';
      document.body.style.overflow = 'auto';
      document.documentElement.style.overscrollBehavior = '';
      document.body.style.overscrollBehavior = '';
      window.scrollTo(0, savedScrollY);
    }
  };
}
