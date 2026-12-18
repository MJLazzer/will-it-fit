// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { StatBars, barScale } from '../../src/ui/StatBars';

afterEach(cleanup);
const values = { crit: 30.123, haste: 20, mastery: 40, vers: 5 };

describe('barScale', () => {
  it('barScale never returns zero', () => {
    expect(barScale({ crit: 0, haste: 0, mastery: 0, vers: 0 }, {})).toBeGreaterThan(0);
  });
  it('scale is 1.15 × the largest value or target', () => {
    expect(barScale({ crit: 30, haste: 20, mastery: 40, vers: 5 }, { mastery: 50 })).toBeCloseTo(57.5, 9);
  });
});

describe('StatBars', () => {
  it('renders four bars in STATS order', () => {
    const { container } = render(<StatBars values={values} targets={{}} lang="en" />);
    const bars = container.querySelectorAll('.bar');
    expect(bars).toHaveLength(4);
    expect([...bars].map((b) => b.textContent)).toEqual(['30.12%Crit', '20.00%Haste', '40.00%Mastery', '5.00%Versatility']);
  });
  it('stat without target has no tick', () => {
    const { container } = render(<StatBars values={values} targets={{ crit: 30 }} lang="en" />);
    expect(container.querySelectorAll('.tgt')).toHaveLength(1);
  });
  it('labels use two decimals', () => {
    const { container } = render(<StatBars values={values} targets={{}} lang="en" />);
    expect(container.textContent).toContain('30.12%');
  });
  it('bars are hidden from screen readers', () => {
    const { container } = render(<StatBars values={values} targets={{}} lang="en" />);
    expect(container.querySelector('.stat-bars')!.getAttribute('aria-hidden')).toBe('true');
  });
  it('all zeros render finite heights', () => {
    const { container } = render(<StatBars values={{ crit: 0, haste: 0, mastery: 0, vers: 0 }} targets={{}} lang="en" />);
    for (const f of container.querySelectorAll<HTMLElement>('.fill')) expect(f.style.height).toBe('0%');
  });
});

describe('StatBars with before values', () => {
  const before = { crit: 25, haste: 60, mastery: 40, vers: 5 };
  it('draws a before bar per stat and scales to include it', () => {
    const { container } = render(<StatBars values={values} targets={{}} before={before} lang="en" />);
    expect(container.querySelectorAll('.fill.old')).toHaveLength(4);
    expect([...container.querySelectorAll('.was')].map((e) => e.textContent)).toEqual(['25.00%', '60.00%', '40.00%', '5.00%']);
    expect(barScale(values, {}, before)).toBeCloseTo(69, 9);
  });
  it('no before bars without before values', () => {
    const { container } = render(<StatBars values={values} targets={{}} lang="en" />);
    expect(container.querySelectorAll('.fill.old, .was')).toHaveLength(0);
  });
});
