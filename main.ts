// Solana 1H Bar Paper Sprint — deterministic cross-sectional momentum bot.
// Paper trading only; no network, no clock, no randomness.
// Revision: closes are appended per batch, so logReturn horizons count
// observed bars; a symbol with too little history scores near zero and
// stays out of the top-3 until its window fills.
//
// Idea: every 6 bars, rank the 7 assets by a blend of 3h/6h/12h log returns
// (each scaled by sqrt(horizon) so horizons are comparable), hold the top 3
// whose score clears a small positive threshold, size them inverse to their
// recent hourly volatility (capped at 24% of equity each), and scale total
// exposure by market breadth (share of assets with a positive score) so a
// falling market leaves most capital in cash while a rising one is deployed.
// Between rebalances, a held asset is sold immediately if its 3h return
// breaks down hard or its score turns clearly negative. A 5%-of-equity
// no-trade band keeps turnover (and the 10bps fee + slippage + pool impact)
// from eating the edge: in the kit's dev window, rebalancing every 6 bars
// beat every 3-4 bars by a wide margin.

import { runBars } from './vendor/makefun-bars.ts';
import type { BarsState, OrderInput } from './vendor/makefun-bars.ts';

const TOP_K = 3;
const REBALANCE_EVERY = 6;
const SCORE_THRESHOLD = 0.0015;
const MAX_EXPOSURE = 0.9;
const MAX_WEIGHT = 0.24;
const NO_TRADE_BAND = 0.05;
const STOP_3H = -0.04;
const EXIT_SCORE = -0.004;
const MAX_SLIPPAGE_BPS = 250; // hourly bars can gap; impact at this size is tiny
const LAST_BUY_SEQ = 68; // final window is 72 bars; don't open near the flatten

const closes = new Map<string, number[]>();
let lastRebalanceSeq = -1;
let ordersSent = 0;

function logReturn(symbol: string, horizon: number): number {
  const h = closes.get(symbol) ?? [];
  const k = Math.min(horizon, h.length - 1);
  if (k <= 0) return 0;
  return Math.log(h[h.length - 1]! / h[h.length - 1 - k]!) / Math.sqrt(k);
}

function volatility(symbol: string): number {
  const h = (closes.get(symbol) ?? []).slice(-13);
  if (h.length < 3) return 0.01;
  const rets: number[] = [];
  for (let i = 1; i < h.length; i++) rets.push(Math.log(h[i]! / h[i - 1]!));
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const variance = rets.reduce((a, b) => a + (b - mean) ** 2, 0) / rets.length;
  return Math.max(Math.sqrt(variance), 0.002);
}

function score(symbol: string): number {
  return 0.5 * logReturn(symbol, 3) + 0.3 * logReturn(symbol, 6) + 0.2 * logReturn(symbol, 12);
}

await runBars({
  onBatch(state: BarsState, batch) {
    for (const bar of batch.bars) {
      const h = closes.get(bar.symbol) ?? [];
      h.push(Number(bar.c));
      closes.set(bar.symbol, h);
    }
    if (state.warmingUp) return [];

    const seq = state.seq - state.warmupBars;
    const symbols = [...state.symbols.keys()].filter((s) => (closes.get(s)?.length ?? 0) >= 2);
    if (symbols.length === 0) return [];

    const scores = new Map(symbols.map((s) => [s, score(s)]));
    const held = symbols.filter((s) => (state.positions.get(s)?.qty ?? 0n) > 0n);
    const orders: OrderInput[] = [];
    const soldOut = new Set<string>();

    // Emergency exits, checked every bar.
    for (const s of held) {
      const breakdown = logReturn(s, 3) * Math.sqrt(3) < STOP_3H;
      if (breakdown || scores.get(s)! < EXIT_SCORE) {
        orders.push({ side: 'sell', symbol: s, qty: state.positions.get(s)!.qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
        soldOut.add(s);
      }
    }

    const due = seq >= 2 && (lastRebalanceSeq < 0 || seq - lastRebalanceSeq >= REBALANCE_EVERY);
    if (!due) {
      ordersSent += orders.length;
      return orders;
    }
    lastRebalanceSeq = seq;

    const ranked = [...symbols].sort((a, b) => scores.get(b)! - scores.get(a)! || (a < b ? -1 : 1));
    let chosen = ranked.slice(0, TOP_K).filter((s) => scores.get(s)! > SCORE_THRESHOLD);
    // Hysteresis: keep a held asset that still clears the threshold if a slot is free.
    for (const s of held) {
      if (!chosen.includes(s) && !soldOut.has(s) && scores.get(s)! > SCORE_THRESHOLD && chosen.length < TOP_K) {
        chosen.push(s);
      }
    }
    const breadth = symbols.filter((s) => scores.get(s)! > 0).length / symbols.length;
    let exposure = MAX_EXPOSURE * (0.45 + 0.55 * breadth);

    // Guardrail insurance: if nothing has qualified for a long stretch and we
    // are short of the 8-trade minimum, hold the least-bad asset small.
    if (chosen.length === 0 && seq >= 30 && ordersSent < 8 && seq < LAST_BUY_SEQ) {
      chosen = [ranked[0]!];
      exposure = Math.min(exposure, 0.15);
    }

    const equity = Number(state.equity);
    const target = new Map<string, number>();
    if (chosen.length > 0) {
      const invVol = new Map(chosen.map((s) => [s, 1 / volatility(s)]));
      const total = [...invVol.values()].reduce((a, b) => a + b, 0);
      for (const s of chosen) {
        target.set(s, Math.min(MAX_WEIGHT, (exposure * invVol.get(s)!) / total));
      }
    }

    // Sells toward target (full exit when not chosen), respecting the band.
    for (const s of held) {
      if (soldOut.has(s)) continue;
      const qty = state.positions.get(s)!.qty;
      const current = Number(state.value(s, qty));
      const wanted = (target.get(s) ?? 0) * equity;
      if (wanted < current - NO_TRADE_BAND * equity) {
        const frac = Math.min(1, (current - wanted) / current);
        const sellQty = frac > 0.98 ? qty : BigInt(Math.floor(Number(qty) * frac));
        if (sellQty > 0n) {
          orders.push({ side: 'sell', symbol: s, qty: sellQty, max_slippage_bps: MAX_SLIPPAGE_BPS });
          if (sellQty === qty) soldOut.add(s);
        }
      }
    }

    // Buys toward target, funded only by cash on hand (sell proceeds from this
    // same reply do not fund buys under the harness rules).
    if (seq < LAST_BUY_SEQ) {
      let cashLeft = Number(state.cash);
      for (const s of chosen) {
        if (soldOut.has(s)) continue;
        const qty = state.positions.get(s)?.qty ?? 0n;
        const current = Number(state.value(s, qty));
        const wanted = (target.get(s) ?? 0) * equity;
        if (wanted > current + NO_TRADE_BAND * equity) {
          const spend = Math.min(wanted - current, cashLeft * 0.995, Number(state.weightRoom(s)));
          if (spend > 20_000_000) {
            // > 20 USDC, safely above the 1 USDC minimum notional
            orders.push({
              side: 'buy',
              symbol: s,
              notional_quote_units: BigInt(Math.floor(spend)),
              max_slippage_bps: MAX_SLIPPAGE_BPS,
            });
            cashLeft -= spend;
          }
        }
      }
    }

    ordersSent += orders.length;
    return orders.slice(0, state.hello.caps.max_orders_per_bar);
  },
});
