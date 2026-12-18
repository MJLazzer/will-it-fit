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

describe('target mark', () => {
  it('the tick says the target value', () => {
    const { container } = render(<StatBars values={values} targets={{ crit: 30, haste: 22.5 }} lang="en" />);
    expect([...container.querySelectorAll('.tgt')].map((t) => t.textContent)).toEqual(['target 30.00%', 'target 22.50%']);
  });
  it('the part over the target is marked, a hit or a miss below is not', () => {
    const { container } = render(<StatBars values={values} targets={{ crit: 30, haste: 22.5, mastery: 39.95 }} lang="en" />);
    const over = [...container.querySelectorAll('.bar')].map((b) => b.querySelector('.over-part') !== null);
    expect(over).toEqual([true, false, false, false]);
    const part = container.querySelector<HTMLElement>('.over-part')!;
    expect(parseFloat(part.style.height)).toBeGreaterThan(0);
  });
});

describe('target mark low on the bar', () => {
  it('keeps the tick but drops its text where the value label sits', () => {
    const { container } = render(<StatBars values={values} targets={{ crit: 30, vers: 5 }} lang="en" />);
    const ticks = [...container.querySelectorAll('.tgt')];
    expect(ticks).toHaveLength(2);
    expect(ticks.map((t) => t.textContent)).toEqual(['target 30.00%', '']);
  });
});

describe('StatBars: gap to the target in the bars window', () => {
  it('shows each targeted stat\'s deviation with the table\'s colours and words', () => {
    const { container } = render(<StatBars values={values} targets={{ crit: 30, haste: 20, mastery: 40 }} lang="en"
      deviation={{ crit: -0.07, haste: 0.22, mastery: -1.5 }} />);
    const devs = [...container.querySelectorAll('.bar .dev')];
    expect(devs.map((d) => d.textContent)).toEqual(['−0.07', '+0.22 over', '−1.50 under']);
    expect(devs.map((d) => d.className)).toEqual(['dev dev-good', 'dev dev-over', 'dev dev-bad']);
  });
  it('no deviation line for a stat without a target', () => {
    const { container } = render(<StatBars values={values} targets={{ crit: 30 }} lang="en" deviation={{ crit: 0 }} />);
    expect(container.querySelectorAll('.bar .dev')).toHaveLength(1);
  });
  it('Ukrainian words', () => {
    const { container } = render(<StatBars values={values} targets={{ crit: 30 }} lang="uk" deviation={{ crit: 0.5 }} />);
    expect(container.querySelector('.bar .dev')!.textContent).toMatch(/^\+0\.50 \S+/);
  });
});

describe('StatBars: the gap sits by the target line, at the top of the bar', () => {
  it('each deviation is inside its target tick, not in the label at the bottom', () => {
    const { container } = render(<StatBars values={values} targets={{ crit: 30, haste: 20 }} lang="en" deviation={{ crit: -0.07, haste: 0.22 }} />);
    expect(container.querySelectorAll('.tgt .dev')).toHaveLength(2);
    expect(container.querySelectorAll('.lbl .dev')).toHaveLength(0);
  });
});
describe('StatBars: a low target', () => {
  it('a target near the bottom puts the gap above its tick, clear of the value label', () => {
    const { container } = render(<StatBars values={values} targets={{ vers: 5, mastery: 40 }} lang="en" deviation={{ vers: 0, mastery: 0 }} />);
    const devs = [...container.querySelectorAll('.tgt .dev')];
    expect(devs.map((d) => d.classList.contains('above'))).toEqual([false, true]);
  });
});
