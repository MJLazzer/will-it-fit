// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { useRef } from 'react';
import { stickyTop, useStickyTop } from '../../src/ui/useStickyTop';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('stickyTop', () => {
  it('a column that fits sticks 12 px from the top', () => expect(stickyTop(600, 800)).toBe(12));
  it('a taller column sticks by its bottom, so all of it can be scrolled to', () => expect(stickyTop(2000, 800)).toBe(-1212));
  it('under a sticky bar a column that fits sticks just below it', () => expect(stickyTop(300, 900, 12, 80)).toBe(92));
  it('under a sticky bar a taller column still scrolls to its bottom', () => expect(stickyTop(1200, 900, 12, 80)).toBe(-312));
});

function Col() {
  const ref = useRef<HTMLDivElement>(null);
  useStickyTop(ref);
  return <div ref={ref} data-testid="col" />;
}
function ColUnderBar() {
  const ref = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  useStickyTop(ref, bar);
  return <><div ref={bar} data-testid="bar" /><div ref={ref} data-testid="col" /></>;
}
describe('useStickyTop', () => {
  it('adds the height of the bar above it', () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.dataset.testid === 'bar' ? 80 : 300;
    });
    vi.stubGlobal('innerHeight', 900);
    const { getByTestId } = render(<ColUnderBar />);
    expect(getByTestId('col').style.top).toBe('92px');
    vi.unstubAllGlobals();
  });
  it('sets top from the column height', () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(2000);
    vi.stubGlobal('innerHeight', 800);
    const { getByTestId } = render(<Col />);
    expect(getByTestId('col').style.top).toBe('-1212px');
    vi.unstubAllGlobals();
  });
});
