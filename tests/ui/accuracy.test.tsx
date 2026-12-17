// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { render, screen, cleanup } from '@testing-library/react';
import { accuracyNotes } from '../../src/ui/derive';
import { SKIPPED_STAT_TALENTS } from '../../src/core/knownGaps';
import { TargetsForm } from '../../src/ui/TargetsForm';
import { CharacterForm } from '../../src/ui/CharacterForm';
import { defaultInputs, type Inputs } from '../../src/ui/state';
import type { SeasonData } from '../../src/core/types';

const real = JSON.parse(readFileSync('public/data/midnight-s2/season.json', 'utf8')) as SeasonData;
const normal = readFileSync('tests/fixtures/simc/normal.txt', 'utf8');
const noTalentsExport = normal.replace(/^talents=.*$/m, '');
const method = readFileSync('tests/fixtures/talents/fury-slayer-method.txt', 'utf8').trim();
const inp = (o: Partial<Inputs> = {}): Inputs => ({ ...defaultInputs(), specId: 72, raceId: 'human', ...o });

afterEach(cleanup);

describe('accuracyNotes: visibility', () => {
  it('talent warning only when neither the loadout field nor the export has talents', () => {
    expect(accuracyNotes(inp(), real).noTalents).toBe(true);
    expect(accuracyNotes(inp({ simcText: noTalentsExport }), real).noTalents).toBe(true);
    expect(accuracyNotes(inp({ loadout: method }), real).noTalents).toBe(false);
    expect(accuracyNotes(inp({ simcText: normal }), real).noTalents).toBe(false);
  });
  it('a loadout from another class counts as no talents', () => {
    expect(accuracyNotes(inp({ specId: 63, loadout: method }), real).noTalents).toBe(true);
  });
  it('nothing before a spec is chosen', () => {
    expect(accuracyNotes(inp({ specId: null, raceId: 'night_elf' }), real)).toEqual({ noTalents: false, skippedTalents: [], nightElf: false });
  });
  it('skipped stat talents only for the affected specs, Night Elf only for that race', () => {
    expect(accuracyNotes(inp({ specId: 254, loadout: method }), real).skippedTalents).toEqual(SKIPPED_STAT_TALENTS[254]);
    expect(accuracyNotes(inp({ specId: 72 }), real).skippedTalents).toEqual([]);
    expect(accuracyNotes(inp({ raceId: 'night_elf' }), real).nightElf).toBe(true);
    expect(accuracyNotes(inp({ raceId: 'human' }), real).nightElf).toBe(false);
  });
  it('the gap config only names specs in the data', () => {
    for (const id of Object.keys(SKIPPED_STAT_TALENTS)) expect(real.specs.some((s) => s.id === Number(id))).toBe(true);
  });
});

describe('accuracy notes on the page', () => {
  it('Targets panel: talent warning without talents, gone with them', () => {
    const { rerender } = render(<TargetsForm inputs={inp({ targets: { crit: 20 } })} data={real} lang="en" onChange={() => {}} />);
    expect(screen.getByText(/may differ from the game/)).toBeTruthy();
    rerender(<TargetsForm inputs={inp({ loadout: method })} data={real} lang="en" onChange={() => {}} />);
    expect(screen.queryByText(/may differ from the game/)).toBeNull();
  });
  it('Targets panel: known gaps for the spec and race', () => {
    render(<TargetsForm inputs={inp({ specId: 254, raceId: 'night_elf', loadout: method })} data={real} lang="uk" onChange={() => {}} />);
    expect(screen.getByText(/On Target/)).toBeTruthy();
    expect(screen.getByText(/Touch of Elune/)).toBeTruthy();
  });
  it('Character panel: one general "not yet supported" line for Mistweaver', () => {
    render(<CharacterForm inputs={inp()} data={real} lang="en" onChange={() => {}} />);
    expect(screen.getAllByText(/Mistweaver/)).toHaveLength(1);
  });
});

describe('current % and Auto flask / food', () => {
  it('says the current % leaves out Auto flask / food in the with-buffs column only', () => {
    const { rerender } = render(<TargetsForm inputs={inp({ simcText: normal })} data={real} lang="en" onChange={() => {}} />);
    expect(screen.getByTestId('current-buffs-hint').textContent).toMatch(/without .*flask/i);
    rerender(<TargetsForm inputs={inp({ simcText: normal, column: 'noBuffs' })} data={real} lang="en" onChange={() => {}} />);
    expect(screen.queryByTestId('current-buffs-hint')).toBeNull();
    const flask = real.buffs.find((b) => b.kind === 'flask')!.id, food = real.buffs.find((b) => b.kind === 'food')!.id;
    rerender(<TargetsForm inputs={inp({ simcText: normal, lockedFlask: flask, lockedFood: food })} data={real} lang="en" onChange={() => {}} />);
    expect(screen.queryByTestId('current-buffs-hint')).toBeNull();
  });
  it('no hint without a current %', () => {
    render(<TargetsForm inputs={inp()} data={real} lang="en" onChange={() => {}} />);
    expect(screen.queryByTestId('current-buffs-hint')).toBeNull();
  });
});
