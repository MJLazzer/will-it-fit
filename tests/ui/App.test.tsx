// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { render, screen, cleanup, renderHook, act, waitFor, fireEvent } from '@testing-library/react';

vi.mock('../../src/data/load', () => ({ loadSeason: vi.fn() }));
import { loadSeason } from '../../src/data/load';
import { App, useInputs } from '../../src/ui/App';
import { defaultInputs, encodeInputs, saveInputs, INPUTS_KEY } from '../../src/ui/state';

const meta = { season: 's', patch: '1.0', generatedAt: new Date().toISOString(), maxLevel: 90 };
const mini = JSON.parse(readFileSync('tests/fixtures/season.min.json', 'utf8'));
const mocked = vi.mocked(loadSeason);

beforeEach(() => { localStorage.clear(); history.replaceState(null, '', '/'); });
afterEach(() => { cleanup(); mocked.mockReset(); });

describe('useInputs', () => {
  it('hash wins over storage; simcText comes from storage', () => {
    saveInputs({ ...defaultInputs(), specId: 1, simcText: 'bags' });
    window.location.hash = encodeInputs({ ...defaultInputs(), specId: 2 });
    const { result } = renderHook(() => useInputs());
    expect(result.current[0].specId).toBe(2);
    expect(result.current[0].simcText).toBe('bags');
  });
  it('garbage hash keeps stored inputs and does not overwrite them', () => {
    const stored = { ...defaultInputs(), specId: 1 };
    saveInputs(stored);
    window.location.hash = 'garbage!!';
    const { result } = renderHook(() => useInputs());
    expect(result.current[0]).toEqual(stored);
    expect(JSON.parse(localStorage.getItem(INPUTS_KEY)!)).toEqual(stored);
  });
  it('hash inputs are not saved until the first edit', () => {
    saveInputs({ ...defaultInputs(), specId: 1 });
    const hash = encodeInputs({ ...defaultInputs(), specId: 2 });
    window.location.hash = hash;
    const { result } = renderHook(() => useInputs());
    expect(JSON.parse(localStorage.getItem(INPUTS_KEY)!).specId).toBe(1);
    expect(window.location.hash).toBe('#' + hash);
    act(() => result.current[1]({ raceId: 'human' }));
    const saved = JSON.parse(localStorage.getItem(INPUTS_KEY)!);
    expect(saved.specId).toBe(2);
    expect(saved.raceId).toBe('human');
  });
});

describe('App', () => {
  it('shows loading, then ready; lang switch updates document lang', async () => {
    mocked.mockResolvedValue({ ...mini, meta } as never);
    render(<App />);
    expect(screen.getByRole('status')).toBeTruthy();
    await waitFor(() => expect(screen.getByText(/Season wishlist/)).toBeTruthy());
    expect(document.documentElement.lang).toBe('en');
    fireEvent.click(screen.getByText('UA'));
    expect(document.documentElement.lang).toBe('uk');
    expect(localStorage.getItem('wsp.lang')).toBe('uk');
    expect(screen.getByText(/Вішліст сезону/)).toBeTruthy();
  });
  it('accent follows the chosen spec', async () => {
    const specs = [
      ...mini.specs,
      { ...mini.specs[0], id: 104, classId: 11, className: 'Druid', name: 'Guardian' },
      { ...mini.specs[0], id: 65, classId: 2, className: 'Paladin', name: 'Holy' },
    ];
    mocked.mockResolvedValue({ ...mini, specs, meta } as never);
    const { container } = render(<App />);
    const select = await screen.findByLabelText('Specialization');
    const app = container.querySelector('.app') as HTMLElement;
    expect(app.style.getPropertyValue('--accent')).toBe('#2fe39a');
    fireEvent.change(select, { target: { value: '104' } });
    expect(app.style.getPropertyValue('--accent')).toBe('#FF7C0A');
    fireEvent.change(select, { target: { value: '65' } });
    expect(app.style.getPropertyValue('--accent')).toBe('#F48CBA');
  });

  it('shows validation errors and retries', async () => {
    mocked.mockRejectedValueOnce(new Error('invalid season data:\nitems[0].id bad\nspecs missing'));
    mocked.mockResolvedValueOnce({ ...mini, meta } as never);
    render(<App />);
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(screen.getByText('items[0].id bad')).toBeTruthy();
    fireEvent.click(screen.getByText('Retry'));
    await waitFor(() => expect(screen.getByText(/Season wishlist/)).toBeTruthy());
    expect(mocked).toHaveBeenCalledTimes(2);
  });
  it('mounts the input forms and persists an edit', async () => {
    mocked.mockResolvedValue({ ...mini, meta } as never);
    render(<App />);
    await waitFor(() => expect(screen.getByLabelText('Crit target (%)')).toBeTruthy());
    fireEvent.change(screen.getByLabelText('Crit target (%)'), { target: { value: '25' } });
    expect(JSON.parse(localStorage.getItem(INPUTS_KEY)!).targets).toEqual({ crit: 25 });
    fireEvent.click(screen.getByText('UA'));
    expect(screen.getByLabelText('Крит: ціль (%)')).toBeTruthy();
  });
  it('settings and results are separate columns', async () => {
    mocked.mockResolvedValue({ ...mini, meta } as never);
    const { container } = render(<App />);
    await waitFor(() => expect(screen.getByLabelText('Crit target (%)')).toBeTruthy());
    const left = [...container.querySelectorAll('.col-settings')];
    const right = container.querySelector('.col-results')!;
    const inLeft = (el: Element) => left.some((l) => l.contains(el));
    expect(inLeft(screen.getByLabelText('Crit target (%)'))).toBe(true);
    expect(inLeft(screen.getByRole('button', { name: '+ Add item' }))).toBe(true);
    const bar = screen.getByRole('region', { name: 'Search settings' });
    expect(bar.contains(screen.getByRole('button', { name: 'Find gear' }))).toBe(true);
    expect(inLeft(bar) || right.contains(bar)).toBe(false);
    expect(inLeft(right) || left.some((l) => right.contains(l))).toBe(false);
  });
});
