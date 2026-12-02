// Rolling-mean reversion bot for cbBTC (CBBTC) 1-minute bars.
//
// Idea: Bitcoin mean-reverts intraday around its own recent average. The bot
// keeps the 6-hour (360-bar) simple moving average of closes, buys the whole
// cash balance when the latest close sits at least 0.8% below that average,
// and sells the whole position when the price recovers above the average,
// when the position is up 1.0% over its cost, or when it is down 2% (stop).
// Long only, one position, no leverage.
//
// Why these numbers: a full-size round trip pays about 26 bps in fees,
// slippage and price impact, so a trade has to catch a move larger than
// that. A 0.8% dislocation with a 1.0% target clears the round-trip cost
// with room to spare, and the bot only trades a few times a day, so costs
// stay small. Verified on the frozen 24h dev window with the kit's own
// grade-local (driver process). The result is stable across the
// neighbourhood (lookback 300-420 bars, dip 0.6-1.0%, target 0.8-1.5% all
// positive on the dev window), not a knife-edge fit to one swing.
//
// Note: the 2026-11-30 race's winning design (expanding mean, 0.5% dip)
// makes -$2.27 on THIS dev window, so it was not reused: this window is a
// rising one (buy-and-hold +$25.26) in which the price never dipped 0.5%
// below its expanding mean, while dips below the 6h average did occur and
// did recover. Trend-following was tested and rejected: it loses heavily
// on both this window and the 2026-11-30 window (whipsaw on 1-minute bars).
//
// Determinism: every comparison is exact bigint arithmetic on the raw
// integer closes (price_scale 5); no clock, no environment, no randomness.

import { BPS, runBars, type BarsState, type BuyInput, type OrderInput } from './vendor/makefun-bars.ts';

/** Bars of history before the first buy is allowed (6 hours). */
const LOOKBACK_BARS = 360;
/** Buy when close < mean * (1000 - DIP_BPS) / 1000. */
const DIP_BPS = 8n;
/** Sell when the position is worth (1000 + TARGET_BPS) / 1000 of its cost. */
const TARGET_BPS = 10n;
/** Sell when the position is worth (1000 - STOP_BPS) / 1000 of its cost. */
const STOP_BPS = 20n;
/** Slippage cap on every order, 1% past the close it was decided on. */
const MAX_SLIPPAGE_BPS = 100;

/** The last LOOKBACK_BARS closes (raw price units), oldest first, and their sum. */
const closes: bigint[] = [];
let closeSum = 0n;

/** The 360-bar mean as (sum, count); null before enough history. */
function mean(): { sum: bigint; count: bigint } | null {
  if (closes.length < LOOKBACK_BARS) return null;
  return { sum: closeSum, count: BigInt(closes.length) };
}

/** True when the latest close is at least DIP_BPS below the 360-bar mean. */
function belowMean(state: BarsState): boolean {
  const close = state.close('CBBTC');
  const m = mean();
  if (close === null || m === null) return false;
  // close < (sum / count) * (1000 - DIP_BPS) / 1000, cross-multiplied.
  return close * 1000n * m.count < m.sum * (1000n - DIP_BPS);
}

/** True when the latest close is above the 360-bar mean. */
function aboveMean(state: BarsState): boolean {
  const close = state.close('CBBTC');
  const m = mean();
  if (close === null || m === null) return false;
  // close > sum / count, cross-multiplied.
  return close * m.count > m.sum;
}

await runBars({
  onBatch(state, batch) {
    const close = state.close('CBBTC');
    if (close !== null) {
      closes.push(close);
      closeSum += close;
      if (closes.length > LOOKBACK_BARS) closeSum -= closes.shift()!;
    }
    if (close === null || closes.length < LOOKBACK_BARS) return [];

    const { caps, fees } = state.hello;
    const held = state.positions.get('CBBTC');
    if (held !== undefined) {
      const value = state.value('CBBTC', held.qty);
      const atTarget = value * 1000n >= held.cost * (1000n + TARGET_BPS);
      const atStop = value * 1000n <= held.cost * (1000n - STOP_BPS);
      if (atTarget || atStop || aboveMean(state)) {
        return [{ side: 'sell', symbol: 'CBBTC', qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS }];
      }
      return [];
    }

    if (!belowMean(state)) return [];
    const byWeight = (BigInt(caps.max_weight_bps) * state.equity) / BPS;
    const slice = state.cash < byWeight ? state.cash : byWeight;
    if (slice === 0n || slice < BigInt(fees.min_notional_quote_units)) return [];
    const orders: OrderInput[] = [
      { side: 'buy', symbol: 'CBBTC', notional_quote_units: slice, max_slippage_bps: MAX_SLIPPAGE_BPS },
    ];
    return orders as BuyInput[];
  },
});
