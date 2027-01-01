'use strict';
/* RescueMesh statistical benchmark: mean, sd, 95% CI, paired diffs vs auction.
   Usage: node bench/stats.js [nSeeds] [seedStart] [--json]
   Scenarios: default, plus stress variants (more rubble, more victims,
   tighter deadlines) to find where the auction advantage breaks.
   Deterministic: same args -> same numbers. No dependencies. */
const { runSimulation, STRATEGIES } = require('../src/engine.js');

const args = process.argv.slice(2);
const jsonOut = args.includes('--json');
const nums = args.filter(a => !a.startsWith('--')).map(Number);
const nSeeds = nums[0] || 200;
const seedStart = nums[1] || 1;
const seeds = Array.from({ length: nSeeds }, (_, i) => seedStart + i);

const SCENARIOS = {
  default: {},
  rubble20: { obstacleRate: 0.20 },
  victims130: { victimCount: 130 },
  tightDeadlines: { deadlineScale: 0.7 },
};

function mean(xs) { return xs.reduce((a, b) => a + b, 0) / xs.length; }
function sd(xs) {
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
}
function ci95(xs) { // normal approx; n>=60 in practice
  const m = mean(xs), half = 1.96 * sd(xs) / Math.sqrt(xs.length);
  return { mean: +m.toFixed(3), sd: +sd(xs).toFixed(3),
           ci95: [+(m - half).toFixed(3), +(m + half).toFixed(3)] };
}

const out = { nSeeds, seedStart, scenarios: {} };
for (const [name, opts] of Object.entries(SCENARIOS)) {
  const runs = {};
  for (const strat of STRATEGIES)
    runs[strat] = seeds.map(s => runSimulation(s, strat, opts));
  const sc = { strategies: {}, pairedVsAuction: {} };
  for (const strat of STRATEGIES) {
    const r = runs[strat];
    sc.strategies[strat] = {
      rescueRate: ci95(r.map(x => x.rescueRate)),
      weightedScore: ci95(r.map(x => x.weightedScore)),
      avgResponseTick: ci95(r.map(x => x.avgResponseTick || 0)),
      criticalRescueRate: ci95(r.map(x =>
        x.totalBySeverity[2] ? x.rescuedBySeverity[2] / x.totalBySeverity[2] : 0)),
    };
  }
  for (const strat of STRATEGIES.filter(s => s !== 'auction')) {
    const diffs = seeds.map((_, i) =>
      runs.auction[i].weightedScore - runs[strat][i].weightedScore);
    const wins = diffs.filter(d => d > 0).length;
    const ties = diffs.filter(d => d === 0).length;
    sc.pairedVsAuction[strat] = {
      weightedScoreDiff: ci95(diffs),
      auctionWinRate: +(wins / diffs.length).toFixed(3),
      ties,
      pctVsBaseline: +(100 * (sc.strategies.auction.weightedScore.mean /
        sc.strategies[strat].weightedScore.mean - 1)).toFixed(1),
    };
  }
  out.scenarios[name] = sc;
  if (!jsonOut) {
    console.log(`\n== ${name} (${nSeeds} seeds, paired scenarios) ==`);
    for (const strat of STRATEGIES) {
      const s = sc.strategies[strat];
      console.log(`${strat.padEnd(8)} rescue ${s.rescueRate.mean} ` +
        `[${s.rescueRate.ci95}] weighted ${s.weightedScore.mean} ` +
        `[${s.weightedScore.ci95}] critical-rescue ${s.criticalRescueRate.mean}`);
    }
    for (const [strat, p] of Object.entries(sc.pairedVsAuction))
      console.log(`auction vs ${strat}: +${p.pctVsBaseline}% weighted, ` +
        `paired diff ${p.weightedScoreDiff.mean} [${p.weightedScoreDiff.ci95}], ` +
        `win rate ${p.auctionWinRate} (${p.ties} ties)`);
  }
}
if (jsonOut) console.log(JSON.stringify(out, null, 2));
