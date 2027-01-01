'use strict';
/* Strategy benchmark over seeded scenarios. Usage: node bench/benchmark.js [nSeeds] */
const { benchmarkStrategies } = require('../src/engine.js');
const n = parseInt(process.argv[2] || '50', 10);
const seeds = Array.from({ length: n }, (_, i) => i + 1);
const t0 = Date.now();
const r = benchmarkStrategies(seeds);
console.log(`RescueMesh benchmark — ${n} seeded scenarios, 90 victims, 8 agents (${Date.now() - t0}ms)`);
console.table(r);
const base = r.greedy.weightedScoreAvg;
for (const k of Object.keys(r))
  console.log(`${k}: weightedScore ${r[k].weightedScoreAvg} (${((r[k].weightedScoreAvg / base - 1) * 100).toFixed(1)}% vs greedy), rescueRate ${r[k].rescueRateAvg}`);
