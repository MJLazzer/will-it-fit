// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { useState } from 'react';
import { readFileSync } from 'node:fs';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { ItemPicker } from '../../src/ui/ItemPicker';
import { defaultInputs, type Inputs } from '../../src/ui/state';
import type { SeasonData } from '../../src/core/types';

const data = JSON.parse(readFileSync('tests/fixtures/season.min.json', 'utf8')) as SeasonData;
const base = (o: Partial<Inputs> = {}): Inputs => ({ ...defaultInputs(), specId: 72, level: 280, ...o });

function Harness({ initial, spy }: { initial: Inputs; spy: (i: Inputs) => void }) {
  const [inputs, setInputs] = useState(initial);
  return <ItemPicker inputs={inputs} data={data} lang="en" onChange={(p) => { const n = { ...inputs, ...p }; spy(n); setInputs(n); }} />;
}

afterEach(cleanup);

describe('ItemPicker', () => {
  it('add button disabled without a spec', () => {
    render(<Harness initial={base({ specId: null })} spy={vi.fn()} />);
    expect((screen.getByRole('button', { name: '+ Add item' }) as HTMLButtonElement).disabled).toBe(true);
  });
  it('choosing an item adds an item lock', () => {
    const spy = vi.fn();
    render(<Harness initial={base()} spy={spy} />);
    fireEvent.click(screen.getByRole('button', { name: '+ Add item' }));
    fireEvent.change(screen.getByLabelText('Slot'), { target: { value: 'finger' } });
    fireEvent.click(screen.getByRole('button', { name: 'Choose Test Ring' }));
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ locked: { finger1: 'w:1002*' } }));
  });
  it('search filters the list', () => {
    render(<Harness initial={base()} spy={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: '+ Add item' }));
    fireEvent.change(screen.getByLabelText('Slot'), { target: { value: 'main_hand' } });
    expect(screen.getByRole('button', { name: 'Choose Test Sword' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Search by name'), { target: { value: 'axe' } });
    expect(screen.queryByRole('button', { name: 'Choose Test Sword' })).toBeNull();
    expect(screen.getByText('No items for this slot')).toBeTruthy();
  });
  it('stats select rewrites the lock to an exact pair', () => {
    const spy = vi.fn();
    render(<Harness initial={base()} spy={spy} />);
    fireEvent.click(screen.getByRole('button', { name: '+ Add item' }));
    fireEvent.change(screen.getByLabelText('Slot'), { target: { value: 'main_hand' } });
    fireEvent.click(screen.getByRole('button', { name: 'Choose Test Sword' }));
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ locked: { main_hand: 'w:1003*' } }));
    fireEvent.change(screen.getByLabelText('Stats'), { target: { value: 'crit-haste' } });
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ locked: { main_hand: 'w:1003:crit-haste*' } }));
    fireEvent.change(screen.getByLabelText('Stats'), { target: { value: '' } });
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ locked: { main_hand: 'w:1003*' } }));
  });
});
