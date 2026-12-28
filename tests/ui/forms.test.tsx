// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { useState } from 'react';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { CharacterForm } from '../../src/ui/CharacterForm';
import { TargetsForm } from '../../src/ui/TargetsForm';
import { OptionsForm } from '../../src/ui/OptionsForm';
import { RioImport } from '../../src/ui/RioImport';
import { rioToSimc } from '../../src/core/raiderio';
import { defaultInputs, type Inputs } from '../../src/ui/state';
import type { SeasonData } from '../../src/core/types';

const mini = JSON.parse(readFileSync('tests/fixtures/season.min.json', 'utf8')) as SeasonData;
const real = JSON.parse(readFileSync('public/data/midnight-s2/season.json', 'utf8')) as SeasonData;
const normal = readFileSync('tests/fixtures/simc/normal.txt', 'utf8');

const data: SeasonData = {
  ...mini,
  tracks: [
    { id: 'champion', name: 'Champion', ilvls: [292, 295, 298, 302, 305, 308] },
    { id: 'hero', name: 'Hero', ilvls: [305, 308, 311, 315, 318, 321] },
  ],
  buffs: [
    ...mini.buffs,
    { id: 10, kind: 'flask', name: 'Flask A', rating: {}, pct: {} },
    { id: 11, kind: 'food', name: 'Food B', rating: {}, pct: {} },
  ],
};
real.catalystCurrencyId = 3465;
data.catalystCurrencyId = 3465;
const inp = (o: Partial<Inputs> = {}): Inputs => ({ ...defaultInputs(), ...o });

afterEach(cleanup);

describe('TargetsForm: mastery limit follows the spec (Mistweaver shows hundreds of %)', () => {
  const mastery = () => screen.getByLabelText('Mastery target (%)') as HTMLInputElement;
  it('Mistweaver takes 851 % mastery; Holy Paladin refuses it and names its limit', () => {
    const onChange = vi.fn();
    render(<TargetsForm inputs={inp({ specId: 270 })} data={real} lang="en" onChange={onChange} />);
    fireEvent.change(mastery(), { target: { value: '851.49' } });
    expect(onChange.mock.calls[0][0].targets).toEqual({ mastery: 851.49 });
    expect(screen.queryByRole('alert')).toBeNull();
    cleanup();
    const onPal = vi.fn();
    render(<TargetsForm inputs={inp({ specId: 65 })} data={real} lang="en" onChange={onPal} />);
    fireEvent.change(mastery(), { target: { value: '851.49' } });
    expect(onPal).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toMatch(/from 0 to 150 /);
    fireEvent.change(screen.getByLabelText('Crit target (%)'), { target: { value: '101' } });
    expect(screen.getAllByRole('alert')[0].textContent).toMatch(/from 0 to 100 /); // crit comes first
  });
  it('spec and target changing together: the new value is checked, not the old text', () => {
    const { rerender } = render(<TargetsForm inputs={inp({ specId: 270, targets: { mastery: 851 } })} data={real} lang="en" onChange={vi.fn()} />);
    rerender(<TargetsForm inputs={inp({ specId: 65, targets: { mastery: 30 } })} data={real} lang="en" onChange={vi.fn()} />);
    expect(mastery().value).toBe('30');
    expect(mastery().getAttribute('aria-invalid')).toBeNull();
  });
  it('a mastery the new spec cannot have turns red when the spec changes, and clears when it is allowed again', () => {
    const { rerender } = render(<TargetsForm inputs={inp({ specId: 270, targets: { mastery: 851 } })} data={real} lang="en" onChange={vi.fn()} />);
    expect(screen.queryByRole('alert')).toBeNull();
    rerender(<TargetsForm inputs={inp({ specId: 65, targets: { mastery: 851 } })} data={real} lang="en" onChange={vi.fn()} />);
    expect(mastery().getAttribute('aria-invalid')).toBe('true');
    rerender(<TargetsForm inputs={inp({ specId: 270, targets: { mastery: 851 } })} data={real} lang="en" onChange={vi.fn()} />);
    expect(mastery().getAttribute('aria-invalid')).toBeNull();
  });
});

describe('TargetsForm', () => {
  it('typing 30 sets targets.crit', () => {
    const onChange = vi.fn();
    render(<TargetsForm inputs={inp()} data={data} lang="en" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Crit target (%)'), { target: { value: '30' } });
    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange.mock.calls[0][0].targets).toEqual({ crit: 30 });
  });
  it('clearing removes the key', () => {
    const onChange = vi.fn();
    render(<TargetsForm inputs={inp({ targets: { crit: 30, haste: 10 } })} data={data} lang="en" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Crit target (%)'), { target: { value: '' } });
    expect(onChange.mock.calls[0][0].targets).toEqual({ haste: 10 });
  });
  it('101 shows a message and does not call onChange', () => {
    const onChange = vi.fn();
    render(<TargetsForm inputs={inp()} data={data} lang="en" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Crit target (%)'), { target: { value: '101' } });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toMatch(/0.*100/);
  });
  it('rejects more than 2 decimals, accepts comma decimal', () => {
    const onChange = vi.fn();
    render(<TargetsForm inputs={inp()} data={data} lang="en" onChange={onChange} />);
    const f = screen.getByLabelText('Haste target (%)');
    fireEvent.change(f, { target: { value: '12.345' } });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.change(f, { target: { value: '12,5' } });
    expect(onChange.mock.calls[0][0].targets).toEqual({ haste: 12.5 });
  });
  it('trailing separator is still being typed: no error, no onChange', () => {
    const onChange = vi.fn();
    render(<TargetsForm inputs={inp()} data={data} lang="en" onChange={onChange} />);
    const f = screen.getByLabelText('Crit target (%)');
    fireEvent.change(f, { target: { value: '30.' } });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.change(f, { target: { value: '30.5' } });
    expect(onChange.mock.calls[0][0].targets).toEqual({ crit: 30.5 });
  });
  it('the buffs switch lives in the control bar, not here', () => {
    render(<TargetsForm inputs={inp()} data={data} lang="en" onChange={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'No buffs' })).toBeNull();
  });
  it('no importance fields and no importance explanation', () => {
    render(<TargetsForm inputs={inp()} data={data} lang="en" onChange={vi.fn()} />);
    expect(screen.queryByLabelText(/importance/i)).toBeNull();
    expect(screen.queryByText(/when not every target can be hit at once/)).toBeNull();
  });
  it('no rating line before spec and race are chosen', () => {
    render(<TargetsForm inputs={inp({ targets: { crit: 25 } })} data={data} lang="en" onChange={vi.fn()} />);
    expect(screen.queryByTestId('target-rating-crit')).toBeNull();
  });
  it('shows the gear rating a target needs', () => {
    render(<TargetsForm inputs={inp({ targets: { crit: 25 }, specId: data.specs[0].id, raceId: data.races[0].id })} data={data} lang="en" onChange={vi.fn()} />);
    expect(screen.getByTestId('target-rating-crit').textContent).toMatch(/^≈ \d+ rating from gear$/);
    expect(screen.queryByTestId('target-rating-haste')).toBeNull();
  });
  it('Ukrainian rating line', () => {
    render(<TargetsForm inputs={inp({ targets: { crit: 25 }, specId: data.specs[0].id, raceId: data.races[0].id })} data={data} lang="uk" onChange={vi.fn()} />);
    expect(screen.getByTestId('target-rating-crit').textContent).toMatch(/^≈ \d+ рейтингу з речей$/);
  });
  it('shows an approximate current % hint when equipped items are ignored', () => {
    render(<TargetsForm inputs={inp({ specId: 72, raceId: 'human', simcText: normal })} data={data} lang="en" onChange={() => {}} />);
    const hint = screen.getByTestId('current-crit');
    expect(hint.textContent).toMatch(/^≈ Current: \d+(\.\d+)?%/);
    expect(hint.getAttribute('title')).toBeTruthy();
  });
  it('shows an exact hint with real data and no hint without SimC', () => {
    const { rerender } = render(<TargetsForm inputs={inp()} data={real} lang="en" onChange={() => {}} />);
    expect(screen.queryByTestId('current-crit')).toBeNull();
    rerender(<TargetsForm inputs={inp({ specId: 72, raceId: 'human', simcText: normal })} data={real} lang="en" onChange={() => {}} />);
    expect(screen.getByTestId('current-crit').textContent).toMatch(/\d+\.\d+%/);
  });
});

describe('CharacterForm', () => {
  it('pasting SimC sets spec, race, loadout, and catalyst charges in bag mode', () => {
    const onChange = vi.fn();
    render(<CharacterForm inputs={inp({ mode: 'bag' })} data={data} lang="en" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('SimC export'), { target: { value: normal } });
    const next = onChange.mock.calls[0][0] as Inputs;
    expect(next.specId).toBe(72);
    expect(next.raceId).toBe('human');
    expect(next.simcText).toBe(normal);
    expect(next.loadout).toMatch(/^CgEA/);
    expect(next.catalystCharges).toBe(5);
  });
  it('wishlist mode leaves catalyst charges alone', () => {
    const onChange = vi.fn();
    render(<CharacterForm inputs={inp({ catalystCharges: 3 })} data={data} lang="en" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('SimC export'), { target: { value: normal } });
    expect(onChange.mock.calls[0][0].catalystCharges).toBe(3);
  });
  it('unknown spec: error shown, paste kept, no onChange', () => {
    const onChange = vi.fn();
    const noSpec = { ...data, specs: [] };
    render(<CharacterForm inputs={inp()} data={noSpec} lang="en" onChange={onChange} />);
    const ta = screen.getByLabelText('SimC export') as HTMLTextAreaElement;
    fireEvent.change(ta, { target: { value: normal } });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toMatch(/warrior fury.*not in/);
    expect(ta.value).toBe(normal);
  });
  it('garbage paste shows the parser error', () => {
    const onChange = vi.fn();
    render(<CharacterForm inputs={inp()} data={data} lang="en" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('SimC export'), { target: { value: 'hello' } });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toBeTruthy();
  });
  it('spec picker is grouped by class and race picker lists all races', () => {
    const onChange = vi.fn();
    render(<CharacterForm inputs={inp()} data={real} lang="en" onChange={onChange} />);
    const spec = screen.getByLabelText('Specialization') as HTMLSelectElement;
    expect(spec.querySelectorAll('optgroup').length).toBeGreaterThan(5);
    expect(screen.getByRole('option', { name: 'Fury Warrior' })).toBeTruthy();
    expect((screen.getByLabelText('Race') as HTMLSelectElement).options.length).toBeGreaterThan(real.races.length - 1);
    fireEvent.change(spec, { target: { value: '72' } });
    expect(onChange.mock.calls[0][0].specId).toBe(72);
  });
  it('rejects a garbage loadout string', () => {
    const onChange = vi.fn();
    render(<CharacterForm inputs={inp({ specId: 72 })} data={real} lang="en" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Talent loadout string'), { target: { value: 'not a loadout!' } });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toBeTruthy();
  });
  it('accepts a valid loadout string', () => {
    const onChange = vi.fn();
    const s = readFileSync('tests/fixtures/talents/fury-slayer-method.txt', 'utf8').trim();
    render(<CharacterForm inputs={inp({ specId: 72 })} data={real} lang="en" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Talent loadout string'), { target: { value: s } });
    expect(onChange.mock.calls[0][0].loadout).toBe(s);
  });
});

describe('CharacterForm: races the class can be', () => {
  const raceOptions = () => [...(screen.getByLabelText('Race') as HTMLSelectElement).options].map((o) => o.text).slice(1);
  const specOf = (cls: string, name: string) => real.specs.find((s) => s.className === cls && s.name === name)!.id;

  it('lists only the races of the chosen class, as in the game', () => {
    render(<CharacterForm inputs={inp({ specId: specOf('Evoker', 'Devastation') })} data={real} lang="en" onChange={vi.fn()} />);
    expect(raceOptions()).toEqual(['Dracthyr']);
    cleanup();
    render(<CharacterForm inputs={inp({ specId: specOf('Demon Hunter', 'Havoc') })} data={real} lang="en" onChange={vi.fn()} />);
    expect(raceOptions()).toEqual(['Night Elf', 'Blood Elf', 'Void Elf']);
    cleanup();
    render(<CharacterForm inputs={inp({ specId: specOf('Paladin', 'Holy') })} data={real} lang="en" onChange={vi.fn()} />);
    expect(raceOptions()).not.toContain('Night Elf');
    expect(raceOptions()).toContain('Blood Elf');
    cleanup();
    render(<CharacterForm inputs={inp()} data={real} lang="en" onChange={vi.fn()} />);
    expect(raceOptions()).toHaveLength(real.races.length);
  });

  it('a class change drops a race it cannot be, keeps one it can, and picks the only one', () => {
    const onChange = vi.fn();
    render(<CharacterForm inputs={inp({ specId: specOf('Warrior', 'Fury'), raceId: 'gnome' })} data={real} lang="en" onChange={onChange} />);
    const spec = screen.getByLabelText('Specialization');
    fireEvent.change(spec, { target: { value: String(specOf('Druid', 'Guardian')) } });
    expect(onChange.mock.calls[0][0].raceId).toBeNull();
    fireEvent.change(spec, { target: { value: String(specOf('Mage', 'Fire')) } });
    expect(onChange.mock.calls[1][0].raceId).toBe('gnome');
    fireEvent.change(spec, { target: { value: String(specOf('Evoker', 'Augmentation')) } });
    expect(onChange.mock.calls[2][0].raceId).toBe('dracthyr');
  });

  it('a race set by an import stays listed even if the table does not allow it', () => {
    render(<CharacterForm inputs={inp({ specId: specOf('Evoker', 'Devastation'), raceId: 'human' })} data={real} lang="en" onChange={vi.fn()} />);
    expect(raceOptions()).toEqual(['Human', 'Dracthyr']);
    expect((screen.getByLabelText('Race') as HTMLSelectElement).value).toBe('human');
  });
});

describe('CharacterForm loadout sync and validation', () => {
  const method = readFileSync('tests/fixtures/talents/fury-slayer-method.txt', 'utf8').trim();
  it('loadout box follows inputs.loadout after a paste / external change', () => {
    const { rerender } = render(<CharacterForm inputs={inp()} data={data} lang="en" onChange={() => {}} />);
    const box = screen.getByLabelText('Talent loadout string') as HTMLInputElement;
    expect(box.value).toBe('');
    rerender(<CharacterForm inputs={inp({ loadout: 'CgEAabc' })} data={data} lang="en" onChange={() => {}} />);
    expect(box.value).toBe('CgEAabc');
  });
  it('paste through BagImport updates the box when parent applies onChange', () => {
    function Host() {
      const [i, setI] = useState(inp());
      return <CharacterForm inputs={i} data={data} lang="en" onChange={setI} />;
    }
    render(<Host />);
    fireEvent.change(screen.getByLabelText('SimC export'), { target: { value: normal } });
    expect((screen.getByLabelText('Talent loadout string') as HTMLInputElement).value).toMatch(/^CgEA/);
  });
  it('without a spec, garbage is rejected', () => {
    const onChange = vi.fn();
    render(<CharacterForm inputs={inp()} data={real} lang="en" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Talent loadout string'), { target: { value: 'garbage!!' } });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toBeTruthy();
  });
  it('without a spec, a valid string is accepted and sets the spec from its header', () => {
    const onChange = vi.fn();
    render(<CharacterForm inputs={inp()} data={real} lang="en" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Talent loadout string'), { target: { value: method } });
    expect(onChange.mock.calls[0][0].loadout).toBe(method);
    expect(onChange.mock.calls[0][0].specId).toBe(72);
  });
  it('revalidates when the spec changes (stale error clears / note appears)', () => {
    const onChange = vi.fn();
    const { rerender } = render(<CharacterForm inputs={inp({ specId: 72 })} data={real} lang="en" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Talent loadout string'), { target: { value: 'bad!' } });
    expect(screen.getByRole('alert')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Talent loadout string'), { target: { value: method } });
    expect(screen.queryByRole('alert')).toBeNull();
    rerender(<CharacterForm inputs={inp({ specId: 71, loadout: method })} data={real} lang="en" onChange={onChange} />);
    expect(screen.getByText(/different specialization/)).toBeTruthy();
  });
});

describe('OptionsForm', () => {
  it('level picker lists each track ilvl, wishlist only', () => {
    const onChange = vi.fn();
    render(<OptionsForm inputs={inp()} data={data} lang="en" onChange={onChange} />);
    expect(screen.getByRole('option', { name: /Hero 6\/6.*ilvl 321/ })).toBeTruthy();
    expect(screen.getByRole('option', { name: /Champion 1\/6.*ilvl 292/ })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Item level'), { target: { value: '321' } });
    expect(onChange.mock.calls[0][0].level).toBe(321);
    expect(screen.queryByLabelText('Count Great Vault')).toBeNull();
    expect(screen.queryByText(/Great Vault|delve/i)).toBeNull();
    expect(screen.queryByLabelText('Catalyst charges')).toBeNull();
  });
  it('bag mode: catalyst charges, no level/vault; validates integer', () => {
    const onChange = vi.fn();
    render(<OptionsForm inputs={inp({ mode: 'bag' })} data={data} lang="en" onChange={onChange} />);
    expect(screen.queryByLabelText('Item level')).toBeNull();
    expect(screen.queryByLabelText('Count Great Vault')).toBeNull();
    const c = screen.getByLabelText('Catalyst charges');
    fireEvent.change(c, { target: { value: '1.5' } });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toBeTruthy();
    fireEvent.change(c, { target: { value: '2' } });
    expect(onChange.mock.calls[0][0].catalystCharges).toBe(2);
  });
  it('tier-set toggle', () => {
    const onChange = vi.fn();
    render(<OptionsForm inputs={inp()} data={data} lang="en" onChange={onChange} />);
    fireEvent.click(screen.getByLabelText('Require 4-piece tier set'));
    expect(onChange.mock.calls[0][0].requireSet).toBe(false);
  });
  it('flask/food locks only with buffs column; Auto = null', () => {
    const onChange = vi.fn();
    const { rerender } = render(<OptionsForm inputs={inp({ column: 'noBuffs' })} data={data} lang="en" onChange={onChange} />);
    expect(screen.queryByLabelText('Flask')).toBeNull();
    rerender(<OptionsForm inputs={inp({ lockedFlask: 10, column: 'withBuffs' })} data={data} lang="en" onChange={onChange} />);
    const flask = screen.getByLabelText('Flask') as HTMLSelectElement;
    expect(flask.value).toBe('10');
    expect(screen.getByRole('option', { name: 'Food B' })).toBeTruthy();
    fireEvent.change(flask, { target: { value: '' } });
    expect(onChange.mock.calls[0][0].lockedFlask).toBeNull();
  });
});

describe('BagImport: bag locks follow the export', () => {
  const bank = readFileSync('tests/fixtures/simc/bank.txt', 'utf8');
  const locked = { head: 'b:0', finger1: 'b:12~cat', neck: 'w:1002' };
  it('pasting a different export clears every bag lock and keeps wishlist locks', () => {
    const onChange = vi.fn();
    render(<CharacterForm inputs={inp({ mode: 'bag', simcText: normal, locked })} data={data} lang="en" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('SimC export'), { target: { value: bank } });
    expect(onChange.mock.calls[0][0].locked).toEqual({ neck: 'w:1002' });
  });
  it('re-pasting the same export (other whitespace) keeps bag locks', () => {
    const onChange = vi.fn();
    render(<CharacterForm inputs={inp({ mode: 'bag', simcText: normal, locked })} data={data} lang="en" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('SimC export'), { target: { value: `${normal}\n\n` } });
    expect(onChange.mock.calls[0][0].locked).toEqual(locked);
  });
  it('clearing the export clears bag locks', () => {
    const onChange = vi.fn();
    render(<CharacterForm inputs={inp({ mode: 'bag', simcText: normal, locked })} data={data} lang="en" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(onChange.mock.calls[0][0].locked).toEqual({ neck: 'w:1002' });
  });
  it('SimC hint tells to open the bank first', () => {
    render(<CharacterForm inputs={inp()} data={data} lang="en" onChange={() => {}} />);
    expect(screen.getByText(/open your bank/i)).toBeTruthy();
  });
});

describe('CharacterForm: loadout of another class', () => {
  it('notes that the talents are ignored', () => {
    const method = readFileSync('tests/fixtures/talents/fury-slayer-method.txt', 'utf8').trim();
    render(<CharacterForm inputs={inp({ specId: 63, loadout: method })} data={real} lang="en" onChange={() => {}} />);
    expect(screen.getByText(/another class/)).toBeTruthy();
    expect(screen.queryByText(/different specialization/)).toBeNull();
  });
});

describe('CharacterForm: Touch of Elune', () => {
  it('shows the time-of-day choice only for a race with one; changing it sets inputs.timeOfDay', () => {
    const onChange = vi.fn();
    const { rerender } = render(<CharacterForm inputs={inp({ raceId: 'human' })} data={real} lang="en" onChange={onChange} />);
    expect(screen.queryByLabelText(/Touch of Elune/)).toBeNull();
    rerender(<CharacterForm inputs={inp({ raceId: 'night_elf' })} data={real} lang="en" onChange={onChange} />);
    const sel = screen.getByLabelText(/Touch of Elune/) as HTMLSelectElement;
    expect(sel.value).toBe('night');
    expect(screen.getByRole('option', { name: /night.*\+1% haste/i })).toBeTruthy();
    expect(screen.getByRole('option', { name: /day.*\+1% crit/i })).toBeTruthy();
    fireEvent.change(sel, { target: { value: 'day' } });
    expect(onChange.mock.calls.at(-1)![0].timeOfDay).toBe('day');
  });
});

describe('TargetsForm: current % follows Touch of Elune', () => {
  it('switching night / day in the character form refreshes the current crit and haste', () => {
    const elfExport = readFileSync('tests/golden/guardian-druid.simc.txt', 'utf8');
    function Both() {
      const [inputs, setInputs] = useState<Inputs>(inp({ specId: 104, raceId: 'night_elf', simcText: elfExport, column: 'noBuffs' }));
      return <><CharacterForm inputs={inputs} data={real} lang="en" onChange={setInputs} /><TargetsForm inputs={inputs} data={real} lang="en" onChange={setInputs} /></>;
    }
    render(<Both />);
    expect(screen.getByTestId('current-haste').textContent).toMatch(/24\.37/);
    expect(screen.getByTestId('current-crit').textContent).toMatch(/31\.04/);
    fireEvent.change(screen.getByLabelText(/Touch of Elune/), { target: { value: 'day' } });
    expect(screen.getByTestId('current-haste').textContent).toMatch(/23\.14/);
    expect(screen.getByTestId('current-crit').textContent).toMatch(/32\.04/);
  });
});

describe('OptionsForm: where the gear comes from', () => {
  it('the sources switch lives in the control bar, not here', () => {
    render(<OptionsForm inputs={inp()} data={data} lang="en" onChange={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'M+ only' })).toBeNull();
  });
});

describe('OptionsForm: Spark of Tides', () => {
  it('shows the auto count and takes a number, wishlist only', () => {
    const onChange = vi.fn();
    const { rerender } = render(<OptionsForm inputs={inp()} data={data} lang="en" onChange={onChange} />);
    const f = screen.getByLabelText('Spark of Tides') as HTMLInputElement;
    expect(screen.getByText(/1 per week since the season started/)).toBeTruthy();
    fireEvent.change(f, { target: { value: '8' } });
    fireEvent.blur(f);
    expect(onChange.mock.calls.at(-1)![0].sparks).toBe(8);
    rerender(<OptionsForm inputs={inp({ mode: 'bag' })} data={data} lang="en" onChange={onChange} />);
    expect(screen.queryByLabelText('Spark of Tides')).toBeNull();
  });
});

describe('CharacterForm: talents and SimC fold away', () => {
  it('folded in wishlist mode with nothing pasted, open in bag mode', () => {
    const { container, rerender } = render(<CharacterForm inputs={inp()} data={data} lang="en" onChange={vi.fn()} />);
    expect((container.querySelector('details.more') as HTMLDetailsElement).open).toBe(false);
    rerender(<CharacterForm inputs={inp({ mode: 'bag' })} data={data} lang="en" onChange={vi.fn()} />);
    expect((container.querySelector('details.more') as HTMLDetailsElement).open).toBe(true);
  });
  it('open when a loadout is already given', () => {
    const { container } = render(<CharacterForm inputs={inp({ loadout: 'abc' })} data={data} lang="en" onChange={vi.fn()} />);
    expect((container.querySelector('details.more') as HTMLDetailsElement).open).toBe(true);
  });
});

describe('RioImport: load a character from Raider.IO', () => {
  const rogue = JSON.parse(readFileSync('tests/fixtures/raiderio/subtlety-rogue.json', 'utf8'));
  const reply = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
  const load = async (link: string, fetchFn: typeof fetch, start: Partial<Inputs> = {}) => {
    const onChange = vi.fn();
    render(<RioImport inputs={inp(start)} data={real} lang="en" onChange={onChange} fetchFn={fetchFn} />);
    fireEvent.change(screen.getByLabelText('Load from Raider.IO'), { target: { value: link } });
    fireEvent.click(screen.getByRole('button', { name: 'Load' }));
    return onChange;
  };

  it('fills spec, race, talents and the worn gear, and says what it loaded', async () => {
    const onChange = await load('https://raider.io/characters/eu/test-realm/Testchar', reply(200, rogue));
    expect(await screen.findByRole('status')).toHaveProperty('textContent', expect.stringMatching(/Loaded Testchar: Rogue Subtlety, 16 equipped items, gear as of 19 Dec 2026/));
    const next = onChange.mock.calls[0][0] as Inputs;
    expect(real.specs.find((s) => s.id === next.specId)?.name).toBe('Subtlety');
    expect(next.raceId).toBe('dwarf');
    expect(next.loadout).toBe(rogue.talentLoadout.loadout_text);
    expect(next.simcText).toMatch(/^# raider\.io: eu\/test-realm\/Testchar$/m);
    expect(screen.getByRole('link', { name: 'Raider.IO page' }).getAttribute('href')).toBe('https://raiderio.com/characters/eu/test-realm/Testchar');
  });

  it('starts with the character loaded last', () => {
    render(<RioImport inputs={inp({ simcText: rioToSimc(rogue, { region: 'eu', realm: 'test-realm', name: 'Testchar' }) })} data={real} lang="en" onChange={vi.fn()} />);
    expect((screen.getByLabelText('Load from Raider.IO') as HTMLInputElement).value).toBe('https://raiderio.com/characters/eu/test-realm/Testchar');
  });

  it('says what is wrong and changes nothing: bad link, unknown character, no connection', async () => {
    const none = vi.fn() as unknown as typeof fetch;
    expect(await load('Testchar', none)).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toMatch(/Paste a Raider.IO character link/);
    expect(none).not.toHaveBeenCalled();
    cleanup();
    expect(await load('eu/test-realm/Nobody', reply(400, { message: 'Could not find requested character' }))).not.toHaveBeenCalled();
    expect((await screen.findByRole('alert')).textContent).toMatch(/does not know this character/);
    cleanup();
    const down = vi.fn(async () => { throw new TypeError('Failed to fetch'); }) as unknown as typeof fetch;
    expect(await load('eu/test-realm/Testchar', down)).not.toHaveBeenCalled();
    expect((await screen.findByRole('alert')).textContent).toMatch(/Could not reach Raider.IO/);
  });

  it('forgets the loaded character once another export replaces it or it is cleared', async () => {
    const Harness = () => {
      const [inputs, setInputs] = useState(inp());
      return (
        <>
          <RioImport inputs={inputs} data={real} lang="en" onChange={setInputs} fetchFn={reply(200, rogue)} />
          <button type="button" onClick={() => setInputs({ ...inputs, simcText: 'warrior="Other"\nspec=fury' })}>paste other</button>
          <button type="button" onClick={() => setInputs({ ...inputs, simcText: '' })}>clear</button>        </>
      );
    };
    const field = () => screen.getByLabelText('Load from Raider.IO') as HTMLInputElement;
    for (const action of ['paste other', 'clear']) {
      render(<Harness />);
      fireEvent.change(field(), { target: { value: 'eu/test-realm/Testchar' } });
      fireEvent.click(screen.getByRole('button', { name: 'Load' }));
      expect((await screen.findByRole('status')).textContent).toMatch(/Loaded Testchar/);
      fireEvent.click(screen.getByRole('button', { name: action }));
      expect(screen.queryByRole('status')).toBeNull();
      expect(screen.queryByRole('link', { name: 'Raider.IO page' })).toBeNull();
      expect(field().value).toBe('');
      cleanup();
    }
    // What the user typed but has not loaded yet stays.
    render(<Harness />);
    fireEvent.change(field(), { target: { value: 'eu/other/Someone' } });
    fireEvent.click(screen.getByRole('button', { name: 'paste other' }));
    expect(field().value).toBe('eu/other/Someone');
  });

  it('in bag mode warns that Raider.IO has no bags', async () => {
    await load('eu/test-realm/Testchar', reply(200, rogue), { mode: 'bag' });
    expect((await screen.findByRole('status')).textContent).toMatch(/not bags or bank/);
  });

  it('sits at the top of the Character panel, in Ukrainian too', () => {
    render(<CharacterForm inputs={inp()} data={real} lang="uk" onChange={vi.fn()} />);
    expect(screen.getByLabelText('Завантажити з Raider.IO')).toBeTruthy();
  });
});

describe('OptionsForm: buffs one by one', () => {
  afterEach(cleanup);
  it('flask / food / oil can be None; raid buffs are checkboxes with what they give and who brings them', () => {
    const onChange = vi.fn();
    render(<OptionsForm inputs={inp({ column: 'withBuffs' })} data={real} lang="en" onChange={onChange} />);
    const oil = screen.getByLabelText('Weapon oil') as HTMLSelectElement;
    fireEvent.change(oil, { target: { value: '0' } });
    expect(onChange.mock.calls[0][0].lockedOil).toBe(0);
    const presc = screen.getByRole('checkbox', { name: /Prescience/ }) as HTMLInputElement;
    expect(presc.checked).toBe(false);
    expect(screen.getByRole('checkbox', { name: /Mark of the Wild/ })).toHaveProperty('checked', true);
    expect(screen.getByText('+3% Versatility · Druid')).toBeTruthy();
    expect(screen.getByText('+3% Crit · Augmentation Evoker')).toBeTruthy();
    fireEvent.click(presc);
    expect(onChange.mock.calls[1][0].raidBuffs.sort()).toEqual([1126, 410089, 462854]);
    fireEvent.click(screen.getByRole('checkbox', { name: /Skyfury/ }));
    expect(onChange.mock.calls[2][0].raidBuffs).toEqual([1126]);
  });
});
