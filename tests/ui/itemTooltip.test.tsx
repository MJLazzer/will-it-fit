// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { ItemTooltip } from '../../src/ui/ItemTooltip';

const cell = { name: 'Helm', icon: '', quality: 4, ilvl: 289, rating: null, total: null, gems: [], enchant: null, source: null, crafted: null, tier: false, catalyzed: false, craftedItem: false, pastSeason: false };
const rect = (left: number, width: number) => ({ left, right: left + width, width, top: 0, bottom: 100, height: 100, x: left, y: 0, toJSON: () => ({}) });

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('ItemTooltip stays inside the screen', () => {
  it('shifts left when it would pass the right edge', () => {
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect(630, 270) as DOMRect);
    const { getByRole } = render(<ItemTooltip id="t" cell={cell} slot="Head" lang="en" />);
    expect(getByRole('tooltip').style.left).toBe('-108px');
  });
  it('shifts right when it would pass the left edge', () => {
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect(-40, 270) as DOMRect);
    const { getByRole } = render(<ItemTooltip id="t" cell={cell} slot="Head" lang="en" />);
    expect(getByRole('tooltip').style.left).toBe('48px');
  });
  it('no shift when it fits', () => {
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect(100, 270) as DOMRect);
    const { getByRole } = render(<ItemTooltip id="t" cell={cell} slot="Head" lang="en" />);
    expect(getByRole('tooltip').style.left).toBe('');
  });
  it('a tooltip anchored on the right is placed by left too', () => {
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect(-13, 270) as DOMRect);
    vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockReturnValue(-300);
    const { getByRole } = render(<ItemTooltip id="t" cell={cell} slot="Head" lang="en" />);
    expect(getByRole('tooltip').style.left).toBe('-279px');
    expect(getByRole('tooltip').style.right).toBe('auto');
  });
});

describe('past-season item', () => {
  it('the tooltip says it is from a past season', () => {
    const { getByText } = render(<ItemTooltip id="t" cell={{ ...cell, pastSeason: true }} slot="Head" lang="uk" />);
    expect(getByText('⌛ З минулого сезону: варто замінити.')).toBeTruthy();
  });
});
