// The token radar's model: one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and adds every
// rankable pre-token protocol below the watchlist floor: the early rows the radar exists to find, with
// no TVL-truncated cap. A protocol is pre-token when its index entry records no token (no market cap,
// no CoinGecko id, no symbol); the snapshot's live-token protocols are kept apart and shown as the
// market's own values, never mixed into the ranked board.
//
// Implied value (MODEL_VERSION radar-2) follows only from the snapshot's own figures, and its anchor is
// the snapshot itself: the protocols that already trade are the calibration set. For each of them the
// market's own verdict is mcap_usd / tvl_usd. A pre-token protocol's base multiple blends two shrunk
// medians of that set — its category's median and its TVL band's median — each pulled toward the global
// median in proportion to how few peers back it, so a category with one wild peer cannot dominate:
//
//   peerMultiple(list) = exp( (n x ln(median) + SHRINK_K x ln(globalMedian)) / (n + SHRINK_K) )
//   baseMultiple       = clip( sqrt(peerMultiple(category) x peerMultiple(band)), MIN, MAX )
//
// Live trading shows the size effect plainly (in this snapshot the median ratio falls from about 0.42
// for $5-50M TVL to about 0.03 above $500M), which a single flat multiple misses entirely. On top of the
// calibrated base, four adjustments, each stated in the dashboard:
//
//   growth    seven-day TVL change, gains damped logarithmically (a +4,000% week is an anomaly, not a
//             trend), losses counted close to face value down to the floor
//   maturity  age since first listing, saturating at four years: time survived with no token
//   breadth   number of chains served, a small capped bonus for distribution already achieved
//   confidence a discount for what the snapshot does not record (no 7-day change, no listing date), for
//             a category with no trading peers to calibrate from, and for a violent one-week move
//
//   implied = max(1, round(tvl x baseMultiple x growthMult x maturityMult x breadthMult x confidence))
//
// Ranks sort by implied value; if rounding ever ties two neighbours, the lower rank is stepped down by
// one dollar at a time so the board's order is always the order of its values. No protocol name is ever
// special-cased: the same function scores every row, and the calibration is recomputed from whatever
// snapshot the program is handed.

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

/** The model's constants, as the dashboard states them and the sandbox may change them. */
export interface ModelConstants {
  shrink_k: number;
  multiple_min: number;
  multiple_max: number;
  growth_weight: number;
  growth_loss_floor: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  breadth_per_chain: number;
  breadth_max_extra_chains: number;
  conf_missing_change: number;
  conf_missing_age: number;
  conf_extreme_move: number;
  conf_no_peers: number;
  extreme_move_pct: number;
}

export const MODEL: ModelConstants = {
  shrink_k: 8,
  multiple_min: 0.03,
  multiple_max: 1.5,
  growth_weight: 0.4,
  growth_loss_floor: -60,
  maturity_floor: 0.65,
  maturity_range: 0.35,
  maturity_days: 1460,
  unknown_age_days: 365,
  breadth_per_chain: 0.03,
  breadth_max_extra_chains: 6,
  conf_missing_change: 0.92,
  conf_missing_age: 0.93,
  conf_extreme_move: 0.9,
  conf_no_peers: 0.95,
  extreme_move_pct: 150,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-2';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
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
    base_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    breadth_multiplier: number;
    confidence_multiplier: number;
    calibration_peers: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with farm plans generated in the page. */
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
  base_multiple: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  breadth_multiplier: number;
  confidence_multiplier: number;
  calibration_peers: number;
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

/** The calibration summary the dashboard states: how the snapshot's own market priced its tokens. */
export interface CalibrationInfo {
  peers: number;
  global_multiple: number;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  calibration: CalibrationInfo;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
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

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The median of a non-empty list, computed on a sorted copy so the caller's order never matters. */
function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** The TVL band a protocol falls in: below the watchlist floor, mid, or large. */
function tvlBand(tvl: number, floor: number): number {
  if (tvl < floor) return 0;
  if (tvl < floor * 10) return 1;
  return 2;
}

/** The calibration set: live-token protocols whose market cap and TVL are both recorded and positive. */
export interface Calibration {
  peers: number;
  globalMedian: number;
  byCategory: Map<string, number[]>;
  byBand: Map<number, number[]>;
  info: CalibrationInfo;
}

/** Build the calibration from the snapshot's own trading protocols (exchanges excluded, as on the board). */
export function calibrate(snapshot: Snapshot): Calibration {
  const ratios: number[] = [];
  const byCategory = new Map<string, number[]>();
  const byBand = new Map<number, number[]>();
  for (const p of snapshot.protocols) {
    if (isPreToken(p) || p.category === 'CEX') continue;
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const ratio = p.mcap_usd / p.tvl_usd;
    ratios.push(ratio);
    const cat = p.category ?? '';
    if (!byCategory.has(cat)) byCategory.set(cat, []);
    byCategory.get(cat)!.push(ratio);
    const band = tvlBand(p.tvl_usd, snapshot.floor_usd);
    if (!byBand.has(band)) byBand.set(band, []);
    byBand.get(band)!.push(ratio);
  }
  const globalMedian = ratios.length > 0 ? median(ratios) : 0.25;
  return { peers: ratios.length, globalMedian, byCategory, byBand, info: { peers: ratios.length, global_multiple: round4(globalMedian) } };
}

/** One peer group's multiple: its median, shrunk toward the global median by how few peers back it. */
function peerMultiple(ratios: number[] | undefined, globalMedian: number, model: ModelConstants): { multiple: number; peers: number } {
  if (ratios === undefined || ratios.length === 0) return { multiple: globalMedian, peers: 0 };
  const med = median(ratios);
  const log = (ratios.length * Math.log(med) + model.shrink_k * Math.log(globalMedian)) / (ratios.length + model.shrink_k);
  return { multiple: Math.exp(log), peers: ratios.length };
}

/** The growth multiplier: gains damped logarithmically, losses near face value down to the floor. */
export function growthEffect(change: number | null, model: ModelConstants): { effPct: number; mult: number } {
  if (change === null || !Number.isFinite(change)) return { effPct: 0, mult: 1 };
  let eff: number;
  if (change >= 0) {
    // ln-damping: +25% counts 17.3, +100% counts 40.2, +1000% counts 92.4, and the cap binds past that.
    eff = Math.min(60, 25 * Math.log(1 + change / 25));
  } else {
    eff = Math.max(model.growth_loss_floor, change);
  }
  return { effPct: eff, mult: 1 + (eff / 100) * model.growth_weight };
}

/** The full scoring of one protocol: the implied value and every multiplier that produced it. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  calibration: Calibration,
  floor: number,
  model: ModelConstants,
): { implied: number; baseMultiple: number; growthPct: number; growthMult: number; maturityMult: number; breadthMult: number; confidenceMult: number; peers: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const cat = peerMultiple(calibration.byCategory.get(protocol.category ?? ''), calibration.globalMedian, model);
  const band = peerMultiple(calibration.byBand.get(tvlBand(protocol.tvl_usd, floor)), calibration.globalMedian, model);
  const baseMultiple = Math.min(model.multiple_max, Math.max(model.multiple_min, Math.sqrt(cat.multiple * band.multiple)));
  const { effPct, mult: growthMult } = growthEffect(protocol.change_7d, model);
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const breadthMult = 1 + model.breadth_per_chain * Math.min(Math.max(protocol.chains.length - 1, 0), model.breadth_max_extra_chains);
  let confidenceMult = 1;
  if (protocol.change_7d === null) confidenceMult *= model.conf_missing_change;
  if (age === null) confidenceMult *= model.conf_missing_age;
  if (protocol.change_7d !== null && Math.abs(protocol.change_7d) > model.extreme_move_pct) confidenceMult *= model.conf_extreme_move;
  if (cat.peers === 0) confidenceMult *= model.conf_no_peers;
  const implied = Math.max(1, Math.round(protocol.tvl_usd * baseMultiple * growthMult * maturityMult * breadthMult * confidenceMult));
  return { implied, baseMultiple, growthPct: effPct, growthMult, maturityMult, breadthMult, confidenceMult, peers: cat.peers, age };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The headline sentence's figures: how many watchlist slugs, how many rows, how many live protocols. */
export interface BoardSummary {
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot, but the
  // board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every rankable pre-token protocol below the watchlist floor. No cap: a radar that
  // truncates by TVL at an arbitrary count hides exactly the small, early protocols it exists to find.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  for (const p of early) chosen.set(p.slug, p);

  const calibration = calibrate(snapshot);
  const scored = [...chosen.values()].map((p) => {
    const s = impliedValue(p, snapshot.as_of, calibration, snapshot.floor_usd, model);
    return { p, ...s };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  // Rounding can tie two neighbours; step the lower one down so rank order is always value order.
  for (let i = 1; i < scored.length; i++) {
    if (scored[i]!.implied >= scored[i - 1]!.implied) scored[i]!.implied = Math.max(1, scored[i - 1]!.implied - 1);
  }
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
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      base_multiple: round4(s.baseMultiple),
      growth_pct: round4(s.growthPct),
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      breadth_multiplier: round4(s.breadthMult),
      confidence_multiplier: round4(s.confidenceMult),
      calibration_peers: s.peers,
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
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

/** A compact USD figure for prose: $2.75B, $312M, $850K. */
export function fmtUsdCompact(n: number): string {
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `$${Math.round(n / 1e3)}K`;
  return `$${Math.round(n)}`;
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 300;
  if (p.tvl_usd >= 1_000_000_000) return 250;
  if (p.tvl_usd >= 250_000_000) return 175;
  if (p.tvl_usd >= 50_000_000) return 125;
  if (p.tvl_usd >= 15_000_000) return 100;
  return 60;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 60;
  if (age < 365) return 45;
  if (age < 730) return 40;
  return 30;
}

/** The category family's key, shared by the core action and the follow-up action. */
function familyOf(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('bridge') || c.includes('canonical')) return 'bridge';
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral') || c.includes('uncollateralized')) return 'lending';
  if (c.includes('liquid staking') || c.includes('liquid restaking') || c.includes('staking') || c.includes('restak')) return 'staking';
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options')) return 'derivatives';
  if (c.includes('prediction')) return 'prediction';
  if (c.includes('curator') || c.includes('allocator')) return 'curator';
  if (c.includes('stable')) return 'stablecoin';
  if (c.includes('rwa')) return 'rwa';
  if (c.includes('insurance')) return 'insurance';
  if (c.includes('dex') || c.includes('liquidity manager')) return 'dex';
  if (c === 'chain') return 'chain';
  if (c.includes('payments') || c.includes('card')) return 'payments';
  if (c.includes('yield') || c.includes('farm') || c.includes('basis') || c.includes('indexes') || c.includes('index')) return 'yield';
  return 'generic';
}

/** The category's core action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const name = p.name;
  switch (familyOf(p)) {
    case 'lending': return `Supply $${capital} of USDC as collateral to ${name} on ${chain} and leave the deposit untouched so it accrues a full history.`;
    case 'dex': return `Provide $${capital} split evenly across both sides of ${name}'s most liquid pool on ${chain} and keep the LP position open.`;
    case 'bridge': return `Bridge $${capital} of USDC from Ethereum to ${chain} through ${name}, then spend or deposit the bridged funds instead of bridging straight back.`;
    case 'staking': return `Stake $${capital} of the native staking asset through ${name} on ${chain} and keep the liquid receipt token in the same wallet.`;
    case 'derivatives': return `Deposit $${capital} of USDC as margin on ${name} and open one small position hedged against a spot holding elsewhere.`;
    case 'prediction': return `Fund ${name} with $${capital} and take one position in its most liquid market, sized so a total loss is acceptable.`;
    case 'curator': return `Deposit $${capital} into the largest ${name} vault on ${chain} and keep the vault shares unmoved for the full holding window.`;
    case 'stablecoin': return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold it rather than swapping out the same day.`;
    case 'rwa': return `Mint $${capital} of ${name}'s yield-bearing asset on ${chain} and hold it so the position spans several yield distributions.`;
    case 'insurance': return `Buy $${capital} of cover from ${name} on ${chain} for a protocol you actually use, and keep the policy until it expires.`;
    case 'chain': return `Bridge $${capital} of USDC to ${name} and make it your active wallet there for a month of ordinary transactions.`;
    case 'payments': return `Fund a ${name} account with $${capital} and route one real payment or card purchase through it each week.`;
    case 'yield': return `Deposit $${capital} into ${name}'s flagship strategy on ${chain} and leave auto-compounding switched on.`;
    default: return `Deposit $${capital} of USDC into ${name} on ${chain} through its main app and keep the position open.`;
  }
}

/** The category's second, distinct action: the one that separates a real user from a one-click farmer. */
function secondActionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const name = p.name;
  const half = Math.max(25, Math.round(capital / 2));
  switch (familyOf(p)) {
    case 'lending': return `Borrow about $${half} against that collateral on ${name}, repay it in full a week later, and repeat once so the wallet shows a complete borrow-repay cycle.`;
    case 'dex': return `Make two swaps of about $${half} each through ${name}'s own interface on different days, so the wallet reads as a trader and not only a liquidity provider.`;
    case 'bridge': return `Bridge a second, smaller amount of about $${half} through ${name} at least two weeks later, in the opposite direction, to show two-way usage.`;
    case 'staking': return `Restake or redeposit the receipt token from ${name} into one integrated vault it lists, keeping at least $${half} of the position there.`;
    case 'derivatives': return `Place one limit order and one stop order on ${name} in addition to the hedge, so the account shows ordinary risk management rather than a single trade.`;
    case 'prediction': return `Take a position in a second ${name} market that settles on a different date, keeping the combined stake under $${capital}.`;
    case 'curator': return `Add about $${half} to a second ${name} vault with a different risk profile, so the wallet is diversified across the curator's strategies.`;
    case 'stablecoin': return `Use $${half} of the stable asset inside one app that integrates ${name}, such as a lending market, instead of leaving the whole balance idle.`;
    case 'rwa': return `Claim one yield distribution from ${name} through its own page and restake or hold the proceeds in the same wallet.`;
    case 'insurance': return `Renew or extend the ${name} cover once before it lapses, so the wallet shows a continuing policy rather than a one-off purchase.`;
    case 'chain': return `Use two native apps on ${name} each week (one swap, one lending or NFT action) so the wallet builds a believable on-chain footprint.`;
    case 'payments': return `Make one cross-border or online payment of about $${half} through ${name} in a different week from the first, and keep the receipt.`;
    case 'yield': return `Move about $${half} into a second ${name} strategy or vault for at least two weeks, then move it back, to register as an active allocator.`;
    default: return `Repeat the core action on ${name} with about $${half} at least two weeks later, so the wallet shows returning usage instead of a single visit.`;
  }
}

/** The trend step: what the protocol's own seven-day TVL change tells the farmer to do differently. */
function trendStepFor(p: SnapshotProtocol): FarmStep {
  const name = p.name;
  const chg = p.change_7d;
  if (chg === null) {
    return {
      text: `The snapshot records no seven-day TVL change for ${name}, so start with half the planned capital and add the rest only after two weekly checks show its ${fmtUsdCompact(p.tvl_usd)} TVL holding steady.`,
      cost: 'half the capital committed at first',
      time: 'two weekly checks of 5 minutes',
    };
  }
  const pct = `${chg > 0 ? '+' : ''}${chg.toFixed(1)}%`;
  if (chg <= -10) {
    return {
      text: `${name}'s TVL fell ${pct} in the snapshot's seven days, so split the position into three weekly tranches and pause if TVL drops another 10% below ${fmtUsdCompact(p.tvl_usd)} before adding more.`,
      cost: 'the same capital, committed in thirds',
      time: 'three weekly tranches',
    };
  }
  if (chg >= 15) {
    return {
      text: `${name}'s TVL jumped ${pct} in seven days, so phase in over two weeks instead of chasing the spike, and size the position as if TVL settles back toward ${fmtUsdCompact(p.tvl_usd * 0.9)}.`,
      cost: 'the same capital, committed in halves',
      time: 'two weekly tranches',
    };
  }
  return {
    text: `${name}'s TVL moved ${pct} over the snapshot's seven days, a steady range, so keep a fixed weekly action on the same weekday and let the streak, not the size, build the record.`,
    cost: 'about $2 of gas a week',
    time: '10 minutes a week',
  };
}

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time, and each written from the
 * protocol's own record — its name, category, chains, TVL tier, seven-day trend and age. Two protocols
 * share a step only when their records genuinely call for the same words.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const ageText = age === null ? 'an unrecorded listing date' : age >= 365 ? `${(age / 365).toFixed(1)} years since listing` : `${age} days since listing`;
  const steps: FarmStep[] = [
    {
      text: `Set up a fresh wallet for ${p.name} on ${chain}, fund it with about $${capital + 25} (position plus gas), and keep its seed phrase offline and never reused elsewhere.`,
      cost: 'under $3 of gas for the setup transaction',
      time: '10 minutes',
    },
    {
      text: actionFor(p, capital, chain),
      cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: secondActionFor(p, capital, chain),
      cost: `about $${Math.max(25, Math.round(capital / 2))} more capital and $3 of gas`,
      time: '15 minutes, at least a week after the first action',
    },
  ];
  if (p.chains.length > 1) {
    steps.push({
      text: `${p.name} runs on ${p.chains.length} chains in the snapshot, so repeat a $${Math.max(25, Math.round(capital / 2))} position on ${p.chains[1]} as well; multi-chain usage is the footprint a points program can verify most easily.`,
      cost: `about $${Math.max(25, Math.round(capital / 2))} more capital and $5 of bridge and gas fees`,
      time: '20 minutes',
    });
  } else {
    steps.push({
      text: `${p.name} is single-chain on ${chain} in the snapshot, so depth beats spread: add about 10% to the position each month instead of opening wallets on chains it does not serve.`,
      cost: 'about 10% more capital a month',
      time: '10 minutes a month',
    });
  }
  steps.push(trendStepFor(p));
  steps.push({
    text: `Hold the combined position for at least ${hold} days — ${p.name} has ${ageText} and ${fmtUsdCompact(p.tvl_usd)} of TVL, so a hold that spans several weekly snapshots is what separates a farmer from a passer-by.`,
    cost: `the $${capital} stays in the position`,
    time: `${hold} days`,
  });
  steps.push({
    text: `Before withdrawing anything from ${p.name}, open its own points or rewards page, claim only from the link it publishes, and log the wallet, dates and every transaction hash in a farm log you keep.`,
    cost: 'no fee to check, and never pay anyone to claim',
    time: '10 minutes',
  });
  return steps;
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

/** A board row's compact form for data.js, with the farm plan generated in the page. */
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
    base_multiple: row.model.base_multiple,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    breadth_multiplier: row.model.breadth_multiplier,
    confidence_multiplier: row.model.confidence_multiplier,
    calibration_peers: row.model.calibration_peers,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const calibration = calibrate(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    calibration: calibration.info,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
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
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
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
