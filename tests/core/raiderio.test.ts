import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fetchRioProfile, parseRioLink, rioPageUrl, rioProfileUrl, rioRefFromSimc, rioToSimc, RioError, realmSlug, type RioProfile } from '../../src/core/raiderio';
import { parseSimc } from '../../src/core/simc';
import { equippedRating } from '../../src/core/candidates';
import { findRaceFor, findSpecFor, talentRanksFor } from '../../src/ui/derive';
import type { SeasonData } from '../../src/core/types';

// A real Raider.IO answer (fields=gear,talents), anonymised: name and realm replaced.
const rogue = JSON.parse(readFileSync('tests/fixtures/raiderio/subtlety-rogue.json', 'utf8')) as RioProfile;
const data = JSON.parse(readFileSync('public/data/midnight-s2/season.json', 'utf8')) as SeasonData;

describe('parseRioLink', () => {
  it('reads a full character link', () => {
    expect(parseRioLink('https://raider.io/characters/eu/sylvanas/Testchar')).toEqual({ region: 'eu', realm: 'sylvanas', name: 'Testchar' });
  });
  it('takes links without the scheme, with a query, a tab path or an encoded name', () => {
    expect(parseRioLink('raider.io/characters/us/area-52/Testchar?season=x')).toEqual({ region: 'us', realm: 'area-52', name: 'Testchar' });
    expect(parseRioLink('https://raider.io/characters/eu/twisting-nether/T%C3%ABst/mythic-plus')).toEqual({ region: 'eu', realm: 'twisting-nether', name: 'Tëst' });
  });
  it('takes the raiderio.com spelling of the site too', () => {
    expect(parseRioLink('https://raiderio.com/characters/eu/kazzak/Testchar')).toEqual({ region: 'eu', realm: 'kazzak', name: 'Testchar' });
    expect(parseRioLink('https://www.raider.io/characters/eu/kazzak/Testchar')).toEqual({ region: 'eu', realm: 'kazzak', name: 'Testchar' });
  });
  it('takes a link with a site language in it (raiderio.com/uk/characters/...)', () => {
    expect(parseRioLink('https://raiderio.com/uk/characters/eu/terokkar/Liyasa')).toEqual({ region: 'eu', realm: 'terokkar', name: 'Liyasa' });
    expect(parseRioLink('https://raider.io/pt-br/characters/us/area-52/Testchar')).toEqual({ region: 'us', realm: 'area-52', name: 'Testchar' });
    expect(parseRioLink('raiderio.com/zh-TW/characters/tw/realm/Testchar')).toEqual({ region: 'tw', realm: 'realm', name: 'Testchar' });
  });
  it('takes "region/realm/name" and turns a realm name into its slug', () => {
    expect(parseRioLink('EU/Argent Dawn/Testchar')).toEqual({ region: 'eu', realm: 'argent-dawn', name: 'Testchar' });
    expect(realmSlug("Quel'Thalas")).toBe('quelthalas');
  });
  it('refuses anything else', () => {
    expect(parseRioLink('')).toBeNull();
    expect(parseRioLink('Testchar')).toBeNull();
    expect(parseRioLink('https://raider.io/characters/xx/realm/Testchar')).toBeNull();
    expect(parseRioLink('eu/sylvanas')).toBeNull();
  });
});

describe('URLs', () => {
  it('asks the profile API for gear and talents, with the name encoded', () => {
    expect(rioProfileUrl({ region: 'eu', realm: 'sylvanas', name: 'Tëst' }))
      .toBe('https://raider.io/api/v1/characters/profile?region=eu&realm=sylvanas&name=T%C3%ABst&fields=gear,talents');
    expect(rioPageUrl({ region: 'eu', realm: 'sylvanas', name: 'Testchar' })).toBe('https://raiderio.com/characters/eu/sylvanas/Testchar');
  });
});

describe('rioToSimc', () => {
  const p = parseSimc(rioToSimc(rogue));

  it('gives class, spec, race and talents in the addon spelling', () => {
    expect(p.className).toBe('rogue');
    expect(p.specName).toBe('subtlety');
    expect(p.race).toBe('dwarf');
    expect(p.talents).toBe(rogue.talentLoadout!.loadout_text);
    expect(findSpecFor(data, p)?.name).toBe('Subtlety');
    expect(findRaceFor(data, p.race)?.id).toBe('dwarf');
  });

  it('writes every worn slot but the shirt, with id, ilvl, name, enchant, gems and bonus ids', () => {
    expect(p.equipped).toHaveLength(16);
    expect(p.bags).toHaveLength(0);
    expect(p.warnings).toEqual([]);
    const head = p.equipped.find((i) => i.position === 'head')!;
    expect(head).toMatchObject({ itemId: 271510, ilvl: 344, name: "Chosen Bloodslayer's Spirit Shroud", enchantId: 8017, gemIds: [240983] });
    expect(head.bonusIds).toEqual(rogue.gear!.items!.head.bonuses);
    expect(p.equipped.find((i) => i.position === 'main_hand')?.itemId).toBe(271093);
    expect(p.equipped.find((i) => i.position === 'off_hand')?.itemId).toBe(275070);
  });

  it('counts every piece, crafted ones through their stat bonus ids, and the stat talents', () => {
    const { rating, ignored } = equippedRating(p, data);
    expect(ignored).toEqual([]);
    expect(rating.mastery).toBeGreaterThan(0);
    expect(Object.keys(talentRanksFor(p.talents, findSpecFor(data, p)!, data)).length).toBeGreaterThan(0);
  });

  it('spells two-word classes, specs and races as the addon does', () => {
    const p2 = parseSimc(rioToSimc({ ...rogue, class: 'Death Knight', active_spec_name: 'Beast Mastery', race: "Mag'har Orc" }));
    expect([p2.className, p2.specName, p2.race]).toEqual(['deathknight', 'beast_mastery', 'maghar_orc']);
  });

  it('works without talents and skips items without an id', () => {
    const items = { ...rogue.gear!.items!, neck: { item_id: 0, item_level: 1 } };
    const p3 = parseSimc(rioToSimc({ ...rogue, talentLoadout: undefined, gear: { items } }));
    expect(p3.talents).toBeNull();
    expect(p3.equipped.find((i) => i.position === 'neck')).toBeUndefined();
  });

  it('remembers which character it came from; a real SimC export has none', () => {
    const ref = { region: 'eu' as const, realm: 'argent-dawn', name: 'Tëst' };
    expect(rioRefFromSimc(rioToSimc(rogue, ref))).toEqual(ref);
    expect(rioRefFromSimc(rioToSimc(rogue))).toBeNull();
    expect(rioRefFromSimc(readFileSync('tests/fixtures/simc/normal.txt', 'utf8'))).toBeNull();
    expect(rioRefFromSimc(null)).toBeNull();
  });

  it('keeps a quote in the name from breaking the class line', () => {
    expect(parseSimc(rioToSimc({ ...rogue, name: 'Te"st' })).className).toBe('rogue');
  });
});

const answer = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
const ref = { region: 'eu' as const, realm: 'sylvanas', name: 'Testchar' };

describe('fetchRioProfile', () => {
  it('returns the profile', async () => {
    const f = answer(200, rogue);
    await expect(fetchRioProfile(ref, f)).resolves.toMatchObject({ class: 'Rogue' });
    expect((f as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe(rioProfileUrl(ref));
  });
  it('says "not found" for an unknown character or realm', async () => {
    const err = await fetchRioProfile(ref, answer(400, { message: 'Could not find requested character' })).catch((e) => e);
    expect(err).toBeInstanceOf(RioError);
    expect(err.code).toBe('not_found');
  });
  it('says "no gear" when Raider.IO has none', async () => {
    await expect(fetchRioProfile(ref, answer(200, { ...rogue, gear: { items: {} } }))).rejects.toMatchObject({ code: 'no_gear' });
  });
  it('says "network" when the request fails or the server errs', async () => {
    const down = vi.fn(async () => { throw new TypeError('Failed to fetch'); }) as unknown as typeof fetch;
    await expect(fetchRioProfile(ref, down)).rejects.toMatchObject({ code: 'network' });
    await expect(fetchRioProfile(ref, answer(503, {}))).rejects.toMatchObject({ code: 'network' });
  });
});
