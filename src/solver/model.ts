import { lockMatches } from './locks';
import { STATS } from '../core/types';
import type { BuffDef, EnchantDef, GemDef, ItemSource, Position, SeasonData, Slot, SpecDef, Stat, StatVector } from '../core/types';
import type { StatContext } from '../core/stats';

/** Item-level cost per level a pick is below the best candidate. */
export const ILVL_PENALTY = 0.01;
/** Tie-break cost per catalysed pick: a charge is spent only when it helps. */
export const CATALYST_PENALTY = 0.001;
/** Step 3 tie-break for each added socket that gets a gem; less than one item level or one catalyst charge. */
const SOCKET_BONUS = 0.0005;
/**
 * Step 2 may lower the average item level by this much from the strongest set to land the stats (16 slots, so 32
 * levels in all). A single 308 item among 344s (36 levels down) never fits.
 */
export const ILVL_SLACK_AVG = 2;
/** Step 3 cost of a crafted pick by slot: none for weapons, off-hand, back, wrist, rings, neck, waist, feet. */
export const CRAFT_PLACE_COST: Partial<Record<Slot, number>> = {
  trinket: 0.003, head: 0.006, shoulder: 0.006, chest: 0.006, hands: 0.006, legs: 0.006,
};

export interface Candidate {
  id: string;
  /** Candidates sharing a baseId are one physical item (e.g. an item and its catalysed twin): at most one is picked. */
  baseId: string;
  itemId: number; name: string;
  /** Icon file name for the picture shown next to it; '' when unknown. */
  icon: string; quality: number;
  slot: Slot; ilvl: number; rating: StatVector;
  catalyzed: boolean; isTier: boolean; uniqueGroup: string | null; embellished: boolean;
  sockets: number; canAddSocket: boolean; sourceLabel: string; craftedStats?: [Stat, Stat];
  /** Where it comes from: the data source's kind, 'vault' (Great Vault level) or 'bag' (SimC export). */
  sourceKind?: SourceKind;
  /** Item level reached with Ascendant Venomstones after the last upgrade: marked in the results. */
  ascended?: boolean;
  /** The item is from a past season (an export carries it): marked in the results. */
  pastSeason?: boolean;
  weaponType: string | null;
  /** One-hander that only fits the main hand. */
  mainHandOnly: boolean;
}

export type SourceKind = ItemSource['kind'] | 'vault' | 'bag';

export interface SolveProblem {
  candidates: Candidate[]; gems: GemDef[]; enchants: EnchantDef[]; flasks: BuffDef[]; foods: BuffDef[]; /** Weapon oils to pick from (empty: none). */ oils?: BuffDef[]; raidBuffs: BuffDef[];
  ctx: Omit<StatContext, 'buffs'>; data: SeasonData; targets: Partial<StatVector>; weights: Partial<StatVector>;
  column: 'noBuffs' | 'withBuffs'; requireSet: boolean; catalystCharges: number | null;
  /** Spark of Tides on hand: each crafted pick costs 2, a crafted two-hander 4. Null or absent: no limit. */
  sparks?: number | null;
  locked: Partial<Record<Position, string>>; lockedFlask?: number; lockedFood?: number; lockedOil?: number;
}

export interface Pick { candidate: Candidate; gems: GemDef[]; addedSocket: boolean; enchant: EnchantDef | null; }

export interface SolveResult {
  status: 'optimal' | 'time_limit' | 'infeasible';
  picks: Partial<Record<Position, Pick>>;
  flask: BuffDef | null; food: BuffDef | null; oil?: BuffDef | null;
  percents: { noBuffs: StatVector; withBuffs: StatVector };
  deviation: Partial<StatVector>;
  catalystUsed: number; avgIlvl: number;
}

/** Positions in display / decode order. */
export const POSITIONS: Position[] = [
  'head', 'neck', 'shoulder', 'back', 'chest', 'wrist', 'hands', 'waist', 'legs', 'feet',
  'finger1', 'finger2', 'trinket1', 'trinket2', 'main_hand', 'off_hand',
];

/**
 * A group of interchangeable positions. Rings and trinkets are pooled (one variable per candidate, capacity 2)
 * instead of one variable per position: same feasible sets, no finger1/finger2 symmetry for the branch and bound.
 */
export interface Group { name: string; positions: Position[]; }
export const GROUPS: Group[] = [
  ...(['head', 'neck', 'shoulder', 'back', 'chest', 'wrist', 'hands', 'waist', 'legs', 'feet'] as const).map((p) => ({ name: p, positions: [p] as Position[] })),
  { name: 'finger', positions: ['finger1', 'finger2'] },
  { name: 'trinket', positions: ['trinket1', 'trinket2'] },
  { name: 'main_hand', positions: ['main_hand'] },
  { name: 'off_hand', positions: ['off_hand'] },
];
export const groupOf = (pos: Position): Group => GROUPS.find((g) => g.positions.includes(pos))!;

/** Groups a candidate may fill, from its slot and the spec's weapon rules. */
export function candidateGroups(c: Candidate, spec: SpecDef): string[] {
  const w = spec.weapons;
  const typeOk = (list: string[]) => c.weaponType === null || list.includes(c.weaponType);
  switch (c.slot) {
    case 'main_hand': {
      const out: string[] = [];
      if (typeOk(w.mainHandTypes)) out.push('main_hand');
      if (w.dualWield && !c.mainHandOnly && typeOk(w.offHandTypes)) out.push('off_hand');
      return out;
    }
    case 'off_hand': return typeOk(w.offHandTypes) ? ['off_hand'] : [];
    case 'two_hand': {
      const out: string[] = [];
      if ((w.twoHand || w.titansGrip) && typeOk(w.mainHandTypes)) out.push('main_hand');
      if (w.titansGrip && typeOk(w.offHandTypes)) out.push('off_hand');
      return out;
    }
    default: return [c.slot];
  }
}

function enchantGroups(slot: Slot): string[] {
  if (slot === 'main_hand' || slot === 'two_hand') return ['main_hand', 'off_hand'];
  return GROUPS.some((g) => g.name === slot) ? [slot] : [];
}

/** Per-stat constants of computePercents for the chosen column (see stats.ts). */
export interface StatConsts { mult: number; ratingConst: number; ratingFlat: number; pctConst: number; scale: number; buffPctCoef: number; }

export function statConsts(p: SolveProblem, s: Stat): StatConsts {
  const { spec, race, talentRanks } = p.ctx;
  const withBuffs = p.column === 'withBuffs';
  let mult = (1 + (spec.passiveRatingMult[s] ?? 0)) * (1 + (race.ratingMult[s] ?? 0));
  const flat: number[] = [spec.basePct[s] ?? 0, spec.passivePct[s] ?? 0, race.pct[s] ?? 0];
  for (const t of spec.statTalents) {
    const rank = talentRanks[t.nodeId] ?? 0;
    if (!rank) continue;
    mult *= 1 + (t.perRankRatingMult?.[s] ?? 0) * rank;
    flat.push((t.perRankPct[s] ?? 0) * rank);
  }
  let ratingConst = 0;
  if (withBuffs) for (const b of p.raidBuffs) { ratingConst += b.rating[s] ?? 0; flat.push(b.pct[s] ?? 0); }
  if (s === 'haste') {
    const prod = flat.reduce((a, x) => a * (1 + x / 100), 1);
    return { mult, ratingConst, ratingFlat: race.ratingFlat[s] ?? 0, pctConst: (prod - 1) * 100, scale: prod, buffPctCoef: 0 };
  }
  const coef = s === 'mastery' ? spec.masteryCoef : 1;
  const sum = flat.reduce((a, x) => a + x, 0);
  return { mult, ratingConst, ratingFlat: race.ratingFlat[s] ?? 0, pctConst: sum * coef, scale: coef, buffPctCoef: coef };
}

// ---------------------------------------------------------------- LP text helpers

/** Plain decimal, never exponent notation. */
export function fmt(n: number): string {
  if (!Number.isFinite(n)) throw new Error(`non-finite number in model: ${n}`);
  if (Math.abs(n) >= 1e15) throw new Error(`number too large for the model: ${n}`);
  let s = n.toFixed(10);
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  return s === '-0' ? '0' : s;
}

type Term = [number, string];

function expr(terms: Term[]): string {
  const parts: string[] = [];
  for (const [c, v] of terms) {
    const s = fmt(Math.abs(c));
    if (s === '0') continue;
    const sign = c < 0 ? '-' : '+';
    parts.push(parts.length === 0 ? `${c < 0 ? '- ' : ''}${s} ${v}` : `${sign} ${s} ${v}`);
  }
  if (parts.length === 0) return '0 zero';
  const lines: string[] = [];
  for (let i = 0; i < parts.length; i += 8) lines.push(parts.slice(i, i + 8).join(' '));
  return lines.join('\n   ');
}

// ---------------------------------------------------------------- model

export interface XVar { name: string; cand: Candidate; group: string; }
export interface StatPct { stat: Stat; pctConst: number; terms: Term[]; }
export interface ModelInfo {
  /** The weighted miss alone, with no item-level rule. Used when there are no targets or step 1 fails. */
  lp: string;
  /** Step 1: the strongest set (least item-level cost). Null when there are no targets or nothing to prefer. */
  ilvlLp: string | null;
  /** Step 2: the smallest miss among sets whose item-level cost is at most `cap`. */
  cappedLp: (cap: number) => string;
  /** Step 3's objective: item-level cost, catalyst tie-break and where crafted gear sits (CRAFT_PLACE_COST). */
  preferLp: string | null;
  /** A constraint row: weighted miss (with the catalyst tie-break) at most `cap`. For step 3. */
  missCap: (cap: number) => string;
  x: XVar[];
  gems: { name: string; gem: GemDef }[];
  enchants: { name: string; enchant: EnchantDef; group: string }[];
  addSockets: { name: string; group: string }[];
  flasks: { name: string; buff: BuffDef }[];
  foods: { name: string; buff: BuffDef }[];
  oils: { name: string; buff: BuffDef }[];
  /** LP expression of each targeted stat's final % (constant + Σ coef·column). */
  pct: StatPct[];
  /**
   * Default absolute MIP gap: half a gear rating point per targeted stat (weighted, at the first DR bracket).
   * Ratings are integers, so the LP bound stays at 0 while the best set is a few hundredths off; proving the
   * last hundredth of a % takes minutes on a real wishlist. Sets within this gap of the bound count as optimal.
   */
  absGap: number;
}

export function buildModel(p: SolveProblem): string {
  return buildModelInfo(p).lp;
}

/** Gems / enchants with no secondary rating (leech, primary stat, procs) are in the data only so exports can be read. */
const hasSecondary = (x: { rating: Partial<StatVector> }) => STATS.some((s) => (x.rating[s] ?? 0) !== 0);

/**
 * Leaves out what is worse than another choice in every way (a Tier 1 gem beside its Tier 2): nobody gems down to land a
 * stat, so the search may not either. Only the same kind competes: `same` says which two do.
 */
export function withoutWeaker<T extends { rating: Partial<StatVector> }>(list: T[], same: (a: T, b: T) => boolean = () => true): T[] {
  const at = (x: T, s: Stat) => x.rating[s] ?? 0;
  return list.filter((a) => !list.some((b) => same(a, b) && STATS.every((s) => at(b, s) >= at(a, s)) && STATS.some((s) => at(b, s) > at(a, s))));
}

export function buildModelInfo(problem: SolveProblem): ModelInfo {
  // A flask / food / oil the player chose stays even if a better one exists.
  const buffs = (list: BuffDef[], locked: number | undefined) => {
    const best = withoutWeaker(list, (a, b) => STATS.every((s) => (a.pct[s] ?? 0) === (b.pct[s] ?? 0)));
    return list.filter((b) => best.includes(b) || b.id === locked);
  };
  const p: SolveProblem = {
    ...problem,
    // A gem limited in number is no replacement for an unlimited one.
    gems: withoutWeaker(problem.gems.filter(hasSecondary), (a, b) => b.uniqueLimit === null || a.uniqueLimit !== null),
    enchants: withoutWeaker(problem.enchants.filter(hasSecondary), (a, b) => a.slot === b.slot),
    flasks: buffs(problem.flasks, problem.lockedFlask), foods: buffs(problem.foods, problem.lockedFood),
    ...(problem.oils ? { oils: buffs(problem.oils, problem.lockedOil) } : {}),
  };
  const { spec } = p.ctx;
  const withBuffs = p.column === 'withBuffs';
  const rows: string[] = [];
  const bounds: string[] = ['zero = 0'];
  const binaries: string[] = [];
  const generals: string[] = [];
  let rowNo = 0;
  const row = (tag: string, terms: Term[], op: '<=' | '>=' | '=', rhs: number) =>
    rows.push(`c${rowNo++}_${tag}: ${expr(terms)} ${op} ${fmt(rhs)}`);
  const cap = (g: string) => GROUPS.find((x) => x.name === g)!.positions.length;

  // Picks.
  const x: XVar[] = [];
  p.candidates.forEach((c, ci) => {
    for (const g of candidateGroups(c, spec)) {
      const name = `x_${ci}_${g}`;
      x.push({ name, cand: c, group: g });
      binaries.push(name);
    }
  });
  const inGroup = (g: string) => x.filter((v) => v.group === g);

  for (const g of GROUPS) {
    if (g.name === 'off_hand') continue;
    row(`fill_${g.name}`, inGroup(g.name).map((v) => [1, v.name]), '=', g.positions.length);
  }
  // Off hand: filled unless the main hand holds a two-hander (Titan's Grip: always filled).
  const offTerms: Term[] = inGroup('off_hand').map((v) => [1, v.name]);
  if (!spec.weapons.titansGrip) for (const v of inGroup('main_hand')) if (v.cand.slot === 'two_hand') offTerms.push([1, v.name]);
  row('fill_off_hand', offTerms, '=', 1);

  // Each physical item at most once; unique groups; embellishments; tier set; catalyst charges.
  const groupedLimit = (key: (c: Candidate) => string | null, tag: string) => {
    const by = new Map<string, XVar[]>();
    for (const v of x) { const k = key(v.cand); if (k !== null) by.set(k, [...(by.get(k) ?? []), v]); }
    for (const vs of by.values()) if (vs.length > 1) row(tag, vs.map((v) => [1, v.name]), '<=', 1);
  };
  groupedLimit((c) => c.baseId, 'once');
  groupedLimit((c) => c.uniqueGroup, 'unique');
  const emb = x.filter((v) => v.cand.embellished);
  if (emb.length > 2) row('embellished', emb.map((v) => [1, v.name]), '<=', 2);
  const craftedPicks = x.filter((v) => v.cand.sourceKind === 'crafted');
  if (p.sparks != null && craftedPicks.length) {
    // Every crafted item costs an even number of sparks, so an odd one buys nothing: round down, so 4 and 5 sparks
    // give the same model and the same set (otherwise near-equal sets may swap between them).
    row('sparks', craftedPicks.map((v) => [v.cand.slot === 'two_hand' ? 4 : 2, v.name]), '<=', p.sparks - (p.sparks % 2));
  }
  if (p.requireSet) row('tier_set', x.filter((v) => v.cand.isTier).map((v) => [1, v.name]), '>=', 4);
  if (p.catalystCharges !== null) {
    const cat = x.filter((v) => v.cand.catalyzed);
    if (cat.length > p.catalystCharges) row('catalyst', cat.map((v) => [1, v.name]), '<=', p.catalystCharges);
  }
  for (const pos of POSITIONS) {
    const id = p.locked[pos];
    if (id === undefined) continue;
    const g = groupOf(pos).name;
    row(`lock_${pos}`, x.filter((v) => v.group === g && lockMatches(id, v.cand.id)).map((v) => [1, v.name]), '=', 1);
  }

  // Added sockets: binary (or 0..2 for rings / trinkets) per group, only where a picked candidate allows it.
  const addSockets: ModelInfo['addSockets'] = [];
  const gemVars: ModelInfo['gems'] = [];
  const hasSockets = x.some((v) => v.cand.sockets > 0 || v.cand.canAddSocket);
  if (p.gems.length > 0 && hasSockets) {
    for (const g of GROUPS) {
      const can = inGroup(g.name).filter((v) => v.cand.canAddSocket);
      if (can.length === 0) continue;
      const pooled = g.positions.length > 1;
      const name = pooled ? `ap_${g.name}` : `as_${g.name}`;
      if (pooled) { generals.push(name); bounds.push(`0 <= ${name} <= ${g.positions.length}`); } else binaries.push(name);
      addSockets.push({ name, group: g.name });
      row(`addsock_${g.name}`, [[1, name], ...can.map((v): Term => [-1, v.name])], '<=', 0);
    }
    p.gems.forEach((gem, gi) => {
      const name = `gem_${gi}`;
      gemVars.push({ name, gem });
      generals.push(name);
      bounds.push(gem.uniqueLimit !== null ? `0 <= ${name} <= ${fmt(gem.uniqueLimit)}` : `${name} >= 0`);
    });
    // Every socket the set has is filled (an unlimited gem makes that always possible).
    row('sockets', [
      ...gemVars.map((g): Term => [1, g.name]),
      ...x.filter((v) => v.cand.sockets > 0).map((v): Term => [-v.cand.sockets, v.name]),
      ...addSockets.map((a): Term => [-1, a.name]),
    ], p.gems.some((g) => g.uniqueLimit === null) ? '=' : '<=', 0);
  }

  // Enchants: one per filled position of their slot; weapons may go without (a shield or an off-hand takes no weapon enchant).
  const enchVars: ModelInfo['enchants'] = [];
  p.enchants.forEach((e, ei) => {
    for (const g of enchantGroups(e.slot)) {
      if (inGroup(g).length === 0) continue;
      const pooled = cap(g) > 1;
      const name = pooled ? `ncp_${ei}_${g}` : `nc_${ei}_${g}`;
      if (pooled) { generals.push(name); bounds.push(`0 <= ${name} <= ${cap(g)}`); } else binaries.push(name);
      enchVars.push({ name, enchant: e, group: g });
    }
  });
  for (const g of GROUPS) {
    const es = enchVars.filter((e) => e.group === g.name);
    if (es.length > 0) row(`ench_${g.name}`, [...es.map((e): Term => [1, e.name]), ...inGroup(g.name).map((v): Term => [-1, v.name])],
      g.name === 'main_hand' || g.name === 'off_hand' ? '<=' : '=', 0);
  }

  // Consumables (with-buffs column only).
  const flasks: ModelInfo['flasks'] = [];
  const foods: ModelInfo['foods'] = [];
  const oils: ModelInfo['oils'] = [];
  if (withBuffs) {
    const consumables = (list: BuffDef[], prefix: string, locked: number | undefined, out: { name: string; buff: BuffDef }[], kind: string) => {
      if (locked !== undefined && !list.some((b) => b.id === locked)) throw new Error(`locked ${kind} ${locked} is not in the ${kind} list`);
      list.forEach((b, i) => {
        if (b.pct.haste) throw new Error(`${kind} "${b.name}" adds haste %; the solver cannot model a chosen haste % buff (haste % multiplies)`);
        const name = `${prefix}_${i}`;
        out.push({ name, buff: b });
        binaries.push(name);
      });
      if (out.length > 0) row(kind, out.map((v): Term => [1, v.name]), '=', 1);
      const l = out.find((v) => v.buff.id === locked);
      if (l) row(`lock_${kind}`, [[1, l.name]], '=', 1);
    };
    consumables(p.flasks, 'fl', p.lockedFlask, flasks, 'flask');
    consumables(p.foods, 'fd', p.lockedFood, foods, 'food');
    consumables(p.oils ?? [], 'ol', p.lockedOil, oils, 'oil');
  }

  // Targeted stats: rating, exact DR segments, deviation.
  const targeted = STATS.filter((s) => typeof p.targets[s] === 'number' && Number.isFinite(p.targets[s]));
  const objective: Term[] = [];
  let absGap = 0;
  const pct: StatPct[] = [];
  const maxOf = <T>(list: T[], f: (t: T) => number) => list.reduce((m, t) => Math.max(m, f(t)), 0);
  const brackets = [...p.data.dr].sort((a, b) => a.fromPct - b.fromPct);
  for (const s of targeted) {
    const k = statConsts(p, s);
    if (k.ratingFlat < 0) throw new Error(`negative flat ${s} rating is not supported`);
    const rpp = p.data.ratingPerPct[s];
    const maxGem = maxOf(p.gems, (g) => g.rating[s] ?? 0);
    // Upper bound of the effective rating, to size the last DR segment.
    let ub = k.ratingConst + maxOf(flasks, (f) => f.buff.rating[s] ?? 0) + maxOf(foods, (f) => f.buff.rating[s] ?? 0) + maxOf(oils, (f) => f.buff.rating[s] ?? 0);
    for (const g of GROUPS) {
      const maxEnch = maxOf(enchVars.filter((e) => e.group === g.name), (e) => e.enchant.rating[s] ?? 0);
      ub += g.positions.length * maxOf(inGroup(g.name), (v) =>
        Math.max(0, v.cand.rating[s]) + (gemVars.length ? (v.cand.sockets + (v.cand.canAddSocket ? 1 : 0)) * maxGem : 0) + maxEnch);
    }
    ub = ub * k.mult + k.ratingFlat;

    // Segments of [0, ub] in rating: below the first bracket counts 0 (as applyDr does).
    const segs: { len: number; slope: number }[] = [];
    const starts = [0, ...brackets.map((b) => b.fromPct * rpp)];
    const pens = [1, ...brackets.map((b) => b.penalty)];
    for (let j = 0; j < starts.length; j++) {
      const from = starts[j];
      const to = Math.min(j + 1 < starts.length ? starts[j + 1] : Infinity, ub);
      if (to - from <= 1e-9) continue;
      segs.push({ len: to - from, slope: (1 - pens[j]) / rpp * k.scale });
    }
    const z = segs.map((_, j) => `z_${s}_${j}`);
    segs.forEach((seg, j) => bounds.push(`0 <= ${z[j]} <= ${fmt(seg.len)}`));
    for (let j = 1; j < segs.length; j++) {
      const b = `b_${s}_${j}`;
      binaries.push(b);
      row(`dr_on_${s}_${j}`, [[1, z[j]], [-segs[j].len, b]], '<=', 0);
      row(`dr_fill_${s}_${j}`, [[1, z[j - 1]], [-segs[j - 1].len, b]], '>=', 0);
    }
    // Σ z = mult·(items + gems + enchants + consumables + raid rating) + race flat rating
    const rating: Term[] = [
      ...x.map((v): Term => [-k.mult * v.cand.rating[s], v.name]),
      ...gemVars.map((g): Term => [-k.mult * (g.gem.rating[s] ?? 0), g.name]),
      ...enchVars.map((e): Term => [-k.mult * (e.enchant.rating[s] ?? 0), e.name]),
      ...[...flasks, ...foods, ...oils].map((f): Term => [-k.mult * (f.buff.rating[s] ?? 0), f.name]),
    ];
    row(`rating_${s}`, [...z.map((n): Term => [1, n]), ...rating], '=', k.mult * k.ratingConst + k.ratingFlat);

    const terms: Term[] = [
      ...segs.map((seg, j): Term => [seg.slope, z[j]]),
      ...[...flasks, ...foods, ...oils].map((f): Term => [k.buffPctCoef * (f.buff.pct[s] ?? 0), f.name]),
    ];
    pct.push({ stat: s, pctConst: k.pctConst, terms });
    row(`dev_${s}`, [...terms, [-1, `u_${s}`], [1, `v_${s}`]], '=', p.targets[s]! - k.pctConst);
    const w = p.weights[s] ?? 1;
    objective.push([w, `u_${s}`], [w, `v_${s}`]);
    absGap += 0.5 * w * k.mult * (segs[0]?.slope ?? 0);
  }

  // Item level comes first: at endgame nobody wears a 308 item to land a stat. Cost per pick: ILVL_PENALTY per level
  // below the best candidate (plus a tie-break against spending catalyst charges). Kept out of the miss objective: in
  // one objective the two made the search far slower (no proof in 30 s).
  const topIlvl = maxOf(p.candidates, (c) => c.ilvl);
  const ilvlCost: Term[] = [];
  const catalystCost: Term[] = [];
  for (const v of x) {
    // A two-hander in the main hand leaves the off hand empty (unless Titan's Grip): it stands for both hands, as in the average.
    const hands = v.cand.slot === 'two_hand' && !spec.weapons.titansGrip ? 2 : 1;
    const cost = hands * ILVL_PENALTY * (topIlvl - v.cand.ilvl);
    if (cost > 0) ilvlCost.push([cost, v.name]);
    if (v.cand.catalyzed) catalystCost.push([CATALYST_PENALTY, v.name]);
  }

  const wrap = (names: string[]) => {
    const out: string[] = [];
    for (let i = 0; i < names.length; i += 10) out.push(` ${names.slice(i, i + 10).join(' ')}`);
    return out;
  };
  const render = (obj: Term[], extra: string[]) => [
    'Minimize',
    ` obj: ${expr(obj)} + 0 zero`,
    'Subject To',
    ...extra,
    ...rows.map((r) => ` ${r}`),
    'Bounds',
    ...bounds.map((b) => ` ${b}`),
    ...(binaries.length ? ['Binary', ...wrap(binaries)] : []),
    ...(generals.length ? ['General', ...wrap(generals)] : []),
    'End',
    '',
  ].join('\n');
  const lp = render([...objective, ...catalystCost], []);
  const ilvlLp = targeted.length && ilvlCost.length ? render([...ilvlCost, ...catalystCost], []) : null;
  const cappedLp = (cap: number) => render([...objective, ...catalystCost], ilvlCost.length ? [` c_ilvl_cap: ${expr(ilvlCost)} <= ${fmt(cap)}`] : []);
  // Where players spend sparks: weapons, off-hand, back, wrist, rings, neck, waist, feet first, then trinkets; the
  // five tier slots last, since those go to the catalyst. Tie-breaks below one item level (ILVL_PENALTY).
  const craftPlace: Term[] = x.filter((v) => v.cand.sourceKind === 'crafted' && CRAFT_PLACE_COST[v.cand.slot])
    .map((v) => [CRAFT_PLACE_COST[v.cand.slot]!, v.name]);
  // Added sockets are the player's choice, so they stay optional; between equal sets the one with more gems is stronger.
  const socketBonus: Term[] = addSockets.map((a): Term => [-SOCKET_BONUS, a.name]);
  const preferLp = ilvlLp ? render([...ilvlCost, ...catalystCost, ...craftPlace, ...socketBonus], []) : null;
  const missCap = (cap: number) => ` c_miss_cap: ${expr([...objective, ...catalystCost])} <= ${fmt(cap)}`;
  return { lp, ilvlLp, cappedLp, preferLp, missCap, x, gems: gemVars, enchants: enchVars, addSockets, flasks, foods, oils, pct, absGap };
}
