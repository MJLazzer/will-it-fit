import { lockMatches } from './locks';
import { computePercents } from '../core/stats';
import { STATS, zeroStats } from '../core/types';
import type { BuffDef, EnchantDef, GemDef, Position, StatVector } from '../core/types';
import { GROUPS, ILVL_PENALTY, ILVL_SLACK_AVG, POSITIONS, buildModelInfo } from './model';
import type { Candidate, ModelInfo, Pick, SolveProblem, SolveResult } from './model';

export type { Candidate, SolveProblem, SolveResult, Pick } from './model';
export { buildModel } from './model';

interface HighsColumn { Primal?: number; }
export interface HighsLike { solve(lp: string, options?: Record<string, unknown>): { Status: string; ObjectiveValue?: number; Columns: Record<string, HighsColumn> }; }

let loader: () => Promise<HighsLike> = async () => {
  const mod = await import('highs');
  return (await mod.default()) as unknown as HighsLike;
};
let instance: Promise<HighsLike> | null = null;

/** Replace how HiGHS is loaded (the browser passes locateFile for the bundled wasm; see highsBrowser.ts). */
export function setHighsLoader(fn: () => Promise<HighsLike>): void {
  loader = fn;
  instance = null;
}

function getHighs(): Promise<HighsLike> {
  if (!instance) instance = loader().catch((e) => { instance = null; throw e; });
  return instance;
}

/** Load HiGHS (the wasm download) ahead of the first solve. */
export async function preloadHighs(): Promise<void> {
  await getHighs();
}

const DEFAULT_TIME_LIMIT_SEC = 10;
/** Steps 1 and 3 time limit each; the UI watchdog allows all three steps. */
const STEP_TIME_LIMIT_SEC = 2;
/** Step 3 may give up this much weighted miss (percentage points, all stats together) for stronger items. */
const MISS_SLACK = 0.1;
/** Max difference allowed between the LP's % and the exact recomputed % (percentage points). */
const PCT_TOLERANCE = 0.01;

export interface SolveOptions {
  /** Wall-clock limit; default 10 s. On expiry the best set found is returned with status time_limit. */
  timeLimitSec?: number;
  /** Absolute optimality gap in weighted percentage points; default ModelInfo.absGap (half a rating point per stat). 0 = strict. */
  mipAbsGap?: number;
}

export async function solve(p: SolveProblem, opts: SolveOptions = {}): Promise<SolveResult> {
  const info = buildModelInfo(p);
  const highs = await getHighs();
  // Presolve is off: on these models it once returned a worse set as Optimal (see the item-level tests).
  // Step 1: the strongest set there is (item level first). Step 2: the closest stats among sets whose average item
  // level is at most ILVL_SLACK_AVG below it. Without step 1's answer, the miss alone decides.
  let lp = info.lp;
  let ilvlCap: number | null = null;
  if (info.ilvlLp) {
    const r1 = highs.solve(info.ilvlLp, { output_flag: false, presolve: 'off', time_limit: STEP_TIME_LIMIT_SEC });
    if (r1.Status === 'Optimal' && r1.ObjectiveValue !== undefined) {
      ilvlCap = r1.ObjectiveValue + ILVL_SLACK_AVG * POSITIONS.length * ILVL_PENALTY + 1e-6;
      lp = info.cappedLp(ilvlCap);
    }
  }
  let res = highs.solve(lp, { output_flag: false, presolve: 'off', time_limit: opts.timeLimitSec ?? DEFAULT_TIME_LIMIT_SEC,
    mip_abs_gap: opts.mipAbsGap ?? info.absGap,
  });
  // Step 3: the strongest items whose miss stays within MISS_SLACK of step 2 (a 302 over a 289 that lands a tenth
  // closer). Best effort: step 2's set stands if it finds nothing in time.
  if (ilvlCap !== null && info.preferLp && (res.Status === 'Optimal' || res.Status === 'Time limit reached') && decode(p, info, res.Columns)) {
    const r3 = highs.solve(info.preferLp.replace('Subject To', `Subject To\n${info.missCap(res.ObjectiveValue! + MISS_SLACK)}`),
      { output_flag: false, presolve: 'off', time_limit: STEP_TIME_LIMIT_SEC });
    if ((r3.Status === 'Optimal' || r3.Status === 'Time limit reached') && decode(p, info, r3.Columns)) res = { ...r3, Status: res.Status };
  }

  let status: SolveResult['status'];
  switch (res.Status) {
    case 'Optimal': status = 'optimal'; break;
    case 'Time limit reached': case 'Iteration limit reached': status = 'time_limit'; break;
    case 'Infeasible': case 'Primal infeasible or unbounded': status = 'infeasible'; break;
    default: throw new Error(`HiGHS ended with status "${res.Status}"`);
  }
  if (status === 'infeasible') return emptyResult(p, status);
  const decoded = decode(p, info, res.Columns);
  if (!decoded) {
    if (status === 'optimal') throw new Error('HiGHS reported optimal but returned no valid solution');
    return emptyResult(p, status); // time limit without an incumbent
  }
  revertSurplusCatalyst(p, decoded.picks);
  return finish(p, info, res.Columns, decoded, status);
}

const sameRating = (a: StatVector, b: StatVector) => STATS.every((s) => (a[s] ?? 0) === (b[s] ?? 0));

/**
 * A catalysed twin has the same rating as its original, so the solver is indifferent between them and may spend
 * charges for nothing. Keep only the twins the 4-piece set needs (and locked ones); put the rest back to the
 * original item. Crafted and Great Vault items are reverted first, then by position order. Stats do not change.
 */
export function revertSurplusCatalyst(p: SolveProblem, picks: Partial<Record<Position, Pick>>): void {
  const filled = POSITIONS.filter((pos) => picks[pos]);
  const nativeTier = filled.filter((pos) => picks[pos]!.candidate.isTier && !picks[pos]!.candidate.catalyzed).length;
  const cat = filled.filter((pos) => picks[pos]!.candidate.catalyzed);
  const locked = cat.filter((pos) => p.locked[pos] === picks[pos]!.candidate.id);
  let keep = Math.max(0, (p.requireSet ? Math.max(0, 4 - nativeTier) : 0) - locked.length);
  const originalOf = (c: Candidate) => p.candidates.find((o) => o.baseId === c.baseId && !o.catalyzed && o.slot === c.slot
    && o.ilvl === c.ilvl && o.sockets === c.sockets && o.canAddSocket === c.canAddSocket && sameRating(o.rating, c.rating));
  const revertFirst = (c: Candidate) => (c.craftedStats || c.sourceKind === 'crafted' || c.sourceKind === 'vault' ? 0 : 1);
  const free = cat.filter((pos) => !locked.includes(pos))
    .map((pos, i) => ({ pos, i, orig: originalOf(picks[pos]!.candidate) }))
    .filter((x) => x.orig)
    .sort((a, b) => revertFirst(picks[a.pos]!.candidate) - revertFirst(picks[b.pos]!.candidate) || a.i - b.i);
  // Twins without a plain original cannot be reverted and count toward what the set needs.
  keep = Math.max(0, keep - (cat.length - locked.length - free.length));
  for (const x of free.slice(0, Math.max(0, free.length - keep))) picks[x.pos] = { ...picks[x.pos]!, candidate: x.orig! };
}

const val = (cols: Record<string, HighsColumn>, name: string) => cols[name]?.Primal;

interface Decoded { picks: Partial<Record<Position, Pick>>; flask: BuffDef | null; food: BuffDef | null; oil: BuffDef | null; }

/** Read the incumbent; null when there is none (no primal values, or values that are not a valid set). */
function decode(p: SolveProblem, info: ModelInfo, cols: Record<string, HighsColumn>): Decoded | null {
  const picks: Partial<Record<Position, Pick>> = {};
  for (const g of GROUPS) {
    const chosen: Candidate[] = [];
    for (const v of info.x.filter((v) => v.group === g.name)) {
      const pv = val(cols, v.name);
      if (pv === undefined || !Number.isFinite(pv)) return null;
      if (Math.abs(pv - Math.round(pv)) > 1e-4) return null;
      if (pv > 0.5) chosen.push(v.cand);
    }
    // Every group but the off hand is always full in a valid set; anything else is no incumbent.
    if (chosen.length > g.positions.length || (g.name !== 'off_hand' && chosen.length < g.positions.length)) return null;
    // Locked candidates go to the position they were locked in (rings / trinkets are pooled in the model).
    // Exact or item locks (`lockMatches`): only positions change, never numbers.
    const holds = (pos: Position, c: Candidate) => p.locked[pos] !== undefined && lockMatches(p.locked[pos]!, c.id);
    const free = g.positions.filter((pos) => !chosen.some((c) => holds(pos, c)));
    for (const c of chosen) {
      const pos = g.positions.find((q) => holds(q, c) && !picks[q]) ?? free.shift()!;
      picks[pos] = { candidate: c, gems: [], addedSocket: false, enchant: null };
    }
  }

  // Enchants: per group, hand out the chosen enchants to its filled positions in order.
  for (const g of GROUPS) {
    const queue: EnchantDef[] = [];
    for (const e of info.enchants.filter((e) => e.group === g.name)) {
      const n = Math.round(val(cols, e.name) ?? 0);
      for (let i = 0; i < n; i++) queue.push(e.enchant);
    }
    for (const pos of g.positions) { const pk = picks[pos]; if (pk && queue.length) pk.enchant = queue.shift()!; }
    if (queue.length) return null;
  }

  // Gems: fill native sockets first, then added sockets (only as many as needed).
  const gems: GemDef[] = [];
  for (const g of info.gems) { const n = Math.round(val(cols, g.name) ?? 0); for (let i = 0; i < n; i++) gems.push(g.gem); }
  for (const pos of POSITIONS) {
    const pk = picks[pos];
    if (pk) for (let i = 0; i < pk.candidate.sockets && gems.length; i++) pk.gems.push(gems.shift()!);
  }
  for (const a of info.addSockets) {
    let n = Math.round(val(cols, a.name) ?? 0);
    for (const pos of GROUPS.find((g) => g.name === a.group)!.positions) {
      const pk = picks[pos];
      if (!pk || !pk.candidate.canAddSocket || n <= 0 || gems.length === 0) continue;
      pk.gems.push(gems.shift()!);
      pk.addedSocket = true;
      n--;
    }
  }
  if (gems.length) return null;

  const chosenBuff = (list: { name: string; buff: BuffDef }[]) => list.find((f) => (val(cols, f.name) ?? 0) > 0.5)?.buff ?? null;
  return { picks, flask: chosenBuff(info.flasks), food: chosenBuff(info.foods), oil: chosenBuff(info.oils) };
}

function buffsFor(p: SolveProblem, flask: BuffDef | null, food: BuffDef | null, oil: BuffDef | null): BuffDef[] {
  return [...p.raidBuffs, ...[flask, food, oil].filter((b): b is BuffDef => b !== null)];
}

function deviationOf(p: SolveProblem, percents: SolveResult['percents']): Partial<StatVector> {
  const out: Partial<StatVector> = {};
  for (const s of STATS) {
    const t = p.targets[s];
    if (typeof t === 'number' && Number.isFinite(t)) out[s] = percents[p.column][s] - t;
  }
  return out;
}

function emptyResult(p: SolveProblem, status: SolveResult['status']): SolveResult {
  const percents = computePercents(zeroStats(), { ...p.ctx, buffs: buffsFor(p, null, null, null) }, p.data);
  return { status, picks: {}, flask: null, food: null, oil: null, percents, deviation: deviationOf(p, percents), catalystUsed: 0, avgIlvl: 0 };
}

function finish(p: SolveProblem, info: ModelInfo, cols: Record<string, HighsColumn>, d: Decoded, status: SolveResult['status']): SolveResult {
  const rating = zeroStats();
  for (const pk of Object.values(d.picks)) {
    if (!pk) continue;
    const parts = [pk.candidate.rating, ...pk.gems.map((g) => g.rating), ...(pk.enchant ? [pk.enchant.rating] : [])];
    for (const r of parts) for (const s of STATS) rating[s] += r[s] ?? 0;
  }
  const percents = computePercents(rating, { ...p.ctx, buffs: buffsFor(p, d.flask, d.food, d.oil) }, p.data);

  // The LP must model exactly what computePercents computes.
  for (const sp of info.pct) {
    const lpPct = sp.terms.reduce((a, [c, name]) => a + c * (val(cols, name) ?? 0), sp.pctConst);
    const exact = percents[p.column][sp.stat];
    if (Math.abs(lpPct - exact) > PCT_TOLERANCE) {
      throw new Error(`solver model mismatch for ${sp.stat}: LP ${lpPct.toFixed(4)} % vs exact ${exact.toFixed(4)} %`);
    }
  }

  const picks = Object.values(d.picks).map((pk) => pk!.candidate);
  const ilvls = picks.map((c) => c.ilvl);
  const main = d.picks.main_hand?.candidate;
  if (main?.slot === 'two_hand' && !d.picks.off_hand) ilvls.push(main.ilvl); // a lone two-hander counts for both hands
  return {
    status, picks: d.picks, flask: d.flask, food: d.food, oil: d.oil, percents, deviation: deviationOf(p, percents),
    catalystUsed: picks.filter((c) => c.catalyzed).length,
    avgIlvl: ilvls.length ? ilvls.reduce((a, b) => a + b, 0) / ilvls.length : 0,
  };
}
