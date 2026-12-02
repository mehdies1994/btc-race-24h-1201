[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/mehdies1994/btc-race-24h-1201/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/mehdies1994/btc-race-24h-1201/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

# BTC 24h race bot — rolling-mean reversion

Entry for the [BTC 24h race](https://make.fun/bounty/btc-race-24h-20261201-1800) on make.fun: race a BTC trading bot
live for 24 hours. Free entry, $100 pot, $20 for first place.

## How it works

The harness sends a `hello` line, then one `batch` per minute, each carrying
one 1-minute bar of cbBTC (CBBTC) priced in dollars. The bot answers each
batch with its `orders` (buys and sells), which fill at the next bar's open.

Strategy: rolling-mean reversion, long only, one position.

- Keep the 6-hour (360-bar) simple moving average of closes.
- Buy the whole cash balance when the latest close is at least 0.8% below
  that average.
- Sell the whole position when the price recovers above the average, when the
  position is up 1.0% over its cost, or when it is down 2% (stop).

Every comparison is exact bigint arithmetic on the raw integer closes; no
clock, no environment, no randomness — two runs on the same bars give the
same orders.

## Files

- `main.ts` — the bot (Node 22, runs as `node main.ts`)
- `vendor/makefun-bars.ts` — byte-identical copy of the kit's
  `sdk/makefun-bars.ts` shim, which owns the wire protocol
- `LICENSE` — MIT

## Dev result

Local grade on the frozen 24h dev window (1,440 bars) via the kit CLI
(`grade-local`, driver process, commit f169d33): net PnL **+15.932585
USDC** — 4 trades, win rate 1.0, max drawdown 0.79%, fees 1.613874 USDC
(net PnL at 2x fees +14.310706 USDC), guardrails met (≥1 trade, max
drawdown ≤25%), L1 regrade reproduced byte for byte. The scratch backtest
of the same rules gave +15.93 USDC, matching the kit grade.

Why this design: the 2026-11-30 race's winning expanding-mean design makes
−$2.27 on this dev window (a rising window, buy-and-hold +$25.26, in which
the price never dipped 0.5% below its expanding mean), so it was not reused.
Trend-following was tested and rejected — it loses heavily on both this
window and the 2026-11-30 window (whipsaw on 1-minute bars). The result is
stable across the neighbourhood (lookback 300–420 bars, dip 0.6–1.0%,
target 0.8–1.5% all positive on the dev window), not a knife-edge fit.
