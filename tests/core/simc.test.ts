import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseSimc, SimcError } from '../../src/core/simc';

// Fixtures follow the output of the SimulationCraft addon (simc-addon core.lua, GetSimcProfile).
const fx = (n: string) => readFileSync(`tests/fixtures/simc/${n}.txt`, 'utf8');

describe('parseSimc normal export', () => {
  const p = parseSimc(fx('normal'));

  it('reads class, spec, race, level, talents', () => {
    expect(p.className).toBe('warrior');
    expect(p.specName).toBe('fury');
    expect(p.race).toBe('human');
    expect(p.level).toBe(90);
    expect(p.talents).toMatch(/^CgEAAAAA/);
    expect(p.talents).not.toMatch(/\s/);
  });

  it('has 16 equipped items (shirt and tabard are skipped)', () => {
    expect(p.equipped).toHaveLength(16);
    expect(p.equipped.map((i) => i.position)).not.toContain('bag');
  });

  it('equipped head has id, ilvl from the preceding comment, bonus ids, gems', () => {
    const head = p.equipped.find((i) => i.position === 'head')!;
    expect(head).toMatchObject({
      slot: 'head',
      itemId: 250012,
      ilvl: 684,
      name: "Testchar's Helm of Dawn",
      bonusIds: [12787, 12699, 1540, 10222, 10271, 11300],
      gemIds: [240892],
      enchantId: null,
    });
  });

  it('maps finger/trinket positions to slots and reads enchants and multiple gems', () => {
    const f1 = p.equipped.find((i) => i.position === 'finger1')!;
    const f2 = p.equipped.find((i) => i.position === 'finger2')!;
    const t2 = p.equipped.find((i) => i.position === 'trinket2')!;
    expect(f1.slot).toBe('finger');
    expect(f1.enchantId).toBe(7340);
    expect(f2.slot).toBe('finger');
    expect(t2.slot).toBe('trinket');
    expect(p.equipped.find((i) => i.position === 'neck')!.gemIds).toEqual([240892, 240892]);
  });

  it('reads bag items with slot from the "# slot=" line, finger1 -> finger', () => {
    expect(p.bags).toHaveLength(4);
    expect(p.bags.every((i) => i.position === 'bag')).toBe(true);
    expect(p.bags.map((i) => i.slot)).toEqual(['head', 'finger', 'trinket', 'waist']);
    expect(p.bags[0]).toMatchObject({ itemId: 250112, ilvl: 665, name: 'Helm of the Burning Vale' });
  });

  it('ignores saved loadouts and other info lines, no warnings', () => {
    // The commented saved-loadout string must not replace the active talents line.
    expect(p.talents).toBe(readFileSync('tests/fixtures/talents/fury-slayer-icyveins.txt', 'utf8').trim());
    expect(p.warnings).toEqual([]);
  });

  it('reads the Season 2 catalyst charge count', () => {
    expect(p.catalystCurrencies).toEqual({ 3465: 5 });
  });
});

describe('parseSimc other shapes', () => {
  it('dual-wield: two weapons equipped; bag main/off-hand kept by slot', () => {
    const p = parseSimc(fx('dual-wield'));
    expect(p.equipped).toHaveLength(16);
    expect(p.equipped.find((i) => i.position === 'main_hand')!.itemId).toBe(250030);
    expect(p.equipped.find((i) => i.position === 'off_hand')!.itemId).toBe(250031);
    expect(p.bags.map((i) => i.slot)).toEqual(['main_hand', 'off_hand', 'off_hand']);
    expect(p.catalystCurrencies).toEqual({ 3465: 2 });
  });

  it('two-hander with no bag section: 15 equipped, empty bags, charges 0', () => {
    const p = parseSimc(fx('two-hander-empty-bags'));
    expect(p.equipped).toHaveLength(15);
    expect(p.equipped.some((i) => i.position === 'off_hand')).toBe(false);
    expect(p.bags).toEqual([]);
    expect(p.catalystCurrencies).toEqual({ 3465: 0 });
  });

  it('a Gear from Bags header with no items gives empty bags', () => {
    const p = parseSimc(fx('two-hander-empty-bags') + '\n### Gear from Bags\n');
    expect(p.bags).toEqual([]);
  });

  it('no catalyst line gives {}', () => {
    expect(parseSimc(fx('bank')).catalystCurrencies).toEqual({});
  });

  it('empty catalyst line gives {}', () => {
    expect(parseSimc('mage="X"\nlevel=90\n#\n# catalyst_currencies=\n').catalystCurrencies).toEqual({});
  });

  it('keeps every currency id (the parser knows no seasons)', () => {
    const p = parseSimc('mage="X"\nlevel=90\n# catalyst_currencies=3378:7/3465:4\n');
    expect(p.catalystCurrencies).toEqual({ 3378: 7, 3465: 4 });
  });
});

describe('parseSimc bank and warband bank', () => {
  // The addon writes character bank and warband bank items into the same
  // "### Gear from Bags" section (no separate headers), sorted by paper-doll slot.
  const p = parseSimc(fx('bank'));

  it('puts every item of the section in bags, duplicates included', () => {
    expect(p.bags.map((i) => i.itemId)).toEqual([
      250112, 250113, 251097, 251097, 251099, 251100, 251091, 239660, 250050,
    ]);
    expect(p.bags.find((i) => i.itemId === 250113)!.ilvl).toBe(639);
  });

  it('item without an ilvl comment gets ilvl 0 and a warning', () => {
    const mystery = p.bags.find((i) => i.itemId === 251100)!;
    expect(mystery.ilvl).toBe(0);
    expect(mystery.name).toBe('Mystery Ring');
    expect(p.warnings.some((w) => w.includes('251100'))).toBe(true);
  });

  it('skips an unknown slot key and lists it in warnings', () => {
    expect(p.bags.some((i) => i.itemId === 251101)).toBe(false);
    expect(p.warnings.some((w) => w.includes('ranged'))).toBe(true);
  });

  it('also accepts a bank-named gear section if the addon ever adds one', () => {
    const t = fx('bank').replace('### Gear from Bags', '### Gear from Bank');
    expect(parseSimc(t).bags).toHaveLength(9);
  });
});

describe('parseSimc vault rewards', () => {
  it('weekly reward choices are not added to bags or equipped', () => {
    const p = parseSimc(fx('vault'));
    expect(p.bags.map((i) => i.itemId)).toEqual([250112]);
    expect(p.equipped.map((i) => i.itemId)).toEqual([250012]);
    expect(p.warnings).toEqual([]);
  });

  it('merchant and linked gear sections are not owned either', () => {
    const t = fx('vault') + '\n### Merchant items\n#\n# Foo (600)\n# head=,id=1\n\n### Linked gear\n#\n# Bar\n# neck=,id=2\n';
    expect(parseSimc(t).bags.map((i) => i.itemId)).toEqual([250112]);
  });
});

describe('parseSimc paste robustness', () => {
  it('handles CRLF, surrounding blank lines and leading/trailing whitespace', () => {
    const lf = parseSimc(fx('normal'));
    const crlf = '\r\n\r\n   ' + fx('normal').replace(/\n/g, '\r\n') + '\r\n\r\n  \r\n';
    expect(parseSimc(crlf)).toEqual(lf);
  });

  it('handles indented lines', () => {
    const indented = fx('normal').split('\n').map((l) => '   ' + l + '  ').join('\n');
    expect(parseSimc(indented)).toEqual(parseSimc(fx('normal')));
  });
});

describe('parseSimc errors', () => {
  it('throws SimcError on empty text', () => {
    expect(() => parseSimc('')).toThrow(SimcError);
    expect(() => parseSimc('  \n\n')).toThrow(SimcError);
  });
  it('throws SimcError when there is no class line', () => {
    expect(() => parseSimc('level=90\nrace=human\nspec=fury\n')).toThrow(SimcError);
  });
  it('missing optional fields do not throw', () => {
    const p = parseSimc('mage="X"\n');
    expect(p).toMatchObject({ className: 'mage', specName: '', race: '', level: 0, talents: null, equipped: [], bags: [] });
  });
});

describe('parseSimc crafted_stats', () => {
  it('maps the two ITEM_MOD ids (32 crit, 36 haste, 40 vers, 49 mastery) to stats', () => {
    const p = parseSimc('mage="X"\n# Crafted Staff (330)\nmain_hand=,id=222222,bonus_id=1/2,crafted_stats=49/36\n# Plain (300)\nhead=,id=1\n');
    expect(p.equipped[0].craftedStats).toEqual(['mastery', 'haste']);
    expect(p.equipped[1].craftedStats).toBeUndefined();
  });
  it('leaves craftedStats unset for a malformed pair', () => {
    const p = parseSimc('mage="X"\n# A (330)\nmain_hand=,id=222222,crafted_stats=49\n# B (330)\noff_hand=,id=222223,crafted_stats=32/32\n');
    expect(p.equipped.map((i) => i.craftedStats)).toEqual([undefined, undefined]);
  });
});

describe('parseSimc redirected_base_stats (patch 12.1 catalyst)', () => {
  const text = [
    'paladin="X"', 'spec=holy', 'race=blood_elf', 'level=90',
    '# Warhelm of the Consecrated Flame (334)',
    'head=,id=271465,enchant_id=7961,bonus_id=13334/6652,redirected_base_stats=268229',
    '# Pauldrons of the Consecrated Flame (321)',
    'shoulder=,id=271463,bonus_id=13334/43,redirected_base_stats=271444,crafted_stats=32/36',
    '# Plain Ring (300)',
    'finger1=,id=159459',
    '### Gear from Bags', '#', '# Greaves of the Consecrated Flame (334)', '# legs=,id=271464,redirected_base_stats=271878',
  ].join('\n');
  const p = parseSimc(text);

  it('reads the redirect item id as statsFrom; absent when the line has none', () => {
    expect(p.equipped[0]).toMatchObject({ itemId: 271465, statsFrom: 268229, enchantId: 7961 });
    expect(p.equipped[1]).toMatchObject({ itemId: 271463, statsFrom: 271444, craftedStats: ['crit', 'haste'] });
    expect('statsFrom' in p.equipped[2]).toBe(false);
    expect(p.bags[0]).toMatchObject({ itemId: 271464, statsFrom: 271878 });
  });
});
