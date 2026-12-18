import { useEffect, type RefObject } from 'react';

const MARGIN = 12;

/**
 * The `top` for a sticky column. One that fits the screen sticks 12 px from the top; a taller one
 * gets a negative top, so it scrolls with the page until its bottom is in view and only then sticks.
 * `offset` is the height of a sticky bar above the column: a column that fits sticks just below it.
 */
export function stickyTop(height: number, viewport: number, margin = MARGIN, offset = 0): number {
  return Math.min(margin + offset, viewport - height - margin);
}

/** Keeps the column's sticky `top` in step with its height, the window height and the bar above it. */
export function useStickyTop(ref: RefObject<HTMLElement | null>, barRef?: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const bar = barRef?.current ?? null;
    const update = () => { el.style.top = `${stickyTop(el.offsetHeight, window.innerHeight, MARGIN, bar?.offsetHeight ?? 0)}px`; };
    update();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    ro?.observe(el);
    if (bar) ro?.observe(bar);
    window.addEventListener('resize', update);
    return () => { ro?.disconnect(); window.removeEventListener('resize', update); };
  }, [ref, barRef]);
}
