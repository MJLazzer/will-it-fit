import { useEffect, type RefObject } from 'react';

const MARGIN = 12;

/**
 * The `top` for a sticky column. One that fits the screen sticks 12 px from the top; a taller one
 * gets a negative top, so it scrolls with the page until its bottom is in view and only then sticks.
 */
export function stickyTop(height: number, viewport: number, margin = MARGIN): number {
  return Math.min(margin, viewport - height - margin);
}

/** Keeps the column's sticky `top` in step with its height and the window height. */
export function useStickyTop(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => { el.style.top = `${stickyTop(el.offsetHeight, window.innerHeight)}px`; };
    update();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    ro?.observe(el);
    window.addEventListener('resize', update);
    return () => { ro?.disconnect(); window.removeEventListener('resize', update); };
  }, [ref]);
}
