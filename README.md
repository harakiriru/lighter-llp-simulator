# Lighter LLP Yield, Capital Efficiency, Hedge & Liquidation Simulator

[![Live App](https://img.shields.io/badge/Live_Demo-lighter--llp--simulator.vercel.app-3B82F6.svg)](https://lighter-llp-simulator.vercel.app)
[![License: MIT](https://img.shields.io/badge/License-MIT-emerald.svg)](LICENSE)

> [Русская версия документации (README.ru.md)](./README.ru.md)

An open-source quant calculator, interactive web app, and CLI Monte Carlo simulator for the **Lighter Liquidity Provider (LLP)** public pool ([Pool `#281474976710654`](https://app.lighter.xyz/public-pools/281474976710654)).

Because Lighter enforces a **10 USDC LLP deposit allowance per 1 staked LIT**, headline LLP APR alone does not tell the real story. This tool models:

- **True Capital Efficiency** (`LLP USDC / Total Capital`) across unhedged, partially hedged, and delta-neutral setups
- **Yield Haircut / Discount ("Скидка")** — both the relative APR haircut vs. headline LLP APR *and* the implied breakeven LIT discount (full yield & excess yield above risk-free)
- **LIT Perp Hedging** — live cross-venue funding comparison (**Lighter, Hyperliquid, Binance, Bybit** via Lighter's public REST API), funding bleed, and breakeven funding thresholds
- **Exact Lighter 3-Tier Liquidation Math** — Partial Liquidation (`12% MMR`), Close-Out (`8% CMR`), Bankruptcy (`0%`), plus an **inverse solver** that computes exact margin required to survive a `+X%` LIT pump without liquidation (accounting for the 3-day LIT unstake lockup)
- **Funding Bleed Decay** — tracks how negative perp funding silently drains margin and drags liquidation prices downward day-by-day
- **Seeded Monte Carlo Simulator** — reproducible GBM + jump-shock daily path simulation comparing Hedged vs. Unhedged ROI distributions, drawdown, and path-dependent liquidation probability
- **338-Day Real Lighter History & 8,079-Hour Funding Backtest** — compare exact historical entries (**ATL Bottom `$0.78`**, **Launch `$2.66`**, **ATH Top `$5.56`**, or any date) with intraday-high liquidation checks, cash-trap top-up tracking, and a 6-pillar IC Quant Risk Scorecard
- **Lighter LLP vs. Hyperliquid HLP Benchmark** — point-by-point **Modified Dietz TWRR** reconstructed directly from Hyperliquid's separate `accountValueHistory` & `pnlHistory` feeds (immune to TVL dilution distortion), plus live HL API sync, complexity risk premium, breakeven funding vs. HLP, and blended `LLP/HLP` portfolio allocator
- **Live Lighter Mainnet API Sync** (`mainnet.zklighter.elliot.ai/api/v1/`) + **Live Hyperliquid Info API Sync** (`api.hyperliquid.xyz/info`) + Shareable URL state + JSON/CSV export + Bilingual **EN / RU** UI (English default)

---

## Core Mathematical Model

Let:
- $U$ = USDC deposited into LLP
- $R = 10$ USDC/LIT = LLP deposit allowance per 1 staked LIT (with utilization $u \in (0, 1]$)
- $Q_{\text{LIT}} = \frac{U}{R \cdot u}$ = required staked LIT tokens
- $P_0$ = entry LIT price, $C_{\text{LIT}} = Q_{\text{LIT}} \cdot P_0$
- $h \in [0, 1]$ = short hedge ratio ($Q_{\text{short}} = h \cdot Q_{\text{LIT}}$, $N_{\text{short}} = Q_{\text{short}} \cdot P_0$)
- $L$ = effective short hedge leverage ($M_{\text{hedge}} = N_{\text{short}} / L$)
- $b$ = optional extra rebalance reserve ratio ($M_{\text{reserve}} = b \cdot N_{\text{short}}$)

### 1. Capital Allocation & Efficiency

$$C_{\text{total}} = U + C_{\text{LIT}} + M_{\text{hedge}} + M_{\text{reserve}} = U \left[1 + \frac{P_0}{R \cdot u}\left(1 + h\left(\frac{1}{L} + b\right)\right)\right]$$

$$\text{LLP Capital Efficiency } (\eta) = \frac{U}{C_{\text{total}}}$$

### 2. Net Blended APR & Discounts

With LLP APR $r_{\text{LLP}}$, LIT staking APR $r_{\text{stake}}$, annualized perp funding $r_{\text{fund}}$ (*positive = longs pay shorts; negative = shorts pay longs*), and amortized entry/exit friction $F_{\text{ann}}$:

$$\text{APR}_{\text{net}} = \frac{U \cdot r_{\text{LLP}} + C_{\text{LIT}} \cdot r_{\text{stake}} + N_{\text{short}} \cdot r_{\text{fund}} + M_{\text{reserve}} \cdot r_{\text{reserve}} - F_{\text{ann}}}{C_{\text{total}}}$$

- **APR Haircut / Discount:** $1 - \frac{\text{APR}_{\text{net}}}{r_{\text{LLP}}}$
- **Unhedged Breakeven LIT Price (over horizon $T$ years):**

$$P_{\text{BE}} = \frac{C_{\text{LIT}} + F_{\text{spot}} - U \cdot r_{\text{LLP}} \cdot T}{Q_{\text{LIT}}(1 + r_{\text{stake}} \cdot T)}$$

### 3. Exact Lighter Linear Short Liquidation & Inverse Margin Solver

On Lighter's `LIT-USD` perpetual contract: **IMR = 20%** (max `5x` leverage), **MMR = 12%** (partial liquidation), **CMR = 8%** (full close-out / LLP takeover).

At mark price $P$ with accumulated funding/PnL $\Delta F$:

$$\text{Account Value}(P) = M_{\text{hedge}} + Q_{\text{short}}(P_0 - P) + \Delta F$$

Setting $\text{Account Value}(P) = \tau \cdot Q_{\text{short}} \cdot P$ (where $\tau \in \{\text{MMR}, \text{CMR}, 0\}$):

$$P_{\text{trigger}}(\tau) = \frac{P_0\left(1 + \frac{1}{L}\right) + \frac{\Delta F}{Q_{\text{short}}}}{1 + \tau}$$

**Inverse Solver — Exact Margin Required to Survive a $+k$ Pump ($P_{\text{target}} = P_0(1+k)$):**

$$\frac{M_{\text{req}}}{N_{\text{short}}} = \max\Big(\text{IMR},\; (1 + k)(1 + \text{MMR}) - 1\Big)$$

For example, surviving a **+100% (2x) LIT pump** on Lighter (`MMR = 12%`) requires **124% of short notional** (`0.81x` leverage), whereas max `5x` leverage (`20%` margin) gets partially liquidated on just a **+7.14%** bounce!

---

## Verified Benchmark Snapshot (Dec 5, 2026)

Inputs observed directly on Lighter (`LLP APR = 16.60%`, `LIT = $2.1275`, `LIT Stake = 6.0%`, `10 USDC / 1 LIT`, `IMR 20% / MMR 12% / CMR 8%`, `0.05%` one-way slippage, `$10,000` LLP deposit):

| Strategy | Total Capital | Hedge Margin | Cap. Eff. | Partial Liq | Net APR (Lighter `-15.77%` fund) | Net APR (Peak `-35.92%` fund) | Net APR (HL `+10.95%` fund) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Unhedged (0x)** | $12,128 | $0 | **82.5%** | Spot Risk | **14.72%** | **14.72%** | **14.72%** |
| **Safe (+100% Pump, 0.81x)** | $14,766 | $2,638 | **67.7%** | **+100.0%** | **9.80%** | **6.90%** | **13.66%** |
| **Hedged 1.0x** | $14,255 | $2,128 | **70.2%** | **+78.6%** | **10.16%** | **7.15%** | **14.15%** |
| **Hedged 2.0x** | $13,191 | $1,064 | **75.8%** | **+33.9%** | **10.97%** | **7.73%** | **15.29%** |
| **Hedged 3.0x** | $12,837 | $709 | **77.9%** | **+19.0%** | **11.28%** | **7.94%** | **15.71%** |
| **Max Lev (5.0x Trap)** | $12,553 | $426 | **79.7%** | **+7.1%** | **11.53%** | **8.12%** | **16.07%** |

---

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Start interactive web simulator
npm run dev

# 3. Run unit tests (verifies all formulas & invariants)
npm test

# 4. Run CLI simulator with live Lighter Mainnet API & Monte Carlo
npm run sim -- --live --llp 10000 --leverage 2 --mc

# 5. Build static bundle (ready for GitHub Pages / Vercel / Cloudflare Pages)
npm run build
```

### CLI Examples

```bash
# Auto-solve margin to survive a +100% LIT pump with live API data
npm run sim -- --live --capital 50000 --target-pump 100

# Simulate hedging LIT on Hyperliquid (+10.95% funding) with 500 Monte Carlo paths
npm run sim -- --llp 25000 --funding 10.95 --leverage 1.5 --mc

# Export full machine-readable JSON for notebooks/pipelines
npm run sim -- --live --json > simulation.json
```

---

## Project Structure

```text
├── src/
│   ├── engine/
│   │   ├── types.ts           # Typed inputs, breakdowns, Monte Carlo & API interfaces
│   │   ├── constants.ts       # Verified Dec 2026 Lighter snapshot & scenario presets
│   │   ├── calculator.ts      # Core capital, APR discount, liquidation & inverse solver
│   │   └── simulations.ts     # Stress tests, funding decay, heatmaps & seeded Monte Carlo
│   ├── services/
│   │   └── lighterApi.ts      # Live Lighter Mainnet REST API sync (publicPoolsMetadata, orderBookDetails, funding-rates)
│   ├── components/            # Morpho / Chaos Labs UI (Radix UI, Apache ECharts, NumberFlow, TanStack Table)
│   ├── i18n/translations.ts   # Complete EN / RU localization
│   └── cli/simulate.ts        # Headless CLI simulation runner
├── tests/engine.test.ts       # Vitest unit test suite
└── .github/workflows/deploy.yml # Automated test + build + GitHub Pages deploy
```

---

## Disclaimer

This software is provided for educational, research, and simulation purposes only. It is not financial advice. Always verify live pool metrics, staking lockups, margin parameters, and funding rates directly on [Lighter](https://app.lighter.xyz) before deploying capital.
