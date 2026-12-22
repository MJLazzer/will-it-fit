// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { StatBars, barScale, barScales } from '../../src/ui/StatBars';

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
  it('renders four rows in STATS order, name then value', () => {
    const { container } = render(<StatBars values={values} targets={{}} lang="en" />);
    const labels = container.querySelectorAll('.bar .lbl');
    expect(labels).toHaveLength(4);
    expect([...labels].map((b) => b.textContent)).toEqual(['Crit30.12%', 'Haste20.00%', 'Mastery40.00%', 'Versatility5.00%']);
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
  it('all zeros render finite widths', () => {
    const { container } = render(<StatBars values={{ crit: 0, haste: 0, mastery: 0, vers: 0 }} targets={{}} lang="en" />);
    for (const f of container.querySelectorAll<HTMLElement>('.fill')) expect(f.style.width).toBe('0%');
  });
  it('bar length follows the value on the shared scale', () => {
    const { container } = render(<StatBars values={values} targets={{}} lang="en" />);
    const w = [...container.querySelectorAll<HTMLElement>('.fill')].map((f) => parseFloat(f.style.width));
    expect(w[2]).toBeCloseTo((40 / (40 * 1.15)) * 100, 3);
    expect(w[3]).toBeCloseTo((5 / (40 * 1.15)) * 100, 3);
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

describe('target mark', () => {
  it('the tick sits at the target on the bar, and the row says the target value', () => {
    const { container } = render(<StatBars values={values} targets={{ crit: 30, haste: 22.5 }} lang="en" />);
    const ticks = [...container.querySelectorAll<HTMLElement>('.tgt')];
    expect(parseFloat(ticks[0].style.left)).toBeCloseTo((30 / (40 * 1.15)) * 100, 3);
    expect([...container.querySelectorAll('.tgt-text')].map((t) => t.textContent)).toEqual(['target 30.00%', 'target 22.50%']);
  });
  it('the part over the target is marked, a hit or a miss below is not', () => {
    const { container } = render(<StatBars values={values} targets={{ crit: 30, haste: 22.5, mastery: 39.95 }} lang="en" />);
    const over = [...container.querySelectorAll('.bar')].map((b) => b.querySelector('.over-part') !== null);
    expect(over).toEqual([true, false, false, false]);
    const part = container.querySelector<HTMLElement>('.over-part')!;
    expect(parseFloat(part.style.width)).toBeGreaterThan(0);
  });
});

describe('StatBars: gap to the target', () => {
  it('shows each targeted stat\'s deviation with the table\'s colours and words', () => {
    const { container } = render(<StatBars values={values} targets={{ crit: 30, haste: 20, mastery: 40 }} lang="en"
      deviation={{ crit: -0.07, haste: 0.22, mastery: -1.5 }} />);
    const devs = [...container.querySelectorAll('.bar .gap .dev')];
    expect(devs.map((d) => d.textContent)).toEqual(['−0.07', '+0.22 over', '−1.50 under']);
    expect(devs.map((d) => d.className)).toEqual(['dev dev-good', 'dev dev-over', 'dev dev-bad']);
  });
  it('no deviation for a stat without a target', () => {
    const { container } = render(<StatBars values={values} targets={{ crit: 30 }} lang="en" deviation={{ crit: 0, haste: 1 }} />);
    expect(container.querySelectorAll('.bar .dev')).toHaveLength(1);
  });
  it('Ukrainian words', () => {
    const { container } = render(<StatBars values={values} targets={{ crit: 30 }} lang="uk" deviation={{ crit: 0.5 }} />);
    expect(container.querySelector('.bar .dev')!.textContent).toMatch(/^\+0\.50 \S+/);
  });
});

describe('barScales: a stat far above the others gets its own scale', () => {
  it('Mistweaver mastery (851 %) does not shrink the other bars; ordinary values share one scale', () => {
    const mw = barScales({ crit: 20, haste: 25, mastery: 851, vers: 8 }, { mastery: 900 });
    expect(mw.mastery).toBeCloseTo(900 * 1.15, 6);
    expect(mw.crit).toBeCloseTo(25 * 1.15, 6);
    expect(mw.haste).toBe(mw.crit);
    const usual = barScales({ crit: 20, haste: 25, mastery: 60, vers: 15 }, {});
    expect(new Set(Object.values(usual)).size).toBe(1);
  });
});
