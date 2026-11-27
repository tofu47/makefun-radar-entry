// Token Radar's model: one sealed snapshot in, one ranked board out.
//
// The board ranks every pre-token protocol the snapshot's own rules leave
// rankable: the whole watchlist (the floor, never the ceiling) plus every
// other pre-token protocol that passes the house rule. A protocol is
// pre-token when its record carries no token (no market cap, no CoinGecko
// id, no symbol); the live-token protocols are kept apart and shown with
// the market's own values, never mixed into the ranked board. The protocols
// the house rule leaves out — exchanges, bridges and staking products by
// category, versioned pools, wrapped or staked products, exchange-branded
// names — are counted in the scope, never silently dropped.
//
// Implied value is a market-comparables claim, built only from the
// snapshot's own figures:
//
//   multiple(cat) = the median market-cap-per-dollar-of-TVL of the live
//                   tokens in the same category, after dropping the
//                   ratios outside 1.5 x IQR (four or more comps only),
//                   shrunk toward the market-wide median (weight 4) when
//                   the category has few traded comps, then clamped to
//                   [0.03, 2 x global]. A category with no live comps
//                   takes the market-wide median outright.
//   growth        = 1 + 0.35 * tanh((clamp(change_7d, -80, 200)
//                     - category median 7d change) / 100)
//   age           = min(1, 0.8 + 0.2 * (1 - exp(-age_days / 365)))
//   implied       = max(1, round(tvl_usd * multiple * growth * age))
//
// Why these shapes: the median is the market's typical pricing and each
// live token counts once — weighting by TVL would let a few giants set
// every price, and the raw ratios run from 0.000x to 400x, so the IQR
// trim keeps one absurd comp from pricing a whole category. Growth is
// measured against the protocol's own category, so a protocol that grows
// while its line of business shrinks earns the boost, and one that merely
// rides its category's wave earns none. Age is a saturating curve: each
// year a protocol survives with no token adds less than the last, and
// there is no hard cutoff at two years. A protocol whose listed date is
// unknown counts at the median age of the pre-token protocols in the
// snapshot. No protocol name is ever special-cased: the same function
// scores every row.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them. */
export interface ModelConstants {
  shrink_weight: number;
  multiple_floor: number;
  multiple_cap_factor: number;
  trim_min_n: number;
  trim_k: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  age_floor: number;
  age_range: number;
  age_scale: number;
}

export const MODEL: ModelConstants = {
  shrink_weight: 4,
  multiple_floor: 0.03,
  multiple_cap_factor: 2,
  trim_min_n: 4,
  trim_k: 1.5,
  growth_weight: 0.35,
  growth_floor: -80,
  growth_cap: 200,
  age_floor: 0.8,
  age_range: 0.2,
  age_scale: 365,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-3';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 20;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
  /** Capital this step deploys, in whole dollars; 0 when it deploys none. */
  cost_usd: number;
  /** One-off setup minutes this step takes; 0 when it is a recurring check. */
  minutes: number;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    multiple: number;
    multiple_comps: number;
    multiple_kept: number;
    growth_factor: number;
    category_median_change: number | null;
    age_factor: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  multiple: number;
  multiple_comps: number;
  multiple_kept: number;
  growth_factor: number;
  category_median_change: number | null;
  age_factor: number;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** One category's comparable multiple, for the dashboard's model table. */
export interface MultipleRow {
  category: string;
  multiple: number;
  comps: number;
  kept: number;
  raw_median: number | null;
}

/** One category's median 7-day change, for the dashboard's growth check. */
export interface CategoryGrowthRow {
  category: string;
  median_change: number | null;
}

/** What the board covers and what the house rule leaves out, counted from the snapshot. */
export interface ScopeInfo {
  pre_token: number;
  ranked: number;
  excluded: number;
  excluded_by_category: { category: string; count: number }[];
  excluded_by_name: number;
}

/** Everything the dashboard needs: the board, the live set, the multiples and the model. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols_size: number;
  median_age_days: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  global_multiple: number;
  multiples: MultipleRow[];
  category_growth: CategoryGrowthRow[];
  scope: ScopeInfo;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** The median of a sorted array, or null when it holds nothing. */
function medianOf(sorted: number[]): number | null {
  if (sorted.length === 0) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** The q-th quantile of a sorted array by linear interpolation, or null when it holds nothing. */
function quantileOf(sorted: number[], q: number): number | null {
  if (sorted.length === 0) return null;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The median age, in days, of the pre-token protocols whose listed date is known. */
export function medianAge(snapshot: Snapshot): number {
  const ages = snapshot.protocols
    .filter((p) => isPreToken(p))
    .map((p) => ageDays(snapshot.as_of, p.listed_at))
    .filter((a): a is number => a !== null)
    .sort((a, b) => a - b);
  return medianOf(ages) ?? 365;
}

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
/** Categories that are a wrapped, staked or bridged product, not a launch of their own. */
const EXCLUDED_CATEGORIES = new Set(['CEX', 'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC']);
/** A whole word wrapped, staked or staking in a name. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
/** Exchange names a protocol name must not begin with. */
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a wrapped/staked/bridged product, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (VERSIONED.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_PREFIXES.some((e) => p.name.startsWith(e))) return false;
  return true;
}

/** Whether a pre-token protocol is left out by its category alone (an exchange, bridge or staking product). */
function isExcludedByCategory(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== null && EXCLUDED_CATEGORIES.has(p.category);
}

/**
 * The comparable multiples: for every category, the median market-cap-per-
 * dollar-of-TVL of its live-token protocols, after dropping the ratios
 * outside 1.5 x IQR (four or more comps only), shrunk toward the
 * market-wide median (weight `shrink_weight`) and clamped to
 * [multiple_floor, multiple_cap_factor x global median]. Categories with
 * no live comps take the global median outright. Each live token counts
 * once: weighting by TVL would let a few giants set every price, and the
 * raw ratios run from 0.000x to 400x, so the trim keeps one absurd comp
 * from pricing a whole category.
 */
export function categoryMultiples(snapshot: Snapshot, model: ModelConstants = MODEL): { global: number; byCategory: Map<string, { multiple: number; comps: number; kept: number; raw: number | null }> } {
  const live = snapshot.protocols.filter((p) => !isPreToken(p) && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const allRatios = live.map((p) => p.mcap_usd! / p.tvl_usd).sort((a, b) => a - b);
  const globalTrimmed = trimmedMedian(allRatios, model);
  const global = globalTrimmed === null ? 0.2 : globalTrimmed.median;
  const cap = model.multiple_cap_factor * global;
  const byCat = new Map<string, number[]>();
  for (const p of live) {
    const key = p.category ?? 'Uncategorized';
    const list = byCat.get(key);
    if (list === undefined) byCat.set(key, [p.mcap_usd! / p.tvl_usd]);
    else list.push(p.mcap_usd! / p.tvl_usd);
  }
  const byCategory = new Map<string, { multiple: number; comps: number; kept: number; raw: number | null }>();
  for (const [cat, ratios] of byCat) {
    ratios.sort((a, b) => a - b);
    const raw = medianOf(ratios)!;
    const trimmed = trimmedMedian(ratios, model);
    const kept = trimmed === null ? ratios.length : trimmed.kept;
    const center = trimmed === null ? raw : trimmed.median;
    const shrunk = (ratios.length * center + model.shrink_weight * global) / (ratios.length + model.shrink_weight);
    const multiple = Math.min(cap, Math.max(model.multiple_floor, shrunk));
    byCategory.set(cat, { multiple, comps: ratios.length, kept, raw });
  }
  return { global, byCategory };
}

/** The median of a sorted array after dropping the ratios outside 1.5 x IQR (four or more values only). */
function trimmedMedian(sorted: number[], model: ModelConstants): { median: number; kept: number } | null {
  if (sorted.length === 0) return null;
  let kept = sorted;
  if (sorted.length >= model.trim_min_n) {
    const q1 = quantileOf(sorted, 0.25)!;
    const q3 = quantileOf(sorted, 0.75)!;
    const iqr = q3 - q1;
    const lo = q1 - model.trim_k * iqr;
    const hi = q3 + model.trim_k * iqr;
    kept = sorted.filter((r) => r >= lo && r <= hi);
    if (kept.length === 0) kept = sorted;
  }
  const median = medianOf(kept);
  return median === null ? null : { median, kept: kept.length };
}

/**
 * Each category's median 7-day change, over every protocol in the
 * category whose change is reported, live-token or pre-token. A
 * protocol's growth is measured against this, not against zero.
 */
export function categoryMedianChange(snapshot: Snapshot): Map<string, number | null> {
  const byCat = new Map<string, number[]>();
  for (const p of snapshot.protocols) {
    if (p.change_7d === null || p.change_7d === undefined) continue;
    const key = p.category ?? 'Uncategorized';
    const list = byCat.get(key);
    if (list === undefined) byCat.set(key, [p.change_7d]);
    else list.push(p.change_7d);
  }
  const out = new Map<string, number | null>();
  for (const [cat, changes] of byCat) {
    changes.sort((a, b) => a - b);
    out.set(cat, medianOf(changes));
  }
  return out;
}

/** The growth factor: a tanh curve over the 7-day change relative to the protocol's own category. */
export function growthFactor(change7d: number | null, categoryMedian: number | null, model: ModelConstants = MODEL): number {
  const g = Math.min(model.growth_cap, Math.max(model.growth_floor, finite(change7d, 0)));
  const rel = g - (categoryMedian ?? 0);
  return 1 + model.growth_weight * Math.tanh(rel / 100);
}

/** The age factor: a saturating curve from age_floor for a newborn toward 1.0, with no hard cutoff. */
export function ageFactor(age: number | null, fallbackAge: number, model: ModelConstants = MODEL): number {
  const a = age ?? fallbackAge;
  const f = model.age_floor + model.age_range * (1 - Math.exp(-Math.max(0, a) / model.age_scale));
  return Math.min(1, f);
}

/** The implied value one protocol gets under the model, with its factors. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  multiples: { global: number; byCategory: Map<string, { multiple: number; comps: number; kept: number; raw: number | null }> },
  categoryMedian: number | null,
  fallbackAge: number,
  model: ModelConstants = MODEL,
): { implied: number; multiple: number; comps: number; kept: number; growth: number; age: number; ageDaysValue: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const entry = multiples.byCategory.get(protocol.category ?? 'Uncategorized');
  const multiple = entry === undefined ? multiples.global : entry.multiple;
  const comps = entry === undefined ? 0 : entry.comps;
  const kept = entry === undefined ? 0 : entry.kept;
  const growth = growthFactor(protocol.change_7d, categoryMedian, model);
  const ageF = ageFactor(age, fallbackAge, model);
  const implied = Math.max(1, Math.round(protocol.tvl_usd * multiple * growth * ageF));
  return { implied, multiple, comps, kept, growth, age: ageF, ageDaysValue: age };
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** What the board covers and what the house rule leaves out, counted from the snapshot itself. */
export function scopeInfo(snapshot: Snapshot): ScopeInfo {
  const pre = snapshot.protocols.filter((p) => isPreToken(p));
  const ranked = snapshot.protocols.filter((p) => isRankable(p)).length;
  const byCategory = new Map<string, number>();
  let byName = 0;
  for (const p of pre) {
    if (isRankable(p)) continue;
    if (isExcludedByCategory(p)) {
      const key = p.category!;
      byCategory.set(key, (byCategory.get(key) ?? 0) + 1);
    } else {
      byName++;
    }
  }
  const excluded_by_category = [...byCategory.entries()]
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count || (a.category < b.category ? -1 : 1));
  return {
    pre_token: pre.length,
    ranked,
    excluded: pre.length - ranked,
    excluded_by_category,
    excluded_by_name: byName,
  };
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const multiples = categoryMultiples(snapshot, model);
  const catChange = categoryMedianChange(snapshot);
  const fallbackAge = medianAge(snapshot);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug on it, even one the snapshot no longer carries (it cannot,
  // but the board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every other rankable pre-token protocol, not only the biggest. The watchlist is a
  // floor, never a ceiling, and a small protocol the list leaves out is what the radar exists to find.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }

  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, multiples, catChange.get(p.category ?? 'Uncategorized') ?? null, fallbackAge, model);
    return { p, ...v };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.ageDaysValue,
    implied_value_usd: s.implied,
    model: {
      // Full precision, not display-rounded: the dashboard recomputes each row
      // from these and must land on the board's own implied value.
      multiple: s.multiple,
      multiple_comps: s.comps,
      multiple_kept: s.kept,
      growth_factor: s.growth,
      category_median_change: catChange.get(s.p.category ?? 'Uncategorized') ?? null,
      age_factor: s.age,
      age_days: s.ageDaysValue,
    },
    farm_steps: farmSteps(s.p, s.ageDaysValue).map(stepText),
  }));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 1_000_000_000) return 200;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: young protocols need a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 60;
  if (age < 180) return 90;
  if (age < 730) return 60;
  return 45;
}

/** What one transaction costs on a chain, from the protocol's own chain list. */
function gasFor(chain: string): string {
  if (chain === 'Ethereum') return '$6–$15 of gas per transaction';
  if (chain === 'Bitcoin') return 'a few dollars of network fees';
  if (chain === 'Solana' || chain === 'Tron') return 'a few cents of network fees';
  const cheap = new Set(['Base', 'Arbitrum', 'Optimism', 'Polygon', 'BNB Chain', 'Avalanche', 'zkSync Era', 'Linea', 'Blast', 'Scroll', 'Mantle', 'Mode', 'Ink', 'Sonic', 'Berachain', 'Sei', 'Sui', 'Aptos', 'Near', 'Starknet', 'Abstract', 'Unichain', 'World Chain', 'Fraxtal', 'Celo', 'Gnosis', 'Fantom', 'Cronos', 'Kava', 'Hyperliquid']);
  if (cheap.has(chain)) return 'under $1 of gas';
  return 'a few dollars of gas';
}

/** What the whole farm costs in gas, from the chain: about eight transactions across the plan. */
function gasTotalFor(chain: string): string {
  if (chain === 'Ethereum') return 'about $48–$120 of gas across the farm';
  if (chain === 'Bitcoin') return 'about $10–$20 of network fees across the farm';
  if (chain === 'Solana' || chain === 'Tron') return 'under $1 of network fees across the farm';
  const cheap = new Set(['Base', 'Arbitrum', 'Optimism', 'Polygon', 'BNB Chain', 'Avalanche', 'zkSync Era', 'Linea', 'Blast', 'Scroll', 'Mantle', 'Mode', 'Ink', 'Sonic', 'Berachain', 'Sei', 'Sui', 'Aptos', 'Near', 'Starknet', 'Abstract', 'Unichain', 'World Chain', 'Fraxtal', 'Celo', 'Gnosis', 'Fantom', 'Cronos', 'Kava', 'Hyperliquid']);
  if (cheap.has(chain)) return 'under $8 of gas across the farm';
  return 'about $10–$25 of gas across the farm';
}

/** The category's core action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} as collateral and borrow a small amount against it.`;
  if (c.includes('dex')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and hold the LP position.`;
  if (c.includes('yield aggregator') || c.includes('yield')) return `Deposit $${capital} of USDC into ${name}'s main yield vault on ${chain} and hold the shares.`;
  if (c.includes('rwa')) return `Mint $${capital} of ${name}'s yield-bearing asset on ${chain} and hold it.`;
  if (c.includes('risk curator')) return `Deposit $${capital} of USDC into a ${name}-curated vault on ${chain} and hold the vault shares.`;
  if (c.includes('capital allocator') || c.includes('allocator')) return `Allocate $${capital} of USDC to a ${name} vault on ${chain} and hold the shares.`;
  if (c.includes('derivative') || c.includes('perpetual')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedged position.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and put the bridged funds to work in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and hold the receipt.`;
  if (c.includes('basis trading')) return `Deposit $${capital} of USDC into ${name}'s basis vault on ${chain} and hold the position.`;
  if (c.includes('prediction')) return `Fund $${capital} and take one market position on ${name}.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  if (c.includes('payment')) return `Route $${capital} of payments through ${name} on ${chain} over the next month.`;
  if (c.includes('stablecoin') || c.includes('stable')) return `Mint $${capital} of the stable asset through ${name} on ${chain} and hold it.`;
  if (c.includes('index')) return `Buy $${capital} of ${name}'s index on ${chain} and hold it.`;
  if (c.includes('governance')) return `Lock $${capital} of assets in ${name}'s governance program on ${chain} and vote once.`;
  if (c.includes('interest rate')) return `Deposit $${capital} into ${name}'s rate market on ${chain} and hold the position.`;
  if (c.includes('leveraged farm')) return `Open a $${capital} leveraged farm position on ${name} on ${chain} at a conservative leverage.`;
  if (c.includes('liquidity manager')) return `Deposit $${capital} into a ${name}-managed liquidity position on ${chain}.`;
  if (c.includes('otc')) return `Place one $${capital} order through ${name} on ${chain}.`;
  if (c.includes('anchor') || c.includes('decentralized btc') || c.includes('btc')) return `Deposit $${capital} of BTC-backed assets through ${name} on ${chain} and hold the receipt.`;
  if (c.includes('farm')) return `Deposit $${capital} into ${name}'s farm on ${chain} and hold the position.`;
  if (c.includes('card')) return `Order the card and spend $${capital} through ${name} over the next month.`;
  if (c.includes('chain')) return `Bridge $${capital} of USDC to the ${name} chain and use one of its native apps.`;
  if (c.includes('cede')) return `Deposit $${capital} of USDC into ${name} on ${chain} and use its CeFi-DeFi yield product.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** A second, category-specific action that proves the wallet uses the app, not just one deposit. */
function secondActionFor(p: SnapshotProtocol, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Borrow a small amount against the collateral you supplied, then repay it within the week, so the wallet shows both sides of the market.`;
  if (c.includes('dex')) return `Swap a small amount through the pool once, so the wallet shows trading as well as liquidity.`;
  if (c.includes('yield')) return `Claim the vault's rewards once and restake them, so the position compounds.`;
  if (c.includes('risk curator') || c.includes('allocator')) return `Move a small part of the deposit to a second vault the same curator runs, so the wallet shows a real allocation choice.`;
  if (c.includes('derivative') || c.includes('perpetual')) return `Close the hedged position and open a fresh one at a smaller size, so the wallet shows active use.`;
  if (c.includes('rwa')) return `Redeem a small part of the yield-bearing asset and mint it again, so the wallet shows both directions.`;
  if (c.includes('bridge')) return `Bridge a small amount back the other way, so the wallet shows round-trip use.`;
  if (c.includes('staking') || c.includes('restak')) return `Unstake a small part and restake it, so the wallet shows active staking.`;
  if (c.includes('basis trading')) return `Claim the vault's funding payout once and leave it in the position.`;
  if (c.includes('prediction')) return `Settle one market and open a second, so the wallet shows repeat use.`;
  return `Use one more of ${name}'s own features — a swap, a vote or a claim — with a small amount, so the wallet reads as a user of the app, not a single deposit.`;
}

/**
 * A protocol's farm plan: eight steps, each an action with a cost and a time. The plan is derived from
 * the protocol's own record (category, chains, TVL, age), never from a hand-written list of names.
 * Steps 1–3 set the position up, step 4 proves a second use of the app, steps 5–6 keep the wallet
 * active and recorded, step 7 is the hold, step 8 is the log and the exit.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const second = p.chains.length > 1 ? p.chains[1]! : null;
  const capital = capitalFor(p);
  const half = Math.round(capital / 2);
  const hold = holdDaysFor(age);
  const gas = gasFor(chain);
  const action = actionFor(p, capital, chain);
  const third: FarmStep =
    second !== null
      ? {
          text: `Use the same wallet on ${second} too: repeat the core action there with another $${half} so the activity spans more than one chain.`,
          cost: `another $${half} of capital and ${gasFor(second)}`,
          time: '20 minutes',
          cost_usd: half,
          minutes: 20,
        }
      : {
          text: `Add a second position in the protocol's main pool on ${chain} with another $${half} so the wallet shows depth, not a single deposit.`,
          cost: `another $${half} of capital and ${gas}`,
          time: '15 minutes',
          cost_usd: half,
          minutes: 15,
        };
  return [
    {
      text: `Open a fresh wallet on ${chain} that holds only the funds you plan to farm, and write its seed phrase on paper, never in a screenshot or a chat.`,
      cost: 'nothing to open',
      time: '10 minutes',
      cost_usd: 0,
      minutes: 10,
    },
    {
      text: action,
      cost: `$${capital} of capital and ${gas}`,
      time: '15 minutes to set up',
      cost_usd: capital,
      minutes: 15,
    },
    third,
    {
      text: secondActionFor(p, chain),
      cost: gas,
      time: '10 minutes',
      cost_usd: 0,
      minutes: 10,
    },
    {
      text: `Return once a week and repeat one qualifying action — a deposit, a swap, a vote or a borrow, whichever the protocol counts — so the wallet reads as a user, not a passer-by.`,
      cost: `${gas} a week`,
      time: '10 minutes a week',
      cost_usd: 0,
      minutes: 0,
    },
    {
      text: `Check the protocol's own points or rewards page every week and write down what the wallet has earned, so you know whether the farm is still qualifying before the snapshot.`,
      cost: 'nothing to check',
      time: '5 minutes a week',
      cost_usd: 0,
      minutes: 0,
    },
    {
      text: `Hold the position for at least ${hold} days and claim only from links the protocol itself publishes; a link in a chat or a search ad is never the protocol.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days, 5 minutes a week to check`,
      cost_usd: 0,
      minutes: 0,
    },
    {
      text: `Keep a farm log — wallet, dates, amounts, transaction hashes — and when you unwind, withdraw in two steps over two days so the position's history stays readable.`,
      cost: `${gas} to unwind`,
      time: '5 minutes to log, 10 minutes to exit',
      cost_usd: 0,
      minutes: 15,
    },
  ];
}

/** The farm plan's totals: capital at risk, setup minutes, hold days, weekly minutes and gas. */
export function farmSummary(p: SnapshotProtocol, age: number | null): { capital_usd: number; setup_minutes: number; hold_days: number; weekly_minutes: number; gas: string } {
  const steps = farmSteps(p, age);
  const capital = steps.reduce((t, s) => t + s.cost_usd, 0);
  const setup = steps.reduce((t, s) => t + s.minutes, 0);
  return {
    capital_usd: capital,
    setup_minutes: setup,
    hold_days: holdDaysFor(age),
    weekly_minutes: 15,
    gas: gasTotalFor(chainOf(p)),
  };
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    multiple: row.model.multiple,
    multiple_comps: row.model.multiple_comps,
    multiple_kept: row.model.multiple_kept,
    growth_factor: row.model.growth_factor,
    category_median_change: row.model.category_median_change,
    age_factor: row.model.age_factor,
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const multiples = categoryMultiples(snapshot, model);
  const catChange = categoryMedianChange(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const multipleRows: MultipleRow[] = [...multiples.byCategory.entries()]
    // Full precision on the multiple: the page recomputes each row from it and
    // must land on the board's own value. The raw median is display-only.
    .map(([category, v]) => ({ category, multiple: v.multiple, comps: v.comps, kept: v.kept, raw_median: v.raw === null ? null : round4(v.raw) }))
    .sort((a, b) => b.multiple - a.multiple || (a.category < b.category ? -1 : 1));
  const growthRows: CategoryGrowthRow[] = [...catChange.entries()]
    .map(([category, median_change]) => ({ category, median_change: median_change === null ? null : round4(median_change) }))
    .sort((a, b) => (a.category < b.category ? -1 : 1));
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    protocols_size: snapshot.protocols.length,
    median_age_days: medianAge(snapshot),
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    global_multiple: multiples.global,
    multiples: multipleRows,
    category_growth: growthRows,
    scope: scopeInfo(snapshot),
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
