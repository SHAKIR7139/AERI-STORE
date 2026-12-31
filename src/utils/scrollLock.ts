let lockCount = 0;
let savedScrollY = 0;
let lastTouchX = 0;
let lastTouchY = 0;

function handleTouchStart(e: TouchEvent) {
  if (e.touches.length === 1) {
    lastTouchX = e.touches[0].clientX;
    lastTouchY = e.touches[0].clientY;
  }
}

function isVerticallyScrollable(el: HTMLElement): boolean {
  const style = window.getComputedStyle(el);
  const oy = style.overflowY;
  if (oy !== 'auto' && oy !== 'scroll' && oy !== 'overlay') return false;
  return el.scrollHeight > el.clientHeight + 1;
}

function findScrollableForDelta(
  target: HTMLElement | null,
  deltaY: number
): { canScroll: boolean; foundAny: boolean } {
  let node: HTMLElement | null = target;
  let foundAny = false;

  while (node && node !== document.body) {
    if (node.getAttribute?.('data-modal-scrollable') === 'true') {
      foundAny = true;
      if (isVerticallyScrollable(node)) {
        const atTop = node.scrollTop <= 0 && deltaY < 0;
        const atBottom =
          node.scrollTop + node.clientHeight >= node.scrollHeight - 1 && deltaY > 0;
        if (!atTop && !atBottom) {
          return { canScroll: true, foundAny: true };
        }
      }
    }
    node = node.parentElement;
  }

  return { canScroll: false, foundAny };
}

function handleTouchMove(e: TouchEvent) {
  const target = e.target as HTMLElement | null;
  const currentX = e.touches[0]?.clientX ?? lastTouchX;
  const currentY = e.touches[0]?.clientY ?? lastTouchY;
  const touchDeltaX = currentX - lastTouchX;
  const touchDeltaY = currentY - lastTouchY;
  lastTouchX = currentX;
  lastTouchY = currentY;

  // Allow horizontal touch gestures (image carousel swipe & thumbnail strips)
  if (Math.abs(touchDeltaX) > Math.abs(touchDeltaY)) return;

  // Convert touch drag delta to scroll delta (dragging up scrolls down, positive scrollDelta)
  const scrollDeltaY = -touchDeltaY;

  const { canScroll } = findScrollableForDelta(target, scrollDeltaY);
  if (!canScroll && e.cancelable) {
    e.preventDefault();
  }
}

function handleWheel(e: WheelEvent) {
  const target = e.target as HTMLElement | null;
  // Allow horizontal wheel scrolling (e.g. thumbnail strips) without blocking
  if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;

  const { canScroll } = findScrollableForDelta(target, e.deltaY);
  if (!canScroll && e.cancelable) {
    e.preventDefault();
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
