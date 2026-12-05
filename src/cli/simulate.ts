import {
  DEFAULT_MC_CONFIG,
  DEFAULT_SIMULATION_PARAMS,
  buildComparisonMatrix,
  buildHlpComparison,
  buildQuantRiskReport,
  calculateSimulation,
  runMonteCarloSimulation,
} from '../engine';
import type { SimulationParams } from '../engine';
import { fetchLiveLighterSnapshot } from '../services/lighterApi';

function parseArgs(argv: string[]): Record<string, string | boolean> {
  const out: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        out[key] = true;
      } else {
        out[key] = next;
        i++;
      }
    }
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.help) {
    console.log(`
Lighter LLP Yield, Hedge & Liquidation CLI Simulator

Usage:
  npm run sim -- [options]

Options:
  --live                 Fetch live LLP APR, LIT price, and funding from Lighter Mainnet API
  --llp <usdc>           Target LLP deposit in USDC (default: 10000)
  --capital <usd>        Total capital budget in USD (overrides --llp)
  --lit-price <usd>      LIT entry price (default: 2.1275)
  --llp-apr <pct>        LLP headline APR % (default: 16.6)
  --stake-apr <pct>      LIT staking APR % (default: 6.0)
  --funding <pct>        Annualized LIT perp funding % (default: -35.92; negative = shorts pay)
  --leverage <x>         Short hedge leverage (default: 2.0)
  --target-pump <pct>    Auto-solve margin to survive +X% LIT pump (overrides --leverage)
  --unhedged             Disable LIT short hedge
  --days <n>             Holding horizon in days (default: 365)
  --mc                   Run seeded 500-path Monte Carlo simulation
  --json                 Output structured JSON
`);
    return;
  }

  let params: SimulationParams = { ...DEFAULT_SIMULATION_PARAMS };

  if (args.live) {
    const { snapshot, warnings } = await fetchLiveLighterSnapshot();
    params = {
      ...params,
      llpAprPct: snapshot.llpAprPct,
      litPrice: snapshot.litPrice,
      fundingAprPct: snapshot.litFundingAprPct,
      imrPct: snapshot.litImrPct,
      mmrPct: snapshot.litMmrPct,
      cmrPct: snapshot.litCmrPct,
      tradingFeePct: snapshot.litTakerFeePct,
    };
    if (!args.json) {
      console.log(`[Lighter API: ${snapshot.source.toUpperCase()}] ${snapshot.fetchedAtIso}`);
      if (warnings.length) console.log('Warnings:', warnings.join(' | '));
    }
  }

  if (typeof args.capital === 'string') {
    params.sizingMode = 'total_capital';
    params.inputAmount = Number(args.capital);
  } else if (typeof args.llp === 'string') {
    params.sizingMode = 'llp_deposit';
    params.inputAmount = Number(args.llp);
  }
  if (typeof args['lit-price'] === 'string') params.litPrice = Number(args['lit-price']);
  if (typeof args['llp-apr'] === 'string') params.llpAprPct = Number(args['llp-apr']);
  if (typeof args['stake-apr'] === 'string') params.litStakingAprPct = Number(args['stake-apr']);
  if (typeof args.funding === 'string') params.fundingAprPct = Number(args.funding);
  if (typeof args.days === 'string') params.horizonDays = Number(args.days);

  if (args.unhedged) {
    params.hedgeEnabled = false;
    params.hedgeRatioPct = 0;
  } else if (typeof args['target-pump'] === 'string') {
    params.hedgeEnabled = true;
    params.hedgeSizingMode = 'target_pump';
    params.targetPumpSurvivalPct = Number(args['target-pump']);
  } else if (typeof args.leverage === 'string') {
    params.hedgeEnabled = true;
    params.hedgeSizingMode = 'leverage';
    params.hedgeLeverage = Number(args.leverage);
  }

  const res = calculateSimulation(params);
  const matrix = buildComparisonMatrix(params);
  const quant = args.quant ? buildQuantRiskReport(params) : null;
  const hlp = args.hlp ? buildHlpComparison(params) : null;
  const mc = args.mc
    ? runMonteCarloSimulation(params, { ...DEFAULT_MC_CONFIG, paths: 500 })
    : null;

  if (args.json) {
    console.log(JSON.stringify({ result: res, comparison: matrix, quant, hlp, monteCarlo: mc }, null, 2));
    return;
  }

  const p = res.params;
  const c = res.capital;
  const y = res.yields;
  const l = res.liquidation;

  console.log('\n=== LIGHTER LLP STRATEGY SUMMARY ===');
  console.log(
    `Inputs: LLP APR=${p.llpAprPct.toFixed(2)}% | LIT=$${p.litPrice.toFixed(4)} | Stake=${p.litStakingAprPct.toFixed(1)}% | Funding=${p.fundingAprPct.toFixed(2)}% | Horizon=${p.horizonDays}d`
  );
  console.log('\n--- Capital Breakdown ---');
  console.log(`LLP Deposit:        $${c.llpDepositUsd.toFixed(2)} (${c.llpCapitalEfficiencyPct.toFixed(2)}% capital efficiency)`);
  console.log(`Staked LIT:         ${c.stakedLitQty.toFixed(2)} LIT = $${c.stakedLitUsd.toFixed(2)} (${c.litCapitalSharePct.toFixed(2)}%)`);
  console.log(`Short Hedge Margin: $${c.hedgeMarginUsd.toFixed(2)} @ ${c.effectiveLeverage.toFixed(2)}x (${c.marginCapitalSharePct.toFixed(2)}%)`);
  console.log(`Total Capital:      $${c.totalCapitalUsd.toFixed(2)} (${c.capitalOverheadMultiplier.toFixed(3)}x per $1 LLP)`);

  console.log('\n--- Yield & Discount ---');
  console.log(`LLP Annual Yield:   +$${y.llpYieldAnnualUsd.toFixed(2)}`);
  console.log(`LIT Staking Yield:  +$${y.stakingYieldAnnualUsd.toFixed(2)}`);
  console.log(`Perp Funding Flow:  ${y.fundingAnnualUsd >= 0 ? '+' : '-'}$${Math.abs(y.fundingAnnualUsd).toFixed(2)}`);
  console.log(`Net Annual Yield:   ${y.netAnnualUsd >= 0 ? '+' : '-'}$${Math.abs(y.netAnnualUsd).toFixed(2)}`);
  console.log(`Net Blended APR:    ${y.netBlendedAprPct.toFixed(2)}% (vs Headline ${p.llpAprPct.toFixed(2)}%)`);
  console.log(`APR Discount:       -${y.discounts.aprHaircutPp.toFixed(2)} pp (-${y.discounts.aprDiscountPct.toFixed(1)}% haircut)`);
  console.log(`Unhedged LIT BE:    $${y.discounts.unhedgedBreakevenLitPrice.toFixed(4)} (-${y.discounts.unhedgedBreakevenDropPct.toFixed(1)}% buffer over ${p.horizonDays}d)`);

  if (l.enabled) {
    console.log('\n--- Hedge Liquidation & Funding Risk ---');
    console.log(`Partial Liq (MMR ${p.mmrPct}%): $${l.partialLiqPrice!.toFixed(4)} (+${l.partialLiqMovePct!.toFixed(2)}%)`);
    console.log(`Close-Out   (CMR ${p.cmrPct}%): $${l.closeOutPrice!.toFixed(4)} (+${l.closeOutMovePct!.toFixed(2)}%)`);
    console.log(`Bankruptcy  (0% eq):    $${l.bankruptcyPrice!.toFixed(4)} (+${l.bankruptcyMovePct!.toFixed(2)}%)`);
    console.log(`Horizon-End Partial Liq: $${l.horizonEndPartialLiqPrice!.toFixed(4)} (${l.horizonEndPartialLiqMovePct!.toFixed(2)}%)`);
    if (l.daysUntilFundingLiquidation !== null) {
      console.log(`Flat-Price Funding Liq:  ${l.daysUntilFundingLiquidation.toFixed(0)} days (Monthly top-up: $${l.monthlyTopUpUsd.toFixed(2)}/mo)`);
    }
    if (y.breakevens.breakevenFundingZeroAprPct !== null) {
      console.log(`Breakeven Funding (0%):  ${y.breakevens.breakevenFundingZeroAprPct.toFixed(2)}% APR`);
    }
  }

  console.log('\n--- Strategy Matrix ---');
  console.table(
    matrix.map((r) => ({
      Strategy: r.id,
      TotalCap: `$${r.totalCapitalUsd.toFixed(0)}`,
      Margin: `$${r.hedgeMarginUsd.toFixed(0)}`,
      CapEff: `${r.llpCapitalEfficiencyPct.toFixed(1)}%`,
      AprDisc: `-${r.aprDiscountPct.toFixed(1)}%`,
      NetAPR: `${r.netBlendedAprPct.toFixed(2)}%`,
      PartialLiq: r.partialLiqMovePct !== null ? `+${r.partialLiqMovePct.toFixed(1)}%` : 'Spot Risk',
    }))
  );

  if (quant) {
    console.log(`\n--- IC QUANT MEMO (Composite Risk: ${quant.compositeRiskScore}/100 | Verdict: ${quant.icVerdict.toUpperCase()}) ---`);
    console.log(quant.verdictSummaryEn);
    console.table(
      [
        { Entry: 'ATL Bottom (2026-03-31 $0.78)', ...quant.anchors.bottom },
        { Entry: 'Launch (2026-01-02 $2.66)', ...quant.anchors.launch },
        { Entry: 'ATH Top (2026-09-24 $5.56)', ...quant.anchors.top },
      ].map((x) => ({
        Entry: x.Entry,
        Days: x.daysHeld,
        CapEff: `${x.capitalEfficiencyUnhedgedPct.toFixed(1)}%`,
        UnhedgedROI: `${x.unhedged.totalRoiPct.toFixed(1)}% (${x.unhedged.annualizedAprPct.toFixed(0)}%/yr)`,
        HedgedFixed: x.hedgedFixed.liquidated
          ? `LIQ ${x.hedgedFixed.liquidatedDate}`
          : `${x.hedgedFixed.totalRoiPct.toFixed(1)}%`,
        HedgedRebal: `${x.hedgedRebalanced.totalRoiPct.toFixed(1)}% (${x.hedgedRebalanced.annualizedAprPct.toFixed(1)}%/yr)`,
        PeakTopUp: `$${x.hedgedRebalanced.peakExtraTopUpUsd.toFixed(0)}`,
      }))
    );
  }

  if (hlp) {
    console.log(`\n--- LIGHTER LLP vs HYPERLIQUID HLP (Modified Dietz Point-by-Point TWRR) ---`);
    console.log(
      `Forward Spread: ${hlp.forwardSpreadPp >= 0 ? '+' : ''}${hlp.forwardSpreadPp.toFixed(2)} pp (LLP ${hlp.llpForwardNetAprPct.toFixed(2)}% vs HLP ${hlp.selectedHlpAprPct.toFixed(2)}%) | Breakeven Funding vs HLP: ${hlp.breakevenFundingVsHlpAprPct?.toFixed(1) ?? 'n/a'}% | Corr(LLP,HLP): ${hlp.corrLlpHlp.toFixed(3)}`
    );
    console.table(
      hlp.windows.map((w) => ({
        Window: w.labelEn,
        Days: w.days,
        HLP_TWRR: `${w.hlpTotalRetPct.toFixed(2)}%`,
        HLP_CAGR: `${w.hlpCagrPct.toFixed(2)}%`,
        LLP_Raw_CAGR: `${w.llpRawCagrPct.toFixed(2)}%`,
        LLP_Hedged_CAGR: `${w.llpHedgedCagrPct.toFixed(2)}%`,
        Alpha: `${w.alphaVsHlpPp >= 0 ? '+' : ''}${w.alphaVsHlpPp.toFixed(2)} pp`,
      }))
    );
  }

  if (mc) {
    console.log('\n--- Monte Carlo (500 paths, 110% LIT vol) ---');
    console.log(`Hedged Median ROI:   ${mc.hedgedMedianRoiPct.toFixed(2)}% (P10: ${mc.hedgedP10RoiPct.toFixed(2)}%, P90: ${mc.hedgedP90RoiPct.toFixed(2)}%)`);
    console.log(`Hedged Liq Prob:     ${mc.hedgedLiquidationProbPct.toFixed(1)}%`);
    console.log(`Unhedged Median ROI: ${mc.unhedgedMedianRoiPct.toFixed(2)}% (P10: ${mc.unhedgedP10RoiPct.toFixed(2)}%, P90: ${mc.unhedgedP90RoiPct.toFixed(2)}%)`);
    console.log(`Unhedged Loss Prob:  ${mc.unhedgedLossProbPct.toFixed(1)}%`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
