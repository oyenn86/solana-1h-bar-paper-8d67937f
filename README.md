# Solana 1H Momentum — make.fun paper-trading entry

[![make.fun · u-bryanphan-solana-1h-bar-paper-8d67937f](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-8d67937f.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-8d67937f?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-8d67937f)
[![rank](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-8d67937f/oyenn86/solana-1h-bar-paper-8d67937f/rank.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-8d67937f/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-8d67937f)
[![reward](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-8d67937f/oyenn86/solana-1h-bar-paper-8d67937f/reward.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-8d67937f?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-8d67937f)


Deterministic paper-trading bot for make.fun's `solana-bars-1h` template
(`agent-fun/bars-replay/v1`): 7 Solana assets, hourly bars, long-only,
ranked by net PnL over a 72-hour forward window.

## Strategy

- Every 6 bars, rank all assets by a momentum score: 0.5·(3h log return) +
  0.3·(6h) + 0.2·(12h), each horizon scaled by √horizon.
- Hold the top 3 assets whose score clears +0.0015; a held asset that still
  clears the threshold keeps its slot (hysteresis against churn).
- Size positions inverse to recent hourly volatility, capped at 24% of
  equity per asset (harness cap is 25%).
- Scale total exposure (max 90%) by market breadth — the share of assets
  with a positive score — so down markets sit mostly in cash.
- Emergency exit any bar if a held asset's 3h return drops below −4% or its
  score falls below −0.004.
- A 5%-of-equity no-trade band and 6-bar rebalance cadence keep turnover low
  against the 10 bps fee + 5 bps modelled slippage + pool price impact.
- No new buys after bar 68 of the 72-bar final window; a small fallback
  position late in the window protects the 8-trade minimum if nothing ever
  qualified.

Parameters were chosen on the kit's published dev window (136 hourly bars)
using rolling 72-hour sub-windows, favouring robust settings over the single
best fit: the chosen configuration beat the equal-weight buy-and-hold
baseline in 6 of 9 rolling windows (median excess ≈ +167 USDC on 10,000
paper capital) with max drawdown under 4% in simulation.

## Run

`main.ts` speaks the bars-replay line protocol on stdin/stdout via the
vendored SDK shim in `vendor/makefun-bars.ts`. Node 22.18+ runs it as-is:

```
node main.ts
```

No network, no clock, no randomness: two runs on the same bars produce
byte-identical action logs.

## License

MIT — see `LICENSE`.
